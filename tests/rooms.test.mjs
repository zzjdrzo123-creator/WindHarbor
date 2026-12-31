import {test} from 'node:test';
import assert from 'node:assert/strict';
import {R,random} from './support.mjs';
import {handleRoom} from '../server/rooms.mjs';
import {localStore,localServer} from '../server/local.mjs';
import {cloudStore} from '../server/storage.mjs';
import {staticResponse} from '../server/static.mjs';
import {once} from 'node:events';
import {request as httpRequest} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const keys=['a','b','c'].map(s=>s.repeat(48));
const player=(name='')=>({name,deck:R.base()});
function request(key,body,additional={}){
  return new Request('https://windharbor.example/api/room',{method:'POST',headers:{
    'x-harbor-seat':key,'content-type':'application/json',...additional},body:JSON.stringify(body)});
}
function fixture(t,d1=false){
  const {db,store}=localStore();
  t.after(()=>db.close());
  // Exercise the same D1 signature the Worker uses, backed by real SQLite.
  const adapter=d1?cloudStore({prepare:q=>({bind:(...params)=>({
    first:async()=>db.prepare(q).get(...params),
    run:async()=>({meta:db.prepare(q).run(...params)})
  })})}):store;
  let code,now=Date.now();
  async function call(p,action,data={},status=200,additional={}){
    const res=await handleRoom(request(keys[p]||'bad',{action,code,...data},additional),R,adapter,'unit-test',now);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const value=await res.json();
    if(status!==null)assert.equal(res.status,status,action+' '+JSON.stringify(value.error));
    if(value.code)code=value.code;
    return {...value,status:res.status};
  }
  const create=()=>call(0,'create',player('蓝队'));
  const start=async()=>{await create();return call(1,'join',player('红队'))};
  return {call,create,start,advance:ms=>{now+=ms},db};
}
test('创建、加入、续连且响应不带密钥、对手手牌、牌库或私人牌组',async t=>{
  const {call,create,db}=fixture(t,true);
  const a=await create();
  assert.equal(a.game,null);
  assert.equal(a.code.length,10);
  assert.equal((await create()).code,a.code);
  await call(2,'state',{},403);
  await call(4,'state',{},401);
  await call(1,'join',{name:'test',deck:[2]},400);
  const b=await call(1,'join',player('<红队>'));
  assert.deepEqual(b.names,['红队','蓝队']);
  assert.equal(b.number,1);
  assert.equal(b.seat,1);
  assert.equal((await call(1,'join',player())).revision,b.revision);
  await call(2,'join',player(),409);
  await call(2,'state',{},403);
  const c=await call(0,'state');
  assert.equal(c.game.starter,1-b.game.starter);
  for(const data of [b,c]){
    const raw=JSON.stringify(data);
    for(const k of keys)assert.equal(raw.includes(k),false);
    assert.ok(!/"(decks|hash|host|guest|players|payload|unseen|reserve)"/.test(raw));
    assert.equal(data.game.hand[0].length,8);
    assert.deepEqual(data.game.stockCounts,R.stockCounts(R.base().filter(id=>!data.game.hand[0].includes(id))));
    assert.ok(data.game.hand[0].every(Number.isInteger));
    assert.ok(data.game.hand[1].every(i=>i===null)&&data.game.draw.flat().every(i=>i===null));
  }
  const stored=JSON.stringify(db.prepare('SELECT * FROM rooms').get());
  assert.ok(keys.every(k=>!stored.includes(k)));
  const same=await call(1,'state',{revision:b.revision});
  assert.equal(same.unchanged,true);
  assert.ok(!('game' in same));
});
test('同时抢第二个席位，只有一个请求可写入',async t=>{
  const {call,create}=fixture(t);
  await create();
  const race=await Promise.all([1,2].map(p=>call(p,'join',player('客'+p),null)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const winner=1+race.findIndex(r=>r.status===200);
  assert.equal((await call(0,'state')).names[1],'客'+winner);
  await call(3-winner,'state',{},403);
});
test('服务端按席位检查次序与手牌，拒绝篡改落点、过期版本和重复提交',async t=>{
  const {start,call}=fixture(t);
  const room=await start();
  const p=room.game.starter^1;
  const {game,revision}=await call(p,'state');
  const move=R.moves(game)[0];
  await call(1-p,'play',{move,revision},409);
  await call(p,'play',{move:{...move,t:1},revision},422);
  await call(p,'play',{move:{...move,id:1500},revision},422);
  await call(p,'play',{move:{...move,id:String(move.id)},revision},422);
  await call(p,'play',{move:{...move,t:'0'},revision},400);
  await call(p,'play',{move,revision:0},409);
  await call(p,'rematch',{ready:true,revision},409);
  await call(0,'close',{revision},409);
  const race=await Promise.all([0,1].map(()=>call(p,'play',{move,revision},null)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const next=await call(1-p,'state');
  assert.equal(next.game.step,1);
  assert.equal(next.game.last.t,1);
  assert.equal(next.game.last.p,1);
  assert.equal(next.game.board[1][move.i][0].id,move.id);
  assert.equal(next.revision,revision+1);
});
test('双端贯穿常规胜负，留在房间互邀再战，交换先手，认输与关闭房间',async t=>{
  const {start,call}=fixture(t,true);
  const initial=await start();
  const starter=initial.game.starter^1;
  let p=starter,s=await call(starter,'state'),step=0;
  const rng=random(72);
  while(!s.game.result){
    assert.equal(R.actor(s.game),0);
    const legal=R.moves(s.game);
    const discard=legal.find(m=>m.kind==='discard');
    const m=step===6?discard:legal[Math.floor(legal.length*rng())];
    const next=await call(p,'play',{revision:s.revision,move:m});
    p=1-p;step++;
    const other=await call(p,'state');
    assert.deepEqual(other.game.board,[next.game.board[1],next.game.board[0]]);
    assert.deepEqual(other.game.score,[next.game.score[1],next.game.score[0]]);
    assert.equal(other.game.step,step);
    if(m.kind==='discard'){
      assert.equal(other.game.last.id,null);
      assert.equal(next.game.last.id,m.id);
      assert.equal(other.game.history.at(-1).id,null);
    }
    s=other;
    assert.ok(step<=120);
  }
  assert.equal(s.wins[s.game.result.winner],1);
  await call(p,'play',{revision:s.revision,move:{}},409);
  const offer=await call(p,'rematch',{revision:s.revision,ready:true});
  assert.deepEqual(offer.requests,[true,false]);
  const accept=await call(1-p,'rematch',{revision:offer.revision,ready:true});
  assert.equal(accept.number,2);
  assert.equal(accept.game.step,0);
  assert.equal(accept.game.starter^(1-p),1-starter);
  assert.deepEqual(accept.requests,[false,false]);
  const end=await call(1-p,'resign',{revision:accept.revision});
  assert.equal(end.game.result.reason,'resign');
  assert.equal(end.game.result.winner,1);
  assert.equal(end.wins[0]+end.wins[1],2);
  await call(1,'close',{revision:end.revision},409);
  assert.equal((await call(0,'close',{revision:end.revision})).closed,true);
  await call(1,'state',{},404);
});
test('掉线提示和续连不改变牌局版本，过期房间不能续连',async t=>{
  const {start,call,advance}=fixture(t);
  const r=await start();
  advance(40000);
  assert.equal((await call(0,'state',{revision:r.revision})).peerOnline,false);
  const back=await call(1,'state');
  assert.equal(back.peerOnline,true);
  assert.deepEqual(back.game,r.game);
  assert.equal((await call(0,'state')).peerOnline,true);
  advance(24*3600000);
  await call(0,'state',{},404);
  await call(1,'state',{},404);
});
test('限制跨站请求、超大内容、无效房间码与频繁创建',async t=>{
  const {call,advance}=fixture(t);
  await call(0,'create',player(),403,{'sec-fetch-site':'cross-site'});
  await call(0,'create',player(),415,{'content-type':'text/plain'});
  await call(0,'create',player('x'.repeat(5000)),413);
  await call(0,'state',{code:'0000'},400);
  for(let i=0;i<18;i++)await call(0,'create',player());
  await call(0,'create',player(),429);
  advance(61000);
  await call(0,'create',player());
});
test('本地 HTTP 只提供白名单文件，重启后原座位可继续',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'wind-test-')),file=join(dir,'rooms.sqlite');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  async function boot(){
    const app=localServer(file);
    app.listen(0,'127.0.0.1');await once(app,'listening');
    // The OS can allocate a random port (e.g. 10080) blocked by fetch.
    // Consume each response and use a new connection after the restart.
    const visit=(path,body)=>new Promise((resolve,reject)=>{
      const req=httpRequest({host:'127.0.0.1',port:app.address().port,path,agent:false,
        method:body?'POST':'GET',headers:body?{'content-type':'application/json','x-harbor-seat':keys[0]}:{}},
        async res=>{
          try{
            const pieces=[];
            for await(const chunk of res)pieces.push(chunk);
            resolve({status:res.statusCode,body:Buffer.concat(pieces).toString('utf8')});
          }catch(e){reject(e)}
        });
      req.on('error',reject);
      req.end(body&&JSON.stringify(body));
    });
    return {visit,post:async body=>{
        const res=await visit('/api/room',body);
        assert.equal(res.status,200);
        return JSON.parse(res.body);
      },
      close:()=>new Promise(resolve=>app.close(resolve))};
  }
  const first=await boot();
  let room;
  try{
    assert.equal((await first.visit('/')).status,200);
    for(const p of ['/.data/rooms.sqlite','/.git/config','/server/rooms.mjs','/package.json','/toString'])
      assert.equal((await first.visit(p)).status,404);
    room=await first.post({action:'create',...player()});
    assert.ok(room.code);
  }finally{await first.close()}
  const second=await boot();
  try{assert.equal((await second.post({action:'state',code:room.code})).code,room.code)}
  finally{await second.close()}
});

test('房主选择时限，等待入座不扣时，访客无法修改设置，不限时永不代打',async t=>{
  for(const limit of [0,30,60,90]){
    const {call,advance}=fixture(t,true);
    const waiting=await call(0,'create',{...player(),turnSeconds:limit});
    assert.equal(waiting.turnSeconds,limit);
    assert.equal(waiting.deadline,null);
    advance(180000);
    const opened=await call(1,'join',{...player(),turnSeconds:limit?0:30});
    assert.equal(opened.turnSeconds,limit);
    assert.equal(opened.deadline,limit?opened.serverNow+limit*1000:null);
    advance(limit?limit*1000-1:4*3600*1000);
    const current=await call(0,'state',{revision:opened.revision});
    assert.equal(current.unchanged,true);
    const reload=await call(1,'state');
    assert.equal(reload.deadline,opened.deadline);
    assert.equal(reload.game.step,0);
  }
  const {call}=fixture(t);
  for(const turnSeconds of [-1,null,'60',1,30.1,60000])
    await call(0,'create',{...player(),turnSeconds},400);
});

test('到点两个席位同时同步或迟到落牌，只代打一步并重置下一位的时钟',async t=>{
  const {call,start,advance}=fixture(t,true);
  const join=await start(),starter=join.game.starter^1;
  const first=await call(starter,'state');
  assert.equal(first.turnSeconds,60);
  const move=R.moves(first.game)[0],revision=first.revision;
  advance(180000);
  await call(2,'state',{revision},403);
  const race=await Promise.all([
    call(0,'state',{revision}),call(1,'state',{revision}),
    call(starter,'play',{move,revision},null)
  ]);
  for(const resp of race.slice(0,2)){
    assert.equal(resp.game.step,1);
    assert.equal(resp.game.history[0].automatic,true);
    assert.equal(resp.game.last.automatic,true);
    assert.equal(resp.revision,revision+1);
    assert.equal(resp.deadline,resp.serverNow+60000);
  }
  assert.ok([200,409].includes(race[2].status));
  const after=await call(1-starter,'state');
  assert.equal(after.game.step,1);
  advance(3200);
  const next=await call(1-starter,'play',{move:R.moves(after.game)[0],revision:after.revision});
  assert.equal(next.game.step,2);
  assert.equal(next.game.last.automatic,false);
  assert.equal(next.deadline,after.deadline+3200);
  assert.equal(next.game.result,null);
});

test('长离线只补一步，连续超时不判负，自动对局按规则结束，再战恢复时钟',async t=>{
  const {call,advance}=fixture(t);
  await call(0,'create',{...player(),turnSeconds:30});
  let room=await call(1,'join',player());
  for(let n=1;n<=120;n++){
    advance(n===1?1_800_000:n===2?90000:30000);
    room=await call(n%2,'state',{revision:room.revision});
    assert.equal(room.game.step,n);
    assert.ok(room.game.history.every(a=>a.automatic));
    if(n<=6)assert.equal(room.game.last.kind,'open');
    if(room.game.result)break;
    assert.equal(room.deadline,room.serverNow+30000);
  }
  assert.ok(['sold','empty','stuck'].includes(room.game.result.reason));
  assert.equal(room.deadline,null);
  assert.equal(room.wins[0]+room.wins[1],1);
  advance(90000);
  const offer=await call(0,'rematch',{revision:room.revision,ready:true});
  assert.equal(offer.deadline,null);
  const rematch=await call(1,'rematch',{revision:offer.revision,ready:true});
  assert.equal(rematch.game.step,0);
  assert.equal(rematch.deadline,rematch.serverNow+30000);
  assert.equal(rematch.turnSeconds,30);
  assert.deepEqual(rematch.extensions,[2,2]);
  const end=await call(0,'resign',{revision:rematch.revision});
  assert.equal(end.deadline,null);
});

test('既有无计时字段的房间在部署后照常继续',async t=>{
  const {call,start,advance,db}=fixture(t);
  const old=await start();
  db.exec("UPDATE rooms SET payload=json_remove(payload,'$.deadline','$.turnSeconds')");
  advance(600000);
  const state=await call(1,'state');
  assert.equal(state.revision,old.revision);
  assert.equal(state.game.step,0);
  assert.equal(state.turnSeconds,0);
  assert.equal(state.deadline,null);
});

test('音乐支持移动端试读、分段加载、尾段和没有请求体的 HEAD',async()=>{
  const file=new Uint8Array([3,1,4,1,5,9,2,6]);
  const request=(range,method='GET')=>staticResponse(new Request('https://game.test/assets/radio/moments.mp3',
    {method,headers:range?{range}:{}}),()=>file);
  const head=request(null,'HEAD');
  assert.equal(head.status,200);
  assert.equal(head.headers.get('Content-Length'),'8');
  assert.equal(head.headers.get('Content-Type'),'audio/mpeg');
  assert.equal(head.body,null);
  for(const [range,start,end] of [['bytes=0-1',0,1],['bytes=3-',3,7],['bytes=-2',6,7],['bytes=2-9',2,7]]){
    const res=request(range);
    assert.equal(res.status,206);
    assert.equal(res.headers.get('Content-Range'),'bytes '+start+'-'+end+'/8');
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()),file.subarray(start,end+1));
  }
  for(const range of ['bytes=8-','bytes=4-0','bytes=-0'])assert.equal(request(range).status,416);
  assert.equal(request('bytes=a').status,200);
});

test('每人每局两次完整加时，两人同时同步不重复扣除，第三次归零才代打',async t=>{
  const {call,advance}=fixture(t,true);
  await call(0,'create',{...player(),turnSeconds:30});
  const join=await call(1,'join',player()),p=join.game.starter^1;
  const initial=await call(p,'state');
  assert.deepEqual(initial.extensions,[2,2]);
  advance(30200);
  const [first,peer]=await Promise.all([p,1-p].map(x=>call(x,'state',{revision:initial.revision})));
  assert.equal(first.deadline,initial.deadline+30000);
  assert.equal(first.deadline,peer.deadline);
  assert.equal(first.game.step,0);
  assert.equal(first.revision,initial.revision+1);
  assert.deepEqual(first.extensions,[1,2]);
  assert.deepEqual(peer.extensions,[2,1]);
  advance(29800);
  const second=await call(p,'state',{revision:first.revision});
  assert.deepEqual(second.extensions,[0,2]);
  assert.deepEqual(second.game,initial.game);
  assert.equal(second.deadline,initial.deadline+60000);
  advance(29999);
  assert.ok((await call(1-p,'state',{revision:second.revision})).unchanged);
  advance(1);
  const auto=await call(p,'state',{revision:second.revision});
  assert.equal(auto.game.step,1);
  assert.equal(auto.game.last.automatic,true);
  assert.deepEqual(auto.extensions,[0,2]);
  const next=await call(1-p,'state');
  advance(30005);
  const action=await call(1-p,'play',{revision:next.revision,move:R.moves(next.game)[0]});
  assert.equal(action.game.step,2);
  assert.equal(action.game.last.automatic,false);
  assert.deepEqual(action.extensions,[1,0]);
  advance(30000);
  const auto2=await call(1-p,'state');
  assert.equal(auto2.game.step,3);
  assert.equal(auto2.game.last.automatic,true);
  assert.deepEqual(auto2.extensions,[1,0]);
});

test('悔牌只有上一步作者能申请，只能由对方明确同意。拒绝不扣次数、不重置计时',async t=>{
  const {call,start,advance}=fixture(t,true);
  const join=await start(),p=join.game.starter^1;
  const first=await call(p,'state');
  await call(p,'undo-request',{revision:first.revision},409);
  const m=await call(p,'play',{revision:first.revision,move:R.moves(first.game)[0]});
  assert.ok(m.undo.canAsk);
  advance(2100);
  await call(1-p,'undo-request',{revision:m.revision},409);
  const offer=await call(p,'undo-request',{revision:m.revision,accept:true});
  assert.equal(offer.undo.pending,0);
  assert.deepEqual(offer.game,m.game);
  assert.equal(offer.deadline,m.deadline);
  const revision=offer.revision;
  assert.equal((await call(1-p,'state')).undo.pending,1);
  await call(p,'undo-answer',{revision,accept:true},409);
  await call(1-p,'undo-answer',{revision,accept:1},400);
  await call(p,'undo-request',{revision},409);
  advance(4500);
  const no=await call(1-p,'undo-answer',{revision,accept:false});
  assert.equal(no.undo.usedBy,null);
  assert.equal(no.undo.declined,true);
  assert.equal(no.deadline,m.deadline);
  await call(p,'undo-request',{revision:no.revision},409);
  const next=await call(1-p,'play',{revision:no.revision,move:R.moves(no.game)[0]});
  assert.ok(next.undo.canAsk);
  const other=await call(1-p,'undo-request',{revision:next.revision});
  const yes=await call(p,'undo-answer',{revision:other.revision,accept:true});
  assert.deepEqual(yes.game,m.game);
  assert.equal(yes.undo.usedBy,1);
  assert.equal(yes.deadline,yes.serverNow+60000);
  await call(1-p,'undo-answer',{revision:other.revision,accept:true},409);
  const replay=await call(1-p,'state');
  assert.equal(replay.undo.usedBy,0);
  const played=await call(1-p,'play',{revision:replay.revision,move:R.moves(replay.game)[0]});
  await call(1-p,'undo-request',{revision:played.revision},409);
  const reply=await call(p,'state');
  const second=await call(p,'play',{revision:reply.revision,move:R.moves(reply.game)[0]});
  await call(p,'undo-request',{revision:second.revision},409);
  const stop=await call(1-p,'resign',{revision:second.revision});
  await call(p,'undo-request',{revision:stop.revision},409);
  const ready=await call(p,'rematch',{revision:stop.revision,ready:true});
  const again=await call(1-p,'rematch',{revision:ready.revision,ready:true});
  assert.equal(again.undo.usedBy,null);
  assert.deepEqual(again.extensions,[2,2]);
});

test('同意悔牌还原补牌前的手牌和余牌，不退加时，保留较早的自动记录',async t=>{
  const {call,start,advance}=fixture(t);
  const join=await start(),p=join.game.starter^1;
  advance(180000);
  for(let n=1;n<6;n++){
    const side=p^(n%2),st=await call(side,'state');
    assert.equal(st.game.step,n);
    await call(side,'play',{revision:st.revision,move:R.moves(st.game)[0]});
  }
  const original=await call(p,'state');
  assert.deepEqual(original.extensions,[0,2]);
  const move=R.moves(original.game).find(m=>m.kind==='discard');
  const post=await call(p,'play',{revision:original.revision,move});
  assert.equal(post.game.draw[0].length,21);
  assert.notDeepEqual(original.game.stockCounts,post.game.stockCounts);
  const offer=await call(p,'undo-request',{revision:post.revision});
  const answer=await call(1-p,'undo-answer',{revision:offer.revision,accept:true});
  assert.equal(answer.undo.usedBy,1);
  const actual=await call(p,'state');
  assert.deepEqual(actual.game,original.game);
  assert.deepEqual(actual.extensions,[0,2]);
  assert.ok(actual.game.history[0].automatic);
  assert.ok(actual.game.draw.flat().every(x=>x===null));
  await call(p,'play',{revision:original.revision,move},409);
});

test('手动走牌或超时代打均可使申请失效，旧同意不能回滚后续回合',async t=>{
  for(const auto of [true,false]){
    const {call,start,advance}=fixture(t);
    const join=await start(),p=join.game.starter^1;
    const first=await call(p,'state');
    const move=await call(p,'play',{revision:first.revision,move:R.moves(first.game)[0]});
    const peer=await call(1-p,'state');
    const ask=await call(p,'undo-request',{revision:move.revision});
    if(auto)advance(180000);
    const reply=auto?await call(1-p,'state',{revision:ask.revision}):
      await call(1-p,'play',{revision:peer.revision,move:R.moves(peer.game)[0]});
    assert.equal(reply.game.step,2);
    assert.equal(reply.undo.pending,null);
    assert.equal(reply.undo.usedBy,null);
    await call(1-p,'undo-answer',{revision:ask.revision,accept:true},409);
    await call(1-p,'undo-answer',{revision:reply.revision,accept:true},409);
  }
});
