'use strict';
let notebook, rankCommonFamily=null;
function studyBook(){
  if(!notebook){
    let saved;try{saved=JSON.parse(localStorage.getItem('atlas-comparison')||'{}')}catch{}
    notebook=createAtlasNotebook(indicatorSpecs,geography.all,saved);
  }
  return notebook;
}
function saveStudy(){try{localStorage.setItem('atlas-comparison',JSON.stringify(studyBook().lists))}catch{}}
const studyButton=(text,attrs)=>`<button type="button" class="utility-button" ${attrs}>${textHTML(text)}</button>`;
function rankBasis(key){
  const f=AtlasStudy.catalog(indicatorSpecs,geography.level).byKey[key];
  return {f,...AtlasStudy.coverage(f,geography.visible),fixed:f===rankCommonFamily};
}
function rankActions(c,key){
  const choices=c.years.map(m=>`<option value="${m.key}" ${key===m.key?'selected':''}>${textHTML(m.year)} · ${m.count} / ${geography.visible.length}</option>`).join('');
  return `<div class="study-actions">${c.years.length<2?'':`<label>排名年份 <select id="study-rank-year">${choices}</select></label>
    ${studyButton('覆盖最全年份 · '+c.best.year,'data-best-year="'+c.best.key+'"')}
    <label><input type="checkbox" id="study-common" ${c.fixed?'checked':''}>只比较各年都有数据的地区（${c.common.length}）</label>`}
    ${studyButton('多年趋势与地区对照','data-study-open')} ${studyButton('复制分析说明','data-study-note')}</div>`;
}
function studyExtraSearch(q){
  if(!q)return [];
  if(!civil.data&&!civil.loading&&!civil.error)initializeCivil();
  const objects=(civil.points||[]).filter(p=>civilNameMatches(p,q)||[p.code,p.official_name].some(v=>String(v||'').toLowerCase().includes(q))).slice(0,6)
    .map(p=>({kind:'object',id:p.id,name:civilDisplayName(p),hint:'地图对象 · '+civilFacilityType(p)}));
  return [...AtlasStudy.search(indicatorSpecs,geography.level,geography.coverage,q,8),...objects];
}
function chooseStudySearch(item){
  if(item.kind==='object'){locateSearchObject(civil.points.find(p=>p.id===item.id));return true}
  if(item.kind==='metric'){
    if(item.level!==geography.level)changeLevel(item.level);
    setLayer(item.id);geography.rankingLayer=item.id;showPanel('ranking');return true;
  }
  return false;
}
function openStudy(id){
  const b=studyBook(),r=id&&getRegion(id);
  b.scope(r?.level||geography.level);
  if(r){b.insert(r.id);saveStudy()}
  const key=indicatorSpecs[layer]?layer:panelMode==='ranking'?geography.rankingLayer:null;
  if(key)b.choose(key);
  for(const id of ['study-region','study-metric'])if(byId(id))byId(id).value='';
  const dlg=byId('study-dialog');if(!dlg.open)dlg.showModal();
  drawStudy();
}
function studyTrend(t){
  if(!t)return '';
  return `<figure class="study-trend"><figcaption>逐年趋势 · 共用刻度 ${textHTML(t.low)} 至 ${textHTML(t.high)}</figcaption>${t.lines.map(r=>
    `<div><span>${textHTML(r.name)}</span><div class="study-bars">${r.bars.map(p=>`<i title="${textHTML(p.year+' · '+p.value)}" style="height:${p.height}%"></i>`).join('')}</div></div>`).join('')}</figure>`;
}
function drawStudy(){
  const b=studyBook(),v=b.view(),dlg=byId('study-dialog');
  const select=(opts,i)=>opts.map((x,k)=>`<option value="${k}" ${k===i?'selected':''}>${textHTML(x)}</option>`).join('');
  const prev=dlg.querySelector(':focus'),fid=prev?.id,caret=prev?.selectionStart,old=Object.fromEntries(['region','metric'].map(k=>[k,byId('study-'+k)?.value||'']));
  const pill=(x,attr)=>studyButton(x.name,attr);
  const blocks=[...new Set(b.selected.map(r=>r.block).filter(k=>k&&!regionBlocks.loaded.has(k)))];
  byId('study-body').innerHTML=`<div class="study-actions"><label>区划层级 <select id="study-level">${Object.entries(levelLabels).map(([k,n])=>`<option value="${k}" ${k===v.level?'selected':''}>${n}</option>`).join('')}</select></label>
  <label>添加地区 <input id="study-region" type="search" placeholder="地区名称或代码"></label></div>
  <div class="study-actions">${v.matches.map(x=>pill(x,'data-insert="'+x.id+'"')).join('')}</div>
  <div class="study-actions">${v.regions.map(x=>studyButton(x.name+' ×','aria-label="移除'+textHTML(x.name)+'" data-remove="'+x.id+'"')).join('')||'尚未加入地区'}</div>
  <label>查找指标 <input id="study-metric" type="search" placeholder="如：人均预期寿命"></label>
  <details ${old.metric?'open':''}><summary>选择指标</summary><div class="study-actions">${v.metrics.map(x=>pill(x,'data-choose="'+x.key+'"')).join('')}</div></details>
  <h3>${textHTML(v.name)} <small>${textHTML(v.unit)}</small></h3>
  <div class="study-actions"><label>起始期 <select id="study-from">${select(v.years,v.from)}</select></label><label>结束期 <select id="study-to">${select(v.years,v.to)}</select></label>
  ${studyButton('在地图查看结束期','data-end-map')} ${studyButton('保留结束期指标','data-pin')}</div>
  <div class="study-actions">${v.fields.map(x=>studyButton(x.name+' ×','data-unpin="'+x.key+'"')).join('')}</div>
  ${blocks.length?'<p role="status" id="study-loading">正在载入所选地区…</p>':v.regions.length?`${studyTrend(v.trend)}<div class="study-table"><table><thead><tr><th>统计期／指标</th>${v.regions.map(r=>`<th>${textHTML(r.name)}</th>`).join('')}</tr></thead><tbody>${v.rows.map(r=>`<tr><th>${textHTML(r.label)}</th>${r.cells.map((c,i)=>`<td>${r.key&&c!=='—'?`<button class="metric-source-link" type="button" data-value-source="${r.key}" data-at="${v.regions[i].id}" title="查看口径与来源">${textHTML(c)}</button>`:textHTML(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>— 表示缺测。变化仅按有值的首末两期计算。</p>`:''}
  ${studyButton('复制分析说明','data-study-note="book"'+(blocks.length?' disabled':''))}`;
  for(const k of ['region','metric'])byId('study-'+k).value=old[k];
  const focus=fid&&byId(fid);if(focus){focus.focus();if(caret!=null&&focus.setSelectionRange)focus.setSelectionRange(caret,caret)}
  if(blocks.length)Promise.all(blocks.map(loadRegionBlock)).then(()=>{if(dlg.open)drawStudy()}).catch(()=>{if(byId('study-loading'))byId('study-loading').innerHTML='区划载入失败。'+studyButton('重试','data-study-retry')});
}
function webStudyNote(book){
  const level=book?studyBook().view().level:geography.level,scope=book?'所选'+levelLabels[level]:geographyName()+' · '+levelLabels[level];
  let rows=geography.visible,keys=[],details=[];
  if(book){
    const v=studyBook().view();rows=studyBook().selected;keys=v.keys;
    details=[v.regions.map(r=>r.name).join('、'),v.name+'（'+v.unit+'）',...v.rows.map(r=>r.label+'　'+r.cells.join(' / '))];
  }else if(comparingActive()){
    const x=explorer;rows=x.shown.map(v=>v.region);keys=[...new Set([x.x,x.y,x.size,x.color,...explorerFields(),...x.filters.filter(filterHasBounds).map(a=>a.metric)].filter(Boolean))];
    details=[byId('explorer-summary')?.textContent, '横轴 '+indicatorSpecs[x.x].name+'，纵轴 '+indicatorSpecs[x.y].name,x.size&&'点大小 '+indicatorSpecs[x.size].name,x.color&&'点颜色 '+indicatorSpecs[x.color].name, x.query&&'地区搜索 '+x.query,
      x.box&&'散点范围（横下限、横上限、纵下限、纵上限） '+x.box.map(n=>n??'不限').join(' / '),
      ...x.filters.filter(filterHasBounds).map(a=>indicatorSpecs[a.metric].name+' '+(a.min??'不限')+' 至 '+(a.max??'不限'))];
  }else if(panelMode==='ranking'){
    const key=geography.rankingLayer,c=rankBasis(key);keys=[key];rows=(c.fixed?c.common:rows).filter(r=>AtlasStudy.has(r,c.years.find(m=>m.key===key))&&(key!==layer||matchesLegend(r,indicatorSpecs[key])));
    details=[(c.fixed?'各年共同样本':'当年有值样本')+'，实际参排 '+rows.length+' / '+geography.visible.length];
  }else{
    if(indicatorSpecs[layer])keys=[layer];
    details=[byId('map-kicker').textContent,selectedRegion()?.name,keys.length?'有值地区 '+rows.filter(r=>Number.isFinite(r.metrics[indicatorSpecs[layer].property])).length+' / '+rows.length:''];
  }
  if(!book && indicatorSpecs[layer] && legendFiltered())details.push(indicatorSpecs[layer].name+' · 图例筛选 '+(legendRange?legendRange.join(' 至 '):'第 '+(legendBand+1)+' 档'));
  return {scope,details:[...details,...keys.map(k=>indicatorSpecs[k].name+' · '+indicatorYear(indicatorSpecs[k],level))],refs:keys.flatMap(k=>sourcesForIndicator(k,level,rows).map(id=>atlasSources[id]).filter(Boolean).map(s=>s.name+' '+(s.url||'')))};
}
async function copyStudyNote(button){
  const info=webStudyNote(button.dataset.studyNote==='book');
  let release;try{release=(await loadWebData('catalog')).release}catch{}
  const note=AtlasStudy.note({...info,release});
  try{await navigator.clipboard.writeText(note);button.textContent='已复制分析说明'}
  catch{const box=document.createElement('textarea');box.value=note;box.setAttribute('aria-label','分析说明');button.after(box);box.select();if(document.execCommand('copy')){box.remove();button.textContent='已复制分析说明'}}
}
function bindStudy(){
  document.addEventListener('click',e=>{
    const t=e.target.closest('button');if(!t)return;const d=t.dataset;
    if('studyOpen' in d||'studyAdd' in d)return openStudy(d.studyAdd);
    if(d.valueSource)return openIndicatorSource(d.valueSource,studyBook().view().level,d.at);
    if('studyNote' in d)return void copyStudyNote(t);
    if(d.bestYear){geography.page=0;setLayer(d.bestYear);return}
    if(!t.closest('#study-body'))return;
    const b=studyBook();
    if(d.insert)b.insert(d.insert);else if(d.remove)b.remove(d.remove);else if(d.choose)b.choose(d.choose);
    else if('pin' in d)b.pin();else if(d.unpin)b.unpin(d.unpin);
    else if('endMap' in d){const v=b.view();byId('study-dialog').close();changeLevel(v.level);setLayer(v.endKey);showPanel('ranking');return}
    else if(!('studyRetry' in d))return;
    saveStudy();drawStudy();
  });
  document.addEventListener('change',e=>{
    const t=e.target;
    if(t.id==='study-common'){rankCommonFamily=t.checked?rankBasis(geography.rankingLayer).f:null;geography.page=0;renderPanel()}
    if(t.id==='study-rank-year'){geography.page=0;setLayer(t.value)}
    if(t.id==='study-level'){studyBook().scope(t.value);for(const k of ['region','metric'])byId('study-'+k).value='';drawStudy()}
    if(['study-from','study-to'].includes(t.id)){studyBook().bound(t.id.slice(6),t.value);drawStudy()}
  });
  byId('study-body').addEventListener('input',e=>{if(['study-region','study-metric'].includes(e.target.id)){studyBook().filter(e.target.id.slice(6),e.target.value);drawStudy()}});
}

// Keep the current year when a family is selected, otherwise prefer the newest available match.
function groupedOptions(entries,active,terms){
  const families=AtlasStudy.catalog(indicatorSpecs,geography.level).byKey,chosen=new Map();
  for(const e of entries){
    if(e.id!==active&&!pickerMatches(e,terms))continue;
    const f=families[e.id],old=chosen.get(f),label=x=>indicatorYear(indicatorSpecs[x.id],geography.level)||'';
    if(!old||e.id===active||old.id!==active&&(Number(e.available)>Number(old.available)||e.available===old.available&&label(e)>label(old)))chosen.set(f,e);
  }
  return [...chosen.values()];
}
function axisYears(channel){
  const f=AtlasStudy.catalog(indicatorSpecs,geography.level).byKey[explorer[channel]];
  return f.members.length<2?'':`<label>${channel==='x'?'横轴':'纵轴'}年份<select data-axis-year="${channel}">${f.members.map(m=>`<option value="${m.key}" ${m.key===explorer[channel]?'selected':''}>${m.year}</option>`).join('')}</select></label>`;
}
