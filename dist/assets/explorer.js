'use strict';

const explorer = {
  mode:'compare', x:'schooling', y:'manufacturing', size:null, color:null, columns:null,
  query:'', box:null, filters:[], page:0, sort:null, direction:-1,
  focus:null, hover:null, pairs:[], shown:[], matching:null, plot:null, drag:null
};
const explorerPageSize = 24;
const explorerColors = ['#94c4ef','#89c9c4','#bed394','#e1be7c','#ed9d80'];
const explorerActive = () => panelMode === 'explorer';
const comparingActive = () => explorerActive() && explorer.mode==='compare';
const explorerMetric = channel => indicatorSpecs[explorer[channel]];
const explorerFields = () => explorer.columns ?? [...new Set([explorer.x,explorer.y])];
const explorerSortField = () => explorer.sort ?? (explorerFields().includes(explorer.y) ? explorer.y : 'name');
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
  return `<details class="explorer-range explorer-column-picker"><summary>选择表格列 <span id="explorer-column-count">${selected.length}</span></summary>
    <div class="explorer-column-controls"><button type="button" class="utility-button" id="explorer-reset-columns">恢复横纵轴列</button>
      <div id="explorer-column-list" class="explorer-column-list">${explorerColumnOptions(selected)}</div>
    </div></details>`;
}

function explorerFilterMarkup({metric,min,max},index) {
  return `<div class="metric-filter-row" data-explorer-filter>
    <label class="metric-filter-key"><span>指标</span><select aria-label="条件 ${index+1} 指标" data-filter-metric>${explorerOptions(metric,null,true)}</select></label>
    <label><span>下限</span><input type="number" step="any" data-filter-min aria-label="条件 ${index+1} 下限" value="${min??''}"></label>
    <label><span>上限</span><input type="number" step="any" data-filter-max aria-label="条件 ${index+1} 上限" value="${max??''}"></label>
    <button type="button" class="utility-button" data-explorer-remove-filter="${index}" aria-label="删除条件 ${index+1}">删除</button>
    </div>`;
}

function renderExplorer() {
  prepareMetricPicker();
  panelBody.innerHTML = `<section class="explorer-panel" aria-label="数据探索">
    <div class="explorer-heading"><div><h2>数据探索</h2><p id="explorer-scope"></p></div>
      <button type="button" id="explorer-export" class="utility-button">下载 CSV</button></div>
    ${explorerModeNav()}<div class="study-actions">${studyButton("多年趋势与地区对照","data-study-open")} ${studyButton("复制分析说明","data-study-note")}</div>
    ${pickerControls()}
    <div class="explorer-axes">
      ${['x','y'].map(axis=>`<label><span>${axis==='x'?'横轴':'纵轴'}</span>
        <select id="explorer-${axis}" data-plot-channel="${axis}">${explorerOptions(explorer[axis],null,false,true)}</select></label>`).join('')}
    </div>
    <div class="study-actions">${axisYears("x")}${axisYears("y")}</div><div class="explorer-sources">${['x','y'].map(axis=>`<button type="button" data-metric-source="${explorer[axis]}">${axis==='x'?'横轴':'纵轴'} · ${indicatorYear(explorerMetric(axis),geography.level)}</button>`).join('')}</div>
    <details class="explorer-range explorer-encoding" ${explorer.size || explorer.color?'open':''}><summary>散点大小与颜色</summary>
      <div class="explorer-axes">${[['size','点大小'],['color','点颜色']].map(([channel,label])=>`
        <label><span>${label}</span><select id="explorer-${channel}" data-plot-channel="${channel}">${explorerOptions(explorer[channel],'统一'+label.slice(1))}</select></label>`).join('')}</div>
      </details>
    <div id="explorer-encoding-key" class="explorer-encoding-key" hidden></div>
    <div class="scatter-wrap">
      <canvas id="scatter" role="img" aria-label="地区指标散点图。拖动框选。可用下方数值区间筛选。"></canvas>
      <p id="scatter-tip" class="scatter-tip" hidden></p>
    </div>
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
  byId('explorer-query').addEventListener('input',event=>{
    explorer.query = event.target.value.trim();
    explorer.page = 0;
    refreshExplorer();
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
      ${domain?`<span>${value(domain.min)}${channel==='color'?'<i class="explorer-color-ramp" aria-hidden="true"></i>':' – '}${value(domain.max)}${channel==='color'?'<i class="explorer-color-missing" aria-hidden="true"></i>缺值':''}</span>`:'<span>暂无可编码数据</span>'}</div>`;
  }).join('');
}

function refreshExplorer() {
  const pool=geography.visible;
  const query=explorer.query.toLowerCase();
  const filters=explorer.filters.filter(filterHasBounds);
  const [xmin,xmax,ymin,ymax]=explorer.box??[null,null,null,null];
  const rows=pool.map(region=>({region,x:explorerDatum(region,explorer.x),y:explorerDatum(region,explorer.y)}));
  const canPlot=({x,y})=>Number.isFinite(x) && Number.isFinite(y);
  explorer.pairs=rows.filter(canPlot);
  const mapMetric=indicatorSpecs[layer];
  explorer.shown=rows.filter(({region,x,y})=>(!mapMetric || matchesLegend(region,mapMetric))
    && (!query || belongsTo(region,query))
    && explorerWithin(x,xmin,xmax) && explorerWithin(y,ymin,ymax)
    && filters.every(({metric,min,max})=>explorerWithin(explorerDatum(region,metric),min,max)));
  explorer.matching=explorer.box || query || filters.length || legendFiltered()?new Set(explorer.shown.map(row=>row.region.id)):null;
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
  byId('explorer-summary').textContent=`表格 ${explorer.shown.length} / ${pool.length} 个地区 · 可绘图 ${explorer.shown.filter(canPlot).length} 个${sameYear?'':' · 两轴口径或年份不同'}`;
  byId('explorer-filter-count').textContent=filters.length?String(filters.length):'';
  byId('explorer-clear').disabled=!explorer.box && !query && !explorer.filters.length;
  byId('explorer-export').disabled=!explorer.shown.length;
  updateExplorerEncoding();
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
      <th scope="row"><button type="button" data-explorer-region="${region.id}">${region.name}</button></th>
      ${fields.map(key=>`<td>${indicatorValue(explorerDatum(region,key),indicatorSpecs[key],true)}</td>`).join('')}
    </tr>`).join('')}</tbody></table></div>
    ${!rows.length?'<p class="no-stat">当前范围内没有符合条件的地区。</p>':''}
    <div class="rank-pages"><button type="button" data-explorer-page="-1"${explorer.page===0?' disabled':''}>上一页</button>
      <span>${explorer.page+1} / ${pages}</span><button type="button" data-explorer-page="1"${explorer.page===pages-1?' disabled':''}>下一页</button>
      <button type="button" id="explorer-details"${explorer.focus==null?' disabled':''}>查看档案</button></div>`;
  table.querySelector('.explorer-table-scroll').scrollLeft=scrollLeft;
}

function drawScatter() {
  const plot = explorer.plot;
  if (!comparingActive() || !plot?.canvas.isConnected) return;
  const cv = plot.canvas;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(devicePixelRatio,2);
  cv.width = Math.round(w*ratio);
  cv.height = Math.round(h*ratio);
  const ctx = cv.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  const pad = {l:w<360?55:67,r:14,t:15,b:34};
  const bounds = {x0:pad.l,x1:w-pad.r,y0:pad.t,y1:h-pad.b};
  if (bounds.x1<=bounds.x0 || bounds.y1<=bounds.y0) return;
  const domain = key => {
    const values = explorer.pairs.map(row=>row[key]);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    const delta = (max-min || Math.max(Math.abs(max)*.05,.1))*.05;
    return [min-delta,max+delta];
  };
  const [x0,x1] = domain('x');
  const [y0,y1] = domain('y');
  const mapX = value => bounds.x0 + (value-x0)*(bounds.x1-bounds.x0)/(x1-x0);
  const mapY = value => bounds.y1 - (value-y0)*(bounds.y1-bounds.y0)/(y1-y0);
  plot.valueAt = (x,y) => [x0+(x-bounds.x0)*(x1-x0)/(bounds.x1-bounds.x0),
    y0+(bounds.y1-y)*(y1-y0)/(bounds.y1-bounds.y0)];
  plot.bounds = bounds;
  ctx.lineWidth = 1;
  ctx.font = '11px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.strokeStyle = '#a7b49b32';
  ctx.fillStyle = '#b7c2b0';
  ctx.textBaseline = 'middle';
  const tick = new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:1});
  for (let i=0;i<=4;i++) {
    const xv=x0+(x1-x0)*i/4, yv=y0+(y1-y0)*i/4;
    const x=mapX(xv), y=mapY(yv);
    ctx.beginPath(); ctx.moveTo(x,bounds.y0); ctx.lineTo(x,bounds.y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bounds.x0,y); ctx.lineTo(bounds.x1,y); ctx.stroke();
    ctx.textAlign = i===0?'left':i===4?'right':'center';
    ctx.fillText(tick.format(xv),x,bounds.y1+13);
    ctx.textAlign = 'right';
    ctx.fillText(tick.format(yv),bounds.x0-5,y);
  }
  const scaled=(region,channel)=>{
    const key=explorer[channel], domain=plot.encodings[channel];
    if (!domain) return null;
    const value=explorerDatum(region,key);
    if (!Number.isFinite(value)) return null;
    return domain.min===domain.max ? .5 : (value-domain.min)/(domain.max-domain.min);
  };
  const baseRadius=explorer.pairs.length>1200?2.05:3;
  plot.points=explorer.pairs.map(item=>{
    const size=scaled(item.region,'size'), color=scaled(item.region,'color');
    return {item,x:mapX(item.x),y:mapY(item.y),radius:size===null?baseRadius:Math.sqrt(baseRadius**2+size*53),
      fill:color===null?(explorer.color?'#a4aaa5be':'#a6cab5be'):explorerColors[Math.min(4,Math.floor(color*5))]};
  }).sort((a,b)=>b.radius-a.radius);
  const paint=(point,raised)=>{
    const id=point.item.region.id;
    const matched=!explorer.matching || explorer.matching.has(id);
    ctx.fillStyle=raised?'#ffe39b':matched?point.fill:'#71837f45';
    ctx.beginPath();
    ctx.arc(point.x,point.y,raised?Math.max(5,point.radius):point.radius,0,Math.PI*2);
    ctx.fill();
    if (raised) { ctx.strokeStyle='#442e19';ctx.stroke(); }
  };
  for (const point of plot.points) paint(point,false);
  for (const id of new Set([explorer.focus,explorer.hover])) {
    if (id==null) continue;
    const point=plot.points.find(point=>point.item.region.id===id);
    if (point) paint(point,true);
  }
  const rect = explorer.drag ?
    [explorer.drag.start,explorer.drag.end] :
    explorer.box && [[explorer.box[0]==null?bounds.x0:mapX(explorer.box[0]),explorer.box[3]==null?bounds.y0:mapY(explorer.box[3])],
      [explorer.box[1]==null?bounds.x1:mapX(explorer.box[1]),explorer.box[2]==null?bounds.y1:mapY(explorer.box[2])]];
  if (rect) {
    ctx.save();
    ctx.beginPath();ctx.rect(bounds.x0,bounds.y0,bounds.x1-bounds.x0,bounds.y1-bounds.y0);ctx.clip();
    const [[a,b],[c,d]] = rect;
    ctx.fillStyle='#dcba7926';ctx.fillRect(a,b,c-a,d-b);
    ctx.strokeStyle='#ecd087';ctx.strokeRect(a,b,c-a,d-b);
    ctx.restore();
  }
  if (!plot.points.length) {
    ctx.textAlign = 'center';
    ctx.fillText('当前范围没有同时具备两项指标的地区',w/2,h/2);
  }
}

function scatterPoint(event,clamp = false) {
  const plot = explorer.plot;
  const rect = plot.canvas.getBoundingClientRect();
  const x=event.clientX-rect.left, y=event.clientY-rect.top;
  if (!clamp || !plot.bounds) return [x,y];
  return [Math.min(plot.bounds.x1,Math.max(plot.bounds.x0,x)),Math.min(plot.bounds.y1,Math.max(plot.bounds.y0,y))];
}
function nearbyScatter(point) {
  let chosen=null, score=64;
  for (const candidate of explorer.plot.points) {
    const diff=(candidate.x-point[0])**2+(candidate.y-point[1])**2;
    if (diff<=Math.max(64,candidate.radius**2) && (!chosen || diff<=score)) { chosen=candidate; score=diff; }
  }
  return chosen;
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
    })].join(' · ');
  }
}
function scatterUp(event) {
  if (!explorer.drag || explorer.drag.pointer!==event.pointerId) return;
  const {start,end} = explorer.drag;
  explorer.drag = null;
  const a = explorer.plot.valueAt(...start), b=explorer.plot.valueAt(...end);
  if (Math.hypot(start[0]-end[0],start[1]-end[1])<6) {
    const point=nearbyScatter(scatterPoint(event));
    if (point) chooseExplorerRegion(point.item.region.id,true);
    drawScatter();
    return;
  }
  explorer.box = [Math.min(a[0],b[0]),Math.max(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[1],b[1])]
    .map(value=>Number(value.toPrecision(8)));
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

function bindExplorer() {
  byId('open-explorer').addEventListener('click',toggleExplorer);
  panelBody.addEventListener('input',event=>{
    if (!event.target.matches('[data-metric-query]')) return;
    pickerQuery=event.target.value;
    for (const select of panelBody.querySelectorAll('#rank-metric,[data-plot-channel],[data-filter-metric]')) {
      const channel=select.dataset.plotChannel;
      const empty=channel==='size'?'统一大小':channel==='color'?'统一颜色':null;
      select.innerHTML=explorerOptions(select.value,empty,select.hasAttribute('data-filter-metric'),select.id==='rank-metric'||channel==='x'||channel==='y');
    }
    const list=byId('explorer-column-list');
    if (list) list.innerHTML=explorerColumnOptions(explorerFields());
    panelBody.querySelector('.metric-query-status').textContent=pickerStatus();
  });
  panelBody.addEventListener('change',event=>{
    if (!comparingActive()) return;
    const {explorerColumn:column}=event.target.dataset;
    const channel=event.target.dataset.plotChannel||event.target.dataset.axisYear;
    if (channel) {
      explorer[channel]=event.target.value||null;
      if (channel==='x' || channel==='y') {
        explorer.box=null;
        explorer.page=0;
        renderExplorer();
        byId(`explorer-${channel}`).focus({preventScroll:true});
      } else {
        updateExplorerEncoding();
        drawScatter();
      }
    }
    if (column) {
      const fields=new Set(explorerFields());
      if (event.target.checked) fields.add(column);
      else fields.delete(column);
      explorer.columns=[...fields];
      if (explorer.sort===column && !fields.has(column)) explorer.sort=null;
      byId('explorer-column-count').textContent=fields.size;
      refreshExplorer();
    }
    if (event.target.hasAttribute('data-filter-metric')) {
      const row=event.target.closest('[data-explorer-filter]');
      row.querySelector('[data-filter-min]').value='';
      row.querySelector('[data-filter-max]').value='';
    }
  });
  panelBody.addEventListener('click',event=>{
    if (!comparingActive()) return;
    const button=event.target.closest('button');
    if (!button) return;
    const {sortAxis,explorerPage,explorerRegion,explorerRemoveFilter}=button.dataset;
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
    if (explorerRemoveFilter!==undefined) {
      readExplorerFilterList();
      explorer.filters.splice(Number(explorerRemoveFilter),1);
      updateExplorerFilterList();
      refreshExplorer();
      byId('explorer-add-filter').focus({preventScroll:true});
    }
    if (button.id==='explorer-add-filter') {
      readExplorerFilterList();
      const used=new Set(explorer.filters.map(row=>row.metric));
      const metric=Object.keys(indicatorSpecs).find(key=>!used.has(key) && ![explorer.x,explorer.y].includes(key))??explorer.x;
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
      refreshExplorer();
    }
    if (button.id==='explorer-details' && explorer.focus!=null) {
      selectRegion(explorer.focus,true,sharedViewURL(),false,'返回数据探索');
    }
  });
  panelBody.addEventListener('pointerover',event=>{
    const row=event.target.closest('[data-explorer-id]');
    if (row) setExplorerHover(getRegion(row.dataset.explorerId).id);
  });
  panelBody.addEventListener('pointerout',event=>{
    const row=event.target.closest('[data-explorer-id]');
    if (row && !row.contains(event.relatedTarget)) setExplorerHover(null);
  });
}

function shareExplorerSettings(state) {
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
  explorer.sort=sort==='name' || explorerFields().includes(sort)?sort:null;
  explorer.direction=state.get('asc')==='1'?1:-1;
  const page=Number(state.get('page'));
  explorer.page=Number.isSafeInteger(page) && page>0?page:0;
}
