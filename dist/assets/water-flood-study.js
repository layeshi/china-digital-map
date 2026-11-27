'use strict';

const floodStudy={data:null,loading:null,error:false,year:2022,metric:'totalPhosphorus',query:'',breaks:{},fitOnLoad:false};
const floodColors=['#69c5cb','#a1d0a4','#edd480','#e59168'];

function floodMetric() {
  return floodStudy.data?.variables.find(item=>item.key===floodStudy.metric);
}

function activateFloodStudy(retry=false) {
  if (retry) floodStudy.error=false;
  if (floodStudy.data||floodStudy.loading||floodStudy.error) return;
  floodStudy.loading=loadGzipData('offline-water-poyang-flood','assets/water-poyang-flood.bin?v=32').then(data=>{
    if (!data.stations?.length||!data.years?.length||!data.variables?.length) throw new Error('Poyang flood data');
    floodStudy.data=data;
    if (!data.years.includes(floodStudy.year)) floodStudy.year=data.years.at(-1);
    if (!floodMetric()) floodStudy.metric=data.variables[0].key;
    for (const {key} of data.variables) {
      const values=data.stations.flatMap(station=>station.rows.map(row=>row[key])).filter(Number.isFinite).sort((a,b)=>a-b);
      floodStudy.breaks[key]=[.25,.5,.75].map(point=>values[Math.floor(point*(values.length-1))]);
    }
  }).catch(()=>{floodStudy.error=true;}).finally(()=>{
    floodStudy.loading=null;
    const locate=floodStudy.fitOnLoad;
    floodStudy.fitOnLoad=false;
    if (layer!=='surfaceWater'||surfaceWater.mode!=='poyangFlood') return;
    if (panelMode==='surfaceWater') renderSurfaceWater();
    if (floodStudy.data&&locate) focusWaterArea(floodPlaces());
    updateLegend();
    queueDraw();
  });
}

function floodLegend() {
  const metric=floodMetric();
  if (!metric) return {description:floodStudy.error?'丰水期资料暂不可用':'正在载入丰水期资料',items:[]};
  const limits=floodStudy.breaks[metric.key].map(value=>fullServiceNumber.format(value));
  const names=['＜'+limits[0],limits[0]+'–'+limits[1],limits[1]+'–'+limits[2],'≥'+limits[2]];
  return {description:floodStudy.year+' 年 · '+metric.label+'（'+metric.unit+'）',
    items:floodColors.map((color,i)=>[color,names[i]]).filter((_,i)=>i===0||i===3||limits[i-1]!==limits[i])};
}

function floodPlaces() {
  const metric=floodMetric();
  if (!metric) return [];
  const {query,year}=floodStudy;
  const scope=query.trim().toUpperCase();
  const limits=floodStudy.breaks[metric.key];
  return floodStudy.data.stations.filter(station=>
    !scope||[station.id,station.name,station.sourceStationId].some(value=>value.toUpperCase().includes(scope))
  ).map(station=>{
    const row=station.rows.find(sample=>sample.time.startsWith(String(year)));
    const value=row[metric.key];
    return {...station,key:station.id,description:station.sourceStationId+' · '+row.time.slice(0,10),
      value:fullServiceNumber.format(value)+' '+metric.unit,color:floodColors[limits.filter(limit=>value>=limit).length]};
  });
}

function renderFloodDetail(station) {
  const metric=floodMetric();
  return `<div id="water-place-detail" class="service-details-section" tabindex="-1"><h3>${textHTML(station.sourceStationId)}</h3>
    <p class="profile-caption">原表经度 ${textHTML(station.lonLat[0])}°，纬度 ${textHTML(station.lonLat[1])}°。采样在水面下 0.5 米。</p>
    <table class="water-table"><caption>${textHTML(metric.label)}（${textHTML(metric.unit)}）</caption>
      <thead><tr><th scope="col">采样时间</th><th scope="col">原值</th><th scope="col">原表行</th></tr></thead><tbody>
      ${station.rows.map(row=>`<tr><th scope="row">${textHTML(row.time.replace('T',' ').slice(0,16))}</th>
        <td>${fullServiceNumber.format(row[metric.key])}</td><td>${textHTML(row.sourceRow)}</td></tr>`).join('')}
      </tbody></table>
    <p class="profile-caption">${textHTML(metric.method)}</p>
    <button type="button" class="utility-button" id="flood-export">下载两次采样（CSV）</button></div>`;
}

function renderFloodStudy(places,focused) {
  const {data,error}=floodStudy;
  if (!data) return `<p role="status">${error?'丰水期资料暂不可用。':'正在载入丰水期实测。'}</p>
    ${error?'<button type="button" class="utility-button" id="flood-retry">重试</button>':''}`;
  const {source,coverage}=data;
  return `<p class="profile-caption">2021、2022 年七月各调查一次。两年使用同一组 ${coverage.mappedStationCount} 个采样点，共 ${coverage.sourceSamplingEvents} 个样次。</p>
    <div class="water-filters"><label class="observed-picker">地图年份<select id="flood-year">${[...data.years].reverse().map(year=>
      `<option value="${year}"${floodStudy.year===year?' selected':''}>${year} 年</option>`).join('')}</select></label>
    <label class="observed-picker">指标<select id="flood-metric">${data.variables.map(item=>
      `<option value="${textHTML(item.key)}"${floodStudy.metric===item.key?' selected':''}>${textHTML(item.label)}</option>`).join('')}</select></label></div>
    <form id="flood-search" class="energy-search"><label class="observed-picker">查找采样点
      <input id="flood-query" type="search" maxlength="60" placeholder="原点号，如 PYH40" value="${textHTML(floodStudy.query)}">
    </label><button class="utility-button" type="submit">搜索</button></form>
    <p class="profile-caption">当前显示 ${places.length} 个点。同一指标采用两年合并样本的四分位分档。</p>
    <button type="button" id="flood-locate" class="utility-button">定位丰水期采样点</button>
    ${focused?renderFloodDetail(focused):''}${places.length?waterPlaceList(places):'<p>未找到符合条件的点。</p>'}
    <details class="service-turnover"><summary>调查与实验口径</summary>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(source.authors.join('、'))} · ${waterSourceLink(source,'数据原件')}
      · ${waterSourceLink({url:source.articleUrl},'数据论文')} · ${waterSourceLink({url:source.licenseUrl},source.license)}</p>`;
}

function exportFloodStudy(station) {
  const variables=floodStudy.data.variables;
  const header=['原点号','原采样时间','采样水深（米）','经度','纬度',
    ...variables.map(item=>item.label+'（'+item.unit+'）'),'原表行'];
  saveUrbanCSV([header,...station.rows.map(row=>[row.sourceStationId,row.time,row.depthM,...station.lonLat,
    ...variables.map(item=>row[item.key]),row.sourceRow])],`华夏图志-鄱阳湖丰水期-${station.sourceStationId}.csv`);
}

function bindFloodStudy() {
  panelBody.addEventListener('submit',event=>{
    if (event.target.id!=='flood-search') return;
    event.preventDefault();
    floodStudy.query=byId('flood-query').value.trim();
    const places=floodPlaces();
    if (!places.some(row=>row.id===surfaceWater.focus)) surfaceWater.focus=null;
    renderSurfaceWater();
    byId('flood-query')?.focus({preventScroll:true});
    queueDraw();
  });
  panelBody.addEventListener('change',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='poyangFlood') return;
    const {id,value}=event.target;
    if (id==='flood-year'&&floodStudy.data?.years.includes(Number(value))) floodStudy.year=Number(value);
    else if (id==='flood-metric'&&floodStudy.data?.variables.some(item=>item.key===value)) floodStudy.metric=value;
    else return;
    renderSurfaceWater();
    updateLegend();
    queueDraw();
    byId(id)?.focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='poyangFlood') return;
    const id=event.target.closest('button')?.id;
    if (id==='flood-locate') focusWaterArea(floodPlaces());
    else if (id==='flood-retry') { activateFloodStudy(true); renderSurfaceWater(); }
    else if (id==='flood-export') {
      const station=floodStudy.data?.stations.find(item=>item.id===surfaceWater.focus);
      if (station) exportFloodStudy(station);
    }
  });
}
