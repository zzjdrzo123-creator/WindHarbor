// Appended to the shared rule and request handlers by build-worker.mjs.
// Assets are embedded at build time; generated output has no npm imports.
const rules=makeRules();
function readAsset(name){
  const raw=assets[name];
  if(publicFiles[name].startsWith('text/'))return raw;
  const binary=atob(raw),bytes=new Uint8Array(binary.length);
  for(let j=0;j<bytes.length;j++)bytes[j]=binary.charCodeAt(j);
  return bytes;
}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(path==='/api/room'){
      return handleRoom(request,rules,cloudStore(env.DB),request.headers.get('CF-Connecting-IP')||'shared');
    }
    return staticResponse(request,readAsset);
  }
};
