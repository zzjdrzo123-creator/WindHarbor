// Optional end-to-end check. Always use a temporary local table and fresh
// browser contexts. No access to the public deployment or saved profiles.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {localServer} from '../server/local.mjs';
import {R,random} from './support.mjs';
import makeBot from '../ai.js';
import makeRivals from '../rivals.js';

const app=localServer(':memory:');
const browser=await chromium.launch({headless:true});
const errors=[],rng=random(923),bot=makeBot(R);
const rivals=makeRivals(R,bot);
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
async function practiceLineups(url){
  const p=await setup(true);
  await p.goto(url);
  await click(p,'practice');
  await p.locator('[data-level="3"]').click();
  await click(p,'new');
  await click(p,'build-first');
  await p.locator('[data-slot="1"]').click();
  await click(p,'deck-code');
  await click(p,'sample-six');
  const mine=R.readDeckCode(await p.inputValue('#import-code'));
  assert.ok(mine&&mine.length===30);
  await click(p,'import-deck');
  await click(p,'useDeck');
  await p.waitForSelector('.practice-setup');
  const offered=rivals.options(3,R.composition(mine)).map(x=>R.deckCode(x.cards));
  await click(p,'lineups');
  const pair=[R.deckCode(mine),await p.inputValue('#export-code')];
  assert.ok(offered.includes(pair[1]));
  await click(p,'dismiss');
  await p.locator('[data-level="0"]').click();
  await p.locator('[data-level="3"]').click();
  await click(p,'mode-market');await click(p,'mode-classic');
  await click(p,'lineups');
  assert.equal(await p.inputValue('#export-code'),pair[1]);
  await p.reload();
  await click(p,'practice');await click(p,'lineups');
  assert.equal(await p.inputValue('#export-code'),pair[1]);
  const lineups=await p.locator('dialog[open] .lineups').innerText();
  await click(p,'dismiss');
  await click(p,'new');
  await playOpeningCard(p);
  await p.waitForFunction(()=>g?.step===2&&active());
  assert.deepEqual(await p.evaluate(()=>g.decks.map(R.deckCode)),pair);
  await click(p,'lineups');
  assert.equal(await p.locator('dialog[open] .lineups').innerText(),lineups);
  await click(p,'dismiss');await click(p,'home');
  // Changing the active slot in the lobby must not replace a saved
  // game's decks, including when rematching from that save's results.
  await click(p,'library');await p.locator('[data-slot="2"]').click();
  await click(p,'deck-code');await click(p,'sample-attack');
  const edited=await p.inputValue('#import-code');
  assert.equal(await p.evaluate(()=>R.deckCode(pref.slots[pref.active].cards)),pair[0]);
  await click(p,'import-deck');
  assert.equal(await p.evaluate(()=>R.deckCode(pref.slots[pref.active].cards)),pair[0]);
  await click(p,'useDeck');
  await p.reload();await click(p,'resume');
  assert.equal(await p.evaluate(()=>R.deckCode(pref.slots[pref.active].cards)),edited);
  assert.deepEqual(await p.evaluate(()=>g.decks.map(R.deckCode)),pair);
  // Skip display delays using the normal legal timeout policy. The
  // preview, back button and rematch are driven by actual browser clicks.
  const used=[pair[1]];
  for(let i=0;i<4;i++){
    await p.waitForFunction(()=>active());
    await p.evaluate(()=>{
      stopped();
      while(!R.done(g))g=R.play(g,AI.automatic(R.view(g)));
      enterGame();
    });
    await click(p,'next-lineups');
    const next=await p.inputValue('#export-code');
    assert.ok(offered.includes(next)&&used.at(-1)!==next);
    await click(p,'dismiss');
    if(i%2)await click(p,'next-lineups');
    await click(p,'new');
    await p.waitForFunction(()=>!R.done(g));
    assert.deepEqual(await p.evaluate(()=>[...g.decks.map(R.deckCode),g.starter]),[pair[0],next,1-i%2]);
    used.push(next);
  }
  assert.equal(new Set(used.slice(0,4)).size,4);
  await click(p,'home');await click(p,'practice');await click(p,'lineups');
  assert.equal(await p.evaluate(()=>R.deckCode(pref.slots[pref.active].cards)),edited);
  const next=await p.inputValue('#export-code');
  assert.ok(rivals.options(3,R.composition(R.readDeckCode(edited))).some(x=>R.deckCode(x.cards)===next));
  await p.context().close();
  console.log('更换玩家牌组、预览、刷新读档、四局轮换、下局核对及再战换先通过。');
}
try{
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  const url='http://127.0.0.1:'+app.address().port+'/';
  await practiceLineups(url);
  const [host,guest,other]=await Promise.all([setup(),setup(true),setup()]);
  const players=[host,guest];
  await host.goto(url);
  assert.equal(await host.title(),'商队牌');
  await click(host,'practice');
  await host.locator('[data-level="3"]').click();
  await click(host,'lineups');
  const preview=await host.inputValue('#export-code');
  assert.ok(rivals.options(3,R.composition(R.base())).some(x=>R.deckCode(x.cards)===preview));
  await click(host,'dismiss');
  await click(host,'new');
  await click(host,'build-first');
  assert.equal(await host.locator('#size').innerText(),'30');
  await click(host,'leave');
  await click(host,'new');
  await click(host,'use-default');
  await playOpeningCard(host);
  await host.waitForFunction(()=>g.step===2);
  assert.equal(await host.evaluate(()=>g.level===3&&g.hand[1].length===7),true);
  assert.equal(await host.evaluate(()=>R.deckCode(g.decks[1])),preview);
  await click(host,'home');
  const save=await host.evaluate(()=>localStorage.getItem('caravan.game.v3'));
  assert.ok(save);
  await click(host,'multiplayer');
  assert.equal(await host.inputValue('#room-clock'),'60');
  await host.selectOption('#room-clock','90');
  await click(host,'host-room');
  await click(host,'use-default');
  const link=await host.inputValue('#invite-url');
  assert.ok(link.startsWith(url+'#room='));
  await guest.goto(link);
  await guest.fill('#player-name','沙漠牌手');
  await guest.locator('[data-do=join-room]').tap();
  await click(guest,'build-first');
  assert.equal(await guest.locator('#size').innerText(),'30');
  await guest.locator('[data-slot="1"]').tap();
  await click(guest,'deck-code');
  await click(guest,'sample-attack');
  assert.equal(await guest.inputValue('#import-code'),'CV1-00000FFFF-FF0F30000-CDCDDF3CF-D8');
  await click(guest,'sample-balanced');
  assert.equal(await guest.inputValue('#import-code'),'CV1-00000FFFF-FF0F30000-CDDCDD3CF-A7');
  await click(guest,'sample-wide');
  assert.equal(await guest.inputValue('#import-code'),'CV1-00007FFFF-FF0F30000-44CCCD3CF-4D');
  assert.equal(await guest.locator('.example-packs [aria-pressed=true]').count(),1);
  await click(guest,'sample-boss');
  assert.equal(await guest.inputValue('#import-code'),R.deckCode(bot.championDeck()));
  await click(guest,'sample-six');
  const deck=R.readDeckCode(await guest.inputValue('#import-code'));
  assert.deepEqual([10,6,11,13].map(r=>deck.filter(id=>R.pool[id].r===r).length),[8,6,8,8]);
  await click(guest,'import-deck');
  await click(guest,'useDeck');
  assert.equal(await guest.inputValue('#player-name'),'沙漠牌手');
  assert.equal(await guest.inputValue('#room-deck'),'1');
  assert.equal(await guest.inputValue('#join-code'),link.split('=')[1]);
  await click(guest,'join-room');
  await Promise.all(players.map(p=>p.waitForSelector('.review .lineups')));
  const lineups=await Promise.all(players.map(p=>p.locator('.lineups').innerText()));
  for(const p of players)assert.equal(await p.evaluate(()=>!net.current.game&&!net.current.deadline),true);
  assert.notEqual(lineups[0],lineups[1]);
  await guest.reload();
  await guest.waitForSelector('.review .lineups');
  assert.deepEqual(await guest.evaluate(()=>net.current.lineups),[R.composition(deck),R.composition(R.base())]);
  await Promise.all(players.map(p=>click(p,'ready')));
  await Promise.all(players.map(p=>seated(p,1)));
  await guest.reload();
  await seated(guest,1);
  for(const [seat,p] of players.entries()){
    const view=await p.evaluate(()=>[net.current.seat,g.hand[0].length,g.hand[1].every(c=>c===null),!g.decks]);
    assert.deepEqual(view,[seat,8,true,true]);
    assert.equal(await p.evaluate(()=>net.current.turnSeconds),90);
    assert.equal(await p.locator('#turn-clock').count(),1);
    await click(p,'lineups');
    assert.equal(await p.locator('dialog[open] #lineup-time').count(),1);
    assert.equal(await p.locator('dialog[open] .lineups').innerText(),lineups[seat]);
    assert.equal(await p.evaluate(()=>!('stockCounts' in g)),true);
    assert.equal(await p.locator('[data-do=stock]').count(),0);
    assert.equal(await p.evaluate(()=>g.draw.flat().every(id=>id===null)),true);
    await click(p,'dismiss');
  }
  await other.goto(link);
  await click(other,'join-room');
  await click(other,'use-default');
  await other.waitForFunction(()=>document.querySelector('#room-error')?.textContent.includes('入座'));
  assert.equal(await other.evaluate(()=>net.current),null);
  await other.context().close();

  const start=await host.evaluate(()=>g.starter);
  const off=players[1-start].context();
  await off.setOffline(true);
  await players[1-start].waitForFunction(()=>net.offline);
  let step=0,side=start;
  while(step<124){
    const p=players[side];
    await p.waitForFunction(n=>g.step===n&&!net.busy&&!net.offline&&(R.done(g)||active()),step);
    const v=await p.evaluate(()=>({hand:g.hand[0],board:g.board,choices,step:g.step,result:g.result}));
    if(v.result)break;
    if(step===10){
      await click(p,'lineups');
      assert.equal(await p.locator('dialog[open] table.lineups').innerText(),lineups[side]);
      await click(p,'dismiss');
    }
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
    side^=await p.evaluate(()=>R.actor(g));
    step++;
    if(step===1)await off.setOffline(false);
    if(step===4){
      await click(host,'room-info');
      await click(host,'home');
      assert.equal(await host.evaluate(()=>localStorage.getItem('caravan.game.v3')),save);
      await click(host,'resume-room');
      await seated(host,1);
    }
  }
  assert.ok(step<124);
  const scores=async()=>Promise.all(players.map(p=>p.waitForSelector('[data-do=rematch]')));
  await scores();
  for(const p of players)assert.equal(await p.locator('#turn-clock').count(),0);
  const ends=await Promise.all(players.map(p=>p.evaluate(()=>({winner:g.result.winner,score:g.score,step:g.step}))));
  assert.equal(ends[0].winner,ends[1].winner===null?null:1-ends[1].winner);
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
