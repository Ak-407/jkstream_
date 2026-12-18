const cacheName='jk-mobile-v1';
const files=['app.html','icon.png','manifest.webmanifest','/static/fonts/plus-jakarta-sans.woff2','/static/dal-lake.webp','/static/logo.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
 if(!files.some(x=>new URL(x,self.location).href===e.request.url)) return;
 e.respondWith((async()=>{
  const cache=await caches.open(cacheName);
  try{
    const res=await fetch(e.request);
    if(res.ok){await cache.put(e.request,res.clone());return res}
    return (await cache.match(e.request))||res;
  }catch{return (await cache.match(e.request))||Response.error()}
 })());
});
