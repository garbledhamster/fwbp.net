import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {inspectImage,composeImage,handleArtworkImage} from './customer-art-image.mjs';

const png=await sharp({create:{width:20,height:10,channels:4,background:{r:200,g:10,b:20,alpha:.5}}}).png().toBuffer();
const jpeg=await sharp({create:{width:20,height:10,channels:3,background:{r:20,g:40,b:60}}}).jpeg().toBuffer();
test('decodes actual PNG and JPEG, rejects corrupt and non-image bytes',async()=>{
 assert.deepEqual(await inspectImage(png),{format:'png',width:20,height:10});
 assert.deepEqual(await inspectImage(jpeg),{format:'jpeg',width:20,height:10});
 await assert.rejects(inspectImage(png.subarray(0,30))); await assert.rejects(inspectImage(Buffer.from('not an image')));
});
test('renders a real transparent print canvas with the locked placement',async()=>{
 const bytes=await composeImage({bytes:png,canvas:{width:100,height:100},geometry:{x:50,y:50,size:40,rotation:0,opacity:100}});
 const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([info.width,info.height],[100,100]);
 assert.equal(data[(0*100+0)*4+3],0); assert.ok(data[(50*100+50)*4+3]>100);
 assert.equal(data[(50*100+10)*4+3],0);
});
test('private endpoint requires secret and accepts real raster bytes',async()=>{
 const secret='x'.repeat(32);
 assert.equal((await handleArtworkImage({authorization:'Bearer wrong',body:png,contentType:'application/octet-stream'},secret)).status,401);
 const result=await handleArtworkImage({authorization:'Bearer '+secret,body:png,contentType:'application/octet-stream'},secret);
 assert.equal(result.status,200); assert.equal(result.body.format,'png');
});

test('protected compositor returns a PNG from a real JPEG source',async()=>{
 const secret='x'.repeat(32);
 const result=await handleArtworkImage({authorization:'Bearer '+secret,contentType:'application/json',body:{image:jpeg.toString('base64'),canvas:{width:100,height:100},geometry:{x:50,y:50,size:40,rotation:0,opacity:75}}},secret);
 assert.equal(result.status,200);assert.equal(result.contentType,'image/png');
 const {data}=await sharp(result.body).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.ok(data[(50*100+50)*4+3]>=190 && data[(50*100+50)*4+3]<=192);
});

test('rejects an image whose resized bounds cannot fit before rendering',async()=>{
 const thin=await sharp({create:{width:1,height:10000,channels:4,background:'#112233'}}).png().toBuffer();
 await assert.rejects(composeImage({bytes:thin,canvas:{width:100,height:100},geometry:{x:50,y:50,size:90,rotation:0,opacity:100}}),/exceeds printable area/);
});

test('rotation and opacity affect the actual printed pixels',async()=>{
 const output=await composeImage({bytes:png,canvas:{width:100,height:100},geometry:{x:50,y:50,size:40,rotation:90,opacity:50}});
 const {data}=await sharp(output).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const alpha=(x,y)=>data[(y*100+x)*4+3];
 assert.ok(alpha(50,65)>=60 && alpha(50,65)<=65);
 assert.equal(alpha(65,50),0);
});
