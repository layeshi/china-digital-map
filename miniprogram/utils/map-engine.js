'use strict';

const geometry = require('./geometry');
const { shape } = geometry;
const terrainArt = require('./art-terrain');
const { radialGradient, offscreen, makePattern } = require('./art-sprites');
const { formatCount } = require('./format');

const worldBounds = { width: 1040, height: 790 };
const countryView = { left: 44, right: 922, top: 25, bottom: 751 };
const riverLabels = [
  ['长江','武汉',-46,14], ['黄河','兰州',21,-12], ['松花江','哈尔滨',35,13],
  ['珠江','广州',-34,16], ['雅鲁藏布江','拉萨',-40,19]
];
const scaleSteps = [25,50,100,200,300,500,750,1000,1500,2000];

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function touchPoint(touch) {
  return { x: touch.x ?? touch.clientX ?? touch.pageX, y: touch.y ?? touch.clientY ?? touch.pageY };
}

function midpoint([a, b]) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function collides(rect, other) {
  return rect.l < other.r && rect.r > other.l && rect.t < other.b && rect.b > other.t;
}

function roundedBox(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

class MapEngine {
  constructor(canvas, atlas, store, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.atlas = atlas;
    this.store = store;
    this.registry = options.registry || store.registry;
    this.onChange = options.onChange;
    this.onHit = options.onHit;
    this.onDrill = options.onDrill;
    this.clock = options.clock || Date.now;
    this.view = { width: 0, height: 0, ratio: 1, scale: 1, min: 1, max: 42, x: 0, y: 0 };
    this.layer = 'terrain';
    this.legendBand = null;
    this.legendRange = null;
    this.citiesOn = true;
    this.overlays = [];
    this.shapes = new WeakMap();
    this.provinces = new Map(atlas.provinces.map(item => [item.id, item.path]));
    this.cityByName = new Map(atlas.cities.map(city => [city.name, city]));
    this.cityOrder = atlas.cities.map((city, index) => ({ city, index }))
      .sort((a, b) => a.city.rank - b.city.rank);
    this.base = {
      country: this.prepare(atlas.country),
      grid: this.prepare(atlas.graticule.join(' ')),
      major: this.prepare(atlas.rivers.filter(river => river.major).map(river => river.p).join(' ')),
      minor: this.prepare(atlas.rivers.filter(river => !river.major).map(river => river.p).join(' ')),
      lakes: this.prepare(atlas.lakes.join(' '))
    };
  }

  prepare(svg, rings) {
    if (!rings && !svg) return null;
    if (!rings) {
      rings = geometry.readSvgPath(svg).map(({ ring, closed }) => {
        if (!closed) ring.closed = false;
        return ring;
      });
    }
    return { rings, path: geometry.buildCanvasPath(this.canvas, rings) };
  }

  regionShape(region) {
    const svg = region.level === 'province' ? this.provinces.get(region.id) : undefined;
    const geometrySource = svg || region.rings || region.path;
    if (!geometrySource) return null;
    const cached = this.shapes.get(region);
    if (cached?.source === geometrySource) return cached;
    const entry = typeof geometrySource === 'string' ? this.prepare(geometrySource) : this.prepare(null, geometrySource);
    entry.source = geometrySource;
    this.shapes.set(region, entry);
    return entry;
  }

  loadRelief(path = '/assets/relief.webp') {
    if (typeof this.canvas.createImage !== 'function') return;
    const image = this.canvas.createImage();
    this.reliefImage = image;
    image.onload = () => {
      if (this.reliefImage !== image) return;
      this.relief = image;
      this.changed();
    };
    image.onerror = () => {
      if (this.reliefImage === image) this.reliefImage = null;
    };
    image.src = path;
  }

  setHexTerrainData(hexData) {
    if (this.hexTerrainData === hexData) return;
    this.hexTerrainData = hexData;
    this.hexTerrainLevels = hexData ? terrainArt.levelRows(hexData) : [];
    this.terrainSurface = null;
    this.terrainScene = null;
    this.changed();
  }

  setStrategyMap(strategyMap) {
    this.strategyMap = strategyMap;
    this.cityLabelBoxes = [];
    this.changed();
  }

  changed() {
    if (this.onChange) this.onChange();
  }

  resize(width, height, dpr = 1) {
    if (![width,height].every(Number.isFinite) || width <= 0 || height <= 0) return;
    const view = this.view;
    const ratio = Number.isFinite(dpr) ? clamp(dpr || 1, 1, 2) : 1;
    if (width === view.width && height === view.height && ratio === view.ratio) return;
    this.cancelCamera();
    this.oceanBrush = null;
    const last = view.width && this.keepCenter ? this.worldAt(view.width / 2, view.height / 2) : null;
    const multiplier = view.scale / view.min;
    Object.assign(view, { width, height, ratio });
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    const narrow = width <= 600;
    const horizontal = Math.max(1, width - (narrow ? 28 : 75));
    const vertical = Math.max(140, height - (narrow ? 185 : 76));
    view.min = Math.min(horizontal / (countryView.right - countryView.left), vertical / (countryView.bottom - countryView.top), view.max);
    if (!last) {
      this.fit();
      return;
    }
    view.scale = Math.min(view.max, view.min * multiplier);
    view.x = width / 2 - last.x * view.scale;
    view.y = height / 2 - last.y * view.scale;
    this.constrain();
    this.changed();
  }

  fit() {
    this.cancelCamera();
    const view = this.view;
    if (!view.width) return;
    this.keepCenter = false;
    view.scale = view.min;
    view.x = view.width / 2 - (countryView.left + countryView.right) / 2 * view.scale;
    const anchor = view.width <= 600 ? Math.max(107, view.height * 0.43) : (view.height - 25) / 2;
    view.y = anchor - (countryView.top + countryView.bottom) / 2 * view.scale;
    this.changed();
  }

  fitRegion(region, fill = 0.76, sheetOpen = false, animate = false) {
    if (!region?.bounds) return;
    const [left, top, right, bottom] = region.bounds;
    const view = this.view;
    const usableHeight = view.height * (view.width <= 850 && sheetOpen ? 0.29 : fill);
    const scale = Math.min(view.max, view.width * fill / Math.max(2, right - left),
      usableHeight / Math.max(2, bottom - top));
    this.centerAt((left + right) / 2, (top + bottom) / 2, scale, sheetOpen, animate);
  }

  cancelCamera() {
    const camera = this.camera;
    this.camera = null;
    if (camera?.frame != null) camera.cancel(camera.frame);
  }

  centerAt(x, y, scale, sheetOpen = false, animate = false) {
    if (![x,y,scale].every(Number.isFinite)) return;
    this.cancelCamera();
    const { view,canvas } = this;
    const target = clamp(scale, view.min, view.max);
    const anchorX = view.width * 0.5;
    const anchorY = view.height * (view.width <= 850 && sheetOpen ? 0.225 : 0.47);
    this.keepCenter = true;
    const from = { scale:view.scale,x:view.x+x*view.scale,y:view.y+y*view.scale };
    const step = progress => {
      view.scale = progress===1 ? target : from.scale*(target/from.scale)**progress;
      const screenX=progress===1 ? anchorX : from.x+(anchorX-from.x)*progress;
      const screenY=progress===1 ? anchorY : from.y+(anchorY-from.y)*progress;
      view.x = screenX-x*view.scale;
      view.y = screenY-y*view.scale;
      this.changed();
    };
    if (!animate || !view.width || (from.scale===target && from.x===anchorX && from.y===anchorY)) {
      step(1);
      return;
    }
    const native = typeof canvas.requestAnimationFrame==='function' && typeof canvas.cancelAnimationFrame==='function';
    const request = native ? callback=>canvas.requestAnimationFrame(callback) : callback=>setTimeout(callback,16);
    const camera = {frame:null,cancel:native ? frame=>canvas.cancelAnimationFrame(frame) : clearTimeout};
    this.camera = camera;
    const start = this.clock();
    const frame = () => {
      if (this.camera!==camera) return;
      const progress = clamp((this.clock()-start)/290,0,1);
      step(1-(1-progress)**3);
      if (this.camera!==camera) return;
      if (progress<1) camera.frame=request(frame);
      else this.camera=null;
    };
    camera.frame=request(frame);
  }

  zoom(factor, cx = this.view.width / 2, cy = this.view.height / 2) {
    const anchor = this.worldAt(cx, cy);
    this.anchorAt(anchor, this.view.scale * factor, { x: cx, y: cy });
  }

  anchorAt(anchor, scale, point) {
    if (![anchor.x,anchor.y,scale,point.x,point.y].every(Number.isFinite)) return;
    this.cancelCamera();
    const view = this.view;
    view.scale = clamp(scale, view.min, view.max);
    view.x = point.x - anchor.x * view.scale;
    view.y = point.y - anchor.y * view.scale;
    this.keepCenter = true;
    this.constrain();
    this.changed();
  }

  constrain() {
    const view = this.view;
    const center = this.worldAt(view.width / 2, view.height / 2);
    const extent = this.overlays.map(hook => hook.getPanExtent?.()).find(Boolean);
    const [left, top, right, bottom] = extent || [34, 7, 1000, this.store.parent ? 1050 : 800];
    view.x = view.width / 2 - clamp(center.x, left, right) * view.scale;
    view.y = view.height / 2 - clamp(center.y, top, bottom) * view.scale;
  }

  worldAt(sx, sy) {
    const { scale, x, y } = this.view;
    return { x: (sx - x) / scale, y: (sy - y) / scale };
  }

  getCountryRings() {
    return this.base.country?.rings || [];
  }

  isPointInCountry(x, y) {
    return geometry.pointInRings(x, y, this.getCountryRings());
  }

  screenAt(wx, wy) {
    const { scale, x, y } = this.view;
    return { x: wx * scale + x, y: wy * scale + y };
  }

  getScaleBar() {
    const { scale, min, max } = this.view;
    const km = scaleSteps.find(value => value >= 83 / scale * 5.8) || 2000;
    return { km, width: km / 5.8 * scale, text: formatCount(km) + ' 公里',
      canZoomIn: scale < max - 0.0001, canZoomOut: scale > min + 0.0001 };
  }

  registerOverlay(hook) {
    this.overlays.push(hook);
    return () => {
      const index = this.overlays.indexOf(hook);
      if (index !== -1) this.overlays.splice(index, 1);
    };
  }

  drawOverlays(name) {
    for (const hook of this.overlays) {
      if (!hook[name]) continue;
      this.ctx.save();
      try { hook[name](this.ctx, this); }
      finally { this.ctx.restore(); }
    }
  }

  setGesture(points, moved) {
    if (points.length > 1) {
      const point = midpoint(points);
      this.gesture = {
        count: 2, moved: true, start: point, distance: Math.max(2, distance(points[0], points[1])),
        anchor: this.worldAt(point.x, point.y), scale: this.view.scale
      };
    } else if (points.length) {
      this.gesture = { count: 1, moved, start: points[0], last: points[0], x: this.view.x, y: this.view.y };
    } else this.gesture = null;
    if (moved || points.length > 1) this.lastTap = null;
  }

  touchStart(touches) {
    this.cancelCamera();
    this.setGesture(Array.from(touches, touchPoint).filter(point=>[point.x,point.y].every(Number.isFinite)), false);
  }

  touchMove(touches) {
    const points = Array.from(touches, touchPoint).filter(point=>[point.x,point.y].every(Number.isFinite));
    const count = Math.min(points.length, 2);
    if (!count) return;
    if (!this.gesture || this.gesture.count !== count) this.setGesture(points, true);
    const gesture = this.gesture;
    if (count === 2) {
      this.anchorAt(gesture.anchor, gesture.scale * distance(points[0], points[1]) / gesture.distance, midpoint(points));
      return;
    }
    const point = points[0];
    gesture.last = point;
    if (!gesture.moved && distance(point, gesture.start) < 4) return;
    gesture.moved = true;
    this.lastTap = null;
    this.view.x = gesture.x + point.x - gesture.start.x;
    this.view.y = gesture.y + point.y - gesture.start.y;
    this.keepCenter = true;
    this.constrain();
    this.changed();
  }

  touchEnd(touches = [], changedTouches = [], timestamp = this.clock()) {
    const remaining = Array.from(touches, touchPoint).filter(point=>[point.x,point.y].every(Number.isFinite));
    const gesture = this.gesture;
    this.setGesture(remaining, remaining.length > 0);
    if (!gesture || remaining.length || gesture.moved || gesture.count !== 1) return null;
    const point = changedTouches.length ? touchPoint(changedTouches[0]) : gesture.last;
    if (![point.x,point.y].every(Number.isFinite) || distance(point, gesture.start) >= 4) {
      this.lastTap = null;
      return null;
    }
    const last = this.lastTap;
    if (last && timestamp >= last.time && timestamp - last.time < 300 && distance(point, last.point) < 24) {
      this.lastTap = null;
      const region = last.hit?.region;
      if (region && region !== this.store.parent && this.store.children.get(region.id)?.length) {
        if (this.onDrill) this.onDrill(region.id);
        else if (this.store.drillRegion(region.id)) this.fitRegion(region);
        return { type: 'drill', region };
      }
      this.zoom(1.8, point.x, point.y);
      return { type: 'zoom' };
    }
    const hit = this.hitTest(point.x, point.y);
    this.lastTap = { point, time: timestamp, hit };
    if (hit && this.onHit) this.onHit(hit);
    else if (hit?.type === 'city') this.store.selectCity(hit.index);
    else if (hit?.type === 'region') this.store.selectRegion(hit.region.id);
    if (hit) this.changed();
    return hit;
  }

  touchCancel() {
    this.cancelCamera();
    this.gesture = null;
    this.lastTap = null;
  }

  visibleCity(point) {
    const { width, height } = this.view;
    return this.citiesOn && !this.overlays.some(hook => hook.hideCities?.()) && !this.pointTopic() && this.store.level !== 'county' && point.x > 5 && point.x < width - 5 &&
      point.y > 12 && point.y < height - 18;
  }

  pointTopic() {
    const topic = this.registry.statisticTopic(this.layer);
    return topic?.points ? topic : null;
  }

  pointRegions(topic) {
    return topic.regions.map(id => this.store.getRegion(id)).filter(Boolean);
  }

  hitTest(sx, sy) {
    if (![sx,sy].every(Number.isFinite)) return null;
    const point = { x: sx, y: sy };
    const world = this.worldAt(sx, sy);
    for (let index = this.overlays.length - 1; index >= 0; index--) {
      const overlay = this.overlays[index];
      const hit = overlay.hitTest?.(point, world, this);
      if (hit != null && hit !== false) return { type: 'overlay', overlay, hit };
    }
    if (this.overlays.some(hook => hook.blocksBaseHits?.())) return null;
    const topic = this.pointTopic();
    if (topic) {
      if (this.overlays.some(hook => hook.handlesPoints?.())) return null;
      let nearest = 13;
      let region;
      for (const row of this.pointRegions(topic)) {
        const span = distance(point, this.screenAt(row.x, row.y));
        if (span < nearest) { nearest = span; region = row; }
      }
      return region ? { type: 'region', region } : null;
    }
    if (this.strategyMap) {
      const flag = this.strategyMap.hitFlag(point);
      if (flag) return flag;
    } else {
      let nearest = 11;
      let marker;
      for (const entry of this.cityOrder) {
        const center = this.screenAt(entry.city.x, entry.city.y);
        if (!this.visibleCity(center)) continue;
        const span = distance(point, center);
        if (span < nearest || (!marker && this.cityLabelBoxes?.some(box => box.index === entry.index &&
            sx >= box.l && sx <= box.r && sy >= box.t && sy <= box.b))) {
          nearest = Math.min(nearest, span);
          marker = entry;
        }
      }
      if (marker) return { type: 'city', index: marker.index, region: this.store.cityMarkers.get(marker.city.name) };
    }
    const inside = region => geometry.pointInRegion(world.x, world.y, region, row => this.regionShape(row)?.rings);
    const region = this.store.visible.find(inside) || this.store.byLevel.get('province').find(inside);
    return region ? { type: 'region', region } : null;
  }

  viewRegions() {
    const start = this.worldAt(0, 0);
    const end = this.worldAt(this.view.width, this.view.height);
    const intersects = region => {
      const [l, t, r, b] = region.bounds;
      return r >= start.x && b >= start.y && l <= end.x && t <= end.y;
    };
    return {
      visible: this.store.visible.filter(intersects),
      provinces: this.store.byLevel.get('province').filter(intersects)
    };
  }

  drawOcean(ctx,width,height) {
    if (!this.oceanBrush) {
      this.oceanBrush=radialGradient(ctx,width*.66,height*.4,0,width*.53,height*.5,Math.hypot(width,height)*.62,
        [[0,'#24597a'],[.56,'#133753'],[1,'#0d223c']]);
    }
    ctx.fillStyle=this.oceanBrush;
    ctx.fillRect(0,0,width,height);
  }

  drawCoastalWash(ctx,canvas,countryPath,scale,start,end) {
    const {width,min}=this.view;
    const outer=[start.x,start.y,end.x,start.y,end.x,end.y,start.x,end.y];
    const key=outer.join(':');
    if (this.coastalMask?.key!==key || this.coastalMask.canvas!==canvas) {
      this.coastalMask={key,canvas,path:geometry.buildCanvasPath(canvas,[outer,...this.getCountryRings()])};
    }
    const mask=this.coastalMask.path;
    ctx.save();
    try {
      shape(ctx,mask,'clip','evenodd');
      ctx.lineJoin='round';
      const spread=width<600?.53:scale/min<1.8?.72:1;
      for (const [weight,color] of [[18,'#3098b313'],[11,'#54bfcb23'],[5.5,'#68c9d048'],[2,'#b1e4db7b']]) {
        ctx.lineWidth=weight*spread/scale;
        ctx.strokeStyle=color;
        shape(ctx,countryPath,'stroke');
      }
    } finally {
      ctx.restore();
    }
  }

  drawGraticule(ctx,path,scale) {
    ctx.lineWidth=.64/scale;
    ctx.setLineDash([1.4/scale,3.6/scale]);
    ctx.strokeStyle='#9ac8d143';
    shape(ctx,path,'stroke');
    ctx.setLineDash([]);
  }

  drawMapWater(ctx,scale,strategy,paths=this.base) {
    const {country,lakes,major,minor}=paths;
    const water=this.layer==='waters' || this.layer==='surfaceWater';
    if (water) {
      ctx.fillStyle='#142b33a8';
      shape(ctx,country?.path,'fill','evenodd');
      ctx.fillStyle='#4fb5bd';
      shape(ctx,lakes?.path,'fill','evenodd');
    }
    ctx.save();
    try {
      shape(ctx,country?.path,'clip','evenodd');
      ctx.lineJoin=ctx.lineCap='round';
      if (strategy) {
        const close=this.view.scale/this.view.min>=2.2;
        ctx.fillStyle='#4e9fb9';
        shape(ctx,lakes?.path,'fill','evenodd');
        ctx.strokeStyle='#dbecd399';
        ctx.lineWidth=(close?1.45:.65)/scale;
        shape(ctx,lakes?.path,'stroke');
        ctx.strokeStyle='#294c53a9';
        ctx.lineWidth=(close?2.8:1.8)/scale;
        shape(ctx,major?.path,'stroke');
      }
      ctx.strokeStyle=water?'#64a7b6ca':strategy?'#71bbd19c':'#488a9e84';
      ctx.lineWidth=(water?1.05:.65)/scale;
      shape(ctx,minor?.path,'stroke');
      ctx.strokeStyle=water?'#86d9e4':strategy?'#83c8db':'#81baceb7';
      ctx.lineWidth=(water?1.75:strategy?1.3:.96)/scale;
      shape(ctx,major?.path,'stroke');
    } finally {
      ctx.restore();
    }
  }

  paintTerrain(ctx,canvas,scene,paths,scale,dpr,start,end) {
    const pattern=makePattern(ctx,'ocean',176/2**Math.round(Math.log2(scale)),dpr,terrainArt.paintOceanTexture);
    if (pattern) {
      ctx.save();
      ctx.globalAlpha=.13;
      ctx.fillStyle=pattern;
      ctx.fillRect(start.x,start.y,end.x-start.x,end.y-start.y);
      ctx.restore();
    }
    this.drawCoastalWash(ctx,canvas,paths.country?.path,scale,start,end);
    this.drawGraticule(ctx,paths.grid?.path,scale);
    terrainArt.draw(ctx,canvas,scene,paths.country?.path,scale,dpr,start,end);
    this.drawMapWater(ctx,scale,true,paths);
  }

  drawTerrainSurface(ctx,start,end) {
    const {view,hexTerrainData,hexTerrainLevels}=this;
    const {width,height,scale,ratio:dpr}=view;
    const level=terrainArt.getLevel(hexTerrainLevels,view);
    if (!level) return false;
    const step=2**(Math.round(Math.log2(scale)*12)/12);
    const key=[width,height,dpr,step,level.spacingKm,scale/view.min>=2.2].join(':');
    let surface=this.terrainSurface;
    if (!surface || surface.key!==key || start.x<surface.first.x || start.y<surface.first.y ||
        end.x>surface.last.x || end.y>surface.last.y) {
      const pad=width<600?96:156;
      const px=Math.floor(start.x*step)-pad, py=Math.floor(start.y*step)-pad;
      const pixelWidth=Math.ceil((Math.ceil(end.x*step)-px+pad)*dpr);
      const pixelHeight=Math.ceil((Math.ceil(end.y*step)-py+pad)*dpr);
      const image=typeof ctx.drawImage==='function' && pixelWidth*pixelHeight<=6_000_000
        ? offscreen(pixelWidth,pixelHeight) : null;
      const brush=image?.getContext('2d');
      surface=null;
      if (brush && typeof brush.setTransform==='function') {
        const first={x:px/step,y:py/step};
        const last={x:(px+pixelWidth/dpr)/step,y:(py+pixelHeight/dpr)/step};
        const scene=terrainArt.prepare(hexTerrainData,hexTerrainLevels,level,first,last);
        const paths=Object.fromEntries(Object.entries(this.base).map(([id,item])=>
          [id,item&&{path:geometry.buildCanvasPath(image,item.rings)}]));
        brush.setTransform(step*dpr,0,0,step*dpr,-px*dpr,-py*dpr);
        brush.lineCap=brush.lineJoin='round';
        this.paintTerrain(brush,image,scene,paths,step,dpr,first,last);
        surface={key,image,first,last};
      }
      this.terrainSurface=surface;
    }
    if (surface) {
      const {image,first,last}=surface;
      this.terrainScene=terrainArt.prepare(hexTerrainData,hexTerrainLevels,level,first,last);
      ctx.drawImage(image,first.x,first.y,last.x-first.x,last.y-first.y);
    } else {
      this.terrainScene=terrainArt.prepare(hexTerrainData,hexTerrainLevels,level,start,end);
      this.paintTerrain(ctx,this.canvas,this.terrainScene,this.base,scale,dpr,start,end);
    }
    return true;
  }

  draw() {
    const { ctx, atlas, view, base, store, registry } = this;
    const { width, height, ratio, x, y, scale } = view;
    if (![width,height,ratio,x,y,scale].every(Number.isFinite) || !width || !height || scale<=0) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.drawOverlays('prepareFrame');
    this.drawOcean(ctx,width,height);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    const start=this.worldAt(0,0), end=this.worldAt(width,height);
    const strategy=this.layer==='terrain' && this.hexTerrainData && this.drawTerrainSurface(ctx,start,end);
    if (!strategy) {
      this.terrainSurface=null;
      this.terrainScene=null;
      terrainArt.reset();
      this.drawCoastalWash(ctx,this.canvas,base.country?.path,scale,start,end);
      if (this.relief) ctx.drawImage(this.relief, 0, 0, atlas.width, atlas.height);
    }
    const water = this.layer === 'waters' || this.layer === 'surfaceWater';
    const spec = registry.indicatorSpecs[this.layer];
    if ((spec && ['science','culture','energy','impact'].includes(spec.group)) || registry.isPublicServiceLayer(this.layer) || this.overlays.some(hook => hook.dimBackdrop?.())) {
      ctx.fillStyle = '#10253a65';
      ctx.fillRect(0, 0, atlas.width, atlas.height);
    }
    const { visible, provinces } = this.viewRegions();
    const ready = store.regionScopeReady();
    const points = this.pointTopic();
    const cityView=this.strategyMap?.cityView;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(0, 0, atlas.width, store.parent ? 1040 : atlas.height);
      ctx.clip();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (!strategy) this.drawGraticule(ctx,base.grid?.path,scale);

      if (!points) this.drawAreas(visible, spec, ready);
      if (this.overlays.some(hook => hook.drawUnderWater)) {
        ctx.save();
        try {
          shape(ctx, base.country?.path, 'clip', 'evenodd');
          this.drawOverlays('drawUnderWater');
        } finally {
          ctx.restore();
        }
      }
      if (!strategy) this.drawMapWater(ctx,scale,false);
      this.drawOverlays('drawUnderBorders');
      if (strategy) this.strategyMap?.drawCities(ctx,'underBorders');

      if (store.level !== 'province' && ready) {
        ctx.strokeStyle = spec ? '#171d1c91' : '#e4d6b06b';
        ctx.lineWidth = (store.parent ? 1 : 0.6) / scale;
        for (const region of visible) shape(ctx, this.regionShape(region)?.path, 'stroke');
      }
      ctx.strokeStyle = spec || store.level !== 'province' ? '#292e28a6' : '#2639269c';
      ctx.lineWidth = (store.level === 'province' ? 0.95 : 1.25) / scale;
      for (const region of provinces) shape(ctx, this.regionShape(region)?.path, 'stroke');

      ctx.strokeStyle = store.parent ? '#aab48d77' : water ? '#c0ccae' : '#d6c798b8';
      ctx.lineWidth = (store.parent ? 0.8 : 1.24) / scale;
      shape(ctx, base.country?.path, 'stroke');
      this.drawOverlays('drawOverBorders');
      if (strategy) this.strategyMap?.drawCities(ctx,'overBorders');

      const selected = store.selected?.type === 'region' ? store.selectedRegion() : null;
      if (selected && !cityView?.active) {
        const path = this.regionShape(selected)?.path;
        ctx.fillStyle = '#ffe5a022';
        shape(ctx, path, 'fill', 'evenodd');
        ctx.strokeStyle = '#ffe2a3';
        ctx.lineWidth = 2 / scale;
        shape(ctx, path, 'stroke');
      }
    } finally {
      ctx.restore();
    }
    this.drawOverlays('drawUnclipped');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (cityView?.active) {
      const region=store.getRegion(cityView.regionId);
      if (region) this.strategyMap.drawCityViewFocus(ctx,region,cityView.settlements??[]);
    }
    this.strategyMap?.layoutAndDrawFlags(ctx,{
      ...this.strategyOptions,...this.overlays.find(hook=>hook.strategyOptions)?.strategyOptions()
    });
    this.drawLabels(visible, spec, ready && !points);
    if (points && !this.overlays.some(hook => hook.handlesPoints?.())) this.drawStatisticPoints(points, spec);
    this.drawOverlays('drawScreen');
  }

  drawAreas(visible, spec, ready) {
    const { ctx, store, registry, view, legendBand, legendRange } = this;
    if (!ready) return;
    if (store.parent) {
      if (spec) {
        ctx.fillStyle = '#212d2b84';
        shape(ctx, this.base.country?.path, 'fill', 'evenodd');
      }
      ctx.strokeStyle = '#e2cc9eaf';
      ctx.lineWidth = 1.4 / view.scale;
      shape(ctx, this.regionShape(store.parent)?.path, 'stroke');
    }
    if (!spec) return;
    ctx.globalAlpha = store.level === 'province' ? 0.87 : 0.9;
    for (const region of visible) {
      const path = this.regionShape(region)?.path;
      const active = registry.matchesLegend(region, spec, store.level, legendBand, legendRange);
      ctx.fillStyle = active ? registry.regionColor(region, spec, store.level) : '#273330';
      shape(ctx, path, 'fill', 'evenodd');
      if ((legendBand !== null || legendRange) && active) {
        ctx.lineWidth = 1.12 / view.scale;
        ctx.strokeStyle = '#ecd898b0';
        shape(ctx, path, 'stroke');
      }
    }
    ctx.globalAlpha = 1;
  }

  drawLabels(regions, spec, ready) {
    const { ctx, view, store } = this;
    const { width, height, scale, min } = view;
    const small = width < 600;
    const occupied = this.strategyMap?.flags?.map(({left,top,right,bottom})=>({l:left,t:top,r:right,b:bottom})) ?? [];
    const cityLabels = [];
    function reserve(box, force = false) {
      if (box.r <= 0 || box.l >= width || box.b <= 0 || box.t >= height) return false;
      if (!force && occupied.some(other => collides(box, other))) return false;
      occupied.push(box);
      return true;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = small ? '600 10px sans-serif' : '600 12px sans-serif';
    const selectedCity = store.selected?.type === 'city' ? store.selected.index : -1;
    const markerOrder = selectedCity < 0 ? this.cityOrder
      : [{ city: this.atlas.cities[selectedCity], index: selectedCity }, ...this.cityOrder.filter(entry => entry.index !== selectedCity)];
    const markers = [];
    for (const { city, index } of this.strategyMap ? [] : markerOrder) {
      const point = this.screenAt(city.x, city.y);
      if (!this.visibleCity(point)) continue;
      const selected = index === selectedCity;
      markers.push({ point, selected, capital: city.name === '北京' });
      if (!selected && city.rank > 1 && scale <= min * (small ? 1.8 : 1.12)) continue;
      const name = (city.name === '北京' ? '★ ' : '') + city.name;
      const half = ctx.measureText(name).width / 2 + 6;
      const box = { l: point.x - half, t: point.y - 24, r: point.x + half, b: point.y - 6, index };
      if (reserve(box, selected)) cityLabels.push({ box, name, point, selected });
    }
    this.cityLabelBoxes = cityLabels.map(label => label.box);

    const putText = (name, point, size, angle, fill, stroke, lineWidth = 2.4) => {
      if (![point.x,point.y,angle].every(Number.isFinite)) return;
      const span = ctx.measureText(name).width / 2 + 4;
      const tilt = Math.abs(Math.sin(angle)) * span;
      const box = { l: point.x - span, r: point.x + span, t: point.y - size / 2 - tilt, b: point.y + size / 2 + tilt };
      if (!reserve(box)) return;
      ctx.save();
      ctx.translate(point.x, point.y);
      if (angle) ctx.rotate(angle);
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.strokeText(name, 0, 0);
      ctx.fillText(name, 0, 0);
      ctx.restore();
    };

    if (this.layer === 'waters') {
      for (const [name, cityName, dx, dy] of riverLabels) {
        const city = this.cityByName.get(cityName);
        if (!city) continue;
        const point = this.screenAt(city.x, city.y);
        putText(name, { x: point.x + dx, y: point.y + dy }, 12, 0, '#cff1e5', '#193539', 2.6);
      }
    }
    if (ready && (spec || store.parent || store.level !== 'province')) {
      const size = small ? 10 : 12;
      for (const region of regions) {
        const [l, t, r, b] = region.bounds;
        const name = store.level === 'province' ? region.short : region.name;
        if ((r - l) * scale < Math.max(25, ctx.measureText(name).width * 0.68) || (b - t) * scale < 13) continue;
        putText(name, this.screenAt(region.x, region.y), size, 0, '#f4ebceec', '#202824d9');
      }
    } else {
      const size = small ? 10 : 13;
      ctx.font = '600 ' + size + 'px serif';
      for (const [index, [name, x, y, angle]] of this.atlas.landmarks.entries()) {
        if (small && scale < min * 1.6 && ![1,2,7,8,13,15].includes(index)) continue;
        const sea = index >= 13;
        putText(name, this.screenAt(x, y), size, angle * Math.PI / 180,
          sea ? '#9bbeb9a6' : '#eee9bcbd', sea ? '#13282bc1' : '#1b251f92', sea ? 2 : 1.6);
      }
    }
    for (const { point, selected, capital } of markers) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, selected || capital ? 3.8 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = selected ? '#ffe5a0' : capital ? '#efd490' : '#d8d6a4';
      ctx.strokeStyle = '#192a25';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    }
    ctx.font = small ? '600 10px sans-serif' : '600 12px sans-serif';
    for (const { box, name, point, selected } of cityLabels) {
      roundedBox(ctx, box.l, box.t, box.r - box.l, box.b - box.t, 4);
      ctx.fillStyle = selected ? '#a88649' : '#29372e';
      ctx.strokeStyle = selected ? '#f3d99c' : '#a3a077';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = selected ? '#161e1a' : '#f4ead0';
      ctx.fillText(name, point.x, (box.t + box.b) / 2);
    }
  }

  drawStatisticPoints(topic, spec) {
    const { ctx, view, store, registry, legendBand, legendRange } = this;
    const selected = store.selectedRegion();
    const rows = this.pointRegions(topic).sort((a, b) =>
      (b.metrics[spec.property] ?? 0) - (a.metrics[spec.property] ?? 0));
    const maximum = rows[0]?.metrics[spec.property];
    const captions = [];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '600 10px sans-serif';
    for (const row of rows) {
      const { x, y } = this.screenAt(row.x, row.y);
      if (![x,y].every(Number.isFinite) || x < 0 || x > view.width || y < 0 || y > view.height) continue;
      const value = row.metrics[spec.property];
      const strong = row === selected;
      const radius = Number.isFinite(maximum) && maximum > 0 && Number.isFinite(value) ? 4 + 6 * Math.sqrt(Math.max(0, value) / maximum) : 4;
      ctx.globalAlpha = registry.matchesLegend(row, spec, store.level, legendBand, legendRange) || strong ? 1 : 0.35;
      ctx.beginPath();
      ctx.arc(x, y, radius + (strong ? 2 : 0), 0, Math.PI * 2);
      ctx.fillStyle = registry.regionColor(row, spec, store.level);
      ctx.fill();
      ctx.lineWidth = strong ? 2 : 1;
      ctx.strokeStyle = strong ? '#fff1b4' : '#b5cad5ce';
      ctx.stroke();
      if (!strong && (view.scale < view.min * 2 || captions.some(([px, py]) => Math.abs(x - px) < 50 && Math.abs(y - py) < 16))) continue;
      captions.push([x, y]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#142831';
      ctx.strokeText(row.short, x, y + radius + 4);
      ctx.fillStyle = strong ? '#fff0b9' : '#e1e2cf';
      ctx.fillText(row.short, x, y + radius + 4);
    }
    ctx.restore();
  }
}

function drawSouthInset(canvas, ctx, width, height, dpr, atlas) {
  if (![width,height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  const ratio = Number.isFinite(dpr) ? clamp(dpr || 1, 1, 2) : 1;
  const scaledWidth = Math.round(width * ratio);
  const scaledHeight = Math.round(height * ratio);
  if (canvas.width !== scaledWidth) canvas.width = scaledWidth;
  if (canvas.height !== scaledHeight) canvas.height = scaledHeight;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const pixel = (lon, lat) => [(lon - 104.9) / 20.6 * width, (25.5 - lat) / 23 * (height - 14) + 3];
  function line(points, close = false) {
    ctx.beginPath();
    if (!points.every(point=>point.every(Number.isFinite))) return;
    points.forEach((point, index) => {
      const [x, y] = pixel(point[0], point[1]);
      if (index) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    if (close) {
      ctx.closePath();
      ctx.fill();
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#133753';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#53614a';
  ctx.strokeStyle = '#9da885';
  ctx.lineWidth = 0.7;
  for (const ring of atlas.southernCoast) line(ring, true);
  ctx.strokeStyle = '#92afaa38';
  for (const lon of [110,115,120]) line([[lon, 26], [lon, 0]]);
  for (const lat of [5,10,15,20]) line([[104.9, lat], [125.5, lat]]);
  ctx.strokeStyle = '#e0cc96';
  ctx.lineWidth = 1.4;
  for (const dash of atlas.maritime) line(dash);
  ctx.fillStyle = '#dbcc95';
  for (const island of atlas.islands) {
    const [x, y] = pixel(...island[0]);
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.font = (width < 110 ? 8 : 10) + 'px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const labels = [['海南岛',110,20],['东沙',116.7,20.8],['西沙',111.9,16.5],['中沙',114.3,15.3],['南沙',114.2,9.8]];
  for (const [name, lon, lat] of labels) ctx.fillText(name, ...pixel(lon, lat));
}

module.exports = { MapEngine, drawSouthInset, worldBounds, countryView, shape };
