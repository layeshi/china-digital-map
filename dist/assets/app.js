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
const view = {width: 0, height: 0, ratio: 1, scale: 1, min: 1, max: 5, x: 0, y: 0};
const countryView = {left: 44, right: 922, top: 25, bottom: 751};

const layers = {
  terrain: {title:'六角地形图', legend:'地形示意', items:[
    ['#688348','平原'], ['#496c49','丘陵'], ['#ab8d58','干旱盆地'], ['#928564','山地高原'], ['#c9bfa4','高山']]},
  population: {title:'常住人口分布', legend:'省级常住人口 · 2020', property:'pop',
    breaks:[20e6,40e6,65e6,90e6], items:[['#344747','＜2,000万'],['#476455','2,000–4,000万'],['#63865e','4,000–6,500万'],
      ['#96a769','6,500–9,000万'],['#ced691','≥9,000万'],['#666f69','暂无数据']]},
  economy: {title:'地区生产总值分布', legend:'省级生产总值 · 2024', property:'gdp',
    breaks:[15000,30000,50000,85000], items:[['#514641','＜1.5万亿元'],['#786048','1.5–3万亿元'],
      ['#9c754d','3–5万亿元'],['#c3935d','5–8.5万亿元'],['#ebba76','≥8.5万亿元'],['#666f69','暂无数据']]},
  waters: {title:'主要河流与湖泊', legend:'水系图例', items:[['#7bccdd','主要河流'], ['#4e8790','其他收录河流'], ['#54b5be','湖泊']]}
};

let atlas;
let relief;
let provinceOf;
let countryPath;
let gridPath;
let majorRivers;
let minorRivers;
let lakes;
let selected;
let hovered;
let layer = 'terrain';
let panelMode = 'details';
let ranking = 'pop';
let citiesOn = true;
let pendingFrame = 0;
let searchMatches = [];
let searchIndex = 0;
let centerOnResize = null;
const number = new Intl.NumberFormat('zh-CN', {maximumFractionDigits:1,minimumFractionDigits:1});

function setup(data, image) {
  atlas = data;
  relief = image;
  provinceOf = new Map(data.provinces.map(p => [p.id,p]));
  for (const province of data.provinces) province.shape = new Path2D(province.path);
  countryPath = new Path2D(data.country);
  gridPath = new Path2D(data.graticule.join(' '));
  majorRivers = new Path2D(data.rivers.filter(r => r.major).map(r => r.p).join(' '));
  minorRivers = new Path2D(data.rivers.filter(r => !r.major).map(r => r.p).join(' '));
  lakes = new Path2D(data.lakes.join(' '));
  data.cities.forEach((city,index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `city${city.rank > 1 ? ' secondary' : ''}`;
    button.setAttribute('aria-label',city.name);
    button.innerHTML = `<span class="city-label">${city.name === '北京' ? '<span class="capital" aria-hidden="true">★</span>' : ''}${city.name}</span><span aria-hidden="true" class="city-marker"></span>`;
    button.addEventListener('click', () => select('city',index));
    labelLayer.append(button);
    city.button = button;
    city.labelWidth = city.name.length*13 + 16 + (city.name === '北京' ? 13 : 0);
  });

  selected = {type:'city',index:0};
  setLayer('terrain');
  renderPanel();
  resize();
  drawSouth();
  new ResizeObserver(resize).observe(map);
  new ResizeObserver(queueDraw).observe(byId('minimap'));
  mobile.addEventListener('change', () => { closeSheet(); queueDraw(); });
  byId('load-status').hidden = true;
}

function resize() {
  const width = map.clientWidth;
  const height = map.clientHeight;
  if (!width || !height || (width === view.width && height === view.height)) return;

  const last = view.width && centerOnResize ? worldAt(view.width/2,view.height/2) : null;
  const multiplier = view.scale / view.min;
  view.width = width;
  view.height = height;
  view.ratio = Math.min(devicePixelRatio || 1,2);
  canvas.width = Math.round(width*view.ratio);
  canvas.height = Math.round(height*view.ratio);

  const narrow = width <= 600;
  const horizontal = width - (narrow ? 28 : 75);
  const vertical = height - (narrow ? 185 : 76);
  view.min = Math.min(horizontal/(countryView.right-countryView.left), Math.max(140,vertical)/(countryView.bottom-countryView.top));
  view.max = view.min * (narrow ? 10 : 7);
  if (last) {
    view.scale = Math.min(view.max,view.min * multiplier);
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
    if (view.width && view.height) draw();
  });
}

function worldAt(x,y) {
  return {x:(x-view.x)/view.scale,y:(y-view.y)/view.scale};
}

function fit() {
  if (!atlas || !view.width) return;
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
  const x = Math.min(1000,Math.max(34,center.x));
  const y = Math.min(800,Math.max(7,center.y));
  view.x = view.width/2-x*view.scale;
  view.y = view.height/2-y*view.scale;
}
function centerAt(x,y,scale) {
  view.scale = Math.max(view.min,Math.min(view.max,scale));
  view.x = view.width*.5-x*view.scale;
  view.y = view.height*(mobile.matches && sidebar.classList.contains('is-open') ? .24 : .47)-y*view.scale;
  centerOnResize = true;
  clearHover();
  queueDraw();
}
function zoom(factor,x = view.width/2,y = view.height/2) {
  if (!atlas) return;
  const point = worldAt(x,y);
  view.scale = Math.max(view.min,Math.min(view.max,view.scale*factor));
  view.x = x-point.x*view.scale;
  view.y = y-point.y*view.scale;
  constrain();
  centerOnResize = true;
  clearHover();
  queueDraw();
}

function regionColor(region, config) {
  const value = region[config.property];
  if (value == null) return config.items.at(-1)[0];
  const index = config.breaks.findIndex(limit => value < limit);
  return config.items[index < 0 ? config.breaks.length : index][0];
}

function draw() {
  const {width,height,ratio,scale,x,y} = view;
  context.setTransform(ratio,0,0,ratio,0,0);
  context.fillStyle = '#14272d';
  context.fillRect(0,0,width,height);
  context.translate(x,y);
  context.scale(scale,scale);
  context.imageSmoothingEnabled = true;
  context.drawImage(relief,0,0,atlas.width,atlas.height);
  context.save();
  context.beginPath();
  context.rect(0,0,atlas.width,atlas.height);
  context.clip();
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.lineWidth = .7/scale;
  context.setLineDash([1.2/scale,3.9/scale]);
  context.strokeStyle = '#bfccad29';
  context.stroke(gridPath);
  context.setLineDash([]);

  if (layers[layer].property) {
    context.globalAlpha = .85;
    for (const province of atlas.provinces) {
      context.fillStyle = regionColor(province,layers[layer]);
      context.fill(province.shape,'evenodd');
    }
    context.globalAlpha = 1;
  }
  if (layer === 'waters') {
    context.fillStyle = '#142b33a8';
    context.fill(countryPath,'evenodd');
    context.fillStyle = '#4fb5bd';
    context.fill(lakes,'evenodd');
  }

  context.strokeStyle = '#729fa12c';
  context.lineWidth = .7/scale;
  context.stroke(majorRivers);
  context.save();
  context.clip(countryPath,'evenodd');
  context.strokeStyle = layer === 'waters' ? '#528e99b5' : '#42969e70';
  context.lineWidth = (layer === 'waters' ? 1.05 : .63)/scale;
  context.stroke(minorRivers);
  context.strokeStyle = layer === 'waters' ? '#7bd1df' : '#79b8b2b0';
  context.lineWidth = (layer === 'waters' ? 1.75 : .96)/scale;
  context.stroke(majorRivers);
  context.restore();

  for (const province of atlas.provinces) {
    context.strokeStyle = layers[layer].property ? '#334237c0' : '#2639269c';
    context.lineWidth = .95/scale;
    context.stroke(province.shape);
  }
  context.strokeStyle = layer === 'waters' ? '#c0ccae' : '#d6c798b8';
  context.lineWidth = 1.24/scale;
  context.stroke(countryPath);

  if (hovered) {
    context.fillStyle = '#f7eed01c';
    context.fill(hovered.shape,'evenodd');
    context.strokeStyle = '#f4df95dc';
    context.lineWidth = 1.7/scale;
    context.stroke(hovered.shape);
  }
  if (selected?.type === 'province') {
    const province = atlas.provinces[selected.index];
    context.fillStyle = '#ffe5a022';
    context.fill(province.shape,'evenodd');
    context.strokeStyle = '#ffe2a3';
    context.lineWidth = 2/scale;
    context.stroke(province.shape);
  }

  context.restore();
  context.setTransform(ratio,0,0,ratio,0,0);
  drawCaptions();
  context.setTransform(1,0,0,1,0,0);
  drawCityMarkers();
  drawMini();
  updateScale();
}

function drawCaptions() {
  const {scale,x,y,width} = view;
  const small = width < 600;
  const geographic = layer === 'terrain' || layer === 'waters';
  const labels = geographic ? atlas.landmarks : atlas.provinces.map(p => [p.short,p.x,p.y,0]);
  const size = small ? 10 : 13;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `600 ${size}px "Songti SC","Noto Serif CJK SC",serif`;
  for (const [index,[name,px,py,angle]] of labels.entries()) {
    if (small && scale < view.min*1.6 && geographic && ![1,2,7,8,13,15].includes(index)) continue;
    if (!geographic && scale < view.min*1.25 && ['北京','天津','上海','香港','澳门','宁夏'].includes(name)) continue;

    context.save();
    context.translate(x+px*scale,y+py*scale);
    context.rotate(angle*Math.PI/180);
    const sea = geographic && index >= 13;
    context.strokeStyle = sea ? '#13282bc1' : '#1b251f92';
    context.fillStyle = sea ? '#9bbeb9a6' : '#eee9bcbd';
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
      context.strokeText(name,px,py);
      context.fillText(name,px,py);
    }
  }
}

function drawCityMarkers() {
  const {scale,x,y,width,height} = view;
  const small = width < 600;
  const selectedCity = selected?.type === 'city' ? atlas.cities[selected.index] : null;
  const candidates = atlas.cities.filter(city => city !== selectedCity).sort((a,b) => a.rank-b.rank);
  if (selectedCity) candidates.unshift(selectedCity);
  const occupied = [];
  for (const city of candidates) {
    const px = x+city.x*scale;
    const py = y+city.y*scale;
    const visible = citiesOn && px > 5 && px < width-5 && py > 12 && py < height-18;
    city.button.hidden = !visible;
    if (!visible) continue;
    const isSelected = city === selectedCity;
    city.button.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-50%)`;
    city.button.classList.toggle('selected',isSelected);
    const half = city.labelWidth*(small?.36:.5);
    const rect = {l:px-half,r:px+half,t:py-28,b:py-6};
    const caption = isSelected || (city.rank === 1 || scale > view.min*(small ? 1.8 : 1.12))
      && !occupied.some(a => rect.l < a.r && rect.r > a.l && rect.t < a.b && rect.b > a.t);
    city.button.classList.toggle('dot-only',!caption);
    if (caption) occupied.push(rect);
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

const mini = {scale:0,x:0,y:0};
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
  ctx.fillStyle = '#14282d';
  ctx.fillRect(0,0,width,height);
  mini.scale = Math.min((width-8)/atlas.width,(height-5)/atlas.height);
  mini.x = (width-atlas.width*mini.scale)/2;
  mini.y = (height-atlas.height*mini.scale)/2;
  ctx.drawImage(relief,mini.x,mini.y,atlas.width*mini.scale,atlas.height*mini.scale);
  const first = worldAt(0,0);
  const last = worldAt(view.width,view.height);
  const left = Math.max(0,first.x);
  const top = Math.max(0,first.y);
  const right = Math.min(atlas.width,last.x);
  const bottom = Math.min(atlas.height,last.y);
  ctx.strokeStyle = '#e1d6a3';
  ctx.lineWidth = 1;
  ctx.strokeRect(mini.x+left*mini.scale,mini.y+top*mini.scale,(right-left)*mini.scale,(bottom-top)*mini.scale);
  const active = selected && (selected.type === 'city' ? atlas.cities[selected.index] : atlas.provinces[selected.index]);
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
  ctx.fillStyle = '#1b3a44';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle = '#53614a';
  ctx.strokeStyle = '#9da885';
  ctx.lineWidth = 1;
  for (const ring of atlas.southernCoast) {
    ctx.beginPath();
    ring.forEach((point,i) => i ? ctx.lineTo(...pixel(...point)) : ctx.moveTo(...pixel(...point)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = '#92afaa38';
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
  ctx.fillStyle = '#dbcc95';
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
  const spec = layers[layer];
  byId('map-kicker').textContent = spec.title;
  byId('legend').innerHTML = `<strong>${spec.legend}</strong><div class="swatches">${spec.items.map(([color,label]) =>
    `<span class="swatch"><i style="--swatch:${color}"></i>${label}</span>`).join('')}</div>`;
}
function setLayer(next) {
  layer = next;
  if (next === 'economy' || next === 'population') {
    ranking = next === 'economy' ? 'gdp' : 'pop';
    if (panelMode === 'ranking') renderPanel();
  }
  document.querySelectorAll('[data-layer]').forEach(button =>
    button.setAttribute('aria-pressed',String(button.dataset.layer === layer)));
  updateLegend();
  queueDraw();
}
function closeSheet() {
  sidebar.classList.remove('is-open');
  document.body.classList.remove('sheet-open');
}
function showPanel(mode,open = true) {
  panelMode = mode;
  document.querySelectorAll('[data-panel]').forEach(button =>
    button.setAttribute('aria-pressed',String(button.dataset.panel === mode)));
  renderPanel();
  if (open && mobile.matches) {
    sidebar.classList.add('is-open');
    document.body.classList.add('sheet-open');
  }
}
function select(type,index,locate = false) {
  if (!atlas) return;
  selected = {type,index};
  clearHover();
  showPanel('details');
  const entry = (type === 'city' ? atlas.cities : atlas.provinces)[index];
  if (locate || mobile.matches) {
    let scale = locate ? Math.max(view.scale,view.min*(type === 'city' ? 2.65 : 1.85)) : view.scale;
    if (type === 'province' && locate) {
      const [left,top,right,bottom] = entry.bounds;
      const boundsFit = Math.min(view.width*.61 / Math.max(25,right-left),view.height*.5 / Math.max(25,bottom-top));
      scale = Math.max(view.min,Math.min(view.min*3.25,boundsFit));
      if (entry.id === 460000) scale = view.min*2.5;
    }
    centerAt(entry.x,entry.y,scale);
  }
  queueDraw();
}
function renderPanel() {
  if (!atlas) return;
  panelBody.scrollTop = 0;
  if (panelMode === 'ranking') {
    const list = atlas.provinces.filter(entry => entry[ranking] != null).sort((a,b) => b[ranking]-a[ranking]);
    const mode = ranking === 'pop';
    panelBody.innerHTML = `<div class="ranking-switch" aria-label="排行指标"><button type="button" data-rank="pop" aria-pressed="${mode}">常住人口</button><button type="button" data-rank="gdp" aria-pressed="${!mode}">生产总值</button></div>
      <p class="ranking-note">${mode ? '2020 年人口普查' : '2024 年生产总值 · 初步核算'} · 大陆 31 个省级地区</p>
      <ol class="rank-list">${list.map((entry,i) => `<li><button type="button" data-province="${entry.id}">
        <span class="rank-index">${String(i+1).padStart(2,'0')}</span><span>${entry.short}</span>
        <span class="rank-value">${number.format(mode ? entry.pop/10000 : entry.gdp)} ${mode ? '万人' : '亿元'}</span>
        <span class="rank-bar" style="--value:${entry[ranking]/list[0][ranking]*78}%"></span></button></li>`).join('')}</ol>`;
    return;
  }
  const city = selected.type === 'city' ? atlas.cities[selected.index] : null;
  const province = city ? provinceOf.get(city.region) : atlas.provinces[selected.index];
  const same = city?.name === province.short;
  const title = city?.name || province.name;
  const kind = city?.kind || (province.name.endsWith('自治区') ? '自治区' :
    province.name.endsWith('特别行政区') ? '特别行政区' : province.name.endsWith('市') ? '直辖市' : '省级地区');
  const cities = atlas.cities.filter(city => city.region === province.id);
  const metrics = province.pop != null ? `<div class="metrics">
        <div class="metric"><span class="metric-name">${icon('users')}常住人口</span><strong>${number.format(province.pop/10000)}<span>万人</span></strong><small>2020 年普查</small></div>
        <div class="metric"><span class="metric-name">${icon('coins')}地区生产总值</span><strong>${number.format(province.gdp)}<span>亿元</span></strong><small>2024 年 · 初步核算</small></div>
      </div>` : '<p class="no-stat">本图人口和经济统计的口径覆盖大陆 31 个省级地区。</p>';
  panelBody.innerHTML = `<div class="place-hero"><span class="kind">${kind}</span><h2 class="${title.length > 5 ? 'long-name' : ''}">${title}</h2><svg class="hero-icon" aria-hidden="true"><use href="#i-${city?.name === '北京' ? 'building' : city ? 'pins' : 'map'}"/></svg></div>
    ${city ? `<p class="place-intro">${city.note}</p>` : '<p class="place-intro">点击下方城市，查看地理位置与附近的地貌。</p>'}
    <h3 class="details-title">${city && !same ? `${province.short} · 省级数据` : '省级数据'}</h3>
    ${metrics}
    ${city ? `<dl class="detail-lines">
      <div><dt>所属省级地区</dt><dd>${province.name}</dd></div>
      <div><dt>城市坐标</dt><dd>北纬 ${city.lat.toFixed(2)}°，东经 ${city.lon.toFixed(2)}°</dd></div>
      <div><dt>中心点格网高程</dt><dd>约 ${city.elev.toLocaleString('zh-CN')} 米</dd></div>
    </dl><div class="places-list">${city.tags.map(tag => `<span>${tag}</span>`).join('')}</div>`
    : `<div class="places-list">${cities.map(item => `<button type="button" data-city="${atlas.cities.indexOf(item)}">${item.name}</button>`).join('')}</div>`}`;
}

function lookup() {
  if (!atlas) return;
  const query = search.value.trim().toLowerCase().replace(/\s+/g,'');
  let pool;
  if (query) {
    pool = [
      ...atlas.cities.map((c,index) => ({name:c.name,hint:c.kind,type:'city',index,aliases:[c.name+'市']})),
      ...atlas.provinces.map((p,index) => ({name:p.name,hint:'省级地区',type:'province',index,aliases:[p.short]}))
    ].map(result => {
      const names = [result.name,...result.aliases];
      const score = names.some(name => name === query) ? 0 : names.some(name => name.startsWith(query)) ? 1 :
        names.some(name => name.includes(query)) ? 2 : Infinity;
      return {...result,score};
    }).filter(item => Number.isFinite(item.score)).sort((a,b) => a.score-b.score).slice(0,9);
  } else {
    pool = ['北京','上海','成都','拉萨','乌鲁木齐','香港'].map(name => {
      const index = atlas.cities.findIndex(city => city.name === name);
      return {name,hint:atlas.cities[index].kind,type:'city',index};
    });
  }
  searchMatches = pool;
  searchIndex = 0;
  results.innerHTML = pool.length ? pool.map((item,i) => `<button type="button" role="option" id="result-${i}" class="result" data-result="${i}" aria-selected="${i === 0}" tabindex="-1"><span>${item.name}</span><small>${item.hint}</small></button>`).join('')
    : '<p class="no-matches">没有找到匹配的城市或省区</p>';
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
  if (!item) return;
  search.value = '';
  closeResults();
  search.blur();
  select(item.type,item.index,true);
}

const tooltip = byId('map-tip');
function clearHover() {
  if (hovered) { hovered = null; queueDraw(); }
  tooltip.hidden = true;
}
function findProvince(x,y) {
  return atlas.provinces.find(p => x >= p.bounds[0] && x <= p.bounds[2] && y >= p.bounds[1] && y <= p.bounds[3]
    && context.isPointInPath(p.shape,x,y,'evenodd'));
}
function pointFor(event) {
  const bounds = map.getBoundingClientRect();
  return {x:event.clientX-bounds.left,y:event.clientY-bounds.top};
}
function targetIsControl(event) {
  return Boolean(event.target.closest('button'));
}
function updateHover(point) {
  const screen = worldAt(point.x,point.y);
  const province = findProvince(screen.x,screen.y);
  if (!province) { clearHover(); return; }
  if (province !== hovered) { hovered = province; queueDraw(); }
  const more = layer === 'population' && province.pop != null ? ` · ${number.format(province.pop/10000)} 万人` :
    layer === 'economy' && province.gdp != null ? ` · ${number.format(province.gdp)} 亿元` : '';
  tooltip.textContent = province.name + more;
  tooltip.hidden = false;
  tooltip.style.left = `${Math.max(3,Math.min(view.width-tooltip.offsetWidth-4,point.x+13))}px`;
  tooltip.style.top = `${Math.min(view.height-30,point.y+15)}px`;
}
const contacts = new Map();
let gesture;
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
  if (!atlas || targetIsControl(event) || event.button > 0) return;
  map.setPointerCapture(event.pointerId);
  contacts.set(event.pointerId,pointFor(event));
  resetGesture();
  clearHover();
});
map.addEventListener('pointermove',event => {
  if (!atlas) return;
  const point = pointFor(event);
  if (!contacts.has(event.pointerId)) {
    if (!contacts.size && event.pointerType === 'mouse' && !targetIsControl(event)) updateHover(point);
    else clearHover();
    return;
  }
  contacts.set(event.pointerId,point);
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
    if (!gesture.moved && Math.hypot(dx,dy)<4) return;
    gesture.moved = true;
    view.x = gesture.x+dx;
    view.y = gesture.y+dy;
    centerOnResize = true;
  }
  map.classList.add('dragging');
  constrain();
  queueDraw();
});
function release(event,click) {
  if (!contacts.has(event.pointerId)) return;
  if (click && contacts.size === 1 && !gesture.moved) {
    const point = pointFor(event);
    const target = worldAt(point.x,point.y);
    const province = findProvince(target.x,target.y);
    if (province) select('province',atlas.provinces.indexOf(province));
  }
  contacts.delete(event.pointerId);
  resetGesture(true);
  if (!contacts.size) map.classList.remove('dragging');
}
map.addEventListener('pointerup',event => release(event,true));
map.addEventListener('pointercancel',event => release(event,false));
map.addEventListener('lostpointercapture',event => release(event,false));
map.addEventListener('pointerleave',clearHover);
map.addEventListener('wheel',event => {
  if (!atlas || targetIsControl(event)) return;
  event.preventDefault();
  const point = pointFor(event);
  const delta = event.deltaMode ? event.deltaY*12 : event.deltaY;
  zoom(Math.exp(-Math.min(220,Math.max(-220,delta))*.0018),point.x,point.y);
}, {passive:false});
map.addEventListener('dblclick',event => {
  if (!atlas || targetIsControl(event)) return;
  const point = pointFor(event);
  zoom(1.55,point.x,point.y);
});

search.addEventListener('focus',lookup);
search.addEventListener('input',lookup);
search.addEventListener('keydown',event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    closeResults();
    search.blur();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (results.hidden) { lookup(); return; }
    if (!searchMatches.length) return;
    searchIndex = (searchIndex+(event.key === 'ArrowDown' ? 1 : -1)+searchMatches.length)%searchMatches.length;
    updateSearchSelection();
  } else if (event.key === 'Enter' && !results.hidden) {
    event.preventDefault();
    chooseSearch(searchIndex);
  }
});
results.addEventListener('pointerdown',event => event.preventDefault());
results.addEventListener('click',event => {
  const match = event.target.closest('[data-result]');
  if (match) chooseSearch(Number(match.dataset.result));
});
document.addEventListener('focusin',event => { if (!event.target.closest('.search')) closeResults(); });
document.addEventListener('pointerdown',event => { if (!event.target.closest('.search')) closeResults(); });
document.addEventListener('keydown',event => {
  if (!atlas || event.altKey || event.ctrlKey || event.metaKey || byId('about').open || event.target === search) return;
  if (event.key === '/') { event.preventDefault(); search.focus(); }
  if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(1.35); }
  if (event.key === '-') { event.preventDefault(); zoom(1/1.35); }
  if (event.key === '0') { event.preventDefault(); fit(); }
  if (event.key === 'Escape') closeSheet();
});
byId('minimap').addEventListener('click',event => {
  if (!atlas || !mini.scale) return;
  if (event.detail === 0) { fit(); return; }
  const bounds = miniCanvas.getBoundingClientRect();
  centerAt((event.clientX-bounds.left-mini.x)/mini.scale,(event.clientY-bounds.top-mini.y)/mini.scale,Math.max(view.scale,view.min*1.65));
});
byId('home').addEventListener('click',() => { closeSheet(); fit(); });
byId('fit').addEventListener('click',fit);
byId('zoom-in').addEventListener('click',() => zoom(1.4));
byId('zoom-out').addEventListener('click',() => zoom(1/1.4));
byId('close-sheet').addEventListener('click',closeSheet);
for (const id of ['help','sources']) byId(id).addEventListener('click',() => byId('about').showModal());
document.querySelectorAll('[data-layer]').forEach(button => {
  button.addEventListener('click',() => { if (atlas) setLayer(button.dataset.layer); });
});
document.querySelectorAll('[data-panel]').forEach(button => {
  button.addEventListener('click',() => { if (atlas) showPanel(button.dataset.panel); });
});
byId('toggle-cities').addEventListener('click',event => {
  citiesOn = !citiesOn;
  event.currentTarget.setAttribute('aria-pressed',String(citiesOn));
  queueDraw();
});
byId('region-overview').addEventListener('click',() => { if (atlas) showPanel('ranking'); });
byId('mobile-ranking').addEventListener('click',() => { if (atlas) showPanel('ranking'); });
byId('pop-overview').addEventListener('click',() => { if (atlas) { setLayer('population'); showPanel('ranking'); } });
byId('gdp-overview').addEventListener('click',() => { if (atlas) { setLayer('economy'); showPanel('ranking'); } });
panelBody.addEventListener('click',event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.rank) {
    ranking = button.dataset.rank;
    setLayer(ranking === 'pop' ? 'population' : 'economy');
    panelBody.querySelector(`[data-rank="${ranking}"]`)?.focus({preventScroll:true});
  }
  if (button.dataset.city) select('city',Number(button.dataset.city),true);
  if (button.dataset.province) select('province',atlas.provinces.findIndex(p => p.id === Number(button.dataset.province)),true);
});
function showTouchHint() {
  map.querySelector('.map-heading p').innerHTML = touchHelp.matches ? '拖动探索 <i></i> 双指缩放' : '拖动探索 <i></i> 滚动缩放';
}
showTouchHint();
touchHelp.addEventListener('change',showTouchHint);

const embedded = byId('offline-data').content.querySelector('script');
const terrainImage = new Image();
terrainImage.src = embedded ? embedded.dataset.image : 'assets/relief.webp';
const atlasData = embedded ? Promise.resolve().then(() => JSON.parse(embedded.textContent)) :
  fetch('assets/atlas.json').then(response => {
    if (!response.ok) throw new Error(`地图数据载入失败 ${response.status}`);
    return response.json();
  });

Promise.all([atlasData,terrainImage.decode()]).then(([data]) => setup(data,terrainImage)).catch(error => {
  byId('load-status').textContent = '地图载入失败，请刷新页面重试。';
  console.error(error);
});
