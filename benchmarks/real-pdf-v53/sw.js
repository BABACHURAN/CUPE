const cache='cupe-real-v53-shell-1';const paths=['./','./index.html','./lab.js','./samples.js','./worker.js','./image-worker.js','../../src/pdf/v5/edge-tone.js','../../src/pdf/v5/embedded.js','../../src/pdf/v5/exact-palette.js','../../src/pdf/v5/residual-layers.js','../../src/pdf/v4/mrc.js','../codec-suite-v34/memory.js','../../src/pdf/v5/inspect.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(paths)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!paths.some(p=>new URL(p,self.location.href).href===e.request.url))return;e.respondWith(caches.open(cache).then(async c=>await c.match(e.request)||fetch(e.request)));});
