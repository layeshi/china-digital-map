'use strict';

const airRouteState={data:null,loading:null,error:false,focus:null,metric:'passengers'};
const airRouteColumns=['passengers','flights','seats','loadFactorPct','marketSharePct'];

function activateAirRoutes() {
  if (airRouteState.data||airRouteState.loading) return;
  airRouteState.error=false;
  airRouteState.loading=loadGzipData('offline-air-routes','assets/air-routes.bin?v=13')
    .then(data=>{ airRouteState.data=data; })
    .catch(()=>{ airRouteState.error=true; })
    .finally(()=>{
      airRouteState.loading=null;
      if (layer!=='airRoutes') return;
      updateLegend();
      if (panelMode==='airRoutes') renderAirRoutesPanel();
      queueDraw();
    });
}

function airRouteMetric() {
  return airRouteState.data?.columns.find(column=>column.key===airRouteState.metric);
}

function airRouteName(route) {
  const {airports}=airRouteState.data;
  return airports[route.from].name+'—'+airports[route.to].name;
}

function airRouteStandardValue(value,column=airRouteMetric()) {
  if (!column||value==null) return '原表空白';
  return column.unit==='%'?value.toFixed(1)+'%':fullServiceNumber.format(value)+' '+column.unit;
}

function airCurve(route) {
  const {airports}=airRouteState.data;
  const [x0,y0]=airports[route.from].point, [x1,y1]=airports[route.to].point;
  const dx=x1-x0,dy=y1-y0;
  return {x0,y0,x1,y1,cx:(x0+x1)/2-dy*.22,cy:(y0+y1)/2+dx*.22};
}

function airScreen(x,y) {
  return [view.x+x*view.scale,view.y+y*view.scale];
}

function drawAirRoutes() {
  if (layer!=='airRoutes'||!airRouteState.data) return;
  const {routes,airports}=airRouteState.data;
  const key=airRouteState.metric, max=Math.max(1,...routes.map(route=>route[key]??0));
  const ordered=[...routes].sort((a,b)=>Number(a.id===airRouteState.focus)-Number(b.id===airRouteState.focus));
  context.save();
  context.lineCap='round';
  for (const route of ordered) {
    const {x0,y0,x1,y1,cx,cy}=airCurve(route);
    const [sx,sy]=airScreen(x0,y0),[dx,dy]=airScreen(x1,y1),[mx,my]=airScreen(cx,cy);
    const focus=route.id===airRouteState.focus;
    context.beginPath();
    context.moveTo(sx,sy);
    context.quadraticCurveTo(mx,my,dx,dy);
    context.strokeStyle=focus?'#ffe39e':'#8cd7e1b5';
    context.lineWidth=(focus?2.1:1)+3.7*Math.sqrt((route[key]??0)/max);
    context.stroke();
  }
  const shown=[];
  for (const airport of Object.values(airports)) {
    const [x,y]=airScreen(...airport.point);
    const origin=airport.iata==='TSA';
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
  for (const route of airRouteState.data.routes) {
    const {x0,y0,x1,y1,cx,cy}=airCurve(route);
    for (let i=1;i<=36;i++) {
      const t=i/36, k=1-t;
      const [x,y]=airScreen(k*k*x0+2*k*t*cx+t*t*x1,k*k*y0+2*k*t*cy+t*t*y1);
      const distance=Math.hypot(point.x-x,point.y-y);
      if (distance<closest) { closest=distance; hit=route; }
    }
  }
  return hit;
}

function fitAirRoutes(routes) {
  const coords=routes.flatMap(route=>{
    const {x0,y0,x1,y1,cx,cy}=airCurve(route);
    return [[x0,y0],[x1,y1],[cx,cy]];
  });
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

function renderAirRoutesPanel() {
  const data=airRouteState.data;
  const column=airRouteMetric();
  const route=data?.routes.find(entry=>entry.id===airRouteState.focus);
  const routes=data?[...data.routes].sort((a,b)=>(b[airRouteState.metric]??-1)-(a[airRouteState.metric]??-1)):[];
  const source=data?.source;
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>松山机场航段实绩</h2><p>2025 年 · 全年双向合计</p></div></div>
    ${!data?(airRouteState.error?
      '<p>航段资料暂不可用。</p><button type="button" id="air-routes-retry" class="utility-button">重试</button>':
      '<p role="status">正在载入航段资料。</p>'):`
      <label class="observed-picker">航段指标<select id="air-route-metric">${data.columns.map(entry=>
        `<option value="${entry.key}"${entry.key===airRouteState.metric?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</select></label>
      <div class="observed-totals"><span>公布航段<strong>${routes.length} 条</strong></span>
      ${Number.isFinite(data.totals[airRouteState.metric])?`<span>样本合计<strong>${airRouteStandardValue(data.totals[airRouteState.metric])}</strong></span>`:''}</div>
      <button type="button" id="air-route-fit" class="utility-button">查看全部航段</button>
      <ul class="topic-results">${routes.map(entry=>`<li><button type="button" data-air-route="${entry.id}" aria-pressed="${entry.id===route?.id}">
       <span><strong>${textHTML(airRouteName(entry))}</strong></span><b>${airRouteStandardValue(entry[airRouteState.metric])}</b></button></li>`).join('')}</ul>
      ${route?`<section class="service-details-section"><h3>${textHTML(airRouteName(route))}</h3><dl class="detail-lines">${data.columns.map(entry=>
       `<div><dt>${textHTML(entry.name)}</dt><dd>${airRouteStandardValue(route[entry.key],entry)}</dd></div>`).join('')}</dl></section>`:''}
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}
      <p class="profile-caption"><a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">统计原表</a> · <a href="${textHTML(source.licenseUrl)}" target="_blank" rel="noopener noreferrer">开放说明</a> · <a href="${textHTML(source.coordinateUrl)}" target="_blank" rel="noopener noreferrer">机场坐标</a></p>`}</section>`;
}

function withinAirRoutes() {
  if (geography.level!=='province'||geography.parent) resetNational();
  setLayer('airRoutes');
  showPanel('airRoutes');
}

function bindAirRoutes() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#air-routes-show-panel')) showPanel('airRoutes');
  });
  panelBody.addEventListener('change',event=>{
    if (event.target.id!=='air-route-metric'||!airRouteColumns.includes(event.target.value)) return;
    airRouteState.metric=event.target.value;
    renderAirRoutesPanel();
    byId('air-route-metric').focus({preventScroll:true});
    updateLegend();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button||panelMode!=='airRoutes') return;
    if (button.dataset.airRoute) selectAirRoute(airRouteState.data?.routes.find(row=>row.id===button.dataset.airRoute),true);
    if (button.id==='air-route-fit') fitAirRoutes(airRouteState.data.routes);
    if (button.id==='air-routes-retry') {
      activateAirRoutes();
      renderAirRoutesPanel();
    }
  });
}
