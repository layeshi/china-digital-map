'use strict';

const hexView={data:null,levels:[],level:null,hover:null,selected:null,load:null,
  metric:'elevation',population:null,populationRows:new Map(),populationLoading:null,populationError:false};
const hexPalette=[
  ['#8cb19d','低于 100 米'],['#849867','100–500 米'],['#a7a16d','500–1,500 米'],
  ['#b49674','1,500–3,000 米'],['#bcb3a0','3,000 米及以上'],['#535e60','无高程样本']
];
const hexPopulationPalette=[
  ['#345155','低于 10 人/平方公里'],['#4b7065','10–50'],['#718f62','50–200'],
  ['#abb06d','200–1,000'],['#e0cd8b','1,000 及以上'],['#535e60','无人口样本']
];

function activateHexPopulation({quiet=false}={}) {
  if (hexView.population || hexView.populationLoading) return;
  hexView.populationError=false;
  hexView.populationLoading=loadGzipData('offline-hex-population','assets/hex-population.bin?v=38').then(data=>{
    if (data.version!==1 || data.year!==2020) throw new Error('未知人口格网格式');
    hexView.population=data;
    for (const level of data.levels) {
      const rows=new Map();
      for (const entry of level.cells) {
        if (!rows.has(entry[1])) rows.set(entry[1],new Map());
        rows.get(entry[1]).set(entry[0],entry);
      }
      hexView.populationRows.set(level.spacingKm,rows);
    }
    if (layer==='hex') updateLegend();
    queueDraw();
  }).catch(error=>{
    hexView.populationError=true;
    hexView.populationLoading=null;
    if (layer==='hex') updateLegend();
    if (!quiet) console.error(error);
  });
}

function hexLegendStatus() {
  if (!hexView.data) return '正在载入六角格';
  if (hexView.metric==='population' && !hexView.population) {
    return hexView.populationError?'人口格网载入失败 · 可切换后重试':'正在载入人口格网';
  }
  if (hexView.metric==='crop' && !cropView.data) return cropView.error?'作物格网载入失败':`正在载入 ${cropView.year} 年作物格网`;
  const name=hexView.metric==='crop'?`${cropView.year} 年 ${cropName()}${cropMeasures[cropView.measure].name}估计`
    :hexView.metric==='population'?'2020 年估算人口密度':'平均海拔';
  return `${name} · 约 ${hexResolution().spacingKm} 公里格点间距`;
}

function populationDensity(entry) {
  return entry?.[4]>0 ? entry[2]/entry[4] : null;
}

function activateHex() {
  if (hexView.load) return;
  hexView.load=loadGzipData('offline-hex','assets/hex-terrain.bin').then(data=>{
    if (data.version!==1) throw new Error('未知地形数据格式');
    hexView.data=data;
    hexView.levels=data.levels.map(level=>{
      const rows=new Map();
      for (const row of level.cells) {
        if (!rows.has(row[1])) rows.set(row[1],new Map());
        rows.get(row[1]).set(row[0],row);
      }
      return {...level,rows};
    });
    if (layer==='hex') updateLegend();
    queueDraw();
  }).catch(()=>{
    hexView.load=null;
    if (layer==='hex') byId('hex-spacing').textContent='六角格载入失败 · 切换图层后重试';
  });
}

function hexResolution() {
  const minimum=view.width<550?20:17;
  return hexView.levels.findLast(level=>level.spacing*view.scale>=minimum) ?? hexView.levels[0];
}

function hexCorners(out,level,q,r) {
  const [ox,oy]=hexView.data.origin;
  const x=ox+level.spacing*(q+r/2);
  const y=oy+level.spacing*Math.sqrt(3)*r/2;
  const h=level.spacing/2;
  const radius=level.spacing/Math.sqrt(3);
  out.moveTo(x,y-radius);
  out.lineTo(x+h,y-radius/2);
  out.lineTo(x+h,y+radius/2);
  out.lineTo(x,y+radius);
  out.lineTo(x-h,y+radius/2);
  out.lineTo(x-h,y-radius/2);
  out.closePath();
}

function hexColorGeometry(level,viewport) {
  const isPopulation=hexView.metric==='population';
  const crop=hexView.metric==='crop'?cropDistribution(level):null;
  const palette=crop?.items??(isPopulation?hexPopulationPalette:hexPalette);
  const limits=isPopulation?[10,50,200,1000]:[100,500,1500,3000];
  const population=hexView.populationRows.get(level.spacingKm);
  const cropRows=crop?cropView.levels.get(level.spacingKm)?.rows:null;
  const bins=palette.map(()=>new Path2D());
  const ox=hexView.data.origin[0];

  function add(q,r,entry) {
    if (crop) {
      const value=cropValue(cropRows?.get(r)?.get(q)?.[3],crop.index);
      hexCorners(bins[cropBin(value,crop)],level,q,r);
      return;
    }
    const value=isPopulation?populationDensity(population?.get(r)?.get(q)):entry[2];
    const threshold=value==null?-1:limits.findIndex(limit=>value<limit);
    const bin=value==null?5:threshold===-1?4:threshold;
    hexCorners(bins[bin],level,q,r);
  }

  if (!viewport) {
    for (const entry of level.cells) add(entry[0],entry[1],entry);
  } else {
    for (let r=viewport.firstR;r<=viewport.lastR;r++) {
      const row=level.rows.get(r);
      if (!row) continue;
      const firstQ=Math.floor((viewport.left-ox)/level.spacing-r/2)-1;
      const lastQ=Math.ceil((viewport.right-ox)/level.spacing-r/2)+1;
      for (let q=firstQ;q<=lastQ;q++) {
        const entry=row.get(q);
        if (entry) add(q,r,entry);
      }
    }
  }
  return {palette,bins};
}

function drawHexTerrain() {
  if (layer!=='hex' || !hexView.data) return;
  const level=hexResolution();
  if (hexView.level!==level) {
    hexView.level=level;
    hexView.hover=null;
    if (hexView.metric==='crop') updateLegend();
    else byId('hex-spacing').textContent=hexLegendStatus();
  }
  const [,oy]=hexView.data.origin;
  const {x,y,scale,width,height}=view;
  const stride=level.spacing*Math.sqrt(3)/2;
  const firstR=Math.floor((-y/scale-oy)/stride)-1;
  const lastR=Math.ceil(((height-y)/scale-oy)/stride)+1;
  const {palette,bins}=hexColorGeometry(level,{firstR,lastR,left:-x/scale,right:(width-x)/scale});
  context.save();
  context.clip(countryPath,'evenodd');
  context.lineWidth=.65/scale;
  context.strokeStyle='#27392bb0';
  bins.forEach((path,index)=>{
    context.globalAlpha=.74;
    context.fillStyle=palette[index][0];
    context.fill(path);
    context.globalAlpha=1;
    context.stroke(path);
  });
  const highlighted=hexView.hover ?? hexView.selected;
  if (highlighted?.level===level) {
    const path=new Path2D();
    hexCorners(path,level,highlighted.entry[0],highlighted.entry[1]);
    context.strokeStyle='#fff0ba';
    context.lineWidth=1.8/scale;
    context.fillStyle='#fff0ba35';
    context.fill(path);
    context.stroke(path);
  }
  context.restore();
}

function hexAt(x,y) {
  return layer==='hex'?hexCellAt(x,y,hexView.level):null;
}

function terrainHexAt(x,y) {
  return hexView.data?hexCellAt(x,y,terrainArt.getLevel()):null;
}

function hexCellAt(x,y,level) {
  if (!level || y<0 || y>(geography.parent?1040:atlas.height) ||
      x<0 || x>atlas.width || !context.isPointInPath(countryPath,x,y,'evenodd')) return null;
  const [ox,oy]=hexView.data.origin;
  const rf=(y-oy)*2/(level.spacing*Math.sqrt(3));
  const qf=(x-ox)/level.spacing-rf/2;
  const sf=-rf-qf;
  let q=Math.round(qf), r=Math.round(rf);
  const s=Math.round(sf);
  const qError=Math.abs(q-qf), rError=Math.abs(r-rf), sError=Math.abs(s-sf);
  if (qError>rError && qError>sError) q=-r-s;
  else if (rError>sError) r=-q-s;
  const entry=level.rows.get(r)?.get(q);
  return entry ? {entry,level} : null;
}

function terrainHexReadout({entry}) {
  const [,,elevation,samples,forest,crops,built,water,cover]=entry;
  const parts=[];
  if (samples>0 && Number.isFinite(elevation)) parts.push(`海拔 ${detailFormat.format(elevation)} 米`);
  if (cover>0) {
    const cells=[['林地',forest],['耕地',crops],['城市用地',built],['水面',water]];
    if (cells.every(([,value])=>Number.isFinite(value))) {
      const rest=100-cells.reduce((total,[,value])=>total+value,0);
      if (rest>0) cells.push(['其他地表',rest]);
    }
    parts.push(...cells.filter(([,value])=>Number.isFinite(value)&&value>0).sort((a,b)=>b[1]-a[1])
      .slice(0,2).map(([name,value])=>`${name} ${value}%`));
  }
  return parts.join(' · ')||'暂无格点样本';
}

function hoverHex(cell) {
  if (hexView.hover?.entry===cell?.entry) return;
  hexView.hover=cell;
  queueDraw();
}
function hexTooltip(cell) {
  const {entry,level}=cell;
  if (hexView.metric==='crop') return cropHexTooltip(entry,level);
  if (hexView.metric==='population') {
    const population=hexView.populationRows.get(level.spacingKm)?.get(entry[1])?.get(entry[0]);
    const density=populationDensity(population);
    return `${level.spacingKm} 公里格点 · ${density==null?'暂无人口样本':`估算密度 ${detailFormat.format(density)} 人/平方公里`}`;
  }
  return `${level.spacingKm} 公里格点 · ${entry[2]==null?'暂无高程样本':`平均海拔 ${detailFormat.format(entry[2])} 米`}`;
}
function openHex(cell) {
  const {entry,level}=cell;
  const [q,r,elevation,dem,forest,crops,built,water,cover,,clip]=entry;
  hexView.selected=cell;
  const fraction=value=>value==null?'暂无样本':value+'%';
  const rest=cover?100-forest-crops-built-water:null;
  const population=hexView.populationRows.get(level.spacingKm)?.get(r)?.get(q);
  const estimated=hexView.metric==='population'?`<h3>2020 年栅格估计</h3>
    ${population?`<dl class="detail-lines">
      <div><dt>估算人口</dt><dd>约 ${profilePopulation.format(population[2])} 人</dd></div>
      <div><dt>样本面积人口密度</dt><dd>${detailFormat.format(populationDensity(population))} 人/平方公里</dd></div>
      <div><dt>有效像元</dt><dd>${profilePopulation.format(population[3])} 个</dd></div>
      <div><dt>有效像元面积</dt><dd>${detailFormat.format(population[4])} 平方公里</dd></div></dl>`
      :'<p>此格暂无已匹配的人口样本。</p>'}
    <p>采用 WorldPop 约 1 公里 2020 年人口估计，按有效像元中心归入格点。人口密度按所纳入的有效像元面积计算，区划普查指标在“人口”图层查看。</p>
    <ul class="metric-sources">${sourceMarkup(atlasSources.worldpop)}</ul>`:'';
  byId('hex-details-title').textContent=`约 ${level.spacingKm} 公里六角格`;
  const ratios=[['林地',forest],['耕地',crops],['城市用地',built],['水面',water],['其他地表',rest]];
  byId('hex-details-content').innerHTML=`${hexView.metric==='crop'?cropHexDetails(q,r,level):estimated}<dl class="detail-lines">
    <div><dt>格点编号</dt><dd>${q}，${r}</dd></div>
    <div><dt>平均海拔</dt><dd>${elevation==null?'暂无样本':detailFormat.format(elevation)+' 米'}</dd></div>
    <div><dt>高程栅格样本</dt><dd>${dem} 个</dd></div>
    <div><dt>地表覆盖样本</dt><dd>${cover} 个</dd></div>
    <div><dt>绘图范围内占格面积</dt><dd>${clip}%</dd></div>
    ${ratios.map(([name,value])=>`<div><dt>${name}</dt><dd>${fraction(value)}</dd></div>`).join('')}
    </dl><p>地表比例按格内有效遥感像元面积估算，约 ${level.spacingKm} 公里指投影上的格点间距。格内统计使用数字高程和 2020 年土地覆盖样本。</p>
    <ul class="metric-sources">${sourceMarkup(atlasSources.elevation)}${sourceMarkup(atlasSources.land)}</ul>`;
  if (!byId('hex-details').open) byId('hex-details').showModal();
  queueDraw();
}

function setHexMetric(metric) {
  hexView.metric=metric;
  if (metric==='population') activateHexPopulation();
  if (metric==='crop') activateCrops();
  if (layer==='hex') {
    updateLegend();
    queueDraw();
  }
}
