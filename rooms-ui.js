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
const timerOptions=[30,60,90,0];
const timerLabel=seconds=>seconds?'每步 '+seconds+' 秒':'不限时';
function timerField(){
 const saved=read('caravan.timer.v1',60),secs=timerOptions.includes(saved)?saved:60;
 return '<label>建房时限<select id="room-clock">'+timerOptions.map(n=>'<option value="'+n+'" '+(n===secs?'selected':'')+'>'+timerLabel(n)+'</option>').join('')+'</select></label>'+
  '<small id="clock-help" class="clock-help">'+clockHelp(secs)+'</small>';
}
function clockHelp(secs){
 return secs?'每人每局两次加时，每次续 '+secs+' 秒。用完再超时，自动代打一步。':'不限思考时间，等双方手动出牌。';
}
function waitingNote(r){
 return r.mode==='market'?'把链接发给朋友。双方准备好才开始轮选。':'把链接发给一位朋友。好友入座后先核对双方牌组，准备好再发牌。';
}
function setHostMode(mode){
 const join=$('join-code'),clock=$('room-clock');
 if(!join||!clock||net.busy)return;
 join.dataset.host=mode;
 const tabs=one('.mode-tabs',panel);
 for(const b of all('button',tabs))b.setAttribute('aria-pressed',String(b.dataset.do==='mode-'+mode));
 $('host-mode-help').hidden=mode!=='market';
 $('host-mode-help').textContent=mode==='market'?'同池 4 轮，每人从相同的 6 张底牌选到 30 张。'+marketTiming(+clock.value):'';
 $('clock-help').textContent=clockHelp(+clock.value);
 reflectInvite(join);
}
function reflectInvite(field){
 if(field!==$('join-code'))return;
 const code=net.parseCode(field.value);
 const cfg=code&&code===field.preview?.code?field.preview:null;
 const el=$('room-mode-info'),invite=!$('room-clock');
 const market=cfg?.mode==='market';
 const own=field.dataset.host!=='market';
 $('room-deck').parentElement.hidden=invite?(!cfg||market):!own&&(!cfg||market);
 el.hidden=!code;
 el.textContent=!code?'':!cfg?'正在核对房间模式…':
  (market?'公路集市 · '+timerLabel(cfg.turnSeconds)+'。入座后双方准备，再轮选组牌。'+marketTiming(cfg.turnSeconds):
   '标准对局 · '+timerLabel(cfg.turnSeconds)+'。入座后牌组锁定，双方核对牌组后准备发牌。');
}
async function inspectInvite(field){
 const code=net.parseCode(field.value);
 if(!code){field.lookup=null;field.preview=null;reflectInvite(field);return null}
 if(field.preview?.code===code)return field.preview;
 if(field.lookup?.code!==code)field.lookup={code,promise:net.describe(code)};
 reflectInvite(field);
 try{
   const info=await field.lookup.promise;
   if(!panel.open||field!==$('join-code')||net.parseCode(field.value)!==code)return null;
   field.preview={code,...info};
   reflectInvite(field);
   return field.preview;
 }catch(e){
   if(field===$('join-code')&&net.parseCode(field.value)===code){
     field.lookup=null;
     $('room-mode-info').textContent=e.message;
     if(e.status===501)$('room-error').innerHTML=offlineLink(code);
   }
   return null;
 }
}
function setupRoom(code=''){
 if(location.protocol==='file:'){
   openBox('好友联机','<p class="message">本地文件支持离线练习。请打开在线版创建房间，或加入朋友的牌局。</p>'+offlineLink(code),{kind:'narrow'});
   return;
 }
 const name=read('caravan.name.v1','');
 const slots=pref.slots.map((d,i)=>d.cards?'<option value="'+i+'" '+(i===pref.active?'selected':'')+'>'+text(d.label)+' · '+d.cards.length+' 张</option>':'').join('');
 const recent=net.getSeats().slice(0,3);
 const recentList=recent.length&&!code?'<div class="recent-rooms"><small>最近的房间</small>'+
   recent.map(x=>'<button data-do="reconnect-'+x.code+'" class="bare">'+net.format(x.code)+'</button>').join('')+'</div>':'';
 const content='<div class="join-form">'+
   (code?'':modeTabs('classic')+'<small id="host-mode-help" class="host-mode-help" hidden></small>')+
   '<label>昵称<input id="player-name" maxlength="12" autocomplete="off" placeholder="选填，默认显示房主或来客" value="'+text(typeof name==='string'?name:'')+'"></label>'+
   '<label>本局牌组<select id="room-deck">'+slots+'</select></label>'+
   (!code?timerField()+btn('host-room','创建双人房间','players','primary')+'<div class="or"><span>或加入已有房间</span></div>':'')+
   '<div class="code-input"><input id="join-code" aria-label="房间码或邀请链接" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="512" placeholder="粘贴邀请链接或输入房间码" value="'+(code?net.format(code):'')+'">'+
   btn('join-room',code?'确认加入':'加入','',code?'primary':'')+'</div>'+
   '<div id="room-mode-info" aria-live="polite" hidden></div><div id="room-error" class="room-error" role="alert"></div>'+recentList+
   '<small>双方牌组公开，手牌与抽牌顺序保密。房间闲置 24 小时后过期，原浏览器可重进。</small></div>';
 openBox(code?'加入好友的房间':'好友联机',content,{kind:'narrow room-setup',dismiss:()=>net.setLink('')});
 const input=$('join-code');
 input.addEventListener('input',()=>{input.preview=null;$('room-error').textContent='';inspectInvite(input)});
 $('room-clock')?.addEventListener('change',()=>setHostMode(input.dataset.host));
 if(code){inspectInvite(input);one('[data-do="join-room"]').focus({preventScroll:true})}
 else setHostMode('classic');
}
async function enterRoom(action,code='',confirmed=false){
 if(net.busy||net.current)return;
 if(action==='join'){
   code=net.parseCode($('join-code')?.value);
   if(!code){roomNotice('请输入 10 位房间码，也可以粘贴完整邀请链接。');return}
 }
 const input=$('join-code');
 const returning=action==='join'&&net.getSeats().some(s=>s.code===code&&!s.pending);
 let mode=input?.dataset.host||'classic';
 if(action==='join'&&!returning){
   const preview=await inspectInvite(input);
   if(!preview||net.busy||net.current||input!==$('join-code')||!panel.open)return;
   mode=preview.mode;
 }
 const name=($('player-name')?.value||'').trim();
 const index=Number($('room-deck')?.value??pref.active),deck=pref.slots[index]?.cards;
 const secs=Number($('room-clock')?.value??60);
 const turnSeconds=action==='create'?secs:undefined;
 if(!confirmed&&mode==='classic'&&action!=='state'&&!returning){
   const invite=!$('room-clock'),entered=$('join-code')?.value||'';
   const reopen=saved=>{
     setupRoom(invite?code:'');
     $('player-name').value=name;
     $('room-deck').value=String(saved?pref.active:index);
     $('join-code').value=entered;
     if($('room-clock')){$('room-clock').value=String(secs);setHostMode(input.dataset.host)}
     if(entered)inspectInvite($('join-code'));
   };
   if(defaultPrompt(index,()=>{reopen(false);enterRoom(action,code,true)},reopen))return;
 }
 if(action==='create'&&timerOptions.includes(turnSeconds))store('caravan.timer.v1',turnSeconds);
 if(action!=='state')store('caravan.name.v1',name);
 if(!panel.open)openBox('正在重连','<p class="message">正在取回房间与席位…</p>',{kind:'narrow',lock:true});
 panel.dataset.lock='true';
 const field=$('room-error');
 if(field){field.textContent='正在连接房间…';field.classList.add('pending')}
 const controls=all('button,input,select',panel);
 for(const b of controls)b.disabled=true;
 try{
   await net.enter(action,{code,name,mode,deck:mode==='market'?undefined:deck,turnSeconds});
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
function reviewLineups(r){
 const ready=r.requests[0],lot=r.lastLot;
 const last=lot?'<p class="lot-final">'+(lot.p?'对方':'我方')+(lot.automatic?'超时随机拿到':'拿到')+'最后一包 · '+lot.number+' 号　'+text(lot.cards)+'</p>':'';
 const state=(i)=>'<span>'+text(r.names[i])+'<small class="'+(r.requests[i]?'mint':'muted')+'">'+(r.requests[i]?'已准备':'未准备')+'</small></span>';
 const title=(r.mode==='market'?'公路集市':'标准对局')+' · '+timerLabel(r.turnSeconds);
 showReview(title,
   '<p>'+(r.mode==='market'?'轮选完成，各有 30 张。':'牌组已锁定。')+'双方准备后发牌，'+(r.number?'本局交换先手。':'首局随机先手。')+
   (r.turnSeconds?'每人两次加时，用完再超时自动代打。':'')+'</p>'+
   '<div class="ready-names">'+state(0)+state(1)+'</div>'+last,r.lineups,
   '<div class="ready-foot"><span id="review-status" role="status"></span>'+
   btn('ready',ready?'取消准备':'准备好了',ready?'back':'check',ready?'':'primary')+'</div>'+
   (!r.seat?'<button class="bare stop-room" data-do="close-room">关闭房间</button>':''),r.myDraftCode);
}
function lobby(){
 navigate('lobby');
 const r=net.current;
 if(r.stage==='brief'){marketBrief(r);return}
 if(r.lineups?.[1]){reviewLineups(r);return}
 const share=typeof navigator.share==='function'&&matchMedia('(pointer: coarse)').matches;
 const links=share?'<div class="share-actions">'+btn('copy-link','复制链接','link')+btn('share-link','分享邀请','players','primary')+'</div>':btn('copy-link','复制邀请链接','link','primary');
 ui.innerHTML='<main class="lobby"><section class="lobby-card">'+
   '<div class="spread"><button class="bare" data-do="home">'+icon('home')+'主菜单</button>'+soundBtn()+'</div>'+
   '<div class="lobby-emblem">'+use('chip')+'</div><h1>等待好友入座</h1>'+
   '<div class="seat-row">'+icon('players')+'<span>'+text(r.names[0])+'</span><i class="dotsep"></i>'+(r.mode==='market'?'公路集市 · 6 张底牌':r.deckSize+' 张牌')+'</div>'+
   '<div class="lobby-time">'+(r.mode==='market'?(r.turnSeconds?'选包 15 秒 · 出牌 '+timerLabel(r.turnSeconds):'轮选和出牌不限时'):timerLabel(r.turnSeconds)+(r.turnSeconds?'　·　每人 2 次加时，用完再超时代打':''))+'</div>'+
   '<button class="ticket" data-do="copy-code" title="点击复制房间码"><small>房间码</small><strong>'+net.format(r.code)+'</strong>'+icon('copy')+'</button>'+
   '<div class="invite-box"><input id="invite-url" aria-label="邀请链接" readonly value="'+text(net.inviteUrl(r.code))+'">'+links+'</div>'+
   '<p id="waiting-note" role="status">'+waitingNote(r)+'</p>'+
   '<div class="lobby-foot"><button class="bare" data-do="close-room">关闭房间</button><small>24 小时无操作后过期</small></div>'+
   '</section></main>';
 $('invite-url').addEventListener('focus',e=>e.target.select());
}
function restorePractice(){
 soloMarket=readMarket();
 g=R.restore(read('caravan.game.v3'));
 menu();
}
function leaveRoom(){
 if(net.busy)return;
 net.disconnect();
 restorePractice();
}
let clockJob=0,lastWarning='';
function clockMarkup(){
 if(!net.current?.deadline||R.done(g))return '';
 return '<span class="turn-clock" id="turn-clock" role="timer" aria-live="off"><i></i><strong></strong><em class="extension-bank"></em></span>';
}
function updateTurnClock(){
 clearTimeout(clockJob);
 const el=$('turn-clock'),left=net.remaining(),room=net.current;
 if(!el||left===null||!room?.turnSeconds){RADIO.warning(false);return}
 lineupClock();
 const secs=Math.ceil(left/1000),ourTurn=R.actor(g)===0;
 RADIO.warning(ourTurn&&secs>0&&secs<=5);
 const pct=Math.max(0,Math.min(1,left/(room.turnSeconds*1000)));
 const count=room.extensions?.[R.actor(g)]??0;
 const bank=one('.extension-bank',el);
 const bankText='加时 ×'+count;
 if(bank.textContent!==bankText)bank.textContent=bankText;
 bank.classList.toggle('spent',!count);
 const label=secs?secs+'s':net.offline?'离线':net.busy?'确认':count?'加时':'代打';
 const value=one('strong',el);
 if(value.textContent!==label){
   value.textContent=label;
   el.setAttribute('aria-label',(ourTurn?'我方':'对方')+(secs?'剩余 '+secs+' 秒，还有 '+count+' 次加时':'时间到，等待同步'));
 }
 el.classList.toggle('urgent',secs<=10);
 el.classList.toggle('final-seconds',secs>0&&secs<=5);
 const bar=one('.announcement');
 bar.style.setProperty('--time-left',pct.toFixed(4));
 bar.classList.toggle('urgent',secs<=10);
 el.style.setProperty('--angle',(360*pct).toFixed(1)+'deg');
 const key=room.code+'-'+room.revision+'-'+secs;
 if(secs>0&&secs<=5&&ourTurn&&!net.offline&&!net.busy&&!document.hidden&&lastWarning!==key){
   lastWarning=key;
   sound('tick');
 }
 if(secs)clockJob=setTimeout(updateTurnClock,document.hidden?900:120);
}
// The request occupies otherwise idle controls while the other player
// thinks. The recipient can keep a selected card and play it instead.
function undoPanel(){
 if(!net.current||R.done(g))return '';
 return '<div class="undo-offer" id="undo-offer" role="group" aria-label="对方申请悔牌" hidden>'+
   '<span>对方申请悔牌<small> · 本局双方共用一次</small></span>'+
   btn('undo-no','拒绝')+btn('undo-yes','同意','','primary')+'</div>';
}
function undoButton(){
 return '<button type="button" id="ask-undo" class="btn" data-do="ask-undo" title="申请撤回刚才的一步">'+icon('redo',16)+'<span></span></button>';
}
function undoStatus(room){
 const u=room.undo,el=$('ask-undo'),bar=$('undo-offer');
 const waiting=net.busy||net.offline;
 if(el){
   el.disabled=waiting||!u?.canAsk;
   const status=u?.usedBy!=null?'悔牌已用':u?.declined?'对方已拒绝':u?.pending===0?'等待同意':'申请悔牌';
   const label=one('span',el);
   if(label.textContent!==status)label.textContent=status;
 }
 if(bar){
   bar.hidden=u?.pending!==1;
   for(const b of all('button',bar))b.disabled=waiting;
 }
 const info=$('room-allowances');
 if(info){
   const time=room.extensions?'剩余加时 · 我方 '+room.extensions[0]+' 次 / 对方 '+room.extensions[1]+' 次。':'';
   const status=u?.usedBy!=null?'本局已由'+(u.usedBy?'对方':'我方')+'悔牌一次。':
     u?.pending!=null?'有一条悔牌申请等待回复，回牌桌查看。':'每局双方共用一次悔牌，须对方同意。';
   info.textContent=time+status;
 }
}
function requestUndo(){
 if(!net.current?.undo?.canAsk||net.offline||net.busy||!g.last)return;
 const expected=g;
 const note=(g.last.kind==='play'&&g.hand[0].length===5||g.last.kind==='discard')?'补到手的牌会放回牌库重新洗。':'';
 confirmBox('申请悔牌？',logText(g.last)+'。'+note+'双方每局合计只能悔牌一次。须对方同意，计时继续。下一步出牌后申请失效。','发送申请',()=>{
   if(g!==expected||!net.current?.undo?.canAsk){toast('对方已经行动，无法撤回。');return}
   net.send('undo-request');
 });
}
function answerUndo(accept){
 if(net.current?.undo?.pending===1&&!net.offline&&!net.busy)net.send('undo-answer',{accept});
}
function roomStatus(){
 const room=net.current;
 if(!room)return;
 if(room.market){marketStatus();return}
 updateTurnClock();undoStatus(room);
 const badge=$('net-badge');
 if(badge){
   badge.className='net-badge '+(net.offline?'lost':room.peerOnline?'live':'away');
   badge.textContent=net.offline?'重连中':room.peerOnline?'在线':'暂离';
 }
 const status=$('review-status');
 if(status)status.textContent=net.offline?'正在重新连接…':net.busy?'正在确认…':
   room.requests[0]?'正在等对方准备':room.requests[1]?'对方已准备':room.stage==='brief'?'等待双方准备':'核对好就可以准备了';
 const tag=$('waiting-note');
 if(tag)tag.textContent=net.offline?'正在重连。房间仍保留，请稍候。':waitingNote(room);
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
 for(const b of all('[data-do="draft-ready"],[data-do="ready"],[data-do="rematch"],[data-do="resign"],[data-do="close-room"]'))b.disabled=net.busy||net.offline;
}
function roomChanged(room,previous){
 const next=room.game;
 if(room.market){
   navigate('market');g=null;renderMarket(room.market);return;
 }
 if(!next){
   // Keep scroll position when the other player readies on a small screen.
   const reviewing=page==='lobby'&&previous?.lineups?.[1],scroll=window.scrollY;
   const keepClose=reviewing&&panel.open&&one('[data-do="accept"]',panel);
   const exporting=reviewing&&one('.rival-pack[open]',ui);
   if(keepClose)reviewLineups(room);else lobby();
   if(exporting)one('.rival-pack',ui)?.setAttribute('open','');
   if(reviewing)window.scrollTo(0,scroll);
   sound('room');return;
 }
 if(!previous?.game||room.number!==previous.number||page!=='game'){
   g=next;enterGame(!next.step);return;
 }
 const restored=previous.undo?.usedBy==null&&room.undo?.usedBy!=null;
 if(restored&&!R.done(next)){
   if(panel.open)closeBox(true);
   stopped();FX.clear();clearDrag();all('.flight').forEach(el=>el.remove());
   g=next;pick=null;table();
   toast(room.undo.usedBy?'已同意对方悔牌，本局机会已用。':'对方已同意悔牌，已撤回上一步。');
   sound('flip');return;
 }
 if(!R.done(next)&&next.step===g.step){
   // Only the clock or a pending request changed. Do not drop a held
   // card, rebuild the table, or restart animations while deciding.
   const actor=R.actor(g);
   if(room.extensions?.[actor]<previous.extensions?.[actor]){
     toast((actor?'对方':'我方')+'已加时，还剩 '+room.extensions[actor]+' 次。');
     sound('room');
   }
   if(room.undo?.pending===1&&previous.undo?.pending!==1)sound('room');
   if(room.undo?.pending===0&&previous.undo?.pending!==0)toast('已向对方申请悔牌。');
   if(room.undo?.declined&&!previous.undo?.declined)toast(g.last?.p===0?'对方拒绝了申请。':'已拒绝申请，可继续出牌。');
   roomStatus();return;
 }
 const updating=room.number===previous.number&&R.done(previous.game)&&R.done(next);
 const opened=panel.open&&panel.classList.contains('results');
 clearDrag();
 if(!updating&&panel.open&&(R.done(next)||panel.querySelector('[data-target-index]')||
   (panel.querySelector('[data-do="accept"]')&&(next.last?.automatic||next.step!==g.step))))closeBox(true);
 if(!updating&&next.step===g.step+1&&next.last){
   presentMove(next,next.last);
   if(next.last.automatic&&!R.done(next))toast(next.last.p?'对方超时，已自动代打':'本步超时，已自动代打。下一回合由你继续。');
 }else{
   stopped();g=next;pick=null;table(false,!updating);
   if(R.done(next)&&(!updating||opened))scoreBox();
   else if(updating&&room.requests[1])toast('对方邀请你再来一局');
 }
}
function drawSummary(room){
 const draws=room.number-(R.done(room.game)?0:1)-room.wins[0]-room.wins[1];
 return draws>0?'　·　平局 '+draws+' 场':'';
}
function matchStats(){
 const r=net.current;
 return '<div class="match-meta">第 '+r.number+' 局　·　累计胜场 '+r.wins.join(' ∶ ')+drawSummary(r)+'</div>'+
   (r.requests.some(Boolean)?'<p class="rematch-note">'+(r.requests[0]?'已邀请对方，等待回应…':'对方邀请你再来一局')+'</p>':'');
}
function rematchButtons(){
 const r=net.current;
 const ready=r.requests[0],label=ready?'取消邀请':r.requests[1]?'接受再战':r.mode==='market'?'重新轮选':'再来一局';
 return btn('dismiss','查看牌桌')+btn('home','主菜单','home')+btn('rematch',label,'redo',ready?'':'primary');
}
function roomInfo(){
 const room=net.current;
 if(!room)return;
 const left=Math.max(0,Math.ceil((room.expires-net.serverTime())/3600000));
 const textLine='房间 '+net.format(room.code)+'　·　第 '+room.number+' 局'+drawSummary(room);
 openBox('联机房间','<div class="room-summary"><p>'+textLine+'</p><div class="spread"><strong>'+text(room.names[0])+'</strong><span class="gold">'+room.wins.join(' ∶ ')+'</span><strong>'+text(room.names[1])+'</strong></div>'+
  '<p id="room-peer"></p><p id="room-allowances"></p><p class="room-time">'+timerLabel(room.turnSeconds)+'　·　'+clockHelp(room.turnSeconds)+'</p><p>返回主菜单会保留席位。请用原浏览器重进，剩余约 '+left+' 小时。每次出牌都会延长保留时间。</p></div>'+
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
   await navigator.share({title:'商队牌 · 好友联机',text:'来打一局商队牌吧！房间码 '+net.format(r.code),url:net.inviteUrl(r.code)});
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
 if(act==='draft-ready')net.send('draft-ready',{ready:!net.current.requests[0]});
 if(act==='ready')net.send('ready',{ready:!net.current.requests[0]});
 if(act==='ask-undo')requestUndo();
 if(act==='undo-yes'||act==='undo-no')answerUndo(act==='undo-yes');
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
