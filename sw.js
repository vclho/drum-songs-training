'use strict';
/* 讓練習室沒有網絡也開得到。每次更新換一個版本號，整套檔案一起換，不會新舊混用。
   影片另外由 room.js 存放。 */
const NAME='drumroom-233e3a3da10f',FILES=['./','room.css','room.js','icon.png','app.webmanifest','lesson.bin'];
const at=f=>new URL(f,self.registration.scope).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(NAME);
  await Promise.all(FILES.map(async f=>{
    const r=await fetch(at(f),{cache:'reload',credentials:'omit'});
    if(!r.ok)throw Error(f);
    await cache.put(at(f),r);
  }));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(/^drumroom-[0-9a-f]+$/.test(k)&&k!==NAME)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);u.hash=u.search='';
  const key=u.href===at('index.html')?at('./'):u.href;
  if(!FILES.some(f=>at(f)===key))return;
  e.respondWith(caches.open(NAME).then(c=>c.match(key)).then(r=>r||fetch(e.request)));
});
