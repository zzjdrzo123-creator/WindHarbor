'use strict';
/* A single transparent layer is present only during a flourish. Motion is
   time-based so particles travel the same distance on a 60 or 120 Hz screen. */
function makeCaravanEffects(R){
 const tau=Math.PI*2,random=(lo,hi)=>lo+Math.random()*(hi-lo);
 const point=r=>({x:r.left+r.width/2,y:r.top+r.height/2});
 const bounds=el=>el?.getBoundingClientRect();
 const byId=(side,id)=>document.querySelector('[data-placed="'+side+'-'+id+'"]');
 let surface,ctx,frame=0,items=[],lastAward=null;
 const pending=new Set(),decorations=new Set();
 const colors=['#fff6cf','#ffbb56','#ec8137','#f6d798'];
 function after(ms,fn){
   if(!ms){fn();return}
   const task=setTimeout(()=>{pending.delete(task);fn()},ms);
   pending.add(task);
 }
 function clear(){
   for(const id of pending)clearTimeout(id);
   pending.clear();
   for(const el of decorations)el.remove();
   decorations.clear();
   cancelAnimationFrame(frame);frame=0;items=[];
   surface?.remove();surface=ctx=null;
 }
 function decorate(el,frames,options){
   decorations.add(el);
   document.body.append(el);
   const remove=()=>{decorations.delete(el);el.remove()};
   if(!el.animate){remove();return}
   const a=el.animate(frames,options);a.onfinish=a.oncancel=remove;
 }
 function canvas(){
   if(surface)return;
   const dpr=Math.min(2,devicePixelRatio||1,2000/Math.max(innerWidth,innerHeight));
   surface=document.createElement('canvas');surface.className='spark-layer';
   surface.setAttribute('aria-hidden','true');
   surface.width=Math.round(innerWidth*dpr);surface.height=Math.round(innerHeight*dpr);
   document.body.append(surface);
   ctx=surface.getContext('2d');ctx.scale(dpr,dpr);
 }
 function push(p){
   if(document.hidden||items.length>175)return;
   canvas();
   items.push({...p,born:performance.now()+(p.lag||0)});
   if(!frame)frame=requestAnimationFrame(draw);
 }
 // Each chip has an edge, inlaid stripes and two engraved rings. Face
 // foreshortening and a moving bevel follow its rotation in flight.
 function chip(p,elapsed){
   const c=ctx,r=p.size,tilt=Math.cos(p.start+elapsed*p.spin);
   const half=Math.max(.08,Math.abs(tilt));
   const hue=p.hue;
   c.save();c.rotate(p.start+elapsed*2.8);c.scale(1,half);
   c.fillStyle='#55341c';c.beginPath();c.arc(0,r*.18/half,r,0,tau);c.fill();
   const foil=c.createLinearGradient(-r,-r,r,r);
   foil.addColorStop(0,'#fff3af');foil.addColorStop(.28,hue);foil.addColorStop(.7,hue);foil.addColorStop(1,'#8d562f');
   c.fillStyle=foil;c.beginPath();c.arc(0,0,r,0,tau);c.fill();
   c.strokeStyle='#ffdf92';c.lineWidth=r*.065;c.stroke();
   c.strokeStyle='#fff0c7';c.lineWidth=r*.25;
   for(let i=0;i<8;i++){c.beginPath();c.arc(0,0,r*.84,i*tau/8,i*tau/8+.32);c.stroke()}
   c.lineWidth=r*.06;c.beginPath();c.arc(0,0,r*.58,0,tau);c.stroke();
   c.rotate(.77);c.fillStyle='#ffedac';c.fillRect(-r*.2,-r*.2,r*.4,r*.4);c.restore();
 }
 function draw(now){
   frame=0;
   ctx.clearRect(0,0,surface.width*2,surface.height*2);
   items=items.filter(p=>{
     const t=(now-p.born)/p.life;
     if(t<0)return true;
     if(t>=1)return false;
     const dt=t*p.life/1000,fade=Math.min(1,(1-t)*3);
     ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=fade;
     if(p.type==='chip'){
       const rise=p.vy*dt+730*dt*dt;
       if(p.above)ctx.globalAlpha*=Math.max(0,Math.min(1,1-rise/15));
       ctx.translate(p.vx*dt,rise);chip(p,dt);
     }else{
       ctx.globalCompositeOperation='lighter';
       if(p.type==='arc'){
         const r=p.size*(.34+.74*(1-(1-t)**3));
         ctx.rotate(p.angle+p.twist*(1-(1-t)**2));ctx.scale(1,p.scale);
         ctx.strokeStyle=p.hue;ctx.globalAlpha=.82*(1-t);
         ctx.shadowColor=p.hue;ctx.shadowBlur=10;
         ctx.lineWidth=1+2.5*(1-t);
         ctx.beginPath();ctx.arc(0,0,r,0,p.span);ctx.stroke();
       }else if(p.type==='slash'){
         ctx.rotate(-.62);const w=p.size*(.44+.93*t);
         ctx.globalAlpha=(1-t)**1.8;
         const ray=ctx.createLinearGradient(-w,0,w,0);
         ray.addColorStop(0,'#ff845400');ray.addColorStop(.5,'#ffeddf');ray.addColorStop(1,'#ff743100');
         ctx.fillStyle=ray;ctx.shadowColor='#ff7845';ctx.shadowBlur=14;
         ctx.fillRect(-w,-2,w*2,5*(1-t));
       }else{
         const travel=(1-Math.exp(-dt*3))/3;
         ctx.translate(p.vx*travel,p.vy*travel+p.gravity*dt*dt);
         ctx.rotate(p.angle+p.spin*dt);ctx.globalAlpha=Math.sin(Math.PI*(.16+.84*t))*.82;
         ctx.fillStyle=p.hue;
         const s=p.size*(1-t*.65);
         ctx.fillRect(-s/2,-s,s,2*s);
         if(p.star){ctx.fillRect(-s,-s/3,2*s,s*.66)}
       }
     }
     ctx.restore();return true;
   });
   if(items.length)frame=requestAnimationFrame(draw);
   else{surface.remove();surface=ctx=null}
 }
 function burst(pos,num,palette=colors,strength=1){
   for(let i=0;i<num;i++){
     const angle=random(0,tau),speed=random(70,440)*strength;
     push({...pos,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-70,gravity:random(90,340),
       hue:palette[i%palette.length],angle,spin:random(-9,9),star:i%4===0,size:random(.7,2.4),
       life:random(270,690),lag:random(0,48)});
   }
 }
 function arc(pos,size,hue,turn=0,lag=0){
   push({...pos,type:'arc',size,hue,angle:turn>0?-1.2:2.5,twist:turn,scale:turn?.64:.88,span:turn?4.4:tau,
     life:turn?650:440,lag});
 }
 function toss(pos,count,above){
   for(let i=0;i<count;i++){
     const dir=above?(Math.random()<.5?1:-1):pos.x<innerWidth/2?-1:1;
     push({...pos,above,type:'chip',size:random(7,13),start:random(0,tau),spin:random(-14,14),
       vx:dir*random(26,Math.min(innerWidth*.35,385)),vy:-random(235,550),
       hue:['#d5912f','#217965','#9e3033'][i%3],life:random(630,990),lag:random(0,170)});
   }
 }
 function capture(before,next,m,motion){
   const ghosts=[],target=before.board[m.t]?.[m.i]?.[m.k];
   const original=target?bounds(byId(m.t,target.id)):null;
   if(motion){
     for(let side=0;side<2;side++)for(let i=0;i<3;i++){
       const ids=new Set(next.board[side][i].map(c=>c.id));
       for(const c of before.board[side][i]){
         if(ids.has(c.id)||ghosts.length>=12)continue;
         const el=byId(side,c.id),box=bounds(el);
         if(!box?.width)continue;
         const copy=el.cloneNode(true);
         for(const attr of ['data-placed','data-move','role','title','tabindex'])copy.removeAttribute(attr);
         copy.setAttribute('aria-hidden','true');
         copy.className='card wake-card';
         if(getComputedStyle(el.querySelector('.face')).display==='none')copy.classList.add('tiny');
         ghosts.push({box,copy});
       }
     }
   }
   return {ghosts,target,original};
 }
 function lift(ghosts,center,kind,delay){
   for(const [index,{box,copy}] of ghosts.entries()){
     Object.assign(copy.style,{left:box.x+'px',top:box.y+'px',width:box.width+'px',height:box.height+'px'});
     const home=point(box),toward=kind==='joker';
     const x=toward?center.x-home.x:random(-65,65);
     const y=toward?center.y-home.y:-box.height*.9;
     const settle=kind==='jack'?-22:random(-24,24);
     decorate(copy,[
       {opacity:1,transform:'none'},
       {opacity:1,transform:'translate(0,-12%) rotate('+settle+'deg) scale(1.06)',filter:'brightness(1.35)',offset:.30},
       {opacity:0,transform:'translate('+x+'px,'+y+'px) rotate('+(toward?190:settle*2)+'deg) scale('+(toward?.06:.64)+')',filter:'brightness(.8)'}
     ],{delay:delay+index*16,duration:toward?480:330,easing:'cubic-bezier(.46,.01,.34,1)',fill:'backwards'});
   }
 }
 function caption(pos,label,hue,delay=0){
   const el=document.createElement('span');
   el.className='impact-label';el.textContent=label;el.setAttribute('aria-hidden','true');
   el.style.color=hue;
   el.style.left=pos.x+'px';
   el.style.top=Math.max(60,pos.y)+'px';
   decorate(el,[{opacity:0,transform:'translate(-50%,-15%) scale(.65)'},
     {opacity:1,transform:'translate(-50%,-76%) scale(1.12)',offset:.18},
     {opacity:1,transform:'translate(-50%,-110%) scale(1)',offset:.66},
     {opacity:0,transform:'translate(-50%,-160%) scale(.97)'}],{duration:810,delay,easing:'ease-out',fill:'backwards'});
   const margin=el.offsetWidth*.57+4;
   el.style.left=Math.min(innerWidth-margin,Math.max(margin,pos.x))+'px';
 }
 function move(before,next,m,snap,opts,sound){
   const rank=R.pool[m.id]?.r;
   const kind=m.kind==='clear'||m.kind==='discard'?m.kind:({11:'jack',12:'queen',13:'king',14:'joker'})[rank]||'drop';
   const pan=(m.i-1)*.38,pace=opts.fast?.53:1;
   const delay=opts.motion&&m.i>=0?Math.round((kind==='drop'?140:175)*pace):0;
   if(m.i<0){sound(kind);return}
   const ordinary=kind==='drop',changed=R.ports.filter((_,i)=>R.leader(next.board,i)!==-1&&R.leader(next.board,i)!==R.leader(before.board,i));
   sound(kind,pan);
   if(changed.length&&!R.done(next))after(delay,()=>sound('claim',pan));
   if(!opts.motion||document.hidden)return;
   const lane=document.getElementById('lane-'+m.t+'-'+m.i);
   if(!lane)return;
   const el=ordinary?byId(m.t,m.id):snap.target&&byId(m.t,snap.target.id);
   const targetRect=bounds(el)||snap.original||bounds(lane.querySelector('.lane-cards'));
   const pos=point(targetRect),size=Math.min(114,Math.max(38,targetRect.width*.74));
   lift(snap.ghosts,pos,kind,delay);
   after(delay,()=>{
     if(!opts.motion||document.hidden)return;
     if(!ordinary&&el?.isConnected){
       const accent=kind==='king'?'scale(1.13) translateY(-4%)':kind==='queen'?'rotate(-7deg) scale(1.06)':'scale(1.07)';
       el.animate?.([{filter:'brightness(1)'},{filter:'brightness(1.5)',transform:accent,offset:.36},{filter:'brightness(1)'}],{duration:420*pace,easing:'ease-out'});
     }
     if(kind==='jack'){
       push({...pos,type:'slash',size:size*1.5,life:355});
       burst(pos,17,['#ffe9de','#ff9973','#ff473a']);
     }else if(kind==='queen'){
       arc(pos,size*1.22,'#f4adfb',4.5);arc(pos,size,'#87ecff',-4.8,45);
       burst(pos,18,['#fbdbff','#dd91ff','#8bddff']);
       const end=next.board[m.t][m.i].at(-1);
       caption(pos,end===next.board[m.t][m.i][m.k]?R.suits[end.s]+' '+R.dirs[end.d+1]:'Q '+R.suits[R.pool[m.id].s],'#f3ceff');
     }else if(kind==='king'){
       burst(pos,28);arc(pos,size*1.16,'#ffc16a');arc(pos,size*.89,'#fff3b8',0,60);
       caption(pos,'×'+2**next.board[m.t][m.i][m.k].k,'#ffdc82');
     }else if(kind==='joker'){
       arc(pos,size*1.5,'#5bdcca',-5);arc(pos,size,'#f9c555',4.5,75);
       burst(pos,30,['#43d9c0','#72e9f7','#fbba4c']);
       for(const ghost of snap.ghosts)burst(point(ghost.box),6,['#6adcd5','#fff0bf'],.55);
       const count=b=>b.flat().reduce((sum,a)=>sum+a.length,0);
       caption(pos,'★ 清除 '+(count(before.board)-count(next.board))+' 张','#b0ffec',120);
     }else if(kind==='clear'){
       burst(pos,10,['#e4b893','#ffd89f']);
     }else burst({x:pos.x,y:pos.y+size*.5},7,colors,.46);
     for(let side=0;side<2;side++)for(let i=0;i<3;i++){
       const sum=R.sum(next.board[side][i]),delta=sum-R.sum(before.board[side][i]);
       if(!delta)continue;
       const score=document.querySelector('#lane-'+side+'-'+i+' .reading .total');
       if(!score)continue;
       const won=R.leader(next.board,i)===side;
       score.animate?.([{transform:'scale(.89)'},{transform:'scale(1.22)',color:sum>26?'#ff8763':'#fff8c6',offset:.4},{transform:'none'}],{duration:370*pace});
       if(won&&R.leader(before.board,i)!==side){
         const center=point(bounds(score));
         arc(center,47,'#9aefd0');burst(center,14,['#94fad6','#dfbd7b'],.62);
       }
     }
   });
 }
 function award(id,win,opts,sound){
   if(lastAward===id)return;
   lastAward=id;
   if(win===null){sound('room');return}
   sound(win?'win':'loss');
   if(!win||!opts.motion||document.hidden)return;
   const box=document.querySelector('dialog.results'),b=bounds(box);
   if(!b)return;
   // A transparent, non-interactive popover keeps the spray above the
   // modal backdrop. Older browsers still see it around the dialog.
   canvas();
   if(surface.showPopover){
     surface.setAttribute('popover','manual');
     try{surface.showPopover()}catch{/* Fallback to the ordinary canvas. */}
   }
   const above=b.x<85&&b.top>60;
   const emitters=above?[innerWidth*.2,innerWidth*.8]:[b.x,b.right];
   for(const x of emitters){
     const pos={x,y:above?b.top-6:Math.min(innerHeight*.83,b.y+b.height*.5)};
     toss(pos,innerWidth>700?14:8,above);burst(pos,20);
   }
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
 window.addEventListener('resize',clear);
 return {capture,move,award,clear};
}
