'use strict';

const freightRoads = {data:null,request:null,error:false,metric:'ppm',province:'overview',city:'all',district:'all',
  page:0,focus:null,fitOnLoad:false,roads:[],byId:new Map(),cells:[],cities:[],districts:[]};
const freightRoadMetrics = {
  ppm:{name:'货车流量分配强度',unit:'ppm',breaks:[500,2500,10000]},
  routeCount:{name:'经过该路段的分配路线',unit:'条',breaks:[16,64,192]},
};
const freightRoadColors=['#5598aa','#88c7b5','#e1cf80','#e88e65'];
const freightRoadPageSize=16;
const freightRoadCellSize=8;

function freightRoadValue(road,key=freightRoads.metric) {
  return fullServiceNumber.format(road[key])+' '+freightRoadMetrics[key].unit;
}

function freightRoadScopeAllowed(value) {
  return value==='overview'||value==='all'||Object.hasOwn(freightRoadIndex.provinces,value);
}

function freightRoadAsset(province) {
  if (province==='all') return 'freight-roads';
  return province==='overview'?'freight-road-overview':'freight-road-'+province;
}

function freightRoadCode(row,level) {
  if (level==='city') return String(row.sourceCityCode??row.regionId??'');
  return String(row.sourceDistrictCode??row.districtId??'');
}

function freightRoadCodes(rows,level) {
  return [...new Set(rows.map(row=>freightRoadCode(row,level)).filter(Boolean))].sort();
}

function freightRoadCodeName(code) {
  return getRegion(code)?.name??'原表区划 '+code;
}

function freightRoadBounds(parts) {
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  for (const part of parts) {
    for (const [x,y] of part) {
      bounds[0]=Math.min(bounds[0],x);
      bounds[1]=Math.min(bounds[1],y);
      bounds[2]=Math.max(bounds[2],x);
      bounds[3]=Math.max(bounds[3],y);
    }
  }
  return bounds;
}

function appendFreightRoad(path,parts) {
  for (const part of parts) {
    path.moveTo(part[0][0],part[0][1]);
    for (let i=1;i<part.length;i++) path.lineTo(part[i][0],part[i][1]);
  }
}

function prepareFreightRoads(data) {
  freightRoads.byId=new Map(data.segments.map(row=>[String(row.id),{...row,bounds:freightRoadBounds(row.parts)}]));
  refreshFreightRoads();
}

function refreshFreightRoads() {
  const {byId,metric,province}=freightRoads;
  const local=Object.hasOwn(freightRoadIndex.provinces,province);
  const all=[...byId.values()];
  freightRoads.cities=local?freightRoadCodes(all,'city'):[];
  if (!freightRoads.cities.includes(freightRoads.city)) freightRoads.city='all';
  const cityRoads=freightRoads.city==='all'?all:all.filter(row=>freightRoadCode(row,'city')===freightRoads.city);
  const showDistricts=local&&(freightRoads.city!=='all'||freightRoads.cities.length===1);
  freightRoads.districts=showDistricts?freightRoadCodes(cityRoads,'county'):[];
  if (!freightRoads.districts.includes(freightRoads.district)) freightRoads.district='all';
  freightRoads.roads=(freightRoads.district==='all'?cityRoads:cityRoads.filter(row=>
    freightRoadCode(row,'county')===freightRoads.district)).sort((a,b)=>b[metric]-a[metric]||a.id-b.id);
  const cells=new Map(), breaks=freightRoadMetrics[metric].breaks;
  for (const row of freightRoads.roads) {
    const [left,top,right,bottom]=row.bounds;
    const col=Math.floor((left+right)/2/freightRoadCellSize);
    const rowIndex=Math.floor((top+bottom)/2/freightRoadCellSize);
    const key=col+','+rowIndex;
    if (!cells.has(key)) cells.set(key,{bounds:[...row.bounds],buckets:[],rows:[]});
    const cell=cells.get(key);
    cell.bounds[0]=Math.min(cell.bounds[0],left);
    cell.bounds[1]=Math.min(cell.bounds[1],top);
    cell.bounds[2]=Math.max(cell.bounds[2],right);
    cell.bounds[3]=Math.max(cell.bounds[3],bottom);
    cell.rows.push(row);
    const color=breaks.filter(value=>row[metric]>=value).length;
    cell.buckets[color]??=new Path2D();
    appendFreightRoad(cell.buckets[color],row.parts);
  }
  freightRoads.cells=[...cells.values()];
  freightRoads.page=Math.min(freightRoads.page,Math.max(0,Math.ceil(freightRoads.roads.length/freightRoadPageSize)-1));
  if (!freightRoads.roads.some(row=>String(row.id)===freightRoads.focus)) freightRoads.focus=null;
}

function setFreightRoadScope(province) {
  if (province===freightRoads.province) return;
  freightRoads.request?.abort();
  Object.assign(freightRoads,{province,city:'all',district:'all',request:null,data:null,error:false,
    page:0,focus:null,fitOnLoad:false,roads:[],byId:new Map(),cells:[],cities:[],districts:[]});
}

function fitFreightRoadScope() {
  const region=getRegion(freightRoads.district)??getRegion(freightRoads.city)??getRegion(freightRoads.province);
  if (region) fitRegion(region,.75,false);
  else fit();
}

function activateFreightRoads(retry=false) {
  if (retry) freightRoads.error=false;
  if (freightRoads.data||freightRoads.request||freightRoads.error) return;
  const controller=new AbortController(), asset=freightRoadAsset(freightRoads.province);
  freightRoads.request=controller;
  loadGzipData('offline-'+asset,'assets/'+asset+'.bin?v=28',controller.signal).then(data=>{
    if (freightRoads.request!==controller) return;
    if (!data.segments?.length) throw new Error('freight road data');
    prepareFreightRoads(data);
    freightRoads.data=data;
  }).catch(()=>{
    if (freightRoads.request===controller) freightRoads.error=true;
  }).finally(()=>{
    if (freightRoads.request!==controller) return;
    freightRoads.request=null;
    const locate=freightRoads.fitOnLoad;
    freightRoads.fitOnLoad=false;
    if (layer!=='freightRoads') return;
    if (freightRoads.data&&locate) fitFreightRoadScope();
    updateLegend();
    if (panelMode==='freightRoads') renderFreightRoads();
    queueDraw();
  });
}

function withinFreightRoads() {
  if (geography.parent) resetNational();
  setLayer('freightRoads');
  showPanel('freightRoads');
}

function freightRoadLegend() {
  if (!freightRoads.data) return {description:freightRoads.error?'路段资料暂不可用':'正在载入路段资料',items:[]};
  const current=freightRoadMetrics[freightRoads.metric];
  const breaks=current.breaks.map(value=>fullServiceNumber.format(value));
  const names=['＜'+breaks[0],breaks[0]+'–'+breaks[1],breaks[1]+'–'+breaks[2],'≥'+breaks[2]];
  return {description:current.name+' · '+current.unit,items:freightRoadColors.map((color,i)=>[color,names[i]])};
}

function freightBoundsIntersect([a,b,c,d],[left,top,right,bottom]) {
  return a<=right&&c>=left&&b<=bottom&&d>=top;
}

function drawFreightRoads() {
  if (layer!=='freightRoads'||!freightRoads.data) return;
  const first=worldAt(-3,-3), last=worldAt(view.width+3,view.height+3);
  const onscreen=[first.x,first.y,last.x,last.y];
  context.save();
  context.lineWidth=1.45/view.scale;
  context.lineCap='round';
  context.lineJoin='round';
  for (const cell of freightRoads.cells) {
    if (!freightBoundsIntersect(cell.bounds,onscreen)) continue;
    cell.buckets.forEach((bucket,i)=>{
      context.strokeStyle=freightRoadColors[i];
      context.stroke(bucket);
    });
  }
  const selected=freightRoads.byId.get(freightRoads.focus);
  if (selected) {
    const path=new Path2D();
    appendFreightRoad(path,selected.parts);
    context.lineWidth=3.5/view.scale;
    context.strokeStyle='#fff4bc';
    context.stroke(path);
  }
  context.restore();
}

function freightRoadDistance(row,x,y,best) {
  for (const part of row.parts) {
    for (let i=1;i<part.length;i++) {
      const [xa,ya]=part[i-1], [xb,yb]=part[i], dx=xb-xa, dy=yb-ya;
      const position=Math.max(0,Math.min(1,((x-xa)*dx+(y-ya)*dy)/(dx*dx+dy*dy||1)));
      best=Math.min(best,(x-xa-position*dx)**2+(y-ya-position*dy)**2);
    }
  }
  return best;
}

function hitFreightRoad(point) {
  if (layer!=='freightRoads'||!freightRoads.data) return null;
  const {x,y}=worldAt(point.x,point.y);
  const radius=10/view.scale, bounds=[x-radius,y-radius,x+radius,y+radius];
  let nearest=null, distance=radius**2;
  for (const cell of freightRoads.cells) {
    if (!freightBoundsIntersect(cell.bounds,bounds)) continue;
    for (const road of cell.rows) {
      if (!freightBoundsIntersect(road.bounds,bounds)) continue;
      const value=freightRoadDistance(road,x,y,distance);
      if (value<distance) { nearest=road; distance=value; }
    }
  }
  return nearest;
}

function freightRoadName(road) {
  const city=getRegion(road.regionId), district=getRegion(road.districtId);
  return [city?.name,district&&city?.id!==district.id?district.name:null].filter(Boolean).join(' · ')||
    freightRoadCodeName(freightRoadCode(road,'city'));
}

function openFreightRoad(road,locate=false) {
  if (!road) { showPanel('freightRoads'); return; }
  freightRoads.focus=String(road.id);
  showPanel('freightRoads');
  if (locate) {
    const [left,top,right,bottom]=road.bounds;
    centerAt((left+right)/2,(top+bottom)/2,Math.max(view.scale,view.min*11));
  }
  const detail=byId('freight-road-focus');
  detail?.focus({preventScroll:true});
  detail?.scrollIntoView({block:'nearest'});
}

function freightRoadDetail(row) {
  return `<div id="freight-road-focus" class="service-details-section" tabindex="-1"><h3>${textHTML(freightRoadName(row))}</h3>
    <dl class="detail-lines"><div><dt>原路段编号</dt><dd>${textHTML(row.id)}</dd></div>
    <div><dt>货车流量分配强度</dt><dd>${freightRoadValue(row,'ppm')}</dd></div>
    <div><dt>经过该段的分配路线</dt><dd>${freightRoadValue(row,'routeCount')}</dd></div>
    <div><dt>原表路段长度</dt><dd>${fullServiceNumber.format(row.lengthKm)} 公里</dd></div></dl></div>`;
}

function freightRoadDistrictPicker(id,title,codes,selected) {
  if (!codes.length) return '';
  return `<label class="observed-picker">${title}<select id="${id}">
    <option value="all">全部</option>${codes.map(code=>`<option value="${textHTML(code)}"${code===selected?' selected':''}>${textHTML(freightRoadCodeName(code))}</option>`).join('')}</select></label>`;
}

function freightRoadCoverageText(scope,data) {
  if (scope==='all') return '全国分配强度最高的 5,000 条路段。';
  if (scope==='overview') return '每个有源数据的省级地区选取 64 条，共 '+detailFormat.format(data.segments.length)+' 条。';
  const {provinceSourceCount,provincePositiveCount}=data.coverage;
  return `原表本省有 ${detailFormat.format(provinceSourceCount)} 条，含 ${detailFormat.format(provincePositiveCount)} 条分配值大于零的路段。`;
}

function renderFreightRoads() {
  const {data,province,roads,page,focus,metric,city,district}=freightRoads;
  const active=document.activeElement?.id;
  const total=Math.max(1,Math.ceil(roads.length/freightRoadPageSize));
  const first=page*freightRoadPageSize;
  const current=freightRoads.byId.get(focus);
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>干线货运分配路段</h2><p>科学数据银行 · 路网分配模型</p></div></div>
    <button type="button" class="utility-button" id="freight-road-city">查看城市汇总</button>
    <label class="observed-picker">显示范围<select id="freight-road-province">
    <option value="overview"${province==='overview'?' selected':''}>全国分省概览</option>
    <option value="all"${province==='all'?' selected':''}>全国强度前 5,000 条</option>
    <optgroup label="省级全量正值">${Object.entries(freightRoadIndex.provinces).map(([id,row])=>
      `<option value="${id}"${province===id?' selected':''}>${textHTML(getRegion(id)?.name??row.name)} · ${detailFormat.format(row.positiveCount)} 条</option>`).join('')}</optgroup></select></label>
    ${data?`${freightRoadDistrictPicker('freight-road-city-scope','地市',freightRoads.cities,city)}
    ${freightRoadDistrictPicker('freight-road-district','区县',freightRoads.districts,district)}
    <label class="observed-picker">颜色与排序<select id="freight-road-metric">
    ${Object.entries(freightRoadMetrics).map(([key,row])=>`<option value="${key}"${key===metric?' selected':''}>${textHTML(row.name)}</option>`).join('')}</select></label>
    <p class="profile-caption">显示 ${detailFormat.format(roads.length)} 条。${freightRoadCoverageText(province,data)}</p>
    ${current?freightRoadDetail(current):''}
    <button type="button" class="utility-button" id="freight-road-export">下载当前路段（CSV）</button>
    <ul class="topic-results">${roads.slice(first,first+freightRoadPageSize).map(road=>
      `<li><button type="button" data-freight-road="${textHTML(road.id)}" aria-pressed="${String(road.id)===focus}">
      <span><strong>${textHTML(freightRoadName(road))}</strong><small>路段 ${textHTML(road.id)}</small></span><b>${freightRoadValue(road)}</b></button></li>`).join('')}</ul>
    ${total>1?`<div class="rank-pages"><button type="button" data-freight-road-page="${page-1}"${page===0?' disabled':''}>上一页</button>
      <span>${page+1} / ${total}</span><button type="button" data-freight-road-page="${page+1}"${page+1===total?' disabled':''}>下一页</button></div>`:''}
    <details class="service-turnover"><summary>路段来源与选择规则</summary>
      <p class="profile-caption">全国源表共 ${detailFormat.format(freightRoadIndex.coverage.sourceCount)} 条，其中 ${detailFormat.format(freightRoadIndex.coverage.positiveCount)} 条分配值大于零，来自 ${freightRoadIndex.coverage.provinceCount} 个省级地区。</p>
      <p class="profile-caption">分配份额的观测时段未注明。源表未提供实际车次、货运吨数或城市对流量。</p>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(data.source.authors)}（${textHTML(data.source.version)}）<br>
      <a href="${textHTML(data.source.doi)}" target="_blank" rel="noopener noreferrer">模型源数据</a> ·
      <a href="${textHTML(data.source.licenseUrl)}" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> ·
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap 贡献者与 ODbL 许可</a></p>`:
    `<p role="status">${freightRoads.error?'路段资料暂不可用。':'正在载入路段资料。'}</p>
    ${freightRoads.error?'<button type="button" id="freight-road-retry" class="utility-button">重试</button>':''}`}
    </section>`;
  if (active?.startsWith('freight-road-')) byId(active)?.focus({preventScroll:true});
}

function exportFreightRoads() {
  const rows=freightRoads.roads.map(row=>[row.id,freightRoadCode(row,'city'),getRegion(row.regionId)?.name,
    freightRoadCode(row,'county'),getRegion(row.districtId)?.name,row.ppm,row.routeCount,row.lengthKm]);
  saveUrbanCSV([['原路段编号','原地市代码','图册地市','原区县代码','图册区县',
    '货车流量分配强度（ppm）','分配路线数','路段长度（公里）'],...rows],'华夏图志-干线货运分配路段.csv');
}

function bindFreightRoads() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#freight-road-show-panel')) showPanel('freightRoads');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='freight-road-province'&&freightRoadScopeAllowed(value)) {
      setFreightRoadScope(value);
      freightRoads.fitOnLoad=true;
      activateFreightRoads();
    } else if (id==='freight-road-metric'&&Object.hasOwn(freightRoadMetrics,value)) {
      freightRoads.metric=value;
    } else if (id==='freight-road-city-scope'&&(value==='all'||freightRoads.cities.includes(value))) {
      freightRoads.city=value;
      freightRoads.district='all';
      fitFreightRoadScope();
    } else if (id==='freight-road-district'&&(value==='all'||freightRoads.districts.includes(value))) {
      freightRoads.district=value;
      fitFreightRoadScope();
    } else return;
    freightRoads.page=0;
    if (freightRoads.data) refreshFreightRoads();
    renderFreightRoads();
    updateLegend();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='freightRoads') return;
    const button=event.target.closest('button');
    if (!button) return;
    if (button.id==='freight-road-city') withinPublicServiceLayer(freightCityTopics.roadFreightCity.defaultKey);
    else if (button.id==='freight-road-export') exportFreightRoads();
    else if (button.id==='freight-road-retry') {
      activateFreightRoads(true);
      renderFreightRoads();
    } else if (button.dataset.freightRoad) openFreightRoad(freightRoads.byId.get(button.dataset.freightRoad),true);
    else if (button.dataset.freightRoadPage!=null) {
      freightRoads.page=Number(button.dataset.freightRoadPage);
      renderFreightRoads();
      panelBody.querySelector('.topic-results button')?.focus({preventScroll:true});
    }
  });
}
