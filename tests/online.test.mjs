import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {R} from './support.mjs';
import {handleRoom} from '../server/rooms.mjs';
import {localStore} from '../server/local.mjs';

const source=readFileSync(new URL('../online.js',import.meta.url),'utf8');
const own={deck:R.base(),name:'甲'};
const peer={deck:R.base(),name:'乙'};

// Drive the actual browser client against the same room handler used in
// production. Advance sync manually so failures on either side are repeatable.
function table(t){
  const {db,store}=localStore();
  t.after(()=>db.close());
  const count=()=>db.prepare('SELECT count(*) AS total FROM rooms').get().total;
  function browser(storage=new Map(),clock=null){
    let drop='',timer=0;
    const location=new URL('https://game.test/?example=1');
    const listeners={},messages=[];
    const exports=runInNewContext(source+'\nmakeRoomClient',{
      AbortController,crypto,URL,location,
      ...(clock?{performance:{now:()=>clock.tick},Date:{now:()=>clock.local}}:{}),
      localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
      history:{replaceState:(_a,_b,u)=>{location.href=u.href}},
      window:{addEventListener:(key,handler)=>{listeners[key]=handler}},
      document:{addEventListener:(key,handler)=>{listeners[key]=handler},hidden:false},
      setTimeout:()=>++timer,clearTimeout:()=>{},
      fetch:async(path,init)=>{
        const lost=drop;drop='';
        if(lost==='request')throw new Error('offline');
        const response=await handleRoom(new Request(new URL(path,location),init),R,store,'local',clock?.server);
        if(lost==='response')throw new Error('offline');
        return response;
      }
    });
    const client=exports({notice:m=>messages.push(m),ended:m=>messages.push(m),changed:()=>{},status:()=>{}});
    return {client,storage,lose:phase=>{drop=phase},online:()=>listeners.online(),messages};
  }
  return {browser,count};
}

async function confirmSeats(a,b){
  await a.client.sync();
  assert.equal(a.client.current.game,null);
  assert.equal(b.client.current.game,null);
  assert.equal(a.client.remaining(),null);
  await a.client.send('ready',{ready:true});
  await b.client.send('ready',{ready:true});
  await a.client.sync();
  assert.equal(a.client.current.number,1);
  assert.equal(b.client.current.number,1);
}

test('建房响应丢失后重试只创建一个房间，邀请链接无凭据且兼容手输',async t=>{
  const {count,browser}=table(t);
  const a=browser();
  a.lose('response');
  await assert.rejects(a.client.enter('create',own),e=>e.status===0);
  assert.equal(count(),1);
  await a.client.enter('create',own);
  assert.equal(count(),1);
  const code=a.client.current.code,link=a.client.inviteUrl(code);
  assert.equal(link,'https://game.test/#room='+a.client.format(code));
  assert.equal(a.client.parseCode(link),code);
  assert.equal(a.client.parseCode(a.client.format(code).toLowerCase().replace('-',' ')),code);
  assert.equal(a.client.parseCode('bad input'),'');
  assert.equal(a.client.getSeats().length,1);
  await a.client.send('close');
  assert.equal(a.client.getSeats().length,0);
  assert.equal(count(),0);
});

test('加入请求未送达或回包丢失，原浏览器都能取回正确的席位',async t=>{
  const {browser}=table(t);
  for(const phase of ['request','response']){
    const a=browser(),b=browser();
    await a.client.enter('create',own);
    const code=a.client.current.code;
    b.lose(phase);
    await assert.rejects(b.client.enter('join',{code,...peer}),e=>e.status===0);
    if(phase==='request')await b.client.enter('join',{code,...peer});
    else await b.client.enter('state',{code});
    assert.equal(b.client.current.seat,1);
    await confirmSeats(a,b);
    assert.equal(b.client.current.game.step,0);
    const refresh=browser(b.storage);
    await refresh.client.enter('state',{code});
    assert.equal(refresh.client.current.seat,1);
    assert.deepEqual(refresh.client.current.game.hand,b.client.current.game.hand);
    const third=browser();
    await assert.rejects(third.client.enter('join',{code,...peer}),e=>e.status===409);
    assert.equal(third.client.getSeats().length,0);
  }
});

test('服务端已落牌但客户端掉线，自动接回同一步且不重复提交',async t=>{
  const {browser}=table(t);
  const a=browser(),b=browser();
  await a.client.enter('create',own);
  const code=a.client.current.code;
  await b.client.enter('join',{code,...peer});
  await confirmSeats(a,b);
  const pair=[a,b],p=a.client.current.game.starter,actor=pair[p],other=pair[1-p];
  const move=R.moves(actor.client.current.game)[0];
  actor.lose('response');
  await Promise.all([actor.client.send('play',{move}),actor.client.send('play',{move})]);
  assert.equal(actor.client.offline,true);
  assert.equal(actor.client.current.game.step,0);
  await other.client.sync();
  assert.equal(other.client.current.game.step,1);
  await actor.online();
  assert.equal(actor.client.offline,false);
  assert.equal(actor.client.current.game.step,1);
  assert.equal(actor.client.current.game.board[0][move.i][0].id,move.id);
  assert.equal(actor.client.current.revision,other.client.current.revision);
  assert.equal(actor.client.current.game.history.length,1);
  actor.lose('request');
  await actor.client.sync();
  assert.equal(actor.client.offline,true);
  await actor.client.sync();
  assert.equal(actor.client.offline,false);
  assert.equal(actor.client.current.game.step,1);
});

test('双方时钟相差数小时，改本地时间或刷新仍按同一个截止时刻走',async t=>{
  const {browser}=table(t);
  const clock={tick:0,server:Date.now(),local:Date.now()+9*3600000};
  const a=browser(new Map(),clock),b=browser(new Map(),clock);
  await a.client.enter('create',{...own,turnSeconds:30});
  assert.equal(a.client.remaining(),null);
  const code=a.client.current.code;
  await b.client.enter('join',{...peer,code});
  await confirmSeats(a,b);
  assert.equal(a.client.current.turnSeconds,30);
  assert.equal(b.client.current.deadline,a.client.current.deadline);
  assert.equal(a.client.remaining(),30000);
  clock.tick+=20000;clock.server+=20000;clock.local-=16*3600000;
  assert.equal(a.client.remaining(),10000);
  const reload=browser(a.storage,clock);
  await reload.client.enter('state',{code});
  assert.equal(reload.client.remaining(),10000);
  clock.tick+=10500;clock.server+=10500;
  assert.equal(b.client.remaining(),0);
  await b.client.sync();await reload.client.sync();
  for(const client of [reload.client,b.client]){
    assert.equal(client.current.game.step,0);
    assert.equal(client.remaining(),29500);
    assert.equal(client.current.extensions[client.current.game.starter],1);
  }
  clock.tick+=59500;clock.server+=59500;
  await b.client.sync();await reload.client.sync();
  for(const client of [reload.client,b.client]){
    assert.equal(client.current.game.step,1);
    assert.equal(client.current.game.last.automatic,true);
    assert.equal(client.remaining(),30000);
  }
});

test('不限时局重连后没有截止时刻或自动行动',async t=>{
  const {browser}=table(t);
  const a=browser(),b=browser();
  await a.client.enter('create',{...own,turnSeconds:0});
  const code=a.client.current.code;
  await b.client.enter('join',{...peer,code});
  await confirmSeats(a,b);
  const reload=browser(a.storage);
  await reload.client.enter('state',{code});
  assert.equal(reload.client.current.turnSeconds,0);
  assert.equal(reload.client.current.game.step,0);
  assert.equal(reload.client.remaining(),null);
  assert.equal(b.client.remaining(),null);
});
