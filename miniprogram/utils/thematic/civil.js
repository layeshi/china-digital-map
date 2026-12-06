'use strict';

const { number, detail, row, matching, listed, nearest, memoize, buildCanvasPath, shape } = require('./view');
const { getSprite, drawSprite } = require('../art-sprites');
const bannerArt = require('../art-banners');
const { mapBoxesOverlap, boxContains, strategyObjectVisible } = require('../strategy-map');

const civilLayers = {
  road:{name:'主要公路', color:'#ede3c4', origin:'Natural Earth · 概化线网'},
  rail:{name:'铁路', color:'#d8ccb0', origin:'Natural Earth · 概化线网'},
  air:{name:'民用机场',color:'#92d8e3',origin:'民航局 · 2025 年吞吐量'},
  port:{name:'民用港口',color:'#91bde8',origin:'概化点位 · 部分附 2025 年吞吐量'},
  power:{name:'发电设施',color:'#e8b473',origin:'世界资源研究所 · 2021 年发布的历史清单'},
  heritage:{name:'世界遗产',color:'#dfb9e3',origin:'联合国教科文组织 · 名录代表点'},
  park:{name:'国家公园',color:'#90c59a',origin:'国家林草局 · 首批国家公园总体规划'},
  university:{name:'“双一流”高校',color:'#e9ca97',origin:'第二轮名单 · 民用高校代表点'},
  station:{name:'铁路站点名录',color:'#bdbadb',origin:'GeoNames · 含历史名称或站点'}
};
const civilDisplayNames={
  heritage:new Map([
    ['Kulangsu, a Historic International Settlement','鼓浪屿：历史国际社区'],
    ['Qinghai Hoh Xil','青海可可西里'],
    ['The Grand Canal','中国大运河'],
    ["Silk Roads: the Routes Network of Chang'an-Tianshan Corridor",'丝绸之路：长安—天山廊道的路网'],
    ['Cultural Landscape of Honghe Hani Rice Terraces','红河哈尼梯田文化景观'],
    ['Xinjiang Tianshan','新疆天山'],
    ['云岗石窟','云冈石窟'],
    ['皖南古村落－西递、宏村（2000年）','皖南古村落—西递、宏村']
  ]),
  power:new Map([
    ['Three Gorges Dam','三峡水电站'],
    ['Baihetan Dam','白鹤滩水电站'],
    ['Xiluodu','溪洛渡水电站'],
    ['East Hope Metals Wucaiwan power station','东方希望五彩湾电厂'],
    ['Datang Tuoketuo power station','大唐托克托发电厂'],
    ['Xiangjiaba','向家坝水电站'],
    ['Longtan','龙滩水电站'],
    ['Gansu Wind Farm','甘肃酒泉风电基地'],
    ['Nuozhadu','糯扎渡水电站'],
    ['Taizhong Taichung','台中发电厂'],
    ['Waigaoqiao power station','上海外高桥发电厂'],
    ['Guodian Beilun power station','国电北仑发电厂'],
    ['Guohua Taishan power station','国华台山发电厂'],
    ['Jiaxing power station','嘉兴发电厂'],
    ['Ahai','阿海水电站'],
    ['CPI Pingwei power station','平圩发电厂'],
    ['Zouxian power station','邹县发电厂'],
    ['Datong - Tashan Coal','大同塔山发电厂'],
    ['Huaneng Qinbei power station','华能沁北发电厂'],
    ['Jinping II','锦屏二级水电站'],
    ['Ninghai power station','宁海发电厂'],
    ['Dah-Tarn','大潭发电厂'],
    ['Pu Bu Gou','瀑布沟水电站'],
    ['Houshi power station','后石发电厂'],
    ['Huaneng Yuhuan power station','华能玉环发电厂'],
    ['Laxiwa','拉西瓦水电站'],
    ['Xiaowan','小湾水电站'],
    ['Mailao','麦寮发电厂'],
    ['Hongyanhe','红沿河核电站'],
    ['Huaneng Haimen power station','华能海门发电厂'],
    ['Banshan Coal','半山燃煤电厂'],
    ['Banshan Gas','半山燃气电厂'],
    ['Fuchunjiang','富春江水电站'],
    ['Funchunjiang Dam','富春江水电站'],
    ["Xin'an Jiang",'新安江水电站'],
    ['Xiaoshan','萧山发电厂'],
    ['Zhejiang Tonglu Bipu','桐庐毕浦水电站'],
    ['Beijing - Northeast Gas','北京东北燃气热电中心'],
    ['Beijing - Northwest','北京西北热电中心'],
    ['Beijing - Southeast Gas','北京东南燃气发电设施'],
    ['Beijing - Shijingshan Coal','石景山燃煤发电厂'],
    ['Beijing - Yizhuang Gas','北京亦庄燃气发电设施'],
    ['Beijing Guanting Wind Phase 2','北京官厅风电二期'],
    ['Beijing Taiyanggong Trigeneration','北京太阳宫热电厂'],
    ['Beijing Yanqing Low Windspeed Pilot','北京延庆低风速风电试验项目'],
    ['Bejing Southwest','北京西南燃气发电设施'],
    ['Shisanling','十三陵抽水蓄能电站'],
    ['Caojing Gas','漕泾燃气电厂'],
    ['Shanghai Caojing power station','上海漕泾发电厂'],
    ['Shanghai Gaoqiao power station','上海高桥发电厂'],
    ['Shanghai Lingang','上海临港电厂'],
    ['Shidongkou','石洞口电厂'],
    ['Shidongkou power station','石洞口发电厂'],
    ['Wujing power station','吴泾发电厂'],
    ['Baoshan Works power station','宝山钢铁厂电厂'],
    ['Fengxian Gas','奉贤燃气电厂'],
    ['Huaneng Shanghai Baoshan','华能上海宝山燃气发电设施'],
    ['Donghai Bridge','东海大桥海上风电场'],
    ['Qingcaosha Wind','青草沙风电场']
  ]),
  station:new Map([
    ['Beijing Railway Station','北京站'],
    ['Beijing Beizhan','北京北站'],
    ['Beijing Nanzhan','北京南站'],
    ['Beijing West Station','北京西站'],
    ['Wulu Zhan','五路站'],
    ['Huangtupo Zhan','黄土坡站'],
    ['Xiaoshan West Railway Station','萧山西站'],
    ['Huzhou Railway Station','湖州站'],
    ['Jinhua Railway Station','金华站'],
    ['Langfang Railway Station','廊坊站'],
    ['Shanghai Hongqiao Railway Station','上海虹桥站'],
    ['Shanghai Songjiang Railway Station','上海松江站']
  ])
};

function civilDisplayName(item) {
  const {kind,name=''}=item;
  const mapped=civilDisplayNames[kind]?.get(name);
  if (mapped) return mapped;
  if (kind==='power') return name.replace(/\s+power (?:station|plant)$/i,'');
  if (kind==='station' && /^[\x20-\x7e]+ Railway Station$/i.test(name)) return name.replace(/ Railway Station$/i,' 站');
  return name;
}

function civilNameMatches(item,query) {
  const needle=String(query??'').trim().toLowerCase();
  return String(item.name??'').toLowerCase().includes(needle) || civilDisplayName(item).toLowerCase().includes(needle);
}

function drawCivilIcon(ctx,kind,x,y,r,ratio=1) {
  const wonder=kind==='heritage' || kind==='park';
  const color=wonder?'#ffdf8c':civilLayers[kind]?.color;
  if (!color || ![x,y,r].every(Number.isFinite) || r<=2.15) return;
  const sprite=getSprite('facility:'+kind+':'+r,ratio,[-r-2,-r-2,2*r+5,2*r+6],g=>{
    bannerArt.medallion(g,kind,0,0,r,color,wonder);
  });
  drawSprite(ctx,sprite,x,y);
}

const fuels = {coal:'煤',gas:'天然气',hydro:'水电',solar:'太阳能',wind:'风电',oil:'石油',biomass:'生物质',
  nuclear:'核能',waste:'废弃物',geothermal:'地热',other:'其他',cogeneration:'热电联产',storage:'储能'};

function civilFacilityType(item) {
  if (item.kind==='power') {
    const fuel=item.fuel?.toLowerCase();
    return (fuel==='coal'?'煤电':fuels[fuel]) ?? civilLayers.power.name;
  }
  return civilLayers[item.kind]?.name ?? '';
}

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
  const name=civilDisplayName(item);
  if (name!==item.name) entries.push(['来源名称',item.name]);
  entries.push(['地图位置','北纬 '+number(item.lat)+'°，东经 '+number(item.lon)+'°']);
  const source = item.kind === 'air' ? data?.airSources?.throughput :
    item.kind === 'power' ? 'https://datasets.wri.org/dataset/globalpowerplantdatabase' :
    item.kind === 'heritage' ? 'https://whc.unesco.org/en/list/' + item.code + '/' :
    item.kind === 'station' ? 'https://www.geonames.org/' + item.code + '/' : item.point_source || data?.portSource;
  return detail(name,entries,civilLayers[item.kind]?.origin,{ source: typeof source === 'string' ? source : '' });
}

function createCivil(engine, ensure, asset) {
  const active = new Set(), disabled = new Set();
  const state = { query:'',page:0 };
  const priority = {park:7,heritage:6,university:5,air:4,port:3,station:2,power:1};
  const ordered = memoize(data => data.points.filter(item=>priority[item.kind])
    .sort((a,b) => priority[b.kind]-priority[a.kind] || (b.weight??0)-(a.weight??0)));
  const hubs = memoize(data=>data.points.filter(item=>item.kind==='air' && item.weight>=1e7));
  const paths = memoize(data => Object.fromEntries(Object.entries(data.lines).map(([type,group]) =>
    [type, { main:buildCanvasPath(engine.canvas,group.main),extra:buildCanvasPath(engine.canvas,group.extra) }])));
  let pixels=[], plaques=[], selected=null;
  const get = () => asset('civil');
  const enabled = (kind,item) => strategyObjectVisible(engine,kind,item,civil);
  const search = (q=state.query) => {
    const data=get();
    return !data || !q.trim() ? [] : ordered(data).filter(item =>
      civilNameMatches(item,q) || [item.code,item.official_name].some(value=>matching(value,q)));
  };
  function show(kind) {
    active.add(kind);
    disabled.delete(kind);
    civil.hiddenAll=false;
  }
  function drawLine(ctx,line,type,scale,zoom) {
    const road=type==='road', weight=Math.min(1.85,.55+zoom*.22);
    ctx.save();
    try {
      for (const tier of zoom>=1.7?['extra','main']:['main']) {
        const factor=weight*(tier==='main'?1:.65)/scale;
        ctx.globalAlpha=tier==='main'?1:.66;
        ctx.lineJoin=ctx.lineCap='round';
        ctx.strokeStyle=road?'#3b2e1c':'#352b25';
        ctx.lineWidth=factor*(road?2.9:2.05);
        shape(ctx,line[tier],'stroke');
        ctx.strokeStyle=road?'#ede3c4':'#d8ccb0';
        ctx.lineWidth=factor*(road?1.8:1.53);
        shape(ctx,line[tier],'stroke');
        if (road) continue;
        ctx.strokeStyle='#41362c';
        ctx.lineWidth=.52*factor;
        shape(ctx,line[tier],'stroke');
        ctx.lineCap='butt';
        ctx.setLineDash([.78*factor,2.15*factor]);
        ctx.strokeStyle='#2c241b';
        ctx.lineWidth=2.8*factor;
        shape(ctx,line[tier],'stroke');
        ctx.setLineDash([]);
      }
    } finally {
      ctx.restore();
    }
  }

  function drawPlaques(ctx,candidates,blocked,width,height,zoom) {
    ctx.font='600 '+(width<600?9:11)+'px "Songti SC","PingFang SC",serif';
    ctx.textBaseline='middle';
    ctx.textAlign='center';
    for (const {item,x,y,size} of candidates) {
      const name=civilDisplayName(item);
      const w=Math.ceil(ctx.measureText(name).width)+12, h=16;
      const left=Math.round(x-w/2), top=Math.round(y+size+3);
      const box={item,left,top,right:left+w,bottom:top+h};
      if (left<4 || box.right>width-4 || box.bottom>height-4 || blocked(box,zoom>4?5:4) ||
          plaques.some(other=>mapBoxesOverlap(box,other,4)) ||
          pixels.some(p=>p.item!==item && mapBoxesOverlap(box,p.box))) continue;
      plaques.push(box);
      bannerArt.rounded(ctx,left,top,w,h,3,'#c8a764');
      bannerArt.rounded(ctx,left+1,top+1,w-2,h-2,2,'#20232bef');
      ctx.fillStyle='#ffeac0';
      ctx.fillText(name,left+w/2,top+h/2+.25);
    }
  }

  const civil = {
    state,active,disabled,hiddenAll:false,
    ensure: () => ensure(['civil']),
    searchObjects(q){return search(q).slice(0,6).map(p=>({id:p.id,kind:'object',name:civilDisplayName(p),hint:'地图对象 · '+civilFacilityType(p)}))},
    airHubs() {
      const data=get();
      return data && enabled('air') ? hubs(data) : [];
    },
    view() {
      const data=get();
      const toggles=[{id:'cities',label:'城市标记',enabled:engine.citiesOn && !civil.hiddenAll},
        ...Object.entries(civilLayers).map(([id,meta])=>({id,label:meta.name,color:meta.color,
          note:meta.origin,enabled:enabled(id),count:data?.counts[id]??''}))];
      return {toggles,hiddenAll:civil.hiddenAll,query:state.query,
        ...listed(search(),state,item=>row(item.id,civilDisplayName(item),'',civilFacilityType(item)),12)};
    },
    toggle(id) {
      if (id==='cities') {
        engine.citiesOn=civil.hiddenAll || !engine.citiesOn;
        civil.hiddenAll=false;
      } else if (Object.prototype.hasOwnProperty.call(civilLayers,id)) {
        if (enabled(id)) {
          active.delete(id);
          disabled.add(id);
          if (selected?.kind===id) selected=null;
        } else show(id);
      }
    },
    toggleHideAll() {
      civil.hiddenAll=!civil.hiddenAll;
    },
    clearSelection() { selected=null; },
    locate(id,sheetOpen=false) {
      const data=get(), item=data?.points.find(point=>String(point.id)===String(id));
      if (!item) return null;
      show(item.kind);
      selected=item;
      engine.centerAt(...item.position,Math.max(engine.view.scale,engine.view.min*4.5),sheetOpen);
      return civilDetail(item,data);
    },
    detail(item) {
      selected=item;
      return civilDetail(item,get());
    },
    drawUnderBorders(ctx) {
      const data=get();
      if (!data) return;
      const {scale,min}=engine.view;
      for (const type of ['road','rail']) {
        const line=enabled(type) && paths(data)[type];
        if (line) drawLine(ctx,line,type,scale,scale/min);
      }
    },
    drawScreen(ctx) {
      pixels=[];
      plaques=[];
      const data=get();
      if (!data || civil.hiddenAll) return;
      const {scale,min,width,height,ratio}=engine.view, zoom=scale/min;
      const strategy=engine.strategyMap;
      const bottom=strategy?.visibleHeight ?? height;
      const obstacles=strategy?.obstacles??[], flags=strategy?.flags??[];
      const blocked=(box,gap)=>obstacles.some(other=>mapBoxesOverlap(box,other,2)) ||
        flags.some(flag=>mapBoxesOverlap(box,flag,gap)) || strategy?.overlapsCore(box);
      const {layer}=engine, close=zoom>4;
      const cell=close?26:28, occupied=new Set(), candidates=[];
      const items=ordered(data);
      const featured=selected && items.includes(selected) ? selected : null;
      for (const item of featured?[featured,...items.filter(item=>item!==featured)]:items) {
        const {kind}=item, focused=item===featured;
        if ((!focused && !enabled(kind,item)) || (layer==='powerPlants' && kind==='power') ||
            (layer==='knowledgeSites' && ['heritage','park','university'].includes(kind)) ||
            (layer==='universityResearch' && kind==='university')) continue;
        if (!item.position?.every(Number.isFinite) || item.position.length<2) continue;
        const {x,y}=engine.screenAt(...item.position);
        if (![x,y].every(Number.isFinite) || x<0 || x>width || y<0 || y>bottom) continue;
        const wonder=kind==='heritage' || kind==='park';
        const size=wonder?(zoom>=2.2?9.2:7.8):kind==='air' && item.weight>=1e7?7.5:6.35;
        const pad=size+1;
        const box={left:x-pad,right:x+pad,top:y-pad,bottom:y+pad};
        const key=Math.floor(x/cell)+','+Math.floor(y/cell);
        if (obstacles.some(other=>mapBoxesOverlap(box,other,2))) continue;
        if (!focused && (occupied.has(key) || blocked(box,close?5:1) ||
            (close && pixels.some(p=>(x-p.x)**2+(y-p.y)**2<cell**2)))) continue;
        occupied.add(key);
        const pixel={item,x,y,size,box,radius:size+4};
        pixels.push(pixel);
        drawCivilIcon(ctx,kind,x,y,size,ratio);
        if (wonder && zoom>=2.2 && candidates.length<14) candidates.push(pixel);
        if (focused) {
          ctx.beginPath();
          ctx.arc(x,y,size+4,0,Math.PI*2);
          ctx.strokeStyle='#f5d780';
          ctx.lineWidth=2;
          ctx.stroke();
        }
      }
      drawPlaques(ctx,candidates,blocked,width,bottom,zoom);
    },
    hit(point) {
      if (civil.hiddenAll) return null;
      return plaques.find(box=>boxContains(box,point))?.item ?? nearest(point,pixels,Infinity);
    }
  };
  return civil;
}

module.exports = { createCivil, civilDetail, civilLayers, drawCivilIcon, fuels,
  civilDisplayNames, civilDisplayName, civilNameMatches, civilFacilityType };
