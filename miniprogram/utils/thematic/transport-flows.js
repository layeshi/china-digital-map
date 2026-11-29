'use strict';

const { assets } = require('../data-manifest');
const { number, detail, legend, select, input, matching, listed, row, csv, worldBounds, intersects,
  path, memoize, shape, pointToPolylineDistSq } = require('./view');

function createRail(engine) {
  const view = engine.view;
  const rail = { nodes:[], edges:[], pixels:[], direction:'out', focus:null };
  let stamp = '';
  const indexed = memoize(data => {
    const marks = new Map(engine.atlas.cities.map(city => [String(engine.store.cityMarkers.get(city.name)?.id),[city.x,city.y]]));
    const nodes = data.cities.map((city,i) => {
      const region = engine.store.getRegion(city.id);
      return { ...city,i,point:marks.get(String(city.id)) ?? [region.x,region.y],out:new Map(data.years[0].out[i]),in:new Map() };
    });
    for (const node of nodes) for (const [i,count] of node.out) nodes[i].in.set(node.i,count);
    return nodes;
  });

  function prepare(c) {
    const data = c.asset('rail-links');
    if (!data) return false;
    rail.nodes = indexed(data);
    rail.byId = rail.byId ?? new Map(rail.nodes.map(node => [String(node.id),node]));
    const key = c.state.focus + ':' + c.state.direction;
    if (key !== stamp) {
      stamp = key;
      rail.focus = c.state.focus;
      rail.direction = c.state.direction;
      rebuildRailEdges();
    }
    return true;
  }
  function rebuildRailEdges() {
    const focus=rail.byId.get(String(rail.focus));
    const edges=[];
    if (focus) {
      const fromFocus=rail.direction==='out';
      const pairs=Array.from(fromFocus?focus.out:focus.in).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
      for (const [i,trains] of pairs) {
        const partner=rail.nodes[i];
        edges.push({a:fromFocus?focus:partner,b:fromFocus?partner:focus,trains});
      }
    } else {
      for (const city of rail.nodes) {
        for (const [i,count] of city.out) {
          const peer=rail.nodes[i];
          if (city.i>i && peer.out.has(city.i)) continue;
          edges.push({a:city,b:peer,trains:count+(peer.out.get(city.i)??0)});
        }
      }
      edges.sort((a,b)=>b.trains-a.trains || a.a.i-b.a.i || a.b.i-b.b.i);
    }
    rail.edges=edges.slice(0,focus?18:32);
  }

  function drawRailLinks(context) {
    const {scale}=view;
    const maximum=Math.max(1,...rail.edges.map(edge=>edge.trains));
    context.save();
    context.lineCap='round';
    context.setLineDash([4/scale,2.6/scale]);
    for (const {a,b,trains} of [...rail.edges].reverse()) {
      const [x,y]=a.point,[xx,yy]=b.point;
      const dx=xx-x,dy=yy-y;
      const length=Math.hypot(dx,dy);
      if (!length) continue;
      const curve=Math.min(.15*length,32);
      context.strokeStyle=trains/maximum>.42?'#ffe0a3':'#c29152';
      context.globalAlpha=.37+.55*trains/maximum;
      context.lineWidth=(1+2.7*Math.sqrt(trains/maximum))/scale;
      context.beginPath();
      context.moveTo(x,y);
      context.quadraticCurveTo((x+xx)/2-curve*dy/length,(y+yy)/2+curve*dx/length,xx,yy);
      context.stroke();
    }
    context.restore();
  }

  function drawRailNodes(context) {
    rail.pixels=[];
    const highlighted=new Set(rail.edges.flatMap(({a,b})=>[a.i,b.i]));
    const focus=rail.byId.get(String(rail.focus));
    const {x,y,scale,width,height}=view;
    context.save();
    context.lineWidth=1.2;
    for (const node of rail.nodes) {
      const [u,v]=node.point;
      const px=x+u*scale,py=y+v*scale;
      if (px<-12 || py<-12 || px>width+12 || py>height+12) continue;
      const marked=node===focus || highlighted.has(node.i);
      const radius=node===focus?6.5:marked?4.1:2.5;
      rail.pixels.push({node,px,py});
      context.beginPath();
      context.arc(px,py,radius,0,Math.PI*2);
      context.fillStyle=node===focus?'#f2c77e':marked?'#d5b97f':'#917c5b';
      context.strokeStyle='#1d2c28';
      context.fill();
      context.stroke();
    }
    const labels=focus ? [focus,...rail.edges.slice(0,6).map(e=>e.a===focus?e.b:e.a)] : [];
    context.font='600 12px "PingFang SC","Microsoft YaHei",sans-serif';
    context.textAlign='center';
    context.textBaseline='bottom';
    context.lineWidth=3;
    const labelBounds=[];
    for (const node of new Set(labels)) {
      const [u,v]=node.point;
      const px=x+u*scale,py=y+v*scale-8;
      const half=context.measureText(node.name).width/2+4;
      const box={l:px-half,r:px+half,t:py-13,b:py+1};
      if (labelBounds.some(other=>box.l<other.r && box.r>other.l && box.t<other.b && box.b>other.t)) continue;
      labelBounds.push(box);
      context.strokeStyle='#172722';
      context.fillStyle=node===focus?'#ffe2a3':'#f0e3c6';
      context.strokeText(node.name,px,py);
      context.fillText(node.name,px,py);
    }
    context.restore();
  }

  function hitRail(point) {
    let best=null,limit=100;
    for (const {node,px,py} of rail.pixels) {
      const distance=(point.x-px)**2+(point.y-py)**2;
      if (distance<limit) { best=node;limit=distance; }
    }
    return best;
  }

  return {
    title:'铁路直达联系', group:'交通与流动', dim:true, hideCities:true,
    nodes:indexed,
    defaults:{ direction:'out', query:'', focus:'' },
    assets:() => ['rail-links'],
    legend:() => legend('铁路直达联系','计划直达班次',[['#c29152','较少班次'],['#ffe0a3','较多班次']]),
    panel(c) {
      const ready = prepare(c);
      const { focus, direction, query } = c.state;
      const city = rail.byId?.get(String(focus));
      const controls = [input('query','查找城市',query)];
      if (city) controls.push(select('direction','班次方向',[['out','本城发出'],['in','本城到达']],direction,true),
        select('focus','城市范围',[['','全国强联系'],[city.id,city.name]],focus,true));
      const results = query.trim() ? rail.nodes.filter(node => matching(node.name,query) || matching(node.id,query)) : [];
      const list = query.trim() ? results : rail.edges.slice(0,city ? 18 : 12);
      const day = c.asset('rail-links')?.years[0];
      return { controls, note:ready ? String(day.date).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')+' · '+
        rail.nodes.length+' 个已匹配城市。连线示意可直达的城市关系。' : '',
      ...listed(list,c.state,item => item.trains ? row(item.a === city ? item.b.id : item.a.id,
        city ? (item.a === city ? item.b.name : item.a.name) : item.a.name+' — '+item.b.name,number(item.trains,'班')) :
        row(item.id,item.name)) };
    },
    drawOverBorders(ctx,c) { if (prepare(c)) drawRailLinks(ctx); },
    drawScreen(ctx,c) { if (prepare(c)) drawRailNodes(ctx); },
    hit: hitRail,
    find(id,c) { return prepare(c) && rail.byId.get(String(id)); },
    detail(node,c,locate) {
      c.state.focus = String(node.id);
      c.state.query = '';
      c.state.page = 0;
      prepare(c);
      if (locate) engine.centerAt(...node.point,Math.max(view.min,Math.min(view.scale,view.min*2.1)),true);
      return detail(node.name,rail.edges.map(edge => [edge.a === node ? edge.b.name : edge.a.name,number(edge.trains,'班')]),
        '同一趟车可由一城上车、另一城下车时计入直达班次。');
    }
  };
}

const airRouteScopes = {songshan:'松山历年','cross-strait-year':'两岸全年','cross-strait':'两岸 1 月','rail-freight':'铁路货运',
  ferry:'小三通航线',ferryCorridors:'小三通航区',portTraffic:'分港吞吐',containerFlows:'实箱港对'};

function createAirRoutes(engine) {
  let airRouteState;
  const view = engine.view;
  const fullServiceNumber = { format:value => number(value,'',0) };

  function prepare(c) {
    airRouteState = c.state;
    airRouteState.data = c.asset('air-routes');
    if (!airRouteState.data) return false;
    syncAirRouteSelection();
    return true;
  }
  function syncAirRouteSelection() {
    if (!airRouteState.data) return;
    if (airRouteState.scope!=='songshan'&&!airRouteState.data.datasets?.[airRouteState.scope]) airRouteState.scope='songshan';
    const current=airRouteDataset();
    if (current.flowPorts&&!Object.prototype.hasOwnProperty.call(current.flowPorts,airRouteState.containerPort)) airRouteState.containerPort=null;
    if (current.matrix&&(!current.years||!current.years.some(year=>String(year)===String(airRouteState.railYear)))) airRouteState.railYear=current.year;
    if (current.periods&&!Object.prototype.hasOwnProperty.call(current.periods,airRouteState.periodKey)) airRouteState.periodKey=current.defaultPeriod;
    if (!airRouteMetric()) airRouteState.metric=airRoutePeriod()?.defaultMetric??current.defaultMetric??(current.matrix?'railFreight':'passengers');
    if (current.matrix) {
      const { regionIds, defaultRegion = current.defaultRegion } = airRoutePeriod();
      if (!regionIds.includes(airRouteState.railRegion)) {
        airRouteState.railRegion = regionIds.includes(defaultRegion) ? defaultRegion : regionIds[0];
      }
      if (!regionIds.includes(airRouteState.railPartner)) airRouteState.railPartner = '';
    }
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
    const [x0,y0]=airports[route.from].point, [x1,y1]=airports[route.to].point;
    const dx=x1-x0,dy=y1-y0;
    return {x0,y0,x1,y1,cx:(x0+x1)/2-dy*.22,cy:(y0+y1)/2+dx*.22};
  }

  function airScreen(x,y) {
    return [view.x+x*view.scale,view.y+y*view.scale];
  }

  function drawPortTraffic(context,rows,ports) {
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

  function drawAirRoutes(context) {
    const {airports,matrix,maxValue,comparisonMax,periods,grouped,pointsOnly,flowPorts}=airRouteDataset();
    if (pointsOnly) { drawPortTraffic(context,airRouteRows(),airports); return; }
    const key=airRouteState.metric;
    const segments=visibleRouteSegments();
    const endpoints=new Set(segments.flatMap(({from,to})=>[from,to]));
    const focusLine=flowPorts?segments.find(segment=>segment.route.id===airRouteState.focus):null;
    const origins=new Set(matrix?[airRouteState.railRegion]:segments.map(segment=>segment.from));
    const max=Math.max(1,comparisonMax??maxValue??Math.max(1,...segments.map(({route})=>route[key]??0)));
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

  function airRouteSeries(data,route) {
    if (!data?.years?.length) return [];
    const key=airRouteState.metric;
    return data.years.map(year=>{
      const historical=data.history?.[year]??data;
      if (data.matrix) {
        const ids=historical.regionIds;
        const index=ids.indexOf(airRouteState.railRegion);
        const totals=airRouteState.railDirection==='out'?historical.originTotals:historical.destinationTotals;
        const value=route?historical.matrix[ids.indexOf(route.from)]?.[ids.indexOf(route.to)]:totals[index];
        return {year,value};
      }
      const values=route?historical.routes.find(entry=>entry.id===route.id):historical.totals;
      return {year,value:values?.[key]};
    });
  }


  function controls(s,data,period) {
    const list = [select('scope','交通范围',Object.entries(airRouteScopes),s.scope)];
    if (!data) return list;
    if (data.periods) list.push(select('periodKey','统计期',Object.entries(data.periods).map(([id,item]) =>
      [id,item.periodLabel ?? id]),s.periodKey));
    else if (data.years) list.push(select(data.matrix ? 'railYear' : 'year','统计年份',data.years,s[data.matrix ? 'railYear' : 'year']));
    if (data.matrix) {
      const outbound = s.railDirection === 'out';
      const regions = period.regionIds.map(id => [id,data.airports[id].name]);
      list.push(select('railDirection','方向',[['out','从选定地区发出'],['in','到达选定地区']],s.railDirection,true),
        select('railRegion',outbound ? '发送省级地区' : '到达省级地区',regions,s.railRegion),
        select('railPartner',outbound ? '到达省级地区' : '发送省级地区',[['','全部伙伴'],...regions],s.railPartner));
    }
    if (data.flowPorts) list.push(select('containerPort','台湾端港口',[['','全部'],...Object.keys(data.flowPorts)
      .map(id => [id,data.airports[id]?.name ?? id])],s.containerPort));
    const columns = period?.columns ?? data.columns;
    list.push(select('metric','指标',columns.map(item => [item.key,item.name]),s.metric));
    return list;
  }

  return {
    title:'航线、港口与货物流向', group:'交通与流动', dim:true, hideCities:true,
    defaults:{ scope:'songshan', metric:'passengers', year:2025, railYear:2024, railRegion:null, railPartner:'', railDirection:'out',
      containerPort:null, periodKey:null, focus:null },
    assets:() => ['air-routes'],
    change(id,value,s) {
      if (id === 'railRegion' || id === 'railPartner') {
        s[id] = airRoutePeriod()?.regionIds?.find(key => String(key) === value) ?? (id === 'railPartner' ? '' : null);
        if (id === 'railPartner') s.focus = s.railPartner ? airRouteRows()[0]?.id ?? null : null;
      } else s[id] = value;
      if (id === 'scope') Object.assign(s,{ metric:'',focus:null,periodKey:null });
      if (id === 'periodKey') s.metric = '';
    },
    legend(c) {
      if (!prepare(c)) return legend('航线、港口与货物流向');
      return legend(airRouteDataset().title ?? '松山机场航线',airRoutePeriodLabel()+' · '+airRouteMetric()?.name,
        [['#8cd7e1','航线／港口'],['#ffe39e','所选记录']]);
    },
    panel(c) {
      if (!prepare(c)) return { controls:controls(c.state) };
      const data = airRouteDataset(), period = airRoutePeriod(), column = airRouteMetric();
      const items = airRouteRows().slice();
      if (!period.fixedWidth) items.sort((a,b) => (b[column?.key] ?? -1) - (a[column?.key] ?? -1));
      return { title:data.title ?? '松山机场航线', controls:controls(c.state,data,period), exportable:true,
        note:[airRoutePeriodLabel(),period.periodNote,data.notes?.[0]].filter(Boolean).join(' · '),
        ...listed(items,c.state,item => row(item.id,airRouteName(item),airRouteValue(item))) };
    },
    drawScreen(ctx,c) { if (prepare(c)) drawAirRoutes(ctx); },
    hit(point,_,c) { return prepare(c) ? hitAirRoute(point) : null; },
    find(id,c) { return prepare(c) && airRouteRows().find(item => String(item.id) === String(id)); },
    detail(item,c,locate) {
      c.state.focus = item.id;
      const data = airRouteDataset(), period = airRoutePeriod();
      if (locate) {
        const coords = data.pointsOnly ? [data.airports[item.id]?.point].filter(Boolean) :
          routeSegments([item]).flatMap(segment => [data.airports[segment.from].point,data.airports[segment.to].point]);
        if (coords.length) {
          const [left,top,right,bottom] = boundsOf([coords]);
          engine.fitRegion({ bounds:[left-12,top-12,right+12,bottom+12] },.65,true);
        }
      }
      const entries = (period.columns ?? data.columns).map(column => [column.name,airRouteValue(item,column)]);
      entries.push(...airRouteSeries(data,item).map(({year,value}) => [year+' 年',airRouteStandardValue(value)]));
      return detail(airRouteName(item),entries,airRoutePeriodLabel(),{ source:period.source?.url ?? data.source?.url ?? '' });
    },
    csv(c) {
      if (!prepare(c)) return '';
      const data = airRouteDataset(), period = airRoutePeriod();
      if (period.matrix) return csv(['发送地区／到达地区（万吨）','合计',...period.regionNames],
        [['合计',period.total,...period.destinationTotals],
          ...period.matrix.map((items,i) => [period.regionNames[i],period.originTotals[i],...items])]);
      const columns = period.columns ?? data.columns;
      return csv(['统计期','名称',...columns.map(column => column.name+'（'+column.unit+'）')],
        airRouteRows().map(item => [airRoutePeriodLabel(),airRouteName(item),...columns.map(column => item[column.key])]));
    }
  };
}

const roadMetrics = { ppm:['货车流量分配强度','ppm',[500,2500,10000]],
  routeCount:['经过该路段的分配路线','条',[16,64,192]] };
const roadColors = ['#5598aa','#88c7b5','#e1cf80','#e88e65'];
const roadAsset = province => province === 'all' ? 'freight-roads' : 'freight-road-'+province;
const roadCode = (item, city) => String(city ? item.sourceCityCode ?? item.regionId ?? '' :
  item.sourceDistrictCode ?? item.districtId ?? '');

function boundsOf(parts) {
  const bounds = [Infinity,Infinity,-Infinity,-Infinity];
  for (const part of parts) for (const [x,y] of part) {
    bounds[0] = Math.min(bounds[0],x);
    bounds[1] = Math.min(bounds[1],y);
    bounds[2] = Math.max(bounds[2],x);
    bounds[3] = Math.max(bounds[3],y);
  }
  return bounds;
}

function appendRoad(target, parts) {
  for (const part of parts) {
    if (!part.length) continue;
    target.moveTo(...part[0]);
    for (let i=1;i<part.length;i++) target.lineTo(...part[i]);
  }
}

function createFreightRoads(engine) {
  const indexed = memoize(data => data.segments.map(item => ({ ...item,bounds:boundsOf(item.parts) })));
  const provinces = Object.keys(assets).filter(key => /^freight-road-\d+$/.test(key)).map(key => key.slice(13));
  const name = id => engine.store.getRegion(id)?.name ?? '原表区划 '+id;
  let cached = {};
  const codes = (items,city) => [...new Set(items.map(item => roadCode(item,city)).filter(Boolean))].sort();
  const value = (item,key) => number(item[key],roadMetrics[key][1]);
  const roadName = item => [name(roadCode(item,true)),item.districtId !== item.regionId && engine.store.getRegion(item.districtId)?.name]
    .filter(Boolean).join(' · ');

  function model(c) {
    const { province,city,district,metric } = c.state;
    const data = c.asset(roadAsset(province));
    if (!data) return null;
    const stamp = [province,city,district,metric].join(':');
    if (cached.stamp === stamp) return cached;
    const all = indexed(data);
    const local = provinces.includes(province);
    const cities = local ? codes(all,true) : [];
    const cityRoads = city === 'all' ? all : all.filter(item => roadCode(item,true) === city);
    const districts = local && (city !== 'all' || cities.length === 1) ? codes(cityRoads,false) : [];
    const roads = (district === 'all' ? cityRoads.slice() : cityRoads.filter(item => roadCode(item,false) === district))
      .sort((a,b) => b[metric] - a[metric] || a.id - b.id);
    const cells = new Map(), breaks = roadMetrics[metric][2];
    for (const item of roads) {
      const [l,t,r,b] = item.bounds;
      const key = Math.floor((l+r)/16)+','+Math.floor((t+b)/16);
      if (!cells.has(key)) cells.set(key,{ bounds:[l,t,r,b], rows:[], bins:[] });
      const cell = cells.get(key);
      const old = cell.bounds;
      cell.bounds = [Math.min(l,old[0]),Math.min(t,old[1]),Math.max(r,old[2]),Math.max(b,old[3])];
      cell.rows.push(item);
      const band = breaks.filter(limit => item[metric] >= limit).length;
      (cell.bins[band] ??= []).push(item);
    }
    for (const cell of cells.values()) cell.paths = cell.bins.map(items =>
      path(engine.canvas,target => items.forEach(item => appendRoad(target,item.parts))));
    return cached = { stamp,data,cities,districts,roads,cells:[...cells.values()],byId:new Map(roads.map(item => [String(item.id),item])) };
  }

  return {
    title:'干线货运分配路段',group:'交通与流动',dim:true,hideCities:true,
    defaults:{ metric:'ppm', province:'overview', city:'all', district:'all', focus:'' },
    assets:s => [roadAsset(s.province)],
    change(id,value,s) {
      s[id] = value;
      if (id === 'province') s.city = 'all';
      if (id === 'province' || id === 'city') s.district = 'all';
      if (['province','city','district'].includes(id)) {
        s.focus = '';
        const region = engine.store.getRegion(s.district) ?? engine.store.getRegion(s.city) ?? engine.store.getRegion(s.province);
        if (region) engine.fitRegion(region,.75,true);
        else engine.fit();
      }
    },
    legend(c) {
      const [title,unit,breaks] = roadMetrics[c.state.metric];
      const [a,b,d] = breaks.map(limit => number(limit));
      return legend('干线货运分配路段',title+' · '+unit,roadColors.map((color,i) => [color,['＜'+a,a+'–'+b,b+'–'+d,'≥'+d][i]]));
    },
    panel(c) {
      const s = c.state, data = model(c);
      const controls = [select('province','显示范围',[['overview','全国分省概览'],['all','全国强度前 5,000 条'],
        ...provinces.map(id => [id,name(id)])],s.province)];
      if (data?.cities.length) controls.push(select('city','地市',[['all','全部'],...data.cities.map(id => [id,name(id)])],s.city));
      if (data?.districts.length) controls.push(select('district','区县',[['all','全部'],...data.districts.map(id => [id,name(id)])],s.district));
      controls.push(select('metric','颜色与排序',Object.entries(roadMetrics).map(([id,[label]]) => [id,label]),s.metric,true));
      return { controls, exportable:Boolean(data), note:data?.data.notes?.[0] ?? '',
        ...listed(data?.roads ?? [],s,item => row(item.id,roadName(item),value(item,s.metric),'路段 '+item.id)) };
    },
    drawOverBorders(ctx,c) {
      const data = model(c);
      if (!data) return;
      const bounds = worldBounds(engine,3), { scale } = engine.view;
      ctx.lineWidth = 1.45 / scale;
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const cell of data.cells) {
        if (!intersects(cell.bounds,bounds)) continue;
        cell.paths.forEach((outline,i) => {
          ctx.strokeStyle = roadColors[i];
          shape(ctx,outline,'stroke');
        });
      }
      const selected = data.byId.get(c.state.focus);
      if (selected) {
        ctx.strokeStyle = '#fff4bc';
        ctx.lineWidth = 3.5 / scale;
        shape(ctx,path(engine.canvas,target => appendRoad(target,selected.parts)),'stroke');
      }
    },
    hit(_,point,c) {
      const radius = 10 / engine.view.scale, {x,y} = point;
      const bounds = [x-radius,y-radius,x+radius,y+radius];
      let closest = radius ** 2, result;
      for (const cell of model(c)?.cells ?? []) {
        if (!intersects(cell.bounds,bounds)) continue;
        for (const item of cell.rows) {
          if (!intersects(item.bounds,bounds)) continue;
          const distance = pointToPolylineDistSq(x,y,item.parts);
          if (distance < closest) { closest = distance; result = item; }
        }
      }
      return result;
    },
    find(id,c) { return model(c)?.byId.get(String(id)); },
    detail(item,c,locate) {
      c.state.focus = String(item.id);
      if (locate) {
        const [l,t,r,b] = item.bounds;
        engine.centerAt((l+r)/2,(t+b)/2,Math.max(engine.view.scale,engine.view.min*11),true);
      }
      return detail(roadName(item),[['原路段编号',item.id],['货车流量分配强度',value(item,'ppm')],
        ['经过该段的分配路线',value(item,'routeCount')],['原表路段长度',number(item.lengthKm,'公里')]],c.asset(roadAsset(c.state.province)).notes?.[0]);
    },
    csv(c) {
      return csv(['原路段编号','地市','区县','货车流量分配强度（ppm）','分配路线（条）','长度（公里）'],
        (model(c)?.roads ?? []).map(item => [item.id,roadCode(item,true),roadCode(item,false),item.ppm,item.routeCount,item.lengthKm]));
    }
  };
}

module.exports = { createRail, createAirRoutes, createFreightRoads, airRouteScopes };
