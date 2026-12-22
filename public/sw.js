/* Cache only the public application shell and same-origin static assets.
   Identity, API responses, documents and sign-in routes are NEVER cached here.
   Field data and the outbox live in a separate PIN-encrypted IndexedDB vault. */
const CACHE='terrack-shell-v4';
const STATIC=/\.(?:js|css|woff2?|svg|png|ico|webmanifest)$/;
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const response=await fetch('/',{cache:'reload'});
  if(!response.ok||response.redirected||!(response.headers.get('content-type')||'').includes('text/html'))throw new Error('Application shell unavailable');
  const cache=await caches.open(CACHE);await cache.put('/',response);
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type!=='PREPARE_FIELD_ASSETS')return;
 event.waitUntil((async()=>{
  try{
   const cache=await caches.open(CACHE);
   if(!await cache.match('/'))throw new Error('Application shell unavailable');
   const urls=[...new Set(event.data.urls)].filter(value=>{
    const url=new URL(value,self.location.origin);
    return url.origin===self.location.origin&&!url.search&&STATIC.test(url.pathname)&&!url.pathname.startsWith('/api/');
   });
   await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
   event.ports[0]?.postMessage({ok:true});
  }catch{event.ports[0]?.postMessage({ok:false});}
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  // Only public shell caches are replaced. Never delete IndexedDB field outboxes.
  for(const name of await caches.keys())if((name.startsWith('terrack-shell-')||name.startsWith('terrafleet-shell-'))&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||
   /^\/(?:auth(?:\/|$)|login(?:\/|$)|superadmin(?:\/|$))/.test(url.pathname)||/signin|signout|callback/.test(url.pathname)||url.search||request.headers.has('RSC'))return;
 if(request.mode==='navigate'&&url.pathname==='/'){
  event.respondWith((async()=>{
   try{
    const response=await fetch(request);
    if(response.ok&&!response.redirected&&(response.headers.get('content-type')||'').includes('text/html'))
     await (await caches.open(CACHE)).put('/',response.clone());
    return response;
   }catch{
     return (await caches.match('/'))||new Response('Conéctate una vez para descargar Terrack.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
   }
  })());
 }else if(STATIC.test(url.pathname)){
  event.respondWith((async()=>{
   const cached=await caches.match(request);if(cached)return cached;
   const response=await fetch(request);
   if(response.ok&&!response.redirected)await (await caches.open(CACHE)).put(request,response.clone());
   return response;
  })());
 }
});
