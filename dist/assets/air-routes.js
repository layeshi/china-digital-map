'use strict';

const airRouteState={data:null,loading:null,error:false,focus:null,metric:'passengers',year:2025,scope:'songshan',railRegion:null,railDirection:'out',railYear:2024,ferryPeriod:null,fitOnLoad:false};
const airRouteScopes={songshan:'松山历年','cross-strait-year':'两岸全年','cross-strait':'两岸 1 月','rail-freight':'铁路货运',
  ferry:'小三通航线','ferryCorridors':'小三通航区'};

function activateAirRoutes() {
  if (airRouteState.data) { syncAirRouteSelection(); return; }
  if (airRouteState.loading) return;
  airRouteState.error=false;
  airRouteState.loading=loadGzipData('offline-air-routes','assets/air-routes.bin?v=16')
    .then(data=>{
      airRouteState.data=data;
      syncAirRouteSelection();
    })
    .catch(()=>{ airRouteState.error=true; })
    .finally(()=>{
      airRouteState.loading=null;
      const fit=airRouteState.fitOnLoad;
      airRouteState.fitOnLoad=false;
      if (layer!=='airRoutes') return;
      if (fit&&airRouteDataset()?.periods) fitAirRoutes(airRouteRows());
      updateLegend();
      if (panelMode==='airRoutes') renderAirRoutesPanel();
      queueDraw();
    });
}

function syncAirRouteSelection() {
  if (!airRouteState.data) return;
  if (airRouteState.scope!=='songshan'&&!airRouteState.data.datasets?.[airRouteState.scope]) airRouteState.scope='songshan';
  const current=airRouteDataset();
  if (current.matrix&&(!current.years||!current.years.includes(airRouteState.railYear))) airRouteState.railYear=current.year;
  if (current.periods&&!Object.hasOwn(current.periods,airRouteState.ferryPeriod)) airRouteState.ferryPeriod=current.defaultPeriod;
  if (!airRouteMetric()) airRouteState.metric=current.matrix?'railFreight':'passengers';
  if (current.matrix&&!current.regionIds.includes(airRouteState.railRegion)) airRouteState.railRegion=current.defaultRegion;
  if (!airRouteRows().some(route=>route.id===airRouteState.focus)) airRouteState.focus=null;
}

function airRouteMetric() {
  return airRoutePeriod()?.columns?.find(column=>column.key===airRouteState.metric)??
    airRouteDataset()?.columns?.find(column=>column.key===airRouteState.metric);
}

function airRouteDataset() {
  const data=airRouteState.data;
  return airRouteState.scope==='songshan'?data:data?.datasets?.[airRouteState.scope]??data;
}

function airRoutePeriod() {
  const data=airRouteDataset();
  if (data?.periods) return data.periods[airRouteState.ferryPeriod]??data.periods[data.defaultPeriod];
  const year=data?.matrix?airRouteState.railYear:airRouteState.year;
  return data?.history?.[year]??data;
}

function airRoutePeriodLabel() {
  const current=airRoutePeriod();
  return current?.periodLabel??`${current?.year??airRouteState.year} 年`;
}

function airRouteRows() {
  const period=airRoutePeriod();
  if (!period?.matrix) return period?.routes??[];
  const selected=airRouteState.railRegion??period.defaultRegion;
  const index=period.regionIds.indexOf(selected);
  return period.regionIds.map((id,i)=>{
    const outbound=airRouteState.railDirection==='out';
    const [from,to]=outbound?[selected,id]:[id,selected];
    return {id:`${from}-${to}`,from,to,railFreight:outbound?period.matrix[index][i]:period.matrix[i][index]};
  });
}

function airRouteName(route) {
  if (route.name) return route.name;
  const {airports,matrix}=airRouteDataset();
  if (route.from===route.to) return `${airports[route.from].name} · 省内`;
  return airports[route.from].name+(matrix?' → ':'—')+airports[route.to].name;
}

function airRouteStandardValue(value,column=airRouteMetric()) {
  if (!column||value==null) return '原表空白';
  return column.unit==='%'?value.toFixed(column.decimals??1)+'%':fullServiceNumber.format(value)+' '+column.unit;
}

function airRouteValue(route,column=airRouteMetric()) {
  return route.valueLabels?.[column?.key]??airRouteStandardValue(route[column?.key],column);
}

function routeSegments(routes) {
  return routes.flatMap(route=>(route.members??[route]).map(({from,to})=>({route,from,to})));
}

function visibleRouteSegments() {
  const rail=Boolean(airRouteDataset().matrix);
  return routeSegments(airRouteRows().filter(route=>!rail||(route.from!==route.to&&route.railFreight>0)));
}

function airCurve(route) {
  const {airports}=airRouteDataset();
  const [x0,y0]=airports[route.from].point, [x1,y1]=airports[route.to].point;
  const dx=x1-x0,dy=y1-y0;
  return {x0,y0,x1,y1,cx:(x0+x1)/2-dy*.22,cy:(y0+y1)/2+dx*.22};
}

function airScreen(x,y) {
  return [view.x+x*view.scale,view.y+y*view.scale];
}

function drawAirRoutes() {
  if (layer!=='airRoutes'||!airRouteState.data) return;
  const {airports,matrix,maxValue,comparisonMax,periods,grouped}=airRouteDataset();
  const key=airRouteState.metric;
  const segments=visibleRouteSegments();
  const endpoints=new Set(segments.flatMap(({from,to})=>[from,to]));
  const origins=new Set(matrix?[airRouteState.railRegion]:segments.map(segment=>segment.from));
  const max=comparisonMax??maxValue??Math.max(1,...segments.map(({route})=>route[key]??0));
  const fixedWidth=airRoutePeriod().fixedWidth;
  const direction=matrix||key.startsWith('toIsland')||key.startsWith('outbound')?1:
    key.startsWith('fromIsland')||key.startsWith('inbound')?-1:0;
  segments.sort((a,b)=>Number(a.route.id===airRouteState.focus)-Number(b.route.id===airRouteState.focus));
  context.save();
  context.lineCap='round';
  for (const segment of segments) {
    const {route}=segment;
    const {x0,y0,x1,y1,cx,cy}=airCurve(segment);
    const [sx,sy]=airScreen(x0,y0),[dx,dy]=airScreen(x1,y1),[mx,my]=airScreen(cx,cy);
    const focus=route.id===airRouteState.focus;
    context.beginPath();
    context.moveTo(sx,sy);
    context.quadraticCurveTo(mx,my,dx,dy);
    context.strokeStyle=focus?'#ffe39e':'#8cd7e1b5';
    context.lineWidth=(focus?2.1:1)+(fixedWidth?1.1:3.7*Math.sqrt((route[key]??0)/max));
    if (periods&&!fixedWidth) context.setLineDash(route[key]==null?[4,5]:[]);
    context.stroke();
    context.setLineDash([]);
    if (direction && !grouped && (matrix||view.scale>=view.min*1.7) && route[key]>0 && Math.hypot(dx-sx,dy-sy)>16) {
      const x=.25*sx+.5*mx+.25*dx,y=.25*sy+.5*my+.25*dy;
      const a=Math.atan2((dy-sy)*direction,(dx-sx)*direction);
      context.beginPath();
      context.moveTo(x-7*Math.cos(a-.46),y-7*Math.sin(a-.46));
      context.lineTo(x,y);
      context.lineTo(x-7*Math.cos(a+.46),y-7*Math.sin(a+.46));
      context.lineWidth=2;
      context.stroke();
    }
  }
  const shown=[];
  for (const airport of Object.values(airports)) {
    if (periods&&!endpoints.has(airport.iata)) continue;
    const [x,y]=airScreen(...airport.point);
    const origin=origins.has(airport.iata);
    context.beginPath();
    context.arc(x,y,origin?6:4,0,Math.PI*2);
    context.fillStyle=origin?'#f1d694':'#d4edf0';
    context.fill();
    if (!origin && view.scale<view.min*2.5) continue;
    if (!origin && shown.some(([px,py])=>Math.abs(px-x)<42&&Math.abs(py-y)<17)) continue;
    shown.push([x,y]);
    context.font='600 10px "PingFang SC",sans-serif';
    context.textAlign='left';
    context.textBaseline='bottom';
    context.lineWidth=3;
    context.strokeStyle='#253539';
    const label=airport.name.replace('机场','').replace('（马公）','');
    context.strokeText(label,x+6,y-4);
    context.fillStyle='#f3e8c7';
    context.fillText(label,x+6,y-4);
  }
  context.restore();
}

function hitAirRoute(point) {
  if (layer!=='airRoutes'||!airRouteState.data) return null;
  let closest=9, hit=null;
  for (const segment of visibleRouteSegments()) {
    const {x0,y0,x1,y1,cx,cy}=airCurve(segment);
    for (let i=1;i<=36;i++) {
      const t=i/36, k=1-t;
      const [x,y]=airScreen(k*k*x0+2*k*t*cx+t*t*x1,k*k*y0+2*k*t*cy+t*t*y1);
      const distance=Math.hypot(point.x-x,point.y-y);
      if (distance<closest) { closest=distance; hit=segment.route; }
    }
  }
  return hit;
}

function fitAirRoutes(routes) {
  const coords=routeSegments(routes).flatMap(segment=>{
    const {x0,y0,x1,y1,cx,cy}=airCurve(segment);
    return [[x0,y0],[x1,y1],[cx,cy]];
  });
  if (!coords.length) return;
  const xs=coords.map(p=>p[0]), ys=coords.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const width=Math.max(24,right-left), height=Math.max(24,bottom-top);
  const heightShare=mobile.matches ? .45 : .68;
  centerAt((left+right)/2,(top+bottom)/2,Math.min(view.width*.65/width,view.height*heightShare/height,view.max),true);
}

function selectAirRoute(route,locate=false) {
  if (!route) return;
  airRouteState.focus=route.id;
  if (locate) fitAirRoutes([route]);
  showPanel('airRoutes');
  if (locate) panelBody.querySelector(`[data-air-route="${route.id}"]`)?.focus({preventScroll:true});
}

function railFreightPicker(data) {
  const region=airRouteState.railRegion;
  const index=data.regionIds.indexOf(region);
  const outbound=airRouteState.railDirection==='out';
  const regionTotal=(outbound?data.originTotals:data.destinationTotals)[index];
  return `<label class="observed-picker">方向<select id="rail-freight-direction">
    <option value="out"${outbound?' selected':''}>从选定地区发出</option><option value="in"${outbound?'':' selected'}>到达选定地区</option></select></label>
    <label class="observed-picker">省级地区<select id="rail-freight-region">${data.regionIds.map(id=>
      `<option value="${id}"${id===region?' selected':''}>${textHTML(airRouteDataset().airports[id].name)}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>${outbound?'该地区发送合计':'该地区到达合计'}<strong>${airRouteStandardValue(regionTotal)}</strong></span>
    <span>原表全国合计<strong>${airRouteStandardValue(data.total)}</strong></span></div>`;
}

function downloadRailFreight(data) {
  const names=data.regionNames;
  const rows=[['发送地区／到达地区（万吨）','合计',...names],['合计',data.total,...data.destinationTotals],
    ...data.matrix.map((row,index)=>[names[index],data.originTotals[index],...row])];
  downloadFile(new Blob(['\uFEFF'+rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),`华夏图志-${data.year}年国家铁路分省货物流向.csv`);
}

function airRouteSeries(data,route) {
  if (!data?.years?.length) return [];
  const key=airRouteState.metric;
  return data.years.map(year=>{
    const historical=data.history?.[year]??data;
    if (data.matrix) {
      const ids=historical.regionIds;
      const index=ids.indexOf(airRouteState.railRegion);
      const totals=airRouteState.railDirection==='out'?historical.originTotals:historical.destinationTotals;
      const value=route?historical.matrix[ids.indexOf(route.from)][ids.indexOf(route.to)]:totals[index];
      return {year,value};
    }
    const values=route?historical.routes.find(entry=>entry.id===route.id):historical.totals;
    return {year,value:values?.[key]};
  });
}

function airRouteSourceLinks(sources=[]) {
  if (!sources.length) return '';
  return `<p class="profile-caption">${sources.map(source=>
    `<a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">${textHTML(source.title)}</a>`).join(' · ')}</p>`;
}

function renderAirRoutesPanel() {
  const data=airRouteDataset();
  const period=airRoutePeriod();
  const column=airRouteMetric();
  const routes=airRouteRows().slice();
  if (!period?.fixedWidth) routes.sort((a,b)=>(b[airRouteState.metric]??-1)-(a[airRouteState.metric]??-1));
  const route=routes.find(entry=>entry.id===airRouteState.focus);
  const rail=Boolean(data?.matrix);
  const ferry=Boolean(data?.periods);
  const source=period?.source;
  const columns=period?.columns??data?.columns??[];
  const series=airRouteSeries(data,route);
  const rollup=period?.totals?.[airRouteState.metric];
  const recordLabel=ferry?(data.grouped?'航区':'航线'):'航段';
  const historicalTitle=rail?(route?'所选起讫对历年货运量':'所选省区历年合计'):
    (route?'该航段历年':'样本历年')+(column?.name??'');
  const sources=ferry?[...(period.sources??[]),...(data.sources??[])]:[];
  if (!rail&&!ferry&&source) {
    sources.push({url:source.url,title:airRoutePeriodLabel()+'统计原表'});
    if (data.source.licenseUrl) sources.push({url:data.source.licenseUrl,title:'开放说明'});
    if (data.source.coordinateUrl) sources.push({url:data.source.coordinateUrl,title:'机场坐标'});
  }
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>${textHTML(data?.title??'客货流向实绩')}</h2><p>${textHTML(airRoutePeriodLabel())} · ${textHTML(period?.periodNote??data?.periodNote??'实际运输记录')}</p></div></div>
    ${!data?(airRouteState.error?
      '<p>流向资料暂不可用。</p><button type="button" id="air-routes-retry" class="utility-button">重试</button>':
      '<p role="status">正在载入流向资料。</p>'):`
      <nav class="analysis-switch" aria-label="流向统计范围">${Object.entries(airRouteScopes).filter(([key])=>key==='songshan'||airRouteState.data.datasets?.[key]).map(([key,label])=>
        `<button type="button" data-air-scope="${key}" aria-pressed="${airRouteState.scope===key}">${label}</button>`).join('')}</nav>
      ${data.years?.length>1?`<label class="observed-picker">统计年份<select id="air-route-year">${[...data.years].reverse().map(year=>
        `<option value="${year}"${year===period.year?' selected':''}>${year} 年</option>`).join('')}</select></label>`:''}
      ${ferry?`<label class="observed-picker">统计期间<select id="air-route-period">${Object.entries(data.periods).map(([id,entry])=>
        `<option value="${id}"${period===entry?' selected':''}>${textHTML(entry.optionLabel??entry.periodLabel)}</option>`).join('')}</select></label>`:''}
      ${rail?railFreightPicker(period):`<label class="observed-picker">${recordLabel}指标<select id="air-route-metric">${columns.map(entry=>
        `<option value="${entry.key}"${entry.key===airRouteState.metric?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</select></label>
      <div class="observed-totals"><span>${ferry?(data.grouped?'收录航区':'收录航线'):'公布航段'}<strong>${routes.length} ${data.grouped?'个':'条'}</strong></span>
      ${Number.isFinite(rollup)?`<span>${ferry?'列报合计':'样本合计'}<strong>${airRouteStandardValue(rollup)}</strong></span>`:''}</div>
      <button type="button" id="air-route-fit" class="utility-button">查看全部${recordLabel}</button>`}
      ${rail?'<button type="button" id="rail-freight-download" class="utility-button">下载全国流向表（CSV）</button>':''}
      ${rail?`<p class="profile-caption"><a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">国家统计局 · 统计原表</a> · 地图连接省级代表点，列表含省内和原表空白。</p>`:''}
      ${(period.notes??data.notes??[]).map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}
      ${route?`<section class="service-details-section"><h3>${textHTML(airRouteName(route))}</h3><dl class="detail-lines">${columns.map(entry=>
       `<div><dt>${textHTML(entry.name)}</dt><dd>${textHTML(airRouteValue(route,entry))}</dd></div>`).join('')}</dl>
       ${route.note?`<p class="profile-caption">${textHTML(route.note)}</p>`:''}${airRouteSourceLinks(route.sources)}</section>`:''}
      ${rail&&series.length>1?renderAnnualSeries(historicalTitle,series,period.year,airRouteStandardValue):''}
      <ul class="topic-results">${routes.map(entry=>`<li><button type="button" data-air-route="${entry.id}" aria-pressed="${entry.id===route?.id}">
       <span><strong>${textHTML(airRouteName(entry))}</strong></span><b>${textHTML(airRouteValue(entry))}</b></button></li>`).join('')}</ul>
      ${!rail&&series.some(entry=>Number.isFinite(entry.value))?renderAnnualSeries(historicalTitle,series,period.year,airRouteStandardValue):''}
      ${airRouteSourceLinks(sources)}`}</section>`;
}

function changeAirRouteScope(scope) {
  airRouteState.scope=scope;
  airRouteState.focus=null;
  syncAirRouteSelection();
}

function withinAirRoutes(scope) {
  if (geography.level!=='province'||geography.parent) resetNational();
  if (scope&&scope!==airRouteState.scope) changeAirRouteScope(scope);
  if (scope==='ferry'||scope==='ferryCorridors') {
    if (airRouteState.data) fitAirRoutes(airRouteRows());
    else airRouteState.fitOnLoad=true;
  }
  setLayer('airRoutes');
  showPanel('airRoutes');
}

function bindAirRoutes() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#air-routes-show-panel')) showPanel('airRoutes');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='air-route-year' && airRouteDataset()?.years?.includes(Number(value))) {
      if (airRouteDataset().matrix) airRouteState.railYear=Number(value);
      else airRouteState.year=Number(value);
      syncAirRouteSelection();
    } else if (id==='air-route-period'&&Object.hasOwn(airRouteDataset()?.periods??{},value)) {
      airRouteState.ferryPeriod=value;
      syncAirRouteSelection();
      fitAirRoutes(airRouteRows());
    } else if (id==='air-route-metric' && (airRoutePeriod()?.columns??airRouteDataset()?.columns??[]).some(column=>column.key===value)) {
      airRouteState.metric=value;
    } else if (id==='rail-freight-direction' && ['in','out'].includes(value)) {
      airRouteState.railDirection=value;
      airRouteState.focus=null;
    } else if (id==='rail-freight-region' && airRouteDataset()?.regionIds?.includes(value)) {
      airRouteState.railRegion=value;
      airRouteState.focus=null;
    } else return;
    renderAirRoutesPanel();
    byId(id).focus({preventScroll:true});
    updateLegend();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button||panelMode!=='airRoutes') return;
    if (button.dataset.airScope && Object.hasOwn(airRouteScopes,button.dataset.airScope)) {
      changeAirRouteScope(button.dataset.airScope);
      if (airRouteDataset()?.periods) fitAirRoutes(airRouteRows());
      renderAirRoutesPanel();
      panelBody.querySelector(`[data-air-scope="${airRouteState.scope}"]`)?.focus({preventScroll:true});
      updateLegend();
      queueDraw();
      return;
    }
    if (button.dataset.airRoute) selectAirRoute(airRouteRows().find(row=>row.id===button.dataset.airRoute),true);
    if (button.id==='air-route-fit') fitAirRoutes(airRouteRows());
    if (button.id==='rail-freight-download') downloadRailFreight(airRoutePeriod());
    if (button.id==='air-routes-retry') {
      activateAirRoutes();
      renderAirRoutesPanel();
    }
  });
}
