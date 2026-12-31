// Both Node and the hosted Worker use this handler. All state transitions
// run on the server and every response is projected for exactly one seat.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TTL=24*60*60*1000;
const bytesToHex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
async function fingerprint(s){
  const hashed=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
  return bytesToHex(new Uint8Array(hashed));
}
function invite(){
  return Array.from(crypto.getRandomValues(new Uint8Array(10)),n=>alphabet[n%32]).join('');
}
function dice(){
  const words=new Uint32Array(256);
  let offset=words.length;
  return ()=>{
    if(offset===words.length){crypto.getRandomValues(words);offset=0}
    return words[offset++]/4294967296;
  };
}
class RoomError extends Error {
  constructor(status,message){super(message);this.status=status}
}
function requireRoom(ok,status,message){
  if(!ok)throw new RoomError(status,message);
}
function json(body,status=200){
  return Response.json(body,{status,headers:{
    'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff',
    'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'
  }});
}
async function readInput(req){
  requireRoom(req.method==='POST',405,'请使用联机客户端。');
  const site=req.headers.get('sec-fetch-site');
  requireRoom(!site||site==='same-origin'||site==='none',403,'请从游戏页面进入房间。');
  const mime=(req.headers.get('content-type')||'').split(';')[0].trim();
  requireRoom(mime==='application/json',415,'请求格式错误。');
  const auth=req.headers.get('x-harbor-seat');
  requireRoom(typeof auth==='string'&&/^[a-f0-9]{48}$/.test(auth),401,'此浏览器没有可用的席位。');
  requireRoom(Number(req.headers.get('content-length')||0)<=4096,413,'请求内容过长。');
  const stream=req.body?.getReader();
  requireRoom(stream,400,'请求内容为空。');
  let len=0,raw='';
  const decode=new TextDecoder();
  for(;;){
    const {done,value}=await stream.read();
    if(done)break;
    len+=value.byteLength;
    if(len>4096){await stream.cancel();throw new RoomError(413,'请求内容过长。')}
    raw+=decode.decode(value,{stream:true});
  }
  let data;
  try{data=JSON.parse(raw+decode.decode())}catch{throw new RoomError(400,'请求格式错误。')}
  requireRoom(data&&typeof data==='object'&&!Array.isArray(data),400,'请求格式错误。');
  return {data,hash:await fingerprint('windharbor:seat:'+auth)};
}
function player(R,data,seat){
  const err=R.checkDeck(data.deck);
  requireRoom(!err,400,err);
  requireRoom(typeof data.name==='string'&&data.name.length<=40,400,'请检查昵称。');
  const name=data.name.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g,'').trim();
  requireRoom(Array.from(name).length<=12,400,'昵称最多 12 个字。');
  return {name:name||(seat?'来客':'房主'),deck:data.deck};
}
function responseFor(R,row,r,seat,now){
  const lastSeen=seat?row.seen_host:row.seen_guest;
  const meta={code:row.code,revision:row.revision,expires:row.expires,
    peerOnline:!!lastSeen&&now-lastSeen<35000};
  if(!r)return json({...meta,unchanged:true});
  const order=[seat,1-seat];
  return json({...meta,seat,number:r.number,
    names:order.map(p=>r.players[p]?.name||''),wins:order.map(p=>r.wins[p]),
    requests:order.map(p=>r.requests[p]),deckSize:r.players[seat].deck.length,
    game:r.game?R.project(r.game,seat):null});
}
function begin(R,r,rng){
  const starter=r.game?(r.game.starter^1):Math.floor(rng()*2);
  r.number++;
  r.game=R.create(r.players[0].deck,1,rng,r.players[1].deck,starter);
  r.requests=[false,false];
}
function transition(R,r,seat,data,rng){
  const game=r.game;
  requireRoom(game,409,'还在等待朋友加入。');
  if(data.action==='rematch'){
    requireRoom(R.done(game),409,'请先完成本局。');
    requireRoom(typeof data.ready==='boolean',400,'请确认是否再来一局。');
    r.requests[seat]=data.ready;
    if(r.requests.every(Boolean))begin(R,r,rng);
    return;
  }
  requireRoom(!R.done(game),409,'本局已结束。');
  if(data.action==='resign'){
    game.result={winner:1-seat,reason:'resign'};
  }else{
    requireRoom(data.action==='play',400,'未知的房间操作。');
    requireRoom(R.actor(game)===seat,409,'还没轮到你。');
    const m=data.move;
    requireRoom(m&&typeof m==='object'&&[0,1].includes(m.t),400,'出牌位置无效。');
    const action={kind:m.kind,id:m.id,t:m.t^seat,i:m.i,k:m.k};
    try{r.game=R.play(game,action)}
    catch{throw new RoomError(422,'这一步不符合当前牌局规则。')}
  }
  if(r.game.result)r.wins[r.game.result.winner]++;
}
export async function handleRoom(req,R,store,clientAddress='local',now=Date.now()){
  try{
    const {data,hash}=await readInput(req);
    const {action,code}=data;
    requireRoom(['create','join','state','play','resign','rematch','close'].includes(action),400,'未知操作。');
    if(action==='create'||action==='join'){
      // Short-lived per-minute digests only. Never store an IP address.
      const minute=Math.floor(now/60000);
      const bucket=await fingerprint('windharbor:rate:'+minute+':'+action+':'+clientAddress);
      requireRoom(await store.allow(bucket,(minute+1)*60000,action==='create'?18:48),429,'操作太频繁，请稍后再试。');
    }
    if(action==='create'){
      const host=player(R,data,0);
      await store.clean(now);
      const prior=await store.byHost(hash);
      if(prior)return responseFor(R,prior,JSON.parse(prior.payload),0,now);
      const fresh={players:[host,null],number:0,wins:[0,0],game:null,requests:[false,false]};
      for(let i=0;i<3;i++){
        const row={code:invite(),revision:1,host:hash,guest:null,seen_host:now,seen_guest:0,expires:now+TTL,payload:JSON.stringify(fresh)};
        if(await store.insert(row))return responseFor(R,row,fresh,0,now);
        const retry=await store.byHost(hash);
        if(retry)return responseFor(R,retry,JSON.parse(retry.payload),0,now);
      }
      throw new RoomError(503,'暂时无法建立房间，请重试。');
    }
    requireRoom(typeof code==='string'&&/^[A-HJ-NP-Z2-9]{10}$/.test(code),400,'房间码由 10 位数字和字母组成。');
    const known=action==='state'&&Number.isSafeInteger(data.revision)?data.revision:-1;
    const row=await store.get(code,known);
    if(!row||row.expires<=now){
      if(row)await store.remove(row);
      throw new RoomError(404,'房间不存在或已过期。请核对房间码。');
    }
    let seat=hash===row.host?0:hash===row.guest?1:-1;
    const r=row.payload?JSON.parse(row.payload):null;
    const expected=row.revision;
    if(action==='join'&&seat<0){
      requireRoom(!row.guest,409,'两位玩家都已入座。请使用原浏览器重进或创建新房间。');
      seat=1;
      row.guest=hash;
      r.players[1]=player(R,data,1);
      begin(R,r,dice());
    }else{
      requireRoom(seat>=0,403,'当前浏览器没有这个房间的席位。');
      if(action==='state'||action==='join'){
        if(now-(seat?row.seen_guest:row.seen_host)>10000)await store.ping(row,seat,now);
        return responseFor(R,row,r,seat,now);
      }
      requireRoom(data.revision===expected,409,'牌局已更新，正在同步。');
      if(action==='close'){
        requireRoom(!seat&&(!r.game||R.done(r.game)),409,'仅房主可以关闭未开始或已结束的房间。');
        requireRoom(await store.remove(row),409,'牌局已更新，正在同步。');
        return json({closed:true});
      }
      transition(R,r,seat,data,dice());
    }
    row.revision++;
    row.expires=now+TTL;
    if(seat)row.seen_guest=now;else row.seen_host=now;
    row.payload=JSON.stringify(r);
    requireRoom(await store.update(row,expected,now),409,'牌局已更新，正在同步。');
    return responseFor(R,row,r,seat,now);
  }catch(err){
    if(err instanceof RoomError)return json({error:err.message},err.status);
    console.error('Room request failed',err.name,err.message?.slice(0,160));
    return json({error:'房间服务暂时不可用，请稍后重试。'},503);
  }
}
