import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
test('proof PNG preserves mask, black ink, transparent background and density',async t=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});t.after(()=>browser.close());
 const page=await browser.newPage();await page.addScriptTag({content:await readFile(new URL('./storefront/print-text.js',import.meta.url),'utf8')});await page.addScriptTag({content:await readFile(new URL('./storefront/print-export.js',import.meta.url),'utf8')});
 const font=(await readFile(new URL('./storefront/assets/dm-sans.woff2',import.meta.url))).toString('base64');
 await page.evaluate(async data=>{const f=new FontFace('TacklePrintFont',`url(data:font/woff2;base64,${data})`,{weight:'900'});document.fonts.add(await f.load());},font);
 const result=await page.evaluate(async()=>{
  const image=document.createElement('canvas');image.width=100;image.height=100;const i=image.getContext('2d');i.fillStyle='#f00';i.fillRect(0,0,100,100);
  const canvas=TacklePrintExport.render({variant:16884,placement:'Front',layers:[{kind:'image',image,geometry:{x:50,y:50,size:80},clip:{x:25,y:25,width:50,height:50,shape:'circle'}},{kind:'fill',bounds:{x:0,y:0,width:10,height:10},color:'#000000'}]});
  const c=canvas.getContext('2d');const px=(x,y)=>Array.from(c.getImageData(x,y,1,1).data);
  const bytes=new Uint8Array(await (await TacklePrintExport.png(canvas)).arrayBuffer());
  let p=8,phys;while(p<bytes.length){const v=new DataView(bytes.buffer);const n=v.getUint32(p);const name=String.fromCharCode(...bytes.slice(p+4,p+8));if(name==='pHYs')phys=[v.getUint32(p+8),v.getUint32(p+12),bytes[p+16]];p+=n+12;}
  const tint=TacklePrintExport.render({variant:16884,placement:'Back',layers:[{kind:'image',image,geometry:{x:50,y:50,size:40,height:80},tint:'#00ff00',clip:{x:0,y:0,width:100,height:100,shape:'diamond'}}]}).getContext('2d');
  let badPlane=false,badLayer=false;try{TacklePrintExport.render({variant:16884,placement:'Wrap',layers:[]});}catch{badPlane=true;}try{TacklePrintExport.render({variant:16884,placement:'Back',layers:[{kind:'unknown'}]});}catch{badLayer=true;}
  const lettering=TacklePrintExport.render({variant:16884,placement:'Front',layers:[{kind:'text',text:'AB',style:{color:'#ffffff'},artRanges:[{start:0,end:1,art:'portrait'}],artImages:{portrait:image},geometry:{x:50,y:50,size:70,height:30}}]}).getContext('2d').getImageData(0,0,2400,3200).data;
  let redInk=0,whiteInk=0;for(let i=0;i<lettering.length;i+=4){if(lettering[i+3]===255&&lettering[i]===255&&lettering[i+1]===0)redInk++;if(lettering[i+3]===255&&lettering[i]===255&&lettering[i+1]===255)whiteInk++;}
  const data={text:'AB',style:{color:'#ffffff'},artRanges:[{start:0,end:1,art:'portrait'}],artImages:{portrait:image}},measure=document.createElement('canvas').getContext('2d');
  const large=TacklePrintText.sourceDpi(measure,data,1680,720,200)[0],small=TacklePrintText.sourceDpi(measure,data,840,360,200)[0];
  const fromLayer=TacklePrintExport.letterSourceDpi({variant:16884,placement:'Front',layers:[{kind:'text',...data,geometry:{size:70,height:30}}]})[0];
  return {size:[canvas.width,canvas.height],clear:px(2300,3100),black:px(20,20),red:px(1200,1600),outside:px(650,850),phys,tint:Array.from(tint.getImageData(1200,1600,1,1).data),badPlane,badLayer,redInk,whiteInk,large,small,fromLayer,supported:TacklePrintExport.supports(16884,'Front'),wrap:TacklePrintExport.supports(16884,'Wrap')};
 });
 assert.deepEqual(result.size,[2400,3200]);assert.deepEqual(result.clear,[0,0,0,0]);assert.deepEqual(result.black,[0,0,0,255]);assert.deepEqual(result.red,[255,0,0,255]);assert.deepEqual(result.outside,[0,0,0,0]);assert.deepEqual(result.phys,[7874,7874,1]);assert.deepEqual(result.tint,[0,255,0,255]);assert.equal(result.badPlane,true);assert.equal(result.badLayer,true);assert.ok(result.redInk>100);assert.ok(result.whiteInk>100);
 assert.ok(result.large.dpi<200);assert.ok(result.small.dpi>result.large.dpi);assert.equal(result.large.dpi,Math.min(result.large.dpiX,result.large.dpiY));
 assert.equal(result.fromLayer.dpi,result.large.dpi);assert.equal(result.fromLayer.layerIndex,0);assert.equal(result.supported,true);assert.equal(result.wrap,false);
});
