import {test} from 'node:test';
import assert from 'node:assert/strict';
import makeBot from '../ai.js';
import {R,random,id,table,finalRound} from './support.mjs';
const bot=makeBot(R);
test('电脑能主动撤掉平手的第三路赢下整局',()=>{
  const board=table([[10,9,7],[10,8,6],[9,8,5]],[[9,7],[10,9,4],[10,9,3]]);
  const hand=[id(12)];
  for(let level=0;level<=3;level++){
    const m=bot.choose({step:35,p:0,level,board,hand,choices:R.legal(board,hand,0)});
    assert.equal(m.kind,'clear');
    assert.equal(m.i,2);
  }
});
test('高手和中等难度避免把第三路直接送成负局',()=>{
  const board=table([[8],[6],[7,9]],[[10,9,5],[10,8,7],[9]]);
  const hand=[id(10),id(11)];
  for(const level of [1,2,3]){
    const m=bot.choose({step:20,p:0,level,board,hand,choices:R.legal(board,hand,0),
      reserve:[0,1],otherSize:3,otherDraw:2,unseen:[0,4,12,30,37,44,41]},random(3));
    assert.notEqual(R.standings(R.apply(board,m)).winner,1);
  }
});
test('四档电脑可从两种先手和极端牌组完成对局，每步均合法，回放一致',()=>{
  const rng=random(819);
  const all=R.pool.map(c=>c.id);
  const sparse=[0,10,34,...all.filter(i=>!R.number(i))];
  const decks=[R.base(),sparse,all.slice(0,40),all];
  for(const level of [0,1,2,3])for(let j=0;j<decks.length;j++){
    let g=R.create(decks[j],level,rng,decks[(j+1)%decks.length],j%2);
    while(!R.done(g)){
      const ms=R.moves(g),m=bot.choose(R.view(g),rng,.3);
      assert.ok(ms.some(x=>R.key(x)===R.key(m)));
      g=R.play(g,m);
      assert.ok(g.step<=4*R.pool.length);
      if(R.standings(g.board).winner!==null)assert.ok(R.done(g));
    }
    assert.ok(R.sane(g));
    for(const p of [0,1])assert.equal(R.project(g,p).result.winner,g.result.winner===null?null:g.result.winner^p);
  }
});

test('终极困难牌组遵守组牌限制，牌组码可以还原，单机挑战可重放',()=>{
  const cards=bot.championDeck();
  assert.equal(cards.length,30);
  assert.equal(R.checkDeck(cards),'');
  assert.deepEqual(R.readDeckCode(R.deckCode(cards)),cards.slice().sort((a,b)=>a-b));
  assert.notDeepEqual(cards,R.base());
  const g=R.create(R.base(),3,random(124),cards,1);
  assert.equal(R.restore(R.save(g)).level,3);
  assert.throws(()=>R.fromOrders(g.decks,4));
  assert.deepEqual(bot.championDeck(),cards);
});
test('四档电脑只看到公开组成，换掉对手暗牌、暗弃和双方牌序不改变同一种子下的决策',()=>{
  const rng=random(600);
  let g=R.create(R.base(),3,rng,bot.championDeck());
  for(let i=0;i<6;i++)g=R.play(g,R.moves(g)[0]);
  g=R.play(g,R.moves(g).find(m=>m.kind==='discard'));
  const h=structuredClone(g);
  assert.equal(R.actor(h),1);
  const p=h.hand[0],d=h.draw[0];
  [p[0],d[0]]=[d[0],p[0]];
  [h.history.at(-1).id,d[1]]=[d[1],h.history.at(-1).id];
  for(const pack of [...h.draw,...h.decks])pack.reverse();
  const a=R.view(g),b=R.view(h);
  assert.deepEqual(a,b);
  assert.deepEqual(a.lineup,R.composition(g.decks[0]));
  for(let level=0;level<4;level++)
    assert.deepEqual(bot.choose({...a,level},random(71)),bot.choose({...b,level},random(71)));
  assert.deepEqual(R.view(g),a);
});
test('庄家会用 K 让对手超载，阻止下一手失利',()=>{
  const board=table([[10,9],[6],[7]],[[10,9,7],[10,8,7],[10,8]]);
  const hand=[id(13),id(7),id(3)],opponent=[id(6),id(8)];
  const choices=R.legal(board,hand,0,false);
  const m=bot.choose({step:25,p:0,level:3,board,hand,choices,
    reserve:[],otherSize:2,otherDraw:0,unseen:opponent},random(810));
  assert.equal(m.id,id(13));
  assert.equal(m.t,1);
  const after=R.apply(board,m);
  assert.notEqual(R.standings(after).winner,1);
  for(const reply of R.legal(after,opponent,1,false))
    assert.notEqual(R.standings(R.apply(after,reply)).winner,1);
});
test('对方已耗尽时，庄家会用仅剩的手牌抢下未决路线',()=>{
  const board=table([[10,9,7],[7,9],[8]],[[10,9,6],[],[10,9,5]]);
  const hand=[id(10,1)];
  const move=bot.choose({step:32,p:0,level:3,board,hand,choices:R.legal(board,hand,0,false),
    reserve:[],otherSize:0,otherDraw:0,unseen:[]},random(203));
  assert.equal(move.id,hand[0]);
  assert.equal(move.i,1);
  assert.equal(R.standings(R.apply(board,move)).winner,0);
  const blocked=finalRound(R,0,'long',60);
  const legal=R.moves(blocked);
  const action=bot.choose({...R.view(blocked),level:3},random(36));
  assert.ok(legal.some(m=>R.key(m)===R.key(action)));
});

const mix=spec=>Object.entries(spec).flatMap(([rank,n])=>R.pool.filter(c=>c.r===+rank).slice(0,n).map(c=>c.id));
test('按对手的公开牌组构筑应对方案，全部难度遵守两副牌上限',()=>{
  const decks={
    pace:R.base(),
    rush:mix({6:6,10:8,11:8,13:8}),
    sweep:mix({6:6,7:4,8:4,9:4,10:4,11:4,14:4}),
    control:bot.championDeck(),
    stack:mix({5:8,6:4,7:4,8:4,9:4,10:4,11:2}),
    long:R.pool.map(c=>c.id)
  };
  const rng=random(654567);
  const all=R.pool.map(c=>c.id);
  for(let level=0;level<4;level++){
    for(const [name,d] of Object.entries(decks)){
      const lineup=R.composition(d);
      assert.equal(bot.scout(lineup).type,name);
      assert.equal(R.checkDeck(bot.deck(level,lineup)),'');
    }
    const base=bot.deck(level,R.composition(decks.pace)),rush=bot.deck(level,R.composition(decks.rush));
    assert.ok(R.composition(rush)[52]>R.composition(base)[52]);
    assert.deepEqual(bot.deck(level,R.composition(decks.rush.slice().reverse())),rush);
    for(let i=0;i<120;i++){
      const deck=R.shuffle(all,rng).slice(0,30+Math.floor(rng()*79));
      assert.equal(R.checkDeck(bot.deck(level,R.composition(deck))),'');
    }
  }
  assert.equal(new Set([0,1,2,3].map(i=>R.deckCode(bot.deck(i,R.composition(R.base()))))).size,4);
});
test('只换对手的四张 Q 为小丑，相同桌面与手牌改为分散点数，四档都有效',()=>{
  const board=table([[10],[8]],[[6],[10]]);
  const hand=[42,105,43,38,20,40],choices=R.legalOpen(board,hand,0);
  const unseen=R.pool.filter(c=>![id(6),id(10)].includes(c.id)).map(c=>c.id);
  const main=mix({5:4,6:4,7:3,8:4,9:4,10:4,11:2,13:1});
  for(let level=0;level<4;level++){
    const response=r=>{
      const lineup=R.composition(main.concat(mix({[r]:4})));
      const v={step:4,p:0,level,hand,board,choices,lineup,unseen,otherSize:6};
      return R.pool[bot.choose(v,random(555)).id].r;
    };
    assert.equal(response(12),10);
    assert.equal(response(14),6);
  }
});
test('敌方已公开的拆牌从可能性中扣除，暗弃的牌仍在可能范围内',()=>{
  const cards=mix({6:6,10:8,11:8,13:8}),lineup=R.composition(cards);
  const unseen=R.pool.filter(c=>c.r!==11).map(c=>c.id);
  const plan=bot.inspect({unseen,lineup,otherSize:5,otherDraw:12});
  assert.equal(plan.remove,0);
  assert.equal(plan.left[11],0);
  assert.equal(plan.ids.length,22);
  assert.ok(plan.double>0);
  const exposed=bot.inspect({unseen:unseen.concat(id(11)),lineup,otherSize:5});
  assert.equal(exposed.left[11],1);
  assert.ok(Math.abs(exposed.remove-5/23)<1e-9);
});
test('四档逐级扩大未知手牌的样本量，超时代打另用固定的合法一步',()=>{
  const rng=random(1966);
  let g=R.create(R.base(),1,rng);
  while(g.step<6)g=R.play(g,R.moves(g)[0]);
  const v=R.view(g),original=structuredClone(v);
  const work=[];
  for(let level=0;level<4;level++){
    const report={};
    const m=bot.choose({...v,level},random(34),1,report);
    assert.ok(v.choices.some(x=>R.key(m)===R.key(x)));
    work.push(report);
  }
  for(let i=1;i<work.length;i++){
    assert.ok(work[i].samples>work[i-1].samples);
    assert.ok(work[i].nodes>work[i-1].nodes);
  }
  const auto=bot.automatic(v);
  assert.ok(v.choices.some(x=>R.key(x)===R.key(auto)));
  assert.deepEqual(bot.automatic(v),auto);
  assert.deepEqual(v,original);
});

test('长局保留多种 26 点组合和清牌手段，避免一味地扩大牌组',()=>{
  const long=mix({6:5,7:4,8:6,9:5,10:6,11:8,13:8,14:4});
  const ordinary=mix({1:8,2:8,3:8,4:8,5:8,6:6});
  for(let level=0;level<4;level++){
    const cards=bot.deck(level,R.composition(long));
    const ranks=bot.scout(R.composition(cards)).ranks;
    assert.equal(R.checkDeck(cards),'');
    assert.ok(cards.length>long.length&&cards.length<=long.length+4);
    assert.ok(ranks[14]>=3&&ranks[11]>=6&&ranks[13]>=7);
    assert.ok([6,7,8,9,10].every(r=>ranks[r]>=3));
    assert.ok(bot.deck(level,R.composition(ordinary)).length<cards.length);
    assert.equal(bot.deck(level,R.composition(R.base())).length,30);
  }
});
