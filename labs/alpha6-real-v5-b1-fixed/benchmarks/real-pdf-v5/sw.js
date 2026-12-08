const cache='cupe-real-v5-shell-1-fixed';const paths=['./','./index.html','./lab.js','./samples.js','./worker.js','../codec-suite-v34/memory.js','../../src/pdf/v5/inspect.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(paths)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!paths.some(p=>new URL(p,self.location.href).href===e.request.url))return;e.respondWith(caches.open(cache).then(async c=>await c.match(e.request)||fetch(e.request)));});
