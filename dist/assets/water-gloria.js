'use strict';

function initialLakeStudy(mode,asset,waterbody,year) {
  return {mode,asset,data:null,loading:null,error:false,waterbody,year,date:'all',
    metric:'chlorophyllA',query:'',breaks:{},fitOnLoad:false};
}
const gloriaStudy=initialLakeStudy('gloria','water-gloria','chaohu',2013);
const synchronousStudy=initialLakeStudy('lakeSync','water-sync','baiyangdian',2021);
const gloriaColors=['#6ac6ce','#a4d6a9','#eacd81','#df9069'];
const gloriaMissing='#738984';
const multipleLakeSamplesColor='#c4b1d9';
const isLakeSurveyMode=mode=>mode==='gloria'||mode==='lakeSync';
const lakeSurveyState=()=>surfaceWater.mode==='lakeSync'?synchronousStudy:gloriaStudy;

function gloriaLake(study=lakeSurveyState()) {
  return study.data?.waterbodies.find(lake=>lake.id===study.waterbody);
}

function gloriaMetric(study=lakeSurveyState()) {
  return study.data?.variables.find(item=>item.key===study.metric);
}

function gloriaYears(study=lakeSurveyState()) {
  return Object.keys(gloriaLake(study)?.countsByYear??{}).map(Number).sort((a,b)=>b-a);
}

function lakeSurveyDates(study=lakeSurveyState()) {
  if (!study.data) return [];
  return [...new Set(study.data.stations.filter(station=>station.waterbodyId===study.waterbody)
    .flatMap(station=>station.rows.filter(row=>row.time.startsWith(String(study.year))).map(row=>row.time.slice(0,10))))].sort();
}

function syncGloriaSelection(study=lakeSurveyState()) {
  if (!study.data) return;
  if (!gloriaLake(study)) study.waterbody=study.data.waterbodies[0].id;
  const years=gloriaYears(study);
  if (!years.includes(study.year)) study.year=years[0];
  if (!gloriaMetric(study)) study.metric=study.data.variables[0].key;
  if (study.date!=='all'&&!lakeSurveyDates(study).includes(study.date)) study.date='all';
}

function activateGloriaStudy(retry=false) {
  const study=lakeSurveyState();
  if (retry) study.error=false;
  if (study.data||study.loading||study.error) return;
  study.loading=loadGzipData('offline-'+study.asset,'assets/'+study.asset+'.bin?v=34').then(data=>{
    if (!data.waterbodies?.length||!data.variables?.length||!data.stations?.length) throw new Error('lake observations');
    study.data=data;
    syncGloriaSelection(study);
    for (const {key} of data.variables) study.breaks[key]=waterSampleBreaks(data,key);
  }).catch(()=>{study.error=true;}).finally(()=>{
    study.loading=null;
    const locate=study.fitOnLoad;
    study.fitOnLoad=false;
    if (layer!=='surfaceWater'||surfaceWater.mode!==study.mode) return;
    if (panelMode==='surfaceWater') renderSurfaceWater();
    if (study.data&&locate) focusWaterArea(gloriaPlaces());
    updateLegend();
    queueDraw();
  });
}

function gloriaLegend() {
  const study=lakeSurveyState(), metric=gloriaMetric(study);
  if (!metric) return {description:study.error?'湖泊资料暂不可用':'正在载入湖泊采样资料',items:[]};
  const limits=study.breaks[metric.key].map(value=>fullServiceNumber.format(value));
  const labels=['＜'+limits[0],limits[0]+'–'+limits[1],limits[1]+'–'+limits[2],'≥'+limits[2]];
  const items=gloriaColors.map((color,i)=>[color,labels[i]]).filter((_,i)=>i===0||i===3||limits[i-1]!==limits[i]);
  if (study===synchronousStudy&&gloriaPlaces().some(place=>place.samples.length>1)) items.push([multipleLakeSamplesColor,'多次采样']);
  return {description:`${gloriaLake().name} · ${study.year} 年 · ${metric.label}（${metric.unit}）`,
    items:[...items,[gloriaMissing,study===synchronousStudy?'无可着色值':'原表空白']]};
}

function gloriaValue(value,unit) {
  return Number.isFinite(value)?fullServiceNumber.format(value)+' '+unit:'原表空白';
}

function gloriaPlaces() {
  const study=lakeSurveyState(), metric=gloriaMetric(study);
  if (!metric) return [];
  const {waterbody,year,date,query}=study;
  const needle=query.trim().toUpperCase();
  const limits=study.breaks[metric.key];
  const places=[];
  for (const station of study.data.stations) {
    if (station.waterbodyId!==waterbody) continue;
    const samples=station.rows.filter(row=>row.time.startsWith(String(year))&&(date==='all'||row.time.startsWith(date)));
    if (!samples.length) continue;
    if (needle&&![station.name,station.id,...samples.flatMap(row=>[row.sourceSampleId,row.gloriaId])]
      .some(value=>String(value??'').toUpperCase().includes(needle))) continue;
    const row=samples[0], many=samples.length>1, value=row[metric.key];
    const color=many?multipleLakeSamplesColor:Number.isFinite(value)?
      gloriaColors[limits.filter(limit=>value>=limit).length]:gloriaMissing;
    places.push({...station,key:station.id,description:row.time.slice(0,10)+' · '+(row.gloriaId??row.sourceSampleId),
      value:many?samples.length+' 次采样':lakeSurveyReading(study.data,row,metric),color,samples,sample:row});
  }
  return places;
}

function gloriaDisplayTime(time) {
  return time.replace('T',' ').replace(/Z$/,' UTC').replace(/\+08:00$/,' UTC+08:00');
}

function lakeSurveyReading(data,row,metric) {
  const value=row[metric.key];
  if (Number.isFinite(value)) return gloriaValue(value,metric.unit);
  const flag=row.qualityFlags?.[metric.key];
  if (flag===1||flag===2) return data.qualityFlags[flag]+' · 原表 '+gloriaValue(row.reported?.[metric.key],metric.unit);
  return flag===3?'原表缺测':'原表空白';
}

function renderGloriaDetail(station) {
  const study=lakeSurveyState(), {data}=study, variables=data.variables;
  const rows=study===synchronousStudy?station.samples:
    [...station.samples,...station.rows.filter(row=>!station.samples.includes(row))];
  return `<div id="water-place-detail" class="service-details-section" tabindex="-1"><h3>${textHTML(station.name)}</h3>
    <p class="profile-caption">原经纬 ${textHTML(station.lonLat[0])}°E，${textHTML(station.lonLat[1])}°N。</p>
    ${rows.map(row=>`<section class="service-details-section"><h4>${textHTML(gloriaDisplayTime(row.time))}</h4>
      <p class="profile-caption">${row.gloriaId?textHTML(row.gloriaId)+' · ':''}原样品 ${textHTML(row.sourceSampleId)} · ${textHTML(row.depth??'原表未列采样层')}</p>
      ${row.timePrecision==='day-invalid-clock'?'<p class="profile-caption">原表时钟需复核，采样时间保留至日期。</p>':''}
      ${row.algalBloomSurvey===true?'<p class="profile-caption">原表标记为藻华调查。</p>':''}
      ${waterDetails(variables.map(metric=>[metric.label,lakeSurveyReading(data,row,metric)]))}
      ${Object.keys(row.methods??{}).length?`<details class="service-turnover"><summary>原表列明的实验方法</summary>
        ${waterDetails(variables.filter(metric=>row.methods[metric.key]).map(metric=>[metric.label,row.methods[metric.key]]))}</details>`:''}
    </section>`).join('')}
    <p class="profile-caption">${waterSourceLink({url:station.sourceUrl},'原数据档案')}</p></div>`;
}

function renderGloriaStudy(places,focused) {
  const study=lakeSurveyState(), {data,error}=study;
  if (!data) return `<p role="status">${error?'湖泊采样资料暂不可用。':'正在载入湖泊采样资料。'}</p>
    ${error?'<button type="button" id="gloria-retry" class="utility-button">重试</button>':''}`;
  const lake=gloriaLake(),metric=gloriaMetric();
  const observed=places.filter(station=>station.samples.some(sample=>Number.isFinite(sample[metric.key]))).length;
  const survey=study===synchronousStudy;
  return `<p class="profile-caption">本专题收录 ${data.waterbodies.length} 个湖泊、${data.coverage.sourceSamplingEvents} 次现场采样。</p>
    <label class="observed-picker">湖泊<select id="gloria-lake">${data.waterbodies.map(item=>
      `<option value="${textHTML(item.id)}"${item===lake?' selected':''}>${textHTML(item.name)}</option>`).join('')}</select></label>
    <div class="water-filters"><label class="observed-picker">采样年份<select id="gloria-year">${gloriaYears().map(year=>
      `<option value="${year}"${study.year===year?' selected':''}>${year} 年</option>`).join('')}</select></label>
    <label class="observed-picker">指标<select id="gloria-metric">${data.variables.map(item=>
      `<option value="${textHTML(item.key)}"${item===metric?' selected':''}>${textHTML(item.label)}</option>`).join('')}</select></label></div>
    ${survey?`<label class="observed-picker">采样日期<select id="gloria-date"><option value="all">该年全部采样日期</option>
      ${lakeSurveyDates().map(date=>`<option value="${textHTML(date)}"${study.date===date?' selected':''}>${textHTML(date)}</option>`).join('')}
      </select></label>`:''}
    <form id="gloria-search" class="energy-search"><label class="observed-picker">查找采样点
      <input id="gloria-query" type="search" maxlength="60" placeholder="${survey?'原采样编号':'原样品号或 GLORIA 编号'}" value="${textHTML(study.query)}">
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
  const study=lakeSurveyState(), variables=study.data.variables, places=gloriaPlaces();
  const survey=study===synchronousStudy;
  const variableHeaders=variables.map(item=>item.label+'（'+item.unit+'）');
  const header=survey?['湖泊','原编号','显示采样时间','源时间','经度','纬度',
    ...variableHeaders,...variables.map(item=>item.label+'原表质控码'),'超出原表界限的原值']:
    ['湖泊','原样品号','GLORIA 编号','采样时间（UTC）','源时间','经度','纬度','采样层',...variableHeaders,'原表行'];
  const rows=places.flatMap(({samples,waterbody,lonLat})=>samples.map(sample=>survey?
    [waterbody,sample.sourceSampleId,sample.time,sample.sourceTime,...lonLat,
      ...variables.map(item=>sample[item.key]),...variables.map(item=>sample.qualityFlags?.[item.key]),
      sample.reported?JSON.stringify(sample.reported):'']:
    [waterbody,sample.sourceSampleId,sample.gloriaId,sample.time,sample.sourceTime,...lonLat,sample.depth,
      ...variables.map(item=>sample[item.key]),sample.sourceRow]));
  saveUrbanCSV([header,...rows],`华夏图志-${gloriaLake().name}-${study.year}年${survey?'星地同步':'GLORIA'}现场水质.csv`);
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
    lakeSurveyState().query=byId('gloria-query').value.trim();
    redrawGloriaStudy('gloria-query');
  });
  panelBody.addEventListener('change',event=>{
    if (panelMode!=='surfaceWater'||!isLakeSurveyMode(surfaceWater.mode)) return;
    const {id,value}=event.target, study=lakeSurveyState();
    if (id==='gloria-lake') {
      study.waterbody=value;
      study.query='';
      study.date='all';
    } else if (id==='gloria-year') {
      study.year=Number(value);
      study.date='all';
    } else if (id==='gloria-date') study.date=value;
    else if (id==='gloria-metric') study.metric=value;
    else return;
    syncGloriaSelection(study);
    redrawGloriaStudy(id,id!=='gloria-metric');
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='surfaceWater'||!isLakeSurveyMode(surfaceWater.mode)) return;
    const id=event.target.closest('button')?.id;
    if (id==='gloria-locate') focusWaterArea(gloriaPlaces());
    else if (id==='gloria-retry') { activateGloriaStudy(true); renderSurfaceWater(); }
    else if (id==='gloria-export') exportGloriaStudy();
  });
}
