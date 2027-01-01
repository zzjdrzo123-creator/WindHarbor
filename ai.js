'use strict';
/* Shared, deterministic with an injected RNG. The worker gets R.view only:
   neither private discards nor the order of either stock enters the planner. */
function makeBot(R){
 const {pool,sum,weight,value,valid,number}=R;
 const WIN=10000, kind=pool.map(c=>c.r===11?40:c.r===13?48:c.r===14?52:c.id%54);
 const countRanks=hist=>{
   const a=Array(15).fill(0);
   if(hist)hist.forEach((n,i)=>{a[pool[i].r]+=n});
   return a;
 };
 function scout(hist){
   const a=countRanks(hist),n=a.reduce((s,x)=>s+x,0)||30;
   const main=Math.max(...a.slice(1,11));
   const smash=(a[6]+a[10])/n>=.36&&a[13]>=3;
   const wide=(a[11]+a[13]+a[14])/n>=.34;
   const type=smash?'rush':a[14]/n>=.07?'sweep':wide?'control':main/n>=.19?'stack':n>39?'long':'pace';
   return {type,n,ranks:a,jack:a[11]/n,king:a[13]/n,wild:a[14]/n,cluster:main/n};
 }
 const sets={
   travel:{5:2,6:4,7:3,8:4,9:4,10:4,11:4,13:4,14:1},
   gun:{6:3,7:3,8:4,9:3,10:5,11:5,13:6,14:1},
   king:{6:3,7:3,8:3,9:3,10:4,11:6,13:7,14:1},
   boss:{6:3,7:2,8:2,9:3,10:4,11:7,13:8,14:1}
 };
 const compile=spec=>Object.entries(spec).flatMap(([r,n])=>pool.filter(c=>c.r===+r).slice(0,n).map(c=>c.id));
 function championDeck(){return compile(sets.boss)}
 function deck(level,hist){
   const o=scout(hist);
   const spec={...[sets.travel,sets.gun,sets.king,sets.boss][level]};
   if(o.type==='rush'||o.type==='stack'){
     spec[14]+=level>=2?3:2;spec[7]++;spec[9]++;
   }else if(o.type==='sweep'){spec[5]=2;spec[7]++;spec[11]++}
   else if(o.type==='control'||o.type==='long'){
     spec[6]++;spec[8]++;spec[9]++;spec[10]++;spec[14]++;spec[11]++;
   }
   // Against extended pressure decks, avoid running out many turns
   // earlier. A pile of weak cards still calls for a compact race list.
   const disruption=o.jack+o.king+o.wild;
   const high=o.ranks.slice(6,11).reduce((n,x)=>n+x,0)/o.n;
   if(o.n>=34&&(disruption>=.24||o.type==='long'&&o.n<55&&high>=.4)){
     const target=Math.min(54,Math.max(36,o.n+2+Math.floor(level/2)));
     const caps={11:Math.min(8,6+level),13:Math.min(8,7+level),14:level>0?4:3};
     // Meet sustained removal with enough responses of our own and
     // several different ways of reaching 26 with two or three cards.
     if(disruption>=.32){
       delete spec[5];
       for(const r of [11,13,14])spec[r]=Math.max(spec[r],caps[r]);
     }
     const priority=[11,13,14,8,9,10,6,7,9,8,7,6,10];
     let size=Object.values(spec).reduce((s,n)=>s+n,0);
     for(let i=0;i<90&&size<target;i++){
       const r=priority[i%priority.length];
       if((spec[r]||0)>=(caps[r]||8))continue;
       spec[r]=(spec[r]||0)+1;size++;
     }
   }
   return compile(spec);
 }
 // All face-down discards remain possible. Publicly played cards, even
 // removed ones, are the only cards subtracted from the opening histogram.
 function possibilities(v){
   const known=new Set(v.unseen??pool.map(c=>c.id));
   if(!v.lineup)return [...known];
   const bins=v.lineup.slice(),ids=[];
   for(const {id} of pool)if(!known.has(id))bins[Math.min(id%54,52)]--;
   for(const id of known){
     const bin=Math.min(id%54,52);
     if(bins[bin]>0){bins[bin]--;ids.push(id)}
   }
   return ids;
 }
 function odds(length,count,take){
   if(!count||!take||!length)return 0;
   if(take>length-count)return 1;
   let miss=1;
   for(let i=0;i<take;i++)miss*=1-count/(length-i);
   return 1-miss;
 }
 function inspect(v){
   const ids=possibilities(v),o=scout(v.lineup),ranks=countRanks(R.composition(ids));
   const size=v.otherSize??5,hit=r=>odds(ids.length,ranks[r],size);
   return {...o,ids,left:ranks,remove:hit(11),double:hit(13),sweep:hit(14),ten:hit(10),six:hit(6)};
 }
 // Search disjoint two-card finishes for all three foundations. A king
 // assigned to one combination cannot also finish the other two routes.
 function dealPlan(v,rand,foe,report){
   const {hand,board,choices,p}=v;
   const cache=new Map();
   let best=-Infinity,choice;
   function rate(lanes,left){
     const key=lanes.map(l=>l[0].id).sort((a,b)=>a-b).join();
     if(cache.has(key))return cache.get(key);
     const plans=lanes.map(l=>{
       const a=l[0],ways=[{bits:0,score:a.r*.66}];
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
         if(total)ways.push({bits:1<<i|1<<j,score:21+(total-21)*2.9-(b.r===13||c.r===13?foe.remove*4:0)});
       }
       return ways;
     });
     let score=0;
     for(const a of plans[0])for(const b of plans[1])if(!(a.bits&b.bits))
       for(const c of plans[2])if(!((a.bits|b.bits)&c.bits))score=Math.max(score,a.score+b.score+c.score);
     const ranks=lanes.map(l=>l[0].r);
     score+=ranks.reduce((n,r)=>n+r*.82,0)-(3-new Set(ranks).size)*foe.sweep*10;
     if(foe.type==='rush')score+=ranks.filter(r=>r!==10&&r!==6).length*(left.some(id=>kind[id]===52)?3:0);
     cache.set(key,score);return score;
   }
   function fill(b,left,first){
     const i=b[p].findIndex(x=>!x.length);
     if(i>=0){
       for(const id of left)if(number(id))
         fill(R.apply(b,{kind:'open',t:p,i,id,k:-1}),left.filter(n=>n!==id),first);
       return;
     }
     report.nodes++;
     let score=rate(b[p],left)+rand()*.05;
     for(let j=0;j<3;j++){
       const a=b[p][j][0],d=board[1-p][j][0];
       if(d)score+=a.r*d.r*.037-(a.r===d.r?foe.sweep*1.2:0);
     }
     if(score>best){best=score;choice=first}
   }
   for(const m of choices)fill(R.apply(board,m),hand.filter(n=>n!==m.id),m);
   return choice;
 }
 const ownSign=p=>p?-1:1;
 function progress(a,n){
   if(!n)return -23;
   if(n>26){
     for(const x of a)if(x.faces.length<3&&weight(n-value(x)))return -10;
     return -32;
   }
   if(n>=21)return 40+(n-21)*5;
   if(n<=10)return n*1.9-7;
   return 18+Math.min(n-11,7)*1.35;
 }
 function score(ours,theirs,dev){
   if(ours+theirs===3)return ours>theirs?WIN:-WIN;
   return dev+(ours-theirs)*72+(ours===2?19:theirs===2?-19:0);
 }
 function staticScore(board,p){
   const d=R.standings(board).score;
   let dev=0;
   for(let t=0;t<2;t++)for(const row of board[t])dev+=ownSign(t)*progress(row,sum(row));
   return ownSign(p)*score(d[0],d[1],dev);
 }
 // Timeout policy has a separate small, deterministic cost on the server.
 function automatic(v){
   let best=-Infinity,choice;
   for(const m of v.choices){
     const s=staticScore(R.apply(v.board,m),v.p)-(m.kind==='discard'?6:m.kind==='clear'?4:0);
     if(s>best){choice=m;best=s}
   }
   return choice;
 }
 const strategy=[
   {worlds:5,roots:7,width:3,deep:0,depth:2,refine:0,limit:8000},
   {worlds:10,roots:11,width:4,deep:3,depth:4,refine:5,limit:37000},
   {worlds:20,roots:16,width:5,deep:5,depth:4,refine:12,limit:150000},
   {worlds:38,roots:22,width:6,deep:7,depth:6,refine:19,limit:800000}
 ];
 // Each search owns an immutable tree of shared boards. Changes to a
 // single lane use the real engine and are cached across sampled hands.
 // A joker always goes through the full six-lane rule, including its target.
 function planner(v,foe,config,report){
   const {p}=v,team=ownSign(p);
   const reserve=v.reserve||[],their=v.otherDraw||0;
   // In number-heavy matchups save the few J/K/jokers for turns where
   // changing a lead matters. When removal is abundant, value having the
   // last playable numbers and the option of disbanding without drawing.
   const longFight=foe.n>=40&&foe.jack+foe.king+foe.wild>=.32;
   const conserve=longFight||foe.jack+foe.king<.315;
   const control=Math.min(1,(foe.jack+foe.king)*2.4);
   const stage=Math.max(0,1-(reserve.length+their)/21);
   // A large stock rewards keeping answers for later. There is little
   // incentive to disband for tempo until both stocks are running low.
   const wait=control**2*(longFight ? .05+stage*.8 : .55+stage*.7);
   const price=pool.slice(0,53).map(c=>c.r===13?22:c.r===11?18:c.r===14?11:c.r===12?3:2+c.r*.72);
   if(conserve){
     for(let id=0;id<40;id++)price[id]=pool[id].r<6?3:11+pool[id].r*.3;
     price[40]=63;price[48]=79;price[52]=98;
   }else{
     price[40]+=foe.king*19+foe.ten*1.4+4;
     price[48]+=foe.jack*9-5;
     price[52]+=Math.min(10,foe.cluster*26);
   }
   function rateLane(a,n){
     const base=progress(a,n);
     if(conserve)return base;
     if(!n)return base-33*control;
     return n>26?base+20*control:base;
   }
   const ref=new WeakMap(),intern=new Map();
   function lane(a){
     const seen=ref.get(a);if(seen)return seen;
     let key='',can=false,mask=0;
     for(const c of a){
       // Equivalent copies of a suit/rank and interchangeable attachments
       // have the same future transitions. Keep printed and active suits.
       key+=String.fromCharCode(kind[c.id]+64,c.s+8*c.k+32*c.faces.length+128*(c.d+1)+512*c.q);
       mask|=1<<c.r|1<<(13+pool[c.id].s);
       if(c.faces.length<3)can=true;
     }
     let l=intern.get(key);
     if(!l){
       const n=sum(a);
       l={a,n,uid:intern.size,w:weight(n),can,mask,dev:rateLane(a,n),actions:null};
       intern.set(key,l);
     }
     ref.set(a,l);return l;
   }
   const empty=lane([]);
   function boardOf(ls,target){
     let dev=0,w=0,l=0;
     for(let i=0;i<3;i++){
       const a=ls[i],d=ls[i+3];
       dev+=a.dev-d.dev;
       if(a.w>d.w)w++;else if(d.w>a.w)l++;
     }
     if(!target)return {ls,dev,w,l,s:score(w,l,dev),cache:null};
     target.w=w;target.l=l;target.dev=dev;target.s=score(w,l,dev);
     return target;
   }
   function position(board){return boardOf(board[0].concat(board[1]).map(lane))}
   function sweep(l,target){
     const bit=target.r===1?13+pool[target.id].s:target.r;
     if(!(l.mask&(1<<bit)))return l;
     const key=16000+bit;
     if(!l.actions)l.actions=new Map();
     let z=l.actions.get(key);
     if(!z){
       // The rule engine removes matching cards on any other lane,
       // independently of the rest of the table.
       z=lane(R.apply([[l.a,[target],[]],[[],[],[]]],{kind:'play',t:0,i:1,k:0,id:52})[0][0]);
       l.actions.set(key,z);
     }
     return z;
   }
   // Shallow nodes are reused across samples. Deep positions instead
   // share a bounded scratch area per ply and become dead on return.
   const blank=()=>({ls:Array(6),w:0,l:0,dev:0,s:0,cache:null});
   const stack=Array.from({length:32},()=>({edges:[],used:0,out:[],child:blank()}));
   function take(buf){
     if(buf&&buf.used<buf.edges.length)return buf.edges[buf.used++];
     const slot={at:0,next:null,board:null,w:0,l:0,dev:0,s:0,sweep:null};
     if(buf){buf.edges.push(slot);buf.used++}
     return slot;
   }
   function change(b,i,next,buf){
     const old=b.ls[i],vs=b.ls[i<3?i+3:i-3];
     const gain=next.dev-old.dev;
     const up=(next.w>vs.w)-(old.w>vs.w),down=(next.w<vs.w)-(old.w<vs.w);
     const w=b.w+(i<3?up:down),l=b.l+(i<3?down:up),dev=b.dev+(i<3?gain:-gain);
     const e=take(buf);
     e.at=i;e.next=next;e.board=null;e.w=w;e.l=l;e.dev=dev;e.s=score(w,l,dev);
     return e;
   }
   function follow(b,e,ply){
     if(e.board)return e.board;
     const child=ply<2?blank():stack[ply].child;
     for(let i=0;i<6;i++)child.ls[i]=b.ls[i];
     child.ls[e.at]=e.next;
     child.w=e.w;child.l=e.l;child.dev=e.dev;child.s=e.s;
     if(ply<2)e.board=child;
     return child;
   }
   function local(l,id,k){
     const key=id*256+k+1;
     if(!l.actions)l.actions=new Map();
     let z=l.actions.get(key);
     if(!z){
       const result=R.apply([[l.a,[],[]],[[],[],[]]],{kind:'play',t:0,i:0,k,id});
       z=lane(result[0][0]);l.actions.set(key,z);
     }
     return z;
   }
   function edges(b,t,id,ply=0){
     // -1 removes a caravan. J, K and jokers are suit-independent.
     const key=id<40?(id+1)*2+t:84+id-40;
     const cache=ply<2?(b.cache||(b.cache=[])):null;
     if(cache&&cache[key])return cache[key];
     const buf=cache?null:stack[ply],out=cache?[]:buf.out;
     if(cache)cache[key]=out;else out.length=0;
     if(id<40){
       for(let j=3*t;j<3*t+3;j++){
         const l=b.ls[j];
         if(id<0){if(l.a.length)out.push(change(b,j,empty,buf))}
         else if(valid(l.a,pool[id]))out.push(change(b,j,local(l,id,-1),buf));
       }
     }else{
       for(let j=0;j<6;j++){
         const l=b.ls[j];
         if(!l.can)continue;
         for(let k=0;k<l.a.length;k++)if(l.a[k].faces.length<3){
           if(id===52){
             const e=take(buf);
             const z=e.sweep||(e.sweep=blank());
             for(let u=0;u<6;u++)z.ls[u]=u===j?local(l,id,k):sweep(b.ls[u],l.a[k]);
             e.board=boardOf(z.ls,z);e.s=z.s;out.push(e);
           }else out.push(change(b,j,local(l,id,k),buf));
         }
       }
     }
     return out;
   }
   function can(b,seat,t){
     if(!seat.a.length)return false;
     if(seat.i<seat.stock.length)return true;
     for(let j=3*t;j<3*t+3;j++)if(b.ls[j].a.length)return true;
     for(const x of seat.a)if(x<40)return true;
     for(const l of b.ls)if(l.can)return true;
     return false;
   }
   // Fast ordering and evaluation. Grade how soon a route can be claimed
   // and how exposed its points are to the actual opposing deck.
   function reach(b,hand,t){
     let gain=0;
     for(let j=3*t;j<3*t+3;j++){
       const a=b.ls[j],need=b.ls[j<3?j+3:j-3].w;
       if(a.w>need)continue;
       let best=0,pair=false;
       for(let i=0;i<hand.length;i++){
         const id=hand[i];
         if(id<40){
           const n=a.n+pool[id].r;
           if(n>=21&&n<=26&&valid(a.a,pool[id])){
             if(n>best)best=n;
             if(n>=need)pair=true;
           }
         }else if(id===40||id===48){
           for(const c of a.a)if(c.faces.length<3){
             const n=a.n+(id===48?1:-1)*value(c);
             if(n>best&&n>=21&&n<=26)best=n;
           }
         }
       }
       if(best&&best>=need){
         if(conserve)gain+=(best===need?18:11+(best-21)*1.7)+(pair?36:0);
         else gain+=best===need?13:17+(best-21)*2.1;
       }
     }
     return gain;
   }
   function exposure(b){
     let s=0;
     const mine=b.ls.slice(p*3,p*3+3);
     const freq=Array(11).fill(0);
     for(const l of mine){
       if(l.n>26)continue;
       for(const c of l.a){
         if(c.faces.length>=3)continue;
         if(++freq[c.r]>1)s+=foe.sweep*11;
         if(c.k>0)s+=foe.remove*6;
         if(l.w&&l.n+value(c)>26)s+=foe.double*1.6;
       }
     }
     for(const l of b.ls.slice((1-p)*3,(1-p)*3+3)){
       if(l.n>=21)continue;
       let closes=false;
       for(const c of l.a)if(c.faces.length<3&&weight(l.n+value(c)))closes=true;
       if(closes)s+=foe.double*9;
       if(foe.type==='rush'&&(l.n===16||l.n===20||l.n===10))s+=4;
     }
     return s;
   }
   const distinct=ids=>[...new Set(ids.map(x=>kind[x]))];
   const counts=Array(53).fill(0);
   for(const id of foe.ids)counts[kind[id]]++;
   const options=distinct(foe.ids);
   // Include every legal winning reply before any beam pruning, even
   // when the dangerous rank was missed by all of the sampled hands.
   function danger(b){
     const t=1-p,size=v.otherSize??5;
     if(!size)return 0;
     function wins(id){
       for(const e of edges(b,t,id)){
         report.nodes++;
         if(e.s*team===-WIN)return true;
       }
       return false;
     }
     if(wins(-1))return 1;
     let hits=0;
     for(const id of options){
       if(b.w+b.l<2&&id!==52)continue;
       if(wins(id))hits+=counts[id];
     }
     return odds(foe.ids.length,hits,size);
   }
   function rootMoves(){
     const seen=new Set(),out=[];
     for(const m of v.choices){
       const id=kind[m.id],code=[id,m.t,m.i,m.k].join(':');
       if(seen.has(code))continue;
       seen.add(code);
       const b=position(R.apply(v.board,m)),s=team*b.s;
       report.nodes++;
       if(s===WIN)return [{m,b,s}];
       if(s===-WIN)continue;
       const after=v.hand.filter(x=>x!==m.id).map(x=>kind[x]);
       const cost=m.id<0?4-(conserve?36:45)*wait:price[id]*(v.reserve?.length ? (conserve ? .55:1.15) : (conserve ? .25:.6));
       const risk=danger(b);
       let rank=s+reach(b,after,p)*.95-exposure(b)-cost-risk*330;
       if(m.kind==='discard')rank-=4;
       // J/K played on a threatening unfinished caravan can prevent the
       // opponent from taking two routes next turn.
       if(m.t!==p&&m.i>=0&&id===48&&b.ls[3*m.t+m.i].n>26)rank+=foe.king*15;
       out.push({m,b,s,rank,risk});
     }
     return out.sort((a,b)=>a.rank-b.rank).reverse();
   }
   function seat(hand,stock){
     const a=hand.map(x=>kind[x]);
     const qty=stock.map(x=>kind[x]),bank=qty.reduce((s,id)=>s+price[id],0);
     let nums=0,kings=0,jacks=0;
     for(const id of a.concat(qty)){if(id<40)nums++;if(id===48)kings++;if(id===40)jacks++}
     return {a,stock:qty,i:0,bank,nums,kings,jacks,material:a.reduce((s,id)=>s+price[id],0)};
   }
   function consume(a,i){
     if(i<0)return;
     const id=a.a[i];
     a.material-=price[id];
     if(id<40)a.nums--;else if(id===40)a.jacks--;else if(id===48)a.kings--;
     if(a.i<a.stock.length){
       a.a[i]=a.stock[a.i];a.material+=price[a.a[i]];a.bank-=price[a.a[i]];
     }else a.a.splice(i,1);
     a.i++;
   }
   function undo(a,i,id){
     if(i<0)return;
     a.i--;
     if(a.i<a.stock.length){a.material-=price[a.a[i]];a.bank+=price[a.a[i]];a.a[i]=id}
     else a.a.splice(i,0,id);
     a.material+=price[id];
     if(id<40)a.nums++;else if(id===40)a.jacks++;else if(id===48)a.kings++;
   }
   const final=(b,t)=>ownSign(t)*Math.sign(b.w-b.l)*WIN;
   function tempo(a){
     // Keep an independent source of points for the last exchange.
     const n=a.nums,k=a.kings,j=a.jacks;
     return Math.min(n,3)*26+Math.min(j+k,2)*16+Math.min(n,k)*9+
       (n>=2&&k>0?44:0)+(k?21:0)+(j?9:0);
   }
   function estimate(b,a,d,t){
     const left=Math.max(0,a.stock.length-a.i),other=Math.max(0,d.stock.length-d.i);
     const pressure=reach(b,a.a,t)-reach(b,d.a,1-t)*1.06;
     if(conserve){
       const s=ownSign(t)*b.s;
       const reserveValue=(a.kings+a.jacks>0)-(d.kings+d.jacks>0);
       const tempoValue=wait*(tempo(a)-tempo(d));
       return s+pressure+(a.material-d.material)+reserveValue*22+tempoValue+
         (a.bank-d.bank)*.62+(left-other)*1.8;
     }
     return ownSign(t)*b.s*(1-.33*wait)+pressure*(1-.35*wait)+(a.material-d.material)*(1.3+.75*wait)+
        wait*(1.2*(a.bank-d.bank)+tempo(a)-tempo(d))+(1.5+wait*45)*(left-other)+
        wait*46*(a.a.length-d.a.length)+wait*10*(a.nums-d.nums);
   }
   // Selective negamax. The small sorted frontiers are reused at a
   // given ply. All legal actions are examined for immediate victory.
   const layers=Array.from({length:32},()=>Array.from({length:16},()=>({q:0,i:0,e:null})));
   let stop=0;
   function solve(b,a,d,t,depth,alpha,beta,passed=false,ply=0){
     if(!can(b,a,t)){
       if(passed||!can(b,d,1-t))return final(b,t);
       return -solve(b,d,a,1-t,depth,-beta,-alpha,true,ply);
     }
     const sign=ownSign(t),draw=a.i<a.stock.length,hand=a.a;
     const top=layers[depth];
     stack[ply].used=0;
     const exact=!draw&&d.i>=d.stock.length&&hand.length+d.a.length<=4;
     const width=exact?12:config.width;
     let n=0;
     for(let i=-1;i<hand.length;i++){
       const id=i<0?-1:hand[i];
       if(i>=0&&hand.indexOf(id)!==i)continue;
       const list=edges(b,t,id,ply),discard=draw&&i>=0;
       const cost=id<0?4-(conserve?44:54)*wait:price[id]*(draw ? (conserve ? .54:1.25) : (conserve ? .28:.7));
       const len=list.length+Number(discard);
       for(let j=0;j<len;j++){
         const e=list[j],s=sign*(e?e.s:b.s);
         report.nodes++;
         if(s===WIN)return WIN;
         if(s===-WIN)continue;
         const q=s-cost-(e?0:5);
         if(n===width&&q<=top[n-1].q)continue;
         let z=Math.min(n,width-1);
         const slot=top[z];
         while(z>0&&q>top[z-1].q){top[z]=top[z-1];z--}
         slot.i=i;slot.q=q;slot.e=e;top[z]=slot;
         if(n<width)n++;
       }
     }
     let best=-WIN;
     for(let j=0;j<n;j++){
       const {i,e}=top[j],id=hand[i],next=e?follow(b,e,ply):b;
       consume(a,i);
       let q;
       if(!can(next,d,1-t)&&!can(next,a,t))q=final(next,t);
       else if(depth<=1||report.nodes>=stop)q=estimate(next,a,d,t);
       else q=-solve(next,d,a,1-t,depth-1,-beta,-alpha,false,ply+1);
       undo(a,i,id);
       if(q>best)best=q;
       if(best>alpha)alpha=best;
       if(alpha>=beta)break;
     }
     return best;
   }
   function evaluate(x,worlds,depth,quota){
     let sum=0,wins=0,losses=0;
     for(const [a,d] of worlds){
       const i=x.m.id<0?-1:v.hand.indexOf(x.m.id),id=a.a[i];
       consume(a,i);
       stop=report.nodes+quota;
       const score=-solve(x.b,d,a,1-p,depth,-WIN,WIN);
       undo(a,i,id);
       if(score===WIN)wins++;else if(score===-WIN)losses++;
       else sum+=score;
     }
     return (sum+wins*750-losses*890)/worlds.length;
   }
   // With dry stocks and no unknown discards, the public counts identify
   // the entire last hand. Search the two questions "can force a win?" and
   // "can avoid a loss?" without beam pruning. A failed proof due to cost
   // returns to the normal planner, never a claim that a move is forced.
   function finish(roots,ids,limit){
     const hands=[];
     hands[p]=v.hand.map(x=>kind[x]);
     hands[1-p]=ids.map(x=>kind[x]);
     const memo=new Map(),start=report.nodes,cutoff={};
     function force(b,t,a,d,goal,ply,passed=false){
       if(Math.abs(b.s)===WIN||!a&&!d)return ownSign(t)*(b.w-b.l)>=goal;
       if(report.nodes-start>limit)throw cutoff;
       let key=a+':'+d+':'+t+':'+goal;
       for(const row of b.ls)key+=':'+row.uid;
       if(memo.has(key))return memo.get(key);
       const options=[],sign=ownSign(t);
       stack[ply].used=0;
       if(a){
         const hand=hands[t];
         const seen=new Set();
         for(let i=-1;i<hand.length;i++){
           if(i>=0&&!(a&(1<<i)))continue;
           const id=i<0?-1:hand[i];
           if(seen.has(id))continue;
           seen.add(id);
           for(const e of edges(b,t,id,ply)){
             report.nodes++;
             if(sign*e.s===WIN){memo.set(key,true);return true}
             options.push({e,mask:i<0?a:a^(1<<i),q:sign*e.s});
           }
         }
       }
       if(!options.length){
         if(passed)return sign*(b.w-b.l)>=goal;
         return !force(b,1-t,d,a,1-goal,ply,true);
       }
       options.sort((x,y)=>y.q-x.q);
       for(const {e,mask} of options){
         if(!force(follow(b,e,ply),1-t,d,mask,1-goal,ply+1)){
           memo.set(key,true);return true;
         }
       }
       memo.set(key,false);return false;
     }
     const mine=(1<<v.hand.length)-1,their=(1<<ids.length)-1;
     try{
       for(const goal of [1,0])for(const x of roots){
         const next=x.m.id<0?mine:mine^(1<<v.hand.indexOf(x.m.id));
         if(!force(x.b,1-p,their,next,1-goal,2)){
           report.proven=goal?'win':'draw';return x.m;
         }
       }
       report.proven='loss';
     }catch(error){if(error!==cutoff)throw error}
     return null;
   }
   return {rootMoves,evaluate,seat,finish};
 }
 function choose(v,rand=Math.random,effort=1,report={}){
   const level=v.level??1,base=strategy[level];
   report.nodes=0;
   if(!v.choices.length)return null;
   const foe=inspect(v);
   report.style=foe.type;
   if(v.step<6)return dealPlan(v,rand,foe,report);
   const factor=Math.min(2,Math.max(.05,effort));
   const config={...base,width:Math.max(2,Math.round(base.width*Math.sqrt(factor)))};
   const tree=planner(v,foe,config,report),roots=tree.rootMoves();
   if(!roots.length)return v.choices[0];
   if(roots.length===1)return roots[0].m;
   const {hand,reserve=[],otherSize=5,otherDraw=0}=v;
   const known=(!otherSize||foe.ids.length===otherSize)&&otherDraw===0&&reserve.length===0;
   if(known&&hand.length+otherSize<=[3,4,6,8][level]){
     const forced=tree.finish(roots,otherSize?foe.ids:[],Math.ceil(config.limit*factor*.35));
     if(forced)return forced;
   }
   const size=known?1:Math.max(3,Math.ceil(config.worlds*factor));
   const worlds=Array.from({length:size},()=>{
     const ids=R.shuffle(foe.ids,rand);
     return [tree.seat(hand,R.shuffle(reserve,rand)),tree.seat(ids.slice(0,otherSize),ids.slice(otherSize,otherSize+otherDraw))];
   });
   report.samples=size;
   const end=reserve.length+otherDraw===0;
   const finalists=roots.slice(0,Math.max(5,Math.round(base.roots*Math.sqrt(factor))));
   const budget=Math.ceil(config.limit*factor);
   const immediate=end&&hand.length+otherSize<=5;
   const penalty=immediate?0:1;
   const coarseDepth=immediate?Math.min(10,(hand.length+otherSize)*2+2):2;
   const shallow=Math.max(120,Math.ceil(budget*(immediate?1:.34)/size/finalists.length));
   for(const x of finalists){
     const search=tree.evaluate(x,worlds,coarseDepth,shallow);
     x.value=search+penalty*(x.rank*.23-x.risk*230);
     if(immediate&&search===750)return x.m;
   }
   finalists.sort((a,b)=>b.value-a.value);
   if(!base.deep||immediate)return finalists[0].m;
   const top=finalists.slice(0,Math.max(3,Math.round(config.deep*Math.sqrt(factor))));
   const probes=worlds.slice(0,Math.max(2,Math.ceil(config.refine*factor)));
   const share=Math.max(320,Math.ceil((budget-report.nodes)/top.length/probes.length));
   const depth=end?Math.min(12,base.depth+2):base.depth;
   for(const x of top){
     const val=tree.evaluate(x,probes,depth,share);
     x.value=x.value*.38+val*.78+x.rank*.055-x.risk*140;
   }
   return top.sort((a,b)=>b.value-a.value)[0].m;
 }
 return {choose,automatic,staticScore,championDeck,deck,scout,inspect};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeBot;
