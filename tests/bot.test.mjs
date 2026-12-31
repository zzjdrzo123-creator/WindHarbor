import {test} from 'node:test';
import assert from 'node:assert/strict';
import makeBot from '../ai.js';
import {R,random,id,table} from './support.mjs';
const bot=makeBot(R);
test('电脑能主动撤掉平手的第三路赢下整局',()=>{
  const board=table([[10,9,7],[10,8,6],[9,8,5]],[[9,7],[10,9,4],[10,9,3]]);
  const hand=[id(12)];
  for(let level=0;level<=2;level++){
    const m=bot.choose({step:35,p:0,level,board,hand,choices:R.legal(board,hand,0)});
    assert.equal(m.kind,'clear');
    assert.equal(m.i,2);
  }
});
test('高手和普通难度避免把第三路直接送成负局',()=>{
  const board=table([[8],[6],[7,9]],[[10,9,5],[10,8,7],[9]]);
  const hand=[id(10),id(11)];
  for(const level of [1,2]){
    const m=bot.choose({step:20,p:0,level,board,hand,choices:R.legal(board,hand,0),
      reserve:[0,1],otherSize:3,otherDraw:2,unseen:[0,4,12,30,37,44,41]},random(3));
    assert.notEqual(R.standings(R.apply(board,m)).winner,1);
  }
});
test('三档电脑可从两种先手和极端牌组完成对局，每步均合法，回放一致',()=>{
  const rng=random(819);
  const all=R.pool.map(c=>c.id);
  const sparse=[0,10,34,...all.filter(i=>!R.number(i))];
  const decks=[R.base(),sparse,all.slice(0,40),all];
  for(const level of [0,1,2])for(let j=0;j<decks.length;j++){
    let g=R.create(decks[j],level,rng,decks[(j+1)%decks.length],j%2);
    while(!R.done(g)){
      const ms=R.moves(g),m=bot.choose(R.view(g),rng,.3);
      assert.ok(ms.some(x=>R.key(x)===R.key(m)));
      g=R.play(g,m);
      assert.ok(g.step<=4*R.pool.length);
      if(R.standings(g.board).winner!==null)assert.ok(R.done(g));
    }
    assert.ok(R.sane(g));
    for(const p of [0,1])assert.equal(R.project(g,p).result.winner,g.result.winner^p);
  }
});
