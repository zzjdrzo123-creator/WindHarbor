'use strict';
/* The invitation is public to its recipients. Only a 192-bit private
   credential kept in this browser can reconnect an occupied seat. */
function makeRoomClient(events){
 const storageKey='caravan.seats.v1';
 const fallback='https://caravan.pri-chara.chatgpt.site/';
 const memory=new Map();
 const api='/api/room';
 let current=null,secret='',epoch=0,timer,busy=false,failures=0,polling=false;
 let retryCreate=null,lastChange=0,offset=0;
 // Server time projected onto a monotonic clock. Changing the system clock
 // cannot extend a turn. A fresh sample arrives on every successful poll.
 const tick=()=>typeof performance!=='undefined'?performance.now():Date.now();
 const serverTime=()=>tick()+offset;
 const remaining=()=>current?.deadline?Math.max(0,current.deadline-serverTime()):null;
 function parseCode(input){
   const raw=String(input||'').trim();
   const normalized=(raw.includes('#room=')?raw.split('#room=').pop():raw).replace(/[\s-]/g,'').toUpperCase();
   return /^[A-HJ-NP-Z2-9]{10}$/.test(normalized)?normalized:'';
 }
 function format(code){return code.slice(0,5)+'-'+code.slice(5)}
 function getSeats(){
   try{
     const items=JSON.parse(localStorage.getItem(storageKey)||'[]');
     if(Array.isArray(items))for(const x of items)
       if(x&&parseCode(x.code)===x.code&&x.code&&/^[a-f0-9]{48}$/.test(x.secret)&&x.expires>Date.now())
         memory.set(x.code,x);
   }catch{}
   for(const [code,x] of memory)if(x.expires<=Date.now())memory.delete(code);
   return [...memory.values()].sort((a,b)=>b.saved-a.saved);
 }
 function remember(x,remove=false){
   getSeats();
   if(remove)memory.delete(x.code);
   else memory.set(x.code,{code:x.code,secret,expires:x.serverNow?Date.now()+x.expires-x.serverNow:x.expires,saved:Date.now(),pending:!!x.pending});
   const items=[...memory.values()].sort((a,b)=>b.saved-a.saved).slice(0,12);
   try{localStorage.setItem(storageKey,JSON.stringify(items))}
   catch{events.notice('浏览器禁用了本地存储。请保留当前页面以免丢失席位。')}
 }
 function token(){
   return Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
 }
 function inviteUrl(code){
   const u=new URL(location.href);
   u.search='';u.hash='room='+format(code);
   return u.href;
 }
 function setLink(code){
   try{
     const url=new URL(location.href);
     url.hash=code?'room='+format(code):'';
     history.replaceState(null,'',url);
   }catch{}
 }
 function onlineError(status,message){return Object.assign(new Error(message),{status})}
 async function request(body,key){
   const sent=tick();
   const controller=new AbortController(),clock=setTimeout(()=>controller.abort(),11000);
   try{
     const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json','X-Caravan-Seat':key},
       cache:'no-store',redirect:'error',body:JSON.stringify(body),signal:controller.signal});
     if(!r.headers.get('content-type')?.includes('application/json'))throw onlineError(501,'当前页面没有房间服务，请打开在线版。');
     const data=await r.json();
     if(!r.ok)throw onlineError(r.status,data.error||'无法连接房间。');
     if(!data.closed&&(!parseCode(data.code)||!Number.isInteger(data.revision)))throw onlineError(502,'房间服务响应异常。');
     if(Number.isFinite(data.serverNow)){
       const received=tick();
       data.timeOffset=data.serverNow-(sent+received)/2;
     }
     return data;
   }catch(e){
     if(e.status)throw e;
     throw onlineError(0,'暂时连不上服务器，请检查网络后重试。');
   }finally{clearTimeout(clock)}
 }
 function schedule(delay){
   clearTimeout(timer);
   if(!current||busy)return;
   const waiting=!current.game||current.game.result||(current.game.turn??(current.game.starter+current.game.step)%2)===1;
   const idle=Date.now()-lastChange;
   // Slow idle rooms without delaying a submitted move. Visibility and
   // network recovery still trigger an immediate synchronization.
   const normal=document.hidden?12000:current.market?850:idle>300000?6500:waiting?(idle>60000?2500:950):3200;
   const left=remaining();
   const due=left==null?normal:Math.min(normal,Math.max(180,left+80));
   timer=setTimeout(sync,delay??(failures?Math.min(12000,900*2**failures):due));
 }
 function receive(next){
   if(current&&next.revision<current.revision)return;
   const previous=current;
   if(Number.isFinite(next.timeOffset))offset=next.timeOffset;
   failures=0;
   if(next.unchanged||previous?.revision===next.revision){
     if(current)current.peerOnline=next.peerOnline;
     events.status();
     return;
   }
   current=next;
   lastChange=Date.now();
   remember(next);
   events.changed(next,previous);
   events.status();
 }
 function disconnect(forget=false){
   epoch++;clearTimeout(timer);
   if(forget&&current)remember(current,true);
   current=null;secret='';busy=false;polling=false;failures=0;
   setLink('');
 }
 function handleFailure(error){
   if([401,403,404].includes(error.status)){
     disconnect(true);
     events.ended(error.message);
     return;
   }
   if(!error.status||error.status>=500)failures++;
   if(!failures||failures===1)events.notice(error.message);
   events.status();
 }
 async function sync(){
   if(!current||busy||polling)return;
   const myEpoch=epoch;
   polling=true;clearTimeout(timer);
   try{
     const next=await request({action:'state',code:current.code,revision:current.revision},secret);
     if(myEpoch===epoch&&!busy)receive(next);
   }catch(e){
     if(myEpoch===epoch&&!busy)handleFailure(e);
   }finally{
     if(myEpoch===epoch){polling=false;schedule()}
   }
 }
 async function describe(code){
   const x=await request({action:'info',code},token());
   return {mode:x.mode||'classic',turnSeconds:x.turnSeconds||0};
 }
 async function enter(action,{code,name,deck,turnSeconds,mode='classic'}={}){
   if(current||busy)return;
   const saved=code&&getSeats().find(s=>s.code===code);
   if(action==='state'&&!saved)throw onlineError(403,'请使用之前入座的浏览器。');
   const myEpoch=++epoch;
   busy=true;
   const draft=action==='create'?JSON.stringify([name,deck,turnSeconds,mode]):null;
   // Reuse the key when a creation response was lost. The server can then
   // return the already-created room instead of leaving an empty one behind.
   const key=saved?saved.secret:draft&&retryCreate?.draft===draft?retryCreate.key:token();
   if(saved&&!saved.pending)action='state';
   if(draft)retryCreate={draft,key};
   try{
     // A join must be recoverable even if the network drops after the
     // server reserves the seat but before the first response reaches us.
     secret=key;
     if(action==='join')remember({code,expires:Date.now()+86400000,pending:true});
     const data=await request({action,code,name,deck,mode,...(action==='create'?{turnSeconds}:{})},key);
     if(myEpoch!==epoch)return;
     busy=false;
     retryCreate=null;
     setLink(data.code);
     receive(data);
     schedule();
   }catch(err){
     if(myEpoch!==epoch)return;
     busy=false;
     if(draft&&err.status&&err.status<500)retryCreate=null;
     if(code&&[400,401,403,404,409,429].includes(err.status))remember({code},true);
     secret='';
     throw err;
   }
 }
 async function send(action,extra={}){
   if(!current||busy)return;
   const myEpoch=epoch;
   busy=true;clearTimeout(timer);events.status();
   try{
     const next=await request({action,code:current.code,revision:current.revision,...extra},secret);
     if(myEpoch!==epoch)return;
     busy=false;
     if(next.closed){
       disconnect(true);events.ended('房间已关闭。');
       return;
     }
     receive(next);
   }catch(e){
     if(myEpoch!==epoch)return;
     busy=false;handleFailure(e);
   }finally{
     if(myEpoch===epoch){events.status();schedule(100)}
   }
 }
 window.addEventListener('online',sync);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
 window.addEventListener('pageshow',sync);
 return {parseCode,format,inviteUrl,describe,enter,send,sync,remaining,serverTime,disconnect,fallback,getSeats,setLink,
   get current(){return current},get busy(){return busy},get offline(){return failures>0}};
}
