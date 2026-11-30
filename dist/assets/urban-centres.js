'use strict';

const urbanMetrics={
  population:{name:'人口投影',unit:'人'},
  area:{name:'聚居区面积',unit:'平方公里'},
  density:{name:'估计人口密度',unit:'人/平方公里'},
  elevation:{name:'平均海拔',unit:'米'},
  builtArea:{name:'建筑底面面积估计',unit:'平方公里'},
};
function createUrbanState(year,index=null) {
  return {year,index,data:null,loading:null,error:false,metric:'population',province:'all',query:'',focus:null,page:0,
    items:[],dots:[],outlines:[],paths:new Map()};
}
const urbanFixed=createUrbanState(2025);
const urbanEpoch=createUrbanState(urbanEpochIndex.defaultYear,urbanEpochIndex);
const urbanForecast=createUrbanState(urbanWupIndex.defaultYear,urbanWupIndex);
const urbanBackcast={data:null,loading:null,error:false};
const urbanLayers={urbanCenters:urbanFixed,urbanEvolution:urbanEpoch,urbanWup:urbanForecast};
let urbanState=urbanFixed;
const urbanPageSize=18;
const urbanLegend=[['#8dc6c2','聚居区范围'],['#f6d78e','所选聚居区']];
const isUrbanLayer=(key=layer)=>Object.hasOwn(urbanLayers,key);
const urbanLayerTitle=()=>urbanState===urbanForecast?'聚居区长期预测':urbanState===urbanEpoch?'聚居区历年边界':'城市聚居区';
const urbanPeriod=(state=urbanState)=>state.index?.epochs.find(period=>period.year===state.year);
const urbanMetricAllowed=key=>Object.hasOwn(urbanMetrics,key)&&(!urbanState.index||['population','area','density'].includes(key));
const urbanMetricName=key=>urbanState.index&&key==='population'&&!urbanPeriod()?.projected?'模型估计人口':urbanMetrics[key].name;

function selectUrbanLayer(next) {
  urbanState=urbanLayers[next];
  refreshUrbanCenters();
}

function selectUrbanEpoch(year,refresh=true) {
  if (!urbanState.index||year===urbanState.year||!urbanState.index.epochs.some(period=>period.year===year)) return;
  Object.assign(urbanState,{year,data:null,loading:null,error:false,items:[],dots:[],outlines:[],page:0});
  urbanState.paths.clear();
  if (!refresh) return;
  activateUrbanCenters();
  renderUrbanPanel();
  updateLegend();
  queueDraw();
}

function urbanValue(entry,key=urbanState.metric) {
  if (key==='builtArea') return Number.isFinite(entry.builtUpM2)?entry.builtUpM2/1e6:null;
  return key==='density'?(Number.isFinite(entry.population)&&entry.area>0?entry.population/entry.area:null):entry[key];
}

function urbanValueText(entry,key=urbanState.metric) {
  const amount=urbanValue(entry,key);
  return Number.isFinite(amount)?detailFormat.format(key==='population'?Math.round(amount):amount)+' '+urbanMetrics[key].unit:'暂无估计';
}

function urbanAdminNames(entry) {
  return [...new Set([entry.provinceId,entry.cityId,entry.countyId].map(id=>getRegion(id)?.name).filter(Boolean))];
}

function urbanName(entry) {
  if (/\p{Script=Han}/u.test(entry.name)) return entry.name;
  const region=getRegion(entry.countyId??entry.cityId??entry.provinceId);
  return (region?region.name+'附近 · ':'')+'聚居区 '+(entry.sourceId??entry.id);
}

function urbanArchiveName(entry) {
  const name=urbanName(entry);
  return name.replace(/(?:\s*[·・]\s*)?聚居区\s*#?\d+$/,'聚居区');
}

function refreshUrbanCenters() {
  if (!urbanState.data) return;
  const query=urbanState.query.trim().toLowerCase();
  urbanState.items=urbanState.data.places.filter(entry=>{
    if (urbanState.province!=='all'&&String(entry.provinceId)!==urbanState.province) return false;
    if (/^\d+$/.test(query)) return String(entry.sourceId??entry.id)===query;
    return !query||[urbanName(entry),entry.sourceName,entry.id,...urbanAdminNames(entry)].some(value=>String(value??'').toLowerCase().includes(query));
  }).sort((a,b)=>(urbanValue(b)??-Infinity)-(urbanValue(a)??-Infinity)||String(a.id).localeCompare(String(b.id)));
  if (urbanState===urbanFixed&&!urbanState.items.some(entry=>String(entry.id)===urbanState.focus)) urbanState.focus=null;
  urbanState.page=Math.min(urbanState.page,Math.max(0,Math.ceil(urbanState.items.length/urbanPageSize)-1));
}

function activateUrbanCenters(retry=false,state=urbanState) {
  if (state.data||state.loading||state.error&&!retry) return;
  state.error=false;
  const year=state.year;
  const leaf=urbanPeriod(state)?.asset.replace(/\.bin$/,'')??'urban-centres';
  const request=loadGzipData('offline-'+leaf,`assets/${leaf}.bin?v=38`);
  state.loading=request;
  request.then(data=>{
    if (state.loading!==request) return;
    if (data.year!==year||!Array.isArray(data.places)) throw new Error('聚居区数据格式无法识别');
    state.data=data;
    if (state===urbanState) refreshUrbanCenters();
  }).catch(error=>{
    if (state.loading!==request) return;
    state.error=true;
    console.error(error);
  }).finally(()=>{
    if (state.loading!==request) return;
    state.loading=null;
    if (state===urbanFixed) refreshCityArchive();
    if (!isUrbanLayer()||urbanState!==state) return;
    updateLegend();
    if (panelMode==='urbanCenters') renderUrbanPanel();
    queueDraw();
  });
}

function withinUrbanCenters(next='urbanCenters') {
  if (geography.parent) resetNational();
  setLayer(next);
  showPanel('urbanCenters');
}

function urbanOutline(entry,state=urbanState) {
  if (!state.paths.has(entry.id)) {
    const outline=new Path2D();
    for (const polygon of entry.parts) {
      for (const ring of polygon) {
        outline.moveTo(ring[0],ring[1]);
        for (let i=2;i<ring.length;i+=2) outline.lineTo(ring[i],ring[i+1]);
        outline.closePath();
      }
    }
    state.paths.set(entry.id,outline);
  }
  return state.paths.get(entry.id);
}

function drawUrbanCenters() {
  if (!isUrbanLayer()||!urbanState.data) return;
  const {x,y,width,height,scale,min}=view;
  const local=scale/min>2.3;
  const items=urbanState.items;
  const focus=items.find(entry=>String(entry.id)===urbanState.focus);
  const max=Math.max(1,...items.map(entry=>urbanValue(entry)??0));
  urbanState.dots=[];
  urbanState.outlines=[];
  const occupied=new Set();
  const typical=focus?[focus,...items.filter(item=>item!==focus)]:items;
  context.save();
  for (const item of typical) {
    const [l,t,r,b]=item.bounds;
    if (x+r*scale<0||x+l*scale>width||y+b*scale<0||y+t*scale>height) continue;
    if (local&&item.parts.length&&Math.max(r-l,b-t)*scale>=4) {
      urbanState.outlines.push(item);
      continue;
    }
    const px=x+item.point[0]*scale, py=y+item.point[1]*scale;
    if (px<0||py<0||px>width||py>height) continue;
    const key=Math.floor(px/12)+','+Math.floor(py/12);
    if (occupied.has(key)) continue;
    occupied.add(key);
    const radius=item===focus?7:2.6+8*Math.sqrt(Math.max(0,urbanValue(item)??0)/max);
    urbanState.dots.push({item,px,py,radius});
  }
  context.translate(x,y);
  context.scale(scale,scale);
  for (const item of urbanState.outlines) {
    const outline=urbanOutline(item);
    context.fillStyle=item===focus?'#f6d78e72':'#74bbb15c';
    context.strokeStyle=item===focus?'#ffe5a5':'#9cdfced9';
    context.lineWidth=(item===focus?2.2:1)/scale;
    context.fill(outline,'evenodd');
    context.stroke(outline);
  }
  context.restore();
  context.save();
  for (const {item,px,py,radius} of urbanState.dots) {
    context.beginPath();
    context.arc(px,py,radius,0,Math.PI*2);
    context.fillStyle=item===focus?'#f6d78e':'#77c2b7bd';
    context.fill();
    context.strokeStyle='#132e34';
    context.lineWidth=1;
    context.stroke();
  }
  context.restore();
}

function hitUrbanCenter(point) {
  if (!isUrbanLayer()||!urbanState.data) return null;
  const w=worldAt(point.x,point.y);
  for (const item of urbanState.outlines) {
    const [l,t,r,b]=item.bounds;
    if (w.x>=l&&w.x<=r&&w.y>=t&&w.y<=b&&context.isPointInPath(urbanOutline(item),w.x,w.y,'evenodd')) return item;
  }
  let nearest=null,distance=Infinity;
  for (const node of urbanState.dots) {
    const d=Math.hypot(point.x-node.px,point.y-node.py);
    if (d<distance&&d<=Math.max(8,node.radius+2)) {
      nearest=node.item; distance=d;
    }
  }
  return nearest;
}

function openUrbanCenter(entry,locate=false) {
  if (!entry) return;
  urbanState.focus=String(entry.id);
  showPanel('urbanCenters');
  if (locate) fitRegion(entry,.67,true);
  queueDraw();
}

function renderUrbanHistory(dataset,entry) {
  if (!entry.history||!dataset.timelineYears) return '';
  const timeline=dataset.timelineYears;
  const pop=timeline.map((year,i)=>({year,label:year>=2025?year+' 投影':year,value:entry.history.population[i]}));
  const built=timeline.map((year,i)=>({year,label:year>=2025?year+' 外推':year,value:entry.history.builtUpM2[i]/1e6}));
  return `<details class="service-turnover" id="urban-history"><summary>1975—2030 年模型序列</summary>
    <p class="profile-caption">各期在同一个 2025 年聚居区范围内汇总。2025、2030 年人口使用投影值，建筑底面面积使用模型外推值。</p>
    ${renderAnnualSeries('同范围居住人口',pop,2025,value=>detailFormat.format(Math.round(value))+' 人')}
    ${renderAnnualSeries('同范围建筑底面面积',built,2025,value=>detailFormat.format(value)+' 平方公里')}</details>`;
}

function renderUrbanBackcast() {
  if (urbanState!==urbanForecast||!byId('urban-backcast')?.open) return;
  const host=byId('urban-backcast-content');
  const data=urbanBackcast.data;
  if (!data) {
    host.innerHTML=urbanBackcast.error?'<p>回推人口资料暂不可用。</p><button class="utility-button" id="urban-backcast-retry" type="button">重试</button>':
      '<p role="status">正在载入回推人口。</p>';
    if (urbanBackcast.loading||urbanBackcast.error) return;
    urbanBackcast.loading=loadGzipData('offline-urban-wup-backcast','assets/urban-wup-backcast.bin?v=38').then(data=>{
      if (!Array.isArray(data.years)||!data.rows) throw new Error('回推人口数据格式无法识别');
      urbanBackcast.data=data;
    }).catch(()=>{urbanBackcast.error=true;}).finally(()=>{
      urbanBackcast.loading=null;
      renderUrbanBackcast();
    });
    return;
  }
  const row=data.rows[urbanState.focus];
  if (!row?.some(Number.isFinite)) { host.innerHTML='<p>这个实体暂无回推人口记录。</p>'; return; }
  host.innerHTML=`<p class="profile-caption">1950—1970 年仅列回推人口。逐期边界从 1975 年开始。</p>
    ${renderAnnualSeries('回推人口',data.years.map((year,i)=>({year,value:row[i]})),null,
    value=>value==null?'原表空白':detailFormat.format(Math.round(value))+' 人')}`;
}

function renderUrbanPanel() {
  const dataset=urbanState.data;
  const moving=Boolean(urbanState.index);
  const forecast=urbanState===urbanForecast;
  const period=urbanPeriod();
  const dateControl=moving?`<label class="observed-picker">边界时点<select id="urban-epoch">${urbanState.index.epochs.map(entry=>
    `<option value="${entry.year}"${entry.year===urbanState.year?' selected':''}>${entry.year} 年${entry.projected?' · 模型投影':''}</option>`).join('')}</select></label>`:'';
  if (!dataset) {
    panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><h2>${urbanLayerTitle()}</h2></div>
      ${dateControl}<p role="status">${urbanState.error?'城市聚居区资料暂不可用。':'正在载入城市聚居区资料。'}</p>
      ${urbanState.error?'<button class="utility-button" id="urban-retry" type="button">重试</button>':''}</section>`;
    return;
  }
  const items=urbanState.items;
  const focus=items.find(row=>String(row.id)===urbanState.focus);
  const provinces=[...new Set(dataset.places.map(row=>row.provinceId).filter(id=>getRegion(id)))]
    .sort((a,b)=>getRegion(a).name.localeCompare(getRegion(b).name,'zh-CN'));
  const pages=Math.max(1,Math.ceil(items.length/urbanPageSize));
  const region=focus&&getRegion(focus.countyId??focus.cityId??focus.provinceId);
  const names=focus?urbanAdminNames(focus):[];
  const source=dataset.source;
  const metrics=Object.entries(urbanMetrics).filter(([key])=>urbanMetricAllowed(key));
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>${urbanLayerTitle()}</h2><p>${moving?`${dataset.year} 年${period?.projected?'投影':''} · ${forecast?'WUP 2025':'逐时点边界'}`:'2025 年固定范围 · GHS-UCDB'}</p></div></div>
    ${dateControl}
    <form class="urban-search" id="urban-search"><label class="observed-picker">查找聚居区<input id="urban-query" type="search"
       placeholder="名称、所在区划或编号" value="${textHTML(urbanState.query)}"></label>
      <button type="submit" class="utility-button">查找</button></form>
    <label class="observed-picker">中心点所在地<select id="urban-province"><option value="all">全部</option>
      ${provinces.map(id=>`<option value="${textHTML(id)}"${urbanState.province===String(id)?' selected':''}>${textHTML(getRegion(id).name)}</option>`).join('')}
      ${dataset.places.some(entry=>entry.provinceId==null)?`<option value="null"${urbanState.province==='null'?' selected':''}>未匹配行政区</option>`:''}
    </select></label>
    <label class="observed-picker">排行与点大小<select id="urban-metric">${metrics.map(([key,item])=>
      `<option value="${key}"${key===urbanState.metric?' selected':''}>${urbanMetricName(key)}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>当前范围<strong>${fullServiceNumber.format(items.length)} 个聚居区</strong></span></div>
    ${focus?`<section class="service-details-section"><h3>${textHTML(urbanName(focus))}</h3>
      <dl class="detail-lines">${metrics.map(([key,item])=>`<div><dt>${moving&&key==='population'?(period?.projected?'人口投影':'模型估计人口'):item.name}</dt><dd>${textHTML(urbanValueText(focus,key))}</dd></div>`).join('')}
      <div><dt>源数据名称与编号</dt><dd>${textHTML(focus.sourceName)} · ${textHTML(focus.sourceId??focus.id)}</dd></div>
      <div><dt>中心点所在行政区</dt><dd>${textHTML(names.join(' · ')||'未匹配')}</dd></div></dl>
      ${!moving?`<button type="button" class="utility-button" data-urban-track="${textHTML(focus.id)}">查看这个聚居区的历年边界</button>`:''}
      ${region?`<button type="button" class="utility-button" data-urban-admin="${textHTML(region.id)}">查看所在行政区档案</button>`:''}${renderUrbanHistory(dataset,focus)}
      ${forecast?'<details class="service-turnover" id="urban-backcast"><summary>1950—1970 年回推人口</summary><div id="urban-backcast-content"></div></details>':''}</section>`:
      moving&&urbanState.focus?'<p class="profile-caption">所选聚居区没有当前时点的独立记录，或不在当前筛选范围内。</p>':''}
    ${items.length?`<button type="button" id="urban-export" class="utility-button">下载当前列表（CSV）</button>
      <ul class="topic-results">${items.slice(urbanState.page*urbanPageSize,(urbanState.page+1)*urbanPageSize).map(entry=>
      `<li><button type="button" data-urban-center="${textHTML(entry.id)}" aria-pressed="${String(entry.id)===urbanState.focus}">
      <span><strong>${textHTML(urbanName(entry))}</strong><small>${textHTML(getRegion(entry.provinceId)?.name??entry.sourceName)}</small></span>
      <b>${textHTML(urbanValueText(entry))}</b></button></li>`).join('')}</ul>`:'<p>没有符合条件的聚居区。</p>'}
    ${pages>1?`<div class="rank-pages"><button type="button" data-urban-page="${urbanState.page-1}"${urbanState.page===0?' disabled':''}>上一页</button>
      <span>${urbanState.page+1} / ${pages}</span><button type="button" data-urban-page="${urbanState.page+1}"${urbanState.page+1===pages?' disabled':''}>下一页</button></div>`:''}
    <p class="profile-caption">${forecast?'采用世界城镇化展望 2025 的独立编号。1975—2020 年为历史估计，2025 年起为模型投影。各期显示对应的边界及人口。':moving?'追踪图册收录的 1,995 个 2025 年聚居区。各期显示源数据对应边界，未形成或无独立记录的实体留空。':'放大可查看聚居区轮廓。聚居区按人口格网划定，可跨多个行政区。'}行政区标签标示源中心点所在地。</p>
    <p class="profile-caption"><a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">欧盟联合研究中心 · 原始数据与许可</a></p></section>`;
}

function downloadUrbanCenters() {
  if (urbanState.index) {
    const rows=[['源编号','显示名称','源名称','源分类','边界时点','模型人口（人）','聚居区面积（平方公里）','中心点所在地'],
      ...urbanState.items.map(entry=>[entry.sourceId??entry.id,urbanName(entry),entry.sourceName,entry.sourceTag,urbanState.year,entry.population,entry.area,urbanAdminNames(entry).join(' · ')])];
    saveUrbanCSV(rows,`九域图志-${urbanState.year}年${urbanState===urbanForecast?'WUP聚居区':'聚居区边界'}.csv`);
    return;
  }
  const rows=[['源编号','图册显示名称','源名称','源分类','2025年人口投影','聚居区面积（平方公里）','估计人口密度（人/平方公里）','平均海拔（米）','2025年建筑底面面积（平方米）','中心点所在行政区'],
    ...urbanState.items.map(entry=>[entry.id,urbanName(entry),entry.sourceName,entry.sourceTag,entry.population,entry.area,
      urbanValue(entry,'density'),entry.elevation,entry.builtUpM2,urbanAdminNames(entry).join(' · ')])];
  saveUrbanCSV(rows,'九域图志-2025年城市聚居区.csv');
}

function saveUrbanCSV(rows,name) {
  const csv='\uFEFF'+rows.map(row=>row.map(cell=>'"'+String(cell??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),name);
}

function bindUrbanCenters() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#urban-show-panel')) showPanel('urbanCenters');
  });
  panelBody.addEventListener('submit',event=>{
    if (event.target.id!=='urban-search') return;
    event.preventDefault();
    urbanState.query=byId('urban-query').value.trim();
    urbanState.focus=null;
    urbanState.page=0;
    refreshUrbanCenters();
    renderUrbanPanel();
    byId('urban-query')?.focus();
    queueDraw();
  });
  panelBody.addEventListener('toggle',event=>{
    if (event.target.id==='urban-backcast'&&event.target.open) renderUrbanBackcast();
  },true);
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='urban-epoch') { selectUrbanEpoch(Number(value)); return; }
    if (id==='urban-metric'&&urbanMetricAllowed(value)) urbanState.metric=value;
    else if (id==='urban-province') {
      urbanState.province=value;
      urbanState.focus=null;
      const province=getRegion(value);
      if (province) fitRegion(province,.74,true);
      else fit();
    }
    else return;
    urbanState.page=0;
    refreshUrbanCenters();
    renderUrbanPanel();
    byId(id)?.focus({preventScroll:true});
    updateLegend();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button||panelMode!=='urbanCenters') return;
    const {urbanCenter,urbanAdmin,urbanPage,urbanTrack}=button.dataset;
    if (urbanCenter) openUrbanCenter(urbanState.items.find(entry=>String(entry.id)===urbanCenter),true);
    else if (urbanAdmin) selectRegion(urbanAdmin,true);
    else if (urbanTrack) {
      urbanEpoch.query=urbanEpoch.focus=urbanTrack;
      urbanEpoch.province='all';
      urbanEpoch.page=0;
      withinUrbanCenters('urbanEvolution');
    }
    else if (urbanPage!=null) {
      urbanState.page=Number(urbanPage);
      renderUrbanPanel();
      panelBody.querySelector('.topic-results button')?.focus({preventScroll:true});
    } else if (button.id==='urban-export') downloadUrbanCenters();
    else if (button.id==='urban-backcast-retry') { urbanBackcast.error=false; renderUrbanBackcast(); }
    else if (button.id==='urban-retry') { activateUrbanCenters(true); renderUrbanPanel(); }
  });
}
