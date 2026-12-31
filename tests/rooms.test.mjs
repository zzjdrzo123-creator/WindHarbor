import {test} from 'node:test';
import assert from 'node:assert/strict';
import {R,random} from './support.mjs';
import {handleRoom} from '../server/rooms.mjs';
import {localStore,localServer} from '../server/local.mjs';
import {cloudStore} from '../server/storage.mjs';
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
