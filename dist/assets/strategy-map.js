'use strict';

const strategyCities = new Map();
const strategyFlags = [];
const terrainGeometry = new Map();
const cityArchive = {region:null,focus:null,previous:null,returnView:null,open:new Set()};
const terrainStamps = {
  forest: new Path2D('M0 -5L-4 1H-2L-5 4H5L2 1H4ZM-1 4H1V6H-1Z'),
  crops: new Path2D('M-5 3L-1 -3L0 -3L-4 3ZM-2 3L2 -3L3 -3L-1 3ZM1 3L5 -3L6 -3L2 3Z'),
  water: new Path2D('M-7 1Q-4 -2 -1 0T5 -1L7 -1Q3 3 0 2T-7 2Z'),
  built: new Path2D('M-5 4V-1H-2V4ZM-1 4V-5H2V4ZM3 4V-2H6V4Z'),
  mountain: new Path2D('M-7 4L-1 -6L2 -1L4 -3L8 4H5L4 1L2 3L-1 -2L-5 4Z'),
};
const terrainInk = {forest:'#244c37',crops:'#dac78a',water:'#8fcad0',built:'#ecd7b0',mountain:'#eee3c2'};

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
    strategyCities.set(region.id,{region,signature,group,original,x,y,button});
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
}

function selectAtlasCity(index) {
  const region=geography.cityMarkers.get(atlas.cities[index].name);
  if (region) selectRegion(region.id,true);
}

function scheduleStrategyTerrain() {
  const load=()=>{ if (atlas && !hexView.data) activateHex(); };
  if ('requestIdleCallback' in window) requestIdleCallback(load,{timeout:1200});
  else setTimeout(load,200);
}

function drawStrategyTerrain() {
  if (!hexView.data || layer==='hex') return;
  if (layer!=='terrain') {
    context.fillStyle='#101d2452';
    context.fillRect(0,0,atlas.width,atlas.height);
    return;
  }
  const {scale}=view;
  const ratio=scale/view.min;
  const spacing=ratio<1.7?150:ratio<5?50:15;
  const level=hexView.levels.find(grid=>grid.spacingKm===spacing);
  const [ox,oy]=hexView.data.origin;
  const stride=level.spacing*Math.sqrt(3)/2;
  const start=worldAt(0,0), end=worldAt(view.width,view.height);
  const tileSize=level.spacing*8;
  const west=Math.floor(start.x/tileSize)*tileSize;
  const north=Math.floor(start.y/tileSize)*tileSize;
  const east=Math.ceil(end.x/tileSize)*tileSize;
  const south=Math.ceil(end.y/tileSize)*tileSize;
  const key=[spacing,west,north,east,south].join(':');
  if (!terrainGeometry.has(key)) {
    terrainGeometry.clear();
    terrainGeometry.set(key,buildTerrainGeometry(level,ox,oy,stride,west,north,east,south));
  }
  const {fills,stamps}=terrainGeometry.get(key);
  context.save();
  context.clip(countryPath,'evenodd');
  for (const [index,color] of ['#365746','#b9a770','#458b94','#b48d70','#9f987a'].entries()) {
    context.fillStyle=color;
    context.globalAlpha=spacing===150?.10:.23;
    context.fill(fills[index]);
    context.globalAlpha=spacing===150?.36:.5;
    context.strokeStyle='#e6d2a1';
    context.lineWidth=.65/scale;
    context.stroke(fills[index]);
  }
  for (const [type,x,y,share] of stamps) {
    context.save();
    context.translate(x,y);
    const size=Math.min(1.5,level.spacing*scale/18)/scale;
    context.scale(size,size);
    context.globalAlpha=.36+Math.min(share,70)/180;
    context.fillStyle=terrainInk[type];
    context.fill(terrainStamps[type]);
    context.restore();
  }
  context.restore();
}

function buildTerrainGeometry(level,ox,oy,stride,west,north,east,south) {
  const fills=Array.from({length:5},()=>new Path2D());
  const stamps=[];
  for (let r=Math.floor((north-oy)/stride)-1;r<=Math.ceil((south-oy)/stride)+1;r++) {
    const row=level.rows.get(r);
    if (!row) continue;
    const q0=Math.floor((west-ox)/level.spacing-r/2)-1;
    const q1=Math.ceil((east-ox)/level.spacing-r/2)+1;
    for (let q=q0;q<=q1;q++) {
      const cell=row.get(q);
      if (!cell || !cell[8]) continue;
      const [,,elevation,,forest,crops,built,water]=cell;
      const cover=[forest,crops,water,built];
      const largest=cover.indexOf(Math.max(...cover));
      const bin=cover[largest]>=24?largest:4;
      hexCorners(fills[bin],level,q,r);
      if (level.spacingKm===150) continue;
      const x=ox+level.spacing*(q+r/2), y=oy+r*stride;
      if (forest>=18) stamps.push(['forest',x-level.spacing*.18,y-level.spacing*.14,forest]);
      if (crops>=18) stamps.push(['crops',x+level.spacing*.16,y+level.spacing*.17,crops]);
      if (water>=16) stamps.push(['water',x,y-level.spacing*.16,water]);
      if (built>=8) stamps.push(['built',x+level.spacing*.19,y-level.spacing*.16,built]);
      if (elevation>=2600 && water<12) stamps.push(['mountain',x,y,42]);
    }
  }
  return {fills,stamps};
}

function strategyObjectVisible(kind,item) {
  if (civil.disabled.has(kind)) return false;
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
  const {width,height,scale,x,y}=view;
  const ratio=scale/view.min;
  const selectedId=selectedRegion()?.id;
  const visibleLayer=layer==='terrain'||layer==='hex'||layer==='waters'
    || (Boolean(indicatorSpecs[layer]) && !isTransportPointLayer() && !isEnergyLayer(layer) && !isKnowledgeLayer(layer));
  const cities=[...strategyCities.values()].sort((a,b)=>Number(b.region.id===selectedId)-Number(a.region.id===selectedId)
    || (b.region.metrics.pop??0)-(a.region.metrics.pop??0));
  const controls=[...map.querySelectorAll('.region-toolbar,.map-heading,.map-tools,.map-ranking,.south-inset,.navigator,.map-bottom,.layer-bar')]
    .filter(node=>node.offsetWidth);
  const origin=map.getBoundingClientRect();
  const visibleHeight=mobile.matches&&!sidebar.hidden?sidebar.getBoundingClientRect().top-origin.top:height;
  const obstacles=controls.map(node=>{
    const {left,top,right,bottom}=node.getBoundingClientRect();
    return {left:left-origin.left,top:top-origin.top,right:right-origin.left,bottom:bottom-origin.top};
  });
  const intersects=(a,b,gap)=>a.left<b.right+gap && a.right>b.left-gap && a.top<b.bottom+gap && a.bottom>b.top-gap;
  const font=width<600?11:12;
  context.font=`650 ${font}px "PingFang SC",sans-serif`;
  for (const {region,signature,group,original,button,x:wx,y:wy} of cities) {
    const px=x+wx*scale, py=y+wy*scale;
    const active=region.id===selectedId && sidebar.classList.contains('is-open');
    const inView=px>=4 && px<=width-4 && py>=10 && py<visibleHeight-5;
    if (!citiesOn || !visibleLayer || !inView || geography.level==='county' && !active) {
      button.hidden=true;
      continue;
    }
    const pop=region.metrics.pop;
    const population=Number.isFinite(pop)?indicatorValue(pop,indicatorSpecs.population,true):'';
    const name=region.short+(population?'  '+population:'');
    const badge=signature && (active||ratio>=1.7)?signature.short:'';
    const growth=region.profile?.populationHistory;
    const detail=(ratio>=5||active)?[
      Number.isFinite(region.metrics.gdp)?indicatorValue(region.metrics.gdp,indicatorSpecs.economy,true)+' · '+indicatorYear(indicatorSpecs.economy,region.level).slice(0,4)+'年':'',
      growth?.[0]>0?`人口 ${profilePercent.format(growth[1]/growth[0]-1)} · 2010–20`:'',
    ].filter(Boolean).join('  /  '):'';
    const topText=badge?name+'  ·  '+badge:name;
    const w=Math.ceil(Math.max(context.measureText(topText).width,context.measureText(detail).width)+16);
    const h=detail?34:21;
    const flagLeft=Math.max(3,Math.min(width-w-3,px-w/2));
    const style={width:w,height:h,px,py,topText,detail,active,color:cityIndustryGroups[group].color,font};
    const candidates=[{left:flagLeft,top:py-h-7}];
    if (active) candidates.push({left:flagLeft,top:py+8});
    const wantsFlag=active || original?.rank===1 || ratio>=1.7 || (pop??0)>=3500000;
    const flag=wantsFlag && candidates.map(({left,top})=>({...style,left,top,right:left+w,bottom:top+h}))
      .find(candidate=>candidate.top>=3 && candidate.bottom<=visibleHeight-3
        && !obstacles.some(obstacle=>intersects(candidate,obstacle,3))
        && !strategyFlags.some(other=>other.width && intersects(candidate,other,4)));
    const dot={left:px-5,right:px+5,top:py-5,bottom:py+5,px,py,active};
    if (!flag && (obstacles.some(obstacle=>intersects(dot,obstacle,2)) ||
        strategyFlags.some(other=>intersects(dot,other,2)))) {
      button.hidden=true;
      continue;
    }
    const bounds=flag||dot;
    strategyFlags.push(bounds);
    button.hidden=false;
    button.classList.toggle('selected',active);
    button.classList.toggle('dot-only',!flag);
    button.style.transform=`translate(${bounds.left}px,${bounds.top}px)`;
    button.style.width=(bounds.right-bounds.left)+'px';
    button.style.height=(bounds.bottom-bounds.top)+'px';
    button.title=[region.name,population,badge,detail].filter(Boolean).join(' · ');
  }
}

function drawStrategyFlags() {
  context.save();
  context.textBaseline='middle';
  context.textAlign='left';
  for (const flag of strategyFlags) {
    const {left,top,width,height,px,py,topText,detail,color,active,font}=flag;
    if (width) {
      context.fillStyle=active?'#594925':'#233128';
      context.strokeStyle=active?'#f6d379':'#a79869';
      context.lineWidth=1;
      context.fillRect(left,top,width,height);
      context.strokeRect(left+.5,top+.5,width-1,height-1);
      context.fillStyle=color;
      context.fillRect(left+1,top+1,3,height-2);
      context.fillStyle='#f5edd7';
      context.font=`650 ${font}px "PingFang SC",sans-serif`;
      context.fillText(topText,left+8,top+10.5);
      if (detail) {
        context.fillStyle='#dfd5b5';
        context.font='10px "PingFang SC",sans-serif';
        context.fillText(detail,left+8,top+24);
      }
      context.beginPath();
      context.moveTo(px,top>py?top:flag.bottom);
      context.lineTo(px,py);
      context.stroke();
    }
    context.beginPath();
    context.arc(px,py,active?4.5:width?3:2,0,Math.PI*2);
    context.fillStyle=active?'#ffe297':'#ead5a3';
    context.fill();
  }
  context.restore();
}

function requestCityArchive() {
  if (!civil.data && !civil.loading && !civil.error) initializeCivil();
  activateUrbanCenters(false,urbanFixed);
}

function refreshCityArchive() {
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
  const [left,top,right,bottom]=region.bounds;
  const path=getRegionPath(region);
  const kinds=['air','port','university','heritage','park','station','power'];
  const local=civil.points.filter(item=>{
    const [x,y]=item.position;
    return x>=left && x<=right && y>=top && y<=bottom && context.isPointInPath(path,x,y,'evenodd');
  });
  const facilities=kinds.flatMap(kind=>local.filter(item=>item.kind===kind).slice(0,4));
  const settlements=urbanFixed.data?.places.filter(place=>place.cityId===region.id || place.provinceId===region.id || place.countyId===region.id)
    .sort((a,b)=>b.population-a.population)??[];
  const section=(key,label,rows,available,failed)=>`<details data-city-section="${key}"${cityArchive.open.has(key)?' open':''}>
    <summary>${label}${available?' · '+rows.length:''}</summary>
    ${rows.length?`<ul class="city-map-list">${rows.join('')}</ul>`:failed?
      '<p>资料载入失败</p><button type="button" class="utility-button" data-city-retry>重试</button>':
      `<p>${available?'当前范围无收录记录。':'正在载入资料…'}</p>`}</details>`;
  const button=(kind,id,label,info)=>`<li><button type="button" data-city-kind="${kind}" data-city-point="${textHTML(id)}"
    aria-pressed="${cityArchive.focus?.kind===kind&&String(cityArchive.focus.id)===String(id)}">
    <span>${textHTML(label)}</span><small>${textHTML(info)}</small></button></li>`;
  return `<div id="city-map-records" class="city-map-records">
    ${cityArchive.previous?`<button type="button" class="utility-button" data-city-back>返回 ${textHTML(getRegion(cityArchive.previous)?.name)}</button>`:''}
    ${section('facility','地图设施',facilities.map(item=>button('facility',item.id,item.name,civilLayers[item.kind].name)),civil.data,civil.error)}
    ${section('settlement','模型聚居区',settlements.slice(0,12).map(item=>button('settlement',item.id,urbanName(item),'2025 年 · 模型范围')),urbanFixed.data,urbanFixed.error)}
  </div>`;
}

function drawCitySettlement() {
  if (panelMode!=='details' || !sidebar.classList.contains('is-open') || cityArchive.focus?.kind!=='settlement') return;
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
