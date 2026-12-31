// Optional end-to-end check. Always use a temporary local table and fresh
// browser contexts. No access to the public deployment or saved profiles.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {localServer} from '../server/local.mjs';
import {R,random} from './support.mjs';
import makeBot from '../ai.js';

const app=localServer(':memory:');
const browser=await chromium.launch({headless:true});
const errors=[],rng=random(923),bot=makeBot(R);
const click=(page,action)=>page.locator('[data-do="'+action+'"]').first().click();
const seated=(page,n)=>page.waitForFunction(n=>net.current?.game&&net.current.number===n&&document.body.dataset.page==='game',n);
async function playOpeningCard(page){
  // Hand order is shuffled. A face card cannot start a caravan.
  await page.waitForFunction(()=>choices.some(m=>m.kind==='open'));
  const card=await page.evaluate(()=>choices.find(m=>m.kind==='open').id);
  await page.locator('[data-hand="'+card+'"]').click();
  await page.locator('[data-move]').first().click();
}
async function setup(mobile=false){
  const ctx=await browser.newContext({
    viewport:mobile?{width:390,height:844}:{width:1366,height:768},
    hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  return p;
}
try{
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const url='http://127.0.0.1:'+app.address().port+'/';
  const [host,guest,other]=await Promise.all([setup(),setup(true),setup()]);
  const players=[host,guest];
  await host.goto(url);
  await click(host,'practice');
  await click(host,'new');
  await playOpeningCard(host);
  await host.waitForFunction(()=>g.step===2);
  await click(host,'home');
  const save=await host.evaluate(()=>localStorage.getItem('windharbor.game.v3'));
  assert.ok(save);
  await click(host,'multiplayer');
  assert.equal(await host.inputValue('#room-clock'),'60');
  await host.selectOption('#room-clock','90');
  await click(host,'host-room');
  const link=await host.inputValue('#invite-url');
  assert.ok(link.startsWith(url+'#room='));
  await guest.goto(link);
  await guest.locator('[data-do=join-room]').tap();
  await Promise.all(players.map(p=>seated(p,1)));
  await guest.reload();
  await seated(guest,1);
  for(const [seat,p] of players.entries()){
    const view=await p.evaluate(()=>[net.current.seat,g.hand[0].length,g.hand[1].every(c=>c===null),!g.decks]);
    assert.deepEqual(view,[seat,8,true,true]);
    assert.equal(await p.evaluate(()=>net.current.turnSeconds),90);
    assert.equal(await p.locator('#turn-clock').count(),1);
    await click(p,'stock');
    assert.equal(await p.locator('dialog[open] #stock-time').count(),1);
    const bins=await p.locator('[data-bin]').evaluateAll(list=>list.reduce((a,el)=>{
      a[+el.dataset.bin]=+el.dataset.copies;return a;
    },Array(53).fill(0)));
    const hand=await p.evaluate(()=>g.hand[0]);
    assert.deepEqual(bins,R.stockCounts(R.base().filter(id=>!hand.includes(id))));
    assert.equal(await p.evaluate(()=>g.draw.flat().every(id=>id===null)),true);
    await click(p,'dismiss');
  }
  await other.goto(link);
  await click(other,'join-room');
  await other.waitForFunction(()=>document.querySelector('#room-error')?.textContent.includes('入座'));
  assert.equal(await other.evaluate(()=>net.current),null);
  await other.context().close();

  const start=await host.evaluate(()=>g.starter);
  const off=players[1-start].context();
  await off.setOffline(true);
  await players[1-start].waitForFunction(()=>net.offline);
  let step=0;
  while(step<124){
    const side=(start+step)%2,p=players[side];
    await p.waitForFunction(n=>g.step===n&&!net.busy&&!net.offline&&(R.done(g)||active()),step);
    const v=await p.evaluate(()=>({hand:g.hand[0],board:g.board,choices,step:g.step,result:g.result}));
    if(v.result)break;
    const move=bot.choose({...v,p:0,level:1},rng);
    const index=v.choices.findIndex(m=>R.key(m)===R.key(move));
    assert.ok(index>=0);
    const play=selector=>side?p.locator(selector).tap():p.locator(selector).click();
    if(move.kind==='clear')await click(p,'clear');
    else await play('[data-hand="'+move.id+'"]');
    if(move.kind==='discard')await click(p,'discard');
    else await play('[data-move="'+index+'"]');
    if(await p.locator('dialog[open] [data-do=accept]').count())await click(p,'accept');
    await p.waitForFunction(n=>g.step>n&&!net.busy,step);
    step++;
    if(step===1)await off.setOffline(false);
    if(step===4){
      await click(host,'room-info');
      await click(host,'home');
      assert.equal(await host.evaluate(()=>localStorage.getItem('windharbor.game.v3')),save);
      await click(host,'resume-room');
      await seated(host,1);
    }
  }
  assert.ok(step<124);
  const scores=async()=>Promise.all(players.map(p=>p.waitForSelector('[data-do=rematch]')));
  await scores();
  for(const p of players)assert.equal(await p.locator('#turn-clock').count(),0);
  const ends=await Promise.all(players.map(p=>p.evaluate(()=>({winner:g.result.winner,score:g.score,step:g.step}))));
  assert.notEqual(ends[0].winner,ends[1].winner);
  assert.deepEqual(ends[0].score,ends[1].score.slice().reverse());
  assert.equal(ends[0].step,ends[1].step);
  await click(host,'rematch');
  await guest.waitForFunction(()=>net.current.requests[1]);
  await click(guest,'rematch');
  await Promise.all(players.map(p=>seated(p,2)));
  assert.equal(await host.evaluate(()=>g.starter),1-start);
  // Takebacks belong to the pair and require the other seat's approval.
  const author=players[1-start],approver=players[start];
  const initial=await author.evaluate(()=>g.hand[0]);
  await playOpeningCard(author);
  await click(author,'ask-undo');
  await click(author,'accept');
  await approver.waitForSelector('#undo-offer:not([hidden])');
  assert.equal(await author.evaluate(()=>g.step),1);
  await click(approver,'undo-yes');
  await Promise.all(players.map(p=>p.waitForFunction(()=>net.current.undo.usedBy!=null&&g.step===0)));
  assert.deepEqual(await author.evaluate(()=>g.hand[0]),initial);
  assert.equal(await approver.evaluate(()=>net.current.undo.usedBy),1);
  await click(guest,'room-info');
  await click(guest,'resign');
  await click(guest,'accept');
  await scores();
  await click(host,'dismiss');
  await click(host,'room-info');
  await click(host,'close-room');
  await click(host,'accept');
  await guest.waitForSelector('[data-do=multiplayer]');
  await click(host,'resume');
  assert.equal(await host.evaluate(()=>g.step),2);
  assert.deepEqual(errors,[]);
  console.log('浏览器双端通过。首局 '+step+' 步，房主视角 '+ends[0].score.join('∶')+'。');
}finally{
  await browser.close();
  await new Promise(resolve=>app.close(resolve));
}
