// Appended to the shared rule and request handlers by build-worker.mjs.
// Normal game assets are embedded. A complete, optional radio programme
// lives in object storage, never in the source tree or the Worker bundle.
const rules=makeRules();
const stationKey='radio/station-f897ed37e43db3b6.m4a';
function readAsset(name){
  const raw=assets[name];
  if(publicFiles[name].startsWith('text/'))return raw;
  const binary=atob(raw),bytes=new Uint8Array(binary.length);
  for(let j=0;j<bytes.length;j++)bytes[j]=binary.charCodeAt(j);
  return bytes;
}
async function streamStation(request,bucket){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  const info=await bucket.head(stationKey);
  if(!info?.size)return new Response(null,{status:404});
  const {status,first,last,headers}=audioRange(request,info.size);
  Object.assign(headers,{
    'Content-Type':'audio/mp4','Cache-Control':'public, max-age=86400, no-transform',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
    'ETag':info.httpEtag
  });
  if(request.method==='HEAD'||status===416)return new Response(null,{status,headers});
  const object=await bucket.get(stationKey,status===206?{range:{offset:first,length:last-first+1}}:{});
  if(!object?.body)return new Response(null,{status:404});
  return new Response(object.body,{status,headers});
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/api/room'){
      return handleRoom(request,rules,cloudStore(env.DB),request.headers.get('CF-Connecting-IP')||'shared');
    }
    if(env.BUCKET&&path==='/assets/radio/station.m4a')return streamStation(request,env.BUCKET);
    if(env.BUCKET&&(path==='/'||path==='/index.html')){
      return staticResponse(request,name=>readAsset(name).replace('<head>','<head>\n  <meta name="windharbor-radio" content="新维加斯电台">'));
    }
    return staticResponse(request,readAsset);
  }
};
