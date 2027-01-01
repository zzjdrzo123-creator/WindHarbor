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

// A complete, reproducible 30 vs 30 game. Preserve four finishers while
// exchanging 22 fillers. The last draw supplies the eighth played card.
export function finalRound(R,starter=0,variant='lead',step=60){
  const card=(rank,suit)=>(rank-1)*4+suit;
  const routes=[[0,1,2,0,1,2,0,2],[0,1,2,0,1,2,0,2]];
  const numbers=[[7,7,7,9,9,9,10,10],[6,2,7,9,11,8,10,9]];
  if(variant==='tie')numbers[0][7]=3;
  if(variant==='one'){numbers[1][7]=3;numbers[0][7]=3}
  if(variant==='none'){numbers[0][6]=3;numbers[0][7]=3;numbers[1][6]=3;numbers[1][7]=3}
  const cards=numbers.map((row,p)=>row.map((r,j)=>card(r,routes[p][j])));
  const extra=cards.map(row=>R.pool.filter(c=>!row.includes(c.id)).slice(0,22).map(c=>c.id));
  const orders=cards.map((row,p)=>[...row.slice(0,7),...extra[p],row[7]]);
  if(variant==='long')orders[1].push(card(12,0),card(12,1));
  let g=R.fromOrders(orders,1,starter);
  for(let turn=0;turn<step;turn++){
    const p=R.actor(g),n=Math.floor(turn/2),discard=n>=3&&n<25,j=n<3?n:n-22;
    const id=discard?extra[p][n-3]:cards[p][j];
    const choice=R.moves(g).find(m=>m.id===id&&m.t===p&&m.i===(discard?-1:routes[p][j]));
    if(!choice)throw Error('No legal move at turn '+turn);
    g=R.play(g,choice);
  }
  return g;
}
