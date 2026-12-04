// Trusted preparation seam for fixture rehearsal. The template and compositor
// must come from server configuration, never from the shopper's request.
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function digest(bytes) {return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));}
const encoder=new TextEncoder();
export async function prepareCustomerPrint({owner,line,art,stock,template,composite,renders,validateOnly=false}) {
  if (!/^[a-f0-9]{64}$/.test(owner||'') || !line || line.product!=='tee' || line.model!==108 || line.color!=='White' || line.size!=='M' || line.variantId!==4874 || !Number.isInteger(line.quantity) || line.quantity<1 || line.quantity>5 || line.placement!=='front' || !Array.isArray(line.layers) || (line.layers.length<1 || line.layers.length>3) || !art?.read || typeof composite!=='function' || !renders?.put) throw Error('Unsupported custom offer');
  if (!template || typeof template.version!=='string' || !template.version || !Number.isFinite(template.widthInches) || !Number.isFinite(template.heightInches) || !Number.isFinite(template.minDpi) || template.widthInches<=0 || template.heightInches<=0 || template.minDpi<=0) throw Error('Verified template required');
  const snapshotLayers=[], renderLayers=[];
  const uploaded=line.layers.filter(layer=>/^upload:[a-f0-9]{32}$/.test(layer?.art || ''));
  if (uploaded.length!==1) throw Error('One customer upload is required');
  for (const layer of line.layers) {
    const upload=layer.art===uploaded[0].art;
    const g=layer.geometry;
    if (!g || !['x','y','size','rotation','opacity'].every(k=>typeof g[k]==='number' && Number.isFinite(g[k])) ||
      g.size<=0 || g.size>100 || Math.abs(g.rotation)>180 || g.opacity<=0 || g.opacity>100) throw Error('Invalid placement');
    const source=upload ? await art.read({owner,id:layer.art.slice(7)}) : await stock?.(layer.art);
    if (!source || (!upload && (Number(layer.artworkVersion)!==source.version || layer.ink)) ||
      !(source.bytes instanceof Uint8Array) || !Number.isSafeInteger(source.width) || !Number.isSafeInteger(source.height) ||
      source.width<=0 || source.height<=0 || !['image/png','image/jpeg'].includes(source.contentType)) throw Error('Artwork unavailable');
    const width=g.size/100*template.widthInches, height=width*source.height/source.width;
    if (source.width/width<template.minDpi) throw Error('Increase image resolution or shrink the print');
    const angle=g.rotation*Math.PI/180;
    const projectionX=(Math.abs(width*Math.cos(angle))+Math.abs(height*Math.sin(angle)))/template.widthInches*100;
    const projectionY=(Math.abs(width*Math.sin(angle))+Math.abs(height*Math.cos(angle)))/template.heightInches*100;
    if (g.x-projectionX/2<0 || g.x+projectionX/2>100 || g.y-projectionY/2<0 || g.y+projectionY/2>100) throw Error('Artwork exceeds printable area');
    if (!validateOnly) {
      const geometry={x:g.x,y:g.y,size:g.size,rotation:g.rotation,opacity:g.opacity};
      snapshotLayers.push({art:layer.art,...(!upload ? {artworkVersion:source.version}:{}),sourceDigest:await digest(source.bytes),width:source.width,height:source.height,geometry});
      renderLayers.push({bytes:new Uint8Array(source.bytes),contentType:source.contentType,width:source.width,height:source.height,geometry});
    }
  }
  if (validateOnly) return {quoteReady:true};
  const snapshot={variantId:4874,quantity:line.quantity,technique:'dtg',placement:'front',template:{version:template.version,widthInches:template.widthInches,heightInches:template.heightInches,minDpi:template.minDpi,...(template.widthPixels!==undefined?{widthPixels:template.widthPixels}:{}),...(template.heightPixels!==undefined?{heightPixels:template.heightPixels}:{})},layers:snapshotLayers};
  const layoutDigest=await digest(encoder.encode(JSON.stringify(snapshot)));
  const output=await composite({template:{...template},layers:renderLayers});
  if (!(output instanceof Uint8Array) || !output.byteLength) throw Error('Render unavailable');
  const renderDigest=await digest(output);
  await renders.put(renderDigest,new Uint8Array(output));
  return {snapshot,layoutDigest,renderDigest};
}

// Verify the content-addressed artifact before granting provider access.
export async function readVerifiedRender(renders,renderDigest) {
  if (!/^[a-f0-9]{64}$/.test(renderDigest || '') || typeof renders?.get!=='function') throw Error('Invalid render reference');
  const bytes=await renders.get(renderDigest);
  if (!(bytes instanceof Uint8Array) || await digest(bytes)!==renderDigest) throw Error('Render is missing or changed');
  return bytes;
}
