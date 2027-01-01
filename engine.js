'use strict';
/* Caravan · One rules engine for the table, the bot and the room server. */
function makeRules(){
 const suits=['♠','♥','♣','♦'], suitNames=['黑桃','红心','梅花','方块'];
 const titles=['','A','2','3','4','5','6','7','8','9','10','J','Q','K','★'];
 const ports=['第一队','第二队','第三队'], caps=Object.freeze([26,26,26]);
 const dirs=['递减','双向','递增'];
 const pool=Array.from({length:108},(_,id)=>Object.freeze({
   id, r:id%54>=52?14:1+Math.floor(id%54/4), s:id%54%4, pack:Math.floor(id/54)
 }));
 const types=['','','','','','','','','','','','移除','转向','翻倍','清牌'];
 const title=c=>c.r===14?'★ 小丑':suits[c.s]+titles[c.r];
 const name=c=>c.r===14?'小丑牌':suitNames[c.s]+titles[c.r];
 const number=id=>Number.isInteger(id)&&id>=0&&id<pool.length&&id%54<40;
 const countNumbers=ids=>ids.reduce((n,id)=>n+Number(number(id)),0);
 const count=xs=>xs.map(r=>r.length);
 const who=t=>t?'对手':'你';
 const base=()=>[0,0,0,2,3,4,4,3,3,4,3,1,2,1].flatMap((n,i)=>pool.filter(c=>c.r===i+1).slice(0,n).map(c=>c.id));
 function checkDeck(ids){
   if(!Array.isArray(ids)||ids.length>pool.length||Array.from(ids).some(id=>!Number.isInteger(id)||id<0||id>=108))return '牌组中有无效的卡牌';
   if(ids.length!==new Set(ids).size)return '同一副牌中的一张牌只能选一次';
   if(ids.length<30)return '还需选 '+(30-ids.length)+' 张牌';
   if(countNumbers(ids)<3)return '每路都要一张首牌，请至少选 3 张 A–10';
   return '';
 }
 // One bit per card, in both packs. A small check digit pair catches
 // transcription mistakes. Codes include no player or room information.
 function checksum(digits){
   const sum=digits.reduce((n,x,i)=>n+x*(i+1),0);
   return (sum%251).toString(16).padStart(2,'0').toUpperCase();
 }
 function deckCode(ids){
   if(checkDeck(ids))return '';
   const digits=Array(27).fill(0);
   for(const id of ids)digits[id>>2]|=1<<(id%4);
   const body=digits.map(x=>x.toString(16)).join('').toUpperCase();
   return 'CV1-'+body.match(/.{9}/g).join('-')+'-'+checksum(digits);
 }
 function readDeckCode(input){
   if(typeof input!=='string'||input.length>128)return null;
   const code=input.replace(/[\s-]/g,'').toUpperCase();
   if(!/^(?:CV1|WH1)[A-F0-9]{29}$/.test(code))return null;
   const digits=[...code.slice(3,-2)].map(x=>parseInt(x,16));
   if(checksum(digits)!==code.slice(-2))return null;
   const ids=pool.filter(c=>digits[c.id>>2]&(1<<(c.id%4))).map(c=>c.id);
   return checkDeck(ids)?null:ids;
 }
 function shuffle(input,rng=Math.random){
   let a=input.slice();
   for(let i=a.length-1;i>0;i--){let j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
   return a;
 }
 // Deal uniformly from the legal opening hands. Sampling the number of
 // numerals first avoids unbounded redeals, even with only three in a deck.
 function openingOrder(ids,rng=Math.random){
   const error=checkDeck(ids);
   if(error)throw Error(error);
   const nums=shuffle(ids.filter(number),rng);
   const faces=shuffle(ids.filter(id=>!number(id)),rng);
   function choose(n,k){
     if(k<0||k>n)return 0;
     let x=1;
     for(let i=1;i<=k;i++)x=x*(n-i+1)/i;
     return x;
   }
   const weights=[3,4,5,6,7,8].map(k=>choose(nums.length,k)*choose(faces.length,8-k));
   let pick=rng()*weights.reduce((x,y)=>x+y,0),k=3;
   while(k<8&&pick>=weights[k-3]){pick-=weights[k-3];k++}
   const hand=shuffle([...nums.splice(0,k),...faces.splice(0,8-k)],rng);
   return hand.concat(shuffle(nums.concat(faces),rng));
 }
 const value=c=>c.r*2**(c.k||0);
 function sum(a){
   let n=0;
   for(const c of a)n+=value(c);
   return n;
 }
 const weight=(v,i=0)=>v<=caps[i]&&v>=21?v:0;
 function leader(board,i){
   const a=weight(sum(board[0][i]),i), b=weight(sum(board[1][i]),i);
   return a===b?-1:a>b?0:1;
 }
 function standings(board){
   const leaders=ports.map((_,i)=>leader(board,i));
   const score=[0,1].map(p=>leaders.filter(w=>w===p).length);
   return {leaders,score,winner:leaders.includes(-1)?null:score[0]>1?0:1};
 }
 function valid(a,c){
   if(!c||c.r>10)return false;
   const v=a.at(-1);
   return !v||v.r!==c.r&&(!v.d||v.s===c.s||Math.sign(c.r-v.r)===v.d);
 }
 const opening=g=>g.step<6;
 const done=g=>g.result!=null;
 // A pass is not a move. Consecutive actions can belong to one seat.
 // The parity fallback reads rooms already in progress before passes existed.
 const actor=g=>g.turn??(g.starter+g.step)%2;
 const status=g=>done(g)?'end':opening(g)?'open':'play';
 const key=m=>[m.kind,m.id,m.t,m.i,m.k].join('/');
 function fromOrders(decks,level=1,starter=0){
   if(!Array.isArray(decks)||decks.length!==2||![0,1].includes(starter)||![0,1,2,3].includes(level))
     throw Error('开局参数错误');
   for(const d of decks){
     const error=checkDeck(d);
     if(error)throw Error(error);
     if(countNumbers(d.slice(0,8))<3)throw Error('起手不足三张数字牌');
   }
   return {
     version:3,level,starter,turn:starter,step:0,board:[[[],[],[]],[[],[],[]]],
     decks:decks.map(d=>d.slice()),hand:decks.map(d=>d.slice(0,8)),draw:decks.map(d=>d.slice(8)),
     deckSizes:count(decks),score:[0,0],history:[],last:null,result:null
   };
 }
 function create(deck=base(),level=1,rng=Math.random,other=base(),starter=0){
   return fromOrders([openingOrder(deck,rng),openingOrder(other,rng)],level,starter);
 }
 function legalOpen(board,hand,p){
   const ms=[];
   for(const id of hand)if(number(id)){
     for(let i=0;i<3;i++)if(!board[p][i].length)ms.push({kind:'open',id,t:p,i,k:-1});
   }
   return ms;
 }
 function legal(board,hand,p,canDraw=true){
   const ms=[];
   if(!hand.length)return ms;
   for(const id of hand){
     if(number(id)){
       for(let i=0;i<3;i++)if(valid(board[p][i],pool[id]))ms.push({kind:'play',id,t:p,i,k:-1});
     }else{
       for(let t=0;t<2;t++)for(let i=0;i<3;i++){
         const lane=board[t][i];
         for(let k=0;k<lane.length;k++)if(lane[k].faces.length<3)ms.push({kind:'play',id,t,i,k});
       }
     }
     if(canDraw)ms.push({kind:'discard',id,t:p,i:-1,k:-1});
   }
   for(let i=0;i<3;i++)if(board[p][i].length)ms.push({kind:'clear',id:-1,t:p,i,k:-1});
   return ms;
 }
 function moves(g){
   if(done(g))return [];
   const p=actor(g);
   return opening(g)?legalOpen(g.board,g.hand[p],p):legal(g.board,g.hand[p],p,g.draw[p].length>0);
 }
 // r and id never change. s is the current suit, d is the direction if
 // this card is exposed. The printed suit always remains on pool[id].
 function placed(id,prev,faces=[],oldDirection=0){
   const c=pool[id];
   let s=c.s,k=0,q=0;
   for(const f of faces){
     const addon=pool[f];
     if(addon.r===13)k++;
     if(addon.r===12){q++;s=addon.s}
   }
   const baseDirection=prev?Math.sign(c.r-prev.r):0;
   const d=baseDirection?(q%2?-baseDirection:baseDirection):prev?oldDirection:0;
   return {...c,s,d,k,q,faces};
 }
 function rebuild(a){
   return a.map((v,j)=>placed(v.id,a[j-1],v.faces,v.d));
 }
 function apply(board,m){
   const {kind,id,i,k,t}=m;
   if(i<0)return board;
   const z=board.slice();
   function replace(side,index,lane){
     if(z[side]===board[side])z[side]=board[side].slice();
     z[side][index]=lane;
   }
   const a=board[t][i],c=pool[id];
   if(kind==='clear')replace(t,i,[]);
   else if(number(id))replace(t,i,a.concat(placed(id,a.at(-1))));
   else if(c.r===11)replace(t,i,rebuild(a.filter((_,j)=>j!==k)));
   else{
     const target=a[k],updated=a.slice();
     const fallback=c.r===12&&target.d?-target.d:target.d;
     updated[k]=placed(target.id,a[k-1],target.faces.concat(id),fallback);
     replace(t,i,updated);
     // Two players may own the very same card ID. Preserve one location,
     // never all cards with that ID. Resolve the whole sweep before scoring.
     if(c.r===14){
       const ref=pool[target.id];
       for(let side=0;side<2;side++)for(let index=0;index<3;index++){
         const lane=z[side][index];
         const keep=lane.filter((v,j)=>(side===t&&index===i&&j===k)||
           (ref.r===1?pool[v.id].s!==ref.s:v.r!==ref.r));
         if(keep.length!==lane.length)replace(side,index,rebuild(keep));
       }
     }
   }
   return z;
 }
 function describe(before,m,p,after){
   const {kind,id,i,k,t}=m,c=pool[id];
   if(kind==='discard')return '弃了一张手牌';
   if(kind==='clear')return '撤掉了'+ports[i];
   if(kind==='open')return '在'+ports[i]+'放下首牌 '+title(c);
   if(number(id))return '在'+ports[i]+'打出 '+title(c);
   const v=before[t][i][k],where=(t===p?'己方':'对方')+ports[i]+'的 '+title(pool[v.id]);
   if(c.r===11)return '用 J 移除了'+where+(v.faces.length?' 和附牌':'');
   if(c.r===12)return '把 '+title(c)+' 挂在'+where+(k===before[t][i].length-1?'，改变接牌条件':'');
   if(c.r===13)return '用 K 让'+where+' 翻倍至 '+value(v)*2+' 点';
   const size=b=>b.reduce((n,row)=>n+row.reduce((x,a)=>x+a.length,0),0);
   return '给'+where+' 挂小丑，移除 '+(size(before)-size(after))+' 张'+(v.r===1?'同花色':'同点')+'牌';
 }
 function play(g,input){
   const m=input&&moves(g).find(x=>x.kind===input.kind&&x.id===input.id&&x.t===input.t&&x.i===input.i&&x.k===input.k);
   if(!m)throw Error('当前局面不能这样出牌');
   const p=actor(g),draw=g.draw.slice(),hand=g.hand.slice();
   if(m.id>=0){
     hand[p]=hand[p].filter(id=>id!==m.id);
     if(m.kind!=='open'&&draw[p].length){
       hand[p].push(draw[p][0]);draw[p]=draw[p].slice(1);
     }
   }
   const board=apply(g.board,m);
   const last={...m,p,step:g.step,detail:describe(g.board,m,p,board)};
   const {winner,score}=standings(board);
   const z={...g,board,hand,draw,score,turn:1-p,step:g.step+1,last,history:g.history.concat(last)};
   if(winner!==null)z.result={winner,reason:'sold'};
   else if(!opening(z)){
     // An empty stock still allows plays from hand and disbanding. A player
     // without cards cannot disband. Test both seats against the NEW board:
     // e.g. a blocked jack can become playable again after the next move.
     const canAct=side=>hand[side].length>0&&
       (draw[side].length>0||legal(board,hand[side],side,false).length>0);
     if(!canAct(1-p)){
       if(canAct(p)){
         z.turn=p;
         last.skipped=hand[1-p].length?'stuck':'empty';
       }else{
         const tied=score[0]===score[1];
         z.result={winner:tied?null:score[0]>score[1]?0:1,reason:'exhausted'};
       }
     }
   }
   return z;
 }
 // Only the original deal and legal moves are needed to restore a game.
 // Replaying them prevents forged scores, damaged hands and stale rule versions.
 function save(g){
   return {version:3,level:g.level,starter:g.starter,decks:g.decks,
     ...(g.marketFirst!=null?{marketFirst:g.marketFirst}:{}),
     history:g.history.map(({kind,id,t,i,k})=>({kind,id,t,i,k}))};
 }
 function restore(data){
   if(!data||data.version!==3||!Array.isArray(data.history)||data.history.length>pool.length*4)return null;
   try{
     let g=fromOrders(data.decks,data.level,data.starter);
     if(data.marketFirst!=null){
       if(![0,1].includes(data.marketFirst)||g.decks.some(d=>d.length!==30||countNumbers(d)!==23)||new Set(g.decks.flat()).size!==60)return null;
       g.marketFirst=data.marketFirst;
     }
     for(const m of data.history)g=play(g,m);
     return g;
   }catch{return null}
 }
 function sane(g){
   try{return !!g&&JSON.stringify(restore(save(g)))===JSON.stringify(g)}catch{return false}
 }
 // Only the public starting counts, exposed cards and hand sizes are known
 // about the opponent. The sorted reserve contains no draw-order signal.
 function view(g){
   const p=actor(g),seen=new Set(g.history.filter(a=>a.p!==p&&a.i>=0).map(a=>a.id));
   return {p,level:g.level,board:g.board,step:g.step,hand:g.hand[p].slice(),
     reserve:g.draw[p].slice().sort((a,b)=>a-b),otherSize:g.hand[1-p].length,
     lineup:composition(g.decks[1-p]),otherDraw:g.draw[1-p].length,
     unseen:pool.filter(c=>!seen.has(c.id)).map(c=>c.id),choices:moves(g)};
 }
 // A fixed histogram is independent of the order of every draw. Combine
 // matching cards across packs and put all four jokers in the last bin.
 function composition(cards){
   const counts=Array(53).fill(0);
   for(const id of cards)counts[Math.min(52,id%54)]++;
   return counts;
 }
 // Public table projected into the recipient's coordinate system: self = 0.
 // Blank placeholders carry counts only. Never spread a private game here.
 function project(g,seat){
   const sides=[seat,1-seat];
   const history=g.history.map(a=>({
     kind:a.kind,p:a.p^seat,t:a.t^seat,i:a.i,k:a.k,step:a.step,detail:a.detail,automatic:!!a.automatic,
     ...(a.skipped?{skipped:a.skipped}:{}),
     id:a.kind==='discard'&&a.p!==seat?null:a.id
   }));
   const blanks=n=>Array(n).fill(null);
   return {version:3,starter:g.starter^seat,turn:actor(g)^seat,step:g.step,board:sides.map(t=>g.board[t]),
     hand:[g.hand[seat].slice(),blanks(g.hand[1-seat].length)],draw:sides.map(t=>blanks(g.draw[t].length)),
     deckSizes:sides.map(t=>g.deckSizes[t]),score:sides.map(t=>g.score[t]),history,last:history.at(-1)||null,
     result:g.result?{winner:g.result.winner===null?null:g.result.winner^seat,reason:g.result.reason}:null};
 }
 return {suits,suitNames,titles,types,ports,caps,dirs,pool,title,name,number,countNumbers,count,who,base,checkDeck,deckCode,readDeckCode,
   shuffle,openingOrder,value,sum,weight,leader,standings,valid,opening,done,over:done,actor,status,create,fromOrders,
   key,legal,legalOpen,moves,apply,describe,play,save,restore,sane,view,composition,project};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeRules;
