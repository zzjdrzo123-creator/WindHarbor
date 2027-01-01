// Estimate first-pick advantage independently of the first turn.
// Each pool supplies two games with identical decks and opposite starters.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {R,random} from '../tests/support.mjs';
import makeMarket from '../market.js';
import makeBot from '../ai.js';
import assert from 'node:assert/strict';

const M=makeMarket(R),bot=makeBot(R);
function pair(seed,level){
  const rng=random(seed);
  let d=M.create(rng);
  const first=d.first;
  while(!M.done(d)){
    const p=M.actor(d);
    d=M.pick(d,p,M.choose(M.view(d,p),level,rng));
  }
  const orders=M.decks(d).map(x=>R.openingOrder(x,rng));
  const top=R.pool[d.stalls[0][d.picks[0].index][3]].r;
  const scores=[0,1].map(starter=>{
    const rolls=[random(seed^972271),random(seed^359731)];
    let g=R.fromOrders(orders,level,starter);
    while(!R.done(g)){
      const p=R.actor(g);
      g=R.play(g,bot.choose(R.view(g),rolls[p]));
    }
    return g.result.winner===null ? .5 : Number(g.result.winner===first);
  });
  return {top,scores};
}
if(isMainThread){
  const [count=128,level=1,seed=783297,threads=4]=process.argv.slice(2).map(Number);
  assert.ok([0,1,2,3].includes(level)&&count>=2&&count<=10000&&threads>=1&&threads<=64);
  const rows=(await Promise.all(Array.from({length:threads},async(_,index)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{index,threads,count,level,seed}});
    return new Promise((resolve,reject)=>{
      worker.once('message',resolve);worker.once('error',reject);
      worker.once('exit',code=>{if(code)reject(Error('worker exited '+code))});
    });
  }))).flat();
  assert.equal(rows.length,count);
  const games=rows.flatMap(r=>r.scores);
  const samples=rows.map(r=>(r.scores[0]+r.scores[1])/2);
  const mean=samples.reduce((a,b)=>a+b,0)/count;
  const err=1.96*Math.sqrt(samples.reduce((s,x)=>s+(x-mean)**2,0)/(count*(count-1)));
  const firstPick=Object.fromEntries([11,12,13,14].map(r=>[R.titles[r],rows.filter(x=>x.top===r).length]));
  console.log(JSON.stringify({seed,count,level,games:games.length,firstPick,
    wins:games.filter(x=>x===1).length,draws:games.filter(x=>x===.5).length,losses:games.filter(x=>x===0).length,
    mean,interval95:[mean-err,mean+err]},null,2));
}else{
  const {index,threads,count,level,seed}=workerData;
  const rows=[];
  for(let i=index;i<count;i+=threads)rows.push(pair((seed+Math.imul(i,0x9e3779b9))>>>0,level));
  parentPort.postMessage(rows);
}
