'use strict';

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
const civil = {data:null, points:[], path:{}, active:new Set(), disabled:new Set(), pixels:[], loading:false, error:false};
const civilNaturalEarth='https://www.naturalearthdata.com/downloads/10m-cultural-vectors/';
const civilPowerSource='https://datasets.wri.org/dataset/globalpowerplantdatabase';
const civilHeritageSource='https://whc.unesco.org/en/list/';
const textHTML = value => String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const formatCivil = (value,unit) => value==null?'暂无数据':`${detailFormat.format(value)} ${unit}`;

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
  if (dashboardActive() && dashboard.topic==='facilities') renderDashboard();
  if (layer==='powerPlants') {
    preparePowerPlants();
    if (panelMode==='energy') renderEnergyPanel();
  }
  refreshCityArchive();
  queueDraw();
}

function drawCivilLines() {
  for (const type of ['road','rail']) {
    if (!strategyObjectVisible(type) || !civil.path[type]) continue;
    const {scale}=view;
    const local = scale/view.min>1.7;
    context.save();
    context.strokeStyle=type==='road'?'#e9b36ba0':'#d3c1f0bc';
    context.lineCap='round';
    context.lineJoin='round';
    if (type==='rail') context.setLineDash([2.6/scale,2.2/scale]);
    context.lineWidth=(local?1.1:.76)/scale;
    if (local) {
      context.globalAlpha=.58;
      context.stroke(civil.path[type].extra);
    }
    context.globalAlpha=1;
    context.stroke(civil.path[type].main);
    context.restore();
  }
}

function drawCivilPoints() {
  const {scale,width,height,x,y}=view;
  civil.pixels=[];
  if (!civil.points.length) return;
  const cell=scale/view.min>4?17:26;
  const occupied=new Set();
  context.save();
  const featured = cityArchive.focus?.kind==='facility' && civil.points.find(item=>String(item.id)===String(cityArchive.focus.id));
  const candidates = featured ? [featured,...civil.points.filter(item=>item!==featured)] : civil.points;
  for (const item of candidates) {
    const selected = item===featured && sidebar.classList.contains('is-open') && panelMode==='details';
    if ((!selected && !strategyObjectVisible(item.kind,item)) || (layer==='powerPlants' && item.kind==='power') ||
        (layer==='knowledgeSites' && Object.hasOwn(knowledgePlaceGroups,item.kind)) ||
        (layer==='universityResearch' && item.kind==='university')) continue;
    const px=x+item.position[0]*scale,py=y+item.position[1]*scale;
    if (px<0 || py<0 || px>width || py>height) continue;
    const key=Math.floor(px/cell)+','+Math.floor(py/cell);
    if (occupied.has(key) || !selected && strategyFlags.some(flag=>px>=flag.left-6&&px<=flag.right+6&&py>=flag.top-6&&py<=flag.bottom+6)) continue;
    occupied.add(key);
    const size=item.kind==='air'&&item.weight>=10000000?6.4:item.kind==='heritage'?5.7:4.9;
    civil.pixels.push({item,px,py});
    drawCivilIcon(item.kind,px,py,size);
    if (selected) {
      context.beginPath();
      context.arc(px,py,size+5,0,Math.PI*2);
      context.strokeStyle='#f5d780';
      context.lineWidth=2;
      context.stroke();
    }
  }
  context.restore();
}
function drawCivilIcon(kind,x,y,r) {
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

function hitCivil(point) {
  let result=null,nearest=115;
  for (const {item,px,py} of civil.pixels) {
    const d=(px-point.x)**2+(py-point.y)**2;
    if (d<nearest) { result=item;nearest=d; }
  }
  return result;
}
function civilTip(item) {
  if (item.kind==='air') return `${item.name} · ${formatCivil(item.metrics.passengers/10000,'万人次')}`;
  if (item.kind==='power') return `${item.name} · ${formatCivil(item.weight,'兆瓦')}`;
  return `${item.name} · ${civilLayers[item.kind].name}`;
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
  byId('object-title').textContent=item.name;
  byId('object-content').innerHTML=`<p>${civilLayers[item.kind].origin}</p>
    <dl class="detail-lines">${details.map(([name,val])=>`<div><dt>${name}</dt><dd>${textHTML(val)}</dd></div>`).join('')}</dl>
    ${parkDetails}<h3>来源</h3><ul>${objectSources(item).filter(([,url])=>typeof url==='string' && url.startsWith('https://')).map(([name,url])=>
      `<li><a href="${textHTML(url)}" target="_blank" rel="noopener noreferrer">${name}</a></li>`).join('')}</ul>`;
  byId('object-details').showModal();
}

function renderObjectSettings() {
  const form=byId('object-layers');
  if (!civil.data) {
    form.querySelector('#civil-layers').innerHTML=civil.error
      ? '<p role="status">地图对象载入失败。</p><button type="button" class="utility-button" data-civil-retry>重试</button>'
      : '<p role="status">正在载入地图对象。</p>';
    return;
  }
  form.querySelector('#civil-layers').innerHTML=Object.entries(civilLayers).map(([key,meta])=>
    `<button type="button" data-civil="${key}" aria-pressed="${strategyObjectVisible(key)}"><i style="--object-color:${meta.color}"></i>
    <span><strong>${meta.name}</strong><small>${meta.origin}</small></span>
    <span>${civil.data.counts[key]}${key==='road'||key==='rail'?' 段':' 处'}</span></button>`).join('');
  refreshObjectSearch();
}
function refreshObjectSearch() {
  const input=byId('object-search');
  const query=input.value.trim().toLowerCase();
  const matches=query && civil.data ? civil.points.filter(point=>
    [point.name,point.code,point.official_name].some(value=>value && value.toLowerCase().includes(query))).slice(0,10):[];
  byId('object-results').innerHTML=matches.length ? matches.map(item=>
    `<button type="button" data-civil-item="${textHTML(item.id)}"><strong>${textHTML(item.name)}</strong><small>${civilLayers[item.kind].name}</small></button>`).join(''):
    query&&civil.data?'<p>没有匹配的已收录对象。</p>':'';
}
function updateObjectButton() {
  byId('objects-button').classList.toggle('theme-active',Boolean(civil.active.size));
  byId('objects-button').setAttribute('aria-label',civil.active.size?`地图对象，已启用 ${civil.active.size} 类`:'地图对象');
}
function bindCivil() {
  byId('objects-button').addEventListener('click',()=>{
    renderObjectSettings();
    byId('objects-dialog').showModal();
    initializeCivil();
  });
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
    if (strategyObjectVisible(key)) {
      civil.active.delete(key);
      civil.disabled.add(key);
    } else {
      civil.active.add(key);
      civil.disabled.delete(key);
    }
    button.setAttribute('aria-pressed',String(strategyObjectVisible(key)));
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
    updateObjectButton();
    byId('objects-dialog').close();
    centerAt(...item.position,Math.max(view.scale,view.min*4.5),false);
    openCivilObject(item);
  });
}
