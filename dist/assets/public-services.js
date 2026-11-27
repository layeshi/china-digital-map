'use strict';

const publicServiceSelection = {data:null,loading:null,error:false,focus:null,last:{}};
const publicServiceIndicatorTopics=Object.fromEntries(Object.entries(publicServiceTopics).flatMap(([topic,meta])=>meta.keys.map(key=>[key,topic])));
const isPublicServiceLayer = key => Object.hasOwn(publicServiceIndicatorTopics,key);
const publicServiceMode = (key=layer) => publicServiceIndicatorTopics[key];

function activatePublicServices() {
  publicServiceSelection.last[publicServiceMode()]=layer;
  if (publicServiceSelection.data || publicServiceSelection.loading) return;
  publicServiceSelection.error=false;
  publicServiceSelection.loading=loadGzipData('offline-public-services','assets/public-services.bin?v=12')
    .then(data=>{ publicServiceSelection.data=data; })
    .catch(()=>{ publicServiceSelection.error=true; })
    .finally(()=>{
      publicServiceSelection.loading=null;
      if (panelMode==='publicServices' && isPublicServiceLayer(layer)) renderPublicServices();
    });
}

function withinPublicServiceLayer(next) {
  const current=publicServiceTopics[publicServiceMode(next)];
  if (!current) return;
  if (current.scope && (geography.level!==current.level || geography.parent?.id!==current.scope)) {
    drillRegion(getRegion(current.scope));
  } else if (!current.scope && (geography.level!=='province' || geography.parent)) {
    resetNational();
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
    .filter(([id])=>getRegion(id)?.level===topic.level)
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
    <span>${topic.level==='city'?'地市':'省级'}覆盖<strong>${coverage} / ${rows.length}</strong></span></div>
    ${column.note?`<p class="profile-caption">${textHTML(column.note)}</p>`:''}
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

function renderPublicServices() {
  const mode=publicServiceMode();
  const data=publicServiceSelection.data?.[mode];
  const topic=publicServiceTopics[mode];
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>医疗与公共服务</h2><p>${textHTML(topic.period)}${data?' · '+textHTML(data.source.publisher):''}</p></div></div>
    <nav class="analysis-switch public-service-nav" aria-label="公共服务主题">${Object.entries(publicServiceTopics).map(([key,entry])=>
      `<button type="button" data-public-service-mode="${key}" aria-pressed="${mode===key}">${textHTML(entry.label)}</button>`).join('')}</nav>
    ${data?renderPublicServiceStats(data,topic):publicServiceSelection.error?
      '<p>公共服务资料暂不可用。</p><button type="button" id="public-services-retry" class="utility-button">重试</button>':
      '<p role="status">正在载入公共服务资料。</p>'}</section>`;
}

function openPublicServiceRegion(region,locate=false) {
  const mode=publicServiceMode();
  const topic=publicServiceTopics[mode];
  if (region?.level!==topic?.level) return false;
  const data=publicServiceSelection.data?.[mode];
  const row=region&&data?.rows[String(region.id)];
  if (!row) return false;
  if (locate) fitRegion(region,.67,false);
  publicServiceSelection.focus=region.id;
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
      withinPublicServiceLayer(publicServiceSelection.last[mode]??publicServiceTopics[mode].defaultKey);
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
  return publicServiceMetricNotes[key]??'沿用来源原表的指标口径、单位和统计期间，保留原表空白。';
}
