import {createServer} from 'node:http';
import {pipeline} from 'node:stream/promises';
import {readFileSync,mkdirSync,createReadStream,statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import makeRules from '../engine.js';
import {roomStore} from './storage.mjs';
import {handleRoom} from './rooms.mjs';
import {staticResponse,audioRange} from './static.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const R=makeRules();
export function localStore(file=':memory:'){
  if(file!==':memory:')mkdirSync(dirname(file),{recursive:true});
  const db=new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=4000; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(resolve(root,'drizzle/0000_rooms.sql'),'utf8'));
  return {db,store:roomStore({
    first:(q,...args)=>db.prepare(q).get(...args),
    write:(q,...args)=>db.prepare(q).run(...args).changes
  })};
}
export function localServer(file){
  const {store,db}=localStore(file);
  // Only a specially prepared copy of index.html enables this one local
  // file. An audio file dropped into an ordinary checkout stays private.
  const bundled=readFileSync(resolve(root,'index.html'),'utf8').includes('<meta name="windharbor-radio"');
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost');
      const options={method:req.method,headers:req.headers};
      if(!['GET','HEAD'].includes(req.method)){
        options.body=req;options.duplex='half';
      }
      const request=new Request(url,options);
      if(bundled&&url.pathname==='/assets/radio/station.m4a'&&['GET','HEAD'].includes(req.method)){
        const path=resolve(root,'assets/radio/station.m4a');
        const stat=statSync(path,{throwIfNoEntry:false});
        if(!stat?.isFile()||!stat.size){res.writeHead(404);res.end();return}
        const {first,last,headers,status}=audioRange(request,stat.size);
        res.writeHead(status,{...headers,'Content-Type':'audio/mp4','Cache-Control':'private, no-cache',
          'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
        if(req.method==='HEAD'||status===416){res.end();return}
        await pipeline(createReadStream(path,{start:first,end:last}),res).catch(()=>res.destroy());
        return;
      }
      const response=url.pathname==='/api/room'
        ?await handleRoom(request,R,store,req.socket.remoteAddress)
        :staticResponse(request,name=>readFileSync(resolve(root,name)));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(new Uint8Array(await response.arrayBuffer()));
    }catch{
      if(!res.headersSent)res.writeHead(400);
      res.end('Bad request');
    }
  });
  server.on('close',()=>db.close());
  server.requestTimeout=15000;
  return server;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const host=process.env.HOST||'127.0.0.1';
  const file=process.env.ROOM_DB||resolve(root,'.data/rooms.sqlite');
  const app=localServer(file);
  app.listen(Number(process.env.PORT||8787),host,()=>console.log('Wind Harbor http://'+host+':'+app.address().port+'/'));
  process.once('SIGINT',()=>app.close());
  process.once('SIGTERM',()=>app.close());
}
