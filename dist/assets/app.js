'use strict';

const byId = id => document.getElementById(id);
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const map = byId('map');
const canvas = byId('terrain');
const context = canvas.getContext('2d');
const labelLayer = byId('map-labels');
const miniCanvas = byId('mini-canvas');
const panelBody = byId('panel-body');
const search = byId('search');
const results = byId('results');
const sidebar = byId('sidebar');
const mobile = matchMedia('(max-width: 850px)');
const touchHelp = matchMedia('(pointer: coarse)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const view = {width: 0, height: 0, ratio: 1, scale: 1, min: 1, max: 5, x: 0, y: 0};
const countryView = {left: 44, right: 922, top: 25, bottom: 751};

const layers = {
  terrain: {title:'六角地形图', legend:'地形示意', items:[
    ['#a5b763','平原'], ['#597f49','丘陵'], ['#c4ab75','干旱盆地'], ['#a9a089','山地高原'], ['#d6d7c8','高山']]},
  hex: {title:'六角格地形',legend:'平均海拔',items:hexPalette},
  railLink: {title:'铁路直达联系',legend:'计划班次',items:railLegend},
  airRoutes: {title:'航空航段实绩',legend:'公开机场对统计',items:[['#8cd7e1','公开航段'],['#f1d694','原表列报机场']]},
  universityResearch: {title:'高校科技支出决算',legend:'高校部门决算',items:[]},
  knowledgeSites: {title:'科教文化地标',legend:'名录代表点',items:[]},
  cityIndustry: {title:'城市产业',legend:'2020 年七普长表 · 特色行业分组',items:[]},
  urbanCenters: {title:'城市聚居区',legend:'2025 年 · GHS-UCDB',items:urbanLegend},
  urbanEvolution: {title:'聚居区历年边界',legend:'逐时点聚居区模型',items:urbanLegend},
  urbanWup: {title:'聚居区长期预测',legend:'世界城镇化展望 2025',items:urbanLegend},
  powerPlants: {title:'历史电厂名录',legend:'世界资源研究所 · 2021 年发布',items:[]},
  climate: {title:'城市气象',legend:'2024 年 · 主要城市',items:[]},
  disasterArchive: {title:'历年灾害统计',legend:'2024 年 · 最新地区范围',items:[['#a4c984','该指标有已公布地区数值']]},
  disasterCases: {title:'典型灾害',items:impactLegend},
  mining: {title:'矿业用地',legend:'2019 年影像标绘',items:miningLegend},
  quake: {title:'历史地震',legend:'目录震级',items:quakeLegend},
  cyclone: {title:'历史热带气旋',legend:'轨迹记录',items:cycloneLegend},
  freightRoads: {title:'干线货运分配路段',legend:'干线路网分配模型',items:[]},
  surfaceWater: {title:'地表水质',legend:'生态环境部年度监测',items:[]},
  waters: {title:'主要河流与湖泊', legend:'水系图例', items:[['#7bccdd','主要河流'], ['#4e8790','其他收录河流'], ['#54b5be','湖泊']]}
};

let atlas;
let relief;
let countryPath;
let outsideCountry;
let foreignRelief;
let oceanBrush;
let edgeFogBrush;
const terrainSurface={image:null,key:null,bounds:null};
let gridPath;
let majorRivers;
let minorRivers;
let lakes;
let selected;
const regionSelectionArt={id:null,start:0,frame:0};
let hovered;
let layer = 'terrain';
let legendBand = null;
let panelMode = 'details';
let citiesOn = true;
let strategyObjectsHidden = false;
let cameraFrame = 0;
let pendingFrame = 0;
let searchMatches = [];
let searchIndex = 0;
let centerOnResize = null;

function setup(data, image, adminData) {
  atlas = data;
  relief = image;
  countryPath = new Path2D(data.country);
  outsideCountry = new Path2D();
  outsideCountry.rect(0,0,data.width,1100);
  outsideCountry.addPath(countryPath);
  foreignRelief = tintForeignRelief(image,data);
  gridPath = new Path2D(data.graticule.join(' '));
  majorRivers = new Path2D(data.rivers.filter(r => r.major).map(r => r.p).join(' '));
  minorRivers = new Path2D(data.rivers.filter(r => !r.major).map(r => r.p).join(' '));
  lakes = new Path2D(data.lakes.join(' '));
  data.cities.forEach((city,index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `city${city.rank > 1 ? ' secondary' : ''}`;
    button.setAttribute('aria-label',city.name);
    button.addEventListener('click', () => selectAtlasCity(index));
    labelLayer.append(button);
    city.button = button;
  });

  selected = null;
  initializeRegions(adminData);
  initializeCityIndustries();
  initializeStrategyMap();
  initializeNationalIndicators();
  bindRegionFeatures();
  bindExplorer();
  bindDashboard();
  bindAdvisors();
  bindAlmanac();
  bindRail();
  bindResources();
  bindUrbanCenters();
  bindSurfaceWater();
  bindWaterStations();
  bindPoyangStudy();
  bindFloodStudy();
  bindGloriaStudy();
  bindFreightRoads();
  bindCatalog();
  bindHazards();
  bindImpact();
  bindClimate();
  bindIndustryCities();
  bindEnergy();
  bindKnowledge();
  bindUniversityResearch();
  bindPublicServices();
  bindAirRoutes();
  bindAtlasTools();
  bindStudy();
  bindCityArchive();
  bindCityView();
  bindMapFilters();
  bindCivil();
  setLayer('terrain');
  renderPanel();
  resize();
  drawSouth();
  restoreSharedView();
  initializeViewHistory();
  new ResizeObserver(resize).observe(map);
  new ResizeObserver(queueDraw).observe(byId('minimap'));
  new ResizeObserver(updateNavigatorInset).observe(map.querySelector('.map-bottom'));
  mobile.addEventListener('change', () => { closeSheet(); queueDraw(); });
  byId('load-status').hidden = true;

}

function resize() {
  const width = map.clientWidth;
  const height = map.clientHeight;
  if (!width || !height || (width === view.width && height === view.height)) return;
  cancelMapCamera();

  const last = view.width && centerOnResize ? worldAt(view.width/2,view.height/2) : null;
  const lastScale = view.scale;
  view.width = width;
  view.height = height;
  view.ratio = Math.min(devicePixelRatio || 1,2);
  canvas.width = Math.round(width*view.ratio);
  canvas.height = Math.round(height*view.ratio);

  const narrow = width <= 600;
  const horizontal = width - (narrow ? 28 : 75);
  const vertical = height - (narrow ? 185 : 76);
  view.min = Math.min(horizontal/(countryView.right-countryView.left), Math.max(140,vertical)/(countryView.bottom-countryView.top));
  view.max = 42;
  if (last) {
    view.scale = Math.min(view.max,Math.max(view.min,lastScale));
    view.x = width/2-last.x*view.scale;
    view.y = height/2-last.y*view.scale;
    constrain();
    queueDraw();
  } else {
    fit();
  }
}

function queueDraw() {
  if (!atlas || pendingFrame) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = 0;
    if (view.width && view.height) {
      draw();
      scheduleViewHistory();
    }
  });
}

function worldAt(x,y) {
  return {x:(x-view.x)/view.scale,y:(y-view.y)/view.scale};
}

function fit() {
  if (!atlas || !view.width) return;
  clearTimeout(mapClickTimer);
  cancelMapCamera();
  strategyCityHover = null;
  centerOnResize = null;
  view.scale = view.min;
  view.x = view.width/2 -(countryView.left+countryView.right)/2 * view.scale;
  const anchor = view.width <= 600 ? Math.max(107, view.height*.43) : (view.height-25)/2;
  view.y = anchor -(countryView.top+countryView.bottom)/2 * view.scale;
  clearHover();
  queueDraw();
}
function constrain() {
  const center = worldAt(view.width/2,view.height/2);
  const extent=layer==='cyclone'?hazardState.cyclone.extent:null;
  const x = Math.min(Math.max(1000,extent?.[2]??1000),Math.max(Math.min(34,extent?.[0]??34),center.x));
  const y = Math.min(Math.max(geography.parent?1050:800,extent?.[3]??800),Math.max(Math.min(7,extent?.[1]??7),center.y));
  view.x = view.width/2-x*view.scale;
  view.y = view.height/2-y*view.scale;
}
function detailAnchorY(withDetails) {
  const docked=mobile.matches && withDetails && sidebar.classList.contains('is-open');
  return view.height*(docked ? (cityViewState.active ? .26 : .225) : .47);
}
function centerAt(x,y,scale,withDetails = true,anchor) {
  cancelMapCamera();
  strategyCityHover = null;
  view.scale = Math.max(view.min,Math.min(view.max,scale));
  view.x = (anchor?.x??view.width*.5)-x*view.scale;
  view.y = (anchor?.y??detailAnchorY(withDetails))-y*view.scale;
  centerOnResize = true;
  clearHover();
  queueDraw();
}
function zoom(factor,x = view.width/2,y = view.height/2) {
  if (!atlas) return;
  cancelMapCamera();
  strategyCityHover = null;
  const point = worldAt(x,y);
  view.scale = Math.max(view.min,Math.min(view.max,view.scale*factor));
  view.x = x-point.x*view.scale;
  view.y = y-point.y*view.scale;
  constrain();
  centerOnResize = true;
  clearHover();
  queueDraw();
}

function cancelMapCamera() {
  cancelAnimationFrame(cameraFrame);
  cameraFrame=0;
}

function animateMapCamera(worldX,worldY,scale,anchorX,anchorY,limit=false) {
  cancelMapCamera();
  stopKeyboardPan();
  clearHover();
  strategyCityHover=null;
  centerOnResize=true;
  scale=Math.max(view.min,Math.min(view.max,scale));
  const from={scale:view.scale,x:view.x+worldX*view.scale,y:view.y+worldY*view.scale};
  const step=t=>{
    view.scale=from.scale*(scale/from.scale)**t;
    view.x=from.x+(anchorX-from.x)*t-worldX*view.scale;
    view.y=from.y+(anchorY-from.y)*t-worldY*view.scale;
    if (limit) constrain();
    queueDraw();
  };
  if (reduceMotion.matches) {
    step(1);
    return;
  }
  const start=performance.now();
  const frame=now=>{
    const progress=Math.min(1,(now-start)/290);
    step(1-(1-progress)**3);
    cameraFrame=progress<1?requestAnimationFrame(frame):0;
  };
  cameraFrame=requestAnimationFrame(frame);
}

function tintForeignRelief(image,data) {
  const surface=document.createElement('canvas');
  surface.width=data.width;
  surface.height=data.height;
  const g=surface.getContext('2d',{willReadFrequently:true});
  g.drawImage(image,0,0,surface.width,surface.height);
  const frame=g.getImageData(0,0,surface.width,surface.height);
  const pixels=frame.data;
  for (let i=0;i<pixels.length;i+=4) {
    const red=pixels[i],green=pixels[i+1],blue=pixels[i+2];
    const x=(i/4)%surface.width,y=Math.floor(i/4/surface.width);
    const fade=Math.min(1,x/95,(surface.width-1-x)/95,y/30,(surface.height-1-y)/30);
    const opacity=Math.max(0,Math.min(1,(green-blue+2)/10))*fade;
    const light=red*.34+green*.23+blue*.10;
    pixels[i]=25+light*.50;
    pixels[i+1]=39+light*.49;
    pixels[i+2]=48+light*.32;
    pixels[i+3]=Math.round(opacity*238);
  }
  g.putImageData(frame,0,0);
  return surface;
}

function drawOcean(width,height) {
  if (!oceanBrush || oceanBrush.width!==width || oceanBrush.height!==height) {
    const fill=context.createRadialGradient(width*.66,height*.40,0,width*.53,height*.5,Math.hypot(width,height)*.62);
    fill.addColorStop(0,'#24597a');
    fill.addColorStop(.56,'#133753');
    fill.addColorStop(1,'#0d223c');
    oceanBrush={width,height,fill};
  }
  context.fillStyle=oceanBrush.fill;
  context.fillRect(0,0,width,height);
}

function drawCoastalWash(g,scale) {
  g.save();
  g.clip(outsideCountry,'evenodd');
  g.lineJoin='round';
  const zoom=scale/view.min;
  const spread=view.width<600?.53:zoom<1.8?.72:1;
  for (const [width,color] of [[23,'#3694ae19'],[15,'#53b2ba28'],[8,'#69c7c245'],[3.7,'#a0dac26b'],[1.45,'#dfefe7a8']]) {
    g.lineWidth=width*spread/scale;
    g.strokeStyle=color;
    g.stroke(countryPath);
  }
  g.drawImage(foreignRelief,0,0);
  g.restore();
}

function drawEdgeFog(width,height) {
  if (!edgeFogBrush || edgeFogBrush.width!==width || edgeFogBrush.height!==height) {
    const band=Math.min(104,Math.min(width,height)*.17);
    const edges=[
      [0,0,band,0,0,0,band,height],
      [width,0,width-band,0,width-band,0,band,height],
      [0,0,0,band,0,0,width,band],
      [0,height,0,height-band,0,height-band,width,band],
    ].map(([x0,y0,x1,y1,...rect])=>{
      const fill=context.createLinearGradient(x0,y0,x1,y1);
      fill.addColorStop(0,'#839cae42');
      fill.addColorStop(.32,'#718f9e20');
      fill.addColorStop(1,'#789ba600');
      return {fill,rect};
    });
    edgeFogBrush={width,height,edges};
  }
  context.save();
  for (const {fill,rect} of edgeFogBrush.edges) {
    context.fillStyle=fill;
    context.fillRect(...rect);
  }
  context.restore();
}

function drawGraticule(g,scale) {
  g.lineWidth=.64/scale;
  g.setLineDash([1.4/scale,3.6/scale]);
  g.strokeStyle='#9ac8d143';
  g.stroke(gridPath);
  g.setLineDash([]);
}

function drawMapWater(g,scale,strategy) {
  const waterBase=layer==='waters'||layer==='surfaceWater';
  if (waterBase) {
    g.fillStyle='#142b33a8';
    g.fill(countryPath,'evenodd');
    g.fillStyle='#4fb5bd';
    g.fill(lakes,'evenodd');
  }
  g.save();
  g.clip(countryPath,'evenodd');
  g.lineJoin=g.lineCap='round';
  const midZoom=scale/view.min>=2.2;
  if (strategy) {
    g.fillStyle='#4e9fb9';
    g.strokeStyle='#dbecd399';
    g.lineWidth=(midZoom?1.45:.65)/scale;
    g.stroke(lakes);
    g.fill(lakes,'evenodd');
    g.strokeStyle='#294c53a9';
    g.lineWidth=(midZoom?2.8:1.8)/scale;
    g.stroke(majorRivers);
  }
  g.strokeStyle=waterBase?'#64a7b6ca':strategy?'#71bbd19c':'#488a9e84';
  g.lineWidth=(waterBase?1.05:.65)/scale;
  g.stroke(minorRivers);
  g.strokeStyle=waterBase?'#86d9e4':strategy?'#83c8db':'#81baceb7';
  g.lineWidth=(waterBase?1.75:strategy?(midZoom?1.85:1.3):.96)/scale;
  g.stroke(majorRivers);
  if (midZoom) {
    g.strokeStyle='#c4eeed8a';
    g.lineWidth=.55/scale;
    g.stroke(majorRivers);
  }
  g.restore();
}

function drawTerrainSurface() {
  // Rasterize fixed artwork once for the viewport and its panning margin. Small
  // zoom changes reuse the same paint until the next scale or hex-resolution step.
  const {width,height,scale,ratio:dpr}=view;
  const level=terrainArt.getLevel();
  const step=2**(Math.round(Math.log2(scale)*12)/12);
  const start=worldAt(0,0),end=worldAt(width,height);
  const roads=Boolean(civil.path.road && strategyObjectVisible('road'));
  const rails=Boolean(civil.path.rail && strategyObjectVisible('rail'));
  const key=[width,height,dpr,step,level.spacingKm,roads,rails,scale/view.min>=1.7].join(':');
  drawMapRaster(terrainSurface,key,step,start,end,(g,bounds,last)=>{
    const scene=terrainArt.prepare(level,bounds,last);
    g.save();
    g.globalAlpha=.13;
    const waveSpacing=176/2**Math.round(Math.log2(step));
    g.fillStyle=atlasArt.makePattern(g,'ocean',waveSpacing,dpr,terrainArt.paintOceanTexture);
    g.fillRect(bounds.x,bounds.y,last.x-bounds.x,last.y-bounds.y);
    g.restore();
    drawCoastalWash(g,step);
    drawGraticule(g,step);
    terrainArt.draw(g,scene,step,dpr,bounds,last);
    drawMapWater(g,step,true);
    drawCivilLines(g,step);
  });
}

function drawMapRaster(surface,key,step,start,end,paint) {
  const {width,ratio:dpr}=view;
  const old=surface.bounds;
  if (surface.key!==key || start.x<old.x || start.y<old.y || end.x>old.right || end.y>old.bottom) {
    const pad=width<600?96:156;
    const px=Math.floor(start.x*step)-pad,py=Math.floor(start.y*step)-pad;
    const pw=Math.ceil(end.x*step)-px+pad,ph=Math.ceil(end.y*step)-py+pad;
    const frame=surface.image??document.createElement('canvas');
    if (frame.width!==Math.ceil(pw*dpr)) frame.width=Math.ceil(pw*dpr);
    if (frame.height!==Math.ceil(ph*dpr)) frame.height=Math.ceil(ph*dpr);
    const g=frame.getContext('2d');
    g.setTransform(1,0,0,1,0,0);
    g.clearRect(0,0,frame.width,frame.height);
    g.setTransform(step*dpr,0,0,step*dpr,-px*dpr,-py*dpr);
    g.lineJoin=g.lineCap='round';
    const bounds={x:px/step,y:py/step,right:(px+frame.width/dpr)/step,bottom:(py+frame.height/dpr)/step};
    paint(g,bounds,{x:bounds.right,y:bounds.bottom});
    Object.assign(surface,{image:frame,key,bounds});
  }
  const {image,bounds}=surface;
  context.drawImage(image,bounds.x,bounds.y,bounds.right-bounds.x,bounds.bottom-bounds.y);
}

function draw() {
  const {width,height,ratio,scale,x,y} = view;
  const strategy=layer==='terrain' && Boolean(hexView.data);
  context.setTransform(ratio,0,0,ratio,0,0);
  drawOcean(width,height);
  if (strategy) drawEdgeFog(width,height);
  context.translate(x,y);
  context.scale(scale,scale);
  context.imageSmoothingEnabled = true;
  if (strategy) {
    drawTerrainSurface();
  } else {
    terrainArt.reset();
    terrainSurface.key=null;
    context.drawImage(foreignRelief,0,0);
    context.save();
    context.clip(countryPath,'evenodd');
    context.drawImage(relief,0,0,atlas.width,atlas.height);
    context.restore();
  }
  if (layer==='freightRoads' || layer==='railLink' || layer==='airRoutes' || layer==='mining' || layer==='climate' || layer==='cityIndustry' || isUrbanLayer() || isPublicServiceLayer(layer) || isKnowledgeLayer(layer) || isEnergyLayer(layer) || isImpactLayer(layer) || isHazardLayer()) {
    context.fillStyle='#10253a65';
    context.fillRect(0,0,atlas.width,atlas.height);
  }
  context.save();
  context.beginPath();
  context.rect(0,0,atlas.width,geography.parent ? 1040 : atlas.height);
  context.clip();
  context.lineJoin = 'round';
  context.lineCap = 'round';
  if (!strategy) drawGraticule(context,scale);
  renderAreaLayer();
  drawHexTerrain();
  const waterBase=layer==='waters'||layer==='surfaceWater';
  if (!strategy) drawMapWater(context,scale,false);

  if (layer==='terrain' && scale/view.min>=1.3 && !civil.data && !civil.loading && !civil.error) initializeCivil();
  if (!strategy) drawCivilLines();
  drawCitySettlement();
  renderRegionBoundaries();
  drawParkHalos();
  drawFreightRoads();
  drawExplorerOnMap();
  context.strokeStyle = geography.parent ? '#ead3a080' : waterBase ? '#c0d9cc' : '#eadec1d9';
  context.lineWidth = (geography.parent ? .8 : 1.24)/scale;
  context.stroke(countryPath);
  drawRailLinks();
  drawMining();
  drawImpactAreas();
  const activeCity=sidebar.classList.contains('is-open')?selectedRegion()?.id:null;
  cityArt.draw(strategyCityOrder,activeCity);

  if (hovered && !isTransportPointLayer()) {
    context.fillStyle = '#f7eed01c';
    context.fill(getRegionPath(hovered),'evenodd');
    context.strokeStyle = '#f4df95dc';
    context.lineWidth = 1.7/scale;
    context.stroke(getRegionPath(hovered));
  }
  drawSelectedRegion();

  drawAdvisorRegionHighlight();
  context.restore();
  drawHazardHistory();
  context.setTransform(ratio,0,0,ratio,0,0);
  updateCityViewMapKey();
  drawCityMarkers();
  drawTradeRoutes();
  drawCaptions();
  drawCivilPoints();
  drawRailNodes();
  drawClimatePoints();
  drawEnergyPlants();
  drawKnowledgeSites();
  drawIndustryCities();
  drawTransportPoints();
  drawAirRoutes();
  drawUrbanCenters();
  drawSurfaceWater();
  drawCityViewFocus();
  drawStrategyFlags();
  drawAdvisorGDPBubbles();
  drawAdvisorObjectHighlight();
  context.setTransform(1,0,0,1,0,0);
  drawMini();
  updateScale();
  updateObjectButton();
}

function drawSelectedRegion() {
  const region=selected?.type==='region' && !cityViewState.active ? selectedRegion() : null;
  const now=performance.now();
  if ((region?.id??null)!==regionSelectionArt.id) {
    regionSelectionArt.id=region?.id??null;
    regionSelectionArt.start=now;
  }
  if (!region) return;
  const elapsed=now-regionSelectionArt.start;
  const duration=3500;
  const motion=!reduceMotion.matches;
  const animating=motion && elapsed<duration;
  const t=motion?Math.min(elapsed,duration):duration;
  const strength=Math.max(0,Math.min(1,(duration-t)/500));
  const glow=.5+.5*Math.sin(t/370)*strength;
  const scale=view.scale,path=getRegionPath(region);
  context.save();
  context.fillStyle='#ffe5a022';
  context.fill(path,'evenodd');
  for (const [width,color] of [[11,`rgba(246,174,64,${.08+glow*.12})`],
    [5.6,`rgba(255,202,109,${.18+glow*.19})`],[2.8,'#483620bb'],[1.25,'#dcaa63']]) {
    context.strokeStyle=color;
    context.lineWidth=width/scale;
    context.stroke(path);
  }
  context.setLineDash([7/scale,5/scale]);
  context.lineDashOffset=-(motion?t*.018:0)/scale;
  context.lineWidth=1.6/scale;
  context.strokeStyle='#ffe7ab';
  context.stroke(path);
  context.restore();
  if (animating && !regionSelectionArt.frame) {
    regionSelectionArt.frame=requestAnimationFrame(()=>{
      regionSelectionArt.frame=0;
      if (!pendingFrame && view.width && view.height) draw();
    });
  }
}

function drawCaptions() {
  const {scale,x,y,width} = view;
  const small = width < 600;
  const occupied=[];
  const geographic = !renderRegionCaptions(occupied);
  const labels = atlas.landmarks;
  const size = small ? 10 : 13;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `600 ${size}px "Songti SC","Noto Serif CJK SC",serif`;
  for (const [index,[name,px,py,angle]] of labels.entries()) {
    const sea=index>=13;
    if (!geographic && !sea && index!==10) continue;
    if (small && scale < view.min*1.6 && geographic && ![1,2,7,8,10,13,15].includes(index)) continue;

    const sx=x+px*scale,sy=y+py*scale,radians=angle*Math.PI/180;
    const at=placeMapCaption(sx,sy,context.measureText(name).width,size,occupied,[0,-16,16,-32,32,-49,49],radians);
    if (at===null) continue;
    context.save();
    context.translate(sx,at);
    context.rotate(radians);
    context.strokeStyle = sea ? '#112940d9' : '#2f3728af';
    context.fillStyle = sea ? '#92c5d7c8' : '#f9e9bfd0';
    context.lineWidth = sea ? 2 : 1.6;
    context.strokeText(name,0,0);
    context.fillText(name,0,0);
    context.restore();
  }
  if (layer === 'waters') {
    const riverLabels = [['长江','武汉',-46,14],['黄河','兰州',21,-12],['松花江','哈尔滨',35,13],['珠江','广州',-34,16],['雅鲁藏布江','拉萨',-40,19]];
    context.font = `600 ${small ? 10 : 12}px "PingFang SC",sans-serif`;
    context.fillStyle = '#cff1e5';
    context.strokeStyle = '#193539';
    context.lineWidth = 2.6;
    for (const [name,cityName,dx,dy] of riverLabels) {
      const city = atlas.cities.find(entry => entry.name === cityName);
      const px = x+city.x*scale+dx;
      const py = y+city.y*scale+dy;
      const at=placeMapCaption(px,py,context.measureText(name).width,small?10:12,occupied,[0,-14,14,-26,26]);
      if (at===null) continue;
      context.strokeText(name,px,at);
      context.fillText(name,px,at);
    }
  }
}

function updateScale() {
  const ideal = 83/view.scale*5.8;
  const span = [25,50,100,200,300,500,750,1000,1500,2000].find(value => value >= ideal) || 2000;
  byId('scale-bar').style.width = `${span/5.8*view.scale}px`;
  byId('scale-text').textContent = `${span.toLocaleString('zh-CN')} 公里`;
  byId('zoom-in').disabled = view.scale >= view.max-.0001;
  byId('zoom-out').disabled = view.scale <= view.min+.0001;
}

function updateNavigatorInset() {
  const footer=map.querySelector('.map-bottom');
  map.style.setProperty('--legend-inset',`${map.clientHeight-footer.offsetTop+8}px`);
}

const mini = {scale:0,x:0,y:0,background:null,key:null};
function drawMini() {
  const width = miniCanvas.clientWidth;
  const height = miniCanvas.clientHeight;
  if (!width || !height) return;
  const ratio = view.ratio;
  if (miniCanvas.width !== Math.round(width*ratio) || miniCanvas.height !== Math.round(height*ratio)) {
    miniCanvas.width = Math.round(width*ratio);
    miniCanvas.height = Math.round(height*ratio);
  }
  const ctx = miniCanvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  mini.scale = Math.min((width-8)/atlas.width,(height-5)/atlas.height);
  mini.x = (width-atlas.width*mini.scale)/2;
  mini.y = (height-atlas.height*mini.scale)/2;
  const base=terrainArt.nationalGeometry();
  const spec=!isTransportPointLayer()&&regionScopeReady()?indicatorSpecs[layer]:null;
  const coarseHex=layer==='hex'?hexView.levels.find(level=>level.spacingKm===150):null;
  const waterBase=layer==='waters'||layer==='surfaceWater';
  const key=[width,height,ratio,Boolean(base),layer,geography.level,geography.parent?.id,
    legendBand,legendRange,Boolean(spec),hexView.metric,Boolean(coarseHex),Boolean(hexView.population),
    cropView.active,cropView.year,cropView.measure,cropView.data?.year].join(':');
  if (key!==mini.key) {
    mini.key=key;
    const image=document.createElement('canvas');
    image.width=miniCanvas.width;
    image.height=miniCanvas.height;
    const g=image.getContext('2d');
    g.scale(ratio,ratio);
    g.fillStyle='#153956';
    g.fillRect(0,0,width,height);
    g.translate(mini.x,mini.y);
    g.scale(mini.scale,mini.scale);
    if (spec || waterBase || coarseHex) {
      g.drawImage(foreignRelief,0,0);
      g.save();
      g.clip(countryPath,'evenodd');
      g.fillStyle=waterBase?'#273e50':'#273330';
      g.fillRect(0,0,atlas.width,atlas.height);
      if (spec) {
        for (const region of geography.visible) {
          g.fillStyle=matchesLegend(region,spec)?indicatorColor(region,spec):'#273330';
          g.fill(getRegionPath(region),'evenodd');
        }
      } else if (coarseHex) {
        const {palette,bins}=hexColorGeometry(coarseHex);
        bins.forEach((path,index)=>{
          g.fillStyle=palette[index][0];
          g.fill(path);
        });
      } else {
        drawMapWater(g,mini.scale,false);
      }
      g.restore();
    } else if (base) {
      g.drawImage(foreignRelief,0,0);
      g.save();
      g.clip(countryPath,'evenodd');
      g.fillStyle='#68755e';
      g.fillRect(0,0,atlas.width,atlas.height);
      terrainArt.fillBiomes(g,base,2);
      g.restore();
      g.strokeStyle='#d2c58c';
      g.lineWidth=3;
      g.stroke(countryPath);
    } else {
      g.drawImage(relief,0,0,atlas.width,atlas.height);
    }
    mini.background=image;
  }
  ctx.drawImage(mini.background,0,0,width,height);
  const first = worldAt(0,0);
  const last = worldAt(view.width,view.height);
  const left = Math.max(0,first.x);
  const top = Math.max(0,first.y);
  const right = Math.min(atlas.width,last.x);
  const bottom = Math.min(atlas.height,last.y);
  ctx.strokeStyle = '#ffe1a1';
  ctx.lineWidth = 1;
  ctx.strokeRect(mini.x+left*mini.scale,mini.y+top*mini.scale,(right-left)*mini.scale,(bottom-top)*mini.scale);
  const active = selected?.type === 'city' ? atlas.cities[selected.index] : selectedRegion();
  if (active) {
    ctx.beginPath();
    ctx.arc(mini.x+active.x*mini.scale,mini.y+active.y*mini.scale,2.5,0,Math.PI*2);
    ctx.fillStyle = '#ffe9a4';
    ctx.fill();
  }
}

function drawSouth() {
  const south = byId('south');
  const ctx = south.getContext('2d');
  const {width,height} = south;
  const fromLon = 104.9, toLon = 125.5, fromLat = 2.5, toLat = 25.5;
  const pixel = (lon,lat) => [(lon-fromLon)/(toLon-fromLon)*width,(toLat-lat)/(toLat-fromLat)*(height-22)+4];
  ctx.fillStyle = atlasArt.gradient(ctx,0,height,'#235674','#153653','#10263e');
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle = '#687557';
  ctx.strokeStyle = '#a9b59a';
  ctx.lineWidth = 1;
  for (const ring of atlas.southernCoast) {
    ctx.beginPath();
    ring.forEach((point,i) => i ? ctx.lineTo(...pixel(...point)) : ctx.moveTo(...pixel(...point)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = '#abcfdf45';
  ctx.lineWidth = 1;
  for (const lon of [110,115,120]) {
    const [x] = pixel(lon,0);
    ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,height); ctx.stroke();
  }
  for (const lat of [5,10,15,20]) {
    const [,y] = pixel(0,lat);
    ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(width,y); ctx.stroke();
  }
  ctx.strokeStyle = '#e0cc96';
  ctx.lineWidth = 2;
  for (const line of atlas.maritime) {
    ctx.beginPath();
    line.forEach((point,i) => i ? ctx.lineTo(...pixel(...point)) : ctx.moveTo(...pixel(...point)));
    ctx.stroke();
  }
  ctx.fillStyle = '#f1db9f';
  for (const island of atlas.islands) {
    const [x,y] = pixel(...island[0]);
    ctx.fillRect(x,y,2.5,2.5);
  }
  const points = [['海南岛',110.0,20.0],['东沙',116.7,20.8],['西沙',111.9,16.5],['中沙',114.3,15.3],['南沙',114.2,9.8]];
  ctx.font = '16px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  for (const [name,lon,lat] of points) {
    const [x,y] = pixel(lon,lat);
    ctx.fillText(name,x,y);
  }
}

function updateLegend() {
  updateRecentLenses();
  const spec = indicatorSpecs[layer];
  map.classList.toggle('mini-colored',layer==='hex'||layer==='surfaceWater'||Boolean(spec&&!isTransportPointLayer()));
  const basic = layers[layer];
  let items = basic?.items;
  let title = basic?.title;
  let description = basic?.legend;
  if (layer==='disasterCases') description=`${impact.caseYear} 年 · 应急管理部发布`;
  const counts = [];
  if (spec) {
    const breaks = indicatorBreaks(spec,geography.level);
    const points=isTransportPointLayer();
    if (!points && !regionScopeReady()) {
      byId('map-kicker').textContent = spec.name;
      byId('legend').textContent = spec.name;
      return;
    }
    const visibleRegions=points?transportPointRegions():geography.visible;
    if (isRosterLayer()) {
      items=rosterLegend;
      counts.push(0,0);
      for (const region of visibleRegions) counts[indicatorBin(region,spec)]++;
    } else if (breaks.length) {
      const fmt = value => indicatorValue(value,spec,true);
      const captions = ['＜'+fmt(breaks[0]),...breaks.slice(1).map((end,i) => fmt(breaks[i])+'–'+fmt(end)),'≥'+fmt(breaks.at(-1))];
      items = indicatorGroups[spec.group].colors.map((color,i) => [color,captions[i]]).concat([['#626b65','暂无数据']]);
      counts.push(...items.map(()=>0));
      for (const region of visibleRegions) counts[indicatorBin(region,spec)]++;
    } else {
      items = [['#626b65','暂无数据']];
      counts.push(visibleRegions.length);
    }
    if (points) {
      const topic=statisticTopic();
      const period=['commuting','freight-city'].includes(topic.family)?indicatorYear(spec,geography.level):topic.period;
      description=`${topic.pointLabel??'城市'}代表点 · ${period}`;
    }
    title = spec.name;
    if (!points) description = `${levelLabels[geography.level]} · ${indicatorYear(spec,geography.level)}`;
  }
  const total=Math.max(1,counts.reduce((sum,count)=>sum+count,0));
  byId('map-kicker').textContent = title;
  if (layer==='hex' && hexView.metric==='population') {
    title='六角格人口估计';
    byId('map-kicker').textContent=title;
    items=hexPopulationPalette;
  }
  if (layer==='hex' && hexView.metric==='crop') {
    byId('map-kicker').textContent=`${cropName()}格网估计`;
    items=cropDistribution(hexView.data?hexResolution():null).items;
  }
  if (layer==='mining' && !mining.data) description=mining.error?'矿业用地资料暂不可用':'正在载入矿业用地';
  if (layer==='climate') {
    const summary=climateLegend();
    items=summary.items;
    description=summary.title;
  }
  if (layer==='cityIndustry') items=cityIndustryLegend();
  if (isUrbanLayer()) description=urbanState.year+' 年'+(urbanPeriod()?.projected?'投影':'')+' · 点大小表示'+urbanMetricName(urbanState.metric);
  if (layer==='surfaceWater') ({description,items}=surfaceWaterLegend());
  if (layer==='freightRoads') ({description,items}=freightRoadLegend());
  if (layer==='powerPlants') items=powerPlantLegend();
  if (layer==='knowledgeSites') items=knowledgeSiteLegend();
  if (layer==='universityResearch') ({description,items}=universityResearchLegend());
  const portLegend=layer==='airRoutes'&&Boolean(airRouteDataset()?.pointsOnly);
  const flowLegend=layer==='airRoutes'&&Boolean(airRouteDataset()?.flowPorts);
  const ferryLegend=layer==='airRoutes'&&!portLegend&&!flowLegend&&Boolean(airRouteDataset()?.periods);
  if (layer==='airRoutes' && airRouteMetric()) {
    description=airRoutePeriodLabel()+' · 线宽表示'+airRouteMetric().name;
    if (airRouteDataset().matrix) {
      byId('map-kicker').textContent='铁路货物流向';
      items=[['#8cd7e1','铁路货物流向'],['#f1d694','选定省级地区']];
    } else if (portLegend) {
      byId('map-kicker').textContent='分港直航吞吐';
      description=airRoutePeriodLabel()+' · 圆点大小表示'+airRouteMetric().name;
      items=[['#79c7d2','列报港口'],['#f1d694','所选港口']];
    } else if (flowLegend) {
      byId('map-kicker').textContent='实箱统计港对';
      items=[['#8cd7e1','可定位统计港对'],['#f1d694','大陆端港口']];
    } else if (ferryLegend) {
      byId('map-kicker').textContent='小三通客运';
      if (airRoutePeriod().fixedWidth) description=airRoutePeriodLabel()+' · 航线连线示意';
      items=[['#8cd7e1','客运航线'],['#f1d694','大陆端客运码头']];
    }
  }
  const hexStatus=layer==='hex'?hexLegendStatus():null;
  map.classList.toggle('dense-legend',layer==='railLink'||layer==='airRoutes'||layer==='cityIndustry'||isUrbanLayer()||isPublicServiceLayer(layer)||isKnowledgeLayer(layer)||isEnergyLayer(layer)||layer==='climate'||isImpactLayer(layer)||isHazardLayer()||(layer==='hex'&&hexView.metric!=='elevation'));
  map.classList.toggle('crop-legend',layer==='hex'&&hexView.metric==='crop');
  const legendTitle=layer==='hex'?hexStatus:layer==='railLink'?`${railDate()} · 计划直达车次数`:isHazardLayer()?hazardLegendTitle(layer):description;
  byId('legend').innerHTML = `<div class="legend-title"><strong${layer==='hex'?' id="hex-spacing"':''}>${legendTitle}</strong>${spec?`<button type="button" data-metric-source="${layer}">查看口径</button>`:''}
    ${layer==='railLink'?'<button id="rail-show-panel" type="button">班次明细</button>':''}
    ${layer==='airRoutes'?'<button id="air-routes-show-panel" type="button">流向明细</button>':''}
    ${layer==='cityIndustry'?'<button id="industry-show-panel" type="button">城市列表</button>':''}
    ${isUrbanLayer()?'<button id="urban-show-panel" type="button">聚居区列表</button>':''}
    ${layer==='surfaceWater'?'<button id="water-show-panel" type="button">年度水质数据</button>':''}
    ${layer==='freightRoads'?'<button id="freight-road-show-panel" type="button">路段与来源</button>':''}
    ${isPublicServiceLayer(layer)?`<button id="public-service-show-panel" type="button">${statisticFamilyTab()}</button>`:''}
    ${isKnowledgeLayer(layer)?'<button id="knowledge-show-panel" type="button">科教文化</button>':''}
    ${isEnergyLayer(layer)?'<button id="energy-show-panel" type="button">能源专题</button>':''}
    ${layer==='climate'?'<button id="climate-show-panel" type="button">城市与月份</button>':''}
    ${isImpactLayer(layer)?'<button id="impact-show-panel" type="button">灾损与案例</button>':''}
    ${isHazardLayer()?'<button id="history-show-panel" type="button">筛选与详情</button>':''}
    ${layer==='hex'?`<div class="legend-mode-switch" role="group" aria-label="六角格模式">
      ${Object.entries({elevation:'海拔',population:'人口',crop:'作物'}).map(([metric,label])=>
        `<button type="button" data-hex-metric="${metric}" aria-pressed="${hexView.metric===metric}">${label}</button>`).join('')}
    </div>`:''}
    ${layer==='hex'&&hexView.metric==='crop'?'<button type="button" id="crop-show-picker">选择作物与指标</button>':''}
    ${layer==='mining'&&mining.error?'<button type="button" id="retry-mining">重试</button>':''}
    ${legendFiltered()&&spec?`<button type="button" data-band-reset>清除区间</button>`:''}</div>
    <div class="swatches">${items.map(([color,label],i) => spec ?
      `<button type="button" class="swatch thematic-swatch" data-band="${i}" aria-pressed="${legendBand===i}" aria-label="${label}，${counts[i]} 个地区" title="${counts[i]} 个地区"><i style="--swatch:${color}"></i>${label}<b aria-hidden="true" style="--bin-share:${counts[i]*100/total}%;--swatch:${color}"></b></button>` :
      `<span class="swatch"><i style="--swatch:${color}"></i>${label}</span>`).join('')}</div>
    ${spec?continuousLegend(spec):''}
    ${layer==='freightRoads'?'<a class="map-source-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">路网 © OpenStreetMap 贡献者</a>':''}
    ${ferryLegend?'<a class="map-source-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">码头坐标 © OpenStreetMap 贡献者</a>':''}`;
}
function setLayer(next,{render=true}={}) {
  clearTimeout(mapClickTimer);
  if (layer!==next) {
    legendBand=null;
    legendRange=null;
  }
  layer = next;
  hexView.hover=null;
  canvas.tabIndex=next==='freightRoads'||next==='airRoutes'||next==='hex'||next==='mining'||next==='climate'||next==='cityIndustry'||next==='surfaceWater'||isUrbanLayer(next)||isPublicServiceLayer(next)||isKnowledgeLayer(next)||isEnergyLayer(next)||next==='disasterCases'||isHazardLayer(next)?0:-1;
  canvas.setAttribute('aria-label',next==='mining'?'矿业用地，回车查看地图中心附近图斑':next==='hex'?'六角格，回车查看地图中心格点':
    next==='cityIndustry'?'城市产业，回车查看地图中心附近城市':isEnergyLayer(next)?'电力专题，回车查看地图中心数据':
    next==='airRoutes'?'客货流向，回车查看地图中心线路':
    next==='freightRoads'?'干线货运分配，回车查看地图中心附近的路段':
    next==='surfaceWater'?'地表水质，回车查看中心附近水体或统计城市':
    isUrbanLayer(next)?'城市聚居区，回车查看地图中心附近的聚居区':
    isPublicServiceLayer(next)?statisticFamilyName(next)+'，回车查看地图中心数据':
    isKnowledgeLayer(next)?'科教与文化，回车查看地图中心数据':
    next==='climate'?'城市气象，回车查看地图中心附近城市':next==='disasterCases'?'典型灾害，回车查看地图中心所在省份':
    isHazardLayer(next)?'历史记录地图，回车查看地图中心附近记录':'六角地形底图');
  if (next==='hex') {
    activateHex();
    if (hexView.metric==='population') activateHexPopulation();
    if (hexView.metric==='crop') activateCrops();
  }
  if (next==='mining') activateMining();
  byId('rail-tab').hidden=next!=='railLink';
  if (next==='railLink') activateRail();
  if (next!=='railLink' && panelMode==='rail') showPanel('details',false);
  byId('air-route-tab').hidden=next!=='airRoutes';
  if (next==='airRoutes') activateAirRoutes();
  else if (panelMode==='airRoutes') showPanel('details',false);
  byId('history-tab').hidden=!isHazardLayer(next);
  if (isHazardLayer(next)) {
    activateHazard(next);
    refreshHazards(next);
  } else if (panelMode==='history') showPanel('details',false);
  byId('city-industry-tab').hidden=next!=='cityIndustry';
  if (next!=='cityIndustry' && panelMode==='industries') showPanel('details',false);
  byId('urban-tab').hidden=!isUrbanLayer(next);
  if (isUrbanLayer(next)) {
    selectUrbanLayer(next);
    byId('urban-tab').textContent=urbanLayerTitle();
    activateUrbanCenters();
  }
  else if (panelMode==='urbanCenters') showPanel('details',false);
  byId('freight-road-tab').hidden=next!=='freightRoads';
  if (next==='freightRoads') activateFreightRoads();
  else if (panelMode==='freightRoads') showPanel('details',false);
  byId('water-tab').hidden=next!=='surfaceWater';
  if (next==='surfaceWater') activateSurfaceWater();
  else if (panelMode==='surfaceWater') showPanel('details',false);
  byId('public-service-tab').hidden=!isPublicServiceLayer(next);
  if (isPublicServiceLayer(next)) {
    byId('public-service-tab').textContent=statisticFamilyTab(next);
    activatePublicServices();
  }
  else if (panelMode==='publicServices') showPanel('details',false);
  byId('knowledge-tab').hidden=!isKnowledgeLayer(next);
  if (isKnowledgeLayer(next)) activateKnowledge();
  else if (panelMode==='knowledge') showPanel('details',false);
  byId('energy-tab').hidden=!isEnergyLayer(next);
  if (isEnergyLayer(next)) activateEnergy();
  else if (panelMode==='energy') showPanel('details',false);
  byId('climate-tab').hidden=next!=='climate';
  if (next==='climate') activateClimate();
  else if (panelMode==='climate') showPanel('details',false);
  byId('impact-tab').hidden=!isImpactLayer(next);
  if (isImpactLayer(next)) {
    if (indicatorSpecs[next]?.group==='impact') impact.annualLayer=next;
    activateImpact();
  } else if (panelMode==='impact') showPanel('details',false);
  if (indicatorSpecs[next]) {
    geography.rankingLayer = next;
    geography.page = 0;
  }
  document.querySelectorAll('[data-layer]').forEach(button =>
    button.setAttribute('aria-pressed',String(button.dataset.layer === layer)));
  byId('themes').classList.toggle('theme-active',layer==='freightRoads'||layer==='surfaceWater'||layer==='railLink'||layer==='airRoutes'||layer==='mining'||layer==='cityIndustry'||isUrbanLayer()||isPublicServiceLayer(layer)||isKnowledgeLayer(layer)||isEnergyLayer(layer)||layer==='climate'||isImpactLayer(layer)||isHazardLayer()||(layer==='hex'&&hexView.metric==='crop')||Boolean(indicatorSpecs[layer] && !['population','economy'].includes(layer)));
  updateLegend();
  if (render) renderPanel();
  else syncTopbarPanelButtons();
  queueDraw();
}
function syncTopbarPanelButtons() {
  byId('open-explorer')?.setAttribute('aria-pressed',String(comparingActive() && !sidebar.hidden));
  const buttons = document.querySelectorAll('.indicators [data-national]');
  const ranking = !sidebar.hidden && panelMode==='ranking';
  let metricPressed = false;
  for (const button of buttons) {
    const pressed = ranking && button.dataset.national===geography.rankingLayer;
    button.setAttribute('aria-pressed',String(pressed));
    metricPressed ||= pressed;
  }
  byId('region-overview').setAttribute('aria-pressed',
    String(ranking && !metricPressed && geography.level==='province' && !geography.parent));
}
function closeSheet() {
  if (!sidebar.classList.contains('is-open')) return;
  const restoreLayer=cityViewState.active?cityViewState.previousLayer:null;
  if (cityViewState.active) {
    setCityView(null);
    panelMode='details';
    sidebar.querySelector('[data-panel="details"]').setAttribute('aria-pressed','true');
  }
  sidebar.classList.remove('is-open');
  document.body.classList.remove('sheet-open');
  sidebar.hidden = true;
  centerOnResize = true;
  syncAdvisorPanel();
  if (restoreLayer && layer==='terrain') setLayer(restoreLayer,{render:false});
  syncTopbarPanelButtons();
  resize();
  queueDraw();
}
function showPanel(mode,open = true,{syncAdvisor=false}={}) {
  if (mode!=='cityView' && cityViewState.active) setCityView(null);
  panelMode = mode;
  sidebar.classList.toggle('explorer-open',mode==='explorer');
  sidebar.closest('.workspace').classList.toggle('exploring',mode==='explorer');
  if (mode!=='explorer') {
    explorer.plot?.observer.disconnect();
    explorer.hover = null;
  }
  document.querySelectorAll('[data-panel]').forEach(button =>
    button.setAttribute('aria-pressed',String(button.dataset.panel === mode)));
  if (open && !sidebar.classList.contains('is-open')) {
    sidebar.hidden = false;
    sidebar.classList.add('is-open');
    document.body.classList.add('sheet-open');
    centerOnResize = true;
  }
  syncAdvisorPanel(syncAdvisor);
  if (open) resize();
  updateNavigatorInset();
  renderPanel();
  queueDraw();
}
function renderPanel() {
  if (!atlas) return;
  syncTopbarPanelButtons();
  panelBody.scrollTop = 0;
  const regionRequest = syncRegionView();
  if (regionRequest && (panelMode==='details' || panelMode==='cityView' || panelMode==='ranking' || comparingActive())) {
    if (explorerActive()) {
      explorer.plot?.observer.disconnect();
      explorer.drag = null;
    }
    panelBody.innerHTML=`<p class="no-stat">${regionRequest.error?'区划数据载入失败，请重试。':'正在载入当前区划数据…'}</p>`;
    return;
  }
  if (panelMode === 'cityView') renderCityView();
  else if (panelMode === 'ranking') renderRanking();
  else if (panelMode === 'rail') renderRailPanel();
  else if (panelMode === 'airRoutes') renderAirRoutesPanel();
  else if (panelMode === 'history') renderHazardPanel();
  else if (panelMode === 'climate') renderClimatePanel();
  else if (panelMode === 'impact') renderImpactPanel();
  else if (panelMode === 'industries') renderIndustryCities();
  else if (panelMode === 'urbanCenters') renderUrbanPanel();
  else if (panelMode === 'surfaceWater') renderSurfaceWater();
  else if (panelMode === 'freightRoads') renderFreightRoads();
  else if (panelMode === 'energy') renderEnergyPanel();
  else if (panelMode === 'knowledge') renderKnowledgePanel();
  else if (panelMode === 'publicServices') renderPublicServices();
  else if (dashboardActive()) renderDashboard();
  else if (explorerActive()) renderExplorer();
  else if (selectedRegion()) renderRegionProfile();
  else panelBody.innerHTML='<p class="no-stat">在地图中选择一个地点，或搜索区划名称。</p>';
}

function lookup() {
  if (!atlas || document.activeElement!==search) return;
  const query = search.value.trim().toLowerCase().replace(/\s+/g,'');
  let pool;
  if (query) {
    pool = geography.all.map(region => {
      const names = [region.name,region.short,String(region.id),region.name.replace(/[市县区旗]$/,'')];
      const parent = namedAncestors(region).map(p => p.short).join('');
      if (parent) names.push(parent+region.name,parent+names.at(3));
      const score = names.some(name => name.toLowerCase() === query) ? 0 : names.some(name => name.toLowerCase().startsWith(query)) ? 1 :
        names.some(name => name.toLowerCase().includes(query)) ? 2 : Infinity;
      return {name:region.name,hint:regionHint(region),id:region.id,score};
    }).filter(item => Number.isFinite(item.score)).sort((a,b) => a.score-b.score).slice(0,10);
  } else {
    pool = [110108,310115,440305,510100,330100,540100].map(getRegion).filter(Boolean).map(region =>
      ({name:region.name,hint:regionHint(region),id:region.id}));
  }
  if(query)pool.push(...studyExtraSearch(query));
  searchMatches = pool;
  searchIndex = 0;
  results.innerHTML = pool.length ? pool.map((item,i) => `<button type="button" role="option" id="result-${i}" class="result" data-result="${i}" aria-selected="${i === 0}" tabindex="-1"><span>${textHTML(item.name)}</span><small>${textHTML(item.kind?item.hint:"地区 · "+item.hint)}</small></button>`).join('')
    : '<p class="no-matches">没有匹配的地区、指标或地图对象</p>';
  results.hidden = false;
  search.setAttribute('aria-expanded','true');
  updateSearchSelection();
}
function updateSearchSelection() {
  [...results.querySelectorAll('.result')].forEach((button,index) => button.setAttribute('aria-selected',String(index === searchIndex)));
  if (searchMatches.length) search.setAttribute('aria-activedescendant',`result-${searchIndex}`);
  else search.removeAttribute('aria-activedescendant');
}
function closeResults() {
  results.hidden = true;
  search.setAttribute('aria-expanded','false');
  search.removeAttribute('aria-activedescendant');
}
function chooseSearch(index) {
  const item = searchMatches[index];
  closeResults();
  search.blur();
  if (!item) return;
  search.value = '';
  if(!chooseStudySearch(item))selectRegion(item.id,true);
}

const tooltip = byId('map-tip');
function clearHover(clearEcho=true) {
  if (hovered) { hovered = null; queueDraw(); }
  setAdvisorBubbleHover(null);
  setCivilHover(null);
  hoverHex(null);
  hoverMining(null);
  if (comparingActive()) setExplorerHover(null);
  if (clearEcho) setAdvisorMapEcho(null);
  tooltip.hidden = true;
}
function pointFor(event) {
  const bounds = map.getBoundingClientRect();
  return {x:event.clientX-bounds.left,y:event.clientY-bounds.top};
}
function targetIsControl(event) {
  return Boolean(event.target.closest('button,input,summary,form,a,.histogram-bars'));
}
function drawMapTip(text,point,detail='') {
  tooltip.textContent=text;
  if (detail) {
    const line=document.createElement('small');
    line.textContent=detail;
    tooltip.append(line);
  }
  tooltip.hidden=false;
  tooltip.style.left=`${Math.max(3,Math.min(view.width-tooltip.offsetWidth-4,point.x+13))}px`;
  tooltip.style.top=`${Math.min(view.height-tooltip.offsetHeight-4,point.y+15)}px`;
}
function updateHover(point) {
  const bubble=hitAdvisorGDPBubble(point);
  if (bubble) {
    if (advisorState.bubbleHover!==bubble.region.id) {
      clearHover(false);
      setAdvisorBubbleHover(bubble);
    }
    setAdvisorMapEcho(bubble.region);
    drawMapTip(advisorGDPBubbleTip(bubble),point);
    return;
  }
  setAdvisorBubbleHover(null);
  updateMapTooltip(point);
  if (!advisorCouncilVisible()) return;
  const {x,y}=worldAt(point.x,point.y);
  setAdvisorMapEcho(hovered??findRegion(x,y));
}

function updateMapTooltip(point) {
  if (layer==='freightRoads') {
    const road=hitFreightRoad(point);
    clearHover(false);
    if (road) drawMapTip(freightRoadName(road)+' · '+freightRoadValue(road),point);
    return;
  }
  if (layer==='surfaceWater') {
    const place=hitSurfaceWater(point);
    clearHover(false);
    if (place) drawMapTip(place.name+' · '+place.value,point);
    return;
  }
  const urban=hitUrbanCenter(point);
  if (urban) {
    clearHover(false);
    drawMapTip(urbanName(urban)+' · '+urbanValueText(urban),point);
    return;
  }
  const air=hitAirRoute(point);
  if (air) {
    clearHover(false);
    drawMapTip(airRouteName(air)+' · '+airRouteValue(air),point);
    return;
  }
  const trade=hitTradeRoute(point);
  if (trade) {
    clearHover(false);
    drawMapTip(`${trade.from.name} ⇄ ${trade.to.name} · ${fullServiceNumber.format(trade.value)} 万吨`,point,
      `${trade.year} 年 · ${trade.from.name} → ${trade.to.name}`);
    return;
  }
  const screen = worldAt(point.x,point.y);
  const railNode=hitRail(point);
  const historical=hitHazard(screen.x,screen.y);
  const industry=hitIndustryCity(point);
  const facility=hitEnergyPlant(point)??hitKnowledgeSite(point);
  const weather=hitClimate(point);
  const affected=hitImpactArea(screen.x,screen.y);
  const footprint=hitMining(screen.x,screen.y);
  const transportPoint=hitTransportPoint(point);
  const object = railNode || footprint || historical || weather || affected || industry || facility || transportPoint ? null : hitCivil(point);
  setCivilHover(object);
  const cell = object ? null : hexAt(screen.x,screen.y);
  const province = transportPoint ?? affected ?? (railNode || footprint || object || cell || historical || weather || industry || facility
    ? null : isTransportPointLayer()?null:findRegion(screen.x,screen.y));
  const terrainCell=layer==='terrain' && !object && terrainHexAt(screen.x,screen.y);
  if (!railNode && !footprint && !province && !object && !cell && !terrainCell && !historical && !weather && !industry && !facility) { clearHover(false); return; }
  hoverHex(cell);
  hoverMining(footprint);
  if (province !== hovered) { hovered = province; queueDraw(); }
  if (comparingActive()) setExplorerHover(province?.id??null);
  if (terrainCell) {
    drawMapTip(province?.name??'六角地形',point,terrainHexReadout(terrainCell));
    return;
  }
  const spec = indicatorSpecs[layer];
  const more = spec && province ? ` · ${indicatorValue(province.metrics[spec.property],spec,true)}` : '';
  drawMapTip(industry?industryCityTip(industry):facility?(layer==='universityResearch'?researchSchoolTooltip(facility):civilTip(facility)):weather?climateTip(weather):affected?`${affected.name} · 典型灾害`:historical?hazardTooltip(historical):railNode?`${railNode.name} · 铁路班次`:footprint?`矿业用地 · ${miningText(footprint)}`:object ? civilTip(object) : cell ? hexTooltip(cell) : province.name+more,point);
}
const contacts = new Map();
let gesture;
let mapClickTimer=0;
let suppressCityClick=false;
function resetGesture(moved = false) {
  const points = [...contacts.values()];
  if (points.length > 1) {
    const [a,b] = points;
    const x = (a.x+b.x)/2, y = (a.y+b.y)/2;
    gesture = {moved:true,distance:Math.max(2,Math.hypot(a.x-b.x,a.y-b.y)),scale:view.scale,anchor:worldAt(x,y)};
  } else if (points.length === 1) {
    gesture = {moved,start:points[0],x:view.x,y:view.y};
  } else {
    gesture = null;
  }
}
map.addEventListener('pointerdown',event => {
  const cityButton=event.target.closest('button.city');
  if (!atlas || (targetIsControl(event) && !cityButton) || event.button > 0) return;
  const point=pointFor(event);
  const city=cityButton && !hitAdvisorGDPBubble(point)?cityButton:null;
  suppressCityClick=false;
  cancelMapCamera();
  stopKeyboardPan();
  // Capture on the button itself so a tap still produces its native click.
  (city??map).setPointerCapture(event.pointerId);
  contacts.set(event.pointerId,{...point,city});
  resetGesture();
  clearHover();
});
map.addEventListener('pointermove',event => {
  if (!atlas) return;
  const point = pointFor(event);
  if (!contacts.has(event.pointerId)) {
    const city=event.target.closest('[data-city-code]');
    if (!contacts.size && event.pointerType==='mouse' && (!targetIsControl(event) || city && hitAdvisorGDPBubble(point))) updateHover(point);
    else {
      if (city && event.pointerType==='mouse' && advisorCouncilVisible()) {
        clearHover(false);
        const {x,y}=worldAt(point.x,point.y);
        const region=getRegion(city.dataset.cityCode);
        setAdvisorMapEcho(region.level===geography.level?region:findRegion(x,y));
      } else clearHover();
    }
    return;
  }
  const city=contacts.get(event.pointerId).city;
  contacts.set(event.pointerId,{...point,city});
  if (contacts.size > 1) {
    const [a,b] = [...contacts.values()];
    const ratio = Math.hypot(a.x-b.x,a.y-b.y)/gesture.distance;
    view.scale = Math.min(view.max,Math.max(view.min,gesture.scale*ratio));
    view.x = (a.x+b.x)/2-gesture.anchor.x*view.scale;
    view.y = (a.y+b.y)/2-gesture.anchor.y*view.scale;
    centerOnResize = true;
  } else {
    const dx = point.x-gesture.start.x;
    const dy = point.y-gesture.start.y;
    if (!gesture.moved && Math.hypot(dx,dy)<(gesture.start.city?5:4)) return;
    gesture.moved = true;
    view.x = gesture.x+dx;
    view.y = gesture.y+dy;
    centerOnResize = true;
  }
  clearTimeout(mapClickTimer);
  map.classList.add('dragging');
  constrain();
  queueDraw();
});
function pickMapAt(point) {
  const bubble=hitAdvisorGDPBubble(point);
  if (bubble) {
    markAdvisorMapOverride();
    selectRegion(bubble.region.id,true,sharedViewURL(),false,'返回顾问内阁');
    return;
  }
  const air=hitAirRoute(point);
  const urban=hitUrbanCenter(point);
  const target = worldAt(point.x,point.y);
  const railNode=hitRail(point);
  const historical=hitHazard(target.x,target.y);
  const industry=hitIndustryCity(point);
  const facility=hitEnergyPlant(point)??hitKnowledgeSite(point);
  const weather=hitClimate(point);
  const affected=hitImpactArea(target.x,target.y);
  const footprint=hitMining(target.x,target.y);
  const transportPoint=hitTransportPoint(point);
  const object = railNode || footprint || historical || weather || affected || industry || facility || transportPoint ? null : hitCivil(point);
  const cell = object ? null : hexAt(target.x,target.y);
  const region = transportPoint ?? (railNode || footprint || object || cell || historical || weather || affected || industry || facility
    ? null : isTransportPointLayer()?null:findRegion(target.x,target.y));
  if (layer==='freightRoads') openFreightRoad(hitFreightRoad(point));
  else if (layer==='surfaceWater') openWaterPlace(hitSurfaceWater(point));
  else if (air) selectAirRoute(air);
  else if (urban) openUrbanCenter(urban);
  else if (industry) openIndustryCity(industry);
  else if (facility) {
    if (layer==='powerPlants') openEnergyPlant(facility); else openKnowledgeSite(facility);
  }
  else if (weather) openClimateCity(weather);
  else if (affected) focusImpactProvince(affected);
  else if (historical) viewHazardDetail(layer,historical);
  else if (railNode) focusRailCity(railNode.id);
  else if (footprint) openMining(footprint);
  else if (object) openCivilObject(object);
  else if (cell) openHex(cell);
  else if (region && comparingActive() && (!mobile.matches || sidebar.classList.contains('is-open'))) chooseExplorerRegion(region.id);
  else if (region && isPublicServiceLayer(layer) && panelMode==='publicServices') {
    if (!openPublicServiceRegion(region)) selectRegion(region.id);
  }
  else if (region && isKnowledgeLayer(layer) && layer!=='knowledgeSites' && panelMode==='knowledge') {
    if (!openKnowledgeProvince(region)) selectRegion(region.id);
  }
  else if (region && isEnergyLayer(layer) && layer!=='powerPlants' && panelMode==='energy') {
    if (!openEnergyProvince(region)) selectRegion(region.id);
  } else if (region) selectRegion(region.id);
}

function release(event,click) {
  if (!contacts.has(event.pointerId)) return;
  const city=contacts.get(event.pointerId).city;
  if (city && gesture.moved) suppressCityClick=true;
  if (!city && click && contacts.size === 1 && !gesture.moved) {
    const point=pointFor(event);
    if (event.pointerType==='mouse') {
      // A second click cancels selection before it can resize the desktop canvas.
      clearTimeout(mapClickTimer);
      mapClickTimer=setTimeout(()=>pickMapAt(point),320);
    } else pickMapAt(point);
  }
  contacts.delete(event.pointerId);
  resetGesture(true);
  if (!contacts.size) map.classList.remove('dragging');
}
map.addEventListener('pointerup',event => release(event,true));
map.addEventListener('pointercancel',event => release(event,false));
map.addEventListener('lostpointercapture',event => release(event,false));
map.addEventListener('click',event=>{
  if (suppressCityClick && event.detail>0 && event.target.closest('button.city')) {
    event.preventDefault();
    event.stopPropagation();
  }
},true);
map.addEventListener('pointerleave',clearHover);
canvas.addEventListener('keydown',event => {
  if (event.key!=='Enter' || canvas.tabIndex<0) return;
  event.preventDefault();
  if (event.repeat) return;
  const center={x:view.width/2,y:view.height/2};
  const target=worldAt(center.x,center.y);
  if (layer==='airRoutes') {
    selectAirRoute(hitAirRoute(center));
    return;
  }
  if (layer==='freightRoads') {
    openFreightRoad(hitFreightRoad(center));
    return;
  }
  if (layer==='surfaceWater') {
    openWaterPlace(hitSurfaceWater(center));
    return;
  }
  if (layer==='cityIndustry') {
    openIndustryCity(hitIndustryCity(center));
    return;
  }
  if (isUrbanLayer()) {
    openUrbanCenter(hitUrbanCenter(center));
    return;
  }
  if (isPublicServiceLayer(layer)) {
    openPublicServiceRegion(isTransportPointLayer()?hitTransportPoint(center):findRegion(target.x,target.y));
    return;
  }
  if (isKnowledgeLayer(layer)) {
    if (layer==='knowledgeSites'||layer==='universityResearch') openKnowledgeSite(hitKnowledgeSite(center));
    else openKnowledgeProvince(findRegion(target.x,target.y));
    return;
  }
  if (isEnergyLayer(layer)) {
    if (layer==='powerPlants') openEnergyPlant(hitEnergyPlant(center));
    else openEnergyProvince(findRegion(target.x,target.y));
    return;
  }
  if (layer==='climate') {
    openClimateCity(hitClimate(center));
    return;
  }
  if (layer==='disasterCases') {
    const region=hitImpactArea(target.x,target.y);
    if (region) focusImpactProvince(region);
    return;
  }
  if (isHazardLayer()) {
    const record=hitHazard(target.x,target.y);
    if (record) viewHazardDetail(layer,record);
    return;
  }
  if (layer==='mining') {
    const footprint=hitMining(target.x,target.y);
    if (footprint) openMining(footprint);
    return;
  }
  const cell=hexAt(target.x,target.y);
  if (cell) openHex(cell);
});
map.addEventListener('wheel',event => {
  if (!atlas || event.target.closest('button:not(.city),input,summary,form,a,.histogram-bars')) return;
  event.preventDefault();
  const point = pointFor(event);
  const delta = event.deltaMode ? event.deltaY*12 : event.deltaY;
  zoom(Math.exp(-Math.min(220,Math.max(-220,delta))*.0018),point.x,point.y);
}, {passive:false});
map.addEventListener('dblclick',event => {
  if (!atlas || targetIsControl(event)) return;
  const point = pointFor(event);
  clearTimeout(mapClickTimer);
  const world=worldAt(point.x,point.y);
  animateMapCamera(world.x,world.y,view.scale*1.8,point.x,point.y,true);
});

search.addEventListener('focus',lookup);
search.addEventListener('input',lookup);
search.addEventListener('keydown',event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    if (!results.hidden && !cityViewState.active) event.preventDefault();
    closeResults();
    search.blur();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (results.hidden) { lookup(); return; }
    if (!searchMatches.length) return;
    searchIndex = (searchIndex+(event.key === 'ArrowDown' ? 1 : -1)+searchMatches.length)%searchMatches.length;
    updateSearchSelection();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    chooseSearch(results.hidden?-1:searchIndex);
  }
});
results.addEventListener('pointerdown',event => event.preventDefault());
results.addEventListener('click',event => {
  const match = event.target.closest('[data-result]');
  if (match) chooseSearch(Number(match.dataset.result));
});
document.addEventListener('focusin',event => { if (!event.target.closest('.search')) closeResults(); });
document.addEventListener('pointerdown',event => { if (!event.target.closest('.search')) closeResults(); });
const panDirections={w:[0,1],ArrowUp:[0,1],a:[1,0],ArrowLeft:[1,0],
  s:[0,-1],ArrowDown:[0,-1],d:[-1,0],ArrowRight:[-1,0]};
const heldMapKeys=new Set();
const coreMapLayers=['terrain','hex','population','economy','waters'];
let panFrame=0, panTime=0, mapToastTimer=0;

function stopKeyboardPan() {
  heldMapKeys.clear();
  cancelAnimationFrame(panFrame);
  panFrame=panTime=0;
}

function panWithKeyboard(now) {
  let x=0, y=0;
  for (const key of heldMapKeys) {
    x+=panDirections[key][0];
    y+=panDirections[key][1];
  }
  const distance=.42*Math.min(now-panTime,35)/Math.max(1,Math.hypot(x,y));
  view.x+=x*distance;
  view.y+=y*distance;
  panTime=now;
  constrain();
  centerOnResize=true;
  queueDraw();
  panFrame=requestAnimationFrame(panWithKeyboard);
}

function announceMapControl(message) {
  const toast=byId('map-toast');
  toast.textContent=message;
  toast.classList.add('show');
  clearTimeout(mapToastTimer);
  mapToastTimer=setTimeout(()=>toast.classList.remove('show'),1800);
}

function mapKey(event) {
  return event.key.length===1?event.key.toLowerCase():event.key;
}

document.addEventListener('keydown',event => {
  if (!atlas || event.defaultPrevented || event.isComposing) return;
  const key=mapKey(event);
  const dialog=document.querySelector('dialog[open]:modal')??document.querySelector('dialog[open]');
  if (key==='Escape' && dialog?.id==='objects-dialog') {
    event.preventDefault();
    dialog.close();
    byId('objects-button').focus({preventScroll:true});
    return;
  }
  if (key==='k' && (event.ctrlKey||event.metaKey) && !event.altKey && !dialog) {
    event.preventDefault();
    search.focus();
    return;
  }
  if (key==='Escape' && !dialog) {
    if (cityViewState.active) exitCityView();
    else if (!event.target.closest('#search') || results.hidden) closeSheet();
    return;
  }
  const typing=event.target.closest('input,textarea,select,[contenteditable]');
  const about=byId('about');
  if (key==='?' && !typing && !event.altKey && !event.ctrlKey && !event.metaKey && (!dialog||dialog===about)) {
    event.preventDefault();
    if (!event.repeat) {
      if (about.open) about.close();
      else openAlmanac();
    }
    return;
  }
  if (dialog || typing || event.altKey || event.ctrlKey || event.metaKey) return;
  if (key==='c' && !event.shiftKey) {
    event.preventDefault();
    if (!event.repeat) { stopKeyboardPan(); toggleAdvisors(); }
    return;
  }
  if (key==='e' && !event.shiftKey) {
    event.preventDefault();
    if (!event.repeat) { stopKeyboardPan(); toggleExplorer(); }
    return;
  }
  if (Object.hasOwn(panDirections,key)) {
    event.preventDefault();
    heldMapKeys.add(key);
    if (!panFrame) {
      clearTimeout(mapClickTimer);
      cancelMapCamera();
      clearHover();
      strategyCityHover=null;
      panTime=performance.now();
      panFrame=requestAnimationFrame(panWithKeyboard);
    }
    return;
  }
  if (key === '/') { event.preventDefault(); search.focus(); }
  if (key === '+' || key === '=') { event.preventDefault(); zoom(1.35); }
  if (key === '-') { event.preventDefault(); zoom(1/1.35); }
  if (key === '0') { event.preventDefault(); resetNational(); }
  if (key === 'l' && !event.repeat) {
    event.preventDefault();
    const index=coreMapLayers.indexOf(layer);
    const next=index<0?(event.shiftKey?coreMapLayers.length-1:0):index+(event.shiftKey?-1:1);
    markAdvisorMapOverride();
    setLayer(coreMapLayers[(next+coreMapLayers.length)%coreMapLayers.length]);
  }
  if (key === 'r' && !event.repeat) {
    markAdvisorMapOverride();
    strategyObjectsHidden=!strategyObjectsHidden;
    if (!strategyObjectsHidden && !civil.data && !civil.error) initializeCivil();
    updateObjectButton();
    clearHover();
    announceMapControl(strategyObjectsHidden?'地图设施已隐藏':'地图设施已显示');
    queueDraw();
  }
});
document.addEventListener('keyup',event=>{
  heldMapKeys.delete(mapKey(event));
  if (!heldMapKeys.size) stopKeyboardPan();
});
document.addEventListener('focusin',event=>{
  if (event.target.closest('input,textarea,select,[contenteditable],dialog')) stopKeyboardPan();
});
window.addEventListener('blur',stopKeyboardPan);
byId('minimap').addEventListener('click',event => {
  if (!atlas || !mini.scale) return;
  if (event.detail === 0) { resetNational(); return; }
  const bounds = miniCanvas.getBoundingClientRect();
  centerAt((event.clientX-bounds.left-mini.x)/mini.scale,(event.clientY-bounds.top-mini.y)/mini.scale,Math.max(view.scale,view.min*1.65));
});
byId('home').addEventListener('click',resetNational);
byId('fit').addEventListener('click',resetNational);
byId('zoom-in').addEventListener('click',() => zoom(1.4));
byId('legend').addEventListener('click',event=>{
  const metric=event.target.closest('[data-hex-metric]')?.dataset.hexMetric;
  if (!metric || hexView.metric===metric) return;
  markAdvisorMapOverride();
  setHexMetric(metric);
  byId('themes').classList.toggle('theme-active',metric==='crop');
  byId('legend').querySelector(`[data-hex-metric="${metric}"]`)?.focus({preventScroll:true});
});
byId('zoom-out').addEventListener('click',() => zoom(1/1.4));
byId('close-sheet').addEventListener('click',closeSheet);
byId('help').addEventListener('click',()=>openAlmanac());
byId('sources').addEventListener('click',()=>openAlmanac('sources'));
document.querySelectorAll('[data-layer]').forEach(button => {
  button.addEventListener('click',() => {
    if (!atlas) return;
    markAdvisorMapOverride();
    setLayer(button.dataset.layer);
  });
});
document.querySelectorAll('[data-panel]').forEach(button => {
  button.addEventListener('click',() => {
    if (!atlas) return;
    if (button.dataset.panel==='explorer' && !advisorCouncilVisible()) explorer.mode='compare';
    showPanel(button.dataset.panel);
  });
});
document.addEventListener('click',event => {
  const dialog=event.target;
  if (dialog?.tagName!=='DIALOG' || !dialog.open || dialog.id==='objects-dialog') return;
  const rect=dialog.getBoundingClientRect();
  if (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) {
    dialog.close();
  }
});
byId('toggle-cities').addEventListener('click',event => {
  citiesOn = !citiesOn;
  event.currentTarget.setAttribute('aria-pressed',String(citiesOn));
  updateObjectButton();
  queueDraw();
});
byId('region-overview').addEventListener('click',() => {
  if (!atlas) return;
  markAdvisorMapOverride();
  geography.level='province';
  geography.parent=null;
  selected=null;
  cityArchive.previous=null;
  cityArchive.returnView=null;
  cityArchive.returnLabel=null;
  refreshActiveRegions();
  fit();
  if (!indicatorSpecs[layer] || isTransportPointLayer()) setLayer('population',{render:false});
  geography.rankingLayer=layer;
  reportState.scope='province';
  reportState.mode='size';
  showPanel('ranking');
});
byId('map-ranking').addEventListener('click',() => { if (atlas) showPanel('ranking'); });
byId('mobile-ranking').addEventListener('click',() => { if (atlas) showPanel('ranking'); });
document.querySelectorAll('[data-national]').forEach(button=>button.addEventListener('click',()=>{
  if (!atlas) return;
  markAdvisorMapOverride();
  if (geography.parent || geography.level==='county') {
    geography.parent=null;
    if (geography.level==='county') geography.level='province';
    refreshActiveRegions();
    fit();
  }
  setLayer(button.dataset.national);
  showPanel('ranking');
}));
function showTouchHint() {
  map.querySelector('.map-heading p').innerHTML = touchHelp.matches ? '拖动探索 <i></i> 双指缩放' : '拖动探索 <i></i> 滚动缩放';
}
showTouchHint();
touchHelp.addEventListener('change',showTouchHint);

const terrainImage = new Image();
const reliefEntry = webAsset('relief');
const reliefData = embeddedAsset(reliefEntry);
terrainImage.src = reliefData ? 'data:image/webp;base64,'+reliefData.textContent : webAssetURL(reliefEntry);
const atlasData = loadWebData('atlas');
const adminData = loadWebData('regions-index');
activateHex();
Promise.all([atlasData,terrainImage.decode(),adminData]).then(([data,,regions]) => setup(data,terrainImage,regions)).catch(error => {
  byId('load-status').textContent = '地图载入失败，请刷新页面重试。';
  console.error(error);
});
