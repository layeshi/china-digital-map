'use strict';

const airRouteState={data:null,loading:null,error:false,focus:null,metric:'passengers',year:2025,scope:'songshan',railRegion:null,railPartner:null,railDirection:'out',railYear:2024,periodKey:null,containerPort:null,fitOnLoad:false};
const airRouteScopes={songshan:'松山历年','cross-strait-year':'两岸全年','cross-strait':'两岸 1 月','rail-freight':'铁路货运',
  ferry:'小三通航线','ferryCorridors':'小三通航区',portTraffic:'分港吞吐',containerFlows:'实箱港对'};

const tradeRouteLimit=18;
let tradeRouteCache;

function activateAirRoutes() {
  if (airRouteState.data) { syncAirRouteSelection(); return; }
  if (airRouteState.loading) return;
  airRouteState.error=false;
  airRouteState.loading=loadGzipData('offline-air-routes','assets/air-routes.bin?v=38')
    .then(data=>{
      airRouteState.data=data;
      syncAirRouteSelection();
    })
    .catch(()=>{ airRouteState.error=true; })
    .finally(()=>{
      airRouteState.loading=null;
      const fit=airRouteState.fitOnLoad;
      airRouteState.fitOnLoad=false;
      if (byId('objects-dialog').open) updateTradeRouteStatus();
      if (layer!=='airRoutes') {
        if (layer==='terrain' && strategyObjectVisible('trade')) queueDraw();
        return;
      }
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
  if (current.flowPorts&&!Object.hasOwn(current.flowPorts,airRouteState.containerPort)) airRouteState.containerPort=null;
  if (current.matrix&&(!current.years||!current.years.includes(airRouteState.railYear))) airRouteState.railYear=current.year;
  if (current.periods&&!Object.hasOwn(current.periods,airRouteState.periodKey)) airRouteState.periodKey=current.defaultPeriod;
  if (!airRouteMetric()) airRouteState.metric=airRoutePeriod()?.defaultMetric??current.defaultMetric??(current.matrix?'railFreight':'passengers');
  if (current.matrix&&!current.regionIds.includes(airRouteState.railRegion)) airRouteState.railRegion=current.defaultRegion;
  if (current.matrix&&!current.regionIds.includes(airRouteState.railPartner)) airRouteState.railPartner=null;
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
  if (data?.periods) return data.periods[airRouteState.periodKey]??data.periods[data.defaultPeriod];
  const year=data?.matrix?airRouteState.railYear:airRouteState.year;
  return data?.history?.[year]??data;
}

function airRoutePeriodLabel() {
  const current=airRoutePeriod();
  return current?.periodLabel??`${current?.year??airRouteState.year} 年`;
}

function airRouteRows() {
  const period=airRoutePeriod();
  if (!period?.matrix) {
    const rows=period?.routes??[];
    const port=airRouteDataset()?.flowPorts&&airRouteState.containerPort;
    return port?rows.filter(row=>row.to===port):rows;
  }
  const selected=airRouteState.railRegion??period.defaultRegion;
  const index=period.regionIds.indexOf(selected);
  const partners=airRouteState.railPartner?[airRouteState.railPartner]:period.regionIds;
  return partners.map(id=>{
    const i=period.regionIds.indexOf(id);
    const outbound=airRouteState.railDirection==='out';
    const [from,to]=outbound?[selected,id]:[id,selected];
    return {id:`${from}-${to}`,from,to,railFreight:outbound?period.matrix[index][i]:period.matrix[i][index]};
  });
}

function airRouteName(route) {
  if (route.endpointNames&&airRouteDataset().flowPorts) {
    const [mainland,taiwan]=route.endpointNames;
    return airRouteState.metric.startsWith('fromIsland')?taiwan+' → '+mainland:mainland+' → '+taiwan;
  }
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
  const {airports}=airRouteDataset();
  return routes.filter(route=>route.hasLocation!==false).flatMap(route=>(route.members??[route]).flatMap(({from,to})=>
    airports[from]?.point&&airports[to]?.point?[{route,from,to}]:[]));
}

function visibleRouteSegments() {
  const {matrix,flowPorts}=airRouteDataset();
  const segments=routeSegments(airRouteRows().filter(route=>
    (!matrix||(route.from!==route.to&&route.railFreight>0))&&(!flowPorts||route[airRouteState.metric]>0)));
  if (!flowPorts||segments.length<=48) return segments;
  const key=airRouteState.metric;
  return segments.sort((a,b)=>Number(b.route.id===airRouteState.focus)-Number(a.route.id===airRouteState.focus)
    ||b.route[key]-a.route[key]).slice(0,48);
}

function airCurve(route) {
  const {airports}=airRouteDataset();
  return routeCurve(airports[route.from].point,airports[route.to].point);
}

function routeCurve([x0,y0],[x1,y1],bend=.22) {
  const dx=x1-x0,dy=y1-y0;
  return {x0,y0,x1,y1,cx:(x0+x1)/2-dy*bend,cy:(y0+y1)/2+dx*bend};
}

function airScreen(x,y) {
  return [view.x+x*view.scale,view.y+y*view.scale];
}

function tradeRoutes() {
  const data=airRouteState.data?.datasets?.['rail-freight'];
  if (!data) return [];
  if (tradeRouteCache) return tradeRouteCache;
  const {regionIds,matrix,airports}=data;
  const routes=[];
  for (const [i,from] of regionIds.entries()) {
    for (const [j,to] of regionIds.entries()) {
      const value=matrix[i][j];
      if (i===j || !(value>0) || !airports[from]?.point || !airports[to]?.point) continue;
      routes.push({from:airports[from],to:airports[to],value,year:data.year});
    }
  }
  tradeRouteCache=routes.sort((a,b)=>b.value-a.value).slice(0,tradeRouteLimit).map(route=>{
    const {x0,y0,x1,y1,cx,cy}=routeCurve(route.from.point,route.to.point,.23);
    const points=Array.from({length:25},(_,i)=>{
      const t=i/24,k=1-t;
      return [k*k*x0+2*k*t*cx+t*t*x1,k*k*y0+2*k*t*cy+t*t*y1];
    });
    const bounds=[Math.min(x0,cx,x1),Math.min(y0,cy,y1),Math.max(x0,cx,x1),Math.max(y0,cy,y1)];
    return {...route,x0,y0,x1,y1,cx,cy,points,bounds};
  });
  return tradeRouteCache;
}

function drawTradeRoutes() {
  if (layer!=='terrain' || !strategyObjectVisible('trade')) return;
  if (!airRouteState.data && !airRouteState.error) activateAirRoutes();
  const routes=tradeRoutes();
  if (!routes.length) return;
  const max=routes[0].value;
  context.save();
  context.lineCap='round';
  for (let i=routes.length-1;i>=0;i--) {
    const route=routes[i];
    const [l,t,r,b]=route.bounds;
    const [left,top]=airScreen(l,t),[right,bottom]=airScreen(r,b);
    if (right<-6 || view.width+6<left || bottom<-6 || view.height+6<top) continue;
    const [x0,y0]=airScreen(route.x0,route.y0),[x1,y1]=airScreen(route.x1,route.y1);
    const [cx,cy]=airScreen(route.cx,route.cy);
    const width=1.05+1.85*Math.sqrt(route.value/max);
    const teal=i>=7;
    context.beginPath();
    context.moveTo(x0,y0);
    context.quadraticCurveTo(cx,cy,x1,y1);
    context.setLineDash([6,4]);
    context.strokeStyle='#223234b3';
    context.lineWidth=width+1.9;
    context.stroke();
    context.strokeStyle=teal?'#a6e4d2ed':'#ffda82f0';
    context.lineWidth=width;
    context.stroke();
    context.setLineDash([]);
    if (Math.hypot(x1-x0,y1-y0)<14) continue;
    const [x,y]=airScreen(...route.points[12]);
    context.save();
    context.translate(x,y);
    context.rotate(Math.atan2(y1-y0,x1-x0));
    atlasArt.polygon(context,'#263738',[-6,-4.5],[7,0],[-6,4.5],[-3,0]);
    atlasArt.polygon(context,teal?'#aee2d0':'#ffe09a',[-4,-2.6],[4.6,0],[-4,2.6],[-2.2,0]);
    context.restore();
  }
  context.restore();
}

function hitTradeRoute(point) {
  if (layer!=='terrain' || !strategyObjectVisible('trade')) return null;
  const {x,y}=worldAt(point.x,point.y);
  const pad=6/view.scale;
  let closest=pad**2,hit=null;
  for (const route of tradeRoutes()) {
    const [left,top,right,bottom]=route.bounds;
    if (x<left-pad || x>right+pad || y<top-pad || y>bottom+pad) continue;
    for (let i=1;i<route.points.length;i++) {
      const [ax,ay]=route.points[i-1],[bx,by]=route.points[i];
      const dx=bx-ax,dy=by-ay;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
      const d=(x-ax-t*dx)**2+(y-ay-t*dy)**2;
      if (d<closest) { closest=d; hit=route; }
    }
  }
  return hit;
}

function drawPortTraffic(rows,ports) {
  const key=airRouteState.metric;
  const maximum=Math.max(1,...rows.map(row=>row[key]??0));
  const ordered=[...rows].sort((a,b)=>Number(a.id===airRouteState.focus)-Number(b.id===airRouteState.focus));
  context.save();
  context.font='600 11px "PingFang SC",sans-serif';
  context.textAlign='left';
  context.textBaseline='bottom';
  for (const row of ordered) {
    const [x,y]=airScreen(...ports[row.id].point);
    const focus=row.id===airRouteState.focus;
    const radius=4+7*Math.sqrt((row[key]??0)/maximum);
    context.beginPath();
    context.arc(x,y,radius,0,Math.PI*2);
    context.fillStyle=focus?'#f1d694':row[key]==null?'#637577':'#79c7d2';
    context.fill();
    context.strokeStyle=focus?'#fff0c2':'#18393d';
    context.lineWidth=1.5;
    context.stroke();
    context.lineWidth=3;
    context.strokeStyle='#253539';
    context.strokeText(row.name,x+radius+4,y-3);
    context.fillStyle='#f3e8c7';
    context.fillText(row.name,x+radius+4,y-3);
  }
  context.restore();
}

function drawAirRoutes() {
  if (layer!=='airRoutes'||!airRouteState.data) return;
  const {airports,matrix,maxValue,comparisonMax,periods,grouped,pointsOnly,flowPorts}=airRouteDataset();
  if (pointsOnly) { drawPortTraffic(airRouteRows(),airports); return; }
  const key=airRouteState.metric;
  const segments=visibleRouteSegments();
  const endpoints=new Set(segments.flatMap(({from,to})=>[from,to]));
  const focusLine=flowPorts?segments.find(segment=>segment.route.id===airRouteState.focus):null;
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
    if (direction && !grouped && (matrix||flowPorts||view.scale>=view.min*1.7) && route[key]>0 && Math.hypot(dx-sx,dy-sy)>16) {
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
    const labeled=flowPorts?airport.iata===focusLine?.from||airport.iata===focusLine?.to:origin;
    if (!labeled && view.scale<view.min*2.5) continue;
    if (!labeled && shown.some(([px,py])=>Math.abs(px-x)<(flowPorts?65:42)&&Math.abs(py-y)<17)) continue;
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
  const {pointsOnly,airports}=airRouteDataset();
  if (pointsOnly) {
    let closest=13, hit=null;
    for (const row of airRouteRows()) {
      const [x,y]=airScreen(...airports[row.id].point);
      const distance=Math.hypot(point.x-x,point.y-y);
      if (distance<closest) { closest=distance; hit=row; }
    }
    return hit;
  }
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
  const {pointsOnly,airports,flowPorts}=airRouteDataset();
  const visible=flowPorts?routes.filter(row=>row[airRouteState.metric]>0):routes;
  const coords=pointsOnly?visible.map(row=>airports[row.id].point):routeSegments(visible).flatMap(segment=>{
    const {x0,y0,x1,y1,cx,cy}=airCurve(segment);
    return [[x0,y0],[x1,y1],[cx,cy]];
  });
  if (!coords.length) return;
  const xs=coords.map(p=>p[0]), ys=coords.map(p=>p[1]);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const width=Math.max(24,right-left), height=Math.max(24,bottom-top);
  let fitWidth=view.width*.65, fitHeight=view.height*.68, anchor;
  if (mobile.matches&&sidebar.classList.contains('is-open')) {
    const bounds=canvas.getBoundingClientRect(), sheet=sidebar.getBoundingClientRect();
    if (sheet.width>=bounds.width*.85) {
      const available=Math.max(80,Math.min(view.height,sheet.top-bounds.top));
      fitHeight=available*.82;
      anchor={x:view.width/2,y:available/2};
    } else {
      const available=Math.max(80,Math.min(view.width,sheet.left-bounds.left));
      fitWidth=available*.82;
      anchor={x:available/2,y:view.height*.47};
    }
  }
  centerAt((left+right)/2,(top+bottom)/2,Math.min(fitWidth/width,fitHeight/height,view.max),true,anchor);
}

function selectAirRoute(route,locate=false) {
  if (!route) return;
  airRouteState.focus=route.id;
  showPanel('airRoutes');
  if (locate) fitAirRoutes([route]);
  if (locate) panelBody.querySelector(`[data-air-route="${route.id}"]`)?.focus({preventScroll:true});
}

function railFreightPicker(data) {
  const region=airRouteState.railRegion;
  const index=data.regionIds.indexOf(region);
  const outbound=airRouteState.railDirection==='out';
  const regionTotal=(outbound?data.originTotals:data.destinationTotals)[index];
  return `<label class="observed-picker">方向<select id="rail-freight-direction">
    <option value="out"${outbound?' selected':''}>从选定地区发出</option><option value="in"${outbound?'':' selected'}>到达选定地区</option></select></label>
    <label class="observed-picker">${outbound?'发送省级地区':'到达省级地区'}<select id="rail-freight-region">${data.regionIds.map(id=>
      `<option value="${id}"${id===region?' selected':''}>${textHTML(airRouteDataset().airports[id].name)}</option>`).join('')}</select></label>
    <label class="observed-picker">${outbound?'到达省级地区':'发送省级地区'}<select id="rail-freight-partner">
      <option value="">全部伙伴</option>${data.regionIds.map(id=>
        `<option value="${id}"${id===airRouteState.railPartner?' selected':''}>${textHTML(airRouteDataset().airports[id].name)}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>${outbound?'该地区发送合计':'该地区到达合计'}<strong>${airRouteStandardValue(regionTotal)}</strong></span>
    <span>原表全国合计<strong>${airRouteStandardValue(data.total)}</strong></span></div>`;
}

function airRouteResultList(routes,focus) {
  return `<ul class="topic-results">${routes.map(entry=>`<li><button type="button" data-air-route="${entry.id}" aria-pressed="${entry.id===focus?.id}">
    <span><strong>${textHTML(airRouteName(entry))}</strong></span><b>${textHTML(airRouteValue(entry))}</b></button></li>`).join('')}</ul>`;
}

function downloadRailFreight(data) {
  const names=data.regionNames;
  const rows=[['发送地区／到达地区（万吨）','合计',...names],['合计',data.total,...data.destinationTotals],
    ...data.matrix.map((row,index)=>[names[index],data.originTotals[index],...row])];
  downloadFile(new Blob(['\uFEFF'+rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),`九域图志-${data.year}年国家铁路分省货物流向.csv`);
}

function downloadContainerFlows() {
  const period=airRoutePeriod(), columns=period.columns;
  const rows=[['大陆端港口代码','台湾端港口代码','大陆端显示名称','台湾端显示名称',...columns.map(column=>column.name+'（TEU）')],
    ...airRouteRows().map(row=>[row.from.toUpperCase(),row.to.toUpperCase(),...row.endpointNames,...columns.map(column=>row[column.key])])];
  const csv='\uFEFF'+rows.map(row=>row.map(cell=>'"'+String(cell??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`九域图志-${period.periodLabel.replaceAll(' ','')}-实箱港对.csv`);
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

function renderPortGroupTotals(period,column) {
  const groups=(period?.groupTotals??[]).filter(group=>Number.isFinite(group.values[column?.key]));
  if (!groups.length) return '';
  return `<section class="service-details-section"><h3>原表分组合计</h3><dl class="detail-lines">${groups.map(group=>
    `<div><dt>${textHTML(group.name)}</dt><dd>${textHTML(airRouteStandardValue(group.values[column.key],column))}</dd></div>`).join('')}</dl></section>`;
}

function renderRouteTimeline(data,period,route,column) {
  const cadence=data.flowPorts?'month':period.timeline;
  if (!cadence) return '';
  const entries=Object.entries(data.periods).filter(([,entry])=>entry.group===period.group&&entry.timeline===cadence)
    .sort((a,b)=>a[1].sequence-b[1].sequence).map(([key,entry])=>{
      let value;
      if (route) value=entry.routes.find(row=>row.id===route.id)?.[column.key];
      else if (data.pointsOnly) value=entry.totals[column.key];
      else {
        const amounts=entry.routes.filter(row=>!airRouteState.containerPort||row.to===airRouteState.containerPort)
          .map(row=>row[column.key]).filter(Number.isFinite);
        value=amounts.length?amounts.reduce((sum,amount)=>sum+amount,0):null;
      }
      return {year:key,label:entry.timelineLabel,value};
    });
  if (!entries.some(entry=>Number.isFinite(entry.value))) return '';
  const name=route?airRouteName(route):'所选范围';
  const title=name+(cadence==='month'?'逐月':'逐年')+column.name;
  return renderAnnualSeries(title,entries,airRouteState.periodKey,value=>airRouteStandardValue(value,column));
}

function renderAirRoutesPanel() {
  const data=airRouteDataset();
  const period=airRoutePeriod();
  const column=airRouteMetric();
  const routes=airRouteRows().slice();
  if (!period?.fixedWidth) routes.sort((a,b)=>(b[airRouteState.metric]??-1)-(a[airRouteState.metric]??-1));
  const route=routes.find(entry=>entry.id===airRouteState.focus);
  const rail=Boolean(data?.matrix);
  const points=Boolean(data?.pointsOnly);
  const flow=Boolean(data?.flowPorts);
  const periodPicker=Boolean(data?.periods);
  const source=period?.source;
  const columns=period?.columns??data?.columns??[];
  const series=airRouteSeries(data,route);
  const reported=routes.filter(row=>Number.isFinite(row[airRouteState.metric]));
  const rollup=flow?(reported.length?reported.reduce((sum,row)=>sum+row[airRouteState.metric],0):undefined):period?.totals?.[airRouteState.metric];
  const recordLabel=points?'港口':flow?'港对':periodPicker?(data.grouped?'航区':'航线'):'航段';
  const periodOptions=Object.entries(data?.periods??{}).filter(([,entry])=>!data.periodGroups||entry.group===period.group);
  const historicalTitle=rail?(route?'所选起讫对历年货运量':'所选省区历年合计'):
    (route?'该航段历年':'样本历年')+(column?.name??'');
  const sources=periodPicker?[...(period.sources??[]),...(data.sources??[])]:[];
  if (!rail&&!periodPicker&&source) {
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
      ${data.periodGroups?`<label class="observed-picker">${flow?'统计年份':'统计范围'}<select id="port-traffic-group">${Object.entries(data.periodGroups).map(([id,entry])=>
        `<option value="${id}"${period.group===id?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</select></label>`:''}
      ${periodPicker?`<label class="observed-picker">统计期间<select id="air-route-period">${periodOptions.map(([id,entry])=>
        `<option value="${id}"${period===entry?' selected':''}>${textHTML(entry.optionLabel??entry.periodLabel)}</option>`).join('')}</select></label>`:''}
      ${flow?`<label class="observed-picker">台湾端港口<select id="container-flow-port"><option value="">全部列报港口</option>${Object.entries(data.flowPorts).map(([id,name])=>
        `<option value="${id}"${airRouteState.containerPort===id?' selected':''}>${textHTML(name)}</option>`).join('')}</select></label>`:''}
      ${rail?railFreightPicker(period):`<label class="observed-picker">${recordLabel}指标<select id="air-route-metric">${columns.map(entry=>
        `<option value="${entry.key}"${entry.key===airRouteState.metric?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</select></label>
      <div class="observed-totals"><span>${points?'当前指标列报':flow?'有列报港对':periodPicker?'收录'+recordLabel:'公布航段'}<strong>${points?`${reported.length} / ${routes.length} 港`:flow?`${reported.length} 对`:routes.length+' '+(data.grouped?'个':'条')}</strong></span>
      ${Number.isFinite(rollup)?`<span>${textHTML(period.totalTitle??(periodPicker?'列报合计':'样本合计'))}<strong>${textHTML(period.totalLabels?.[airRouteState.metric]??airRouteStandardValue(rollup))}</strong></span>`:''}</div>
      <button type="button" id="air-route-fit" class="utility-button">查看全部${recordLabel}</button>`}
      ${flow?`<p class="profile-caption">当前指标可定位 ${reported.filter(row=>row.hasLocation!==false&&data.airports[row.from]?.point&&data.airports[row.to]?.point).length} 个港对。地图突出所选及运量较大的港对，列表保留全部列报记录。</p><button type="button" id="container-flow-download" class="utility-button">下载当前港对（CSV）</button>`:''}
      ${rail?'<button type="button" id="rail-freight-download" class="utility-button">下载全国流向表（CSV）</button>':''}
      ${rail?`<p class="profile-caption"><a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">国家统计局 · 统计原表</a>${source.yearBasisUrl?` · <a href="${textHTML(source.yearBasisUrl)}" target="_blank" rel="noopener noreferrer">统计年份依据</a>`:''} · 地图连接省级代表点，列表含省内和原表空白。</p>`:''}
      ${(period.notes??data.notes??[]).map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}
      ${renderPortGroupTotals(period,column)}
      ${route?`<section class="service-details-section"><h3>${textHTML(airRouteName(route))}</h3><dl class="detail-lines">${columns.map(entry=>
       `<div><dt>${textHTML(entry.name)}</dt><dd>${textHTML(airRouteValue(route,entry))}</dd></div>`).join('')}</dl>
       ${route.note?`<p class="profile-caption">${textHTML(route.note)}</p>`:''}${airRouteSourceLinks(route.sources)}</section>`:''}
      ${rail&&series.length>1?renderAnnualSeries(historicalTitle,series,period.year,airRouteStandardValue):''}
      ${periodPicker?renderRouteTimeline(data,period,route,column):''}
      ${rail?[
        ['主要省际伙伴',routes.filter(entry=>entry.from!==entry.to)],
        ['省内流量',routes.filter(entry=>entry.from===entry.to)],
      ].filter(([,items])=>items.length).map(([title,items])=>`<section class="service-details-section"><h3>${title}</h3>${airRouteResultList(items,route)}</section>`).join(''):
        airRouteResultList(routes,route)}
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
  setLayer('airRoutes');
  showPanel('airRoutes');
  if (scope==='ferry'||scope==='ferryCorridors'||scope==='portTraffic'||scope==='containerFlows') {
    if (airRouteState.data) fitAirRoutes(airRouteRows());
    else airRouteState.fitOnLoad=true;
  }
}

function bindAirRoutes() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#air-routes-show-panel')) showPanel('airRoutes');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    const groupPeriod=airRouteDataset()?.periodGroups?.[value]?.defaultPeriod;
    if (id==='air-route-year' && airRouteDataset()?.years?.includes(Number(value))) {
      if (airRouteDataset().matrix) airRouteState.railYear=Number(value);
      else airRouteState.year=Number(value);
      syncAirRouteSelection();
    } else if ((id==='port-traffic-group'&&groupPeriod)||(id==='air-route-period'&&Object.hasOwn(airRouteDataset()?.periods??{},value))) {
      airRouteState.periodKey=id==='port-traffic-group'?groupPeriod:value;
      syncAirRouteSelection();
      fitAirRoutes(airRouteRows());
    } else if (id==='container-flow-port'&&(!value||Object.hasOwn(airRouteDataset().flowPorts,value))) {
      airRouteState.containerPort=value||null;
      syncAirRouteSelection();
      fitAirRoutes(airRouteRows());
    } else if (id==='air-route-metric' && (airRoutePeriod()?.columns??airRouteDataset()?.columns??[]).some(column=>column.key===value)) {
      airRouteState.metric=value;
    } else if (id==='rail-freight-direction' && ['in','out'].includes(value)) {
      airRouteState.railDirection=value;
      airRouteState.focus=null;
    } else if (id==='rail-freight-partner' && (!value||airRouteDataset()?.regionIds?.includes(value))) {
      airRouteState.railPartner=value||null;
      airRouteState.focus=airRouteRows().length===1?airRouteRows()[0].id:null;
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
    if (button.id==='container-flow-download') downloadContainerFlows();
    if (button.id==='air-routes-retry') {
      activateAirRoutes();
      renderAirRoutesPanel();
    }
  });
}
