'use strict';
/* Standard solo games only. The planner and the market have no access to
   this rotation. All entries are built before either player draws. */
function makeRivals(R,AI){
 // Rank priorities fill the number slots after reserving the responses
 // picked by the original match-up planner. Repetition sets the mix.
 const builds={
   signature:{name:'均衡攻防',hint:'先铺好三路，留着 J 和 K 反击。'},
   speed:{name:'10＋6 速攻',hint:'K 翻倍 10，再配一张 6 就是 26 点。',
     extra:2,j:1,k:1,w:0,numbers:[10,6,10,9,6,10,8,6,7,10,6,9,10,6,8,9]},
   double:{name:'双倍九点',hint:'让 K 翻倍 9，配 8 拿下 26 点。',
     extra:3,j:1,k:1,w:1,numbers:[9,8,10,9,8,9,8,6,7,10,9,8,7,6,5]},
   straight:{name:'三张成队',hint:'用 7、9、10 凑 26，把 K 留给别路。',
     extra:3,j:1,k:1,w:1,numbers:[10,9,7,10,9,7,10,9,8,7,9,10,8,7,6]},
   sweep:{name:'小丑清场',hint:'用小丑扫掉多路同点牌。',
     extra:2,j:1,k:1,w:3,numbers:[9,10,8,7,6,10,7,9,8,6,10,9,8,7,6]},
   guard:{name:'拆牌反击',hint:'用 J 拆掉翻倍牌，留足数字牌打长局。',
     extra:4,j:1,k:1,w:2,numbers:[10,8,9,6,7,9,10,8,7,6,8,9,7,10,8]}
 };
 // The editor uses the same lists as the fixed-deck comparisons. They
 // are optional player presets and do not affect the computer's plan.
 const fixed=spec=>Object.entries(spec).flatMap(([r,n])=>R.pool.filter(c=>c.r===+r).slice(0,n).map(c=>c.id));
 const samples=[
   {id:'attack',name:'55 张攻防',hint:'K 配 10 和 6，或配 9 和 8，能凑 26 点。',
    cards:fixed({6:7,7:6,8:7,9:7,10:8,11:8,13:8,14:4})},
   {id:'balanced',name:'54 张均衡',hint:'把 6、7、9 分开铺。留 J 拆翻倍牌，留 K 争 26 点。',
    cards:fixed({6:7,7:7,8:6,9:7,10:7,11:8,13:8,14:4})},
   {id:'wide',name:'52 张拆牌',hint:'用 J 拆关键牌。翻倍的 10 加 5 能拿 25 点。',
    cards:fixed({5:3,6:5,7:5,8:6,9:6,10:7,11:8,13:8,14:4})},
   {id:'six',name:'10 · 6 · J · K',hint:'共 30 张。10、J、K 各 8 张，6 带 6 张。',
    cards:fixed({6:6,10:8,11:8,13:8})},
   {id:'boss',name:'庄家基础牌组',hint:'共 30 张。庄家对阵默认牌组时的「均衡攻防」。',cards:AI.championDeck()}
 ];
 function build(id,base,ranks){
   const spec=builds[id];
   if(id==='signature')return base;
   const n=Math.min(54,base.length+spec.extra);
   const counts=Array(15).fill(0);
   counts[11]=Math.min(8,ranks[11]+spec.j);
   counts[13]=Math.min(8,ranks[13]+spec.k);
   counts[14]=Math.min(4,ranks[14]+spec.w);
   const nums=n-counts[11]-counts[13]-counts[14];
   const order=spec.numbers;
   let left=nums;
   // All priorities contain 6–10. Even the longest list has at most
   // 40 numbers. A rank can occur eight times in two complete packs.
   for(let i=0;left&&i<order.length*8;i++){
     const r=order[i%order.length];
     if(counts[r]<8){counts[r]++;left--}
   }
   const cards=[];
   for(const c of R.pool)if(counts[c.r]>0){
     cards.push(c.id);counts[c.r]--;
   }
   return cards;
 }
 function options(level,hist){
   const opponent=AI.scout(hist);
   const base=AI.deck(level,hist);
   const ranks=AI.scout(R.composition(base)).ranks;
   // Adapt the short list as well as the contents. Avoid the 10/6
   // concentration against compact sweep lists. Use more removal against
   // repeated ranks, and keep spare combinations against long stocks.
   let keys;
   if(opponent.n>=40)keys=[level===0?'straight':'signature','speed','double','sweep'];
   else if(opponent.type==='sweep')keys=[level===0?'sweep':'signature','guard','double','straight'];
   else if(['rush','stack','control'].includes(opponent.type))keys=['guard','speed','double','straight'];
   else keys=['signature','speed','straight','sweep'];
   // At the size cap the signature and a specialized build can land
   // on the same counts. Replace a collision with a different game plan.
   const plans=[],seen=new Set();
   for(const id of new Set([...keys,'straight','guard','double','sweep','speed','signature'])){
     const cards=build(id,base,ranks);
     const counts=AI.scout(R.composition(cards)).ranks.join(',');
     if(seen.has(counts))continue;
     seen.add(counts);
     plans.push({id,name:builds[id].name,hint:builds[id].hint,cards});
     if(plans.length===4)break;
   }
   return plans;
 }
 // The only inputs are the chosen difficulty and the two-deck public
 // histogram. Never inspect a shuffled hand or the user's win history.
 // Remember the rest of a shuffled cycle, including the next preview.
 function rotation(saved,save=()=>{},rng=Math.random){
   const cache=new Map();
   if(Array.isArray(saved))for(const record of saved.slice(-16)){
     if(!Array.isArray(record)||record.length!==2)continue;
     const [key,queue]=record;
     if(typeof key==='string'&&/^[0-3][0-4]{53}$/.test(key)&&Array.isArray(queue)&&
       queue.length&&queue.length<=4&&new Set(queue).size===queue.length&&
       queue.every(id=>typeof id==='string'&&id.length<=16))cache.set(key,queue.slice());
   }
   function write(key,queue){
     cache.delete(key);
     cache.set(key,queue);
     if(cache.size>16)cache.delete(cache.keys().next().value);
     save([...cache]);
   }
   function shuffled(plans,last){
     const ids=R.shuffle(plans.map(x=>x.id),rng);
     if(ids[0]===last){
       const i=1+Math.floor(rng()*(ids.length-1));
       [ids[0],ids[i]]=[ids[i],ids[0]];
     }
     return ids;
   }
   function prepare(level,hist,last){
     const key=level+hist.join('');
     const plans=options(level,hist);
     let queue=cache.get(key);
     if(!queue||!queue.every(id=>plans.some(x=>x.id===id))){
       queue=shuffled(plans,last);
       write(key,queue);
     }
     return {key,plans,queue};
   }
   function preview(level,hist,last){
     const {plans,queue}=prepare(level,hist,last);
     return {...plans.find(x=>x.id===queue[0]),count:plans.length};
   }
   function played(level,hist,id){
     const {key,plans,queue}=prepare(level,hist);
     if(queue[0]!==id)return false;
     write(key,queue.length>1?queue.slice(1):shuffled(plans,id));
     return true;
   }
   return {preview,played};
 }
 function identify(level,hist,cards){
   const lineup=R.composition(cards).join('');
   return options(level,hist).find(x=>R.composition(x.cards).join('')===lineup);
 }
 return {options,rotation,identify,samples};
}
if(typeof module!=='undefined'&&module.exports)module.exports=makeRivals;
