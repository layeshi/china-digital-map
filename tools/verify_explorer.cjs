'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {basename,dirname,resolve,sep}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const target=process.argv[2]||'dist/index.html';
const localRoot=target.startsWith('http')?null:dirname(resolve(target));
const localOrigin='http://atlas.test';
const base=localRoot?localOrigin+'/'+encodeURIComponent(basename(target)):target;
const life=year=>'ds_lifeexpectancy_lifeExpectancy_'+year+'_birth';
const metricSearch='[data-metric-query]';
const regionSearch='#explorer-query';
const columns='.explorer-column-picker';
const filterList='#explorer-filter-list';
const filterMetric='[data-filter-metric]';
const filterMin='[data-filter-min]';
const filterMax='[data-filter-max]';
const preset=i=>'[data-explorer-preset="'+i+'"]';
const tool=name=>'[data-explorer-tool="'+name+'"]';
const year=channel=>'[data-axis-year="'+channel+'"]';
const chip=key=>'[data-explorer-chip="'+key+'"]';
const mapButton=key=>'[data-explorer-to-map="'+key+'"]';

async function open(page,scope='province',state='') {
  await page.goto('about:blank');
  await page.goto(base+'#map=1&level='+scope+'&layer=terrain'+state);
  await page.locator('#load-status[hidden]').waitFor({state:'attached'});
  if (!state.includes('panel=explorer')) await page.locator('#open-explorer').click();
  await page.locator('#scatter').waitFor();
  await page.waitForFunction(()=>regionScopeReady() && explorer.plot?.layout);
}

async function press(page,name,expected='true') {
  const control=page.locator(tool(name));
  await control.click();
  assert.equal(await control.getAttribute('aria-pressed'),expected,name);
}

async function assertFocus(page,selector) {
  assert.equal(await page.locator(selector).evaluate(el=>el===document.activeElement),true,selector);
}

async function assertYearCoverage(page,selector) {
  const coverage=await page.locator(selector).evaluate(select=>[...select.options].map(option=>{
    const spec=indicatorSpecs[option.value],count=geography.visible.filter(r=>Number.isFinite(r.metrics[spec.property])).length;
    const period=indicatorYear(spec,geography.level).match(/(?:19|20)\d{2}/)[0];
    return [option.textContent,period+' · '+(count?count+'/'+geography.visible.length:'缺测')];
  }));
  assert.ok(coverage.length>1,selector);
  for (const [actual,expected] of coverage) assert.equal(actual,expected,selector);
  return coverage;
}

async function pickersAndIME(page) {
  await open(page,'city');
  const metrics=page.locator(metricSearch),query=page.locator(regionSearch);
  const metricStatus=page.locator('.metric-query-status'),x=page.locator('#explorer-x');
  const regionStatus=page.locator('#explorer-summary');
  const health=(await x.locator('option').allTextContents()).filter(name=>name.startsWith('卫生技术人员数（2024年）'));
  assert.ok(health.length>1);
  assert.equal(new Set(health).size,health.length);
  assert.ok(health.some(name=>name.includes(' · 2024 年 · 江苏省')));

  await metrics.fill('江苏省 卫生技术人员数 2024');
  assert.equal(await metricStatus.innerText(),'匹配 1 项');
  assert.equal(await x.locator('option').count(),2);
  assert.equal(await x.inputValue(),'schooling');
  assert.equal(await page.locator(columns+' input').count(),0);
  await page.locator(columns+' summary').click();
  await page.waitForFunction(()=>document.querySelectorAll('#explorer-column-list input').length===3);
  await metrics.fill('无匹配指标');
  assert.equal(await metricStatus.innerText(),'无匹配指标');
  assert.equal(await page.locator(columns+' input').count(),2);
  await page.locator(columns+' summary').click();
  await page.waitForFunction(()=>!document.querySelector('#explorer-column-list').childElementCount);

  const session=await page.context().newCDPSession(page);
  const compose=text=>session.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
  const commit=text=>session.send('Input.insertText',{text});
  try {
    await metrics.fill('人均 2018');
    await metrics.evaluate(el=>el.setSelectionRange(2,2));
    const initialStatus=await metricStatus.innerText(),initialOptions=await x.locator('option').count();
    await compose('yu');await compose('yuqishouming');
    assert.equal(await metricStatus.innerText(),initialStatus);
    assert.equal(await x.locator('option').count(),initialOptions);
    await commit('预期寿命');
    assert.equal(await metrics.inputValue(),'人均预期寿命 2018');
    assert.deepEqual(await metrics.evaluate(el=>[el.selectionStart,el.selectionEnd]),[6,6]);
    await assertFocus(page,metricSearch);
    assert.equal(await metricStatus.innerText(),'匹配 1 项');
    await metrics.fill('');

    await query.fill('');
    const initialSummary=await regionStatus.innerText();
    await compose('zhe');await compose('zhejiang');
    assert.equal(await regionStatus.innerText(),initialSummary);
    assert.equal(await page.locator(chip('query')).count(),0);
    await commit('浙江');
    assert.equal(await query.inputValue(),'浙江');
    assert.match(await page.locator(chip('query')).innerText(),/地区：浙江/);
    assert.notEqual(await regionStatus.innerText(),initialSummary);
    await assertFocus(page,regionSearch);
    await compose('sheng');await compose('');
    assert.equal(await query.inputValue(),'浙江');
    assert.match(await page.locator(chip('query')).innerText(),/地区：浙江/);
    await query.fill('');
  } finally { await session.detach(); }

  await x.selectOption(life(2020));
  await metrics.fill('预期寿命 2018');
  assert.equal(await metricStatus.innerText(),'匹配 1 项');
  assert.deepEqual((await x.locator('option').evaluateAll(options=>options.map(o=>o.value))).sort(),[life(2018),life(2020)]);
  await x.selectOption(life(2018));
  assert.equal(await page.locator(year('x')).inputValue(),life(2018));
  await assertYearCoverage(page,year('x'));
  await page.locator(year('x')).selectOption(life(2019));
  assert.equal(await x.inputValue(),life(2019));
  await assertFocus(page,year('x'));

  await metrics.fill('');
  await page.locator('#explorer-y').selectOption(life(2020));
  await assertYearCoverage(page,year('y'));
  await page.locator(year('y')).selectOption(life(2018));
  await assertFocus(page,year('y'));
  await page.locator('[data-all-metrics]').check();
  assert.equal(await page.locator(columns+' input').count(),0);
  await page.locator('.explorer-encoding summary').click();
  for (const channel of ['size','color']) {
    const select=page.locator('#explorer-'+channel);
    assert.equal(await select.locator('option[value^="ds_lifeexpectancy_lifeExpectancy_"]').count(),1);
    assert.ok(await select.locator('option').count()<await page.evaluate(()=>Object.keys(indicatorSpecs).length));
    await select.selectOption(life(2020));
    await assertYearCoverage(page,year(channel));
    await page.locator(year(channel)).selectOption(life(2018));
    assert.equal(await select.inputValue(),life(2018));
    await assertFocus(page,year(channel));
  }
  assert.equal(await page.locator('#explorer-encoding-key [data-metric-source="'+life(2018)+'"]').count(),2);
  await page.locator('#explorer-encoding-key '+mapButton(life(2018))).click();
  assert.equal(await page.locator('#explorer-encoding-key '+mapButton(life(2018))).getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>layer),life(2018));

  await page.locator('.explorer-metric-filters summary').click();
  await page.locator('#explorer-add-filter').click();
  const metric=page.locator(filterList+' '+filterMetric);
  assert.equal(await metric.locator('option[value^="ds_lifeexpectancy_lifeExpectancy_"]').count(),1);
  await metric.selectOption(life(2020));
  await assertYearCoverage(page,filterList+' [data-filter-year]');
  await page.locator(filterMin).fill('75');
  await page.locator('[data-filter-year]').focus();
  await page.locator('[data-filter-year]').selectOption(life(2018));
  assert.equal(await metric.inputValue(),life(2018));
  assert.deepEqual(await page.evaluate(()=>explorer.filters),[{metric:life(2018),min:75,max:null}]);
  assert.match(await page.locator(chip('0')).innerText(),/75–不限/);
  await assertFocus(page,'[data-filter-year]');
  assert.deepEqual(await metrics.inputValue(),'');
}

async function filtersColumnsAndPresets(page) {
  await open(page,'city');
  const summary=page.locator('#explorer-summary'),clear=page.locator('#explorer-clear');
  const x=page.locator('#explorer-x'),y=page.locator('#explorer-y');
  const headers=()=>page.locator('#explorer-table [data-sort-axis]').evaluateAll(items=>items.map(i=>i.dataset.sortAxis));
  const sort=()=>page.locator('#explorer-table th[aria-sort] [data-sort-axis]').getAttribute('data-sort-axis');
  const range=page.locator('#explorer-range-form');
  const filter=page.locator(filterMetric);
  const filterPanel=page.locator('.explorer-metric-filters summary');
  await page.locator('[data-sort-axis="schooling"]').click();
  await x.selectOption('population');
  assert.equal(await sort(),'manufacturing');
  assert.equal(await page.evaluate(()=>explorer.sort),null);

  await page.locator(columns+' summary').click();
  await page.locator('[data-explorer-column="economy"]').check();
  await page.locator('[data-explorer-column="gdpPerCapita"]').check();
  assert.deepEqual(await headers(),['name','population','manufacturing','economy','gdpPerCapita']);
  await page.locator('[data-sort-axis="population"]').click();
  await x.selectOption('gdpPerCapita');
  assert.deepEqual(await headers(),['name','gdpPerCapita','manufacturing','economy']);
  assert.equal(await sort(),'manufacturing');
  await page.locator('[data-sort-axis="manufacturing"]').click();
  await page.locator('[data-explorer-column="manufacturing"]').uncheck();
  assert.equal(await sort(),'name');
  assert.equal(await page.evaluate(()=>explorer.sort),null);
  await y.selectOption('urban');
  assert.deepEqual(await headers(),['name','gdpPerCapita','economy','urban']);
  await y.selectOption('gdpPerCapita');
  await x.selectOption('population');
  assert.deepEqual(await headers(),['name','gdpPerCapita','economy','population']);
  await page.locator('[data-explorer-column="gdpPerCapita"]').uncheck();
  await x.selectOption('schooling');
  assert.deepEqual(await headers(),['name','economy','schooling']);
  await page.locator('#explorer-reset-columns').click();
  assert.deepEqual(await headers(),['name','schooling','gdpPerCapita']);

  await filterPanel.click();
  await page.locator('#explorer-add-filter').click();
  await filter.selectOption('population');
  await page.locator(filterMin).fill('1');
  await page.locator('#explorer-apply-filter').click();
  await page.locator('[data-explorer-page="1"]').click();
  assert.equal(await page.evaluate(()=>explorer.page),1);
  await filter.selectOption('economy');
  assert.equal(await page.locator(filterMin).inputValue(),'');
  assert.equal(await page.locator(filterMax).inputValue(),'');
  assert.deepEqual(await page.evaluate(()=>explorer.filters),[{metric:'economy',min:null,max:null}]);
  assert.equal(await page.evaluate(()=>explorer.page),0);
  assert.equal(await page.locator(chip('0')).count(),0);

  // Bounds entered without clicking the apply button survive every full panel rebuild.
  await filter.selectOption('population');
  await page.locator(filterMin).fill('20000000');
  await y.selectOption('economy');
  assert.equal(await page.locator(filterMin).inputValue(),'20000000');
  await page.locator(filterMax).fill('65000000');
  await page.locator('[data-all-metrics]').check();
  assert.equal(await page.locator(filterMax).inputValue(),'65000000');
  await page.locator(filterMax).fill('60000000');
  await page.locator('#explorer-swap').click();
  assert.equal(await page.locator(filterMax).inputValue(),'60000000');
  await page.locator(filterMin).fill('21000000');
  await page.locator('[data-explorer-column="emergencyCaseFatalityPct"]').check();
  for (const [i,expectedX,expectedY,log] of [
    [0,'schooling','manufacturing','false'],[1,'urban','higher','false'],
    [2,'population','economy','true'],[3,'senior','urban','false']
  ]) {
    await page.locator(preset(i)).click();
    assert.equal(await x.inputValue(),expectedX);
    assert.equal(await y.inputValue(),expectedY);
    assert.equal(await page.locator(tool('logX')).getAttribute('aria-pressed'),log);
    assert.equal(await page.locator(tool('logY')).getAttribute('aria-pressed'),log);
    assert.equal(await page.locator(filterMin).inputValue(),'21000000');
    assert.ok((await headers()).includes('emergencyCaseFatalityPct'));
    assert.equal(await page.evaluate(()=>explorer.page),0);
    assert.equal(await page.evaluate(()=>explorer.box),null);
  }

  await page.locator('.explorer-sources '+mapButton('senior')).click();
  assert.equal(await page.locator('.explorer-sources '+mapButton('senior')).getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>layer),'senior');
  await page.locator('.explorer-sources '+mapButton('urban')).click();
  assert.equal(await page.locator('.explorer-sources '+mapButton('senior')).getAttribute('aria-pressed'),'false');
  assert.equal(await page.evaluate(()=>layer),'urban');
  await page.locator(chip('0')).click();
  assert.equal(await filter.count(),0);
  assert.equal(await clear.isDisabled(),true);

  // Legend bands and continuous ranges are both visible and individually removable.
  const band=page.locator('#legend [data-band="2"]');
  await band.click();
  assert.equal(await band.getAttribute('aria-pressed'),'true');
  assert.match(await page.locator(chip('legend')).innerText(),/图例：.*×/);
  assert.match(await summary.innerText(),/含地图图例筛选/);
  assert.equal(await clear.isEnabled(),true);
  await page.locator(chip('legend')).click();
  assert.equal(await band.getAttribute('aria-pressed'),'false');
  assert.doesNotMatch(await summary.innerText(),/含地图图例筛选/);
  assert.equal(await clear.isDisabled(),true);
  await page.locator('#legend .legend-distribution summary').click();
  await page.locator('[data-legend-min]').fill('20');
  await page.locator('[data-legend-max]').fill('80');
  await page.locator('.legend-range-form button').click();
  assert.match(await page.locator(chip('legend')).innerText(),/20.*80/);

  await page.locator(regionSearch).fill('浙江');
  await page.locator(chip('query')).click();
  assert.equal(await page.locator(regionSearch).inputValue(),'');
  await range.locator('..').locator('summary').click();
  await page.locator('#explorer-x-min').fill('1');
  await range.getByText('应用区间').click();
  await page.locator(chip('box')).click();
  assert.equal(await page.locator('#explorer-x-min').inputValue(),'');
  await page.locator(regionSearch).fill('浙');
  await page.locator('#explorer-x-min').fill('1');
  await range.getByText('应用区间').click();
  await page.locator('#explorer-add-filter').click();
  await page.locator(filterMin).fill('0');
  await page.locator('#explorer-apply-filter').click();
  await page.locator('#explorer-add-filter').click();
  await page.locator(filterMax).last().fill('100');
  await page.locator('#explorer-apply-filter').click();
  assert.equal(await page.locator('#explorer-chips button').count(),5);
  await clear.click();
  assert.equal(await clear.isDisabled(),true);
  assert.equal(await page.locator('#explorer-chips').isHidden(),true);
  assert.equal(await page.locator('#legend [data-band-reset]').count(),0);
  assert.equal(await page.locator(regionSearch).inputValue(),'');
  assert.equal(await filter.count(),0);
  assert.equal(await page.locator('#explorer-x-min').inputValue(),'');
  assert.doesNotMatch(await summary.innerText(),/含地图图例筛选/);
}

async function setPlotData(page,keys,values) {
  return page.evaluate(({keys,values})=>{
    const properties=keys.map(key=>indicatorSpecs[key].property);
    const ids=geography.visible.slice(0,values.length).map(r=>r.id);
    geography.visible.forEach((region,i)=>properties.forEach((property,j)=>{
      region.metrics[property]=values[i]?.[j]??null;
    }));
    renderExplorer();
    return ids;
  },{keys,values});
}

async function recordCanvas(page) {
  await page.evaluate(()=>{
    const context=document.querySelector('#scatter').getContext('2d');
    const colors=document.createElement('canvas').getContext('2d');
    window.scatterStroke=color=>{colors.strokeStyle=color;return colors.strokeStyle};
    const calls=window.scatterCalls=[];
    for (const method of ['clearRect','beginPath','moveTo','lineTo','arc','stroke','fill','fillText','fillRect']) {
      const original=context[method].bind(context);
      context[method]=(...args)=>{
        if (method==='clearRect') calls.length=0;
        calls.push({method,args,stroke:context.strokeStyle,fill:context.fillStyle,dash:context.getLineDash()});
        return original(...args);
      };
    }
    drawScatter();
  });
}

function closeTo(actual,expected,tolerance=1e-10) {
  assert.ok(Math.abs(actual-expected)<=tolerance,`expected ${expected}, got ${actual}`);
}

async function canvasPoint(page,id) {
  const point=await page.evaluate(id=>{
    const plot=explorer.plot,point=plot.points.find(p=>p.item.region.id===id);
    return point&&{x:point.x,y:point.y,radius:point.radius};
  },id);
  assert.ok(point,'point '+id+' is visible');
  return point;
}

async function tickUnitsAndStatistics(page) {
  await open(page);
  const thousand=await page.evaluate(()=>Object.keys(indicatorSpecs).find(key=>indicatorSpecs[key].unit==='千元'));
  await setPlotData(page,['emergencyCaseFatalityPct',thousand],[
    [.09041,900000],[.09042,1000000],[.09043,1100000],[.09044,1300000],[.09045,1500000]
  ]);
  await page.locator('#explorer-x').selectOption('emergencyCaseFatalityPct');
  await page.locator('#explorer-y').selectOption(thousand);
  await recordCanvas(page);
  const tiny=await page.evaluate(()=>{
    const {x,y}=explorer.plot.layout;
    return {x:x.suffix,y:y.suffix,ticks:x.ticks.map(t=>t.label),
      text:window.scatterCalls.filter(c=>c.method==='fillText').map(c=>c.args[0])};
  });
  assert.equal(tiny.x,'（%）');
  assert.equal(tiny.y,'（亿元）');
  assert.equal(new Set(tiny.ticks).size,5);
  assert.ok(tiny.ticks.every(s=>Number(s)>.09&&Number(s)<.091),tiny.ticks.join(', '));
  for (const suffix of [tiny.x,tiny.y]) assert.ok(tiny.text.some(s=>s.endsWith(suffix)));
  assert.ok(tiny.text.filter(t=>tiny.ticks.includes(t)).length>=3);

  const data=await page.evaluate(()=>explorerStats([{x:1,y:1},{x:1,y:2},{x:2,y:2},{x:3,y:3}]));
  assert.equal(data.n,4);
  closeTo(data.r,2/Math.sqrt(5.5));
  closeTo(data.rho,5/6);
  closeTo(data.r2,4/5.5);
  closeTo(data.slope,8/11);
  closeTo(data.intercept,8/11);
  assert.deepEqual([data.medianX,data.medianY],[1.5,2]);
  const constant=await page.evaluate(()=>explorerStats([{x:1,y:1},{x:1,y:2},{x:1,y:3}]));
  assert.deepEqual([constant.r,constant.rho,constant.slope,constant.r2],[null,null,null,null]);

  const ids=await setPlotData(page,['population','economy'],[
    [10,100],[100,10000],[1000,1000000],[10000,100000000],[-1,500],[750,0]
  ]);
  await page.locator(preset(2)).click();
  await recordCanvas(page);
  const stats=page.locator('#explorer-stats');
  assert.match(await stats.innerText(),/Pearson r = 1.00 · Spearman ρ = 1.00 · R² = 1.00（n = 4）/);
  assert.match(await stats.innerText(),/已略去 2 个非正值/);
  assert.match(await page.locator('#explorer-summary').innerText(),/可绘图 4 个/);
  assert.deepEqual(await page.evaluate(()=>explorer.pairs.map(p=>p.region.id)),ids.slice(0,4));
  assert.deepEqual(await page.evaluate(()=>[explorer.plot.layout.x.suffix,explorer.plot.layout.y.suffix]),
    ['（万人） [对数]','（万亿元） [对数]']);
  const logTicks=await page.evaluate(()=>explorer.plot.layout.x.ticks.map(t=>t.value));
  assert.deepEqual(logTicks,[1,2,3,4]);
  const points=await Promise.all(ids.slice(0,4).map(id=>canvasPoint(page,id)));
  closeTo(points[1].x-points[0].x,points[2].x-points[1].x);
  closeTo(points[0].y-points[1].y,points[1].y-points[2].y);
  const regression=await page.evaluate(()=>explorer.plot.stats);
  closeTo(regression.slope,2);
  closeTo(regression.intercept,0);
  closeTo(regression.medianX,2.5);
  closeTo(regression.medianY,5);

  await press(page,'trend');
  await press(page,'medians');
  await press(page,'labels');
  const drawn=await page.evaluate(()=>{
    const calls=window.scatterCalls;
    const names=new Set(explorer.pairs.map(p=>p.region.short));
    return {trend:calls.some(c=>c.method==='stroke'&&c.stroke===window.scatterStroke('#e4c88cb5')&&!c.dash.length),
      medians:calls.filter(c=>c.method==='stroke'&&c.stroke===window.scatterStroke('#c6d8a88c')&&c.dash.length).length,
      text:calls.filter(c=>c.method==='fillText').map(c=>c.args[0]),
      tags:calls.filter(c=>c.method==='fillText'&&names.has(c.args[0])).length};
  });
  assert.equal(drawn.trend,true);
  assert.equal(drawn.medians,2);
  assert.ok(drawn.text.some(t=>t.startsWith('X 中位 ')));
  assert.ok(drawn.text.some(t=>t.startsWith('Y 中位 ')));
  assert.ok(drawn.tags>0 && drawn.tags<=12,JSON.stringify(drawn));

  const canvas=page.locator('#scatter');
  await canvas.scrollIntoViewIfNeeded();
  const rect=await canvas.boundingBox();
  const [a,b]=[points[1],points[2]];
  await page.mouse.move(rect.x+a.x-6,rect.y+a.y+7);
  await page.mouse.down();
  await page.mouse.move(rect.x+b.x+6,rect.y+b.y-7,{steps:8});
  await page.mouse.up();
  const box=await page.evaluate(()=>explorer.box);
  assert.ok(box[0]>10 && box[0]<100 && box[1]>1000 && box[1]<10000,JSON.stringify(box));
  assert.ok(box[2]>100 && box[2]<10000 && box[3]>1000000 && box[3]<100000000,JSON.stringify(box));
  assert.deepEqual((await page.evaluate(()=>explorer.shown.map(row=>row.region.id))).sort(),ids.slice(1,3).sort());

  await press(page,'logY','false');
  await page.locator('#explorer-swap').click();
  assert.equal(await page.locator('#explorer-x').inputValue(),'economy');
  assert.equal(await page.locator('#explorer-y').inputValue(),'population');
  assert.equal(await page.locator(tool('logX')).getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator(tool('logY')).getAttribute('aria-pressed'),'true');
  assert.deepEqual(await page.evaluate(()=>explorer.box),[...box.slice(2),...box.slice(0,2)]);
  await page.locator(preset(0)).click();
  assert.equal(await page.evaluate(()=>explorer.box),null);
}

async function pointPriorityAndZoom(page) {
  await open(page);
  const ids=await setPlotData(page,['schooling','manufacturing','population','urban'],[
    [100,100,30,1],[100.01,100.01,20,0],[134,134,80,0],[120,122,10,1],[0,0,90,0]
  ]);
  await page.locator('.explorer-encoding summary').click();
  await page.locator('#explorer-size').selectOption('population');
  await page.locator('.explorer-metric-filters summary').click();
  await page.locator('#explorer-add-filter').click();
  await page.locator(filterMetric).selectOption('urban');
  await page.locator(filterMin).fill('1');
  await page.locator('#explorer-apply-filter').click();
  await recordCanvas(page);

  const painted=await page.evaluate(()=>{
    const data=explorer.plot.points.map(p=>[p.item.region.id,p.x,p.y,p.radius]);
    const calls=window.scatterCalls;
    return {order:data.map(p=>p[0]),arcs:calls.filter(c=>c.method==='arc').map(c=>c.args.slice(0,3)),
      expected:data.map(p=>p.slice(1)),outlines:calls.filter(c=>c.method==='stroke'&&c.stroke===window.scatterStroke('#e0ead5a0')).length};
  });
  assert.deepEqual(painted.order,[ids[4],ids[2],ids[1],ids[0],ids[3]]);
  assert.deepEqual(painted.arcs,painted.expected);
  assert.equal(painted.outlines,2);
  const canvas=page.locator('#scatter');
  await canvas.scrollIntoViewIfNeeded();
  const rect=await canvas.boundingBox();
  const overlapping=await canvasPoint(page,ids[1]);
  const isolated=await canvasPoint(page,ids[2]);
  const tooltip=page.locator('#scatter-tip');
  await page.mouse.move(rect.x+overlapping.x,rect.y+overlapping.y);
  assert.equal(await page.evaluate(()=>explorer.hover),ids[0]);
  assert.doesNotMatch(await tooltip.innerText(),/当前筛选外/);
  assert.equal(await page.evaluate(()=>window.scatterCalls.filter(c=>c.method==='stroke'&&c.stroke===window.scatterStroke('#e9d7a38e')&&c.dash.length).length),2);
  const raised=await page.evaluate(()=>window.scatterCalls.filter(c=>c.method==='arc').at(-1).args.slice(0,3));
  const matched=await canvasPoint(page,ids[0]);
  assert.deepEqual(raised,[matched.x,matched.y,Math.max(5,matched.radius)]);
  await page.mouse.click(rect.x+overlapping.x,rect.y+overlapping.y);
  assert.equal(await page.evaluate(()=>explorer.focus),ids[0]);
  await page.mouse.move(rect.x+isolated.x,rect.y+isolated.y);
  assert.match(await tooltip.innerText(),/（当前筛选外）$/);
  assert.equal(await page.evaluate(()=>explorer.hover),ids[2]);
  await page.mouse.click(rect.x+isolated.x,rect.y+isolated.y);
  assert.equal(await page.evaluate(()=>explorer.focus),ids[0]);

  const original=await page.evaluate(()=>explorer.plot.layout.x.low);
  await press(page,'zoomShown');
  assert.ok(await page.evaluate(()=>explorer.plot.layout.x.low)>original);
  assert.deepEqual(await page.evaluate(()=>explorer.plot.domainRows.map(p=>p.region.id).sort()),[ids[0],ids[3]].sort());
  assert.equal(await page.evaluate(id=>explorer.plot.points.some(p=>p.item.region.id===id),ids[2]),false);
  await page.locator(regionSearch).fill(String(ids[0]));
  assert.match(await page.locator('#explorer-stats').innerText(),/样本不足.*n = 1/);
  assert.equal(await page.evaluate(()=>explorer.plot.layout.x.low),original,'one match keeps the full domain');
  await page.locator('#explorer-clear').click();
  assert.equal(await page.locator(tool('zoomShown')).isDisabled(),true);
}

async function studyAndSharing(page) {
  await open(page,'city');
  await page.locator(preset(2)).click();
  await page.locator(regionSearch).fill('无匹配地区 test');
  const batch=page.locator('[data-explorer-study-batch]');
  assert.equal(await batch.isDisabled(),true);
  assert.match(await page.locator('#explorer-stats').innerText(),/样本不足.*n = 0/);
  await page.locator(regionSearch).fill('浙江');
  await page.locator('[data-study-open]:visible').click();
  const dialog=page.locator('#study-dialog');
  await dialog.waitFor();
  assert.equal(await page.evaluate(()=>studyBook().view().key),'economy');
  await dialog.locator('form button').click();
  const rows=page.locator('#explorer-table tbody tr');
  const top=await rows.evaluateAll(items=>items.map(el=>el.dataset.explorerId));
  assert.ok(top.length>=8);
  await rows.nth(7).locator('[data-explorer-region]').click();
  await page.locator('.explorer-sources '+mapButton('population')).click();
  await batch.click();
  assert.equal(await page.evaluate(()=>studyBook().view().key),'economy');
  assert.deepEqual(await dialog.locator('[data-remove]').evaluateAll(items=>items.map(el=>el.dataset.remove)),[top[7],...top.slice(0,5)]);
  await dialog.locator('form button').click();
  await rows.nth(6).locator('[data-study-add]').click();
  assert.ok(await dialog.locator('[data-remove="'+top[6]+'"]').isVisible());
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atlas-comparison')).city.length),7);
  await dialog.locator('form button').click();

  for (const key of ['trend','medians','zoomShown','labels']) await press(page,key);
  const stats=await page.locator('#explorer-stats').innerText();
  await page.locator('[data-study-note]:visible').click();
  await page.waitForFunction(()=>window.copied?.includes('地区搜索 浙江'));
  const note=await page.evaluate(()=>window.copied);
  assert.ok(note.includes(stats));
  assert.match(note,/散点设置 对数 X、对数 Y、适应筛中/);
  assert.match(note,/可绘图/);

  const download=page.waitForEvent('download');
  await page.locator('#explorer-export').click();
  const csv=await fs.readFile(await (await download).path(),'utf8');
  assert.match(csv,/区划代码.*横轴年份或口径.*纵轴年份或口径/);
  assert.match(csv,/浙江/);

  const params=['lx','ly','tr','md','zm','lb'];
  await page.waitForFunction(keys=>keys.every(key=>new URLSearchParams(location.hash.slice(1)).get(key)==='1'),params);
  const url=new URL(await page.evaluate(()=>sharedViewURL()));
  const state=new URLSearchParams(url.hash.slice(1));
  assert.deepEqual(params.map(key=>state.get(key)),Array(6).fill('1'));
  state.set('range','100000000,1,100000000,1');
  state.append('f','urban,100,0');
  url.hash=state.toString();
  await page.goto(url.href);
  await page.waitForFunction(()=>explorer.box?.[0]===1 && explorer.filters[0]?.metric==='urban');
  assert.deepEqual(await page.evaluate(()=>explorer.box),[1,100000000,1,100000000]);
  assert.deepEqual(await page.evaluate(()=>explorer.filters),[{metric:'urban',min:0,max:100}]);
  assert.ok(await page.evaluate(()=>explorer.shown.length)>0);
  await page.reload();
  await page.locator('#scatter').waitFor();
  for (const key of ['logX','logY','trend','medians','zoomShown','labels']) {
    assert.equal(await page.locator(tool(key)).getAttribute('aria-pressed'),'true');
  }
  for (const key of params) state.delete(key);
  state.set('tr','0');
  url.hash=state.toString();
  await page.goto(url.href);
  await page.waitForFunction(()=>!explorer.trend && !explorer.logY);
  for (const key of ['logX','logY','trend','medians','zoomShown','labels']) {
    assert.equal(await page.locator(tool(key)).getAttribute('aria-pressed'),'false');
  }
  const restored=new URLSearchParams(new URL(await page.evaluate(()=>sharedViewURL())).hash.slice(1));
  assert.ok(params.every(key=>!restored.has(key)));
}

async function mobileLayout(page) {
  await open(page,'province','&panel=explorer&x='+life(2020)+'&y='+life(2019)+'&color='+life(2019)+'&size='+life(2020)+'&f='+life(2018)+',70,');
  await setPlotData(page,[life(2010)],[]);
  await page.locator('[data-all-metrics]').check();
  await page.locator(columns+' summary').click();
  for (const metric of ['population','economy','schooling','manufacturing']) {
    await page.locator('[data-explorer-column="'+metric+'"]').check();
  }
  const coverage=await assertYearCoverage(page,year('x'));
  assert.ok(coverage.some(([label])=>label.includes('缺测')));
  const layout=await page.evaluate(()=>{
    const panel=document.querySelector('.sidebar.explorer-open'),body=panel.querySelector('.panel-body');
    const table=panel.querySelector('.explorer-table-scroll'),plot=explorer.plot;
    return {panelWidth:panel.clientWidth,panelScroll:panel.scrollWidth,bodyWidth:body.clientWidth,bodyScroll:body.scrollWidth,
      tableWidth:table.clientWidth,tableScroll:table.scrollWidth,plotWidth:plot.layout.bounds.x1-plot.layout.bounds.x0};
  });
  assert.ok(layout.panelScroll<=layout.panelWidth+1 && layout.bodyScroll<=layout.bodyWidth+1,JSON.stringify(layout));
  assert.ok(layout.tableScroll>layout.tableWidth && layout.plotWidth>120,JSON.stringify(layout));
}

(async()=>{
  const browser=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
  const failures=[];
  try {
    for (const [label,verify,options] of [
      ['pickers, coverage, IME and encodings',pickersAndIME],
      ['sorting, columns, filters, map and presets',filtersColumnsAndPresets],
      ['axis units, statistics, plot tools and log selection',tickUnitsAndStatistics],
      ['point drawing, hit priority, crosshair and zoom',pointPriorityAndZoom],
      ['notebook, notes, CSV and URL state',studyAndSharing],
      ['mobile layout and missing coverage',mobileLayout,{viewport:{width:320,height:720},isMobile:true,hasTouch:true}]
    ]) {
      const context=await browser.newContext(options||{viewport:{width:1440,height:980}});
      if (localRoot) {
        // Exercise the served Web Edition and its fetch requests without a listening server.
        await context.route(localOrigin+'/**',route=>{
          const file=resolve(localRoot,'.'+decodeURIComponent(new URL(route.request().url()).pathname));
          return file.startsWith(localRoot+sep)?route.fulfill({path:file}):route.abort();
        });
      }
      await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}}));
      const page=await context.newPage(),errors=[];
      page.setDefaultTimeout(12000);
      page.on('pageerror',error=>errors.push(error.message));
      try {
        await verify(page);
        assert.deepEqual(errors,[],'page errors in '+label);
        console.log('PASS',label,'(0 page errors)');
      } catch (error) {
        failures.push(new Error(label+': '+error.message+(errors.length?'\nPage errors: '+errors.join('\n'):''),{cause:error}));
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  if (failures.length) throw new AggregateError(failures,'Explorer regression checks failed');
})().catch(error=>{console.error(error);process.exitCode=1});
