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
let pref=loadProfile(),g=read('windharbor.game.v2');
if(!R.sane(g))g=null;
let page='home',pick=null,choices=[],resumePanel=null,toastTimer,session=0,job=0,draft=null,ear=null;
function setMotion(){
 document.body.classList.toggle('still',!pref.motion);
 document.documentElement.style.setProperty('--speed',pref.motion?'.18s':'0ms');
}
function savePref(){store('windharbor.prefs.v2',pref);setMotion()}
function saveMatch(){store('windharbor.game.v2',g)}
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
 let tabs=arr(3,i=>'<button data-level="'+i+'" title="'+['以基础出牌为主，偶尔失误','衡量每个落点的即时得分','推测未知牌并预判反击'][i]+'" class="tab '+(i===pref.level?'active':'')+'" aria-pressed="'+(i===pref.level)+'">'+levels[i]+'</button>');
 ui.innerHTML='<main class="foyer">'+edge+
 '<div class="home-tools cluster">'+soundBtn()+icoBtn('full','切换全屏','full')+icoBtn('settings','设置','gear')+'</div>'+
 '<section class="home-stack stack"><div class="wordmark"><span class="crest-deco"></span>'+use('compass','crest')+'<h1 class="engraved">风港</h1><div class="english">WIND HARBOR</div>'+divider+'</div>'+
 '<div class="level-title">单人对局难度</div><div class="levels" aria-label="难度">'+tabs+'</div>'+
 '<button data-do="'+(resume?'resume':'new')+'" class="btn primary launch">'+(resume?'继续对局':'开始对局')+icon('arrow')+'</button>'+
 '<div class="small-actions">'+btn('library','我的牌组','decks')+btn('rules','规则手册','book')+'</div>'+
 '<div class="flex home-info">'+(resume?'<span>'+levels[g.level]+' · 第 '+g.round+' 轮</span><i class="dotsep"></i><button class="bare" data-do="new">开始新局</button>':
 '<button class="bare" data-do="library">'+text(d.label)+'　'+d.cards.length+' 张</button>')+'</div></section>'+
 '<button data-do="library" aria-label="查看牌组" class="card-fan">'+emptyCard()+frontCard(41)+frontCard(48)+frontCard(3)+'</button>'+
 '<div class="app-tag">W H　 /　 0 2</div></main>';
}
function difficulty(n){
 pref.level=n;savePref();
 all('[data-level]').forEach(b=>{
  let yes=Number(b.dataset.level)===n;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes);
 });
 if(g&&!R.over(g))toast('新局将使用'+levels[n]+'难度，存档难度保持不变');
}
function start(){
 if(g&&!R.over(g)){
   confirmBox('开始新对局？','当前存档将被替换。新局使用'+levels[pref.level]+'难度和「'+text(pref.slots[pref.active].label)+'」。','开始新局',newGame);
 }else newGame();
}
function newGame(){
 g=R.create(pref.slots[pref.active].cards,pref.level);saveMatch();enterGame(true);
}
function enterGame(fresh=false){
 navigate('game');table(fresh);
 if(R.done(g))scoreBox();else schedule();
}

function rules(){
 const effects=[
  [0,'A 与数字牌','A 是 1 点，2 至 10 按牌面计分。只可放到自己队尾。'],
  [41,'J　拆卸','点选任意一张数字牌，将它和上面的加成一起移除。'],
  [44,'Q　转舵','点选任一队的末牌，反转方向并改用 Q 的花色。双向仍为双向。'],
  [51,'K　加载','给己方或对手的一张数字牌加 5 点，每张只能加一次。加成不改变接牌时使用的牌面点数。'],
  [52,'★　潮汐','把己方末牌连同加成移至右边一队，第三队移到第一队。忽略通常的接牌限制。移到空队或同点时，方向变为双向。']
 ];
 const label=(a,b)=>'<div class="manual-section"><h3>'+a+'</h3><p>'+b+'</p></div>';
 const body='<div class="sample-line rule-glance">三队统一 21～26 点　 ·　每轮各出 7 步　 ·　共 3 轮</div><div class="book-grid"><section>'+
   label('01　组牌和起手','从两副牌中自由选至少 30 张，须包含至少 3 张 A–10。不同副里同花同点的牌可以同时选。电脑使用标准牌组。')+
   label('02　轮流放置首牌','双方各抽 8 张，轮流在自己尚未起牌的一队放下 A–10。每队放 1 张，放首牌不补抽。铺牌时可换掉手牌并抽一张，不占行动，但要留足首牌。')+
   label('03　接牌方向','第二张数字牌比首牌大就递增 ↑，小就递减 ↓。以后顺着箭头接牌，或用同花色改变方向。相邻不能同点。新箭头按两张末牌的大小决定。移除队尾后恢复前一张的方向。')+
   label('04　每次行动','铺完后各剩 5 张手牌。每次可以出一张并补牌，弃一张并补牌，或撤掉自己的一整队。空队可用任意数字牌重建。牌库空了不再补牌，没有手牌则让过。')+
   label('05　统一计分','三队一律 <b>21～26 点</b>，有效范围内点数高的队赢 1 分。平手或都无效则无人得分。每轮双方各行动 7 次后计分，共 3 轮，先手轮换。最终总分高者胜，同分为平局。')+
   '</section><section><h3>牌面速查</h3>'+effects.map(([id,a,b])=>'<div class="effect">'+frontCard(id)+'<div><strong>'+a+'</strong><p>'+b+'</p></div></div>').join('')+
   '<div class="sample-line">♠10　→　♥9　→　♣7　=　26 点</div><p class="muted">先点手牌再点亮框，也可以直接拖牌。按 1–8 选手牌，Esc 取消选择。</p></section></div>';
 openBox('规则手册',body,{kind:'book'});
}
function journal(){
 let body=g.history.length?[...g.history].reverse().map(x=>{
  let stage=x.step<6?'铺牌 '+(Math.floor(x.step/2)+1):'正局 '+(Math.floor((x.step-6)/2)+1);
  return '<li><span>第 '+x.round+' 轮 · '+stage+'</span><b class="'+(x.p?'gold':'mint')+'">'+text(x.text)+'</b></li>';
 }).join(''):'<p class="message">第一步由你决定。选数字牌，再选一个空位。</p>';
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
 if(page!=='game'||panel.open||R.done(g))return;
 const n=session,p=R.actor(g);
 if(p===0&&choices[0]?.kind!=='pass')return;
 const begun=performance.now();
 const deliver=m=>{
   if(n!==session||page!=='game'||panel.open)return;
   const delay=m.kind==="swap"?(pref.fast?74:160):pref.fast?230:pref.motion?700:450;
   const readyAt=begun+delay;
   job=setTimeout(()=>{
     if(n===session&&page==='game'&&!panel.open)perform(m);
   },Math.max(0,readyAt-performance.now()));
 };
 if(!p){deliver(choices[0]);return}
 const v=R.view(g),worker=botInit();
 if(worker){pendingAI={n,v,deliver};worker.postMessage([n,v])}else deliver(AI.choose(v));
}
function active(){
 return page==='game'&&g&&!R.done(g)&&!R.actor(g)&&!panel.open;
}
function select(id){
 if(!active()||id!==-1&&!g.hand[0].includes(id))return;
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
 if(!m||R.done(g)||panel.open||page!=='game'||!choices.some(x=>R.key(x)===R.key(m)))return;
 stopped();
 let p=R.actor(g),start=origin||getOrigin(p,m.id)?.getBoundingClientRect(),
   target=m.i>=0?one('#lane-'+m.t+'-'+m.i+' .lane-cards'):one('.draw-zone');
 let arrive=target?.getBoundingClientRect();
 let legalCard=m.id>=0&&R.number(m.id),destId=m.id;
 if(legalCard&&m.i>=0)destId=R.pool[m.id].id;
 const old=g,oldPhase=R.opening(g);
 g=R.play(g,m);pick=null;saveMatch();table(false,true);
 if(m.id>=0){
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
 if(!p||m.kind!=='swap')sound(m.i>=0?(legalCard?'drop':'piece'):'shuffle');
 if(R.done(g)){
   const n=session;
   job=setTimeout(()=>{if(n===session&&page==='game'&&!panel.open)scoreBox()},pref.motion&&!pref.fast?875:220);
   return;
 }
 if(oldPhase&&!R.opening(g))toast('三队已就位，开始正式出牌');
 schedule();
}
function secondary(kind){
 if(!active())return;
 const m=choices.find(m=>m.kind===kind&&m.id===pick);
 if(m)perform(m);
}
function routeChoice(m,from){
 if(!active()||!m||m.id!==pick)return;
 if(m.kind==='clear')confirmBox('撤掉'+R.ports[m.i]+'？','这一步会清空这一队的所有牌，并用掉本次行动。','确认撤队',()=>perform(m));
 else perform(m,from);
}
function prompt(){
 let opening=R.opening(g);
 if(R.done(g))return '本轮已结算。可以查看记录或打开比分。';
 if(R.actor(g))return g.last?'你已行动，等待对手出牌。':'等待对手出首牌。';
 if(!g.hand[0].length)return '已经没有手牌，本次自动让过。';
 if(pick===null){
   if(opening&&!g.hand[0].some(R.number))return '没有数字牌。选一张手牌，点「换牌」继续抽取。';
   if(opening)return '选 A–10，再点自己的一处空位。起手可以先换牌。';
   return '选择手牌或直接拖到目标。三队都以 21～26 点为有效范围。';
 }
 if(pick===-1)return '选择要撤掉的己方队伍。确认后本次行动结束。';
 const c=R.pool[pick],available=choices.filter(m=>m.id===pick),can=available.some(x=>x.i>=0);
 if(opening){
   if(!R.number(pick))return available.length?'特殊牌不能当首牌，可以先换掉或留在手中。':'首牌只能选 A–10。';
   return R.title(c)+'　选择己方空位，放下后不补牌。';
 }
 const detail=['','','','','','','','','','','','移除一张数字牌和加成','反转一队的方向，改为'+R.suitNames[c.s],'让一张数字牌增加 5 点','把己方末牌移到右一队，第三队移至第一队'];
 if(!can)return R.title(c)+'　没有合法落点。可以另选一张或弃牌。';
 return R.title(c)+'　'+(R.number(pick)?'顺箭头或同花色接牌，相邻不能同点。':detail[c.r]+'。');
}
function calcMark(board,t,i){
 const n=R.sum(board[t][i]),cap=R.caps[i],valid=R.weight(n,i),winner=R.leader(board,i);
 let mark=!n?'未起牌':n>cap?'超 '+(n-cap)+' 点':!valid?'差 '+(21-n)+' 点':winner<0?'平手':winner===t?'领先':'落后';
 return {n,mark,cl:n>cap?'over':valid&&t===winner?'won':''};
}
function lane(t,i,highlight){
 const b=g.board,a=b[t][i],l=a.at(-1),opening=R.opening(g),{n,mark,cl}=calcMark(b,t,i);
 let matches=choices.filter(m=>pick!==null&&m.id===pick&&m.i===i&&m.t===t);
 const target=matches.find(m=>m.k<0);
 const targetAttrs=m=>' role="button" tabindex="0" data-move="'+choices.indexOf(m)+'"';
 const last=highlight&&g.last?.t===t&&g.last?.i===i;
 let html='<div id="lane-'+t+'-'+i+'" class="berth '+(t?'ai':'mine')+(target?' possible':'')+(last?' last-play':'')+'"'+
   (target?targetAttrs(target):'')+' data-lane="'+t+'-'+i+'" aria-label="'+(t?'对方':'己方')+R.ports[i]+'，'+n+' 点">'+
   '<div class="reading"><div class="side-tag">'+(t?'对手':'我方')+'</div><span class="total '+cl+'">'+n+'</span><span class="flag '+cl+'">'+mark+'</span>'+
   (l?'<span class="direction" title="'+R.suitNames[l.s]+R.dirs[l.d+1]+'">'+use('suit'+l.s,l.s%2?'red':'')+['↓','↕','↑'][l.d+1]+'</span>':'')+
   '</div><div class="lane-cards" style="--gaps:'+Math.max(1,a.length-1)+'">';
 if(!l){
   html+='<div class="empty-place">'+(target?icon('plus',32):use('compass','mark'))+
     '<span class="hint-label">'+(target?'放到这里':opening?(t?'等待首牌':'首牌 A–10'):'空位')+'</span></div>';
 }
 html+=a.map((v,k)=>{
   const m=matches.find(m=>m.k===k),c=R.pool[v.id];
   let effect=(v.k?'K +5 ':'')+(v.q?'Q '+R.suits[v.s]:'');
   let label=(t?'对方':'己方')+R.ports[i]+' '+R.name(c)+' '+effect;
   return '<span data-placed="'+t+'-'+v.id+'" class="card faceup'+(m?' called':'')+'" '+(m?targetAttrs(m):'')+' title="'+label+'" aria-label="'+label+'">'+front(c)+
    (effect?'<span class="attachment">'+(v.k?'<b>+5</b>':'')+(v.q?'<b class="q">Q'+R.suits[v.s]+'</b>':'')+'</span>':'')+'</span>';
 }).join('');
 return html+'</div></div>';
}
function ribbon(i){
 let w=R.leader(g.board,i);
 return '<div class="ribbon"><h3>'+R.ports[i]+'</h3><i class="ribbon-rule"></i><span class="range">21 – 26</span>'+
  '<span class="win-sign '+(w?'coral':'mint')+'">'+(w<0?'':w?'↑ 对手':'↓ 我方')+'</span></div>';
}
function table(fresh=false,highlight=false){
 choices=R.moves(g);
 let ai=R.actor(g),opening=R.opening(g),done=R.done(g),your=!done&&!ai;
 let aux=opening?'swap':'discard',canSwap=your&&choices.some(m=>m.kind===aux&&m.id===pick);
 let canClear=your&&choices.some(m=>m.kind==='clear');
 let phase=done?'本轮结束':ai?'对手思考中':'轮到你了';
 let hint=opening?'铺首牌 '+g.board[0].filter(a=>a.length).length+' / 3':'正局 '+Math.min(7,1+Math.floor((g.step-6)/2))+' / 7';
 const board=R.ports.map((_,i)=>'<section class="column">'+lane(1,i,highlight)+ribbon(i)+lane(0,i,highlight)+'</section>').join('');
 const hand=g.hand[0].map((id,j)=>{
   let c=R.pool[id],label=R.name(c),sel=pick===id;
   return '<button class="card '+(sel?'selected ':'')+(opening&&!R.number(id)?'transient ':'')+
    (fresh&&pref.motion?'dealt':'')+'" style="--delay:'+(j*35)+'ms" data-hand="'+id+'" aria-label="'+label+'" aria-pressed="'+sel+'" '+(your?'':'disabled ')+
    'title="'+label+(c.r>10?' · '+R.types[c.r]:'')+'">'+front(c)+'<span class="hotkey">'+(j+1)+'</span></button>';
 }).join('');
 const last=g.last?.text||'首牌阶段，双方各抽 8 张';
 ui.innerHTML='<main class="room"><header class="nav"><div class="player-tag"><div class="profile-icon">'+use('compass')+'</div><div><h3>'+levels[g.level]+' · '+names[g.level]+'</h3><small>手牌 '+g.hand[1].length+'　牌库 '+g.draw[1].length+'</small></div><div class="backrow">'+arr(g.hand[1].length,()=>emptyCard(true))+'</div></div>'+
   '<div class="scorehead"><div class="score-container">我方 <b>'+g.score[0]+'</b></div><div class="midmark"><strong>第 '+g.round+' / 3 轮</strong><div class="pegrow">'+arr(3,i=>'<i class="'+(i+1===g.round?'now':i<g.round?'full':'')+'"></i>')+'</div></div><div class="score-container right"><b>'+g.score[1]+'</b> 对手</div></div>'+
   '<div class="nav-tools cluster">'+icoBtn('journal','对局记录','log')+icoBtn('rules','规则手册','book')+soundBtn()+icoBtn('settings','设置','gear')+icoBtn('home','保存并返回主菜单','home')+'</div></header>'+
   '<section class="mat">'+use('compass','watermark')+board+'</section>'+
   '<div class="announcement"><span class="phase-tag '+(ai?'thinking':'')+'"><i class="glow"></i>'+phase+'<b>'+hint+'</b></span><div id="guidance" aria-live="polite">'+prompt()+'</div><button data-do="journal" title="'+text(last)+'" class="last-action">'+icon('log',16)+text(last)+'</button></div>'+
   '<div class="deck-rail"><div class="draw-zone">'+emptyCard()+'<div><b>我的牌库</b><small>剩 <span class="num">'+g.draw[0].length+'</span> 张</small><div class="stock"><span style="width:'+(100*g.draw[0].length/g.decks[0].length)+'%"></span></div></div></div>'+
   '<div class="hand">'+(hand||'<span class="emptyhand">手牌已用完</span>')+'</div><div class="rail-actions">'+
   (done?btn('result','查看比分','log','primary')+btn('home','主菜单','home'):
    '<button data-do="'+aux+'" class="btn" '+(canSwap?'':'disabled')+'>'+icon(opening?'swap':'bin')+(opening?'换牌':'弃牌')+'</button>'+
    (pick!==null?btn('unpick','取消','close'):'<button data-do="clear" class="btn" '+(canClear?'':'disabled')+'>'+icon('redo')+'撤队</button>'))+'</div></div></main>';
 if(fresh)sound('shuffle');
}


function scoreBox(){
 if(!R.done(g))return;
 const last=g.rounds.at(-1),end=R.over(g),pts=end?g.score:last.points;
 const title=end?(pts[0]===pts[1]?'平局':pts[0]>pts[1]?'你赢了！':'对手获胜'):'第 '+g.round+' 轮结算';
 const row=(t,i)=>{let n=last.totals[t][i];return '<b class="num '+(last.leaders[i]===t?'mint':!R.weight(n,i)?'invalid':'')+'">'+n+'</b>'};
 let report=R.ports.map((port,i)=>'<div class="result-row"><span>'+port+'</span>'+row(0,i)+row(1,i)+'<span class="'+(last.leaders[i]===0?'mint':'gold')+'">'+
  (last.leaders[i]<0?'均不得分':last.leaders[i]===0?'我方 +1':'对手 +1')+'</span></div>').join('');
 let wrap='<div class="tally"><span>我方</span><strong>'+g.score[0]+' <i>∶</i> '+g.score[1]+'</strong><span>对手</span></div><div class="caption">'+(end?'最终比分':'累计比分')+'</div>'+
 '<div class="result-row header"><span>本轮</span><span>我方</span><span>对手</span><span>得分</span></div>'+report+
 '<p class="rounds">'+g.rounds.map((q,i)=>'第 '+(i+1)+' 轮　'+q.points.join(' ∶ ')).join('　 · 　')+'</p>'+
 '<div class="cluster end">'+btn('dismiss','查看牌桌')+(end?btn('home','主菜单','home')+btn('new','再来一局','redo','primary'):btn('next','下一轮','arrow','primary'))+'</div>';
 openBox(title,wrap,{kind:'results'});
 sound('piece');
}
function next(){
 if(!R.done(g)||R.over(g))return;
 g=R.next(g);saveMatch();enterGame(true);
}
function preview(m){
 if(!active()||!m||m.i<0)return;
 let b=R.apply(g.board,m),i=m.i,t=m.t,card=R.pool[m.id],n=R.sum(g.board[t][i]);
 const mark=calcMark(b,t,i);
 const s=one('#lane-'+t+'-'+i+' .reading');
 if(!s)return;
 s.classList.add('being');one('.total',s).textContent=mark.n;
 one('.flag',s).textContent=mark.mark;
 let extra='';
 if(card?.r===14){
  const next=(i+1)%3,mark2=calcMark(b,t,next),d=one('#lane-'+t+'-'+next+' .reading');
  d.classList.add('being');one('.total',d).textContent=mark2.n;one('.flag',d).textContent=mark2.mark;
  extra='　'+R.ports[next]+' → '+mark2.n;
 }
 if(card?.r===12){
  let v=b[t][i].at(-1);extra='　'+R.suitNames[v.s]+'，'+R.dirs[v.d+1];
 }
 $('guidance').textContent='预览　'+(t?'对方':'我方')+R.ports[i]+'　'+n+' → '+mark.n+' 点　'+mark.mark+extra;
}
function clearPreview(){
 if(page!=='game')return;
 all('.reading.being').forEach(s=>{
   let [t,i]=s.closest('.berth').dataset.lane.split('-').map(Number),m=calcMark(g.board,t,i);
   s.classList.remove('being');one('.total',s).textContent=m.n;one('.flag',s).textContent=m.mark;
 });
 all('.around').forEach(b=>b.classList.remove('around'));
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
 if(page==='game'&&g&&!R.over(g))saveMatch();
 if(page==='game'&&R.over(g)){g=null;saveMatch()}
 menu();
}
function dispatch(act){
 switch(act){
  case 'home':home();break;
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
  case 'swap':case 'discard':secondary(act);break;
  case 'clear':select(-1);break;
  case 'next':next();break;
  case 'result':scoreBox();break;
  default:if(page==='deck')editAction(act);
 }
}
document.addEventListener('click',e=>{
 if(lastDrop&&performance.now()-lastDrop<95)return;
 if(e.target===panel){
  let b=panel.getBoundingClientRect();
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss();
  return;
 }
 const el=e.target.closest('[data-do],[data-level],[data-hand],[data-move],[data-toggle],[data-pool],[data-pack],[data-slot]');
 if(!el||el.disabled)return;
 const data=el.dataset;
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

setMotion();
menu();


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
  '<div class="cluster">'+btn('resetDeck','标准牌组','redo')+btn('clearDeck','全部清空','bin')+icoBtn('rules','规则手册','book')+'</div></header>';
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
function editAction(act){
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



