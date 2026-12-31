// Explicit allow-list: the database, tests, build scripts and Git metadata
// can never be fetched through the static asset handler.
export const publicFiles={
  'index.html':'text/html; charset=utf-8',
  'game.css':'text/css; charset=utf-8',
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
  return new Response(req.method==='HEAD'?null:read(file),{headers:{
    'Content-Type':type,
    'Cache-Control':type.startsWith('image/')?'public, max-age=86400':'no-cache',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
  }});
}
