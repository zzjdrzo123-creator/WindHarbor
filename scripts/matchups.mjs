// Hold the pilot, opponent and random streams constant. Compare each
// fixed build to rebuilding for the public opponent, never for its hand.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import makeBot from '../ai.js';
import makeRivals from '../rivals.js';
import {R,random} from '../tests/support.mjs';

const bot=makeBot(R),rivals=makeRivals(R,bot);
const cards=spec=>Object.entries(spec).flatMap(([r,n])=>R.pool.filter(c=>c.r===+r).slice(0,n).map(c=>c.id));
const sample=id=>rivals.samples.find(x=>x.id===id).cards;
const opponents={
  default:R.base(),
  rush:sample('six'),
  sweep:cards({5:2,6:3,7:3,8:3,9:3,10:4,11:4,13:4,14:4}),
  control:cards({6:4,7:3,8:4,9:4,10:5,11:7,13:7}),
  long:cards({6:5,7:4,8:6,9:5,10:6,11:8,13:8,14:4})
};
// Compare static player decks with one identical full-strength pilot on
// both sides. Rank copies always use the first n cards in R.pool order.
const list=(n,j=8,k=8,w=4)=>cards({6:n[0],7:n[1],8:n[2],9:n[3],10:n[4],11:j,13:k,14:w});
const decks={
  rush:opponents.rush,boss:sample('boss'),pick34:list([3,3,3,3,4],8,8,2),
  mix38:list([4,4,4,4,5],7,8,2),wild38:list([4,3,3,3,5]),mid42:list([4,3,5,4,6]),
  long46:opponents.long,road49:list([6,5,5,6,7]),wide52:sample('wide'),
  high54:sample('balanced'),plus55:sample('attack'),plus56:list([8,5,7,8,8]),
  full60:list([8,8,8,8,8]),full68:cards({5:8,6:8,7:8,8:8,9:8,10:8,11:8,13:8,14:4})
};
const finals=['wide52','road49','high54','plus55','plus56','full60','mix38'];
const top=['high54','plus55','wide52'];
const groups={
  field:['rush','boss','pick34','mix38','wild38','mid42','long46','road49','wide52','high54','full60','full68'],
  finals,top,sprint:['rush','plus55'],vsRotation:[...finals,'rush','long46'],vsDealer:top
};
function play(mine,theirs,level,seed,starter,styles){
  const orders=[mine,theirs].map((ids,p)=>
    R.openingOrder(ids,random(seed^((starter^p)?0x1f2a6739:0x734819be))));
  const rolls=styles?[random(seed^0x754f13),random(seed^0x571be3f)]:
    [random(seed+2027),random(seed+4444)];
  if(starter)rolls.reverse();
  let g=R.fromOrders(orders,level,starter);
  while(!R.done(g)){
    g=R.play(g,bot.choose(R.view(g),rolls[R.actor(g)]));
    assert.ok(g.step<450);
  }
  return g.result.winner===null ? .5 : Number(g.result.winner===0);
}
function deals({level,pairs,seed,index,threads,mode}){
  if(mode!=='styles'){
    const ids=groups[mode],rows=[];
    for(const [j,a] of ids.entries()){
      const vars=rivals.options(level,R.composition(decks[a]));
      const rest=mode.startsWith('vs')?['rotation']:ids.slice(j+1);
      for(const b of rest)for(let i=index;i<pairs;i+=threads){
        const other=b==='rotation'?vars[i%vars.length].cards:decks[b];
        const scores=[0,1].map(st=>play(decks[a],other,level,seed+137*i,st,false));
        rows.push({name:a,id:b,scores});
        if(b!=='rotation')rows.push({name:b,id:a,scores:scores.map(x=>1-x)});
      }
    }
    return rows;
  }
  const rows=[];
  const fixed=rivals.options(level,R.composition(R.base()));
  for(const [name,theirs] of Object.entries(opponents)){
    const choices=rivals.options(level,R.composition(theirs));
    // The fixed candidates play every seed. The rotation uses each
    // adapted build on one quarter of the seeds and plays both seats.
    for(let i=index;i<pairs;i+=threads){
      const deal=(seed+Math.imul(i,0x9e3779b9))>>>0;
      for(const entry of [...fixed,choices[i%4]]){
        const id=fixed.includes(entry)?entry.id:'rotation';
        const scores=[0,1].map(s=>play(entry.cards,theirs,level,deal,s,true));
        rows.push({name,id,scores});
      }
    }
  }
  return rows;
}
if(!isMainThread)parentPort.postMessage(deals(workerData));
else{
  const [pairs=8,level=1,seed=147854,threads=4]=process.argv.slice(2).map(Number);
  const mode=process.argv[6]||'styles';
  assert.ok(mode==='styles'||Object.hasOwn(groups,mode),'unknown scenario');
  assert.ok(Number.isInteger(pairs)&&pairs>=4&&pairs<=10000&&pairs%4===0);
  assert.ok([0,1,2,3].includes(level)&&Number.isSafeInteger(seed));
  assert.ok(Number.isInteger(threads)&&threads>0&&threads<=64);
  const rows=(await Promise.all(Array.from({length:threads},(_,index)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{pairs,level,seed,index,threads,mode}});
    return new Promise((resolve,reject)=>{
      worker.once('message',resolve);worker.once('error',reject);
      worker.once('exit',code=>{if(code)reject(Error('worker exited '+code))});
    });
  }))).flat();
  function tally(scores){
    const wins=scores.filter(x=>x===1).length,draws=scores.filter(x=>x===.5).length;
    return {wins,draws,losses:scores.length-wins-draws,points:100*(wins+draws*.5)/scores.length};
  }
  const styles=mode==='styles';
  const summary=(styles?Object.keys(opponents):groups[mode]).map(name=>{
    const cards=styles?opponents[name]:decks[name];
    const stats={},subset=rows.filter(r=>r.name===name);
    for(const id of new Set(subset.map(x=>x.id))){
      const scores=subset.filter(x=>x.id===id).flatMap(x=>x.scores);
      assert.equal(scores.length,pairs*2);
      stats[id]=tally(scores);
    }
    const info=styles?{}:{code:R.deckCode(cards),...tally(subset.flatMap(r=>r.scores))};
    return {name,size:cards.length,...info,stats};
  });
  if(!styles)summary.sort((a,b)=>b.points-a.points);
  // Round-robin reports contain the same games from both perspectives.
  const games=rows.length*(styles||mode.startsWith('vs')?2:1);
  console.log(JSON.stringify({mode,level,pairs,seed,threads,games,summary},null,2));
}
