// Non-transactional proof renderer. Inputs are decoded, local editor sources;
// checkout independently validates its own limited, server-owned contract.
(() => {
  const planes = Object.freeze({'16884:Front':{width:2400,height:3200,dpi:200},'16884:Back':{width:2400,height:3200,dpi:200},'4874:Front':{width:2400,height:3200,dpi:200}});
  const supports=(variant,placement)=>Boolean(planes[`${variant}:${placement}`]);
  function letterSourceDpi({variant,placement,layers}) {
    const plane=planes[`${variant}:${placement}`];
    if (!plane || !Array.isArray(layers) || !globalThis.TacklePrintText) throw Error('Unverified print placement');
    const ctx=document.createElement('canvas').getContext('2d'),result=[];
    for (const [index,layer] of layers.entries()) if (layer.kind==='text') {
      const g=layer.geometry;if (!g || !Number.isFinite(g.size) || !Number.isFinite(g.height??g.size) || g.size<=0 || (g.height??g.size)<=0) throw Error('Invalid text layer');
      const width=Math.ceil(plane.width*g.size/100),height=Math.ceil(plane.width*(g.height??g.size)/100);
      result.push(...TacklePrintText.sourceDpi(ctx,layer,width,height,plane.dpi).map(item=>({...item,layerIndex:index})));
    }
    return result;
  }
  function path(ctx,clip,w,h) {
    const x=clip.x*w/100,y=clip.y*h/100,cw=clip.width*w/100,ch=clip.height*h/100;
    ctx.beginPath();
    // Match the editor's 96-point circle so the crop boundary is shared.
    if (clip.shape==='circle') {for(let i=0;i<96;i++){const a=-Math.PI/2+i*Math.PI*2/96,px=x+cw*(1+Math.cos(a))/2,py=y+ch*(1+Math.sin(a))/2;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}ctx.closePath();}
    else if (clip.shape==='diamond') {ctx.moveTo(x+cw/2,y);ctx.lineTo(x+cw,y+ch/2);ctx.lineTo(x+cw/2,y+ch);ctx.lineTo(x,y+ch/2);ctx.closePath();}
    else if (!clip.shape || clip.shape==='box') ctx.rect(x,y,cw,ch);
    else throw Error('Unsupported clip shape');
  }
  function render({variant,placement,layers}) {
    const plane=planes[`${variant}:${placement}`];
    if (!plane || !Array.isArray(layers)) throw Error('Unverified print placement');
    const canvas=document.createElement('canvas'); canvas.width=plane.width; canvas.height=plane.height;
    const ctx=canvas.getContext('2d');
    for (const layer of layers) {
      if (!layer || !['image','fill','border','text'].includes(layer.kind)) throw Error('Unsupported print layer');
      ctx.save();
      if (layer.clip) {path(ctx,layer.clip,canvas.width,canvas.height);ctx.clip();}
      if (layer.kind==='fill' || layer.kind==='border') {
        if (!layer.bounds || !/^#[0-9a-f]{6}$/i.test(layer.color||'')) throw Error('Invalid shape');
        path(ctx,layer.bounds,canvas.width,canvas.height);
        if (layer.kind==='fill') {ctx.fillStyle=layer.color;ctx.fill();}
        else {ctx.strokeStyle=layer.color;ctx.lineWidth=layer.width*canvas.width/100;ctx.stroke();}
      } else if (layer.kind==='text') {
        const g=layer.geometry;
        if (!g || ![g.x,g.y,g.size,g.height??g.size,g.rotation??0,g.opacity??100].every(Number.isFinite) || g.size<=0 || (g.height??g.size)<=0 || (g.opacity??100)<0 || (g.opacity??100)>100 || !globalThis.TacklePrintText) throw Error('Invalid text layer');
        const width=canvas.width*g.size/100,height=canvas.width*(g.height??g.size)/100;
        const textCanvas=document.createElement('canvas');textCanvas.width=Math.ceil(width);textCanvas.height=Math.ceil(height);
        TacklePrintText.draw(textCanvas.getContext('2d'),layer,textCanvas.width,textCanvas.height);
        ctx.translate(g.x*canvas.width/100,g.y*canvas.height/100);ctx.rotate((g.rotation??0)*Math.PI/180);ctx.globalAlpha=(g.opacity??100)/100;
        ctx.drawImage(textCanvas,-width/2,-height/2,width,height);
      } else {
        const g=layer.geometry, source=layer.image, sw=source?.naturalWidth ?? source?.width, sh=source?.naturalHeight ?? source?.height;
        if (!g || !source || !sw || !sh || ![g.x,g.y,g.size,g.height??g.size,g.rotation??0,g.opacity??100].every(Number.isFinite) || g.size<=0 || (g.height??g.size)<=0 || (g.opacity??100)<0 || (g.opacity??100)>100) throw Error('Invalid image layer');
        const width=canvas.width*g.size/100, height=canvas.width*(g.height??g.size)/100;
        // Match object-fit:contain in the editor's square, then its independent
        // vertical scale. Scaling the source into a rectangle would differ.
        const ratio=Math.min(width/sw,width/sh), iw=sw*ratio, ih=sh*ratio*height/width;
        ctx.translate(g.x*canvas.width/100,g.y*canvas.height/100);ctx.rotate((g.rotation??0)*Math.PI/180);ctx.globalAlpha=(g.opacity??100)/100;
        if (layer.tint) {
          if (!/^#[0-9a-f]{6}$/i.test(layer.tint)) throw Error('Invalid tint');
          const temp=document.createElement('canvas');temp.width=Math.ceil(iw);temp.height=Math.ceil(ih);
          const t=temp.getContext('2d');t.drawImage(source,0,0,temp.width,temp.height);t.globalCompositeOperation='source-in';t.fillStyle=layer.tint;t.fillRect(0,0,temp.width,temp.height);ctx.drawImage(temp,-iw/2,-ih/2,iw,ih);
        } else ctx.drawImage(source,-iw/2,-ih/2,iw,ih);
      }
      ctx.restore();
    }
    return canvas;
  }
  // Replace pHYs with pixels/metre and a valid PNG CRC. PNG density uses integer
  // metres, so 200 DPI is represented as 7874 pixels/metre (199.9996 DPI).
  function densityPng(bytes,dpi=200) {
    if (!(bytes instanceof Uint8Array) || !Number.isFinite(dpi) || dpi<=0 || bytes.length<33 || [137,80,78,71,13,10,26,10].some((v,i)=>bytes[i]!==v)) throw Error('Invalid PNG');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), parts=[bytes.slice(0,8)];let pos=8,done=false;
    const crc=data=>{let c=0xffffffff;for(const b of data){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
    const chunk=new Uint8Array(21),v=new DataView(chunk.buffer);v.setUint32(0,9);chunk.set([112,72,89,115],4);const ppm=Math.round(dpi/0.0254);v.setUint32(8,ppm);v.setUint32(12,ppm);chunk[16]=1;v.setUint32(17,crc(chunk.slice(4,17)));
    while(pos+12<=bytes.length){const len=view.getUint32(pos),end=pos+12+len;if(end>bytes.length) throw Error('Invalid PNG chunk');const name=String.fromCharCode(...bytes.slice(pos+4,pos+8));if(name!=='pHYs')parts.push(bytes.slice(pos,end));if(name==='IHDR')parts.push(chunk);pos=end;if(name==='IEND'){done=true;break;}}
    if(!done || pos!==bytes.length)throw Error('Invalid PNG');const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const part of parts){out.set(part,offset);offset+=part.length;}return out;
  }
  async function png(canvas,dpi=200) {const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('PNG encoding failed')),'image/png'));return new Blob([densityPng(new Uint8Array(await blob.arrayBuffer()),dpi)],{type:'image/png'});}
  globalThis.TacklePrintExport={render,png,densityPng,supports,letterSourceDpi};
})();
