'use strict';
// One reusable player streams one local track at a time. No third-party
// requests, microphone, external player or preloading before interaction.
// Original publication and recording information in assets/radio/README.md.
function makeHarborRadio(mixer,onChange){
 const tracks=[
   {id:'moments',title:'Pleasant Moments',name:'闲暇时光',artist:'Scott Joplin',year:1916},
   {id:'aloha',title:'Aloha ʻOe',name:'海湾告别',artist:'William Smith & Walter K. Kolomoku',year:1915},
   {id:'buffalo',title:'The Buffalo Rag',name:'水牛城拉格',artist:'Vess L. Ossman',year:1906}
 ];
 let unlocked=false,enabled=false,level=0,index=0,player=null,strip=null;
 let quiet=false,settling=false,restore=0,attempt=0,loading=false,failed=0;
 const wanted=()=>unlocked&&enabled&&level>0&&!document.hidden;
 const playing=()=>!!player&&!player.paused&&wanted();
 function gain(fade=.08){
   if(!player)return;
   const amount=wanted()?level**1.34*(quiet||settling?.32:1):0;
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
   player.addEventListener('playing',()=>{failed=0;onChange()});
   player.addEventListener('pause',onChange);
   player.addEventListener('ended',()=>next(false));
   player.addEventListener('error',()=>{
     loading=false;
     if(++failed<tracks.length&&wanted())next(false);
     else onChange();
   });
 }
 function update(){
   if(!wanted()){
     attempt++;loading=false;
     player?.pause();
     gain();onChange();return;
   }
   if(failed>=tracks.length)return;
   if(!player)create();
   if(!player.getAttribute('src'))player.src='assets/radio/'+tracks[index].id+'.mp3';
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
 function next(manual=true){
   if(manual)failed=0;
   index=(index+1)%tracks.length;
   attempt++;loading=false;
   if(player){player.pause();player.src='assets/radio/'+tracks[index].id+'.mp3'}
   update();onChange();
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
 return {configure,unlock,next,settle,warning,get track(){return tracks[index]},
   get playing(){return playing()},get unavailable(){return failed>=tracks.length}};
}
