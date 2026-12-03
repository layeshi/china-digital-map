'use strict';

const strategyCities = new Map();
const strategyFlags = [];
const strategyCityCores = [];
const cityArchive = {region:null,focus:null,previous:null,returnView:null,returnLabel:null,open:new Set()};
let strategyCityOrder = [];
let strategyCityHover = null;
let strategyObstacles = [];

function mapBoxesOverlap(a,b,gapX=0,gapY=gapX) {
  return a.left<b.right+gapX && a.right>b.left-gapX && a.top<b.bottom+gapY && a.bottom>b.top-gapY;
}

function initializeStrategyMap() {
  const originals = new Map(atlas.cities.map(city=>[geography.cityMarkers.get(city.name)?.id,city]));
  function addCity(region,signature,group,x,y,original) {
    const button=original?.button??document.createElement('button');
    if (!original) {
      button.type='button';
      button.className='city';
      button.addEventListener('click',()=>selectRegion(region.id,true));
      labelLayer.append(button);
    }
    button.dataset.cityCode=region.id;
    button.replaceChildren();
    button.setAttribute('aria-label',region.name);
    const city={region,signature,group,original,x,y,button,banners:new Map()};
    city.tier=cityArt.tier(city);
    city.banner=bannerArt.describe(city);
    city.label=[region.name,city.banner.population,signature?.short,
      city.banner.growth && '2010–2020 年人口 '+city.banner.growth].filter(Boolean).join(' · ');
    button.title=city.label;
    button.addEventListener('pointerenter',event=>{
      if (event.pointerType!=='mouse' || strategyCityHover===city) return;
      strategyCityHover=city;
      queueDraw();
    });
    button.addEventListener('pointerleave',()=>{
      if (strategyCityHover!==city) return;
      strategyCityHover=null;
      queueDraw();
    });
    strategyCities.set(region.id,city);
  }
  for (const {region,signature,group,x,y} of cityIndustries.places) {
    addCity(region,signature,group,x,y,originals.get(region.id));
  }
  for (const [id,original] of originals) {
    if (strategyCities.has(id)) continue;
    const region=getRegion(id);
    if (region) addCity(region,null,'unclassified',original.x,original.y,original);
    else original.button.remove();
  }
  strategyCityOrder=[...strategyCities.values()].sort((a,b)=>
    Number(b.region.id===110000)-Number(a.region.id===110000)
    || Number(b.original?.rank===1||municipalities.has(b.region.id))-Number(a.original?.rank===1||municipalities.has(a.region.id))
    || (b.region.metrics.pop??0)-(a.region.metrics.pop??0));
}

function selectAtlasCity(index) {
  const region=geography.cityMarkers.get(atlas.cities[index].name);
  if (region) selectRegion(region.id,true);
}

function strategyObjectVisible(kind,item) {
  if (strategyObjectsHidden) return false;
  if (civil.disabled.has(kind)) return false;
  if (kind==='trade') return civil.active.has(kind);
  if (civil.active.has(kind)) return true;
  if (layer!=='terrain') return false;
  const ratio=view.scale/view.min;
  if (kind==='road'||kind==='rail') return ratio>=1.7;
  if (kind==='heritage'||kind==='park') return ratio>=1.3;
  if (kind==='air'||kind==='port') return ratio>=2.5 && (!item || ratio>=4 || item.weight>=1e7);
  return kind==='university' && ratio>=4;
}

function drawCityMarkers() {
  strategyFlags.length=0;
  strategyCityCores.length=0;
  const {width,height,scale,x,y}=view;
  const zoom=scale/view.min;
  const active=sidebar.classList.contains('is-open')?strategyCities.get(selectedRegion()?.id):null;
  const visibleLayer=layer==='terrain'||layer==='hex'||layer==='waters'
    || (Boolean(indicatorSpecs[layer]) && !isTransportPointLayer() && !isEnergyLayer(layer) && !isKnowledgeLayer(layer));
  const origin=map.getBoundingClientRect();
  const visibleHeight=mobile.matches&&!sidebar.hidden?sidebar.getBoundingClientRect().top-origin.top:height;
  const controls=[...map.querySelectorAll('.region-toolbar,.map-heading,.compass,.map-tools,.map-ranking,.south-inset,.navigator,.map-bottom,.layer-bar,#mobile-ranking')];
  strategyObstacles=controls.filter(node=>node.offsetWidth).map(node=>{
    const {left,top,right,bottom}=node.getBoundingClientRect();
    return {left:left-origin.left,top:top-origin.top,right:right-origin.left,bottom:bottom-origin.top};
  });
  if (visibleHeight<height) strategyObstacles.push({left:0,right:width,top:visibleHeight,bottom:height});
  const cityViewPill=byId('city-view-focus');
  if (!cityViewPill.hidden) {
    const {left,top,right,bottom}=cityViewPill.getBoundingClientRect();
    const inset=4;
    strategyObstacles.push({left:left-origin.left-inset,top:top-origin.top-inset,
      right:right-origin.left+inset,bottom:bottom-origin.top+inset});
  }
  const compact=width<600;
  const reserveCityCores=zoom>4 && layer==='terrain' && citiesOn && terrainArt.visible();
  const airHubs=zoom>4 && strategyObjectVisible('air')?civil.airHubs.flatMap(({position:[wx,wy]})=>{
    const px=x+wx*scale,py=y+wy*scale;
    return px>=0 && px<=width && py>=0 && py<=visibleHeight
      ? [{left:px-12,right:px+12,top:py-12,bottom:py+12}] : [];
  }):[];
  const ordered=[active,strategyCityHover,...strategyCityOrder].filter((city,index)=>
    city && (index<2 ? index===0||city!==active : city!==active&&city!==strategyCityHover));
  const visible=[];
  for (const city of ordered) {
    const px=Math.round(x+city.x*scale),py=Math.round(y+city.y*scale);
    if (reserveCityCores && city.tier) {
      const radius=cityArt.rise(city);
      if (px+radius>0 && px-radius<width && py+radius>0 && py-radius<visibleHeight) {
        strategyCityCores.push({x:px,y:py-radius*.14,rx:radius,ry:radius*.87});
      }
    }
    if ((!citiesOn && !(cityViewState.active && city===active)) || !visibleLayer || px<4 || px>width-4 || py<5 || py>visibleHeight-5
        || (geography.level==='county' && city!==active)) {
      city.button.hidden=true;
      city.bounds=null;
      continue;
    }
    visible.push({city,px,py});
  }
  if (zoom>=2.2) {
    const priority=city=>city===active?2:city===strategyCityHover?1:0;
    visible.sort((a,b)=>priority(b.city)-priority(a.city)
      || (b.city.region.metrics.pop??0)-(a.city.region.metrics.pop??0));
  }
  const withYields=new Set(zoom>=2.2?visible.filter(({city})=>city.banner.yields.length)
    .sort((a,b)=>(b.city.region.metrics.pop??0)-(a.city.region.metrics.pop??0)).slice(0,compact?5:7).map(({city})=>city):[]);
  const dots=[];
  for (const entry of visible) {
    const {city,px,py}=entry;
    const focused=city===active || !cityViewState.active && city===strategyCityHover;
    const pop=city.region.metrics.pop??0;
    const wantsFlag=focused || city.original?.rank===1 || municipalities.has(city.region.id) || zoom>=1.7 || pop>=3500000;
    const flag=wantsFlag && placeCityFlag(entry,focused,withYields.has(city),compact,visibleHeight,airHubs);
    if (flag) setCityBounds(city,flag,city===active);
    else dots.push(entry);
  }
  const overview=layer==='terrain' && geography.level==='province' && !geography.parent && zoom<1.7;
  const dotLimit=overview?(compact?42:86):Infinity;
  let placedDots=0;
  for (const {city,px,py} of dots) {
    const r=city.region.id===110000?7:5;
    const center=Math.max(r,Math.min(width-r,px));
    const dot={city,px:center,py,left:center-r,top:py-r,right:center+r,bottom:py+r};
    if (placedDots>=dotLimit || strategyObstacles.some(other=>mapBoxesOverlap(dot,other,1)) ||
        strategyFlags.some(other=>mapBoxesOverlap(dot,other,1))) {
      city.button.hidden=true;
      city.bounds=null;
    } else {
      placedDots++;
      setCityBounds(city,dot,city===active);
    }
  }
}

function placeCityFlag({city,px,py},focused,yieldTray,compact,visibleHeight,airHubs) {
  const zoom=view.scale/view.min;
  const mode=compact&&focused&&cityViewState.active?'compact':focused||yieldTray?'yield':zoom>=1.7?'full':'compact';
  const rise=cityArt.rise(city);
  const anchor=py-Math.max(4,rise);
  const layouts=mode==='yield'?['yield','full','compact']:mode==='full'?['full','compact']:['compact'];
  for (const layout of layouts) {
    const design=bannerArt.layout(city,layout,focused,compact), {width:w,height:h}=design;
    if (w+12>view.width) continue;
    const clamp=left=>Math.max(6,Math.min(view.width-w-6,Math.round(left)));
    const top=Math.round(anchor-h-6);
    const options=[[clamp(px-w/2),top]];
    if (focused && city===strategyCityHover && city.bounds?.design) {
      options.unshift([clamp((city.bounds.left+city.bounds.right-w)/2),city.bounds.top]);
    }
    if (zoom>=2.2) {
      const shift=Math.min(36,w*.34);
      options.push([clamp(px-w/2-shift),top],[clamp(px-w/2+shift),top]);
    }
    if (focused || city.region.id===110000 || zoom>=2.2) {
      options.push([clamp(px-w/2),Math.round(py+Math.max(9,rise*.80))],
        [clamp(px+12),Math.round(py-h/2)],[clamp(px-w-12),Math.round(py-h/2)]);
    }
    if (zoom>=2.2 && layout==='compact' && (city.region.metrics.pop??0)>=4e6) {
      // A second row gives dense metro neighbours room when their standard slots are taken.
      for (const y of [top-h-8,Math.round(py+Math.max(9,rise*.80)+h+8)]) {
        options.push([clamp(px-w/2),y],[clamp(px-w*.85),y],[clamp(px-w*.15),y]);
      }
    }
    let fallback=null;
    for (const [left,y] of options) {
      if (y<3 || y+h>visibleHeight-3) continue;
      const positions=[left];
      const nearestHub=airHubs.find(hub=>mapBoxesOverlap({left,right:left+w,top:y,bottom:y+h},hub,5));
      if (nearestHub) {
        // Keep the original banner placement available if there is no room to clear the airport.
        const offsets=[Math.floor(nearestHub.left-w-5),Math.ceil(nearestHub.right+5)]
          .sort((a,b)=>Math.abs(a-left)-Math.abs(b-left));
        positions.push(...offsets.filter(candidate=>Math.abs(candidate-left)<=36).map(clamp));
      }
      for (const pos of positions) {
        const box={city,px,py,anchor,design,width:w,left:pos,top:y,right:pos+w,bottom:y+h};
        if (strategyObstacles.some(other=>mapBoxesOverlap(box,other,4)) ||
            strategyFlags.some(other=>mapBoxesOverlap(box,other,8,6))) continue;
        if (!airHubs.some(hub=>mapBoxesOverlap(box,hub,5))) return box;
        fallback??=box;
      }
    }
    if (fallback) return fallback;
  }
  return null;
}

function setCityBounds(city,box,active) {
  strategyFlags.push(box);
  const {button,bounds}=city;
  city.bounds=box;
  button.hidden=false;
  button.classList.toggle('selected',active);
  button.classList.toggle('dot-only',!box.design);
  if (bounds?.left!==box.left || bounds?.top!==box.top) button.style.transform=`translate(${box.left}px,${box.top}px)`;
  if (!bounds || bounds.right-bounds.left!==box.right-box.left) button.style.width=(box.right-box.left)+'px';
  if (!bounds || bounds.bottom-bounds.top!==box.bottom-box.top) button.style.height=(box.bottom-box.top)+'px';
}

function drawCityFlagPointer({px,py,anchor,left,top,right,bottom},color) {
  const targetY=bottom+2<=anchor?anchor:py;
  const midX=(left+right)/2,midY=(top+bottom)/2;
  const dx=px-midX,dy=targetY-midY;
  const rx=Math.abs(dx)/(right-midX),ry=Math.abs(dy)/(bottom-midY);
  if (Math.max(rx,ry)<=1) return;
  if (ry>=rx) {
    const edge=dy<0?top:bottom;
    const x=Math.max(left+7,Math.min(right-7,midX+dx/ry));
    const f=Math.min(1,5/Math.max(1,Math.hypot(px-x,targetY-edge)));
    atlasArt.polygon(context,color,[x-4,edge-Math.sign(dy)],[x+4,edge-Math.sign(dy)],
      [x+(px-x)*f,edge+(targetY-edge)*f]);
  } else {
    const edge=dx<0?left:right;
    const y=Math.max(top+7,Math.min(bottom-7,midY+dy/rx));
    const f=Math.min(1,5/Math.max(1,Math.hypot(px-edge,targetY-y)));
    atlasArt.polygon(context,color,[edge-Math.sign(dx),y-4],[edge-Math.sign(dx),y+4],
      [edge+(px-edge)*f,y+(targetY-y)*f]);
  }
}

function drawStrategyFlags() {
  context.save();
  const zoom=view.scale/view.min;
  for (const flag of strategyFlags) {
    const {city,px,py,design,left,top}=flag;
    const capital=city.region.id===110000;
    const active=city.button.classList.contains('selected')||!cityViewState.active&&city===strategyCityHover;
    context.globalAlpha=cityViewState.active&&city.region.id!==cityViewState.regionId ? .35 : 1;
    if (!design || layer!=='terrain' || zoom<1.95 || !terrainArt.visible() || !city.tier) {
      const clear=!design || !strategyFlags.some(other=>other!==flag && other.design &&
        px>=other.left-4 && px<=other.right+4 && py>=other.top-4 && py<=other.bottom+4);
      if (clear) bannerArt.pip(context,px,py,capital,active,Boolean(design));
    }
    if (!design) continue;
    drawCityFlagPointer(flag,active?'#ffe8a2':'#bd9857');
    bannerArt.draw(context,design,left,top);
  }
  context.restore();
}

function requestCityArchive() {
  if (!civil.data && !civil.loading && !civil.error) initializeCivil();
  activateUrbanCenters(false,urbanFixed);
}

function refreshCityArchive() {
  if (cityViewState.active) {
    refreshCityViewSites();
    return;
  }
  if (panelMode!=='details' || !strategyCities.has(selectedRegion()?.id)) return;
  const host=byId('city-map-records');
  if (host) host.outerHTML=cityArchiveMarkup(selectedRegion());
  queueDraw();
}

function citySignatureMarkup(region) {
  const feature=strategyCities.get(region.id)?.signature;
  if (!feature) return '';
  return `<div class="city-signature"><strong>${textHTML(feature.short)}</strong>
    <span>样本占比是全国的 ${profileRatio.format(feature.quotient)} 倍</span><small>2020 年七普长表</small></div>`;
}

function cityArchiveMarkup(region) {
  const city=strategyCities.get(region.id);
  if (!city) return '';
  if (cityArchive.region!==region.id) {
    cityArchive.region=region.id;
    cityArchive.open.clear();
    cityArchive.focus=null;
  }
  const kinds=['air','port','university','heritage','park','station','power'];
  const local=cityFacilitiesIn(region);
  const facilities=kinds.flatMap(kind=>local.filter(item=>item.kind===kind).slice(0,4));
  const settlements=citySettlementsIn(region);
  const section=(key,label,rows,available,failed)=>`<details data-city-section="${key}"${cityArchive.open.has(key)?' open':''}>
    <summary>${label}${available?' · '+rows.length:''}</summary>
    ${rows.length?`<ul class="city-map-list">${rows.join('')}</ul>`:failed?
      '<p>资料载入失败</p><button type="button" class="utility-button" data-city-retry>重试</button>':
      `<p>${available?'当前范围无收录记录。':'正在载入资料…'}</p>`}</details>`;
  return `<div id="city-map-records" class="city-map-records">
    ${cityArchive.previous?`<button type="button" class="utility-button" data-city-back>返回 ${textHTML(getRegion(cityArchive.previous)?.name)}</button>`:''}
    ${section('facility','地图设施',facilities.map(item=>cityArchivePointButton('facility',item)),civil.data,civil.error)}
    ${section('settlement','模型聚居区',settlements.slice(0,12).map(item=>cityArchivePointButton('settlement',item)),urbanFixed.data,urbanFixed.error)}
  </div>`;
}

function cityArchivePointButton(kind,item) {
  const facility=kind==='facility';
  const label=facility?civilDisplayName(item):urbanArchiveName(item);
  const info=facility?' · '+civilFacilityType(item):'2025 年 · 模型范围';
  const title=facility?'':` title="${textHTML(label)} · #${textHTML(item.sourceId??item.id)}"`;
  return `<li><button type="button" data-city-kind="${kind}" data-city-point="${textHTML(item.id)}"${title}
    aria-pressed="${cityArchive.focus?.kind===kind&&String(cityArchive.focus.id)===String(item.id)}">
    <span>${textHTML(label)}</span><small>${textHTML(info)}</small></button></li>`;
}

function pointInCity(region,[x,y]) {
  const [left,top,right,bottom]=region.bounds;
  return x>=left && x<=right && y>=top && y<=bottom && context.isPointInPath(getRegionPath(region),x,y,'evenodd');
}

function cityFacilitiesIn(region) {
  context.save();
  context.resetTransform();
  const facilities=civil.points.filter(item=>pointInCity(region,item.position));
  context.restore();
  return deduplicateCivilFacilities(facilities);
}

function citySettlementsIn(region) {
  return urbanFixed.data?.places.filter(place=>place.cityId===region.id || place.provinceId===region.id || place.countyId===region.id)
    .sort((a,b)=>b.population-a.population)??[];
}

function drawCitySettlement() {
  if (!['details','cityView'].includes(panelMode) || !sidebar.classList.contains('is-open') || cityArchive.focus?.kind!=='settlement') return;
  const place=urbanFixed.data?.places.find(item=>String(item.id)===String(cityArchive.focus.id));
  if (!place) return;
  const outline=urbanOutline(place,urbanFixed);
  context.save();
  context.fillStyle='#75d5bd48';
  context.strokeStyle='#9fe1cd';
  context.lineWidth=2.2/view.scale;
  context.setLineDash([5/view.scale,3/view.scale]);
  context.fill(outline,'evenodd');
  context.stroke(outline);
  context.restore();
}

function bindCityArchive() {
  panelBody.addEventListener('toggle',event=>{
    const section=event.target.dataset.citySection;
    if (!section || !event.target.isConnected) return;
    if (event.target.open) cityArchive.open.add(section);
    else cityArchive.open.delete(section);
  },true);
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-city-retry')) {
      if (civil.error) initializeCivil();
      if (urbanFixed.error) activateUrbanCenters(true,urbanFixed);
    }
    if (button.hasAttribute('data-city-back')) {
      const previous=cityArchive.previous;
      cityArchive.previous=null;
      if (previous) selectRegion(previous,true);
    }
    const {cityKind,cityPoint}=button.dataset;
    if (!cityKind) return;
    const item=cityKind==='facility'?civil.points.find(row=>row.id===cityPoint):
      urbanFixed.data?.places.find(row=>String(row.id)===cityPoint);
    if (!item) return;
    cityArchive.focus={kind:cityKind,id:item.id};
    if (cityKind==='facility') {
      centerAt(...item.position,Math.max(view.scale,view.min*5));
      openCivilObject(item);
    } else {
      fitRegion({bounds:item.bounds},.65);
    }
    refreshCityArchive();
    panelBody.querySelector(`[data-city-point="${CSS.escape(cityPoint)}"]`)?.focus({preventScroll:true});
  });
}
