import assert from 'node:assert/strict';
import {R} from './support.mjs';
import {handleRoom} from '../server/rooms.mjs';
import {localStore} from '../server/local.mjs';
import {cloudStore} from '../server/storage.mjs';

const keys=['a','b','c'].map(s=>s.repeat(48));
const player=(name='')=>({name,deck:R.base()});
function request(key,body,additional={}){
  return new Request('https://caravan.example/api/room',{method:'POST',headers:{
    'x-caravan-seat':key,'content-type':'application/json',...additional},body:JSON.stringify(body)});
}
async function seatBoth(call,guest){
  const preview=await call(1,'join',guest);
  assert.equal(preview.game,null);
  await call(0,'ready',{revision:preview.revision,ready:true});
  return call(1,'ready',{revision:preview.revision,ready:true});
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
  const start=async()=>{await create();return seatBoth(call,player('红队'))};
  return {call,create,start,advance:ms=>{now+=ms},db};
}
export {keys,player,seatBoth,fixture};
