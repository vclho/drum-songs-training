'use strict';
/* 練習室門口。公開的檔案全部加密；要有私人連結（# 後面的鎖匙，不會傳到伺服器）和 6 位密碼才能解開。
   歌名、歌曲數目和影片大小都在加密的 lesson.bin 裡，解開之後才知道。 */
const $=id=>document.getElementById(id);
const release=JSON.parse($('release').textContent);
const STORE='drumroom-media',CHOICE='drumroom-film';
const enc=new TextEncoder(),dec=new TextDecoder();
const secret=location.hash.slice(1);
const valid=/^[A-Za-z0-9_-]{43}$/;
class Told extends Error{}          // 可以直接顯示給使用者看的訊息
let lesson=null,now=null;           // 解開了的內容；正在練習的歌和影片版本

for(let r=27;r<98;r+=6.4)$('grooves').insertAdjacentHTML('beforeend',`<circle r="${r}"/>`);
addEventListener('hashchange',()=>location.reload());
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});

if('serviceWorker' in navigator){
  const old=navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(()=>{});
  // 有新版而未開始練習，就換上新版
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(old&&!lesson&&!$('go').disabled&&!$('pin').value)location.reload()});
}

/* ---------- 密碼窗 ---------- */
const panes=[...document.querySelectorAll('.windows i')];
function light(){
  const n=$('pin').value.length,typing=document.activeElement===$('pin');
  panes.forEach((p,i)=>{p.classList.toggle('lit',i<n);p.classList.toggle('here',typing&&i===Math.min(n,5))});
}
$('pin').addEventListener('input',()=>{
  $('pin').value=$('pin').value.replace(/\D/g,'');
  $('message').textContent='';light();
});
for(const e of ['focus','blur'])$('pin').addEventListener(e,light);
/* 有些瀏覽器（例如 app 內建的）沒有離線儲存，那就每次下載 */
const storage=async()=>{try{return await caches.open(STORE)}catch{return null}};
const partOf=r=>r.url.slice(r.url.lastIndexOf('/media/')+1);
async function savedParts(){
  try{return new Set((await (await storage()).keys()).map(partOf))}catch{return new Set()}
}

/* ---------- 解密 ---------- */
const importKey=(raw,use)=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,use);
const unseal=(key,data,name)=>crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:enc.encode(name)},key,data.subarray(12));
async function get(path){
  for(let tries=0;;tries++){
    try{
      const r=await fetch(path,{credentials:'omit',referrerPolicy:'no-referrer'});
      if(!r.ok)throw Error('HTTP '+r.status);
      return new Uint8Array(await r.arrayBuffer());
    }catch{
      if(tries>1)throw new Told('下載失敗。請檢查網絡，或選擇已下載的影片版本。');
      await new Promise(go=>setTimeout(go,600*(tries+1)));
    }
  }
}
async function unlock(pin){          // 回傳 {key, songs:[{title, lines, artist, sky, art, page, films}]}
  const box=await get('lesson.bin');
  const base=await crypto.subtle.importKey('raw',enc.encode(secret+'\n'+pin),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:box.subarray(0,16),iterations:release.rounds,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['decrypt']);
  let open;
  try{open=JSON.parse(dec.decode(await unseal(key,box.subarray(16),'lesson')))}
  catch{throw new Told('密碼不正確，請再試一次。如果一直不成功，請由私人連結重新開啟。')}
  open.key=await importKey(Uint8Array.from(atob(open.key),c=>c.charCodeAt(0)),['decrypt']);
  return open;
}
/* 三段同時下載，加密原樣存在這部裝置；下次不用再下載，離線也可以用 */
async function film(key,parts,progress){
  const store=await storage(),out=[];
  const load=async path=>{
    const kept=await store?.match(path).catch(()=>null);
    if(kept)try{return await unseal(key,new Uint8Array(await kept.arrayBuffer()),path)}catch{}    // 存下來的壞了，重新下載
    const data=await get(path);
    let clear;
    try{clear=await unseal(key,data,path)}catch{throw new Told('下載的影片不完整，請再試一次。')}
    await store?.put(path,new Response(data)).catch(()=>{});
    return clear;
  };
  let next=0,done=0;
  const work=async()=>{while(next<parts.length){const i=next++;out[i]=await load(parts[i]);progress(++done/parts.length)}};
  await Promise.all([work(),work(),work()]);
  return new Blob(out,{type:'video/mp4'});
}
async function tidy(){
  const keep=new Set(lesson.songs.flatMap(s=>Object.values(s.films)).flatMap(f=>f.parts)),store=await storage();
  if(store)for(const r of await store.keys())if(!keep.has(partOf(r)))await store.delete(r);
}

/* ---------- 開門 ---------- */
window.lockRoom=()=>location.reload();
$('gate').onsubmit=async e=>{
  e.preventDefault();
  const go=$('go');
  if(go.disabled)return;
  go.disabled=true;$('message').textContent='';go.textContent='正在解鎖…';
  try{
    if(!crypto.subtle)throw new Told('請用 https 開頭的網址開啟練習室。');
    lesson=await unlock($('pin').value);
    navigator.storage?.persist?.().catch(()=>{});tidy().catch(()=>{});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('sun').animate([{rotate:'0deg'},{rotate:'-7deg',offset:.1},{rotate:'5deg',offset:.3},{rotate:'-3deg',offset:.52},{rotate:'1.5deg',offset:.75},{rotate:'0deg'}],{duration:1500,easing:'ease-out'});
    $('pin').value='';$('gate').hidden=true;buildShelf();openShelf();$('list').firstChild.focus({preventScroll:true});
  }catch(err){
    $('message').textContent=err instanceof Told?err.message:'未能開啟練習室，請重新載入這一頁再試。';
    if(!(err instanceof Told))console.error(err);
    $('pin').value='';light();panes[0].parentElement.classList.add('wrong');setTimeout(()=>panes[0].parentElement.classList.remove('wrong'),950);
    go.disabled=false;go.textContent='進入練習室';$('pin').focus();
  }
};

/* ---------- 選歌 ---------- */
const kind=()=>$('shelf').elements.film.value;
const bar=document.querySelector('meta[name=theme-color]'),plain=bar.content;       // 手機頂部狀態列的顏色，跟著那首歌的頁頂轉
const mb=n=>Math.round(n/1e6)+' MB';
function buildShelf(){
  for(const song of lesson.songs){
    const card=document.createElement('button'),art=new Image(),title=document.createElement('b'),by=document.createElement('span'),state=document.createElement('small');
    card.type='button';card.style.setProperty('--sky',song.sky);
    art.src='data:image/svg+xml,'+encodeURIComponent(song.art);art.alt='';
    for(const line of song.lines)title.append(Object.assign(document.createElement('span'),{textContent:line}));
    by.textContent=song.artist;card.append(art,title,by,state);card.onclick=()=>play(song,card);
    $('list').append(card);
  }
}
/* 每首歌右下角：正在練習的可以返回，其餘寫明要下載多少，或者已經可以離線使用 */
async function openShelf(){
  $('app')?.classList.add('away');bar.content=plain;$('cover').hidden=false;$('shelf').hidden=false;$('news').textContent='';
  const have=await savedParts();
  lesson.songs.forEach((song,i)=>{
    const card=$('list').children[i],f=song.films[kind()],here=now?.song===song&&now.kind===kind();
    if(card.classList.contains('busy'))return;
    card.classList.toggle('here',here);card.style.removeProperty('--done');
    card.lastChild.textContent=here?'練習中，按此返回':f.parts.every(p=>have.has(p))?'可離線使用':mb(f.bytes);
  });
}
window.openShelf=openShelf;
$('shelf').onchange=()=>{try{localStorage.setItem(CHOICE,kind())}catch{}openShelf()};
const enterPage=()=>{bar.content=now.song.sky;$('app').classList.remove('away');$('cover').hidden=true;$('app').contentWindow.focus()};
async function play(song,card){
  if(card.classList.contains('here')){enterPage();return}
  const all=[...$('shelf').querySelectorAll('button,input')],film0=kind(),state=card.lastChild;
  all.forEach(b=>{b.disabled=true});card.classList.add('busy');$('news').textContent='';state.textContent='載入影片 0%';
  try{
    const blob=await film(lesson.key,song.films[film0].parts,x=>{const n=Math.round(x*100)+'%';state.textContent='載入影片 '+n;card.style.setProperty('--done',n)});
    $('app')?.remove();now=null;                    // 先放走上一首歌，再開新的，手機記憶體才夠用
    const frame=document.createElement('iframe');
    frame.id='app';frame.title='鼓譜練習';frame.allow='autoplay; fullscreen; picture-in-picture; screen-wake-lock';frame.allowFullscreen=true;
    frame.film=blob;                              // 播放頁由這裡取影片，再自己分出有鼓和去鼓兩條聲軌
    frame.style.background=song.sky;frame.onload=()=>frame.contentWindow.focus();
    frame.srcdoc=song.page;
    document.body.append(frame);now={song,kind:film0};enterPage();
  }catch(err){
    if(!(err instanceof Told))console.error(err);
    card.classList.remove('busy');await openShelf();
    $('news').textContent=err instanceof Told?err.message:'未能開啟這首歌，請再試一次。';
  }finally{all.forEach(b=>{b.disabled=false});card.classList.remove('busy')}
}
$('pair').onsubmit=e=>{
  e.preventDefault();
  const key=$('link').value.trim().split('#').pop();
  if(valid.test(key))location.hash=key;else $('pairMessage').textContent='這不是完整的私人連結，請重新複製。';
};
if(valid.test(secret)){
  $('gate').hidden=false;
  let last;try{last=localStorage.getItem(CHOICE)}catch{}
  if(last==='full')$('shelf').elements.film.value=last;
  if(matchMedia('(hover:hover)').matches)$('pin').focus();
}else $('pair').hidden=false;
