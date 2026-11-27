'use strict';

const poyangStudy={data:null,loading:null,error:false,year:2018,depth:'all',metric:'do',fitOnLoad:false};
const poyangColor='#dfc58f';

function activatePoyangStudy(retry=false) {
  if (retry) poyangStudy.error=false;
  if (poyangStudy.data||poyangStudy.loading||poyangStudy.error) return;
  poyangStudy.loading=loadGzipData('offline-water-poyang','assets/water-poyang.bin?v=33').then(data=>{
    if (!data.stations?.length||!data.variables?.length||!data.years?.length) throw new Error('Poyang source data');
    poyangStudy.data=data;
    if (!data.years.includes(poyangStudy.year)) poyangStudy.year=data.years.at(-1);
    if (!data.variables.some(item=>item.key===poyangStudy.metric)) poyangStudy.metric=data.variables[0].key;
  }).catch(()=>{poyangStudy.error=true;}).finally(()=>{
    poyangStudy.loading=null;
    const locate=poyangStudy.fitOnLoad;
    poyangStudy.fitOnLoad=false;
    if (layer!=='surfaceWater'||surfaceWater.mode!=='poyang') return;
    if (panelMode==='surfaceWater') renderSurfaceWater();
    if (poyangStudy.data&&locate) focusWaterArea(poyangPlaces());
    updateLegend();
    queueDraw();
  });
}

function poyangLegend() {
  return {description:poyangStudy.data?poyangStudy.year+' 年 · 鄱阳湖现场采样':
    poyangStudy.error?'鄱阳湖资料暂不可用':'正在载入鄱阳湖观测资料',
    items:poyangStudy.data?[[poyangColor,'原表采样点']]:[]};
}

function poyangPlaces() {
  return (poyangStudy.data?.stations??[]).filter(station=>station.countsByYear[poyangStudy.year]).map(station=>({
    ...station,key:station.id,value:station.countsByYear[poyangStudy.year]+' 次采样',
    description:station.id+' · '+station.siteType,color:poyangColor,
  }));
}

function poyangDepth(row) {
  return row.depth==='实报采样水深'?String(row.depthM)+' 米':row.depth;
}

function poyangSelection(station) {
  const inYear=station.rows.filter(row=>row.time.startsWith(String(poyangStudy.year)));
  const depths=[...new Set(inYear.map(poyangDepth))];
  const depth=depths.includes(poyangStudy.depth)?poyangStudy.depth:'all';
  const rows=depth==='all'?inYear:inYear.filter(row=>poyangDepth(row)===depth);
  const oneDepth=depth!=='all'||depths.length===1;
  const metric=poyangStudy.data.variables.find(item=>item.key===poyangStudy.metric);
  const comparable=oneDepth&&rows.every(row=>row.depth!=='源表水深格式有误');
  return {depth,depths,rows,metric,comparable};
}

function poyangObservationValue(row,metric) {
  if (Number.isFinite(row[metric.key])) return fullServiceNumber.format(row[metric.key]);
  if (row.reported?.[metric.key]!=null) return '待核原值';
  return '原表空白';
}

function renderPoyangDetail(station) {
  const {depth,depths,rows,metric,comparable}=poyangSelection(station);
  const series=comparable?stationSummaries(rows,metric.key,7):[];
  return `<div id="water-place-detail" class="service-details-section" tabindex="-1"><h3>${textHTML(station.name)}</h3>
    <p class="profile-caption">${textHTML(station.siteType)} · ${textHTML(station.id)}</p>
    <label class="observed-picker">采样层<select id="poyang-depth"><option value="all">全部原记录</option>
      ${depths.map(value=>`<option value="${textHTML(value)}"${depth===value?' selected':''}>${textHTML(value)}</option>`).join('')}</select></label>
    <p class="profile-caption">${rows.length} 次采样 · ${textHTML(metric.label)}（${textHTML(metric.unit)}）</p>
    <table class="water-table"><thead><tr><th scope="col">采样日期</th><th scope="col">层位</th><th scope="col">源值</th></tr></thead><tbody>
    ${rows.map(row=>`<tr><th scope="row">${textHTML(row.time.replace('T',' '))}</th>
      <td>${textHTML(poyangDepth(row))}</td><td>${textHTML(poyangObservationValue(row,metric))}</td></tr>`).join('')}
    </tbody></table>
    ${series.length?`<canvas id="water-poyang-chart" width="620" height="210" role="img" aria-label="${textHTML(metric.label)}同采样层月均值"></canvas>`:
      !comparable?'<p class="profile-caption">同一已核采样层可绘月度观测。</p>':''}
    <button type="button" id="poyang-export" class="utility-button">下载所选样次（CSV）</button></div>`;
}

function drawPoyangChart() {
  const plot=byId('water-poyang-chart');
  const station=poyangStudy.data?.stations.find(item=>item.id===surfaceWater.focus);
  if (!plot||!station) return;
  const {rows,metric}=poyangSelection(station);
  drawMonthlyWaterChart(plot,[{year:poyangStudy.year,color:poyangColor,rows:stationSummaries(rows,metric.key,7)}],poyangStudy.year);
}

function renderPoyangStudy(places,focused) {
  const {data,error}=poyangStudy;
  if (!data) return `<p role="status">${error?'鄱阳湖观测资料暂不可用。':'正在载入鄱阳湖观测资料。'}</p>
    ${error?'<button type="button" class="utility-button" id="poyang-retry">重试</button>':''}`;
  const {coverage,source}=data;
  return `<p class="profile-caption">原表共 ${coverage.sourceSamplingEvents} 次采样，${coverage.mappedStationCount} 个点。常规调查在 1、4、7、10 月。</p>
    <div class="water-filters"><label class="observed-picker">观测年份<select id="poyang-year">${[...data.years].reverse().map(year=>
      `<option value="${year}"${poyangStudy.year===year?' selected':''}>${year} 年</option>`).join('')}</select></label>
    <label class="observed-picker">指标<select id="poyang-metric">${data.variables.map(item=>
      `<option value="${textHTML(item.key)}"${poyangStudy.metric===item.key?' selected':''}>${textHTML(item.label)}</option>`).join('')}</select></label></div>
    <button type="button" id="poyang-locate" class="utility-button">定位鄱阳湖采样点</button>
    ${focused?renderPoyangDetail(focused):''}${waterPlaceList(places)}
    <details class="service-turnover"><summary>现场观测和处理口径</summary>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(source.authors.join('、'))} · ${waterSourceLink(source,'数据原件')}
      · ${waterSourceLink({url:source.articleUrl},'数据论文')} · ${waterSourceLink({url:source.licenseUrl},source.license)}</p>`;
}

function exportPoyang(station) {
  const {rows}=poyangSelection(station), variables=poyangStudy.data.variables;
  const header=['采样点编号','日期及时间','采样层','原始水深','原站号','原经度','原纬度',
    ...variables.map(item=>item.label+'（'+item.unit+'）'),'待核原值','原表行'];
  saveUrbanCSV([header,...rows.map(row=>[station.id,row.time,row.depth,row.sourceDepth,row.sourceStationId,
    ...row.sourceLonLat,...variables.map(item=>row[item.key]),
    row.reported?JSON.stringify(row.reported):'',row.sourceRows.join(' · ')])],
    `华夏图志-鄱阳湖-${station.id}-${poyangStudy.year}年实测.csv`);
}

function bindPoyangStudy() {
  panelBody.addEventListener('change',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='poyang') return;
    const {id,value}=event.target;
    if (id==='poyang-year'&&poyangStudy.data?.years.includes(Number(value))) {
      poyangStudy.year=Number(value);
      poyangStudy.depth='all';
      if (!poyangPlaces().some(row=>row.id===surfaceWater.focus)) surfaceWater.focus=null;
      updateLegend();
      queueDraw();
    } else if (id==='poyang-metric') poyangStudy.metric=value;
    else if (id==='poyang-depth') poyangStudy.depth=value;
    else return;
    renderSurfaceWater();
    byId(id)?.focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='poyang') return;
    const id=event.target.closest('button')?.id;
    if (id==='poyang-locate') focusWaterArea(poyangPlaces());
    else if (id==='poyang-retry') { activatePoyangStudy(true); renderSurfaceWater(); }
    else if (id==='poyang-export') {
      const station=poyangStudy.data?.stations.find(item=>item.id===surfaceWater.focus);
      if (station) exportPoyang(station);
    }
  });
}
