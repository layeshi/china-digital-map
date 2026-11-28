'use strict';

const dashboardTopics = {
  people:{name:'人口与教育',icon:'users',metrics:['population','population2022','density','urban','urbanization2022','child','senior','outOfProvinceHukouPct','schooling','higher','universities']},
  economy:{name:'区域经济',icon:'coins',metrics:['economy','gdpPerCapita','gdpGrowth','industry','services','retail','budgetRevenue','budgetExpenditure','agricultureJobs','manufacturing','knowledgeJobs']},
  living:{name:'生活与公共服务',icon:'building',metrics:['incomeAll','incomeUrban','incomeRural','housing','rentalHousingPct','ownerSourceHousingPct','tapwater','cars','beds']},
  land:{name:'地形与土地覆盖',icon:'mountain',metrics:['area','elevation','forest','cropland','built','watercover']},
  facilities:{name:'交通与设施',icon:'map',metrics:[]},
  resources:{name:'资源与农业',icon:'mountain',metrics:[]}
};
const dashboard = {topic:'people'};
const dashboardActive = () => explorerActive() && explorer.mode==='dashboard';

function explorerModeNav() {
  return `<nav class="analysis-switch" aria-label="分析方式">
    <button type="button" data-analysis-mode="compare" aria-pressed="${explorer.mode==='compare'}">指标对比</button>
    <button type="button" data-analysis-mode="dashboard" aria-pressed="${explorer.mode==='dashboard'}">专题顾问</button>
  </nav>`;
}

function dashboardQuantile(sorted,ratio) {
  const index=(sorted.length-1)*ratio;
  const low=Math.floor(index),high=Math.ceil(index);
  return sorted[low]+(sorted[high]-sorted[low])*(index-low);
}

function dashboardMetricCard(key) {
  const spec=indicatorSpecs[key];
  const pool=geography.visible;
  const rows=pool.filter(region=>Number.isFinite(region.metrics[spec.property]))
    .sort((a,b)=>a.metrics[spec.property]-b.metrics[spec.property]);
  const covered=rows.length;
  const denominator=pool.length;
  const count=`${profilePopulation.format(covered)} / ${profilePopulation.format(denominator)} 个地区`;
  const source=`<button class="dash-source" type="button" data-metric-source="${key}">口径与来源</button>`;
  const label=value=>indicatorValue(value,spec,true);
  const year=indicatorYear(spec,geography.level);
  if (!covered) return `<article class="dash-card"><header><strong>${spec.name}</strong>${source}</header>
      <p class="dash-card-meta">${year} · ${count}</p><p class="dash-empty">当前范围无数据</p></article>`;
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

function dashboardFacilityCards() {
  if (!civil.data) return `<p class="dash-empty">${civil.error?'交通与设施数据暂未载入。':'正在载入交通与设施数据。'}</p>`;
  const parent=geography.parent;
  const shape=parent?getRegionPath(parent):null;
  const bounds=parent?.bounds;
  const points=civil.data.points.filter(item=>{
    if (!shape) return true;
    const [x,y]=item.position;
    return x>=bounds[0] && x<=bounds[2] && y>=bounds[1] && y<=bounds[3] && context.isPointInPath(shape,x,y,'evenodd');
  });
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
    ${leaders('port','cargo_tonnes','2025 年港口货物吞吐量','吨')}`;
}

function renderDashboard() {
  explorer.plot?.observer.disconnect();
  const topic=dashboardTopics[dashboard.topic];
  if (dashboard.topic==='facilities' && !civil.error) initializeCivil();
  if (dashboard.topic==='resources') {
    if (!cropView.error) activateCrops();
    if (!cropView.adminError) activateCropAdmin();
    if (!mining.error) activateMining();
  }
  const label=dashboard.topic==='facilities'?geographyName():`${geographyName()} · ${levelLabels[geography.level]}`;
  panelBody.innerHTML=`<section class="explorer-panel dashboard-panel" aria-label="专题顾问">
    <div class="explorer-heading"><div><h2>专题顾问</h2><p>${label}</p></div></div>
    ${explorerModeNav()}
    <nav class="dashboard-topics" aria-label="专题">
      ${Object.entries(dashboardTopics).map(([id,meta])=>`<button type="button" data-dashboard-topic="${id}" aria-pressed="${id===dashboard.topic}">${icon(meta.icon)}${meta.name}</button>`).join('')}
    </nav>
    ${dashboard.topic==='facilities'?dashboardFacilityCards():dashboard.topic==='resources'?resourceAdvisorMarkup():`
    <p class="dash-note">按当前层级统计已有数据的地区。中位数和四分位数把每个地区等权计入。</p>
    <div class="dashboard-cards">${topic.metrics.map(dashboardMetricCard).join('')}</div>`}
  </section>`;
}

function bindDashboard() {
  panelBody.addEventListener('click',event=>{
    if (!explorerActive()) return;
    const button=event.target.closest('button');
    if (!button) return;
    const {analysisMode,dashboardTopic,dashboardMetric,dashboardRegion,dashboardObject}=button.dataset;
    if (button.dataset.resourceAction==='crop') withinCropMap();
    if (button.dataset.resourceAction==='mining') setLayer('mining');
    if (analysisMode && ['compare','dashboard'].includes(analysisMode)) {
      explorer.mode=analysisMode;
      explorer.hover=null;
      renderPanel();
      panelBody.querySelector(`[data-analysis-mode="${analysisMode}"]`)?.focus({preventScroll:true});
      queueDraw();
    }
    if (dashboardTopic && Object.hasOwn(dashboardTopics,dashboardTopic)) {
      dashboard.topic=dashboardTopic;
      renderDashboard();
      panelBody.querySelector(`[data-dashboard-topic="${dashboardTopic}"]`)?.focus({preventScroll:true});
    }
    if (dashboardMetric && indicatorSpecs[dashboardMetric]) {
      setLayer(dashboardMetric);
      panelBody.querySelector(`[data-dashboard-metric="${dashboardMetric}"]`)?.focus({preventScroll:true});
    }
    if (dashboardRegion) selectRegion(dashboardRegion,true,sharedViewURL());
    if (dashboardObject) {
      const item=civil.data?.points.find(obj=>obj.id===dashboardObject);
      if (!item) return;
      civil.active.add(item.kind);
      civil.disabled.delete(item.kind);
      updateObjectButton();
      centerAt(...item.position,Math.max(view.scale,view.min*4.5),false);
      openCivilObject(item);
    }
  });
}
