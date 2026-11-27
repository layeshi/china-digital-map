'use strict';

const gloriaStudy={data:null,loading:null,error:false,waterbody:'chaohu',year:2013,
  metric:'chlorophyllA',query:'',breaks:{},fitOnLoad:false};
const gloriaColors=['#6ac6ce','#a4d6a9','#eacd81','#df9069'];
const gloriaMissing='#738984';

function gloriaLake() {
  return gloriaStudy.data?.waterbodies.find(lake=>lake.id===gloriaStudy.waterbody);
}

function gloriaMetric() {
  return gloriaStudy.data?.variables.find(item=>item.key===gloriaStudy.metric);
}

function gloriaYears() {
  return Object.keys(gloriaLake()?.countsByYear??{}).map(Number).sort((a,b)=>b-a);
}

function syncGloriaSelection() {
  if (!gloriaStudy.data) return;
  if (!gloriaLake()) gloriaStudy.waterbody=gloriaStudy.data.waterbodies[0].id;
  const years=gloriaYears();
  if (!years.includes(gloriaStudy.year)) gloriaStudy.year=years[0];
  if (!gloriaMetric()) gloriaStudy.metric=gloriaStudy.data.variables[0].key;
}

function activateGloriaStudy(retry=false) {
  if (retry) gloriaStudy.error=false;
  if (gloriaStudy.data||gloriaStudy.loading||gloriaStudy.error) return;
  gloriaStudy.loading=loadGzipData('offline-water-gloria','assets/water-gloria.bin?v=33').then(data=>{
    if (!data.waterbodies?.length||!data.variables?.length||!data.stations?.length) throw new Error('GLORIA observations');
    gloriaStudy.data=data;
    syncGloriaSelection();
    for (const {key} of data.variables) gloriaStudy.breaks[key]=waterSampleBreaks(data,key);
  }).catch(()=>{gloriaStudy.error=true;}).finally(()=>{
    gloriaStudy.loading=null;
    const locate=gloriaStudy.fitOnLoad;
    gloriaStudy.fitOnLoad=false;
    if (layer!=='surfaceWater'||surfaceWater.mode!=='gloria') return;
    if (panelMode==='surfaceWater') renderSurfaceWater();
    if (gloriaStudy.data&&locate) focusWaterArea(gloriaPlaces());
    updateLegend();
    queueDraw();
  });
}

function gloriaLegend() {
  const metric=gloriaMetric();
  if (!metric) return {description:gloriaStudy.error?'湖泊资料暂不可用':'正在载入湖泊采样资料',items:[]};
  const limits=gloriaStudy.breaks[metric.key].map(value=>fullServiceNumber.format(value));
  const labels=['＜'+limits[0],limits[0]+'–'+limits[1],limits[1]+'–'+limits[2],'≥'+limits[2]];
  const items=gloriaColors.map((color,i)=>[color,labels[i]]).filter((_,i)=>i===0||i===3||limits[i-1]!==limits[i]);
  return {description:`${gloriaLake().name} · ${gloriaStudy.year} 年 · ${metric.label}（${metric.unit}）`,
    items:[...items,[gloriaMissing,'原表空白']]};
}

function gloriaValue(value,unit) {
  return Number.isFinite(value)?fullServiceNumber.format(value)+' '+unit:'原表空白';
}

function gloriaPlaces() {
  const metric=gloriaMetric();
  if (!metric) return [];
  const {waterbody,year,query}=gloriaStudy;
  const needle=query.trim().toUpperCase();
  const limits=gloriaStudy.breaks[metric.key];
  const places=[];
  for (const station of gloriaStudy.data.stations) {
    if (station.waterbodyId!==waterbody) continue;
    const row=station.rows.find(sample=>sample.time.startsWith(String(year)));
    if (!row||needle&&![station.name,station.id,row.sourceSampleId,row.gloriaId].some(value=>String(value??'').toUpperCase().includes(needle))) continue;
    const value=row[metric.key];
    const color=Number.isFinite(value)?gloriaColors[limits.filter(limit=>value>=limit).length]:gloriaMissing;
    places.push({...station,key:station.id,description:row.time.slice(0,10)+' · '+row.gloriaId,
      value:gloriaValue(value,metric.unit),color,sample:row});
  }
  return places;
}

function gloriaDisplayTime(time) {
  return time.replace('T',' ').replace(/Z$/,' UTC');
}

function renderGloriaDetail(station) {
  const variables=gloriaStudy.data.variables;
  const selected=station.sample;
  const rows=[selected,...station.rows.filter(row=>row!==selected)];
  return `<div id="water-place-detail" class="service-details-section" tabindex="-1"><h3>${textHTML(station.name)}</h3>
    <p class="profile-caption">原经纬 ${textHTML(station.lonLat[0])}°E，${textHTML(station.lonLat[1])}°N。</p>
    ${rows.map(row=>`<section class="service-details-section"><h4>${textHTML(gloriaDisplayTime(row.time))}</h4>
      <p class="profile-caption">${textHTML(row.gloriaId)} · 原样品 ${textHTML(row.sourceSampleId)} · ${textHTML(row.depth??'原表未列采样层')}</p>
      ${row.algalBloomSurvey===true?'<p class="profile-caption">原表标记为藻华调查。</p>':''}
      ${waterDetails(variables.map(metric=>[metric.label,gloriaValue(row[metric.key],metric.unit)]))}
      ${Object.keys(row.methods).length?`<details class="service-turnover"><summary>原表列明的实验方法</summary>
        ${waterDetails(variables.filter(metric=>row.methods[metric.key]).map(metric=>[metric.label,row.methods[metric.key]]))}</details>`:''}
    </section>`).join('')}
    <p class="profile-caption">${waterSourceLink({url:station.sourceUrl},'原数据档案')}</p></div>`;
}

function renderGloriaStudy(places,focused) {
  const {data,error}=gloriaStudy;
  if (!data) return `<p role="status">${error?'湖泊采样资料暂不可用。':'正在载入湖泊采样资料。'}</p>
    ${error?'<button type="button" id="gloria-retry" class="utility-button">重试</button>':''}`;
  const lake=gloriaLake(),metric=gloriaMetric();
  const observed=places.filter(station=>Number.isFinite(station.sample[metric.key])).length;
  return `<p class="profile-caption">本专题收录 ${data.waterbodies.length} 个湖泊、${data.coverage.sourceSamplingEvents} 次现场采样。</p>
    <label class="observed-picker">湖泊<select id="gloria-lake">${data.waterbodies.map(item=>
      `<option value="${textHTML(item.id)}"${item===lake?' selected':''}>${textHTML(item.name)}</option>`).join('')}</select></label>
    <div class="water-filters"><label class="observed-picker">采样年份<select id="gloria-year">${gloriaYears().map(year=>
      `<option value="${year}"${gloriaStudy.year===year?' selected':''}>${year} 年</option>`).join('')}</select></label>
    <label class="observed-picker">指标<select id="gloria-metric">${data.variables.map(item=>
      `<option value="${textHTML(item.key)}"${item===metric?' selected':''}>${textHTML(item.label)}</option>`).join('')}</select></label></div>
    <form id="gloria-search" class="energy-search"><label class="observed-picker">查找采样点
      <input id="gloria-query" type="search" maxlength="60" placeholder="原样品号或 GLORIA 编号" value="${textHTML(gloriaStudy.query)}">
    </label><button class="utility-button" type="submit">搜索</button></form>
    <p class="profile-caption">当前显示 ${places.length} 个采样点，${observed} 个有此指标。分档按本专题的同指标样本四分位数设置。</p>
    <button type="button" id="gloria-locate" class="utility-button">定位采样点</button>
    ${places.length?'<button type="button" id="gloria-export" class="utility-button">下载当前样次（CSV）</button>':''}
    ${focused?renderGloriaDetail(focused):''}${places.length?waterPlaceList(places):'<p>未找到符合条件的采样点。</p>'}
    <details class="service-turnover"><summary>采样与实验说明</summary>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(data.source.authors.join('、'))} · ${waterSourceLink(data.source,'数据档案')}
      · ${waterSourceLink({url:data.source.articleUrl},'数据论文')} · ${waterSourceLink({url:data.source.licenseUrl},data.source.license)}</p>`;
}

function exportGloriaStudy() {
  const variables=gloriaStudy.data.variables;
  const header=['湖泊','原样品号','GLORIA 编号','采样时间（UTC）','源时间','经度','纬度','采样层',
    ...variables.map(item=>item.label+'（'+item.unit+'）'),'原表行'];
  saveUrbanCSV([header,...gloriaPlaces().map(({sample,waterbody,lonLat})=>[waterbody,sample.sourceSampleId,
    sample.gloriaId,sample.time,sample.sourceTime,...lonLat,sample.depth,
    ...variables.map(item=>sample[item.key]),sample.sourceRow])],
    `华夏图志-${gloriaLake().name}-${gloriaStudy.year}年现场水质.csv`);
}

function redrawGloriaStudy(control,locate=false) {
  const places=gloriaPlaces();
  if (!places.some(place=>place.key===surfaceWater.focus)) surfaceWater.focus=null;
  renderSurfaceWater();
  byId(control)?.focus({preventScroll:true});
  if (locate) focusWaterArea(places);
  updateLegend();
  queueDraw();
}

function bindGloriaStudy() {
  panelBody.addEventListener('submit',event=>{
    if (event.target.id!=='gloria-search') return;
    event.preventDefault();
    gloriaStudy.query=byId('gloria-query').value.trim();
    redrawGloriaStudy('gloria-query');
  });
  panelBody.addEventListener('change',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='gloria') return;
    const {id,value}=event.target;
    if (id==='gloria-lake') {
      gloriaStudy.waterbody=value;
      gloriaStudy.query='';
      syncGloriaSelection();
    } else if (id==='gloria-year') gloriaStudy.year=Number(value);
    else if (id==='gloria-metric') gloriaStudy.metric=value;
    else return;
    redrawGloriaStudy(id,id!=='gloria-metric');
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='gloria') return;
    const id=event.target.closest('button')?.id;
    if (id==='gloria-locate') focusWaterArea(gloriaPlaces());
    else if (id==='gloria-retry') { activateGloriaStudy(true); renderSurfaceWater(); }
    else if (id==='gloria-export') exportGloriaStudy();
  });
}
