import sharp from 'sharp';
import {authorized} from './merch-fulfillment.mjs';
const maxBytes=20*1024*1024, maxPixels=40_000_000;

async function decode(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>maxBytes) throw Error('Invalid image');
  const metadata=await sharp(bytes,{failOn:'warning',limitInputPixels:maxPixels,animated:false}).metadata();
  if (!['png','jpeg'].includes(metadata.format) || (metadata.pages??1)!==1) throw Error('Unsupported image');
  const decoded=await sharp(bytes,{failOn:'warning',limitInputPixels:maxPixels}).rotate().ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if (!decoded.info.width || !decoded.info.height || decoded.info.width*decoded.info.height>maxPixels) throw Error('Invalid image');
  return {...decoded,format:metadata.format};
}
export async function inspectImage(bytes) {
  const image=await decode(bytes);
  return {format:image.format,width:image.info.width,height:image.info.height};
}
async function renderLayer({bytes,canvas,geometry:g}) {
  if (!canvas || !Number.isSafeInteger(canvas.width) || !Number.isSafeInteger(canvas.height) || canvas.width<1 || canvas.height<1 || canvas.width*canvas.height>maxPixels || !g || !['x','y','size','rotation','opacity'].every(k=>Number.isFinite(g[k])) || g.size<=0 || g.size>100 || Math.abs(g.rotation)>180 || g.opacity<=0 || g.opacity>100) throw Error('Invalid layout');
  const source=await decode(bytes);
  const width=Math.max(1,Math.round(canvas.width*g.size/100));
  const height=Math.ceil(width*source.info.height/source.info.width);
  const angle=g.rotation*Math.PI/180, projectedWidth=Math.ceil(Math.abs(width*Math.cos(angle))+Math.abs(height*Math.sin(angle))), projectedHeight=Math.ceil(Math.abs(width*Math.sin(angle))+Math.abs(height*Math.cos(angle)));
  if (width*height>maxPixels || projectedWidth>canvas.width+1 || projectedHeight>canvas.height+1 || projectedWidth*projectedHeight>maxPixels) throw Error('Artwork exceeds printable area');
  let layer=await sharp(source.data,{raw:source.info}).resize({width}).rotate(g.rotation,{background:{r:0,g:0,b:0,alpha:0}}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  if (g.opacity<100) for(let i=3;i<layer.data.length;i+=4) layer.data[i]=Math.round(layer.data[i]*g.opacity/100);
  const left=Math.round(canvas.width*g.x/100-layer.info.width/2),top=Math.round(canvas.height*g.y/100-layer.info.height/2);
  if (left<0 || top<0 || left+layer.info.width>canvas.width || top+layer.info.height>canvas.height) throw Error('Artwork exceeds printable area');
  return {input:layer.data,raw:layer.info,left,top};
}

export async function composeImage({bytes,canvas,geometry,layers}) {
  const sources=layers ?? [{bytes,geometry}];
  if (!Array.isArray(sources) || sources.length<1 || sources.length>3) throw Error('Invalid number of layers');
  const overlays=[];
  for (const source of sources) overlays.push(await renderLayer({...source,canvas}));
  const output=sharp({create:{width:canvas.width,height:canvas.height,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite(overlays);
  if (canvas.density!==undefined) {
    if (!Number.isSafeInteger(canvas.density) || canvas.density<1 || canvas.density>2400) throw Error('Invalid print density');
    output.withMetadata({density:canvas.density});
  }
  return output.png().toBuffer();
}

export async function handleArtworkImage(request,secret) {
  if (!authorized(request.authorization,secret)) return {status:401,body:{error:'Unauthorized'}};
  try {
    if (request.contentType==='application/octet-stream') return {status:200,body:await inspectImage(request.body)};
    if (request.contentType==='application/json') {
      const body=request.body;
      const parts=body?.layers ?? [body];
      if (!Array.isArray(parts) || parts.length<1 || parts.length>3) throw Error('Invalid layers');
      const layers=parts.map(part=>{
        if (typeof part?.image!=='string' || part.image.length>Math.ceil(maxBytes/3)*4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(part.image)) throw Error('Invalid image');
        return {bytes:Buffer.from(part.image,'base64'),geometry:part.geometry};
      });
      const bytes=await composeImage({layers,canvas:body.canvas});
      return {status:200,body:bytes,contentType:'image/png'};
    }
    return {status:400,body:{error:'Invalid request'}};
  } catch {return {status:400,body:{error:'Image could not be decoded or rendered'}};}
}
