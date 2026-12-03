'use strict';

const advisors={
  people:{role:'司徒',name:'人口与科教',icon:'users',color:'#d89a80',metric:'population',blurb:'人口规模、十年增减与科教水平。'},
  economy:{role:'计相',name:'区域经济',icon:'coins',color:'#e2bc69',metric:'economy',blurb:'地区生产总值与七普就业行业结构。'},
  living:{role:'府尹',name:'生活与安居',icon:'home',color:'#8ec6ae',metric:'incomeAll',blurb:'城乡收入、居住条件与公共服务。'},
  facilities:{role:'通商令',name:'交通与枢纽',icon:'port',color:'#86c6df',site:'air',blurb:'机场、港口与铁路站点，按原表查看吞吐量。'},
  resources:{role:'工部尚书',name:'能源与资源',icon:'bolt',color:'#e3a46b',site:'power',blurb:'历史电厂装机、作物模型与已标绘矿业用地。'},
  land:{role:'舆图总管',name:'疆域与地貌',icon:'mountain',color:'#a9c481',metric:'forest',blurb:'按区划面积汇总土地覆盖，比较海拔与地表构成。'},
  culture:{role:'太史令',name:'奇观与人文',icon:'spark',color:'#d1a5d8',site:'heritage',blurb:'检索世界遗产、首批国家公园与“双一流”高校。'},
  explorer:{role:'制图师',name:'自由探索',icon:'compass',color:'#a5b4df',blurb:'选择两项指标，在散点图和筛选表之间联动。'}
};
const advisorHighlight={regionId:null,objectId:null};
const advisorState={culture:'heritage',echo:null,ranks:new Map(),points:null,
  economyBubbles:true,gdpBubbles:[],bubbleHover:null,powerFilter:{fuels:null,minMw:0}};
const advisorMapSync={snapshot:null,userOverride:false};
const advisorObjects={facilities:['air','port','rail'],resources:['power'],culture:['heritage','park','university']};
const advisorRowSelector='[data-dashboard-region],[data-advisor-region],[data-dashboard-object],[data-advisor-object]';

function advisorEmblem(meta) {
  const symbols={
    home:'<path d="m3 11 9-7 9 7M6 10v10h12V10m-8 10v-6h4v6"/>',
    port:'<circle cx="12" cy="5" r="2"/><path d="M12 7v13m-4-9h8M4 14c0 9 16 9 16 0"/>',
    bolt:'<path d="m13 3-8 11h6l-1 7 9-11h-6z"/>',
    compass:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>'
  };
  const symbol=symbols[meta.icon];
  return `<span class="advisor-emblem" style="--advisor-ink:${meta.color}">${symbol
    ?`<svg viewBox="0 0 24 24" aria-hidden="true">${symbol}</svg>`:icon(meta.icon)}</span>`;
}

function advisorCouncilVisible() {
  return dashboardActive() && !sidebar.hidden;
}

const countyAdvisorMetrics={
  population2022:'population2024',urbanization2022:'urbanization2024',
  economy:'gdp2024',gdpPerCapita:'gdpPerCapita2024',gdpGrowth:'gdpGrowth2024',
  retail:'retail2024',budgetRevenue:'budgetRevenue2024',budgetExpenditure:'budgetExpenditure2024',
  incomeAll:'incomeAll2024',incomeUrban:'incomeUrban2024',incomeRural:'incomeRural2024'
};

function advisorMetricKey(metric) {
  return geography.level==='county'?countyAdvisorMetrics[metric]??metric:metric;
}

function markAdvisorMapOverride() {
  if (advisorCouncilVisible()) advisorMapSync.userOverride=true;
}

function resetAdvisorMapSync(restore=true) {
  const {snapshot,userOverride}=advisorMapSync;
  advisorMapSync.snapshot=null;
  advisorMapSync.userOverride=false;
  advisorState.economyBubbles=true;
  advisorState.powerFilter={fuels:null,minMw:0};
  if (!restore || !snapshot || userOverride) return;
  civil.active=snapshot.activeObjects;
  civil.disabled=snapshot.disabledObjects;
  strategyObjectsHidden=snapshot.strategyObjectsHidden;
  if (layer!==snapshot.layer) setLayer(snapshot.layer,{render:false});
  updateObjectButton();
  if (byId('objects-dialog').open) renderObjectSettings();
}

function syncAdvisorTopic() {
  const {topic}=dashboard;
  const kinds=advisorObjects[topic];
  const next=topic==='council'?advisorMapSync.snapshot.layer:kinds?'terrain':advisorMetricKey(advisors[topic]?.metric);
  if (next && layer!==next) setLayer(next,{render:false});
  if (kinds) {
    for (const kind of kinds) {
      civil.active.add(kind);
      civil.disabled.delete(kind);
    }
    strategyObjectsHidden=false;
    updateObjectButton();
    if (byId('objects-dialog').open) renderObjectSettings();
  }
  clearHover();
}

function syncAdvisorPanel(syncTopic=false) {
  const open=advisorCouncilVisible();
  const workspace=sidebar.closest('.workspace');
  const dockChanged=workspace.classList.contains('with-advisors')!==open;
  sidebar.classList.toggle('advisors-open',open);
  workspace.classList.toggle('with-advisors',open);
  byId('open-advisors').setAttribute('aria-pressed',String(open));
  if (open) {
    advisorMapSync.snapshot??={layer,activeObjects:new Set(civil.active),disabledObjects:new Set(civil.disabled),strategyObjectsHidden};
    if (dashboard.topic!=='economy') advisorState.economyBubbles=true;
    if (dashboard.topic!=='resources') advisorState.powerFilter={fuels:null,minMw:0};
    if (syncTopic) syncAdvisorTopic();
  } else if (advisorMapSync.snapshot) {
    resetAdvisorMapSync();
    clearHover();
    setAdvisorHighlight(null);
  }
  if (dockChanged) resize();
  queueDraw();
}

function openAdvisors(topic) {
  const syncTopic=topic!=null || !advisorCouncilVisible();
  dashboard.topic=topic??dashboard.topic;
  explorer.mode='dashboard';
  explorer.hover=null;
  showPanel('explorer',true,{syncAdvisor:syncTopic});
}

function toggleAdvisors() {
  if (!atlas) return;
  if (advisorCouncilVisible()) closeSheet();
  else openAdvisors();
}

function advisorSwitcher() {
  const current=dashboard.topic;
  const meta=advisors[current];
  const name=item=>`${item.role} · ${item.name}`;
  return `<nav class="dashboard-topics advisor-rail" aria-label="顾问内阁">
      <button type="button" data-dashboard-topic="council" aria-pressed="${current==='council'}" title="内阁总览" aria-label="内阁总览">${advisorEmblem({icon:'council',color:'#ead093'})}</button>
      ${Object.entries(advisors).map(([key,item])=>`<button type="button" data-dashboard-topic="${key}" aria-pressed="${current===key}" title="${name(item)}" aria-label="${name(item)}">${advisorEmblem(item)}</button>`).join('')}
    </nav>
    <div id="advisor-map-echo" class="advisor-map-echo"></div>
    ${meta?`<header class="advisor-intro">${advisorEmblem(meta)}<div><small>${meta.role}</small><h3>${meta.name}</h3><p>${meta.blurb}</p></div></header>`:
    `<section class="advisor-directory" aria-label="内阁总览">${Object.entries(advisors).map(([key,item])=>`<button type="button" data-advisor-open="${key}">
      ${advisorEmblem(item)}<span><small>${item.role}</small><strong>${item.name}</strong><span>${item.blurb}</span></span></button>`).join('')}</section>`}`;
}

function advisorBox(title,note,content) {
  return `<section class="dash-card advisor-chart"><h3>${title}</h3><p class="dash-card-meta">${note}</p>${content}</section>`;
}

function advisorStack(parts,format) {
  const total=parts.reduce((sum,part)=>sum+part.value,0);
  if (!total) return '<p class="dash-empty">当前范围暂无数据。</p>';
  return `<div class="advisor-stack" role="img" aria-label="${textHTML(parts.map(part=>`${part.name} ${format(part.value)}`).join('，'))}">
    ${parts.map(({name,value,color})=>`<span style="--part:${value/total*100}%;--ink:${color}" title="${textHTML(name)} · ${format(value)} · ${profilePercent.format(value/total)}"></span>`).join('')}
    </div><ul class="advisor-stack-key">${parts.map(({name,value,color})=>`<li title="${format(value)}"><i style="--ink:${color}"></i>${textHTML(name)} <b>${profilePercent.format(value/total)}</b></li>`).join('')}</ul>`;
}

function advisorBars(rows,format) {
  if (!rows.length) return '<p class="dash-empty">当前范围暂无数据。</p>';
  const maximum=rows.reduce((max,row)=>Math.max(max,Math.abs(row.value)),0)||1;
  return `<ol class="advisor-bars">${rows.map(({name,value,region,object})=>`<li>
    ${region||object?`<button type="button" ${region?`data-advisor-region="${region}"`:`data-advisor-object="${textHTML(object)}"`}>`:'<div>'}
      <span>${textHTML(name)}</span><b>${format(value)}</b>
      <i style="--share:${Math.abs(value)/maximum*100}%" class="${value<0?'negative':''}" aria-hidden="true"></i>
    ${region||object?'</button>':'</div>'}</li>`).join('')}</ol>`;
}

function advisorRegionRows(valueOf) {
  return geography.visible.map(region=>({region:region.id,name:region.name,value:valueOf(region)}))
    .filter(row=>Number.isFinite(row.value)).sort((a,b)=>b.value-a.value||a.region-b.region);
}

function advisorPeople() {
  const spec=indicatorSpecs.population;
  const values=advisorRegionRows(region=>region.metrics[spec.property]);
  const low=values.at(-1)?.value;
  const high=values[0]?.value;
  let chart='<p class="dash-empty">当前范围暂无人口数据。</p>';
  if (values.length) {
    const bins=Array(high===low?1:12).fill(0);
    const step=(high-low)/bins.length;
    for (const {value} of values) bins[step?Math.min(bins.length-1,Math.floor((value-low)/step)):0]++;
    const max=Math.max(...bins);
    chart=`<svg class="advisor-histogram" viewBox="0 0 240 58" preserveAspectRatio="none" role="img" aria-label="常住人口分布，共 ${values.length} 个地区">
      <path d="M0 55H240" stroke="#a88b54"/>
      ${bins.map((count,i)=>{
        const width=240/bins.length,height=count/max*48;
        return `<rect x="${i*width+2}" y="${55-height}" width="${width-4}" height="${height}" rx="1"><title>${indicatorValue(Math.round(low+i*step),spec,true)} 至 ${indicatorValue(Math.round(low+(i+1)*step),spec,true)} · ${count} 个地区</title></rect>`;
      }).join('')}</svg>
      <div class="advisor-axis"><span>${indicatorValue(low,spec,true)}</span><span>${indicatorValue(high,spec,true)}</span></div>`;
  }
  const growth=advisorRegionRows(historicalPopulationGrowth);
  const rising=growth.filter(row=>row.value>0).slice(0,3);
  const falling=growth.filter(row=>row.value<0).slice(-3).reverse();
  return advisorBox('常住人口分布',`${indicatorYear(spec,geography.level)} · ${values.length} / ${geography.visible.length} 个地区`,chart)
    +advisorBox('十年人口变化',`2010–2020 年 · 两期有可比值 ${growth.length} 个地区`,
      `<div class="advisor-movers"><div><h4>增幅领先</h4>${advisorBars(rising,value=>cityGrowthFormat.format(value))}</div>
      <div><h4>降幅领先</h4>${advisorBars(falling,value=>cityGrowthFormat.format(value))}</div></div>`);
}

function advisorGDPValue(value,spec) {
  return value>=10000?`${formatTrillionYuan(value)} 万亿元`:indicatorValue(value,spec);
}

const advisorGDPColors=['#d69248','#e9bb62','#a9c78c','#68cba9'];

function advisorGDPPerPerson({metrics},gdp) {
  const county=geography.level==='county';
  const reported=county?metrics.gdpPerCapita2024:geography.level==='city'?metrics.gdpPerCapita:null;
  if (reported>0) return {value:reported,estimated:false};
  const population=county?metrics.population2024*10000:geography.level==='city'?metrics.population2022:null;
  const denominator=population>0?population:metrics.pop;
  return {value:denominator>0?gdp*1e8/denominator:null,estimated:true};
}

function advisorEconomy() {
  const {nationalIndustry,sample}=geography.censusProfile;
  const groups=[
    ['农业就业',employmentGroups.agricultureJobs,'#a8bd72'],
    ['制造业',employmentGroups.manufacturing,'#d9a671'],
    ['知识服务',employmentGroups.knowledgeJobs,'#84bdd8']
  ];
  const classified=new Set(groups.flatMap(([,indices])=>indices));
  groups.push(['其余行业',nationalIndustry.map((_,index)=>index).filter(index=>!classified.has(index)),'#817da2']);
  const shares=groups.map(([name,indices,color])=>({name,color,value:employmentShare(nationalIndustry,sample,indices)}))
    .filter(part=>Number.isFinite(part.value));
  const spec=indicatorSpecs[advisorMetricKey('economy')];
  const gdp=advisorRegionRows(region=>region.metrics[spec.property]);
  const maxGdp=gdp[0]?.value;
  advisorState.gdpBubbles=gdp.filter(row=>row.value>0).map(({region:id,value})=>{
    const region=getRegion(id);
    const perPerson=advisorGDPPerPerson(region,value);
    const tier=perPerson.value==null?-1:perPerson.value<50000?0:perPerson.value<100000?1:perPerson.value<150000?2:3;
    return {region,gdp:value,perPerson,radius:Math.max(4,Math.min(26,26*Math.sqrt(value/maxGdp))),
      color:advisorGDPColors[tier]??'#a9aaa3'};
  });
  const legend=`<div class="advisor-gdp-controls">
    <label><input type="checkbox" data-advisor-gdp-bubbles${advisorState.economyBubbles?' checked':''}>在地图叠加地区 GDP 气泡</label>
    <p class="dash-card-meta">圆面积表示 GDP · 填色表示人均 GDP（元）</p>
    <div class="advisor-gdp-key">${['< 5 万','5–10 万','10–15 万','≥ 15 万','暂无'].map((label,i)=>
      `<span><i style="--ink:${advisorGDPColors[i]??'#a9aaa3'}"></i>${textHTML(label)}</span>`).join('')}</div>
  </div>`;
  return advisorBox('全国就业行业构成',`2020 年七普长表 · 有行业记录 ${profilePopulation.format(sample)} 人`,
    advisorStack(shares,value=>profilePercent.format(value/100)))
    +advisorBox('地区生产总值领先',`${indicatorYear(spec,geography.level)} · 有值 ${gdp.length} 个地区`,
      legend+`<div class="advisor-gdp-list">${advisorBars(gdp,value=>advisorGDPValue(value,spec))}</div>`);
}

function advisorGDPBubblesVisible() {
  return advisorCouncilVisible() && dashboard.topic==='economy' && advisorState.economyBubbles && regionScopeReady();
}

function hitAdvisorGDPBubble(point) {
  if (!advisorGDPBubblesVisible()) return null;
  const {x,y,scale}=view;
  let nearest=null,distance=Infinity;
  for (const bubble of advisorState.gdpBubbles) {
    const d=(x+bubble.region.x*scale-point.x)**2+(y+bubble.region.y*scale-point.y)**2;
    if (d<=bubble.radius**2 && d<=distance) { nearest=bubble;distance=d; }
  }
  return nearest;
}

function setAdvisorBubbleHover(bubble) {
  const id=bubble?.region.id??null;
  if (id===advisorState.bubbleHover) return;
  advisorState.bubbleHover=id;
  map.classList.toggle('advisor-bubble-hover',id!==null);
  queueDraw();
}

function advisorGDPBubbleTip({region,gdp,perPerson}) {
  const spec=indicatorSpecs[advisorMetricKey('economy')];
  const perCapita=perPerson.value==null?'暂无数据':`${perPerson.estimated?'约 ':''}${profilePopulation.format(perPerson.value)} 元`;
  return `${region.name} · GDP ${advisorGDPValue(gdp,spec)} · 人均 GDP ${perCapita}`;
}

function drawAdvisorGDPBubbles() {
  if (!advisorGDPBubblesVisible()) return;
  const {x,y,scale,width,height}=view;
  const highlighted=advisorState.bubbleHover??Number(advisorHighlight.regionId);
  let hot=null;
  context.save();
  for (const bubble of advisorState.gdpBubbles) {
    const {region,radius}=bubble;
    const px=x+region.x*scale,py=y+region.y*scale;
    if (px+radius<0 || py+radius<0 || px-radius>width || py-radius>height) continue;
    if (region.id===highlighted) hot=bubble;
    else drawBubble(bubble,false);
  }
  if (hot) drawBubble(hot,true);
  context.restore();

  function drawBubble({region,radius,color},active) {
    const px=x+region.x*scale,py=y+region.y*scale;
    context.beginPath();
    context.arc(px,py,radius,0,Math.PI*2);
    context.fillStyle=color+(active?'de':'9e');
    context.fill();
    context.strokeStyle=active?'#fff3c5':'#f7ebbdcc';
    context.lineWidth=active?2:1;
    if (active) {
      context.shadowColor='#ffda87b0';
      context.shadowBlur=8*view.ratio;
    }
    context.stroke();
  }
}

function advisorLiving() {
  const county=geography.level==='county';
  const urban=indicatorSpecs[county?'incomeUrban2024':'incomeUrban'];
  const rural=indicatorSpecs[county?'incomeRural2024':'incomeRural'];
  const paired=geography.visible.filter(({metrics})=>Number.isFinite(metrics[urban.property])&&Number.isFinite(metrics[rural.property]));
  const median=spec=>dashboardQuantile(paired.map(({metrics})=>metrics[spec.property]).sort((a,b)=>a-b),.5);
  const rows=paired.length?[{name:'城镇居民',value:median(urban)},{name:'农村居民',value:median(rural)}]:[];
  return advisorBox('城乡居民人均可支配收入',`${indicatorYear(urban,geography.level)} · 同时有城乡记录的 ${paired.length} 个地区 · 地区等权中位数`,
    advisorBars(rows,value=>indicatorValue(value,urban)));
}

function advisorLand() {
  const kinds=[['forest','林地','#75a77b'],['cropland','耕地','#c4b773'],['built','城市用地','#d28b71'],['watercover','水面','#74b6d0']];
  const totals=kinds.map(([,name,color])=>({name,color,value:0}));
  let area=0;
  let covered=0;
  for (const {metrics} of geography.visible) {
    const values=kinds.map(([key])=>metrics[indicatorSpecs[key].property]);
    if (!(metrics.area>0) || !values.every(Number.isFinite)) continue;
    covered++;
    area+=metrics.area;
    values.forEach((value,index)=>totals[index].value+=metrics.area*value/100);
  }
  const remainder=area-totals.reduce((sum,part)=>sum+part.value,0);
  if (remainder>0) totals.push({name:'其他地表',color:'#a99c8a',value:remainder});
  return advisorBox('土地覆盖构成',`2020 年遥感估算 · ${covered} / ${geography.visible.length} 个地区四项齐全 · 按区划估算面积加权`,
    advisorStack(totals,value=>`${detailFormat.format(value)} 平方公里`));
}

function advisorCivilPoints() {
  if (!civil.data) return [];
  const parent=geography.parent;
  if (advisorState.points?.parent===parent) return advisorState.points.rows;
  const rows=parent?civil.data.points.filter(item=>advisorContains(parent,item.position)):civil.data.points;
  advisorState.points={parent,rows};
  return rows;
}

let advisorHitContext;
function advisorContains(region,[x,y]) {
  const [left,top,right,bottom]=region.bounds;
  if (x<left || x>right || y<top || y>bottom) return false;
  advisorHitContext??=document.createElement('canvas').getContext('2d');
  return advisorHitContext.isPointInPath(getRegionPath(region),x,y,'evenodd');
}

function advisorRailHubs() {
  const hubs=rail.nodes.filter(node=>!geography.parent||advisorContains(geography.parent,node.point))
    .map(node=>({name:node.name,region:node.id,value:new Set([...node.out.keys(),...node.in.keys()]).size}))
    .sort((a,b)=>b.value-a.value||a.region-b.region).slice(0,5);
  const note=rail.data?`${railDate()} · 按计划时刻表收录的有直达班次地区数，来回合并去重`
    :rail.error?'计划时刻表暂未载入。':'正在载入计划时刻表。';
  return advisorBox('铁路直达枢纽',note,rail.data?advisorBars(hubs,value=>`${value} 个地区`):'');
}

function advisorEnergy() {
  if (!civil.data) return advisorCivilLoading();
  const filter=advisorState.powerFilter;
  const plants=advisorCivilPoints().filter(item=>item.kind==='power');
  const filtered=plants.filter(item=>civilPowerMatches(item,filter));
  const totals=new Map();
  const capacities=new Map();
  for (const {fuel,weight} of plants) {
    const total=totals.get(fuel)??{count:0,mw:0};
    total.count++;
    if (Number.isFinite(weight) && weight>0) total.mw+=weight;
    totals.set(fuel,total);
  }
  for (const {fuel,weight} of filtered) {
    if (Number.isFinite(weight) && weight>0) capacities.set(fuel,(capacities.get(fuel)??0)+weight);
  }
  const format=value=>formatCivil(value,'MW');
  const breakdown=[...totals].map(([fuel,{count,mw}])=>{
    const [name,color]=advisorFuelLabel(fuel);
    return {fuel,name,color,count,mw,value:capacities.get(fuel)??0};
  }).sort((a,b)=>b.mw-a.mw);
  const presets=Object.entries(advisorPowerPresets).map(([key,{label,fuels}])=>{
    const active=filter.fuels===fuels||Boolean(filter.fuels&&fuels&&
      filter.fuels.size===fuels.size&&[...fuels].every(fuel=>filter.fuels.has(fuel)));
    return `<button type="button" data-advisor-power-preset="${key}" aria-pressed="${active}">${label}</button>`;
  }).join('');
  const chips=breakdown.map(({fuel,name,color,count,mw})=>`<button type="button" data-advisor-fuel="${textHTML(fuel)}"
      aria-pressed="${filter.fuels===null||filter.fuels.has(fuel)}" style="--ink:${color}"><span><i></i>${textHTML(name)}</span>
      <small>${profilePopulation.format(count)} 座 · ${format(mw)}</small></button>`).join('');
  const controls=`<div class="advisor-power-presets" role="group" aria-label="能源筛选预设">${presets}</div>
    <div class="advisor-power-chips" role="group" aria-label="按主要能源筛选">${chips}</div>
    <label class="advisor-power-min">最低装机阈值
      <select data-advisor-power-min>${[0,100,500,1000].map(value=>`<option value="${value}"${filter.minMw===value?' selected':''}>
        ${value?'≥ '+format(value):'全部'}</option>`).join('')}</select></label>
    <p class="dash-card-meta" role="status">显示 ${profilePopulation.format(filtered.length)} / ${profilePopulation.format(plants.length)} 座电厂</p>`;
  const leaders=filtered.filter(item=>Number.isFinite(item.weight)&&item.weight>0)
    .sort((a,b)=>b.weight-a.weight).slice(0,5).map(item=>{
    const name=civilDisplayName(item);
    return {name:/\p{Script=Han}/u.test(name)?name:`${name} · ${civilFacilityType(item)}`,value:item.weight,object:item.id};
  });
  return advisorBox('历史电厂名义装机容量','WRI 2021 年发布清单 · 按主要能源归类',
    controls+`<div data-advisor-fuel-stack>${advisorStack(breakdown.filter(fuel=>fuel.value>0),format)}</div>`)
    +advisorBox('历史电厂装机前五',geographyName(),advisorBars(leaders,format));
}

const advisorPowerPresets={
  all:{label:'全部',fuels:null},
  clean:{label:'清洁能源',fuels:new Set(['Hydro','Wind','Solar','Nuclear','Biomass','Geothermal','Wave','Tidal'])},
  thermal:{label:'仅火电',fuels:new Set(['Coal','Gas','Oil','Petcoke'])}
};

function advisorFuelLabel(fuel) {
  const labels={Solar:'光伏',Gas:'燃气',Nuclear:'核电',Oil:'燃油',Biomass:'生物质',Petcoke:'石油焦'};
  return [labels[fuel]??powerFuels[fuel]?.[0]??(fuel||'未标注能源'),powerFuels[fuel]?.[1]??'#9b9b91'];
}

function activeAdvisorPowerFilter() {
  return advisorCouncilVisible() && dashboard.topic==='resources'?advisorState.powerFilter:null;
}

function updateAdvisorPowerFilter(fuels,minMw) {
  advisorState.powerFilter={fuels,minMw};
  clearHover();
  renderDashboard();
  queueDraw();
}

function advisorCivilLoading() {
  return civil.error
    ?'<p class="dash-empty">地图设施数据暂未载入。 <button type="button" class="utility-button" data-advisor-retry>重试</button></p>'
    :'<p class="dash-empty">正在载入地图设施数据。</p>';
}

function advisorCulture() {
  if (!civil.data) return advisorCivilLoading();
  const kinds=['heritage','park','university'];
  const groups=new Map(kinds.map(kind=>[kind,[]]));
  for (const item of advisorCivilPoints()) groups.get(item.kind)?.push(item);
  const current=advisorState.culture;
  const tabs=kinds.map(kind=>`<button type="button" data-advisor-culture="${kind}" aria-pressed="${kind===current}">
    ${civilLayerIcon(kind)}<span>${civilLayers[kind].name}<b>${formatCivilLayerCount(kind,groups.get(kind).length)}</b></span></button>`).join('');
  const points=groups.get(current).sort((a,b)=>civilDisplayName(a).localeCompare(civilDisplayName(b),'zh-CN'));
  return advisorBox('奇观与人文名录',civilLayers[current].origin,`<div class="advisor-culture-tabs" aria-label="地标类别">${tabs}</div>
    <ul class="advisor-sites">${points.map(item=>`<li><button type="button" data-advisor-object="${textHTML(item.id)}">${textHTML(civilDisplayName(item))}${icon('pins')}</button></li>`).join('')}</ul>
    ${points.length?'':'<p class="dash-empty">当前范围暂无收录点位。</p>'}`);
}

function advisorSummary() {
  const sections={people:advisorPeople,economy:advisorEconomy,living:advisorLiving,
    land:advisorLand,resources:advisorEnergy,culture:advisorCulture};
  return sections[dashboard.topic]?.()??'';
}

function advisorRankMetric() {
  const meta=advisors[dashboard.topic];
  if (!meta) return null;
  if (meta.metric) {
    const spec=indicatorSpecs[advisorMetricKey(meta.metric)];
    return {name:spec.name,rows:advisorRegionRows(region=>region.metrics[spec.property]),
      format:value=>meta.metric==='economy'?advisorGDPValue(value,spec):indicatorValue(value,spec,true)};
  }
  if (!civil.data) return null;
  const regions=geography.visible;
  const counts=new Map(regions.map(({id})=>[id,0]));
  for (const item of advisorCivilPoints()) {
    if (item.kind!==meta.site) continue;
    if (meta.site==='power' && (!(Number.isFinite(item.weight)&&item.weight>0) ||
        !civilPowerMatches(item,advisorState.powerFilter))) continue;
    const region=regions.find(region=>advisorContains(region,item.position));
    if (region) counts.set(region.id,counts.get(region.id)+(meta.site==='power'?item.weight:1));
  }
  return {name:meta.site==='power'?'历史名录装机容量':`收录${civilLayers[meta.site].name}`,
    rows:advisorRegionRows(region=>counts.get(region.id)),
    format:value=>formatCivil(value,meta.site==='power'?'兆瓦':'处')};
}

function prepareAdvisorEcho() {
  const metric=advisorRankMetric();
  advisorState.metric=metric;
  let position=0,rank=0,previous;
  advisorState.ranks=new Map((metric?.rows??[]).map(({region,value})=>{
    position++;
    if (value!==previous) rank=position;
    previous=value;
    return [region,{value,rank}];
  }));
  setAdvisorMapEcho(geography.visible.find(region=>region.id===advisorState.echo),true);
}

function setAdvisorMapEcho(region,force=false) {
  const status=byId('advisor-map-echo');
  const id=region?.id??null;
  if (!status || (!force && advisorState.echo===id)) return;
  const previous=advisorState.echo;
  advisorState.echo=id;
  const metric=advisorState.metric;
  const entry=advisorState.ranks.get(id);
  status.textContent=region
    ?`地图悬停 · ${region.name}${metric?` · ${metric.name} ${entry?`${metric.format(entry.value)} · #${entry.rank} / ${advisorState.ranks.size}`:'暂无数据'}`:''}`
    :'移到地图上的地区，查看指标与排名';
  const linkedRows=value=>panelBody.querySelectorAll(`[data-advisor-region="${value}"],[data-dashboard-region="${value}"]`);
  if (previous!=null) for (const row of linkedRows(previous)) row.classList.remove('map-linked');
  if (id!=null) for (const row of linkedRows(id)) row.classList.add('map-linked');
}

function setAdvisorHighlight(row) {
  const regionId=row?.dataset.advisorRegion??row?.dataset.dashboardRegion??null;
  const objectId=row?.dataset.advisorObject??row?.dataset.dashboardObject??null;
  if (regionId===advisorHighlight.regionId && objectId===advisorHighlight.objectId) return;
  Object.assign(advisorHighlight,{regionId,objectId});
  queueDraw();
}

function drawAdvisorRegionHighlight() {
  if (!advisorCouncilVisible()) return;
  const region=getRegion(advisorState.bubbleHover??advisorHighlight.regionId);
  if (!region) return;
  const path=getRegionPath(region);
  context.save();
  context.fillStyle='#ffdb7b32';
  context.fill(path,'evenodd');
  context.shadowColor='#ffbf45';
  context.shadowBlur=8*view.ratio;
  context.lineWidth=2.2/view.scale;
  context.strokeStyle='#ffdc83';
  context.stroke(path);
  context.restore();
}

function drawAdvisorObjectHighlight() {
  if (!advisorCouncilVisible() || !advisorHighlight.objectId) return;
  const item=civil.points.find(item=>item.id===advisorHighlight.objectId);
  if (!item) return;
  const [x,y]=item.position;
  context.save();
  context.translate(view.x+x*view.scale,view.y+y*view.scale);
  context.beginPath();
  context.arc(0,0,13,0,Math.PI*2);
  for (let i=0;i<4;i++) {
    context.moveTo(10,0);
    context.lineTo(18,0);
    context.rotate(Math.PI/2);
  }
  context.strokeStyle='#ffe291';
  context.lineWidth=2;
  context.shadowColor='#ffbe44';
  context.shadowBlur=9*view.ratio;
  context.stroke();
  context.restore();
}

function bindAdvisors() {
  byId('open-advisors').addEventListener('click',toggleAdvisors);
  let pointerRow=null;
  let focusRow=null;
  const find=node=>{const row=node?.closest?.(advisorRowSelector);return row?.isConnected?row:null;};
  const sync=()=>setAdvisorHighlight(advisorCouncilVisible()?find(pointerRow)??find(focusRow):null);
  panelBody.addEventListener('pointerover',event=>{pointerRow=find(event.target);sync();});
  panelBody.addEventListener('pointerout',event=>{pointerRow=find(event.relatedTarget);sync();});
  panelBody.addEventListener('focusin',event=>{focusRow=find(event.target);sync();});
  panelBody.addEventListener('focusout',event=>{focusRow=find(event.relatedTarget);sync();});
}
