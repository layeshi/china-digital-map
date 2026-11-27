'use strict';

const universityResearch={data:null,loading:null,error:false,year:2025,metric:'scienceExpenditure',focus:null,visible:[]};
const universityResearchMetrics={
  scienceExpenditure:'科学技术支出（206 类）',
  fiscalScienceExpenditure:'财政拨款科学技术支出（206 类）',
  researchFundingReceived:'科研经费到账（校方披露）',
};
const universityResearchColor='#97cfc4';

function activateUniversityResearch(retry=false) {
  if (retry) universityResearch.error=false;
  if (universityResearch.data||universityResearch.loading||universityResearch.error) return;
  universityResearch.loading=loadGzipData('offline-university-research','assets/university-research.bin?v=32').then(data=>{
    if (!data.schools?.length) throw new Error('university decision statements');
    universityResearch.data=data;
    if (!data.years.includes(universityResearch.year)) universityResearch.year=data.year;
    if (!universityResearchMetricAllowed(universityResearch.metric)) universityResearch.metric='scienceExpenditure';
  }).catch(()=>{universityResearch.error=true;}).finally(()=>{
    universityResearch.loading=null;
    if (layer!=='universityResearch') return;
    updateLegend();
    if (panelMode==='knowledge') renderKnowledgePanel();
    queueDraw();
  });
}

function universityResearchMetricAllowed(metric) {
  return Object.hasOwn(universityResearchMetrics,metric)&&
    (metric!=='researchFundingReceived'||universityResearch.year===2025);
}

function universityResearchArchive(year=universityResearch.year) {
  const data=universityResearch.data;
  return data?.year===year?data:data?.archives?.[year];
}

function universityResearchRows() {
  const {data,metric}=universityResearch;
  return (metric==='researchFundingReceived'?data?.receipts.records:universityResearchArchive()?.schools)??[];
}

function universityResearchValue(value) {
  return Number.isFinite(value)?Number(value).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 万元':'原表未列报';
}

function universityResearchLegend() {
  const {data,error,metric}=universityResearch;
  if (!data) return {description:error?'高校决算资料暂不可用':'正在载入高校决算',items:[]};
  return {description:universityResearch.year+' 年 · '+universityResearchMetrics[metric],
    items:[[universityResearchColor,'圆点按支出规模'],['#71837e','原表未列报']]};
}

function researchSchoolTooltip(school) {
  return school.name+' · '+universityResearchValue(school[universityResearch.metric]);
}

function drawResearchSchools() {
  const {data,metric,focus}=universityResearch;
  universityResearch.visible=[];
  if (!data) return;
  const schools=[...universityResearchRows()].sort((a,b)=>Number(a.id===focus)-Number(b.id===focus));
  const max=Math.max(1,...schools.map(school=>school[metric]??0));
  const {x,y,width,height,scale}=view;
  context.save();
  for (const school of schools) {
    if (!school.position) continue;
    const px=x+school.position[0]*scale,py=y+school.position[1]*scale;
    if (px<0||px>width||py<0||py>height) continue;
    const active=school.id===focus;
    const size=Number.isFinite(school[metric])?4.5+8*Math.sqrt(school[metric]/max):4.5;
    const radius=active?size+2:size;
    context.beginPath();
    context.arc(px,py,radius,0,Math.PI*2);
    context.fillStyle=Number.isFinite(school[metric])?universityResearchColor:'#71837e';
    context.fill();
    context.lineWidth=active?2:1.1;
    context.strokeStyle=active?'#fff0b9':'#183236';
    context.stroke();
    universityResearch.visible.push({school,px,py,radius});
  }
  context.restore();
}

function hitResearchSchool(point) {
  let best=null,distance=Infinity;
  for (const {school,px,py,radius} of universityResearch.visible) {
    const attempt=Math.hypot(point.x-px,point.y-py);
    if (attempt>Math.max(radius+3,12)||attempt>distance) continue;
    best=school;
    distance=attempt;
  }
  return best;
}

function researchSourceMarkup(source,label) {
  return source?.url?'<a href="'+textHTML(source.url)+'" target="_blank" rel="noopener noreferrer">'+
    textHTML(label??source.title)+'</a>':'';
}

function researchBudgetDetails(school) {
  const rows=['scienceExpenditure','fiscalScienceExpenditure'].map(key=>
    [universityResearchMetrics[key],universityResearchValue(school[key])]);
  rows.push(['本年支出合计',universityResearchValue(school.totalExpenditure)],['本年收入合计',universityResearchValue(school.totalIncome)]);
  return '<dl class="detail-lines">'+rows.map(([name,value])=>
    '<div><dt>'+textHTML(name)+'</dt><dd>'+textHTML(value)+'</dd></div>').join('')+'</dl>';
}

function openResearchSchool(school,locate=false) {
  if (!school) return;
  universityResearch.focus=school.id;
  if (locate&&school.position) centerAt(...school.position,Math.max(view.scale,view.min*4),false);
  for (const button of panelBody.querySelectorAll('[data-research-school]')) {
    button.setAttribute('aria-pressed',String(button.dataset.researchSchool===school.id));
  }
  queueDraw();
  if (universityResearch.metric==='researchFundingReceived') {
    byId('knowledge-detail-title').textContent=school.name+' · 科研经费到账';
    byId('knowledge-detail-content').innerHTML=`<p class="profile-caption">${universityResearch.data.year} 年 · 校方公开</p>
      <dl class="detail-lines"><div><dt>原文到账</dt><dd>${detailFormat.format(school.originalAmount)} ${textHTML(school.originalUnit)}</dd></div></dl>
      <p class="profile-caption">${textHTML(school.scope)}</p>
      <p class="profile-caption">${researchSourceMarkup(school.source,'查看校方原文')}</p>`;
    if (!byId('knowledge-detail').open) byId('knowledge-detail').showModal();
    return;
  }
  byId('knowledge-detail-title').textContent=school.name+' · 科技支出决算';
  const year=universityResearch.year, otherYear=year===2025?2024:2025;
  const other=universityResearchArchive(otherYear)?.schools.find(row=>row.id===school.id);
  const comparison=universityResearch.data.comparisons?.[school.id];
  const statusLabel={comparable:'两年公开编报范围一致',changed:'两年公开编报范围有变化',unverified:'两年编报范围仍待确认'};
  const periods=[{year,school},...(other?[{year:otherYear,school:other}]:[])];
  byId('knowledge-detail-content').innerHTML=`${comparison?`<p class="profile-caption"><strong>${textHTML(statusLabel[comparison.status])}</strong> · ${textHTML(comparison.note)}</p>
    <p class="profile-caption">${researchSourceMarkup(comparison.scopeSource2024,'2024 年编报范围')}
      · ${researchSourceMarkup(comparison.scopeSource2025,'2025 年编报范围')}</p>
    ${comparison.status==='comparable'&&Number.isFinite(comparison.scienceChangePct)?
      `<p class="profile-caption">2025 年科学技术支出同比 ${comparison.scienceChangePct>0?'+':''}${detailFormat.format(comparison.scienceChangePct)}%</p>`:''}`:''}
    ${periods.map(({year,school})=>`<section class="service-details-section">
      <h3>${year} 年部门决算</h3>${researchBudgetDetails(school)}
      <p class="profile-caption">${textHTML(school.scope)}</p>
      <p class="profile-caption">${researchSourceMarkup(school.source,'查看 '+year+' 年原决算表')}
        ${school.fiscalSource.url!==school.source.url?' · '+researchSourceMarkup(school.fiscalSource,'财政拨款原表'):''}
        ${school.annualSource.url!==school.source.url?' · '+researchSourceMarkup(school.annualSource,'收支合计原表'):''}</p>
    </section>`).join('')}
    <p class="profile-caption">地图使用${textHTML(school.campus??'该校')}代表点，金额采用该校决算报表范围。
      ${researchSourceMarkup(school.pointSource,'学校代表点来源')}</p>`;
  if (!byId('knowledge-detail').open) byId('knowledge-detail').showModal();
}

function renderUniversityResearch() {
  const {data,metric,focus,error,year}=universityResearch;
  if (!data) return error?'<p role="status">高校决算资料暂不可用。</p><button type="button" id="research-retry" class="utility-button">重试</button>':
    '<p role="status">正在载入高校决算资料。</p>';
  const receipts=metric==='researchFundingReceived';
  const rows=[...universityResearchRows()].sort((a,b)=>(b[metric]??-1)-(a[metric]??-1)||a.name.localeCompare(b.name,'zh-CN'));
  const located=rows.filter(row=>row.position).length;
  return `<label class="observed-picker">会计年度<select id="research-year">
    ${[...data.years].reverse().map(value=>`<option value="${value}"${value===year?' selected':''}>${value} 年</option>`).join('')}
    </select></label>
    <label class="observed-picker">统计指标<select id="research-metric">${Object.entries(universityResearchMetrics)
      .filter(([key])=>universityResearchMetricAllowed(key)).map(([key,name])=>
    `<option value="${key}"${metric===key?' selected':''}>${textHTML(name)}</option>`).join('')}</select></label>
    <p class="profile-caption">已核 ${rows.length} 所高校的${receipts?'科研经费到账':'部门决算'}，其中 ${located} 所有校区代表点。</p>
    <button type="button" id="research-export" class="utility-button">下载当前资料（CSV）</button>
    <ul class="topic-results">${rows.map(row=>`<li><button type="button" data-research-school="${textHTML(row.id)}" aria-pressed="${row.id===focus}">
      <span><strong>${textHTML(row.name)}</strong><small>${textHTML(row.city)}</small></span>
      <b>${universityResearchValue(row[metric])}</b></button></li>`).join('')}</ul>
    ${receipts?`<details class="service-turnover"><summary>只披露下限的学校</summary><ul class="archive-notes">
      ${data.receipts.minimumOnly.map(row=>`<li>${textHTML(row.name)} · 已超过 ${detailFormat.format(row.originalAmount)} ${textHTML(row.originalUnit)}
        · ${researchSourceMarkup(row.source,'校方原文')}</li>`).join('')}</ul></details>`:''}
    <details class="service-turnover"><summary>数据口径与覆盖</summary>
      ${(receipts?data.receipts.notes:universityResearchArchive().notes).map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>`;
}

function downloadUniversityResearch() {
  const {data,metric,year}=universityResearch;
  if (metric==='researchFundingReceived') {
    saveUrbanCSV([['学校','年份','科研经费到账（万元）','原文金额','原文单位','范围','出处'],
      ...data.receipts.records.map(school=>[school.name,data.year,school.researchFundingReceived,
        school.originalAmount,school.originalUnit,school.scope,school.source.url])],
      `华夏图志-${data.year}年高校科研经费到账.csv`);
    return;
  }
  saveUrbanCSV([['学校','来源城市','决算年份',universityResearchMetrics.scienceExpenditure+'（万元）',
    universityResearchMetrics.fiscalScienceExpenditure+'（万元）',
    '本年支出合计（万元）','本年收入合计（万元）','部门范围','部门决算原表','财政拨款原表'],...universityResearchRows().map(school=>
      [school.name,school.city,year,school.scienceExpenditure,school.fiscalScienceExpenditure,
        school.totalExpenditure,school.totalIncome,school.scope,school.source.url,school.fiscalSource?.url])],
    `华夏图志-${year}年高校科技支出决算.csv`);
}

function bindUniversityResearch() {
  panelBody.addEventListener('change',event=>{
    if (layer!=='universityResearch'||panelMode!=='knowledge') return;
    const {id,value}=event.target;
    if (id==='research-year'&&universityResearch.data?.years.includes(Number(value))) {
      universityResearch.year=Number(value);
      if (!universityResearchMetricAllowed(universityResearch.metric)) universityResearch.metric='scienceExpenditure';
    } else if (id==='research-metric'&&universityResearchMetricAllowed(value)) universityResearch.metric=value;
    else return;
    if (!universityResearchRows().some(row=>row.id===universityResearch.focus)) universityResearch.focus=null;
    renderKnowledgePanel();
    byId(id)?.focus({preventScroll:true});
    updateLegend();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    if (layer!=='universityResearch'||panelMode!=='knowledge') return;
    const button=event.target.closest('button');
    if (!button) return;
    if (button.id==='research-export') downloadUniversityResearch();
    else if (button.id==='research-retry') {
      activateUniversityResearch(true);
      renderKnowledgePanel();
    } else if (button.dataset.researchSchool) {
      openResearchSchool(universityResearchRows().find(school=>school.id===button.dataset.researchSchool),true);
    }
  });
}
