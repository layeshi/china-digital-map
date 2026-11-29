'use strict';

const surfaceWater = {data:null,loading:null,error:false,year:2025,mode:'basins',date:'all',focus:null,dots:[]};
const waterModes = {basins:'全国与流域',lakes:'重点湖库',cities:'城市排名',border:'跨省界断面',samples:'太湖现场采样',stations:'河川测站',poyang:'鄱阳湖现场监测',poyangFlood:'鄱阳湖丰水期调查',gloria:'多湖泊现场采样',lakeSync:'星地同步湖泊实测'};
const waterClasses = ['Ⅰ类','Ⅱ类','Ⅲ类','Ⅳ类','Ⅴ类','劣Ⅴ类'];
const waterColors = ['#6bcfec','#77a9ec','#99cf96','#e8cc7a','#e99468','#e47d82'];
const waterSampleColor = '#7cddd6';
const waterRankColors = {best:'#88d7bc',worst:'#e99283'};
const waterRankLabels = {best:'较好前 30 名',worst:'较差后 30 名'};
const waterYear = () => surfaceWater.data?.annual.find(row=>row.year===surfaceWater.year);
const waterPct = value => Number.isFinite(value)?value.toFixed(1)+'%':'未列报';
const waterPp = value => Number.isFinite(value)?
  (value===0?'持平':(value>0?'上升 ':'下降 ')+Math.abs(value).toFixed(1)+' 个百分点'):'未列报';
const waterClassLabel = value => value?value+'类':'未列报';
const waterQualityColor = label => waterColors[waterClasses.indexOf(waterClassLabel(label))]??'#9cb3b5';
const waterSourceLink = (source,label) => source?.url?
  '<a href="'+textHTML(source.url)+'" target="_blank" rel="noopener noreferrer">'+textHTML(label??source.title)+'</a>':'';

function waterSampleBreaks(data,key) {
  const values=data.stations.flatMap(station=>station.rows.map(row=>row[key])).filter(Number.isFinite).sort((a,b)=>a-b);
  return [.25,.5,.75].map(point=>values[Math.floor(point*(values.length-1))]);
}

function activateSurfaceWater(retry=false) {
  if (surfaceWater.mode==='stations') activateWaterStations();
  if (surfaceWater.mode==='poyang') activatePoyangStudy();
  if (surfaceWater.mode==='poyangFlood') activateFloodStudy();
  if (isLakeSurveyMode(surfaceWater.mode)) activateGloriaStudy();
  if (retry) surfaceWater.error=false;
  if (surfaceWater.data||surfaceWater.loading||surfaceWater.error) return;
  surfaceWater.loading=loadGzipData('offline-surface-water','assets/surface-water.bin?v=38').then(data=>{
    if (!Array.isArray(data.annual)||!data.annual.length) throw new Error('surface water data');
    surfaceWater.data=data;
    if (!waterYear()) surfaceWater.year=data.annual.at(-1).year;
    if (!data.lakeSampling?.dates?.includes(surfaceWater.date)) surfaceWater.date='all';
  }).catch(()=>{surfaceWater.error=true;}).finally(()=>{
    surfaceWater.loading=null;
    if (layer!=='surfaceWater') return;
    updateLegend();
    if (panelMode==='surfaceWater') renderSurfaceWater();
    queueDraw();
  });
}

function withinSurfaceWater() {
  if (geography.parent) resetNational();
  setLayer('surfaceWater');
  showPanel('surfaceWater');
}

function surfaceWaterLegend() {
  if (surfaceWater.mode==='stations') return waterStationLegend();
  if (surfaceWater.mode==='poyang') return poyangLegend();
  if (surfaceWater.mode==='poyangFlood') return floodLegend();
  if (isLakeSurveyMode(surfaceWater.mode)) return gloriaLegend();
  if (!waterYear()) return {description:surfaceWater.error?'地表水质资料暂不可用':'正在载入地表水质',items:[]};
  if (surfaceWater.mode==='samples') return {description:'2014 年 · 太湖现场采样',items:[[waterSampleColor,'实测采样位置']]};
  let items=[];
  if (surfaceWater.mode==='lakes') items=waterClasses.map((label,i)=>[waterColors[i],label]);
  if (surfaceWater.mode==='cities'&&waterYear().cityRanks) items=Object.entries(waterRankColors).map(([key,color])=>[color,waterRankLabels[key]]);
  return {description:surfaceWater.year+' 年 · '+waterModes[surfaceWater.mode],items};
}

function waterPlaces(year=waterYear()) {
  if (surfaceWater.mode==='samples') return waterSamplePlaces();
  if (surfaceWater.mode==='stations') return waterStationPlaces();
  if (surfaceWater.mode==='poyang') return poyangPlaces();
  if (surfaceWater.mode==='poyangFlood') return floodPlaces();
  if (isLakeSurveyMode(surfaceWater.mode)) return gloriaPlaces();
  if (!year) return [];
  if (surfaceWater.mode==='lakes') return year.lakes.map(entry=>({
    ...entry,key:entry.id,value:waterClassLabel(entry.waterClass),color:waterQualityColor(entry.waterClass)
  }));
  if (surfaceWater.mode==='cities'&&year.cityRanks) return Object.entries(waterRankLabels).flatMap(([group,label])=>
    (year.cityRanks[group]??[]).map(entry=>{
      const region=getRegion(entry.regionId);
      return {...entry,key:group+'-'+entry.rank,value:label+' · 第 '+entry.rank+' 项',
        color:waterRankColors[group],point:entry.point??(region?[region.x,region.y]:null)};
    }));
  return [];
}

function waterSamplePlaces() {
  const study=surfaceWater.data?.lakeSampling;
  if (!study) return [];
  return study.samples.filter(row=>surfaceWater.date==='all'||row.date===surfaceWater.date).map(row=>({
    ...row,key:row.id,name:row.id,value:row.dissolvedOxygen.toFixed(2)+' mg/L',description:row.date,color:waterSampleColor,
  }));
}

function focusWaterArea(available) {
  const places=available.filter(row=>row.point?.every(Number.isFinite));
  if (!places.length) return;
  const xs=places.map(row=>row.point[0]), ys=places.map(row=>row.point[1]);
  const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
  const fitWidth=view.width*.55,fitHeight=view.height*(mobile.matches?.24:.52);
  centerAt((left+right)/2,(top+bottom)/2,Math.min(fitWidth/Math.max(1,right-left),fitHeight/Math.max(1,bottom-top)));
}

function drawSurfaceWater() {
  surfaceWater.dots=[];
  if (layer!=='surfaceWater') return;
  const {width,height,scale,x,y}=view;
  const places=waterPlaces().sort((a,b)=>Number(a.key===surfaceWater.focus)-Number(b.key===surfaceWater.focus));
  for (const place of places) {
    if (!place.point?.every(Number.isFinite)) continue;
    const [px,py]=[x+place.point[0]*scale,y+place.point[1]*scale];
    if (px<0||px>width||py<0||py>height) continue;
    const active=place.key===surfaceWater.focus;
    context.beginPath();
    context.arc(px,py,active?7:4.5,0,Math.PI*2);
    context.fillStyle=place.color;
    context.fill();
    context.lineWidth=active?2:1.2;
    context.strokeStyle=active?'#fff0b4':'#173236';
    context.stroke();
    surfaceWater.dots.push({place,px,py});
  }
}

function hitSurfaceWater(point) {
  if (layer!=='surfaceWater') return null;
  let nearest=null;
  let distance=12;
  for (const {place,px,py} of surfaceWater.dots) {
    const attempt=Math.hypot(point.x-px,point.y-py);
    if (attempt>distance) continue;
    nearest=place;
    distance=attempt;
  }
  return nearest;
}

function openWaterPlace(place,center=false) {
  if (!place) { showPanel('surfaceWater'); return; }
  surfaceWater.focus=place.key;
  showPanel('surfaceWater');
  if (center&&place.point?.every(Number.isFinite)) {
    centerAt(...place.point,Math.max(view.scale,view.min*(['samples','stations','poyang','poyangFlood','gloria','lakeSync'].includes(surfaceWater.mode)?10:1.7)));
  }
  const detail=byId('water-place-detail');
  detail?.focus({preventScroll:true});
  detail?.scrollIntoView({block:'nearest'});
}

function waterDetails(rows) {
  return '<dl class="detail-lines">'+rows.map(([name,value])=>
    '<div><dt>'+textHTML(name)+'</dt><dd>'+textHTML(value)+'</dd></div>').join('')+'</dl>';
}

function waterOverview(summary) {
  return waterDetails([
    ['Ⅰ—Ⅲ类',waterPct(summary.goodPct)],['同比',waterPp(summary.goodChangePp)],
    ['劣Ⅴ类',waterPct(summary.poorPct)],['同比',waterPp(summary.poorChangePp)],
    ['主要污染指标',(summary.pollutants??[]).join('、')||'未列报'],
  ]);
}

function waterBasinPanel(year) {
  const {sections,basinOverview,basins}=year;
  return `<section class="service-details-section"><h3>全国地表水考核断面</h3>
    ${waterDetails([['布设断面',detailFormat.format(sections.assessmentSectionCount)+' 个'],
    ['年度实际监测',sections.monitoredSectionCount==null?'未列报':detailFormat.format(sections.monitoredSectionCount)+' 个']])}
    ${waterOverview(sections)}
    <div class="water-band" aria-hidden="true">${sections.classShares.map((value,i)=>
      `<i style="--water-class:${waterColors[i]};flex-grow:${value}"></i>`).join('')}</div>
    <p class="profile-caption">各类占比采用原表一位小数，合计可能有舍入尾差。</p>
    <table class="water-table"><caption>全国断面水质六类占比</caption><tbody>${sections.classShares.map((value,i)=>
      `<tr><th scope="row">${waterClasses[i]}</th><td>${waterPct(value)}</td></tr>`).join('')}</tbody></table></section>
    <section class="service-details-section"><h3>十个水系合计</h3>
    ${basinOverview.monitoredSectionCount?waterDetails([['年度实际监测',detailFormat.format(basinOverview.monitoredSectionCount)+' 个']]):''}
    ${waterOverview(basinOverview)}
    <table class="water-table"><caption>各水系考核断面占比</caption><thead><tr><th scope="col">水系</th><th scope="col">Ⅰ—Ⅲ类</th><th scope="col">劣Ⅴ类</th></tr></thead><tbody>${basins.map(basin=>
      `<tr><th scope="row">${textHTML(basin.name)}<small>${textHTML(basin.quality)}</small></th>
      <td>${waterPct(basin.goodPct)}</td><td>${waterPct(basin.poorPct)}</td></tr>`).join('')}</tbody></table>
    <details class="service-turnover"><summary>各水系六档水质与同比</summary>
      ${basins.map(basin=>`<details class="water-basin-detail"><summary>${textHTML(basin.name)} · ${detailFormat.format(basin.monitoredSectionCount)} 个实监断面</summary>
        ${waterDetails([['Ⅳ—Ⅴ类合计',waterPct(basin.middlePct)],['Ⅰ—Ⅲ类同比',waterPp(basin.goodChangePp)]])}
        <table class="water-table"><thead><tr><th scope="col">类别</th><th scope="col">占比</th><th scope="col">同比</th></tr></thead>
        <tbody>${basin.classShares.map((share,i)=>`<tr><th scope="row">${waterClasses[i]}</th>
          <td>${waterPct(share)}</td><td>${waterPp(basin.classChangePp[i])}</td></tr>`).join('')}</tbody></table>
      </details>`).join('')}
    </details></section>`;
}

function waterPlaceList(places) {
  return '<ul class="topic-results">'+places.map(place=>`<li>
    <button type="button" data-water-place="${textHTML(place.key)}" aria-pressed="${surfaceWater.focus===place.key}">
    <span><strong>${textHTML(place.name)}</strong><small>${textHTML(place.trophic??place.description??'城市代表点')}</small></span>
    <b>${textHTML(place.value)}</b></button></li>`).join('')+'</ul>';
}

function waterLakePanel(year,places,focused) {
  const summary=year.lakeOverview;
  return `<section class="service-details-section"><h3>重点湖（库）汇总</h3>
    ${waterDetails([['监测水质',summary.count+' 个'],['监测营养状态',summary.trophicMonitoredCount+' 个']])}
    ${waterOverview(summary)}
    ${summary.trophicGroups.length?waterDetails(summary.trophicGroups.map(group=>
      [group.name,group.count==null?'未单列数量':group.count+' 个 · '+waterPct(group.pct)])):''}</section>
    <section class="service-details-section"><h3>六个具名湖（库）</h3>
    <p class="profile-caption">图中标注水体代表位置。水质类别与营养状态使用年度通报。</p>
    ${focused?`<div id="water-place-detail" tabindex="-1"><h4>${textHTML(focused.name)}</h4>
      ${waterDetails([['当年水质类别',waterClassLabel(focused.waterClass)],['上一年水质类别',waterClassLabel(focused.waterClassPrevious)],
      ['营养状态',focused.trophic],['营养状态指数',focused.trophicIndex],['上一年营养状态指数',focused.trophicIndexPrevious],
      ['主要污染指标超标',(focused.pollutantExceedances??[]).map(row=>row.name+' '+row.multiple+' 倍').join('、')||'原表未列']])}
      <p class="profile-caption">${waterSourceLink(focused.positionSource,'水体位置来源')}</p></div>`:''}
    ${waterPlaceList(places)}</section>`;
}

function waterCityPanel(year,places,focused) {
  if (!year.cityRanks) return '<p class="profile-caption">这期年度通报未列城市前后 30 名表。</p>';
  return `<p class="profile-caption">位置为城市代表点。组内次序按原表列示。${year.cityRanks.total?' 评估范围 '+year.cityRanks.total+' 个城市。':''}</p>
    ${focused?`<div id="water-place-detail" tabindex="-1"><h3>${textHTML(focused.name)}</h3><p>${textHTML(focused.value)}</p>
    <button class="utility-button" type="button" data-water-region="${textHTML(focused.regionId)}">查看行政区档案</button></div>`:''}
    ${Object.entries(waterRankLabels).map(([key,label])=>`<section class="service-details-section"><h3>${label}</h3>
      ${waterPlaceList(places.filter(row=>row.key.startsWith(key+'-')))}</section>`).join('')}`;
}

function waterBorderPanel(year) {
  if (!year.borderSections?.length) return '<p class="profile-caption">这期年度通报未列该断面清单。</p>';
  return `<p class="profile-caption">通报列出水质为 Ⅳ 类及更差的跨省界国控断面。按原表列报城市查阅，共 ${year.borderSections.length} 条。</p>
    <table class="water-table"><caption>跨省界断面清单</caption><thead><tr><th scope="col">断面／列报城市</th><th scope="col">水质类别</th></tr></thead>
    <tbody>${year.borderSections.map(row=>`<tr><th scope="row">${textHTML(row.name)}
      <small>${textHTML(row.city)}${row.naturalAdjustment?' · 扣除自然因素影响':''}</small></th><td>${textHTML(waterClassLabel(row.waterClass))}</td></tr>`).join('')}</tbody></table>`;
}

function waterSamplingPanel(places,focused) {
  const study=surfaceWater.data.lakeSampling;
  if (!study) return '<p class="profile-caption">暂无已核录的现场采样。</p>';
  return `<section class="service-details-section"><h3>2014 年太湖现场采样</h3>
    <p class="profile-caption">${textHTML(study.notes[0])} 列表右侧为实测溶解氧。</p>
    <label class="observed-picker">采样日期<select id="water-date"><option value="all">全部日期</option>
      ${study.dates.map(date=>`<option value="${date}"${surfaceWater.date===date?' selected':''}>${date}</option>`).join('')}</select></label>
    <button type="button" class="utility-button" id="water-samples-map">定位采样区</button>
    <button type="button" class="utility-button" id="water-samples-export">下载当前样本（CSV）</button>
    <p class="profile-caption">当前显示 ${places.length} 个样本</p>
    ${focused?`<div id="water-place-detail" tabindex="-1"><h4>${textHTML(focused.id)}</h4>${waterDetails([
      ['采样日期',focused.date],['原表时间',focused.time||'未列报'],
      ['经度',focused.lon+'°'],['纬度',focused.lat+'°'],
      ...study.columns.map(column=>[column.name,focused[column.key]==null?'未列报':
        Number(focused[column.key].toPrecision(12))+' '+column.unit]),
    ])}</div>`:''}
    ${waterPlaceList(places)}
    <details class="service-turnover"><summary>采样和坐标说明</summary>${study.notes.slice(1).map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(study.source.authors)}（${study.source.publicationYear}）<br>
       ${waterSourceLink({url:study.source.article},'研究论文')} · ${waterSourceLink(study.source,'实测原表')} ·
       ${waterSourceLink({url:study.source.licenseUrl},study.source.license)}</p></section>`;
}

function downloadWaterSamples() {
  const study=surfaceWater.data.lakeSampling;
  if (!study) return;
  const columns=['原样本编号','采样日期','原表时间','东经','北纬',...study.columns.map(column=>column.name+'（'+column.unit+'）')];
  const data=waterSamplePlaces().map(row=>[row.id,row.date,row.time,row.lon,row.lat,...study.columns.map(column=>row[column.key])]);
  saveUrbanCSV([columns,...data],'九域图志-2014年太湖现场采样.csv');
}

function renderSurfaceWater() {
  const year=waterYear();
  const places=waterPlaces(year);
  const focused=places.find(place=>place.key===surfaceWater.focus);
  const content={
    basins:()=>waterBasinPanel(year),lakes:()=>waterLakePanel(year,places,focused),
    cities:()=>waterCityPanel(year,places,focused),border:()=>waterBorderPanel(year),
    samples:()=>waterSamplingPanel(places,focused),stations:()=>waterStationPanel(places,focused),
    poyang:()=>renderPoyangStudy(places,focused),poyangFlood:()=>renderFloodStudy(places,focused),
    gloria:()=>renderGloriaStudy(places,focused),
    lakeSync:()=>renderGloriaStudy(places,focused),
  };
  const local=['samples','stations','poyang','poyangFlood','gloria','lakeSync'].includes(surfaceWater.mode);
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>地表水质</h2><p>${surfaceWater.mode==='stations'?'实测河川水质':['poyang','poyangFlood','gloria','lakeSync'].includes(surfaceWater.mode)?'湖泊现场观测':local?'野外研究原始样本':'生态环境部年度监测通报'}</p></div></div>
    ${year?`<div class="water-filters">
    ${local?'':`<label class="observed-picker">年份<select id="water-year">${surfaceWater.data.annual.map(row=>
      `<option value="${row.year}"${year===row?' selected':''}>${row.year} 年</option>`).join('')}</select></label>`}
    <label class="observed-picker">统计范围<select id="water-mode">${Object.entries(waterModes).map(([key,name])=>
      `<option value="${key}"${surfaceWater.mode===key?' selected':''}>${name}</option>`).join('')}</select></label></div>
    ${content[surfaceWater.mode]()}
    ${local?'':`<p class="profile-caption">${waterSourceLink(year.source,'查看生态环境部年度通报')}
      ${year.sections.monitoredSectionSource?'<br>'+waterSourceLink(year.sections.monitoredSectionSource,'查看年度实际监测断面来源'):''}
      ${surfaceWater.mode==='border'&&year.borderSectionsSource?'<br>'+waterSourceLink(year.borderSectionsSource,'查看官方附表')+' · '+waterSourceLink({url:year.borderSectionsSource.continuationUrl},'续表'):''}</p>`}`:
    `<p role="status">${surfaceWater.error?'地表水质资料暂不可用。':'正在载入地表水质资料。'}</p>
      ${surfaceWater.error?'<button class="utility-button" id="water-retry" type="button">重试</button>':''}`}
    </section>`;
  if (surfaceWater.mode==='stations') drawWaterStationChart();
  if (surfaceWater.mode==='poyang') drawPoyangChart();
}

function bindSurfaceWater() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#water-show-panel')) showPanel('surfaceWater');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    const previous=surfaceWater.mode;
    if (id==='water-year') surfaceWater.year=Number(value);
    else if (id==='water-mode'&&Object.hasOwn(waterModes,value)) surfaceWater.mode=value;
    else if (id==='water-date') surfaceWater.date=value;
    else return;
    if (id!=='water-year') surfaceWater.focus=null;
    if ((id==='water-mode'||id==='water-date')&&surfaceWater.mode==='samples') {
      focusWaterArea(waterSamplePlaces());
    } else if (id==='water-mode'&&surfaceWater.mode==='stations') {
      if (waterStations.data) focusWaterArea(waterStationPlaces());
      else {
        waterStations.fitOnLoad=true;
        activateWaterStations();
      }
    } else if (id==='water-mode'&&surfaceWater.mode==='poyang') {
      if (poyangStudy.data) focusWaterArea(poyangPlaces());
      else {
        poyangStudy.fitOnLoad=true;
        activatePoyangStudy();
      }
    } else if (id==='water-mode'&&surfaceWater.mode==='poyangFlood') {
      if (floodStudy.data) focusWaterArea(floodPlaces());
      else {
        floodStudy.fitOnLoad=true;
        activateFloodStudy();
      }
    } else if (id==='water-mode'&&isLakeSurveyMode(surfaceWater.mode)) {
      const study=lakeSurveyState();
      if (study.data) focusWaterArea(gloriaPlaces());
      else {
        study.fitOnLoad=true;
        activateGloriaStudy();
      }
    } else if (['samples','stations','poyang','poyangFlood','gloria','lakeSync'].includes(previous)&&id==='water-mode') fit();
    surfaceWater.dots=[];
    renderSurfaceWater();
    byId(id)?.focus({preventScroll:true});
    updateLegend();
    clearHover();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button||panelMode!=='surfaceWater') return;
    if (button.id==='water-retry') {
      activateSurfaceWater(true);
      renderSurfaceWater();
    } else if (button.id==='water-samples-map') {
      focusWaterArea(waterSamplePlaces());
    } else if (button.id==='water-samples-export') {
      downloadWaterSamples();
    } else if (button.dataset.waterPlace) {
      openWaterPlace(waterPlaces().find(place=>place.key===button.dataset.waterPlace),true);
    } else if (button.dataset.waterRegion) {
      selectRegion(button.dataset.waterRegion,true);
    }
  });
}
