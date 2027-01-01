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
   badge:'M12 1.5L15 8L22 8.6L16.8 13.3L18.5 21L12 17L5.5 21L7.2 13.3L2 8.6L9 8Z',
   help:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M9 9A3.2 3.2 0 1 1 14 12Q12 13 12 14 M12 17V17.4',
   edit:'M4 16L17 3 21 7 8 20 3 21ZM14 6L18 10',
   eye:'M2 12Q12 -2 22 12Q12 26 2 12ZM9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12'
 };
 const icon=(s,sz=20)=>'<svg class="ico" aria-hidden="true" width="'+sz+'" height="'+sz+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+defs[s]+'"/></svg>';
 const suits=['M50 2C46 16 5 35 5 59C5 87 36 88 46 70Q46 86 32 96H68Q54 86 54 70C64 88 95 87 95 59C95 35 54 16 50 2Z','M50 95C42 79 4 56 4 29C4 2 36 -3 50 23C64 -3 96 2 96 29C96 56 58 79 50 95Z','M39 43C12 17 37 3 50 3S88 17 61 43C93 28 109 69 81 79Q65 85 54 68Q54 84 69 96H31Q46 84 46 68Q35 85 19 79C-9 69 7 28 39 43Z','M50 1Q69 31 91 50Q69 69 50 99Q31 69 9 50Q31 31 50 1Z','M50 0L60 35L98 50L60 61L50 98L39 61L1 50L39 35Z'];
 const use=(id,cls='')=>'<svg aria-hidden="true" class="'+cls+'" viewBox="0 0 100 100"><use href="#'+id+'"/></svg>';
 // Chip edges, aces and the three stamped brass trail markers are shared SVGs.
 const rim='<g fill="none" stroke="currentColor"><circle cx="50" cy="50" r="47" stroke-width="2"/>'+
   '<circle cx="50" cy="50" r="41" stroke-width="9" stroke-dasharray="12.88 12.88"/>'+
   '<circle cx="50" cy="50" r="34" stroke-width="2"/><circle cx="50" cy="50" r="30" stroke-width="1.6" stroke-dasharray="1.8 2.91"/></g>';
 const chip=rim+'<path fill="currentColor" transform="translate(24 23) scale(.52)" d="'+suits[0]+'"/>';
 const badges=[
   '<path fill="currentColor" d="M38 83V66H25Q7 66 7 48V31a8 8 0 0 1 16 0V46Q23 50 28 50H38V18a11 11 0 0 1 22 0V38H70Q76 38 76 33V23a8 8 0 0 1 16 0V34Q92 54 72 54H60V83H81V91H17V83Z"/>',
   '<path fill="currentColor" fill-rule="evenodd" d="M50 6L62 36L95 38L70 58L78 90L50 72L22 90L30 58L5 38L38 36ZM50 29L45 45H28L42 55L37 71L50 61L63 71L58 55L72 45H55Z"/>',
   '<path fill="currentColor" fill-rule="evenodd" d="M19 9L41 18L33 35C8 91 92 91 67 35L59 18L81 9C137 121 -37 121 19 9ZM21 30a4 4 0 1 0 .1 0M16 49a4 4 0 1 0 .1 0M24 68a4 4 0 1 0 .1 0M79 30a4 4 0 1 0 .1 0M84 49a4 4 0 1 0 .1 0M76 68a4 4 0 1 0 .1 0M50 77a4 4 0 1 0 .1 0"/>'
 ];
 const symbol=(id,svg)=>'<symbol id="'+id+'" viewBox="0 0 100 100">'+svg+'</symbol>';
 const data=suits.map((d,i)=>symbol('suit'+i,'<path fill="currentColor" d="'+d+'"/>')).join('')+
   symbol('rim',rim)+symbol('chip',chip)+badges.map((d,i)=>symbol('trail'+i,d)).join('');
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
   let inner=r>10?'<span class="court court'+r+'" aria-hidden="true"></span>':
    r===1?'<div class="ace">'+use('rim')+use('suit'+s)+'</div>':
    '<div class="pips pips'+r+'">'+pips[r].map(([x,y])=>pip(s,x,y,y>50?180:0)).join('')+'</div>';
   return '<span class="face color'+s+'"><span class="corner">'+corner+'</span>'+inner+'<span class="corner flip">'+corner+'</span></span>';
 }
 function back(alt=false){
   return '<span class="reverse '+(alt?'alt':'')+'"><span class="etch"></span>'+use('chip')+'<i></i></span>';
 }
 return {icon,use,defsHtml,front,back};
}
