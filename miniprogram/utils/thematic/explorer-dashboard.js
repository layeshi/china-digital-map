'use strict';

const { indicatorValue } = require('../format');
const { cropValue, cropMeasures } = require('./hex-resources');
const { createAdvisors,advisors } = require('./advisors');
const { number, detail, select, input, matching, listed, row, csv, dot, nearest, intersects, worldBounds,
  shape, memoize } = require('./view');

const topics = {
  people:['人口与教育','population','population2022','density','urban','urbanization2022','child','senior','outOfProvinceHukouPct',
    'schooling','higher','universities'],
  economy:['区域经济','economy','gdpPerCapita','gdpGrowth','industry','services','retail','budgetRevenue','budgetExpenditure',
    'agricultureJobs','manufacturing','knowledgeJobs'],
  living:['生活与公共服务','incomeAll','incomeUrban','incomeRural','housing','rentalHousingPct','ownerSourceHousingPct','tapwater','cars','beds'],
  land:['地形与土地覆盖','area','elevation','forest','cropland','built','watercover'],
  facilities:['交通与设施'],resources:['资源与农业'],culture:['奇观与人文'],council:['内阁总览']
};
const channels = { x:'横轴',y:'纵轴',size:'点大小',color:'点颜色' };
const modes = [['compare','指标对比'],['dashboard','专题顾问']];
const palette = ['#94c4ef','#89c9c4','#bed394','#e1be7c','#ed9d80'];

function quantile(sorted,q) {
  if (!sorted.length) return null;
  const i = (sorted.length-1)*q, a = Math.floor(i), b = Math.ceil(i);
  return sorted[a]+(sorted[b]-sorted[a])*(i-a);
}

function normalizedBounds(a,b) {
  const convert = value => value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : null;
  const min = convert(a), max = convert(b);
  return min != null && max != null && min>max ? [max,min] : [min,max];
}

function within(value,[min,max]) {
  return (min == null && max == null) || (Number.isFinite(value) && (min == null || value >= min) && (max == null || value <= max));
}

function createExplorer(engine,asset,cropSettings,railNodes) {
  const {store,registry} = engine, specs = registry.indicatorSpecs;
  const state = { active:false,mode:'compare',topic:'people',x:'schooling',y:'manufacturing',size:'',color:'',query:'',
    box:[],filters:[],sort:'',direction:'-1',focus:'',page:0 };
  const council=createAdvisors(engine,asset,quantile,railNodes);
  const dashboardActive=()=>state.active && state.mode==='dashboard';
  const datum = (region,key) => region.metrics?.[specs[key]?.property];
  const value = (region,key) => indicatorValue(datum(region,key),specs[key],true);
  const fields = () => [...new Set(Object.keys(channels).map(key => state[key]).filter(Boolean))];
  const metricButton = (id,label,value) => ({ id,label,kind:'metric',value,text:specs[value]?.name ?? '无' });
  const modeControls = () => [select('mode','分析方式',modes,state.mode,true)];
  const scopeName = () => (store.parent?.name ?? '全国')+' · '+registry.levelLabels[store.level];
  let cached, plotted = [];
  function model() {
    const pool = store.visible;
    const {x,y,query,filters,box,sort,direction} = state;
    const ready = store.regionScopeReady();
    const {layer,legendBand,legendRange}=engine;
    const legendSpec=specs[layer], legendFiltered=legendSpec && (legendBand!=null || legendRange!=null);
    const stamp = JSON.stringify([ready,x,y,query,filters,box,sort,direction,layer,legendBand,legendRange]);
    if (cached?.pool === pool && cached.stamp === stamp) return cached;
    const rows = (ready ? pool : []).map(region => ({ region,x:datum(region,x),y:datum(region,y) }));
    const pairs = rows.filter(item => Number.isFinite(item.x) && Number.isFinite(item.y));
    const requested = filters.map(item => ({ metric:item.metric,bounds:normalizedBounds(item.min,item.max) }))
      .filter(item => item.bounds.some(bound => bound != null));
    const xb = normalizedBounds(box[0],box[1]), yb = normalizedBounds(box[2],box[3]);
    const shown = rows.filter(item => (!legendFiltered || registry.matchesLegend(item.region,legendSpec,store.level,legendBand,legendRange)) &&
      (!query || [item.region.name,item.region.short,item.region.id,
      ...store.namedAncestors(item.region).map(item => item.name)].some(label => matching(label,query))) &&
      within(item.x,xb) && within(item.y,yb) && requested.every(filter => within(datum(item.region,filter.metric),filter.bounds)));
    const order = sort || y;
    shown.sort(({region:a},{region:b}) => {
      const name = a.name.localeCompare(b.name,'zh-CN');
      if (order === 'name') return Number(direction)*name;
      const p = datum(a,order), q = datum(b,order);
      return Number.isFinite(p) && Number.isFinite(q) ? Number(direction)*(p-q) || name :
        Number(Number.isFinite(q))-Number(Number.isFinite(p)) || name;
    });
    const filtered = Boolean(legendFiltered || query || requested.length || [...xb,...yb].some(limit => limit != null));
    const matched = filtered ? new Set(shown.map(item => String(item.region.id))) : null;
    cached = { pool,stamp,pairs,shown,matched,xb,yb };
    return cached;
  }

  function compare() {
    const {shown,pairs,matched} = model();
    const controls = [...modeControls(),...Object.entries(channels).map(([id,label]) => metricButton(id,label,state[id])),
      input('query','筛选地区名称或代码',state.query),
      ...['横轴最小值','横轴最大值','纵轴最小值','纵轴最大值'].map((label,i) => input('range'+i,label,state.box[i],true)),
      select('sort','排序字段',[['name','地区名称'],...fields().map(key => [key,specs[key].name])],state.sort || state.y),
      select('direction','排序方向',[['-1','降序'],['1','升序']],state.direction,true)];
    const columnKeys = fields();
    const sort = state.sort || state.y;
    const columns = [['name','地区'],...columnKeys.map(key => [key,specs[key].name])].map(([id,label]) => ({
      id,label,order:id === sort ? state.direction === '1' ? '↑' : '↓' : ''
    }));
    const filters = state.filters.map((item,i) => ({ id:i, controls:[
      metricButton('filterMetric'+i,'筛选指标',item.metric),input('filterMin'+i,'最小值',item.min,true),
      input('filterMax'+i,'最大值',item.max,true)
    ] }));
    const encodings = ['size','color'].flatMap(channel => {
      const key = state[channel];
      if (!key) return [];
      const values = pairs.map(item => datum(item.region,key)).filter(Number.isFinite);
      const fmt = amount => indicatorValue(amount,specs[key],true);
      return [row(channel,channels[channel]+' · '+specs[key].name,values.length ?
        fmt(Math.min(...values))+' – '+fmt(Math.max(...values)) : '暂无可编码数据')];
    });
    const selected = shown.find(item => String(item.region.id) === state.focus)?.region;
    const year = key => registry.indicatorYear(specs[key],store.level);
    return { title:'数据探索',mode:state.mode,controls,columns,filters,encodings,filterLimit:state.filters.length >= 12,exportable:Boolean(shown.length),
      note:scopeName()+' · 表格 '+shown.length+' / '+store.visible.length+' 个地区 · 可绘图 '+
        (matched ? pairs.filter(item => matched.has(String(item.region.id))).length : pairs.length)+' 个'+
        (year(state.x) === year(state.y) ? '' : ' · 两轴口径或年份不同'),
      detail:selected ? detail(selected.name,fields().map(key => [specs[key].name,value(selected,key)]),'',{regionId:selected.id}) : null,
      ...listed(shown,state,({region}) => ({
        ...row(region.id,region.name,'',store.namedAncestors(region).map(item => item.short).join(' · ')),
        cells:columnKeys.map(id => ({ id,value:value(region,id) }))
      }),24) };
  }

  const cropAsset = () => cropSettings().year === '2010' ? 'crop-admin-2010' : 'crop-admin';
  const miningAreas = memoize(data => new Map(data.areas.map(item => [String(item.id),item.area])));
  function dashboard() {
    const [title,...metrics] = topics[state.topic];
    const controls = modeControls();
    const pool = store.visible, total = pool.length;
    const advisorView=council.view(state.topic);
    let cards = metrics.map(key => {
      const spec = specs[key];
      const records = pool.filter(region => Number.isFinite(datum(region,key))).sort((a,b) => datum(a,key)-datum(b,key));
      const values = records.map(region => datum(region,key)), top = records[records.length-1];
      const fmt = amount => indicatorValue(amount,spec,true);
      const entries = values.length ? [['中位数',fmt(quantile(values,.5))],['中间一半',fmt(quantile(values,.25))+' 至 '+fmt(quantile(values,.75))],
        ['最小值',fmt(values[0])],['最高值 · '+top.name,fmt(values[values.length-1])]] : [['覆盖','当前范围无数据']];
      return detail(spec.name,entries,registry.indicatorYear(spec,store.level)+' · '+records.length+' / '+total+' 个地区',
        { id:key,layerKey:key,regionId:top?.id,bar:records.length/Math.max(1,total)*100 });
    });
    if (state.topic === 'facilities' && asset('civil')) {
      cards = advisorView.advisorCharts.filter(item=>['counts','air','port'].includes(item.id)).map(item=>
        detail(item.title,item.rows.map(row=>[row.name,row.formatted]),item.note,{id:item.id}));
    }
    if (state.topic === 'resources') {
      const crops = asset(cropAsset()), mining = asset('mining-footprints');
      if (crops) {
        const {crop,measure,year} = cropSettings();
        const index = Math.max(0,crops.crops.findIndex(item => item.code === crop));
        const [label,unit] = cropMeasures[measure];
        const values = new Map(crops.levels.flatMap(level => level.regions.map(item => [
          String(item[0]),cropValue(item[2],index,measure)
        ])));
        const records = pool.map(region => [region,values.get(String(region.id))]).filter(([,v]) => Number.isFinite(v)).sort((a,b) => b[1]-a[1]);
        cards.push(detail(crops.crops[index].name+' · '+label,records.slice(0,5).map(([item,v]) => [item.name,number(v,unit)]),
          crops.year+' 年模型估计 · '+records.length+' / '+total+' 个地区有源像元',
          { id:'crop',layerKey:year === '2010' ? 'hexCrop2010' : 'hexCrop' }));
      }
      if (mining) {
        const values = miningAreas(mining);
        const records = pool.map(region => [region,values.get(String(region.id))]).filter(([,v]) => Number.isFinite(v)).sort((a,b) => b[1]-a[1]);
        cards.push(detail('已标绘矿业用地',records.slice(0,5).map(([item,v]) => [item.name,number(v,'平方公里')]),
          '2019 年影像 · '+records.length+' 个地区有标绘记录',{ id:'mining',layerKey:'mining' }));
      }
    }
    return { title:'专题顾问',mode:state.mode,topic:state.topic,controls,cards,note:scopeName()+' · '+title,rows:[],...advisorView };
  }

  function drawScatter(canvas,ctx,width,height,dpr = 1) {
    const ratio = Math.max(1,Math.min(dpr,2));
    const w = Math.round(width*ratio), h = Math.round(height*ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.fillStyle = '#172322';
    ctx.fillRect(0,0,width,height);
    const {pairs,matched,xb,yb} = model(), l = width<360 ? 55 : 67, r = width-14, t = 15, b = height-34;
    plotted = [];
    if (r <= l || b <= t) return;
    const domain = make => {
      const values = pairs.map(make).filter(Number.isFinite);
      return values.length ? [Math.min(...values),Math.max(...values)] : null;
    };
    const axis = key => {
      const [min,max] = domain(item => item[key]) ?? [0,1];
      const pad = (max-min || Math.max(Math.abs(max)*.05,.1))*.05;
      return [min-pad,max+pad];
    };
    const [x0,x1] = axis('x'), [y0,y1] = axis('y');
    const mx = value => l+(value-x0)*(r-l)/(x1-x0), my = value => b-(value-y0)*(b-t)/(y1-y0);
    const tick = value => Math.abs(value) >= 10000 ? number(value/10000)+'万' : number(value,'',1);
    ctx.font = '10px sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#a7b49b32';
    ctx.fillStyle = '#b7c2b0';
    ctx.textBaseline = 'middle';
    for (let i=0;i<=4;i++) {
      const xv = x0+(x1-x0)*i/4, yv = y0+(y1-y0)*i/4, x = mx(xv), y = my(yv);
      ctx.beginPath(); ctx.moveTo(x,t); ctx.lineTo(x,b); ctx.moveTo(l,y); ctx.lineTo(r,y); ctx.stroke();
      ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
      ctx.fillText(tick(xv),x,b+13);
      ctx.textAlign = 'right';
      ctx.fillText(tick(yv),l-5,y);
    }
    const scaled = key => {
      const limits = key && domain(item => datum(item.region,key));
      return region => {
        const amount = datum(region,key);
        return !limits || !Number.isFinite(amount) ? null : limits[0] === limits[1] ? .5 :
          (amount-limits[0])/(limits[1]-limits[0]);
      };
    };
    const sizes = scaled(state.size), colors = scaled(state.color), base = pairs.length>1200 ? 2.05 : 3;
    plotted = pairs.map(item => {
      const size = sizes(item.region), color = colors(item.region);
      return { item:item.region,x:mx(item.x),y:my(item.y),radius:size == null ? base : Math.sqrt(base**2+size*53),
        fill:color == null ? state.color ? '#a4aaa5be' : '#a6cab5be' : palette[Math.min(4,Math.floor(color*5))] };
    }).sort((a,b) => b.radius-a.radius);
    for (const p of plotted) dot(ctx,p.x,p.y,p.radius,!matched || matched.has(String(p.item.id)) ? p.fill : '#71837f45');
    const chosen = plotted.find(p => String(p.item.id) === state.focus);
    if (chosen) dot(ctx,chosen.x,chosen.y,Math.max(5,chosen.radius),'#ffe39b','#442e19');
    if ([...xb,...yb].some(bound => bound != null)) {
      const left = xb[0] == null ? l : Math.max(l,Math.min(r,mx(xb[0])));
      const right = xb[1] == null ? r : Math.max(l,Math.min(r,mx(xb[1])));
      const top = yb[1] == null ? t : Math.max(t,Math.min(b,my(yb[1])));
      const bottom = yb[0] == null ? b : Math.max(t,Math.min(b,my(yb[0])));
      ctx.fillStyle = '#dcba7926';
      ctx.fillRect(left,top,right-left,bottom-top);
      ctx.strokeStyle = '#ecd087';
      ctx.strokeRect(left,top,right-left,bottom-top);
    }
    if (!plotted.length) {
      ctx.fillStyle = '#b7c2b0';
      ctx.textAlign = 'center';
      ctx.fillText('当前范围没有同时具备两项指标的地区',width/2,height/2);
    }
  }

  function choose(id,locate) {
    const region = store.getRegion(id);
    if (!region) return null;
    state.focus = String(id);
    if (locate) engine.fitRegion(region,.7,true);
    return region;
  }

  return {
    state,drawScatter,choose,council,dashboardActive,
    needed:() => state.mode !== 'dashboard' ? [] : state.topic === 'facilities' ? ['civil','rail-links'] :
      state.topic === 'resources' ? ['civil',cropAsset(),'mining-footprints'] : state.topic==='culture' ? ['civil'] : [],
    view:() => state.mode === 'dashboard' ? dashboard() : compare(),
    selectScatter(point) {
      const region = nearest(point,plotted.map(item => ({ ...item,radius:Math.max(8,item.radius+4) })),196);
      return region ? choose(region.id,false) : null;
    },
    change(id,value) {
      if (id === 'topic') {
        if (!Object.prototype.hasOwnProperty.call(advisors,value)) return;
        if (value==='explorer') state.mode='compare';
        else Object.assign(state,{topic:value,mode:'dashboard'});
        council.clear();
      } else if (id === 'mode') {
        if (!modes.some(([key])=>key===value)) return;
        if (value==='dashboard' && state.mode!=='dashboard') state.topic='people';
        state.mode=value;
        council.clear();
      } else if (id === 'setRange') state.box = value.slice(0,4);
      else if (id === 'setFilters') state.filters = value.map(item => ({ ...item }));
      else if (/^range[0-3]$/.test(id)) state.box[Number(id.slice(-1))] = value;
      else if (/^filter(Metric|Min|Max)\d+$/.test(id)) {
        const [,key,index] = /^filter(Metric|Min|Max)(\d+)$/.exec(id);
        if (state.filters[index]) state.filters[index][key.toLowerCase()] = value;
      } else if (id === 'addFilter') state.filters.push({ metric:state.x,min:'',max:'' });
      else if (id === 'removeFilter') state.filters.splice(Number(value),1);
      else if (id === 'clear') Object.assign(state,{ box:[],filters:[],query:'',focus:'' });
      else if (id === 'sortBy') {
        const before = state.sort || state.y;
        state.direction = before === value && state.direction === '-1' ? '1' : '-1';
        state.sort = value;
      } else if (id === 'page') { state.page = value; return; }
      else if (Object.prototype.hasOwnProperty.call(state,id)) {
        state[id] = value;
        if (id === 'x' || id === 'y') {
          state.box = [];
          if (state.sort !== 'name' && !fields().includes(state.sort)) state.sort = '';
        }
      }
      state.page = 0;
    },
    drawOverBorders(ctx) {
      if (dashboardActive()) return council.drawAdvisorRegionHighlight(ctx);
      if (!state.active || state.mode !== 'compare' || !store.regionScopeReady()) return;
      const {matched} = model(), bounds = worldBounds(engine);
      function paint(region,fill,stroke,width) {
        const outline = engine.regionShape(region)?.path;
        ctx.fillStyle = fill;
        shape(ctx,outline,'fill','evenodd');
        if (!stroke) return;
        ctx.lineWidth = width/engine.view.scale;
        ctx.strokeStyle = stroke;
        shape(ctx,outline,'stroke');
      }
      if (matched) for (const region of store.visible) {
        if (!intersects(region.bounds,bounds)) continue;
        const on = matched.has(String(region.id));
        paint(region,on ? '#dda95a55' : '#101d1d6e',on ? '#efce8fc0' : '',1.2);
      }
      const selected = store.getRegion(state.focus);
      if (selected) paint(selected,'#fff0aa52','#fff0ae',2.4);
    },
    sample(){return {rows:model().shown.map(x=>x.region),keys:[...new Set([...fields(),state.x,state.y,state.size,state.color,...state.filters.map(a=>a.metric)].filter(Boolean))]}},
    csv() {
      const keys = fields();
      return csv(['区划代码','地区','上级区划','层级',...keys.flatMap(key => [
        specs[key].name+(specs[key].unit ? '（'+specs[key].unit+'）' : ''),'年份或口径'])],model().shown.map(({region}) =>
        [region.id,region.name,store.namedAncestors(region).map(item => item.name).join(' / '),registry.levelLabels[region.level],
          ...keys.flatMap(key => [datum(region,key),registry.indicatorYear(specs[key],region.level)])]));
    }
  };
}

module.exports = { createExplorer, quantile, normalizedBounds };
