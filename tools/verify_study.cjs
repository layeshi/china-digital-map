'use strict';
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const core=require('../dist/assets/study');
const family={members:[{year:'2018',prop:'a',key:'a'},{year:'2020',prop:'b',key:'b'}],unit:'%'};
const sparse=core.matrix(family,[{metrics:{a:0,b:3}},{metrics:{a:7}}],0,1);
assert.deepEqual(sparse.map(r=>r.cells),[['0','7'],['—','—'],['3','—'],['3','—']]);
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try {
  for(const target of process.argv.slice(2)){
   const context=await browser.newContext({viewport:{width:1440,height:980}});
   await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}}));
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const base=target.startsWith('http')?target:pathToFileURL(resolve(target)).href;
   const key='ds_fiscal_budgetRevenueWan_2025_jurisdiction';
   await page.goto(base+'#map=1&level=county&scope=510000&layer='+key+'&panel=ranking');
   await page.locator('#study-common').waitFor();
   const note=()=>page.locator('.ranking-note').innerText();
   assert.match(await note(),/52 \/ 183/);
   await page.locator('[data-best-year]').click();assert.match(await note(),/167 \/ 183/);
   await page.locator('#study-common').check();const n=Number((await note()).match(/在(\d+) 个/)[1]);assert(n>0&&n<=52);
   await page.locator('#study-rank-year').selectOption(key);assert.match(await note(),new RegExp('在'+n+' 个各年'));
   await page.locator('[data-study-note]:visible').first().click();await page.waitForFunction(()=>window.copied?.includes('实际参排'));
   assert.match(await page.evaluate(()=>window.copied),/第四十版/);
   const share=await page.evaluate(()=>sharedViewURL());await page.goto(share);
   await page.locator('#study-common:checked').waitFor();assert.match(await note(),new RegExp('在'+n+' 个各年'));
   await page.locator('#search').fill('人均预期寿命');const result=page.getByRole('option',{name:/人均预期寿命/});assert.equal(await result.count(),1);await result.click();
   await page.locator('[data-study-open]:visible').first().click();
   await page.locator('#study-level').selectOption('city');
   for(const name of ['杭州','南京','苏州']){
     await page.locator('#study-region').fill(name);await page.locator('#study-body [data-insert]').first().click();
   }
   await page.locator('#study-metric').fill('人均预期寿命');await page.locator('[data-choose]').first().click();
   const table=page.locator('.study-table');
   await table.waitFor();assert.match(await table.innerText(),/首末期变化\s+4.21\s+5.43\s+4.09/);
   await page.locator('[data-pin]').click();await page.locator('#study-to').selectOption('9');assert.equal(await page.locator('[data-remove]').count(),3);
   assert.match(await table.innerText(),/2020年/);
   await table.locator('[data-value-source]').first().click();assert.match(await page.locator('#indicator-source').innerText(),/CHDI|人类发展指数/);
   await page.keyboard.press('Escape');assert.equal(await page.locator('.study-trend .study-bars').count(),3);
   await page.locator('#study-dialog form button').click();
   await page.locator('#search').fill('成都天府');await page.getByRole('option',{name:/地图对象/}).first().click();
   assert.match(await page.locator('#object-details').innerText(),/成都天府/);
   await page.keyboard.press('Escape');
   await page.locator('#open-explorer').click();
   const annual='ds_lifeexpectancy_lifeExpectancy_2020_birth';
   await page.locator('#explorer-x').selectOption(annual);
   await page.locator('[data-axis-year="x"]').selectOption(annual.replace('2020','2019'));
   await page.locator('#explorer-y').selectOption('economy');
   await page.locator('#explorer-query').fill('浙江');
   await page.locator('[data-study-note]:visible').first().click();await page.waitForFunction(()=>window.copied?.includes('地区搜索 浙江'));
   assert.match(await page.evaluate(()=>window.copied),/2019年/);assert.match(await page.evaluate(()=>window.copied),/可绘图/);
   assert.deepEqual(errors,[]);console.log('PASS',target,'同样本',n,'/183；指标与对象搜索、三市十一年、保留指标、分析说明');await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
