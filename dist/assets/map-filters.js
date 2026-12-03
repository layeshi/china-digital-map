'use strict';

const employmentGroups={
  agricultureJobs:[0],
  manufacturing:[2],
  knowledgeJobs:[8,12,15],
};
let legendRange=null;
let legendDrag=null;
const viewHistory={ready:false,key:null,timer:null};
const reportState={scope:null,mode:'size'};
const reportIcons={population:'users',economy:'coins',agricultureJobs:'wheat',manufacturing:'gear',knowledgeJobs:'flask'};

function employmentShare(counts,total,indices) {
  if (!(total>0) || !counts || counts.reduce((sum,count)=>sum+(count??0),0)!==total) return null;
  return 100*indices.reduce((sum,index)=>sum+(counts[index]??0),0)/total;
}

function setEmploymentMetrics(region) {
  const profile=region.profile;
  if (!profile?.industry) return;
  for (const [key,indices] of Object.entries(employmentGroups)) {
    const value=employmentShare(profile.industry,profile.industrySample,indices);
    if (value!==null) region.metrics[key]=value;
  }
}

function initializeNationalIndicators() {
  for (const [key,headline] of Object.entries(regionalCore.nationalHeadlines)) {
    const button=document.querySelector(`[data-national="${key}"]`);
    const [value,unit]=headline.value.split(' ');
    const numeric=button.querySelector('b');
    numeric.textContent=value;
    const suffix=document.createElement('span');
    suffix.textContent=' '+unit;
    numeric.append(suffix);
    button.querySelector('small').textContent=headline.label;
  }
  byId('region-overview').querySelector('b').textContent=geography.byLevel.get('province').length;
  for (const [key,indices] of Object.entries(employmentGroups)) {
    const {nationalIndustry,sample}=geography.censusProfile;
    const share=employmentShare(nationalIndustry,sample,indices);
    const button=document.querySelector(`[data-national="${key}"]`);
    button.querySelector('b').textContent=indicatorValue(share,indicatorSpecs[key],true);
    button.title=indicatorSpecs[key].name+' · 2020 年七普长表';
  }
}

function nationalReport(key) {
  const button=document.querySelector(`[data-national="${CSS.escape(key)}"]`);
  if (!button) return '';
  const meta=indicatorSpecs[key];
  const value=button.querySelector('b').textContent.trim();
  const headline=regionalCore.nationalHeadlines[key];
  const year=headline?.period??'2020 年七普长表 · 全国有行业记录的就业样本';
  const source=atlasSources[headline?.source??'census'];
  const growthSource=key==='population'&&reportState.mode==='growth'?sourceMarkup(atlasSources.census):'';
  return `<section class="national-report" aria-label="全国指标">
    <header class="report-header"><span class="report-icon">${icon(reportIcons[key])}</span>
      <div><small>全国报告</small><h2>${meta.name}</h2></div></header>
    <div class="report-total"><strong>${value}</strong><small>${year}</small></div>
    ${Object.hasOwn(employmentGroups,key)?`<p>${indicatorNotes[key]}</p>`:''}
    ${nationalMovers(key,meta)}
    <footer class="report-footer"><ul class="metric-sources">${sourceMarkup(source)}${growthSource}</ul>
      <button type="button" class="utility-button" data-national-advisor="${key}">进入顾问内阁</button></footer></section>`;
}

function nationalMovers(key,meta) {
  const scope=reportState.scope??(geography.level==='city'?'city':'province');
  const growth=key==='population'&&reportState.mode==='growth';
  const candidates=geography.byLevel.get(scope);
  const data=candidates.map(region=>({region,value:growth?historicalPopulationGrowth(region):region.metrics[meta.property]}))
    .filter(row=>Number.isFinite(row.value)).sort((a,b)=>b.value-a.value||Number(a.region.id)-Number(b.region.id));
  const top=data.slice(0,3);
  const bottom=[...data].reverse().slice(0,3);
  const max=Math.max(0,...data.map(({value})=>Math.abs(value)))||1;
  const rows=(title,items)=>items.length?`<section class="report-group"><h3>${title}</h3><ol>${items.map(({region,value})=>
    `<li><button type="button" data-report-region="${region.id}" class="${growth?(value<0?'negative':'positive'):''}">
      <span>${textHTML(region.name)}</span><b>${growth?cityGrowthFormat.format(value):indicatorValue(value,meta,true)}</b>
      <span class="report-bar" aria-hidden="true"><i style="width:${Math.abs(value)/max*100}%"></i></span>
    </button></li>`).join('')}</ol></section>`:'';
  const toggle=(type,labels,active)=>`<div class="report-toggle" role="group" aria-label="${type==='scope'?'报告范围':'人口统计方式'}">
    ${Object.entries(labels).map(([value,label])=>`<button type="button" data-report-${type}="${value}"
      aria-pressed="${value===active}">${label}</button>`).join('')}</div>`;
  return `<div class="report-controls">${toggle('scope',{province:'省级',city:'地市'},scope)}
    ${key==='population'?toggle('mode',{size:'规模',growth:'十年增速'},growth?'growth':'size'):''}</div>
    <p class="report-coverage">${growth?'2010–2020 年 · 两期均有记录':indicatorYear(meta,scope)} · <span>有数据 ${data.length} / ${candidates.length} 个</span></p>
    ${rows(growth?'增长最快':'领先',top)}${rows(growth?(bottom.every(row=>row.value<0)?'收缩最快':'增速靠后'):'靠后',bottom)}
    ${data.length?'':'<p class="no-stat">这一层级暂无可比记录。</p>'}`;
}

const legendFiltered=()=>legendBand!==null || legendRange!==null;

function matchesLegend(region,spec) {
  if (legendRange) {
    const value=region.metrics[spec.property];
    return Number.isFinite(value) && value>=legendRange[0] && value<=legendRange[1];
  }
  return legendBand===null || indicatorBin(region,spec)===legendBand;
}

function parseLegendBounds(raw) {
  if (!raw) return null;
  const fields=raw.split(',');
  const values=fields.map(Number);
  return fields.length===2 && fields.every(value=>value.trim()) && values.every(Number.isFinite)?
    [Math.min(...values),Math.max(...values)]:null;
}

function continuousLegend(spec) {
  if (isRosterLayer(spec.property)) return '';
  const pool=isTransportPointLayer()?transportPointRegions():geography.visible;
  const valid=pool.filter(row=>Number.isFinite(row.metrics[spec.property]));
  if (!valid.length) return '';
  const values=valid.map(row=>row.metrics[spec.property]);
  const low=Math.min(...values), high=Math.max(...values);
  const span=high-low;
  const bins=Array(24).fill(0);
  for (const value of values) bins[span?Math.min(23,Math.floor((value-low)/span*24)):0]++;
  const max=Math.max(...bins);
  const matching=pool.filter(row=>matchesLegend(row,spec)).length;
  const [start,end]=legendRange??['',''];
  return `<details class="legend-distribution"${legendRange?' open':''}>
    <summary>数值分布 · 筛中 ${matching} · 有效 ${valid.length} · 缺失 ${pool.length-valid.length}</summary>
    <div class="histogram-bars" data-domain="${low},${high}" aria-hidden="true">
      ${bins.map((count,index)=>`<i style="--height:${count/max*100}%"${legendRange && (low+index/24*span>end||low+(index+1)/24*span<start)?' class="outside"':''}></i>`).join('')}
      <span class="histogram-drag" hidden></span>
    </div>
    <div class="histogram-ends"><span>${indicatorValue(low,spec,true)}</span><span>${indicatorValue(high,spec,true)}</span></div>
    <form class="legend-range-form">
      <label>下限<input data-legend-min type="number" step="any" required value="${start}" placeholder="${low}"></label>
      <label>上限<input data-legend-max type="number" step="any" required value="${end}" placeholder="${high}"></label>
      <button class="utility-button">应用</button>
    </form>
  </details>`;
}

function applyLegendFilter(focus) {
  updateLegend();
  if (focus) {
    const target=byId('legend').querySelector(focus);
    if (target) {
      const details=target.closest('details');
      if (details) details.open=true;
      target.focus({preventScroll:true});
    }
  }
  if (panelMode==='ranking') {
    geography.page=0;
    renderRanking();
  } else if (comparingActive()) {
    explorer.page=0;
    refreshExplorer();
  }
  queueDraw();
}

function bindMapFilters() {
  const legend=byId('legend');
  const fraction=(event,element)=>Math.max(0,Math.min(1,(event.clientX-element.getBoundingClientRect().left)/element.clientWidth));
  legend.addEventListener('submit',event=>{
    if (!event.target.matches('.legend-range-form')) return;
    event.preventDefault();
    const min=legend.querySelector('[data-legend-min]').value;
    const max=legend.querySelector('[data-legend-max]').value;
    legendRange=parseLegendBounds(min+','+max);
    legendBand=null;
    applyLegendFilter('[data-legend-min]');
  });
  legend.addEventListener('pointerdown',event=>{
    const bars=event.target.closest('.histogram-bars');
    if (!bars || event.button!==0) return;
    const start=fraction(event,bars);
    legendDrag={bars,start};
    bars.setPointerCapture(event.pointerId);
  });
  legend.addEventListener('pointermove',event=>{
    if (!legendDrag) return;
    const {bars,start}=legendDrag;
    const end=fraction(event,bars);
    const overlay=bars.lastElementChild;
    overlay.hidden=false;
    overlay.style.left=Math.min(start,end)*100+'%';
    overlay.style.width=Math.abs(end-start)*100+'%';
  });
  legend.addEventListener('pointerup',event=>{
    if (!legendDrag) return;
    const {bars,start}=legendDrag;
    legendDrag=null;
    const end=fraction(event,bars);
    const [low,high]=bars.dataset.domain.split(',').map(Number);
    const input=position=>Number((low+position*(high-low)).toPrecision(10));
    const from=Math.min(start,end), to=Math.max(start,end);
    legendRange=[from===0?low:input(from),to===1?high:input(to)];
    legendBand=null;
    applyLegendFilter();
  });
  legend.addEventListener('pointercancel',()=>{
    if (legendDrag) legendDrag.bars.lastElementChild.hidden=true;
    legendDrag=null;
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button) return;
    const {nationalAdvisor:key,reportScope,reportMode,reportRegion}=button.dataset;
    if (reportScope || reportMode) {
      if (reportScope) reportState.scope=reportScope;
      if (reportMode) reportState.mode=reportMode;
      const report=button.closest('.national-report');
      const focus=reportScope?`[data-report-scope="${reportScope}"]`:`[data-report-mode="${reportMode}"]`;
      report.outerHTML=nationalReport(geography.rankingLayer);
      panelBody.querySelector(focus)?.focus({preventScroll:true});
      scheduleViewHistory(true);
    }
    if (reportRegion) selectRegion(reportRegion,true,sharedViewURL(),true,'返回地区排行');
    if (!key) return;
    openAdvisors(key==='population'?'people':'economy');
  });
}

function viewRouteKey() {
  return [layer,selectedRegion()?.id,geography.level,geography.parent?.id,
    layer==='airRoutes'?airRouteState.scope:null,sidebar.hidden?null:panelMode,
    cityViewState.active?cityViewState.regionId:null].join('|');
}

function initializeViewHistory() {
  viewHistory.ready=true;
  viewHistory.key=viewRouteKey();
  history.replaceState(null,'',sharedViewURL());
}

function scheduleViewHistory(immediate=false) {
  if (!viewHistory.ready) return;
  clearTimeout(viewHistory.timer);
  const key=viewRouteKey();
  if (viewHistory.key!==key) {
    viewHistory.key=key;
    history.pushState(null,'',sharedViewURL());
    return;
  }
  const replace=()=>{
    const url=sharedViewURL();
    if (url!==location.href) history.replaceState(null,'',url);
  };
  if (immediate) replace();
  else viewHistory.timer=setTimeout(replace,125);
}
