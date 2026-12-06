// Shared editor/export lettering. Ranges use UTF-16 DOM selection offsets.
// Callers must load the bundled TacklePrintFont before drawing.
(() => {
  // Uses the same font, character advances, range padding and cover scale as
  // draw(). width/height are output pixels, and ppi is the verified plane DPI.
  // Report each source separately; clipping to glyphs cannot add source detail.
  function sourceDpi(ctx,{text,style={},artRanges=[],artImages={}},width,height,ppi) {
    if (typeof text!=='string' || !Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(ppi) || width<=0 || height<=0 || ppi<=0 || !Array.isArray(artRanges)) throw Error('Invalid lettering');
    if (![...document.fonts].some(font=>font.family==='TacklePrintFont' && font.status==='loaded')) throw Error('Print font is not loaded');
    if (style.fontFamily && style.fontFamily!=='sans-serif') throw Error('Unsupported lettering style');
    ctx.save();ctx.font=`900 ${height*.72}px TacklePrintFont`;let offset=0,total=0;const chars=[];
    for (const char of text) {const advance=ctx.measureText(char).width;chars.push({start:offset,end:offset+char.length,advance});offset+=char.length;total+=advance;}ctx.restore();
    const boundaries=new Set([0,...chars.map(c=>c.end)]),ranges=[...artRanges].sort((a,b)=>a.start-b.start),scale=Math.min(1,width*.95/Math.max(total,1));let previousEnd=0;
    return ranges.map(r=>{
      const source=artImages[r.art],sw=source?.naturalWidth ?? source?.width,sh=source?.naturalHeight ?? source?.height;
      if (!Number.isInteger(r.start) || !Number.isInteger(r.end) || r.start<previousEnd || r.end<=r.start || r.end>text.length || !boundaries.has(r.start) || !boundaries.has(r.end) || !sw || !sh) throw Error('Invalid letter artwork');
      previousEnd=r.end;const advance=chars.filter(c=>c.start>=r.start && c.end<=r.end).reduce((sum,c)=>sum+c.advance,0),pad=height*.2;
      const cw=Math.max(1,Math.ceil(advance+pad*2)),ch=Math.max(1,Math.ceil(height)),factor=Math.max(cw/sw,ch/sh);
      const widthInches=sw*factor*scale/ppi,heightInches=sh*factor/ppi,dpiX=sw/widthInches,dpiY=sh/heightInches;
      return {art:r.art,start:r.start,end:r.end,widthInches,heightInches,dpiX,dpiY,dpi:Math.min(dpiX,dpiY)};
    });
  }
  function draw(ctx,{text,style={},artRanges=[],artImages={}},width,height) {
    if (typeof text!=='string' || text.length>200 || !Number.isFinite(width) || !Number.isFinite(height) || width<=0 || height<=0 || !Array.isArray(artRanges)) throw Error('Invalid lettering');
    if (![...document.fonts].some(font=>font.family==='TacklePrintFont' && font.status==='loaded')) throw Error('Print font is not loaded');
    const color=style.color ?? '#ffffff';
    if (!/^#[0-9a-f]{6}$/i.test(color) || (style.fontFamily && style.fontFamily!=='sans-serif')) throw Error('Unsupported lettering style');
    ctx.save();ctx.font=`900 ${height*.72}px TacklePrintFont`;ctx.textBaseline='middle';ctx.textAlign='left';
    const chars=[];let offset=0,total=0;
    for (const char of text) {const advance=ctx.measureText(char).width;chars.push({char,start:offset,end:offset+char.length,advance});offset+=char.length;total+=advance;}
    const boundaries=new Set([0,...chars.map(c=>c.end)]), ranges=[...artRanges].sort((a,b)=>a.start-b.start);
    let previousEnd=0;
    for (const r of ranges) {if (!Number.isInteger(r.start) || !Number.isInteger(r.end) || r.start<previousEnd || r.end<=r.start || r.end>text.length || !boundaries.has(r.start) || !boundaries.has(r.end) || typeof r.art!=='string' || !artImages[r.art]) throw Error('Invalid letter artwork');previousEnd=r.end;}
    const scale=Math.min(1,width*.95/Math.max(total,1));ctx.translate((width-total*scale)/2,height/2);ctx.scale(scale,1);
    let x=0,index=0;
    while(index<chars.length) {
      const item=chars[index],range=ranges.find(r=>r.start===item.start);
      if (!range) {ctx.fillStyle=color;ctx.fillText(item.char,x,0);x+=item.advance;index++;continue;}
      const source=artImages[range.art],sw=source.naturalWidth ?? source.width,sh=source.naturalHeight ?? source.height;
      if (!sw || !sh) throw Error('Letter artwork unavailable');
      let end=index,advance=0;while(end<chars.length && chars[end].end<=range.end){advance+=chars[end].advance;end++;}
      const pad=height*.2, cw=Math.max(1,Math.ceil(advance+pad*2)),ch=Math.max(1,Math.ceil(height));
      const mask=document.createElement('canvas');mask.width=cw;mask.height=ch;const m=mask.getContext('2d');
      m.font=`900 ${height*.72}px TacklePrintFont`;m.textBaseline='middle';m.fillStyle='#fff';let px=pad;
      for(let i=index;i<end;i++){m.fillText(chars[i].char,px,height/2);px+=chars[i].advance;}
      m.globalCompositeOperation='source-in';const factor=Math.max(cw/sw,ch/sh),iw=sw*factor,ih=sh*factor;m.drawImage(source,(cw-iw)/2,(ch-ih)/2,iw,ih);
      ctx.drawImage(mask,x-pad,-height/2);x+=advance;index=end;
    }
    ctx.restore();
  }
  globalThis.TacklePrintText={draw,sourceDpi};
})();
