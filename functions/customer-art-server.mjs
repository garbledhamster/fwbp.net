import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {authorized} from './merch-fulfillment.mjs';
import {handleArtworkImage} from './customer-art-image.mjs';

// Cap aggregate JSON (including base64) as well as each decoded image.
const maxRequestBytes=28*1024*1024;
export function createArtworkServer({secret, maxBytes=maxRequestBytes}={}) {
  if (typeof secret!=='string' || secret.length<32 || !Number.isSafeInteger(maxBytes) || maxBytes<1 || maxBytes>maxRequestBytes) throw Error('Invalid image service configuration');
  let busy=false;
  const server=http.createServer(async (req,res)=>{
    const reply=(status,body,type='application/json')=>{
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Connection':'close'});
      res.end(type==='application/json'?JSON.stringify(body):body);
    };
    if (req.method!=='POST' || req.url!=='/') { req.resume(); return reply(404,{error:'Not found'}); }
    if (!authorized(req.headers.authorization,secret)) { req.resume(); return reply(401,{error:'Unauthorized'}); }
    if (busy) { req.resume(); return reply(503,{error:'Image service busy'}); }
    const type=req.headers['content-type'];
    if (!['application/octet-stream','application/json'].includes(type)) { req.resume(); return reply(400,{error:'Invalid request'}); }
    const length=req.headers['content-length'];
    if (length!==undefined && (!/^\d+$/.test(length) || Number(length)>maxBytes)) { req.resume(); return reply(413,{error:'Request too large'}); }
    busy=true;
    try {
      let size=0; const chunks=[];
      for await (const chunk of req.iterator({destroyOnReturn:false})) {
        size+=chunk.length;
        if (size>maxBytes) { req.resume(); return reply(413,{error:'Request too large'}); }
        chunks.push(chunk);
      }
      const raw=Buffer.concat(chunks,size);
      let body=raw;
      if(type==='application/json') { try {body=JSON.parse(raw.toString('utf8'));} catch {return reply(400,{error:'Invalid request'});} }
      const result=await handleArtworkImage({authorization:req.headers.authorization,contentType:type,body},secret);
      reply(result.status,result.body,result.contentType);
    } catch { reply(400,{error:'Invalid request'}); }
    finally { busy=false; }
  });
  server.requestTimeout=30_000;
  server.headersTimeout=10_000;
  server.setTimeout(30_000, socket=>socket.destroy());
  return server;
}

// The host is deliberately not configurable: this must never expose a listener on LAN.
export function listenArtworkServer(server,port) {
  if (!Number.isInteger(port) || port<0 || port>65535) throw Error('Invalid port');
  return server.listen(port,'127.0.0.1');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.CUSTOMER_ART_IMAGE_PORT || '18840');
  if (!Number.isInteger(port) || port<1 || port>65535) throw Error('Invalid port');
  listenArtworkServer(createArtworkServer({secret:process.env.CUSTOMER_ART_SERVICE_SECRET}),port);
}
