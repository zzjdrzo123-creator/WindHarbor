'use strict';
const net=makeRoomClient({
 changed:roomChanged,status:roomStatus,notice:roomNotice,
 ended:message=>{restorePractice();toast(message)}
});
function roomNotice(message){
 const status=panel.open?$('room-error'):null;
 if(status)status.textContent=message;
 else toast(message);
}
function offlineLink(code=''){
 const link=net.fallback+(code?'#room='+net.format(code):'');
 return '<a class="btn primary" href="'+text(link)+'" rel="noreferrer">打开联机版</a>';
}
function setupRoom(code=''){
 if(location.protocol==='file:'){
   openBox('好友联机','<p class="message">本地文件支持离线练习。请打开在线版创建房间，或加入朋友的牌局。</p>'+offlineLink(code),{kind:'narrow'});
   return;
 }
 const name=read('windharbor.name.v1','');
 const slots=pref.slots.map((d,i)=>d.cards?'<option value="'+i+'" '+(i===pref.active?'selected':'')+'>'+text(d.label)+' · '+d.cards.length+' 张</option>':'').join('');
 const recent=net.getSeats().slice(0,3);
 const recentList=recent.length&&!code?'<div class="recent-rooms"><small>最近的房间</small>'+
   recent.map(x=>'<button data-do="reconnect-'+x.code+'" class="bare">'+net.format(x.code)+'</button>').join('')+'</div>':'';
 const content='<div class="join-form">'+
   (code?'<p class="invite-intro">朋友邀请你对局，确认牌组后即可入座。</p>':'')+
   '<label>昵称<input id="player-name" maxlength="12" autocomplete="off" placeholder="选填，默认显示房主或来客" value="'+text(typeof name==='string'?name:'')+'"></label>'+
   '<label>本局牌组<select id="room-deck">'+slots+'</select></label>'+
   (!code?btn('host-room','创建双人房间','players','primary')+'<div class="or"><span>或加入已有房间</span></div>':'')+
   '<div class="code-input"><input id="join-code" aria-label="房间码或邀请链接" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="512" placeholder="粘贴邀请链接或输入房间码" value="'+(code?net.format(code):'')+'">'+
   btn('join-room',code?'确认加入':'加入','',code?'primary':'')+'</div>'+
   '<div id="room-error" class="room-error" role="alert"></div>'+recentList+
   '<small>仅限两人。房间在最后一次操作 24 小时后过期。用原浏览器可以重进。</small></div>';
 openBox(code?'加入好友的房间':'好友联机',content,{kind:'narrow room-setup',dismiss:()=>net.setLink('')});
 if(code)one('[data-do="join-room"]').focus({preventScroll:true});
}
async function enterRoom(action,code=''){
 if(net.busy||net.current)return;
 if(action==='join'){
   code=net.parseCode($('join-code')?.value);
   if(!code){roomNotice('请输入 10 位房间码，也可以粘贴完整邀请链接。');return}
 }
 const name=($('player-name')?.value||'').trim();
 const deck=pref.slots[Number($('room-deck')?.value??pref.active)]?.cards;
 if(action!=='state')store('windharbor.name.v1',name);
 if(!panel.open)openBox('正在重连','<p class="message">正在取回房间与席位…</p>',{kind:'narrow',lock:true});
 panel.dataset.lock='true';
 const field=$('room-error');
 if(field){field.textContent='正在连接房间…';field.classList.add('pending')}
 const controls=all('button,input,select',panel);
 for(const b of controls)b.disabled=true;
 try{
   await net.enter(action,{code,name,deck});
 }catch(e){
   panel.dataset.lock='false';
   if(action==='state')setupRoom(e.status===404?'':code);
   for(const b of controls)b.disabled=false;
   const line=$('room-error');
   if(line){
     line.classList.remove('pending');
     line.textContent=e.message;
     if(e.status===501)line.insertAdjacentHTML('beforeend',offlineLink(code));
   }else toast(e.message);
 }
}
function lobby(){
 navigate('lobby');
 const r=net.current;
 const share=typeof navigator.share==='function'&&matchMedia('(pointer: coarse)').matches;
 const links=share?'<div class="share-actions">'+btn('copy-link','复制链接','link')+btn('share-link','分享邀请','players','primary')+'</div>':btn('copy-link','复制邀请链接','link','primary');
 ui.innerHTML='<main class="lobby">'+edge+'<section class="lobby-card">'+
   '<div class="spread"><button class="bare" data-do="home">'+icon('home')+'主菜单</button>'+soundBtn()+'</div>'+
   '<div class="lobby-emblem">'+use('compass')+'</div><h1>等待好友入座</h1>'+
   '<div class="seat-row">'+icon('players')+'<span>'+text(r.names[0])+'</span><i class="dotsep"></i>'+r.deckSize+' 张牌</div>'+
   '<button class="ticket" data-do="copy-code" title="点击复制房间码"><small>房间码</small><strong>'+net.format(r.code)+'</strong>'+icon('copy')+'</button>'+
   '<div class="invite-box"><input id="invite-url" aria-label="邀请链接" readonly value="'+text(net.inviteUrl(r.code))+'">'+links+'</div>'+
   '<p id="waiting-note" role="status">把链接发给一位朋友。对方加入后自动开局，首局随机先手。</p>'+
   '<div class="lobby-foot"><button class="bare" data-do="close-room">关闭房间</button><small>24 小时无操作后过期</small></div>'+
   '</section></main>';
 $('invite-url').addEventListener('focus',e=>e.target.select());
}
function restorePractice(){
 g=R.restore(read('windharbor.game.v3'));
 menu();
}
function leaveRoom(){
 if(net.busy)return;
 net.disconnect();
 restorePractice();
}
function roomStatus(){
 const room=net.current;
 if(!room)return;
 const badge=$('net-badge');
 if(badge){
   badge.className='net-badge '+(net.offline?'lost':room.peerOnline?'live':'away');
   badge.textContent=net.offline?'重连中':room.peerOnline?'在线':'暂离';
 }
 const tag=$('waiting-note');
 if(tag)tag.textContent=net.offline?'正在重连。房间仍保留，请稍候。':'把链接发给一位朋友。对方加入后自动开局，首局随机先手。';
 const board=one('.room');
 if(board){
   board.classList.toggle('syncing',net.busy||net.offline);
   board.setAttribute('aria-busy',String(net.busy));
   const guidance=$('guidance');
   if(guidance&&!one('.around')){
     const hint=prompt();
     if(guidance.textContent!==hint)guidance.textContent=hint;
   }
 }
 const peer=$('room-peer');
 if(peer)peer.textContent=net.offline?'网络中断，正在重连':room.peerOnline?'对方在线':'对方暂离，可用原浏览器重进';
 for(const b of all('[data-do="rematch"],[data-do="resign"],[data-do="close-room"]'))b.disabled=net.busy||net.offline;
}
function roomChanged(room,previous){
 const next=room.game;
 if(!next){lobby();return}
 if(!previous?.game||room.number!==previous.number||page!=='game'){
   g=next;enterGame(!next.step);return;
 }
 const updating=room.number===previous.number&&R.done(previous.game)&&R.done(next);
 const opened=panel.open&&panel.classList.contains('results');
 clearDrag();
 if(!updating&&panel.open&&(R.done(next)||panel.querySelector('[data-target-index]')))closeBox(true);
 if(!updating&&next.step===g.step+1&&next.last){
   presentMove(next,next.last);
 }else{
   stopped();g=next;pick=null;table(false,!updating);
   if(R.done(next)&&(!updating||opened))scoreBox();
   else if(updating&&room.requests[1])toast('对方邀请你再来一局');
 }
}
function matchStats(){
 const r=net.current;
 return '<div class="match-meta">第 '+r.number+' 局　·　累计胜场 '+r.wins.join(' ∶ ')+'</div>'+
   (r.requests.some(Boolean)?'<p class="rematch-note">'+(r.requests[0]?'已邀请对方，等待回应…':'对方邀请你再来一局')+'</p>':'');
}
function rematchButtons(){
 const r=net.current;
 const ready=r.requests[0],label=ready?'取消邀请':r.requests[1]?'接受再战':'再来一局';
 return btn('dismiss','查看牌桌')+btn('home','主菜单','home')+btn('rematch',label,'redo',ready?'':'primary');
}
function roomInfo(){
 const room=net.current;
 if(!room)return;
 const left=Math.max(0,Math.ceil((room.expires-Date.now())/3600000));
 const textLine='房间 '+net.format(room.code)+'　·　第 '+room.number+' 局';
 openBox('联机房间','<div class="room-summary"><p>'+textLine+'</p><div class="spread"><strong>'+text(room.names[0])+'</strong><span class="gold">'+room.wins.join(' ∶ ')+'</span><strong>'+text(room.names[1])+'</strong></div>'+
  '<p id="room-peer"></p><p>返回主菜单会保留席位。请用原浏览器重进，剩余约 '+left+' 小时。每次出牌都会延长保留时间。</p></div>'+
  '<div id="room-error" class="room-error" role="status"></div><div class="cluster end">'+
  (!R.done(g)?btn('resign','认输','','warn'):(!room.seat?btn('close-room','关闭房间','','warn'):''))+
  btn('home','主菜单','home')+btn('dismiss','回牌桌','','primary')+'</div>',{kind:'narrow'});
 roomStatus();
}
async function copyInvite(onlyCode){
 const r=net.current;
 if(!r)return;
 const payload=onlyCode?net.format(r.code):net.inviteUrl(r.code);
 try{
   await navigator.clipboard.writeText(payload);
   toast(onlyCode?'已复制房间码':'邀请链接已复制，发给朋友即可');
 }catch{
   const input=$('invite-url');
   if(!input)return;
   input.focus();
   if(onlyCode)input.setSelectionRange(input.value.length-payload.length,input.value.length);
   else input.select();
   toast(onlyCode?'已选中房间码，请手动复制':'已选中邀请链接，请手动复制');
 }
}
async function shareInvite(){
 const r=net.current;
 if(!r||r.game)return;
 try{
   await navigator.share({title:'风港 · 好友联机',text:'来风港打一局商队牌吧！房间码 '+net.format(r.code),url:net.inviteUrl(r.code)});
 }catch(e){
   if(e.name!=='AbortError'&&net.current===r)toast('暂时无法分享，请点「复制链接」发给朋友。');
 }
}
function roomAction(act){
 if(act==='multiplayer'){setupRoom();return}
 if(act==='resume-room'||act.startsWith('reconnect-')){
   const code=act==='resume-room'?net.getSeats()[0]?.code:net.parseCode(act.slice(10));
   if(code)enterRoom('state',code);else setupRoom();
   return;
 }
 if(act==='host-room'){enterRoom('create');return}
 if(act==='join-room'){enterRoom('join');return}
 if(!net.current)return;
 if(act==='room-info')roomInfo();
 if(act==='share-link')shareInvite();
 if(act==='copy-link'||act==='copy-code')copyInvite(act==='copy-code');
 if(act==='rematch')net.send('rematch',{ready:!net.current.requests[0]});
 if(act==='resign')confirmBox('确定认输？','认输后本局由对方获胜。你们仍可以在同一房间再来一局。','确认认输',()=>net.send('resign'));
 if(act==='close-room')confirmBox('关闭这个房间？','之前发出的链接将失效。双方都不能再回到这个房间。','关闭房间',()=>net.send('close'));
}
panel.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.id==='join-code'){e.preventDefault();enterRoom('join')}
});
function incoming(){
 if(page!=='home'||net.current||net.busy)return;
 if(!location.hash.startsWith('#room='))return;
 const code=net.parseCode(location.hash);
 if(code&&net.getSeats().some(s=>s.code===code))enterRoom('state',code);
 else{
   setupRoom(code);
   if(!code)roomNotice('邀请链接不完整，请输入朋友发来的房间码。');
 }
}
window.addEventListener('hashchange',incoming);
setMotion();
menu();
incoming();
