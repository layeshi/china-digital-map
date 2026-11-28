'use strict';

const employmentGroups={
  agricultureJobs:[0],
  manufacturing:[2],
  knowledgeJobs:[8,12,15],
};
let legendRange=null;
let legendDrag=null;
const viewHistory={ready:false,key:null,timer:null};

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
  const year=Object.hasOwn(employmentGroups,key)?'2020 年七普长表 · 全国有行业记录的就业样本':key==='population'?'2020 年 · 中国大陆':'2024 年 · 全国最终核实';
  const source=Object.hasOwn(employmentGroups,key)?atlasSources.census:key==='population'?atlasSources.provincialPopulation:
    {name:'国家统计局 GDP 最终核实公告',url:'https://www.stats.gov.cn/sj/zxfbhjd/202512/t20251226_1962144.html',owner:'国家统计局'};
  return `<section class="national-report" aria-label="全国指标"><h2>${meta.name}</h2>
    <div><strong>${value}</strong><small>${year}</small></div>
    ${Object.hasOwn(employmentGroups,key)?`<p>${indicatorNotes[key]}</p>`:''}
    <ul class="metric-sources">${sourceMarkup(source)}</ul>
    <button type="button" class="utility-button" data-national-advisor="${key}">进入专题顾问</button></section>`;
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
    const key=event.target.closest('[data-national-advisor]')?.dataset.nationalAdvisor;
    if (!key) return;
    explorer.mode='dashboard';
    dashboard.topic=key==='population'?'people':'economy';
    showPanel('explorer');
  });
}

function viewRouteKey() {
  return [layer,selectedRegion()?.id,geography.level,geography.parent?.id,
    layer==='airRoutes'?airRouteState.scope:null,sidebar.hidden?null:panelMode].join('|');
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
