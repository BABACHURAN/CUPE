const CACHE="cupe-lab-v010-profile-1";
const paths=["playground/","playground/index.html","playground/main.js","playground/smoke-worker.js","src/core/runtime.js","docs/assets/cupe-logo.svg","docs/assets/favicon.svg"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(paths.map(p=>new URL(p,self.registration.scope).href))).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("cupe-lab-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 if(event.request.method!=="GET"||!paths.some(p=>new URL(p,self.registration.scope).href===event.request.url))return;
 event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});
