import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {createArtworkServer,listenArtworkServer} from './customer-art-server.mjs';

const secret='s'.repeat(32);
test('loopback service authenticates, bounds bodies, and inspects and renders actual bytes',async t=>{
 const server=createArtworkServer({secret,maxBytes:4096});
 await new Promise(resolve=>listenArtworkServer(server,0).once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 assert.equal(server.address().address,'127.0.0.1');
 const url=`http://127.0.0.1:${server.address().port}/`;
 const png=await sharp({create:{width:20,height:10,channels:4,background:'#ff0000'}}).png().toBuffer();
 const headers={'Authorization':'Bearer '+secret,'Content-Type':'application/octet-stream'};
 assert.equal((await fetch(url,{method:'POST',headers:{...headers,Authorization:'Bearer wrong'},body:png})).status,401);
 assert.equal((await fetch(url,{method:'POST',headers,body:Buffer.alloc(4097)})).status,413);
 assert.equal((await fetch(url,{method:'POST',headers,body:Buffer.from('invalid')})).status,400);
 let response=await fetch(url,{method:'POST',headers,body:png});
 assert.deepEqual(await response.json(),{format:'png',width:20,height:10});
 response=await fetch(url,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({image:png.toString('base64'),canvas:{width:100,height:100},geometry:{x:50,y:50,size:40,rotation:30,opacity:100}})});
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');
 const {data,info}=await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([info.width,info.height],[100,100]);assert.equal(data[3],0);assert.ok(data[(50*100+50)*4+3]>0);
});
test('refuses missing secret and invalid limits',()=>{
 assert.throws(()=>createArtworkServer({secret:'short'}));
 assert.throws(()=>createArtworkServer({secret,maxBytes:0}));
});

test('streamed bodies are capped and one active request blocks another',async t=>{
 const {request}=await import('node:http');
 const server=createArtworkServer({secret,maxBytes:128});
 await new Promise(resolve=>listenArtworkServer(server,0).once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const options={host:'127.0.0.1',port:server.address().port,path:'/',method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/octet-stream'}};
 let started;const ready=new Promise(resolve=>started=resolve);
 const first=request(options,res=>{res.resume()});first.on('error',()=>{});first.write(Buffer.from('a'),started);await ready;
 const second=await fetch(`http://127.0.0.1:${server.address().port}/`,{method:'POST',headers:options.headers,body:'x'});
 assert.equal(second.status,503);
 const rejected=new Promise((resolve,reject)=>{first.once('response',res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});first.once('error',reject)});
 first.end(Buffer.alloc(129));assert.equal(await rejected,413);
});
