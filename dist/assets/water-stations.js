'use strict';

const waterStations={data:null,loading:null,error:false,year:2025,month:null,metric:null,city:'all',query:'',page:0,fitOnLoad:false};
const waterStationColor='#93d6cd';
const waterStationPageSize=22;

function activateWaterStations(retry=false) {
  if (retry) waterStations.error=false;
  if (waterStations.data||waterStations.loading||waterStations.error) return;
  waterStations.loading=loadGzipData('offline-water-stations','assets/water-stations.bin?v=32').then(data=>{
    if (!data.stations?.length||!data.variables?.length) throw new Error('water station data');
    waterStations.data=data;
    if (!data.years.includes(waterStations.year)) waterStations.year=data.year;
    if (!data.variables.some(metric=>metric.key===waterStations.metric)) {
      waterStations.metric=(data.variables.find(metric=>/溶(?:解)?氧/.test(metric.label))??data.variables[0]).key;
    }
  }).catch(()=>{waterStations.error=true;}).finally(()=>{
    waterStations.loading=null;
    const locate=waterStations.fitOnLoad;
    waterStations.fitOnLoad=false;
    if (layer!=='surfaceWater'||surfaceWater.mode!=='stations') return;
    updateLegend();
    if (panelMode==='surfaceWater') renderSurfaceWater();
    if (waterStations.data&&locate) focusWaterArea(waterStationPlaces());
    queueDraw();
  });
}

function waterStationLegend() {
  return {
    description:waterStations.data?waterStations.year+' 年河川测站 · 实际采样位置':
      waterStations.error?'测站资料暂不可用':'正在载入测站资料',
    items:waterStations.data?[[waterStationColor,'有可核观测资料的测站']]:[],
  };
}

function waterStationArchive(year=waterStations.year) {
  const data=waterStations.data;
  return data?.year===year?data:data?.archives?.[year];
}

function allWaterStations(year=waterStations.year) {
  const archive=waterStationArchive(year);
  return archive?[...archive.stations,...archive.unlocatedStations]:[];
}

function waterStationPlaces() {
  const {city,query}=waterStations;
  return allWaterStations().filter(station=>
    (city==='all'||station.county===city)&&
    (!query||[station.id,station.name,station.sourceName,station.river,station.township]
      .some(value=>String(value??'').includes(query)))).map(station=>({
    ...station,key:station.id,value:detailFormat.format(station.rows.length)+' 次采样',
    description:[station.county,station.river].filter(Boolean).join(' · '),color:waterStationColor,
  }));
}

function waterStationPeriod(station) {
  const months=[...new Set(station.rows.map(row=>row.time.slice(0,7)))].sort();
  const month=months.includes(waterStations.month)?waterStations.month:months.at(-1);
  const rows=station.rows.filter(row=>row.time.startsWith(month));
  const metric=waterStationArchive().variables.find(metric=>metric.key===waterStations.metric);
  return {month,months,rows,metric};
}

function stationSummaries(rows,key,prefix) {
  const byDay=new Map();
  for (const row of rows) {
    const value=row[key];
    if (!Number.isFinite(value)) continue;
    const date=row.time.slice(0,prefix);
    const list=byDay.get(date)??[];
    list.push(value);
    byDay.set(date,list);
  }
  return [...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([date,values])=>({
    date,min:Math.min(...values),max:Math.max(...values),count:values.length,
    mean:values.reduce((sum,value)=>sum+value,0)/values.length,
  }));
}

function waterStationChartSeries(station,key) {
  const year=waterStations.year;
  const active={year,rows:stationSummaries(station.rows,key,7),color:waterStationColor};
  if (!waterStations.data.comparison2025.sameLocationStationIds.includes(station.id)) return [active];
  const comparisonYear=year===2025?2024:2025;
  const matching=waterStationArchive(comparisonYear).stations.find(row=>row.id===station.id);
  return [active,{year:comparisonYear,rows:stationSummaries(matching.rows,key,7),color:'#e5c38a'}];
}

function drawWaterStationChart() {
  const plot=byId('water-station-chart');
  const station=allWaterStations().find(row=>row.id===surfaceWater.focus);
  if (!plot||!station) return;
  const {metric}=waterStationPeriod(station);
  drawMonthlyWaterChart(plot,waterStationChartSeries(station,metric.key),waterStations.year);
}

function drawMonthlyWaterChart(plot,lines,activeYear) {
  const series=lines.flatMap(line=>line.rows);
  if (!series.length) return;
  const ctx=plot.getContext('2d');
  const width=plot.width,height=plot.height;
  const pad={left:68,right:20,top:27,bottom:45};
  const monthNumber=date=>Number(date.slice(5,7));
  const min=Math.min(...series.map(row=>row.mean)), max=Math.max(...series.map(row=>row.mean));
  const variation=max-min||Math.max(Math.abs(max)*.12,1);
  const lo=min-variation*.1,hi=max+variation*.1;
  const x=month=>pad.left+(month-1)*(width-pad.left-pad.right)/11;
  const y=value=>pad.top+(hi-value)*(height-pad.top-pad.bottom)/(hi-lo);
  ctx.clearRect(0,0,width,height);
  ctx.lineWidth=1.5;
  ctx.font='20px "PingFang SC",sans-serif';
  ctx.textAlign='left';
  ctx.fillStyle='#c8d4c2';
  for (const value of [lo,(lo+hi)/2,hi]) {
    ctx.strokeStyle='#657d7790';
    ctx.beginPath();
    ctx.moveTo(pad.left,y(value));
    ctx.lineTo(width-pad.right,y(value));
    ctx.stroke();
    ctx.fillText(detailFormat.format(value),2,y(value)+6);
  }
  ctx.textAlign='center';
  for (const month of [1,4,7,10,12]) ctx.fillText(month+' 月',x(month),height-12);
  for (const line of [...lines].reverse()) {
    ctx.strokeStyle=line.color;
    ctx.fillStyle=line.color;
    ctx.lineWidth=3;
    ctx.setLineDash(line.year===activeYear?[]:[7,5]);
    ctx.beginPath();
    let previous=0;
    for (const row of line.rows) {
      const month=monthNumber(row.date);
      if (previous&&month===previous+1) ctx.lineTo(x(month),y(row.mean));
      else ctx.moveTo(x(month),y(row.mean));
      previous=month;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const row of line.rows) {
      ctx.beginPath();
      ctx.arc(x(monthNumber(row.date)),y(row.mean),4,0,Math.PI*2);
      ctx.fill();
    }
  }
}

function waterStationDetail(station) {
  const {month,months,rows,metric}=waterStationPeriod(station);
  const lines=waterStationChartSeries(station,metric.key);
  const series=lines.flatMap(line=>line.rows);
  const thisMonth=lines[0].rows.find(row=>row.date===month);
  const valid=thisMonth?.count??0;
  const value=row=>row[metric.key]??row.reported?.[metric.key]??'原表空白';
  return `<div id="water-place-detail" class="service-details-section" tabindex="-1"><h3>${textHTML(station.name)}</h3>
    <p class="profile-caption">${textHTML([station.county,station.river].filter(Boolean).join(' · '))} · 原站号 ${textHTML(station.id)}</p>
    ${station.locationIssue?`<p class="profile-caption">测站原始位置待核 · ${textHTML(station.locationIssue)}</p>`:''}
    <div class="water-filters"><label class="observed-picker">采样月份<select id="water-station-month">${months.map(value=>
      `<option value="${textHTML(value)}"${month===value?' selected':''}>${textHTML(value)}</option>`).join('')}</select></label>
    <label class="observed-picker">指标<select id="water-station-metric">${waterStationArchive().variables.map(item=>
      `<option value="${textHTML(item.key)}"${item.key===metric.key?' selected':''}>${textHTML(item.label)}</option>`).join('')}</select></label></div>
    <p class="profile-caption">本月有 ${rows.length} 次采样，${textHTML(metric.label)}有 ${valid} 个可统计数值。</p>
    <dl class="detail-lines water-station-observations">${rows.map(row=>`<div><dt>${textHTML(row.time.replace('T',' '))}</dt>
      <dd>${textHTML(value(row))}${value(row)==='原表空白'||!metric.unit?'':' '+textHTML(metric.unit)}</dd></div>`).join('')}</dl>
    ${series.length?`<canvas id="water-station-chart" width="620" height="210" role="img" aria-label="${textHTML(metric.label)}各月有效采样均值"></canvas>
    <p class="water-station-key">${lines.map(line=>`<span style="--line-color:${line.color}">${line.year} 年${line.year===waterStations.year?' · 当前':''}</span>`).join('')}</p>
    ${lines.length>1?'<p class="profile-caption">同站号和坐标均核对一致。采样时点见两年原表。</p>':''}
    <details class="service-turnover"><summary>查看各月有效采样统计</summary><table class="water-table">
      <caption>${textHTML(metric.label)}${metric.unit?'（'+textHTML(metric.unit)+'）':''}</caption>
      <thead><tr><th scope="col">月份</th><th scope="col">均值</th><th scope="col">最小值</th><th scope="col">最大值</th><th scope="col">样本</th></tr></thead><tbody>
      ${series.map(row=>`<tr><th scope="row">${textHTML(row.date)}</th><td>${fullServiceNumber.format(row.mean)}</td>
        <td>${fullServiceNumber.format(row.min)}</td><td>${fullServiceNumber.format(row.max)}</td><td>${row.count}</td></tr>`).join('')}
      </tbody></table></details>`:'<p class="profile-caption">这一指标暂无可绘制数值。</p>'}
    <button type="button" id="water-station-export" class="utility-button">下载本月采样（CSV）</button>
    <p class="profile-caption">${waterSourceLink({url:station.sourceUrl},'原始观测')}
      · ${waterSourceLink({url:station.coordinateSourceUrl},'测站名录')}</p></div>`;
}

function waterStationPanel(places,focused) {
  const data=waterStationArchive(), {error}=waterStations;
  if (!data) return `<p role="status">${error?'测站资料暂不可用。':'正在载入测站资料。'}</p>
    ${error?'<button type="button" class="utility-button" id="water-station-retry">重试</button>':''}`;
  const cities=[...new Set(allWaterStations().map(row=>row.county))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  const pages=Math.max(1,Math.ceil(places.length/waterStationPageSize));
  waterStations.page=Math.min(waterStations.page,pages-1);
  const start=waterStations.page*waterStationPageSize;
  return `<p class="profile-caption">${data.year} 年共 ${detailFormat.format(data.coverage.sourceSamplingEvents)} 次采样，
    涉及 ${data.coverage.sourceStationCount} 个测站，其中 ${data.coverage.mappedStationCount} 个可在地图上定位。</p>
    <label class="observed-picker">观测年份<select id="water-station-year">
      ${[...waterStations.data.years].reverse().map(year=>`<option value="${year}"${year===waterStations.year?' selected':''}>${year} 年</option>`).join('')}
    </select></label>
    <label class="observed-picker">县市<select id="water-station-city"><option value="all">全部</option>
      ${cities.map(city=>`<option value="${textHTML(city)}"${city===waterStations.city?' selected':''}>${textHTML(city)}</option>`).join('')}</select></label>
    <form id="water-station-search" class="energy-search"><label class="observed-picker">查找测站
      <input id="water-station-query" maxlength="70" type="search" placeholder="站名、站号或河流" value="${textHTML(waterStations.query)}">
    </label><button class="utility-button" type="submit">搜索</button></form>
    <p class="profile-caption">当前显示 ${places.length} 个测站。</p>
    <button type="button" id="water-stations-map" class="utility-button">定位测站</button>
    ${focused?waterStationDetail(focused):''}
    ${places.length?waterPlaceList(places.slice(start,start+waterStationPageSize)):'<p>未找到符合条件的测站。</p>'}
    ${pages>1?`<div class="rank-pages"><button type="button" data-station-page="${waterStations.page-1}"${waterStations.page===0?' disabled':''}>上一页</button>
      <span>${waterStations.page+1} / ${pages}</span><button type="button" data-station-page="${waterStations.page+1}"${waterStations.page+1===pages?' disabled':''}>下一页</button></div>`:''}
    <details class="service-turnover"><summary>观测资料范围</summary>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(data.source.publisher)} · ${waterSourceLink(data.source,'观测数据来源')}
      · ${waterSourceLink({url:data.source.licenseUrl},data.source.license)}</p>`;
}

function downloadWaterStation(station) {
  const vars=waterStationArchive().variables;
  const {month,rows}=waterStationPeriod(station);
  const header=['测站编号','测站名称','采样时间',...vars.map(item=>item.label+(item.unit?'（'+item.unit+'）':''))];
  const values=rows.map(row=>[station.id,station.name,row.time,...vars.map(item=>row[item.key]??row.reported?.[item.key])]);
  saveUrbanCSV([header,...values],`华夏图志-${station.name}-${month}河川水质采样.csv`);
}

function refreshWaterStationSelection() {
  waterStations.page=0;
  if (!waterStationPlaces().some(row=>row.id===surfaceWater.focus)) surfaceWater.focus=null;
  renderSurfaceWater();
  queueDraw();
}

function bindWaterStations() {
  panelBody.addEventListener('submit',event=>{
    if (event.target.id!=='water-station-search') return;
    event.preventDefault();
    waterStations.query=byId('water-station-query').value.trim();
    refreshWaterStationSelection();
    byId('water-station-query')?.focus({preventScroll:true});
  });
  panelBody.addEventListener('change',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='stations') return;
    const {id,value}=event.target;
    if (id==='water-station-year'&&waterStations.data.years.includes(Number(value))) {
      const previous=allWaterStations().find(row=>row.id===surfaceWater.focus);
      const month=previous?waterStationPeriod(previous).month:waterStations.month;
      waterStations.year=Number(value);
      waterStations.month=month?value+month.slice(4):null;
      if (!allWaterStations().some(row=>row.county===waterStations.city)) waterStations.city='all';
      refreshWaterStationSelection();
      updateLegend();
      byId(id)?.focus({preventScroll:true});
      return;
    }
    if (id==='water-station-city') {
      waterStations.city=value;
      refreshWaterStationSelection();
      focusWaterArea(waterStationPlaces());
      byId(id)?.focus({preventScroll:true});
      return;
    }
    if (id==='water-station-month') waterStations.month=value;
    else if (id==='water-station-metric') waterStations.metric=value;
    else return;
    renderSurfaceWater();
    byId(id)?.focus({preventScroll:true});
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='surfaceWater'||surfaceWater.mode!=='stations') return;
    const button=event.target.closest('button');
    const id=button?.id;
    if (button?.dataset.stationPage!=null) {
      waterStations.page=Number(button.dataset.stationPage);
      renderSurfaceWater();
      panelBody.querySelector('.topic-results button')?.focus({preventScroll:true});
    } else if (id==='water-stations-map') focusWaterArea(waterStationPlaces());
    else if (id==='water-station-retry') {
      activateWaterStations(true);
      renderSurfaceWater();
    } else if (id==='water-station-export') {
      const station=allWaterStations().find(row=>row.id===surfaceWater.focus);
      if (station) downloadWaterStation(station);
    }
  });
}
