'use strict';
const R=makeRules(), AI=makeBot(R), A=makeArt();
const {icon,use,front,back}=A;
const $=id=>document.getElementById(id), one=(q,n=document)=>n.querySelector(q), all=(q,n=document)=>[...n.querySelectorAll(q)];
const ui=$('root'),panel=$('overlay'), levels=['简单','普通','困难'], names=['水手','船长','领航员'];
const text=x=>String(x).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const by=(a,b)=>R.pool[a].r-R.pool[b].r||R.pool[a].s-R.pool[b].s||a-b;
const arr=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const icoBtn=(id,label,s)=>'<button class="round" data-do="'+id+'" title="'+label+'" aria-label="'+label+'">'+icon(s)+'</button>';
const btn=(id,label,s='',cls='')=>'<button class="btn '+cls+'" data-do="'+id+'">'+(s?icon(s):'')+label+'</button>';
const mini=(label,content)=>'<div><small>'+label+'</small><strong>'+content+'</strong></div>';
const divider='<div class="fleur"><i></i></div>';
const emptyCard=(alt=false,cls='')=>'<span class="card '+cls+'">'+back(alt)+'</span>';
const frontCard=id=>'<span class="card">'+front(R.pool[id])+'</span>';
const edge='<div class="frame" aria-hidden="true">'+arr(4,()=>'<svg viewBox="0 0 70 70" class="orn" stroke="currentColor" fill="none"><path d="M1 60V1H60M6 42V19L19 6H42M6 12L12 6M1 27L12 16L17 16L17 12L27 1"/><path d="M1 1H9L1 9Z M0 53L3 56L0 60L-3 56ZM53 0L56 3L60 0L56 -3Z" fill="currentColor"/></svg>')+'</div>';
$('vector-library').innerHTML=A.defsHtml;
one('.sparkles').innerHTML=arr(40,()=>'<i style="--time:'+(6+Math.random()*8)+'s;--delay:-'+Math.random()*15+'s;--size:'+(1+Math.random()*2)+'px;left:'+Math.random()*99+'%;top:'+(6+Math.random()*99)+'%"></i>');
let persist=true;
function read(id,def=null){
 try{let x=localStorage.getItem(id);return x==null?def:JSON.parse(x)}catch{return def}
}
function store(id,value){
 try{if(value==null)localStorage.removeItem(id);else localStorage.setItem(id,JSON.stringify(value));return true}catch{
  persist=false;toast('本地保存不可用，本次更改仅在当前页面有效');return false;
 }
}
function loadProfile(){
 const old=read('windDeck'),legacy=R.checkDeck(old)?R.base():old;
 const p=read('windharbor.prefs.v2')||{};
 const a=Array.isArray(p.slots)?p.slots.slice(0,4):[];
 let slots=Array.from({length:4},(_,i)=>a[i]&&!R.checkDeck(a[i].cards)?{label:String(a[i].label||'牌组 '+(i+1)).slice(0,14),cards:a[i].cards}:
  {label:i?'牌组 '+(i+1):'常用牌组',cards:i?null:legacy});
 let active=Number.isInteger(p.active)&&slots[p.active]?.cards?p.active:0;
 let level=p.level??read('windLevel',1);
 return {active,slots,level:[0,1,2].includes(level)?level:1,
   sound:p.sound!==false,fast:!!p.fast,motion:p.motion??!matchMedia('(prefers-reduced-motion: reduce)').matches};
}
let pref=loadProfile(),g=R.restore(read('windharbor.game.v3'));
let page='home',pick=null,choices=[],resumePanel=null,toastTimer,session=0,job=0,draft=null,ear=null;
function setMotion(){
 document.body.classList.toggle('still',!pref.motion);
 document.documentElement.style.setProperty('--speed',pref.motion?'.18s':'0ms');
}
function savePref(){store('windharbor.prefs.v2',pref);setMotion()}
function saveMatch(){if(!net.current)store('windharbor.game.v3',g?R.save(g):null)}
function toast(s){
 clearTimeout(toastTimer);$('notice').textContent=s;$('notice').classList.add('visible');
 toastTimer=setTimeout(()=>$('notice').classList.remove('visible'),2900);
}
// Brief noise envelopes for paper, buttons and the wooden table. No media downloads.
function sound(which='tap'){
 if(!pref.sound)return;
 try{
  if(!ear)ear=new (window.AudioContext||window.webkitAudioContext)();
  if(ear.state==='suspended')ear.resume().catch(()=>{});
  const conf={tap:[.054,.032,790,0],shuffle:[.13,.048,4200,0],piece:[.084,.075,430,0],drop:[.16,.06,2300,0],flip:[.102,.07,2800,0]};
  let [dur,gain,fr]=conf[which]||conf.tap;
  let n=Math.floor(ear.sampleRate*dur),buf=ear.createBuffer(1,n,ear.sampleRate),ch=buf.getChannelData(0);
  for(let i=0;i<n;i++)ch[i]=(Math.random()*2-1)*Math.sin((i/n)**.58*Math.PI);
  let src=ear.createBufferSource(),f=ear.createBiquadFilter(),gainNode=ear.createGain();
  src.buffer=buf;f.type='lowpass';f.frequency.value=fr;gainNode.gain.value=gain;
  src.connect(f).connect(gainNode).connect(ear.destination);src.start();
 }catch{}
}
function stopped(){
 session++;clearTimeout(job);
}
function navigate(to){
 stopped();clearDrag();page=to;document.body.dataset.page=page;pick=null;
 if(panel.open)panel.close();resumePanel=null;
 all('.flight').forEach(el=>el.remove());window.scrollTo(0,0);
}
function openBox(title,body,config={}){
 stopped();clearDrag();
 resumePanel=config.dismiss||null;
 panel.className=config.kind||'';
 panel.innerHTML='<div class="modal-body"><div class="spread dialog-heading"><h2 id="dialog-title">'+title+'</h2>'+
   (config.lock?'':icoBtn('dismiss','关闭','close'))+'</div>'+body+'</div>';
 panel.dataset.lock=!!config.lock;
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;
}
function closeBox(silent=false){
 if(panel.open)panel.close();let f=resumePanel;resumePanel=null;
 if(!silent){
   if(f)f();else if(page==='game')schedule();
 }
}
function dismiss(){if(panel.dataset.lock!=='true')closeBox()}
let confirmAction=null;
function confirmBox(title,description,label,action){
 confirmAction=action;
 openBox(title,'<p class="message">'+description+'</p><div class="cluster end">'+btn('dismiss','取消')+btn('accept',label,'','primary')+'</div>',{kind:'narrow'});
}
function soundBtn(){return icoBtn('volume',pref.sound?'关闭音效':'开启音效',pref.sound?'sound':'mute')}
function settingsContent(){
 const toggle=(field,label,desc)=>'<button class="setting spread" role="switch" aria-checked="'+pref[field]+'" data-toggle="'+field+'"><span><b>'+label+'</b><small>'+desc+'</small></span><i></i></button>';
 return toggle('sound','操作音效','洗牌、落牌与按钮声音')+
  toggle('motion','动态效果','界面过渡和出牌动画')+
  toggle('fast','快速对局','缩短电脑出牌前的等待')+
  '<div class="cluster end">'+btn('full',document.fullscreenElement?'退出全屏':'进入全屏','full')+btn('dismiss','完成','check','primary')+'</div>';
}
function settings(){openBox('设置','<div id="preferences">'+settingsContent()+'</div>',{kind:'narrow'})}
function syncSound(){
 let v=one('[data-do="volume"]',ui);if(v)v.outerHTML=soundBtn();
}
function toggleSetting(name){
 pref[name]=!pref[name];savePref();if(name==='sound'&&pref.sound)sound('tap');syncSound();
 if($('preferences')){
  $('preferences').innerHTML=settingsContent();
  one('[data-toggle="'+name+'"]')?.focus({preventScroll:true});
 }
}
async function full(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{toast('浏览器未开启全屏，也可使用 F11')}
}
document.addEventListener('fullscreenchange',()=>{
 if($('preferences'))$('preferences').innerHTML=settingsContent();
});
function menu(){
 navigate('home');
 let resume=g&&!R.over(g),d=pref.slots[pref.active];
 const recent=net.getSeats()[0];
 ui.innerHTML='<main class="foyer">'+edge+
 '<div class="home-tools cluster">'+soundBtn()+icoBtn('full','切换全屏','full')+icoBtn('settings','设置','gear')+'</div>'+
 '<section class="home-stack stack"><div class="wordmark"><span class="crest-deco"></span>'+use('compass','crest')+'<h1 class="engraved">风港</h1><div class="english">WIND HARBOR</div>'+divider+'</div>'+
 '<button data-do="multiplayer" class="btn primary launch">好友联机</button>'+
 '<button class="btn practice" data-do="'+(resume?'resume':'practice')+'">'+icon('helm')+(resume?'继续单机':'单人练习')+'<small>'+levels[resume?g.level:pref.level]+'</small></button>'+
 '<div class="small-actions">'+btn('library','我的牌组','decks')+btn('rules','规则手册','book')+'</div>'+
 '<div class="flex home-info">'+(recent?'<button class="bare" data-do="resume-room">'+icon('players',17)+' 返回房间 '+net.format(recent.code)+'</button>':
 resume?'<span>单机已走 '+g.step+' 步</span>':'<button class="bare" data-do="library">'+text(d.label)+'　'+d.cards.length+' 张</button>')+
 (resume?'<i class="dotsep"></i><button class="bare" data-do="practice">单机新局</button>':'')+'</div></section>'+
 '<button data-do="library" aria-label="查看牌组" class="card-fan">'+emptyCard()+frontCard(41)+frontCard(48)+frontCard(3)+'</button>'+
 '<div class="app-tag">W H　 /　 0 3</div></main>';
}
function practice(){
 const tabs=arr(3,i=>'<button data-level="'+i+'" class="tab '+(i===pref.level?'active':'')+'" aria-pressed="'+(i===pref.level)+'">'+levels[i]+'</button>');
 const deck=pref.slots[pref.active];
 openBox('单人练习','<div class="spread practice-deck">'+icon('decks')+'<strong>'+text(deck.label)+'</strong><small>'+deck.cards.length+' 张</small></div>'+
  '<div class="level-title">对手难度</div><div class="levels" aria-label="难度">'+tabs+'</div>'+
  '<p class="practice-tip" id="practice-tip">'+tips[pref.level]+'</p><div class="cluster end">'+btn('dismiss','取消')+btn('new','开始对局','helm','primary')+'</div>',{kind:'narrow'});
}
const tips=['水手会尝试不同打法，适合熟悉牌效。','船长会争取高分，也会用特殊牌打乱你的计划。','领航员会估算未知牌，预判你下一步可能的反击。'];
function difficulty(n){
 pref.level=n;savePref();
 all('[data-level]').forEach(b=>{
  let yes=Number(b.dataset.level)===n;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes);
 });
 if($('practice-tip'))$('practice-tip').textContent=tips[n];
}
function start(){
 if(g&&!R.over(g)){
   confirmBox('开始新对局？','当前存档将被替换。新局使用'+levels[pref.level]+'难度和「'+text(pref.slots[pref.active].label)+'」。','开始新局',newGame);
 }else newGame();
}
function newGame(){
 g=R.create(pref.slots[pref.active].cards,pref.level,Math.random,R.base(),g?.result?(1-g.starter):0);saveMatch();enterGame(true);
}
function enterGame(fresh=false){
 navigate('game');table(fresh);
 if(R.done(g))scoreBox();else schedule();
}

function rules(){
 const effects=[
  [0,'数字牌　A～10','A 算 1 点。数字牌只接自己的队尾，比较大小时看原点数。'],
  [41,'J　移除','拿掉一张数字牌及它的所有附牌。别的数字牌会留下。'],
  [44,'Q　转向','队尾的 Q 反转升降，改用 Q 的花色。再挂一张就转回来。中间的 Q 要到那张牌成为队尾才生效。'],
  [51,'K　翻倍','让目标牌的计分翻倍。给 4 挂两张 K 可得 16，也可以让对手超过 26 点。'],
  [52,'小丑　清牌','压在 2～10 上，清掉全桌其他同点牌。压在 A 上，清掉其他印刷花色相同的数字牌。保留目标和它的附牌。']
 ];
 const label=(a,b)=>'<div class="manual-section"><h3>'+a+'</h3><p>'+b+'</p></div>';
 const body='<div class="sample-line rule-glance">每路争取 21～26 点　·　三路都有归属时，拿下至少两路获胜</div><div class="book-grid"><section>'+
   label('哪一方赢？','只比较同一列。只有一边在范围内，这一边领先。两边都在范围内，点数高的领先。<b>双方都不合格或同分，这一路仍待定。</b> 即使你已领先两路，也要等第三路分出胜负。')+
   label('从哪里开始？','从两副牌里选至少 30 张，其中至少 3 张 A～10。双方各抽 8 张，轮流给自己的三路各放一张数字牌。不弃、不补，铺完各剩 5 张。数字牌不足三张的起手会自动重发。')+
   label('轮到我能做什么？','每次选一个动作。出一张补一张，弃一张补一张，或撤掉自己一整队且不补牌。空队可以重建。牌库空后不能补牌或弃换。轮到你时手牌耗尽或没有合法行动则输。')+
   label('怎样接牌？','第二张定升降，可以跳点。同花能逆向，<b>不能紧接同点牌</b>。如 ♣8、♠6、♥4 之后，可以接任意花色的 1～3，或用 ♥9 转为递增。')+
   label('如何破平手？','你领先两路，第三路双方都是 22。此时撤掉自己的第三路，对方拿下这一路，你就以 2∶1 获胜。')+
   '</section><section><h3>牌面速查</h3><p>特殊牌能挂到双方的数字牌上。每张最多挂三张，挂满后连 J 也不能直接使用。</p>'+
   effects.map(([id,a,b])=>'<div class="effect">'+frontCard(id)+'<div><strong>'+a+'</strong><p>'+b+'</p></div></div>').join('')+
   '<div class="sample-line">♠10　＋　♥9　＋　♣7　＝　26 点</div><p>先选手牌，再点亮框，也可以拖牌。数字键 1–8 选牌，Esc 取消。点每队的分数查看明细。</p></section></div>';
 openBox('规则手册',body,{kind:'book'});
}
function logText(a){
 return R.who(a.p)+a.detail+(a.kind==='discard'&&!a.p&&a.id!=null?' · '+R.title(R.pool[a.id]):'');
}
function journal(){
 const body=g.history.length?[...g.history].reverse().map(x=>{
   const stage=x.step<6?'铺牌 '+(Math.floor(x.step/2)+1):'第 '+(x.step-5)+' 步';
   return '<li><span>'+stage+'</span><b class="'+(x.p?'gold':'mint')+'">'+text(logText(x))+'</b></li>';
 }).join(''):'<p class="message">先出一张数字牌，开始第一队。</p>';
 openBox('对局记录','<ol class="journal">'+body+'</ol>');
}
let workBot=null, pendingAI=null;
function botInit(){
 if(workBot)return workBot;
 try{
  const source=makeRules.toString()+'\n'+makeBot.toString()+
   '\nconst bot=makeBot(makeRules());onmessage=e=>{let [n,v]=e.data;postMessage([n,bot.choose(v)])}';
  const link=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  workBot=new Worker(link);URL.revokeObjectURL(link);
  workBot.onmessage=e=>{let [n,m]=e.data;if(pendingAI&&pendingAI.n===n){pendingAI.deliver(m);pendingAI=null}};
  workBot.onerror=()=>{workBot.terminate();workBot=null;if(pendingAI){pendingAI.deliver(AI.choose(pendingAI.v));pendingAI=null}};
  return workBot;
 }catch{return null}
}
function schedule(){
 stopped();
 if(net.current||page!=='game'||panel.open||R.done(g))return;
 const n=session,p=R.actor(g);
 if(p===0)return;
 const begun=performance.now();
 const deliver=m=>{
   if(n!==session||page!=='game'||panel.open)return;
   const delay=pref.fast?230:pref.motion?740:450;
   const readyAt=begun+delay;
   job=setTimeout(()=>{
     if(n===session&&page==='game'&&!panel.open)perform(m);
   },Math.max(0,readyAt-performance.now()));
 };
 const v=R.view(g),worker=botInit();
 if(worker){pendingAI={n,v,deliver};worker.postMessage([n,v])}else deliver(AI.choose(v));
}
function active(){
 return page==='game'&&g&&!R.done(g)&&!R.actor(g)&&!panel.open&&!net.busy&&!net.offline;
}
function select(id){
 if(!active()||id!==-1&&!g.hand[0].includes(id))return;
 if(R.opening(g)&&!R.number(id)){toast('先用 A～10 给三路铺首牌');return}
 pick=pick===id?null:id;
 table();
}
const getOrigin=(p,id)=>p?one('.backrow .card:last-child')||one('.profile-icon'):one('[data-hand="'+id+'"]');
function fly(start,end,content,dur=330,turn=false){
 if(!pref.motion||!start?.width||!end?.width)return;
 let div=document.createElement('div');div.className='card flight';
 div.innerHTML=content;
 Object.assign(div.style,{top:start.y+'px',left:start.x+'px',width:start.width+'px',height:start.height+'px'});
 document.body.append(div);
 let x=end.x-start.x,y=end.y-start.y,a=end.width/start.width;
 let s=turn?-.06:.04;
 const ani=div.animate([{transform:'none',opacity:.98},
   {transform:'translate('+(x*.49)+'px,'+(y*.54-19)+'px) scale('+((a+1)*.56)+') rotate('+s+'turn)',offset:.49,opacity:1},
   {transform:'translate('+x+'px,'+y+'px) scale('+a+')',opacity:1}],
   {duration:pref.fast?Math.min(dur,160):dur,easing:'cubic-bezier(.22,.61,.35,1)'});
 ani.onfinish=ani.oncancel=()=>div.remove();
}
function perform(m,origin){
 if(!m||R.done(g)||panel.open||page!=='game'||!R.moves(g).some(x=>R.key(x)===R.key(m)))return;
 if(net.current){
   if(active())net.send('play',{move:m});
   return;
 }
 presentMove(R.play(g,m),m,origin);
}
function presentMove(next,m,origin){
 stopped();
 let p=R.actor(g),start=origin||getOrigin(p,m.id)?.getBoundingClientRect(),
   target=m.i>=0?one('#lane-'+m.t+'-'+m.i+' .lane-cards'):one('.draw-zone');
 let arrive=target?.getBoundingClientRect();
 let legalCard=R.number(m.id),destId=m.id;
 if(legalCard&&m.i>=0)destId=R.pool[m.id].id;
 const old=g;
 g=next;pick=null;saveMatch();table(false,true);
 if(Number.isInteger(m.id)&&m.id>=0){
   let destination=legalCard&&m.i>=0?one('[data-placed="'+p+'-'+destId+'"]'):null;
   if(destination)arrive=destination.getBoundingClientRect();
   else if(m.i>=0){
    const icon=one('#lane-'+m.t+'-'+m.i+' .card');
    const w=icon?.getBoundingClientRect().width||64;
    arrive={x:arrive.x+(arrive.width-w)/2,y:arrive.y+(arrive.height-w*1.4)/2,width:w};
   }else if(arrive){
    arrive={x:arrive.left,y:arrive.top+5,width:46};
   }
   if(p===1&&m.i<0){
     if(pref.motion)one(".player-tag")?.animate([{opacity:.55},{opacity:1}],{duration:145});
   }else fly(start,arrive,front(R.pool[m.id]),legalCard?295:346,p===1);
   if(pref.motion&&destination){
     destination.animate([{opacity:0},{opacity:0,offset:.9},{opacity:1}],{duration:pref.fast?152:283});
   }
   if(p===0&&old.draw[p].length>g.draw[p].length){
     const newId=g.hand[0].at(-1),to=one('[data-hand="'+newId+'"]');
     if(to)fly(one('.draw-zone .card')?.getBoundingClientRect(),to.getBoundingClientRect(),back(),228,false);
   }
 }
 sound(m.i>=0?(legalCard?'drop':'piece'):'shuffle');
 if(R.done(g)){
   const n=session;
   job=setTimeout(()=>{if(n===session&&page==='game'&&!panel.open)scoreBox()},pref.motion&&!pref.fast?875:220);
   return;
 }
 schedule();
}
function secondary(kind){
 if(!active())return;
 const m=choices.find(m=>m.kind===kind&&m.id===pick);
 if(m)perform(m);
}
function routeChoice(m,from){
 if(!active()||!m||m.id!==pick)return;
 const next=R.apply(g.board,m),winner=R.standings(next).winner;
 const summary=outlook(m,next);
 if(m.kind==='clear'||winner===1||(R.pool[m.id]?.r===14&&matchMedia('(pointer: coarse)').matches)){
   const title=winner===1?'这一步会让对方获胜':m.kind==='clear'?'撤掉'+R.ports[m.i]+'？':'确认小丑的清牌范围';
   const message=m.kind==='clear'?'整队移除，本次行动不补牌。':'';
   const expected=g;
   confirmBox(title,message+text(summary),m.kind==='clear'?'确认撤队':'确认出牌',()=>{
     if(g!==expected){toast('牌局已更新，请重新选牌。');return}
     perform(m,from);
   });
 }else perform(m,from);
}
function prompt(){
 if(R.done(g))return g.result.winner?'对方获胜。可以查看整局记录。':'你赢了！可以查看整局记录。';
 if(net.current&&net.offline)return '网络中断，正在重连。请保留页面。';
 if(net.current&&net.busy)return '正在确认行动…';
 if(R.actor(g))return g.last?'等待对手出牌。':'对手先铺首牌。';
 if(pick===null){
   if(R.opening(g))return '用 A～10 铺满自己的三路，铺牌期不补牌。';
   if(g.step===6)return '首牌已齐。选牌后可接牌或弃牌，也可以整队撤掉。';
   if(!g.draw[0].length)return '牌库已空，打出手牌或撤队。';
   if(g.last?.p===1&&matchMedia('(max-width:1100px)').matches)return logText(g.last);
   if(g.score[0]===2&&g.score[1]===0)return '你领先两路，只差最后一路分出归属。';
   return '选手牌看落点，点分数查看明细。三路都有归属即结算。';
 }
 if(pick===-1)return '选择要撤掉的己方队伍。撤队不补牌。';
 const c=R.pool[pick];
 if(R.opening(g))return R.number(pick)?R.title(c)+'　选择自己的空位，不补牌。':'铺牌期只能打 A～10。';
 if(!choices.some(m=>m.id===pick&&m.i>=0))return R.title(c)+' 没有合法落点。'+(g.draw[0].length?'可以另选一张或弃牌。':'请另选行动。');
 const detail={11:'移除目标及全部附牌',12:'反转队尾方向，改用'+R.suitNames[c.s],13:'让所选牌的计分翻倍',14:'选 A 清同花，选 2～10 清同点。双方都会受影响'};
 return R.title(c)+'　'+(R.number(pick)?'亮框内 → 表示打出后的点数。':detail[c.r]+'。');
}
function calcMark(board,t,i){
 const n=R.sum(board[t][i]),cap=R.caps[i],valid=R.weight(n,i),winner=R.leader(board,i);
 let mark=!n?'未起牌':n>cap?'超 '+(n-cap)+' 点':!valid?'差 '+(21-n)+' 点':winner<0?'平手':winner===t?'领先':'落后';
 return {n,mark,cl:n>cap?'over':valid&&t===winner?'won':''};
}
function effects(v){
 return v.faces.map(id=>R.title(R.pool[id])).join('、');
}
function inspectLane(t,i){
 const cards=g.board[t][i],l=cards.at(-1),state=calcMark(g.board,t,i);
 const detail=cards.map((v,k)=>{
   const m=choices.find(x=>x.t===t&&x.i===i&&x.k===k&&x.id===pick);
   return '<div class="effect breakdown">'+frontCard(v.id)+'<div><strong>'+R.name(R.pool[v.id])+'　'+R.value(v)+' 点</strong><p>'+
    (v.faces.length?text(effects(v)):'无附牌')+(v.faces.length===3?' · 已挂满':'')+'</p></div>'+
    (m?'<button class="btn" data-target-index="'+choices.indexOf(m)+'">选这张</button>':'')+'</div>';
 }).join('');
 const end=l?'　'+R.suitNames[l.s]+' · '+R.dirs[l.d+1]:'';
 openBox((t?'对方':'我方')+R.ports[i]+'　'+state.n+' 点','<p>'+state.mark+end+'</p>'+detail,{kind:'narrow'});
}
function lane(t,i,highlight){
 const a=g.board[t][i],l=a.at(-1),opening=R.opening(g),{n,mark,cl}=calcMark(g.board,t,i);
 const matches=choices.filter(m=>pick!==null&&m.id===pick&&m.i===i&&m.t===t);
 const target=matches.find(m=>m.k<0);
 const targeting=matches.some(m=>m.k>=0)&&a.length>1;
 const targetAttrs=m=>' role="button" tabindex="0" data-move="'+choices.indexOf(m)+'"';
 const last=highlight&&g.last?.t===t&&g.last?.i===i;
 const who=(t?'对方':'我方')+R.ports[i];
 const tag=target?'div':'button';
 const projected=target&&target.kind==='play'&&R.number(pick)?n+R.pool[pick].r:null;
 const hint=projected===null?mark:'→ '+projected;
 const forecast=projected===null?cl:projected>26?'over':R.weight(projected)?'won':'forecast';
 const accessible=who+'，'+n+' 点'+(projected===null?'':'，放置后 '+projected+' 点');
 let html='<div id="lane-'+t+'-'+i+'" class="berth '+(t?'ai':'mine')+(target?' possible':'')+(last?' last-play':'')+'"'+
   (target?targetAttrs(target):'')+' data-lane="'+t+'-'+i+'" aria-label="'+accessible+'">'+
   '<'+tag+' class="reading" '+(target?'':'data-inspect="'+t+'-'+i+'" aria-label="查看'+who+'明细"')+'><span class="side-tag">'+(t?'对方':'我方')+'</span><span class="total '+cl+'">'+n+'</span><span class="flag '+forecast+'" data-hint="'+hint+'">'+hint+'</span>'+
   (l?'<span class="direction" title="'+R.suitNames[l.s]+R.dirs[l.d+1]+'">'+use('suit'+l.s,l.s%2?'red':'')+['↓','↕','↑'][l.d+1]+'</span>':'')+
   '</'+tag+'><div class="lane-cards '+(a.length>5?'crowded ':'')+(targeting?'targeting':'')+'" style="--cols:'+(a.length===2||a.length===4?2:3)+';--gaps:'+Math.max(1,a.length-1)+'">';
 if(!l){
   html+='<div class="empty-place">'+(target?icon('plus',32):use('compass','mark'))+
     '<span class="hint-label">'+(target?'放到这里':opening?(t?'等待首牌':'首牌 A–10'):'空位')+'</span></div>';
 }
 html+=a.map((v,k)=>{
   const m=matches.find(m=>m.k===k),c=R.pool[v.id];
   const amount=v.k?'<b>×'+(2**v.k)+'</b>':'';
   const queen=v.q?'<b class="q">Q'+R.suits[v.s]+'</b>':'';
   const joker=v.faces.length>v.k+v.q?'<b class="jkr">★</b>':'';
   const label=who+' '+R.name(c)+'，'+R.value(v)+' 点 '+effects(v)+(v.faces.length===3?'，已挂满':'');
   return '<span data-placed="'+t+'-'+v.id+'" class="card faceup'+(m?' called':'')+'" '+(m?targetAttrs(m):'')+' title="'+text(label)+'" aria-label="'+text(label)+'">'+front(c)+
    (targeting?'<span class="quick-rank '+(c.s%2?'red':'')+'">'+R.suits[c.s]+R.titles[c.r]+(v.faces.length?'<small>'+v.faces.map(f=>R.titles[R.pool[f].r]).join('')+'</small>':'')+'</span>':'')+
    (v.faces.length?'<span class="attachment'+(v.faces.length===3?' locked':'')+'">'+amount+queen+joker+'</span>':'')+'</span>';
 }).join('');
 return html+'</div></div>';
}
function ribbon(i){
 const w=R.leader(g.board,i);
 const tied=w<0&&R.weight(R.sum(g.board[0][i]));
 return '<div class="ribbon"><h3>'+R.ports[i]+'</h3><i class="ribbon-rule"></i><span class="range">21 – 26</span>'+
  '<span class="win-sign '+(w<0?'muted':w?'coral':'mint')+'">'+(w<0?tied?'平手':'待定':w?'对方':'我方')+'</span></div>';
}
function table(fresh=false,highlight=false){
 const ai=R.actor(g),opening=R.opening(g),done=R.done(g),your=!done&&!ai;
 choices=your?R.moves(g):[];
 const canDiscard=choices.some(m=>m.kind==='discard'&&m.id===pick);
 const canClear=choices.some(m=>m.kind==='clear');
 const phase=done?'本局结束':ai?(net.current?'等对方出牌':'对手思考中'):'轮到你了';
 const hint=opening?'铺首牌 '+g.board[0].filter(a=>a.length).length+' / 3':'第 '+(g.step-5-(done?1:0))+' 步';
 const board=R.ports.map((_,i)=>'<section class="column">'+lane(1,i,highlight)+ribbon(i)+lane(0,i,highlight)+'</section>').join('');
 const hand=g.hand[0].map((id,j)=>{
   const c=R.pool[id],label=R.name(c),sel=pick===id;
   const playable=choices.some(m=>m.id===id&&m.i>=0);
   return '<button class="card '+(sel?'selected ':'')+(your&&!playable?'transient ':'')+
    (fresh&&pref.motion?'dealt':'')+'" style="--delay:'+(j*35)+'ms" data-hand="'+id+'" aria-label="'+label+'" aria-pressed="'+sel+'" '+(your?'':'disabled ')+
    'title="'+label+(c.r>10?' · '+R.types[c.r]:'')+'">'+front(c)+'<span class="hotkey">'+(j+1)+'</span></button>';
 }).join('');
 const last=g.last?logText(g.last):'双方各抽 8 张，先铺三路';
 const pending=3-g.score[0]-g.score[1];
 const peg=arr(3,i=>'<i class="led-'+(R.leader(g.board,i)+1)+'"></i>');
 const tools=icoBtn('journal','对局记录','log')+icoBtn('rules','规则手册','book')+soundBtn()+icoBtn('settings','设置','gear')+(net.current?icoBtn('room-info','房间与退出','players'):icoBtn('home','保存并返回主菜单','home'));
 const opponent=net.current?text(net.current.names[1]):levels[g.level]+' · '+names[g.level];
 const peer=net.current?'<span id="net-badge" class="net-badge"></span>':'';
 ui.innerHTML='<main class="room"><header class="nav"><div class="player-tag"><div class="profile-icon">'+use('compass')+'</div><div><h3>'+peer+opponent+'</h3><small>手牌 '+g.hand[1].length+'　牌库 '+g.draw[1].length+'</small></div><div class="backrow">'+arr(g.hand[1].length,()=>emptyCard(true))+'</div></div>'+
   '<div class="scorehead"><div class="score-container">我方 <b>'+g.score[0]+'</b></div><div class="midmark"><strong>'+(done?'已结束':'待定 '+pending+' 路')+'</strong><div class="pegrow">'+peg+'</div></div><div class="score-container right"><b>'+g.score[1]+'</b> 对方</div></div>'+
   '<div class="nav-tools cluster">'+tools+'</div></header>'+
   '<section class="mat">'+use('compass','watermark')+board+'</section>'+
   '<div class="announcement"><span class="phase-tag '+(ai?'thinking':'')+'"><i class="glow"></i>'+phase+'<b>'+hint+'</b></span><div id="guidance" aria-live="polite">'+prompt()+'</div><button data-do="journal" title="'+text(last)+'" class="last-action">'+icon('log',16)+text(last)+'</button></div>'+
   '<div class="deck-rail"><div class="draw-zone">'+emptyCard()+'<div><b>我的牌库</b><small>剩 <span class="num">'+g.draw[0].length+'</span> 张</small><div class="stock"><span style="width:'+(100*g.draw[0].length/g.deckSizes[0])+'%"></span></div></div></div>'+
   '<div class="hand">'+(hand||'<span class="emptyhand">手牌已用完</span>')+'</div><div class="rail-actions">'+
   (done?btn('result','查看结果','log','primary')+btn('home','主菜单','home'):
    (opening?'<span class="opening-note">首牌 A～10</span>':'<button data-do="discard" class="btn" '+(canDiscard?'':'disabled')+'>'+icon('bin')+'弃牌</button>')+
    (pick!==null?btn('unpick','取消','close'):'<button data-do="clear" class="btn" '+(canClear?'':'disabled')+'>'+icon('redo')+'撤队</button>'))+'</div></div></main>';
 if(net.current)roomStatus();
 if(fresh)sound('shuffle');
}
function scoreBox(){
 if(!R.done(g))return;
 const {winner,reason}=g.result;
 const title=winner?'对方获胜':'你赢了！';
 const explanation={sold:'三路均已分出归属',empty:(winner?'我方':'对方')+'手牌已用完',stuck:(winner?'我方':'对方')+'已无合法行动',resign:(winner?'我方':'对方')+'已认输'}[reason];
 const leaders=R.standings(g.board).leaders;
 const row=(t,i)=>{const n=R.sum(g.board[t][i]);return '<b class="num '+(leaders[i]===t?'mint':!R.weight(n)?'invalid':'')+'">'+n+'</b>'};
 const report=R.ports.map((port,i)=>'<div class="result-row"><span>'+port+'</span>'+row(0,i)+row(1,i)+'<span class="'+(leaders[i]===0?'mint':'gold')+'">'+
  (leaders[i]<0?'待定':leaders[i]===0?'我方':'对方')+'</span></div>').join('');
 const buttons=net.current?rematchButtons():btn('dismiss','查看牌桌')+btn('home','主菜单','home')+btn('new','再来一局','redo','primary');
 const wrap='<div class="tally"><span>我方</span><strong>'+g.score[0]+' <i>∶</i> '+g.score[1]+'</strong><span>对方</span></div><div class="caption">'+explanation+'</div>'+
  '<div class="result-row header"><span>商队</span><span>我方</span><span>对方</span><span>归属</span></div>'+report+
  (net.current?matchStats():'')+'<div class="cluster end">'+buttons+'</div>';
 openBox(title,wrap,{kind:'results'});
 sound('piece');
}
function outlook(m,b){
 const pieces=[];
 for(let t=0;t<2;t++)for(let i=0;i<3;i++){
   const before=g.board[t][i],after=b[t][i];
   if(before===after)continue;
   const target=(t?'对方':'我方')+R.ports[i];
   if(R.pool[m.id]?.r===12){
     const v=after.at(-1);
     pieces.push(target+(m.k===after.length-1?' '+R.suitNames[v.s]+' · '+R.dirs[v.d+1]:'，队尾暂时不变'));
   }else if(R.sum(before)!==R.sum(after))pieces.push(target+' '+R.sum(before)+' → '+R.sum(after));
 }
 const {winner,score}=R.standings(b);
 if(winner!==null)pieces.push((winner?'对方赢':'你赢')+' '+score.join('∶'));
 return pieces.join('　')||'只挂上小丑，本次没有其他牌被清除。';
}
function preview(m){
 if(!active()||!m||m.i<0)return;
 const b=R.apply(g.board,m);
 for(let t=0;t<2;t++)for(let i=0;i<3;i++){
   const a=g.board[t][i],next=b[t][i];
   if(a===next&&R.leader(b,i)===R.leader(g.board,i))continue;
   const mark=calcMark(b,t,i),s=one('#lane-'+t+'-'+i+' .reading');
   s.classList.add('being');one('.total',s).textContent=mark.n;one('.flag',s).textContent=mark.mark;
   for(const v of a)if(!next.some(n=>n.id===v.id))one('[data-placed="'+t+'-'+v.id+'"]')?.classList.add('will-remove');
 }
 $('guidance').textContent=outlook(m,b);
}
function clearPreview(){
 if(page!=='game')return;
 all('.reading.being').forEach(s=>{
   const [t,i]=s.closest('.berth').dataset.lane.split('-').map(Number),m=calcMark(g.board,t,i);
   s.classList.remove('being');one('.total',s).textContent=m.n;one('.flag',s).textContent=one('.flag',s).dataset.hint||m.mark;
 });
 all('.around,.will-remove').forEach(b=>b.classList.remove('around','will-remove'));
 if($('guidance'))$('guidance').textContent=prompt();
}
let drag=null,lastDrop=0;
function clearDrag(){
 if(!drag)return;
 drag.float?.remove();drag=null;one('.moving')?.classList.remove('moving');clearPreview();
}
function hoverMove(el){
 if(!el)return;
 el.classList.add('around');preview(choices[+el.dataset.move]);
}
ui.addEventListener('focusin',e=>{
 const el=e.target.closest('[data-move]');
 if(el&&pick!==null)hoverMove(el);
});
ui.addEventListener('focusout',e=>{if(e.target.closest('[data-move]'))clearPreview()});
ui.addEventListener('pointerover',e=>{
 if(page!=='game'||drag||pick===null)return;
 let el=e.target.closest('[data-move]');if(el)hoverMove(el);
});
ui.addEventListener('pointerout',e=>{
 if(page!=='game'||drag||pick===null)return;
 const el=e.target.closest('[data-move]');
 if(el&&!el.contains(e.relatedTarget))clearPreview();
});
ui.addEventListener('pointerdown',e=>{
 let card=e.target.closest('[data-hand]');
 if(!card||e.button!==0||!e.isPrimary||!active())return;
 drag={pointer:e.pointerId,id:+card.dataset.hand,x:e.clientX,y:e.clientY,rect:card.getBoundingClientRect()};
});
document.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.pointer||!active())return;
 let dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(!drag.float){
  if(Math.hypot(dx,dy)<7)return;
  pick=drag.id;table();one('[data-hand="'+pick+'"]').classList.add('moving');
  let f=drag.float=document.createElement('div');f.className='card flight dragging';
  f.style.width=drag.rect.width+'px';f.innerHTML=front(R.pool[pick]);
  document.body.append(f);sound('flip');
 }
 drag.float.style.left=drag.rect.x+dx+'px';drag.float.style.top=drag.rect.y+dy+'px';
 let el=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-move]');
 if(el!==drag.target){clearPreview();drag.target=el;hoverMove(el)}
});
document.addEventListener('pointerup',e=>{
 if(!drag||drag.pointer!==e.pointerId)return;
 if(!drag.float){drag=null;return}
 let el=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-move]'),m=el?choices[+el.dataset.move]:null;
 let f=drag.float.getBoundingClientRect();
 clearDrag();lastDrop=performance.now();
 if(m)routeChoice(m,f);else if(active())table();
});
document.addEventListener('pointercancel',clearDrag);
window.addEventListener('blur',clearDrag);
function home(){
 if(net.current){leaveRoom();return}
 if(page==='game'&&g&&!R.over(g))saveMatch();
 if(page==='game'&&R.over(g)){g=null;saveMatch()}
 menu();
}
function dispatch(act){
 switch(act){
  case 'home':home();break;
  case 'practice':practice();break;
  case 'rules':rules();break;
  case 'library':library();break;
  case 'settings':settings();break;
  case 'full':full();break;
  case 'volume':toggleSetting('sound');break;
  case 'new':start();break;
  case 'resume':enterGame();break;
  case 'dismiss':dismiss();break;
  case 'accept':{const cb=confirmAction;confirmAction=null;closeBox(true);if(cb)cb();break}
  case 'journal':journal();break;
  case 'unpick':pick=null;table();break;
  case 'discard':secondary(act);break;
  case 'clear':select(-1);break;
  case 'result':scoreBox();break;
  default:if(page==='deck')editAction(act);else roomAction(act);
 }
}
document.addEventListener('click',e=>{
 if(lastDrop&&performance.now()-lastDrop<95)return;
 if(e.target===panel){
  let b=panel.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss();
  return;
 }
 const el=e.target.closest('[data-do],[data-inspect],[data-target-index],[data-level],[data-hand],[data-move],[data-toggle],[data-pool],[data-pack],[data-slot]');
 if(!el||el.disabled)return;
 clearTimeout(toastTimer);$('notice').classList.remove('visible');
 const data=el.dataset;
 if(data.inspect){inspectLane(...data.inspect.split('-').map(Number));return}
 if(data.targetIndex!=null){const m=choices[+data.targetIndex];closeBox(true);routeChoice(m);return}
 if(data.hand!=null){sound('flip');select(+data.hand);return}
 if(data.move!=null){routeChoice(choices[+data.move]);return}
 sound();
 if(data.do)dispatch(data.do);
 else if(data.level!=null)difficulty(+data.level);
 else if(data.toggle)toggleSetting(data.toggle);
 else if(page==='deck')editClick(el);
});
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
document.addEventListener('keydown',e=>{
 if(panel.open||e.ctrlKey||e.altKey||e.metaKey||e.repeat||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
 if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-move]')){e.preventDefault();e.target.closest('[data-move]').click();return}
 if(e.key==='Escape'){
  if(drag)clearDrag();
  if(page==='game'&&pick!==null){pick=null;table()}
  else if(page==='deck')editAction('leave');
  else if(page==='game')settings();
  return;
 }
 if(active()&&e.key>='1'&&e.key<='8'&&e.key.length===1)select(g.hand[0][Number(e.key)-1]);
 if(page==='home'&&e.key==='Enter'&&!e.target.closest('button'))one('.launch').click();
});



/* Deck desk. Drafts stay separate from the saved match and previous deck. */
function loadSlot(i,pack=0){
 let d=pref.slots[i];
 draft={index:i,ids:new Set(d.cards||[]),label:d.label,pack};
}
function dirty(){
 const original=pref.slots[draft.index],ids=original.cards||[];
 return original.label!==draft.label||draft.ids.size!==ids.length||ids.some(id=>!draft.ids.has(id));
}
function library(){
 navigate('deck');loadSlot(pref.active);editor();
}
function editCard(c){
 let selected=draft.ids.has(c.id);
 let label=R.name(c)+(c.r>10?' · '+R.types[c.r]:'');
 return '<button class="card pool-piece '+(selected?'included':'')+'" data-pool="'+c.id+'" aria-pressed="'+selected+'" aria-label="'+label+'" title="'+label+'">'+front(c)+'<i>'+icon('check',13)+'</i></button>';
}
function rows(){
 let start=draft.pack*54;
 const rowHtml=arr(4,s=>{
   let cards=arr(13,i=>editCard(R.pool[start+i*4+s]));
   return '<div class="suit-row"><button class="suit-pick '+(s%2?'coral':'')+'" data-do="suit'+s+'" title="全选或取消'+R.suitNames[s]+'" aria-label="全选或取消'+R.suitNames[s]+'">'+use('suit'+s)+'</button>'+cards+'</div>';
 });
 return rowHtml+'<div class="suit-row joker-row"><span class="suit-pick gold">'+use('suit4')+'</span>'+editCard(R.pool[start+52])+editCard(R.pool[start+53])+
  '<p class="editor-note">亮牌已选。点行首花色可整行切换。<br>两副中同花同点的牌可以同时选入。</p></div>';
}
function editor(){
 let title='<header class="editor-nav spread"><div class="cluster">'+icoBtn('leave','返回主菜单','back')+'<h2>我的牌组</h2></div>'+
  '<div class="cluster">'+btn('deck-code','牌组码','copy')+btn('resetDeck','标准<span class="wide-word">牌组</span>','redo')+btn('clearDeck','<span class="wide-word">全部</span>清空','bin')+icoBtn('rules','规则手册','book')+'</div></header>';
 let sidebar='<aside class="sidebar"><div class="shelf-title"><h3>牌组存档</h3><span class="muted">本机</span></div><div class="slots">'+
  arr(4,i=>'<button class="slot'+(i===draft.index?' chosen':'')+'" data-slot="'+i+'" title="'+text(pref.slots[i].label)+'">'+(i===pref.active?'◆ ':'')+(i+1)+'</button>')+
  '</div><label class="rename"><input aria-label="牌组名称" value="'+text(draft.label)+'" id="deck-name" maxlength="14">'+icon('edit',16)+'</label>'+
  '<div class="deck-proof"><div class="spread"><span class="muted">已选卡牌</span><span><strong class="num" id="size">0</strong> 张</span></div><div id="meter" class="meter"></div><div class="spread" id="balance"></div></div>'+
  '<div class="inventory" id="inventory"></div><div class="note-save"><small id="validation"></small>'+
  btn('useDeck','保存并使用','check','primary')+'</div></aside>';
 let tabs=arr(2,i=>'<button data-pack="'+i+'" class="pack '+(i===draft.pack?'chosen':'')+'">'+emptyCard(!!i)+'<span>'+(i?'红背牌':'蓝背牌')+' <small id="pack-count-'+i+'"></small></span></button>');
 ui.innerHTML='<main class="editor">'+title+'<div class="editor-wrapper"><section class="collection">'+
  '<div class="spread pack-top"><div class="cluster">'+tabs+'</div><div class="cluster tools">'+btn('all','选中本副')+btn('none','清空本副')+'</div></div>'+
  '<div class="catalog" id="catalog">'+rows()+'</div></section>'+sidebar+'</div></main>';
 $('deck-name').addEventListener('input',e=>{draft.label=e.target.value;editStats()});
 editStats();
}
function editStats(){
 const ds=[...draft.ids],n=ds.length,q=R.countNumbers(ds);
 let count=Array.from({length:14},(_,i)=>ds.filter(id=>R.pool[id].r===i+1).length);
 $('size').textContent=n;
 for(let i=0;i<2;i++)$('pack-count-'+i).textContent=ds.filter(id=>R.pool[id].pack===i).length+' / 54';
 $('balance').innerHTML='<small>数字牌 '+q+'</small><small>特殊牌 '+(n-q)+'</small>';
 $('meter').innerHTML='<i style="width:'+(100*q/(n||1))+'%"></i>';
 $('inventory').innerHTML=arr(14,i=>'<div class="inv-item '+(count[i]?'':'zero')+'"><span>'+R.titles[i+1]+'</span><b>×'+count[i]+'</b></div>');
 let invalid=R.checkDeck(ds)||(!draft.label.trim()?'请输入牌组名称':'');
 $('validation').className=invalid?'coral':'mint';
 $('validation').textContent=invalid||'符合要求 · 至少 30 张牌';
 one('[data-do="useDeck"]').disabled=!!invalid;
}
function editClick(el){
 let a=el.dataset;
 if(a.slot!=null){
  let n=Number(a.slot);
  if(n===draft.index)return;
  const go=()=>{loadSlot(n);editor()};
  if(dirty())confirmBox('切换牌组？','当前牌组的未保存改动将被放弃。','切换',go);
  else go();
 }else if(a.pack!=null){
  draft.pack=Number(a.pack);
  all('[data-pack]').forEach(b=>b.classList.toggle('chosen',+b.dataset.pack===draft.pack));
  $('catalog').innerHTML=rows();
 }else if(a.pool!=null){
  let id=Number(a.pool),add=!draft.ids.has(id);
  if(add)draft.ids.add(id);else draft.ids.delete(id);
  el.classList.toggle('included',add);el.setAttribute('aria-pressed',String(add));editStats();
 }
}
function deckTransfer(){
 const deck=[...draft.ids],code=R.deckCode(deck);
 const content='<div class="join-form deck-transfer">'+
  '<strong class="gold">当前选择 · '+deck.length+' 张</strong>'+
  (code?'<div class="code-input"><input aria-label="当前牌组码" id="export-code" readonly value="'+code+'">'+btn('copy-deck','复制','copy')+'</div>':
   '<small>当前选择还不能生成牌组码。'+text(R.checkDeck(deck))+'。</small>')+
  '<small id="copy-message" role="status">牌组码只包含选中的牌，可以发给朋友，或带到其他设备使用。</small>'+
  '<div class="or">导入到第 '+(draft.index+1)+' 套</div>'+
  '<input aria-label="导入牌组码" id="import-code" placeholder="在此粘贴 WH1 开头的牌组码" autocomplete="off" spellcheck="false" maxlength="128">'+
  '<small id="import-message" role="status">仅替换编辑中的选牌。点「保存并使用」才会写入本机。</small>'+
  '<div class="cluster end">'+btn('dismiss','返回')+'<button data-do="import-deck" class="btn primary" disabled>导入选牌</button></div></div>';
 openBox('牌组码',content,{kind:'narrow'});
 const source=$('export-code'),field=$('import-code'),save=one('[data-do="import-deck"]');
 source?.addEventListener('focus',()=>source.select());
 field.addEventListener('input',()=>{
   const ids=R.readDeckCode(field.value);
   save.disabled=!ids;
   const result=$('import-message');
   result.className=ids?'mint':field.value.trim()?'coral':'';
   result.textContent=ids?'共 '+ids.length+' 张，数字牌 '+R.countNumbers(ids)+' 张。导入后请保存。':
     field.value.trim()?'牌组码无效，请检查是否复制完整。':'仅替换编辑中的选牌。点「保存并使用」才会写入本机。';
 });
 field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!save.disabled)save.click()});
}
async function copyDeck(){
 const field=$('export-code'),message=$('copy-message');
 if(!field)return;
 try{await navigator.clipboard.writeText(field.value);message.textContent='已复制牌组码。'}
 catch{field.focus();field.select();message.textContent='已选中牌组码，请手动复制。'}
}
function importDeck(){
 const ids=R.readDeckCode($('import-code')?.value);
 if(!ids)return;
 const use=()=>{closeBox(true);draft.ids=new Set(ids);draft.pack=ids[0]<54?0:1;editor();toast('已导入 '+ids.length+' 张。确认后点「保存并使用」。')};
 if(dirty())confirmBox('替换当前选牌？','当前未保存的选牌将被替换，牌组名称会保留。','导入选牌',use);
 else use();
}
function editAction(act){
 if(act==='deck-code'){deckTransfer();return}
 if(act==='copy-deck'){copyDeck();return}
 if(act==='import-deck'){importDeck();return}
 if(act==='leave'){
  if(dirty())confirmBox('返回主菜单？','这次还没有保存的改动将被放弃。','放弃改动',menu);
  else menu();
  return;
 }
 if(act==='useDeck'){
   let cards=[...draft.ids].sort((a,b)=>a-b),label=draft.label.trim();
   if(R.checkDeck(cards)||!label)return;
   pref.active=draft.index;pref.slots[draft.index]={label,cards};
   savePref();menu();
   if(persist)toast(g&&!R.over(g)?'牌组已保存，从下一局开始使用':'已使用「'+label+'」 · '+cards.length+' 张');
   return;
 }
 if(act==='resetDeck'||act==='clearDeck'){
   let reset=act==='resetDeck';
   const change=()=>{
    draft.ids=new Set(reset?R.base():[]);
    draft.pack=0;editor();
   };
   if(!draft.ids.size)change();
   else confirmBox(reset?'恢复标准 30 张？':'清空两副的选择？','只影响当前编辑中的牌组，保存后才会写入存档。',reset?'恢复标准':'全部清空',change);
   return;
 }
 let ids=R.pool.filter(c=>c.pack===draft.pack&&(act.startsWith('suit')?c.s===Number(act.at(-1))&&c.r<=13:true)).map(c=>c.id);
 let add=act==='all'||(act!=='none'&&!ids.every(id=>draft.ids.has(id)));
 for(const id of ids)if(add)draft.ids.add(id);else draft.ids.delete(id);
 $('catalog').innerHTML=rows();editStats();
}



