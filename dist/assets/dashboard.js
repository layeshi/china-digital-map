'use strict';

const dashboardTopics = {
  people:{metrics:['population','population2022','density','urban','urbanization2022','child','senior','outOfProvinceHukouPct','schooling','higher','universities']},
  economy:{metrics:['economy','gdpPerCapita','gdpGrowth','industry','services','retail','budgetRevenue','budgetExpenditure','agricultureJobs','manufacturing','knowledgeJobs']},
  living:{metrics:['incomeAll','incomeUrban','incomeRural','housing','rentalHousingPct','ownerSourceHousingPct','tapwater','cars','beds']},
  land:{metrics:['area','elevation','forest','cropland','built','watercover']},
  facilities:{metrics:[]},
  resources:{metrics:[]},
  culture:{metrics:[]},
  council:{metrics:[]}
};
const dashboard = {topic:'council'};
const dashboardActive = () => explorerActive() && explorer.mode==='dashboard';

function explorerModeNav() {
  return `<nav class="analysis-switch" aria-label="分析方式">
    <button type="button" data-analysis-mode="compare" aria-pressed="${explorer.mode==='compare'}">指标对比</button>
    <button type="button" data-analysis-mode="dashboard" aria-pressed="${explorer.mode==='dashboard'}">顾问内阁</button>
  </nav>`;
}

function dashboardQuantile(sorted,ratio) {
  const index=(sorted.length-1)*ratio;
  const low=Math.floor(index),high=Math.ceil(index);
  return sorted[low]+(sorted[high]-sorted[low])*(index-low);
}

function dashboardMetricCard({key,rows}) {
  const spec=indicatorSpecs[key];
  rows.sort((a,b)=>a.metrics[spec.property]-b.metrics[spec.property]);
  const covered=rows.length;
  const denominator=geography.visible.length;
  const count=`${profilePopulation.format(covered)} / ${profilePopulation.format(denominator)} 个地区`;
  const source=`<button class="dash-source" type="button" data-metric-source="${key}">口径与来源</button>`;
  const label=value=>indicatorValue(value,spec,true);
  const year=indicatorYear(spec,geography.level);
  const sorted=rows.map(region=>region.metrics[spec.property]);
  const median=dashboardQuantile(sorted,.5);
  const lower=dashboardQuantile(sorted,.25);
  const upper=dashboardQuantile(sorted,.75);
  const min=sorted[0],max=sorted.at(-1),span=max-min;
  const pct=value=>span?(value-min)/span*100:50;
  const leading=rows.at(-1);
  return `<article class="dash-card">
      <header><button class="dash-title" type="button" data-dashboard-metric="${key}" title="在地图查看${spec.name}">${spec.name}</button>${source}</header>
      <p class="dash-card-meta">${year} · ${count}</p>
      <div class="dash-coverage" aria-hidden="true"><i style="--coverage:${covered/Math.max(1,denominator)*100}%"></i></div>
      <p class="dash-median"><small>中位数</small><b>${label(median)}</b></p>
      <div class="dash-distribution" role="img" aria-label="中间一半：${label(lower)} 至 ${label(upper)}；最小值：${label(min)}；最大值：${label(max)}">
        <span style="--low:${pct(lower)}%;--spread:${Math.max(0,pct(upper)-pct(lower))}%"></span>
        <i style="--median:${pct(median)}%"></i></div>
      <p class="dash-card-meta">中间一半 ${label(lower)} 至 ${label(upper)}</p>
      <button type="button" class="dash-leader" data-dashboard-region="${leading.id}"><span>最高值 · ${leading.name}</span><strong>${label(max)}</strong></button>
    </article>`;
}

function dashboardMetricCards(metrics) {
  if (!metrics.length) return '';
  const pool=geography.visible;
  const keys=[...new Set(metrics.map(advisorMetricKey).filter(key=>Object.hasOwn(indicatorSpecs,key)))];
  const coverage=keys.map(key=>({key,rows:pool.filter(({metrics})=>Number.isFinite(metrics[indicatorSpecs[key].property]))}));
  const available=coverage.filter(({rows})=>rows.length>0);
  const empty=coverage.length-available.length;
  // Census coverage spans the 31 mainland provinces, while the map has 34 regions.
  const mainlandCount=pool.filter(region=>region.id<710000).length;
  const groupSparse=geography.level==='province' && available.some(({rows})=>rows.length===pool.length ||
    mainlandCount>0 && rows.filter(region=>region.id<710000).length===mainlandCount);
  const sparse=groupSparse?available.filter(({rows})=>rows.length<pool.length*.2):[];
  const primary=available.filter(card=>!sparse.includes(card));
  const cards=items=>`<div class="dashboard-cards">${items.map(dashboardMetricCard).join('')}</div>`;
  const levels=['city','county'].filter(level=>level!==geography.level);
  return (available.length?`<p class="dash-note">有数据的地区等权计入中位数和四分位数。</p>${cards(primary)}`:'')
    +(sparse.length?`<details class="dash-sparse-drawer"><summary>局部覆盖指标（${sparse.length} 项）</summary>${cards(sparse)}</details>`:'')
    +(empty?`<aside class="dash-coverage-notice"><p>当前「${levelLabels[geography.level]}」范围暂无 ${empty} 项指标数据</p>
      ${levels.map(level=>`<button type="button" data-advisor-level="${level}">查看${levelLabels[level]}</button>`).join('')}</aside>`:'');
}

function dashboardFacilityCards() {
  if (!civil.data) return advisorCivilLoading();
  const points=advisorCivilPoints();
  const types=['air','port','station','power','university','park','heritage'];
  const countRows=types.map(type=>{
    const meta=civilLayers[type];
    const count=points.filter(item=>item.kind===type).length;
    return `<li><div><strong>${meta.name}</strong><small>${meta.origin}</small></div><b>${profilePopulation.format(count)}</b></li>`;
  });
  const leaders=(type,field,title,unit)=>{
    const items=points.filter(item=>item.kind===type && Number.isFinite(item.metrics?.[field]))
      .sort((a,b)=>b.metrics[field]-a.metrics[field]).slice(0,3);
    return items.length?`<section class="dash-card dash-objects"><h3>${title}</h3><ul>${items.map(item=>
      `<li><button type="button" data-dashboard-object="${textHTML(item.id)}"><span>${textHTML(item.name)}</span><b>${formatCivil(item.metrics[field],unit)}</b></button></li>`).join('')}</ul></section>`:'';
  };
  return `<p class="dash-note">按地图所收录的对象点位计数。港口吞吐量按原统计口径，可涵盖多个港区。</p>
    <ul class="dash-counts">${countRows.join('')}</ul>
    ${leaders('air','passengers','2025 年机场旅客吞吐量','人次')}
    ${leaders('port','cargo_tonnes','2025 年港口货物吞吐量','吨')}
    ${advisorRailHubs()}
    <details class="advisor-hubs"><summary>铁路站点名录</summary><ul class="advisor-sites">${points.filter(item=>item.kind==='station')
      .sort((a,b)=>civilDisplayName(a).localeCompare(civilDisplayName(b),'zh-CN'))
      .map(item=>`<li><button type="button" data-advisor-object="${textHTML(item.id)}">${textHTML(civilDisplayName(item))}${icon('pins')}</button></li>`).join('')}</ul>
      <p class="dash-note">按名称排列，收录历史名称或站点。</p></details>`;
}

function renderDashboard() {
  explorer.plot?.observer.disconnect();
  const focused=document.activeElement;
  const attr=panelBody.contains(focused)?[...focused.attributes].find(({name})=>name.startsWith('data-')):null;
  const scroll=panelBody.scrollTop;
  setAdvisorHighlight(null);
  const {topic}=dashboard;
  if (['facilities','resources','culture'].includes(topic) && !civil.error) initializeCivil();
  if (topic==='facilities' && !rail.error) activateRail();
  if (topic==='resources') {
    if (!cropView.error) activateCrops();
    if (!cropView.adminError) activateCropAdmin();
    if (!mining.error) activateMining();
  }
  const request=regionBlocks.view;
  panelBody.innerHTML=`<section class="explorer-panel dashboard-panel" aria-label="顾问内阁">
    <div class="explorer-heading"><div><h2>顾问内阁</h2><p>${geographyName()} · ${levelLabels[geography.level]}</p></div></div>
    ${explorerModeNav()}${advisorSwitcher()}
    ${request?`<p class="dash-empty">${request.error?'区划数据载入失败，请重试。':'正在载入当前区划数据…'}</p>`:
      advisorSummary()+(topic==='facilities'?dashboardFacilityCards():topic==='resources'?resourceAdvisorMarkup():'')
      +dashboardMetricCards(dashboardTopics[topic].metrics)}
  </section>`;
  if (!request) prepareAdvisorEcho();
  if (attr) panelBody.querySelector(`[${attr.name}="${CSS.escape(attr.value)}"]`)?.focus({preventScroll:true});
  panelBody.scrollTop=scroll;
}

function bindDashboard() {
  panelBody.addEventListener('change',event=>{
    if (!advisorCouncilVisible()) return;
    const input=event.target;
    if (input.hasAttribute('data-advisor-gdp-bubbles')) {
      advisorState.economyBubbles=input.checked;
      clearHover();
      queueDraw();
    } else if (input.hasAttribute('data-advisor-power-min')) {
      updateAdvisorPowerFilter(advisorState.powerFilter.fuels,Number(input.value));
    }
  });
  panelBody.addEventListener('click',event=>{
    if (!explorerActive()) return;
    const button=event.target.closest('button');
    if (!button) return;
    const {analysisMode,dashboardMetric,advisorCulture}=button.dataset;
    const dashboardTopic=button.dataset.dashboardTopic??button.dataset.advisorOpen;
    const dashboardRegion=button.dataset.dashboardRegion??button.dataset.advisorRegion;
    const dashboardObject=button.dataset.dashboardObject??button.dataset.advisorObject;
    const {advisorLevel,advisorFuel,advisorPowerPreset}=button.dataset;
    if (advisorLevel) {
      changeLevel(advisorLevel);
      panelBody.querySelector('.advisor-rail [aria-pressed="true"]')?.focus({preventScroll:true});
    }
    if (advisorPowerPreset) updateAdvisorPowerFilter(advisorPowerPresets[advisorPowerPreset].fuels,advisorState.powerFilter.minMw);
    if (advisorFuel!=null) {
      const {fuels,minMw}=advisorState.powerFilter;
      const chosen=new Set(fuels??civil.data.points.filter(item=>item.kind==='power').map(item=>item.fuel));
      if (!chosen.delete(advisorFuel)) chosen.add(advisorFuel);
      updateAdvisorPowerFilter(chosen,minMw);
    }
    if (button.hasAttribute('data-advisor-retry')) {
      initializeCivil();
      renderDashboard();
    }
    if (button.dataset.resourceAction==='crop') {
      markAdvisorMapOverride();
      withinCropMap();
    }
    if (button.dataset.resourceAction==='mining') {
      markAdvisorMapOverride();
      setLayer('mining');
    }
    if (analysisMode==='dashboard') {
      openAdvisors();
      panelBody.querySelector('[data-analysis-mode="dashboard"]')?.focus({preventScroll:true});
    }
    if (analysisMode==='compare' || dashboardTopic==='explorer') {
      explorer.mode='compare';
      explorer.hover=null;
      showPanel('explorer');
      panelBody.querySelector('[data-analysis-mode="compare"]')?.focus({preventScroll:true});
    } else if (dashboardTopic && Object.hasOwn(dashboardTopics,dashboardTopic)) {
      openAdvisors(dashboardTopic);
      panelBody.querySelector(`.advisor-rail [data-dashboard-topic="${dashboardTopic}"]`)?.focus({preventScroll:true});
    }
    if (advisorCulture) {
      advisorState.culture=advisorCulture;
      renderDashboard();
      panelBody.querySelector(`[data-advisor-culture="${advisorCulture}"]`)?.focus({preventScroll:true});
    }
    if (dashboardMetric && indicatorSpecs[dashboardMetric]) {
      markAdvisorMapOverride();
      setLayer(dashboardMetric,{render:false});
      button.focus({preventScroll:true});
    }
    if (dashboardRegion) {
      markAdvisorMapOverride();
      selectRegion(dashboardRegion,true,sharedViewURL(),false,'返回顾问内阁');
    }
    if (dashboardObject) {
      const item=civil.data?.points.find(obj=>obj.id===dashboardObject);
      if (!item) return;
      markAdvisorMapOverride();
      civil.active.add(item.kind);
      civil.disabled.delete(item.kind);
      strategyObjectsHidden=false;
      updateObjectButton();
      centerAt(...item.position,Math.max(view.scale,view.min*4.5),false);
      openCivilObject(item);
    }
  });
}
