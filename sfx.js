'use strict';
// Original Sound foley in assets/sound. The extra short envelopes are
// table resonance, air and the escapement of a pocket watch.
function makeTableAudio(){
 const names=['riffle','chips','glass','stamp','bell','flick','sweep'];
 const clips=new Map(),playing=new Set(),htmlPlaying=new Set();
 const local=location.protocol==='file:';
 const mediaOnly=!(window.AudioContext||window.webkitAudioContext);
 let ctx,bus,limit,noise,started=false,level=.68;
 const clamp=n=>Math.min(1,Math.max(0,n));
 function load(){
   if(started)return;
   started=true;
   names.forEach(name=>{
     const url='assets/sound/'+name+'.mp3';
     if(local||mediaOnly){
       const el=new Audio(url);el.preload='auto';clips.set(name,el);
       return;
     }
     fetch(url).then(r=>{
       if(!r.ok)throw Error('sound unavailable');
       return r.arrayBuffer();
     }).then(bytes=>ctx.decodeAudioData(bytes)).then(buf=>clips.set(name,buf)).catch(()=>{});
   });
 }
 function volume(n){
   level=clamp(n/100);
   if(bus)bus.gain.setTargetAtTime(level**1.45,ctx.currentTime,.012);
   for(const el of htmlPlaying)el.volume=clamp(el.baseGain*level**1.45);
 }
 function hush(){
   for(const el of htmlPlaying){clearTimeout(el.begin);clearTimeout(el.cut);el.pause()}
   htmlPlaying.clear();
   for(const node of playing){try{node.stop()}catch{}}
   playing.clear();
 }
 function start(){
   if(!ctx){
     const Context=window.AudioContext||window.webkitAudioContext;
     if(!Context)return false;
     ctx=new Context({latencyHint:'interactive'});
     bus=ctx.createGain();bus.gain.value=level**1.45;
     limit=ctx.createDynamicsCompressor();
     limit.threshold.value=-13;limit.knee.value=10;limit.ratio.value=4;limit.attack.value=.003;limit.release.value=.16;
     bus.connect(limit);limit.connect(ctx.destination);
     noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.85),ctx.sampleRate);
     const samples=noise.getChannelData(0);
     for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
     load();
   }
   if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});
   return true;
 }
 function direct(id,gain,rate=1,delay=0,duration=0){
   const el=clips.get(id)?.cloneNode();
   if(!el)return;
   el.baseGain=gain;el.volume=clamp(gain*level**1.45);
   el.preservesPitch=false;el.playbackRate=rate;htmlPlaying.add(el);
   const done=()=>{clearTimeout(el.cut);htmlPlaying.delete(el)};
   el.onended=el.onerror=done;
   const begin=()=>el.play().then(()=>{
     if(duration)el.cut=setTimeout(()=>{el.pause();done()},duration);
   }).catch(done);
   if(delay)el.begin=setTimeout(begin,delay*1000);else begin();
 }
 function mediaCue(kind){
   load();
   const cue={
     shuffle:['riffle',.6,1.22],jack:['sweep',.48,1.65],queen:['glass',.48,1.17],
     king:['stamp',.55,1.19],joker:['sweep',.56,.88],clear:['sweep',.43,1.19],
     win:['bell',.64,.98,.2],loss:['stamp',.33,.78],discard:['flick',.23,.8],
     tick:['flick',.5,1.75,0,80],claim:['chips',.39,1.13],room:['bell',.35,1.19],
     tap:['flick',.15,1.7,0,95],flip:['flick',.25,1.32]
   }[kind]||['flick',.57];
   direct(...cue);
   if(kind==='king'||kind==='win')direct('chips',.4,.9,.13);
   if(kind==='joker')direct('glass',.4,.72,.22);
 }
 function play(kind,position=0){
   try{
     if(!level||document.hidden)return;
     if(mediaOnly){mediaCue(kind);return}
     if(!start())return;
     const pan=Math.max(-.85,Math.min(.85,position)),now=ctx.currentTime+.006;
     // Separate strips let a port at the left and one at the right sound
     // distinct even when a single Joker affects the whole table.
     function connect(source,output,delay,duration,volume,release=0){
       const t=now+delay,v=ctx.createGain();
       if(release){
         v.gain.setValueAtTime(.0001,t);
         v.gain.exponentialRampToValueAtTime(volume,t+Math.min(.006,duration*.1));
         v.gain.exponentialRampToValueAtTime(.0001,t+duration);
       }else v.gain.value=volume;
       output.connect(v);
       if(pan&&ctx.createStereoPanner){
         const side=ctx.createStereoPanner();side.pan.value=pan;v.connect(side);side.connect(bus);
       }else v.connect(bus);
       playing.add(source);
       source.onended=()=>{playing.delete(source);source.disconnect();v.disconnect()};
       source.start(t);
       if(duration)source.stop(t+duration+.005);
     }
     function hit(from,to,duration,amp,delay=0){
       const osc=ctx.createOscillator();
       osc.frequency.setValueAtTime(from,now+delay);
       osc.frequency.exponentialRampToValueAtTime(to,now+delay+duration);
       connect(osc,osc,delay,duration,amp,1);
     }
     function air(hz,end,duration,amp,delay=0){
       const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
       src.buffer=noise;src.connect(filter);filter.type='bandpass';filter.Q.value=.82;
       filter.frequency.setValueAtTime(hz,now+delay);filter.frequency.exponentialRampToValueAtTime(end,now+delay+duration);
       connect(src,filter,delay,duration,amp,1);
     }
     function sample(id,gain,rate=1,delay=0){
       const raw=clips.get(id);
       if(!raw)return;
       if(local){direct(id,gain,rate,delay);return}
       const node=ctx.createBufferSource();node.buffer=raw;node.playbackRate.value=rate;
       connect(node,node,delay,0,gain);
     }
     const vary=1+(Math.random()-.5)*.1;
     switch(kind){
       case 'tick':
         air(4500,2400,.065,.2);hit(1730,1060,.05,.10);hit(580,310,.03,.052,.033);break;
       case 'shuffle':
         sample('riffle',.6,1.22);air(940,5500,.42,.17);hit(128,48,.23,.12,.08);break;
       case 'open':
       case 'drop':
         air(4000,680,.125,.15);sample('flick',.57,vary,.10);hit(184,67,.185,.25,.134);break;
       case 'jack':
         air(950,7300,.245,.39);sample('sweep',.48,1.68,.06);sample('flick',.31,1.35,.16);break;
       case 'queen':
         air(2400,490,.27,.17);air(640,5200,.4,.14,.13);sample('glass',.48,1.17,.07);break;
       case 'king':
         sample('stamp',.55,1.19,.05);hit(173,39,.44,.39,.14);sample('chips',.38,.88,.19);break;
       case 'joker':
         sample('sweep',.56,.88);air(880,4700,.63,.37,.09);hit(133,30,.66,.34,.12);
         sample('glass',.4,.72,.22);break;
       case 'clear':
         sample('sweep',.43,1.19);air(3700,620,.27,.23);break;
       case 'discard':
         air(1900,490,.22,.20);sample('flick',.23,.8,.06);break;
       case 'claim':
         sample('chips',.37,1.13,.04);sample('bell',.18,1.47,.13);break;
       case 'win':
         sample('stamp',.32,.96);sample('chips',.52,1,.11);sample('chips',.41,.86,.32);
         hit(128,44,.49,.22,.08);sample('bell',.64,.98,.21);sample('glass',.22,.9,.38);break;
       case 'loss':
         sample('stamp',.33,.78);air(820,240,.6,.12,.07);hit(110,36,.57,.22,.11);break;
       case 'flip':
         air(2600,8100,.085,.12);sample('flick',.25,1.32*vary);break;
       case 'room':
         sample('chips',.26,1.12);sample('bell',.35,1.19,.08);break;
       default:
         hit(520,168,.068,.15);air(2300,1100,.057,.105);
     }
   }catch{/* Sound is optional, including on browsers with autoplay restrictions. */}
 }
 // Music has its own gain, sharing only the final peak limiter. Under
 // file:// the element plays directly to avoid opaque-origin Web Audio.
 function radioBus(player){
   if(local||!start()||!ctx.createMediaElementSource)return null;
   const strip=ctx.createGain();
   strip.gain.value=0;
   ctx.createMediaElementSource(player).connect(strip);
   strip.connect(limit);
   return strip;
 }
 return {volume,hush,play,radioBus,prime:()=>{try{start()}catch{}}};
}
