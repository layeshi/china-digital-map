'use strict';

const explorer = {
  mode:'compare', x:'schooling', y:'manufacturing', query:'', box:null, page:0, sort:'y', direction:-1,
  focus:null, hover:null, pairs:[], shown:[], matching:null, plot:null, drag:null
};
const explorerPageSize = 24;
const explorerActive = () => panelMode === 'explorer';
const comparingActive = () => explorerActive() && explorer.mode==='compare';
const explorerMetric = axis => indicatorSpecs[explorer[axis]];
const geographyName = () => geography.parent?.name ?? '全国';
const belongsTo = (region,query) => [region.name, region.id, ...namedAncestors(region).map(item=>item.name)]
  .some(value=>String(value).toLowerCase().includes(query));

function renderExplorer() {
  const options = axis => Object.entries(indicatorGroups).map(([group,meta]) =>
    `<optgroup label="${meta.name}">${Object.entries(indicatorSpecs).filter(([,spec])=>spec.group===group)
      .map(([key,spec])=>`<option value="${key}"${key===explorer[axis]?' selected':''}>${spec.name}</option>`).join('')}</optgroup>`).join('');
  panelBody.innerHTML = `<section class="explorer-panel" aria-label="数据探索器">
    <div class="explorer-heading"><div><h2>数据探索器</h2><p id="explorer-scope"></p></div>
      <button type="button" id="explorer-export" class="utility-button">下载 CSV</button></div>
    ${explorerModeNav()}
    <div class="explorer-axes">
      ${['x','y'].map(axis=>`<label><span>${axis==='x'?'横轴':'纵轴'}</span><select id="explorer-${axis}">${options(axis)}</select></label>`).join('')}
    </div>
    <div class="explorer-sources">${['x','y'].map(axis=>`<button type="button" data-metric-source="${explorer[axis]}">${axis==='x'?'横轴':'纵轴'} · ${indicatorYear(explorerMetric(axis),geography.level)}</button>`).join('')}</div>
    <div class="scatter-wrap">
      <canvas id="scatter" role="img" aria-label="地区指标散点图。拖动框选。可用下方数值区间筛选。"></canvas>
      <p id="scatter-tip" class="scatter-tip" hidden></p>
    </div>
    <p class="explorer-hint">拖动框选并在地图高亮。点击散点或表行可定位。</p>
    <div class="explorer-filters">
      <label class="explorer-search"><span>筛选地区</span><input id="explorer-query" placeholder="名称或代码" maxlength="36"></label>
      <details class="explorer-range" ${explorer.box?'open':''}>
        <summary>数值区间</summary>
        <form id="explorer-range-form">
          ${['x','y'].map(axis=>`<fieldset><legend>${explorerMetric(axis).name}${explorerMetric(axis).unit?'（'+explorerMetric(axis).unit+'）':''}</legend>
            <input type="number" id="explorer-${axis}-min" step="any" aria-label="${axis==='x'?'横轴':'纵轴'}下限">
            <span>至</span><input type="number" id="explorer-${axis}-max" step="any" aria-label="${axis==='x'?'横轴':'纵轴'}上限"></fieldset>`).join('')}
          <button class="utility-button" type="submit">应用区间</button>
        </form>
      </details>
      <button id="explorer-clear" type="button" class="utility-button">清除筛选</button>
    </div>
    <div id="explorer-summary" class="explorer-summary" role="status"></div>
    <div class="explorer-table" id="explorer-table"></div>
  </section>`;
  byId('explorer-query').value = explorer.query;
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
    byId('scatter-tip').hidden = true;
  });
  byId('explorer-query').addEventListener('input',event=>{
    explorer.query = event.target.value.trim();
    explorer.page = 0;
    refreshExplorer();
  });
  byId('explorer-range-form').addEventListener('submit',event=>{
    event.preventDefault();
    const bounds = ['x','y'].flatMap(axis=>['min','max'].map(side=>{
      const field = byId(`explorer-${axis}-${side}`);
      return field.value === '' ? null : field.valueAsNumber;
    }));
    if (bounds.some(value=>value!==null && !Number.isFinite(value))) return;
    for (const i of [0,2]) {
      if (bounds[i]!==null && bounds[i+1]!==null && bounds[i]>bounds[i+1]) {
        [bounds[i],bounds[i+1]] = [bounds[i+1],bounds[i]];
      }
    }
    explorer.box = bounds.some(v=>v!==null) ? bounds : null;
    explorer.page = 0;
    refreshExplorer();
  });
  refreshExplorer();
}

function refreshExplorer() {
  const xField = explorerMetric('x').property;
  const yField = explorerMetric('y').property;
  const pool = geography.visible;
  const query = explorer.query.toLowerCase();
  explorer.pairs = pool.flatMap(region => {
    const x = region.metrics[xField];
    const y = region.metrics[yField];
    return Number.isFinite(x) && Number.isFinite(y) ? [{region,x,y}] : [];
  });
  const [xmin,xmax,ymin,ymax] = explorer.box ?? [];
  const within = ({x,y}) => (xmin==null || x>=xmin) && (xmax==null || x<=xmax)
    && (ymin==null || y>=ymin) && (ymax==null || y<=ymax);
  explorer.shown = explorer.pairs.filter(item => (!query || belongsTo(item.region,query)) && within(item));
  explorer.matching = explorer.box || query ? new Set(explorer.shown.map(row=>row.region.id)) : null;
  if (!explorer.pairs.some(item=>item.region.id===explorer.focus)) explorer.focus = null;
  explorer.shown.sort((a,b)=>{
    const diff = explorer.sort==='name' ? a.region.name.localeCompare(b.region.name,'zh-CN') : a[explorer.sort]-b[explorer.sort];
    return explorer.direction*diff;
  });
  ['x','y'].forEach((axis,j)=>['min','max'].forEach((side,i)=>{
    const value = explorer.box?.[j*2+i];
    byId(`explorer-${axis}-${side}`).value = value ?? '';
  }));
  byId('explorer-scope').textContent = `${geographyName()} · ${levelLabels[geography.level]}`;
  const sameYear = indicatorYear(explorerMetric('x'),geography.level) === indicatorYear(explorerMetric('y'),geography.level);
  byId('explorer-summary').textContent = `符合筛选 ${explorer.shown.length} 个 · 两项均有数据 ${explorer.pairs.length} / ${pool.length} 个${sameYear?'':' · 两轴口径或年份不同'}`;
  byId('explorer-clear').disabled = !explorer.matching;
  byId('explorer-export').disabled = !explorer.shown.length;
  drawScatter();
  renderExplorerTable();
  queueDraw();
}

function renderExplorerTable() {
  const pages = Math.max(1,Math.ceil(explorer.shown.length/explorerPageSize));
  explorer.page = Math.max(0,Math.min(pages-1,explorer.page));
  const rows = explorer.shown.slice(explorer.page*explorerPageSize,(explorer.page+1)*explorerPageSize);
  const table = byId('explorer-table');
  const headers = [['name','地区'],['x',explorerMetric('x').name],['y',explorerMetric('y').name]];
  table.innerHTML = `<table><thead><tr>${headers.map(([key,name])=>`<th scope="col"${explorer.sort===key?` aria-sort="${explorer.direction===1?'ascending':'descending'}"`:''}><button type="button" data-sort-axis="${key}">${name}</button></th>`).join('')}</tr></thead>
    <tbody>${rows.map(({region,x,y})=>`<tr data-explorer-id="${region.id}"${region.id===explorer.focus?' class="active"':''}>
      <th scope="row"><button type="button" data-explorer-region="${region.id}">${region.name}</button></th>
      <td>${indicatorValue(x,explorerMetric('x'),true)}</td><td>${indicatorValue(y,explorerMetric('y'),true)}</td>
    </tr>`).join('')}</tbody></table>
    ${!rows.length?'<p class="no-stat">当前范围内没有符合条件的地区。</p>':''}
    <div class="rank-pages"><button type="button" data-explorer-page="-1"${explorer.page===0?' disabled':''}>上一页</button>
      <span>${explorer.page+1} / ${pages}</span><button type="button" data-explorer-page="1"${explorer.page===pages-1?' disabled':''}>下一页</button>
      <button type="button" id="explorer-details"${explorer.focus==null?' disabled':''}>查看档案</button></div>`;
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
  plot.points = explorer.pairs.map(item=>({item,x:mapX(item.x),y:mapY(item.y)}));
  for (const point of plot.points) {
    const id = point.item.region.id;
    const raised = explorer.focus===id || explorer.hover===id;
    ctx.fillStyle = raised ? '#ffe39b' : !explorer.matching || explorer.matching.has(id) ? '#a6cab5be' : '#71837f45';
    ctx.beginPath();
    ctx.arc(point.x,point.y,raised?5:explorer.pairs.length>1200?2.05:3,0,Math.PI*2);
    ctx.fill();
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
    if (diff<=score) { chosen=candidate; score=diff; }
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
  if (point) tip.textContent = `${point.item.region.name} · ${indicatorValue(point.item.x,explorerMetric('x'),true)} / ${indicatorValue(point.item.y,explorerMetric('y'),true)}`;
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
  table.querySelector('tr.hot')?.classList.remove('hot');
  if (id!=null) table.querySelector(`[data-explorer-id="${id}"]`)?.classList.add('hot');
  drawScatter();
  queueDraw();
}
function chooseExplorerRegion(id,locate = false) {
  const region=getRegion(id);
  if (!region || !explorer.pairs.some(item=>item.region.id===region.id)) return;
  explorer.focus=region.id;
  const i=explorer.shown.findIndex(item=>item.region.id===region.id);
  if (i>=0) explorer.page=Math.floor(i/explorerPageSize);
  if (locate) fitRegion(region,.65,true);
  renderExplorerTable();
  drawScatter();
  queueDraw();
}

function drawExplorerOnMap() {
  if (!comparingActive()) return;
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
  const spec = axis => explorerMetric(axis);
  const axisLabel = axis => `${spec(axis).name}${spec(axis).unit?'（'+spec(axis).unit+'）':''}`;
  const rows = [['区划代码','地区','上级区划','层级',axisLabel('x'),'横轴年份或口径',axisLabel('y'),'纵轴年份或口径'],
    ...explorer.shown.map(({region,x,y})=>[region.id,region.name,namedAncestors(region).map(p=>p.name).join(' / '),
      levelLabels[region.level],x,indicatorYear(spec('x'),region.level),y,indicatorYear(spec('y'),region.level)])];
  const csv = '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`华夏图志-${geographyName()}-${levelLabels[geography.level]}-探索.csv`);
}

function bindExplorer() {
  byId('open-explorer').addEventListener('click',()=>{ if (atlas) showPanel('explorer'); });
  panelBody.addEventListener('change',event=>{
    const axis = {'explorer-x':'x','explorer-y':'y'}[event.target.id];
    if (!axis || !indicatorSpecs[event.target.value]) return;
    explorer[axis] = event.target.value;
    explorer.box=null;
    explorer.page=0;
    renderExplorer();
    byId(`explorer-${axis}`).focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    if (!comparingActive()) return;
    const button=event.target.closest('button');
    if (!button) return;
    const {sortAxis,explorerPage,explorerRegion}=button.dataset;
    if (sortAxis) {
      explorer.direction=explorer.sort===sortAxis?-explorer.direction:sortAxis==='name'?1:-1;
      explorer.sort=sortAxis;
      explorer.page=0;
      refreshExplorer();
      byId('explorer-table').querySelector(`[data-sort-axis="${sortAxis}"]`).focus({preventScroll:true});
    }
    if (explorerPage) { explorer.page += Number(explorerPage); renderExplorerTable(); }
    if (explorerRegion) chooseExplorerRegion(explorerRegion,true);
    if (button.id==='explorer-export') exportExplorer();
    if (button.id==='explorer-clear') {
      explorer.box=null;
      explorer.query='';
      explorer.page=0;
      byId('explorer-query').value='';
      refreshExplorer();
    }
    if (button.id==='explorer-details' && explorer.focus!=null) selectRegion(explorer.focus,true);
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
