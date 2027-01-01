'use strict';
/* Only the solo save contains the complete stall order. Online selection,
   like play, always renders the current seat's projection from the server. */
let soloMarket=readMarket(),shownMarket=null,chosenLot=null,stallClock=0,stallTick='';
function readMarket(){
 const data=read('caravan.game.v3');
 if(data?.version!==4||![0,1,2,3].includes(data.level)||![0,1,null].includes(data.starter))return null;
 const market=M.restore(data.market);
 if(!market||M.done(market)&&data.starter==null)return null;
 return {version:4,market,level:data.level,starter:data.starter};
}
function modeTabs(mode){
 return '<div class="mode-tabs" role="group" aria-label="对局模式">'+
  ['标准对局','公路集市'].map((s,i)=>{
    const m=i?'market':'classic';
    return '<button data-do="mode-'+m+'" aria-pressed="'+(m===mode)+'">'+icon(i?'decks':'badge')+s+'</button>';
  }).join('')+'</div>';
}
function marketIntro(){
 return '<div class="market-intro"><div><b>同池轮选</b> · 每轮亮 5 包，双方交替拿 3 包，下轮换人先选。共 4 轮，每人拿 6 包。</div>'+
  '<div class="base-strip"><span>相同底牌</span>'+M.base(0).map(frontCard).join('')+'</div>'+
  '<small>底牌和选到的 24 张一起洗入牌组。先选、先出分别抽签。</small></div>';
}
function marketTiming(secs){
 return secs?'每次选包 15 秒，超时随机拿一包，不扣出牌加时。':'轮选和出牌均不限时。';
}
function startSoloMarket(level,first,starter=null){
 g=null;
 soloMarket={version:4,market:M.create(Math.random,first),level,starter};
 store('caravan.game.v3',soloMarket);
 resumeMarket();
}
function resumeMarket(){
 navigate('market');
 renderMarket(M.view(soloMarket.market));
}
function includePack(p,index){
 const d=M.pick(soloMarket.market,p,index);
 // Even the offline save keeps the opening seat undecided until the
 // last pick. A rematch already has its two seats reversed.
 const starter=M.done(d)&&soloMarket.starter==null?Math.floor(Math.random()*2):soloMarket.starter;
 soloMarket={...soloMarket,market:d,starter};
 store('caravan.game.v3',soloMarket);
 renderMarket(M.view(d));
}
function scheduleMarket(){
 clearTimeout(job);
 if(page!=='market'||net.current||panel.open||!soloMarket||M.actor(soloMarket.market)!==1)return;
 const expected=soloMarket;
 job=setTimeout(()=>{
   if(soloMarket===expected&&page==='market'&&!net.current&&!panel.open){
     const v=M.view(expected.market,1);
     includePack(1,M.choose(v,expected.level));
   }
 },pref.fast?310:880);
}
function exportList(summary,code){
 if(!code)return '';
 return '<details class="rival-pack"><summary>'+summary+'</summary>'+
   '<div class="code-input"><input id="export-code" readonly aria-label="牌组码" value="'+text(code)+'">'+btn('copy-deck','复制','copy')+'</div>'+
   '<small id="copy-message" role="status">在「我的牌组」中打开「牌组码」，粘贴后导入选牌。</small></details>';
}
function showReview(title,note,pair,actions,code){
 ui.innerHTML='<main class="lobby review manifest"><section class="lobby-card">'+
  '<div class="spread"><button class="bare" data-do="home">'+icon('home')+'主菜单</button><span class="gold">'+title+'</span>'+soundBtn()+'</div>'+
  '<div class="manifest-grid"><div class="manifest-info"><div class="manifest-stamp" aria-hidden="true">'+use('chip')+'</div><h1>双方牌组</h1>'+
  note+'</div>'+lineupTable(pair)+'<div class="manifest-action">'+exportList('我的集市牌组码',code)+actions+'</div></div></section></main>';
}
function reviewSoloMarket(v){
 shownMarket=null;
 navigate('market-review');
 showReview('公路集市 · '+levels[soloMarket.level],
  '<p>轮选完毕。双方各有 23 张数字牌和 7 张特殊牌。洗牌后，'+(soloMarket.starter?names[soloMarket.level]:'你')+'先出牌。</p>',
  v.selected.map(R.composition),
  '<div class="ready-foot"><span>开局后仍可对照</span>'+btn('market-start','开始对局','badge','primary')+'</div>',R.deckCode(v.selected[0]));
}
function marketBrief(r){
 const ready=r.requests[0];
 const seats=r.names.map((s,i)=>'<span>'+text(s)+'<small class="'+(r.requests[i]?'mint':'muted')+'">'+(r.requests[i]?'已准备':'未准备')+'</small></span>').join('');
 ui.innerHTML='<main class="lobby review market-brief"><section class="lobby-card">'+
  '<div class="spread"><button class="bare" data-do="home">'+icon('home')+'主菜单</button><span class="gold">出牌 · '+timerLabel(r.turnSeconds)+'</span>'+soundBtn()+'</div>'+
  '<h1>公路集市</h1>'+marketIntro()+
  '<p>双方准备后才亮牌。选包不能撤回，选完再确认发牌。'+marketTiming(r.turnSeconds)+'</p>'+
  '<div class="ready-names">'+seats+'</div><div class="ready-foot"><span id="review-status" role="status"></span>'+
  btn('draft-ready',ready?'取消准备':'准备轮选',ready?'back':'check',ready?'':'primary')+'</div>'+
  (!r.seat?'<button class="bare stop-room" data-do="close-room">关闭房间</button>':'')+'</section></main>';
}
function lotName(x){return x.cards.map(id=>R.title(R.pool[id])).join(' ')}
function lotButton(x){
 const [a,b,c,f]=x.cards,r=R.pool[f].r,owner=x.taken===null?'':(x.taken?'对方':'我方')+(x.automatic?'代选':'已拿');
 const kind=['移除','转向','翻倍','清牌'][r-11];
 return '<button class="market-lot suit-'+r+(owner?' taken':'')+'" data-do="market-lot-'+x.index+'" aria-pressed="false" disabled aria-label="第 '+(x.index+1)+' 包 '+lotName(x)+' '+kind+' '+owner+'">'+
  '<span class="lot-id">0'+(x.index+1)+'</span><span class="lot-cards">'+[f,a,b,c].map(frontCard).join('')+'</span>'+
  '<span class="lot-kind">'+(r===14?'小丑':R.titles[r])+'<i> · </i><b>'+kind+'</b></span>'+
  (owner?'<span class="lot-seal '+(x.taken?'their':'ours')+'">'+owner+'</span>':'')+'</button>';
}
function renderMarket(v){
 shownMarket=v;chosenLot=null;
 if(v.turn===null){sound('claim');reviewSoloMarket(v);return}
 const r=net.current,last=v.history.at(-1),peer=r?r.names[1]:names[soloMarket.level];
 const seq=arr(3,i=>{
   const p=v.first^(v.round%2)^(i%2);
   const state=i===v.step%3?'now':i<v.step%3?'past':'';
   return '<span class="'+state+'">'+(p?'对方':'我方')+(state==='past'?' ✓':'')+'</span>';
 });
 const pile=(i,label)=>'<div class="market-pile"><span>'+text(label)+'</span><b>'+v.selected[i].length+'<small> / 30</small></b></div>';
 const stamp=last?(last.p?'对方':'我方')+(last.automatic?'超时代选':'拿到')+'第 '+(last.round+1)+' 轮 '+(last.index+1)+' 号包　'+lotName(last):'每包 4 张，拿走后对方不能再选。';
 ui.innerHTML='<main class="market-floor">'+
  '<header class="market-nav"><div class="cluster">'+(r?icoBtn('market-room','房间与退出','players'):icoBtn('home','主菜单','home'))+'<h1>公路集市</h1></div>'+
  '<div class="market-round"><span>第 '+(v.round+1)+' / 4 轮</span><div class="route-dots" aria-hidden="true">'+arr(4,i=>'<i class="'+(i===v.round?'lit':i<v.round?'spent':'')+'"></i>')+'</div></div>'+
  '<div class="cluster">'+themeBtn()+soundBtn()+'</div></header>'+
  '<section class="market-table"><div class="market-top">'+pile(0,'我方')+
  '<div class="market-turn"><div class="market-sequence" aria-label="本轮次序">'+seq+'</div>'+
  '<div class="market-call" role="status"><strong id="market-turn">'+(v.turn?'等待对方选牌':'轮到你选牌')+'</strong>'+
  (r?.deadline?'<b id="market-time" role="timer"></b>':'')+'</div></div>'+pile(1,peer)+'</div>'+
  '<div class="market-offers">'+v.offers.map(lotButton).join('')+'</div>'+
  '<div class="market-controls">'+btn('market-list','已选对照','decks')+
  '<span id="market-help" aria-live="polite"></span>'+btn('market-take','拿下这包','check','primary')+'</div></section>'+
  '<footer class="market-foot"><span>'+stamp+'</span><span>'+(r?.deadline?'超时随机选包':'不限时')+' · 本轮选满 3 包换摊</span></footer></main>';
 if(v.step%3===0)sound('shuffle');else sound(last?.p?'drop':'claim');
 if(last?.automatic)toast((last.p?'对方':'我方')+'选牌超时，已随机取第 '+(last.index+1)+' 包。');
 marketStatus();scheduleMarket();
}
function canTake(){
 return page==='market'&&shownMarket?.turn===0&&!net.busy&&!net.offline&&net.remaining()!==0;
}
function marketStatus(){
 clearTimeout(stallClock);
 if(page!=='market'||!$('market-turn'))return;
 const v=shownMarket,r=net.current,active=canTake(),lot=v.offers[chosenLot],left=net.remaining();
 const secs=left===null?null:Math.ceil(left/1000);
 const label=net.offline?'正在重连':net.busy?'正在确认':left===0?'正在随机选包':v.turn?'等待对方选牌':'轮到你选牌';
 if($('market-turn').textContent!==label)$('market-turn').textContent=label;
 const help=lot?lotName(lot)+'　·　确认后不能撤回':v.turn?'等待时可查看双方已选的牌':'选一包，再确认拿下';
 if($('market-help').textContent!==help)$('market-help').textContent=help;
 for(const x of v.offers){
   const el=one('[data-do="market-lot-'+x.index+'"]');
   el.disabled=!active||x.taken!==null;
   el.setAttribute('aria-pressed',String(x.index===chosenLot));
 }
 one('[data-do="market-take"]').disabled=!active||!lot;
 if(left===null)return;
 const urgent=active&&secs<=5;
 for(const el of [$('market-time'),$('market-list-time')]){
   if(!el)continue;
   const s=(el.id==='market-time'?'':v.turn?'对方 · ':'我方 · ')+secs+'s';
   if(el.textContent!==s)el.textContent=s;
   el.classList.toggle('urgent',urgent);
 }
 RADIO.warning(urgent);
 const key=r.code+'-'+r.revision+'-'+secs;
 if(urgent&&stallTick!==key&&!document.hidden){stallTick=key;sound('tick')}
 if(left)stallClock=setTimeout(marketStatus,document.hidden?900:220);
}
function marketAction(act){
 if(act.startsWith('mode-')){
   const mode=act==='mode-market'?'market':'classic';
   if(panel.classList.contains('practice-setup')){practiceMode=mode;practice()}
   else if(panel.classList.contains('room-setup'))setHostMode(mode);
   return;
 }
 if(act==='market-start'&&page==='market-review'&&!net.current&&soloMarket&&M.done(soloMarket.market)){
   const {market,level,starter}=soloMarket,[mine,theirs]=M.decks(market);
   g=R.create(mine,level,Math.random,theirs,starter);g.marketFirst=market.first;
   soloMarket=null;shownMarket=null;
   saveMatch();enterGame(true);return;
 }
 if(page!=='market'||!shownMarket)return;
 if(act==='market-room'&&net.current){
   const r=net.current;
   const clock=r.deadline?'<small id="market-list-time" role="timer"></small>':'';
   openBox('公路集市'+clock,'<p class="message">房间 '+net.format(r.code)+' · '+text(r.names[1])+(r.peerOnline?'在线。':'暂离。')+
     '返回主菜单保留席位，轮选继续。'+marketTiming(r.turnSeconds)+'</p><div class="cluster end">'+
     (r.seat?'':btn('close-room','关闭房间','','warn'))+btn('home','主菜单','home')+btn('dismiss','回集市','','primary')+'</div>',{kind:'narrow'});
   marketStatus();return;
 }
 if(act==='market-list'){
   const clock=net.current?.deadline?'<small id="market-list-time" role="timer"></small>':'';
   openBox('已选对照'+clock,'<p class="lineup-help">包括相同的 6 张底牌。'+(clock?'查看时继续计时。':'')+'</p>'+
    lineupTable(shownMarket.selected.map(R.composition))+
    '<div class="cluster end">'+btn('dismiss','返回轮选','back','primary')+'</div>',{kind:'lineups-view'});
   marketStatus();return;
 }
 if(!canTake())return;
 if(act.startsWith('market-lot-')){
   const index=Number(act.slice('market-lot-'.length));
   if(shownMarket.offers[index]?.taken!==null)return;
   chosenLot=chosenLot===index?null:index;
   sound('flip');marketStatus();
 }
 if(act==='market-take'&&chosenLot!==null){
   if(net.current)net.send('pick',{index:chosenLot});
   else includePack(0,chosenLot);
 }
}
