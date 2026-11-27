'use strict';

const publicServiceSelection = {data:{},loading:new Set(),errors:new Set(),focus:null,last:{}};
const statisticTopics = {...publicServiceTopics,...transportTopics};
const publicServiceIndicatorTopics=Object.fromEntries(Object.entries(statisticTopics).flatMap(([topic,meta])=>meta.keys.map(key=>[key,topic])));
const isPublicServiceLayer = key => Object.hasOwn(publicServiceIndicatorTopics,key);
const publicServiceMode = (key=layer) => publicServiceIndicatorTopics[key];
const statisticTopic = (key=layer) => statisticTopics[publicServiceMode(key)];
const statisticFamily = (key=layer) => statisticTopic(key)?.family??'public-services';
const isTransportPointLayer = (key=layer) => Boolean(statisticTopic(key)?.points);
const statisticFamilyName = (key=layer) => statisticFamily(key)==='transport'?'交通运行':'医疗与公共服务';

function activatePublicServices() {
  const mode=publicServiceMode(), family=statisticFamily();
  publicServiceSelection.last[mode]=layer;
  if (publicServiceSelection.data[mode] || publicServiceSelection.loading.has(family)) return;
  publicServiceSelection.errors.delete(family);
  publicServiceSelection.loading.add(family);
  loadGzipData(`offline-${family}`,`assets/${family}.bin?v=13`)
    .then(data=>{ Object.assign(publicServiceSelection.data,data); })
    .catch(()=>{ publicServiceSelection.errors.add(family); })
    .finally(()=>{
      publicServiceSelection.loading.delete(family);
      if (panelMode==='publicServices' && statisticFamily()===family) renderPublicServices();
      if (isPublicServiceLayer(layer) && statisticFamily()===family) {
        updateLegend();
        queueDraw();
      }
    });
}

function statisticRegionIsVisible(region,topic) {
  if (topic.points) return topic.regions.includes(region?.id);
  return region?.level===topic.level;
}

function withinPublicServiceLayer(next) {
  const current=statisticTopic(next);
  if (!current) return;
  if (current.scope && (geography.level!==current.level || geography.parent?.id!==current.scope)) {
    drillRegion(getRegion(current.scope));
  } else if (!current.scope) {
    if (geography.parent) resetNational();
    if (geography.level!==current.level) changeLevel(current.level);
  }
  setLayer(next);
  showPanel('publicServices');
}

function publicServiceValue(value,column) {
  if (value==null) return '原表空白';
  const format=Number.isInteger(column.decimals)?Number(value).toLocaleString('zh-CN',{
    minimumFractionDigits:column.decimals,maximumFractionDigits:column.decimals
  }):fullServiceNumber.format(value);
  return format+(column.unit==='%'?'%':' '+column.unit);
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

function renderPublicServiceStats(data,topic) {
  const column=data.columns.find(entry=>entry.key===layer);
  const groups=publicServiceColumnGroups(data.columns.filter(entry=>isPublicServiceLayer(entry.key)));
  const rows=Object.entries(data.rows)
    .filter(([id])=>statisticRegionIsVisible(getRegion(id),topic))
    .sort((a,b)=>(b[1][layer]??-Infinity)-(a[1][layer]??-Infinity) || a[0].localeCompare(b[0]));
  const coverage=rows.filter(([,row])=>Number.isFinite(row[layer])).length;
  const ranked=rows.map(([,row])=>row[layer]).filter(Number.isFinite);
  const top=Math.max(0,...ranked), bottom=Math.min(0,...ranked);
  const zero=bottom<0?100*Math.abs(bottom)/(top-bottom):0;
  const total=data.rows[String(topic.summaryId)]?.[layer];
  const reference=column.source??data.source;
  const areaLabel=topic.scope?getRegion(topic.scope).short:'全国';
  return `<label class="observed-picker">统计指标<select id="public-service-indicator">
    ${[...groups].map(([name,columns])=>`<optgroup label="${textHTML(name)}">${columns.map(entry=>
      `<option value="${entry.key}"${entry===column?' selected':''}>${textHTML(entry.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <div class="observed-totals"><span>${textHTML(areaLabel)} · ${textHTML(column.name)}<strong>${publicServiceValue(total,column)}</strong></span>
    <span>${topic.points?'城市':topic.level==='city'?'地市':'省级'}覆盖<strong>${coverage} / ${rows.length}</strong></span></div>
    ${column.note?`<p class="profile-caption">${textHTML(column.note)}</p>`:''}
    ${data.nationalSupplement?renderNationalTurnover(data.nationalSupplement):''}
    <ul class="topic-results service-results">${rows.map(([id,row])=>{
      const region=getRegion(id);
      const value=row[layer];
      const end=Number.isFinite(value)&&top>bottom?100*(value-bottom)/(top-bottom):zero;
      const from=Math.min(zero,end),to=Math.max(zero,end);
      return `<li><button type="button" data-public-service-region="${id}" aria-pressed="${Number(id)===publicServiceSelection.focus}" style="--service-start:${from}%;--service-end:${to}%;--service-color:${value<0?'#ac795c43':'#7999b032'}">
        <span><strong>${textHTML(region.name)}</strong></span><b>${publicServiceValue(value,column)}</b></button></li>`;
    }).join('')}</ul>
    <p class="profile-caption"><a href="${textHTML(reference.url)}" target="_blank" rel="noopener noreferrer">${textHTML(reference.title)}</a></p>`;
}

function renderNationalTurnover(data) {
  const row=data.rows['100000'];
  return `<details class="service-turnover"><summary>全国运输周转量</summary>
    <dl class="detail-lines">${data.columns.map(column=>`<div><dt>${textHTML(column.name)}</dt><dd>${publicServiceValue(row[column.key],column)}</dd></div>`).join('')}</dl>
    <p class="profile-caption">按运输量和距离统计。表中为全国原值。<a href="${textHTML(data.source.url)}" target="_blank" rel="noopener noreferrer">行业统计公报</a></p>
    </details>`;
}

function renderPublicServices() {
  const mode=publicServiceMode();
  const data=publicServiceSelection.data[mode];
  const topic=statisticTopic(), family=statisticFamily(), title=statisticFamilyName();
  const variants=Object.entries(statisticTopics).filter(([,entry])=>(entry.family??'public-services')===family);
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>${title}</h2><p>${textHTML(topic.period)}${data?' · '+textHTML(data.source.publisher):''}</p></div></div>
    <nav class="analysis-switch public-service-nav" aria-label="${title}主题">${variants.map(([key,entry])=>
      `<button type="button" data-public-service-mode="${key}" aria-pressed="${mode===key}">${textHTML(entry.label)}</button>`).join('')}</nav>
    ${data?renderPublicServiceStats(data,topic):publicServiceSelection.errors.has(family)?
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
    button.setAttribute('aria-pressed',String(Number(button.dataset.publicServiceRegion)===region.id));
  }
  const sections=publicServiceColumnGroups(data.columns);
  const sources=[...new Map(data.columns.map(column=>{
    const source=column.source??data.source;
    return [source.url,source];
  })).values()];
  byId('public-service-title').textContent=`${region.name} · ${topic.label}`;
  byId('public-service-content').innerHTML=`<p class="profile-caption">${textHTML(topic.period)} · ${textHTML(data.source.publisher)}</p>
    ${[...sections].map(([name,columns])=>`<section class="service-details-section"><h3>${textHTML(name)}</h3>
    <dl class="detail-lines">${columns.map(column=>`<div><dt>${textHTML(column.name)}</dt><dd>${publicServiceValue(row[column.key],column)}</dd></div>`).join('')}</dl></section>`).join('')}
    ${(data.annotations?.[String(region.id)]??[]).map(line=>`<p class="profile-caption">${textHTML(line)}</p>`).join('')}
    <ul>${(data.notes??[]).map(line=>`<li>${textHTML(line)}</li>`).join('')}</ul><ul>
      ${sources.map(source=>sourceMarkup({name:textHTML(source.title),owner:textHTML(source.publisher??data.source.publisher),url:textHTML(source.url)})).join('')}</ul>`;
  if (!byId('public-service-detail').open) byId('public-service-detail').showModal();
  return true;
}

function bindPublicServices() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#public-service-show-panel')) showPanel('publicServices');
  });
  panelBody.addEventListener('change',event=>{
    if (event.target.id!=='public-service-indicator') return;
    withinPublicServiceLayer(event.target.value);
    byId('public-service-indicator')?.focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button || panelMode!=='publicServices') return;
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
  return publicServiceMetricNotes[key]??transportMetricNotes[key]??'沿用来源原表的指标口径、单位和统计期间，保留原表空白。';
}
