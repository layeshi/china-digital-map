'use strict';

const cityViewState={active:false,regionId:null,tab:'citizens',peerId:null,sites:null,overlays:null,previousLayer:null};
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

function setCityView(region,tab='citizens',peer=null,previousLayer=null) {
  if (!region) cancelMapCamera();
  Object.assign(cityViewState,{active:Boolean(region),regionId:region?.id??null,
    tab:Object.hasOwn(cityViewTabs,tab)?tab:'citizens',peerId:peer?.id??null,sites:null,
    overlays:region?{profile:null,districts:[],grids:new Map()}:null,
    previousLayer:region?previousLayer:null});
  sidebar.classList.toggle('city-view-open',Boolean(region));
  map.classList.toggle('city-view-active',Boolean(region));
  byId('city-view-focus').hidden=!region;
  byId('city-view-focus-name').textContent=region?.name??'';
  byId('city-view-map-key').textContent='';
  if (region && !hexView.population && !hexView.populationError) activateHexPopulation({quiet:true});
}

function openCityView(region,{tab='citizens',locate=false}={}) {
  if (!strategyCities.has(region?.id)) return;
  const previousLayer=cityViewState.active?cityViewState.previousLayer:(layer!=='terrain'?layer:null);
  if (locate) setRegionScope(region);
  selected={type:'region',index:region.id};
  cityArchive.returnView=null;
  cityArchive.returnLabel=null;
  if (cityArchive.region!==region.id) {
    Object.assign(cityArchive,{region:region.id,focus:null,previous:null});
    cityArchive.open.clear();
  }
  if (layer!=='terrain') setLayer('terrain',{render:false});
  setCityView(region,tab,null,previousLayer);
  showPanel('cityView');
  fitRegion(region,.76,true,true);
  panelBody.querySelector('[data-city-view-exit]')?.focus({preventScroll:true});
  scheduleViewHistory(true);
}

function exitCityView() {
  if (!cityViewState.active) return;
  const restoreLayer=cityViewState.previousLayer;
  showPanel('details');
  if (restoreLayer && layer==='terrain') setLayer(restoreLayer);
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
  if (cityViewState.tab==='citizens') bindCityFigures(host);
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
    const cohort=metric.samePeriod?`（${sample.count<30?'仅 ':''}${sample.count} 城）`:'';
    field.textContent=`${arrow} ${metric.samePeriod?'同年':''}城市中位 ${formatted}${cohort}`;
    field.title=`${metric.year(region)} · 全国有数据的收录城市 · ${sample.count} 城`;
    field.hidden=false;
  }
}

function cityMedianKey(key,metric,region) {
  return metric.samePeriod?key+'|'+metric.year(region).split(' · ')[0]:key;
}

function cityCitizenCounts(region,key) {
  const {occupations,occupationSample,age,education,registration}=region.profile??{};
  const valid=(values,length)=>values?.length===length&&values.every(n=>Number.isFinite(n)&&n>=0);
  const total=values=>values.reduce((a,b)=>a+b,0);
  switch (key) {
    case 'occupation':
      return valid(occupations,7)&&total(occupations)===occupationSample?occupations:null;
    case 'age':
      return valid(age,3)?age:null;
    case 'education':
      return valid(education,7)?[education[5],education[6],education[4],total(education.slice(0,4))]:null;
    case 'registration':
      if (!valid(registration,3) || !(region.metrics.pop>0)) return null;
      const local=region.metrics.pop-total(registration);
      return Number.isFinite(local)&&local>=0?[local,...registration]:null;
    case 'migration':
      return valid(registration,3)?registration:null;
  }
}

const cityCitizenRows={
  occupation:{title:'职业结构',noun:'从业者',size:20,categories:[
    ['executive','机构负责人'],['specialist','专业技术','专业技术人员'],['clerk','办事人员'],
    ['service','社会与生活服务','社会与生活服务人员'],['farmer','农林牧渔','农林牧渔从业者'],
    ['maker','生产制造','生产制造人员'],['casual','其他','其他从业人员']
  ]},
  age:{title:'年龄世代',noun:'居民',size:12,verb:'年龄为',categories:[
    ['child','0–14 岁'],['adult','15–64 岁'],['senior','65 岁及以上']
  ]},
  education:{title:'学历层次',noun:'有教育记录的居民',size:12,verb:'受教育程度为',categories:[
    ['diploma','大专'],['graduate','本科及以上'],['notebook','高中'],['everyday','初中及以下']
  ]},
  registration:{title:'户籍来源',noun:'居民',size:12,verb:'户口登记地在',categories:[
    ['local','本地本乡镇','本乡镇（按差额估计）'],['neighbor','本县其他乡镇／街道','本县其他乡镇或街道'],
    ['commuter','省内跨区县','省内其他区县'],['traveler','省外户籍','省外']
  ]},
  migration:{title:'户籍来源 · 外乡镇登记',noun:'在外乡镇登记户籍的居民',size:12,verb:'户口登记地在',
    categories:[['neighbor','本县其他乡镇／街道','本县其他乡镇或街道'],['commuter','省内跨区县','省内其他区县'],
      ['traveler','省外户籍','省外']]}
};
const cityCitizenReference=new Map();
const cityPeopleAmount=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1});

const cityPersonDetails={
  executive:{
    coat:'#435675',front:'<path d="m6.3 10.6 3.7 6 3.5-6-3.5 1.2Z" fill="#f5e5cb"/><path d="m10 12 .9 1.2-.9 3.1-.9-3.1Z" fill="#ac523e"/><path d="M15 16.5v-1h2.3v1m-3.6 0h5v5h-5z" fill="#b07c45"/>'
  },
  specialist:{
    coat:'#e0dfcc',front:'<path d="m7 10.6 3 3.5 3-3.5M10 14.1v6M7 7h2.4m1.2 0H13M9.4 7h1.2" fill="none"/><path d="M15 13.3h2m-1.7 0v2.2l-2 3.3q-.7 1.3.8 1.3h4q1.5 0 .7-1.3l-2.1-3.3v-2.2z" fill="#8ccab9"/>'
  },
  clerk:{
    front:'<path d="m6.6 10.8 2.1 3L10 12l1.4 1.8 2-3" fill="#eee0bf"/><path d="M12.5 13.8h5v6.5h-5z" fill="#b88653"/><path d="M13.4 14.9H17v4.5h-3.6z" fill="#f2e1b4"/><path d="M14.5 15.8h1.4m-1.4 1.2h1.4" fill="none"/>'
  },
  service:{
    hat:'<path d="M5.7 5.2q.8-3 4.3-3t4.4 3l-1.8.9H7.4Z" fill="#f2ded0"/>',
    front:'<path d="M6.2 11.4h1.4l.7 2.6h3.5l.7-2.6h1.4l-.9 3.8.5 5.3H6.3l.6-5.3Z" fill="#f0d9ad"/><path d="M9 17h2.5v1.6H9z" fill="currentColor"/>'
  },
  farmer:{
    hat:'<path d="m6.3 4.9 1.1-3.1h5.3l1.1 3.1 3 1H3.2z" fill="#e1bb68"/><path d="M6.3 4.9h7.5" fill="none"/>',
    front:'<path d="M16.3 24V11m-.2 5q-3.7-1-2.6-3.1 2.4.6 2.6 3.1zm.3 2q3.1-1.1 2.6-3.3-2.4.4-2.6 3.3z" fill="#ecd184"/>'
  },
  maker:{
    hat:'<path d="M5.5 5.2q.4-4 4.5-4t4.5 4H16v1.2H4.6V5.2Z" fill="#f4bf58"/><path d="M10 1.3v3.1" fill="none"/>',
    front:'<path d="M6.4 11.1h1.1v4h4.9v-4h1.1v9H6.4z" fill="#586b83"/><path d="m14 21 2-4q-1.5-1.5.3-3.1l.3 1.7 1.2.3.8-1.4q1 2.3-1.1 3l-2 4z" fill="#c4cacc"/>'
  },
  casual:{
    front:'<path d="M6.8 11.1q3 3 6.4 0M5.7 17.6h8.6M6.2 19h7.6" fill="none" stroke="#f7e1b4"/>'
  },
  child:{
    transform:'translate(2.5 6.5) scale(.76)',back:'<path d="M4.7 12q-3.6-.4-3.6 5.1v4.2h5.2v-9Z" fill="#ba684f"/>',
    hat:'<path d="M5.6 5.4Q6.5 2 10 2.1q3.7 0 4.2 3.7h2.7v1H6Z" fill="#76aece"/>',
    front:'<path d="M6 11.4q3.7 2.2 1 8" fill="none" stroke="#f1c881" stroke-width="1.4"/>'
  },
  adult:{
    front:'<path d="m6.6 11 2.3 3L10 12l1.4 2 2-3M10 14.1V20" fill="none" stroke="#e6d2aa"/>'
  },
  senior:{
    transform:'translate(.4 1.5) scale(.94)',hair:'#e6e3d9',
    front:'<path d="M7 10.7h6l-1 3H8z" fill="#be7a61"/><path d="M14.1 18.5q0-2.5 1.8-2.5 1.6 0 1.6 2v8" fill="none" stroke="#e0ad6a" stroke-width="1.4"/>'
  },
  diploma:{
    front:'<path d="m7 10.7 3 3.4 3-3.4" fill="none" stroke="#edd8a1"/><path d="m11 17.5 5.8-4.5 1.8 2.4-5.8 4.5Z" fill="#f2dfb7"/><path d="m14 16 .9 1.3" stroke="#b25340"/>'
  },
  graduate:{
    hat:'<path d="M6.1 3.9h7.8v2.6l-3.9 1-3.9-1Z M3.6 3.5 10 1l6.4 2.5L10 6Z" fill="#4f456a"/><path d="M15.9 3.7v4" stroke="#e8bd67"/>',
    front:'<path d="m6.5 10.9 3.5 5 3.5-5-1.3-.6-2.2 2.6-2.2-2.6Z" fill="#f3ca7d"/>'
  },
  notebook:{
    front:'<path d="m7 10.8 3 3.5 3-3.5M10 14.3v5.4" fill="none" stroke="#e7d7b2"/><path d="M12.4 14.5h5v6h-5z" fill="#688ead"/><path d="M13.5 16h2.8m-2.8 1.4h2.8" fill="none" stroke="#f3e3b6"/>'
  },
  everyday:{
    hat:'<path d="M5.8 5.7q.7-3.5 4.2-3.5 3.8 0 4.4 3.6h2v1H6Z" fill="#907252"/>',
    front:'<path d="M8 11.1q2 2.2 4 0m.1 4.4h1.3v2h-1.3" fill="none" stroke="#f0dfb8"/>'
  },
  local:{
    front:'<path d="M13.3 15.9 16 13l3 2.9h-.8v4.2h-4.1v-4.2Z" fill="#efc472"/><path d="M16 18.2v1.6" fill="none"/>'
  },
  neighbor:{
    front:'<path d="M5.7 12.2 14 17.8" fill="none" stroke="#ead4a1" stroke-width="1.4"/><path d="M13.4 16.9h4.2v4.3h-4.2z" fill="#a17e54"/><path d="M14.3 18h2.4" fill="none" stroke="#efcf90"/>'
  },
  commuter:{
    front:'<path d="m12.2 11.5-7.6 6.2" fill="none" stroke="#edc58c" stroke-width="1.3"/><path d="M1.8 16.9h5.4v4.9H1.8z" fill="#996c4d"/><path d="M2.6 18.5h3.8" fill="none" stroke="#f4cf8e"/>'
  },
  traveler:{
    hat:'<path d="M6.3 5.1 7 2.8h6l.7 2.3 2.3 1H4Z" fill="#ae8f66"/>',
    front:'<path d="M15.6 17v-1.6h2V17m-3.2 0h4.4v6.4h-4.4z" fill="#bd805d"/><path d="M15.9 18.1v4.2m1.5-4.2v4.2" stroke="#f1d49d"/>'
  }
};

function cityPersonSVG(kind) {
  const {coat='currentColor',hair='#51372a',transform='',back='',hat='',front=''}=cityPersonDetails[kind];
  return `<svg viewBox="0 0 20 28" class="cv-person" aria-hidden="true">
    <ellipse cx="10" cy="26.1" rx="7.3" ry="1.1" fill="#091524"/>
    <g transform="${transform}" stroke="#251d26" stroke-width=".65" stroke-linejoin="round" stroke-linecap="round">
      ${back}
      <path d="M6 18.9h8l.2 5.2 1 1.5h-4.7l-.5-4.7-.7 4.7H4.8l1-1.5Z" fill="#41495c"/>
      <path d="M5.3 16.3v3.5q-1.4 1.4-2.7-.1l.3-3.8m11.8.4v3.5q1.4 1.4 2.7-.1l-.3-3.8" fill="#e5b28b"/>
      <path d="M8 10.1h4q4.7 1.3 5.2 6.9l-2.5.6-.7-2.6.1 5H5.9l.1-5-.7 2.6-2.5-.6q.5-5.6 5.2-6.9Z" fill="${coat}"/>
      <path d="M6.5 15.3v3.7h7" fill="none" stroke="#ffedc8" stroke-opacity=".38"/>
      <path d="M6.1 6.8q0-3.9 3.9-3.9t3.9 3.9q-.3 4.4-3.9 4.4T6.1 6.8Z" fill="#e5b28b"/>
      <path d="M6 7.1Q4.9 2.6 10 2.4q4.3.2 4 4.2L11.7 5 9.8 6l-2.4.4-.8 1Z" fill="${hair}"/>
      <path d="M8.2 7.6h.2m3.2 0h.2m-2.5 2q.8.5 1.4-.1" fill="none" stroke="#633d32"/>
      ${hat}${front}
    </g></svg>`;
}

function cityNationalShares(key) {
  if (cityCitizenReference.has(key)) return cityCitizenReference.get(key);
  const provinces=geography.byLevel.get('province').filter(region=>region.id<710000);
  const counts=provinces.map(region=>cityCitizenCounts(region,key));
  if (provinces.length!==31 || counts.some(row=>!row)) return null;
  const totals=counts[0].map((_,index)=>counts.reduce((sum,row)=>sum+row[index],0));
  const sum=totals.reduce((a,b)=>a+b,0);
  const shares=sum>0?totals.map(count=>count/sum):null;
  cityCitizenReference.set(key,shares);
  return shares;
}

function cityPeople(count) {
  return count>=10000?cityPeopleAmount.format(count/10000)+' 万人':cityPeopleAmount.format(Math.round(count))+' 人';
}

function cityCitizenSentence(region,row,label,count,share,national) {
  const group=share>=.3?10:Math.round(1/share);
  const number=Math.round(group*share);
  const description=`${row.verb??'为'}${label}`;
  const prefix=`${region.name}${share>0?`约每 ${profilePopulation.format(group)} 位${row.noun}中有 ${number} 位${description}`:
    `${row.noun}中，${description}的人数为 0`}`;
  return `${prefix}（本地 ${profilePercent.format(share)}${national==null?'':` · 全国 ${profilePercent.format(national)}`} · 约 ${cityPeople(count)}）`;
}

function figureRow(region,key,counts) {
  const row=cityCitizenRows[key];
  const {title,categories,size}=row;
  const sum=counts?.reduce((a,b)=>a+b,0);
  if (!(sum>0)) return '';
  const national=cityNationalShares(key);
  const portions=counts.map((count,index)=>{
    const quota=count/sum*size;
    return {index,quota,slots:Math.floor(quota)};
  });
  const remaining=size-portions.reduce((n,item)=>n+item.slots,0);
  [...portions].sort((a,b)=>(b.quota-b.slots)-(a.quota-a.slots)||a.index-b.index)
    .slice(0,remaining).forEach(item=>item.slots++);
  const bars=shares=>shares.map((share,index)=>
    `<i style="width:${100*share}%;background:${cityFigureColors[index]}"></i>`).join('');
  const local=counts.map(count=>count/sum);
  const caption=`每个小人约代表 ${cityPeople(sum/size)} · 共 ${cityPeople(sum)} · 悬停或点击小人查看解读`;
  return `<section class="cv-figure-card"><h3>${title}<small> · ${profilePopulation.format(sum)} 人</small></h3>
    <div class="cv-figures">${portions.map(({index,slots})=>`
      <button type="button" class="cv-figure" data-fig-cat="${index}" aria-label="${categories[index][1]}"
        aria-pressed="false" style="color:${cityFigureColors[index]}">${cityPersonSVG(categories[index][0])}</button>`.repeat(slots)).join('')}</div>
    <div class="cv-composition" aria-hidden="true">${bars(local)}</div>
    ${national?`<div class="cv-national" title="2020 年七普 · 内地 31 个省级地区汇总">
      <span>全国参照</span><div class="cv-composition" aria-hidden="true">${bars(national)}</div></div>`:''}
    <ul class="cv-figure-legend">${categories.map(([,label,spoken=label],index)=>{
      const reference=national?.[index];
      const relative=reference>0?local[index]/reference:null;
      const marker=relative==null?'':relative>=1.5?
        '<span class="cv-above" aria-label="达到全国占比的 1.5 倍">▲</span>':relative<=.67?
          '<span class="cv-below" aria-label="至多为全国占比的 0.67 倍">▼</span>':'';
      const readout=cityCitizenSentence(region,row,spoken,counts[index],local[index],reference);
      return `<li><button type="button" data-fig-cat="${index}" data-fig-readout="${textHTML(readout)}"
        aria-pressed="false" style="--swatch:${cityFigureColors[index]}"><span>${label}</span>
        <b title="${profilePopulation.format(counts[index])} 人">${cityFigurePercent.format(local[index])}</b>${marker}</button></li>`;
    }).join('')}</ul>
    <p class="cv-figure-readout" aria-live="polite">${caption}</p></section>`;
}

function bindCityFigures(host) {
  for (const card of host.querySelectorAll('.cv-figure-card')) {
    const readout=card.querySelector('.cv-figure-readout');
    const caption=readout.textContent;
    const buttons=[...card.querySelectorAll('[data-fig-cat]')];
    const descriptions=new Map(buttons.filter(button=>button.dataset.figReadout)
      .map(button=>[button.dataset.figCat,button.dataset.figReadout]));
    const category=target=>target?.closest?.('[data-fig-cat]')?.dataset.figCat??null;
    let hovered=null, focused=null, pinned=null;
    const paint=()=>{
      const active=hovered??focused??pinned;
      card.classList.toggle('cv-figure-preview',active!==null);
      for (const button of buttons) {
        button.classList.toggle('is-highlighted',button.dataset.figCat===active);
        button.setAttribute('aria-pressed',String(button.dataset.figCat===pinned));
      }
      const message=descriptions.get(active)??caption;
      if (readout.textContent!==message) readout.textContent=message;
    };
    card.addEventListener('pointerover',event=>{
      if (event.pointerType==='touch') return;
      hovered=category(event.target);
      paint();
    });
    card.addEventListener('pointerleave',()=>{hovered=null;paint();});
    card.addEventListener('focusin',event=>{
      focused=category(event.target);
      paint();
    });
    card.addEventListener('focusout',event=>{
      focused=card.contains(event.relatedTarget)?category(event.relatedTarget):null;
      paint();
    });
    card.addEventListener('click',event=>{
      const selected=category(event.target);
      if (selected===null) return;
      pinned=pinned===selected?null:selected;
      if (!event.target.closest('button').matches(':focus-visible')) focused=null;
      paint();
    });
  }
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
  const cards=cityMetricCards(region,cityCitizenMetrics);
  const registration=cityCitizenCounts(region,'registration');
  const rows=['occupation','age','education'].map(key=>figureRow(region,key,cityCitizenCounts(region,key))).join('')+
    (registration?figureRow(region,'registration',registration):figureRow(region,'migration',cityCitizenCounts(region,'migration')));
  return `${cards?`<div class="cv-kpis">${cards}</div>`:''}${cityStandout(region)}${rows}
    ${cards||rows?`<p class="cv-note">2020 年七普 · 职业结构采用长表。${registration?'本地本乡镇为常住人口减去外乡镇登记人数。':''}
      ▲ 达到全国占比的 1.5 倍，▼ 至多为全国占比的 0.67 倍。</p>`:
      '<p class="no-stat">该城市暂无可展示的市民统计。</p>'}`;
}

const cityIndustryIcons={farm:'wheat',resources:'spark',industry:'gear',commerce:'building',knowledge:'flask',services:'users'};
const citySpecializedRows=rows=>rows.filter(row=>row.quotient>=1.2&&row.count>=100&&row.share>=.03)
  .sort((a,b)=>b.quotient-a.quotient).slice(0,4);
const cityIndustryGroup=row=>Object.keys(cityIndustryIcons).find(key=>cityIndustryGroups[key].indices.includes(row.index));

function cityDistricts(region) {
  const rows=profileIndustryRows(region.profile??{});
  if (!rows.length) return '<p class="no-stat">该城市暂无七普行业分项。</p>';
  const specialists=citySpecializedRows(rows);
  const maximum=Math.max(...rows.map(row=>Math.max(row.share??0,row.baseline??0)));
  const card=row=>{
    const group=cityIndustryGroup(row);
    const lq=Number.isFinite(row.quotient)?`<b class="cv-lq${row.quotient>=1.2?' specialized':''}"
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
    ${cards||growth!==null||metrics?'':'<p class="no-stat">该城市暂无可展示的经济与生活统计。</p>'}
    ${cityStatisticsSection('housing',region)}`;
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

function cityViewSites(region) {
  const {facilities,settlements}=cityViewState.sites;
  const groups=[
    ['文化与自然遗产',['heritage','park']],
    ['机场与港口',['air','port']],
    ['双一流高校',['university']],
    ['发电与铁路枢纽',['power','station']]
  ];
  const section=(name,items,kind)=>items.length?`<section class="cv-sites"><h3 class="cv-section-title">${name}<small>${items.length} 项</small></h3>
    <ul class="city-map-list">${items.map(item=>cityArchivePointButton(kind,item)).join('')}</ul></section>`:'';
  return `${cityStatisticsSection('municipal',region)}
    ${groups.map(([name,kinds])=>section(name,facilities.filter(item=>kinds.includes(item.kind)),'facility')).join('')}
    ${section('模型聚居区',settlements,'settlement')}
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
    ${cityStatisticsSection('municipal',region,peer)}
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
  bindCityStatistics();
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
  drawCityViewOverlays(region);
}

function cityViewGrid(region,level) {
  const {grids}=cityViewState.overlays;
  if (grids.has(level)) return grids.get(level);
  const [left,top,right,bottom]=region.bounds;
  const points=[];
  context.save();
  context.resetTransform();
  if (level) {
    const [ox,oy]=hexView.data.origin;
    const {spacing,rows}=level;
    const stride=spacing*Math.sqrt(3)/2;
    for (let r=Math.ceil((top-oy)/stride);r<=Math.floor((bottom-oy)/stride);r++) {
      const row=rows.get(r);
      if (!row) continue;
      for (let q=Math.ceil((left-ox)/spacing-r/2);q<=Math.floor((right-ox)/spacing-r/2);q++) {
        const entry=row.get(q);
        if (!entry) continue;
        const x=ox+spacing*(q+r/2),y=oy+stride*r;
        if (pointInCity(region,[x,y])) points.push({x,y,entry});
      }
    }
  } else {
    // Give small cities labeled anchors even when their boundary contains few hex centers.
    for (let row=1;row<12;row++) {
      for (let column=1;column<12;column++) {
        const x=left+(right-left)*column/12,y=top+(bottom-top)*row/12;
        if (pointInCity(region,[x,y])) points.push({x,y});
      }
    }
  }
  const city=strategyCities.get(region.id);
  const center=level?hexCellAt(city.x,city.y,level)?.entry:null;
  context.restore();
  const grid={points,center};
  grids.set(level,grid);
  return grid;
}

function cityViewOverlayDistricts(region) {
  const state=cityViewState.overlays;
  if (state.profile!==region.profile) {
    state.profile=region.profile;
    const rows=profileIndustryRows(region.profile??{});
    const specialists=citySpecializedRows(rows);
    const districts=specialists.length?specialists:rows.filter(row=>row.count>0).slice(0,2);
    state.specialized=specialists.length>0;
    state.districts=districts.map(row=>{
      const group=cityIndustryGroup(row);
      const short=({8:'信息技术',12:'科研服务'})[row.index]??row.short;
      const label=Number.isFinite(row.quotient)?`${short} ×${profileRatio.format(row.quotient)}`:short;
      return {group,label,color:cityIndustryGroups[group].color};
    });
  }
  return state.districts;
}

const cityTileCover=['林地','耕地','建成区','水面'];
function cityTileYield(entry,population) {
  const [q,r]=entry;
  const pop=population?.get(r)?.get(q)?.[2];
  if (!Number.isFinite(pop) || !(entry[8]>0)) return '';
  const covers=entry.slice(4,8);
  const cover=covers.reduce((best,value,index)=>Number.isFinite(value) && value>(covers[best]??-1)?index:best,-1);
  if (cover<0 || covers[cover]<=0) return '';
  return `≈${cityPeople(pop)} · ${cityTileCover[cover]} ${covers[cover]}%`;
}

function updateCityViewMapKey() {
  const region=cityViewRegion();
  if (!region || getRegionPath(region)===emptyRegionPath) return;
  const level=terrainArt.visible()?.level;
  const districts=cityViewOverlayDistricts(region);
  const note=byId('city-view-map-key');
  const count=level?cityViewGrid(region,level).points.length:0;
  const parts=[];
  if (count) parts.push(`${count} 格示意`);
  if (districts.length) parts.push(cityViewState.overlays.specialized?'标牌为行业专精':'标牌为主要行业');
  if (count) parts.push('短条为估算人口与地表');
  const key=parts.join(' · ');
  if (note.textContent!==key) note.textContent=key;
}

function drawCityViewOverlays(region) {
  const {scale,x,y,width,height,ratio}=view;
  const level=terrainArt.visible()?.level;
  const {points,center}=level?cityViewGrid(region,level):{points:[],center:null};
  const districts=cityViewState.overlays.districts;
  if (!points.length&&!districts.length) return;

  const city=strategyCities.get(region.id);
  const narrow=width<600;
  const radius=narrow?10:12;
  const occupied=[...strategyObstacles,...strategyFlags];
  if (city.bounds && !occupied.includes(city.bounds)) occupied.push(city.bounds);
  const plaques=[];
  const visible=points=>points.map(point=>({...point,sx:point.x*scale+x,sy:point.y*scale+y}))
    .filter(({sx,sy})=>sx>=6&&sx<=width-6&&sy>=6&&sy<=height-6);
  const tiles=visible(points.filter(point=>point.entry!==center));
  const clear=box=>box.left>=3&&box.right<=width-3&&box.top>=3&&box.bottom<=height-3&&
    !occupied.some(other=>mapBoxesOverlap(box,other,4));
  const boxAt=(point,w,above,below)=>({left:point.sx-w/2,right:point.sx+w/2,top:point.sy-above,bottom:point.sy+below});
  const sans='"PingFang SC","Microsoft YaHei",sans-serif';
  context.save();
  context.setTransform(ratio,0,0,ratio,0,0);
  context.textAlign='center';
  context.textBaseline='middle';
  context.font=`600 ${narrow?10:11}px ${sans}`;
  let schematic;
  for (const district of districts) {
    const labelWidth=Math.ceil(context.measureText(district.label).width)+12;
    const place=candidates=>{
      let best=null,bestScore=-Infinity;
      for (const point of candidates) {
        const box=boxAt(point,Math.max(labelWidth,radius*2),radius,radius+13);
        if (!clear(box)) continue;
        const distance=Math.hypot(point.x-city.x,point.y-city.y)*scale;
        const score=plaques.length?Math.min(...plaques.map(other=>Math.hypot(point.sx-other.sx,point.sy-other.sy))):-distance;
        if (score>bestScore) { best={...point,box};bestScore=score; }
      }
      return best;
    };
    const point=place(tiles)??place(schematic??=visible(cityViewGrid(region,null).points));
    if (!point) continue;
    occupied.push(point.box);
    plaques.push(point);
    drawCityDistrictPlaque(district,point,radius,labelWidth);
  }

  const population=level&&hexView.populationRows.get(level.spacingKm);
  if (population && scale*level.spacing>=28) {
    const candidates=tiles.map(point=>{
      const [q,r]=point.entry;
      return {...point,pop:population.get(r)?.get(q)?.[2]??-1};
    }).sort((a,b)=>b.pop-a.pop);
    let shown=0;
    context.font=`500 ${narrow?9:10}px ${sans}`;
    for (const point of candidates) {
      if (plaques.some(plaque=>plaque.entry===point.entry ||
          Math.hypot(plaque.x-point.x,plaque.y-point.y)<level.spacing/Math.sqrt(3))) continue;
      const label=cityTileYield(point.entry,population);
      if (!label) continue;
      const pillWidth=Math.ceil(context.measureText(label).width)+12;
      const box=boxAt(point,pillWidth,8,8);
      if (!clear(box)) continue;
      occupied.push(box);
      drawCityYieldPill(label,box,'#17252eec','#c2a575','#f4e5ba');
      if (++shown===(narrow?4:8)) break;
    }
  }
  context.restore();
}

function drawCityDistrictPlaque({group,label,color},{sx,sy},radius,labelWidth) {
  const gradient=context.createLinearGradient(sx,sy-radius,sx,sy+radius);
  gradient.addColorStop(0,color);
  gradient.addColorStop(1,'#253548');
  context.beginPath();
  for (let i=0;i<6;i++) {
    const angle=(i-.5)*Math.PI/3;
    const x=sx+radius*Math.cos(angle),y=sy+radius*Math.sin(angle);
    if (i===0) context.moveTo(x,y);
    else context.lineTo(x,y);
  }
  context.closePath();
  context.fillStyle=gradient;
  context.fill();
  context.lineJoin='round';
  context.lineWidth=3;
  context.strokeStyle='#212129';
  context.stroke();
  context.lineWidth=1.2;
  context.strokeStyle='#f5d487';
  context.stroke();
  bannerArt.glyph(context,group,sx,sy,radius*1.18,'#fff2c6');
  drawCityYieldPill(label,{left:sx-labelWidth/2,right:sx+labelWidth/2,top:sy+radius-3,bottom:sy+radius+13},
    '#142335','#d3ad6c','#ffe8a8');
}

function drawCityYieldPill(label,{left,top,right,bottom},fill,border,ink) {
  context.beginPath();
  context.roundRect(left,top,right-left,bottom-top,7);
  context.fillStyle=fill;
  context.fill();
  context.lineWidth=1;
  context.strokeStyle=border;
  context.stroke();
  context.fillStyle=ink;
  context.fillText(label,(left+right)/2,(top+bottom)/2+.5);
}
