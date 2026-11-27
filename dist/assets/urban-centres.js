'use strict';

const urbanMetrics={
  population:{name:'人口投影',unit:'人'},
  area:{name:'聚居区面积',unit:'平方公里'},
  density:{name:'估计人口密度',unit:'人/平方公里'},
  elevation:{name:'平均海拔',unit:'米'},
  builtArea:{name:'建筑底面面积估计',unit:'平方公里'},
};
const urbanState={data:null,loading:null,error:false,metric:'population',province:'all',query:'',focus:null,page:0,
  items:[],dots:[],outlines:[],paths:new Map()};
const urbanPageSize=18;
const urbanLegend=[['#8dc6c2','聚居区范围'],['#f6d78e','所选聚居区']];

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
  return (region?region.name+'附近 · ':'')+'聚居区 '+entry.id;
}

function refreshUrbanCenters() {
  if (!urbanState.data) return;
  const query=urbanState.query.trim().toLowerCase();
  urbanState.items=urbanState.data.places.filter(entry=>{
    if (urbanState.province!=='all'&&String(entry.provinceId)!==urbanState.province) return false;
    return !query||[urbanName(entry),entry.sourceName,entry.id,...urbanAdminNames(entry)].some(value=>String(value??'').toLowerCase().includes(query));
  }).sort((a,b)=>(urbanValue(b)??-Infinity)-(urbanValue(a)??-Infinity)||String(a.id).localeCompare(String(b.id)));
  if (!urbanState.items.some(entry=>String(entry.id)===urbanState.focus)) urbanState.focus=null;
  urbanState.page=Math.min(urbanState.page,Math.max(0,Math.ceil(urbanState.items.length/urbanPageSize)-1));
}

function activateUrbanCenters(retry=false) {
  if (urbanState.data||urbanState.loading||urbanState.error&&!retry) return;
  urbanState.error=false;
  urbanState.loading=loadGzipData('offline-urban-centres','assets/urban-centres.bin?v=21').then(data=>{
    if (data.year!==2025||!Array.isArray(data.places)) throw new Error('聚居区数据格式无法识别');
    urbanState.data=data;
    refreshUrbanCenters();
  }).catch(error=>{
    urbanState.error=true;
    console.error(error);
  }).finally(()=>{
    urbanState.loading=null;
    if (layer!=='urbanCenters') return;
    updateLegend();
    if (panelMode==='urbanCenters') renderUrbanPanel();
    queueDraw();
  });
}

function withinUrbanCenters() {
  if (geography.parent) resetNational();
  setLayer('urbanCenters');
  showPanel('urbanCenters');
}

function urbanOutline(entry) {
  if (!urbanState.paths.has(entry.id)) {
    const outline=new Path2D();
    for (const polygon of entry.parts) {
      for (const ring of polygon) {
        outline.moveTo(ring[0],ring[1]);
        for (let i=2;i<ring.length;i+=2) outline.lineTo(ring[i],ring[i+1]);
        outline.closePath();
      }
    }
    urbanState.paths.set(entry.id,outline);
  }
  return urbanState.paths.get(entry.id);
}

function drawUrbanCenters() {
  if (layer!=='urbanCenters'||!urbanState.data) return;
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
  if (layer!=='urbanCenters'||!urbanState.data) return null;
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

function renderUrbanPanel() {
  const dataset=urbanState.data;
  if (!dataset) {
    panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><h2>城市聚居区</h2></div>
      <p role="status">${urbanState.error?'城市聚居区资料暂不可用。':'正在载入城市聚居区资料。'}</p>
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
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel"><div class="explorer-heading"><div>
    <h2>城市聚居区</h2><p>2025 年固定范围 · GHS-UCDB</p></div></div>
    <form class="urban-search" id="urban-search"><label class="observed-picker">查找聚居区<input id="urban-query" type="search"
       placeholder="名称、所在区划或编号" value="${textHTML(urbanState.query)}"></label>
      <button type="submit" class="utility-button">查找</button></form>
    <label class="observed-picker">中心点所在地<select id="urban-province"><option value="all">全部</option>
      ${provinces.map(id=>`<option value="${textHTML(id)}"${urbanState.province===String(id)?' selected':''}>${textHTML(getRegion(id).name)}</option>`).join('')}
      ${dataset.places.some(entry=>entry.provinceId==null)?`<option value="null"${urbanState.province==='null'?' selected':''}>未匹配行政区</option>`:''}
    </select></label>
    <label class="observed-picker">排行与点大小<select id="urban-metric">${Object.entries(urbanMetrics).map(([key,item])=>
      `<option value="${key}"${key===urbanState.metric?' selected':''}>${item.name}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>当前范围<strong>${fullServiceNumber.format(items.length)} 个聚居区</strong></span></div>
    ${focus?`<section class="service-details-section"><h3>${textHTML(urbanName(focus))}</h3>
      <dl class="detail-lines">${Object.entries(urbanMetrics).map(([key,item])=>`<div><dt>${item.name}</dt><dd>${textHTML(urbanValueText(focus,key))}</dd></div>`).join('')}
      <div><dt>源数据名称与编号</dt><dd>${textHTML(focus.sourceName)} · ${textHTML(focus.id)}</dd></div>
      <div><dt>中心点所在行政区</dt><dd>${textHTML(names.join(' · ')||'未匹配')}</dd></div></dl>
      ${region?`<button type="button" class="utility-button" data-urban-admin="${textHTML(region.id)}">查看所在行政区档案</button>`:''}${renderUrbanHistory(dataset,focus)}</section>`:''}
    ${items.length?`<button type="button" id="urban-export" class="utility-button">下载当前列表（CSV）</button>
      <ul class="topic-results">${items.slice(urbanState.page*urbanPageSize,(urbanState.page+1)*urbanPageSize).map(entry=>
      `<li><button type="button" data-urban-center="${textHTML(entry.id)}" aria-pressed="${String(entry.id)===urbanState.focus}">
      <span><strong>${textHTML(urbanName(entry))}</strong><small>${textHTML(getRegion(entry.provinceId)?.name??entry.sourceName)}</small></span>
      <b>${textHTML(urbanValueText(entry))}</b></button></li>`).join('')}</ul>`:'<p>没有符合条件的聚居区。</p>'}
    ${pages>1?`<div class="rank-pages"><button type="button" data-urban-page="${urbanState.page-1}"${urbanState.page===0?' disabled':''}>上一页</button>
      <span>${urbanState.page+1} / ${pages}</span><button type="button" data-urban-page="${urbanState.page+1}"${urbanState.page+1===pages?' disabled':''}>下一页</button></div>`:''}
    <p class="profile-caption">放大可查看聚居区轮廓。聚居区按人口格网划定，可跨多个行政区。行政区标签标示源中心点所在地。</p>
    <p class="profile-caption"><a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">欧盟联合研究中心 · 原始数据与许可</a></p></section>`;
}

function downloadUrbanCenters() {
  const rows=[['源编号','图册显示名称','源名称','源分类','2025年人口投影','聚居区面积（平方公里）','估计人口密度（人/平方公里）','平均海拔（米）','2025年建筑底面面积（平方米）','中心点所在行政区'],
    ...urbanState.items.map(entry=>[entry.id,urbanName(entry),entry.sourceName,entry.sourceTag,entry.population,entry.area,
      urbanValue(entry,'density'),entry.elevation,entry.builtUpM2,urbanAdminNames(entry).join(' · ')])];
  const csv='\uFEFF'+rows.map(row=>row.map(cell=>'"'+String(cell??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  downloadFile(new Blob([csv],{type:'text/csv;charset=utf-8'}),'华夏图志-2025年城市聚居区.csv');
}

function bindUrbanCenters() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#urban-show-panel')) showPanel('urbanCenters');
  });
  panelBody.addEventListener('submit',event=>{
    if (event.target.id!=='urban-search') return;
    event.preventDefault();
    urbanState.query=byId('urban-query').value.trim();
    urbanState.page=0;
    refreshUrbanCenters();
    renderUrbanPanel();
    byId('urban-query')?.focus();
    queueDraw();
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='urban-metric'&&Object.hasOwn(urbanMetrics,value)) urbanState.metric=value;
    else if (id==='urban-province') {
      urbanState.province=value;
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
    const {urbanCenter,urbanAdmin,urbanPage}=button.dataset;
    if (urbanCenter) openUrbanCenter(urbanState.items.find(entry=>String(entry.id)===urbanCenter),true);
    else if (urbanAdmin) selectRegion(urbanAdmin,true);
    else if (urbanPage!=null) {
      urbanState.page=Number(urbanPage);
      renderUrbanPanel();
      panelBody.querySelector('.topic-results button')?.focus({preventScroll:true});
    } else if (button.id==='urban-export') downloadUrbanCenters();
    else if (button.id==='urban-retry') { activateUrbanCenters(true); renderUrbanPanel(); }
  });
}
