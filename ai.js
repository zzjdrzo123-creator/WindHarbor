'use strict';
/* Only a redacted view goes into this planner. No opponent hand or draw order. */
function makeBot(R){
 const {pool,caps,valid,sum,value,apply,legal,number,weight}=R;
 const remove=(a,id)=>id<0?a:a.filter(i=>i!==id);
 function usefulness(id){
   let c=pool[id];
   return c.r===11?13:c.r===13?12:c.r===12?2:c.r===14?5:Math.min(c.r+1,9);
 }
 function options(a,hand,i){
   const v=sum(a),gap=caps[i]-v;
   let best=0,coverage=0;
   if(!a.length)return 0;
   for(const id of hand){
     const c=pool[id];
     let u=-1;
     if(number(id)&&valid(a,c))u=gap-c.r;
     if(c.r===13&&a.some(n=>!n.k))u=gap-5;
     if(c.r===11&&gap<0)for(let n of a){
       let probe=gap+value(n);
       if(probe>=0&&(u<0||probe<u))u=probe;
     }
     if(u<0)continue;
     if(u<=5){best=Math.max(best,15-u*1.8);coverage++}
     else best=Math.max(best,Math.max(0,5-(u-5)*.6));
   }
   return best+Math.min(2,coverage)*.7;
 }
 // Find a coherent assignment to the three independent first plays. Favor pairs
 // that can reach the target without counting the same card twice.
 function opening(v,rand){
   const ms=v.choices.filter(x=>x.kind==='open');
   if(!ms.length){
     const swaps=v.choices.filter(x=>x.kind==='swap');
     return swaps.sort((a,b)=>usefulness(a.id)-usefulness(b.id))[0];
   }
   // Exchanges should improve the five cards left after the foundations,
   // without using the reserve needed to draw during the next seven plays.
   if(v.level===2&&v.unknown[v.p].length>7){
      let reserve=v.unknown[v.p].length;
      let swaps=v.choices.filter(m=>m.kind==='swap');
      const ranks=v.hand.map(id=>pool[id].r);
      let numbered=ranks.filter(r=>r<=10);
      const count=r=>ranks.reduce((n,v)=>n+Number(r===v),0);
      // Keep a run whose sum already reaches 21..26 and one copy of each value.
      const promises=new Set();
      let goods=v.hand.filter(number);
      for(let a of goods)for(let b of goods)for(let c of goods){
        if(pool[a].r>pool[b].r&&pool[b].r>pool[c].r&&
           pool[a].r+pool[b].r+pool[c].r===26){
          promises.add(a);promises.add(b);promises.add(c);
        }
      }
      function discardValue(id){
        const r=pool[id].r;
        if(r===12||r===14)return 1;
        if(r===11||r===13||numbered.length<=v.board[v.p].filter(a=>!a.length).length)return 100;
        if(count(r)>2)return 1.5;
        if(count(r)>1&&r<=7)return 3;
        if(promises.has(id))return 17;
        return r;
      }
      const low=swaps.sort((a,b)=>discardValue(a.id)-discardValue(b.id))[0];
      const keep=reserve>=17?6:reserve>=14?5:reserve>11?3:1;
      if(low&&discardValue(low.id)<=keep)return low;
   }
   if(!v.level)return ms[Math.floor(rand()*ms.length)];
   const {board,hand,p}=v;
   let best=-Infinity,choice;
   function openScore(lanes,rest){
     let total=0,reach=[];
     for(let i=0;i<3;i++){
       let a=lanes[i];if(!a.length)continue;
       let gap=caps[i]-sum(a);
       total+=sum(a)*1.7-Math.max(0,gap-10)*.55;
       const ready=[];
       for(let id of rest){
         let c=pool[id];if(!number(id)||!valid(a,c))continue;
         const next=gap-c.r;
         if(next>=0&&next<=5)ready.push([id,15-next*2]);
         else if(next>5&&next<=10&&v.level===2){
           let hasPair=rest.some(id2=>{
             let u=pool[id2],x=next-u.r;
             return id!==id2&&number(id2)&&c.r!==u.r&&x>=0&&x<=5&&
              (c.s===u.s||Math.sign(c.r-a[0].r)===Math.sign(u.r-c.r));
           });
           if(hasPair)ready.push([id,6]);
         }
       }
       reach.push(ready);
     }
     function fill(k,used){
       if(k===reach.length)return 0;
       let q=fill(k+1,used);
       for(let [id,score] of reach[k])if(!used.includes(id))q=Math.max(q,score+fill(k+1,[...used,id]));
       return q;
     }
     return total+fill(0,[])+rest.reduce((t,id)=>t+usefulness(id)*.21,0);
   }
   function place(lanes,rest){
     let i=lanes.findIndex(a=>!a.length);
     if(i<0||!rest.some(number)||v.level===1)return openScore(lanes,rest);
     let top=-Infinity;
     let used=new Set();
     for(let id of rest)if(number(id)&&!used.has(pool[id].r)){
       used.add(pool[id].r);
       let copy=lanes.slice();copy[i]=[pool[id]];
       top=Math.max(top,place(copy,remove(rest,id)));
     }
     return top;
   }
   for(let m of ms){
     const a=board[p].slice();a[m.i]=[pool[m.id]];
     const bonus=board[1-p][m.i].length ? .06 : 0;
     let u=place(a,remove(hand,m.id))+bonus+rand()*.035;
     if(u>best){best=u;choice=m}
   }
   return choice;
 }
 function staticScore(b,p,left){
   let s=0;
   for(let i=0;i<3;i++){
     let x=sum(b[p][i]),y=sum(b[1-p][i]),a=weight(x,i),d=weight(y,i);
     let outcome=a===d?0:a>d?1:-1;
     if(left===0){s+=100* outcome;continue}
     let r=caps[i]-x,q=caps[i]-y;
     s+=outcome*(left<3?55:38);
     s+=a?31-r*3.1:r<0?-7:14-r*.94+(r<=10?4:0);
     s-=d?31-q*3.1:q<0?-7:14-q*.94+(q<=10?4:0);
   }
   return s;
 }
 function cost(id){
   return id<0?0:pool[id].r===11?6:pool[id].r===13?5:pool[id].r===14?3:pool[id].r===12 ? .75 : 1;
 }
 function expand(board,hand,p,left,root=false){
   const seen=new Set(),list=[];
   for(let m of legal(board,hand,p)){
     const {id,i,k,t}=m,c=pool[id];
     let tag=c&&c.r>=11&&c.r!==12?c.r+'':c?c.r+'-'+c.s:'-';
     tag+=':'+i+':'+k+':'+t;
     if(seen.has(tag))continue;
     seen.add(tag);
     let z=apply(board,m),s=staticScore(z,p,left);
     if(left>0){
       s-=cost(id);
       if(i<0)s-=1;
       if(root&&left>=2){
         let h=remove(hand,id);
         for(let port=0;port<3;port++)s+=options(z[p][port],h,port)*.37;
       }
     }
     list.push({m,z,s});
   }
   list.sort((a,b)=>b.s-a.s);
   return list;
 }
 function bestNext(board,hand,p,left){
   let best=-Infinity;
   for(const m of legal(board,hand,p)){
     let q=staticScore(apply(board,m),p,left);
     if(left>0)q-=cost(m.id);
     if(q>best)best=q;
   }
   return best;
 }
 function choose(v,rand=Math.random,effort=1){
   if(v.step<6)return opening(v,rand);
   let {p,board,level,hand,unknown,otherSize}=v;
   const left=19-v.step;
   const list=expand(board,hand,p,left,level===2);
   if(!level){
     if(rand()<.45)return list[0].m;
     let n=rand()<.125?list.length:Math.min(3,list.length);
     return list[Math.floor(rand()*n)].m;
   }
   if(level===1||!left||list.length===1)return list[0].m;
   // Shared samples keep comparisons between different candidate plays fair.
   let scenarios=Array.from({length:Math.max(2,Math.round((left===1?22:left===2?15:9)*effort))},()=>({
     other:R.shuffle(unknown[1-p],rand).slice(0,otherSize),
     card:unknown[p][Math.floor(rand()*unknown[p].length)]
   }));
   let choice,top=-Infinity;
   let roots=list.slice(0,Math.max(7,Math.round(16*effort)));
   // Keep the best attacking move on each route in the shortlist.
   for(let i=0;i<3;i++){
     let m=list.find(x=>x.m.t!==p&&x.m.i===i);
     if(m&&!roots.includes(m))roots.push(m);
   }
   for(let item of roots){
     let {m,z,s}=item,total=0;
     const remaining=remove(hand,m.id);
     for(const sample of scenarios){
       const nextHand=m.id>=0&&sample.card!==undefined?remaining.concat(sample.card):remaining;
       let worst=Infinity;
       const replies=expand(z,sample.other,1-p,left-1).slice(0,left===1?1:4);
       for(let reply of replies){
         let t=-reply.s;
         if(left>=2){
           const q=bestNext(reply.z,nextHand,p,left-2);
           t=left===2?q:q*.69+t*.31;
         }
         if(t<worst)worst=t;
       }
       total+=worst;
     }
     let estimate=total/scenarios.length+s*(left<3 ? .012 : .19);
     if(estimate>top){top=estimate;choice=m}
   }
   return choice;
 }
 return {choose,staticScore,expand};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeBot;



