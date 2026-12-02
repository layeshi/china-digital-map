'use strict';

const impactAssets = {losses:'disaster-loss',cases:'disaster-cases',archive:'disaster-archive',cases2025:'disaster-cases-2025'};
const impact = {archiveTable:null,archiveMetric:null,archiveYear:2024,caseYear:2025,annualLayer:'impactDirectLoss',focus:null,province:null,data:{},loading:new Set(),errors:new Set()};
const isImpactLayer = id => id==='disasterCases' || id==='disasterArchive' || indicatorSpecs[id]?.group==='impact';
const impactLegend=[['#e7b4a0','通报明确列出的省份']];
const impactView = () => layer==='disasterCases'?'cases':layer==='disasterArchive'?'archive':'losses';
const impactFields = regionalCore.series.impact.fields;
const impactMetric = key => impactFields[key];
const impactDataKey = mode => mode==='cases'&&impact.caseYear===2025?'cases2025':mode;
const currentImpactCaseData = () => impact.data[impactDataKey('cases')];

function activateImpact() {
  const mode=impactView(), key=impactDataKey(mode);
  if (impact.data[key] || impact.loading.has(key)) return;
  impact.errors.delete(key);
  impact.loading.add(key);
  loadWebData(impactAssets[key]).then(data => {
    impact.data[key]=data;
  }).catch(() => impact.errors.add(key)).finally(() => {
    impact.loading.delete(key);
    if (!isImpactLayer(layer) || key!==impactDataKey(impactView())) return;
    updateLegend();
    if (panelMode==='impact') renderImpactPanel();
    queueDraw();
  });
}

function withinImpactLayer(next) {
  if (next!=='disasterCases' && (geography.level!=='province' || geography.parent)) resetNational();
  if (layer!==next) setLayer(next);
  showPanel('impact');
}

function currentImpactCases() {
  const cases=currentImpactCaseData()?.cases??[];
  return impact.province==null?cases:cases.filter(item=>item.places.some(place=>place.id===impact.province));
}

function drawnImpactAreas() {
  const cases=currentImpactCases();
  const focus=cases.find(item=>item.id===impact.focus);
  return new Set((focus?[focus]:cases).flatMap(item=>item.places.map(place=>place.id)));
}

function drawImpactAreas() {
  if (layer!=='disasterCases' && layer!=='disasterArchive') return;
  const ids=layer==='disasterArchive'?archiveRegions():drawnImpactAreas();
  context.save();
  for (const id of ids) {
    const region=getRegion(id);
    if (!region) continue;
    const path=getRegionPath(region);
    context.fillStyle=layer==='disasterArchive'?'#a4c98444':impact.focus==null?'#c775543a':'#ed9b6366';
    context.fill(path,'evenodd');
    context.strokeStyle=layer==='disasterArchive'?'#c3dda1':impact.focus==null?'#e7b4a0b8':'#ffcb9f';
    context.lineWidth=(impact.focus==null?1.5:2.2)/view.scale;
    context.stroke(path);
  }
  context.restore();
}

function hitImpactArea(x,y) {
  if (layer!=='disasterCases') return null;
  for (const id of drawnImpactAreas()) {
    const region=getRegion(id);
    if (region && context.isPointInPath(getRegionPath(region),x,y,'evenodd')) return region;
  }
  return null;
}

function focusImpactProvince(region) {
  if (impact.province!==region.id) impact.focus=null;
  impact.province=region.id;
  showPanel('impact');
  queueDraw();
}

function impactCaseDescription(item) {
  return item.dates.map(date=>date.text).join('、');
}

function openImpactCase(item) {
  if (!item) return;
  impact.focus=item.id;
  queueDraw();
  const {year,sources}=currentImpactCaseData();
  byId('impact-detail-title').textContent=item.title;
  byId('impact-detail-content').innerHTML=`<p class="profile-caption">${year} 年 · ${textHTML(impactCaseDescription(item))} · ${textHTML(item.type)}</p>
    <p>${textHTML(item.affectedScope)}</p>
    <table class="profile-table observed-table"><thead><tr><th scope="col">通报项目</th><th scope="col">通报数值</th></tr></thead><tbody>
    ${[...item.impacts,...item.conditions].map(row=>`<tr><th scope="row">${textHTML(row.metric)}</th>
      <td>${row.qualifier==='近'?'近':''}${detailFormat.format(row.value)}${textHTML(row.qualifier==='近'?'':row.qualifier??'')}
        ${textHTML(row.unit)}<small>${textHTML(row.scope)}</small></td></tr>`).join('')}
    </tbody></table>
    ${item.note?`<p>${textHTML(item.note)}</p>`:''}
    <p>地图标示通报明确点名的省级地区。多地合计损失沿用通报范围。</p>
    <ul>${sources.map(source=>sourceMarkup({name:source.title,url:source.url,owner:source.creator})).join('')}</ul>`;
  if (!byId('impact-detail').open) byId('impact-detail').showModal();
}

function renderImpactLosses(data) {
  const index=data.columns.findIndex(item=>impactMetric(item.key)===layer);
  const column=data.columns[index];
  const metric=indicatorSpecs[layer];
  const number=value=>value==null?'原表空白':`${value.toLocaleString('zh-CN',{minimumFractionDigits:column.decimals,maximumFractionDigits:column.decimals})} ${column.unit}`;
  const rows=[...data.regions].sort((a,b)=>(b.values[index]??-1)-(a.values[index]??-1));
  return `<label class="observed-picker">统计指标<select id="impact-indicator">
    ${data.columns.map(item=>`<option value="${impactMetric(item.key)}"${item===column?' selected':''}>${textHTML(item.name)}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>全国 · ${metric.name}<strong>${number(data.national.values[index])}</strong></span></div>
    <p class="profile-caption">${data.regions.length} 个省级地区。空白沿用原表，印刷 0 保留。</p>
    <ul class="rail-connections">${rows.map(row=>`<li><button type="button" data-impact-province="${row.id}"><span>${textHTML(row.name)}</span><b>${number(row.values[index])}</b></button></li>`).join('')}</ul>`;
}

function renderImpactCases(data) {
  const cases=currentImpactCases();
  return `<p class="profile-caption">应急管理部发布的 ${data.cases.length} 起典型灾害。地图按通报明确列出的省份标示。</p>
    ${impact.province!=null?`<button class="utility-button" type="button" data-impact-all>${textHTML(getRegion(impact.province).name)} · 查看全部案例</button>`:''}
    ${impact.focus!=null?`<button class="utility-button" type="button" data-impact-reset>显示全部相关地区</button>`:''}
    <ul class="rail-connections">${cases.map(item=>`<li><button type="button" data-impact-case="${item.id}" aria-pressed="${item.id===impact.focus}">
      <span>${textHTML(item.title)}<small>${textHTML(impactCaseDescription(item))}</small></span><b>${textHTML(item.type)}</b></button></li>`).join('')}</ul>`;
}

function renderImpactPanel() {
  const mode=impactView(), key=impactDataKey(mode), data=impact.data[key];
  panelBody.innerHTML=`<section class="explorer-panel history-panel"><div class="explorer-heading"><div>
    <h2>自然灾害影响</h2><p>${mode==='cases'?impact.caseYear+' 年 · 官方通报':mode==='losses'?(data?data.year+' 年 · 官方统计':indicatorYear(indicatorSpecs[layer],'province')):'官方历年统计'}</p></div></div>
    <nav class="analysis-switch" aria-label="灾害资料"><button type="button" data-impact-mode="losses" aria-pressed="${mode==='losses'}">年度灾损</button>
    <button type="button" data-impact-mode="cases" aria-pressed="${mode==='cases'}">典型灾害</button>
    <button type="button" data-impact-mode="archive" aria-pressed="${mode==='archive'}">历年统计</button></nav>
    ${mode==='cases'?`<label class="observed-picker">案例年份<select id="impact-case-year">
      ${[2025,2024].map(year=>`<option value="${year}"${year===impact.caseYear?' selected':''}>${year} 年</option>`).join('')}
      </select></label>`:''}
    ${impact.errors.has(key)?'<p>灾害资料暂不可用。</p><button type="button" class="utility-button" data-impact-retry>重试</button>':
      !data?'<p role="status">正在载入灾害资料。</p>':mode==='losses'?renderImpactLosses(data):mode==='cases'?renderImpactCases(data):renderImpactArchive(data)}
    </section>`;
}

function bindImpact() {
  byId('legend').addEventListener('click',event => {
    if (event.target.closest('#impact-show-panel')) showPanel('impact');
  });
  panelBody.addEventListener('change',event => {
    if (event.target.id==='impact-case-year') {
      impact.caseYear=Number(event.target.value);
      impact.focus=null;
      impact.province=null;
      activateImpact();
      renderImpactPanel();
      byId('impact-case-year')?.focus({preventScroll:true});
      updateLegend();
      queueDraw();
    }
    if (event.target.id==='archive-table') {
      impact.archiveTable=event.target.value;
      impact.archiveMetric=null;
      refreshImpactArchive(event.target.id);
    }
    if (event.target.id==='archive-metric') {
      impact.archiveMetric=event.target.value;
      refreshImpactArchive(event.target.id);
    }
    if (event.target.id==='impact-indicator') {
      withinImpactLayer(event.target.value);
      byId('impact-indicator')?.focus({preventScroll:true});
    }
  });
  panelBody.addEventListener('click',event => {
    if (panelMode!=='impact') return;
    const button=event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-impact-retry')) {
      activateImpact();
      renderImpactPanel();
    }
    const mode=button.dataset.impactMode;
    if (mode) {
      withinImpactLayer(mode==='cases'?'disasterCases':mode==='archive'?'disasterArchive':impact.annualLayer);
      panelBody.querySelector(`[data-impact-mode="${mode}"]`)?.focus({preventScroll:true});
    }
    const year=button.dataset.archiveYear;
    if (year) {
      impact.archiveYear=Number(year);
      refreshImpactArchive();
      panelBody.querySelector(`[data-archive-year="${year}"]`)?.focus({preventScroll:true});
    }
    const id=button.dataset.impactProvince;
    if (id) {
      if (geography.level!=='province' || geography.parent) resetNational();
      selectRegion(id,true);
      showPanel('impact');
      panelBody.querySelector(`[data-impact-province="${id}"]`)?.focus({preventScroll:true});
    }
    const item=currentImpactCases().find(row=>String(row.id)===button.dataset.impactCase);
    if (item) {
      openImpactCase(item);
      for (const row of panelBody.querySelectorAll('[data-impact-case]')) row.setAttribute('aria-pressed',String(row===button));
      byId('impact-detail').addEventListener('close',()=>{ if (panelMode==='impact') renderImpactPanel(); },{once:true});
    }
    if (button.hasAttribute('data-impact-all')) {
      impact.province=null;
      impact.focus=null;
      renderImpactPanel();
      queueDraw();
    }
    if (button.hasAttribute('data-impact-reset')) {
      impact.focus=null;
      renderImpactPanel();
      queueDraw();
    }
  });
}

function archiveSelection(data) {
  const table=data.tables.find(item=>item.id===impact.archiveTable)??data.tables[0];
  const column=table.columns.find(item=>item.key===impact.archiveMetric)??table.columns[0];
  return {table,column,index:table.columns.indexOf(column)};
}

function archiveRegions() {
  if (!impact.data.archive) return [];
  const {table,index}=archiveSelection(impact.data.archive);
  return table.regions.filter(row=>row.values[index]!=null).map(row=>row.id);
}

function refreshImpactArchive(control) {
  renderImpactPanel();
  if (control) byId(control)?.focus({preventScroll:true});
  queueDraw();
}

function renderImpactArchive(data) {
  const {table,column,index}=archiveSelection(data);
  const number=value=>value==null?'原表空白':`${value.toLocaleString('zh-CN',{maximumFractionDigits:column.decimals,minimumFractionDigits:column.decimals})} ${column.unit}`;
  const years=new Map(table.history.map(row=>[row.year,row.values[index]]));
  const maximum=Math.max(1,...[...years.values()].filter(Number.isFinite));
  const formatRows=rows=>rows.map(([title,value])=>`<tr><th scope="row">${textHTML(title)}</th><td>${number(value)}</td></tr>`).join('');
  return `<div class="archive-picker">
    <label class="observed-picker">统计表<select id="archive-table">
      ${data.tables.map(item=>`<option value="${item.id}"${item===table?' selected':''}>${textHTML(item.title)}</option>`).join('')}
    </select></label>
    <label class="observed-picker">指标<select id="archive-metric">
      ${table.columns.map(item=>`<option value="${item.key}"${item===column?' selected':''}>${textHTML(item.name)}</option>`).join('')}
    </select></label></div>
    <div class="observed-totals"><span>全国 · ${impact.archiveYear} 年 · ${textHTML(column.name)}
      <strong>${number(years.get(impact.archiveYear))}</strong></span></div>
    <div class="history-years archive-years" aria-label="全国已发布年份">
      ${Array.from({length:25},(_,i)=>i+2000).map(year=>{
        if (!years.has(year)) return '<span aria-hidden="true"></span>';
        const value=years.get(year);
        const height=value==null?0:Math.max(2,value/maximum*100);
        return `<button type="button" data-archive-year="${year}" aria-pressed="${year===impact.archiveYear}"
          aria-label="${year} 年，${number(value)}" title="${year} 年 · ${number(value)}"><i style="--count:${height}%"></i></button>`;
      }).join('')}
    </div><div class="history-years-ends"><span>2000</span><span>2024</span></div>
    <p class="profile-caption">全国共有 21 个发布年份。地图表示 2024 年该指标已公布的省级地区。</p>
    <details class="archive-details"><summary>查看全国历年数值</summary><table class="profile-table">
      <thead><tr><th scope="col">年份</th><th scope="col">${textHTML(column.name)}</th></tr></thead><tbody>
      ${formatRows(table.history.map(row=>[row.year,row.values[index]]))}</tbody></table></details>
    <details class="archive-details"><summary>查看 2024 年地区数值</summary><table class="profile-table">
      <thead><tr><th scope="col">地区</th><th scope="col">${textHTML(column.name)}</th></tr></thead><tbody>
      ${formatRows(table.regions.map(row=>[row.name,row.values[index]]))}</tbody></table></details>
    <ul class="archive-notes">${table.notes.map(note=>`<li>${textHTML(note)}</li>`).join('')}
      ${table.sources.map(source=>sourceMarkup({name:source.title,url:source.url,owner:source.creator})).join('')}</ul>`;
}
