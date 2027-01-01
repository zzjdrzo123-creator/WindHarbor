import {test} from 'node:test';
import assert from 'node:assert/strict';
import {R,id,move,table,random,scripted,finalRound} from './support.mjs';

test('自组牌组按来源去重，满 30 张，至少能铺三路',()=>{
  const base=R.base();
  assert.equal(base.length,30);
  assert.equal(R.checkDeck(base),'');
  assert.ok(R.checkDeck(base.slice(1)));
  assert.ok(R.checkDeck(base.concat(base[0])));
  assert.equal(R.checkDeck(base.concat(base[0]+54)),'');
  for(const bad of [null,undefined,108,-1,3.5,'3',Infinity,NaN])assert.ok(R.checkDeck([...base,bad]));
  assert.ok(R.checkDeck([0,1,...R.pool.filter(c=>c.r>10).map(c=>c.id)]));
  assert.throws(()=>R.create([]));
});

test('即便只有三张数字牌也能合法起手，铺牌期双方交替且不能弃换或补牌',()=>{
  const deck=[0,1,2,...R.pool.filter(c=>c.r>10).map(c=>c.id)];
  for(const rng of [()=>0,()=>0.999999,random(7)]){
    let g=R.create(deck,1,rng,deck,1);
    assert.deepEqual(R.count(g.hand),[8,8]);
    for(let turn=0;turn<6;turn++){
      assert.equal(R.actor(g),1-turn%2);
      const ms=R.moves(g);
      assert.ok(ms.length);
      assert.ok(ms.every(m=>m.kind==='open'&&R.number(m.id)&&!g.board[m.t][m.i].length));
      g=R.play(g,ms[0]);
    }
    assert.deepEqual(R.count(g.hand),[5,5]);
    assert.deepEqual(R.count(g.draw),[23,23]);
    assert.equal(R.opening(g),false);
    assert.equal(R.actor(g),1);
    assert.ok(R.sane(g));
  }
});

test('正常回合出牌和弃牌均补一张，撤队不补牌且下轮能重建',()=>{
  let g=R.create(R.base(),1,random(15));
  for(let i=0;i<6;i++)g=R.play(g,R.moves(g)[0]);
  const act=(kind,i)=>{g=R.play(g,R.moves(g).find(m=>m.kind===kind&&(i==null||m.i===i&&m.t===R.actor(g))))};
  act('clear',1);
  assert.equal(g.board[0][1].length,0);
  assert.deepEqual(R.count(g.draw),[22,22]);
  act('discard');
  assert.deepEqual(R.count(g.draw),[22,21]);
  act('play',1);
  assert.equal(g.board[0][1].length,1);
  assert.deepEqual(R.count(g.draw),[21,21]);
  assert.deepEqual(R.count(g.hand),[5,5]);
  assert.equal(g.board[0][1][0].d,0);
  assert.equal(R.sane(g),true);
});

test('21 和 26 有效，平手和双方都无效时该路没有赢家',()=>{
  for(const [a,b,w] of [[20,27,-1],[21,27,0],[26,25,0],[26,26,-1],[22,25,1],[0,21,1],[30,30,-1]]){
    const parts=n=>n?[10,8,n-18]:[];
    // Only this test's lanes are synthetic point totals.
    const score=n=>parts(n).map(r=>({r}));
    assert.equal(R.leader([[score(a)],[score(b)]],0),w);
  }
  const board=table([[10,9,7],[10,8,6],[9,8,5]],[[9,7],[10,9,4],[10,9,3]]);
  assert.deepEqual(R.standings(board),{score:[2,0],leaders:[0,0,-1],winner:null});
  const s={board,hand:[[1],[2]],draw:[[],[]],step:18,starter:0,history:[],result:null};
  const end=R.play(s,move(-1,0,2,-1,'clear'));
  assert.deepEqual(end.result,{winner:0,reason:'sold'});
  assert.deepEqual(end.score,[2,1]);
  assert.equal(R.moves(end).length,0);
  assert.throws(()=>R.play(end,move(1)));
});

test('第 208 轮回归牌例在第 11 次正式行动结束，不再让对方打 K',()=>{
  const me=[id(10,1),id(7),id(7,2),id(6),id(5,1),id(11),id(11,1),id(9,2),id(10,2)];
  const them=[id(9),id(9,1),id(9,2),id(7),id(10),id(6,3),id(8,2),id(7,2),id(13)];
  let g=scripted([me,them]);
  const actions=[
    ...[2,1,0].flatMap((i,k)=>[move(me[k],0,i,-1,'open'),move(them[k],1,i,-1,'open')]),
    move(me[3],0,2),move(them[3],1,0),move(me[4],0,2),move(them[4],1,0),
    move(me[5],1,0,2),move(them[5],1,0),move(me[6],1,0,0),move(them[6],1,1),
    move(me[7]),move(them[7],1,1),move(me[8])
  ];
  for(const action of actions){
    assert.equal(R.done(g),false);
    g=R.play(g,action);
  }
  assert.equal(g.step,17);
  assert.deepEqual(g.board.map(side=>side.map(R.sum)),[[26,7,21],[13,24,9]]);
  assert.deepEqual(g.result,{winner:0,reason:'sold'});
  assert.throws(()=>R.play(g,move(them[8],0,0,0)));
  assert.deepEqual(R.restore(JSON.parse(JSON.stringify(R.save(g)))),g);
});

test('数字牌只接己方末尾，可跳点或同花反向，不能同点',()=>{
  let b=table([[8,[6,2],[4,1]]]);
  const can=(r,s=0)=>R.valid(b[0][0],R.pool[id(r,s)]);
  assert.ok(can(1)&&can(3)&&!can(9)&&can(9,1)&&!can(4,1)&&!can(4,3));
  assert.ok(R.legal(b,[id(9,1)],0).every(m=>m.t===0));
  b=R.apply(b,move(id(9,1)));
  assert.equal(b[0][0].at(-1).d,1);
  assert.ok(can(10)&&!can(7)&&can(7,1));
});

test('K 叠乘只改变分值，三张附牌封顶，J 可移除未挂满的中间牌和附牌',()=>{
  let b=table([[7,4,2]],[[10]]);
  const prior=JSON.stringify(b);
  let c=R.apply(b,move(id(13),0,0,1));
  assert.equal(JSON.stringify(b),prior);
  assert.equal(R.value(c[0][0][1]),8);
  c=R.apply(c,move(id(13,1),0,0,1));
  assert.equal(R.value(c[0][0][1]),16);
  const removed=R.apply(c,move(id(11),0,0,1));
  assert.deepEqual(removed[0][0].map(n=>n.r),[7,2]);
  c=R.apply(c,move(id(13,2),0,0,1));
  assert.equal(R.value(c[0][0][1]),32);
  for(const p of [0,1])for(const r of [11,12,13,14]){
    const legal=R.legal(c,[id(r)],p);
    assert.ok(!legal.some(m=>m.t===0&&m.i===0&&m.k===1));
    assert.ok(legal.some(m=>m.t===0&&m.i===0&&m.k===0));
    assert.ok(legal.some(m=>m.t===1&&m.i===0&&m.k===0));
  }
  c=R.apply(c,move(id(13),0,0,2));
  assert.ok(R.valid(c[0][0],R.pool[id(1,3)]));
  assert.ok(!R.valid(c[0][0],R.pool[id(3,3)]));
});

test('Q 反向、改花色、叠加，非尾部的 Q 只在露出时生效',()=>{
  let b=table([[9,7,5]]);
  const tail=()=>b[0][0].at(-1);
  b=R.apply(b,move(id(12,1),0,0,1));
  assert.equal(tail().d,-1);
  b=R.apply(b,move(id(11),0,0,2));
  assert.equal(tail().d,1);
  assert.equal(tail().s,1);
  assert.ok(R.valid(b[0][0],R.pool[id(3,1)]));
  assert.ok(!R.valid(b[0][0],R.pool[id(3,0)]));
  b=R.apply(b,move(id(12,3),0,0,1));
  assert.equal(tail().d,-1);
  assert.equal(tail().s,3);
  assert.equal(tail().q,2);
  assert.equal(R.sum(b[0][0]),16);
});

test('J 和小丑清除中间牌后重算方向，末两张被动同点沿用方向',()=>{
  for(const [nums,dir] of [[[2,6,4],1],[[6,7,6],-1]]){
    let b=R.apply(table([nums]),move(id(11),0,0,1));
    assert.equal(b[0][0].at(-1).d,dir);
    b=R.apply(b,move(id(11,1),0,0,0));
    assert.equal(b[0][0][0].d,0);
  }
});

test('小丑清双方同点牌，保留唯一目标位置和附牌，忽略牌组 ID 重合、加倍与三张保护',()=>{
  let b=table([[7,5],[[7,1]],[8]],[[7,6],[[7,3]],[10,4]]);
  for(let s=0;s<3;s++)b=R.apply(b,move(id(13,s),1,0,0));
  b=R.apply(b,move(id(13,3),0,0,0));
  const old=JSON.stringify(b);
  const c=R.apply(b,move(52,0,0,0));
  assert.equal(JSON.stringify(b),old);
  assert.deepEqual(c.map(side=>side.map(R.sum)),[[19,0,8],[6,0,14]]);
  assert.equal(c[0][0][0].faces.length,2);
  assert.equal(c[1][0][0].d,0);
  assert.equal(R.sum(R.apply(c,move(id(7,2),1,1))[1][1]),7);
});

test('小丑压 A 按牌面花色清除，保留其他花色底牌上的同花附牌',()=>{
  let b=table([[1,[3,1]],[7],[8]],[[1,6],[[10,3]],[[1,2],4]]);
  b=R.apply(b,move(id(12,1),0,1,0));
  b=R.apply(b,move(id(12),1,1,0));
  b=R.apply(b,move(52,0,0,0));
  assert.deepEqual(b.map(side=>side.map(R.sum)),[[4,0,0],[0,10,1]]);
  assert.equal(b[1][1][0].q,1);
  assert.equal(b[0][0][0].faces.length,1);
  assert.equal(R.apply(b,move(53,0,0,0))[0][0][0].faces.length,2);
});

test('双方各 30 张，末手重现 26/16/26 对 25/0/24，换先手不改胜负',()=>{
  for(const starter of [0,1]){
    const g=finalRound(R,starter);
    assert.deepEqual(g.board.map(row=>row.map(R.sum)),[[26,16,26],[25,0,24]]);
    assert.equal(g.step,60);
    assert.deepEqual(R.count(g.hand),[0,0]);
    assert.deepEqual(g.score,[2,0]);
    assert.deepEqual(g.result,{winner:0,reason:'exhausted'});
    assert.equal(R.project(g,1).result.winner,1);
    assert.ok(R.sane(g));
    assert.equal(finalRound(R,starter,'one').result.winner,0);
    for(const variant of ['none','tie']){
      const tie=finalRound(R,starter,variant);
      assert.deepEqual(tie.result,{winner:null,reason:'exhausted'});
      assert.equal(R.done(tie),true);
      assert.equal(R.project(tie,1).result.winner,null);
      assert.deepEqual(R.moves(tie),[]);
    }
  }
});

test('轮到无牌一方自动跳过，连打、存档、再读和投影均使用同一行动席位',()=>{
  let g=finalRound(R,0,'long');
  for(let n=0;n<2;n++){
    assert.equal(g.result,null);
    assert.equal(g.last.skipped,'empty');
    assert.equal(g.step,60+n);
    assert.equal(R.actor(g),1);
    assert.equal(R.actor(R.project(g,1)),0);
    assert.equal(R.actor(R.project(g,0)),1);
    assert.equal(R.project(g,0).last.skipped,'empty');
    assert.deepEqual(R.restore(R.save(g)),g);
    const m=R.moves(g).find(m=>m.kind==='play');
    assert.ok(m);
    g=R.play(g,m);
  }
  assert.equal(g.history.length,62);
  assert.deepEqual(g.result,{winner:0,reason:'exhausted'});
  assert.ok(R.sane(g));
});

test('数字牌、J、Q、K 和小丑均可弃牌补一张，铺首牌时和空库时都不能弃',()=>{
  const hand=[id(2),id(11),id(12),id(13),id(14)],board=table();
  assert.deepEqual(R.legal(board,hand,0,true).filter(m=>m.kind==='discard').map(m=>m.id),hand);
  assert.equal(R.legal(board,hand,0,false).some(m=>m.kind==='discard'),false);
  assert.equal(R.legalOpen(board,hand,0).some(m=>m.kind==='discard'),false);
});

test('空库不能弃换，先判三路售出，双方都不能动才收局',()=>{
  const g={hand:[[4],[8]],draw:[[],[]],step:20,starter:0,history:[],result:null,board:table([[10]],[[8]])};
  assert.equal(R.moves(g).some(m=>m.kind==='discard'),false);
  const middle=R.play(g,move(4));
  assert.equal(middle.result,null);
  const end=R.play(middle,move(8,1));
  assert.deepEqual(end.result,{winner:null,reason:'exhausted'});
  const win=R.play({...g,hand:[[id(6)],[]],board:table([[8,7],[10,9,6]],[[10],[9],[10,9,3]])},move(id(6)));
  assert.deepEqual(win.result,{winner:0,reason:'sold'});
  const stuck=R.play({...g,hand:[[id(11)],[id(11)]],board:table([[2]])},move(id(11),0,0,0));
  assert.deepEqual(stuck.result,{winner:null,reason:'exhausted'});
});

test('剩 J 没有目标自动跳过，数字牌重新上桌后立即恢复，能弃换或撤队不跳',()=>{
  const g={deckSizes:[30,30],hand:[[id(11),id(8)],[id(11)]],draw:[[],[]],step:20,starter:0,history:[],result:null,board:table([[2]])};
  const take=move(id(11),0,0,0);
  const skip=R.play(g,take);
  assert.equal(skip.last.skipped,'stuck');assert.equal(R.actor(skip),0);
  assert.equal(skip.hand[1].length,1);
  const resume=R.play(skip,move(id(8)));
  assert.equal(resume.last.skipped,undefined);
  assert.equal(R.actor(resume),1);
  assert.equal(R.actor(R.project(resume,1)),0);
  const answer=R.play(resume,move(id(11),0,0,0));
  assert.equal(answer.result.reason,'exhausted');
  const draw=R.play({...g,draw:[[],[id(3)]]},take);
  assert.equal(R.actor(draw),1);assert.deepEqual(R.moves(draw).map(m=>m.kind),['discard']);
  const clear=R.play({...g,hand:[g.hand[0],[id(8,1)]],board:table([[2]],[[8]])},take);
  assert.equal(R.actor(clear),1);assert.ok(R.moves(clear).some(m=>m.kind==='clear'));
  const blocked=table([],[[8],[8],[8]]);
  assert.deepEqual(R.legal(blocked,[id(8,3)],1,false).map(m=>m.kind),['clear','clear','clear']);
  assert.deepEqual(R.legal(blocked,[],1,false),[]);
});

test('存档通过合法牌序回放，拒绝旧版本、伪造行动、重复牌和越权选择',()=>{
  const g=R.create(),m=R.moves(g)[0];
  assert.throws(()=>R.play(g,{...m,t:1}));
  assert.throws(()=>R.play(g,{...m,id:String(m.id)}));
  const h=R.play(g,{...m,p:1,kind:'open',detail:'fake',secret:'fake'});
  assert.equal(h.last.p,0);
  assert.ok(!h.last.detail.includes('fake')&&!('secret' in h.last));
  assert.ok(R.sane(h));
  assert.ok(!R.sane({...h,score:[3,0]}));
  assert.equal(R.restore({version:2,history:[]}),null);
  const s=structuredClone(R.save(h));
  s.history[0].id=g.draw[0][0];
  assert.equal(R.restore(s),null);
  s.history=[];
  s.decks[0][0]=s.decks[0][1];
  assert.equal(R.restore(s),null);
});

test('投影隐藏弃牌、对方手牌与抽牌顺序，两边的行动坐标可互换',()=>{
  let g=R.create(R.base(),1,random(6),R.base(),1);
  for(let i=0;i<6;i++)g=R.play(g,R.moves(g)[0]);
  const d=R.moves(g).find(m=>m.kind==='discard');
  g=R.play(g,d);
  for(const p of [0,1]){
    const view=R.project(g,p);
    assert.ok(!('decks' in view));
    assert.ok(view.hand[1].every(id=>id===null)&&view.draw.flat().every(id=>id===null));
    assert.equal(view.last.id,p===1?d.id:null);
    assert.ok(!view.last.detail.includes(R.name(R.pool[d.id])));
    assert.deepEqual(view.hand[0],g.hand[p]);
    assert.equal(view.starter,1-p);
  }
  assert.deepEqual(R.moves(R.project(g,0)),R.moves(g));
  const next=R.play(g,R.moves(g)[0]);
  const mirrored=R.moves(R.project(next,1)).map(m=>R.key({...m,t:m.t^1})).sort();
  assert.deepEqual(mirrored,R.moves(next).map(R.key).sort());
  const q=structuredClone(g);
  q.draw[0].reverse();
  q.hand[1].reverse();
  q.decks[1].reverse();
  assert.deepEqual(R.view(g),R.view(q));
  assert.deepEqual(R.project(g,0),R.project(q,0));
});

test('开局清单合并同点同花色，区分花色，隐藏牌副和顺序，不再下发余牌明细',()=>{
  const full=R.pool.map(c=>c.id);
  const g=R.fromOrders([full,R.base()]);
  assert.deepEqual(R.composition(full),[...Array(52).fill(2),4]);
  assert.deepEqual(R.composition([...full].reverse()),R.composition(full));
  assert.deepEqual(R.composition([0,54,1,52,53,106]).slice(0,4),[2,1,0,0]);
  assert.deepEqual(R.composition([52,53,106,107]).at(-1),4);
  for(const t of [0,1]){
    const view=R.project(g,t);
    assert.ok(!('stockCounts' in view));
    const other=structuredClone(g);
    other.draw[t].reverse();
    other.draw[1-t]=other.draw[1-t].map(id=>(id+6)%108);
    assert.deepEqual(R.project(other,t),view);
  }
  let next=g;
  for(let i=0;i<6;i++)next=R.play(next,R.moves(next)[0]);
  const discard=R.moves(next).find(m=>m.kind==='discard');
  const after=R.play(next,discard);
  for(const t of [0,1]){
    assert.deepEqual(R.composition(after.decks[t]),R.composition(g.decks[t]));
    assert.ok(!('stockCounts' in R.project(after,t)));
  }
});

test('牌组码跨设备保留每一副的选择，拒绝误输、残缺或无法开局的牌组',()=>{
  const full=R.pool.map(c=>c.id);
  const custom=[...R.base().slice(3),53,54,107];
  for(const deck of [R.base(),full,custom,full.slice(54),full.filter(id=>id%2)]){
    const code=R.deckCode([...deck].reverse());
    assert.deepEqual(R.readDeckCode(code.replace('CV1-', 'WH1-')),deck.slice().sort((a,b)=>a-b));
    assert.match(code,/^CV1-([0-9A-F]{9}-){3}[0-9A-F]{2}$/);
    assert.deepEqual(R.readDeckCode(code),deck);
    assert.deepEqual(R.readDeckCode('  '+code.toLowerCase().replaceAll('-',' ')+'\n'),deck);
    assert.equal(R.readDeckCode(code.slice(1)),null);
    assert.equal(R.readDeckCode(code.slice(0,4)+(code[4]==='F'?'0':'F')+code.slice(5)),null);
  }
  assert.equal(R.deckCode([1,2]),'');
  for(const bad of [undefined,42,'','CV1-'+'0'.repeat(29),'WH2'+R.deckCode(full).slice(3),'https://example.org/#room=ABCDE-ABCDE'])
    assert.equal(R.readDeckCode(bad),null);
});
