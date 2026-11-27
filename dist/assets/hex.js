'use strict';

const hexView={data:null,levels:[],level:null,hover:null,selected:null,load:null};
const hexPalette=[
  ['#8cb19d','低于 100 米'],['#849867','100–500 米'],['#a7a16d','500–1,500 米'],
  ['#b49674','1,500–3,000 米'],['#bcb3a0','3,000 米及以上'],['#535e60','无高程样本']
];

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

function drawHexTerrain() {
  if (layer!=='hex' || !hexView.data) return;
  const level=hexResolution();
  if (hexView.level!==level) {
    hexView.level=level;
    hexView.hover=null;
    byId('hex-spacing').textContent=`平均海拔 · 约 ${level.spacingKm} 公里格点间距`;
  }
  const [ox,oy]=hexView.data.origin;
  const {x,y,scale,width,height}=view;
  const stride=level.spacing*Math.sqrt(3)/2;
  const firstR=Math.floor((-y/scale-oy)/stride)-1;
  const lastR=Math.ceil(((height-y)/scale-oy)/stride)+1;
  const bins=hexPalette.map(()=>new Path2D());
  for (let r=firstR;r<=lastR;r++) {
    const row=level.rows.get(r);
    if (!row) continue;
    const firstQ=Math.floor((-x/scale-ox)/level.spacing-r/2)-1;
    const lastQ=Math.ceil(((width-x)/scale-ox)/level.spacing-r/2)+1;
    for (let q=firstQ;q<=lastQ;q++) {
      const entry=row.get(q);
      if (!entry) continue;
      const elevation=entry[2];
      const bin=elevation==null?5:elevation<100?0:elevation<500?1:elevation<1500?2:elevation<3000?3:4;
      hexCorners(bins[bin],level,q,r);
    }
  }
  context.save();
  context.clip(countryPath,'evenodd');
  context.lineWidth=.65/scale;
  context.strokeStyle='#27392bb0';
  bins.forEach((path,index)=>{
    context.globalAlpha=.74;
    context.fillStyle=hexPalette[index][0];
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
  if (layer!=='hex' || !hexView.level || y<0 || y>(geography.parent?1040:atlas.height) ||
      x<0 || x>atlas.width || !context.isPointInPath(countryPath,x,y,'evenodd')) return null;
  const level=hexView.level;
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

function hoverHex(cell) {
  if (hexView.hover?.entry===cell?.entry) return;
  hexView.hover=cell;
  queueDraw();
}
function hexTooltip(cell) {
  const {entry,level}=cell;
  return `${level.spacingKm} 公里格点 · ${entry[2]==null?'暂无高程样本':`平均海拔 ${detailFormat.format(entry[2])} 米`}`;
}
function openHex(cell) {
  const {entry,level}=cell;
  const [q,r,elevation,dem,forest,crops,built,water,cover,,clip]=entry;
  hexView.selected=cell;
  const fraction=value=>value==null?'暂无样本':value+'%';
  const rest=cover?100-forest-crops-built-water:null;
  byId('hex-details-title').textContent=`约 ${level.spacingKm} 公里六角格`;
  const ratios=[['林地',forest],['耕地',crops],['城市用地',built],['水面',water],['其他地表',rest]];
  byId('hex-details-content').innerHTML=`<dl class="detail-lines">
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
