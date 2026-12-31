import makeRules from '../engine.js';
export const R=makeRules();
export const id=(r,s=0,pack=0)=>(r-1)*4+s+54*pack;
export const move=(id,t=0,i=0,k=-1,kind='play')=>({kind,id,t,i,k});
export function table(a=[],b=[]){
  let rows=[[[],[],[]],[[],[],[]]];
  [a,b].forEach((side,t)=>side.forEach((lane,i)=>{
    for(const x of lane){
      const card=Array.isArray(x)?id(...x):id(x);
      rows=R.apply(rows,move(card,t,i));
    }
  }));
  return rows;
}
export function random(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
export function scripted(hands,starter=0){
  const decks=hands.map(head=>head.concat(R.pool.map(c=>c.id).filter(i=>!head.includes(i))).slice(0,30));
  return R.fromOrders(decks,1,starter);
}
