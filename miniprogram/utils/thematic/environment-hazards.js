'use strict';

const { number, detail, legend, select, input, matching, listed, row, csv, dot, nearest, points,
  worldBounds, intersects, path, memoize, shape, pointInRings, pointToPolylineDistSq } = require('./view');

const quakeLegend = [['#c79675','4.5–5.9'],['#efb272','6.0–6.9'],['#ffde9d','7.0 及以上']];
const cycloneLegend = [['#8fa9c5','轨迹记录'],['#f1d499','已选轨迹']];

function quakeRows(data) {
  const indices=Object.fromEntries(data.fields.map((field,i)=>[field,i]));
  return data.events.map(row=>({
    id:row[indices.id],time:row[indices.time],year:new Date(row[indices.time]).getUTCFullYear(),
    magnitude:row[indices.mag],type:row[indices.magType],depth:row[indices.depth],
    lon:row[indices.lon],lat:row[indices.lat],x:row[indices.x],y:row[indices.y],county:row[indices.county]
  }));
}

function cycloneRows(data) {
  const indices=Object.fromEntries(data.pointFields.map((field,i)=>[field,i]));
  return data.tracks.map(track=>{
    const segments=track.segments.map(segment=>segment.map(row=>({
      time:row[indices.timeUtc],lon:row[indices.lon],lat:row[indices.lat],x:row[indices.x],y:row[indices.y],
      wind:row[indices.windKt],pressure:row[indices.pressureHpa],nature:row[indices.nature]
    })));
    const points=segments.flat();
    const winds=points.map(point=>point.wind).filter(Number.isFinite);
    const pressures=points.map(point=>point.pressure).filter(Number.isFinite);
    const bounds=[Math.min(...points.map(point=>point.x)),Math.min(...points.map(point=>point.y)),
      Math.max(...points.map(point=>point.x)),Math.max(...points.map(point=>point.y))];
    return {id:track.id,name:track.name,year:track.season,recordType:track.recordType,jmaId:track.jmaId,segments,points,bounds,
      parts:segments.map(part=>part.map(p=>[p.x,p.y])),
      start:points[0].time,end:points[points.length-1].time,wind:winds.length?Math.max(...winds):null,
      pressure:pressures.length?Math.min(...pressures):null};
  });
}


function createHazard(engine,kind) {
  const quake = kind === 'quake';
  const title = quake ? '历史地震' : '历史热带气旋';
  const asset = quake ? 'earthquakes' : 'cyclones';
  const years = Array.from({length:quake ? 36 : 46},(_,i) => (quake ? 1990 : 1980)+i);
  const index = memoize(quake ? quakeRows : cycloneRows);
  const outlines = memoize(item => path(engine.canvas,target => {
    for (const part of item.parts) {
      if (!part.length) continue;
      target.moveTo(...part[0]);
      for (let i=1;i<part.length;i++) target.lineTo(...part[i]);
    }
  }));
  const area = memoize(items => items.reduce(([l,t,r,b],item) => [Math.min(l,item.bounds[0]),Math.min(t,item.bounds[1]),
    Math.max(r,item.bounds[2]),Math.max(b,item.bounds[3])],[34,7,1000,800]));
  const time = value => new Date((typeof value === 'number' ? value : Date.parse(String(value).replace(' ','T')+
    (/Z$|[+-]\d\d:\d\d$/.test(String(value)) ? '' : 'Z'))) + 8*3600000).toISOString().slice(0,16).replace('T',' ');
  const name = item => quake ? (engine.store.getRegion(Array.isArray(item.county) ? '' : item.county)?.name ?? '地震记录') :
    item.name && !/^(NOT_NAMED|UNNAMED)$/i.test(item.name) ? item.name : item.id;
  let cache = {}, hits = [];
  function get(c) {
    const data = c.asset(asset);
    if (!data) return [];
    const {from,to,minimum,order} = c.state;
    const scope = quake ? engine.store.parent : null;
    const rings = scope && engine.regionShape(scope)?.rings;
    const key = [from,to,minimum,order,scope?.id,rings?.length].join(':');
    if (cache.data === data && cache.key === key) return cache.items;
    const strength = item => quake ? item.magnitude : item.wind ?? -Infinity;
    const sortValue = order === 'strength' ? strength : item => quake ? item.time : Date.parse(item.start);
    const items = index(data).filter(item => item.year >= Math.min(from,to) && item.year <= Math.max(from,to) &&
      (!quake || item.magnitude >= minimum) && (!rings || pointInRings(item.x,item.y,rings)))
      .sort((a,b) => sortValue(b)-sortValue(a) || String(a.id).localeCompare(String(b.id)));
    cache = { data,key,items,draw:quake ? items.slice().sort((a,b) => strength(b)-strength(a)) : items };
    return items;
  }
  return {
    title,group:'自然环境与灾害',dim:true,defaults:{ from:String(quake ? 1990 : 2016),to:'2025',minimum:'4.5',order:'time',focus:'' },
    assets:() => [asset],
    getPanExtent(c) { return !quake && c.asset(asset) ? area(index(c.asset(asset))) : null; },
    legend:c => legend(title,c.state.from+'–'+c.state.to+(quake ? ' · 震级 ≥ '+c.state.minimum : ' · 西北太平洋筛选轨迹'),
      quake ? quakeLegend : cycloneLegend),
    panel(c) {
      const s = c.state, items = get(c);
      const controls = [select('from','起始年份',years,s.from),select('to','结束年份',years,s.to),
        select('order','排序',[['time','时间'],['strength',quake ? '震级' : '风速']],s.order,true)];
      if (quake) controls.push(select('minimum','最低震级',[4.5,5,5.5,6,6.5,7,7.5,8],s.minimum));
      return { controls,note:c.asset(asset)?.notes ?? (quake ? '仅展示目录震级 4.5 及以上的已匹配地震。' : ''),
        ...listed(items,s,item => row(item.id,name(item),quake ? number(item.magnitude) : number(item.wind,'节'),
          quake ? time(item.time) : item.year+' 年'),12) };
    },
    drawUnclipped(ctx,c) {
      const items = get(c), selected = items.find(item => String(item.id) === c.state.focus);
      const bounds = worldBounds(engine), { scale } = engine.view;
      hits = [];
      if (quake) {
        const cells = new Set();
        for (const item of selected ? [selected,...cache.draw] : cache.draw ?? []) {
          const {x,y,magnitude} = item;
          if (!intersects([x,y,x,y],bounds)) continue;
          const p = engine.screenAt(x,y);
          const key = Math.floor(p.x/9)+','+Math.floor(p.y/9);
          if (cells.has(key)) continue;
          cells.add(key);
          const band = magnitude >= 7 ? 2 : magnitude >= 6 ? 1 : 0;
          ctx.globalAlpha = item === selected ? 1 : .79;
          dot(ctx,x,y,[2.5,3.8,5.3][band]/scale,quakeLegend[band][0],item === selected ? '#fff1bb' : '#482b24',
            (item === selected ? 2 : 1.05)/scale);
          hits.push({ x,y,item });
        }
      } else {
        for (const item of selected ? [...items.filter(item => item !== selected),selected] : items) {
          if (!intersects(item.bounds,bounds)) continue;
          ctx.strokeStyle = item === selected ? '#f1d499' : '#8fa9c5';
          ctx.globalAlpha = item === selected ? 1 : selected ? .26 : .46;
          ctx.lineWidth = (item === selected ? 2.3 : 1)/scale;
          shape(ctx,outlines(item),'stroke');
          if (item === selected) for (const p of item.points) {
            if (intersects([p.x,p.y,p.x,p.y],bounds)) dot(ctx,p.x,p.y,1.85/scale,'#f1d499');
          }
          hits.push(item);
        }
      }
    },
    hit(_,p) {
      let limit = (8 / engine.view.scale) ** 2;
      if (quake) return nearest(p,hits,limit);
      let result;
      const pad = Math.sqrt(limit), bound = [p.x-pad,p.y-pad,p.x+pad,p.y+pad];
      for (const item of hits) {
        if (!intersects(item.bounds,bound)) continue;
        const distance = pointToPolylineDistSq(p.x,p.y,item.parts);
        if (distance < limit) { limit = distance; result = item; }
      }
      return result;
    },
    find(id,c) { return get(c).find(item => String(item.id) === String(id)); },
    detail(item,c,locate) {
      c.state.focus = String(item.id);
      if (locate) {
        if (quake) engine.centerAt(item.x,item.y,Math.max(engine.view.scale,engine.view.min*2),true);
        else engine.fitRegion(item,.7,true);
      }
      return quake ? detail(name(item)+' · '+number(item.magnitude),[['北京时间',time(item.time)],
        ['目录震级',number(item.magnitude)],['震级类型',item.type],['深度',number(item.depth,'公里')],
        ['震中经度、纬度',number(item.lon)+'°，'+number(item.lat)+'°'],['目录编号',item.id]],
        '保留目录报告的震级类型。震中按图册轮廓筛选。',{ source:'https://earthquake.usgs.gov/earthquakes/eventpage/'+item.id+'/executive' }) :
        detail(name(item),[['轨迹编号',item.id],['档案季节',item.year],['图上首点（北京时间）',time(item.start)],
          ['图上末点（北京时间）',time(item.end)],['图内最大风速',number(item.wind,'节')],['最低中心气压',number(item.pressure,'hPa')],
          ['记录类型',item.recordType]],c.asset(asset).notes,{ source:c.asset(asset).source?.url });
    }
  };
}

const impactFields = require('../regional-core').series.impact.fields;
const impactMetric = key => impactFields[key];

function createImpact(engine,mode) {
  const cases = mode === 'disasterCases', archive = mode === 'disasterArchive';
  const asset = cases ? 'disaster-cases' : archive ? 'disaster-archive' : 'disaster-loss';
  const title = cases ? '典型灾害' : archive ? '历年地质灾害与地震灾害' : engine.registry.indicatorSpecs[mode].name;
  const get = c => c.asset(asset);
  const current = c => (get(c)?.cases ?? []).filter(item => !c.state.province ||
    item.places.some(place => String(place.id) === c.state.province));
  const when = item => item.dates.map(date => date.text).join('、');
  function table(c) {
    const data = get(c);
    if (!data) return {};
    const t = archive ? data.tables.find(item => item.id === c.state.table) ?? data.tables[0] : data;
    const i = archive ? Math.max(0,t.columns.findIndex(item => item.key === c.state.metric)) :
      Math.max(0,t.columns.findIndex(item => impactMetric(item.key) === mode));
    return { data,t,i,column:t.columns[i] };
  }
  function regionIds(c) {
    if (cases) {
      const list = current(c), selected = list.find(item => String(item.id) === c.state.focus);
      return [...new Set((selected ? [selected] : list).flatMap(item => item.places.map(p => p.id)))];
    }
    const {t,i} = table(c);
    return t?.regions.filter(item => item.values[i] != null).map(item => item.id) ?? [];
  }
  return {
    title,group:'自然环境与灾害',dim:true,hideCities:cases || archive,defaults:{ table:'',metric:'',year:'2024',province:'',focus:'' },
    assets:() => [asset],
    legend:cases ? () => legend(title,'2024 年 · 典型灾害',[['#e7b4a0','通报明确列出的省份']]) :
      archive ? () => legend(title,'2024 年地区覆盖',[['#c3dda1','已公布']]) : null,
    panel(c) {
      const data = get(c), s = c.state;
      const controls = [select('layer','灾害资料',[['impactDirectLoss','年度灾损'],['disasterCases','典型灾害'],
        ['disasterArchive','历年统计']],cases || archive ? mode : 'impactDirectLoss',true)];
      if (!data) return { controls };
      if (cases) {
        const provinces = [...new Set(data.cases.flatMap(item => item.places.map(p => p.id)))];
        controls.push(select('province','通报地区',[['','全部'],...provinces.map(id => [id,engine.store.getRegion(id)?.name ?? id])],s.province));
        return { controls,note:'应急管理部发布的 '+data.cases.length+' 起典型灾害。地图标示通报明确点名的省级地区。',
          ...listed(current(c),s,item => row(item.id,item.title,item.type,when(item))) };
      }
      const { t,i,column } = table(c);
      const formatted = value => number(value,column.unit,column.decimals);
      if (archive) controls.push(select('table','统计表',data.tables.map(item => [item.id,item.title]),t.id),
        select('metric','指标',t.columns.map(item => [item.key,item.name]),column.key),
        select('year','全国统计年份',t.history.map(item => item.year),s.year));
      else controls.push(select('layer','统计指标',t.columns.map(item => [impactMetric(item.key),item.name]),mode));
      const all = archive ? t.regions : t.regions.slice().sort((a,b) => (b.values[i] ?? -1)-(a.values[i] ?? -1));
      const annual = archive ? t.history.find(item => String(item.year) === s.year) : t.national;
      const max = all.reduce((v,item) => Math.max(v,item.values[i] ?? 0),1);
      return { controls,exportable:true,detail:detail('全国 · '+(archive ? s.year : data.year)+' 年',[[column.name,formatted(annual?.values[i])]]),
        note:archive ? t.notes[0] : t.regions.length+' 个省级地区。空白沿用原表，印刷 0 保留。',
        ...listed(all,s,item => row(item.id,item.name,formatted(item.values[i]),'',(item.values[i] ?? 0)/max*100)) };
    },
    drawOverBorders(ctx,c) {
      if (!cases && !archive) return;
      for (const id of regionIds(c)) {
        const region = engine.store.getRegion(id), outline = region && engine.regionShape(region)?.path;
        ctx.fillStyle = archive ? '#a4c98444' : c.state.focus ? '#ed9b6366' : '#c775543a';
        ctx.strokeStyle = archive ? '#c3dda1' : c.state.focus ? '#ffcb9f' : '#e7b4a0b8';
        ctx.lineWidth = (c.state.focus ? 2.2 : 1.5)/engine.view.scale;
        shape(ctx,outline,'fill','evenodd');
        shape(ctx,outline,'stroke');
      }
    },
    hit(_,p,c) {
      for (const id of regionIds(c)) {
        const region = engine.store.getRegion(id);
        const rings = region && engine.regionShape(region)?.rings;
        if (rings && intersects(region.bounds,[p.x,p.y,p.x,p.y]) && pointInRings(p.x,p.y,rings)) {
          return cases ? { caseProvince:region } : table(c).t.regions.find(item => String(item.id) === String(id));
        }
      }
      return null;
    },
    find(id,c) {
      return (cases ? current(c) : table(c).t?.regions ?? []).find(item => String(item.id) === String(id));
    },
    detail(item,c,locate) {
      if (item.caseProvince) {
        c.state.province = String(item.caseProvince.id);
        c.state.focus = '';
        return detail(item.caseProvince.name+' · 典型灾害',current(c).map(entry => [entry.type,entry.title]));
      }
      if (cases) {
        c.state.focus = String(item.id);
        return detail(item.title,[['时间',when(item)],['类型',item.type],['受影响范围',item.affectedScope],
          ...[...item.impacts,...item.conditions].map(r => [r.metric,number(r.value,r.unit)+(r.qualifier ?? '')+(r.scope ? ' · '+r.scope : '')])],
        item.note,{ source:get(c).sources[0]?.url });
      }
      const region = engine.store.getRegion(item.id);
      if (locate && region) engine.fitRegion(region,.72,true);
      return detail(item.name,table(c).t.columns.map((column,i) => [column.name,number(item.values[i],column.unit,column.decimals)]),
        '',{ regionId:item.id });
    },
    csv(c) {
      const { t } = table(c);
      return !t ? '' : csv(['地区／年份',...t.columns.map(column => column.name+'（'+column.unit+'）')],
        [...(t.history ?? []),...t.regions].map(item => [item.name ?? item.year,...item.values]));
    }
  };
}

const climateModes = {
  temperatureC:['平均气温','annualTemperatureC','℃',[5,12,18,23],['#8fc9ef','#9ed2cd','#d5d899','#e7bb7d','#ec947b']],
  precipitationMm:['降水量','annualPrecipitationMm','毫米',[300,700,1100,1700],['#d0c496','#add3b7','#8bccc8','#7cb8e9','#adadf4']]
};

function breaksLegend(limits,colors,unit) {
  const values = limits.map(value => number(value,unit));
  return colors.map((color,i) => [color,i === 0 ? '＜'+values[0] :
    i === values.length ? '≥'+values[i-1] : values[i-1]+'–'+values[i]]);
}

function createClimate(engine) {
  const index = memoize(data => data.cities.map(city => {
    const p = engine.cityByName.get(city.name) ?? engine.store.getRegion(city.id);
    return { ...city,x:p?.x,y:p?.y };
  }));
  const get = c => c.asset('city-climate') ? index(c.asset('city-climate')) : [];
  const reading = (item,s) => s.month === 'annual' ? item[climateModes[s.metric][1]] : item[s.metric][Number(s.month)-1];
  const limits = s => s.month === 'annual' ? climateModes[s.metric][3] :
    s.metric === 'temperatureC' ? [0,10,20,30] : [25,50,100,200];
  const fmt = (v,unit) => Number.isFinite(v) ? v.toFixed(1)+' '+unit : '暂无数据';
  let pixels = [];
  return {
    title:'城市气象',group:'自然环境与灾害',dim:true,hideCities:true,defaults:{ metric:'temperatureC',month:'annual',focus:'' },
    assets:() => ['city-climate'],
    legend(c) {
      const [label,,unit,,colors] = climateModes[c.state.metric];
      return legend('城市气象','2024 年 · '+(c.state.month === 'annual' ? '全年' : c.state.month+' 月')+' · '+label,
        breaksLegend(limits(c.state),colors,unit));
    },
    panel(c) {
      const s = c.state, items = get(c).slice().sort((a,b) => (reading(b,s) ?? -Infinity) - (reading(a,s) ?? -Infinity));
      return { controls:[select('metric','气象指标',Object.entries(climateModes).map(([id,[label]]) => [id,label]),s.metric,true),
        select('month','月份',[['annual','全年'],...Array.from({length:12},(_,i) => [i+1,i+1+' 月'])],s.month)],
        note:'2024 年 · 主要城市观测数据。点选城市查看 12 个月的气温和降水。',
        ...listed(items,s,item => row(item.id,item.name,fmt(reading(item,s),climateModes[s.metric][2]))) };
    },
    drawScreen(ctx,c) {
      const s = c.state, bounds = limits(s), colors = climateModes[s.metric][4];
      pixels = points(ctx,engine,get(c).slice().sort((a,b) => Number(String(a.id) === s.focus)-Number(String(b.id) === s.focus)),
        item => ({ radius:String(item.id) === s.focus ? 7 : 4.7,
          color:Number.isFinite(reading(item,s)) ? colors[bounds.filter(v => reading(item,s)>=v).length] : '#637577',
          stroke:String(item.id) === s.focus ? '#fff4cb' : '#142725',width:1.7 }));
      for (const {x,y,item} of pixels) {
        if (String(item.id) !== s.focus && engine.view.scale <= engine.view.min*1.8) continue;
        ctx.font = '600 11px sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#142725';
        ctx.fillStyle = '#fff1cd';
        ctx.strokeText(item.name,x+8,y+4);
        ctx.fillText(item.name,x+8,y+4);
      }
    },
    hit:point => nearest(point,pixels),
    find:(id,c) => get(c).find(item => String(item.id) === String(id)),
    detail(item,c,locate) {
      c.state.focus = String(item.id);
      if (locate) engine.centerAt(item.x,item.y,Math.max(engine.view.scale,engine.view.min*1.6));
      return detail(item.name+' · 2024 年逐月气象',[['年平均气温',fmt(item.annualTemperatureC,'℃')],
        ['全年降水量',fmt(item.annualPrecipitationMm,'毫米')],...item.temperatureC.map((v,i) =>
          [i+1+' 月',fmt(v,'℃')+' · '+fmt(item.precipitationMm[i],'毫米')])],
      '记录采用原表主要城市统计口径。地图标记使用城市代表位置。',{ source:c.asset('city-climate').source.url });
    }
  };
}

const waterModes = { basins:'年度断面 · 全国与流域',lakes:'重点湖库',cities:'城市排名',border:'跨省界断面',
  samples:'太湖现场采样',stations:'监测站点',poyang:'鄱阳湖水深',poyangFlood:'洪水案例 · 鄱阳湖丰水期调查',
  gloria:'GLORIA 湖库',lakeSync:'星地同步湖泊实测' };
const waterAssets = { stations:'water-stations',poyang:'water-poyang',poyangFlood:'water-poyang-flood',
  gloria:'water-gloria',lakeSync:'water-sync' };
const waterClasses = ['Ⅰ类','Ⅱ类','Ⅲ类','Ⅳ类','Ⅴ类','劣Ⅴ类'];
const waterColors = ['#6bcfec','#77a9ec','#99cf96','#e8cc7a','#e99468','#e47d82'];
const floodColors = ['#69c5cb','#a1d0a4','#edd480','#e59168'];
const surveyColors = ['#6ac6ce','#a4d6a9','#eacd81','#df9069'];
const defaultSurvey = { stations:['2025','','dissolvedOxygen'],poyang:['2018','','do'],poyangFlood:['2022','','totalPhosphorus'],
  gloria:['2013','chaohu','chlorophyllA'],lakeSync:['2021','baiyangdian','chlorophyllA'] };
const reportedClass = value => value ? value+'类' : '未列报';
const sampleDepth = sample => sample.depth === '实报采样水深' ? sample.depthM+' 米' : sample.depth;

function createWater(engine) {
  let pixels = [], cache = {};
  function model(c) {
    const s = c.state, {mode} = s;
    const key = waterAssets[mode];
    const data = c.asset(key ?? 'surface-water');
    if (!data) return { items:[],controls:[],colors:[] };
    const stamp = [mode,s.year,s.metric,s.place,s.query,s.date,s.depth].join('|');
    if (cache.data === data && cache.stamp === stamp) return cache;
    const controls = [], items = [];
    let colors = [], note = '', source = '', columns = [];
    if (!key) {
      const years = data.annual.map(item => item.year);
      const annual = data.annual.find(item => String(item.year) === String(s.year)) ?? data.annual[data.annual.length-1];
      source = annual.source?.url;
      if (mode !== 'samples') controls.push(select('year','公报年份',years,annual.year));
      if (mode === 'basins') {
        const summary = annual.sections;
        const basins = Array.isArray(annual.basins) ? annual.basins : [];
        items.push({ key:'national',name:'全国地表水考核断面',value:number(summary.goodPct,'%'),raw:summary },
          { key:'basin-overview',name:'十个水系合计',value:number(annual.basinOverview.goodPct,'%'),raw:annual.basinOverview },
          ...basins.map(item => ({
          key:item.id,name:item.name,value:number(item.goodPct,'%'),description:item.quality,raw:item })));
        note = '年度断面 · Ⅰ—Ⅲ 类水质比例';
      }
      if (mode === 'lakes') {
        colors = waterColors.map((color,i) => [color,waterClasses[i]]);
        const summary = annual.lakeOverview;
        items.push({ key:'lake-overview',name:'重点湖（库）汇总',value:number(summary.goodPct,'%'),raw:summary });
        items.push(...annual.lakes.map(item => ({ ...item,key:item.id,value:reportedClass(item.waterClass),
          color:waterColors[waterClasses.indexOf(reportedClass(item.waterClass))] ?? '#9cb3b5' })));
      }
      if (mode === 'cities') {
        colors = [['#88d7bc','较好前 30 名'],['#e99283','较差后 30 名']];
        for (const [i,name] of ['best','worst'].entries()) for (const item of annual.cityRanks?.[name] ?? []) {
          const region = engine.store.getRegion(item.regionId);
          items.push({ ...item,key:name+'-'+item.rank,value:colors[i][1]+' · 第 '+item.rank+' 项',
            color:colors[i][0],point:item.point ?? (region && [region.x,region.y]) });
        }
      }
      if (mode === 'border') {
        const entries = Array.isArray(annual.borderSections) ? annual.borderSections : (annual.borderSections?.sections ?? []);
        items.push(...entries.map((item,i) => ({ ...item,key:item.id ?? i,name:item.name ?? item.section,
          value:reportedClass(item.waterClass),description:item.city+(item.naturalAdjustment ? ' · 扣除自然因素影响' : '') })));
        source = annual.borderSectionsSource?.url ?? source;
        note = entries.length ? '通报列出水质为 Ⅳ 类及更差的跨省界国控断面。' : '这期年度通报未列该断面清单。';
      }
      if (mode === 'samples') {
        const study = data.lakeSampling;
        columns = [{ key:'dissolvedOxygen',label:'溶解氧',unit:'mg/L' }];
        controls.push(select('date','采样日期',[['all','全部'],...study.dates],s.date));
        colors = [['#7cddd6','实测采样位置']];
        items.push(...study.samples.filter(item => s.date === 'all' || item.date === s.date).map(item => ({
          ...item,key:item.id,name:item.id,value:number(item.dissolvedOxygen,'mg/L'),color:'#7cddd6',samples:[item] })));
        source = study.source?.url;
      }
    } else {
      const survey = mode === 'gloria' || mode === 'lakeSync';
      const stations = mode === 'stations';
      const waterbody = survey && (data.waterbodies.find(item => item.id === s.place) ?? data.waterbodies[0]);
      const years = survey ? Object.keys(waterbody.countsByYear) : data.years;
      const year = years.find(value => String(value) === s.year) ?? years[years.length-1];
      const archive = stations && Number(year) !== data.year ? data.archives[year] : data;
      columns = archive.variables ?? data.variables;
      const metric = columns.find(item => item.key === s.metric) ?? columns[0];
      const sites = [...archive.stations,...(archive.unlocatedStations ?? [])].filter(item => !survey || item.waterbodyId === waterbody.id);
      const dates = new Set(), depths = new Set();
      const read = sample => stations ? sample.time.slice(0,7) : sample.time.slice(0,10);
      const scope = sites.flatMap(site => site.rows.filter(sample => sample.time.startsWith(String(year))));
      for (const sample of scope) { dates.add(read(sample)); if (sample.depth) depths.add(sampleDepth(sample)); }
      if (survey) controls.push(select('place','湖库',data.waterbodies.map(item => [item.id,item.name]),waterbody.id));
      controls.push(select('year','采样年份',years,year),select('metric','指标',columns.map(item => [item.key,item.label]),metric.key));
      if (stations) controls.push(select('place','地区',[['','全部'],...[...new Set(sites.map(item => item.county))].filter(Boolean)
        .sort()],s.place));
      if (stations || survey) controls.push(select('date',stations ? '月份' : '采样日期',[['all','全部'],...[...dates].sort()],s.date));
      if (mode === 'poyang') controls.push(select('depth','采样水深',[['all','全部'],...[...depths].sort()],s.depth));
      controls.push(input('query','查找站点',s.query));
      const grading = mode === 'poyangFlood' || survey;
      const bandColors = survey ? surveyColors : floodColors;
      const values = data.stations.flatMap(item => item.rows.map(sample => sample[metric.key])).filter(Number.isFinite).sort((a,b) => a-b);
      const breaks = [.25,.5,.75].map(q => values[Math.floor(q*(values.length-1))]);
      const solid = stations ? '#93d6cd' : '#dfc58f';
      colors = grading ? [...breaksLegend(breaks,bandColors,metric.unit),...(survey ?
        [['#c4b1d9','多次采样'],['#738984','原表空白']] : [])] : [[solid,stations ? '有可核观测资料的测站' : '原表采样点']];
      source = archive.source?.url ?? data.source?.url;
      note = year+' 年 · '+(waterbody?.name ?? waterModes[mode])+' · '+metric.label;
      for (const site of sites) {
        if (stations && s.place && site.county !== s.place) continue;
        const samples = site.rows.filter(sample => sample.time.startsWith(String(year)) &&
          (s.date === 'all' || read(sample) === s.date) && (s.depth === 'all' || sampleDepth(sample) === s.depth));
        if (!samples.length || ![site.name,site.id,site.sourceName,site.sourceStationId,site.river,site.township,
          ...samples.flatMap(sample => [sample.sourceSampleId,sample.gloriaId])].some(v => matching(v,s.query))) continue;
        const reading = samples[0][metric.key];
        const many = samples.length > 1;
        const value = many || !grading ? samples.length+' 次采样' : number(reading,metric.unit);
        const color = !grading ? solid : survey && many ? '#c4b1d9' :
          Number.isFinite(reading) ? bandColors[breaks.filter(limit => reading >= limit).length] : '#738984';
        items.push({ ...site,key:site.id,samples,value,color,description:[site.county,site.river,site.siteType].filter(Boolean).join(' · ') });
      }
    }
    return cache = { data,stamp,items,controls,colors,note,source,columns };
  }

  return {
    title:'地表水质',group:'自然环境与灾害',hideCities:true,defaults:{ mode:'basins',year:'2025',date:'all',depth:'all',
      place:'',metric:'',query:'',focus:'' },
    assets:s => ['surface-water',...(waterAssets[s.mode] ? [waterAssets[s.mode]] : [])],
    change(id,value,s) {
      s[id] = value;
      if (id === 'mode') {
        const [year,place,metric] = defaultSurvey[value] ?? ['2025','',''];
        Object.assign(s,{ year,place,metric,query:'' });
      }
      if (['mode','year','place'].includes(id)) Object.assign(s,{ date:'all',depth:'all',focus:'' });
      if (id === 'place' && (s.mode === 'gloria' || s.mode === 'lakeSync')) s.year = '';
    },
    legend(c) {
      const m = model(c);
      return legend('地表水质',m.note || waterModes[c.state.mode],m.colors);
    },
    panel(c) {
      const m = model(c);
      return { controls:[select('mode','水质资料',Object.entries(waterModes),c.state.mode),...m.controls],
        note:m.note ?? '',exportable:Boolean(m.columns?.length),...listed(m.items,c.state,
          item => row(item.key,item.name,item.value,item.description),18) };
    },
    drawScreen(ctx,c) {
      const s = c.state;
      pixels = points(ctx,engine,model(c).items.filter(item => item.point?.every(Number.isFinite))
        .sort((a,b) => Number(String(a.key) === s.focus)-Number(String(b.key) === s.focus)),
      item => ({ radius:String(item.key) === s.focus ? 7 : 4.5,color:item.color ?? '#9cb3b5',
        stroke:String(item.key) === s.focus ? '#fff0b4' : '#173236',width:1.2 }));
    },
    hit:point => nearest(point,pixels,169),
    find:(id,c) => model(c).items.find(item => String(item.key) === String(id)),
    detail(item,c,locate) {
      c.state.focus = String(item.key);
      if (locate && item.point?.every(Number.isFinite)) engine.centerAt(...item.point,Math.max(engine.view.scale,engine.view.min*4),true);
      const m = model(c), entries = [['观测结果',item.value]];
      const raw = item.raw ?? item;
      const change = value => Number.isFinite(value) ? value === 0 ? '持平' :
        (value>0 ? '上升 ' : '下降 ')+Math.abs(value).toFixed(1)+' 个百分点' : '未列报';
      if (raw.goodPct != null) entries.push(['Ⅰ—Ⅲ 类比例',number(raw.goodPct,'%')],['Ⅰ—Ⅲ 类同比',change(raw.goodChangePp)],
        ['劣Ⅴ类比例',number(raw.poorPct,'%')],['劣Ⅴ类同比',change(raw.poorChangePp)]);
      if (raw.assessmentSectionCount != null) entries.push(['布设断面',number(raw.assessmentSectionCount,'个')]);
      if (raw.monitoredSectionCount != null) entries.push(['年度实际监测',number(raw.monitoredSectionCount,'个')]);
      if (raw.count != null) entries.push(['水质监测湖库',number(raw.count,'个')],['营养状态监测湖库',number(raw.trophicMonitoredCount,'个')]);
      if (raw.trophicGroups) entries.push(...raw.trophicGroups.map(group => [group.name,number(group.count,'个')+' · '+number(group.pct,'%')]));
      if (raw.classShares) entries.push(...waterClasses.map((label,i) => [label,number(raw.classShares[i],'%')+
        (raw.classChangePp ? ' · 同比 '+change(raw.classChangePp[i]) : '')]));
      if (item.waterClass) entries.push(['水质类别',reportedClass(item.waterClass)]);
      if (item.city && item.naturalAdjustment != null) entries.push(['列报城市',item.city],
        ['统计口径',item.naturalAdjustment ? '扣除自然因素影响' : '原表列报']);
      if (item.trophic != null) entries.push(['上一年水质类别',reportedClass(item.waterClassPrevious)],['营养状态',item.trophic],
        ['营养状态指数',item.trophicIndex],['上一年营养状态指数',item.trophicIndexPrevious]);
      if (raw.pollutants?.length) entries.push(['主要污染指标',raw.pollutants.join('、')]);
      if (item.pollutantExceedances?.length) entries.push(['主要污染指标超标',
        item.pollutantExceedances.map(entry => entry.name+' '+number(entry.multiple,'倍')).join('、')]);
      if (item.samples?.length) {
        entries.push(['采样记录',number(item.samples.length,'次')]);
        for (const sample of item.samples.slice(0,18)) entries.push([sample.time ?? sample.date,
          [sampleDepth(sample),...m.columns.map(column => {
            const value = sample[column.key];
            const flag = sample.qualityFlags?.[column.key];
            return column.label+' '+(Number.isFinite(value) ? number(value,column.unit) :
              flag === 1 || flag === 2 ? (m.data.qualityFlags?.[flag] ?? '待核原值') : flag === 3 ? '原表缺测' :
                sample.reported?.[column.key] != null ? '待核原值' : '原表空白');
          })].filter(Boolean).join(' · ')]);
        if (item.samples.length > 18) entries.push(['完整观测记录','可在专题面板复制 CSV']);
      }
      return detail(item.name,entries,[item.description,m.note].filter(Boolean).join(' · '),{ source:item.sourceUrl ?? m.source ?? '', regionId:item.regionId });
    },
    csv(c) {
      const m = model(c);
      if (!m.columns?.length) return '';
      return csv(['站点','时间','水深',...m.columns.map(column => column.label+'（'+column.unit+'）')],
        m.items.flatMap(item => (item.samples ?? []).map(sample =>
          [item.name,sample.time ?? sample.date,sampleDepth(sample),...m.columns.map(column => sample[column.key])])));
    }
  };
}

module.exports = { createHazard, createImpact, createClimate, createWater, waterModes };
