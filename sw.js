const CACHE='pdrota-shell-20261226-v1';
const SCOPE=new URL(self.registration.scope);
const STATIC=['index.html','manifest.webmanifest','pdrota-icon.svg'].map(p=>new URL(p,SCOPE).href);
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(c=>c.addAll(STATIC)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pdrota-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
 const nav=req.mode==='navigate'&&(url.pathname===SCOPE.pathname||url.pathname===new URL('index.html',SCOPE).pathname);
 const key=nav?STATIC[0]:STATIC.find(p=>new URL(p).pathname===url.pathname);
 if(!key)return;
 // Only cache public static app assets, never sessions, API calls or student records.
 event.respondWith(fetch(req,{cache:'no-cache'}).then(res=>{
   if(res.ok&&res.type==='basic'){const copy=res.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(key,copy)));}
   return res;
 }).catch(()=>caches.match(key).then(r=>r||Response.error())));
});
