// Reproduce the strength comparison using only this repository's history.
// Both agents receive R.view, play through R.play, and run at full effort.
// Usage: node scripts/benchmark.mjs [pairs] [seed] [workers] [scenarios]
import {execFileSync} from 'node:child_process';
import {availableParallelism} from 'node:os';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';
import {R,random} from '../tests/support.mjs';
import makeBot from '../ai.js';
import makeMarket from '../market.js';
import makeRivals from '../rivals.js';

const baseline='884aff395baab15e9c4bd5d559742efe77d20de1';
const sets=['adaptive','equal','market','rush','base','long','rotation','rotation-rush','rotation-long'];
const M=makeMarket(R);
const cards=spec=>Object.entries(spec).flatMap(([r,n])=>R.pool.filter(c=>c.r===+r).slice(0,n).map(c=>c.id));
function lineups(mode,level,seed,index,next,old){
  const rotating=mode.startsWith('rotation');
  const scenario=mode==='rotation'?'adaptive':mode.replace(/^rotation-/,'');
  const original=level===3?old.championDeck():R.base();
  if(scenario==='market'){
    const rng=random(seed^0x4395ce1);
    let d=M.create(rng);
    // 5.0 had no drafting. Give both seats the very same pack picker,
    // then reverse the final decks and starting seat for the return game.
    while(!M.done(d)){
      const p=M.actor(d);
      d=M.pick(d,p,M.choose(M.view(d,p),level,rng));
    }
    return M.decks(d);
  }
  if(scenario==='equal')return [original,original];
  if(scenario==='base')return [R.base(),R.base()];
  const their=scenario==='rush'?cards({6:6,10:8,11:8,13:8}):
    scenario==='long'?cards({6:5,7:4,8:6,9:5,10:6,11:8,13:8,14:4}):original;
  if(rotating){
    // Stratify the comparison: each profile gets the same number of
    // paired seats, with a different deal every time it is used.
    const options=makeRivals(R,next).options(level,R.composition(their));
    return [options[index%options.length].cards,their];
  }
  return [next.deck(level,R.composition(their)),their];
}

function playPair(task,bots){
  const {seed,scenario,level}=task;
  const pair=lineups(scenario,level,seed,task.index,...bots);
  for(const d of pair)assert.equal(R.checkDeck(d),'');
  const game=(starter)=>{
    // Two independent shuffle streams. Exchange streams and move order.
    // With equal lists this exchanges the hands AND the entire stock.
    const decks=starter&&scenario==='market'?pair.slice().reverse():pair;
    const orders=decks.map((d,p)=>R.openingOrder(d,random(seed^((starter^p)?0x1f2a6739:0x734819be))));
    const rolls=[random(seed^0x754f13),random(seed^0x571be3f)];
    if(starter)rolls.reverse();
    let g=R.fromOrders(orders,level,starter);
    const times=[],nodes=[];
    while(!R.done(g)){
      const p=R.actor(g),view=R.view(g),report={};
      const started=performance.now();
      const m=bots[p].choose(view,rolls[p],1,report);
      if(p===0&&g.step>=6){
        times.push(Math.round((performance.now()-started)*10)/10);
        nodes.push(report.nodes);
      }
      g=R.play(g,m);
      assert.ok(g.step<450,'game did not finish');
    }
    return {starter,winner:g.result.winner,reason:g.result.reason,steps:g.step,nodes,times};
  };
  return {...task,sizes:pair.map(d=>d.length),games:[game(0),game(1)]};
}
const average=a=>Number((a.reduce((s,n)=>s+n,0)/Math.max(1,a.length)).toFixed(1));
function summarize(all,scenarios){
  return scenarios.flatMap(scenario=>[0,1,2,3].map(level=>{
    const rows=all.filter(x=>x.level===level&&x.scenario===scenario);
    const games=rows.flatMap(x=>x.games),won=games.filter(x=>x.winner===0);
    const draws=games.filter(x=>x.winner===null).length;
    const times=games.flatMap(x=>x.times).sort((a,b)=>a-b);
    const sizes=scenario.startsWith('rotation')?
      [...new Set(rows.map(r=>r.sizes.join('/')))].sort():rows[0].sizes;
    return {scenario,level,sizes,wins:won.length,draws,losses:games.length-won.length-draws,
      first:won.filter(x=>x.starter===0).length,second:won.filter(x=>x.starter===1).length,
      points:100*(won.length+.5*draws)/games.length,
      meanLength:average(games.map(x=>x.steps)),nodes:average(games.flatMap(x=>x.nodes)),
      meanMs:average(times),p95Ms:times[Math.floor(times.length*.95)],maxMs:times.at(-1)};
  }));
}

if(isMainThread){
  const [size='8',start='1771261',threads=String(Math.min(6,availableParallelism())),modes='adaptive,equal']=process.argv.slice(2);
  const pairs=Number(size),seed=Number(start),jobs=Number(threads),scenarios=modes.split(',');
  assert.ok(Number.isSafeInteger(pairs)&&pairs>=1&&pairs<=10000);
  assert.ok(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff);
  assert.ok(Number.isInteger(jobs)&&jobs>=1&&jobs<=64);
  assert.ok(scenarios.every(x=>sets.includes(x))&&new Set(scenarios).size===scenarios.length);
  if(scenarios.some(x=>x.startsWith('rotation')))assert.equal(pairs%4,0,'use a multiple of four pairs for rotation');
  const old=execFileSync('git',['show',baseline+':ai.js'],{encoding:'utf8',cwd:new URL('../',import.meta.url)});
  const tasks=[];
  for(let i=0;i<pairs;i++)for(const scenario of scenarios)for(let level=0;level<4;level++)
    tasks.push({scenario,level,index:i,seed:(seed+Math.imul(i,0x9e3779b9))>>>0});
  const results=[];let index=0;
  async function startWorker(){
    const worker=new Worker(new URL(import.meta.url),{workerData:old});
    try{
      await new Promise((resolve,reject)=>{
        worker.once('error',reject);
        worker.once('exit',code=>{if(code)reject(Error('worker exited '+code))});
        function next(){
          if(index>=tasks.length){resolve();return}
          worker.postMessage(tasks[index++]);
        }
        worker.on('message',row=>{
          results.push(row);
          if(results.length%50===0)console.error('completed pairs',results.length,'/',tasks.length);
          next();
        });
        next();
      });
    }finally{await worker.terminate()}
  }
  await Promise.all(Array.from({length:Math.min(jobs,tasks.length)},startWorker));
  console.log(JSON.stringify({baseline,seed,pairs,workers:jobs,results:summarize(results,scenarios)},null,2));
}else{
  const source=Buffer.from(workerData+'\nexport default makeBot;').toString('base64');
  const {default:legacy}=await import('data:text/javascript;base64,'+source);
  const bots=[makeBot(R),legacy(R)];
  parentPort.on('message',task=>parentPort.postMessage(playPair(task,bots)));
}
