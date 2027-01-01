// Play through the same public controls on a desktop and a phone. The
// default test creates only an in-memory local server and disposable seats.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium,webkit} from 'playwright-core';
import {localServer} from '../server/local.mjs';

const app=process.env.CARAVAN_TEST_URL?null:localServer(':memory:');
const browser=await (process.env.CARAVAN_BROWSER==='webkit'?webkit:chromium).launch({headless:true});
const errors=[];
const button=(p,act)=>p.locator('[data-do="'+act+'"]:visible').first();
const click=(p,act)=>button(p,act).click();
const stage=(p,name)=>p.waitForFunction(name=>net.current?.stage===name&&!net.busy&&!net.offline,name);
const screen=async(p,name)=>{
  if(process.env.CARAVAN_SCREENSHOTS)await p.screenshot({path:process.env.CARAVAN_SCREENSHOTS+'/'+name+'.png'});
};
async function createPage(width,height,phone=false){
  const p=await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone,reducedMotion:'reduce'});
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>errors.push(e.message));
  return p;
}
async function bounds(p){
  const fit=await p.evaluate(()=>{
    const a=document.querySelector('.market-lot'),b=document.querySelector('[data-do="market-take"]');
    return [document.body.scrollWidth<=innerWidth,a.getBoundingClientRect().top>=0,b.getBoundingClientRect().bottom<=innerHeight+1];
  });
  assert.deepEqual(fit,[true,true,true]);
}
async function take(p,count){
  await p.waitForSelector('.market-lot:enabled');
  const free=p.locator('.market-lot:enabled');
  assert.equal(await free.count(),5-count%3);
  assert.equal(await button(p,'market-take').isDisabled(),true);
  await free.first().click();
  assert.equal(await free.first().getAttribute('aria-pressed'),'true');
  await click(p,'market-take');
}
async function exerciseSolo(p,url){
  await p.goto(url);
  await click(p,'practice');
  await p.locator('[data-level="3"]').click();
  await click(p,'mode-market');
  await click(p,'new');
  await p.waitForSelector('.market-floor');
  await bounds(p);
  const first=await p.evaluate(()=>soloMarket.market.first);
  for(let i=0;i<6;i++){
    const n=2*i+first;
    await p.waitForSelector('.market-lot:enabled');
    if(i===1){
      const saved=await p.evaluate(()=>localStorage.getItem('caravan.game.v3'));
      await p.reload();
      await click(p,'resume');
      await p.waitForSelector('.market-lot:enabled');
      assert.equal(await p.evaluate(()=>localStorage.getItem('caravan.game.v3')),saved);
      await click(p,'market-list');
      await p.waitForSelector('dialog[open] .lineups');
      await click(p,'dismiss');
    }
    await take(p,n);
  }
  await p.waitForSelector('.review .lineups');
  const locked=await p.locator('.review .lineups').innerText();
  const before=await p.evaluate(()=>M.decks(soloMarket.market).map(R.composition));
  const code=await p.locator('.review #export-code').inputValue();
  assert.deepEqual(await p.evaluate(code=>R.composition(R.readDeckCode(code)),code),before[0]);
  await click(p,'home');await click(p,'resume');
  await click(p,'market-start');
  await p.waitForFunction(()=>g?.level===3&&active());
  assert.deepEqual(await p.evaluate(()=>g.decks.map(R.composition)),before);
  await click(p,'lineups');
  assert.equal(await p.locator('dialog[open] .lineups').innerText(),locked);
  assert.equal(await p.locator('dialog[open] #export-code').inputValue(),code);
  await click(p,'dismiss');
  const id=await p.evaluate(()=>choices[0].id);
  await p.locator('[data-hand="'+id+'"]').click();await p.locator('[data-move]').first().click();
  await p.waitForFunction(()=>g.step>=2&&active());
  await click(p,'home');await p.reload();await click(p,'resume');
  await p.waitForFunction(n=>g?.marketFirst===n&&g.step>=2,first);
  await click(p,'home');
  return p.evaluate(()=>localStorage.getItem('caravan.game.v3'));
}
try{
  if(app){app.listen(0,'127.0.0.1');await once(app,'listening')}
  const url=process.env.CARAVAN_TEST_URL||'http://127.0.0.1:'+app.address().port+'/';
  const host=await createPage(1366,768),guest=await createPage(375,812,true);
  const players=[host,guest],both=fn=>Promise.all(players.map(fn));
  const frozen=await exerciseSolo(host,url);
  console.log('单人轮选、刷新续选、锁定牌组、交替出牌与读档通过。');
  if(!url.startsWith('file:')){
    await click(host,'multiplayer');
    await click(host,'mode-market');
    assert.equal(await host.isVisible('#room-deck'),false);
    await host.selectOption('#room-clock','30');
    await host.fill('#player-name','公路旅人');
    await click(host,'host-room');
    await stage(host,'waiting');
    const link=await host.inputValue('#invite-url');
    await guest.goto(link);
    await guest.waitForFunction(()=>document.querySelector('#room-mode-info')?.textContent.includes('公路集市'));
    assert.equal(await guest.isVisible('#room-deck'),false);
    await guest.fill('#player-name','沙漠来客');
    await click(guest,'join-room');
    await both(p=>stage(p,'brief'));
    await screen(guest,'market-brief');
    await both(p=>click(p,'draft-ready'));
    await both(p=>stage(p,'draft'));
    const first=await host.evaluate(()=>net.current.market.first);
    await both(bounds);
    for(let i=0;i<12;i++){
      const p=players[first^(i%2)];
      await both(q=>q.waitForFunction(n=>net.current?.market?.step===n&&!net.busy,i));
      const [a,b]=await both(q=>q.evaluate(()=>net.current.market));
      assert.equal(a.turn,1-b.turn);
      assert.deepEqual(a.selected,b.selected.slice().reverse());
      assert.deepEqual(a.offers.map(x=>x.cards),b.offers.map(x=>x.cards));
      assert.equal('stalls' in a,false);
      assert.equal(await players[1-a.turn].locator('.market-lot:enabled').count(),0);
      if(i===1){
        await p.reload();
        await stage(p,'draft');
        await click(p,'market-list');
        await p.waitForSelector('dialog[open] #market-list-time');
        await click(p,'dismiss');
      }
      if(i===2)await both((q,j)=>screen(q,j?'market-mobile':'market-desktop'));
      if(i===3&&process.env.CARAVAN_TIMEOUT_TEST){
        await p.waitForFunction(()=>net.current?.market?.step===4,null,{timeout:30000});
        assert.equal(await p.evaluate(()=>net.current.market.history[3].automatic),true);
      }else await take(p,i);
    }
    await both(p=>stage(p,'review'));
    const [a,b]=await both(p=>p.evaluate(()=>net.current.lineups));
    assert.deepEqual(a,b.slice().reverse());
    await screen(host,'market-review');
    await screen(guest,'market-review-phone');
    await both(q=>q.evaluate(()=>document.querySelector('[data-do=ready]').getBoundingClientRect().bottom<=innerHeight+1).then(fit=>assert.ok(fit,'ready button must be visible')));
    await both(p=>click(p,'ready'));
    await both(p=>stage(p,'playing'));
    const starter=await host.evaluate(()=>g.starter);
    const p=players[starter],other=players[1-starter];
    const id=await p.evaluate(()=>choices[0].id);
    await p.locator('[data-hand="'+id+'"]').click();await p.locator('[data-move]').first().click();
    await both(q=>q.waitForFunction(()=>g?.step===1&&!net.busy));
    for(const [seat,q] of players.entries()){
      assert.deepEqual(await q.evaluate(()=>net.current.extensions),[2,2]);
      assert.deepEqual(await q.evaluate(()=>net.current.lineups),seat?b:a);
      assert.ok(await q.evaluate(()=>g.hand[1].every(x=>x===null)&&g.draw.flat().every(x=>x===null)&&!g.decks));
    }
    await click(p,'ask-undo');await click(p,'accept');
    await click(other,'undo-yes');
    await both(q=>q.waitForFunction(()=>g?.step===0&&net.current.undo.usedBy!==null));
    await click(host,'room-info');await click(host,'resign');await click(host,'accept');
    await both(q=>stage(q,'finished'));
    await both(q=>click(q,'rematch'));
    await both(q=>stage(q,'draft'));
    assert.equal(await host.evaluate(()=>net.current.market.turn),1-first);
    assert.equal(await host.evaluate(()=>localStorage.getItem('caravan.game.v3')),frozen);
    await click(host,'market-room');await click(host,'close-room');await click(host,'accept');
    await both(q=>q.waitForFunction(()=>!net.current&&page==='home'));
    console.log('两人入座、12 次选包、重连、核对、出牌、悔牌、再战换先与关闭房间通过。');
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();
  if(app?.listening)app.close();
}
