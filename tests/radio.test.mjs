import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {audioRange} from '../server/static.mjs';

const code=readFileSync(new URL('../radio.js',import.meta.url),'utf8');
function fixture(bundled=true){
  const document=new EventTarget(),window=new EventTarget(),players=[];
  document.querySelector=()=>bundled?{content:'新维加斯电台'}:null;
  class Audio extends EventTarget {
    paused=true;
    duration=3928.096;
    currentTime=0;
    history=[];
    constructor(){super();players.push(this)}
    set src(value){this.history.push(value);this.error=null;this.currentTime=0}
    get src(){return this.history.at(-1)}
    getAttribute(name){return this[name]}
    pause(){this.paused=true}
    async play(){this.paused=false;this.dispatchEvent(new Event('playing'))}
  }
  const create=runInNewContext(code+'\nmakeCaravanRadio',{Audio,document,window,setTimeout,clearTimeout});
  const radio=create({radioBus(){return null}},()=>{});
  radio.configure(true,32);
  assert.equal(players.length,0,'wait for a trusted user interaction');
  radio.unlock();
  return {radio,players,player:players[0],document};
}

test('整段广播只使用一个播放器，切换设置与倒数不会换曲或重新载入',()=>{
  const {radio,player,players,document}=fixture();
  assert.equal(radio.track.id,'station');
  assert.equal(player.loop,true);
  radio.seek(1536.75);
  const gain=player.volume;
  radio.warning(true);assert.ok(player.volume<gain);
  radio.warning(false);assert.equal(player.volume,gain);
  radio.configure(true,40);
  document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(player.paused,true);
  document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(radio.playing,true);
  assert.equal(radio.position,1536.75);
  radio.next();
  assert.equal(radio.position,0);
  assert.equal(players.length,1);
  assert.deepEqual(player.history,['assets/radio/station.m4a']);
});

test('处理浏览器归零后暂停和常规 ended，两种路径均保留同一音轨并尊重静音',()=>{
  const {radio,player,document}=fixture();
  player.pause();player.currentTime=0;player.dispatchEvent(new Event('seeked'));
  assert.equal(radio.playing,true);
  radio.configure(false,32);player.dispatchEvent(new Event('seeked'));
  assert.equal(player.paused,true);
  document.hidden=true;radio.configure(true,32);player.dispatchEvent(new Event('seeked'));
  assert.equal(player.paused,true);
  document.hidden=false;document.dispatchEvent(new Event('visibilitychange'));
  player.ended=true;player.currentTime=player.duration;player.pause();player.dispatchEvent(new Event('ended'));
  assert.equal(radio.position,0);assert.equal(radio.playing,true);
  assert.deepEqual(player.history,['assets/radio/station.m4a']);
});

test('读取电台失败不跳到别的歌，可重试或手动切回怀旧歌单',()=>{
  const {radio,player,players}=fixture();
  player.pause();player.error={code:2};player.dispatchEvent(new Event('error'));
  assert.equal(radio.unavailable,true);
  assert.equal(radio.track.id,'station');
  radio.next();
  assert.equal(radio.playing,true);assert.equal(radio.unavailable,false);
  radio.switchSource();
  assert.equal(player.loop,false);assert.equal(radio.track.id,'moments');
  player.dispatchEvent(new Event('ended'));
  assert.equal(radio.track.id,'aloha');
  radio.switchSource();
  assert.equal(radio.track.id,'station');assert.equal(player.loop,true);
  assert.equal(players.length,1);
});

test('普通源码没有电台文件时仍按原来的顺序轮播三首历史录音',()=>{
  const {radio,player}=fixture(false);
  assert.equal(radio.hasStation,false);
  assert.equal(player.loop,false);
  for(const id of ['moments','aloha','buffalo','moments']){
    assert.equal(radio.track.id,id);
    player.dispatchEvent(new Event('ended'));
  }
  assert.ok(player.history.every(src=>src.endsWith('.mp3')));
});

test('长音轨支持首尾、后缀和越界读取，HEAD 不读取正文',()=>{
  const size=32856933;
  const interval=(range,method='GET')=>audioRange(new Request('https://example.test/radio',{method,headers:{range}}),size);
  for(const [range,first,last] of [['bytes=0-1',0,1],['bytes=20000000-20000031',20000000,20000031],
    ['bytes=-12',size-12,size-1],['bytes=32856932-',size-1,size-1]]){
    const result=interval(range);
    assert.equal(result.status,206);assert.equal(result.first,first);assert.equal(result.last,last);
    assert.equal(result.headers['Content-Length'],String(last-first+1));
  }
  assert.equal(interval('bytes=0-1','HEAD').headers['Content-Length'],String(size));
  assert.equal(interval('bytes='+size+'-').status,416);
});
