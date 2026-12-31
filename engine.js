'use strict';
/* Wind Harbor · single source of truth for the player, simulations and the AI worker. */
function makeRules(){
 const suits=['♠','♥','♣','♦'], suitNames=['黑桃','红心','梅花','方块'];
 const titles=['','A','2','3','4','5','6','7','8','9','10','J','Q','K','★'];
 const ports=['第一队','第二队','第三队'], caps=Object.freeze([26,26,26]);
 const dirs=['递减','双向','递增'];
 const pool=Array.from({length:108},(_,id)=>Object.freeze({
   id, r:id%54>=52?14:1+Math.floor(id%54/4), s:id%54%4, pack:Math.floor(id/54)
 }));
 const types=['','','','','','','','','','','','拆卸','转舵','加载','潮汐'];
 const title=c=>c.r===14?'★ 潮汐':suits[c.s]+titles[c.r];
 const name=c=>c.r===14?'小丑牌':suitNames[c.s]+titles[c.r];
 const number=id=>id%54<40;
 const countNumbers=ids=>ids.reduce((n,id)=>n+Number(number(id)),0);
 const count=xs=>xs.map(r=>r.length);
 const who=t=>t?'对手':'你';
 const base=()=>[0,0,0,2,3,4,4,3,3,4,3,1,2,1].flatMap((n,i)=>pool.filter(c=>c.r===i+1).slice(0,n).map(c=>c.id));
 function checkDeck(ids){
   if(!Array.isArray(ids)||ids.some(id=>!Number.isInteger(id)||id<0||id>=108))return '牌组中有无效的卡牌';
   if(ids.length!==new Set(ids).size)return '同一副牌中的一张牌只能选一次';
   if(ids.length<30)return '还需选 '+(30-ids.length)+' 张牌';
   if(countNumbers(ids)<3)return '每路都要一张首牌，请至少选 3 张 A–10';
   return '';
 }
 function shuffle(input,rng=Math.random){
   let a=input.slice();
   for(let i=a.length-1;i>0;i--){let j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
   return a;
 }
 const value=c=>c.r+(c.k?5:0);
 const sum=a=>{let n=0;for(let j=0;j<a.length;j++)n+=value(a[j]);return n};
 const weight=(v,i)=>v<=caps[i]&&v>=caps[i]-5?v:0;
 function leader(board,i){
   const a=weight(sum(board[0][i]),i), b=weight(sum(board[1][i]),i);
   return a===b?-1:a>b?0:1;
 }
 function valid(a,c){
   if(c.r>10)return false;
   const v=a.at(-1);
   return !v||v.r!==c.r&&(!v.d||v.s===c.s||Math.sign(c.r-v.r)===v.d);
 }
 const opening=g=>g.step<6;
 const done=g=>g.step===20;
 const over=g=>done(g)&&g.round===3;
 const actor=g=>(g.round-1+g.step)%2;
 const status=g=>done(g)?'end':opening(g)?'open':'play';
 function create(deck=base(),level=1,rng=Math.random){
   const error=checkDeck(deck);if(error)throw Error(error);
   return next({version:2,round:0,level,decks:[deck.slice(),base()],score:[0,0],history:[],rounds:[]},rng);
 }
 function next(g,rng=Math.random){
   if(g.round!==0&&(!done(g)||over(g)))throw Error('还不能进入下一轮');
   let draw=g.decks.map(d=>shuffle(d,rng));
   return {...g,round:g.round+1,step:0,board:[[[],[],[]],[[],[],[]]],
     draw,hand:draw.map(d=>d.splice(0,8)),seen:[[],[]],last:null};
 }
 function canSwap(g,p,id){
   if(!opening(g)||!g.draw[p].length)return false;
   if(!number(id))return true;
   let need=g.board[p].filter(row=>!row.length).length;
   return countNumbers(g.hand[p])+countNumbers(g.draw[p])>need;
 }
 const key=m=>[m.kind,m.id,m.t,m.i,m.k].join('/');
 function legalOpen(board,hand,p,exchange){
   let ms=[];
   for(const id of hand){
     if(number(id))for(let i=0;i<3;i++)if(!board[p][i].length)
       ms.push({kind:'open',id,t:p,i,k:-1});
     if(exchange(id))ms.push({kind:'swap',id,t:p,i:-1,k:-1});
   }
   return ms;
 }
 function legal(board,hand,p){
   let ms=[];
   if(!hand.length)return [{kind:'pass',id:-1,t:p,i:-1,k:-1}];
   for(const id of hand){
     const c=pool[id];
     for(let t=0;t<2;t++)for(let i=0;i<3;i++){
       let a=board[t][i];
       if(c.r<=10){
         if(t===p&&valid(a,c))ms.push({kind:'play',id,t,i,k:-1});
       }else if(c.r===14||c.r===12){
         if(a.length&&(c.r===12||t===p))ms.push({kind:'play',id,t,i,k:a.length-1});
       }else{
         for(let k=0;k<a.length;k++)if(c.r===11||!a[k].k)ms.push({kind:'play',id,t,i,k});
       }
     }
     ms.push({kind:'discard',id,t:p,i:-1,k:-1});
   }
   for(let i=0;i<3;i++)if(board[p][i].length)ms.push({kind:'clear',id:-1,t:p,i,k:-1});
   return ms;
 }
 function moves(g){
   if(done(g))return [];
   const p=actor(g);
   return opening(g)?legalOpen(g.board,g.hand[p],p,id=>canSwap(g,p,id)):legal(g.board,g.hand[p],p);
 }
 // Only the changed lane(s) are copied. Simulations never mutate a live table.
 function apply(board,m){
   const {kind,id,i,k,t}=m;
   if(i<0)return board;
   const z=board.slice(),side=z[t]=board[t].slice(),a=side[i]=side[i].slice();
   const c=pool[id],old=a[k];
   if(kind==='clear')a.length=0;
   else if(c.r<=10)a.push({...c,d:a.length?Math.sign(c.r-a.at(-1).r):0,k:false,q:false});
   else if(c.r===11)a.splice(k,1);
   else if(c.r===12)a[k]={...old,d:old.d?-old.d:0,s:c.s,q:true};
   else if(c.r===13)a[k]={...old,k:true};
   else{
     a.pop();
     const next=(i+1)%3,b=side[next];
     side[next]=[...b,{...old,d:b.length?Math.sign(old.r-b.at(-1).r):0}];
   }
   return z;
 }
 function describe(board,m,p){
   let {kind,id,i,k,t}=m;
   const c=pool[id],n=who(p);
   if(kind==='swap')return n+'换掉了 '+title(c);
   if(kind==='pass')return n+'没有手牌，本次让过';
   if(kind==='discard')return n+'弃掉了 '+title(c);
   if(kind==='clear')return n+'清空了'+ports[i];
   if(kind==='open')return n+'在'+ports[i]+'放下首牌 '+title(c);
   if(c.r<=10)return n+'在'+ports[i]+'打出 '+title(c);
   let v=pool[board[t][i][k].id],where=(t===p?'己方':'对方')+ports[i];
   if(c.r===14)return n+'将 '+title(v)+' 从'+ports[i]+'移至'+ports[(i+1)%3];
   if(c.r===12)return n+'用 '+title(c)+' 为'+where+'转舵';
   if(c.r===13)return n+'用 K 给'+where+'的 '+title(v)+' 加了 5 点';
   return n+'用 J 移除了'+where+'的 '+title(v);
 }
 function play(g,m){
   if(!m||!moves(g).some(x=>key(x)===key(m)))throw Error('当前局面不能这样出牌');
   let p=actor(g),draw=g.draw.slice(),hand=g.hand.slice(),seen=g.seen.slice();
   if(m.id>=0){
     hand[p]=hand[p].filter(id=>id!==m.id);
     seen[p]=seen[p].concat(m.id);
     if(m.kind!=='open'&&draw[p].length){
       draw[p]=draw[p].slice();hand[p].push(draw[p].pop());
     }
   }
   const last={p,...m,round:g.round,step:g.step,text:describe(g.board,m,p)};
   let z={...g,draw,hand,seen,board:apply(g.board,m),last,history:g.history.concat(last),
     step:g.step+(m.kind==='swap'?0:1)};
   if(done(z)){
     let leaders=ports.map((_,i)=>leader(z.board,i));
     let points=[0,1].map(p=>leaders.filter(w=>w===p).length);
     z.score=g.score.map((s,p)=>s+points[p]);
     z.rounds=g.rounds.concat({points,leaders,totals:z.board.map(row=>row.map(sum))});
   }
   return z;
 }
 // Validate a saved game by replaying the public trace and checking card ownership.
 function sane(g){
   try{
     if(!g||g.version!==2||![0,1,2].includes(g.level)||!Number.isInteger(g.round)||g.round<1||g.round>3)return false;
     if(g.decks.length!==2||g.decks.some(checkDeck)||!Number.isInteger(g.step)||g.step<0||g.step>20)return false;
     let board,step=0,current=0,sc=[0,0],rs=[],seen;
     const start=()=>{board=[[[],[],[]],[[],[],[]]];step=0;current++;seen=[[],[]]};
     start();
     for(const act of g.history){
       if(step===20)start();
       let p=(current-1+step)%2;
       if(current!==act.round||act.p!==p||act.step!==step||!Number.isInteger(act.id))return false;
       if(act.id>=0&&(!g.decks[p].includes(act.id)||seen[p].includes(act.id)))return false;
       if(act.id>=0)seen[p].push(act.id);
       if(act.text!==describe(board,act,p))return false;
       board=apply(board,act);if(act.kind!=='swap')step++;
       if(step===20){
         const leaders=ports.map((_,i)=>leader(board,i));
         let points=sc.map((s,t)=>leaders.filter(w=>w===t).length);
         rs.push({leaders,points,totals:board.map(row=>row.map(sum))});sc=sc.map((s,t)=>s+points[t]);
       }
     }
     if(current<g.round&&step===20)start();
     if(g.round!==current||g.step!==step||rs.length!==g.rounds.length)return false;
     const eq=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
     if(!eq(seen,g.seen)||!eq(board,g.board)||!eq(sc,g.score))return false;
     if(!rs.every((r,i)=>Object.entries(r).every(([k,v])=>eq(v,g.rounds[i][k]))))return false;
     for(let p=0;p<2;p++){
       const all=g.hand[p].concat(g.draw[p],g.seen[p]);
       if(all.length!==g.decks[p].length||new Set(all).size!==all.length||!all.every(id=>g.decks[p].includes(id)))return false;
     }
     return done(g)||moves(g).length>0;
   }catch{return false}
 }
 // Only visible information leaves the engine, even in expert mode.
 function view(g){
   let p=actor(g);
   return {p,level:g.level,board:g.board,round:g.round,score:g.score,
     step:g.step,hand:g.hand[p],unknown:g.decks.map((d,t)=>d.filter(id=>!g.seen[t].includes(id)&&(t!==p||!g.hand[t].includes(id))).sort((a,b)=>a-b)),
     otherSize:g.hand[1-p].length,choices:moves(g)};
 }
 return {suits,suitNames,titles,types,ports,caps,dirs,pool,title,name,number,countNumbers,count,who,base,checkDeck,
   shuffle,value,sum,weight,leader,valid,opening,done,over,actor,status,create,next,canSwap,key,legal,legalOpen,moves,apply,describe,play,sane,view};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeRules;


