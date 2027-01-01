import {test} from 'node:test';
import assert from 'node:assert/strict';
import makeMarket from '../market.js';
import {R,random} from './support.mjs';
import {fixture} from './room-support.mjs';
const M=makeMarket(R);
const rank=id=>R.pool[id].r;
const sum=a=>a.reduce((x,y)=>x+y,0);
const hidden=r=>assert.doesNotMatch(JSON.stringify(r),/"(stalls|payload|decks|reserve|seed|host|guest|unseen|previousStarter)"/);

test('集市从两副牌无放回发牌，四轮配比相同，每轮首选轮换，双方各得 23+7',()=>{
  for(let i=0;i<400;i++){
    const rng=i<2?()=>i*.999999:random(i);
    let d=M.create(rng,i%2);
    assert.deepEqual(M.base(0).map(rank),[5,6,8,9,10,13]);
    assert.deepEqual(R.composition(M.base(0)),R.composition(M.base(1)));
    assert.equal(new Set([...M.base(0),...M.base(1),...d.stalls.flat(2)]).size,92);
    assert.equal(d.stalls.length,4);
    const ace=new Set();
    for(const stall of d.stalls){
      assert.deepEqual(stall.map(pack=>rank(pack[3])).sort(),[11,12,12,13,14]);
      for(const pack of stall){
        assert.equal(pack.length,4);
        const [h,l,x,f]=pack.map(rank);
        assert.equal(new Set([h,l,x]).size,3);
        assert.ok(h>=6&&h<=10&&l<=5&&x<=10);
        assert.equal(x<6,f===11||f===13);
        if(f===14){assert.equal(l,1);ace.add(R.pool[pack[1]].s)}
      }
    }
    assert.equal(ace.size,4);
    for(let step=0;step<12;step++){
      const p=d.first^(step%2),v=M.view(d,p);
      assert.equal(M.actor(d),p);
      assert.equal(v.turn,0);
      assert.equal(v.first,step%2);
      assert.equal(v.round,Math.floor(step/3));
      assert.equal(v.history.length,step);
      assert.equal(v.offers.length,5);
      assert.equal(M.available(d).length,5-step%3);
      assert.equal(v.selected.flat().length,12+step*4);
      const pick=i<32?M.choose(v,i%4,rng):M.available(d)[(i+step)%M.available(d).length];
      const before=d;
      d=M.pick(d,p,pick);
      assert.equal(before.picks.length,step);
    }
    assert.equal(M.actor(d),null);
    assert.equal(M.done(d),true);
    assert.deepEqual(M.restore(d),d);
    assert.deepEqual(M.available(d),[]);
    const decks=M.decks(d);
    assert.equal(new Set(decks.flat()).size,60);
    for(const deck of decks){
      assert.equal(R.checkDeck(deck),'');
      assert.equal(deck.length,30);
      assert.equal(R.countNumbers(deck),23);
    }
    const g=R.create(decks[0],i%4,rng,decks[1],i%2);
    g.marketFirst=d.first;
    assert.deepEqual(R.restore(R.save(g)),g);
  }
});
test('不合规存档不会生成新牌，电脑只根据当前公开信息选包',()=>{
  const d=M.create(random(212),1),b=structuredClone(d);
  assert.throws(()=>M.pick(d,0,3));
  assert.throws(()=>M.pick(d,1,5));
  b.stalls.reverse();b.stalls[3]=b.stalls[0];b.stalls[0]=d.stalls[0];
  assert.deepEqual(M.view(d,1),M.view(b,1));
  for(let level=0;level<=3;level++)
    assert.equal(M.choose(M.view(d,1),level,random(76)),M.choose(M.view(b,1),level,random(76)));
  const f=M.pick(d,1,0);
  assert.equal(M.restore({...f,picks:f.picks.concat(f.picks)}),null);
  assert.equal(M.restore({...d,first:-1}),null);
  assert.equal(M.restore({...d,stalls:[]}),null);
  const forged=structuredClone(d);
  forged.stalls[2][1][0]=M.base(1)[0];
  assert.equal(M.restore(forged),null);
  assert.deepEqual(M.restore(f),f);
});

async function voteBoth(call,action,revision){
  await Promise.all([0,1].map(p=>call(p,action,{revision,ready:true})));
  return call(0,'state');
}
async function readyDraft(call,turnSeconds=60){
  const host=await call(0,'create',{mode:'market',name:'一号',turnSeconds});
  assert.equal(host.stage,'waiting');
  assert.equal(host.deckSize,0);
  assert.deepEqual(host.lineups,[null,null]);
  const info=await call(2,'info');
  assert.deepEqual(info,{status:200,code:host.code,revision:host.revision,mode:'market',turnSeconds});
  await call(1,'join',{mode:'classic',deck:R.base()},409);
  const r=await call(1,'join',{mode:'market',name:'二号',deck:[1]});
  assert.equal(r.stage,'brief');
  assert.deepEqual(r.lineups,[null,null]);
  assert.equal(r.deadline,null);
  await call(0,'ready',{revision:r.revision,ready:true},409);
  await call(2,'state',{},403);
  await call(1,'pick',{revision:r.revision,index:1},409);
  return voteBoth(call,'draft-ready',r.revision);
}
async function finishDraft(call,r){
  while(r.stage==='draft'){
    const {market:m,revision}=r;
    hidden(r);
    const p=r.seat^m.turn,index=m.offers.findLast(x=>x.taken===null).index;
    r=await call(p,'pick',{index,revision});
    if(m.step===11){
      const pair=[m.selected[m.turn].concat(m.offers[index].cards),m.selected[1-m.turn]];
      assert.deepEqual(r.lineups,pair.map(R.composition));
      assert.equal(r.myDraftCode,R.deckCode(pair[0]));
      assert.equal(r.lastLot.p,0);
      assert.equal(r.lastLot.number,index+1);
      assert.equal((await call(1-p,'state')).myDraftCode,R.deckCode(pair[1]));
    }else assert.equal(r.market.step,m.step+1);
  }
  assert.equal(r.stage,'review');
  assert.equal(r.market,null);assert.equal(r.game,null);assert.equal(r.deadline,null);
  assert.deepEqual(r.lineups.map(sum),[30,30]);
  assert.deepEqual(r.lineups.map(a=>sum(a.slice(0,40))),[23,23]);
  return r;
}

test('联机同桌轮选、核对、洗牌、悔牌、再战。重进时不改先手或顺序',async t=>{
  const {call,advance}=fixture(t,true);
  const start=await readyDraft(call,0);
  assert.equal(start.stage,'draft');
  const first=start.market.first;
  const other=await call(1,'state');
  assert.equal(other.market.turn,first^1);
  assert.deepEqual(other.market.offers,start.market.offers);
  assert.deepEqual(other.market.selected.slice().reverse(),start.market.selected);
  assert.equal(start.deadline,null);
  advance(6*3600*1000);
  const rejoin=await call(0,'state');
  assert.deepEqual(rejoin.market,start.market);
  const {revision}=start;
  await call(first^1,'pick',{revision,index:0},409);
  await call(first,'pick',{revision,index:'0'},422);
  await call(first,'pick',{revision,index:5},422);
  await call(first,'undo-request',{revision},409);
  const a=await call(first,'pick',{revision,index:0,deck:R.base()});
  assert.deepEqual(a.market.offers[0].taken,0);
  await call(first^1,'pick',{revision:a.revision,index:0},422);
  await call(first^1,'pick',{revision,index:1},409);
  await call(first,'pick',{revision:a.revision,index:1},409);
  const lock=await finishDraft(call,a);
  const pair=(await call(0,'state')).lineups;
  const active=await voteBoth(call,'ready',lock.revision);
  hidden(active);
  assert.equal(active.stage,'playing');
  assert.equal(active.number,1);
  assert.deepEqual(active.lineups,pair);
  assert.equal(active.lastLot,undefined);
  assert.deepEqual(R.composition(R.readDeckCode(active.myDraftCode)),pair[0]);
  assert.equal(active.deadline,null);
  assert.deepEqual(active.game.hand[1],Array(8).fill(null));
  assert.deepEqual(active.game.draw,[Array(22).fill(null),Array(22).fill(null)]);
  const starter=active.game.starter;
  const p=await call(starter,'state'),move=R.legalOpen(p.game.board,p.game.hand[0],0)[0];
  const acted=await call(starter,'play',{move,revision:p.revision});
  const req=await call(starter,'undo-request',{revision:acted.revision});
  const undone=await call(1-starter,'undo-answer',{revision:req.revision,accept:true});
  assert.equal(undone.game.step,0);
  assert.deepEqual((await call(0,'state')).lineups,pair);
  const over=await call(1,'resign',{revision:undone.revision});
  const rematch=await voteBoth(call,'rematch',over.revision);
  assert.equal(rematch.stage,'draft');
  assert.equal(rematch.market.step,0);
  assert.equal(rematch.market.turn,1-first);
  assert.deepEqual(rematch.wins,[1,0]);
  assert.deepEqual(rematch.lineups,[null,null]);
  assert.equal(rematch.game,null);
  await call(1,'rematch',{revision:over.revision,ready:true},409);
  const again=await finishDraft(call,rematch);
  const next=await voteBoth(call,'ready',again.revision);
  assert.equal(next.game.starter,starter^1);
  assert.equal(next.number,2);
  assert.deepEqual(next.wins,[1,0]);
  assert.equal(next.undo.usedBy,null);
});

test('限时集市只取一次到期的包。迟到请求、旁观预览和并发轮询都不重复推进',async t=>{
  const {call,advance}=fixture(t);
  const a=await readyDraft(call,30);
  assert.equal(a.deadline-a.serverNow,15000);
  assert.equal(a.extensions,null);
  const p=a.market.first;
  advance(14999);
  const now=await call(p,'state');
  assert.equal(now.market.step,0);
  advance(1);
  const peek=await call(2,'info');
  assert.equal(peek.revision,a.revision);
  const replies=await Promise.all([call(0,'state'),call(1,'state')]);
  for(const r of replies){
    assert.equal(r.market.step,1);
    assert.equal(r.market.history[0].automatic,true);
    assert.equal(r.market.history[0].p,r.seat^p);
    assert.equal(r.deadline-r.serverNow,15000);
    assert.equal(r.extensions,null);
  }
  const one=replies[0];
  assert.equal(one.market.history[0].index,replies[1].market.history[0].index);
  advance(60000);
  const two=await call(p^1,'pick',{revision:one.revision,index:-1});
  assert.equal(two.market.step,2);
  assert.equal(two.market.history[1].automatic,true);
  assert.notEqual(two.market.history[0].index,two.market.history[1].index);
  const end=await finishDraft(call,two);
  const play=await voteBoth(call,'ready',end.revision);
  assert.equal(play.deadline-play.serverNow,30000);
  assert.deepEqual(play.extensions,[2,2]);
  advance(30001);
  const still=await call(0,'state');
  assert.equal(still.game.step,0);
  assert.equal(still.extensions[play.game.starter],1);
});

test('同一轮重复提交只能成交一次，标准对局拒绝轮选操作',async t=>{
  const {call}=fixture(t,true);
  const a=await readyDraft(call);
  const replies=await Promise.all([1,2].map(index=>call(a.market.turn,'pick',{revision:a.revision,index},null)));
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const b=await call(0,'state');
  assert.equal(b.market.step,1);
  assert.equal(b.market.offers.filter(x=>x.taken!==null).length,1);
  const other=fixture(t).call;
  await other(0,'create',{mode:'unknown',deck:R.base()},400);
  const r=await other(0,'create',{name:'A',deck:R.base()});
  assert.equal(r.mode,'classic');
  await other(0,'pick',{revision:r.revision,index:1},409);
  await other(1,'join',{mode:'market'},409);
  const next=await other(1,'join',{name:'B',deck:R.base()});
  await other(0,'draft-ready',{revision:next.revision,ready:true},409);
});
