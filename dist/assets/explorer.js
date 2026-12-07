'use strict';

const explorer = {
  mode:'compare', x:'schooling', y:'manufacturing', size:null, color:null, columns:null,
  trend:false, medians:false, logX:false, logY:false, zoomShown:false, labels:false,
  query:'', box:null, filters:[], page:0, sort:null, direction:-1,
  focus:null, hover:null, pairs:[], shown:[], matching:null, plot:null, drag:null
};
const explorerPageSize = 24;
const explorerColors = ['#94c4ef','#89c9c4','#bed394','#e1be7c','#ed9d80'];
const explorerTools = {
  trend:['tr','趋势线'], medians:['md','中位线'], logX:['lx','对数 X'], logY:['ly','对数 Y'],
  zoomShown:['zm','适应筛中'], labels:['lb','地区标签']
};
const explorerPresets = [
  ['教育 × 制造业','schooling','manufacturing'],
  ['城镇化 × 高等教育','urban','higher'],
  ['人口 × 经济总量（对数）','population','economy',true],
  ['老龄化 × 城镇化','senior','urban']
];
const explorerActive = () => panelMode === 'explorer';
const comparingActive = () => explorerActive() && explorer.mode==='compare';
const explorerMetric = channel => indicatorSpecs[explorer[channel]];
const explorerFields = () => explorer.columns ?? [...new Set([explorer.x,explorer.y])];
const validExplorerSort = key => key==='name' || explorerFields().includes(key);
const explorerSortField = () => validExplorerSort(explorer.sort)?explorer.sort:explorerFields().includes(explorer.y)?explorer.y:'name';
const explorerDatum = (region,key) => region.metrics[indicatorSpecs[key].property];
const geographyName = () => geography.parent?.name ?? '全国';
const belongsTo = (region,query) => [region.name,region.short,region.id,...namedAncestors(region).map(item=>item.name)]
  .some(value=>String(value).toLowerCase().includes(query));

let showAllMetrics=false;
let pickerGroups=[];
let pickerQuery='';
const pickerNames=new Map();
for (const spec of Object.values(indicatorSpecs)) pickerNames.set(spec.name,(pickerNames.get(spec.name)||0)+1);

function prepareMetricPicker() {
  const covered=new Set();
  for (const region of geography.visible) {
    for (const [key,value] of Object.entries(region.metrics)) if (Number.isFinite(value)) covered.add(key);
  }
  pickerGroups=Object.entries(indicatorGroups).map(([group,meta])=>({
    name:meta.name,
    entries:Object.entries(indicatorSpecs).filter(([,spec])=>spec.group===group).map(([id,spec])=>({
      id, unit:spec.unit, available:covered.has(spec.property),
      search:[meta.name,spec.name,indicatorYear(spec,geography.level),id].join(' ').toLowerCase(),
      label:pickerNames.get(spec.name)>1 ? spec.name+' · '+indicatorYear(spec,geography.level) : spec.name
    })).sort((a,b)=>Number(b.available)-Number(a.available))
  }));
}

function pickerMatches(item,terms) {
  return (item.available||showAllMetrics) && terms.every(word=>item.search.includes(word));
}

function pickerTerms() {
  return pickerQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

function pickerStatus() {
  if (!pickerQuery.trim()) return '';
  const terms=pickerTerms();
  const count=pickerGroups.reduce((total,group)=>total+group.entries.filter(item=>pickerMatches(item,terms)).length,0);
  return count?`匹配 ${count} 项`:'无匹配指标';
}

function pickerControls() {
  return `<label class="metric-search">查找指标<input type="search" data-metric-query value="${textHTML(pickerQuery)}" placeholder="如：江苏 卫生"></label>
    <span class="metric-query-status" role="status">${pickerStatus()}</span>
    <label class="metric-availability"><input type="checkbox" data-all-metrics ${showAllMetrics?'checked':''}>显示当前范围缺测的指标</label>`;
}

function explorerOptions(active,empty,showUnits=false,groupYears=false) {
  const terms=pickerTerms();
  return (empty?`<option value="">${empty}</option>`:'')+pickerGroups.map(group=>{
    const options=groupYears?groupedOptions(group.entries,active,terms):group.entries.filter(item=>pickerMatches(item,terms)||item.id===active);
    if (!options.length) return '';
    return `<optgroup label="${group.name}">${options.map(item=>
      `<option value="${item.id}"${item.id===active?' selected':''}>${item.label}${showUnits&&item.unit?'（'+item.unit+'）':''}</option>`).join('')}</optgroup>`;
  }).join('');
}

function explorerColumnOptions(selected) {
  const terms=pickerTerms();
  return pickerGroups.map(group=>{
    const options=group.entries.filter(item=>pickerMatches(item,terms)||selected.includes(item.id));
    return options.length?`<fieldset><legend>${group.name}</legend>${options.map(item=>`<label><input type="checkbox" data-explorer-column="${item.id}" ${selected.includes(item.id)?'checked':''}>${item.label}</label>`).join('')}</fieldset>`:'';
  }).join('');
}

function explorerColumnsMarkup() {
  const selected=explorerFields();
  const open=panelBody.querySelector('.explorer-column-picker')?.open;
  return `<details class="explorer-range explorer-column-picker"${open?' open':''}><summary>选择表格列 <span id="explorer-column-count">${selected.length}</span></summary>
    <div class="explorer-column-controls"><button type="button" class="utility-button" id="explorer-reset-columns">恢复横纵轴列</button>
      <div id="explorer-column-list" class="explorer-column-list">${open?explorerColumnOptions(selected):''}</div>
    </div></details>`;
}

function explorerFilterYear(metric) {
  const options=explorerYearOptions(metric);
  return options?`<select data-filter-year aria-label="筛选指标年份">${options}</select>`:'';
}

function explorerFilterMarkup({metric,min,max},index) {
  return `<div class="metric-filter-row" data-explorer-filter>
    <div class="metric-filter-key"><label><span>指标</span><select aria-label="条件 ${index+1} 指标" data-filter-metric>${explorerOptions(metric,null,true,true)}</select></label>
      <span class="metric-filter-year">${explorerFilterYear(metric)}</span></div>
    <label><span>下限</span><input type="number" step="any" data-filter-min aria-label="条件 ${index+1} 下限" value="${min??''}"></label>
    <label><span>上限</span><input type="number" step="any" data-filter-max aria-label="条件 ${index+1} 上限" value="${max??''}"></label>
    <button type="button" class="utility-button" data-explorer-remove-filter="${index}" aria-label="删除条件 ${index+1}">删除</button>
    </div>`;
}

function explorerMapButton(key) {
  return `<button type="button" class="utility-button explorer-to-map" data-explorer-to-map="${key}" aria-label="${textHTML(indicatorSpecs[key].name)}设为底图" aria-pressed="${layer===key}">设为底图</button>`;
}

function renderExplorer() {
  syncExplorerFilterDraft();
  prepareMetricPicker();
  const encodingOpen=panelBody.querySelector('.explorer-encoding')?.open || explorer.size || explorer.color;
  panelBody.innerHTML = `<section class="explorer-panel" aria-label="数据探索">
    <div class="explorer-heading"><div><h2>数据探索</h2><p id="explorer-scope"></p></div>
      <button type="button" id="explorer-export" class="utility-button">下载 CSV</button></div>
    ${explorerModeNav()}<div class="study-actions">${studyButton("多年趋势与地区对照","data-study-open")} ${studyButton("复制分析说明","data-study-note")}
      ${studyButton("将筛中前 6 加入对照","data-explorer-study-batch")}</div>
    <div class="explorer-presets" role="group" aria-label="常用探索预设">${explorerPresets.map(([label],i)=>studyButton(label,`data-explorer-preset="${i}"`)).join('')}</div>
    ${pickerControls()}
    <div class="explorer-axes">
      ${['x','y'].map(axis=>`<label><span>${axis==='x'?'横轴':'纵轴'}</span>
        <select id="explorer-${axis}" data-plot-channel="${axis}">${explorerOptions(explorer[axis],null,false,true)}</select></label>`).join('')}
    </div>
    <div class="explorer-axis-tools">${axisYears('x')}${axisYears('y')}<button type="button" class="utility-button" id="explorer-swap" aria-label="互换横纵轴">⇄ 互换</button></div>
    <div class="explorer-sources">${['x','y'].map(axis=>`<div><button type="button" data-metric-source="${explorer[axis]}">${axis==='x'?'横轴':'纵轴'} · ${indicatorYear(explorerMetric(axis),geography.level)}</button>
      ${explorerMapButton(explorer[axis])}</div>`).join('')}</div>
    <details class="explorer-range explorer-encoding" ${encodingOpen?'open':''}><summary>散点大小与颜色</summary>
      <div class="explorer-axes">${[['size','点大小'],['color','点颜色']].map(([channel,label])=>`
        <label><span>${label}</span><select id="explorer-${channel}" data-plot-channel="${channel}">${explorerOptions(explorer[channel],'统一'+label.slice(1),false,true)}</select></label>`).join('')}</div>
      <div class="explorer-axis-tools">${axisYears('size')}${axisYears('color')}</div>
    </details>
    <div id="explorer-encoding-key" class="explorer-encoding-key" hidden></div>
    <div class="explorer-plot-tools" role="group" aria-label="散点图工具">${Object.entries(explorerTools).map(([key,[,label]])=>
      studyButton(label,`data-explorer-tool="${key}" aria-pressed="${explorer[key]}"`)).join('')}</div>
    <div class="scatter-wrap">
      <canvas id="scatter" role="img" aria-label="地区指标散点图。拖动框选。可用下方数值区间筛选。"></canvas>
      <p id="scatter-tip" class="scatter-tip" hidden></p>
    </div>
    <p id="explorer-stats" class="explorer-stats" role="status"></p>
    <p class="explorer-hint">拖动框选可在地图高亮，点击散点或表行可定位。</p>
    <div class="explorer-filters">
      <label class="explorer-search"><span>筛选地区</span><input id="explorer-query" placeholder="名称或代码" maxlength="36"></label>
      <details class="explorer-range" ${explorer.box?'open':''}>
        <summary>散点区间</summary>
        <form id="explorer-range-form">
          ${['x','y'].map(axis=>`<fieldset><legend>${explorerMetric(axis).name}${explorerMetric(axis).unit?'（'+explorerMetric(axis).unit+'）':''}</legend>
            <input type="number" id="explorer-${axis}-min" step="any" aria-label="${axis==='x'?'横轴':'纵轴'}下限">
            <span>至</span><input type="number" id="explorer-${axis}-max" step="any" aria-label="${axis==='x'?'横轴':'纵轴'}上限"></fieldset>`).join('')}
          <button class="utility-button" type="submit">应用区间</button>
        </form>
      </details>
      <button id="explorer-clear" type="button" class="utility-button">清除筛选</button>
      <details class="explorer-range explorer-metric-filters" ${explorer.filters.length?'open':''}><summary>多指标筛选 <span id="explorer-filter-count"></span></summary>
        <form id="explorer-filter-form">
          <div id="explorer-filter-list"></div>
          <div class="metric-filter-actions"><button type="button" class="utility-button" id="explorer-add-filter">添加条件</button>
            <button type="submit" class="utility-button" id="explorer-apply-filter">应用条件</button></div>
        </form></details>
    </div>
    <div id="explorer-chips" class="explorer-chips" hidden></div>
    <div id="explorer-summary" class="explorer-summary" role="status"></div>
    ${explorerColumnsMarkup()}
    <div class="explorer-table" id="explorer-table"></div>
  </section>`;
  byId('explorer-query').value = explorer.query;
  updateExplorerFilterList();
  const plotCanvas = byId('scatter');
  explorer.plot?.observer.disconnect();
  const observer = new ResizeObserver(drawScatter);
  observer.observe(plotCanvas);
  explorer.plot = {canvas:plotCanvas, observer, points:[]};
  explorer.drag = null;
  plotCanvas.addEventListener('pointerdown', scatterDown);
  plotCanvas.addEventListener('pointermove', scatterMove);
  plotCanvas.addEventListener('pointerup', scatterUp);
  plotCanvas.addEventListener('pointercancel', cancelScatter);
  plotCanvas.addEventListener('pointerleave', () => {
    if (!explorer.drag) setExplorerHover(null);
    const tip = byId('scatter-tip');
    if (tip) tip.hidden = true;
  });
  const columns=panelBody.querySelector('.explorer-column-picker');
  columns.addEventListener('toggle',()=>{
    columns.querySelector('#explorer-column-list').innerHTML=columns.open?explorerColumnOptions(explorerFields()):'';
  });
  byId('explorer-range-form').addEventListener('submit',event=>{
    event.preventDefault();
    const bounds=['x','y'].flatMap(axis=>normalizedExplorerBounds(...['min','max'].map(side=>byId(`explorer-${axis}-${side}`).valueAsNumber)));
    explorer.box=bounds.some(value=>value!==null)?bounds:null;
    explorer.page=0;
    refreshExplorer();
  });
  byId('explorer-filter-form').addEventListener('submit',event=>{
    event.preventDefault();
    readExplorerFilterList();
    updateExplorerFilterList();
    explorer.page=0;
    refreshExplorer();
    byId('explorer-apply-filter').focus({preventScroll:true});
  });
  refreshExplorer();
}

function normalizedExplorerBounds(min,max) {
  if (!Number.isFinite(min)) min=null;
  if (!Number.isFinite(max)) max=null;
  return min!==null && max!==null && min>max?[max,min]:[min,max];
}

function filterHasBounds({min,max}) {
  return min!==null || max!==null;
}

function updateExplorerFilterList() {
  byId('explorer-filter-list').innerHTML=explorer.filters.map(explorerFilterMarkup).join('');
  byId('explorer-apply-filter').disabled=!explorer.filters.length;
  byId('explorer-add-filter').disabled=explorer.filters.length>=Object.keys(indicatorSpecs).length;
}

function readExplorerFilterList() {
  explorer.filters=[...byId('explorer-filter-list').querySelectorAll('[data-explorer-filter]')].map(row=>{
    const metric=row.querySelector('[data-filter-metric]').value;
    const [min,max]=normalizedExplorerBounds(row.querySelector('[data-filter-min]').valueAsNumber,
      row.querySelector('[data-filter-max]').valueAsNumber);
    return {metric,min,max};
  });
}

function syncExplorerFilterDraft() {
  if (comparingActive() && byId('explorer-filter-list')) readExplorerFilterList();
}

function setExplorerAxes(x,y) {
  const {x:oldX,y:oldY}=explorer;
  if (explorer.columns) {
    const replacements=new Map(oldX===oldY?[]:[[oldX,x],[oldY,y]]);
    const fields=explorer.columns.map(key=>replacements.get(key)??key);
    if (x!==oldX) fields.push(x);
    if (y!==oldY) fields.push(y);
    explorer.columns=[...new Set(fields)];
  }
  Object.assign(explorer,{x,y,page:0});
  if (!validExplorerSort(explorer.sort)) explorer.sort=null;
}

function explorerWithin(value,min,max) {
  return (min===null && max===null) || (Number.isFinite(value) && (min===null || value>=min) && (max===null || value<=max));
}

function explorerDomain(key) {
  if (!key) return null;
  const values=explorer.pairs.map(({region})=>explorerDatum(region,key)).filter(Number.isFinite);
  return values.length?{min:Math.min(...values),max:Math.max(...values)}:null;
}

function updateExplorerEncoding() {
  const key=byId('explorer-encoding-key');
  key.hidden=!explorer.size && !explorer.color;
  explorer.plot.encodings={size:explorerDomain(explorer.size),color:explorerDomain(explorer.color)};
  key.innerHTML=[['size','大小'],['color','颜色']].flatMap(([channel,label])=>{
    const field=explorer[channel];
    if (!field) return [];
    const spec=indicatorSpecs[field], domain=explorer.plot.encodings[channel];
    const value=number=>indicatorValue(number,spec,true);
    return `<div><button type="button" data-metric-source="${field}">${label} · ${spec.name}</button>
      ${channel==='color'?explorerMapButton(field):''}
      ${domain?`<span>${value(domain.min)}${channel==='color'?'<i class="explorer-color-ramp" aria-hidden="true"></i>':' – '}${value(domain.max)}${channel==='color'?'<i class="explorer-color-missing" aria-hidden="true"></i>缺值':''}</span>`:'<span>暂无可编码数据</span>'}</div>`;
  }).join('');
}

function updateExplorerChips(mapMetric) {
  const chips=byId('explorer-chips'), labels=[];
  if (mapMetric && legendFiltered()) {
    const range=legendRange?legendRange.map(value=>indicatorValue(value,mapMetric,true)).join('–'):
      byId('legend').querySelector(`[data-band="${legendBand}"]`)?.textContent.trim() || `第 ${legendBand+1} 档`;
    labels.push(['legend',`图例：${mapMetric.name}（${range}）`]);
  }
  if (explorer.query) labels.push(['query','地区：'+explorer.query]);
  if (explorer.box) labels.push(['box','散点区间']);
  explorer.filters.forEach((filter,i)=>{
    if (!filterHasBounds(filter)) return;
    const {metric,min,max}=filter;
    labels.push([i,`${indicatorSpecs[metric].name} ${min??'不限'}–${max??'不限'}`]);
  });
  chips.hidden=!labels.length;
  chips.innerHTML=labels.map(([key,label])=>
    `<button type="button" class="explorer-chip" data-explorer-chip="${key}" aria-label="移除${textHTML(label)}">${textHTML(label)} <span aria-hidden="true">×</span></button>`).join('');
}

function explorerStats(points) {
  const n=points.length;
  const order=axis=>points.map((point,i)=>({value:point[axis],i})).sort((a,b)=>a.value-b.value);
  const xs=order('x'), ys=order('y');
  const median=sorted=>n?(sorted[Math.floor((n-1)/2)].value+sorted[Math.floor(n/2)].value)/2:null;
  const ranks=sorted=>{
    const result=[];
    for (let i=0;i<n;) {
      let end=i+1;
      while (end<n && sorted[end].value===sorted[i].value) end++;
      const average=(i+end-1)/2+1;
      for (;i<end;i++) result[sorted[i].i]=average;
    }
    return result;
  };
  const moments=(a,b)=>{
    const mean=(values)=>n?values.reduce((sum,value)=>sum+value,0)/n:0;
    const mx=mean(a), my=mean(b);
    let xx=0,yy=0,xy=0;
    for (let i=0;i<n;i++) {
      const dx=a[i]-mx,dy=b[i]-my;
      xx+=dx*dx; yy+=dy*dy; xy+=dx*dy;
    }
    return {mx,my,xx,xy,r:xx&&yy?Math.max(-1,Math.min(1,xy/(Math.sqrt(xx)*Math.sqrt(yy)))):null};
  };
  const {mx,my,xx,xy,r}=moments(points.map(p=>p.x),points.map(p=>p.y));
  const rho=moments(ranks(xs),ranks(ys)).r;
  const slope=xs[0]?.value===xs.at(-1)?.value?null:xy/xx;
  const hasVariance=slope!==null && ys[0]?.value!==ys.at(-1)?.value;
  return {n,r:hasVariance?r:null,rho,r2:hasVariance&&r!==null?r*r:null,slope,
    intercept:slope===null?null:my-slope*mx,medianX:median(xs),medianY:median(ys)};
}

function updateExplorerStats(stats,skipped) {
  const {n,r,rho,r2}=stats;
  const format=value=>value===null?'—':Number(value.toFixed(2)).toFixed(2);
  const summary=n<3?`可计算相关性的样本不足（n < 3，当前 n = ${n}）`:
    r===null?`相关性无法计算（指标无变异，n = ${n}）`:
    `相关性：Pearson r = ${format(r)} · Spearman ρ = ${format(rho)} · R² = ${format(r2)}（n = ${n}）`;
  byId('explorer-stats').textContent=summary+(skipped?` · 对数坐标已略去 ${skipped} 个非正值`:'');
}

function refreshExplorer() {
  const pool=geography.visible;
  const query=explorer.query.toLowerCase();
  const filters=explorer.filters.filter(filterHasBounds);
  const [xmin,xmax,ymin,ymax]=explorer.box??[null,null,null,null];
  const rows=pool.map(region=>({region,x:explorerDatum(region,explorer.x),y:explorerDatum(region,explorer.y)}));
  const finitePair=({x,y})=>Number.isFinite(x) && Number.isFinite(y);
  const canPlot=({x,y})=>(!explorer.logX || x>0) && (!explorer.logY || y>0);
  explorer.pairs=rows.filter(row=>finitePair(row) && canPlot(row));
  const mapMetric=indicatorSpecs[layer];
  const legendActive=Boolean(mapMetric && legendFiltered());
  explorer.shown=rows.filter(({region,x,y})=>(!mapMetric || matchesLegend(region,mapMetric))
    && (!query || belongsTo(region,query))
    && explorerWithin(x,xmin,xmax) && explorerWithin(y,ymin,ymax)
    && filters.every(({metric,min,max})=>explorerWithin(explorerDatum(region,metric),min,max)));
  explorer.matching=explorer.box || query || filters.length || legendActive?new Set(explorer.shown.map(row=>row.region.id)):null;
  if (!explorer.shown.some(item=>item.region.id===explorer.focus)) explorer.focus=null;
  const sort=explorerSortField();
  explorer.shown.sort(({region:a},{region:b})=>{
    const byName=a.name.localeCompare(b.name,'zh-CN');
    if (sort==='name') return explorer.direction*byName;
    const x=explorerDatum(a,sort), y=explorerDatum(b,sort);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return Number(Number.isFinite(y))-Number(Number.isFinite(x)) || byName;
    return explorer.direction*(x-y) || byName;
  });
  ['x','y'].forEach((axis,j)=>['min','max'].forEach((side,i)=>{
    byId(`explorer-${axis}-${side}`).value=explorer.box?.[j*2+i]??'';
  }));
  byId('explorer-scope').textContent=`${geographyName()} · ${levelLabels[geography.level]}`;
  const sameYear=indicatorYear(explorerMetric('x'),geography.level)===indicatorYear(explorerMetric('y'),geography.level);
  const finiteShown=explorer.shown.filter(finitePair), shownPairs=finiteShown.filter(canPlot);
  byId('explorer-summary').textContent=`表格 ${explorer.shown.length} / ${pool.length} 个地区 · 可绘图 ${shownPairs.length} 个${sameYear?'':' · 两轴口径或年份不同'}${legendActive?' · 含地图图例筛选':''}`;
  byId('explorer-filter-count').textContent=filters.length?String(filters.length):'';
  byId('explorer-clear').disabled=!legendActive && !explorer.box && !query && !explorer.filters.length;
  panelBody.querySelector('[data-explorer-tool="zoomShown"]').disabled=!explorer.matching;
  byId('explorer-export').disabled=panelBody.querySelector('[data-explorer-study-batch]').disabled=!explorer.shown.length;
  updateExplorerChips(mapMetric);
  updateExplorerEncoding();
  for (const button of panelBody.querySelectorAll('[data-explorer-to-map]')) {
    button.setAttribute('aria-pressed',String(layer===button.dataset.explorerToMap));
  }
  const plot=explorer.plot, transform=(value,log)=>log?Math.log10(value):value;
  plot.stats=explorerStats(shownPairs.map(({x,y})=>({x:transform(x,explorer.logX),y:transform(y,explorer.logY)})));
  plot.domainRows=explorer.zoomShown && explorer.matching && shownPairs.length>=2?shownPairs:explorer.pairs;
  plot.layout=null;
  updateExplorerStats(plot.stats,finiteShown.length-shownPairs.length);
  byId('scatter-tip').hidden=true;
  drawScatter();
  renderExplorerTable();
  queueDraw();
}

function renderExplorerTable() {
  const pages=Math.max(1,Math.ceil(explorer.shown.length/explorerPageSize));
  explorer.page=Math.max(0,Math.min(pages-1,explorer.page));
  const rows=explorer.shown.slice(explorer.page*explorerPageSize,(explorer.page+1)*explorerPageSize);
  const table=byId('explorer-table');
  const fields=explorerFields();
  const headers=[['name','地区'],...fields.map(key=>[key,indicatorSpecs[key].name])];
  const sort=explorerSortField();
  const scrollLeft=table.querySelector('.explorer-table-scroll')?.scrollLeft??0;
  table.innerHTML = `<div class="explorer-table-scroll"${fields.length>2?' tabindex="0" aria-label="横向滚动查看全部表格列"':''}>
    <table${fields.length>2?` class="wide-explorer-table" style="--field-count:${fields.length}"`:''}><thead><tr>
    ${headers.map(([key,name])=>`<th scope="col"${sort===key?` aria-sort="${explorer.direction===1?'ascending':'descending'}"`:''}>
      <button type="button" data-sort-axis="${key}">${name}</button>
      ${key==='name'?'':`<button type="button" class="explorer-col-source" data-metric-source="${key}" aria-label="${name}的口径与来源" title="${indicatorYear(indicatorSpecs[key],geography.level)}">口径</button>`}
      </th>`).join('')}</tr></thead>
    <tbody>${rows.map(({region})=>`<tr data-explorer-id="${region.id}"${region.id===explorer.focus?' class="active"':''}>
      <th scope="row"><div class="explorer-row-actions"><button type="button" data-explorer-region="${region.id}">${region.name}</button>
        <button type="button" class="explorer-row-study" data-study-add="${region.id}" title="加入多年趋势与地区对照" aria-label="${textHTML(region.name)}加入多年趋势与地区对照">对照</button></div></th>
      ${fields.map(key=>`<td>${indicatorValue(explorerDatum(region,key),indicatorSpecs[key],true)}</td>`).join('')}
    </tr>`).join('')}</tbody></table></div>
    ${!rows.length?'<p class="no-stat">当前范围内没有符合条件的地区。</p>':''}
    <div class="rank-pages"><button type="button" data-explorer-page="-1"${explorer.page===0?' disabled':''}>上一页</button>
      <span>${explorer.page+1} / ${pages}</span><button type="button" data-explorer-page="1"${explorer.page===pages-1?' disabled':''}>下一页</button>
      <button type="button" id="explorer-details"${explorer.focus==null?' disabled':''}>查看档案</button></div>`;
  table.querySelector('.explorer-table-scroll').scrollLeft=scrollLeft;
}

function explorerAxisScale(spec,maxAbs) {
  if (spec.property==='pop' || spec.unit==='人' && maxAbs>=10000) return {scale:1e-4,unit:'万人'};
  if (spec.unit==='千元' && maxAbs>=100000) return {scale:1e-5,unit:'亿元'};
  if (spec.property==='gdp' && maxAbs>=10000) return {scale:1e-4,unit:'万亿元'};
  return {scale:1,unit:spec.unit||''};
}

function explorerLogTicks(min,max) {
  const ticks=[];
  for (let power=Math.floor(min);power<=Math.ceil(max);power++) {
    for (const base of [1,2,5]) {
      const value=power+Math.log10(base);
      if (value>=min && value<=max) ticks.push(value);
    }
  }
  const decades=ticks.filter(Number.isInteger);
  const preferred=decades.length>=3?decades:ticks;
  if (preferred.length<=5) return preferred;
  return Array.from({length:5},(_,i)=>preferred[Math.round(i*(preferred.length-1)/4)]);
}

function explorerAxis(rows,key,log) {
  const raw=rows.map(row=>row[key]);
  const fromRaw=value=>log?Math.log10(value):value;
  const toRaw=value=>log?10**value:value;
  const minRaw=raw.length?Math.min(...raw):log?1:0;
  const maxRaw=raw.length?Math.max(...raw):log?10:1;
  const min=fromRaw(minRaw),max=fromRaw(maxRaw);
  const padding=(max-min || (log ? .5 : Math.max(Math.abs(max)*.05,.1)))*.05;
  const low=min-padding, high=max+padding;
  const spec=explorerMetric(key);
  const maxAbs=Math.max(Math.abs(minRaw),Math.abs(maxRaw));
  const {scale,unit}=explorerAxisScale(spec,maxAbs);
  const span=(toRaw(high)-toRaw(low))*scale;
  let ticks=log?explorerLogTicks(low,high):[];
  if (ticks.length<2) ticks=Array.from({length:5},(_,i)=>low+(high-low)*i/4);
  let digits=span<.05?4:span<.5?3:span<5?2:1;
  let notation=span>=50?'compact':'standard';
  const formatter=()=>new Intl.NumberFormat('zh-CN',{notation,maximumFractionDigits:digits});
  let number=formatter();
  let scientific=null;
  const format=value=>{
    const scaled=toRaw(value)*scale;
    return scientific?scientific.format(scaled):log && scaled>0 && scaled<.5*10**-digits?scaled.toExponential(1):
      number.format(Object.is(scaled,-0) || Math.abs(scaled)<.5*10**-digits?0:scaled);
  };
  const distinct=()=>new Set(ticks.map(format)).size===ticks.length;
  while (!distinct() && digits<4) {
    digits++;
    number=formatter();
  }
  if (!distinct()) {
    // Very tight domains around a large offset still need distinct, readable tick values.
    notation='scientific';
    while (!distinct() && digits<16) {
      scientific=formatter();
      digits++;
    }
  }
  const name=AtlasStudy.catalog(indicatorSpecs,geography.level).byKey[explorer[key]].name;
  return {low,high,fromRaw,toRaw,format,ticks:ticks.map(value=>({value,label:format(value)})),
    name,suffix:(unit?'（'+unit+'）':'')+(log?' [对数]':'')};
}

function scatterLayout(ctx,w,h) {
  const plot=explorer.plot;
  const x=explorerAxis(plot.domainRows,'x',explorer.logX), y=explorerAxis(plot.domainRows,'y',explorer.logY);
  const left=27+Math.max(...y.ticks.map(tick=>ctx.measureText(tick.label).width));
  const bounds={x0:Math.ceil(left),x1:w-13,y0:14,y1:h-41};
  const width=bounds.x1-bounds.x0,height=bounds.y1-bounds.y0;
  if (width<=0 || height<=0) return null;
  const mapX=value=>bounds.x0+(value-x.low)*width/(x.high-x.low);
  const mapY=value=>bounds.y1-(value-y.low)*height/(y.high-y.low);
  plot.bounds=bounds;
  plot.valueAt=(px,py)=>[x.toRaw(x.low+(px-bounds.x0)*(x.high-x.low)/width),
    y.toRaw(y.low+(bounds.y1-py)*(y.high-y.low)/height)];
  const scaled=(region,channel)=>{
    const domain=plot.encodings[channel];
    if (!domain) return null;
    const value=explorerDatum(region,explorer[channel]);
    if (!Number.isFinite(value)) return null;
    return domain.min===domain.max ? .5 : (value-domain.min)/(domain.max-domain.min);
  };
  const baseRadius=explorer.pairs.length>1200?2.05:3;
  plot.points=explorer.pairs.flatMap(item=>{
    const px=mapX(x.fromRaw(item.x)),py=mapY(y.fromRaw(item.y));
    if (px<bounds.x0 || px>bounds.x1 || py<bounds.y0 || py>bounds.y1) return [];
    const size=scaled(item.region,'size'), color=scaled(item.region,'color');
    return [{item,x:px,y:py,radius:size===null?baseRadius:Math.sqrt(baseRadius**2+size*53),
      matched:!explorer.matching || explorer.matching.has(item.region.id),
      fill:color===null?(explorer.color?'#a4aaa5be':'#a6cab5be'):explorerColors[Math.min(4,Math.floor(color*5))]}];
  }).sort((a,b)=>Number(a.matched)-Number(b.matched) || b.radius-a.radius);
  return {w,h,bounds,x,y,mapX,mapY};
}

function scatterLine(ctx,x0,y0,x1,y1) {
  ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
}

function scatterTitle(ctx,axis,maxWidth) {
  let name=axis.name;
  const title=()=>name+(name===axis.name?'':'…')+axis.suffix;
  while (name && ctx.measureText(title()).width>maxWidth) name=name.slice(0,-1);
  return title();
}

function drawScatterAxes(ctx,{w,h,bounds,x,y,mapX,mapY}) {
  ctx.strokeStyle='#a7b49b32';
  ctx.fillStyle='#b7c2b0';
  ctx.textAlign='center';
  let last=-Infinity;
  for (const tick of x.ticks) {
    const px=mapX(tick.value), half=ctx.measureText(tick.label).width/2;
    scatterLine(ctx,px,bounds.y0,px,bounds.y1);
    const at=Math.max(half+2,Math.min(w-half-2,px));
    if (at-half<=last+5) continue;
    ctx.fillText(tick.label,at,bounds.y1+12);
    last=at+half;
  }
  ctx.textAlign='right';
  // Narrow log domains can place some candidate ticks close together.
  last=Infinity;
  for (const tick of y.ticks) {
    const py=mapY(tick.value);
    scatterLine(ctx,bounds.x0,py,bounds.x1,py);
    if (last-py<13) continue;
    ctx.fillText(tick.label,bounds.x0-5,py);
    last=py;
  }
  ctx.strokeStyle='#a7b49b70';
  scatterLine(ctx,bounds.x0,bounds.y0,bounds.x0,bounds.y1);
  scatterLine(ctx,bounds.x0,bounds.y1,bounds.x1,bounds.y1);
  ctx.textAlign='center';
  ctx.fillStyle='#e4c88c';
  ctx.fillText(scatterTitle(ctx,x,w-8),w/2,h-10);
  ctx.save();
  ctx.translate(10,(bounds.y0+bounds.y1)/2);
  ctx.rotate(-Math.PI/2);
  ctx.fillText(scatterTitle(ctx,y,bounds.y1-bounds.y0+10),0,0);
  ctx.restore();
}

function scatterTag(ctx,label,left,top,width,occupied) {
  occupied.push({left,top,right:left+width,bottom:top+14});
  ctx.fillStyle='#122030e8';
  ctx.fillRect(left,top,width,14);
  ctx.fillStyle='#e5ddba';
  ctx.textAlign='left';
  ctx.fillText(label,left+3,top+7);
}

function drawScatterGuides(ctx,layout,hover,occupied) {
  const {bounds,x,y,mapX,mapY}=layout;
  const {slope,intercept,medianX,medianY}=explorer.plot.stats;
  if (explorer.trend && slope!==null) {
    ctx.strokeStyle='#e4c88cb5';
    scatterLine(ctx,bounds.x0,mapY(intercept+slope*x.low),bounds.x1,mapY(intercept+slope*x.high));
  }
  ctx.setLineDash([4,4]);
  if (explorer.medians && medianX!==null) {
    const mx=mapX(medianX),my=mapY(medianY);
    ctx.strokeStyle='#c6d8a88c';
    scatterLine(ctx,mx,bounds.y0,mx,bounds.y1);
    scatterLine(ctx,bounds.x0,my,bounds.x1,my);
    const labelX='X 中位 '+x.format(medianX),labelY='Y 中位 '+y.format(medianY);
    const wx=ctx.measureText(labelX).width+6,wy=ctx.measureText(labelY).width+6;
    scatterTag(ctx,labelX,Math.min(mx+4,bounds.x1-wx),bounds.y0+2,wx,occupied);
    scatterTag(ctx,labelY,bounds.x0+2,Math.max(bounds.y0+18,my-16),wy,occupied);
  }
  if (hover) {
    ctx.strokeStyle='#e9d7a38e';
    scatterLine(ctx,hover.x,bounds.y1,hover.x,hover.y);
    scatterLine(ctx,bounds.x0,hover.y,hover.x,hover.y);
  }
  ctx.setLineDash([]);
}

function drawScatterLabels(ctx,layout,focused,occupied) {
  const {bounds,x,y}=layout, {slope,intercept}=explorer.plot.stats;
  const points=explorer.plot.points.filter(point=>point.matched);
  if (!points.length) return;
  const candidates=new Set(focused?[focused]:[]);
  for (const axis of ['x','y']) {
    for (const sign of [1,-1]) {
      candidates.add(points.reduce((a,b)=>sign*b[axis]>sign*a[axis]?b:a));
    }
  }
  if (slope!==null) {
    const residuals=points.map(point=>({point,value:y.fromRaw(point.item.y)-slope*x.fromRaw(point.item.x)-intercept}));
    residuals.sort((a,b)=>a.value-b.value);
    for (const {point} of [...residuals.slice(0,4),...residuals.slice(-4).reverse()]) candidates.add(point);
  }
  let count=0;
  for (const point of candidates) {
    const label=point.item.region.short || point.item.region.name;
    const width=ctx.measureText(label).width+6, gap=Math.max(5,point.radius)+3;
    for (const [left,top] of [[point.x+gap,point.y-15],[point.x-gap-width,point.y-15],
      [point.x+gap,point.y+2],[point.x-gap-width,point.y+2]]) {
      const right=left+width,bottom=top+14;
      if (left<bounds.x0 || right>bounds.x1 || top<bounds.y0 || bottom>bounds.y1) continue;
      if (occupied.some(b=>left<b.right+2 && right>b.left-2 && top<b.bottom+2 && bottom>b.top-2)) continue;
      if ([...candidates].some(p=>p.x>=left-3 && p.x<=right+3 && p.y>=top-3 && p.y<=bottom+3)) continue;
      scatterTag(ctx,label,left,top,width,occupied);
      count++;
      break;
    }
    if (count>=12) break;
  }
}

function drawScatter() {
  const plot=explorer.plot;
  if (!comparingActive() || !plot?.canvas.isConnected) return;
  const cv=plot.canvas,w=cv.clientWidth,h=cv.clientHeight;
  if (!w || !h) return;
  const ratio=Math.min(devicePixelRatio,2);
  const width=Math.round(w*ratio),height=Math.round(h*ratio);
  if (cv.width!==width || cv.height!==height) {
    cv.width=width;cv.height=height;
  }
  const ctx=cv.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.lineWidth=1;
  ctx.font='11px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textBaseline='middle';
  if (plot.layout?.w!==w || plot.layout?.h!==h) plot.layout=scatterLayout(ctx,w,h);
  const layout=plot.layout;
  if (!layout) return;
  const {bounds,x,y,mapX,mapY}=layout;
  drawScatterAxes(ctx,layout);
  const focused=plot.points.find(point=>point.item.region.id===explorer.focus);
  const hovered=plot.points.find(point=>point.item.region.id===explorer.hover);
  const occupied=[];
  ctx.save();
  ctx.beginPath();ctx.rect(bounds.x0,bounds.y0,bounds.x1-bounds.x0,bounds.y1-bounds.y0);ctx.clip();
  const boxX=(value,edge)=>value==null?edge:mapX(explorer.logX && value<=0?x.low-1:x.fromRaw(value));
  const boxY=(value,edge)=>value==null?edge:mapY(explorer.logY && value<=0?y.low-1:y.fromRaw(value));
  const rect=explorer.drag?[explorer.drag.start,explorer.drag.end]:explorer.box && [
    [boxX(explorer.box[0],bounds.x0),boxY(explorer.box[3],bounds.y0)],
    [boxX(explorer.box[1],bounds.x1),boxY(explorer.box[2],bounds.y1)]
  ];
  if (rect && (explorer.drag || rect[0][0] <= rect[1][0] && rect[0][1] <= rect[1][1])) {
    const [[a,b],[c,d]]=rect;
    ctx.fillStyle='#dcba7926';ctx.fillRect(a,b,c-a,d-b);
    ctx.strokeStyle='#ecd087';ctx.strokeRect(a,b,c-a,d-b);
  }
  drawScatterGuides(ctx,layout,hovered,occupied);
  const paint=(point,raised)=>{
    ctx.fillStyle=raised?'#ffe39b':point.matched?point.fill:'#71837f45';
    ctx.beginPath();
    ctx.arc(point.x,point.y,raised?Math.max(5,point.radius):point.radius,0,Math.PI*2);
    ctx.fill();
    if (raised || point.matched && explorer.matching) {
      ctx.strokeStyle=raised?'#442e19':'#e0ead5a0';
      ctx.stroke();
    }
  };
  for (const point of plot.points) paint(point,false);
  for (const point of new Set([focused,hovered])) if (point) paint(point,true);
  if (explorer.labels) drawScatterLabels(ctx,layout,focused,occupied);
  ctx.restore();
  if (!plot.points.length) {
    ctx.fillStyle='#b7c2b0';
    ctx.textAlign='center';
    ctx.fillText('当前范围没有可绘制的地区',(bounds.x0+bounds.x1)/2,h/2);
  }
}

function scatterPoint(event,clamp = false) {
  const plot = explorer.plot;
  const rect = plot.canvas.getBoundingClientRect();
  const x=event.clientX-rect.left, y=event.clientY-rect.top;
  if (!clamp || !plot.bounds) return [x,y];
  return [Math.min(plot.bounds.x1,Math.max(plot.bounds.x0,x)),Math.min(plot.bounds.y1,Math.max(plot.bounds.y0,y))];
}
function nearbyScatter(point,matchedOnly=false) {
  const search=matched=>{
    let chosen=null,score=Infinity;
    for (const candidate of explorer.plot.points) {
      if (candidate.matched!==matched) continue;
      const diff=(candidate.x-point[0])**2+(candidate.y-point[1])**2;
      if (diff<=Math.max(64,candidate.radius**2) && diff<=score) { chosen=candidate; score=diff; }
    }
    return chosen;
  };
  return search(true) || (!matchedOnly && explorer.matching?search(false):null);
}
function scatterDown(event) {
  if (!explorer.plot.points.length || event.button!==0) return;
  const start = scatterPoint(event,true);
  explorer.drag = {start,end:start,pointer:event.pointerId};
  event.currentTarget.setPointerCapture(event.pointerId);
}
function scatterMove(event) {
  if (explorer.drag) {
    explorer.drag.end = scatterPoint(event,true);
    drawScatter();
    return;
  }
  const point = nearbyScatter(scatterPoint(event));
  setExplorerHover(point?.item.region.id ?? null);
  const tip = byId('scatter-tip');
  tip.hidden = !point;
  if (point) {
    const {region}=point.item;
    const fields=[...new Set([explorer.x,explorer.y,explorer.size,explorer.color].filter(Boolean))];
    tip.textContent=[region.name,...fields.map(key=>{
      const spec=indicatorSpecs[key];
      return `${spec.name} ${indicatorValue(explorerDatum(region,key),spec,true)}`;
    })].join(' · ')+(point.matched?'':'（当前筛选外）');
  }
}
function scatterUp(event) {
  if (!explorer.drag || explorer.drag.pointer!==event.pointerId) return;
  const {start} = explorer.drag,end=scatterPoint(event,true);
  explorer.drag = null;
  if (Math.hypot(start[0]-end[0],start[1]-end[1])<6) {
    const point=nearbyScatter(scatterPoint(event),Boolean(explorer.matching));
    if (point) chooseExplorerRegion(point.item.region.id,true);
    drawScatter();
    return;
  }
  const a=explorer.plot.valueAt(...start),b=explorer.plot.valueAt(...end);
  explorer.box = [...normalizedExplorerBounds(a[0],b[0]),...normalizedExplorerBounds(a[1],b[1])];
  explorer.page=0;
  refreshExplorer();
}
function cancelScatter() { explorer.drag=null;drawScatter(); }
function setExplorerHover(id) {
  if (!comparingActive() || explorer.hover===id) return;
  explorer.hover=id;
  const table=byId('explorer-table');
  if (!table) return;
  table.querySelector('tr.hot')?.classList.remove('hot');
  if (id!=null) table.querySelector(`[data-explorer-id="${id}"]`)?.classList.add('hot');
  drawScatter();
  queueDraw();
}
function chooseExplorerRegion(id,locate = false) {
  const region=getRegion(id);
  if (!region || !explorer.shown.some(item=>item.region.id===region.id)) return;
  explorer.focus=region.id;
  const i=explorer.shown.findIndex(item=>item.region.id===region.id);
  if (i>=0) explorer.page=Math.floor(i/explorerPageSize);
  if (locate) fitRegion(region,.65,true);
  renderExplorerTable();
  drawScatter();
  queueDraw();
}

function drawExplorerOnMap() {
  if (!comparingActive() || !regionScopeReady()) return;
  const {scale,width,height}=view;
  const a=worldAt(0,0),b=worldAt(width,height);
  const box=[a.x,a.y,b.x,b.y];
  if (explorer.matching) {
    context.lineWidth=1.2/scale;
    for (const region of geography.visible) {
      if (!intersectsView(region,box)) continue;
      const hit=explorer.matching.has(region.id);
      context.fillStyle=hit?'#dda95a55':'#101d1d6e';
      context.fill(getRegionPath(region),'evenodd');
      if (hit) { context.strokeStyle='#efce8fc0'; context.stroke(getRegionPath(region)); }
    }
  }
  for (const id of new Set([explorer.hover,explorer.focus])) {
    const region=getRegion(id);
    if (!region) continue;
    context.fillStyle='#fff0aa52';
    context.fill(getRegionPath(region),'evenodd');
    context.strokeStyle='#fff0ae';
    context.lineWidth=2.4/scale;
    context.stroke(getRegionPath(region));
  }
}

function exportExplorer() {
  const csvCell = value => `"${String(value??'').replaceAll('"','""')}"`;
  const fields=explorerFields();
  const headers=fields.flatMap(key=>{
    const spec=indicatorSpecs[key];
    const yearLabel=key===explorer.x?'横轴':key===explorer.y?'纵轴':spec.name+' · ';
    return [spec.name+(spec.unit?'（'+spec.unit+'）':''),yearLabel+'年份或口径'];
  });
  const rows=[['区划代码','地区','上级区划','层级',...headers],
    ...explorer.shown.map(({region})=>[region.id,region.name,namedAncestors(region).map(p=>p.name).join(' / '),levelLabels[region.level],
      ...fields.flatMap(key=>[explorerDatum(region,key),indicatorYear(indicatorSpecs[key],region.level)])])];
  const csv = '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`九域图志-${geographyName()}-${levelLabels[geography.level]}-探索.csv`);
}

function toggleExplorer() {
  if (!atlas) return;
  if (comparingActive() && !sidebar.hidden) closeSheet();
  else {
    explorer.mode='compare';
    explorer.hover=null;
    showPanel('explorer');
  }
}

function updateExplorerSearch(field) {
  if (field.id==='explorer-query') {
    const query=field.value.trim();
    if (explorer.query===query) return;
    explorer.query=query;
    explorer.page=0;
    refreshExplorer();
    return;
  }
  if (pickerQuery===field.value) return;
  pickerQuery=field.value;
  for (const select of panelBody.querySelectorAll('#rank-metric,[data-plot-channel],[data-filter-metric]')) {
    const channel=select.dataset.plotChannel;
    const empty=channel==='size'?'统一大小':channel==='color'?'统一颜色':null;
    select.innerHTML=explorerOptions(select.value,empty,select.hasAttribute('data-filter-metric'),true);
  }
  const list=panelBody.querySelector('.explorer-column-picker[open] #explorer-column-list');
  if (list) list.innerHTML=explorerColumnOptions(explorerFields());
  panelBody.querySelector('.metric-query-status').textContent=pickerStatus();
}

function bindExplorer() {
  byId('open-explorer').addEventListener('click',toggleExplorer);
  const searchFields='[data-metric-query],#explorer-query';
  const composing=new WeakSet();
  panelBody.addEventListener('compositionstart',event=>{
    if (event.target.matches(searchFields)) composing.add(event.target);
  });
  panelBody.addEventListener('compositionend',event=>{
    if (!event.target.matches(searchFields)) return;
    composing.delete(event.target);
    updateExplorerSearch(event.target);
  });
  panelBody.addEventListener('input',event=>{
    if (event.target.matches(searchFields) && !event.isComposing && !composing.has(event.target)) updateExplorerSearch(event.target);
  });
  panelBody.addEventListener('change',event=>{
    if (!comparingActive()) return;
    const field=event.target,{explorerColumn:column,plotChannel,axisYear}=field.dataset;
    const channel=plotChannel||axisYear;
    if (channel) {
      const key=field.value||null;
      if (channel==='x' || channel==='y') {
        setExplorerAxes(channel==='x'?key:explorer.x,channel==='y'?key:explorer.y);
        explorer.box=null;
      } else {
        explorer[channel]=key;
      }
      renderExplorer();
      panelBody.querySelector(axisYear?`[data-axis-year="${channel}"]`:`#explorer-${channel}`)?.focus({preventScroll:true});
    }
    if (column) {
      const fields=new Set(explorerFields());
      if (event.target.checked) fields.add(column);
      else fields.delete(column);
      explorer.columns=[...fields];
      if (!validExplorerSort(explorer.sort)) explorer.sort=null;
      byId('explorer-column-count').textContent=fields.size;
      refreshExplorer();
    }
    if (field.matches('[data-filter-metric],[data-filter-year]')) {
      const row=field.closest('[data-explorer-filter]');
      if (field.hasAttribute('data-filter-year')) {
        row.querySelector('[data-filter-metric]').innerHTML=explorerOptions(field.value,null,true,true);
      } else {
        row.querySelector('[data-filter-min]').value='';
        row.querySelector('[data-filter-max]').value='';
        row.querySelector('.metric-filter-year').innerHTML=explorerFilterYear(field.value);
      }
      readExplorerFilterList();
      explorer.page=0;
      refreshExplorer();
    }
  });
  panelBody.addEventListener('click',event=>{
    if (!comparingActive()) return;
    const button=event.target.closest('button');
    if (!button) return;
    const {sortAxis,explorerPage,explorerRegion,explorerRemoveFilter,explorerChip,explorerTool,explorerPreset,explorerToMap}=button.dataset;
    if (explorerTool) {
      explorer[explorerTool]=!explorer[explorerTool];
      button.setAttribute('aria-pressed',String(explorer[explorerTool]));
      refreshExplorer();
    }
    if (explorerPreset!==undefined) {
      const [,x,y,log=false]=explorerPresets[Number(explorerPreset)];
      setExplorerAxes(x,y);
      Object.assign(explorer,{logX:log,logY:log,box:null});
      renderExplorer();
      panelBody.querySelector(`[data-explorer-preset="${explorerPreset}"]`).focus({preventScroll:true});
    }
    if (button.id==='explorer-swap') {
      setExplorerAxes(explorer.y,explorer.x);
      [explorer.logX,explorer.logY]=[explorer.logY,explorer.logX];
      if (explorer.box) explorer.box=[...explorer.box.slice(2),...explorer.box.slice(0,2)];
      renderExplorer();
      byId('explorer-swap').focus({preventScroll:true});
    }
    if (explorerToMap) {
      markAdvisorMapOverride();
      if (layer!==explorerToMap) explorer.page=0;
      setLayer(explorerToMap,{render:false});
      refreshExplorer();
      if (!button.isConnected) byId('explorer-encoding-key').querySelector('[data-explorer-to-map]')?.focus({preventScroll:true});
    }
    if (button.hasAttribute('data-explorer-study-batch')) {
      const book=studyBook(),focus=explorer.focus;
      const ids=explorer.shown.map(({region})=>region.id);
      const ordered=focus==null?ids:[focus,...ids.filter(id=>id!==focus)];
      book.scope(geography.level);
      for (const id of ordered.slice(0,6)) book.insert(id);
      saveStudy();
      openStudy(null,explorer.y||explorer.x);
    }
    if (sortAxis) {
      const current=explorerSortField();
      explorer.direction=current===sortAxis?-explorer.direction:sortAxis==='name'?1:-1;
      explorer.sort=sortAxis;
      explorer.page=0;
      refreshExplorer();
      byId('explorer-table').querySelector(`[data-sort-axis="${sortAxis}"]`).focus({preventScroll:true});
    }
    if (explorerPage) { explorer.page += Number(explorerPage); renderExplorerTable(); }
    if (explorerRegion) chooseExplorerRegion(explorerRegion,true);
    if (explorerChip!==undefined || explorerRemoveFilter!==undefined) {
      explorer.page=0;
      if (explorerChip==='legend') {
        legendBand=null;
        legendRange=null;
        applyLegendFilter();
      } else {
        if (explorerChip==='box') explorer.box=null;
        else if (explorerChip==='query') byId('explorer-query').value=explorer.query='';
        else {
          readExplorerFilterList();
          explorer.filters.splice(Number(explorerRemoveFilter??explorerChip),1);
          updateExplorerFilterList();
        }
        refreshExplorer();
      }
      const next=explorerRemoveFilter!==undefined?byId('explorer-add-filter'):byId('explorer-chips').querySelector('button')||byId('explorer-query');
      next.focus({preventScroll:true});
    }
    if (button.id==='explorer-add-filter') {
      readExplorerFilterList();
      const used=new Set(explorer.filters.map(row=>row.metric));
      const unused=key=>!used.has(key) && ![explorer.x,explorer.y].includes(key);
      const metric=pickerGroups.flatMap(group=>group.entries).find(entry=>entry.available && unused(entry.id))?.id ??
        Object.keys(indicatorSpecs).find(unused) ?? explorer.x;
      explorer.filters.push({metric,min:null,max:null});
      updateExplorerFilterList();
      refreshExplorer();
      byId('explorer-filter-list').lastElementChild.querySelector('select').focus({preventScroll:true});
    }
    if (button.id==='explorer-reset-columns') {
      explorer.columns=null;
      explorer.sort=null;
      explorer.direction=-1;
      byId('explorer-column-count').textContent=explorerFields().length;
      for (const input of byId('explorer-column-list').querySelectorAll('[data-explorer-column]')) {
        input.checked=explorerFields().includes(input.dataset.explorerColumn);
      }
      refreshExplorer();
    }
    if (button.id==='explorer-export') exportExplorer();
    if (button.id==='explorer-clear') {
      explorer.box=null;
      explorer.filters=[];
      explorer.query='';
      explorer.page=0;
      byId('explorer-query').value='';
      updateExplorerFilterList();
      if (indicatorSpecs[layer] && legendFiltered()) {
        legendBand=null;
        legendRange=null;
        updateLegend();
      }
      refreshExplorer();
    }
    if (button.id==='explorer-details' && explorer.focus!=null) {
      selectRegion(explorer.focus,true,sharedViewURL(),false,'返回数据探索');
    }
  });
  panelBody.addEventListener('pointerover',event=>{
    const row=event.target.closest('[data-explorer-id]');
    if (row) setExplorerHover(getRegion(row.dataset.explorerId)?.id ?? null);
  });
  panelBody.addEventListener('pointerout',event=>{
    const row=event.target.closest('[data-explorer-id]');
    if (row && !row.contains(event.relatedTarget)) setExplorerHover(null);
  });
}

function shareExplorerSettings(state) {
  for (const [key,[param]] of Object.entries(explorerTools)) {
    if (explorer[key]) state.set(param,'1');
  }
  for (const channel of ['size','color']) {
    if (explorer[channel]) state.set(channel,explorer[channel]);
  }
  if (explorer.columns) state.set('cols',explorer.columns.join(','));
  for (const {metric,min,max} of explorer.filters.filter(filterHasBounds)) state.append('f',[metric,min,max].join(','));
  if (explorer.sort) state.set('sort',explorer.sort);
  if (explorer.direction===1) state.set('asc','1');
  if (explorer.page) state.set('page',explorer.page);
}

function restoreExplorerSettings(state) {
  for (const [key,[param]] of Object.entries(explorerTools)) explorer[key]=state.get(param)==='1';
  const valid=key=>Object.hasOwn(indicatorSpecs,key);
  for (const channel of ['size','color']) {
    const key=state.get(channel);
    explorer[channel]=valid(key)?key:null;
  }
  explorer.columns=state.has('cols')?[...new Set(state.get('cols').split(',').filter(valid))]:null;
  explorer.filters=state.getAll('f').slice(0,Object.keys(indicatorSpecs).length).flatMap(raw=>{
    const values=raw.split(',');
    const [metric,lo,hi]=values;
    if (values.length!==3 || !valid(metric)) return [];
    const [min,max]=normalizedExplorerBounds(lo.trim()?Number(lo):null,hi.trim()?Number(hi):null);
    return filterHasBounds({min,max})?[{metric,min,max}]:[];
  });
  const sort=state.get('sort');
  explorer.sort=validExplorerSort(sort)?sort:null;
  explorer.direction=state.get('asc')==='1'?1:-1;
  const page=Number(state.get('page'));
  explorer.page=Number.isSafeInteger(page) && page>0?page:0;
  if (comparingActive() && byId('explorer-filter-list')) updateExplorerFilterList();
}
