import makeBot from '../ai.js';
import makeMarket from '../market.js';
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
  const auth=req.headers.get('x-caravan-seat');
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
  return {data,hash:await fingerprint('caravan:seat:'+auth)};
}
function player(R,data,seat,mode){
  const deck=mode==='market'?null:data.deck;
  const err=mode==='market'?'':R.checkDeck(deck);
  requireRoom(!err,400,err);
  requireRoom(typeof data.name==='string'&&data.name.length<=40,400,'请检查昵称。');
  const name=data.name.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g,'').trim();
  requireRoom(Array.from(name).length<=12,400,'昵称最多 12 个字。');
  return {name:name||(seat?'来客':'房主'),deck};
}
function stage(r){
  if(r.game)return r.game.result?'finished':'playing';
  if(!r.players[1])return 'waiting';
  if(r.market)return 'draft';
  if(r.mode==='market'&&!r.players[0].deck)return 'brief';
  return 'review';
}
function responseFor(R,row,r,seat,now){
  const lastSeen=seat?row.seen_host:row.seen_guest;
  const meta={code:row.code,revision:row.revision,expires:row.expires,serverNow:now,
    peerOnline:!!lastSeen&&now-lastSeen<35000};
  if(!r)return json({...meta,unchanged:true});
  const order=[seat,1-seat];
  return json({...meta,seat,mode:r.mode||'classic',stage:stage(r),
    market:r.market?makeMarket(R).view(r.market,seat):null,
    number:r.number,turnSeconds:r.turnSeconds||0,deadline:r.deadline||null,
    // Share only fixed counts. A seat may also export its own draft as an
    // order-independent bit set, regardless of how many cards were played.
    ...(r.mode==='market'&&r.players[seat].deck?{myDraftCode:R.deckCode(r.players[seat].deck)}:{}),
    ...(r.lastLot?{lastLot:{...r.lastLot,p:r.lastLot.p^seat}}:{}),
    lineups:order.map(p=>r.players[p]?.deck?R.composition(r.players[p].deck):null),
    names:order.map(p=>r.players[p]?.name||''),wins:order.map(p=>r.wins[p]),
    extensions:r.turnSeconds&&r.game?order.map(p=>r.extensions?.[p]??2):null,
    undo:undoView(R,r,seat),requests:order.map(p=>r.requests[p]),deckSize:r.players[seat].deck?.length??0,
    game:r.game?R.project(r.game,seat):null});
}
function begin(R,r,rng){
  const previous=r.game?.starter??r.previousStarter;
  const starter=previous==null?Math.floor(rng()*2):previous^1;
  delete r.previousStarter;delete r.lastLot;
  r.number++;
  r.game=R.create(r.players[0].deck,1,rng,r.players[1].deck,starter);
  r.requests=[false,false];
  r.extensions=r.turnSeconds?[2,2]:null;
  r.undo={};
}
function beginMarket(R,r,rng){
  // Select the first picker independently of who will play first.
  if(r.game)r.previousStarter=r.game.starter;
  r.marketFirst=r.marketFirst==null?Math.floor(rng()*2):r.marketFirst^1;
  r.market=makeMarket(R).create(rng,r.marketFirst);
  for(const player of r.players)player.deck=null;
  r.game=null;r.requests=[false,false];r.extensions=null;r.undo={};
}
function takePack(R,r,seat,index,automatic=false){
  const M=makeMarket(R);
  requireRoom(r.market&&M.actor(r.market)===seat,409,'当前还没轮到你选牌。');
  requireRoom(M.available(r.market).includes(index),422,'这包牌不能选。');
  r.market=M.pick(r.market,seat,index,automatic);
  if(M.done(r.market)){
    const decks=M.decks(r.market);
    r.lastLot={p:seat,number:index+1,automatic,cards:r.market.stalls[3][index].map(id=>R.title(R.pool[id])).join(' ')};
    r.players.forEach((x,i)=>{x.deck=decks[i]});
    // Only the two confirmed 30-card lists are needed after selection.
    delete r.market;
    delete r.voteFloor;
    r.requests=[false,false];
  }
}
// The two seats share one accepted takeback per deal. The last action
// belongs to its author even when the server stepped in at the deadline.
function undoView(R,r,seat){
  const u=r.undo||{},g=r.game,active=g&&!R.done(g);
  const pending=u.pending==null?null:u.pending^seat;
  const usedBy=u.usedBy==null?null:u.usedBy^seat;
  const declined=!!(active&&u.declinedAt===g.step);
  const canAsk=!!(active&&g.last?.p===seat&&pending===null&&usedBy===null&&!declined);
  return {pending,usedBy,declined,canAsk};
}
function answerUndo(R,r,seat,accept,rng){
  const g=r.game,author=r.undo?.pending;
  requireRoom(typeof accept==='boolean',400,'请明确选择同意或拒绝。');
  requireRoom(author===1-seat&&g.last?.p===author&&r.undo.usedBy==null,409,'没有可由你决定的悔牌申请。');
  if(!accept){r.undo={declinedAt:g.step};return}
  // An opponent cannot provide their own snapshot. Replay the original
  // deal and all but the last action, preserving prior timeout markers.
  let prior=R.fromOrders(g.decks,g.level,g.starter);
  for(const old of g.history.slice(0,-1)){
    prior=R.play(prior,old);
    if(old.automatic)prior.last.automatic=true;
  }
  // A drawn card was already seen. Return it to the entire unseen stock
  // and shuffle only that player's remainder so its position stays hidden.
  if(prior.draw[author].length>g.draw[author].length){
    const left=R.shuffle(prior.draw[author],rng);
    prior.draw[author]=left;
    prior.decks[author]=prior.decks[author].slice(0,-left.length).concat(left);
  }
  r.game=prior;
  r.undo={usedBy:author};
}
function recordWin(r){
  const winner=r.game.result?.winner;
  if(winner===0||winner===1)r.wins[winner]++;
}
// Players vote independently. Accept a response concurrent with the other
// seat, but never replay a stale vote after this seat cancelled or a new deal began.
function vote(R,r,seat,data,revision){
  if(data.action==='draft-ready')requireRoom(stage(r)==='brief',409,'当前不在轮选准备阶段。');
  else if(data.action==='ready')requireRoom(stage(r)==='review',409,'请先入座并核对双方牌组。');
  else requireRoom(r.game&&R.done(r.game),409,'请先完成本局。');
  requireRoom(typeof data.ready==='boolean',400,'请确认是否准备。');
  r.voteFloor??=[revision,revision];
  requireRoom(Number.isSafeInteger(data.revision)&&data.revision>=r.voteFloor[seat]&&
    data.revision<=revision,409,'牌局已更新，正在同步。');
  r.voteFloor[seat]=revision+1;
  r.requests[seat]=data.ready;
  if(r.requests.every(Boolean)){
    delete r.voteFloor;
    if(r.mode==='market'&&data.action!=='ready')beginMarket(R,r,dice());
    else begin(R,r,dice());
  }
}
function prepareWrite(row,r,seat,now,keepClock=false){
  row.revision++;
  if(!keepClock){
    const period=r.market?(r.turnSeconds?15:0):r.game&&!r.game.result?r.turnSeconds:0;
    r.deadline=period?now+period*1000:null;
    r.turnRevision=row.revision;
  }
  row.expires=now+TTL;
  if(seat)row.seen_guest=now;else row.seen_host=now;
  row.payload=JSON.stringify(r);
}
function transition(R,r,seat,data,rng){
  if(data.action==='pick')return takePack(R,r,seat,data.index);
  const game=r.game;
  requireRoom(game,409,'还在等待双方准备。');
  requireRoom(!R.done(game),409,'本局已结束。');
  if(data.action==='undo-request'){
    requireRoom(undoView(R,r,seat).canAsk,409,'只能申请撤回自己刚走的一步，每局双方共用一次。');
    r.undo={pending:seat};return;
  }
  if(data.action==='undo-answer')return answerUndo(R,r,seat,data.accept,rng);
  if(r.undo?.usedBy==null)r.undo={};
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
  recordWin(r);
}
// Deduct elapsed periods from this player only. Measure extensions from
// the previous deadline so that refreshes, lag and inactive tabs cannot
// renew the same allowance. A single sync never plays both sides.
function extendTurn(R,r,now){
  const p=R.actor(r.game);
  r.extensions??=[2,2];
  while(r.extensions[p]&&r.deadline<=now){
    r.extensions[p]--;
    r.deadline+=r.turnSeconds*1000;
  }
  return r.deadline>now;
}
// Advance at most one expired turn, even if both browsers were asleep.
// The same revision check as a human move prevents a double play. Never
// turn a timeout into a forfeit. Only ordinary game rules can settle it.
function playExpiredTurn(R,r){
  if(r.undo?.usedBy==null)r.undo={};
  const view=R.view(r.game);
  const move=makeBot(R).automatic(view);
  const next=R.play(r.game,move);
  const last={...next.last,automatic:true};
  next.last=last;
  next.history[next.history.length-1]=last;
  r.game=next;
  recordWin(r);
}
export async function handleRoom(req,R,store,clientAddress='local',now=Date.now()){
  try{
    const {data,hash}=await readInput(req);
    const {action,code}=data;
    const voting=action==='ready'||action==='rematch'||action==='draft-ready';
    requireRoom(['create','join','info','draft-ready','pick','ready','state','play','resign','rematch','close','undo-request','undo-answer'].includes(action),400,'未知操作。');
    if(action==='create'||action==='join'||action==='info'){
      // Short-lived per-minute digests only. Never store an IP address.
      const minute=Math.floor(now/60000);
      const bucket=await fingerprint('caravan:rate:'+minute+':'+action+':'+clientAddress);
      requireRoom(await store.allow(bucket,(minute+1)*60000,action==='create'?18:48),429,'操作太频繁，请稍后再试。');
    }
    if(action==='create'){
      const mode=data.mode===undefined?'classic':data.mode;
      requireRoom(['classic','market'].includes(mode),400,'请选择标准对局或公路集市。');
      const host=player(R,data,0,mode);
      const turnSeconds=data.turnSeconds===undefined?60:data.turnSeconds;
      requireRoom([0,30,60,90].includes(turnSeconds),400,'每步用时请选择 30、60、90 秒或不限时。');
      await store.clean(now);
      const prior=await store.byHost(hash);
      if(prior)return responseFor(R,prior,JSON.parse(prior.payload),0,now);
      const fresh={mode,turnSeconds,deadline:null,players:[host,null],number:0,wins:[0,0],game:null,requests:[false,false]};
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
    const row=await store.get(code,known,now);
    if(!row||row.expires<=now){
      if(row)await store.remove(row);
      throw new RoomError(404,'房间不存在或已过期。请核对房间码。');
    }
    let seat=hash===row.host?0:hash===row.guest?1:-1;
    const r=row.payload?JSON.parse(row.payload):null;
    const expected=row.revision;
    // This public preview cannot reserve a seat or advance the clock.
    if(action==='info')return json({code,revision:expected,mode:r.mode||'classic',turnSeconds:r.turnSeconds||0});
    const expired=!!(seat>=0&&r?.turnSeconds&&r.deadline&&r.deadline<=now&&(r.market||r.game&&!R.done(r.game)));
    const extended=expired&&!r.market&&extendTurn(R,r,now);
    const automatic=expired&&!extended;
    if(action==='join'&&seat<0){
      requireRoom(!row.guest,409,'两位玩家都已入座。请使用原浏览器重进或创建新房间。');
      requireRoom((data.mode??'classic')===(r.mode||'classic'),409,'房间玩法不符，请重新核对邀请。');
      seat=1;
      row.guest=hash;
      r.players[1]=player(R,data,1,r.mode);
      // Commit both selections now. Only the two ready votes can start play.
    }else if(automatic){
      // A late play cannot be applied to the new turn. Return the actual
      // state to its sender just as we would for a state poll.
      if(r.market){
        const M=makeMarket(R),free=M.available(r.market),rng=dice();
        takePack(R,r,M.actor(r.market),free[Math.floor(rng()*free.length)],true);
      }else playExpiredTurn(R,r);
    }else if(extended&&(action==='state'||action==='join')){
      // Persist the extended clock without touching the board.
    }else{
      requireRoom(seat>=0,403,'当前浏览器没有这个房间的席位。');
      if(action==='state'||action==='join'){
        if(now-(seat?row.seen_guest:row.seen_host)>10000)await store.ping(row,seat,now);
        return responseFor(R,row,r,seat,now);
      }
      // Clock ticks and takeback offers can race a human play. Accept a
      // delayed play only if the board is still on that very same turn.
      const sameTurn=action==='play'&&Number.isSafeInteger(data.revision)&&
        data.revision>=(r.turnRevision??expected)&&data.revision<expected;
      requireRoom(data.revision===expected||sameTurn||voting,409,'牌局已更新，正在同步。');
      if(action==='close'){
        requireRoom(!seat&&(!r.game||R.done(r.game)),409,'仅房主可以关闭未开始或已结束的房间。');
        requireRoom(await store.remove(row),409,'牌局已更新，正在同步。');
        return json({closed:true});
      }
      if(voting)vote(R,r,seat,data,expected);
      else transition(R,r,seat,data,dice());
    }
    // Asking or declining does not give either player extra time.
    const keepClock=!automatic&&(action==='undo-request'||(action==='undo-answer'&&!data.accept)||
      extended&&(action==='state'||action==='join'));
    prepareWrite(row,r,seat,now,keepClock);
    if(!await store.update(row,expected,now)){
      if(voting&&!automatic){
        const latest=await store.get(code);
        if(latest&&latest.expires>now&&hash===(seat?latest.guest:latest.host)){
          const saved=JSON.parse(latest.payload);
          if(saved.market||saved.game&&!R.done(saved.game)||saved.requests[seat]===data.ready)
            return responseFor(R,latest,saved,seat,now);
          const prior=latest.revision;
          vote(R,saved,seat,data,prior);
          prepareWrite(latest,saved,seat,now);
          if(await store.update(latest,prior,now))return responseFor(R,latest,saved,seat,now);
        }
      }
      if(automatic||extended&&(action==='state'||action==='join')){
        const fresh=await store.get(code);
        if(fresh&&fresh.expires>now&&hash===(seat?fresh.guest:fresh.host))
          return responseFor(R,fresh,JSON.parse(fresh.payload),seat,now);
      }
      throw new RoomError(409,'牌局已更新，正在同步。');
    }
    return responseFor(R,row,r,seat,now);
  }catch(err){
    if(err instanceof RoomError)return json({error:err.message},err.status);
    console.error('Room request failed',err.name,err.message?.slice(0,160));
    return json({error:'房间服务暂时不可用，请稍后重试。'},503);
  }
}
