'use strict';

const freightRoads = {data:null,loading:null,error:false,metric:'ppm',province:'all',page:0,focus:null,
  roads:[],byId:new Map(),buckets:[],breaks:[],provinces:[]};
const freightRoadMetrics = {
  ppm:{name:'货车流量分配强度',unit:'ppm'},
  routeCount:{name:'经过该路段的分配路线',unit:'条'},
};
const freightRoadColors = ['#529e9f','#92cba8','#dfca80','#e48a63'];
const freightRoadPageSize = 16;

function freightRoadProvince(road) {
  const region=getRegion(road.districtId)??getRegion(road.regionId);
  return region?.level==='province'?region:namedAncestors(region??{}).find(row=>row.level==='province');
}

function freightRoadValue(road,key=freightRoads.metric) {
  return fullServiceNumber.format(road[key])+' '+freightRoadMetrics[key].unit;
}

function prepareFreightRoads(data) {
  const ordered=new Map();
  for (const row of data.segments) {
    const path=new Path2D(), bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for (const part of row.parts) {
      path.moveTo(...part[0]);
      for (const [i,[x,y]] of part.entries()) {
        if (i) path.lineTo(x,y);
        bounds[0]=Math.min(bounds[0],x);
        bounds[1]=Math.min(bounds[1],y);
        bounds[2]=Math.max(bounds[2],x);
        bounds[3]=Math.max(bounds[3],y);
      }
    }
    const province=freightRoadProvince(row);
    ordered.set(String(row.id),{...row,path,bounds,provinceId:province?.id});
  }
  freightRoads.byId=ordered;
  freightRoads.provinces=[...new Set([...ordered.values()].map(row=>row.provinceId).filter(Boolean))].sort((a,b)=>a-b);
  if (!freightRoads.provinces.includes(freightRoads.province)) freightRoads.province='all';
  refreshFreightRoads();
}

function refreshFreightRoads() {
  const {byId,metric,province}=freightRoads;
  const all=[...byId.values()].sort((a,b)=>a[metric]-b[metric]||Number(b.id)-Number(a.id));
  freightRoads.breaks=[.25,.5,.75].map(q=>all[Math.floor((all.length-1)*q)]?.[metric]).filter(Number.isFinite);
  freightRoads.roads=all.filter(row=>province==='all'||row.provinceId===province).reverse();
  const buckets=freightRoadColors.map(()=>new Path2D());
  for (const row of freightRoads.roads) {
    const i=freightRoads.breaks.filter(value=>row[metric]>=value).length;
    buckets[i].addPath(row.path);
  }
  freightRoads.buckets=buckets;
  freightRoads.page=Math.min(freightRoads.page,Math.max(0,Math.ceil(freightRoads.roads.length/freightRoadPageSize)-1));
  if (!freightRoads.roads.some(row=>String(row.id)===freightRoads.focus)) freightRoads.focus=null;
}

function activateFreightRoads(retry=false) {
  if (retry) freightRoads.error=false;
  if (freightRoads.data||freightRoads.loading||freightRoads.error) return;
  freightRoads.loading=loadGzipData('offline-freight-roads','assets/freight-roads.bin?v=26').then(data=>{
    if (!data.segments?.length) throw new Error('freight road data');
    prepareFreightRoads(data);
    freightRoads.data=data;
  }).catch(()=>{freightRoads.error=true;}).finally(()=>{
    freightRoads.loading=null;
    if (layer!=='freightRoads') return;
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
  const breaks=freightRoads.breaks.map(value=>fullServiceNumber.format(value));
  const names=['＜'+breaks[0],breaks[0]+'–'+breaks[1],breaks[1]+'–'+breaks[2],'≥'+breaks[2]];
  const items=freightRoadColors.map((color,i)=>[color,names[i]]).filter((item,i)=>i===0||i===3||breaks[i-1]!==breaks[i]);
  return {description:current.name+' · '+current.unit,items};
}

function drawFreightRoads() {
  if (layer!=='freightRoads'||!freightRoads.data) return;
  context.save();
  context.lineWidth=1.45/view.scale;
  context.lineCap='round';
  context.lineJoin='round';
  for (const [i,bucket] of freightRoads.buckets.entries()) {
    context.strokeStyle=freightRoadColors[i];
    context.stroke(bucket);
  }
  const selected=freightRoads.byId.get(freightRoads.focus);
  if (selected) {
    context.lineWidth=3.5/view.scale;
    context.strokeStyle='#fff4bc';
    context.stroke(selected.path);
  }
  context.restore();
}

function hitFreightRoad(point) {
  if (layer!=='freightRoads'||!freightRoads.data) return null;
  const {x,y}=worldAt(point.x,point.y);
  const radius=10/view.scale;
  let nearest=null, distance=radius**2;
  for (const road of freightRoads.roads) {
    const [left,top,right,bottom]=road.bounds;
    if (x<left-radius||x>right+radius||y<top-radius||y>bottom+radius) continue;
    for (const part of road.parts) {
      for (let i=1;i<part.length;i++) {
        const [xa,ya]=part[i-1], [xb,yb]=part[i], dx=xb-xa, dy=yb-ya;
        const position=Math.max(0,Math.min(1,((x-xa)*dx+(y-ya)*dy)/(dx*dx+dy*dy||1)));
        const value=(x-xa-position*dx)**2+(y-ya-position*dy)**2;
        if (value<distance) { nearest=road; distance=value; }
      }
    }
  }
  return nearest;
}

function freightRoadName(road) {
  const city=getRegion(road.regionId), district=getRegion(road.districtId);
  return [city?.name,district&&city?.id!==district.id?district.name:null].filter(Boolean).join(' · ')||'路段 '+road.id;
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

function renderFreightRoads() {
  const {data,province,roads,page,focus,metric}=freightRoads;
  const total=Math.max(1,Math.ceil(roads.length/freightRoadPageSize));
  const first=page*freightRoadPageSize;
  const current=freightRoads.byId.get(focus);
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>干线货运分配路段</h2><p>科学数据银行 · 路网分配模型</p></div></div>
    <button type="button" class="utility-button" id="freight-road-city">查看城市汇总</button>
    ${data?`<label class="observed-picker">显示范围<select id="freight-road-province"><option value="all">全国收录路段</option>
    ${freightRoads.provinces.map(id=>`<option value="${id}"${province===id?' selected':''}>${textHTML(getRegion(id)?.name)}</option>`).join('')}</select></label>
    <label class="observed-picker">颜色与排序<select id="freight-road-metric">
    ${Object.entries(freightRoadMetrics).map(([key,row])=>`<option value="${key}"${key===metric?' selected':''}>${textHTML(row.name)}</option>`).join('')}</select></label>
    <p class="profile-caption">显示 ${detailFormat.format(roads.length)} 条。本图册收录全国原路段中按分配强度选取的 ${detailFormat.format(data.segments.length)} 条。</p>
    ${current?freightRoadDetail(current):''}
    <button type="button" class="utility-button" id="freight-road-export">下载当前路段（CSV）</button>
    <ul class="topic-results">${roads.slice(first,first+freightRoadPageSize).map(road=>
      `<li><button type="button" data-freight-road="${textHTML(road.id)}" aria-pressed="${String(road.id)===focus}">
      <span><strong>${textHTML(freightRoadName(road))}</strong><small>路段 ${textHTML(road.id)}</small></span><b>${freightRoadValue(road)}</b></button></li>`).join('')}</ul>
    ${total>1?`<div class="rank-pages"><button type="button" data-freight-road-page="${page-1}"${page===0?' disabled':''}>上一页</button>
      <span>${page+1} / ${total}</span><button type="button" data-freight-road-page="${page+1}"${page+1===total?' disabled':''}>下一页</button></div>`:''}
    <details class="service-turnover"><summary>路段来源与选择规则</summary>
      <p class="profile-caption">原表共 ${detailFormat.format(data.coverage.sourceCount)} 条，按分配强度降序选取。同强度按原路段编号升序。</p>
      ${data.notes.map(note=>`<p class="profile-caption">${textHTML(note)}</p>`).join('')}</details>
    <p class="profile-caption">${textHTML(data.source.authors)}（${textHTML(data.source.version)}）<br>
      <a href="${textHTML(data.source.doi)}" target="_blank" rel="noopener noreferrer">模型源数据</a> ·
      <a href="${textHTML(data.source.licenseUrl)}" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> ·
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap 贡献者与 ODbL 许可</a></p>`:
    `<p role="status">${freightRoads.error?'路段资料暂不可用。':'正在载入路段资料。'}</p>
    ${freightRoads.error?'<button type="button" id="freight-road-retry" class="utility-button">重试</button>':''}`}
    </section>`;
}

function exportFreightRoads() {
  const rows=freightRoads.roads.map(row=>[row.id,row.regionId,getRegion(row.regionId)?.name,row.districtId,
    getRegion(row.districtId)?.name,row.ppm,row.routeCount,row.lengthKm]);
  saveUrbanCSV([['原路段编号','原地市代码','图册地市','原区县代码','图册区县',
    '货车流量分配强度（ppm）','分配路线数','路段长度（公里）'],...rows],'华夏图志-干线货运分配路段.csv');
}

function bindFreightRoads() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#freight-road-show-panel')) showPanel('freightRoads');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='freight-road-metric'&&Object.hasOwn(freightRoadMetrics,value)) freightRoads.metric=value;
    else if (id==='freight-road-province') {
      freightRoads.province=value==='all'?'all':Number(value);
      const province=getRegion(freightRoads.province);
      if (province) fitRegion(province,.75,false);
      else fit();
    } else return;
    freightRoads.page=0;
    refreshFreightRoads();
    renderFreightRoads();
    byId(id)?.focus({preventScroll:true});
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
