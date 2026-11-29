'use strict';

const geometry = require('./geometry');
const { polygon } = require('./art-sprites');
const bannerArt = require('./art-banners');
const cityArt = require('./art-cities');
const { municipalities } = require('./region-store');
const { describeIndustry } = require('./thematic/urban-industry');

function mapBoxesOverlap(a,b,gapX=0,gapY=gapX) {
  return a.left<b.right+gapX && a.right>b.left-gapX && a.top<b.bottom+gapY && a.bottom>b.top-gapY;
}

function boxContains(box,point) {
  return point.x>=box.left && point.x<=box.right && point.y>=box.top && point.y<=box.bottom;
}

function isCapital(city) {
  return municipalities.has(city.region.id) || cityArt.isCapital(city);
}

function strategyObjectVisible(engine,kind,item,civilState) {
  if (civilState.hiddenAll || civilState.disabled.has(kind)) return false;
  if (civilState.active.has(kind)) return true;
  if (engine.layer!=='terrain') return false;
  const zoom=engine.view.scale/engine.view.min;
  if (kind==='heritage' || kind==='park') return zoom>=1.3;
  if (kind==='road' || kind==='rail') return zoom>=1.7;
  if (kind==='air' || kind==='port') {
    const traffic=kind==='port' ? item?.metrics?.cargo_tonnes : item?.weight;
    return zoom>=2.5 && (!item || zoom>=4 || traffic>=1e7);
  }
  return kind==='university' && zoom>=4;
}

function defaultObstacles(view,options,visibleHeight) {
  const {width,height}=view;
  if (width>600 && !options.sheet) return [];
  const unit=Math.min(width,600)/750;
  const bottom=height-218*unit-(options.safeBottom??0);
  const strip=options.nationalStrip?71*unit:0;
  const heading=(options.hasScope?265:215)*unit+strip;
  return [
    {left:0,top:0,right:width,bottom:88*unit+strip},
    {left:20*unit,top:106*unit+strip,right:Math.min(width-20*unit,315*unit),bottom:heading},
    {left:width-178*unit,top:bottom-365*unit,right:width,bottom},
    {left:15*unit,top:bottom-125*unit,right:width-185*unit,bottom},
    {left:0,top:Math.min(bottom,visibleHeight),right:width,bottom:height}
  ];
}

function createStrategyMap(engine) {
  const {atlas,store}=engine;
  const originals=new Map();
  for (const [index,original] of atlas.cities.entries()) {
    const region=store.cityMarkers.get(original.name);
    if (!region) continue;
    const old=originals.get(region.id);
    if (!old || (original.rank??Infinity)<(old.original.rank??Infinity)) {
      originals.set(region.id,{region,original,index});
    }
  }
  const cities=new Map(), flags=[], cores=[];
  const settlementPaths=new WeakMap();
  let order=[], obstacles=[], visibleHeight=0, industryData;
  const cityView={active:false,regionId:null,settlements:null,settlement:null};

  function rebuild(blocks) {
    const records=new Map([...originals].map(([id,{region}])=>[id,region]));
    if (blocks) {
      for (const id of municipalities) {
        const region=store.getRegion(id);
        if (region) records.set(id,region);
      }
      for (const block of blocks) {
        for (const region of block) {
          const base=store.getRegion(region.id)??region;
          if (base.level==='city' || municipalities.has(base.id)) records.set(base.id,region);
        }
      }
    }
    cities.clear();
    for (const [id,source] of records) {
      const original=originals.get(id);
      const region=store.getRegion(id)??source;
      // Use packed rings and keep the compact records' SVG getter lazy.
      const updated=source===region ? region : { ...region,rings:source.rings??region.rings,
        profile:source.profile??region.profile,metrics:{...region.metrics,...source.metrics} };
      const {x,y}=original?.original??updated;
      if (![x,y].every(Number.isFinite)) continue;
      const {signature,group}=describeIndustry(updated,store.censusProfile);
      const city={region:updated,original:original?.original,index:original?.index,x,y,signature,group,banners:new Map()};
      city.tier=cityArt.tier(city);
      city.banner=bannerArt.describe(city);
      cities.set(id,city);
    }
    order=[...cities.values()].sort((a,b)=>
      Number(b.region.id===110000)-Number(a.region.id===110000) ||
      Number(isCapital(b))-Number(isCapital(a)) ||
      (b.region.metrics.pop??0)-(a.region.metrics.pop??0) || a.region.id-b.region.id);
    flags.length=0;
    cores.length=0;
  }
  rebuild();

  function setCityIndustryData(blocks) {
    if (blocks===industryData) return;
    industryData=blocks;
    rebuild(blocks);
  }

  function activeCityId() {
    return cityView.active ? cityView.regionId : store.selectedRegion()?.id;
  }

  function terrainVisible() {
    return engine.citiesOn && engine.layer==='terrain' && Boolean(engine.terrainScene) &&
      !engine.overlays.some(hook=>hook.hideCities?.());
  }

  function drawCities(ctx,pass) {
    if (!terrainVisible()) return;
    cityArt.draw(ctx,order,activeCityId(),engine.view,engine.terrainScene,engine.base.country?.path,pass);
  }

  function placeFlag(ctx,city,px,py,focused,yieldTray,compact,zoom,airHubs) {
    const {width,ratio}=engine.view;
    const rise=cityArt.rise(city,engine.view,terrainVisible());
    const anchor=py-Math.max(4,rise);
    const modes=focused || yieldTray ? ['yield','full','compact'] : zoom>=1.7 ? ['full','compact'] : ['compact'];
    for (const mode of modes) {
      const design=bannerArt.layout(ctx,city,mode,focused,compact,ratio);
      const w=design.width, h=design.height;
      if (w>width-6) continue;
      const clamp=left=>Math.max(3,Math.min(width-w-3,Math.round(left)));
      const top=Math.round(anchor-h-6);
      const positions=[[clamp(px-w/2),top]];
      if (focused || city.region.id===110000) {
        positions.push([clamp(px-w/2),Math.round(py+Math.max(9,rise*.80))],
          [clamp(px+12),Math.round(py-h/2)],[clamp(px-w-12),Math.round(py-h/2)]);
      }
      let fallback=null;
      for (const [left,y] of positions) {
        if (y<3 || y+h>visibleHeight-3) continue;
        const boxAt=left=>({city,px,py,anchor,design,left,top:y,right:left+w,bottom:y+h});
        const hub=airHubs.find(other=>mapBoxesOverlap(boxAt(left),other,5));
        const offsets=hub?[Math.floor(hub.left-w-5),Math.ceil(hub.right+5)]
          .filter(pos=>Math.abs(pos-left)<=36).sort((a,b)=>Math.abs(a-left)-Math.abs(b-left)).map(clamp):[];
        for (const pos of [left,...offsets]) {
          const box=boxAt(pos);
          if (obstacles.some(other=>mapBoxesOverlap(box,other,4)) ||
              flags.some(other=>mapBoxesOverlap(box,other,6,4))) continue;
          if (!airHubs.some(other=>mapBoxesOverlap(box,other,5))) return box;
          fallback??=box;
        }
      }
      if (fallback) return fallback;
    }
    return null;
  }

  function drawFlags(ctx,activeId,zoom) {
    const {ratio}=engine.view;
    ctx.save();
    try {
      for (const flag of flags) {
        const {city,px,py,anchor,design,left,top,right,bottom}=flag;
        const capital=city.region.id===110000, active=city.region.id===activeId;
        ctx.globalAlpha=cityView.active && !active ? .35 : 1;
        if (!design || !terrainVisible() || zoom<1.95 || !city.tier) {
          if (!design || !flags.some(other=>other!==flag && other.design &&
              mapBoxesOverlap({left:px-4,right:px+4,top:py-4,bottom:py+4},other))) {
            bannerArt.pip(ctx,px,py,capital,active,Boolean(design));
          }
        }
        if (!design) continue;
        const edge=Math.min(right-7,Math.max(left+7,px));
        const tone=active?'#ffe8a2':'#bd9857';
        if (bottom+2<=anchor) {
          polygon(ctx,tone,[edge-4,bottom-1],[edge+4,bottom-1],[edge,Math.min(anchor,bottom+5)]);
        } else if (top>py) {
          polygon(ctx,tone,[edge-4,top+2],[edge+4,top+2],[edge,top-4]);
        } else if (px<left || px>right) {
          const side=px<left?left:right;
          const y=Math.min(bottom-7,Math.max(top+7,py));
          polygon(ctx,tone,[side,y-4],[side,y+4],[side+(px<left?-5:5),y]);
        }
        bannerArt.draw(ctx,design,left,top,ratio);
      }
    } finally {
      ctx.restore();
    }
  }

  function layoutAndDrawFlags(ctx,options={}) {
    flags.length=0;
    cores.length=0;
    const {view,layer}=engine, {width,height,scale,min}=view;
    const zoom=scale/min, compact=options.compact??width<600;
    const sheetSpace=options.sheet==='full'?.72:options.sheet==='half'?.43:0;
    const usable=height*(1-sheetSpace)-(options.safeBottom??0)-(sheetSpace?40:0);
    visibleHeight=Math.max(0,Math.min(height,options.visibleHeight??usable));
    obstacles=options.obstacles??defaultObstacles(view,options,visibleHeight);
    if (engine.pointTopic() || engine.overlays.some(hook=>hook.hideCities?.()) ||
        !['terrain','hex','waters'].includes(layer) && !engine.registry.indicatorSpecs[layer]) return flags;
    const activeId=activeCityId(), active=cities.get(activeId);
    const visible=[];
    for (const city of active?[active,...order.filter(city=>city!==active)]:order) {
      const point=engine.screenAt(city.x,city.y);
      const px=Math.round(point.x),py=Math.round(point.y);
      if (![px,py].every(Number.isFinite)) continue;
      if (terrainVisible() && zoom>4 && city.tier) {
        const r=cityArt.rise(city,view,true);
        if (px+r>0 && px-r<width && py+r>0 && py-r<visibleHeight) cores.push({x:px,y:py-r*.14,rx:r,ry:r*.87});
      }
      if ((!engine.citiesOn && !(cityView.active && city===active)) ||
          px<4 || px>width-4 || py<5 || py>visibleHeight-5 || (store.level==='county' && city!==active)) continue;
      visible.push({city,px,py});
    }
    const airHubs=zoom>4?(options.airHubs??[]).flatMap(({position:[x,y]})=>{
      const p=engine.screenAt(x,y);
      return p.x>=0 && p.x<=width && p.y>=0 && p.y<=visibleHeight
        ? [{left:p.x-9,right:p.x+9,top:p.y-9,bottom:p.y+9}] : [];
    }):[];
    const yields=new Set(zoom>=2.2?visible.filter(({city})=>city.banner.yields.length)
      .sort((a,b)=>(b.city.region.metrics.pop??0)-(a.city.region.metrics.pop??0))
      .slice(0,compact?5:7).map(({city})=>city):[]);
    const dots=[];
    for (const entry of visible) {
      const {city,px,py}=entry, focused=city===active;
      const wants=focused || city.original?.rank===1 || isCapital(city) || zoom>=1.7 || city.region.metrics.pop>=3500000;
      const flag=wants && placeFlag(ctx,city,px,py,focused,yields.has(city),compact,zoom,airHubs);
      if (flag) flags.push(flag);
      else dots.push(entry);
    }
    for (const {city,px,py} of dots) {
      const r=city.region.id===110000?7:5;
      const dot={city,px,py,left:px-r,top:py-r,right:px+r,bottom:py+r};
      if (!obstacles.some(other=>mapBoxesOverlap(dot,other,1)) && !flags.some(other=>mapBoxesOverlap(dot,other,1))) flags.push(dot);
    }
    drawFlags(ctx,activeId,zoom);
    return flags;
  }

  function hitFlag(point) {
    const flag=flags.find(box=>boxContains(box,point));
    if (!flag) return null;
    const {city}=flag, region=store.getRegion(city.region.id)??city.region;
    return city.index == null ? {type:'region',region,isStrategyCity:true} : {type:'city',index:city.index,region};
  }

  function overlapsCore(box) {
    return cores.some(({x,y,rx,ry})=>{
      const dx=Math.max(0,box.left-x,x-box.right);
      const dy=Math.max(0,box.top-y,y-box.bottom);
      return (dx/rx)**2+(dy/ry)**2<1;
    });
  }

  function regionShape(region) {
    return engine.regionShape(region)??engine.regionShape(cities.get(region.id)?.region??region);
  }

  function cityFacilitiesIn(region,civilData) {
    const geometryForRegion=regionShape(region);
    if (!geometryForRegion) return [];
    return (civilData?.points??[]).filter(({position})=>position?.every(Number.isFinite) &&
      geometry.pointInRegion(position[0],position[1],region,()=>geometryForRegion.rings));
  }

  function citySettlementsIn(region,urbanData) {
    const rings=regionShape(region)?.rings;
    if (!rings?.length) return [];
    return (urbanData?.places??[]).filter(place=>{
      const [x,y]=place.point??place.position??[place.x,place.y];
      return geometry.pointInRegion(x,y,region,()=>rings);
    }).sort((a,b)=>(b.population??0)-(a.population??0));
  }

  function settlementPath(place) {
    if (!place?.parts?.length) return null;
    if (!settlementPaths.has(place)) settlementPaths.set(place,geometry.buildCanvasPath(engine.canvas,place.parts.flat()));
    return settlementPaths.get(place);
  }

  function drawCitySettlement(ctx,place) {
    const outline=settlementPath(place), {scale}=engine.view;
    if (!outline) return;
    ctx.save();
    try {
      ctx.fillStyle='#75d5bd48';
      ctx.strokeStyle='#9fe1cd';
      ctx.lineWidth=2.2/scale;
      ctx.setLineDash([5/scale,3/scale]);
      geometry.shape(ctx,outline,'fill','evenodd');
      geometry.shape(ctx,outline,'stroke');
    } finally {
      ctx.restore();
    }
  }

  function drawCityViewFocus(ctx,region,settlements=[]) {
    const boundary=regionShape(region);
    if (!boundary?.rings.length) return;
    const {width,height,ratio,scale,x,y}=engine.view;
    const start=engine.worldAt(-1,-1), end=engine.worldAt(width+1,height+1);
    const outer=[start.x,start.y,end.x,start.y,end.x,end.y,start.x,end.y];
    const mask=geometry.buildCanvasPath(engine.canvas,[outer,...boundary.rings]);
    ctx.save();
    try {
      ctx.setTransform(ratio*scale,0,0,ratio*scale,x*ratio,y*ratio);
      ctx.fillStyle='#08172c69';
      geometry.shape(ctx,mask,'fill','evenodd');
      ctx.save();
      try {
        geometry.shape(ctx,boundary.path,'clip','evenodd');
        ctx.fillStyle='#ffe09b13';
        geometry.shape(ctx,boundary.path,'fill','evenodd');
        ctx.strokeStyle='#c2e5bd61';
        ctx.fillStyle='#a6d3ae2e';
        ctx.lineWidth=1/scale;
        for (const place of settlements) {
          const outline=settlementPath(place);
          geometry.shape(ctx,outline,'fill','evenodd');
          geometry.shape(ctx,outline,'stroke');
        }
        drawCitySettlement(ctx,cityView.settlement);
      } finally {
        ctx.restore();
      }
      ctx.lineJoin='round';
      for (const [weight,color] of [[9,'#eeb25a35'],[5,'#ffcf7990'],[2,'#ffecb0']]) {
        ctx.lineWidth=weight/scale;
        ctx.strokeStyle=color;
        geometry.shape(ctx,boundary.path,'stroke');
      }
    } finally {
      ctx.restore();
    }
  }

  return {
    cities,flags,cores,cityView,setCityIndustryData,drawCities,layoutAndDrawFlags,hitFlag,overlapsCore,
    get strategyCityOrder() { return order; },
    get obstacles() { return obstacles; },
    get visibleHeight() { return visibleHeight; },
    strategyObjectVisible:(kind,item,civilState)=>strategyObjectVisible(engine,kind,item,civilState),
    regionShape,cityFacilitiesIn,citySettlementsIn,drawCityViewFocus,drawCitySettlement
  };
}

module.exports = { createStrategyMap, mapBoxesOverlap, boxContains, strategyObjectVisible };
