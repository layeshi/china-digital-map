'use strict';

const hazardSpecs={
  quake:{title:'历史地震',asset:'earthquakes.bin',template:'offline-earthquakes',first:1990,last:2025,defaultFrom:1990},
  cyclone:{title:'历史热带气旋',asset:'cyclones.bin',template:'offline-cyclones',first:1980,last:2025,defaultFrom:2016}
};
const quakeLegend=[['#c79675','4.5–5.9'],['#efb272','6.0–6.9'],['#ffde9d','7.0 及以上']];
const cycloneLegend=[['#8fa9c5','轨迹记录'],['#f1d499','已选轨迹']];
const hazardPageSize=12;
const hazardDate=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const hazardState=Object.fromEntries(Object.entries(hazardSpecs).map(([id,spec])=>[id,{
  data:null, loading:null, error:false, items:[], displayed:[], drawOrder:[], hits:[], from:spec.defaultFrom, to:spec.last,
  minimum:4.5, order:'time', page:0, focus:null, extent:null
}]));

function isHazardLayer(value=layer) { return Object.hasOwn(hazardSpecs,value); }

function quakeRows(data) {
  const indices=Object.fromEntries(data.fields.map((field,i)=>[field,i]));
  return data.events.map(row=>({
    id:row[indices.id],time:row[indices.time],year:new Date(row[indices.time]).getUTCFullYear(),
    magnitude:row[indices.mag],type:row[indices.magType],depth:row[indices.depth],
    lon:row[indices.lon],lat:row[indices.lat],x:row[indices.x],y:row[indices.y],county:row[indices.county]
  }));
}

function cycloneRows(data) {
  const indices=Object.fromEntries(data.pointFields.map((field,i)=>[field,i]));
  return data.tracks.map(track=>{
    const segments=track.segments.map(segment=>segment.map(row=>({
      time:row[indices.timeUtc],lon:row[indices.lon],lat:row[indices.lat],x:row[indices.x],y:row[indices.y],
      wind:row[indices.windKt],pressure:row[indices.pressureHpa],nature:row[indices.nature]
    })));
    const points=segments.flat();
    const winds=points.map(point=>point.wind).filter(Number.isFinite);
    const pressures=points.map(point=>point.pressure).filter(Number.isFinite);
    const bounds=[Math.min(...points.map(point=>point.x)),Math.min(...points.map(point=>point.y)),
      Math.max(...points.map(point=>point.x)),Math.max(...points.map(point=>point.y))];
    return {id:track.id,name:track.name,year:track.season,recordType:track.recordType,jmaId:track.jmaId,segments,points,bounds,
      start:points[0].time,end:points.at(-1).time,wind:winds.length?Math.max(...winds):null,
      pressure:pressures.length?Math.min(...pressures):null,path:null};
  });
}

function activateHazard(kind) {
  const state=hazardState[kind];
  if (state.loading) return;
  state.error=false;
  const spec=hazardSpecs[kind];
  state.loading=loadGzipData(spec.template,'assets/'+spec.asset+'?v=35').then(data=>{
    if (data.version!==1) throw new Error('历史记录的格式无法识别');
    state.items=kind==='quake'?quakeRows(data):cycloneRows(data);
    if (kind==='cyclone' && state.items.length) {
      state.extent=[
        Math.min(...state.items.map(item=>item.bounds[0])),Math.min(...state.items.map(item=>item.bounds[1])),
        Math.max(...state.items.map(item=>item.bounds[2])),Math.max(...state.items.map(item=>item.bounds[3]))
      ];
    }
    state.data=data;
    refreshHazards(kind);
    if (layer===kind) {
      updateLegend();
      if (panelMode==='history') renderHazardPanel();
    }
    queueDraw();
  }).catch(error=>{
    state.loading=null;
    state.error=true;
    if (layer===kind && panelMode==='history') renderHazardPanel();
    console.error(error);
  });
}

function refreshHazards(kind) {
  const state=hazardState[kind];
  if (!state.data) return;
  const isQuake=kind==='quake';
  const scope=isQuake?geography.parent:null;
  const path=scope?getRegionPath(scope):null;
  const sortValue=item=>state.order==='strength'?(isQuake?item.magnitude:item.wind??-Infinity):
    (isQuake?item.time:Date.parse(item.start));
  state.displayed=state.items.filter(item=>{
    if (item.year<state.from || item.year>state.to || (isQuake&&item.magnitude<state.minimum)) return false;
    if (!scope) return true;
    const [l,t,r,b]=scope.bounds;
    return item.x>=l && item.x<=r && item.y>=t && item.y<=b && context.isPointInPath(path,item.x,item.y,'evenodd');
  }).sort((a,b)=>sortValue(b)-sortValue(a) || String(a.id).localeCompare(String(b.id)));
  if (isQuake) state.drawOrder=[...state.displayed].sort((a,b)=>b.magnitude-a.magnitude||b.time-a.time);
  state.page=Math.max(0,Math.min(state.page,Math.ceil(state.displayed.length/hazardPageSize)-1));
  if (!state.displayed.some(item=>item.id===state.focus)) state.focus=null;
}

function hazardLegendTitle(kind) {
  const state=hazardState[kind];
  const years=state.from===state.to?String(state.from):state.from+'–'+state.to;
  return kind==='quake'?`${years} · 震级 ≥ ${state.minimum}`:`${years} · 西北太平洋筛选轨迹`;
}

function quakeColor(magnitude) {
  return magnitude>=7?quakeLegend[2][0]:magnitude>=6?quakeLegend[1][0]:quakeLegend[0][0];
}

function drawHazardHistory() {
  if (!isHazardLayer()) return;
  const state=hazardState[layer];
  state.hits=[];
  if (!state.data) return;
  const {x,y,scale,width,height}=view;
  const left=-x/scale,right=(width-x)/scale,top=-y/scale,bottom=(height-y)/scale;
  context.save();
  if (layer==='quake') {
    const focus=state.focus===null?null:state.displayed.find(item=>item.id===state.focus);
    const layerRows=focus?[focus,...state.drawOrder]:state.drawOrder;
    const buckets=new Set();
    for (const item of layerRows) {
      if (item.x<left||item.x>right||item.y<top||item.y>bottom) continue;
      const key=Math.floor((x+item.x*scale)/9)+','+Math.floor((y+item.y*scale)/9);
      if (buckets.has(key)) continue;
      buckets.add(key);
      const focus=state.focus===item.id;
      const radius=(item.magnitude>=7?5.3:item.magnitude>=6?3.8:2.5)/scale;
      context.fillStyle=quakeColor(item.magnitude);
      context.strokeStyle=focus?'#fff1bb':'#482b24';
      context.globalAlpha=focus?1:.79;
      context.lineWidth=(focus?2:1.05)/scale;
      context.beginPath();
      context.arc(item.x,item.y,radius,0,Math.PI*2);
      context.fill();
      context.stroke();
      state.hits.push({item,x:item.x,y:item.y});
    }
  } else {
    const focus=state.displayed.find(item=>item.id===state.focus);
    const drawTrack=item=>{
      const [l,t,r,b]=item.bounds;
      if (r<left||l>right||b<top||t>bottom) return;
      if (!item.path) {
        item.path=new Path2D();
        for (const part of item.segments) {
          if (!part.length) continue;
          item.path.moveTo(part[0].x,part[0].y);
          for (const point of part.slice(1)) item.path.lineTo(point.x,point.y);
        }
      }
      const selected=focus===item;
      context.strokeStyle=selected?'#f1d499':'#8fa9c5';
      context.globalAlpha=selected?1:focus?0.26:0.46;
      context.lineWidth=(selected?2.3:1.0)/scale;
      context.stroke(item.path);
      for (const point of item.points) {
        if (point.x<left||point.x>right||point.y<top||point.y>bottom) continue;
        state.hits.push({item,x:point.x,y:point.y});
        if (selected) {
          context.fillStyle='#f1d499';
          context.beginPath();
          context.arc(point.x,point.y,1.85/scale,0,Math.PI*2);
          context.fill();
        }
      }
    };
    for (const item of state.displayed) if (item!==focus) drawTrack(item);
    if (focus) drawTrack(focus);
  }
  context.restore();
}

function hitHazard(x,y) {
  if (!isHazardLayer()) return null;
  const state=hazardState[layer];
  let best=null,limit=(8/view.scale)**2;
  for (const node of state.hits) {
    const gap=(node.x-x)**2+(node.y-y)**2;
    if (gap<limit) {best=node.item;limit=gap;}
  }
  return best;
}

function quakeName(event) {
  const single=typeof event.county==='number'||typeof event.county==='string';
  return single?getRegion(event.county)?.name??'地震记录':'地震记录';
}

function cycloneName(track) {
  return track.name && track.name.toUpperCase()!=='NOT_NAMED' && track.name.toUpperCase()!=='UNNAMED' ? track.name : track.id;
}

function hazardTooltip(item) {
  return layer==='quake'
    ? `${quakeName(item)} · ${detailFormat.format(item.magnitude)} ${item.type||'目录震级'}`
    : `${cycloneName(item)} · ${item.year} 年`;
}

function viewHazardDetail(kind,item,locate=false) {
  const state=hazardState[kind];
  state.focus=item.id;
  const isQuake=kind==='quake';
  const name=isQuake?`${quakeName(item)} · ${detailFormat.format(item.magnitude)}`:cycloneName(item);
  const coords=(lon,lat)=>`${detailFormat.format(lon)}°，${detailFormat.format(lat)}°`;
  const value=(raw,unit)=>raw==null?'暂无列值':`${detailFormat.format(raw)} ${unit}`;
  let fields,source,caption;
  if (isQuake) {
    fields=[['北京时间',hazardDate.format(item.time)],['目录震级',detailFormat.format(item.magnitude)],['震级类型',item.type||'暂无列值'],
      ['深度',value(item.depth,'公里')],['震中经度、纬度',coords(item.lon,item.lat)],['目录编号',item.id]];
    if (Array.isArray(item.county)) fields.push(['匹配区划','边界处有多个候选']);
    else if (item.county) fields.push(['图册匹配区划',getRegion(item.county)?.name??'暂无名称']);
    source=`https://earthquake.usgs.gov/earthquakes/eventpage/${encodeURIComponent(item.id)}/executive`;
    caption='保留目录报告的震级类型。震中按图册轮廓筛选，区划按地图边界匹配。';
  } else {
    const jma=item.recordType==='JMA_FINALIZED_2025';
    fields=[['轨迹编号',item.id],['档案季节',String(item.year)],['图上首点（北京时间）',hazardDate.format(new Date(item.start))],
      ['图上末点（北京时间）',hazardDate.format(new Date(item.end))],['轨迹样本',`${item.points.length} 个`],
      ['JMA 最大风速',value(item.wind,'节')],['JMA 最低中心气压',value(item.pressure,'百帕')]];
    fields.push(['轨迹档案',jma?'日本气象厅正式最佳路径':'NOAA IBTrACS 主档']);
    if (jma && item.jmaId) fields.push(['JMA 编号',item.jmaId]);
    source=jma?'https://www.jma.go.jp/jma/jma-eng/jma-center/rsmc-hp-pub-eg/besttrack.html':
      'https://www.ncei.noaa.gov/products/international-best-track-archive';
    caption='风速为日本气象厅 10 分钟持续风。两项强度统计只使用图上轨迹已有的源值。';
  }
  byId('history-detail-title').textContent=name;
  byId('history-detail-content').innerHTML=`<dl class="detail-lines">${fields.map(([key,v])=>
    `<div><dt>${key}</dt><dd>${textHTML(v)}</dd></div>`).join('')}</dl>
    <p>${caption}</p><p><a href="${source}" target="_blank" rel="noopener noreferrer">${isQuake?'美国地质调查局原始事件':item.recordType==='JMA_FINALIZED_2025'?'日本气象厅正式路径档案':'NOAA IBTrACS 数据目录'}</a></p>`;
  if (locate) {
    if (isQuake) centerAt(item.x,item.y,Math.max(view.scale,view.min*3),true);
    else {
      const [l,t,r,b]=item.bounds;
      const zoom=Math.min(view.width*.74/Math.max(3,r-l),view.height*.7/Math.max(3,b-t),view.min*5);
      centerAt((l+r)/2,(t+b)/2,Math.max(view.min,zoom),true);
    }
  }
  if (!byId('history-detail').open) byId('history-detail').showModal();
  queueDraw();
}

function historyYearBars(state) {
  if (state.from===state.to) return '';
  const years=Array.from({length:state.to-state.from+1},(_,i)=>state.from+i);
  const counts=new Map(years.map(year=>[year,0]));
  for (const item of state.displayed) counts.set(item.year,counts.get(item.year)+1);
  const maximum=Math.max(1,...counts.values());
  return `<div class="history-years" role="group" aria-label="按年度的目录记录数">
    ${years.map(year=>{
      const count=counts.get(year);
      return `<button type="button" data-history-year="${year}" aria-label="${year} 年 ${count} 条记录" title="${year} 年 ${count} 条">
        <i style="--count:${count/maximum*100}%"></i></button>`;
    }).join('')}</div><div class="history-years-ends" aria-hidden="true"><span>${state.from}</span><span>${state.to}</span></div>`;
}

function renderHazardPanel() {
  if (!isHazardLayer()) return;
  const state=hazardState[layer];
  const spec=hazardSpecs[layer];
  if (!state.data) {
    panelBody.innerHTML=`<section class="rail-panel" aria-label="${spec.title}"><h2>${spec.title}</h2>
      <p role="status">${state.error?'历史记录暂无法载入。':'正在载入历史记录。'}</p>
      ${state.error?'<button type="button" class="utility-button" data-history-retry>重试</button>':''}</section>`;
    return;
  }
  const isQuake=layer==='quake';
  const offset=state.page*hazardPageSize;
  const page=state.displayed.slice(offset,offset+hazardPageSize);
  const pages=Math.max(1,Math.ceil(state.displayed.length/hazardPageSize));
  const rangeInput=(field,label)=>`<label><span>${label}</span><input type="number" min="${spec.first}" max="${spec.last}" value="${state[field]}" data-history-field="${field}"></label>`;
  panelBody.innerHTML=`<section class="rail-panel history-panel" aria-label="${spec.title}">
    <div class="explorer-heading"><div><h2>${spec.title}</h2><p>${isQuake?geography.parent?.name??'图册范围':'西北太平洋 · 近图册筛选'} · ${state.displayed.length.toLocaleString('zh-CN')} 条</p></div></div>
    <nav class="analysis-switch" aria-label="记录类型">
      ${Object.entries(hazardSpecs).map(([id,meta])=>`<button type="button" data-history-layer="${id}" aria-pressed="${layer===id}">${meta.title}</button>`).join('')}</nav>
    <div class="history-filters">${rangeInput('from','起始年')}${rangeInput('to','结束年')}
      ${isQuake?`<label><span>最低目录震级</span><select data-history-field="minimum">${[4.5,5,6,7,8].map(v=>
        `<option value="${v}"${state.minimum===v?' selected':''}>${v}</option>`).join('')}</select></label>`:''}
      <label><span>排序</span><select data-history-field="order"><option value="time">时间</option>
        <option value="strength"${state.order==='strength'?' selected':''}>${isQuake?'目录震级':'JMA 风速'}</option></select></label></div>
    <p class="dash-note">${isQuake?'按目录震中匹配图册范围，年份按 UTC 统计。缩小时合并邻近标记，列表保留匹配记录。':'档案季节内近图册筛选的轨迹。强度使用 JMA 记录，空值留空。'}</p>
    ${historyYearBars(state)}
    <ol class="rail-connections" start="${offset+1}">${page.map(item=>{
      const title=isQuake?quakeName(item):cycloneName(item);
      const sub=isQuake?hazardDate.format(item.time):`${item.year} 年`;
      const magnitude=isQuake?`${detailFormat.format(item.magnitude)} ${textHTML(item.type??'')}`:item.wind==null?'风速空值':`${item.wind} 节`;
      return `<li><button type="button" data-history-item="${textHTML(item.id)}"><span>${textHTML(title)}<small>${sub}</small></span><b>${magnitude}</b></button></li>`;
    }).join('')}</ol>
    ${page.length?'':'<p class="dash-empty">当前筛选范围没有匹配记录。</p>'}
    ${pages>1?`<div class="rank-pages"><button type="button" data-history-page="-1"${state.page===0?' disabled':''}>上一页</button>
      <span>${state.page+1} / ${pages}</span><button type="button" data-history-page="1"${state.page===pages-1?' disabled':''}>下一页</button></div>`:''}
    <details class="rail-provenance"><summary>数据口径与来源</summary>
      <p>${isQuake?'USGS 目录 1990—2025，查询条件震级 ≥ 4.5，按图册轮廓筛选。各时期的观测与目录覆盖程度不同。'
      :'NOAA IBTrACS v04r01 主档和 2025 年 JMA 正式路径补充资料。近图册筛选要求至少有一个热带或副热带轨迹点位于规定经纬度范围内，并距图册轮廓约 500 公里以内。'}</p>
      <a href="${isQuake?'https://earthquake.usgs.gov/fdsnws/event/1/':'https://www.ncei.noaa.gov/products/international-best-track-archive'}" target="_blank" rel="noopener noreferrer">原始数据目录</a></details>
  </section>`;
}

function withinHazardLayer(kind) {
  if (layer!==kind) setLayer(kind);
  showPanel('history',true);
}

function bindHazards() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#history-show-panel') && isHazardLayer()) withinHazardLayer(layer);
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='history'||!isHazardLayer()) return;
    const button=event.target.closest('button');
    if (!button) return;
    const state=hazardState[layer];
    const {historyLayer,historyItem,historyPage}=button.dataset;
    if (historyLayer && isHazardLayer(historyLayer) && historyLayer!==layer) withinHazardLayer(historyLayer);
    if (historyItem) {
      const item=state.displayed.find(item=>String(item.id)===historyItem);
      if (item) viewHazardDetail(layer,item,true);
    }
    if (historyPage) {
      state.page+=Number(historyPage);
      renderHazardPanel();
      panelBody.querySelector(`[data-history-page="${historyPage}"]:not([disabled])`)?.focus({preventScroll:true});
    }
    if (button.dataset.historyYear) {
      state.from=state.to=Number(button.dataset.historyYear);
      state.page=0;
      refreshHazards(layer);
      updateLegend();
      renderHazardPanel();
      panelBody.querySelector('[data-history-field="from"]')?.focus({preventScroll:true});
      queueDraw();
    }
    if (button.hasAttribute('data-history-retry')) activateHazard(layer);
  });
  panelBody.addEventListener('change',event=>{
    if (panelMode!=='history'||!isHazardLayer()) return;
    const key=event.target.dataset.historyField;
    if (!['from','to','minimum','order'].includes(key)) return;
    const state=hazardState[layer], spec=hazardSpecs[layer];
    if (key==='order') state.order=event.target.value==='strength'?'strength':'time';
    if (key==='minimum') state.minimum=Number(event.target.value);
    if (key==='from'||key==='to') {
      const year=event.target.valueAsNumber;
      if (Number.isFinite(year)) state[key]=Math.min(spec.last,Math.max(spec.first,Math.trunc(year)));
      if (key==='from') state.to=Math.max(state.from,state.to);
      else state.from=Math.min(state.from,state.to);
    }
    state.page=0;
    refreshHazards(layer);
    updateLegend();
    renderHazardPanel();
    panelBody.querySelector(`[data-history-field="${key}"]`)?.focus({preventScroll:true});
    queueDraw();
  });
}
