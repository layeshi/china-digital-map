'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
const {chromium,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const [base,offlinePath,baseline]=process.argv.slice(2);
assert.ok(base && offlinePath,'Usage: node tools/verify_web_strategy.cjs WEB_URL OFFLINE_HTML [BASELINE_URL]');

async function ready(page,url) {
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('#load-status[hidden]').waitFor({state:'attached'});
}

async function search(page,query) {
  await page.locator('#search').fill(query);
  await page.getByRole('option').first().click();
}

async function theme(page,key) {
  await page.locator('#themes').click();
  await page.locator(`[data-theme="${key}"]`).click();
}

async function hash(page,key,value) {
  await page.waitForFunction(([key,value])=>new URLSearchParams(location.hash.slice(1)).get(key)===value,[key,value]);
}

async function strategy(page,url,mobile=false) {
  await ready(page,url);
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  assert.equal(await page.locator('.south-inset').isVisible(),true);
  assert.equal(await page.locator('#minimap').isVisible(),true);
  await page.locator('[data-city-code="110000"]').click();
  await page.getByRole('heading',{name:'北京市',exact:true}).waitFor();
  await page.locator('#close-sheet').click();
  assert.equal(await page.locator('#sidebar').isVisible(),false);
  await search(page,'杭州');
  await page.getByRole('heading',{name:'杭州市',exact:true}).waitFor();
  await hash(page,'region','330100');
  assert.match(await page.locator('.city-signature').innerText(),/信息技术服务.*3.47/s);
  await page.locator('[data-city-section="facility"] summary').click();
  await page.locator('[data-city-kind="facility"]').first().click();
  await page.locator('#object-details[open]').waitFor();
  assert.ok(await page.locator('#object-details a').count());
  await page.keyboard.press('Escape');
  await page.locator('[data-city-section="settlement"] summary').click();
  const settlement=page.locator('[data-city-kind="settlement"]').first();
  await settlement.click();
  assert.equal(await settlement.getAttribute('aria-pressed'),'true');
  await page.locator('.portrait-card > summary').click();
  await page.locator('.profile-peers [data-region="320100"]').click();
  await page.getByRole('heading',{name:'南京市',exact:true}).waitFor();
  await page.locator('[data-city-back]').click();
  await page.getByRole('heading',{name:'杭州市',exact:true}).waitFor();
  await page.locator('[data-drill="330100"]').click();
  assert.equal(await page.locator('[data-level="county"]').getAttribute('aria-pressed'),'true');
  await page.locator('#home').click();
  await search(page,'152200');
  await page.getByRole('heading',{name:'兴安盟',exact:true}).waitFor();
  assert.match(await page.locator('.metrics').innerText(),/地区生产总值\s+暂无数据/);
  await page.locator('#home').click();
  if (mobile) {
    await page.locator('#mobile-ranking').click();
    await page.locator('#rank-metric').waitFor();
    await page.locator('#close-sheet').click();
  }
}

async function metricsAndSharing(page) {
  await page.locator('[data-national=manufacturing]').click();
  assert.match(await page.locator('.national-report').innerText(),/制造业就业占比.*18.1%.*七普/s);
  await page.locator('[data-level=city]').click();
  await page.waitForFunction(()=>document.querySelector('.ranking-note')?.textContent.includes('地市'));
  assert.match(await page.locator('.ranking-note').innerText(),/地市.*七普/s);
  await page.locator('[data-national=manufacturing]').click();
  await page.locator('[data-national-advisor=manufacturing]').click();
  await page.locator('[data-dashboard-region]').first().click();
  await page.locator('[data-back-to-indicator]').click();
  await page.getByRole('heading',{name:'顾问内阁',exact:true}).waitFor();
  await page.locator('#home').click();
  await page.locator('#gdp-overview').click();
  assert.match(await page.locator('.national-report').innerText(),/134.81.*2024/s);
  await page.locator('[data-layer="population"]').click();
  await page.locator('.legend-distribution summary').click();
  await page.locator('[data-legend-min]').fill('20000000');
  await page.locator('[data-legend-max]').fill('40000000');
  await page.locator('.legend-range-form button').click();
  await hash(page,'values','20000000,40000000');
  assert.match(await page.locator('.ranking-note').innerText(),/筛中/);
  const histogram=await page.locator('.histogram-bars').boundingBox();
  await page.mouse.move(histogram.x+histogram.width*.1,histogram.y+10);
  await page.mouse.down();
  await page.mouse.move(histogram.x+histogram.width*.6,histogram.y+10,{steps:6});
  await page.mouse.up();
  assert.notEqual(await page.locator('[data-legend-min]').inputValue(),'20000000');
  await page.locator('[data-legend-min]').fill('20000000');
  await page.locator('[data-legend-max]').fill('40000000');
  await page.locator('.legend-range-form button').click();
  await page.locator('#open-explorer').click();
  if (await page.locator('[data-analysis-mode="compare"]').count()) await page.locator('[data-analysis-mode="compare"]').click();
  await page.locator('#scatter').waitFor();
  assert.ok(await page.locator('#explorer-summary').innerText());
  await page.locator('#share-view').click();
  assert.equal(new URL(await page.locator('#share-url').inputValue()).hash,new URL(page.url()).hash);
  const emitted=page.waitForEvent('download');
  await page.locator('#export-map').click();
  const image=await fs.readFile(await (await emitted).path());
  assert.equal(image.subarray(1,4).toString(),'PNG');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('#scatter').waitFor();
  await hash(page,'values','20000000,40000000');
  await search(page,'杭州');
  await hash(page,'region','330100');
  await page.goBack();
  await page.locator('#scatter').waitFor();
  assert.equal(page.url().includes('region=330100'),false);
  const out=page.waitForEvent('download');
  await page.locator('#explorer-export').click();
  assert.match(await fs.readFile(await (await out).path(),'utf8'),/区划代码/);
}

async function datasets(page) {
  await theme(page,'railFreightRoutes');
  await page.locator('#rail-freight-region').selectOption('110000');
  await page.locator('#rail-freight-partner').selectOption('330000');
  assert.match(await page.locator('[data-air-route="110000-330000"]').innerText(),/3 万吨/);
  await page.locator('#rail-freight-direction').selectOption('in');
  assert.match(await page.locator('[data-air-route="330000-110000"]').innerText(),/6 万吨/);
  await page.locator('#rail-freight-region').selectOption('460000');
  await page.locator('#rail-freight-partner').selectOption('460000');
  assert.match(await page.locator('[data-air-route="460000-460000"]').innerText(),/673 万吨/);
  await page.locator('#rail-freight-direction').selectOption('out');
  await page.locator('#rail-freight-partner').selectOption('120000');
  assert.match(await page.locator('[data-air-route="460000-120000"]').innerText(),/未公布|空白|暂无/);
  await page.locator('#rail-freight-partner').selectOption('110000');
  assert.match(await page.locator('[data-air-route="460000-110000"]').innerText(),/0 万吨/);
  await hash(page,'railFreightPartner','110000');
  await page.locator('#air-route-year').selectOption('2015');
  await hash(page,'railFreightYear','2015');
  await theme(page,'urbanEvolution');
  await page.locator('#urban-epoch').selectOption('2000');
  await page.getByText('2000 年 · 逐时点边界',{exact:true}).waitFor();
  await page.goto(base+'#map=1&layer=terrain&level=province&city=北京');
  await page.getByRole('heading',{name:'北京市',exact:true}).waitFor();
  await theme(page,'gdp2024');
  await page.locator('#county-stats-scope').selectOption('330000');
  await page.locator('#public-service-indicator').selectOption('incomeAll2024');
  await page.locator('[data-public-service-region="330105"]').click();
  assert.match(await page.locator('#public-service-content').innerText(),/86,062/);
}

async function legacyCountyLink(page,url) {
  // Captured with sharedViewURL() on the pre-migration atlas.
  const link='#map=1&level=county&scope=330000&layer=incomeAll2024&publicServiceFocus=330105&region=330000&at=756.845%2C475.964%2C52.5724&panel=publicServices';
  await page.goto('about:blank');
  await ready(page,url+link);
  await page.waitForFunction(()=>layer==='incomeAll2024' && getRegion(330105)?.metrics.incomeAll2024===86062);
  await page.locator('#public-service-indicator').waitFor();
  assert.equal(await page.locator('#public-service-indicator').inputValue(),'incomeAll2024');
  const county=page.locator('[data-public-service-region="330105"]');
  assert.equal(await county.getAttribute('aria-pressed'),'true');
  await county.click();
  await page.locator('#public-service-content').getByText(/86,062/).first().waitFor();
  await page.keyboard.press('Escape');
}

async function registeredFiscal(page,url) {
  await ready(page,url);
  const key='ds_fiscal_taxRevenueWan_2024_government_level';
  await theme(page,key);
  await page.locator('[data-level=county]').click();
  await hash(page,'level','county');
  await search(page,'迎江区');
  const source=page.locator(`[data-metric-source="${key}"][data-metric-region="340802"]`);
  await page.waitForFunction(key => getRegion(340802)?.metrics[key] === 216027,key);
  assert.match(await source.locator('..').innerText(),/216,027/);
  await source.click();
  const panel=page.locator('#indicator-source[open]');
  assert.match(await panel.innerText(),/安庆统计年鉴2025/);
  assert.match(await panel.innerText(),/迎江区列/);
  await page.keyboard.press('Escape');
}

async function verifyFiscalAndRanks(page,url) {
  await ready(page,url+'#map=1&level=province&panel=ranking&rank=ds_fiscal_budgetExpenditureWan_2024_jurisdiction');
  await page.locator('#rank-metric').waitFor();
  assert.equal(await page.locator('#rank-metric').inputValue(),'ds_fiscal_budgetExpenditureWan_2024_jurisdiction');
  assert.equal(await page.evaluate(()=>getRegion(110000).metrics[geography.rankingLayer]),8396.486);
  await page.locator('[data-level=city]').click();
  await page.waitForFunction(()=>regionScopeReady());
  await page.locator('#rank-metric').selectOption('ds_lifeexpectancy_lifeExpectancy_2020_birth');
  await page.locator('[data-page="1"]').click();
  assert.deepEqual(await page.locator('.rank-list li').evaluateAll(items=>items.filter(e=>
    /延边朝鲜族自治州|丽水市/.test(e.textContent)).map(e=>e.querySelector('.rank-index').textContent)),['25','25']);
  await page.locator('#open-explorer').click();
  const options=await page.locator('#explorer-x option').allTextContents();
  const health=options.filter(name=>name.startsWith('卫生技术人员数（2024年）'));
  assert(health.length>1);assert.equal(new Set(health).size,health.length);
  assert(health.some(name=>name.includes('江苏省')));
  await page.locator('[data-metric-query]').fill('江苏省 卫生技术人员数 2024');
  assert.equal(await page.locator('.metric-query-status').innerText(),'匹配 1 项');
  assert.equal(await page.locator('#explorer-x option').count(),2); // matching metric and current axis
  await page.locator('[data-metric-query]').fill('');
}

async function missingHex(page,url) {
  await ready(page,url);
  await page.locator('[data-layer="hex"]').click();
  await page.waitForFunction(()=>Boolean(hexView.data));
  await page.evaluate(()=>centerAt(743.276,328.610,42,false,{x:view.width*.5,y:view.height*.5}));
  await page.waitForFunction(()=>hexView.level?.spacingKm===15);
  const map=await page.locator('#terrain').boundingBox();
  await page.mouse.click(map.x+map.width*.5,map.y+map.height*.5);
  await page.locator('#hex-details[open]').waitFor();
  assert.match(await page.locator('#hex-details-content').innerText(),/平均海拔\s+暂无样本/);
}

async function measure(browser,url) {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.addInitScript(()=>{
    const observer=new MutationObserver(()=>{
      if (document.querySelector('#load-status[hidden]')) {
        window.mapReadyTime=performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document,{attributes:true,subtree:true,attributeFilter:['hidden']});
  });
  await ready(page,url);
  await search(page,'杭州');
  await page.waitForTimeout(500);
  const result=await page.evaluate(async()=>{
    const initial=view.x;
    const frames=[];
    const intervals=[];
    let previous=null;
    for(let i=0;i<40;i++) {
      const timestamp=await new Promise(requestAnimationFrame);
      if (previous!==null) intervals.push(timestamp-previous);
      previous=timestamp;
      const start=performance.now();
      view.x=initial+i*2;
      draw();
      frames.push(performance.now()-start);
    }
    view.x=initial;
    frames.sort((a,b)=>a-b);
    intervals.sort((a,b)=>a-b);
    return {readyMs:Math.round(window.mapReadyTime),drawP50:frames[20],drawP95:frames[38],frameP95:intervals[37]};
  });
  await page.close();
  return result;
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const desktop=await browser.newPage({viewport:{width:1440,height:900}});
    desktop.setDefaultTimeout(10000);
    const errors=[];
    desktop.on('pageerror',error=>errors.push(error.message));
    await strategy(desktop,base);
    await metricsAndSharing(desktop);
    await datasets(desktop);
    await legacyCountyLink(desktop,base);
    await registeredFiscal(desktop,base);
    await verifyFiscalAndRanks(desktop,base);
    await missingHex(desktop,base);
    assert.deepEqual(errors,[]);
    await desktop.close();
    const phone=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844}});
    phone.setDefaultTimeout(10000);
    await strategy(phone,base,true);
    await phone.close();
    const offline=await browser.newPage({viewport:{width:1440,height:900}});
    await offline.route(/^https?:/,route=>route.abort());
    await strategy(offline,pathToFileURL(offlinePath).href);
    await legacyCountyLink(offline,pathToFileURL(offlinePath).href);
    await registeredFiscal(offline,pathToFileURL(offlinePath).href);
    await verifyFiscalAndRanks(offline,pathToFileURL(offlinePath).href);
    await offline.close();
    if (baseline) {
      const samples=[[],[]];
      for (let run=0;run<3;run++) {
        samples[0].push(await measure(browser,baseline));
        samples[1].push(await measure(browser,base));
      }
      console.log('Baseline / current, 3 independent local browser contexts:',JSON.stringify(samples));
    }
    console.log('Desktop, mobile-size and offline strategy checks passed.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
