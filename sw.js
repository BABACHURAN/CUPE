const CACHE="cupe-lab-v020-image-6-ui1";
const paths=["image-lab/","image-lab/index.html","image-lab/lab.js","image-lab/worker.js","src/image/sauvola.js","src/image/inspect.js","src/image/png.js","playground/","playground/index.html","playground/lab-v2.js","playground/smoke-worker.js?v=2","src/core/runtime.js","docs/assets/cupe-logo.svg","docs/assets/favicon.svg","labs/shared/lab.css"];
const urls=paths.map(p=>new URL(p,self.registration.scope).href);
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(async cache=>{for(const url of urls){const response=await fetch(url,{cache:"reload"});if(!response.ok)throw Error("Cache install failed: "+url);await cache.put(url,response);}}).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("cupe-lab-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 if(event.request.method!=="GET"||!urls.includes(event.request.url))return;
 event.respondWith(caches.open(CACHE).then(async cache=>{
 if(event.request.mode==="navigate"){try{const response=await fetch(event.request,{cache:"no-cache"});if(response.ok)return response;}catch{}}
 return (await cache.match(event.request))||fetch(event.request);
 }));
});