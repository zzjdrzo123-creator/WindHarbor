'use strict';
// A station is a single long-form recording. Keep it on the same media
// element across menus, games and rounds. No audio loads before interaction.
function makeHarborRadio(mixer,onChange,onProgress=()=>{}){
 const tracks=[
   {id:'moments',title:'Pleasant Moments',name:'闲暇时光',artist:'Scott Joplin',year:1916},
   {id:'aloha',title:'Aloha ʻOe',name:'海湾告别',artist:'William Smith & Walter K. Kolomoku',year:1915},
   {id:'buffalo',title:'The Buffalo Rag',name:'水牛城拉格',artist:'Vess L. Ossman',year:1906}
 ];
 const title=document.querySelector('meta[name="windharbor-radio"]')?.content;
 const station=title?{id:'station',title,name:title}:null;
 let broadcast=!!station;
 const track=()=>broadcast?station:tracks[index];
 const unavailable=()=>failed>=(broadcast?1:tracks.length);
 const duration=()=>Number.isFinite(player?.duration)?player.duration:0;
 function source(){
   player.loop=broadcast;
   player.src=broadcast?'assets/radio/station.m4a':'assets/radio/'+tracks[index].id+'.mp3';
 }
 let unlocked=false,enabled=false,level=0,index=0,player=null,strip=null;
 let quiet=false,settling=false,restore=0,attempt=0,loading=false,failed=0;
 const wanted=()=>unlocked&&enabled&&level>0&&!document.hidden;
 const playing=()=>!!player&&!player.paused&&wanted();
 function gain(fade=.08){
   if(!player)return;
   // Match the louder station to the music library at playback only.
   const trim=broadcast?.55:1;
   const amount=wanted()?level**1.34*trim*(quiet||settling?.32:1):0;
   if(strip){
     const now=strip.context.currentTime;
     strip.gain.cancelScheduledValues(now);
     strip.gain.setTargetAtTime(amount,now,fade);
   }else{
     try{player.volume=amount}catch{/* Device controlled volume. */}
   }
 }
 function create(){
   player=new Audio();
   player.preload='none';
   try{strip=mixer.radioBus(player)}catch{/* Keep unprocessed playback. */}
   player.addEventListener('playing',()=>{loading=false;failed=0;onChange()});
   player.addEventListener('pause',onChange);
   // Native loop avoids a playlist transition on the last frame. The
   // ended handler is a fallback for engines that still dispatch ended.
   player.addEventListener('ended',()=>{
     if(!broadcast){next(false);return}
     if(player.ended){player.currentTime=0;update()}
   });
   // Some WebKit media backends rewind at the loop point but pause
   // without dispatching ended. Never override mute or a hidden page.
   player.addEventListener('seeked',()=>{
     if(broadcast&&player.loop&&player.paused&&player.currentTime<.25&&wanted())update();
   });
   for(const event of ['loadedmetadata','timeupdate','durationchange','emptied'])
     player.addEventListener(event,()=>{if(broadcast)onProgress()});
   player.addEventListener('error',()=>{
     if(!player.error)return;
     loading=false;failed++;
     if(!unavailable()&&wanted())next(false);
     else onChange();
   });
 }
 function update(){
   if(!wanted()){
     attempt++;loading=false;
     player?.pause();
     gain();onChange();return;
   }
   if(unavailable()){onChange();return}
   if(!player)create();
   if(!player.getAttribute('src')||player.error)source();
   const paused=player.paused;
   gain(paused?.21:.06);
   if(!paused||loading)return;
   const token=++attempt;
   loading=true;
   if(strip)mixer.prime();
   player.play().catch(()=>{/* A new gesture can retry blocked playback. */})
     .finally(()=>{if(token===attempt){loading=false;onChange()}});
 }
 function configure(on,volume){
   if(!enabled&&on)failed=0;
   enabled=on;level=Math.min(1,Math.max(0,volume/100));
   update();
 }
 function unlock(){
   if(!unlocked||enabled&&player?.paused&&!loading){
     unlocked=true;update();
   }
 }
 function changeSource(){
   attempt++;loading=false;
   if(player){player.pause();source()}
   update();onChange();
 }
 function next(manual=true){
   if(manual)failed=0;
   if(broadcast){
     if(!player||player.error)changeSource();
     else{seek(0);update()}
     return;
   }
   index=(index+1)%tracks.length;
   changeSource();
 }
 function switchSource(){
   if(!station)return;
   failed=0;broadcast=!broadcast;
   changeSource();
 }
 function seek(time){
   if(!broadcast||!duration()||!Number.isFinite(time))return;
   player.currentTime=Math.max(0,Math.min(time,duration()));
   onProgress();
 }
 // Ease the radio down for the player's final five seconds and the
 // settlement bell. Neither duck changes the saved listening volume.
 function warning(on){
   if(on===quiet)return;
   quiet=on;gain(on?.04:.24);
 }
 function settle(){
   clearTimeout(restore);
   settling=true;gain(.035);
   restore=setTimeout(()=>{settling=false;gain(.3)},1700);
 }
 document.addEventListener('visibilitychange',update);
 window.addEventListener('pagehide',()=>player?.pause());
 window.addEventListener('pageshow',update);
 return {configure,unlock,next,switchSource,seek,settle,warning,hasStation:!!station,
   get broadcast(){return broadcast},get track(){return track()},
   get duration(){return duration()},get position(){return player?.currentTime||0},
   get playing(){return playing()},get unavailable(){return unavailable()}};
}
