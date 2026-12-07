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
const presets = [
  ['教育 × 制造业','schooling','manufacturing'],
  ['城镇化 × 高等教育','urban','higher'],
  ['人口 × 经济总量（对数）','population','economy',true],
  ['老龄化 × 城镇化','senior','urban']
];
const plotTools = { trend:'趋势线',medians:'中位线',logX:'对数 X',logY:'对数 Y',zoomShown:'适应筛中' };
const pageSize = 24;
const palette = ['#94c4ef','#89c9c4','#bed394','#e1be7c','#ed9d80'];

function quantile(sorted,q) {
  if (!sorted.length) return null;
  const i = (sorted.length-1)*q, a = Math.floor(i), b = Math.ceil(i);
  return sorted[a]+(sorted[b]-sorted[a])*(i-a);
}

function normalizedBounds(a,b) {
  const convert = value => {
    const text = String(value ?? '').trim();
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
    const amount = Number(text);
    return Number.isFinite(amount) ? amount : null;
  };
  const min = convert(a), max = convert(b);
  return min != null && max != null && min>max ? [max,min] : [min,max];
}

function within(value,[min,max]) {
  return (min == null && max == null) || (Number.isFinite(value) && (min == null || value >= min) && (max == null || value <= max));
}

function covariance(xs,ys) {
  const n = xs.length;
  const mean = values => {
    const first = values[0] ?? 0;
    return first+values.reduce((sum,value) => sum+(value-first)/n,0);
  };
  const x = mean(xs), y = mean(ys);
  let xx = 0, yy = 0, xy = 0;
  for (let i=0;i<n;i++) {
    const dx = xs[i]-x, dy = ys[i]-y;
    xx += dx*dx;
    yy += dy*dy;
    xy += dx*dy;
  }
  const r = xx && yy ? Math.max(-1,Math.min(1,xy/Math.sqrt(xx)/Math.sqrt(yy))) : null;
  return { x,y,xx,xy,r };
}

function computeStats(points) {
  const n = points.length;
  const xs = points.map(item => item.x), ys = points.map(item => item.y);
  const ranks = values => {
    const order = values.map((_,i) => i).sort((a,b) => values[a]-values[b]);
    const ranked = [];
    for (let start=0;start<n;) {
      let end = start+1;
      while (end<n && values[order[start]] === values[order[end]]) end++;
      const rank = (start+end+1)/2;
      for (;start<end;start++) ranked[order[start]] = rank;
    }
    return ranked;
  };
  const { x,y,xx,xy,r } = covariance(xs,ys);
  const slope = xx ? xy/xx : null;
  return { n,r,rho:covariance(ranks(xs),ranks(ys)).r,r2:r == null ? null : r*r,slope,
    intercept:slope == null ? null : y-slope*x,
    medianX:quantile(xs.sort((a,b) => a-b),.5),medianY:quantile(ys.sort((a,b) => a-b),.5) };
}

function axisScale(spec,maxAbs) {
  if (spec.property === 'pop' || spec.unit === '人' && maxAbs >= 10000) return [1e-4,'万人'];
  if (spec.unit === '千元' && maxAbs >= 100000) return [1e-5,'亿元'];
  if (spec.property === 'gdp' && maxAbs >= 10000) return [1e-4,'万亿元'];
  return [1,spec.unit || ''];
}

function logTicks(low,high) {
  const ticks = [];
  for (let power=Math.ceil(low);power<=Math.floor(high);power++) ticks.push(power);
  return ticks.length <= 5 ? ticks : Array.from({length:5},(_,i) => ticks[Math.round(i*(ticks.length-1)/4)]);
}

function axis(points,key,spec,log) {
  const values = points.map(point => point[key]);
  const min = values.length ? Math.min(...values) : 0, max = values.length ? Math.max(...values) : 1;
  const pad = (max-min || (log ? .5 : Math.max(Math.abs(max)*.05,.1)))*.05;
  const low = min-pad, high = max+pad;
  const maxAbs = points.length ? Math.max(...points.map(point => Math.abs(point.raw[key]))) : 0;
  const [scale,unit] = axisScale(spec,maxAbs);
  const toDisplay = amount => (log ? 10**amount : amount)*scale;
  const span = toDisplay(high)-toDisplay(low);
  let digits = span<.05 ? 4 : span<.5 ? 3 : span<5 ? 2 : span<50 ? 1 : 0;
  let ticks = log ? logTicks(low,high) : [];
  if (ticks.length<2) ticks = Array.from({length:5},(_,i) => low+(high-low)*i/4);
  const display = ticks.map(toDisplay);
  const compact = value => {
    const abs = Math.abs(value);
    const [divisor,suffix] = abs>=1e8 ? [1e8,'亿'] : abs>=1e4 ? [1e4,'万'] : [1,''];
    if (log && value>0 && value<.5*10**-digits) return value.toExponential(1);
    return String(+(value/divisor).toFixed(suffix ? Math.max(1,digits) : digits))+suffix;
  };
  let labels = display.map(compact);
  while (new Set(labels).size<ticks.length && digits<4) {
    digits++;
    labels = display.map(compact);
  }
  for (let precision=1;new Set(labels).size<ticks.length && precision<=16;precision++) {
    labels = display.map(value => value.toExponential(precision));
  }
  const title = spec.name+(unit ? '（'+unit+'）' : '')+(log ? ' [对数]' : '');
  return { low,high,ticks,labels,title };
}

function clippedBounds([min,max],{low,high},log) {
  if (log) {
    min = min>0 ? Math.log10(min) : null;
    max = max == null ? null : max>0 ? Math.log10(max) : -Infinity;
  }
  return [Math.max(low,min ?? low),Math.min(high,max ?? high)];
}

function createExplorer(engine,asset,cropSettings,railNodes) {
  const {store,registry} = engine, specs = registry.indicatorSpecs;
  const state = { active:false,mode:'compare',topic:'people',x:'schooling',y:'manufacturing',size:'',color:'',query:'',
    box:[],filters:[],sort:'',direction:'-1',focus:'',page:0,trend:false,medians:false,logX:false,logY:false,zoomShown:false };
  const council=createAdvisors(engine,asset,quantile,railNodes);
  const dashboardActive=()=>state.active && state.mode==='dashboard';
  const datum = (region,key) => region.metrics?.[specs[key]?.property];
  const value = (region,key) => indicatorValue(datum(region,key),specs[key],true);
  const fields = () => [...new Set(Object.keys(channels).map(key => state[key]).filter(Boolean))];
  const effectiveSort = () => state.sort === 'name' || fields().includes(state.sort) ? state.sort : state.y;
  const metricButton = (id,label,value) => ({ id,label,kind:'metric',value,text:specs[value]?.name ?? '无' });
  const modeControls = () => [select('mode','分析方式',modes,state.mode,true)];
  const scopeName = () => (store.parent?.name ?? '全国')+' · '+registry.levelLabels[store.level];
  let cached, cachedPlot, plotted = [];
  function model() {
    const pool = store.visible;
    const {x,y,filters,box,direction} = state;
    const query = String(state.query ?? '').trim(), order = effectiveSort();
    const ready = store.regionScopeReady();
    const {layer,legendBand,legendRange}=engine;
    const legendSpec=specs[layer], legendFiltered=legendSpec && (legendBand!=null || legendRange!=null);
    const stamp = JSON.stringify([ready,x,y,query,filters,box,order,direction,layer,legendBand,legendRange]);
    if (cached?.pool === pool && cached.stamp === stamp) return cached;
    const rows = (ready ? pool : []).map(region => ({ region,x:datum(region,x),y:datum(region,y) }));
    const pairs = rows.filter(item => Number.isFinite(item.x) && Number.isFinite(item.y));
    const requested = filters.map((item,i) => ({ id:'filter:'+i,metric:item.metric,bounds:normalizedBounds(item.min,item.max) }))
      .filter(item => item.bounds.some(bound => bound != null));
    const xb = normalizedBounds(box[0],box[1]), yb = normalizedBounds(box[2],box[3]);
    const shown = rows.filter(item => (!legendFiltered || registry.matchesLegend(item.region,legendSpec,store.level,legendBand,legendRange)) &&
      (!query || [item.region.name,item.region.short,item.region.id,
      ...store.namedAncestors(item.region).map(item => item.name)].some(label => matching(label,query))) &&
      within(item.x,xb) && within(item.y,yb) && requested.every(filter => within(datum(item.region,filter.metric),filter.bounds)));
    shown.sort(({region:a},{region:b}) => {
      const name = a.name.localeCompare(b.name,'zh-CN');
      if (order === 'name') return Number(direction)*name;
      const p = datum(a,order), q = datum(b,order);
      return Number.isFinite(p) && Number.isFinite(q) ? Number(direction)*(p-q) || name :
        Number(Number.isFinite(q))-Number(Number.isFinite(p)) || name;
    });
    const filtered = Boolean(legendFiltered || query || requested.length || [...xb,...yb].some(limit => limit != null));
    const matched = filtered ? new Set(shown.map(item => String(item.region.id))) : null;
    if (state.focus && !shown.some(item => String(item.region.id) === state.focus)) state.focus = '';
    cached = { pool,stamp,pairs,shown,matched,xb,yb,query,requested,legendFiltered };
    return cached;
  }

  function scatterModel(data) {
    const {logX,logY} = state;
    if (cachedPlot?.data === data && cachedPlot.logX === logX && cachedPlot.logY === logY) return cachedPlot;
    const points = [], selected = [];
    let skipped = 0;
    for (const raw of data.pairs) {
      const on = !data.matched || data.matched.has(String(raw.region.id));
      if (logX && raw.x<=0 || logY && raw.y<=0) {
        if (on) skipped++;
        continue;
      }
      const point = { raw,x:logX ? Math.log10(raw.x) : raw.x,y:logY ? Math.log10(raw.y) : raw.y,on };
      points.push(point);
      if (on) selected.push(point);
    }
    cachedPlot = { data,logX,logY,points,selected,skipped,stats:computeStats(selected) };
    return cachedPlot;
  }

  function compare() {
    const data = model(), {shown,xb,yb,query,requested,legendFiltered} = data;
    const {points,stats,skipped} = scatterModel(data);
    const sort = effectiveSort();
    const controls = [...modeControls(),...Object.entries(channels).map(([id,label]) => metricButton(id,label,state[id])),
      input('query','筛选地区名称或代码',state.query),
      ...['横轴最小值','横轴最大值','纵轴最小值','纵轴最大值'].map((label,i) => input('range'+i,label,state.box[i],true)),
      select('sort','排序字段',[['name','地区名称'],...fields().map(key => [key,specs[key].name])],sort),
      select('direction','排序方向',[['-1','降序'],['1','升序']],state.direction,true)];
    const columnKeys = fields();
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
      const values = points.map(item => datum(item.raw.region,key)).filter(Number.isFinite);
      const fmt = amount => indicatorValue(amount,specs[key],true);
      return [row(channel,channels[channel]+' · '+specs[key].name,values.length ?
        fmt(Math.min(...values))+' – '+fmt(Math.max(...values)) : '暂无可编码数据')];
    });
    const chips = [];
    if (legendFiltered) {
      const {layer,legendBand,legendRange} = engine;
      const spec = specs[layer];
      const limit = legendRange ? legendRange.map(amount => indicatorValue(amount,spec,true)).join(' 至 ') : '第 '+(legendBand+1)+' 档';
      chips.push({id:'legend',label:'图例 · '+spec.name+'（'+limit+'）'});
    }
    if (query) chips.push({id:'query',label:'地区 · '+query});
    if ([...xb,...yb].some(bound => bound != null)) chips.push({id:'box',label:'散点区间'});
    for (const {id,metric,bounds:[min,max]} of requested) {
      chips.push({id,label:specs[metric].name+' '+(min ?? '不限')+' 至 '+(max ?? '不限')});
    }
    const stat = metric => stats[metric] == null ? '—' : Number(stats[metric].toFixed(2)).toFixed(2);
    const summary = stats.n<2 ? `可计算相关性的样本不足（n = ${stats.n}）` :
      `Pearson r = ${stat('r')} · Spearman ρ = ${stat('rho')} · R² = ${stat('r2')}（n = ${stats.n}）`;
    const selected = shown.find(item => String(item.region.id) === state.focus)?.region;
    const year = key => registry.indicatorYear(specs[key],store.level);
    return { title:'数据探索',mode:state.mode,controls,columns,filters,encodings,filterLimit:state.filters.length >= 12,exportable:Boolean(shown.length),
      chips,focus:state.focus,stats:summary+(skipped ? ` · 对数坐标已略去 ${skipped} 个非正值` : ''),
      plotToggles:Object.entries(plotTools).map(([id,label]) => ({id,label,active:state[id]})),
      presets:presets.map(([label],id) => ({id,label})),
      mapTargets:['x','y'].map(id => ({id,key:state[id],label:channels[id]+'上图',active:engine.layer === state[id]})),
      note:scopeName()+' · 表格 '+shown.length+' / '+store.visible.length+' 个地区 · 可绘图 '+
        stats.n+' 个'+
        (year(state.x) === year(state.y) ? '' : ' · 两轴口径或年份不同'),
      detail:selected ? detail(selected.name,fields().map(key => [specs[key].name,value(selected,key)]),'',{regionId:selected.id}) : null,
      ...listed(shown,state,({region}) => ({
        ...row(region.id,region.name,'',store.namedAncestors(region).map(item => item.short).join(' · ')),
        cells:columnKeys.map(id => ({ id,value:value(region,id) }))
      }),pageSize) };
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
    const data = model(), {matched,xb,yb} = data;
    const {points,selected,stats} = scatterModel(data);
    const l = width<360 ? 58 : 70, r = width-14, t = 20, b = height-40;
    plotted = [];
    if (r <= l || b <= t) return;
    const domain = state.zoomShown && matched && selected.length>=2 ? selected : points;
    const xAxis = axis(domain,'x',specs[state.x],state.logX), yAxis = axis(domain,'y',specs[state.y],state.logY);
    const {low:x0,high:x1} = xAxis, {low:y0,high:y1} = yAxis;
    const mx = value => l+(value-x0)*(r-l)/(x1-x0), my = value => b-(value-y0)*(b-t)/(y1-y0);
    const line = (x,y,endX,endY) => {
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(endX,endY);
      ctx.stroke();
    };
    ctx.font = '10px sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#a7b49b32';
    ctx.fillStyle = '#b7c2b0';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (const [i,tick] of xAxis.ticks.entries()) {
      const x = mx(tick), labelWidth = Math.min(54,(r-l)/5);
      line(x,t,x,b);
      const labelX = Math.max(l+labelWidth/2,Math.min(r-labelWidth/2,x));
      ctx.fillText(xAxis.labels[i],labelX,b+13,labelWidth);
    }
    ctx.textAlign = 'right';
    for (const [i,tick] of yAxis.ticks.entries()) {
      const y = my(tick);
      line(l,y,r,y);
      ctx.fillText(yAxis.labels[i],l-5,y,l-23);
    }
    ctx.fillStyle = '#efe4c6';
    ctx.textAlign = 'center';
    ctx.fillText(xAxis.title,(l+r)/2,height-8,r-l);
    ctx.save();
    ctx.translate(9,(t+b)/2);
    ctx.rotate(-Math.PI/2);
    ctx.fillText(yAxis.title,0,0,b-t);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(l,t,r-l,b-t);
    ctx.clip();
    if ([...xb,...yb].some(bound => bound != null)) {
      const [left,right] = clippedBounds(xb,xAxis,state.logX), [bottom,top] = clippedBounds(yb,yAxis,state.logY);
      if (left<=right && bottom<=top) {
        const x = mx(left), y = my(top), w = mx(right)-x, h = my(bottom)-y;
        ctx.fillStyle = '#dcba7926';
        ctx.fillRect(x,y,w,h);
        ctx.strokeStyle = '#ecd087';
        ctx.strokeRect(x,y,w,h);
      }
    }
    const {slope,intercept,medianX,medianY} = stats;
    if (state.trend && slope != null) {
      ctx.strokeStyle = '#e4c88c';
      line(l,my(intercept+slope*x0),r,my(intercept+slope*x1));
    }
    if (state.medians && medianX != null) {
      ctx.strokeStyle = '#c6d8a8a0';
      ctx.setLineDash([4,4]);
      line(mx(medianX),t,mx(medianX),b);
      line(l,my(medianY),r,my(medianY));
      ctx.setLineDash([]);
    }
    const scaled = key => {
      const values = key ? points.map(item => datum(item.raw.region,key)).filter(Number.isFinite) : [];
      const min = Math.min(...values), max = Math.max(...values);
      return region => {
        const amount = datum(region,key);
        return !values.length || !Number.isFinite(amount) ? null : min === max ? .5 : (amount-min)/(max-min);
      };
    };
    const sizes = scaled(state.size), colors = scaled(state.color), base = points.length>1200 ? 2.05 : 3;
    plotted = points.filter(({x,y}) => x>=x0 && x<=x1 && y>=y0 && y<=y1).map(({raw,x,y,on}) => {
      const {region} = raw, size = sizes(region), color = colors(region);
      return { item:region,x:mx(x),y:my(y),on,radius:size == null ? base : Math.sqrt(base**2+size*53),
        fill:color == null ? state.color ? '#a4aaa5be' : '#a6cab5be' : palette[Math.min(4,Math.floor(color*5))] };
    }).sort((a,b) => Number(a.on)-Number(b.on) || b.radius-a.radius);
    for (const p of plotted) dot(ctx,p.x,p.y,p.radius,p.on ? p.fill : '#71837f45');
    const chosen = plotted.find(p => p.on && String(p.item.id) === state.focus);
    if (chosen) dot(ctx,chosen.x,chosen.y,Math.max(5,chosen.radius),'#ffe39b','#442e19');
    ctx.restore();
    if (!plotted.length) {
      ctx.fillStyle = '#b7c2b0';
      ctx.textAlign = 'center';
      ctx.fillText('当前范围没有可绘图的地区',(l+r)/2,(t+b)/2,r-l);
    }
  }

  function choose(id,locate) {
    const {shown} = model();
    const index = shown.findIndex(item => String(item.region.id) === String(id));
    if (index<0) return null;
    const {region} = shown[index];
    state.focus = String(id);
    state.page = Math.floor(index/pageSize);
    if (locate) engine.fitRegion(region,.7,true);
    return region;
  }

  return {
    state,drawScatter,choose,council,dashboardActive,
    needed:() => state.mode !== 'dashboard' ? [] : state.topic === 'facilities' ? ['civil','rail-links'] :
      state.topic === 'resources' ? ['civil',cropAsset(),'mining-footprints'] : state.topic==='culture' ? ['civil'] : [],
    view:() => state.mode === 'dashboard' ? dashboard() : compare(),
    selectScatter(point) {
      const {matched} = model();
      const candidates = plotted.filter(item => !matched || matched.has(String(item.item.id))).reverse();
      const region = nearest(point,candidates.map(item => ({ ...item,radius:Math.max(8,item.radius+4) })),196);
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
      } else if (id === 'swap') {
        const [xmin,xmax,ymin,ymax] = state.box;
        Object.assign(state,{x:state.y,y:state.x,logX:state.logY,logY:state.logX,box:[ymin,ymax,xmin,xmax]});
        if (state.box.every(bound => bound == null)) state.box = [];
      } else if (id === 'toggle') {
        if (!Object.prototype.hasOwnProperty.call(plotTools,value)) return;
        state[value] = !state[value];
      } else if (id === 'preset') {
        const preset = presets[value];
        if (!Array.isArray(preset)) return;
        const [,x,y,log = false] = preset;
        Object.assign(state,{x,y,logX:log,logY:log,box:[]});
        if (state.sort && effectiveSort() !== state.sort) state.sort = '';
      } else if (id === 'clearChip') {
        if (value === 'query') state.query = '';
        else if (value === 'box') state.box = [];
        else if (/^filter:\d+$/.test(value)) state.filters.splice(Number(value.slice(7)),1);
      } else if (id === 'setRange') state.box = value.slice(0,4);
      else if (id === 'setFilters') state.filters = value.map(item => ({ ...item }));
      else if (/^range[0-3]$/.test(id)) state.box[Number(id.slice(-1))] = value;
      else if (/^filter(Metric|Min|Max)\d+$/.test(id)) {
        const [,key,index] = /^filter(Metric|Min|Max)(\d+)$/.exec(id);
        const filter = state.filters[index];
        if (filter && key === 'Metric' && filter.metric !== value) Object.assign(filter,{metric:value,min:'',max:''});
        else if (filter && key !== 'Metric') filter[key.toLowerCase()] = value;
      } else if (id === 'addFilter') state.filters.push({ metric:state.x,min:'',max:'' });
      else if (id === 'removeFilter') state.filters.splice(Number(value),1);
      else if (id === 'clear') Object.assign(state,{ box:[],filters:[],query:'',focus:'' });
      else if (id === 'sortBy') {
        const before = effectiveSort();
        state.direction = before === value && state.direction === '-1' ? '1' : '-1';
        state.sort = value;
      } else if (id === 'page') { state.page = value; return; }
      else if (Object.prototype.hasOwnProperty.call(state,id)) {
        state[id] = value;
        if (id === 'x' || id === 'y') state.box = [];
        if (Object.prototype.hasOwnProperty.call(channels,id) && state.sort && effectiveSort() !== state.sort) state.sort = '';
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

module.exports = { createExplorer, quantile, normalizedBounds, computeStats };
