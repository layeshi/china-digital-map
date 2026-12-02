'use strict';

const publicServiceSelection = {data:{},loading:new Set(),errors:new Set(),focus:null,last:{},commodities:{},scopePage:0};
const statisticTopics = {...publicServiceTopics,...transportTopics,...airQualityTopics,...countyEconomyTopics,...monitoringTopics,...commutingTopics,...freightCityTopics,...localServiceTopics};
const publicServiceIndicatorTopics=Object.fromEntries(Object.entries(statisticTopics).flatMap(([topic,meta])=>meta.keys.map(key=>[key,topic])));
const isPublicServiceLayer = key => Object.hasOwn(publicServiceIndicatorTopics,key);
const publicServiceMode = (key=layer) => publicServiceIndicatorTopics[key];
const statisticTopic = (key=layer) => statisticTopics[publicServiceMode(key)];
const statisticFamily = (key=layer) => statisticTopic(key)?.family??'public-services';
const statisticAssetFamily = (key=layer) => statisticTopic(key)?.assetFamily??statisticFamily(key);
const isTransportPointLayer = (key=layer) => Boolean(statisticTopic(key)?.points);
const isRosterLayer = (key=layer) => statisticTopic(key)?.listingKey===key;
const rosterLegend = [['#8cbb8f','列入 2021 年名单'],['#626b65','其余区县']];
const statisticFamilyTab = (key=layer) => ({transport:'交通运行','air-quality':'空气质量','county-economy':'县域统计',commuting:'城市通勤','freight-city':'公路货运','local-services':'市县公共服务'})[statisticFamily(key)]??'公共服务';
const statisticFamilyName = (key=layer) => statisticFamily(key)==='public-services'?'医疗与公共服务':statisticFamilyTab(key);

function activatePublicServices() {
  const mode=publicServiceMode(), family=statisticAssetFamily();
  publicServiceSelection.last[mode]=layer;
  if (publicServiceSelection.data[mode] || publicServiceSelection.loading.has(family)) return;
  publicServiceSelection.errors.delete(family);
  publicServiceSelection.loading.add(family);
  loadWebData(family)
    .then(data=>{ Object.assign(publicServiceSelection.data,data); })
    .catch(()=>{ publicServiceSelection.errors.add(family); })
    .finally(()=>{
      publicServiceSelection.loading.delete(family);
      if (panelMode==='publicServices' && statisticAssetFamily()===family) renderPublicServices();
      if (isPublicServiceLayer(layer) && statisticAssetFamily()===family) {
        updateLegend();
        queueDraw();
      }
    });
}

function statisticRegionIsVisible(region,topic) {
  if (topic.allLevels) return Boolean(region);
  if (topic.points) return topic.regions.includes(region?.id);
  return region?.level===topic.level;
}

function parentWithinStatisticScope(scope) {
  for (let region=geography.parent;region;region=getRegion(region.parent)) {
    if (region.id===scope) return true;
  }
  return false;
}

function statisticScopeInView(topic) {
  return topic.scopes?.find(scope=>parentWithinStatisticScope(scope))??null;
}

function withinPublicServiceLayer(next) {
  const current=statisticTopic(next);
  if (!current) return;
  if (current.allLevels) {
    publicServiceSelection.scopePage=0;
    if (current.scope&&publicServiceMode()!==publicServiceMode(next)&&
        (!parentWithinStatisticScope(current.scope)||(current.levels&&!current.levels.includes(geography.level)))) {
      drillRegion(getRegion(current.scope));
      if (current.levels&&!current.levels.includes(geography.level)) changeLevel(current.levels[0]);
    }
    setLayer(next);
    showPanel('publicServices');
    return;
  }
  if (current.recordSources||current.paged) publicServiceSelection.scopePage=0;
  if (current.scopes) {
    if (!statisticScopeInView(current)) {
      if (!current.scope) {
        if (geography.parent) resetNational();
      } else if (publicServiceMode()!==publicServiceMode(next)||geography.parent||geography.level!==current.level) {
        drillRegion(getRegion(current.scope));
      }
    }
    if (geography.level!==current.level) changeLevel(current.level);
  } else if (current.scope) {
    if (!parentWithinStatisticScope(current.scope)) drillRegion(getRegion(current.scope));
    if (geography.level!==current.level) changeLevel(current.level);
  } else if (!current.scope) {
    if (geography.parent) resetNational();
    if (geography.level!==current.level) changeLevel(current.level);
  }
  setLayer(next);
  showPanel('publicServices');
}

function publicServiceValue(value,column) {
  if (value==null) return column.missingLabel??'原表空白';
  if (column.categoryLabel) return column.categoryLabel;
  const format=Number.isInteger(column.decimals)?Number(value).toLocaleString('zh-CN',{
    minimumFractionDigits:column.decimals,maximumFractionDigits:column.decimals
  }):fullServiceNumber.format(value);
  return format+(column.unit==='%'?'%':' '+column.unit);
}

function serviceColumnAtLevel(data,column,level) {
  const decimals=column.decimalsByLevel?.[level]??data.displayDecimals?.[level];
  return Number.isInteger(decimals)?{...column,decimals}:column;
}

function serviceColumnSource(data,column,level) {
  return data.columnLinks?.[column.key]?.[level]??column.source;
}

function publicServiceColumnGroups(columns) {
  const groups=new Map();
  for (const column of columns) {
    const section=column.section??'主要指标';
    if (!groups.has(section)) groups.set(section,[]);
    groups.get(section).push(column);
  }
  return groups;
}

function renderAnnualSeries(title,entries,selectedYear,format) {
  const maximum=Math.max(0,...entries.map(({value})=>Number.isFinite(value)?value:0));
  return `<section class="annual-series"><h3>${textHTML(title)}</h3><ol>
    ${entries.map(({year,value,label,annotation,formatted})=>`<li${year===selectedYear?' class="current-year"':''}>
      <span>${textHTML(label??year)}</span><i aria-hidden="true" style="--year-fill:${maximum>0&&Number.isFinite(value)?Math.max(0,value/maximum*100):0}%"></i>
    <b>${textHTML(formatted??format(value))}${annotation?`<small>${textHTML(annotation)}</small>`:''}</b></li>`).join('')}</ol></section>`;
}

function publicServiceRows(data,topic) {
  const rows=topic.allLevels||topic.scope||topic.scopes?
    geography.visible.map(region=>[String(region.id),data.rows[String(region.id)]]).filter(([,record])=>record):
    Object.entries(data.rows).filter(([id])=>statisticRegionIsVisible(getRegion(id),topic));
  if (topic.sourceOrder) {
    const current=new Map(rows);
    return data.sourceOrder.filter(id=>current.has(id)).map(id=>[id,current.get(id)]);
  }
  return rows.sort((a,b)=>(b[1][layer]??-Infinity)-(a[1][layer]??-Infinity)||a[0].localeCompare(b[0]));
}

function airQualityCoverage(data,id,year) {
  const details=data.coverage?.[String(id)];
  const period=details?.[year];
  return period?{...period,sampleCells:details.sampleCells}:null;
}

function coverageAreaText(coverage) {
  return coverage?coverage.validAreaPct.toFixed(2)+'%':'—';
}

function renderPublicServiceStats(data,topic) {
  const column=data.columns.find(entry=>entry.key===layer);
  const indicators=data.columns.filter(entry=>entry.year===column.year&&entry.period===column.period);
  const groups=publicServiceColumnGroups(indicators);
  const rows=publicServiceRows(data,topic);
  const coverage=rows.filter(([,row])=>Number.isFinite(row[layer])).length;
  const ranked=rows.map(([,row])=>row[layer]).filter(Number.isFinite);
  const top=Math.max(0,...ranked), bottom=Math.min(0,...ranked);
  const zero=bottom<0?100*Math.abs(bottom)/(top-bottom):0;
  const summaryId=topic.allLevels&&geography.parent?geography.parent.id:topic.summaryId;
  const total=data.rows[String(summaryId)]?.[layer];
  const scope=statisticScopeInView(topic);
  const level=geography.level;
  const regionColumn=serviceColumnAtLevel(data,column,level);
  const summaryColumn=serviceColumnAtLevel(data,column,getRegion(summaryId)?.level??level);
  const reference=serviceColumnSource(data,column,level)??data.scopeSources?.[scope]??data.source;
  const nationalSource=column.nationalSource??data.nationalSource;
  const areaLabel=topic.allLevels?(geography.parent?.name??topic.summaryLabel??getRegion(topic.scope)?.name):
    topic.scope?getRegion(topic.scope).short:'全国';
  const isLocal=topic.family==='local-services';
  const isCounty=topic.family==='county-economy';
  const supplemental=data.supplementalRows?.[column.period??column.year];
  const regionLevel=topic.points?'城市':topic.levelLabels?.[level]??levelLabels[topic.allLevels?level:topic.level]??'省级';
  const summaryCoverage=topic.allLevels?airQualityCoverage(data,summaryId,column.year):null;
  const paginate=topic.allLevels||topic.recordSources||topic.paged;
  const pageCount=paginate?Math.max(1,Math.ceil(rows.length/rankPageSize)):1;
  const page=paginate?Math.min(publicServiceSelection.scopePage,pageCount-1):0;
  const visible=paginate?rows.slice(page*rankPageSize,(page+1)*rankPageSize):rows;
  return `${data.years?.length>1?`<label class="observed-picker">统计年份<select id="public-service-year">
    ${[...data.years].reverse().map(year=>`<option value="${year}"${year===column.year?' selected':''}>${textHTML(data.columns.find(entry=>entry.year===year)?.periodLabel??year+' 年')}</option>`).join('')}</select></label>`:''}
    ${data.periods?.length>1?`<label class="observed-picker">统计期<select id="public-service-period">
      ${[...data.periods].reverse().map(period=>`<option value="${textHTML(period.key)}"${period.key===column.period?' selected':''}>${textHTML(period.label)}</option>`).join('')}</select></label>`:''}
    ${topic.scopes?`<label class="observed-picker">统计范围<select id="county-stats-scope"><option value="all">所有已收录省份</option>
      ${topic.scopes.map(id=>`<option value="${id}"${scope===id?' selected':''}>${textHTML(getRegion(id).name)}</option>`).join('')}</select></label>`:''}
    ${!topic.allLevels||indicators.length>1?`<label class="observed-picker">统计指标<select id="public-service-indicator">
    ${[...groups].map(([name,columns])=>`<optgroup label="${textHTML(name)}">${columns.map(entry=>
      `<option value="${entry.key}"${entry===column?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`:''}
    ${isLocal&&topic.scope&&!parentWithinStatisticScope(topic.scope)?`<button type="button" id="local-service-home" class="utility-button">${textHTML(getRegion(topic.scope).name)}分区查看</button>`:''}
    ${topic.levels&&!topic.levels.includes(level)?`<p class="profile-caption">此专题公开的统计层级为${topic.levels.map(key=>levelLabels[key]).join('、')}。</p>`:''}
    <div class="observed-totals">${topic.listingLabel?`<span>${textHTML(topic.listingLabel)}<strong>${rows.length} 个</strong></span>`:topic.summaryId===null?
      `<span>${topic.pointLabel?topic.pointLabel+'覆盖':topic.points?'原表列报':regionLevel+'覆盖'}<strong>${topic.points&&!topic.pointLabel?coverage+' 城':coverage+' / '+rows.length}</strong></span>`:
      `<span>${textHTML(areaLabel)} · ${textHTML(column.name)}<strong>${publicServiceValue(total,summaryColumn)}</strong></span>
      <span>${regionLevel}覆盖<strong>${coverage} / ${rows.length}</strong></span>`}</div>
    ${summaryCoverage?`<p class="profile-caption">汇总范围有效格网面积 ${coverageAreaText(summaryCoverage)}。</p>`:''}
    ${column.note?`<p class="profile-caption">${textHTML(column.note)}</p>`:''}
    ${statisticTableExport(topic)?`<details class="service-turnover"><summary>数据范围与统计口径</summary>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}
      ${statisticDatasetCredit(data)}</details>`:''}
    ${nationalSource?`<p class="profile-caption">全国合计取自<a href="${textHTML(nationalSource.url)}" target="_blank" rel="noopener noreferrer">全国年度原表</a>。</p>`:''}
    ${data.nationalSupplement?renderNationalTurnover(data.nationalSupplement):''}
    ${data.nationalCommodities?renderNationalCommodities(data.nationalCommodities):''}
    ${supplemental?`<details class="service-turnover"><summary>${textHTML(data.supplementalTitle??'原表单列功能区')}</summary>
      <p class="profile-caption">${textHTML(column.name)} · ${textHTML(column.periodLabel??column.year+' 年')}</p><dl class="detail-lines">
      ${Object.values(supplemental).map(row=>`<div><dt>${textHTML(row.name)}</dt><dd>${publicServiceValue(row[column.baseKey],column)}</dd></div>`).join('')}</dl>
      <p class="profile-caption"><a href="${textHTML(reference.url)}" target="_blank" rel="noopener noreferrer">查看本项统计原表</a></p></details>`:''}
    ${data.coverage?`<button type="button" id="air-quality-export" class="utility-button">下载当前范围（CSV）</button>`:''}
    ${isCounty&&rows.length?`<button type="button" id="county-stats-export" class="utility-button">下载区县数据（CSV）</button>`:''}
    ${topic.family==='freight-city'?'<button type="button" id="freight-city-roads" class="utility-button">查看分配路段</button>':''}
    ${statisticTableExport(topic)&&rows.length?`<button type="button" id="${statisticTableExport(topic)}" class="utility-button">下载${column.year?'本年':''}${topic.pointLabel??(isLocal?regionLevel:'城市')}数据（CSV）</button>`:''}
    ${data.partnerships&&rows.length?'<button type="button" id="rural-partnerships-export" class="utility-button">下载结对明细（CSV）</button>':''}
    ${topic.monitoring&&rows.length?`<button type="button" id="monitoring-export" class="utility-button">下载城市监测汇总（CSV）</button>`:''}
    <ul class="topic-results service-results">${visible.map(([id,row])=>{
      const region=getRegion(id);
      const value=row[layer];
      const end=Number.isFinite(value)&&top>bottom?100*(value-bottom)/(top-bottom):zero;
      const from=Math.min(zero,end),to=Math.max(zero,end);
      const sample=topic.allLevels?airQualityCoverage(data,id,column.year):null;
      return `<li><button type="button" data-public-service-region="${id}" aria-pressed="${id===String(publicServiceSelection.focus)}" style="--service-start:${from}%;--service-end:${to}%;--service-color:${value<0?'#ac795c43':'#7999b032'}">
        <span><strong>${textHTML(region.name)}</strong>${sample?`<small>有效格网面积 ${coverageAreaText(sample)}</small>`:''}</span><b>${publicServiceValue(value,regionColumn)}</b></button></li>`;
    }).join('')}</ul>
    ${pageCount>1?`<div class="rank-pages"><button type="button" data-service-page="${page-1}"${page===0?' disabled':''}>上一页</button>
      <span>${page+1} / ${pageCount}</span><button type="button" data-service-page="${page+1}"${page===pageCount-1?' disabled':''}>下一页</button></div>`:''}
    <p class="profile-caption"><a href="${textHTML(reference.url)}" target="_blank" rel="noopener noreferrer">${textHTML(reference.title)}</a></p>`;
}

function renderNationalTurnover(data) {
  const row=data.rows['100000'];
  return `<details class="service-turnover"><summary>全国运输周转量</summary>
    <dl class="detail-lines">${data.columns.map(column=>`<div><dt>${textHTML(column.name)}</dt><dd>${publicServiceValue(row[column.key],column)}</dd></div>`).join('')}</dl>
    <p class="profile-caption">按运输量和距离统计。表中为全国原值。<a href="${textHTML(data.source.url)}" target="_blank" rel="noopener noreferrer">行业统计公报</a></p>
    ${statisticTopics.turnover?'<button type="button" data-public-service-mode="turnover" class="utility-button">查看分省周转量</button>':''}
    </details>`;
}

function exportAirQuality(data,topic) {
  const column=data.columns.find(entry=>entry.key===layer);
  const cells=[['区划代码','区划名称','层级','年份',column.name+'（'+column.unit+'）','有效格点数','区划格点数','有效格网面积（%）'],
    ...publicServiceRows(data,topic).map(([id,row])=>{
      const region=getRegion(id), sample=airQualityCoverage(data,id,column.year);
      return [id,region.name,levelLabels[region.level],column.year,row[layer],sample?.validCells,sample?.sampleCells,sample?.validAreaPct];
    })];
  const csv='\uFEFF'+cells.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`九域图志-${column.year}年${topic.exportName}-${levelLabels[geography.level]}.csv`);
}

function exportCountyStatistics(data,topic) {
  const cells=[['区划代码','区划名称','统计年份',...data.columns.map(col=>col.name+'（'+col.unit+'）')],
    ...publicServiceRows(data,topic).map(([id,row])=>[id,getRegion(id).name,data.columns[0].year,...data.columns.map(col=>row[col.key])])];
  const csv='\uFEFF'+cells.map(row=>row.map(cell=>'"'+String(cell??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const scope=statisticScopeInView(topic);
  const place=scope?getRegion(scope).short:'已收录省份';
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`九域图志-2024年${place}县域统计.csv`);
}

function exportMonitoring(data,topic) {
  const columns=data.columns.filter(col=>col.year===data.columns.find(entry=>entry.key===layer).year);
  const rows=[['区划代码','原表城市','原表序号','统计年份',...columns.map(col=>col.name+(col.unit?'（'+col.unit+'）':''))],
    ...publicServiceRows(data,topic).map(([id,row])=>{
      const source=data.citySourceRows?.[id];
      return [id,source?.name??getRegion(id).name,source?.number,columns[0].year,...columns.map(col=>row[col.key])];
    })];
  const csv='\uFEFF'+rows.map(row=>row.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`九域图志-${columns[0].year}年城市空气质量监测.csv`);
}

function nationalCommoditySelection(profile) {
  const mode=publicServiceMode();
  const state=publicServiceSelection.commodities[mode]??{};
  const year=profile.years.includes(state.year)?state.year:profile.year;
  const column=profile.columns.find(entry=>entry.key===state.metric)??profile.columns[0];
  const rows=year===profile.year?profile.rows:profile.history[year];
  return {year,column,rows,open:Boolean(state.open)};
}

function renderCommodityReport(profile) {
  const {year,column,rows}=nationalCommoditySelection(profile);
  const reference=profile.yearSources[year]??profile.source;
  const scope=profile.yearScopes?.[year];
  const categories=profile.categories.filter(category=>category.key!=='total')
    .sort((a,b)=>(rows[b.key]?.[column.key]??-Infinity)-(rows[a.key]?.[column.key]??-Infinity));
  const maximum=Math.max(1,...categories.map(category=>rows[category.key]?.[column.key]??0));
  return `<label class="observed-picker">货类统计年份<select id="national-commodity-year">${[...profile.years].reverse().map(period=>
    `<option value="${period}"${period===year?' selected':''}>${period} 年${profile.yearScopes?.[period]?' · '+textHTML(profile.yearScopes[period]):''}</option>`).join('')}</select></label>
    <label class="observed-picker">货类指标<select id="national-commodity-indicator">${profile.columns.map(entry=>
    `<option value="${entry.key}"${entry===column?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</select></label>
    <p class="profile-caption">${year} 年${scope?' · '+textHTML(scope):''}原表合计 <strong>${textHTML(publicServiceValue(rows.total[column.key],column))}</strong></p>
    <dl class="detail-lines commodity-lines">${categories.map(category=>{
      const value=rows[category.key]?.[column.key];
      return `<div data-commodity-key="${category.key}" style="--commodity-fill:${value==null?0:value/maximum*100}%"><dt>${textHTML(category.name)}</dt>
        <dd>${textHTML(publicServiceValue(value,column))}</dd></div>`;
    }).join('')}</dl>
    <button type="button" id="national-commodity-download" class="utility-button">下载当年货类（CSV）</button>
    ${(profile.notes??[]).map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}
    <p class="profile-caption"><a href="${textHTML(reference.url)}" target="_blank" rel="noopener noreferrer">${textHTML(reference.title)}</a></p>`;
}

function renderNationalCommodities(profile) {
  const {open}=nationalCommoditySelection(profile);
  return `<details id="national-commodities" class="service-turnover"${open?' open':''}><summary>${textHTML(profile.title)}</summary>
    <div id="national-commodity-report">${renderCommodityReport(profile)}</div></details>`;
}

function downloadCommodityYear(profile) {
  const {year,rows}=nationalCommoditySelection(profile);
  const cells=[['货类',...profile.columns.map(column=>column.name+'（'+column.unit+'）')],
    ...profile.categories.map(category=>[category.name,...profile.columns.map(column=>rows[category.key]?.[column.key]??'')])];
  const csv='\uFEFF'+cells.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),`九域图志-${year}年${profile.title}.csv`);
}

function statisticTableExport(topic) {
  return {commuting:'commuting-export','freight-city':'freight-city-export','local-services':'local-services-export'}[topic?.family];
}

function statisticDatasetCredit(data) {
  if (!data.credits) return '';
  return `<p class="profile-caption">${textHTML(data.credits)}（${textHTML(data.source.version)}）
    <a href="${textHTML(data.source.doi)}" target="_blank" rel="noopener noreferrer">数据集</a>
    ${data.licenses.map(license=>`<a href="${textHTML(license.url)}" target="_blank" rel="noopener noreferrer">${textHTML(license.name)}</a>`).join(' · ')}</p>`;
}

function exportStatisticTable(data,topic) {
  const {year,period}=data.columns.find(column=>column.key===layer);
  const columns=data.columns.filter(column=>column.year===year&&column.period===period);
  const edition=columns[0].periodLabel;
  const headers=[data.sourceRegionCodes?'图资源代码':'行政区划代码','行政单元',...(topic.allLevels?['层级']:[]),...(year?['观测年份']:[]),...(period||edition?['统计期']:[]),
    ...columns.map(column=>column.name+'（'+column.unit+'）')];
  const rows=publicServiceRows(data,topic).map(([id,record])=>{
    const region=getRegion(id);
    return [data.sourceRegionCodes?.[id]??id,region.name,
      ...(topic.allLevels?[topic.levelLabels?.[region.level]??levelLabels[region.level]]:[]),...(year?[year]:[]),...(period||edition?[edition??period]:[]),
      ...columns.map(column=>record[column.key])];
  });
  const suffix=topic.allLevels?'-'+levelLabels[geography.level]:'';
  saveUrbanCSV([headers,...rows],`九域图志-${period?period+'-':year?year+'年':''}${topic.exportLabel??'城市通勤'}${suffix}.csv`);
}

function exportRuralPartnerships(data,topic) {
  const headers=['行政区划代码','区县','社会组织','业务主管单位或所属地区','名单年份','原表页','原表链接'];
  const rows=publicServiceRows(data,topic).flatMap(([id])=>data.partnerships[id].map(org=>
    [id,getRegion(id).name,org.name,org.supervisor,2023,org.page,data.partnershipSource.url+'#page='+org.page]));
  saveUrbanCSV([headers,...rows],'九域图志-2023年乡村振兴结对帮扶明细.csv');
}

function renderPublicServices() {
  const mode=publicServiceMode();
  const data=publicServiceSelection.data[mode];
  const topic=statisticTopic(), family=statisticFamily(), title=statisticFamilyName();
  const variants=Object.entries(statisticTopics).filter(([,entry])=>(entry.family??'public-services')===family&&
    (family!=='local-services'||(topic.scope===710000)===(entry.scope===710000)));
  const current=data?.columns.find(entry=>entry.key===layer);
  const period=current?.periodLabel??(current?.year?current.year+' 年':topic.period);
  const publisher=data&&current?serviceColumnSource(data,current,geography.level)?.publisher??data.source.publisher:null;
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>${textHTML(topic.heading??title)}</h2><p>${textHTML(period)}${publisher?' · '+textHTML(publisher):''}</p></div></div>
    ${variants.length>1?`<nav class="analysis-switch public-service-nav" aria-label="${title}主题">${variants.map(([key,entry])=>
      `<button type="button" data-public-service-mode="${key}" aria-pressed="${mode===key}">${textHTML(entry.label)}</button>`).join('')}</nav>`: ''}
    ${data?renderPublicServiceStats(data,topic):publicServiceSelection.errors.has(statisticAssetFamily())?
      '<p>专题资料暂不可用。</p><button type="button" id="public-services-retry" class="utility-button">重试</button>':
      '<p role="status">正在载入专题资料。</p>'}</section>`;
}

function openPublicServiceRegion(region,locate=false) {
  const mode=publicServiceMode();
  const topic=statisticTopic();
  if (!topic || !statisticRegionIsVisible(region,topic)) return false;
  const data=publicServiceSelection.data[mode];
  const row=region&&data?.rows[String(region.id)];
  if (!row) return false;
  if (locate) {
    if (topic.points) centerAt(region.x,region.y,Math.max(view.scale,view.min*2.2),true);
    else fitRegion(region,.67,false);
  }
  publicServiceSelection.focus=region.id;
  if (topic.points) queueDraw();
  for (const button of panelBody.querySelectorAll('[data-public-service-region]')) {
    button.setAttribute('aria-pressed',String(button.dataset.publicServiceRegion===String(region.id)));
  }
  const column=data.columns.find(entry=>entry.key===layer);
  const selectedColumns=data.columns.filter(entry=>entry.year===column.year&&entry.period===column.period);
  const sections=publicServiceColumnGroups(selectedColumns);
  const province=namedAncestors(region).find(parent=>parent.level==='province');
  const reference=data.scopeSources?.[province?.id]??data.source;
  const scopedSource=serviceColumnSource(data,column,region.level)??reference;
  const referenceEntries=selectedColumns.map(column=>{
    const local=(topic.recordSources||topic.monitoring)?atlasSources[region.localSources?.[column.key]]:null;
    const source=local?{title:local.name,url:local.url,publisher:local.owner}:serviceColumnSource(data,column,region.level)??reference;
    return [source.url,source];
  });
  const contextSources=data.contextSources?.[String(region.id)]??[];
  const sources=[...new Map([...referenceEntries,...contextSources.map(source=>[source.url,source])]).values()];
  byId('public-service-title').textContent=`${region.name} · ${topic.label}`;
  const series=data.years?.length>1?data.columns.filter(entry=>entry.baseKey===column.baseKey).map(entry=>({
    year:entry.year,value:row[entry.key],
    formatted:publicServiceValue(row[entry.key],serviceColumnAtLevel(data,entry,region.level)),
    annotation:data.coverage?'有效面积 '+coverageAreaText(airQualityCoverage(data,region.id,entry.year)):null,
  })):[];
  const sample=topic.allLevels?airQualityCoverage(data,region.id,column.year):null;
  const previous=data.priorValues?.[region.id];
  const earlier=selectedColumns.filter(column=>previous?.[column.key]);
  const priorBoundary=data.priorBoundaryRows?.[region.id];
  const priorColumns=selectedColumns.filter(entry=>Object.hasOwn(priorBoundary??{},entry.key));
  const flags=data.cellFlags?.[region.id];
  const childLevels=geography.children.get(region.id)?.map(child=>child.level)??[];
  const canDrill=topic.allLevels&&childLevels.some(level=>!topic.levels||topic.levels.includes(level));
  const related=Object.entries(localServiceTopics).filter(([key,item])=>key!==publicServiceMode()&&
    item.scope===region.id&&region.level==='city'&&item.levels?.includes('county'));
  const drillLabel=topic.family==='local-services'?'查看下辖区域统计':'查看下辖区域空气质量';
  const rowNotes=[...(data.annotations?.[String(region.id)]??[]),
    ...(data.annotationsByYear?.[String(region.id)]?.[column.year]??[])];
  const partners=data.partnerships?.[region.id];
  byId('public-service-content').innerHTML=`<p class="profile-caption">${textHTML(column.periodLabel??(column.year?column.year+' 年':topic.period))} · ${textHTML(scopedSource.publisher)}</p>
    ${sample?`<p class="profile-caption">有效格网面积 ${coverageAreaText(sample)} · ${fullServiceNumber.format(sample.validCells)} / ${fullServiceNumber.format(sample.sampleCells)} 个格点</p>`:''}
    ${canDrill?`<button type="button" class="utility-button" ${topic.family==='local-services'?'data-service-drill':'data-air-quality-drill'}="${textHTML(region.id)}">${drillLabel}</button>`:''}
    ${related.map(([,item])=>`<button type="button" class="utility-button" data-linked-local-service="${textHTML(item.defaultKey)}">
      查看${textHTML(item.heading)}</button>`).join('')}
    ${[...sections].map(([name,columns])=>`<section class="service-details-section"><h3>${textHTML(name)}</h3>
    <dl class="detail-lines">${columns.map(column=>{
      const flag=flags?.[column.key], note=data.flagNotes?.[flag];
      return `<div><dt>${textHTML(column.name)}</dt><dd>${publicServiceValue(row[column.key],serviceColumnAtLevel(data,column,region.level))}
        ${note?`<small title="${textHTML(note)}">${textHTML(flag)}</small>`:''}</dd></div>`;
    }).join('')}</dl></section>`).join('')}
    ${series.length?renderAnnualSeries(column.name,series,column.year):''}
    ${partners?.length?`<section class="service-details-section"><h3>2023 年结对社会组织</h3>
      <dl class="detail-lines">${partners.map(org=>`<div><dt>${textHTML(org.name)}</dt>
      <dd>${textHTML(org.supervisor)} · <a href="${textHTML(data.partnershipSource.url+'#page='+org.page)}" target="_blank" rel="noopener noreferrer">第 ${org.page} 页</a></dd></div>`).join('')}</dl></section>`:''}
    ${earlier.length?`<details class="service-turnover"><summary>上一版报告的同年原值</summary>
      <dl class="detail-lines">${earlier.map(column=>{
        const {value,source}=previous[column.key];
        return `<div><dt>${textHTML(column.name)}</dt><dd>${publicServiceValue(value,column)}
          <a class="topic-summary-source" href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">${source.reportYear} 版原表</a></dd></div>`;
      }).join('')}</dl></details>`:''}
    ${priorColumns.length?`<details class="service-turnover"><summary>历史区界明细</summary>
      <p class="profile-caption">${column.year} 年 · 采用当时公布的区界。</p>
      <dl class="detail-lines">${priorColumns.map(entry=>`<div><dt>${textHTML(entry.name)}</dt>
        <dd>${publicServiceValue(priorBoundary[entry.key],entry)}</dd></div>`).join('')}</dl></details>`:''}
     ${rowNotes.map(line=>`<p class="profile-caption">${textHTML(line)}</p>`).join('')}
    <ul>${(data.notes??[]).map(line=>`<li>${textHTML(line)}</li>`).join('')}</ul>${statisticDatasetCredit(data)}<ul>
      ${sources.map(source=>sourceMarkup({name:source.title,owner:source.publisher??data.source.publisher,url:source.url})).join('')}</ul>`;
  if (!byId('public-service-detail').open) byId('public-service-detail').showModal();
  return true;
}

function bindPublicServices() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#public-service-show-panel')) showPanel('publicServices');
  });
  byId('public-service-content').addEventListener('click',event=>{
    const linked=event.target.closest('[data-linked-local-service]')?.dataset.linkedLocalService;
    if (linked&&isPublicServiceLayer(linked)) {
      byId('public-service-detail').close();
      withinPublicServiceLayer(linked);
      return;
    }
    const button=event.target.closest('[data-air-quality-drill],[data-service-drill]');
    if (!button||!statisticTopic()?.allLevels) return;
    const region=getRegion(button.dataset.serviceDrill??button.dataset.airQualityDrill);
    if (!region) return;
    byId('public-service-detail').close();
    drillRegion(region);
    showPanel('publicServices');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='county-stats-scope') {
      const topic=statisticTopic(), next=layer;
      if (!topic?.scopes) return;
      if (value==='all') resetNational();
      else if (topic.scopes.includes(Number(value))) drillRegion(getRegion(value));
      else return;
      changeLevel(topic.level);
      setLayer(next);
      showPanel('publicServices');
      byId(id)?.focus({preventScroll:true});
      return;
    }
    if (id==='national-commodity-year'||id==='national-commodity-indicator') {
      const mode=publicServiceMode(), profile=publicServiceSelection.data[mode]?.nationalCommodities;
      if (!profile) return;
      const current=nationalCommoditySelection(profile);
      publicServiceSelection.commodities[mode]={
        year:id==='national-commodity-year'?Number(value):current.year,
        metric:id==='national-commodity-indicator'?value:current.column.key,
        open:true,
      };
      byId('national-commodity-report').innerHTML=renderCommodityReport(profile);
      byId(id).focus({preventScroll:true});
      return;
    }
    if (event.target.id==='public-service-year') {
      const data=publicServiceSelection.data[publicServiceMode()];
      const current=data?.columns.find(entry=>entry.key===layer);
      const available=data?.columns.filter(entry=>entry.year===Number(event.target.value))??[];
      const next=available.find(entry=>entry.baseKey===current?.baseKey)??available[0];
      if (next) withinPublicServiceLayer(next.key);
      byId('public-service-year')?.focus({preventScroll:true});
      return;
    }
    if (event.target.id==='public-service-period') {
      const data=publicServiceSelection.data[publicServiceMode()];
      const current=data?.columns.find(entry=>entry.key===layer);
      const available=data?.columns.filter(entry=>entry.period===event.target.value)??[];
      const next=available.find(entry=>entry.baseKey===current?.baseKey)??available[0];
      if (next) withinPublicServiceLayer(next.key);
      byId('public-service-period')?.focus({preventScroll:true});
      return;
    }
    if (event.target.id!=='public-service-indicator') return;
    withinPublicServiceLayer(event.target.value);
    byId('public-service-indicator')?.focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button || panelMode!=='publicServices') return;
    if (button.id==='national-commodity-download') {
      downloadCommodityYear(publicServiceSelection.data[publicServiceMode()].nationalCommodities);
      return;
    }
    const topic=statisticTopic(), data=publicServiceSelection.data[publicServiceMode()];
    if (button.id==='rural-partnerships-export'&&data?.partnerships) {
      exportRuralPartnerships(data,topic);
      return;
    }
    if (button.id==='air-quality-export'&&topic?.allLevels&&data) {
      exportAirQuality(data,topic);
      return;
    }
    if (button.id==='county-stats-export'&&topic?.recordSources&&data) {
      exportCountyStatistics(data,topic);
      return;
    }
    if (button.id==='monitoring-export'&&topic?.monitoring&&data) {
      exportMonitoring(data,topic);
      return;
    }
    if (button.id==='local-service-home'&&topic?.family==='local-services') {
      drillRegion(getRegion(topic.scope));
      if (topic.levels&&!topic.levels.includes(geography.level)) changeLevel(topic.levels[0]);
      showPanel('publicServices');
      return;
    }
    if (button.id==='freight-city-roads'&&topic?.family==='freight-city') {
      withinFreightRoads();
      return;
    }
    if (button.id===statisticTableExport(topic)&&data) {
      exportStatisticTable(data,topic);
      return;
    }
    if (button.dataset.servicePage&&(topic?.allLevels||topic?.recordSources||topic?.paged)&&data) {
      publicServiceSelection.scopePage=Number(button.dataset.servicePage);
      renderPublicServices();
      panelBody.querySelector('.service-results button')?.focus({preventScroll:true});
      return;
    }
    const {publicServiceMode:mode,publicServiceRegion:region}=button.dataset;
    if (mode && mode!==publicServiceMode()) {
      withinPublicServiceLayer(publicServiceSelection.last[mode]??statisticTopics[mode].defaultKey);
      panelBody.querySelector(`[data-public-service-mode="${mode}"]`)?.focus({preventScroll:true});
    }
    if (region) openPublicServiceRegion(getRegion(region),true);
    if (button.id==='public-services-retry') {
      activatePublicServices();
      renderPublicServices();
    }
  });
}

function publicServiceMetricNote(key) {
  return publicServiceMetricNotes[key]??transportMetricNotes[key]??airQualityMetricNotes[key]??countyEconomyMetricNotes[key]??monitoringMetricNotes[key]??commutingMetricNotes[key]??freightCityMetricNotes[key]??localServiceMetricNotes[key]??'沿用来源原表的指标口径、单位和统计期间，保留原表空白。';
}
