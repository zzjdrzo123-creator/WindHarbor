// Deterministic build for the hosted game, using only Node's standard library.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync,cpSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {publicFiles} from '../server/static.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const filename=p=>resolve(root,p);
const read=name=>readFileSync(filename(name),'utf8');
const dist=filename('dist');
mkdirSync(resolve(dist,'server'),{recursive:true});
if(existsSync(filename('.openai/hosting.json'))){
  const manifest=JSON.parse(read('.openai/hosting.json'));
  assert.equal(manifest.d1,'DB');
  assert.ok(manifest.project_id&&!manifest.static);
  mkdirSync(resolve(dist,'.openai'),{recursive:true});
  writeFileSync(resolve(dist,'.openai/hosting.json'),JSON.stringify(manifest,null,2)+'\n');
}
cpSync(filename('drizzle'),resolve(dist,'drizzle'),{recursive:true});
const assets={};
for(const [name,type] of Object.entries(publicFiles)){
  assets[name]=readFileSync(filename(name),type.startsWith('text/')?'utf8':'base64');
}
const parts=['engine.js','ai.js','server/storage.mjs','server/rooms.mjs','server/static.mjs'].map(path=>{
  const code=read(path).replace("import makeBot from '../ai.js';",'');
  assert.doesNotMatch(code,/^import /m);
  return code.replace(/^export (?=(async )?function |const )/gm,'');
});
parts.push('const assets='+JSON.stringify(assets)+';',read('server/worker.js'));
const bundle=parts.join('\n');
const output=resolve(dist,'server/index.js');
writeFileSync(output,bundle);
const encoded=Buffer.from(bundle).toString('base64');
const {default:worker}=await import('data:text/javascript;base64,'+encoded);
assert.equal(typeof worker.fetch,'function');
for(const name of Object.keys(publicFiles)){
  const response=await worker.fetch(new Request('https://windharbor.test/'+name),{});
  assert.equal(response.status,200);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(readFileSync(filename(name))),name+' differs after bundling');
}
console.log('Worker ready: '+Buffer.byteLength(bundle)+' bytes. All '+Object.keys(publicFiles).length+' assets verified.');
