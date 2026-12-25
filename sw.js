"use strict";
// Decrypts the files of this page in the reader's browser.  Without the key every request goes to the server unchanged.
const BASE = new URL(self.registration.scope).pathname, utf = (t) => new TextEncoder().encode(t);
const TYPE = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", webp: "image/webp", png: "image/png", jpg: "image/jpeg", woff2: "font/woff2", txt: "text/plain; charset=utf-8" };
let keys = null;

function store(mode, work) {
  return new Promise((ok, no) => {
    const o = indexedDB.open("private-page", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("keys");
    o.onerror = () => no(o.error);
    o.onsuccess = () => { const t = o.result.transaction("keys", mode), q = work(t.objectStore("keys")); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = () => no(t.error); };
  });
}
async function serve(path, request) {
  if (path === "lock") { keys = null; await store("readwrite", (s) => s.delete(BASE)); return Response.redirect(BASE, 303); }
  if (request.mode === "navigate" || !keys) keys = await store("readonly", (s) => s.get(BASE)) || null;
  if (!keys) return fetch(request);
  const n = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", keys.mac, utf(path))), (x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const r = await fetch(`${BASE}b/${n.slice(0, 2)}/${n.slice(2)}`);
  if (!r.ok) return fetch(request);
  const d = await r.arrayBuffer();
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: d.slice(0, 12), additionalData: utf(path) }, keys.aes, d.slice(12));
  return new Response(plain, { headers: { "Content-Type": TYPE[path.split(".").pop()] || "application/octet-stream" } });
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(BASE)) return;
  const path = decodeURIComponent(u.pathname.slice(BASE.length)) || "index.html";
  if (path === "sw.js" || path.startsWith("b/")) return;
  e.respondWith(serve(path, e.request));
});
