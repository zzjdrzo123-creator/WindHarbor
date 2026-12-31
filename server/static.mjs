// Explicit allow-list: the database, tests, build scripts and Git metadata
// can never be fetched through the static asset handler.
export const publicFiles={
  'index.html':'text/html; charset=utf-8',
  'game.css':'text/css; charset=utf-8',
  'parlor.css':'text/css; charset=utf-8',
  'assets/midnight.webp':'image/webp',
  'sfx.js':'text/javascript; charset=utf-8',
  'radio.js':'text/javascript; charset=utf-8',
  ...Object.fromEntries(['moments','aloha','buffalo'].map(name=>['assets/radio/'+name+'.mp3','audio/mpeg'])),
  'effects.js':'text/javascript; charset=utf-8',
  ...Object.fromEntries(['riffle','chips','glass','stamp','bell','flick','sweep'].map(name=>['assets/sound/'+name+'.mp3','audio/mpeg'])),
  'responsive.css':'text/css; charset=utf-8',
  'engine.js':'text/javascript; charset=utf-8',
  'art.js':'text/javascript; charset=utf-8',
  'ai.js':'text/javascript; charset=utf-8',
  'game.js':'text/javascript; charset=utf-8',
  'online.js':'text/javascript; charset=utf-8',
  'rooms-ui.js':'text/javascript; charset=utf-8',
  'assets/harbor.webp':'image/webp',
  'assets/oak.webp':'image/webp',
  'assets/cloth.webp':'image/webp',
  'assets/wind.ico':'image/x-icon'
};
export function staticResponse(req,read){
  const path=new URL(req.url).pathname;
  const file=path==='/'?'index.html':path.slice(1);
  if(path==='/api/health')return Response.json({ok:true,protocol:3},{headers:{'Cache-Control':'no-store'}});
  if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405});
  if(!Object.hasOwn(publicFiles,file))return new Response('Not found',{status:404});
  const type=publicFiles[file];
  const headers={
    'Content-Type':type,
    'Cache-Control':/^(image|audio)\//.test(type)?'public, max-age=86400':'no-cache',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
  };
  if(!type.startsWith('audio/'))return new Response(req.method==='HEAD'?null:read(file),{headers});
  // Safari starts media with a two-byte probe. Support a single byte
  // interval (including suffix requests) with the same paths on both hosts.
  const bytes=read(file),size=bytes.length;
  headers['Accept-Ranges']='bytes';
  headers['Content-Length']=String(size);
  if(req.method==='HEAD')return new Response(null,{headers});
  const range=req.headers.get('range')?.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if(!range||(!range[1]&&!range[2]))return new Response(bytes,{headers});
  const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
  const end=range[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1;
  if(start>end||start>=size){
    headers['Content-Range']='bytes */'+size;
    headers['Content-Length']='0';
    return new Response(null,{status:416,headers});
  }
  headers['Content-Length']=String(end-start+1);
  headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  return new Response(bytes.subarray(start,end+1),{status:206,headers});
}
