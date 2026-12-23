import assert from 'node:assert/strict';
import { join } from 'node:path';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.COUNT_WEBKIT ? webkit : chromium;
const browser = await engine.launch(process.env.COUNT_WEBKIT ? {} : {executablePath:process.env.CHROME_PATH,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-quic']});
const out=process.env.SHOTS;
try {
 for (const [width,height,touch] of [[160,370,false],[320,568,true],[568,320,true],[1280,800,false]]) {
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',hasTouch:touch});
  await context.routeWebSocket('**/*', s=>s.close());
  await context.route('**/*',r=>{const u=new URL(r.request().url());return u.origin==='http://127.0.0.1:18838' && r.request().method()==='GET' && !/counter|analytics|^\/(api|functions)\//i.test(u.pathname)?r.continue():r.abort()});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:18838/',{waitUntil:'load'});
  const activate=async locator=>{if(touch)await locator.tap();else await locator.press('Enter')};
  await activate(page.getByRole('button',{name:'Go ice fishing with Bryan',exact:true}));
  await page.getByRole('button',{name:'Start Game',exact:true}).waitFor({timeout:45000});
  await activate(page.getByRole('button',{name:'Changelog',exact:true}));
  const reader=page.getByRole('dialog',{name:'Changelog',exact:true}), img=reader.locator('img');await reader.waitFor();
  const prev=reader.getByRole('button',{name:'Previous screenshot'}),next=reader.getByRole('button',{name:'Next screenshot'});
  const check=async (name,count)=>{
   await page.waitForFunction(([expected,n])=>{const i=document.querySelector('.game-log img');return i?.complete&&i.naturalWidth>0&&i.currentSrc.endsWith('/'+expected+'.webp')&&document.querySelector('.log-picture-count')?.textContent.trim()===n},[name,count]);
   for(const button of [prev,next]) {
    if(await button.isDisabled())continue;
    await page.keyboard.press('Tab');await button.focus();
    const result=await reader.evaluate(el=>{
     const rangeFor=node=>{const r=document.createRange();r.selectNodeContents(node);return [...r.getClientRects()].map(x=>({left:x.left,right:x.right,top:x.top,bottom:x.bottom}))};
     const texts=[...rangeFor(el.querySelector('.log-picture-count')),...rangeFor(el.querySelector('.log-caption'))];
     const buttons=[...el.querySelectorAll('[data-picture-previous],[data-picture-next]')].map(b=>{const r=b.getBoundingClientRect(),s=getComputedStyle(b),d=b===document.activeElement&&s.outlineStyle!=='none'?parseFloat(s.outlineWidth)+Math.max(0,parseFloat(s.outlineOffset)):0;return {left:r.left-d,right:r.right+d,top:r.top-d,bottom:r.bottom+d,width:r.width,height:r.height,focus:b===document.activeElement}});
     return {texts,buttons};
    });
    for(const b of result.buttons){assert.ok(b.width>=44&&b.height>=44,JSON.stringify(result));for(const t of result.texts)assert.ok(t.right<=b.left||t.left>=b.right||t.bottom<=b.top||t.top>=b.bottom,JSON.stringify({width,name,count,...result}));}
    const visibleCount=await reader.locator('.log-picture-count').evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight});
    assert.ok(visibleCount, 'the count stays visible while a picture arrow has focus');
    if(out)await page.screenshot({path:join(out,`${process.env.COUNT_WEBKIT?'webkit':'edge'}-${width}-${name}-${await button.getAttribute('data-picture-next')!==null?'next':'prev'}.png`)});
   }
  };
  await activate(next);await check('preview-practice','2 / 4');
  await activate(next);await activate(next);await check('preview-timer','4 / 4');
  await reader.getByRole('combobox',{name:'Build'}).selectOption('v104');await activate(next);await check('v104-restore','2 / 2');
  await reader.getByRole('combobox',{name:'Build'}).selectOption('v7');await img.waitFor();assert.equal(await reader.locator('.log-picture-nav').isVisible(),false);
  assert.deepEqual(errors,[]);console.log(`PASS ${process.env.COUNT_WEBKIT?'WebKit':'Edge'} ${width}x${height}`);await context.close();
 }
} finally {await browser.close()}
