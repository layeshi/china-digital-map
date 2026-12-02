'use strict';

const cityStatistics={
  municipal:{title:'市政公用设施',data:null,loading:false,error:false},
  housing:{title:'住宅销售价格指数',data:null,loading:false,error:false}
};
const cityConstructionNumber=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const cityHousingNumber=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1});
let cityHousingMeasure=1;

function requestCityStatistics(kind) {
  const state=cityStatistics[kind];
  if (state.data||state.loading) return;
  state.loading=true;
  state.error=false;
  loadWebData('city-'+kind).then(data=>{
    state.data=data;
  }).catch(()=>{
    state.error=true;
  }).finally(()=>{
    state.loading=false;
    for (const section of panelBody.querySelectorAll(`[data-city-statistic="${kind}"]`)) {
      const region=getRegion(section.dataset.cityStatRegion);
      const peer=getRegion(section.dataset.cityStatPeer);
      section.innerHTML=renderCityStatistics(kind,region,peer);
    }
  });
}

function cityStatisticsSection(kind,region,peer) {
  const state=cityStatistics[kind];
  if (!state.error) requestCityStatistics(kind);
  return `<section class="cv-statistics" data-city-statistic="${kind}" data-city-stat-region="${region.id}"
    ${peer?`data-city-stat-peer="${peer.id}"`:''}>${renderCityStatistics(kind,region,peer)}</section>`;
}

function renderCityStatistics(kind,region,peer) {
  const {title,data,error}=cityStatistics[kind];
  const heading=`<h3 class="cv-section-title">${title}</h3>`;
  if (error) return heading+`<p class="cv-note" role="status">数据暂不可用。</p>
    <button type="button" class="utility-button" data-city-stat-retry="${kind}">重试</button>`;
  if (!data) return heading+'<p class="cv-note" role="status">正在载入…</p>';
  return heading+(kind==='municipal'?cityMunicipalMetrics(data,region,peer):cityHousingMetrics(data,region));
}

function cityMunicipalMetrics(data,region,peer) {
  const current=data.rows[region.id];
  const other=peer&&data.rows[peer.id];
  if (!current&&!other) return '<p class="cv-note">年鉴暂无该范围的市政列值。</p>';
  const format=(value,unit)=>value==null?'—':cityConstructionNumber.format(value)+(unit==='%'?unit:' '+unit);
  const credit=`<p class="cv-note">2025 年 · 城市建设统计口径。比率和人均指标按年鉴原表。
    <a href="${textHTML(data.source.url)}" target="_blank" rel="noopener noreferrer">住建部年鉴表 1-1-1</a></p>`;
  if (peer) return `<table class="cv-compare"><thead><tr><th scope="col">指标</th>
    <th scope="col">${textHTML(region.name)}</th><th scope="col">${textHTML(peer.name)}</th></tr></thead><tbody>
    ${data.columns.map(([label,unit],index)=>`<tr><th scope="row">${textHTML(label)}</th>
      <td>${format(current?.[index],unit)}</td><td>${format(other?.[index],unit)}</td></tr>`).join('')}
    </tbody></table>${credit}`;
  return `<div class="cv-kpis">${data.columns.map(([label,unit],index)=>`<div class="cv-metric">
    <small>${textHTML(label)}</small><strong>${format(current[index],unit)}</strong></div>`).join('')}</div>${credit}`;
}

function cityHousingChart(months,values,measure) {
  const newHomes=values.map(row=>row[measure]);
  const resale=values.map(row=>row[measure+2]);
  const min=Math.min(98,Math.floor(Math.min(...newHomes,...resale)/2)*2);
  const max=Math.max(102,Math.ceil(Math.max(...newHomes,...resale)/2)*2);
  const x=index=>33+index*284/(months.length-1);
  const y=value=>12+(max-value)*72/(max-min);
  const middle=Math.floor((months.length-1)/2);
  const points=series=>series.map((value,index)=>`${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(' ');
  return `<figure class="cv-housing-chart"><svg viewBox="0 0 330 110" aria-hidden="true">
    <path class="cv-housing-grid" d="M33 12H317 M33 84H317"/>
    <path class="cv-housing-base" d="M33 ${y(100)}H317"/>
    <text x="29" y="16" text-anchor="end">${max}</text><text x="29" y="88" text-anchor="end">${min}</text>
    <polyline class="cv-housing-new" points="${points(newHomes)}"/><polyline class="cv-housing-resale" points="${points(resale)}"/>
    <text x="33" y="102" text-anchor="start">${months[0][0]}</text>
    <text x="${x(middle)}" y="102" text-anchor="middle">${months[middle][0]}</text>
    <text x="317" y="102" text-anchor="end">${months.at(-1)[0]}</text></svg>
    <figcaption><span>新建商品住宅</span><span>二手住宅</span><small>水平虚线为 100</small></figcaption></figure>`;
}

function cityHousingMetrics(data,region) {
  const values=data.rows[region.id];
  if (!values) return '<p class="cv-note">国家统计局 70 城监测范围内暂无该地数据。</p>';
  const months=data.months;
  const measure=cityHousingMeasure;
  const last=values.at(-1);
  const [period,,url]=months.at(-1);
  return `<label class="observed-picker">趋势口径<select data-city-housing-measure>
    <option value="1"${measure===1?' selected':''}>同比</option><option value="0"${measure===0?' selected':''}>环比</option>
    </select></label>
    <div class="cv-kpis"><div class="cv-metric"><small>新建商品住宅 · ${period}</small><strong>${cityHousingNumber.format(last[measure])}</strong></div>
    <div class="cv-metric"><small>二手住宅 · ${period}</small><strong>${cityHousingNumber.format(last[measure+2])}</strong></div></div>
    ${cityHousingChart(months,values,measure)}
    <p class="cv-note">环比以上月为 100，同比以上年同月为 100。调查采用国家统计局城市样本及市辖区口径。2026 年起使用 2025 年对比基期。
      <a href="${textHTML(url)}" target="_blank" rel="noopener noreferrer">最新一期原表</a></p>
    <details class="rail-provenance"><summary>查看各月数值和来源</summary>
    <table class="cv-compare"><thead><tr><th scope="col">月份 · 原表</th><th scope="col">新建商品住宅</th><th scope="col">二手住宅</th></tr></thead>
    <tbody>${months.map(([month,released,source],index)=>`<tr><th scope="row">
      <a href="${textHTML(source)}" target="_blank" rel="noopener noreferrer" title="${released} 发布">${month}</a></th>
      <td>${cityHousingNumber.format(values[index][measure])}</td><td>${cityHousingNumber.format(values[index][measure+2])}</td>
      </tr>`).reverse().join('')}</tbody></table></details>`;
}

function cityArchiveStatistics(region) {
  if (strategyCities.has(region.id) || (region.level!=='city' && !region.name.endsWith('市'))) return '';
  return `<details class="rail-provenance" data-city-stat-archive="${region.id}"><summary>城市市政与住宅</summary></details>`;
}

function bindCityStatistics() {
  panelBody.addEventListener('change',event=>{
    if (!event.target.matches('[data-city-housing-measure]')) return;
    cityHousingMeasure=Number(event.target.value);
    const section=event.target.closest('[data-city-statistic]');
    const region=getRegion(section.dataset.cityStatRegion);
    const expanded=section.querySelector('details').open;
    section.innerHTML=renderCityStatistics('housing',region);
    section.querySelector('details').open=expanded;
    section.querySelector('[data-city-housing-measure]').focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('[data-city-stat-retry]');
    if (button) requestCityStatistics(button.dataset.cityStatRetry);
  });
  panelBody.addEventListener('toggle',event=>{
    const host=event.target;
    if (!host.matches('[data-city-stat-archive]') || !host.open || host.querySelector('section')) return;
    const region=getRegion(host.dataset.cityStatArchive);
    host.insertAdjacentHTML('beforeend',cityStatisticsSection('municipal',region)+cityStatisticsSection('housing',region));
  },true);
}
