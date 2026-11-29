'use strict';

const knowledgePlaceGroups={
  university:{name:'“双一流”高校',rule:'第二轮建设名单中已核对的高校代表点。'},
  heritage:{name:'世界遗产',rule:'联合国教科文组织列名的世界遗产代表点。'},
  park:{name:'首批国家公园',rule:'面积取各园 2023—2030 年总体规划。点位是图册代表位置。'}
};
const knowledgeModes={sites:'地标名录',science:'高校科研',research:'逐校决算',culture:'公共文化'};
const knowledge={data:null,loading:null,error:false,group:'all',query:'',focus:null,page:0,points:[],visible:[],
  last:{science:'rdSpending',research:'universityResearch',culture:'libraryCount'}};
const knowledgePageSize=18;
const mapKnowledgeGroups = () => knowledge.group==='all'?Object.keys(knowledgePlaceGroups):[knowledge.group];
const knowledgeMode = (key=layer) => key==='knowledgeSites'?'sites':key==='universityResearch'?'research':indicatorSpecs[key]?.group;
const isKnowledgeLayer = key => Object.hasOwn(knowledgeModes,knowledgeMode(key));

function activateKnowledge() {
  if (knowledgeMode()==='research') { activateUniversityResearch(); return; }
  if (knowledgeMode()==='sites') {
    if (typeof knowledge.focus!=='string') knowledge.focus=null;
    initializeCivil();
    return;
  }
  if (typeof knowledge.focus!=='number') knowledge.focus=null;
  knowledge.last[knowledgeMode()]=layer;
  if (knowledge.data || knowledge.loading) return;
  knowledge.error=false;
  knowledge.loading=loadGzipData('offline-knowledge','assets/knowledge.bin?v=38').then(data=>{
    knowledge.data=data;
  }).catch(()=>{
    knowledge.error=true;
  }).finally(()=>{
    knowledge.loading=null;
    if (panelMode==='knowledge' && isKnowledgeLayer(layer)) renderKnowledgePanel();
  });
}

function withinKnowledgeLayer(next) {
  if (next!=='knowledgeSites' && (geography.level!=='province'||geography.parent)) resetNational();
  setLayer(next);
  showPanel('knowledge');
}

function knowledgeSites() {
  const query=knowledge.query.toLowerCase();
  const groups=mapKnowledgeGroups();
  const items=knowledge.points.filter(p=>groups.includes(p.kind)
    && (!query || civilNameMatches(p,query) ||
      [p.province,p.city,p.disciplines,p.planning?.distribution].some(value=>String(value??'').toLowerCase().includes(query))));
  return knowledge.group==='park'?items.sort((a,b)=>(b.planning?.areaKm2??0)-(a.planning?.areaKm2??0)):items;
}

function withinParkPlanning() {
  knowledge.group='park';
  knowledge.query='';
  knowledge.focus=null;
  knowledge.page=0;
  if (geography.parent) resetNational();
  withinKnowledgeLayer('knowledgeSites');
}

function initializeKnowledgeSites() {
  knowledge.points=civil.points.filter(p=>Object.hasOwn(knowledgePlaceGroups,p.kind))
    .sort((a,b)=>civilDisplayName(a).localeCompare(civilDisplayName(b),'zh-CN'));
  if (layer==='knowledgeSites'&&panelMode==='knowledge') renderKnowledgePanel();
}

function knowledgeSiteLegend() {
  return mapKnowledgeGroups().map(key=>[civilLayers[key].color,knowledgePlaceGroups[key].name]);
}

function drawKnowledgeSites() {
  if (layer==='universityResearch') { drawResearchSchools(); return; }
  if (layer!=='knowledgeSites') return;
  const {x,y,width,height,scale,min}=view;
  const space=scale/min>2.5?18:27;
  const occupied=new Set();
  const items=knowledgeSites();
  const focus=items.find(p=>p.id===knowledge.focus);
  const points=focus?[focus,...items.filter(p=>p!==focus)]:items;
  knowledge.visible=[];
  context.save();
  for (const item of points) {
    const px=x+item.position[0]*scale,py=y+item.position[1]*scale;
    if (px<0||py<0||px>width||py>height) continue;
    const cell=Math.floor(px/space)+','+Math.floor(py/space);
    if (occupied.has(cell)) continue;
    occupied.add(cell);
    knowledge.visible.push({item,px,py});
    drawCivilIcon(item.kind,px,py,item===focus?7.4:5.4);
    if (item===focus) {
      context.beginPath();
      context.arc(px,py,11,0,2*Math.PI);
      context.strokeStyle='#faf0bd';
      context.lineWidth=1.4;
      context.stroke();
    }
  }
  context.restore();
}

function hitKnowledgeSite(point) {
  if (layer==='universityResearch') return hitResearchSchool(point);
  if (layer!=='knowledgeSites') return null;
  let closest=null,distance=120;
  for (const {item,px,py} of knowledge.visible) {
    const d=(point.x-px)**2+(point.y-py)**2;
    if (d<distance) { closest=item;distance=d; }
  }
  return closest;
}

function openKnowledgeSite(item,locate=false) {
  if (layer==='universityResearch') { openResearchSchool(item,locate); return; }
  if (!item) return;
  knowledge.focus=item.id;
  if (locate) centerAt(...item.position,Math.max(view.scale,view.min*2.45),false);
  for (const button of panelBody.querySelectorAll('[data-knowledge-site]')) {
    button.setAttribute('aria-pressed',String(button.dataset.knowledgeSite===item.id));
  }
  queueDraw();
  openCivilObject(item);
}

function renderKnowledgeSites() {
  if (!civil.data) return `<p role="status">${civil.error?'地标资料暂不可用。':'正在载入地标资料。'}</p>`;
  const items=knowledgeSites();
  const pages=Math.max(1,Math.ceil(items.length/knowledgePageSize));
  knowledge.page=Math.max(0,Math.min(pages-1,knowledge.page));
  const start=knowledge.page*knowledgePageSize;
  return `<label class="observed-picker">名录分类<select id="knowledge-group"><option value="all">全部地标</option>
    ${Object.entries(knowledgePlaceGroups).map(([key,meta])=>`<option value="${key}"${key===knowledge.group?' selected':''}>${meta.name}</option>`).join('')}</select></label>
    <form id="knowledge-search" class="energy-search"><label class="observed-picker">搜索名录<input type="search" id="knowledge-query" maxlength="60" value="${textHTML(knowledge.query)}" placeholder="名称、所在地或学科"></label>
      <button type="submit" class="utility-button">搜索</button></form>
    <p class="profile-caption">已匹配 ${profilePopulation.format(items.length)} 处。${knowledge.group==='park'?'按规划总面积排序。':'地图使用名录代表点。'}</p>
    <ul class="topic-results">${items.slice(start,start+knowledgePageSize).map(item=>`<li>
      <button type="button" data-knowledge-site="${textHTML(item.id)}" aria-pressed="${item.id===knowledge.focus}">
       <i class="topic-dot" style="--topic-color:${civilLayers[item.kind].color}"></i><span><strong>${textHTML(civilDisplayName(item))}</strong>
       <small>${knowledgePlaceGroups[item.kind].name}${item.city?' · '+textHTML(item.city):''}</small></span>
       ${knowledge.group==='park'&&item.planning?`<b>${detailFormat.format(item.planning.areaKm2)} 平方公里</b>`:''}</button></li>`).join('')}</ul>
    <div class="rank-pages"><button type="button" data-knowledge-page="-1"${knowledge.page===0?' disabled':''}>上一页</button>
      <span>${knowledge.page+1} / ${pages}</span><button type="button" data-knowledge-page="1"${knowledge.page+1>=pages?' disabled':''}>下一页</button></div>
    <ul class="archive-notes">${mapKnowledgeGroups().map(key=>`<li>${knowledgePlaceGroups[key].rule}</li>`).join('')}</ul>`;
}

function knowledgeNumber(value,column) {
  if (value==null) return '原表空白';
  const number=detailFormat.format(value);
  return column.unit==='%'?number+'%':`${number} ${column.unit}`;
}

function renderKnowledgeStats(data) {
  const names=data.columns.filter(column=>indicatorSpecs[column.key]);
  const column=names.find(item=>item.key===layer);
  const nationwide=data.rows['100000'];
  const rows=Object.entries(data.rows).filter(([id])=>id!=='100000' && getRegion(id)?.level==='province');
  rows.sort((a,b)=>(b[1][layer]??-1)-(a[1][layer]??-1));
  const extras=data.columns.filter(item=>!indicatorSpecs[item.key] && Number.isFinite(nationwide?.[item.key]));
  const central=data.separateRows?.central;
  const hasCentral=Number.isFinite(central?.[layer]);
  const reference=column.source??data.source;
  return `<label class="observed-picker">统计指标<select id="knowledge-indicator">
    ${names.map(item=>`<option value="${item.key}"${item===column?' selected':''}>${textHTML(item.name)}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>全国 · ${textHTML(column.name)}<strong>${knowledgeNumber(nationwide?.[layer],column)}</strong></span>
    ${hasCentral?`<span>中央 · 原表单列<strong>${knowledgeNumber(central[layer],column)}</strong></span>`:''}
    ${extras.map(item=>`<span>${textHTML(item.name)} · 全国<strong>${knowledgeNumber(nationwide[item.key],item)}</strong>
      <a class="topic-summary-source" href="${textHTML((item.source??data.source).url)}" target="_blank" rel="noopener noreferrer">原表</a></span>`).join('')}</div>
    <ul class="topic-results">${rows.map(([id,row])=>`<li><button type="button" data-knowledge-province="${id}" aria-pressed="${Number(id)===knowledge.focus}">
      <span><strong>${textHTML(getRegion(id).name)}</strong></span><b>${knowledgeNumber(row[layer],column)}</b></button></li>`).join('')}</ul>
    <p class="profile-caption"><a href="${textHTML(reference.url)}" target="_blank" rel="noopener noreferrer">${textHTML(reference.title)}</a></p>`;
}

function renderKnowledgePanel() {
  const mode=knowledgeMode(), data=knowledge.data?.[mode];
  const time=mode==='sites'?'高校、世界遗产与国家公园':mode==='research'?
    (universityResearch.data?universityResearch.year+' 年 · 高校公开财务':'高校部门决算'):
    data?`${data.year} 年 · ${data.source.publisher}`:'省级统计';
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>科教与文化</h2><p>${textHTML(time)}</p></div></div>
    <nav class="analysis-switch" aria-label="科教文化主题">${Object.entries(knowledgeModes).map(([key,name])=>
      `<button type="button" data-knowledge-mode="${key}" aria-pressed="${key===mode}">${name}</button>`).join('')}</nav>
    ${mode==='sites'?renderKnowledgeSites():mode==='research'?renderUniversityResearch():data?renderKnowledgeStats(data):knowledge.error?
      '<p>科教文化资料暂不可用。</p><button type="button" id="knowledge-retry" class="utility-button">重试</button>':
      '<p role="status">正在载入科教文化资料。</p>'}</section>`;
  byId('knowledge-search')?.addEventListener('submit',event=>{
    event.preventDefault();
    knowledge.query=byId('knowledge-query').value.trim();
    resetKnowledgeSites('knowledge-query');
  });
}

function openKnowledgeProvince(region,locate=false) {
  if (region?.level!=='province') return false;
  const data=knowledge.data?.[knowledgeMode()];
  const row=data?.rows[String(region.id)];
  if (!row) return false;
  if (locate) fitRegion(region,.67,false);
  knowledge.focus=region.id;
  for (const button of panelBody.querySelectorAll('[data-knowledge-province]')) {
    button.setAttribute('aria-pressed',String(Number(button.dataset.knowledgeProvince)===region.id));
  }
  const columns=data.columns.filter(column=>indicatorSpecs[column.key]);
  byId('knowledge-detail-title').textContent=`${region.name} · ${knowledgeModes[knowledgeMode()]}`;
  const sources=[...new Map(columns.map(column=>{
    const source=column.source??data.source;
    return [source.url,source];
  })).values()];
  byId('knowledge-detail-content').innerHTML=`<p class="profile-caption">${data.year} 年 · ${textHTML(data.source.publisher)}</p>
    <dl class="detail-lines">${columns.map(column=>`<div><dt>${textHTML(column.name)}</dt><dd>${knowledgeNumber(row[column.key],column)}</dd></div>`).join('')}</dl>
    <ul>${(data.notes??[]).map(line=>`<li>${textHTML(line)}</li>`).join('')}</ul><ul>
      ${sources.map(source=>sourceMarkup({name:textHTML(source.title),owner:textHTML(source.publisher??data.source.publisher),url:textHTML(source.url)})).join('')}</ul>`;
  if (!byId('knowledge-detail').open) byId('knowledge-detail').showModal();
  return true;
}

function resetKnowledgeSites(control) {
  knowledge.page=0;
  if (!knowledgeSites().some(item=>item.id===knowledge.focus)) knowledge.focus=null;
  renderKnowledgePanel();
  byId(control)?.focus({preventScroll:true});
  updateLegend();
  queueDraw();
}

function bindKnowledge() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#knowledge-show-panel')) showPanel('knowledge');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='knowledge-indicator') {
      withinKnowledgeLayer(value);
      byId(id)?.focus({preventScroll:true});
    }
    if (id==='knowledge-group') {
      knowledge.group=value;
      resetKnowledgeSites(id);
    }
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button || panelMode!=='knowledge') return;
    const {knowledgeMode:mode,knowledgePage:page,knowledgeSite:site,knowledgeProvince:province}=button.dataset;
    if (mode) {
      if (mode!==knowledgeMode()) withinKnowledgeLayer(mode==='sites'?'knowledgeSites':knowledge.last[mode]);
      panelBody.querySelector(`[data-knowledge-mode="${mode}"]`)?.focus({preventScroll:true});
    }
    if (site) openKnowledgeSite(knowledge.points.find(item=>item.id===site),true);
    if (province) openKnowledgeProvince(getRegion(province),true);
    if (page) {
      knowledge.page+=Number(page);
      renderKnowledgePanel();
    }
    if (button.id==='knowledge-retry') {
      activateKnowledge();
      renderKnowledgePanel();
    }
  });
}

function knowledgeMetricNote(key) {
  if (indicatorSpecs[key].group==='science') {
    return '采用教育部汇编中 2023 年学校所在地统计。范围含理、工、农、医类普通高校及其附属医院。经费收入、经费支出、参与人数及折合全时当量各用原表口径。';
  }
  return '按《中国统计年鉴 2025》2024 年各表原值展示。图书馆流通为人次；文物系统国有博物馆的中央单位独列。各项单位和范围见原表。';
}
