// Explicit allow-list: the database, tests, build scripts and Git metadata
// can never be fetched through the static asset handler.
export const publicFiles={
  'index.html':'text/html; charset=utf-8',
  'game.css':'text/css; charset=utf-8',
  'parlor.css':'text/css; charset=utf-8',
  'mojave.css':'text/css; charset=utf-8',
  ...Object.fromEntries(['mojave','neon','frontier','marquee','outlaws'].map(name=>['assets/'+name+'.webp','image/webp'])),
  'sfx.js':'text/javascript; charset=utf-8',
  'radio.js':'text/javascript; charset=utf-8',
  ...Object.fromEntries(['moments','aloha','buffalo'].map(name=>['assets/radio/'+name+'.mp3','audio/mpeg'])),
  'effects.js':'text/javascript; charset=utf-8',
  ...Object.fromEntries(['riffle','chips','glass','stamp','bell','flick','sweep'].map(name=>['assets/sound/'+name+'.mp3','audio/mpeg'])),
  'responsive.css':'text/css; charset=utf-8',
  'engine.js':'text/javascript; charset=utf-8',
  'art.js':'text/javascript; charset=utf-8',
  'ai.js':'text/javascript; charset=utf-8',
  'rivals.js':'text/javascript; charset=utf-8',
  'market.js':'text/javascript; charset=utf-8',
  'market-ui.js':'text/javascript; charset=utf-8',
  'market.css':'text/css; charset=utf-8',
  'game.js':'text/javascript; charset=utf-8',
  'online.js':'text/javascript; charset=utf-8',
  'rooms-ui.js':'text/javascript; charset=utf-8',
  'assets/oak.webp':'image/webp',
  'assets/cloth.webp':'image/webp',
  'assets/spade.svg':'image/svg+xml'
};
export function staticResponse(req,read){
  const path=new URL(req.url).pathname;
  const file=path==='/'?'index.html':path.slice(1);
  if(path==='/api/health')return Response.json({ok:true,protocol:5},{headers:{'Cache-Control':'no-store'}});
  if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405});
  if(!Object.hasOwn(publicFiles,file))return new Response('Not found',{status:404});
  const type=publicFiles[file];
  const headers={
    'Content-Type':type,
    'Cache-Control':/^(image|audio)\//.test(type)?'public, max-age=86400':'no-cache',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
  };
  if(!type.startsWith('audio/'))return new Response(req.method==='HEAD'?null:read(file),{headers});
  const bytes=read(file);
  const {status,first,last,headers:range}=audioRange(req,bytes.length);
  return new Response(req.method==='HEAD'||status===416?null:bytes.subarray(first,last+1),
    {status,headers:{...headers,...range}});
}

// Long recordings can be streamed from disk without buffering the full file.
export function audioRange(req,size){
  // Safari starts media with a two-byte probe. Support a single byte
  // interval (including suffix requests) with the same paths on both hosts.
  const headers={'Accept-Ranges':'bytes','Content-Length':String(size)};
  const full={headers,status:200,first:0,last:size-1};
  if(req.method==='HEAD')return full;
  const range=req.headers.get('range')?.trim().match(/^bytes=(\d*)-(\d*)$/i);
  if(!range||(!range[1]&&!range[2]))return full;
  const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
  const end=range[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1;
  if(start>end||start>=size){
    headers['Content-Range']='bytes */'+size;
    headers['Content-Length']='0';
    return {status:416,headers};
  }
  headers['Content-Length']=String(end-start+1);
  headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  return {status:206,first:start,last:end,headers};
}
