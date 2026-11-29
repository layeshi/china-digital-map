'use strict';

const rail = {data:null,loading:null,error:false,nodes:[],byId:new Map(),focus:null,direction:'out',query:'',edges:[],pixels:[]};
const railLegend=[['#c29152','较少班次'],['#ffe0a3','较多班次']];
const railLicense='https://creativecommons.org/licenses/by/4.0/';

function railDate() {
  const date=String(rail.data?.years[0]?.date ?? '待载入');
  return date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
}

function activateRail() {
  if (rail.loading) return;
  rail.error=false;
  rail.loading=loadGzipData('offline-rail','assets/rail-links.bin?v=38').then(data=>{
    if (data.version!==1 || data.scale!==1 || data.years.length!==1) throw new Error('铁路资料格式无法识别');
    rail.data=data;
    const markers=new Map();
    for (const city of atlas.cities) {
      const region=geography.cityMarkers.get(city.name);
      if (region) markers.set(String(region.id),[city.x,city.y]);
    }
    rail.nodes=data.cities.map((city,i)=>{
      const region=getRegion(city.id);
      if (!region) throw new Error(`铁路资料缺少区划 ${city.id}`);
      const point=markers.get(String(city.id)) ?? [region.x,region.y];
      return {...city,i,point,out:new Map(data.years[0].out[i]),in:new Map()};
    });
    rail.byId=new Map(rail.nodes.map(city=>[String(city.id),city]));
    for (const city of rail.nodes) for (const [i,count] of city.out) rail.nodes[i].in.set(city.i,count);
    if (!rail.byId.has(String(rail.focus))) rail.focus=null;
    rebuildRailEdges();
    if (layer==='railLink') updateLegend();
    if (panelMode==='rail') renderRailPanel();
    queueDraw();
  }).catch(error=>{
    rail.loading=null;
    rail.data=null;
    rail.error=true;
    if (layer==='railLink') updateLegend();
    if (panelMode==='rail') renderRailPanel();
    console.error(error);
  }).finally(()=>{
    if (advisorCouncilVisible() && dashboard.topic==='facilities') renderDashboard();
  });
}

function rebuildRailEdges() {
  const focus=rail.byId.get(String(rail.focus));
  const edges=[];
  if (focus) {
    const fromFocus=rail.direction==='out';
    const pairs=Array.from(fromFocus?focus.out:focus.in).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
    for (const [i,trains] of pairs) {
      const partner=rail.nodes[i];
      edges.push({a:fromFocus?focus:partner,b:fromFocus?partner:focus,trains});
    }
  } else {
    for (const city of rail.nodes) {
      for (const [i,count] of city.out) {
        const peer=rail.nodes[i];
        if (city.i>i && peer.out.has(city.i)) continue;
        edges.push({a:city,b:peer,trains:count+(peer.out.get(city.i)??0)});
      }
    }
    edges.sort((a,b)=>b.trains-a.trains || a.a.i-b.a.i || a.b.i-b.b.i);
  }
  rail.edges=edges.slice(0,focus?18:32);
}

function drawRailLinks() {
  if (layer!=='railLink' || !rail.data) return;
  const {scale}=view;
  const maximum=Math.max(1,...rail.edges.map(edge=>edge.trains));
  context.save();
  context.lineCap='round';
  context.setLineDash([4/scale,2.6/scale]);
  for (const {a,b,trains} of [...rail.edges].reverse()) {
    const [x,y]=a.point,[xx,yy]=b.point;
    const dx=xx-x,dy=yy-y;
    const length=Math.hypot(dx,dy);
    if (!length) continue;
    const curve=Math.min(.15*length,32);
    context.strokeStyle=trains/maximum>.42?'#ffe0a3':'#c29152';
    context.globalAlpha=.37+.55*trains/maximum;
    context.lineWidth=(1+2.7*Math.sqrt(trains/maximum))/scale;
    context.beginPath();
    context.moveTo(x,y);
    context.quadraticCurveTo((x+xx)/2-curve*dy/length,(y+yy)/2+curve*dx/length,xx,yy);
    context.stroke();
  }
  context.restore();
}

function drawRailNodes() {
  rail.pixels=[];
  if (layer!=='railLink' || !rail.data) return;
  const highlighted=new Set(rail.edges.flatMap(({a,b})=>[a.i,b.i]));
  const focus=rail.byId.get(String(rail.focus));
  const {x,y,scale,width,height}=view;
  context.save();
  context.lineWidth=1.2;
  for (const node of rail.nodes) {
    const [u,v]=node.point;
    const px=x+u*scale,py=y+v*scale;
    if (px<-12 || py<-12 || px>width+12 || py>height+12) continue;
    const marked=node===focus || highlighted.has(node.i);
    const radius=node===focus?6.5:marked?4.1:2.5;
    rail.pixels.push({node,px,py});
    context.beginPath();
    context.arc(px,py,radius,0,Math.PI*2);
    context.fillStyle=node===focus?'#f2c77e':marked?'#d5b97f':'#917c5b';
    context.strokeStyle='#1d2c28';
    context.fill();
    context.stroke();
  }
  const labels=focus ? [focus,...rail.edges.slice(0,6).map(e=>e.a===focus?e.b:e.a)] : [];
  context.font='600 12px "PingFang SC","Microsoft YaHei",sans-serif';
  context.textAlign='center';
  context.textBaseline='bottom';
  context.lineWidth=3;
  const labelBounds=[];
  for (const node of new Set(labels)) {
    const [u,v]=node.point;
    const px=x+u*scale,py=y+v*scale-8;
    const half=context.measureText(node.name).width/2+4;
    const box={l:px-half,r:px+half,t:py-13,b:py+1};
    if (labelBounds.some(other=>box.l<other.r && box.r>other.l && box.t<other.b && box.b>other.t)) continue;
    labelBounds.push(box);
    context.strokeStyle='#172722';
    context.fillStyle=node===focus?'#ffe2a3':'#f0e3c6';
    context.strokeText(node.name,px,py);
    context.fillText(node.name,px,py);
  }
  context.restore();
}

function hitRail(point) {
  if (layer!=='railLink') return null;
  let best=null,limit=100;
  for (const {node,px,py} of rail.pixels) {
    const distance=(point.x-px)**2+(point.y-py)**2;
    if (distance<limit) { best=node;limit=distance; }
  }
  return best;
}

function focusRailCity(id,locate=false) {
  const node=rail.byId.get(String(id));
  if (!node) return false;
  rail.focus=node.id;
  rail.query='';
  rebuildRailEdges();
  showPanel('rail',true);
  if (locate) centerAt(...node.point,Math.max(view.min,Math.min(view.scale,view.min*2.1)),true);
  queueDraw();
  return true;
}

function updateRailSearch() {
  const container=byId('rail-results');
  const query=rail.query.trim().toLowerCase();
  const matches=query?rail.nodes.filter(node=>[node.name,String(node.id)].some(value=>value.toLowerCase().includes(query))).slice(0,10):[];
  container.innerHTML=matches.length?matches.map(node=>
    `<button type="button" data-rail-city="${node.id}">${textHTML(node.name)}</button>`).join('')
    : query?'<p>检索范围为本资料已匹配的城市。</p>':'';
  container.hidden=!query;
}

function renderRailPanel() {
  if (!rail.data) {
    panelBody.innerHTML=`<section class="rail-panel"><h2>铁路直达联系</h2><p role="status">${rail.error?'铁路资料暂不可用。':'正在载入铁路资料。'}</p>
      ${rail.error?'<button type="button" class="utility-button" data-rail-retry>重试</button>':''}</section>`;
    return;
  }
  const focus=rail.byId.get(String(rail.focus));
  const subset = rail.edges.slice(0,focus?18:12);
  const {active_trips,trips_with_city_pairs}=rail.data.years[0];
  const source=rail.data.sources[0];
  panelBody.innerHTML=`<section class="rail-panel" aria-label="铁路直达联系">
    <div class="explorer-heading"><div><h2>${focus?textHTML(focus.name):'铁路直达联系'}</h2><p>${railDate()} · ${rail.nodes.length} 个已匹配城市</p></div>
      ${focus?'<button type="button" class="utility-button" data-rail-all>全国强联系</button>':''}</div>
    <label class="rail-search"><span>查找城市</span><input type="search" id="rail-query" maxlength="30" placeholder="名称或区划代码"></label>
    <div id="rail-results" class="rail-results" hidden></div>
    ${focus?`<nav class="analysis-switch" aria-label="班次方向">
      <button type="button" data-rail-dir="out" aria-pressed="${rail.direction==='out'}">本城发出</button>
      <button type="button" data-rail-dir="in" aria-pressed="${rail.direction==='in'}">本城到达</button></nav>`:''}
    <p class="dash-note">${focus?'按班次列出联系较强的地区。':'地图显示双向班次合计最高的 32 对，列表显示前 12 对。'} 同一趟车可由一城上车、另一城下车时计入直达班次。连线示意城市关系。</p>
    <ol class="rail-connections">${subset.map(({a,b,trains})=>{
      const city=focus===a?b:a;
      const name=focus?city.name:`${a.name} — ${b.name}`;
      return `<li><button type="button" data-rail-city="${city.id}"><span>${textHTML(name)}</span><b>${profilePopulation.format(trains)} 班</b></button></li>`;
    }).join('')}</ol>
    ${subset.length?'':'<p class="dash-empty">此方向暂无已纳入的联系。</p>'}
    <details class="rail-provenance"><summary>数据口径与来源</summary>
      <p>单日时刻表共 ${profilePopulation.format(active_trips)} 趟计划车，其中 ${profilePopulation.format(trips_with_city_pairs)} 趟可形成匹配城市对。按停站先后区分方向，同一车次与城市对按一次计。城市点使用区划代表位置或已收录的城市点。</p>
      <p>保留各城发向前 24、到达前 16 及这些城市对的反向正值。只展示已匹配并保留的联系。</p>
      <a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">中国铁路时刻表 GTFS · ${textHTML(source.creator)}</a>
      <a href="${railLicense}" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
      <a href="${textHTML(source.stationCoordinatesUrl)}" target="_blank" rel="noopener noreferrer">站点匹配坐标 © OpenStreetMap contributors</a></details>
  </section>`;
  byId('rail-query').value=rail.query;
  updateRailSearch();
}

function withinRailLayer() {
  if (layer!=='railLink') {
    resetNational();
    setLayer('railLink');
  }
  showPanel('rail',true);
}

function bindRail() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#rail-show-panel')) withinRailLayer();
  });
  panelBody.addEventListener('input', event=>{
    if (event.target.id!=='rail-query') return;
    rail.query=event.target.value;
    updateRailSearch();
  });
  panelBody.addEventListener('keydown',event=>{
    if (event.target.id!=='rail-query' || event.key!=='Enter' || event.isComposing) return;
    const first=byId('rail-results').querySelector('[data-rail-city]');
    if (!first) return;
    event.preventDefault();
    focusRailCity(first.dataset.railCity,true);
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='rail') return;
    const button=event.target.closest('button');
    if (!button) return;
    if (button.dataset.railCity) focusRailCity(button.dataset.railCity,true);
    if (button.dataset.railDir) {
      rail.direction=button.dataset.railDir;
      rebuildRailEdges();
      renderRailPanel();
      panelBody.querySelector(`[data-rail-dir="${rail.direction}"]`)?.focus({preventScroll:true});
      queueDraw();
    }
    if (button.hasAttribute('data-rail-all')) {
      rail.focus=null;
      rebuildRailEdges();
      renderRailPanel();
      fit();
      queueDraw();
    }
    if (button.hasAttribute('data-rail-retry')) activateRail();
  });
}
