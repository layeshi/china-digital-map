'use strict';

const { number, detail, row, matching, listed, nearest, visible, memoize, buildCanvasPath, shape } = require('./view');

const civilLayers = {
  road:{name:'主要公路', color:'#e0ad68', origin:'Natural Earth · 概化线网'},
  rail:{name:'铁路', color:'#c7b9e3', origin:'Natural Earth · 概化线网'},
  air:{name:'民用机场',color:'#92d8e3',origin:'民航局 · 2025 年吞吐量'},
  port:{name:'民用港口',color:'#91bde8',origin:'概化点位 · 部分附 2025 年吞吐量'},
  power:{name:'发电设施',color:'#e8b473',origin:'世界资源研究所 · 2021 年发布的历史清单'},
  heritage:{name:'世界遗产',color:'#dfb9e3',origin:'联合国教科文组织 · 名录代表点'},
  park:{name:'国家公园',color:'#90c59a',origin:'国家林草局 · 首批国家公园总体规划'},
  university:{name:'“双一流”高校',color:'#e9ca97',origin:'第二轮名单 · 民用高校代表点'},
  station:{name:'铁路站点名录',color:'#bdbadb',origin:'GeoNames · 含历史名称或站点'}
};
function drawCivilIcon(context, kind,x,y,r) {
  const color=civilLayers[kind].color;
  context.fillStyle='#1b2b29f5';context.strokeStyle=color;context.lineWidth=1;
  context.beginPath();context.arc(x,y,r+1.7,0,Math.PI*2);context.fill();context.stroke();
  context.fillStyle=color;
  context.beginPath();
  if (kind==='air') {
    context.moveTo(x,y-r+1);context.lineTo(x+r*.73,y+r*.47);context.lineTo(x,y+r*.16);context.lineTo(x-r*.73,y+r*.47);
  } else if (kind==='port') {
    context.rect(x-r*.54,y-r*.54,r*1.08,r*1.08);
  } else if (kind==='power') {
    context.moveTo(x-r*.2,y-r*.58);context.lineTo(x+r*.55,y-r*.58);context.lineTo(x+r*.08,y);
    context.lineTo(x+r*.42,y);context.lineTo(x-r*.45,y+r*.7);context.lineTo(x-r*.15,y+r*.12);context.lineTo(x-r*.5,y+r*.12);
  } else if (kind==='park' || kind==='university') {
    context.moveTo(x,y-r*.72);context.lineTo(x+r*.75,y+r*.12);context.lineTo(x-r*.75,y+r*.12);
    if (kind==='park') context.rect(x-r*.12,y+r*.12,r*.24,r*.63);
    else context.rect(x-r*.49,y+r*.31,r*.98,r*.32);
  } else if (kind==='station') {
    context.rect(x-r*.44,y-r*.58,r*.88,r*1.16);
  } else {
    context.moveTo(x,y-r*.72);context.lineTo(x+r*.67,y);context.lineTo(x,y+r*.72);context.lineTo(x-r*.67,y);
  }
  context.closePath();context.fill();
}


const fuels = {coal:'煤',gas:'天然气',hydro:'水电',solar:'太阳能',wind:'风电',oil:'石油',biomass:'生物质',
  nuclear:'核能',waste:'废弃物',geothermal:'地热',other:'其他',cogeneration:'热电联产',storage:'储能'};

function civilDetail(item, data) {
  const m = item.metrics || {};
  const entries = [];
  if (item.kind === 'air') {
    entries.push(['国际航协代码',item.code], ['旅客吞吐量',number(m.passengers,'人次')],
      ['货邮吞吐量',number(m.cargo_mail_tonnes,'吨')], ['飞机起降',number(m.movements,'架次')], ['旅客吞吐量排名',m.passenger_rank]);
    if (m.hub_passengers) entries.push(['国内航线旅客吞吐量',number(m.hub_passengers.domestic,'人次')],
      ['国际航线旅客吞吐量',number(m.hub_passengers.international,'人次')]);
  }
  if (item.kind === 'port' && item.metrics) entries.push(['口径',item.scope],['货物吞吐量',number(m.cargo_tonnes,'吨')],
    ['外贸货物吞吐量',number(m.foreign_trade_cargo_tonnes,'吨')],['集装箱吞吐量',number(m.container_teu,'标准箱')]);
  if (item.kind === 'power') entries.push(['主要能源',fuels[item.fuel?.toLowerCase()] ?? item.fuel],
    ['名义装机容量',number(item.weight,'兆瓦')],['投运年',item.year]);
  if (item.kind === 'heritage') entries.push(['列入年份',item.year],['遗产类型',
    ({Cultural:'文化遗产',Natural:'自然遗产',Mixed:'文化与自然双重遗产'})[item.category] ?? item.category]);
  if (item.kind === 'park') {
    const plan = item.planning;
    entries.push(['规划期',data?.parkPlanning?.period],['涉及地区',(plan?.provinces ?? item.provinces ?? []).join('、')],
      ['规划总面积',number(plan?.areaKm2 ?? item.area,'平方公里')],['点位口径',item.scope]);
    if (plan) entries.push(['核心保护区',number(plan.coreKm2,'平方公里')+' · '+number(plan.corePercent,'%')],
      ['一般控制区',number(plan.generalKm2,'平方公里')+' · '+number(plan.generalPercent,'%')],
      ...((plan.parts ?? []).map(part => [part.name,number(part.areaKm2,'平方公里')])),['空间分布',plan.distribution]);
    for (const record of item.visitors ?? []) entries.push([record.period + ' · ' + record.metric,
      (record.relation === 'over' ? '超过 ' : '') + number(record.value,record.unit,record.precision)]);
    for (const record of item.visitorPlan?.rows ?? []) entries.push([record.year + ' ' + record.route,
      '预计访客 ' + record.expected + ' · 规划容量 ' + record.capacity + ' ' + item.visitorPlan.unit]);
  }
  if (item.kind === 'university') entries.push(['名录所在地',(item.province ?? '')+(item.city ?? '').replace(item.province,'')],
    ['建设学科',item.disciplines],['点位口径','该校在公开地图上的代表点']);
  if (item.kind === 'station') entries.push(['名录口径','地名库中的站点或旧站名，服务状态、列车种类和客流暂无核实数据。']);
  entries.push(['地图位置','北纬 '+number(item.lat)+'°，东经 '+number(item.lon)+'°']);
  const source = item.kind === 'air' ? data?.airSources?.throughput :
    item.kind === 'power' ? 'https://datasets.wri.org/dataset/globalpowerplantdatabase' :
    item.kind === 'heritage' ? 'https://whc.unesco.org/en/list/' + item.code + '/' :
    item.kind === 'station' ? 'https://www.geonames.org/' + item.code + '/' : item.point_source || data?.portSource;
  return detail(item.name,entries,civilLayers[item.kind]?.origin,{ source: typeof source === 'string' ? source : '' });
}

function createCivil(engine, ensure, asset) {
  const active = new Set();
  const state = { query: '', page: 0 };
  const priority = {park:7,heritage:6,university:5,air:4,port:3,station:2,power:1};
  const ordered = memoize(data => data.points.slice().sort((a,b) => priority[b.kind] - priority[a.kind] || b.weight - a.weight));
  const paths = memoize(data => Object.fromEntries(Object.entries(data.lines).map(([type,group]) =>
    [type, { main: buildCanvasPath(engine.canvas,group.main), extra: buildCanvasPath(engine.canvas,group.extra) }])));
  let pixels = [];
  const get = () => asset('civil');
  function search() {
    const data = get();
    return !data || !state.query.trim() ? [] : ordered(data).filter(item =>
      [item.name,item.code,item.official_name].some(value => matching(value,state.query)));
  }
  return {
    state, active, ensure: () => ensure(['civil']),
    view() {
      const data = get();
      const toggles = [{ id:'cities', label:'城市标记', enabled:engine.citiesOn },
        ...Object.entries(civilLayers).map(([id,meta]) => ({ id, label:meta.name, color:meta.color,
          note:meta.origin, enabled:active.has(id), count:data?.counts[id] ?? '' }))];
      return { toggles, query:state.query, ...listed(search(),state,item => row(item.id,item.name,'',civilLayers[item.kind].name),12) };
    },
    toggle(id) {
      if (id === 'cities') engine.citiesOn = !engine.citiesOn;
      else if (Object.prototype.hasOwnProperty.call(civilLayers,id)) {
        if (active.has(id)) active.delete(id);
        else active.add(id);
      }
    },
    locate(id) {
      const data = get();
      const item = data?.points.find(point => String(point.id) === String(id));
      if (!item) return null;
      active.add(item.kind);
      engine.centerAt(...item.position,Math.max(engine.view.scale,engine.view.min*4.5));
      return civilDetail(item,data);
    },
    detail: item => civilDetail(item,get()),
    drawUnderBorders(ctx) {
      const data = get();
      if (!data || !active.size) return;
      const { scale, min } = engine.view;
      for (const type of ['road','rail']) {
        if (!active.has(type)) continue;
        const line = paths(data)[type], local = scale / min > 1.7;
        ctx.strokeStyle = type === 'road' ? '#e9b36ba0' : '#d3c1f0bc';
        ctx.setLineDash(type === 'rail' ? [2.6/scale,2.2/scale] : []);
        ctx.lineWidth = (local ? 1.1 : .76) / scale;
        if (local) {
          ctx.globalAlpha = .58;
          shape(ctx,line.extra,'stroke');
        }
        ctx.globalAlpha = 1;
        shape(ctx,line.main,'stroke');
      }
    },
    drawScreen(ctx) {
      pixels = [];
      const data = get();
      if (!data || !active.size) return;
      const { scale, min } = engine.view;
      const cell = scale / min > 4 ? 17 : 26;
      const occupied = new Set();
      for (const item of ordered(data)) {
        const { kind } = item;
        const layer = engine.layer;
        if (!active.has(kind) || (layer === 'powerPlants' && kind === 'power') ||
            (layer === 'knowledgeSites' && ['heritage','park','university'].includes(kind)) ||
            (layer === 'universityResearch' && kind === 'university')) continue;
        const {x,y} = engine.screenAt(...item.position);
        if (!visible(engine,x,y,0)) continue;
        const key = Math.floor(x/cell)+','+Math.floor(y/cell);
        if (occupied.has(key)) continue;
        occupied.add(key);
        drawCivilIcon(ctx,kind,x,y,kind === 'air' && item.weight >= 1e7 ? 6.4 : kind === 'heritage' ? 5.7 : 4.9);
        pixels.push({ item,x,y });
      }
    },
    hit(point) { return nearest(point,pixels,115); }
  };
}

module.exports = { createCivil, civilDetail, civilLayers, drawCivilIcon, fuels };
