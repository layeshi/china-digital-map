'use strict';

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
const civil = {data:null, points:[], airHubs:[], path:{}, active:new Set(), disabled:new Set(), pixels:[], plaques:[],
  selected:null, hovered:null, loading:false, error:false};
const civilNaturalEarth='https://www.naturalearthdata.com/downloads/10m-cultural-vectors/';
const civilPowerSource='https://datasets.wri.org/dataset/globalpowerplantdatabase';
const civilHeritageSource='https://whc.unesco.org/en/list/';
const textHTML = value => String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const formatCivil = (value,unit) => value==null?'暂无数据':`${detailFormat.format(value)} ${unit}`;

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
  const {kind,name}=item;
  const mapped=civilDisplayNames[kind]?.get(name);
  if (mapped) return mapped;
  if (kind==='power') return name.replace(/\s+power (?:station|plant)$/i,'');
  if (kind==='station' && /^[\x20-\x7e]+ Railway Station$/i.test(name)) return name.replace(/ Railway Station$/i,' 站');
  return name;
}

function civilNameMatches(item,query) {
  return item.name.toLowerCase().includes(query) || civilDisplayName(item).toLowerCase().includes(query);
}

function civilFacilityType(item) {
  return (item.kind==='power' && powerFuels[item.fuel]?.[0]) || civilLayers[item.kind].name;
}

async function initializeCivil() {
  if (civil.data || civil.loading) return;
  civil.loading = true;
  civil.error = false;
  try {
    const embedded = byId('offline-civil').content.querySelector('script');
    if (embedded) civil.data=JSON.parse(embedded.textContent);
    else {
      const response=await fetch('assets/civil.json?v=38');
      if (!response.ok) throw new Error(`地图对象载入失败 ${response.status}`);
      civil.data=await response.json();
    }
    civil.points=[...civil.data.points].sort((a,b)=>{
      const priority={park:7,heritage:6,university:5,air:4,port:3,station:2,power:1};
      return priority[b.kind]-priority[a.kind] || b.weight-a.weight;
    });
    civil.airHubs=civil.points.filter(item=>item.kind==='air' && item.weight>=1e7);
    for (const [type,group] of Object.entries(civil.data.lines)) {
      civil.path[type]={main:new Path2D(group.main),extra:new Path2D(group.extra)};
    }
  } catch (error) {
    civil.data=null;
    civil.error=true;
    console.error(error);
  } finally {
    civil.loading=false;
  }
  initializeKnowledgeSites();
  if (byId('objects-dialog').open) renderObjectSettings();
  if (advisorCouncilVisible() && ['facilities','resources','culture'].includes(dashboard.topic)) renderDashboard();
  refreshAlmanacSites();
  if (layer==='powerPlants') {
    preparePowerPlants();
    if (panelMode==='energy') renderEnergyPanel();
  }
  refreshCityArchive();
  queueDraw();
}

function drawCivilLines(g=context,scale=view.scale) {
  const zoom=scale/view.min;
  const weight=Math.min(1.85,.55+zoom*.22);
  for (const type of ['road','rail']) {
    if (!strategyObjectVisible(type) || !civil.path[type]) continue;
    g.save();
    g.lineJoin='round';
    for (const tier of (view.scale/view.min>=1.7?['extra','main']:['main'])) {
      const path=civil.path[type][tier];
      const factor=weight*(tier==='main'?1:.65)/scale;
      g.globalAlpha=tier==='main'?1:.66;
      g.lineCap='round';
      g.strokeStyle=type==='road'?'#3b2e1c':'#352b25';
      g.lineWidth=factor*(type==='road'?2.9:2.05);
      g.stroke(path);
      g.strokeStyle=type==='road'?'#ede3c4':'#d8ccb0';
      g.lineWidth=factor*(type==='road'?1.8:1.53);
      g.stroke(path);
      if (type==='rail') {
        g.strokeStyle='#41362c';
        g.lineWidth=.52*factor;
        g.stroke(path);
        g.lineCap='butt';
        g.setLineDash([.78*factor,2.15*factor]);
        g.strokeStyle='#2c241b';
        g.lineWidth=2.8*factor;
        g.stroke(path);
        g.setLineDash([]);
      }
    }
    g.restore();
  }
}

function civilOverlapsCityCore(box) {
  return strategyCityCores.some(({x,y,rx,ry})=>{
    const dx=Math.max(0,box.left-x,x-box.right);
    const dy=Math.max(0,box.top-y,y-box.bottom);
    return (dx/rx)**2+(dy/ry)**2<1;
  });
}

function setCivilHover(item) {
  if (item===civil.hovered) return;
  civil.hovered=item;
  queueDraw();
}

function drawCivilPoints() {
  const {scale,width,height,x,y}=view;
  const zoom=scale/view.min;
  civil.pixels=[];
  civil.plaques=[];
  if (!civil.points.length) return;
  const closeZoom=zoom>4;
  const cell=closeZoom?26:28;
  const occupied=new Set();
  const cityWonders=new Set();
  const plaques=[];
  const archiveFocus=cityArchive.focus?.kind==='facility' && sidebar.classList.contains('is-open')
    && (panelMode==='details' || panelMode==='cityView')
    ? civil.points.find(item=>String(item.id)===String(cityArchive.focus.id)) : null;
  const featured=civil.selected??archiveFocus;
  const priority=new Set([featured,civil.hovered].filter(Boolean));
  const candidates=priority.size?[...priority,...civil.points.filter(item=>!priority.has(item))]:civil.points;
  const visibleHeight=mobile.matches&&!sidebar.hidden?sidebar.getBoundingClientRect().top-map.getBoundingClientRect().top:height;
  context.save();
  for (const item of candidates) {
    const selected=item===featured;
    const emphasized=priority.has(item);
    if ((!selected && !strategyObjectVisible(item.kind,item)) || (layer==='powerPlants' && item.kind==='power') ||
        (layer==='knowledgeSites' && Object.hasOwn(knowledgePlaceGroups,item.kind)) ||
        (layer==='universityResearch' && item.kind==='university')) continue;
    const px=x+item.position[0]*scale,py=y+item.position[1]*scale;
    if (px<0 || py<0 || px>width || py>visibleHeight) continue;
    const wonder=item.kind==='heritage'||item.kind==='park';
    const size=wonder?(zoom>=2.2?9.2:7.8):item.kind==='air'&&item.weight>=1e7?7.5:6.35;
    const pad=size+1;
    const box={left:px-pad,right:px+pad,top:py-pad,bottom:py+pad};
    const key=Math.floor(px/cell)+','+Math.floor(py/cell);
    if (strategyObstacles.some(obstacle=>mapBoxesOverlap(box,obstacle,2))) continue;
    if (!emphasized && (occupied.has(key) ||
        (closeZoom && civil.pixels.some(other=>(px-other.px)**2+(py-other.py)**2<cell**2)) ||
        strategyFlags.some(flag=>mapBoxesOverlap(box,flag,closeZoom?5:1)) ||
        civilOverlapsCityCore(box))) continue;
    if (wonder && zoom>=3 && layer==='terrain' && !civil.active.has(item.kind) && !emphasized) {
      const town=strategyFlags.find(flag=>{
        if (flag.city.tier<3 || Math.abs(flag.px-px)>65 || Math.abs(flag.py-py)>65) return false;
        const radius=cityArt.rise(flag.city)*.86;
        return Math.abs(flag.px-px)<radius && Math.abs(flag.py-py)<radius;
      });
      if (town && cityWonders.has(town.city)) continue;
      if (town) cityWonders.add(town.city);
    }
    occupied.add(key);
    civil.pixels.push({item,px,py,size});
    drawCivilIcon(item.kind,px,py,size);
    if (wonder && zoom>=2.2 && plaques.length<14) plaques.push({item,px,py,size});
    if (selected) {
      context.beginPath();
      context.arc(px,py,size+4,0,Math.PI*2);
      context.strokeStyle='#f5d780';
      context.lineWidth=2;
      context.stroke();
    }
  }
  context.font=`600 ${width<600?9:11}px "Songti SC","PingFang SC",serif`;
  context.textBaseline='middle';
  context.textAlign='center';
  for (const {item,px,py,size} of plaques) {
    const name=civilDisplayName(item);
    const w=Math.ceil(context.measureText(name).width)+12;
    const left=Math.round(px-w/2),top=Math.round(py+size+3),h=16;
    const box={item,left,top,right:left+w,bottom:top+h};
    if (left<4 || box.right>width-4 || box.bottom>visibleHeight-4 ||
        strategyFlags.some(flag=>mapBoxesOverlap(box,flag,closeZoom?5:4)) ||
        civilOverlapsCityCore(box) ||
        strategyObstacles.some(obstacle=>mapBoxesOverlap(box,obstacle,3)) ||
        civil.plaques.some(other=>mapBoxesOverlap(box,other,4)) ||
        civil.pixels.some(other=>other.item!==item && other.px>left-other.size && other.px<box.right+other.size &&
          other.py>top-other.size && other.py<box.bottom+other.size)) continue;
    civil.plaques.push(box);
    bannerArt.rounded(context,left,top,w,h,3,'#c8a764');
    bannerArt.rounded(context,left+1,top+1,w-2,h-2,2,'#20232bef');
    context.fillStyle='#ffeac0';
    context.fillText(name,left+w/2,top+h/2+.25);
  }
  context.restore();
}

function drawCivilIcon(kind,x,y,r) {
  const wonder=kind==='heritage'||kind==='park';
  const color=wonder?'#ffdf8c':civilLayers[kind].color;
  const sprite=atlasArt.getSprite('facility:'+kind+':'+r,view.ratio,[-r-2,-r-2,2*r+5,2*r+6],g=>{
    bannerArt.medallion(g,kind,0,0,r,color,wonder);
  });
  atlasArt.drawSprite(context,sprite,x,y);
}

function hitCivil(point) {
  const plaque=civil.plaques.find(({left,right,top,bottom})=>
    point.x>=left&&point.x<=right&&point.y>=top&&point.y<=bottom);
  if (plaque) return plaque.item;
  let result=null,nearest=Infinity;
  for (const {item,px,py,size} of civil.pixels) {
    const d=(px-point.x)**2+(py-point.y)**2;
    if (d<nearest && d<=(size+4)**2) { result=item;nearest=d; }
  }
  return result;
}
function civilTip(item) {
  const name=civilDisplayName(item);
  if (item.kind==='air') return `${name} · ${formatCivil(item.metrics.passengers/10000,'万人次')}`;
  if (item.kind==='power') return `${name} · ${civilFacilityType(item)} · ${formatCivil(item.weight,'兆瓦')}`;
  return `${name} · ${civilLayers[item.kind].name}`;
}

function objectSources(item) {
  if (item.kind==='air') return [
    ['民航机场生产统计',civil.data.airSources.throughput],
    ['机场公开坐标',civil.data.airSources.coordinates]
  ];
  if (item.kind==='port') return [['港口点位',item.point_source==='wpi'?civil.data.portPointSource:civilNaturalEarth],
    ...(item.metrics?[['2025 年港口吞吐量',civil.data.portSource]]:[])];
  if (item.kind==='power') return [['全球发电设施数据库（CC BY 4.0）',civilPowerSource]];
  if (item.kind==='park') {
    const plan=item.planning;
    return [
      ['国家公园总体规划'+(plan?' · '+plan.source.table:''),item.point_source+(plan?'#page='+plan.source.page:'')],
      ...(plan?[['总体规划分区图',item.point_source+'#page='+plan.source.figurePage]]:[]),
      ['国家林草局规划目录',civil.data.parkPlanning.source.url],
    ];
  }
  if (item.kind==='university') return [['第二轮“双一流”高校名单','https://www.moe.gov.cn/srcsite/A22/s7065/202202/t20220211_598710.html'],
    ['2026 年高校名录',atlasSources.universities.url],['代表点坐标（Wikidata，CC0）',item.point_source]];
  if (item.kind==='station') return [['GeoNames 记录（CC BY 4.0）',`https://www.geonames.org/${encodeURIComponent(item.code)}/`]];
  return [['世界遗产名录',`https://whc.unesco.org/en/list/${encodeURIComponent(item.code)}/`]];
}
function parkVisitorDetails(item) {
  const records=item.visitors??[];
  const plan=item.visitorPlan;
  if (!records.length&&!plan) return '';
  return `${records.length?`<section class="service-details-section">
    <h3>已公布客流</h3>
    ${records.map(record=>{
      const value=record.value.toLocaleString('zh-CN',{
        minimumFractionDigits:record.precision,maximumFractionDigits:record.precision
      });
      return `<div class="service-details-section">
        <p>${textHTML(record.period)} · ${textHTML(record.scope)}</p>
        <dl class="detail-lines"><div><dt>${textHTML(record.metric)}</dt>
        <dd>${record.relation==='over'?'超过 ':''}${value} ${textHTML(record.unit)}</dd></div></dl>
        <p class="profile-caption"><a href="${textHTML(record.source.url)}" target="_blank" rel="noopener noreferrer">${textHTML(record.source.title)}</a></p>
      </div>`;
    }).join('')}
  </section>`:''}${plan?`<details class="service-turnover"><summary>规划客流预测与容量</summary>
    <div class="crop-table-wrap"><table class="water-table"><caption>${textHTML(plan.scope)} · ${textHTML(plan.unit)}</caption>
      <thead><tr><th scope="col">年度</th><th scope="col">线路</th><th scope="col">预计访客</th><th scope="col">规划容量</th></tr></thead>
      <tbody>${plan.rows.map(row=>`<tr><th scope="row">${row.year}</th><td>${textHTML(row.route)}</td>
        <td>${textHTML(row.expected)}</td><td>${textHTML(row.capacity)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="profile-caption"><a href="${textHTML(plan.source.url)}" target="_blank" rel="noopener noreferrer">${textHTML(plan.source.title)}</a></p>
  </details>`:''}`;
}

function openCivilObject(item) {
  const details=[];
  const extra={coal:'煤',gas:'天然气',hydro:'水电',solar:'太阳能',wind:'风电',oil:'石油',
    biomass:'生物质',nuclear:'核能',waste:'废弃物',geothermal:'地热',other:'其他',cogeneration:'热电联产',storage:'储能'};
  if (item.kind==='air') {
    const m=item.metrics;
    details.push(['国际航协代码',item.code],['旅客吞吐量',formatCivil(m.passengers,'人次')],
      ['货邮吞吐量',formatCivil(m.cargo_mail_tonnes,'吨')],['飞机起降',formatCivil(m.movements,'架次')],
      ['旅客吞吐量排名',m.passenger_rank??'暂无数据']);
    if (m.hub_passengers) details.push(['国内航线旅客吞吐量',formatCivil(m.hub_passengers.domestic,'人次')],
      ['国际航线旅客吞吐量',formatCivil(m.hub_passengers.international,'人次')]);
  }
  if (item.kind==='port' && item.metrics) {
    const m=item.metrics;
    details.push(['口径',item.scope],['货物吞吐量',formatCivil(m.cargo_tonnes,'吨')],
      ['外贸货物吞吐量',formatCivil(m.foreign_trade_cargo_tonnes,'吨')],['集装箱吞吐量',formatCivil(m.container_teu,'标准箱')]);
  }
  if (item.kind==='power') details.push(['主要能源',extra[item.fuel.toLowerCase()]??item.fuel],
    ['名义装机容量',formatCivil(item.weight,'兆瓦')],['投运年',item.year??'暂无数据']);
  if (item.kind==='heritage') details.push(['列入年份',item.year],['遗产类型',({Cultural:'文化遗产',Natural:'自然遗产',Mixed:'文化与自然双重遗产'})[item.category]??item.category]);
  let parkDetails='';
  if (item.kind==='park') {
    const plan=item.planning;
    const squareKm=value=>detailFormat.format(value)+' 平方公里';
    const zone=(value,share)=>squareKm(value)+' · '+detailFormat.format(share)+'%';
    details.push(['规划期',civil.data.parkPlanning.period],['涉及地区',(plan?.provinces??item.provinces).join('、')],
      ['规划总面积',squareKm(plan?.areaKm2??item.area)],['点位口径',item.scope]);
    if (plan) {
      details.push(['核心保护区',zone(plan.coreKm2,plan.corePercent)],['一般控制区',zone(plan.generalKm2,plan.generalPercent)]);
      parkDetails=`<p class="profile-caption">${textHTML(plan.distribution)}</p>
        ${plan.parts?.length?`<h3>规划分项面积</h3><dl class="detail-lines">${plan.parts.map(row=>
          `<div><dt>${textHTML(row.name)}</dt><dd>${squareKm(row.areaKm2)}</dd></div>`).join('')}</dl>`:''}
        <p class="profile-caption">${textHTML(plan.areaNote??'面积与占比保留总体规划原表精度。')}</p>`;
    }
    parkDetails+=parkVisitorDetails(item);
  }
  if (item.kind==='university') details.push(['名录所在地',item.province+item.city.replace(item.province,'')],
    ['建设学科',item.disciplines],['点位口径','该校在公开地图上的代表点']);
  if (item.kind==='station') details.push(['名录口径','地名库中的站点或旧站名，服务状态、列车种类和客流暂无核实数据。']);
  details.push(['地图位置',`北纬 ${detailFormat.format(item.lat)}°，东经 ${detailFormat.format(item.lon)}°`]);
  const name=civilDisplayName(item);
  byId('object-title').textContent=name;
  byId('object-content').innerHTML=`<p>${civilLayers[item.kind].origin}</p>
    ${name!==item.name?`<p class="profile-caption">来源名称 · ${textHTML(item.name)}</p>`:''}
    <dl class="detail-lines">${details.map(([name,val])=>`<div><dt>${name}</dt><dd>${textHTML(val)}</dd></div>`).join('')}</dl>
    ${parkDetails}<h3>来源</h3><ul>${objectSources(item).filter(([,url])=>typeof url==='string' && url.startsWith('https://')).map(([name,url])=>
      `<li><a href="${textHTML(url)}" target="_blank" rel="noopener noreferrer">${name}</a></li>`).join('')}</ul>`;
  byId('object-details').showModal();
  civil.selected=item;
  queueDraw();
}

function civilLayerIcon(kind) {
  const strokes={
    road:'<path d="M4 21 9 3m11 18L15 3M12 5v3m0 3v3m0 3v3"/>',
    rail:'<path d="M6 21 9 3m9 18L15 3M7 7h10M7 12h10M5 17h14"/>',
    air:'<path d="M12 3v17M5 20l7-3 7 3m-15-7 8-5 8 5"/>',
    port:'<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M4 15c0 8 16 8 16 0m-16 0 3 2m13-2-3 2"/>',
    power:'<path d="m13 2-8 12h6l-1 8 9-12h-6z"/>',
    heritage:'<path d="m3 9 9-6 9 6zM6 11v7m6-7v7m6-7v7M3 21h18"/>',
    park:'<path d="m12 3-6 7h3l-5 6h16l-5-6h3zM12 16v5"/>',
    university:'<path d="m2 8 10-5 10 5-10 5zM6 11v6c3 3 9 3 12 0v-6m4-3v7"/>',
    station:'<rect x="6" y="3" width="12" height="15" rx="3"/><path d="M6 11h12m-9 7-3 3m9-3 3 3m-9-6h.01m6 0h.01"/>'
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24">${strokes[kind]}</svg>`;
}

function formatCivilLayerCount(kind,count) {
  const unit=kind==='road'||kind==='rail'?'段':kind==='university'?'所':'处';
  return `${profilePopulation.format(count)} ${unit}`;
}

function renderObjectSettings() {
  const form=byId('object-layers');
  byId('city-object-count').textContent=formatCivilLayerCount('city',strategyCities.size);
  if (!civil.data) {
    form.querySelector('#civil-layers').innerHTML=civil.error
      ? '<p role="status">地图对象载入失败。</p><button type="button" class="utility-button" data-civil-retry>重试</button>'
      : '<p role="status">正在载入地图对象。</p>';
    return;
  }
  form.querySelector('#civil-layers').innerHTML=Object.entries(civilLayers).map(([key,meta])=>
    `<button type="button" data-civil="${key}" aria-pressed="${strategyObjectVisible(key)}" title="${meta.origin}" style="--object-color:${meta.color}">
    ${civilLayerIcon(key)}<strong>${meta.name}</strong>
    <span class="object-count">${formatCivilLayerCount(key,civil.data.counts[key])}</span>
    <i class="object-switch" aria-hidden="true"></i></button>`).join('');
  refreshObjectSearch();
}
function refreshObjectSearch() {
  const input=byId('object-search');
  const query=input.value.trim().toLowerCase();
  const matches=query && civil.data ? civil.points.filter(point=>
    civilNameMatches(point,query) ||
    [point.code,point.official_name].some(value=>String(value??'').toLowerCase().includes(query))).slice(0,10):[];
  byId('object-results').innerHTML=matches.length ? matches.map(item=>
    `<button type="button" data-civil-item="${textHTML(item.id)}"><strong>${textHTML(civilDisplayName(item))}</strong><small>${civilFacilityType(item)}</small></button>`).join(''):
    query&&civil.data?'<p>没有匹配的已收录对象。</p>':'';
}
let objectLayerState='';
function updateObjectButton() {
  const visible=Object.keys(civilLayers).map(key=>strategyObjectVisible(key));
  const state=[citiesOn,strategyObjectsHidden,...visible].join();
  if (state===objectLayerState) return;
  objectLayerState=state;
  const count=Number(citiesOn)+visible.filter(Boolean).length;
  const button=byId('objects-button');
  byId('object-layer-count').textContent=count;
  button.classList.toggle('theme-active',visible.some(Boolean));
  button.setAttribute('aria-label',`地图对象，已启用 ${count} 类`);
  if (byId('objects-dialog').open) {
    for (const item of byId('civil-layers').querySelectorAll('[data-civil]')) {
      item.setAttribute('aria-pressed',String(strategyObjectVisible(item.dataset.civil)));
    }
  }
}

function positionObjectSettings() {
  const dialog=byId('objects-dialog');
  if (!dialog.open) return;
  const anchor=byId('objects-button').getBoundingClientRect();
  dialog.style.setProperty('--objects-right',`${Math.max(7,innerWidth-anchor.right)}px`);
  dialog.style.setProperty('--objects-bottom',`${innerHeight-anchor.top+8}px`);
  dialog.style.setProperty('--objects-top-limit',`${byId('home').closest('header').getBoundingClientRect().bottom+8}px`);
}

function bindCivil() {
  const button=byId('objects-button');
  const dialog=byId('objects-dialog');
  const anchorObserver=new ResizeObserver(positionObjectSettings);
  anchorObserver.observe(button.closest('.layer-bar'));
  window.addEventListener('resize',positionObjectSettings);
  byId('object-details').addEventListener('close',event=>{
    if (event.currentTarget.open) return;
    civil.selected=null;
    queueDraw();
  });
  button.addEventListener('click',()=>{
    if (dialog.open) { dialog.close(); return; }
    renderObjectSettings();
    dialog.show();
    positionObjectSettings();
    button.setAttribute('aria-expanded','true');
    initializeCivil();
  });
  dialog.addEventListener('close',()=>button.setAttribute('aria-expanded','false'));
  document.addEventListener('pointerdown',event=>{
    if (!dialog.open || dialog.contains(event.target) || button.contains(event.target)) return;
    dialog.close();
  },true);
  byId('object-search').addEventListener('input',refreshObjectSearch);
  byId('object-layers').addEventListener('click',event=>{
    if (event.target.closest('[data-civil-retry]')) {
      initializeCivil();
      renderObjectSettings();
      return;
    }
    const button=event.target.closest('[data-civil]');
    if (!button) return;
    const key=button.dataset.civil;
    const wasHidden=strategyObjectsHidden;
    if (strategyObjectVisible(key)) {
      civil.active.delete(key);
      civil.disabled.add(key);
    } else {
      civil.active.add(key);
      civil.disabled.delete(key);
      strategyObjectsHidden=false;
    }
    if (wasHidden) {
      renderObjectSettings();
      byId('civil-layers').querySelector(`[data-civil="${key}"]`)?.focus({preventScroll:true});
    } else button.setAttribute('aria-pressed',String(strategyObjectVisible(key)));
    updateObjectButton();
    queueDraw();
  });
  byId('object-results').addEventListener('click',event=>{
    const button=event.target.closest('[data-civil-item]');
    if (!button) return;
    const item=civil.points.find(point=>point.id===button.dataset.civilItem);
    if (!item) return;
    civil.active.add(item.kind);
    civil.disabled.delete(item.kind);
    strategyObjectsHidden=false;
    updateObjectButton();
    byId('objects-dialog').close();
    centerAt(...item.position,Math.max(view.scale,view.min*4.5),false);
    openCivilObject(item);
  });
}
