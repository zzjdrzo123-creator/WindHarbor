'use strict';
/* One shared physical pool. A seat sees its own picks first. No future
   stall, unrevealed card, server seed or eventual draw order is projected. */
function makeMarket(R){
 const {pool,shuffle}=R;
 const foundation=[5,6,8,9,10,13];
 const base=p=>foundation.map((r,i)=>p*54+(r-1)*4+i%4);
 const bases=[base(0),base(1)],reserved=new Set(bases.flat());
 const rank=id=>pool[id].r;
 const suit=id=>pool[id].s;
 const turnAt=(d,step)=>d.first^(step%2);
 const done=d=>d.picks.length===12;
 const actor=d=>done(d)?null:turnAt(d,d.picks.length);
 // Four identical stalls: K/J each receive one high card, both Q packs
 // and the joker receive two. Each joker has a different printed ace.
 function create(rng=Math.random,first=Math.floor(rng()*2)){
   const stack=test=>shuffle(pool.filter(c=>!reserved.has(c.id)&&test(c)).map(c=>c.id),rng);
   const aces=shuffle([0,1,2,3].map(s=>s+(rng()<.5?0:54)),rng);
   const high=stack(c=>c.r>=6&&c.r<=10);
   const low=stack(c=>c.r<=5&&!aces.includes(c.id));
   const faces=[11,12,13,14].map(r=>stack(c=>c.r===r));
   // Bound rejection sampling, even for a degenerate source of randomness.
   function pairs(cards,width,starts){
     for(let i=0;i<64;i++){
       const a=shuffle(cards,rng);
       if([0,1,2,3].every(r=>starts.every(j=>rank(a[width*r+j])!==rank(a[width*r+j+1]))))return a;
     }
     // Pair the two most numerous distinct ranks before placing singles.
     const left=cards.slice(),out=[];
     for(let r=0;r<4;r++)for(const j of starts){
       const counts=x=>left.filter(id=>rank(id)===rank(x)).length;
       left.sort((a,b)=>counts(b)-counts(a));
       const a=left.shift(),k=left.findIndex(id=>rank(id)!==rank(a));
       out[r*width+j]=a;out[r*width+j+1]=left.splice(k,1)[0];
     }
     for(let i=0;i<4*width;i++)if(out[i]===undefined)out[i]=left.pop();
     return out;
   }
   const h=pairs(high,8,[2,4,6]),l=pairs(low,6,[0,2]);
   const stalls=Array.from({length:4},(_,r)=>{
     const a=h.slice(8*r),b=l.slice(6*r);
     return shuffle([
       [a[0],b[0],b[1],faces[2].pop()],
       [a[1],b[2],b[3],faces[0].pop()],
       [a[2],b[4],a[3],faces[1].pop()],
       [a[4],b[5],a[5],faces[1].pop()],
       [a[6],aces[r],a[7],faces[3].pop()]
     ],rng);
   });
   return {first,stalls,picks:[]};
 }
 function available(d){
   const n=d.picks.length;
   if(n>=12)return [];
   const used=d.picks.slice(n-n%3).map(x=>x.index);
   return [0,1,2,3,4].filter(i=>!used.includes(i));
 }
 function pick(d,p,index,automatic=false){
   if(p!==actor(d)||!available(d).includes(index))throw Error('这包牌已不可选');
   return {...d,picks:d.picks.concat({index,automatic:!!automatic})};
 }
 function decks(d){
   const hands=bases.map(a=>a.slice());
   d.picks.forEach((x,i)=>hands[turnAt(d,i)].push(...d.stalls[Math.floor(i/3)][x.index]));
   return hands;
 }
 function view(d,seat=0){
   const step=d.picks.length,round=Math.min(3,Math.floor(step/3)),hands=decks(d);
   const history=d.picks.map((x,i)=>({p:turnAt(d,i)^seat,index:x.index,automatic:x.automatic,round:Math.floor(i/3),
     cards:d.stalls[Math.floor(i/3)][x.index].slice()}));
   const offers=done(d)?[]:d.stalls[round].map((cards,index)=>{
     const h=history.find(x=>x.round===round&&x.index===index);
     return {cards:cards.slice(),index,taken:h?.p??null,automatic:!!h?.automatic};
   });
   return {first:d.first^seat,turn:done(d)?null:actor(d)^seat,step,round,offers,history,
     selected:[hands[seat],hands[1-seat]]};
 }
 // Offline resume verifies the pool, the pack rules and the entire pick
 // sequence. Multiplayer never accepts a client-created market or deck.
 function restore(saved){
   try{
     const {stalls,picks,first}=saved;
     if(![0,1].includes(first)||!Array.isArray(stalls)||stalls.length!==4||
       !Array.isArray(picks)||picks.length>12)return null;
     const seen=new Set(reserved),aces=new Set();
     for(const stall of stalls){
       if(!Array.isArray(stall)||stall.length!==5)return null;
       const faces=[];
       for(const pack of stall){
         if(!Array.isArray(pack)||pack.length!==4)return null;
         for(const id of pack){
           if(!Number.isInteger(id)||!pool[id]||seen.has(id))return null;
           seen.add(id);
         }
         const [h,l,x,f]=pack.map(rank);
         if(h<6||h>10||l>5||x>10||new Set([h,l,x]).size!==3||((f===11||f===13)!==(x<6)))return null;
         if(f===14){if(l!==1)return null;aces.add(suit(pack[1]))}
         faces.push(f);
       }
       if(faces.sort((a,b)=>a-b).join()!=='11,12,12,13,14')return null;
     }
     if(aces.size!==4)return null;
     let d={stalls,first,picks:[]};
     for(const x of picks)d=pick(d,actor(d),x.index,x.automatic);
     return d;
   }catch{return null}
 }
 // Value the actual combinations unlocked by this pack. This scorer sees
 // only what a human sitting at the stall can see. No look ahead at stalls.
 function value(ids,rival,level){
   const counts=Array(15).fill(0),other=Array(15).fill(0);
   const suits=[0,0,0,0],their=[0,0,0,0];
   for(const id of ids){counts[rank(id)]++;if(R.number(id))suits[suit(id)]++}
   for(const id of rival){other[rank(id)]++;if(R.number(id))their[suit(id)]++}
   const raw=[0,1.6,1.1,1.7,2.2,2.9,5.6,4.7,5.7,6.1,7.6,11.6,3.1,13.6,10.1];
   let n=counts.reduce((s,x,i)=>s+raw[i]*x,0);
   for(let r=6;r<=10;r++)n-=Math.max(0,counts[r]-2)**2*.68;
   n+=Math.min(counts[1],counts[14])*1.4;
   let pairs=0;
   for(let r=6;r<=10;r++){
     const a=26-r*2;
     if(a!==r&&a>0&&a<=10)pairs+=Math.min(counts[r],counts[a]);
   }
   n+=Math.min(counts[13],pairs)*1.7;
   if(level===0)return n;
   n+=Math.min(counts[11],other[13])*1.45;
   n+=suits.reduce((s,x)=>s+x*x,0)*.055;
   for(let a=6;a<=9;a++)for(let b=a+1;b<=10;b++)for(let c=b+1;c<=10;c++){
     if(a+b+c===26)n+=Math.min(counts[a],counts[b],counts[c])*1.5;
   }
   const skew=Math.max(...other.slice(1,11).map((k,r)=>k-counts[r+1]),0);
   const sweep=Math.max(0,...ids.filter(id=>rank(id)===1).map(id=>their[suit(id)]-suits[suit(id)]));
   n+=Math.min(2,counts[14])*(Math.min(3,skew)*.54+Math.min(3,sweep)*.38);
   if(level>1){
     n+=Math.min(counts[13],counts[10]+counts[9])*.75;
     n-=Math.max(0,counts[14]-2)*1.15;
   }
   return n;
 }
 function choose(v,level=1,rng=Math.random){
   const rest=v.offers.filter(x=>x.taken===null);
   if(v.turn!==0||!rest.length)return null;
   const left=3-v.step%3,depth=Math.min(left,level===0?1:level===1?2:3);
   const score=pair=>value(pair[0],pair[1],level)-value(pair[1],pair[0],level)*(level===0 ? .2 : 1);
   function rate(items,pair,p,k){
     if(!k)return score(pair);
     const vals=items.map(x=>{
       const z=pair.slice();z[p]=z[p].concat(x.cards);
       return rate(items.filter(y=>y!==x),z,1-p,k-1);
     });
     if(!p)return Math.max(...vals);
     if(level===2)return .75*Math.min(...vals)+.25*vals.reduce((s,n)=>s+n,0)/vals.length;
     return Math.min(...vals);
   }
   const rated=rest.map(x=>{
     const next=[v.selected[0].concat(x.cards),v.selected[1]];
     const q=rate(rest.filter(y=>y!==x),next,1,depth-1);
     return {index:x.index,q:q+rng()*[.85,.3,.1,.01][level]};
   });
   return rated.sort((a,b)=>b.q-a.q)[0].index;
 }
 return {create,actor,done,pick,available,view,decks,restore,choose,base};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeMarket;
