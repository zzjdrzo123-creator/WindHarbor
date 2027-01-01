import {test} from 'node:test';
import assert from 'node:assert/strict';
import {R,random,table} from './support.mjs';
import makeBot from '../ai.js';

// Independent minimax over the engine's full legal move list. No evaluation,
// sampling, packed lanes or width limits are shared with the production bot.
function outcome(b,h,p,seen,passed=false){
  const key=b.map(a=>a.map(x=>x.map(y=>[y.id,y.d,...y.faces].join('/')).join(',')).join(';')).join('|')+
    ';'+h[0].join()+'.'+h[1].join()+';'+p;
  if(seen.has(key))return seen.get(key);
  const {winner,score}=R.standings(b);
  if(winner!==null)return p===winner?1:-1;
  const choices=R.legal(b,h[p],p,false);
  if(!choices.length){
    if(passed)return Math.sign(score[p]-score[1-p]);
    return -outcome(b,h,1-p,seen,true);
  }
  let best=-1;
  for(const m of choices){
    const rem=h.slice();rem[p]=h[p].filter(x=>x!==m.id);
    best=Math.max(best,-outcome(R.apply(b,m),rem,1-p,seen));
    if(best===1)break;
  }
  seen.set(key,best);
  return best;
}

test('已知残局与独立全宽求解对拍，验证胜负、平局、撤队与连续行动',t=>{
  const bot=makeBot(R),rand=random(704237);
  const limit=Number(process.env.CARAVAN_ENDGAMES||20),outcomes=[0,0,0];
  assert.ok(Number.isInteger(limit)&&limit>0);
  let n=0;
  while(n<limit){
    let b=table(),p=n%2;
    const hand=[[],[]],nums=R.shuffle(R.pool.filter(c=>R.number(c.id)).map(c=>c.id),rand);
    for(let i=0;i<7+n%6;i++){
      const moves=R.legal(b,[nums[i]],i%2,false).filter(m=>m.kind==='play');
      if(moves.length)b=R.apply(b,moves[Math.floor(rand()*moves.length)]);
    }
    if(R.standings(b).winner!==null)continue;
    const extra=R.shuffle(R.pool.filter(c=>!nums.slice(0,14).includes(c.id)).map(c=>c.id),rand);
    for(let i=0;i<3+(n%10===9);i++)hand[i%2].push(extra[i]);
    const choices=R.legal(b,hand[p],p,false);
    if(!choices.length)continue;
    const seen=new Map(),best=outcome(b,hand,p,seen);
    const view={board:b,p,hand:hand[p],choices,reserve:[],otherDraw:0,otherSize:hand[1-p].length,
      unseen:hand[1-p],step:50,level:3};
    const report={};
    const choice=bot.choose(view,random(972111+n),1,report);
    const remain=hand.slice();remain[p]=hand[p].filter(x=>x!==choice.id);
    const actual=-outcome(R.apply(b,choice),remain,1-p,seen);
    assert.equal(actual||0,best||0,'position '+n);
    if(report.proven)assert.equal(report.proven,['loss','draw','win'][actual+1]);
    outcomes[best+1]++;n++;
  }
  t.diagnostic(n+' positions, W/D/L '+outcomes.reverse().join('/'));
});
