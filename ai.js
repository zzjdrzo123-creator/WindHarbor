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
 function bestReply(board,hand,p,draw){
   let best=-WIN;
   for(const m of legal(board,hand,p,draw)){
     const s=staticScore(apply(board,m),p);
     if(s===WIN)return s;
     if(s>best)best=s;
   }
   return best;
 }
 function choose(v,rand=Math.random,effort=1){
   if(!v.choices.length)return null;
   if(v.step<6)return opening(v,rand);
   const {p,board,level,hand,reserve,otherSize,unseen,otherDraw}=v;
   const list=expand(board,hand,p,v.choices,level>0);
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
       if(!replies.length){total+=WIN;continue}
       let worst=Infinity;
       for(const reply of replies.slice(0,3)){
         let outcome=-reply.s;
         if(Math.abs(outcome)<WIN){
           const future=bestReply(reply.z,next,p,reserve.length>Number(take));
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
 return {choose,staticScore};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeBot;
