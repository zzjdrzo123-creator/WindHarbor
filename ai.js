'use strict';
/* Planner runs in a worker with only the information available to its seat. */
function makeBot(R){
 const {pool,valid,sum,value,apply,legal,number,weight}=R;
 const WIN=10000;
 function worth(id){
   const r=pool[id].r;
   if(r===11||r===13)return 11;
   if(r===12)return 1.5;
   if(r===14)return 4;
   return r*.77+1;
 }
 function opening(v,rand){
   const {choices,hand,level,board,p}=v;
   if(level===0)return choices[Math.floor(rand()*choices.length)];
   let best=-Infinity,chosen;
   for(const m of choices){
     const a=pool[m.id],other=board[1-p][m.i][0];
     let score=a.r*1.45+rand()*.25;
     // Prefer foundations with multiple ways to sell using the remaining hand.
     const reach=[];
     for(const id of hand)if(number(id)&&id!==m.id){
       const b=pool[id];
       if(b.r===a.r)continue;
       let fit=0;
       for(const id2 of hand)if(id2!==m.id&&id2!==id){
         const c=pool[id2];
         let values=[];
         if(c.r===13)values=[2*a.r+b.r,a.r+2*b.r];
         else if(c.r<=10&&c.r!==b.r&&(c.s===b.s||Math.sign(b.r-a.r)===Math.sign(c.r-b.r)))
           values=[a.r+b.r+c.r];
         for(const val of values)if(weight(val))fit=Math.max(fit,val-19);
       }
       reach.push(fit);
     }
     reach.sort((a,b)=>b-a);
     score+=(reach[0]||0)*.8+(reach[1]||0)*.25;
     if(level===2&&other)score+=other.r===a.r?.1:other.r*.035;
     if(score>best){best=score;chosen=m}
   }
   return chosen;
 }
 // Capture only ends the game when the third pair is decided. Selling a
 // low third lane to the opponent can itself be the winning move.
 function staticScore(board,p){
   let score=0,ours=0,theirs=0;
   function progress(n){
     if(n>26)return -12-Math.min(18,n-26);
     if(n>=21)return 30+(n-21)*3.6;
     return n*.96+(n>=11&&n<=19?4:0);
   }
   for(let i=0;i<3;i++){
     const x=sum(board[p][i]),y=sum(board[1-p][i]);
     const a=weight(x),d=weight(y);
     if(a>d)ours++;
     if(a<d)theirs++;
     score+=progress(x)-progress(y);
   }
   if(ours+theirs===3)return ours>theirs?WIN:-WIN;
   return score+(ours-theirs)*72;
 }
 function potential(board,hand,p){
   let s=0;
   for(const lane of board[p]){
     let n=sum(lane),best=0;
     for(const id of hand){
       const c=pool[id];
       if(number(id)){
         if(valid(lane,c))best=Math.max(best,weight(n+c.r));
       }else if(c.r===13||c.r===11){
         for(const v of lane)if(v.faces.length<3)best=Math.max(best,weight(n+(c.r===13?1:-1)*value(v)));
       }
     }
     if(best>weight(n))s+=best-16;
   }
   return s;
 }
 function expand(board,hand,p,choices,root=false){
   const seen=new Set(),list=[];
   for(const m of choices){
     const c=pool[m.id];
     const tag=[m.kind,c?.r,c&&(c.r<=10||c.r===12)?c.s:'',m.t,m.i,m.k].join('/');
     if(seen.has(tag))continue;
     seen.add(tag);
     const z=apply(board,m);
     let s=staticScore(z,p);
     if(Math.abs(s)<WIN){
       if(m.id>=0)s-=worth(m.id)*.52;
       if(m.kind==='clear')s-=2;
       if(m.kind==='discard')s-=1.3;
       if(root)s+=potential(z,hand.filter(id=>id!==m.id),p);
     }
     list.push({m,z,s});
   }
   return list.sort((a,b)=>b.s-a.s);
 }
 // No legal response means a pass unless both players are blocked.
 function finalValue(board,p){
   const {score}=R.standings(board);
   return Math.sign(score[p]-score[1-p])*WIN;
 }
 function bestReply(board,hand,p,draw,other,otherDraw){
   const legalMoves=legal(board,hand,p,draw);
   if(!legalMoves.length){
     return legal(board,other,1-p,otherDraw).length?staticScore(board,p):finalValue(board,p);
   }
   let best=-WIN;
   for(const m of legalMoves){
     const s=staticScore(apply(board,m),p);
     if(s===WIN)return s;
     if(s>best)best=s;
   }
   return best;
 }
 // A reproducible, legal pack. The same list can be copied from practice.
 function championDeck(){
   const counts={6:3,7:2,8:2,9:3,10:4,11:7,13:8,14:1};
   return Object.entries(counts).flatMap(([rank,n])=>pool.filter(c=>c.r===+rank).slice(0,n).map(c=>c.id));
 }

 // Cover two routes with disjoint combinations. In particular, do not count
 // the very same king as the finishing card on all three foundations.
 function dealPlan(v,rand){
   const {hand,board,choices,p}=v;
   const cache=new Map();
   let best=-Infinity,choice;
   function rate(lanes,left){
     const key=lanes.map(l=>l[0]?.id).sort((a,b)=>a-b).join();
     if(cache.has(key))return cache.get(key);
     const plans=lanes.map(l=>{
       const a=l[0];
       const ways=[{bits:0,score:a.r*.7}];
       for(let i=0;i<left.length;i++)for(let j=i+1;j<left.length;j++){
         const b=pool[left[i]],c=pool[left[j]];
         if(b.r>10&&b.r!==13||c.r>10&&c.r!==13)continue;
         let total=0;
         for(const [x,y] of [[b,c],[c,b]]){
           if(x.r>10||x.r===a.r)continue;
           if(y.r===13)total=Math.max(total,weight(2*a.r+x.r),weight(a.r+2*x.r));
           else if(y.r!==x.r&&(y.s===x.s||Math.sign(x.r-a.r)===Math.sign(y.r-x.r)))
             total=Math.max(total,weight(a.r+x.r+y.r));
         }
         if(total)ways.push({bits:1<<i|1<<j,score:20+(total-21)*2.2});
       }
       return ways;
     });
     let score=0;
     for(const a of plans[0])for(const b of plans[1])if(!(a.bits&b.bits))
       for(const c of plans[2])if(!((a.bits|b.bits)&c.bits))score=Math.max(score,a.score+b.score+c.score);
     score+=lanes.reduce((s,l)=>s+l[0].r*.8,0);
     cache.set(key,score);
     return score;
   }
   function fill(b,left,first){
     const i=b[p].findIndex(x=>!x.length);
     if(i>=0){
       for(const id of left)if(number(id))
         fill(apply(b,{kind:'open',t:p,i,id,k:-1}),left.filter(n=>n!==id),first);
       return;
     }
     let score=rate(b[p],left)+rand()*.15;
     for(let j=0;j<3;j++)score+=b[p][j][0].r*(board[1-p][j][0]?.r||6)*.035;
     if(score>best){best=score;choice=first}
   }
   for(const m of choices)fill(apply(board,m),hand.filter(n=>n!==m.id),m);
   return choice;
 }
 // The public deck is a fixed histogram, not an ordered list. Remove only
 // exposed cards, so a face-down discard is never identified as a known card.
 function possibilities(v){
   const available=new Set(v.unseen??pool.map(c=>c.id));
   if(!v.lineup)return [...available];
   const counts=v.lineup.slice(),ids=[];
   for(const {id} of pool)if(!available.has(id))counts[Math.min(id%54,52)]--;
   for(const id of available){
     const index=Math.min(id%54,52);
     if(counts[index]>0){counts[index]--;ids.push(id)}
   }
   return ids;
 }
 function distinct(hand){
   const kinds=new Set(),out=[];
   for(const id of hand){
     const r=pool[id].r;
     const k=r===11||r===13||r===14?60+r:id%54;
     if(kinds.has(k))continue;
     kinds.add(k);out.push(id);
   }
   return out;
 }
 // Progress reflects the tempo required to sell, not just the running sum.
 // A busted route with no simple repair often costs two or three actions.
 function development(lane,n){
   if(!n)return -19;
   if(n>26){
     let repair=false;
     for(const x of lane)if(x.faces.length<3&&weight(n-value(x)))repair=true;
     return repair?-9:-28;
   }
   if(n>=21)return 38+(n-21)*4.5;
   return n<=10?n*1.7-6:19+Math.min(n-11,6)*1.25;
 }
 function pressure(b,p){
   let score=0,our=0,opp=0;
   for(let i=0;i<3;i++){
     const a=b[p][i],d=b[1-p][i],x=sum(a),y=sum(d);
     const l=weight(x),r=weight(y);
     if(l>r)our++;else if(r>l)opp++;
     score+=development(a,x)-development(d,y);
   }
   if(our+opp===3)return our>opp?WIN:-WIN;
   return score+76*(our-opp)+(our===2?24:opp===2?-24:0);
 }
 function inHand(id){
   const r=pool[id].r;
   return r===13?20:r===11?17:r===14?10:r===12?2:2+r*.69;
 }
 function advance(seat,m){
   if(m.id<0)return seat;
   const hand=seat.hand.filter(id=>id!==m.id);
   if(seat.stock.length)hand.push(seat.stock[0]);
   return {hand,stock:seat.stock.slice(1)};
 }
 // Generate all legal tactical finishes before applying any search-width
 // limit. Equal-rank jacks and kings are interchangeable, queens are not.
 function branches(b,seat,p,root=false){
   const legalMoves=legal(b,distinct(seat.hand),p,seat.stock.length>0);
   const options=[];
   for(const m of legalMoves){
     const z=apply(b,m),s=pressure(z,p);
     if(s===WIN)return [{m,z,s,rank:s}];
     const cost=m.id<0?4:inHand(m.id)*(seat.stock.length ? .85 : .38);
     let rank=s-cost-(m.kind==='discard'?4:0);
     if(root)rank+=potential(z,seat.hand.filter(id=>id!==m.id),p)*2;
     options.push({m,z,s,rank});
   }
   return options.sort((a,b)=>b.rank-a.rank);
 }
 // Negamax on a sampled deal. A skip consumes neither a card nor depth.
 // Depth is counted in actions, so a player may act twice in succession.
 function champion(v,rand,effort){
   if(v.step<6)return dealPlan(v,rand);
   const {p,board,hand,reserve=[],otherSize=5,otherDraw=0}=v;
   const seat={hand,stock:reserve};
   const roots=branches(board,seat,p,true);
   if(!roots.length)return v.choices[0];
   if(roots[0].s===WIN||roots.length===1)return roots[0].m;
   // Solve the known final hand against an empty seat, including voluntary
   // disbands. The node cap also bounds unusual all-face hands on long tables.
   let budget=0;
   function solve(b,us,their,t,depth,alpha,beta,passed=false){
     const list=branches(b,us,t);
     budget-=list.length+1;
     if(!list.length){
       if(passed)return finalValue(b,t);
       return -solve(b,their,us,1-t,depth,-beta,-alpha,true);
     }
     if(list[0].s===WIN)return WIN;
     const limit=depth>1?4:6;
     let best=-Infinity;
     for(const x of list.slice(0,limit)){
       let score=x.s;
       if(score!==-WIN){
         const next=advance(us,x.m);
         const nextCan=their.hand.length&&(their.stock.length||legal(x.z,their.hand,1-t,false).length);
         if(!nextCan&&(!next.hand.length||!next.stock.length&&!legal(x.z,next.hand,t,false).length))
           score=finalValue(x.z,t);
         else if(depth>1&&budget>0)
           score=-solve(x.z,their,next,1-t,depth-1,-beta,-alpha);
         else{
           const material=(a)=>a.hand.reduce((n,id)=>n+inHand(id),0);
           score+=material(next)-material(their)+
             1.9*potential(x.z,next.hand,t)-2.25*potential(x.z,their.hand,1-t);
         }
       }
       best=Math.max(best,score);
       alpha=Math.max(alpha,best);
       if(alpha>=beta)break;
     }
     return best;
   }
   if(!otherSize&&!reserve.length){
     const empty={hand:[],stock:[]};
     let best=-Infinity,pick=roots[0].m;
     for(const x of roots){
       budget=3000;
       const score=x.s===-WIN?-WIN:-solve(x.z,empty,advance(seat,x.m),1-p,hand.length*2+4,-WIN,WIN);
       if(score>best){best=score;pick=x.m}
       if(best===WIN)break;
     }
     return pick;
   }
   const unknown=possibilities(v);
   const count=Math.max(4,Math.round(18*effort));
   const worlds=Array.from({length:count},()=>{
     const ids=R.shuffle(unknown,rand);
     return [{hand,stock:R.shuffle(reserve,rand)},{hand:ids.slice(0,otherSize),stock:ids.slice(otherSize,otherSize+otherDraw)}];
   });
   // Reuse the same samples across competing actions. Favor immediate wins
   // and penalize lines where an opponent has a winning reply.
   const candidates=roots.filter(x=>x.s!==-WIN).slice(0,Math.max(9,Math.round(18*effort)));
   if(!candidates.length)return roots[0].m;
   function evaluate(x,depth,n,cap){
     let total=0;
     for(const [ours,theirs] of worlds.slice(0,n)){
       budget=cap;
       const score=-solve(x.z,theirs,advance(ours,x.m),1-p,depth,-WIN,WIN);
       total+=score===WIN?470:score===-WIN?-590:score;
     }
     return total/n;
   }
   for(const x of candidates)x.value=evaluate(x,2,count,1250)+x.rank*.24;
   candidates.sort((a,b)=>b.value-a.value);
   const top=candidates.slice(0,Math.max(3,Math.round(6*effort)));
   for(const x of top){
     const end=reserve.length+otherDraw===0&&otherSize+hand.length<7;
     x.value=x.value*.45+evaluate(x,end?7:4,Math.max(3,Math.ceil(count*.6)),end?5000:1800)*.75;
   }
   return top.sort((a,b)=>b.value-a.value)[0].m;
 }
 function choose(v,rand=Math.random,effort=1){
   if(!v.choices.length)return null;
   if(v.level===3)return champion(v,rand,effort);
   if(v.step<6)return opening(v,rand);
   const {p,board,level,hand,reserve,otherSize,unseen,otherDraw}=v;
   const list=expand(board,hand,p,v.choices,level>0);
   if(otherSize===0&&reserve?.length===0){
     for(const option of list){
       const rest=hand.filter(id=>id!==option.m.id);
       if(!legal(option.z,rest,p,false).length)option.s=finalValue(option.z,p);
     }
     list.sort((a,b)=>b.s-a.s);
   }
   if(list[0].s===WIN||list.length===1)return list[0].m;
   if(!level){
     const safe=list.filter(x=>x.s>-WIN);
     if(!safe.length||rand()<.35)return list[0].m;
     return safe[Math.floor(rand()*Math.min(5,safe.length))].m;
   }
   if(level===1)return list[0].m;
   const scenarios=Array.from({length:Math.max(2,Math.round(8*effort))},()=>({
     other:R.shuffle(unseen,rand).slice(0,otherSize),
     card:reserve[Math.floor(rand()*reserve.length)]
   }));
   const candidates=list.filter(x=>x.s>-WIN).slice(0,Math.max(5,Math.round(12*effort)));
   let chosen=list[0].m,best=-Infinity;
   for(const {m,z,s} of candidates){
     let total=0;
     const rest=hand.filter(id=>id!==m.id);
     for(const sample of scenarios){
       const next=rest.slice(),take=m.id>=0&&sample.card!==undefined;
       if(take)next.push(sample.card);
       const replies=expand(z,sample.other,1-p,legal(z,sample.other,1-p,otherDraw>0));
       if(!replies.length){
         total+=bestReply(z,next,p,reserve.length>Number(take),sample.other,otherDraw>0);
         continue;
       }
       let worst=Infinity;
       for(const reply of replies.slice(0,3)){
         let outcome=-reply.s;
         if(Math.abs(outcome)<WIN){
           const remaining=otherDraw?sample.other:sample.other.filter(id=>id!==reply.m.id);
           const future=bestReply(reply.z,next,p,reserve.length>Number(take),remaining,otherDraw>0);
           outcome=Math.abs(future)===WIN?future*.42:future*.67+outcome*.33;
         }
         worst=Math.min(worst,outcome);
         if(worst===-WIN)break;
       }
       total+=worst;
     }
     const score=total/scenarios.length+s*.32;
     if(score>best){best=score;chosen=m}
   }
   return chosen;
 }
 return {choose,staticScore,championDeck};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeBot;
