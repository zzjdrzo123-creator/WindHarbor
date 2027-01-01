'use strict';
const R=makeRules(), AI=makeBot(R), M=makeMarket(R), A=makeArt();
const {icon,use,front,back}=A;
const SFX=makeTableAudio(),FX=makeCaravanEffects(R);
const RADIO=makeCaravanRadio(SFX,refreshRadio,refreshPosition);
const $=id=>document.getElementById(id), one=(q,n=document)=>n.querySelector(q), all=(q,n=document)=>[...n.querySelectorAll(q)];
const ui=$('root'),panel=$('overlay'), levels=['简单','中等','困难','终极困难'], names=['旅人','枪手','牌王','庄家'];
const text=x=>String(x).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const by=(a,b)=>R.pool[a].r-R.pool[b].r||R.pool[a].s-R.pool[b].s||a-b;
const arr=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const icoBtn=(id,label,s)=>'<button class="round" data-do="'+id+'" title="'+label+'" aria-label="'+label+'">'+icon(s)+'</button>';
const btn=(id,label,s='',cls='')=>'<button class="btn '+cls+'" data-do="'+id+'">'+(s?icon(s):'')+label+'</button>';
const mini=(label,content)=>'<div><small>'+label+'</small><strong>'+content+'</strong></div>';
const emptyCard=(alt=false,cls='')=>'<span class="card '+cls+'">'+back(alt)+'</span>';
const frontCard=id=>'<span class="card">'+front(R.pool[id])+'</span>';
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
 const old=read('caravanDeck'),legacy=R.checkDeck(old)?R.base():old;
 const p=read('caravan.prefs.v2')||{};
 const a=Array.isArray(p.slots)?p.slots.slice(0,4):[];
 let slots=Array.from({length:4},(_,i)=>a[i]&&!R.checkDeck(a[i].cards)?{label:String(a[i].label||'牌组 '+(i+1)).slice(0,14),cards:a[i].cards}:
  {label:i?'牌组 '+(i+1):'常用牌组',cards:i?null:legacy});
 let active=Number.isInteger(p.active)&&slots[p.active]?.cards?p.active:0;
 let level=p.level??read('caravanLevel',1);
 return {active,slots,level:[0,1,2,3].includes(level)?level:1,
   muted:!!p.muted,music:p.music==null?p.sound!==false:!!p.music,
   musicVolume:Number.isFinite(p.musicVolume)?Math.min(100,Math.max(0,p.musicVolume)):32,
   sound:p.sound!==false,night:p.night===true,volume:Number.isFinite(p.volume)?Math.min(100,Math.max(0,p.volume)):68,
   fast:!!p.fast,motion:p.motion??!matchMedia('(prefers-reduced-motion: reduce)').matches};
}
let pref=loadProfile(),g=R.restore(read('caravan.game.v3'));
let page='home',pick=null,choices=[],resumePanel=null,toastTimer,session=0,job=0,draft=null;
function setMotion(){
 document.body.classList.toggle('still',!pref.motion);
 document.body.dataset.theme=pref.night?'night':'sunset';
 if(!pref.motion)FX.clear();
 SFX.volume(pref.volume);
 if(!pref.sound||pref.muted)SFX.hush();
 RADIO.configure(pref.music&&!pref.muted,pref.musicVolume);
 document.documentElement.style.setProperty('--speed',pref.motion?'.18s':'0ms');
}
function savePref(){store('caravan.prefs.v2',pref);setMotion()}
function saveMatch(){if(!net.current)store('caravan.game.v3',g?R.save(g):null)}
function toast(s){
 clearTimeout(toastTimer);$('notice').textContent=s;$('notice').classList.add('visible');
 toastTimer=setTimeout(()=>$('notice').classList.remove('visible'),2900);
}
function sound(which='tap',pan=0){
 if(which==='win'||which==='loss')RADIO.settle();
 if(pref.sound&&!pref.muted)SFX.play(which,pan);
}
function stopped(){
 session++;clearTimeout(job);
}
function navigate(to){
 if(page==='market'&&to!=='market'){
   clearTimeout(stallClock);shownMarket=null;chosenLot=null;
 }
 stopped();clearDrag();FX.clear();RADIO.warning(false);page=to;document.body.dataset.page=page;pick=null;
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
   if(f)f();else if(page==='game')schedule();else if(page==='market')scheduleMarket();
 }
}
function dismiss(){if(panel.dataset.lock!=='true')closeBox()}
let confirmAction=null;
function confirmBox(title,description,label,action){
 confirmAction=action;
 openBox(title,'<p class="message">'+description+'</p><div class="cluster end">'+btn('dismiss','取消')+btn('accept',label,'','primary')+'</div>',{kind:'narrow'});
}
function themeBtn(){return icoBtn('theme',pref.night?'切换到莫哈维落日':'切换到霓虹夜景',pref.night?'sun':'moon')}
function soundBtn(){
 const off=pref.muted||(!pref.sound&&!pref.music);
 return icoBtn('volume',off?'恢复声音':'全部静音',off?'mute':'sound');
}
function radioBtn(){
 return '<button class="radio-dial" data-do="radio" aria-label="公路电台，背景音乐设置" title="公路电台">'+
   '<span aria-hidden="true">'+arr(5,()=>'<i></i>')+'</span><b>'+text(RADIO.playing?RADIO.track.name:'公路电台')+'</b></button>';
}
function toggle(field,label,desc=''){
 return '<button class="setting spread" role="switch" aria-checked="'+pref[field]+'" data-toggle="'+field+'"><span><b>'+label+'</b>'+
   (desc?'<small>'+desc+'</small>':'')+'</span><i></i></button>';
}
function levelField(music){
 const name=music?'音乐':'音效',val=music?pref.musicVolume:pref.volume;
 return '<label class="mix-level"><span>'+name+'音量</span><input type="range" min="0" max="100" step="1" id="'+(music?'music-volume':'mix-volume')+
   '" value="'+val+'" aria-label="'+name+'音量"><output id="'+(music?'music-value':'level-value')+'">'+val+'%</output></label>';
}
function elapsedRadioTime(seconds){
 const whole=Math.floor(Math.max(0,seconds));
 const two=value=>String(value).padStart(2,'0');
 const hours=Math.floor(whole/3600),minutes=Math.floor(whole/60)%60;
 return (hours?hours+':'+two(minutes):minutes)+':'+two(whole%60);
}
function refreshPosition(){
 const slider=$('station-seek');
 if(!slider||!RADIO.broadcast||!panel.open)return;
 const now=RADIO.position,total=RADIO.duration;
 const position=elapsedRadioTime(now),length=total?elapsedRadioTime(total):'–:––';
 if(!slider.matches(':active')){
   slider.max=String(total||1);
   slider.value=String(now);
   slider.disabled=!total;
   slider.setAttribute('aria-valuetext',position+' / '+length);
   $('station-now').textContent=position;
 }
 $('station-length').textContent=length;
}
function radioContent(){
 const station=RADIO.broadcast;
 const transport=station?'<button data-do="next-track" class="bare" title="从头播放电台" aria-label="从头播放电台">'+icon('redo',16)+'从头</button>':
   '<button data-do="next-track" class="bare" title="播放下一首">'+icon('swap',16)+'换曲</button>';
 const progress=station?'<div class="station-position"><span id="station-now">0:00</span>'+
   '<input id="station-seek" type="range" min="0" max="1" value="0" step="any" disabled aria-label="电台播放进度">'+
   '<span id="station-length">–:––</span></div>':'';
 const mode=RADIO.hasStation?'<div class="station-source"><span>'+(station?'整段循环':'曲目轮播')+'</span>'+
   '<button class="bare" data-do="switch-radio">'+icon('swap',15)+(station?'切换到怀旧歌单':'切回新维加斯电台')+'</button></div>':'';
 return (pref.muted?'<button class="unmute bare" data-do="volume">'+icon('mute',16)+' 全部静音中 · 恢复声音</button>':'')+
   toggle('music','背景音乐')+
   '<div class="radio-box"><div class="radio-strip"><i class="record" aria-hidden="true"></i><div class="track-name"><b id="song-name"></b><small id="song-artist"></small></div>'+
   transport+'</div>'+progress+mode+'</div>'+levelField(true);
}
function refreshRadio(){
 document.body.classList.toggle('broadcasting',RADIO.playing);
 const title=one('.radio-dial b');
 if(title)title.textContent=RADIO.playing?RADIO.track.name:'公路电台';
 if(!$('song-name'))return;
 const track=RADIO.track;
 $('song-name').textContent=track.title;
 $('song-artist').textContent=RADIO.unavailable?(RADIO.broadcast?'电台连接失败，点「从头」重试':'暂时无法播放，请换曲重试'):
   RADIO.broadcast?'歌曲与电台旁白':track.year+' · '+track.artist;
 refreshPosition();
}
function settingsContent(){
 return radioContent()+toggle('sound','操作音效','洗牌、落牌、特殊牌和倒数提醒')+levelField(false)+
   toggle('night','霓虹夜景',pref.night?'月光下的公路和霓虹招牌。关闭后切回落日。':'当前为莫哈维落日。开启后切换到夜景。')+
   toggle('motion','动态效果','界面过渡和出牌动画')+
   toggle('fast','快速对局','缩短电脑出牌前的等待')+
   '<div class="cluster end">'+btn('full',document.fullscreenElement?'退出全屏':'进入全屏','full')+btn('dismiss','完成','check','primary')+'</div>';
}
function radioSettings(){
 openBox('公路电台','<div id="radio-controls">'+radioContent()+'</div><div class="cluster end">'+btn('dismiss','完成','check','primary')+'</div>',{kind:'narrow radio-only'});
 refreshRadio();
}
function settings(){
 openBox('设置','<div id="preferences">'+settingsContent()+'</div>',{kind:'narrow settings'});
 refreshRadio();
}
function refreshSettings(){
 if($('preferences'))$('preferences').innerHTML=settingsContent();
 if($('radio-controls'))$('radio-controls').innerHTML=radioContent();
 refreshRadio();
}
panel.addEventListener('input',event=>{
 const el=event.target;
 if(el.id==='station-seek'){
   $('station-now').textContent=elapsedRadioTime(Number(el.value));
   el.setAttribute('aria-valuetext',$('station-now').textContent+' / '+$('station-length').textContent);
 }else if(el.id==='mix-volume'){
   pref.volume=Number(el.value);SFX.volume(pref.volume);
   $('level-value').textContent=pref.volume+'%';
 }else if(el.id==='music-volume'){
   pref.musicVolume=Number(el.value);
   RADIO.configure(pref.music&&!pref.muted,pref.musicVolume);
   $('music-value').textContent=pref.musicVolume+'%';
 }
});
panel.addEventListener('change',event=>{
 if(event.target.id==='station-seek'){
   RADIO.seek(Number(event.target.value));
 }else if(event.target.id==='mix-volume'||event.target.id==='music-volume'){
   savePref();
   if(event.target.id==='mix-volume')sound('flip');
 }
});
function syncSound(){
 let v=one('[data-do="volume"]',ui);if(v)v.outerHTML=soundBtn();
 const t=one('[data-do="theme"]',ui);if(t)t.outerHTML=themeBtn();
}
function toggleSetting(name){
 if(name==='muted'&&!pref.sound&&!pref.music){pref.sound=true;pref.muted=false}
 else pref[name]=!pref[name];
 if((name==='sound'||name==='music')&&pref[name])pref.muted=false;
 savePref();
 if(name==='sound'&&pref.sound)sound('tap');
 syncSound();
 if(name==='night'&&page==='home'&&!panel.open)menu();
 if(panel.open){
   refreshSettings();
   one('[data-toggle="'+name+'"]',panel)?.focus({preventScroll:true});
 }
}
function nextTrack(){
 pref.music=true;pref.muted=false;
 if(pref.musicVolume===0)pref.musicVolume=32;
 RADIO.next();savePref();syncSound();refreshSettings();
 one('[data-do="next-track"]',panel)?.focus({preventScroll:true});
}
async function full(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
 catch{toast('浏览器未开启全屏，也可使用 F11')}
}
document.addEventListener('fullscreenchange',refreshSettings);
function menu(){
 navigate('home');
 let resume=!!soloMarket||g&&!R.over(g),d=pref.slots[pref.active];
 const recent=net.getSeats()[0];
 ui.innerHTML='<main class="foyer">'+
 '<div class="home-tools cluster">'+radioBtn()+themeBtn()+soundBtn()+icoBtn('full','切换全屏','full')+icoBtn('settings','设置','gear')+'</div>'+
 '<section class="home-stack stack"><h1 class="wordmark"><img src="assets/marquee.webp" width="1536" height="1024" fetchpriority="high" alt="商队牌"></h1>'+
 '<button data-do="multiplayer" class="btn primary launch">'+icon('players')+'好友联机'+icon('arrow')+'</button>'+
 '<button class="btn practice" data-do="'+(resume?'resume':'practice')+'">'+icon('badge')+(soloMarket?'继续轮选':resume?'继续单机':'单人练习')+'<small>'+levels[soloMarket?.level??(resume?g.level:pref.level)]+'</small></button>'+
 '<div class="small-actions">'+btn('library','我的牌组','decks')+btn('rules','规则手册','book')+'</div>'+
 '<div class="flex home-info">'+(recent?'<button class="bare" data-do="resume-room">'+icon('players',17)+' 返回房间 '+net.format(recent.code)+'</button>':
 soloMarket?'<span>集市 · 已选 '+Math.floor((M.decks(soloMarket.market)[0].length-6)/4)+'/6 包</span>':resume?'<span>单机已走 '+g.step+' 步</span>':'<button class="bare" data-do="library">'+text(d.label)+'　'+d.cards.length+' 张</button>')+
 (resume?'<i class="dotsep"></i><button class="bare" data-do="practice">单机新局</button>':'')+'</div></section>'+
 '</main>';
}
let practiceMode='classic';
const rivals=makeRivals(R,AI);
const rotation=rivals.rotation(read('caravan.rivals.v1'),v=>store('caravan.rivals.v1',v));
function rivalPreview(level,cards=pref.slots[pref.active].cards){
 const hist=R.composition(cards);
 // A standard 6.0 save may predate the rotation. Avoid immediately
 // repeating it when seeding a new schedule for this same line-up.
 const last=g?.decks&&g.marketFirst==null&&g.level===level&&
   R.composition(g.decks[0]).join('')===hist.join('')?
   rivals.identify(level,hist,g.decks[1])?.id:null;
 return rotation.preview(level,hist,last);
}
const tips=[
 '旅人会规划三路起手，先抢能赢的牌，再防你下一步收局。',
 '枪手会估算你手里有哪些威胁，在抢分和拆路之间做取舍。',
 '牌王会推演双方的反击，保留能改写胜负的特殊牌。',
 '庄家会试算多种可能的手牌，设局抢路，残局算得更远。'
];
function practiceTip(n){
 if(practiceMode==='market')return tips[n]+' 轮选时，电脑和你看到的牌包相同。';
 const plan=rivalPreview(n);
 return '<span class="rival-plan"><b>'+names[n]+' · '+plan.name+'</b>'+
   '<small>'+plan.cards.length+' 张 · '+plan.count+' 套轮换</small></span>'+plan.hint+tips[n];
}
function practice(){
 const tabs=arr(levels.length,i=>'<button data-level="'+i+'" class="tab '+(i===pref.level?'active':'')+'" aria-pressed="'+(i===pref.level)+'">'+levels[i]+'</button>');
 const deck=pref.slots[pref.active],market=practiceMode==='market';
 openBox('单人练习',modeTabs(practiceMode)+
  (market?marketIntro():'<div class="spread practice-deck">'+icon('decks')+'<strong>'+text(deck.label)+'</strong><small>'+deck.cards.length+' 张</small>'+
  '<button class="bare" data-do="change-practice">换牌组</button></div>')+
  '<div class="level-title">对手难度</div><div class="levels" aria-label="难度">'+tabs+'</div>'+
  '<p class="practice-tip" id="practice-tip" aria-live="polite">'+practiceTip(pref.level)+'</p>'+
  '<div class="cluster end">'+(market?'<small>不限时 · 自动保存</small>':btn('lineups','双方牌组','decks'))+
  btn('new',market?'开始轮选':'开始对局','badge','primary')+'</div>',{kind:'narrow practice-setup'});
}
function difficulty(n){
 if(!Number.isInteger(n)||!levels[n])return;
 pref.level=n;savePref();
 all('[data-level]').forEach(b=>{
  let yes=Number(b.dataset.level)===n;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes);
 });
 if($('practice-tip'))$('practice-tip').innerHTML=practiceTip(n);
}
// The reminder is about the selected cards, not the slot name. It runs only
// on fresh starts, never when recovering an existing game or seat.
let defaultChoice=null;
function defaultPrompt(index,proceed,back){
 const cards=pref.slots[index]?.cards;
 if(!cards||R.deckCode(cards)!==R.deckCode(R.base()))return false;
 openBox('要先组一套牌吗？','<p class="message">你还没有选用自组牌组，当前用的是默认的 30 张牌。现在去组牌，还是直接用默认牌组开局？</p>'+
  '<div class="cluster end">'+btn('use-default','用默认牌组')+btn('build-first','现在组牌','decks','primary')+'</div>',{kind:'narrow deck-reminder',dismiss:()=>{defaultChoice=null;back(false)}});
 defaultChoice={index,proceed,back};
 return true;
}
function start(){
 const rematch=page==='game'&&g&&R.done(g);
 const market=rematch?g.marketFirst!=null:practiceMode==='market';
 const begin=()=>{
   const level=rematch?g.level:pref.level;
   if(market){
     startSoloMarket(level,rematch?1-g.marketFirst:undefined,rematch?1-g.starter:undefined);
     return;
   }
   soloMarket=null;
   // A rematch keeps the player's locked cards even after editing a
   // different slot in the lobby. The rematch gets a fresh shuffle.
   const cards=rematch?g.decks[0].slice().sort(by):pref.slots[pref.active].cards;
   const plan=rivalPreview(level,cards);
   g=R.create(cards,level,Math.random,plan.cards,rematch?1-g.starter:0);
   rotation.played(level,R.composition(cards),plan.id);
   saveMatch();enterGame(true);
 };
 const proceed=()=>{
   if(soloMarket||g&&!R.done(g)){
     const what=market?'公路集市':'「'+text(pref.slots[pref.active].label)+'」';
     confirmBox('开始新对局？','当前单机进度将被替换。新局使用'+levels[pref.level]+'难度和'+what+'。','开始新局',begin);
   }else begin();
 };
 if(!market&&!rematch&&defaultPrompt(pref.active,proceed,practice))return;
 proceed();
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
   label('哪一方赢？','只比较同一列。只有一边在范围内，这一边领先。两边都在范围内，点数高的领先。<b>双方都不合格或同分，这一路仍待定。</b> 一般要等三路都有归属。双方都无法行动时，按下方耗牌规则结算。')+
   label('从哪里开始？','从两副牌里选至少 30 张，其中至少 3 张 A～10。双方各抽 8 张，轮流给自己的三路各放一张数字牌。不弃、不补，铺完各剩 5 张。数字牌不足三张的起手会自动重发。')+
   label('轮到我能做什么？','出一张补一张，或弃一张补一张，也可撤掉自己一整队且不补牌。铺完首牌后，<b>所有牌都能弃，包括 J、Q、K 和小丑。</b>牌库空了不能弃换，但手牌仍能打。')+
   label('什么时候会跳过？','手牌用完就自动跳过。还有手牌时，要出牌、弃换、撤队都做不到才会跳过。比如只剩一张 J，牌库空、桌上也没数字牌。对方一旦放下数字牌，J 又能打，你就能继续。跳过不扣加时。')+
   label('双方都走不了怎么算？','三路都有归属时照常结算。若仍有待定路线，双方都无法行动时按已拿下的路数结算，领先方赢，同分为平局。未分出的路线不计分。')+
   label('公路集市怎么玩？','每人有相同的 6 张底牌。每轮亮 5 包，两人交替选 3 包，剩余 2 包作废，下一轮换人先选。共 4 轮，每人拿 6 包，组成 30 张再洗牌。轮选不能悔牌。首局选牌和出牌的先手分别抽签，再战时都对调。')+
   label('好友联机如何计时？','房主可选每步 30、60、90 秒或不限时。限时集市每次选包 15 秒，超时随机拿可选的一包，不扣加时。出牌计时从双方确认牌组、发牌后开始。每人每局有两次加时，归零自动续一整轮，可连用。用完再超时只代打当步，不判负。查看双方牌组、申请悔牌都不停表。')+
   label('联机可以悔牌吗？','对方行动前可申请撤回自己最后一步。对方同意后才生效，每局双方合计一次。若已补牌，把补到的牌放回牌库重新洗。已用加时不退，已结束的牌局不能撤回。')+
   label('怎样接牌？','第二张定升降，可以跳点。同花能逆向，<b>不能紧接同点牌</b>。如 ♣8、♠6、♥4 之后，可以接任意花色的 1～3，或用 ♥9 转为递增。')+
   label('如何破平手？','你领先两路，第三路双方都是 22。此时撤掉自己的第三路，对方拿下这一路，你就以 2∶1 获胜。')+
   '</section><section><h3>牌面速查</h3><p>特殊牌能挂到双方的数字牌上。每张最多挂三张，挂满后连 J 也不能直接使用。</p>'+
   effects.map(([id,a,b])=>'<div class="effect">'+frontCard(id)+'<div><strong>'+a+'</strong><p>'+b+'</p></div></div>').join('')+
   '<div class="sample-line">♠10　＋　♥9　＋　♣7　＝　26 点</div><p>先选手牌，再点亮框，也可以拖牌。数字键 1–8 选牌，Esc 取消。点分数查看商队，点左下「双方牌组」对照开局清单。双方确认准备后才发牌，清单全局不变。</p></section></div>';
 openBox('规则手册',body,{kind:'book'});
}
function skipText(a){
 if(!a?.skipped)return '';
 return (a.p?'我方':'对方')+(a.skipped==='empty'?'无手牌':'无合法行动')+'，自动跳过';
}
function logText(a){
 return R.who(a.p)+(a.automatic?'（超时代打）':'')+a.detail+
   (a.kind==='discard'&&!a.p&&a.id!=null?' · '+R.title(R.pool[a.id]):'')+(a.skipped?'。'+skipText(a):'');
}
function journal(){
 const body=g.history.length?[...g.history].reverse().map(x=>{
   const stage=x.step<6?'铺牌 '+(Math.floor(x.step/2)+1):'第 '+(x.step-5)+' 步';
   return '<li><span>'+stage+'</span><b class="'+(x.p?'gold':'mint')+'">'+text(logText(x))+'</b></li>';
 }).join(''):'<p class="message">先出一张数字牌，开始第一队。</p>';
 const who=net.current?.undo?.usedBy;
 const note=who==null?'':'<p class="taken-back">'+(who?'对方':'我方')+'已撤回过一步，本局悔牌机会已用。</p>';
 openBox('对局记录',note+'<ol class="journal">'+body+'</ol>');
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
  workBot.onerror=()=>{workBot.terminate();workBot=null;if(pendingAI){pendingAI.deliver(AI.choose(pendingAI.v,Math.random,.25));pendingAI=null}};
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
 if(worker){pendingAI={n,v,deliver};worker.postMessage([n,v])}else deliver(AI.choose(v,Math.random,.25));
}
function active(){
 return page==='game'&&g&&!R.done(g)&&!R.actor(g)&&!panel.open&&!net.busy&&!net.offline&&net.remaining()!==0;
}
function select(id){
 if(!active()||id!==-1&&!g.hand[0].includes(id))return;
 if(R.opening(g)&&!R.number(id)){toast('先用 A～10 给三路铺首牌');return}
 pick=pick===id?null:id;
 table();
}
const getOrigin=(p,id)=>{
 if(!p)return one('[data-hand="'+id+'"]');
 return [one('.backrow .card:last-child'),one('.profile-icon'),one('.player-tag h3')].find(el=>el?.offsetWidth);
};
function fly(start,end,content,dur=330,turn=false){
 if(!pref.motion||document.hidden||!start?.width||!end?.width||!Element.prototype.animate)return;
 const div=document.createElement('div');div.className='card flight lift';
 div.setAttribute('aria-hidden','true');
 div.innerHTML='<span class="flight-face">'+content+(turn?back(true):'')+'</span>';
 // Use a card-shaped origin even if a compact layout hides the opponent's
 // fan. The arc keeps the reveal centred instead of bending the face.
 const w=Math.max(18,Math.min(start.width,start.height/1.4)),h=w*1.4;
 const left=start.x+(start.width-w)/2,top=start.y+(start.height-h)/2;
 Object.assign(div.style,{top:top+'px',left:left+'px',width:w+'px',height:h+'px'});
 document.body.append(div);
 const x=end.x+end.width/2-left-w/2,y=end.y+end.width*.7-top-h/2;
 const scale=end.width/w,tilt=Math.max(-12,Math.min(12,x*.045+(turn?5:-4)));
 const duration=pref.fast?Math.min(dur,155):dur;
 const pose=(dx,dy,s,deg)=>'translate3d('+dx+'px,'+dy+'px,0) scale('+s+') rotate('+deg+'deg)';
 const film=div.animate([
   {transform:pose(0,0,1,0),opacity:.94},
   {transform:pose(x*.54,y*.5-Math.min(46,innerHeight*.052),(1+scale)*.62,tilt),opacity:1,offset:.44},
   {transform:pose(x,y,scale*1.015,-.9),opacity:1,offset:.91},
   {transform:pose(x,y,scale,0),opacity:1}
 ],{duration,easing:'cubic-bezier(.22,.64,.34,1)'});
 div.firstChild.animate([
   {transform:'rotateY('+(turn?180:0)+'deg) rotateX(0deg)'},
   {transform:'rotateY('+(turn?88:-9)+'deg) rotateX(16deg)',offset:.4},
   {transform:'rotateY(0deg) rotateX(0deg)'}
 ],{duration,easing:'cubic-bezier(.25,.54,.35,1)'});
 film.onfinish=film.oncancel=()=>div.remove();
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
 const old=g,snapshot=FX.capture(g,next,m,pref.motion);
 g=next;pick=null;saveMatch();table(false,true);
 if(Number.isInteger(m.id)&&m.id>=0){
   let destination=legalCard&&m.i>=0?one('[data-placed="'+p+'-'+destId+'"]'):null;
   if(destination)arrive=destination.getBoundingClientRect();
   else if(m.i>=0){
    const icon=snapshot.target&&one('[data-placed="'+m.t+'-'+snapshot.target.id+'"]');
    const hit=icon?.getBoundingClientRect()||snapshot.original||arrive;
    const w=Math.min(hit.width,hit.height/1.4,128);
    arrive={x:hit.x+(hit.width-w)/2,y:hit.y+(hit.height-w*1.4)/2,width:w};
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
 FX.move(old,next,m,snapshot,pref,sound);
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
 if(R.done(g))return resultHeading(g.result.winner)+'　可查看对局记录。';
 if(net.current&&net.offline)return '网络中断，正在重连。请保留页面。';
 if(net.current&&net.busy)return '正在确认行动…';
 if(g.last?.skipped&&pick===null)return skipText(g.last)+'。'+(R.actor(g)?'对方继续出牌。':'请继续出牌。');
 if(R.actor(g))return g.last?'等待对手出牌。':'对手先铺首牌。';
 if(pick===null){
   if(R.opening(g))return '用 A～10 铺满自己的三路，铺牌期不补牌。';
   if(g.step===6)return '首牌已齐。选牌后可接牌或弃牌，也可以整队撤掉。';
   if(!g.draw[0].length)return '牌库已空，不能弃换。请出牌或撤队。';
   if(g.last?.p===1&&matchMedia('(max-width:1100px)').matches)return logText(g.last);
   if(g.score[0]===2&&g.score[1]===0)return '你领先两路，只差最后一路分出归属。';
   return '选手牌看落点，点分数查看明细。三路都有归属即结算。';
 }
 if(pick===-1)return '选择要撤掉的己方队伍。撤队不补牌。';
 const c=R.pool[pick];
 if(R.opening(g))return R.number(pick)?R.title(c)+'　选择自己的空位，不补牌。':'铺牌期只能打 A～10。';
 if(!choices.some(m=>m.id===pick&&m.i>=0))return R.title(c)+' 没有合法落点。'+(g.draw[0].length?'可以另选一张或弃牌。':'空库不能弃换，可另选或撤队。');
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
   html+='<div class="empty-place">'+(target?icon('plus',32):use('chip','mark'))+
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
 return '<div class="ribbon '+(w<0?'unsold':w?'theirs':'ours')+'">'+use('trail'+i,'route-icon')+'<h3>'+R.ports[i]+'</h3><i class="ribbon-rule"></i><span class="range">21 – 26</span>'+
  '<span class="win-sign '+(w<0?'muted':w?'coral':'mint')+'">'+(w<0?tied?'平手':'待定':w?'对方':'我方')+'</span></div>';
}
function table(fresh=false,highlight=false){
 const ai=R.actor(g),opening=R.opening(g),done=R.done(g),your=!done&&!ai;
 choices=your?R.moves(g):[];
 const canDiscard=choices.some(m=>m.kind==='discard'&&m.id===pick);
 const canClear=choices.some(m=>m.kind==='clear');
 const phase=done?'本局结束':g.last?.skipped?(ai?'对方连打':'你继续出牌'):ai?(net.current?'等对方出牌':'对手思考中'):'轮到你了';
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
 const consecutive=net.current&&your&&g.last?.skipped&&pick===null;
 const discard=opening?'<span class="opening-note">首牌 A～10</span>':
   consecutive?undoButton():
   '<button data-do="discard" class="btn" '+(canDiscard?'':'disabled ')+
   'title="'+(!g.draw[0].length?'牌库已空，不能弃牌补牌':'选中任意一张手牌，弃掉后补一张')+'">'+
   (g.draw[0].length?icon('bin')+'弃牌':'空库禁弃')+'</button>';
 const peg=arr(3,i=>'<i class="led-'+(R.leader(g.board,i)+1)+'"></i>');
 const tools=icoBtn('journal','对局记录','log')+icoBtn('rules','规则手册','book')+soundBtn()+icoBtn('settings','设置','gear')+(net.current?icoBtn('room-info','房间与退出','players'):icoBtn('home','保存并返回主菜单','home'));
 const opponent=net.current?text(net.current.names[1]):levels[g.level]+' · '+names[g.level];
 const peer=net.current?'<span id="net-badge" class="net-badge"></span>':'';
 ui.innerHTML='<main class="room"><header class="nav"><div class="player-tag"><div class="profile-icon">'+use('chip')+'</div><div><h3>'+peer+opponent+'</h3><small>手牌 '+g.hand[1].length+'　牌库 '+g.draw[1].length+'</small></div><div class="backrow">'+arr(g.hand[1].length,()=>emptyCard(true))+'</div></div>'+
   '<div class="scorehead"><div class="score-container">我方 <b>'+g.score[0]+'</b></div><div class="midmark"><strong>'+(done?'已结束':'待定 '+pending+' 路')+'</strong><div class="pegrow">'+peg+'</div></div><div class="score-container right"><b>'+g.score[1]+'</b> 对方</div></div>'+
   '<div class="nav-tools cluster">'+tools+'</div></header>'+
   '<section class="mat">'+use('chip','watermark')+board+'</section>'+
   '<div class="announcement'+(net.current?.deadline?' timed':'')+'"><span class="phase-tag '+(ai?'thinking':'')+'">'+clockMarkup()+'<i class="glow"></i>'+phase+'<b>'+hint+'</b></span>'+undoPanel()+'<div id="guidance" aria-live="polite">'+prompt()+'</div><button data-do="journal" title="'+text(last)+'" class="last-action">'+icon('log',16)+text(last)+'</button></div>'+
   '<div class="deck-rail"><button class="draw-zone" data-do="lineups" title="查看双方的开局牌组" aria-label="双方牌组，我方牌库还有 '+g.draw[0].length+' 张">'+emptyCard()+
   '<span class="pack-action"><small>双方牌组'+icon('arrow',15)+'</small><span class="pack-left">牌库 '+g.draw[0].length+' 张</span></span></button>'+
   '<div class="hand">'+(hand||'<span class="emptyhand">手牌已用完</span>')+'</div><div class="rail-actions">'+
   (done?btn('result','查看结果','log','primary')+btn('home','主菜单','home'):
    (net.current&&ai&&g.last?.p===0)?undoButton():
    (ai&&g.last?.skipped)?'<span class="opening-note">已自动跳过</span>':discard+
    (pick!==null?btn('unpick','取消','close'):'<button data-do="clear" class="btn" '+(canClear?'':'disabled')+'>'+icon('redo')+'撤队</button>'))+'</div></div></main>';

 if(net.current)roomStatus();
 if(fresh)sound('shuffle');
}
// The two lists are immutable from the moment the seats are locked. Use
// opening compositions exclusively, never a draw pile or a play history.
function lineupTable(pair){
 if(!pair?.every(c=>c?.length===53)||pair.length!==2)return '<p>正在获取开局牌组…</p>';
 const header=pair.map((a,i)=>'<th scope="col">'+(i?'对方':'我方')+' · '+a.reduce((n,x)=>n+x,0)+' 张</th>').join('');
 const rows=[];
 for(let r=1;r<=14;r++){
   const joker=r===14,offset=(r-1)*4,label=joker?'小丑':R.titles[r];
   const cells=pair.map(hist=>{
     const counts=hist.slice(offset,offset+(joker?1:4)),total=counts.reduce((a,b)=>a+b,0);
     if(!total)return '';
     const suits=counts.map((n,s)=>n?
      '<span class="pip-count'+(joker?' joker':s%2?' red':'')+'" aria-label="'+(joker?'小丑':R.suitNames[s]+label)+' '+n+' 张">'+
      (joker?'★':R.suits[s])+(n>1?'<em>×'+n+'</em>':'')+'</span>':'<span></span>').join('');
     return '<div class="lineup-pips">'+suits+'<strong>'+total+' 张</strong></div>';
   });
   if(cells.some(Boolean))rows.push('<tr><th scope="row">'+label+'</th>'+cells.map(c=>'<td>'+(c||'—')+'</td>').join('')+'</tr>');
 }
 return '<table class="lineups" aria-label="双方开局牌组组成"><thead><tr><th scope="col">点数</th>'+header+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
}
function lineupClock(){
 const clock=$('lineup-time'),left=net.remaining();
 if(!panel.open||!clock||left===null)return;
 const secs=Math.ceil(left/1000);
 const extra=net.current.extensions?.[R.actor(g)]||0;
 const label=(R.actor(g)?'对方':'我方')+' · '+(secs?secs+'s 加时×'+extra:net.offline?'等待重连':extra?'正在加时':'正在代打');
 if(clock.textContent!==label)clock.textContent=label;
 clock.classList.toggle('urgent',secs<=10);
}
function lineupsView(next=false){
 if(next&&(net.current||page!=='game'||!g||!R.done(g)||g.marketFirst!=null))return;
 const setup=page==='home',preview=setup||next;
 const level=setup?pref.level:g.level;
 const mine=setup?pref.slots[pref.active].cards:g?.decks?.[0];
 const plan=preview?rivalPreview(level,mine):!net.current&&g.marketFirst==null?
   rivals.identify(level,R.composition(mine),g.decks[1]):null;
 const decks=preview?[mine,plan.cards]:g?.decks;
 const pair=net.current?net.current.lineups:decks?.map(R.composition);
 const clock=net.current?.deadline?'<small id="lineup-time" role="timer" aria-live="off"></small>':'';
 const code=preview?exportList('查看'+names[level]+(next?'下局':'本局')+'的牌组码',R.deckCode(decks[1])):
   exportList('我的集市牌组码',net.current?.myDraftCode||(g?.marketFirst!=null?R.deckCode(decks[0]):''));
 const sub=plan?'<b class="gold">'+names[level]+' · '+plan.name+'</b>　':'';
 const note=preview?'按公开牌组备牌，不看手牌。':'只显示开局带的牌，打出或抽到后清单不变。';
 const back=btn('dismiss',next?'返回结算':setup?'返回练习':'返回牌桌','back',next?'':'primary');
 openBox((next?'下局双方牌组':'双方牌组')+clock,'<p class="lineup-help">'+sub+note+(clock?'计时继续。':'')+'</p>'+
   lineupTable(pair)+code+'<div class="cluster end">'+back+(next?btn('new','再来一局','redo','primary'):'')+'</div>',
   {kind:plan?'lineups-view with-plan':'lineups-view',dismiss:next?scoreBox:setup?practice:null});
 lineupClock();
}
function resultHeading(winner){
 return winner===null?'本局平局':winner===0?'你赢了！':'对方获胜';
}
function scoreBox(){
 if(!R.done(g))return;
 const {winner,reason}=g.result;
 const title='<span class="medallion">'+use('chip')+'</span>'+resultHeading(winner);
 const exhausted=g.hand.every(h=>!h.length)?'双方手牌已用完':'双方都无法行动';
 const explanation={sold:'三路均已分出归属',
   exhausted:exhausted+(winner===null?'，双方拿下的路数相同':'，按已拿下的路数结算'),
   empty:(winner?'我方':'对方')+'手牌已用完',stuck:(winner?'我方':'对方')+'已无合法行动',
   resign:(winner?'我方':'对方')+'已认输'}[reason];
 const leaders=R.standings(g.board).leaders;
 const row=(t,i)=>{const n=R.sum(g.board[t][i]);return '<b class="num '+(leaders[i]===t?'mint':!R.weight(n)?'invalid':'')+'">'+n+'</b>'};
 const report=R.ports.map((port,i)=>'<div class="result-row"><span>'+port+'</span>'+row(0,i)+row(1,i)+'<span class="'+(leaders[i]===0?'mint':'gold')+'">'+
  (leaders[i]<0?'未计分':leaders[i]===0?'我方':'对方')+'</span></div>').join('');
 const buttons=net.current?rematchButtons():btn('dismiss','查看牌桌')+btn('home','主菜单','home')+btn('new',g.marketFirst!=null?'重新轮选':'再来一局','redo','primary');
 const next=!net.current&&g.marketFirst==null?rivalPreview(g.level,g.decks[0]):null;
 const offer=next?'<button type="button" class="rival-next" data-do="next-lineups">'+
   '<span>下局对手　<b>'+next.name+'</b> · '+next.cards.length+' 张</span><span>下局牌组'+icon('arrow')+'</span></button>':'';
 const wrap='<div class="tally"><span>我方</span><strong>'+g.score[0]+' <i>∶</i> '+g.score[1]+'</strong><span>对方</span></div><div class="caption">'+explanation+'</div>'+
  '<div class="result-row header"><span>商队</span><span>我方</span><span>对方</span><span>归属</span></div>'+report+
  (net.current?matchStats():offer)+'<div class="cluster end">'+buttons+'</div>';
 openBox(title,wrap,{kind:'results'});
 panel.classList.toggle('victory',winner===0);
 panel.classList.toggle('drawn',winner===null);
 FX.award(net.current?net.current.code+'-'+net.current.number:g,winner===null?null:winner===0,pref,sound);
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
 if(act.startsWith('market-')||act.startsWith('mode-')){marketAction(act);return}
 switch(act){
  case 'home':home();break;
  case 'practice':practiceMode='classic';practice();break;
  case 'rules':rules();break;
  case 'library':library();break;
  case 'settings':settings();break;
  case 'full':full();break;
  case 'volume':toggleSetting('muted');break;
  case 'radio':radioSettings();break;
  case 'next-track':nextTrack();break;
  case 'switch-radio':
   RADIO.switchSource();refreshSettings();
   one('[data-do="switch-radio"]',panel)?.focus({preventScroll:true});
   break;
  case 'theme':toggleSetting('night');break;
  case 'new':start();break;
  case 'resume':if(soloMarket)resumeMarket();else enterGame();break;
  case 'dismiss':dismiss();break;
  case 'accept':{const cb=confirmAction;confirmAction=null;closeBox(true);if(cb)cb();break}
  case 'journal':journal();break;
  case 'lineups':lineupsView();break;
  case 'next-lineups':lineupsView(true);break;
  case 'copy-deck':copyDeck();break;
  case 'change-practice':library(pref.active,practice);break;
  case 'use-default':
  case 'build-first':{
    if(!defaultChoice||!panel.open||!panel.classList.contains('deck-reminder'))break;
    const {index,proceed,back}=defaultChoice;
    defaultChoice=null;closeBox(true);
    if(act==='use-default')proceed();else library(index,back);
    break;
  }
  case 'unpick':pick=null;table();break;
  case 'discard':secondary(act);break;
  case 'clear':select(-1);break;
  case 'result':scoreBox();break;
  default:if(page==='deck')editAction(act);else roomAction(act);
 }
}
document.addEventListener('click',e=>{
 if(e.isTrusted&&(pref.muted||!e.target.closest('[data-do="volume"]')))RADIO.unlock();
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
 if(e.isTrusted&&!e.repeat&&['Enter',' ','1','2','3','4','5','6','7','8'].includes(e.key))RADIO.unlock();
 if(panel.open||e.ctrlKey||e.altKey||e.metaKey||e.repeat||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
 if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-move]')){e.preventDefault();e.target.closest('[data-move]').click();return}
 if(e.key==='Escape'){
  if(drag)clearDrag();
  if(page==='game'&&pick!==null){pick=null;table()}
  else if(page==='deck')editAction('leave');
  else if(page==='game')settings();
  return;
 }
 if(page==='market'&&/^[1-5]$/.test(e.key))one('[data-do="market-lot-'+(+e.key-1)+'"]')?.click();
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
let returnFromLibrary=null;
function library(index=pref.active,back=null){
 returnFromLibrary=back;
 navigate('deck');loadSlot(index);editor();
}
function finishLibrary(saved=false){
 const back=returnFromLibrary;
 returnFromLibrary=null;
 menu();
 if(back)back(saved);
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
 let title='<header class="editor-nav spread"><div class="cluster">'+icoBtn('leave',returnFromLibrary?'返回开局设置':'返回主菜单','back')+'<h2>我的牌组</h2></div>'+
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
// Starter lists fill only the import field. Replacing a saved slot still
// requires the same explicit import and save steps as a pasted deck code.
function fillExample(which){
 const field=$('import-code');
 if(!field)return;
 const sample=rivals.samples.find(x=>x.id===which);
 if(!sample)return;
 field.value=R.deckCode(sample.cards);
 field.dispatchEvent(new Event('input'));
}
function deckTransfer(){
 const deck=[...draft.ids],code=R.deckCode(deck);
 const content='<div class="join-form deck-transfer">'+
  '<div class="transfer-share"><div class="spread"><strong class="gold">当前选择 · '+deck.length+' 张</strong>'+
  (code?btn('copy-deck','复制','copy'):'')+'</div>'+
  (code?'<input aria-label="当前牌组码" id="export-code" readonly value="'+code+'">':
   '<small>当前选择还不能生成牌组码。'+text(R.checkDeck(deck))+'。</small>')+
  '<small id="copy-message" role="status">牌组码只包含选中的牌，可发给朋友或带到其他设备。</small></div>'+
  '<div class="transfer-load"><div class="or">试用牌组 · 导入到第 '+(draft.index+1)+' 套</div>'+
  '<div class="example-packs" role="group" aria-label="试用牌组">'+
     rivals.samples.map(x=>btn('sample-'+x.id,x.name)).join('')+'</div>'+
  '<input aria-label="导入牌组码" id="import-code" placeholder="在此粘贴 CV1 开头的牌组码" autocomplete="off" spellcheck="false" maxlength="128">'+
  '<small id="import-message" role="status">仅替换编辑中的选牌。点「保存并使用」才会写入本机。</small>'+
  '<div class="cluster end">'+btn('dismiss','返回')+'<button data-do="import-deck" class="btn primary" disabled>导入选牌</button></div></div></div>';
 openBox('牌组码',content,{kind:'narrow transfer-dialog'});
 const source=$('export-code'),field=$('import-code'),save=one('[data-do="import-deck"]');
 source?.addEventListener('focus',()=>source.select());
 field.addEventListener('input',()=>{
   const ids=R.readDeckCode(field.value);
   save.disabled=!ids;
   const result=$('import-message');
   const code=ids&&R.deckCode(ids);
   const sample=ids&&rivals.samples.find(x=>R.deckCode(x.cards)===code);
   for(const button of all('.example-packs button',panel))
     button.setAttribute('aria-pressed',String(!!sample&&button.dataset.do==='sample-'+sample.id));
   result.className=ids?'mint':field.value.trim()?'coral':'';
   result.textContent=sample?sample.hint:ids?'共 '+ids.length+' 张，数字牌 '+R.countNumbers(ids)+' 张。导入后请保存。':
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
 if(act.startsWith('sample-')){fillExample(act.slice(7));return}
 if(act==='import-deck'){importDeck();return}
 if(act==='leave'){
  if(dirty())confirmBox(returnFromLibrary?'返回开局设置？':'返回主菜单？','这次还没有保存的改动将被放弃。','放弃改动',finishLibrary);
  else finishLibrary();
  return;
 }
 if(act==='useDeck'){
   let cards=[...draft.ids].sort((a,b)=>a-b),label=draft.label.trim();
   if(R.checkDeck(cards)||!label)return;
   pref.active=draft.index;pref.slots[draft.index]={label,cards};
   savePref();finishLibrary(true);
   if(persist&&!panel.open)toast(g&&!R.over(g)?'已保存。回主菜单新开对局时使用':'已使用「'+label+'」 · '+cards.length+' 张');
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
 if(!/^(all|none|suit[0-3])$/.test(act))return;
 let ids=R.pool.filter(c=>c.pack===draft.pack&&(act.startsWith('suit')?c.s===Number(act.at(-1))&&c.r<=13:true)).map(c=>c.id);
 let add=act==='all'||(act!=='none'&&!ids.every(id=>draft.ids.has(id)));
 for(const id of ids)if(add)draft.ids.add(id);else draft.ids.delete(id);
 $('catalog').innerHTML=rows();editStats();
}



