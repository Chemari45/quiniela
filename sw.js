const CACHE='quiniela-v18';
const ASSETS=['./','index.html','app.css?v=18','app.js?v=18','sync.js?v=18','manifest.webmanifest','icon.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(url.pathname.endsWith('data/jornada.json')){e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));return;}
  if(/\.(?:html|js|css)(?:\?|$)/.test(url.pathname+url.search)||url.pathname.endsWith('/quiniela/')){
    e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(CACHE).then(k=>k.put(e.request,c));return r;}).catch(()=>caches.match(e.request)));return;}
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});
