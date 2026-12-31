'use strict';
function makeArt(){
 const defs={
   sun:'M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12 M12 1V4 M12 20V23 M1 12H4 M20 12H23 M4 4L6 6 M18 18L20 20 M4 20L6 18 M18 6L20 4',
   moon:'M21 14A9 9 0 1 1 10 3A8 8 0 0 0 21 14Z M16 3V9 M13 6H19',
   players:'M4 21V19C4 12 16 12 16 19V21M14 8A4 4 0 1 1 6 8A4 4 0 1 1 14 8M17 5C21 6 21 11 17 12M18 15Q22 16 22 21',
   copy:'M9 9H21V21H9ZM5 15H3V3H15V5',
   link:'M8 8L6 8A5 5 0 0 0 6 18H9M16 8H18A5 5 0 0 1 18 18H16M8 13H16',
   disconnect:'M3 3L21 21M3 9Q4 8 6 7M10 6Q17 5 22 9M6 13Q8 11 10 11M16 11L18 13M9 16Q12 14 15 16M12 20V19',
   arrow:'M4 12H20 M14 6L20 12 14 18', back:'M20 12H4 M10 6L4 12 10 18',
   book:'M12 6Q8 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q16 3 12 6V21M5 9L9 10M15 10L19 9M5 13L9 14M15 14L19 13',
   decks:'M11 4H20Q22 4 22 6V19Q22 21 20 21H11Q9 21 9 19V6Q9 4 11 4ZM6 6L2 7Q1 7 1.5 9L5 20L7 20M15.5 9L18 12.5 15.5 16 13 12.5Z',
   gear:'M10 2H14L15 5 17 6 20 5 22 9 20 11V13L22 15 20 19 17 18 15 19 14 22H10L9 19 7 18 4 19 2 15 4 13V11L2 9 4 5 7 6 9 5ZM15.7 12A3.7 3.7 0 1 1 8.3 12A3.7 3.7 0 1 1 15.7 12',
   radio:'M10 17V5L21 2V14 M10 9L21 6 M10 17A4 3.3 0 1 1 2 17A4 3.3 0 1 1 10 17 M21 14A4 3.3 0 1 1 13 14A4 3.3 0 1 1 21 14',
   sound:'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19',
   mute:'M3 9H7L12 5V19L7 15H3ZM16 9L22 15M16 15L22 9',
   full:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
   home:'M2 11L12 3 22 11M5 10V21H10V15H14V21H19V10',
   log:'M5 2H16L20 6V22H5ZM8 9H16M8 13H16M8 17H13',
   redo:'M5 8A8 8 0 1 1 4 15M4 3V9H10',
   check:'M4 13L9 18 20 6',close:'M5 5L19 19M19 5L5 19',
   swap:'M3 8H21L16 3M21 16H3L8 21',bin:'M3 6H21M9 5V3H15V5M6 8L7 21H17L18 8M10 10V18M14 10V18',
   plus:'M12 4V20M4 12H20',down:'M5 9L12 16L19 9',save:'M4 21V3H17L21 7V21ZM8 3V10H16V3M8 21V14H16V21',
   helm:'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12 M12 1V23 M1 12H23M4 4L20 20M4 20L20 4M14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12',
   anchor:'M14.5 5A2.5 2.5 0 1 1 9.5 5A2.5 2.5 0 1 1 14.5 5M12 8V22M7 11H17M3 15Q4 21 12 22Q20 21 21 15M2 18L3 15 6 17M18 17L21 15 22 18',
   help:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M9 9A3.2 3.2 0 1 1 14 12Q12 13 12 14 M12 17V17.4',
   edit:'M4 16L17 3 21 7 8 20 3 21ZM14 6L18 10',
   eye:'M2 12Q12 -2 22 12Q12 26 2 12ZM9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12'
 };
 const icon=(s,sz=20)=>'<svg class="ico" aria-hidden="true" width="'+sz+'" height="'+sz+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+defs[s]+'"/></svg>';
 const suits=['M50 2C46 16 5 35 5 59C5 87 36 88 46 70Q46 86 32 96H68Q54 86 54 70C64 88 95 87 95 59C95 35 54 16 50 2Z','M50 95C42 79 4 56 4 29C4 2 36 -3 50 23C64 -3 96 2 96 29C96 56 58 79 50 95Z','M39 43C12 17 37 3 50 3S88 17 61 43C93 28 109 69 81 79Q65 85 54 68Q54 84 69 96H31Q46 84 46 68Q35 85 19 79C-9 69 7 28 39 43Z','M50 1Q69 31 91 50Q69 69 50 99Q31 69 9 50Q31 31 50 1Z','M50 0L60 35L98 50L60 61L50 98L39 61L1 50L39 35Z'];
 const use=(id,cls='')=>'<svg aria-hidden="true" class="'+cls+'" viewBox="0 0 100 100"><use href="#'+id+'"/></svg>';
 const compass=Array.from({length:16},(_,i)=>{
   let t=i%4===0?1:i%2===0?.74:.53;return '<g transform="rotate('+i*22.5+' 50 50) translate(50 50) scale('+t+')"><path d="M0 0L0 -49L7 -8Z" fill="currentColor"/><path d="M0 0L0 -49L-7 -8Z" fill="currentColor" opacity=".35" stroke="currentColor" stroke-width=".7"/></g>';
 }).join('');
 const compassArt='<circle cx="50" cy="50" r="35" fill="none" stroke="currentColor" stroke-width=".75"/><circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray=".5 2.563"/>'+compass+'<circle cx="50" cy="50" r="8" fill="#172e36" stroke="currentColor" stroke-width="1.7"/><path d="M50 45L54 50 50 55 46 50Z" fill="currentColor"/>';
 const face=(i)=>{
   const crown=i===11?'<path fill="#1f4e5c" d="M22 18L18 10 25 11Q43 -6 57 10L66 9 60 22Z"/><path fill="#c18b44" d="M18 15L45 12 67 16 60 21 22 21Z"/><path fill="#f8dda2" d="M43 5L47 9 43 14 39 9Z"/>':
     '<path fill="#d2a353" d="M22 23L15 4 30 12 34 1 42 12 51 1 56 12 69 4 61 23Z"/><path stroke="#713428" stroke-width="2" d="M22 17H62"/><path fill="#f7d897" d="M42 8L48 14 42 20 36 14Z"/>';
   let faceFront='<path fill="#f5ddb4" d="M33 20H58L59 29L66 36L60 37L60 46L49 48L45 57L29 48Z"/><path fill="#d89765" stroke="none" d="M34 21H46L42 37L52 44L40 51 30 46Z"/><path d="M46 28Q51 24 56 29M48 31L55 31M54 39L60 39" stroke-width="1.5" fill="none"/><circle cx="52" cy="31" r="1"/>';
   let hair=i===12?'<path d="M34 19C35 39 18 42 35 53C21 55 12 41 21 31C11 45 14 58 28 62C5 65 2 51 10 42Q17 35 19 19Z" fill="#bd7a3f"/><circle cx="34" cy="36" r="4" fill="#b64231"/><path fill="#aa3525" stroke="none" d="M53 40L60 39 57 42Z"/>':
      '<path fill="#263843" d="M20 18L39 19L36 28 31 28 33 36 27 42 15 39 20 35 14 30Z"/>'+(i===13?'<path fill="#433e36" d="M32 33Q40 46 51 37Q59 36 66 41L60 41L58 53L49 63 34 53 28 43Z"/><path stroke="#dfa955" d="M36 41L45 53M43 43L51 55M51 41L55 50"/>':'');
   let outfit='<path fill="#a23e30" d="M10 47L28 40 40 53 48 45 69 58 44 85 10 77Z"/><path fill="#194758" d="M12 46L26 39 43 60 41 76 15 75 7 55Z"/><path d="M12 48L35 73M17 46L40 71M20 44L38 62M30 45L42 57L51 47" stroke="#e2ae56" stroke-width="2" fill="none"/><circle cx="22" cy="55" r="4" fill="#f4c764"/>';
   let prop=i===12?'<path stroke="#5b6b42" stroke-width="2" d="M74 23L59 61"/><path fill="#b63c26" d="M72 31Q57 28 68 21Q65 12 74 16Q81 8 83 17Q94 22 84 27Q85 35 72 31Z"/><circle cx="76" cy="23" r="4" fill="#f7cf74"/>':'<path fill="#dcaf62" d="M60 63L76 18 81 19 69 67Z"/><path fill="#ffd980" d="M76 22L70 13 81 2 87 17Z"/><path fill="#9a3930" d="M69 48L57 43 56 48 73 56 82 53 78 48Z"/><path fill="#edbc71" d="M80 3L82 14 76 21Z"/>';
   return '<g stroke="#192e38" stroke-width="1.27" stroke-linejoin="round">'+outfit+prop+faceFront+hair+crown+'</g>';
 };
 const oct='<g fill="none" stroke="#1e5961" stroke-width="5" stroke-linecap="round"><path d="M41 50C19 61 7 46 18 40S23 52 20 46M40 53Q1 62 14 76Q21 81 23 73M43 57C37 70 22 72 32 86Q41 92 42 80M48 58Q39 79 52 96M59 50C81 61 93 46 82 40S77 52 80 46M60 53Q99 62 86 76Q79 81 77 73M57 57C63 70 78 72 68 86Q59 92 58 80M52 58Q61 79 53 89"/></g><path fill="#215562" d="M35 47C15 3 85 3 65 47Q68 64 50 64Q32 64 35 47"/><path fill="#db9b3c" d="M42 22L35 4 45 10 50 2 55 10 66 4 58 22Z"/><g fill="#fff5da"><circle cx="40" cy="46" r="5"/><circle cx="60" cy="46" r="5"/></g><circle cx="41" cy="46" r="2.5"/><circle cx="59" cy="46" r="2.5"/>';
 const port=[
 '<path d="M60 12A32 32 0 1 0 87 53Q48 65 60 12Z" fill="currentColor"/><path d="M73 16V37M63 26H83M12 79Q23 74 34 79T56 79T78 79L87 78" fill="none" stroke="currentColor" stroke-width="4"/>',
 '<path d="M38 32H62L70 82H30ZM30 23L50 5 70 23ZM16 85H84V93H16Z" fill="currentColor"/><path d="M36 37L65 49M32 59L69 71" stroke="#153438" stroke-width="8"/><path d="M4 34L31 27H69L96 34M42 30V22M58 30V22" fill="none" stroke="currentColor" stroke-width="4"/>',
 '<path d="M49 5V68H11Q39 41 49 5ZM56 17Q64 37 88 67H56ZM4 74H96L81 88H21Z" fill="currentColor"/>'
 ];
 const data=suits.map((d,i)=>'<symbol viewBox="0 0 100 100" id="suit'+i+'"><path fill="currentColor" d="'+d+'"/></symbol>').join('')+
   '<symbol viewBox="0 0 100 100" id="compass">'+compassArt+'</symbol>'+
   [11,12,13].map(v=>'<symbol id="royal'+v+'" viewBox="0 0 100 100">'+face(v)+'</symbol>').join('')+
   '<symbol id="royal14" viewBox="0 0 100 100">'+oct+'</symbol>'+
   port.map((d,i)=>'<symbol id="port'+i+'" viewBox="0 0 100 100">'+d+'</symbol>').join('');
 const defsHtml='<svg width="0" height="0" aria-hidden="true" style="position:absolute;pointer-events:none"><defs>'+data+'</defs></svg>';
 const pip=(s,x,y,deg=0)=>'<svg class="pip" style="left:'+x+'%;top:'+y+'%;--rot:'+deg+'deg" aria-hidden="true" viewBox="0 0 100 100"><use href="#suit'+s+'"/></svg>';
 const pips=[
   [],[[50,50]],[[50,13],[50,87]],[[50,13],[50,50],[50,87]],
   [[21,13],[79,13],[21,87],[79,87]],
   [[21,13],[79,13],[50,50],[21,87],[79,87]],
   [[21,13],[79,13],[21,50],[79,50],[21,87],[79,87]],
   [[21,13],[79,13],[50,31.5],[21,50],[79,50],[21,87],[79,87]],
   [[21,13],[79,13],[50,31.5],[21,50],[79,50],[50,68.5],[21,87],[79,87]],
   [[21,11],[79,11],[21,37],[79,37],[50,50],[21,63],[79,63],[21,89],[79,89]],
   [[21,11],[79,11],[50,24],[21,37],[79,37],[21,63],[79,63],[50,76],[21,89],[79,89]]
 ];
 function front(c){
   let s=c.r===14?4:c.s,r=c.r;
   let rank=r===1?'A':r<11?r:r===11?'J':r===12?'Q':r===13?'K':'★';
   let corner='<b>'+rank+'</b>'+use('suit'+s,'suit');
   let inner=r>10?'<div class="court court'+r+'">'+use('royal'+r)+(r===14?'':use('royal'+r))+'</div>':
    r===1?'<div class="ace">'+use('compass')+use('suit'+s)+'</div>':
    '<div class="pips pips'+r+'">'+pips[r].map(([x,y])=>pip(s,x,y,y>50?180:0)).join('')+'</div>';
   return '<span class="face color'+s+'"><span class="corner">'+corner+'</span>'+inner+'<span class="corner flip">'+corner+'</span></span>';
 }
 function back(alt=false){
   return '<span class="reverse '+(alt?'alt':'')+'"><span class="etch"></span>'+use('compass')+'<i></i></span>';
 }
 return {icon,use,defsHtml,front,back};
}
