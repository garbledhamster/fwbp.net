import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const url = new URL(process.env.FISHING_QA_URL || 'http://127.0.0.1:18992/');
assert.equal(url.hostname, '127.0.0.1');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const [width,height] of [[1205,735],[1205,660],[568,320],[320,568],[160,370]]) {
    const context = await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const req=route.request(), target=new URL(req.url());
      if(req.method() !== 'GET' || target.origin !== url.origin || /counter|analytics|^\/(api|functions)\//i.test(target.pathname)) return route.abort();
      if(target.pathname.endsWith('/game/changelog.json')) {
        const data=await (await route.fetch()).json();
        data.unshift({build:'preview',date:'2026-12-23',title:'Comparison fixture',notes:['Visual change'],alt:'Comparison of game screens',commit:'abcdef1',comparisons:[{title:'Catch panel',before:{file:'v105.webp',alt:'Before view of the catch panel',callout:'Old title'},after:{file:'v104.webp',alt:'After view of the catch panel',callout:'New title'}},{title:'Missing fixture',before:{file:'v105.webp',alt:'Before view of a second panel',callout:'Before'},after:{file:'missing-fixture.webp',alt:'Missing after view',callout:'After'}}]});
        return route.fulfill({json:data});
      }
      return route.continue();
    });
    const page=await context.newPage();
    await page.goto(url.href); await page.getByRole('button',{name:'Go ice fishing with Bryan',exact:true}).click();
    await page.getByRole('button',{name:'Changelog',exact:true}).click();
    const reader=page.getByRole('dialog',{name:'Changelog',exact:true});
    for (const side of ['Before','After']) {
      const photo=reader.getByRole('button',{name:`Enlarge ${side.toLowerCase()} screenshot`});
      await photo.waitFor({state:'visible',timeout:4000});
      await photo.click(); const viewer=page.getByRole('dialog',{name:'Screenshot',exact:true}); await viewer.waitFor();
      await viewer.getByRole('button',{name:'Back'}).click();
      assert.ok(await photo.evaluate(el=>el===document.activeElement),`${side} focus returns`);
    }
    assert.ok(await reader.getByText('Old title',{exact:true}).isVisible());
    assert.ok(await reader.getByText('New title',{exact:true}).isVisible());
    if(width >= 721) {
      const rect=await reader.getByRole('button',{name:'Next comparison'}).boundingBox(), area=await reader.locator('article').boundingBox();
      assert.ok(rect.y + rect.height <= area.y + area.height + 1, 'comparison navigation is fully visible');
    }
    if(process.env.SHOTS) await page.screenshot({path:`${process.env.SHOTS}/comparison-${width}.png`});
    await reader.getByRole('button',{name:'Next comparison'}).click();
    await reader.locator('.log-comparison figure').nth(1).getByText('Screenshot unavailable').waitFor();
    assert.equal(await reader.locator('.log-after img').getAttribute('src'), null, 'missing image has no stale source');
    await reader.getByRole('combobox',{name:'Build'}).selectOption('v105');
    await reader.locator('.log-single:not(:disabled) img').waitFor();
    assert.ok(new URL(await reader.locator('.log-single img').getAttribute('src')).pathname.endsWith('/v105.webp'));
    assert.ok(await reader.locator('.log-comparison').isHidden());
    const next=reader.getByRole('button',{name:'Next screenshot'}); await next.waitFor();
    if(width>250) {
      const rect=await next.boundingBox(), area=await reader.locator('article').boundingBox();
      assert.ok(rect.y>=area.y && rect.y+rect.height<=area.y+area.height+1,`arrow clipped ${width}: ${JSON.stringify({rect,area})}`);
    }
    await context.close(); console.log(`PASS ${width}x${height}`);
  }
} finally {await browser.close();}
