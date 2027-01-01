import test from 'node:test';
import assert from 'node:assert/strict';
import {R,random} from './support.mjs';
import makeBot from '../ai.js';
import makeRivals from '../rivals.js';

const ai=makeBot(R),riv=makeRivals(R,ai);
const spec=s=>Object.entries(s).flatMap(([r,n])=>R.pool.filter(c=>c.r===+r).slice(0,n).map(c=>c.id));
const rush=spec({6:6,10:8,11:8,13:8}),sweep=spec({6:4,7:4,8:3,9:3,10:4,11:4,13:4,14:4});
const long=spec({6:5,7:4,8:6,9:5,10:6,11:8,13:8,14:4});
const roster=[R.base(),ai.championDeck(),rush,sweep,long,
  spec({1:3,11:8,12:8,13:8,14:4}),spec({6:8,7:8,8:8,9:8,10:8}),R.pool.map(c=>c.id)];
const ranks=cards=>ai.scout(R.composition(cards)).ranks;

test('标准单机每个难度均有四套合法构筑，按点数区分且不改变玩家的牌',()=>{
  const rand=random(608253);
  const decks=[...roster];
  for(let i=0;i<500;i++)decks.push(R.shuffle(roster.at(-1),rand).slice(0,30+Math.floor(rand()*79)));
  for(const d of decks)for(let level=0;level<4;level++){
    const hist=R.composition(d),copy=hist.slice(),plans=riv.options(level,hist);
    assert.equal(plans.length,4);
    assert.equal(new Set(plans.map(x=>x.name)).size,4);
    assert.equal(new Set(plans.map(x=>ranks(x.cards).join())).size,4);
    for(const plan of plans){
      assert.equal(R.checkDeck(plan.cards),'');
      assert.ok(plan.cards.length<=54);
      assert.equal(riv.identify(level,hist,plan.cards.slice().reverse()).id,plan.id);
      assert.ok(R.countNumbers(plan.cards)>=10);
    }
    assert.deepEqual(copy,hist);
  }
});

test('按公开对手构筑调整阵容，速攻保留小丑，长局保留牌量，换牌序不会换阵',()=>{
  for(let level=0;level<4;level++){
    const lists=d=>riv.options(level,R.composition(d));
    const base=lists(R.base());
    assert.ok(base.some(x=>x.id==='speed'));
    assert.ok(!lists(sweep).some(x=>x.id==='speed'));
    assert.ok(lists(rush).every(x=>ranks(x.cards)[14]>=3));
    assert.ok(lists(long).every(x=>x.cards.length>=long.length));
    assert.deepEqual(lists(sweep),lists(sweep.slice().reverse()));
    assert.ok(base.some(x=>R.deckCode(x.cards)===R.deckCode(ai.deck(level,R.composition(R.base())))));
  }
});

test('预览和重新载入不消耗轮换，每四局不重复，跨轮也不连出同组',()=>{
  const hist=R.composition(R.base());
  for(const roll of [random(77882),()=>0,()=>.99999]){
    let old=null,prev='',log=[];
    const save=s=>{old=structuredClone(s)};
    for(let j=0;j<60;j++){
      const rotation=riv.rotation(old,save,roll);
      const selected=rotation.preview(3,hist);
      const original=structuredClone(old);
      assert.deepEqual(rotation.preview(3,hist),selected);
      assert.equal(rotation.played(3,hist,'other'),false);
      assert.deepEqual(old,original);
      const restored=riv.rotation(old,save,roll);
      const again=restored.preview(3,hist);
      assert.deepEqual(again,selected);
      assert.notEqual(prev,selected.id);
      assert.equal(restored.played(3,hist,selected.id),true);
      log.push(selected.id);prev=selected.id;
      if(log.length===4){assert.equal(new Set(log).size,4);log=[]}
    }
  }
});

test('四档和四个不同的牌组独立轮换，旧存档从不同阵容开始，拒绝损坏的记录',()=>{
  let data;
  const save=s=>{data=structuredClone(s)};
  const prev=riv.rotation([null,5,{},['x',[]],['3'+R.composition(R.base()).join(''),['wrong']]],save,()=>.9999);
  const picks=[];
  for(let level=0;level<4;level++)for(const d of roster.slice(0,4)){
    const hist=R.composition(d),x=prev.preview(level,hist,'signature');
    assert.notEqual(x.id,'signature');
    picks.push({level,hist,id:x.id});
  }
  assert.equal(data.length,16);
  assert.ok(prev.played(picks[0].level,picks[0].hist,picks[0].id));
  const now=riv.rotation(data,save,random(888));
  for(const [i,x] of picks.entries()){
    assert.equal(now.preview(x.level,x.hist).id===x.id,i!==0);
  }
  const extra=R.composition(roster.at(-1));
  now.preview(3,extra);
  assert.equal(data.length,16);
});

test('五套试用牌组可直接导入，保留对测所用的花色和张数',()=>{
  const expected=[
    spec({6:7,7:6,8:7,9:7,10:8,11:8,13:8,14:4}),
    spec({6:7,7:7,8:6,9:7,10:7,11:8,13:8,14:4}),
    spec({5:3,6:5,7:5,8:6,9:6,10:7,11:8,13:8,14:4}),
    rush,ai.championDeck()
  ];
  assert.deepEqual(riv.samples.map(x=>x.id),['attack','balanced','wide','six','boss']);
  for(const [i,{cards}] of riv.samples.entries()){
    assert.equal(R.checkDeck(cards),'');
    const code=R.deckCode(cards);
    assert.equal(code,R.deckCode(expected[i]));
    assert.equal(code,R.deckCode(R.readDeckCode(code)));
    for(let level=0;level<4;level++){
      const plans=riv.options(level,R.composition(cards));
      assert.equal(new Set(plans.map(x=>ranks(x.cards).join())).size,4);
    }
  }
});

test('长牌组触及张数上限时，攻防和清场不能用相同的点数配比占两个位置',()=>{
  const high=spec({6:8,7:8,8:8,9:8,10:8});
  const faces=spec({11:8,13:8,14:4});
  const rest=spec({1:8,2:8,3:8,4:8,5:8,12:8});
  for(let n=30;n<=108;n++)for(const order of [
    [...faces,...high,...rest],[...high,...faces,...rest],
    [...faces,...rest,...high],[...rest,...high,...faces]
  ]){
    const d=order.slice(0,n);
    for(let level=0;level<4;level++){
      const plans=riv.options(level,R.composition(d));
      assert.equal(new Set(plans.map(x=>ranks(x.cards).join())).size,4);
      for(const plan of plans)assert.equal(R.checkDeck(plan.cards),'');
    }
  }
});
