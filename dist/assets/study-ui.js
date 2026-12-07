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
function openStudy(id,metric){
  const b=studyBook(),r=id&&getRegion(id);
  b.scope(r?.level||geography.level);
  if(r){b.insert(r.id);saveStudy()}
  const key=metric||(indicatorSpecs[layer]?layer:panelMode==='ranking'?geography.rankingLayer:
    !id&&comparingActive()?explorer.y:null);
  if(key)b.choose(key);
  byId('study-region').value=byId('study-metric').value='';
  byId('study-picker').open=false;
  const dlg=byId('study-dialog');if(!dlg.open)dlg.showModal();
  drawStudy();
}
function studyTrend(t){
  if(!t)return '';
  return `<figure class="study-trend"><figcaption>逐年趋势 · 共用刻度 ${textHTML(t.low)} 至 ${textHTML(t.high)}</figcaption>${t.lines.map(r=>
    `<div><span>${textHTML(r.name)}</span><div class="study-bars">${r.bars.map(p=>`<i title="${textHTML(p.year+' · '+p.value)}" style="height:${p.height}%"></i>`).join('')}</div></div>`).join('')}</figure>`;
}
function drawStudyMatches(kind,v){
  if(kind==='region')byId('study-matches').innerHTML=v.matches.map(x=>studyButton(x.name,'data-insert="'+x.id+'"')).join('');
  else byId('study-choices').innerHTML=v.metrics.map(x=>studyButton(x.name,'data-choose="'+x.key+'"')).join('');
}
function drawStudy(){
  const b=studyBook(),v=b.view(),dlg=byId('study-dialog');
  const select=(opts,i)=>opts.map((x,k)=>`<option value="${k}" ${k===i?'selected':''}>${textHTML(x)}</option>`).join('');
  const blocks=[...new Set(b.selected.map(r=>r.block).filter(k=>k&&!regionBlocks.loaded.has(k)))];
  byId('study-level').innerHTML=Object.entries(levelLabels).map(([k,n])=>`<option value="${k}" ${k===v.level?'selected':''}>${n}</option>`).join('');
  drawStudyMatches('region',v);
  drawStudyMatches('metric',v);
  byId('study-selected').innerHTML=v.regions.map(x=>studyButton(x.name+' ×','aria-label="移除'+textHTML(x.name)+'" data-remove="'+x.id+'"')).join('')||'尚未加入地区';
  byId('study-heading').innerHTML=`${textHTML(v.name)} <small>${textHTML(v.unit)}</small>`;
  byId('study-from').innerHTML=select(v.years,v.from);
  byId('study-to').innerHTML=select(v.years,v.to);
  byId('study-fields').innerHTML=v.fields.map(x=>studyButton(x.name+' ×','data-unpin="'+x.key+'"')).join('');
  const output=byId('study-output');
  output.hidden=!blocks.length&&!v.regions.length;
  output.innerHTML=blocks.length?'<p role="status" id="study-loading">正在载入所选地区…</p>':v.regions.length?`${studyTrend(v.trend)}<div class="study-table"><table><thead><tr><th>统计期／指标</th>${v.regions.map(r=>`<th>${textHTML(r.name)}</th>`).join('')}</tr></thead><tbody>${v.rows.map(r=>`<tr><th>${textHTML(r.label)}</th>${r.cells.map((c,i)=>`<td>${r.key&&c!=='—'?`<button class="metric-source-link" type="button" data-value-source="${r.key}" data-at="${v.regions[i].id}" title="查看口径与来源">${textHTML(c)}</button>`:textHTML(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>— 表示缺测。变化仅按有值的首末两期计算。</p>`:'';
  const note=dlg.querySelector('[data-study-note="book"]');
  note.disabled=blocks.length>0;
  note.textContent='复制分析说明';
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
    const plotSettings=[x.logX&&'对数 X',x.logY&&'对数 Y',x.zoomShown&&x.matching&&'适应筛中'].filter(Boolean);
    details=[byId('explorer-summary')?.textContent, '横轴 '+indicatorSpecs[x.x].name+'，纵轴 '+indicatorSpecs[x.y].name,x.size&&'点大小 '+indicatorSpecs[x.size].name,x.color&&'点颜色 '+indicatorSpecs[x.color].name, x.query&&'地区搜索 '+x.query,
      byId('explorer-stats')?.textContent,plotSettings.length&&'散点设置 '+plotSettings.join('、'),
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
    if(t.id==='study-level'){studyBook().scope(t.value);byId('study-region').value=byId('study-metric').value='';byId('study-picker').open=false;drawStudy()}
    if(['study-from','study-to'].includes(t.id)){studyBook().bound(t.id.slice(6),t.value);drawStudy()}
  });
  for(const kind of ['region','metric']){
    const field=byId('study-'+kind);
    let composing=false;
    function updateMatches(){
      const b=studyBook();
      b.filter(kind,field.value);
      drawStudyMatches(kind,b.view());
      if(kind==='metric')byId('study-picker').open=Boolean(field.value);
    }
    field.addEventListener('compositionstart',()=>{composing=true});
    field.addEventListener('compositionend',()=>{composing=false;updateMatches()});
    field.addEventListener('input',event=>{if(!composing&&!event.isComposing)updateMatches()});
  }
}

// Fold matching years first, and keep the current selection even when it falls outside the search.
function groupedOptions(entries,active,terms){
  const families=AtlasStudy.catalog(indicatorSpecs,geography.level).byKey,chosen=new Map();
  const label=e=>indicatorYear(indicatorSpecs[e.id],geography.level)||'';
  for(const e of entries){
    if(!pickerMatches(e,terms))continue;
    const f=families[e.id],old=chosen.get(f);
    if(!old||e.id===active||old.id!==active&&(Number(e.available)>Number(old.available)||e.available===old.available&&label(e)>label(old)))chosen.set(f,e);
  }
  const options=[...chosen.values()],current=entries.find(e=>e.id===active);
  if(current&&!options.includes(current))options.push(current);
  return options;
}
function explorerYearOptions(key){
  const f=AtlasStudy.catalog(indicatorSpecs,geography.level).byKey[key];
  if(!f||f.members.length<2)return '';
  const rows=geography.visible;
  return AtlasStudy.coverage(f,rows).years.map(m=>`<option value="${m.key}"${m.key===key?' selected':''}>${m.year} · ${m.count?`${m.count}/${rows.length}`:'缺测'}</option>`).join('');
}
function axisYears(channel){
  const options=explorerYearOptions(explorer[channel]);
  const labels={x:'横轴',y:'纵轴',size:'大小',color:'颜色'};
  return options?`<label class="explorer-axis-year"><span>${labels[channel]}年份</span><select data-axis-year="${channel}">${options}</select></label>`:'';
}
