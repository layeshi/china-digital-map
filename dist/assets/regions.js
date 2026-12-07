'use strict';

const geography = {
  level:'province', parent:null, all:[], byId:new Map(), byLevel:new Map(), children:new Map(),
  cityMarkers:new Map(), visible:[], rankingLayer:'population', page:0
};
const rankPageSize = 20;
const regionBlockBatchSize = 4;
const regionBlocks = {pending:new Map(),loaded:new Set(),size:new Map(),scope:[],view:null};
const emptyRegionPath = new Path2D();

function initializeRegions(data) {
  Object.assign(atlasSources,data.economySources);
  geography.censusProfile = data.censusProfile;
  geography.coverage = data.coverage;
  regionBlocks.revision = data.blockRevision;
  geography.all = data.regions;
  geography.byId = new Map(data.regions.map(region => [String(region.id),region]));
  geography.byLevel = new Map(Object.keys(levelLabels).map(level => [level, data.regions.filter(region => region.level === level)]));
  for (const region of data.regions) {
    region.metrics ??= {};
    setEmploymentMetrics(region);
    if (region.block) regionBlocks.size.set(region.block,(regionBlocks.size.get(region.block)??0)+1);
    if (region.parent == null) continue;
    const siblings = geography.children.get(region.parent) ?? [];
    siblings.push(region);
    geography.children.set(region.parent,siblings);
  }
  for (const city of atlas.cities) {
    const province = geography.byId.get(String(city.region));
    const branch = geography.children.get(city.region) ?? [];
    const names = new Set([city.name,...['市','县','区'].map(suffix=>city.name+suffix)]);
    const corresponding = branch.find(region=>names.has(region.name))
      ?? geography.byLevel.get('county').find(region=>names.has(region.name) && namedAncestors(region)[0]===province);
    const region=corresponding ?? province;
    geography.cityMarkers.set(city.name,region);
    if (region?.profile?.industry) {
      const signature=profileSignature(region,profileIndustryRows(region.profile));
      if (signature) {
        city.button.classList.add('city-profiled');
        city.button.title=`${city.name} · ${signature.short}样本占比为全国的 ${profileRatio.format(signature.quotient)} 倍（2020 年七普长表）`;
      }
    }
  }
  byId('region-overview').title = `${data.counts.province} 个省级地区、${data.counts.city} 个地市、${data.counts.county} 个区县及同级区域`;
  refreshActiveRegions();
}

function loadRegionBlock(block) {
  if (regionBlocks.loaded.has(block)) return Promise.resolve();
  if (!regionBlocks.pending.has(block)) {
    const pending = loadWebData('region-data/'+block).then(rows => mergeRegionBlock(block,rows)).finally(()=>regionBlocks.pending.delete(block));
    regionBlocks.pending.set(block,pending);
  }
  return regionBlocks.pending.get(block);
}

function mergeRegionBlock(block,rows) {
  if (!Array.isArray(rows) || rows.length!==regionBlocks.size.get(block) ||
      new Set(rows.map(row=>row.id)).size!==rows.length ||
      rows.some(row=>getRegion(row.id)?.block!==block)) throw new Error('区划数据与索引不匹配');
  for (const row of rows) {
    const region=getRegion(row.id);
    Object.assign(region,row);
    setEmploymentMetrics(region);
  }
  regionBlocks.loaded.add(block);
}

let countyRequest;
function loadNationalCounties() {
  if (!countyRequest) {
    countyRequest = loadWebData('county-blocks').then(blocks => {
      for (const block of regionBlocks.size.keys()) {
        if (block.startsWith('county-') && !regionBlocks.loaded.has(block)) mergeRegionBlock(block,blocks[block]);
      }
    }).finally(()=>{countyRequest=null;});
  }
  return countyRequest;
}

function regionScopeReady() {
  return regionBlocks.scope.every(block=>regionBlocks.loaded.has(block));
}

function showRegionLoad(request) {
  byId('region-load').hidden = !request;
  byId('region-load-status').textContent = !request ? '' : request.error ? '区划数据载入失败。' : '正在载入当前区划数据…';
  byId('region-load-retry').hidden = !request?.error;
}

function syncRegionView() {
  if (!regionBlocks.revision) return null;
  const chosen = selected?.type==='region' || panelMode==='details' ? selectedRegion()?.block : null;
  const desired = [...new Set([...regionBlocks.scope,chosen])].filter(Boolean);
  const required = desired.filter(block=>!regionBlocks.loaded.has(block));
  const key = required.length ? desired.sort().join(',') : '';
  if (key === (regionBlocks.view?.key??'')) return regionBlocks.view;
  const request = key ? {key,error:false} : null;
  regionBlocks.view = request;
  showRegionLoad(request);
  if (request) queueMicrotask(async () => {
    // Topic changes may update scope and selection several times in one action.
    try {
      if (!geography.parent && geography.level==='county' && required.length>=regionBlocks.scope.length/2) {
        try { await loadNationalCounties(); } catch { /* Retry outstanding blocks independently below. */ }
      }
      for (let offset=0;offset<required.length;offset+=regionBlockBatchSize) {
        if (regionBlocks.view!==request) return;
        const batch = required.slice(offset,offset+regionBlockBatchSize);
        await Promise.all(batch.map(loadRegionBlock));
      }
    } catch (error) {
      request.error = true;
      console.error(error);
    }
    if (regionBlocks.view!==request) return;
    if (request.error) showRegionLoad(request);
    else syncRegionView();
    updateLegend();
    renderPanel();
    queueDraw();
  });
  return request;
}

function getRegion(id) {
  return geography.byId.get(String(id));
}
function getRegionPath(region) {
  if (!region.shape) {
    const source = region.level === 'province' ? atlas.provinces.find(p => p.id === region.id).path : region.path;
    if (!source) return emptyRegionPath;
    region.shape = new Path2D(source);
  }
  return region.shape;
}
function selectedRegion() {
  if (!selected) return null;
  return selected.type === 'city' ? geography.cityMarkers.get(atlas.cities[selected.index].name) : getRegion(selected.index);
}
function namedAncestors(region) {
  const path = [];
  let parent = getRegion(region.parent);
  while (parent) {
    path.unshift(parent);
    parent = getRegion(parent.parent);
  }
  return path;
}
function refreshActiveRegions() {
  syncExplorerFilterDraft();
  const parent = geography.parent;
  const pool = geography.byLevel.get(geography.level);
  geography.visible = parent ? pool.filter(region => region.parent === parent.id
    || getRegion(region.parent)?.parent === parent.id) : pool;
  regionBlocks.scope = [...new Set([parent?.block,...geography.visible.map(region=>region.block)].filter(Boolean))];
  geography.page = 0;
  document.querySelectorAll('[data-level]').forEach(button =>
    button.setAttribute('aria-pressed',String(button.dataset.level === geography.level)));
  const title = byId('map-title');
  title.textContent = parent?.short ?? '中国全境';
  title.classList.toggle('small-title',title.textContent.length>5);
  const trail = byId('scope-trail');
  trail.hidden = !parent;
  trail.innerHTML = parent ? `<button type="button" data-scope-home>全国</button>
    ${[...namedAncestors(parent),parent].map(item => `<span aria-hidden="true">›</span><button type="button" data-scope-id="${item.id}"${item===parent?' aria-current="location"':''}>${item.short}</button>`).join('')}` : '';
  syncRegionView();
  updateLegend();
  if (isHazardLayer()) {
    hazardState[layer].page=0;
    refreshHazards(layer);
  }
  if (panelMode==='publicServices'&&(statisticTopic()?.allLevels||statisticTopic()?.recordSources)) {
    publicServiceSelection.scopePage=0;
    renderPanel();
  }
  if (panelMode === 'ranking' || explorerActive() || panelMode==='history') renderPanel();
  clearHover();
  queueDraw();
}

function changeLevel(next) {
  geography.level = next;
  const rank = Object.keys(levelLabels);
  while (geography.parent && rank.indexOf(geography.parent.level)>=rank.indexOf(next)) {
    geography.parent = getRegion(geography.parent.parent);
  }
  refreshActiveRegions();
  if (!geography.parent) fit();
  else fitRegion(geography.parent,.8,false);
}
function resetNational() {
  if (!atlas) return;
  geography.level = 'province';
  geography.parent = null;
  selected = null;
  cityArchive.previous = null;
  cityArchive.returnView=null;
  cityArchive.returnLabel=null;
  refreshActiveRegions();
  closeSheet();
  fit();
}
function fitRegion(region,fill = .76,withDetails = true,animate = false) {
  const [left,top,right,bottom] = region.bounds;
  const usableHeight = view.height*(mobile.matches && withDetails ? (cityViewState.active ? .33 : .29) : fill);
  const zoom = Math.min(view.max,view.width*fill/Math.max(2,right-left),usableHeight/Math.max(2,bottom-top));
  const x=(left+right)/2, y=(top+bottom)/2;
  if (animate) animateMapCamera(x,y,zoom,view.width*.5,detailAnchorY(withDetails));
  else centerAt(x,y,zoom,withDetails);
}
function setRegionScope(region) {
  geography.level = region.level;
  geography.parent = getRegion(region.parent);
  refreshActiveRegions();
}
function drillRegion(region) {
  const children = geography.children.get(region.id);
  if (!children?.length) return;
  geography.level = children.some(child => child.level === 'city') ? 'city' : 'county';
  geography.parent = region;
  selected = {type:'region',index:region.id};
  closeSheet();
  refreshActiveRegions();
  showPanel('details',false);
  fitRegion(region,.76,false);
}
function selectRegion(id,locate = false,returnView=null,animate=false,returnLabel=null) {
  const region = getRegion(id);
  if (!region) return;
  if (locate) setRegionScope(region);
  selected = {type:'region',index:region.id};
  cityArchive.returnView=returnView;
  cityArchive.returnLabel=returnLabel;
  if (cityArchive.region!==region.id) {
    cityArchive.region=region.id;
    cityArchive.focus=null;
    cityArchive.open.clear();
  }
  clearHover();
  showPanel('details');
  if (locate || strategyCities.has(region.id) && layer==='terrain') fitRegion(region,.76,true,animate);
  else if (mobile.matches) centerAt(region.x,region.y,view.scale);
  queueDraw();
}

function regionHint(region) {
  const parent = getRegion(region.parent);
  return parent ? `${parent.name} · ${levelLabels[region.level]}` : levelLabels[region.level];
}
function indicatorBin(region,spec) {
  const value = region.metrics[spec.property];
  if (isRosterLayer(spec.property)) return value===1?0:1;
  const breaks = indicatorBreaks(spec,geography.level);
  if (value == null||!breaks.length) return 5;
  const index = breaks.findIndex(limit => value < limit);
  return index === -1 ? breaks.length : index;
}
function indicatorColor(region,spec) {
  const index = indicatorBin(region,spec);
  if (isRosterLayer(spec.property)) return rosterLegend[index][0];
  const colors = indicatorGroups[spec.group].colors;
  return colors[index] ?? '#626b65';
}
function intersectsView(region, viewport) {
  const [l,t,r,b] = region.bounds;
  const [x0,y0,x1,y1] = viewport;
  return r>=x0 && b>=y0 && l<=x1 && t<=y1;
}
function renderAreaLayer() {
  if (isTransportPointLayer() || !regionScopeReady()) return;
  const {width,height,scale} = view;
  const start = worldAt(0,0);
  const end = worldAt(width,height);
  const viewport = [start.x,start.y,end.x,end.y];
  const meta = indicatorSpecs[layer];
  const current = geography.visible.filter(region => intersectsView(region,viewport));

  if (geography.parent) {
    if (meta) {
      context.fillStyle = '#212d2b84';
      context.fill(countryPath,'evenodd');
    }
    context.strokeStyle = '#e2cc9eaf';
    context.lineWidth = 1.4/scale;
    context.stroke(getRegionPath(geography.parent));
  }
  if (meta) {
    context.globalAlpha = geography.level === 'province' ? .87 : .9;
    for (const region of current) {
      const inBand = matchesLegend(region,meta);
      context.fillStyle = inBand ? indicatorColor(region,meta) : '#273330';
      context.fill(getRegionPath(region),'evenodd');
      if (legendFiltered() && inBand) {
        context.lineWidth=1.12/scale;
        context.strokeStyle='#ecd898b0';
        context.stroke(getRegionPath(region));
      }
    }
    context.globalAlpha = 1;
  }
}
const provinceBorderSurface={image:null,key:null,bounds:null};

function renderRegionBoundaries() {
  const {width,height,scale,ratio,min}=view;
  const start = worldAt(0,0);
  const end = worldAt(width,height);
  const viewport = [start.x,start.y,end.x,end.y];
  const thematic = Boolean(indicatorSpecs[layer]);
  if (geography.level !== 'province' && regionScopeReady()) {
    context.strokeStyle = thematic ? '#171d1c91' : '#e4d6b06b';
    context.lineWidth = (geography.parent ? 1 : .6)/scale;
    for (const region of geography.visible) {
      if (intersectsView(region,viewport)) context.stroke(getRegionPath(region));
    }
  }
  const step=2**(Math.round(Math.log2(scale)*12)/12);
  const alpha=layer==='terrain'?.42:.24;
  const key=[width,height,ratio,step,min,alpha].join(':');
  drawMapRaster(provinceBorderSurface,key,step,start,end,(g,bounds,last)=>{
    const coverage=[bounds.x,bounds.y,last.x,last.y];
    const provinces=geography.byLevel.get('province').filter(province=>intersectsView(province,coverage));
    const zoom=step/min;
    g.lineWidth=(6+Math.min(9,zoom*2.3))/step;
    for (const province of provinces) {
      const path=getRegionPath(province);
      g.save();
      g.clip(path,'evenodd');
      g.globalAlpha=alpha;
      g.strokeStyle=bannerArt.provinceColor(province.id);
      g.stroke(path);
      g.restore();
    }
    g.strokeStyle='#19251ed4';
    g.lineWidth=(1+Math.min(.7,zoom*.19))/step;
    for (const province of provinces) g.stroke(getRegionPath(province));
  });
}

function placeMapCaption(px,py,textWidth,textHeight,occupied,offsets=[0],angle=0,inside) {
  const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
  const halfWidth=(textWidth*c+textHeight*s)/2+3;
  const halfHeight=(textWidth*s+textHeight*c)/2+3;
  for (const offset of offsets) {
    const y=py+offset;
    const box={left:px-halfWidth,right:px+halfWidth,top:y-halfHeight,bottom:y+halfHeight};
    if (box.left<2||box.right>view.width-2||box.top<2||box.bottom>view.height-2 ||
        strategyFlags.some(flag=>mapBoxesOverlap(box,flag,flag.design?3:0,flag.design?4:0)) ||
        strategyObstacles.some(obstacle=>mapBoxesOverlap(box,obstacle,3)) ||
        occupied.some(other=>mapBoxesOverlap(box,other,2))) continue;
    if (inside) {
      const point=worldAt(px,y);
      if (!context.isPointInPath(inside,point.x*view.ratio,point.y*view.ratio,'evenodd')) continue;
    }
    occupied.push(box);
    return y;
  }
  return null;
}

const provinceCaptionSteps=Array.from({length:37},(_,index)=>index-18);
const provinceCaptionOffsets=provinceCaptionSteps.flatMap(x=>provinceCaptionSteps.map(y=>[x,y]))
  .sort(([ax,ay],[bx,by])=>ax*ax+ay*ay-bx*bx-by*by);

function renderTerrainProvinceCaptions(occupied) {
  const {scale,x,y,width,height}=view;
  const fade=Math.max(0,Math.min(1,(3.2-scale/view.min)/1.35));
  if (!fade) return;
  const start=worldAt(0,0),end=worldAt(width,height);
  const viewport=[start.x,start.y,end.x,end.y];
  const provinces=geography.visible.filter(item=>intersectsView(item,viewport)).map(item=>{
    const [l,t,r,b]=item.bounds;
    const count=[...item.short].length;
    const w=(r-l)*scale,h=(b-t)*scale;
    const size=Math.min(width<600?24:36,w/(count*1.3),h*.37,Math.sqrt(w*h)*.20);
    return {item,size,w,h};
  }).sort((a,b)=>b.size-a.size);
  context.save();
  context.textAlign='center';
  context.textBaseline='middle';
  context.globalAlpha=fade*fade*(3-2*fade);
  context.strokeStyle='#29291e99';
  context.fillStyle='#fff1cead';
  for (const {item,size,w,h} of provinces) {
    const baseX=x+item.x*scale,baseY=y+item.y*scale;
    const step=Math.max(4,Math.round(size*.16));
    for (const font of [size,size*.78,size*.62]) {
      if (font<9) break;
      context.font=`600 ${font.toFixed(1)}px "Songti SC","Noto Serif CJK SC","SimSun",serif`;
      const gap=font*.10;
      const letters=[...item.short];
      const widths=letters.map(letter=>context.measureText(letter).width);
      const textWidth=widths.reduce((sum,width)=>sum+width,0)+gap*(letters.length-1);
      const path=getRegionPath(item);
      let px,at=null;
      for (const [dx,dy] of provinceCaptionOffsets) {
        if (Math.abs(dx*step)>w*.52 || Math.abs(dy*step)>h*.52) continue;
        px=baseX+dx*step;
        at=placeMapCaption(px,baseY+dy*step,textWidth,font,occupied,undefined,0,path);
        if (at!==null) break;
      }
      if (at===null) continue;
      context.lineWidth=Math.max(1.4,font*.072);
      let left=px-textWidth/2;
      for (const [i,letter] of letters.entries()) {
        const center=left+widths[i]/2;
        context.strokeText(letter,center,at);
        context.fillText(letter,center,at);
        left+=widths[i]+gap;
      }
      break;
    }
  }
  context.restore();
}

function renderRegionCaptions(occupied) {
  if (isTransportPointLayer() || !regionScopeReady()) return false;
  const {scale,x,y,width,height} = view;
  if (!indicatorSpecs[layer] && !geography.parent && geography.level==='province') {
    if (layer==='terrain') renderTerrainProvinceCaptions(occupied);
    return false;
  }
  const font = width<600 ? 10 : 12;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `600 ${font}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const bannerCities=new Set(strategyFlags.filter(flag=>flag.design&&flag.width>0).map(flag=>flag.city.region.id));
  for (const item of geography.visible) {
    if (item.level==='city' && (geography.level==='city'||layer==='terrain'||cityViewState.active) && bannerCities.has(item.id)) continue;
    const [l,t,r,b] = item.bounds;
    const px = item.x*scale+x;
    const py = item.y*scale+y;
    if (px<-20 || px>width+20 || py<0 || py>height || (r-l)*scale<25 || (b-t)*scale<13) continue;
    const words = geography.level==='province' ? item.short : item.name;
    const textWidth = context.measureText(words).width;
    if ((r-l)*scale<textWidth*.68) continue;
    const at=placeMapCaption(px,py,textWidth,font,occupied,[0,-12,12,-21,21]);
    if (at===null) continue;
    context.strokeStyle = '#202824d9';
    context.fillStyle = '#f4ebceec';
    context.lineWidth = 2.4;
    context.strokeText(words,px,at);
    context.fillText(words,px,at);
  }
  return true;
}
function findRegion(x,y) {
  if (!regionScopeReady()) return null;
  if (!geography.parent && (x<0 || y<0 || x>atlas.width || y>atlas.height)) return null;
  const inside = item => {
    const [l,t,r,b] = item.bounds;
    return x>=l && x<=r && y>=t && y<=b && context.isPointInPath(getRegionPath(item),x,y,'evenodd');
  };
  return geography.visible.find(inside) ?? (geography.level==='city'? geography.byLevel.get('province').find(inside) : null);
}

function renderThemePicker() {
  const coreThemes=`<section class="theme-group theme-core" style="--theme-color:#dfbd85"><h3>${icon('chart')}常用指标</h3>
    <div>${['population','economy','gdp2024'].map(id=>`<button type="button" data-theme="${id}" aria-pressed="${layer===id}"><strong>${indicatorSpecs[id].name}</strong><small>${id==='gdp2024'?'县域统计 · ':''}${indicatorYear(indicatorSpecs[id],geography.level)}</small></button>`).join('')}</div></section>`;
  const railTheme=`<section class="theme-group" style="--theme-color:#d5b97f"><h3>${icon('map')}交通网络</h3>
    <div><button type="button" data-theme="railFreightRoutes" aria-pressed="${layer==='airRoutes'&&airRouteState.scope==='rail-freight'}"><strong>省际贸易与货运</strong><small>国家铁路货物流向 · 2015—2024 年 · 万吨</small></button>
    <button type="button" data-theme="railLink" aria-pressed="${layer==='railLink'}"><strong>铁路直达联系</strong><small>单日计划班次</small></button>
    ${Object.entries(transportTopics).map(([key,topic])=>`<button type="button" data-theme="${topic.defaultKey}" aria-pressed="${publicServiceMode()===key}"><strong>${textHTML(topic.label)}</strong><small>${textHTML(topic.period)}</small></button>`).join('')}
    <button type="button" data-theme="airRoutes" aria-pressed="${layer==='airRoutes'&&['songshan','cross-strait-year','cross-strait'].includes(airRouteState.scope)}"><strong>航空航段实绩</strong><small>松山历年 · 两岸机场对</small></button>
    <button type="button" data-theme="ferryRoutes" aria-pressed="${layer==='airRoutes'&&airRouteState.scope.startsWith('ferry')}"><strong>小三通客运</strong><small>四条航线与两航区</small></button>
    <button type="button" data-theme="portTraffic" aria-pressed="${layer==='airRoutes'&&airRouteState.scope==='portTraffic'}"><strong>两岸直航分港吞吐</strong><small>港口货物与集装箱</small></button>
    <button type="button" data-theme="containerFlows" aria-pressed="${layer==='airRoutes'&&airRouteState.scope==='containerFlows'}"><strong>实箱统计港对</strong><small>2025 年 · iMarine 开放数据</small></button></div></section>`;
  const resourceTheme=`<section class="theme-group" style="--theme-color:#e4b276"><h3>${icon('mountain')}资源与农业</h3>
    <div><button type="button" data-theme="crop" aria-pressed="${layer==='hex'&&hexView.metric==='crop'}"><strong>作物格网</strong><small>2010、2020 年模型估计</small></button>
    <button type="button" data-theme="mining" aria-pressed="${layer==='mining'}"><strong>矿业用地</strong><small>2019 年影像标绘</small></button></div></section>`;
  const historyTheme=`<section class="theme-group" style="--theme-color:#e9b588"><h3>${icon('map')}灾害历史</h3>
    <div><button type="button" data-theme="quake" aria-pressed="${layer==='quake'}"><strong>历史地震</strong><small>1990–2025 年震中目录</small></button>
    <button type="button" data-theme="cyclone" aria-pressed="${layer==='cyclone'}"><strong>历史热带气旋</strong><small>1980–2025 年最佳路径</small></button>
    <button type="button" data-theme="disasterCases" aria-pressed="${layer==='disasterCases'}"><strong>典型灾害</strong><small>2024—2025 年应急管理部发布</small></button>
    <button type="button" data-theme="disasterArchive" aria-pressed="${layer==='disasterArchive'}"><strong>历年灾害统计</strong><small>地质灾害与地震灾害</small></button>
    </div></section>`;
  const observedThemes=`<section class="theme-group" style="--theme-color:#8dc6cf"><h3>${icon('map')}气象与水质</h3>
    <div><button type="button" data-theme="climate" aria-pressed="${layer==='climate'}"><strong>城市气象</strong><small>2024 年逐月气温和降水</small></button>
    <button type="button" data-theme="surfaceWater" aria-pressed="${layer==='surfaceWater'}"><strong>地表水质</strong><small>年度断面、流域与重点湖库</small></button></div></section>`;
  const airQualityThemes=`<section class="theme-group" style="--theme-color:#a6c9af"><h3>${icon('map')}空气质量</h3>
    <div>${Object.entries({...airQualityTopics,...monitoringTopics}).map(([key,topic])=>`<button type="button" data-theme="${topic.defaultKey}" aria-pressed="${publicServiceMode()===key}"><strong>${textHTML(topic.label)}</strong><small>${textHTML(topic.period)}</small></button>`).join('')}</div></section>`;
  const economyThemes=`<section class="theme-group theme-core" style="--theme-color:#dfbd85"><h3>${icon('coins')}城市与能源</h3>
    <div><button type="button" data-theme="cityIndustry" aria-pressed="${layer==='cityIndustry'}"><strong>城市产业</strong><small>地市的代表行业与档案</small></button>
    <button type="button" data-theme="urbanCenters" aria-pressed="${layer==='urbanCenters'}"><strong>城市聚居区</strong><small>2025 年 · 范围、人口与海拔</small></button>
    <button type="button" data-theme="urbanEvolution" aria-pressed="${layer==='urbanEvolution'}"><strong>聚居区历年边界</strong><small>1975—2030 年 · 逐时点范围</small></button>
    <button type="button" data-theme="urbanWup" aria-pressed="${layer==='urbanWup'}"><strong>聚居区长期预测</strong><small>1975—2100 年 · 世界城镇化展望</small></button>
    <button type="button" data-theme="powerPlants" aria-pressed="${layer==='powerPlants'}"><strong>历史电厂</strong><small>按能源类型和装机筛选</small></button>
    <button type="button" data-theme="pvTotal" aria-pressed="${energyLayers[layer]?.[0]==='pv'}"><strong>光伏装机</strong><small>${textHTML(energyPeriod('pv'))}</small></button>
    <button type="button" data-theme="energyTotalConsumption" aria-pressed="${energyLayers[layer]?.[0]==='monitoring'}"><strong>消纳与利用率</strong><small>${textHTML(energyPeriod('monitoring'))}国家能源局监测</small></button>
    ${Object.entries(countyEconomyTopics).filter(([,topic])=>topic.defaultKey!=='gdp2024').map(([key,topic])=>`<button type="button" data-theme="${topic.defaultKey}" aria-pressed="${publicServiceMode()===key}"><strong>${textHTML(topic.label)}</strong><small>${textHTML(topic.period)}</small></button>`).join('')}</div></section>`;
  const knowledgeThemes=`<section class="theme-group" style="--theme-color:#bec9dd"><h3>${icon('book')}科教与文化</h3>
    <div><button type="button" data-theme="knowledgeSites" aria-pressed="${layer==='knowledgeSites'}"><strong>地标名录</strong><small>高校、世界遗产与国家公园</small></button>
    <button type="button" data-theme="parkPlanning" aria-pressed="${layer==='knowledgeSites'&&knowledge.group==='park'}"><strong>国家公园</strong><small>规划面积、分区与已公布客流</small></button>
    <button type="button" data-theme="universityResearch" aria-pressed="${layer==='universityResearch'}"><strong>高校科技支出决算</strong><small>2024—2025 年 · 逐校公开决算</small></button>
    <button type="button" data-theme="rdSpending" aria-pressed="${knowledgeMode()==='science'}"><strong>高校科研</strong><small>2023 年教育部统计</small></button>
    <button type="button" data-theme="libraryCount" aria-pressed="${knowledgeMode()==='culture'}"><strong>公共文化</strong><small>2024 年图书馆与国有博物馆</small></button></div></section>`;
  const freightCityThemes=`<section class="theme-group" style="--theme-color:#8ebcb2"><h3>${icon('map')}公路货运</h3>
    <div><button type="button" data-theme="${freightCityTopics.roadFreightCity.defaultKey}" aria-pressed="${publicServiceMode()==='roadFreightCity'}"><strong>货运充电与干线</strong><small>${textHTML(freightCityTopics.roadFreightCity.period)}</small></button>
    <button type="button" data-theme="freightRoads" aria-pressed="${layer==='freightRoads'}"><strong>干线货运分配路段</strong><small>29 个省级地区 · 可下钻至区县</small></button></div></section>`;
  const commutingThemes=`<section class="theme-group" style="--theme-color:#87b8b4"><h3>${icon('map')}城市通勤</h3>
    <div><button type="button" data-theme="${commutingTopics.commuting.defaultKey}" aria-pressed="${publicServiceMode()==='commuting'}"><strong>主要城市通勤</strong><small>${textHTML(commutingTopics.commuting.period)}</small></button></div></section>`;
  const localThemes=(title,items)=>`<section class="theme-group" style="--theme-color:#9abcbf"><h3>${icon('building')}${title}</h3>
    <div>${items.map(([key,topic])=>`<button type="button" data-theme="${topic.defaultKey}" aria-pressed="${publicServiceMode()===key}"><strong>${textHTML(topic.heading)}</strong><small>${textHTML(topic.period)}</small></button>`).join('')}</div></section>`;
  const localTopics=Object.entries(localServiceTopics);
  const taiwanThemes=localThemes('台湾县市统计',localTopics.filter(([,topic])=>topic.scope===710000));
  const localServiceThemes=localThemes('市县医疗与通信',localTopics.filter(([,topic])=>topic.scope!==710000));
  const publicServiceThemes=`<section class="theme-group" style="--theme-color:#9fbfd1"><h3>${icon('building')}医疗与公共服务</h3>
    <div>${Object.entries(publicServiceTopics).map(([key,topic])=>`<button type="button" data-theme="${topic.defaultKey}" aria-pressed="${publicServiceMode()===key}"><strong>${textHTML(topic.label)}</strong><small>${textHTML(topic.period)}</small></button>`).join('')}</div></section>`;
  const host=byId('theme-options');
  host.innerHTML = coreThemes + economyThemes + taiwanThemes + resourceTheme + historyTheme + observedThemes + railTheme + publicServiceThemes + knowledgeThemes + airQualityThemes + commutingThemes + freightCityThemes + Object.entries(indicatorGroups).filter(([key])=>!['airQuality','countyEconomy','commuting','freightRoad','localServices','taiwanStatistics'].includes(key)).map(([key,group]) => {
    const items = Object.entries(indicatorSpecs).filter(([id,spec]) => spec.group===key && !['population','economy','gdp2024','pvTotal','energyTotalConsumption','rdSpending','libraryCount'].includes(id) && !Object.values(statisticTopics).some(topic=>topic.defaultKey===id));
    if (!items.length) return '';
    return `<section class="theme-group" style="--theme-color:${group.colors[4]}"><h3>${icon(group.icon)}${group.name}</h3>
      <div>${items.map(([id,spec]) => `<button type="button" data-theme="${id}" aria-pressed="${layer===id}"><strong>${spec.name}</strong><small>${indicatorYear(spec,geography.level)}</small></button>`).join('')}</div></section>`;
  }).join('') + `<details class="theme-local-drawer"><summary>分省与地方专项统计 <small>· ${localTopics.filter(([,topic])=>topic.scope!==710000).length} 项</small></summary>${localServiceThemes}</details>`;
  const customPalettes={
    crop:cropColors, powerPlants:Object.values(powerFuels).map(([,color])=>color),
    surfaceWater:waterColors, freightRoads:freightRoadColors, climate:climateMode().colors,
    cityIndustry:Object.values(cityIndustryGroups).map(({color})=>color),
    knowledgeSites:Object.keys(knowledgePlaceGroups).map(key=>civilLayers[key].color),
    parkPlanning:[civilLayers.park.color], universityResearch:[universityResearchColor,'#71837e'],
    railFreightRoutes:['#8cd7e1','#f1d694'], ferryRoutes:['#8cd7e1','#f1d694'],
    portTraffic:['#79c7d2','#f1d694'], containerFlows:['#8cd7e1','#f1d694']
  };
  for (const button of host.querySelectorAll('[data-theme]')) {
    const key=button.dataset.theme;
    const spec=indicatorSpecs[key];
    const colors=spec
      ? (isRosterLayer(key)?rosterLegend.map(([color])=>color):indicatorGroups[spec.group].colors)
      : customPalettes[key]??layers[key].items.map(([color])=>color);
    const palette=colors.length===1?[colors[0],colors[0]]:colors;
    button.style.setProperty('--theme-ramp',`linear-gradient(90deg,${palette.join(',')})`);
    const ramp=document.createElement('i');
    ramp.className='theme-ramp';
    ramp.setAttribute('aria-hidden','true');
    button.append(ramp);
  }
}

let localDrawerWasOpen=false;
function filterThemePicker() {
  const query=byId('theme-search').value.trim().toLowerCase();
  const host=byId('theme-options');
  const drawer=host.querySelector('.theme-local-drawer');
  let count=0;
  for (const group of host.querySelectorAll('.theme-group')) {
    let visible=0;
    const name=group.querySelector('h3').textContent;
    for (const button of group.querySelectorAll('[data-theme]')) {
      const key=button.dataset.theme;
      const searchable=[name,button.textContent,key,indicatorSpecs[key]?.name].join(' ').toLowerCase();
      button.hidden=!searchable.includes(query);
      if (!button.hidden) visible++;
    }
    group.hidden=!visible;
    count+=visible;
  }
  drawer.hidden=drawer.querySelector('.theme-group').hidden;
  drawer.open=query?!drawer.hidden:localDrawerWasOpen;
  byId('theme-search-status').textContent=query?(count?`${count} 项`:'没有匹配专题'):'';
}

const recentLenses=[];
let recentLensRenderKey;
const themeAliasNames={crop:'作物格网',parkPlanning:'国家公园',railFreightRoutes:'省际贸易与货运',ferryRoutes:'小三通客运',portTraffic:'两岸直航分港吞吐',containerFlows:'实箱统计港对'};
function activeThemeKey() {
  if (layer==='hex'&&hexView.metric==='crop') return 'crop';
  if (layer==='airRoutes') {
    const scope=airRouteState.scope;
    if (scope.startsWith('ferry')) return 'ferryRoutes';
    return ({'rail-freight':'railFreightRoutes',portTraffic:'portTraffic',containerFlows:'containerFlows'})[scope]??'airRoutes';
  }
  if (layer==='knowledgeSites'&&knowledge.group==='park') return 'parkPlanning';
  return layer;
}

function updateRecentLenses(key=activeThemeKey(),label) {
  if (!coreMapLayers.includes(key)) {
    const existing=recentLenses.findIndex(item=>item.key===key);
    const name=label??recentLenses[existing]?.label??indicatorSpecs[key]?.name??layers[key]?.title??themeAliasNames[key];
    if (name) {
      if (existing!==-1) recentLenses.splice(existing,1);
      recentLenses.unshift({key,label:name});
      recentLenses.length=Math.min(recentLenses.length,2);
    }
  }
  const active=activeThemeKey();
  const renderKey=JSON.stringify([active,recentLenses]);
  if (renderKey===recentLensRenderKey) return;
  recentLensRenderKey=renderKey;
  const host=byId('recent-lenses');
  const focused=host.contains(document.activeElement)?document.activeElement.dataset.recentTheme:null;
  host.hidden=!recentLenses.length;
  host.innerHTML=recentLenses.map(item=>`<button class="layer recent-lens" type="button" data-recent-theme="${item.key}" title="${textHTML(item.label)}" aria-pressed="${item.key===active}"><span>${textHTML(item.label)}</span></button>`).join('');
  if (focused) host.querySelector(`[data-recent-theme="${focused}"]`)?.focus({preventScroll:true});
}

function renderRanking() {
  prepareMetricPicker();
  const key = geography.rankingLayer;
  const meta = indicatorSpecs[key];
  const candidates = geography.visible;
  const valid=candidates.filter(region=>Number.isFinite(region.metrics[meta.property]));
  const basis=rankBasis(key);
  const list = (basis.fixed?basis.common:valid).filter(region => key!==layer || matchesLegend(region,meta))
    .sort((a,b) => b.metrics[meta.property]-a.metrics[meta.property]);
  const last = Math.max(0,Math.ceil(list.length/rankPageSize)-1);
  geography.page = Math.min(geography.page,last);
  const offset = geography.page*rankPageSize;
  const page = list.slice(offset,offset+rankPageSize);
  const ranks = competitionRanks(list,meta.property);
  const maximum = Math.max(0,list[0]?.metrics[meta.property] ?? 0);
  const minimum = Math.min(0,list.at(-1)?.metrics[meta.property] ?? 0);
  const span = maximum-minimum || 1;
  panelBody.innerHTML = `${nationalReport(key)}<label class="ranking-control"><span>排行指标</span><select id="rank-metric">
    ${explorerOptions(key,null,false,true)}</select></label>${pickerControls()} ${rankActions(basis,key)}
    <p class="ranking-note">${geography.parent?.name || '全国'} · ${levelLabels[geography.level]} · ${indicatorYear(meta,geography.level)}<br>有数据 ${valid.length} / ${candidates.length} 个 · 在${list.length} 个${basis.fixed?"各年均有值的":"符合条件的"}地区中排名${key===layer&&legendFiltered()?` · 筛中 ${list.length} 个`:''}</p>
    ${page.length ? `<ol class="rank-list" start="${offset+1}">${page.map(entry => {
      const value = entry.metrics[meta.property];
      return `<li><button type="button" data-region="${entry.id}"><span class="rank-index">${ranks.get(value)}</span><span>${entry.short}</span>
        <span class="rank-value">${indicatorValue(value,meta,true)}</span>
        <span class="rank-bar" style="--value:${(value-minimum)/span*78}%"></span></button>${studyButton("加入对比",'data-study-add="'+entry.id+'"')}</li>`;
    }).join('')}</ol>` : '<p class="no-stat">当前范围没有这一指标的数据，可切换图层继续探索。</p>'}
    ${last ? `<div class="rank-pages"><button type="button" data-page="-1"${geography.page===0?' disabled':''}>上一页</button>
      <span>${geography.page+1} / ${last+1}</span><button type="button" data-page="1"${geography.page===last?' disabled':''}>下一页</button></div>` : ''}`;
}

function highlightMetric(meta,region) {
  const year = indicatorYear(meta,region.level);
  const group = indicatorGroups[meta.group];
  const value = region.metrics[meta.property];
  return `<div class="metric"><span class="metric-name">${icon(group.icon)}${meta.name}</span>
    <strong>${indicatorValue(value,meta,true)}</strong><small>${year}</small>
    <button type="button" class="metric-source-link" data-metric-source="${meta.property==='pop'?'population':meta.property==='gdp'?'economy':meta.property}" data-metric-level="${region.level}" data-metric-region="${region.id}">口径</button></div>`;
}
function renderRegionProfile() {
  const marker = selected.type === 'city' ? atlas.cities[selected.index] : strategyCities.get(selectedRegion()?.id)?.original;
  const region = selectedRegion();
  const title = region.name;
  const location = namedAncestors(region);
  const children = geography.children.get(region.id) ?? [];
  const level = marker ? marker.kind : levelLabels[region.level];
  const lineItems = [
    ...location.length ? [['所属地区',location.map(item => item.name).join(' · ')]] : [],
    ...marker ? [['城市坐标',`北纬 ${marker.lat.toFixed(2)}°，东经 ${marker.lon.toFixed(2)}°`]] : [],
    ...typeof region.id === 'number' ? [['区划代码',region.id]] : []
  ];
  const taiwan=region.id===710000||region.parent===710000;
  const population=taiwan?'taiwanRegisteredPopulation2025':'population';
  const preferred=taiwan?(region.level==='province'?'taiwanRegisteredDensity2025':'taiwanResidentPopulation2026'):
    (region.metrics.gdp==null&&region.level==='county'?'density':'economy');
  const featured=layer in indicatorSpecs&&layer!=='population'&&layer!==population?layer:preferred;
  const excluded = new Set(['population',population,featured]);
  const childLinks = region === geography.parent && children.length ?
    `<details class="child-regions"><summary>下级区划（${children.length}）</summary><div class="places-list">${children.map(child =>
      `<button type="button" data-region="${child.id}">${child.name}</button>`).join('')}</div></details>` : '';
  panelBody.innerHTML = `${location.length ? `<nav class="place-trail" aria-label="上级区划">${location.map(p => `<button type="button" data-region="${p.id}">${p.short}</button>`).join('<span aria-hidden="true">›</span>')}</nav>` : ''}
    ${cityArchive.returnView?`<button type="button" class="utility-button" data-back-to-indicator>‹ ${cityArchive.returnLabel || '返回上一视图'}</button>`:''}
    <div class="place-hero"><span class="kind">${level}</span><h2 class="${title.length>5?'long-name':''}">${title}</h2>
     <svg class="hero-icon" aria-hidden="true"><use href="#i-${region.id===110000?'building':'map'}"/></svg></div>
    ${studyButton("加入地区对照表",'data-study-add="'+region.id+'"')}
    ${cityViewLaunch(region)}
    ${cityArchiveStatistics(region)}
    ${citySignatureMarkup(region)}
    ${marker ? `<p class="place-intro">${marker.note}</p>` : ''}
    ${region.specialties?.length ? `<section aria-label="地方特产">
      <h3 class="details-title">地方特产</h3>
      <div class="places-list">${region.specialties.map(name => `<span>${textHTML(name)}</span>`).join('')}</div>
    </section>` : ''}
    ${children.length && region!==geography.parent ? `<button type="button" class="drill-button" data-drill="${region.id}">${icon('map')}查看下级区划<span>${children.length} 个</span></button>` : childLinks}
    <h3 class="details-title stats-title">${marker && marker.name+'市'!==region.name ? region.name+' · ' : ''}${levelLabels[region.level]}数据</h3>
    <div class="metrics">${highlightMetric(indicatorSpecs[population],region)}${highlightMetric(indicatorSpecs[featured],region)}</div>
    ${lineItems.length ? `<dl class="detail-lines">${lineItems.map(([name,value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
    ${marker ? `<div class="places-list">${marker.tags.map(tag => `<span>${tag}</span>`).join('')}</div>` : ''}
    ${cityArchiveMarkup(region)}
    ${regionProfileMarkup(region)}
    ${cropRegionProfileMarkup(region)}
    <div class="profile-groups">${Object.entries(indicatorGroups).map(([group,g]) => {
      const showMissing = g.showMissingInProfile && (g.levels ?? [g.level]).includes(region.level);
      const groupItems = Object.entries(indicatorSpecs).filter(([key,s]) => s.group===group && !excluded.has(key)
        && (region.metrics[s.property]!=null || key==='economy' || layer===key || showMissing));
      if (!groupItems.length) return '';
      return `<details${group==='population'?' open':''}><summary>${g.name}</summary><dl class="detail-lines">${groupItems.map(([key,meta]) =>
        `<div><dt><button type="button" data-show-metric="${key}">${meta.name}</button><small>${indicatorYear(meta,region.level)}</small></dt>
          <dd>${indicatorValue(region.metrics[meta.property],meta)}${showMissing ? ` <button type="button" class="metric-source-link" data-metric-source="${key}" data-metric-level="${region.level}" data-metric-region="${region.id}">口径</button>` : ''}</dd></div>`).join('')}</dl></details>`;
    }).join('')}</div>`;
  if (strategyCities.has(region.id)) requestCityArchive();
  if (geography.restoreCropRegion===region.id) {
    geography.restoreCropRegion = undefined;
    byId('crop-region-profile').open = true;
  }
}

function activateTheme(key,label) {
  markAdvisorMapOverride();
  if (key==='railLink') withinRailLayer();
  else if (key==='airRoutes') withinAirRoutes(['songshan','cross-strait-year','cross-strait'].includes(airRouteState.scope)?airRouteState.scope:'songshan');
  else if (key==='railFreightRoutes') withinAirRoutes('rail-freight');
  else if (key==='ferryRoutes') withinAirRoutes('ferry');
  else if (key==='portTraffic') withinAirRoutes('portTraffic');
  else if (key==='containerFlows') withinAirRoutes('containerFlows');
  else if (key==='crop') withinCropMap();
  else if (key==='cityIndustry') withinIndustryCities();
  else if (key==='urbanCenters') withinUrbanCenters();
  else if (key==='urbanEvolution') withinUrbanCenters('urbanEvolution');
  else if (key==='urbanWup') withinUrbanCenters('urbanWup');
  else if (isPublicServiceLayer(key)) withinPublicServiceLayer(key);
  else if (key==='parkPlanning') withinParkPlanning();
  else if (isKnowledgeLayer(key)) withinKnowledgeLayer(key);
  else if (isEnergyLayer(key)) withinEnergyLayer(key);
  else if (key==='climate') withinClimateLayer();
  else if (key==='surfaceWater') withinSurfaceWater();
  else if (key==='freightRoads') withinFreightRoads();
  else if (isImpactLayer(key)) withinImpactLayer(key);
  else if (isHazardLayer(key)) withinHazardLayer(key);
  else {
    const group = registeredGroups[indicatorSpecs[key]?.group];
    if (group?.level && !(group.levels ?? [group.level]).includes(geography.level)) changeLevel(group.level);
    setLayer(key);
  }
  updateRecentLenses(key,label);
}

function bindRegionFeatures() {
  byId('region-load-retry').addEventListener('click',() => {
    regionBlocks.view = null;
    showRegionLoad(null);
    renderPanel();
  });
  byId('themes').addEventListener('click',()=>{
    if (!atlas) return;
    localDrawerWasOpen=false;
    byId('theme-search').value='';
    renderThemePicker();
    filterThemePicker();
    byId('theme-picker').showModal();
    if (!touchHelp.matches) byId('theme-search').focus({preventScroll:true});
  });
  byId('theme-search').addEventListener('input',filterThemePicker);
  byId('theme-options').addEventListener('click',event=>{
    if (event.target.closest('.theme-local-drawer > summary') && !byId('theme-search').value.trim()) {
      localDrawerWasOpen=!event.target.closest('details').open;
    }
    const button=event.target.closest('[data-theme]');
    if (!button) return;
    byId('theme-picker').close();
    activateTheme(button.dataset.theme,button.querySelector('strong').textContent);
  });
  byId('recent-lenses').addEventListener('click',event=>{
    const button=event.target.closest('[data-recent-theme]');
    if (button) activateTheme(button.dataset.recentTheme,button.textContent);
  });
  document.querySelectorAll('[data-level]').forEach(button =>
    button.addEventListener('click',() => { if (atlas) changeLevel(button.dataset.level); }));
  byId('scope-trail').addEventListener('click',event => {
    if (event.target.closest('[data-scope-home]')) resetNational();
    const button = event.target.closest('[data-scope-id]');
    if (button) drillRegion(getRegion(button.dataset.scopeId));
  });
  panelBody.addEventListener('change',event => {
    if (event.target.matches('[data-all-metrics]')) {
      syncExplorerFilterDraft();
      showAllMetrics=event.target.checked;
      renderPanel();
      panelBody.querySelector('[data-all-metrics]')?.focus({preventScroll:true});
    }
    if (event.target.id === 'rank-metric') {
      setLayer(event.target.value);
      byId('rank-metric')?.focus({preventScroll:true});
    }
  });
  panelBody.addEventListener('click',event => {
    const button = event.target.closest('button');
    if (!button || !atlas) return;
    const {region,drill,page,showMetric} = button.dataset;
    if (region) {
      const returnLabel=panelMode==='ranking'?'返回地区排行':dashboardActive()?'返回顾问内阁':null;
      cityArchive.previous=button.closest('.profile-peers')?selectedRegion()?.id??null:null;
      selectRegion(region,true,returnLabel?sharedViewURL():null,false,returnLabel);
    }
    if (drill) drillRegion(getRegion(drill));
    if (page) { geography.page += Number(page); renderPanel(); }
    if (showMetric) setLayer(showMetric);
    if (button.hasAttribute('data-back-to-indicator') && cityArchive.returnView) {
      const url=cityArchive.returnView;
      cityArchive.returnView=null;
      history.pushState(null,'',url);
      restoreSharedView();
    }
  });
}
