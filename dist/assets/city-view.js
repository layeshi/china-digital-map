'use strict';

const cityViewState={active:false,regionId:null,tab:'citizens',peerId:null,sites:null};
const cityViewTabs={citizens:'市民',districts:'产业',economy:'经济',sites:'设施',compare:'对比'};
const cityGrowthFormat=new Intl.NumberFormat('zh-CN',{
  style:'percent',signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2
});
const cityFigurePercent=new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:2});
const cityFigureColors=['#91bbd1','#ddb46f','#aa9bc9','#6ab8a6','#9bbc72','#d88a6e','#bfafe0'];
const cityIndicator=key=>({
  name:indicatorSpecs[key].name,
  value:region=>region.metrics[indicatorSpecs[key].property],
  format:value=>indicatorValue(value,indicatorSpecs[key]),
  year:region=>indicatorYear(indicatorSpecs[key],region.level)
});

function historicalPopulationGrowth(region) {
  const [before,after]=region.profile?.populationHistory??[];
  return Number.isFinite(before)&&before>0&&Number.isFinite(after)&&after>0?after/before-1:null;
}

const cityRankMetrics={
  population:{...cityIndicator('population'),short:'常住人口',format:value=>indicatorValue(value,indicatorSpecs.population,true)},
  gdp:{...cityIndicator('economy'),short:'地区生产总值',
    format:value=>indicatorValue(value,indicatorSpecs.economy,true),samePeriod:true},
  perCapita:{name:'人均 GDP',short:'人均 GDP',
    value:({metrics:{gdp,pop}})=>Number.isFinite(gdp)&&pop>0?gdp*1e8/pop:null,
    format:value=>detailFormat.format(Math.round(value))+' 元',
    year:region=>indicatorYear(indicatorSpecs.economy,region.level).split(' · ')[0]+' GDP ÷ 2020 年人口',samePeriod:true},
  growth:{name:'十年人口增速',short:'十年增速',value:historicalPopulationGrowth,format:value=>cityGrowthFormat.format(value),
    year:()=> '2010–2020 年'}
};
const cityCitizenMetrics={
  schooling:cityIndicator('schooling'),
  higher:{...cityIndicator('higher'),name:'大专及以上比重'},
  outOfProvinceHukouPct:{...cityIndicator('outOfProvinceHukouPct'),name:'省外户籍比重'},
  urban:{...cityIndicator('urban'),name:'城镇化率'}
};
const cityEconomyMetrics=Object.fromEntries([
  'incomeAll','incomeUrban','incomeRural','housing','cars','beds','commuteMeanTime2024','commuteTransit452024','pm25Observed2025'
].map(key=>[key,cityIndicator(key)]));
const cityMedianMetrics={...cityRankMetrics,...cityCitizenMetrics,...cityEconomyMetrics};
const cityMedianValues=new Map();
let cityMedianLoad=null;

function cityViewRegion() {
  return cityViewState.active?getRegion(cityViewState.regionId):null;
}

function setCityView(region,tab='citizens',peer=null) {
  if (!region) cancelMapCamera();
  Object.assign(cityViewState,{active:Boolean(region),regionId:region?.id??null,
    tab:Object.hasOwn(cityViewTabs,tab)?tab:'citizens',peerId:peer?.id??null,sites:null});
  sidebar.classList.toggle('city-view-open',Boolean(region));
  map.classList.toggle('city-view-active',Boolean(region));
  byId('city-view-focus').hidden=!region;
  byId('city-view-focus-name').textContent=region?.name??'';
}

function openCityView(region,{tab='citizens',locate=false}={}) {
  if (!strategyCities.has(region?.id)) return;
  if (locate) setRegionScope(region);
  selected={type:'region',index:region.id};
  if (cityArchive.region!==region.id) {
    Object.assign(cityArchive,{region:region.id,focus:null,previous:null,returnView:null});
    cityArchive.open.clear();
  }
  if (layer!=='terrain') setLayer('terrain');
  setCityView(region,tab);
  showPanel('cityView');
  fitRegion(region,.76,true,true);
  panelBody.querySelector('[data-city-view-exit]')?.focus({preventScroll:true});
  scheduleViewHistory(true);
}

function exitCityView() {
  if (!cityViewState.active) return;
  showPanel('details');
  panelBody.querySelector('[data-open-city-view]')?.focus({preventScroll:true});
  scheduleViewHistory(true);
}

function cityViewLaunch(region) {
  return strategyCities.has(region.id)?`<button type="button" class="city-view-launch" data-open-city-view="${region.id}">
    ${icon('hex')}<span>进入城市视角</span><span aria-hidden="true">›</span></button>`:'';
}

function renderCityView() {
  const region=cityViewRegion();
  const city=strategyCities.get(region?.id);
  if (!city) return;
  if (!cityViewState.sites) cacheCityViewSites(region);
  const pop=cityRankMetrics.population.value(region);
  const province=namedAncestors(region)[0];
  const subtitle=province?.name??(municipalities.has(region.id)?'直辖市':levelLabels[region.level]);
  const ranks=Object.entries(cityRankMetrics).flatMap(([key,metric])=>{
    const value=metric.value(region);
    if (!Number.isFinite(value)) return [];
    const candidates=[...strategyCities.values()].map(({region})=>metric.value(region)).filter(Number.isFinite);
    const rank=1+candidates.filter(other=>other>value).length;
    return [{key,metric,value,rank,total:candidates.length}];
  });
  panelBody.innerHTML=`<header class="cv-header">
    <button type="button" class="cv-back" data-city-view-exit>‹ 返回地点档案</button>
    <div class="cv-title">${Number.isFinite(pop)?`<div class="cv-crest" title="${profilePopulation.format(pop)} 人">
      <span>${pop>=10000?profilePopulation.format(pop/10000)+'万':profilePopulation.format(pop)}</span></div>`:''}
      <div><h2>${textHTML(region.name)}</h2><div class="cv-subtitle"><span>${textHTML(subtitle)}</span>
        ${city.banner.archetype?`<span class="cv-archetype" style="--cv-accent:${cityIndustryGroups[city.group].color}">${city.banner.archetype}</span>`:''}</div></div>
    </div>
    ${ranks.length?`<ul class="cv-ranks" aria-label="全国城市排名">${ranks.map(({key,metric,value,rank,total})=>
      `<li class="cv-rank ${rank<=10?'gold':rank<=50?'silver':'bronze'}" data-city-rank="${key}" title="#${rank} / ${total} · ${metric.year(region)}">
        <b class="cv-medal">#${rank}</b><span>${metric.short}</span><strong>${metric.format(value)}</strong></li>`).join('')}</ul>
      <p class="cv-note">全国有数据的收录城市 · ${ranks.some(item=>item.key==='gdp')?'GDP 年份依区划口径 · ':''}七普人口</p>`:''}
  </header>
  <div class="cv-tabs" role="tablist" aria-label="城市视角资料">${Object.entries(cityViewTabs).map(([key,label])=>
    `<button type="button" role="tab" id="city-tab-${key}" data-city-view-tab="${key}" aria-controls="city-view-content"
      aria-selected="${key===cityViewState.tab}" tabindex="${key===cityViewState.tab?0:-1}">${label}</button>`).join('')}</div>
  <section class="cv-content" id="city-view-content" role="tabpanel" tabindex="0"></section>`;
  renderCityViewContent();
  requestCityArchive();
}

function renderCityViewContent() {
  const region=cityViewRegion();
  const host=byId('city-view-content');
  if (!region || !host) return;
  host.setAttribute('aria-labelledby','city-tab-'+cityViewState.tab);
  host.innerHTML=cityViewPanels[cityViewState.tab](region);
  paintCityMedians();
}

function cityMetricCards(region,metrics,withYear=false) {
  return Object.entries(metrics).map(([key,metric])=>{
    const amount=metric.value(region);
    if (!Number.isFinite(amount)) return '';
    return `<div class="cv-metric"><small>${metric.name}</small><strong>${metric.format(amount)}</strong>
      ${withYear?`<small>${metric.year(region)}</small>`:''}<small data-city-median="${key}" hidden></small></div>`;
  }).join('');
}

function paintCityMedians() {
  const region=cityViewRegion();
  const fields=panelBody.querySelectorAll('[data-city-median]');
  if (!region||!fields.length) return;
  if (!cityMedianLoad) {
    const blocks=[...new Set([...strategyCities.values()].map(({region})=>region.block).filter(Boolean))];
    const load=async()=>{
      for (let start=0;start<blocks.length;start+=regionBlockBatchSize) {
        const batch=blocks.slice(start,start+regionBlockBatchSize);
        const results=await Promise.allSettled(batch.map(loadRegionBlock));
        if (results.some(item=>item.status==='rejected')) return false;
      }
      return true;
    };
    cityMedianLoad=load().then(complete=>{
      if (!complete) { cityMedianLoad=null; return; }
      for (const [key,metric] of Object.entries(cityMedianMetrics)) {
        const groups=new Map();
        for (const {region} of strategyCities.values()) {
          const value=metric.value(region);
          if (!Number.isFinite(value)) continue;
          const group=cityMedianKey(key,metric,region);
          if (!groups.has(group)) groups.set(group,[]);
          groups.get(group).push(value);
        }
        for (const [group,samples] of groups) {
          samples.sort((a,b)=>a-b);
          const mid=Math.floor(samples.length/2);
          cityMedianValues.set(group,{value:(samples[mid]+samples[Math.floor((samples.length-1)/2)])/2,count:samples.length});
        }
      }
      paintCityMedians();
    });
  }
  for (const field of fields) {
    const key=field.dataset.cityMedian;
    const metric=cityMedianMetrics[key];
    const sample=cityMedianValues.get(cityMedianKey(key,metric,region));
    if (!sample) continue;
    const median=sample.value;
    const current=metric.value(region);
    const formatted=metric.format(median);
    const arrow=metric.format(current)===formatted?'≈':current>median?'▲':'▼';
    field.className=arrow==='▲'?'cv-above':arrow==='▼'?'cv-below':'';
    field.textContent=`${arrow} ${metric.samePeriod?'同年':''}城市中位 ${formatted}`;
    field.title=`全国有数据的收录城市 · ${sample.count} 个`;
    field.hidden=false;
  }
}

function cityMedianKey(key,metric,region) {
  return metric.samePeriod?key+'|'+metric.year(region).split(' · ')[0]:key;
}

function figureRow(title,labels,counts,size,total) {
  if (counts?.length!==labels.length || !counts.every(n=>Number.isFinite(n)&&n>=0)) return '';
  const sum=counts.reduce((a,b)=>a+b,0);
  if (sum<=0 || total!=null&&total!==sum) return '';
  const portions=counts.map((count,index)=>{
    const quota=count/sum*size;
    return {index,quota,slots:Math.floor(quota)};
  });
  const remaining=size-portions.reduce((n,item)=>n+item.slots,0);
  [...portions].sort((a,b)=>(b.quota-b.slots)-(a.quota-a.slots)||a.index-b.index)
    .slice(0,remaining).forEach(item=>item.slots++);
  return `<section class="cv-figure-card"><h3>${title}<small> · ${profilePopulation.format(sum)} 人</small></h3>
    <div class="cv-figures" aria-hidden="true">${portions.map(({index,slots})=>`
      <svg viewBox="0 0 16 26" class="cv-person" style="color:${cityFigureColors[index]}"><use href="#i-city-person"/></svg>`.repeat(slots)).join('')}</div>
    <div class="cv-composition" aria-hidden="true">${counts.map((count,index)=>
      `<i style="width:${100*count/sum}%;background:${cityFigureColors[index]}"></i>`).join('')}</div>
    <ul class="cv-figure-legend">${labels.map((label,index)=>`<li style="--swatch:${cityFigureColors[index]}">
      <span>${label}</span><b title="${profilePopulation.format(counts[index])} 人">${cityFigurePercent.format(counts[index]/sum)}</b></li>`).join('')}</ul></section>`;
}

function cityStandout(region) {
  const signature=strategyCities.get(region.id)?.signature;
  const growth=historicalPopulationGrowth(region);
  if (signature) {
    return `<aside class="cv-standout">${icon('spark')}<div><small>特色行业</small><strong>${textHTML(signature.short)}</strong>
      <p>本地就业样本占比为全国的 <b>×${profileRatio.format(signature.quotient)}</b> · 2020 年七普长表</p></div></aside>`;
  }
  if (growth>0 && strategyCityOrder.filter(({region:other})=>historicalPopulationGrowth(other)>growth).length<10) {
    return `<aside class="cv-standout">${icon('chart')}<div><small>人口变化</small><strong>十年人口增速进入前十</strong>
      <p>2010–2020 年常住人口 ${cityGrowthFormat.format(growth)}</p></div></aside>`;
  }
  return '';
}

function cityCitizens(region) {
  const {occupations,occupationSample,age,education}=region.profile??{};
  const cards=cityMetricCards(region,cityCitizenMetrics);
  const rows=[
    figureRow('职业结构',['机构负责人','专业技术','办事人员','社会与生活服务','农林牧渔','生产制造','其他'],occupations,20,occupationSample),
    figureRow('年龄世代',['0–14 岁','15–64 岁','65 岁及以上'],age,12),
    figureRow('学历层次',['大专','本科及以上','高中','初中及以下'],education?.length===7?
      [education[5],education[6],education[4],education.slice(0,4).every(Number.isFinite)?education.slice(0,4).reduce((a,b)=>a+b,0):null]:null,12)
  ].join('');
  return `${cards?`<div class="cv-kpis">${cards}</div>`:''}${cityStandout(region)}${rows}
    ${cards||rows?'<p class="cv-note">2020 年七普 · 职业结构采用长表，图例显示各组实际占比。</p>':
      '<p class="no-stat">该城市暂无可展示的市民统计。</p>'}`;
}

const cityIndustryIcons={farm:'wheat',resources:'spark',industry:'gear',commerce:'building',knowledge:'flask',services:'users'};
function cityDistricts(region) {
  const rows=profileIndustryRows(region.profile??{});
  if (!rows.length) return '<p class="no-stat">该城市暂无七普行业分项。</p>';
  const specialists=rows.filter(row=>row.quotient>=1.25&&row.count>=100&&row.share>=.03)
    .sort((a,b)=>b.quotient-a.quotient).slice(0,3);
  const maximum=Math.max(...rows.map(row=>Math.max(row.share??0,row.baseline??0)));
  const card=row=>{
    const group=Object.keys(cityIndustryIcons).find(key=>cityIndustryGroups[key].indices.includes(row.index));
    const lq=Number.isFinite(row.quotient)?`<b class="cv-lq${row.quotient>=1.25?' specialized':''}"
      title="本地占比 ÷ 全国占比">×${profileRatio.format(row.quotient)}</b>`:'';
    return `<li class="cv-industry" style="--cv-accent:${cityIndustryGroups[group].color}">
      <div>${icon(cityIndustryIcons[group])}<span title="${textHTML(row.name)}">${textHTML(row.short)}</span>${lq}</div>
      <div class="cv-industry-values"><span>${row.share==null?'暂无列值':'本地 '+profilePercent.format(row.share)}</span>
        <small>全国 ${profilePercent.format(row.baseline)}</small></div>
      <div class="cv-meter">${row.share==null?'':`<i style="width:${row.share/maximum*100}%"></i>`}
        <mark style="left:${row.baseline/maximum*100}%"></mark></div></li>`;
  };
  return `${specialists.length?`<h3 class="cv-section-title">特色产业</h3><ul class="cv-specialists">${specialists.map(card).join('')}</ul>`:''}
    <h3 class="cv-section-title">全部行业</h3><p class="cv-note">2020 年七普长表 · 按本地占比排序 · 金线表示全国占比</p>
    <ul class="cv-industries">${rows.map(card).join('')}</ul>`;
}

function cityEconomy(region) {
  const cards=cityMetricCards(region,{gdp:cityRankMetrics.gdp,perCapita:cityRankMetrics.perCapita},true);
  const metrics=cityMetricCards(region,cityEconomyMetrics,true);
  const growth=historicalPopulationGrowth(region);
  const population=region.profile?.populationHistory;
  return `${cards?`<div class="cv-kpis">${cards}</div>`:''}
    ${growth===null?'':`<section class="cv-history"><h3 class="cv-section-title">两次人口普查 <b>${cityGrowthFormat.format(growth)}</b></h3>
      ${population.slice(0,2).map((count,index)=>`<div><span>${2010+index*10} 年</span><b>${profilePopulation.format(count)} 人</b>
        <div class="cv-meter"><i style="width:${count/Math.max(...population)*100}%"></i></div></div>`).join('')}</section>`}
    ${metrics?`<h3 class="cv-section-title">生活与通勤</h3><div class="cv-kpis">${metrics}</div>`:''}
    ${cards||growth!==null||metrics?'':'<p class="no-stat">该城市暂无可展示的经济与生活统计。</p>'}`;
}

function cacheCityViewSites(region) {
  cityViewState.sites={facilities:cityFacilitiesIn(region),
    settlements:citySettlementsIn(region).filter(place=>pointInCity(region,place.point))};
}

function refreshCityViewSites() {
  const region=cityViewRegion();
  if (!region) return;
  cacheCityViewSites(region);
  if (cityViewState.tab==='sites') {
    const active=document.activeElement?.dataset.cityPoint;
    renderCityViewContent();
    if (active) panelBody.querySelector(`[data-city-point="${CSS.escape(active)}"]`)?.focus({preventScroll:true});
  }
  queueDraw();
}

function cityViewSites() {
  const {facilities,settlements}=cityViewState.sites;
  const groups=[
    ['文化与自然遗产',['heritage','park']],
    ['机场与港口',['air','port']],
    ['双一流高校',['university']],
    ['发电与铁路枢纽',['power','station']]
  ];
  const section=(name,items,kind,label,info)=>items.length?`<section class="cv-sites"><h3 class="cv-section-title">${name}<small>${items.length} 项</small></h3>
    <ul class="city-map-list">${items.map(item=>`<li><button type="button" data-city-kind="${kind}" data-city-point="${textHTML(item.id)}"
      aria-pressed="${cityArchive.focus?.kind===kind&&String(cityArchive.focus.id)===String(item.id)}">
      <span>${textHTML(label(item))}</span><small>${textHTML(info(item))}</small></button></li>`).join('')}</ul></section>`:'';
  return `${groups.map(([name,kinds])=>section(name,facilities.filter(item=>kinds.includes(item.kind)),
    'facility',civilDisplayName,civilFacilityType)).join('')}
    ${section('模型聚居区',settlements,'settlement',urbanName,()=> '2025 年 · 模型范围')}
    ${civil.error||urbanFixed.error?'<button type="button" class="utility-button" data-city-retry>重试载入设施资料</button>':
      !civil.data||!urbanFixed.data?'<p class="cv-note" role="status">正在载入设施与聚居区…</p>':
        facilities.length||settlements.length?'':'<p class="no-stat">该城市边界内暂无收录设施或聚居区。</p>'}`;
}

function cityViewPeers(region) {
  const similar=similarIndustryCities(region).filter(other=>strategyCities.has(other.id));
  if (similar.length || !region.profile?.industrySample) return similar;
  // Reuse the same industry-distance metric for direct-administered municipalities.
  return similarIndustryCities(region,true).filter(other=>strategyCities.has(other.id));
}

function cityCompare(region) {
  const peers=cityViewPeers(region);
  const peer=getRegion(cityViewState.peerId)??peers[0];
  const table=peer?cityCompareTable(region,peer):'<p class="no-stat">选择城市后查看指标对比。</p>';
  return `${peers.length?`<div class="cv-peers" aria-label="行业相近城市">${peers.map(other=>
    `<button type="button" data-city-peer="${other.id}" aria-pressed="${other===peer}">${textHTML(other.name)}</button>`).join('')}</div>`:''}
    <div class="cv-peer-picker"><label>搜索城市<input type="search" id="city-peer-search" placeholder="名称或区划代码" autocomplete="off"></label>
      <label>选择对比城市<select id="city-peer-select">${cityPeerOptions(region,peer)}</select></label></div>${table}`;
}

function cityPeerOptions(region,peer,query='') {
  const cities=strategyCityOrder.map(city=>city.region).filter(other=>other!==region && (other===peer ||
    [other.name,other.id,namedAncestors(other)[0]?.name].some(value=>String(value??'').includes(query))))
    .sort((a,b)=>a.name.localeCompare(b.name,'zh-CN-u-co-pinyin')||String(a.id).localeCompare(String(b.id)));
  return '<option value="">选择城市</option>'+cities.map(other=>
    `<option value="${other.id}"${other===peer?' selected':''}>${textHTML(other.name)}</option>`).join('');
}

function cityCompareTable(region,peer) {
  if (peer.block&&!regionBlocks.loaded.has(peer.block)) loadRegionBlock(peer.block).then(()=>{
    if (cityViewRegion()!==region || cityViewState.tab!=='compare' ||
        (cityViewState.peerId??cityViewPeers(region)[0]?.id)!==peer.id) return;
    const table=byId('city-peer-table');
    if (table) table.outerHTML=cityCompareTable(region,peer);
  },()=>{});
  const metrics={...cityRankMetrics,schooling:cityCitizenMetrics.schooling,urban:cityCitizenMetrics.urban,
    manufacturing:cityIndicator('manufacturing'),knowledgeJobs:cityIndicator('knowledgeJobs')};
  const rows=Object.entries(metrics).map(([key,metric])=>{
    const a=metric.value(region), b=metric.value(peer);
    const values=[a,b].map(value=>Number.isFinite(value)?metric.format(value):'—');
    if (!Number.isFinite(a)&&!Number.isFinite(b)) return '';
    const scale=Math.max(Math.abs(a),Math.abs(b));
    const difference=Number.isFinite(a)&&Number.isFinite(b)&&scale>0 ?
      `<div class="cv-diff ${a>=b?'ahead':'behind'}" aria-hidden="true"><i style="width:${Math.abs(a-b)/scale*50}%"></i></div>`:'';
    const firstYear=metric.year(region),secondYear=metric.year(peer);
    const note=(key==='gdp'||key==='perCapita')&&firstYear!==secondYear?`<small title="${firstYear} / ${secondYear}">统计年份不同</small>`:'';
    return `<tr data-compare-metric="${key}"><th scope="row">${metric.short??metric.name}${note}</th>
      <td>${values[0]}</td><td>${values[1]}${difference}</td></tr>`;
  }).join('');
  const specialties=[region,peer].map(other=>strategyCities.get(other.id)?.signature);
  return `<div id="city-peer-table"><table class="cv-compare"><thead><tr><th scope="col">指标</th>
    <th scope="col">${textHTML(region.name)}</th><th scope="col">${textHTML(peer.name)}</th></tr></thead><tbody>${rows}
    ${specialties.some(Boolean)?`<tr><th scope="row">特色行业</th>${specialties.map(signature=>`<td>${signature?
      `${textHTML(signature.short)} <small>×${profileRatio.format(signature.quotient)}</small>`:'—'}</td>`).join('')}</tr>`:''}</tbody></table>
    <button type="button" class="city-view-launch" data-city-view-switch="${peer.id}"><span>查看 ${textHTML(peer.name)}</span><span aria-hidden="true">›</span></button></div>`;
}

const cityViewPanels={citizens:cityCitizens,districts:cityDistricts,economy:cityEconomy,sites:cityViewSites,compare:cityCompare};

function showCityViewTab(tab) {
  cityViewState.tab=tab;
  panelBody.querySelectorAll('[data-city-view-tab]').forEach(button=>{
    const active=button.dataset.cityViewTab===tab;
    button.tabIndex=active?0:-1;
    button.setAttribute('aria-selected',String(active));
    if (active) button.focus({preventScroll:true});
  });
  renderCityViewContent();
  scheduleViewHistory(true);
}

function bindCityView() {
  byId('city-view-focus').querySelector('button').addEventListener('click',exitCityView);
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button) return;
    const {openCityView:launch,cityViewTab:tab,cityPeer,cityViewSwitch}=button.dataset;
    if (launch) openCityView(getRegion(launch));
    if (button.hasAttribute('data-city-view-exit')) exitCityView();
    if (tab) showCityViewTab(tab);
    if (cityPeer) {
      setCityViewPeer(getRegion(cityPeer));
      panelBody.querySelector(`[data-city-peer="${cityPeer}"]`)?.focus({preventScroll:true});
    }
    if (cityViewSwitch) openCityView(getRegion(cityViewSwitch),{tab:'compare',locate:true});
  });
  panelBody.addEventListener('change',event=>{
    if (event.target.id==='city-peer-select') {
      setCityViewPeer(getRegion(event.target.value));
      byId('city-peer-select')?.focus({preventScroll:true});
    }
  });
  panelBody.addEventListener('input',event=>{
    if (event.target.id!=='city-peer-search') return;
    const region=cityViewRegion();
    const peer=getRegion(cityViewState.peerId)??cityViewPeers(region)[0];
    byId('city-peer-select').innerHTML=cityPeerOptions(region,peer,event.target.value.trim());
  });
  panelBody.addEventListener('keydown',event=>{
    if (!event.target.matches('[data-city-view-tab]')) return;
    const tabs=Object.keys(cityViewTabs);
    const index=tabs.indexOf(cityViewState.tab);
    const next={ArrowLeft:tabs[(index+tabs.length-1)%tabs.length],ArrowRight:tabs[(index+1)%tabs.length],Home:tabs[0],End:tabs.at(-1)}[event.key];
    if (!next) return;
    event.preventDefault();
    showCityViewTab(next);
  });
}

function setCityViewPeer(peer) {
  if (!strategyCities.has(peer?.id)||peer===cityViewRegion()) return;
  cityViewState.peerId=peer.id;
  renderCityViewContent();
  scheduleViewHistory(true);
}

function drawCityViewFocus() {
  const region=cityViewRegion();
  if (!region) return;
  const boundary=getRegionPath(region);
  if (boundary===emptyRegionPath) return;
  const {width,height,ratio,scale,x,y}=view;
  const shade=new Path2D();
  const start=worldAt(0,0);
  shade.rect(start.x-1,start.y-1,width/scale+2,height/scale+2);
  shade.addPath(boundary);
  context.save();
  context.setTransform(ratio*scale,0,0,ratio*scale,x*ratio,y*ratio);
  context.fillStyle='#08172c69';
  context.fill(shade,'evenodd');
  context.save();
  context.clip(boundary,'evenodd');
  context.fillStyle='#ffe09b13';
  context.fill(boundary,'evenodd');
  context.strokeStyle='#c2e5bd61';
  context.fillStyle='#a6d3ae2e';
  context.lineWidth=1/scale;
  for (const place of cityViewState.sites?.settlements??[]) {
    const outline=urbanOutline(place,urbanFixed);
    context.fill(outline,'evenodd');
    context.stroke(outline);
  }
  context.restore();
  context.lineJoin='round';
  for (const [weight,color] of [[9,'#eeb25a35'],[5,'#ffcf7990'],[2,'#ffecb0']]) {
    context.lineWidth=weight/scale;
    context.strokeStyle=color;
    context.stroke(boundary);
  }
  context.restore();
}
