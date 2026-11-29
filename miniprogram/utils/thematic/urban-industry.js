'use strict';

const { indicatorValue } = require('../format');
const { municipalities, profileIndustryRows, profileSignature } = require('../region-store');
const { number, detail, legend, select, input, matching, listed, row, csv, dot, nearest, visible,
  worldBounds, intersects, memoize, shape, buildCanvasPath, pointInRings } = require('./view');

const urbanMetrics = { population:['人口投影','人'], area:['聚居区面积','平方公里'], density:['估计人口密度','人/平方公里'],
  elevation:['平均海拔','米'], builtArea:['建筑底面面积估计','平方公里'] };
const urbanModes = {
  urbanCenters: ['城市聚居区','urban-centres',2025],
  urbanEvolution: ['聚居区历年边界','urban-epoch',2030],
  urbanWup: ['聚居区长期预测','urban-wup',2100]
};

function urbanValue(item,key) {
  if (key === 'builtArea') return Number.isFinite(item.builtUpM2) ? item.builtUpM2/1e6 : null;
  if (key === 'density') return Number.isFinite(item.population) && item.area > 0 ? item.population/item.area : null;
  return item[key];
}

function urbanName(item,store) {
  if (/[\u3400-\u9fff]/.test(item.name)) return item.name;
  const admin = store.getRegion(item.countyId ?? item.cityId ?? item.provinceId)?.name;
  return (admin ? admin+'附近 · ' : '')+'聚居区 '+(item.sourceId ?? item.id);
}

function createUrban(engine,mode) {
  const [title,prefix,last] = urbanModes[mode];
  const moving = mode !== 'urbanCenters', forecast = mode === 'urbanWup';
  const years = moving ? Array.from({length:(last-1975)/5+1},(_,i) => 1975+i*5) : [2025];
  const asset = s => moving ? prefix+'-'+s.year : prefix;
  const get = c => c.asset(asset(c.state));
  const admin = id => engine.store.getRegion(id)?.name;
  const adminNames = item => [...new Set([item.provinceId,item.cityId,item.countyId].map(admin).filter(Boolean))];
  const name = item => urbanName(item,engine.store);
  const metricNames = (s,key) => key === 'population' && moving && Number(s.year) < 2025 ? '模型估计人口' : urbanMetrics[key][0];
  const value = (item,key) => number(urbanValue(item,key),urbanMetrics[key][1],key === 'population' ? 0 : 2);
  const metrics = moving ? ['population','area','density'] : Object.keys(urbanMetrics);
  const outlinesFor = memoize(item => buildCanvasPath(engine.canvas,item.parts.flat()));
  let cached = {}, pixels = [], outlines = [];

  function records(c) {
    const data = get(c);
    if (!data) return [];
    const { province,query,metric } = c.state;
    const key = [province,query,metric].join(':');
    if (cached.data === data && cached.key === key) return cached.items;
    const items = data.places.filter(item =>
      (province === 'all' || String(item.provinceId ?? null) === province) &&
      (/^\d+$/.test(query) ? String(item.sourceId ?? item.id) === query :
        [name(item),item.sourceName,item.id,...adminNames(item)].some(label => matching(label,query))))
      .sort((a,b) => (urbanValue(b,metric) ?? -Infinity) - (urbanValue(a,metric) ?? -Infinity) ||
        String(a.id).localeCompare(String(b.id)));
    cached = { data,key,items };
    return items;
  }

  function feature(item,c) {
    const { year } = c.state;
    const data = get(c);
    const backcast = c.asset('urban-wup-backcast');
    const entries = metrics.map(key => [metricNames(c.state,key),value(item,key)]);
    entries.push(['源数据名称与编号',item.sourceName+' · '+(item.sourceId ?? item.id)],
      ['中心点所在行政区',adminNames(item).join(' · ') || '未匹配']);
    if (item.history && data.timelineYears) entries.push(...data.timelineYears.map((y,i) => [y+' 年 · 同范围',
      number(item.history.population[i],'人',0)+' · '+number(item.history.builtUpM2[i]/1e6,'平方公里')]));
    if (forecast && backcast && c.state.backcast === 'yes') {
      const values = backcast.rows[item.id];
      if (values?.some(Number.isFinite)) entries.push(...backcast.years.map((y,i) => [y+' 年回推人口',number(values[i],'人',0)]));
      else entries.push(['回推人口','这个实体暂无回推人口记录。']);
    }
    return detail(name(item),entries,year+' 年 · '+(data.notes?.[0] ?? ''), {
      regionId:item.countyId ?? item.cityId ?? item.provinceId, source:data.source?.url ?? ''
    });
  }

  return {
    title,group:'城市与产业',dim:true,hideCities:true,
    defaults:{ year:'2025',metric:'population',province:'all',query:'',focus:'',backcast:'no' },
    assets:s => [asset(s),...(forecast && s.backcast === 'yes' ? ['urban-wup-backcast'] : [])],
    legend:c => legend(title,c.state.year+' 年 · '+metricNames(c.state,c.state.metric),
      [['#8dc6c2','聚居区范围'],['#f6d78e','所选聚居区']]),
    panel(c) {
      const data = get(c), s = c.state, items = records(c);
      const provinces = [...new Set((data?.places ?? []).map(item => item.provinceId ?? null))].filter(id => id == null || admin(id));
      const controls = moving ? [select('year','边界时点',years.map(y => [y,y+' 年'+(y>=2025?' · 模型投影':'')]),s.year)] : [];
      controls.push(input('query','名称、所在区划或编号',s.query),
        select('province','中心点所在地',[['all','全部'],...provinces.map(id => [id ?? 'null',admin(id) ?? '未匹配行政区'])],s.province),
        select('metric','排行与点大小',metrics.map(key => [key,metricNames(s,key)]),s.metric));
      const selected = items.find(item => String(item.id) === s.focus);
      if (forecast && selected) controls.push(select('backcast','回推人口',[['no','隐藏'],['yes','1950–1970 年']],s.backcast,true));
      return { controls, exportable:Boolean(items.length), note:data?.notes?.[0] ?? '',
        detail:selected ? feature(selected,c) : null,
        ...listed(items,s,item => row(item.id,name(item),value(item,s.metric),admin(item.provinceId) ?? item.sourceName),18) };
    },
    drawScreen(ctx,c) {
      const items = records(c), focus = items.find(item => String(item.id) === c.state.focus);
      const { scale,min,x,y } = engine.view, bounds = worldBounds(engine);
      const metric = c.state.metric;
      const max = items.reduce((limit,item) => Math.max(limit,urbanValue(item,metric) ?? 0),1);
      const occupied = new Set();
      outlines = [];
      pixels = [];
      for (const item of focus ? [focus,...items.filter(item => item !== focus)] : items) {
        if (!intersects(item.bounds,bounds)) continue;
        const [l,t,r,b] = item.bounds;
        if (scale/min > 2.3 && item.parts?.length && Math.max(r-l,b-t)*scale >= 4) {
          outlines.push(item);
          continue;
        }
        const p = engine.screenAt(...item.point);
        if (!visible(engine,p.x,p.y,0)) continue;
        const cell = Math.floor(p.x/12)+','+Math.floor(p.y/12);
        if (occupied.has(cell)) continue;
        occupied.add(cell);
        const radius = item === focus ? 7 : 2.6+8*Math.sqrt(Math.max(0,urbanValue(item,metric) ?? 0)/max);
        pixels.push({ ...p,item,radius });
      }
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(scale,scale);
      for (const item of outlines) {
        const outline = outlinesFor(item);
        ctx.fillStyle = item === focus ? '#f6d78e72' : '#74bbb15c';
        ctx.strokeStyle = item === focus ? '#ffe5a5' : '#9cdfced9';
        ctx.lineWidth = (item === focus ? 2.2 : 1)/scale;
        shape(ctx,outline,'fill','evenodd');
        shape(ctx,outline,'stroke');
      }
      ctx.restore();
      for (const p of pixels) dot(ctx,p.x,p.y,p.radius,p.item === focus ? '#f6d78e' : '#77c2b7bd','#132e34');
    },
    hit(point,world) {
      for (const item of outlines) {
        const {x,y} = world;
        if (intersects(item.bounds,[x,y,x,y]) && pointInRings(x,y,item.parts.flat())) return item;
      }
      return nearest(point,pixels.map(p => ({ ...p,radius:Math.max(8,p.radius+2) })),150);
    },
    find(id,c) { return records(c).find(item => String(item.id) === String(id)); },
    detail(item,c,locate) {
      c.state.focus = String(item.id);
      if (locate) engine.fitRegion(item,.67,true);
      return feature(item,c);
    },
    csv(c) {
      return csv(['源编号','显示名称','源名称','源分类','边界时点',...metrics.map(key => metricNames(c.state,key)+'（'+urbanMetrics[key][1]+'）'),
        '中心点所在地'],records(c).map(item => [item.sourceId ?? item.id,name(item),item.sourceName,item.sourceTag,c.state.year,
        ...metrics.map(key => urbanValue(item,key)),adminNames(item).join(' · ')]));
    }
  };
}

const industryGroups = {
  farm:['农林牧渔','农','#a9c984',[0]],resources:['采矿、公用事业','矿','#d89e70',[1,3]],
  industry:['制造、建筑','工','#e2b983',[2,4]],commerce:['商贸与交通服务','商','#88c8c2',[5,6,7,9,10,11,14]],
  knowledge:['信息、科研、教育','研','#aabbeb',[8,12,15]],services:['文化与公共服务','服','#dfa8c8',[13,16,17,18,19]],
  unclassified:['未列特色行业','·','#a3aaa0',[]]
};
function describeIndustry(region,census) {
  const industries = profileIndustryRows(region.profile,census);
  const signature = profileSignature(region,industries);
  const group = Object.keys(industryGroups).find(key => industryGroups[key][3].includes(signature?.index)) ?? 'unclassified';
  return { industries,signature,group };
}

function createIndustry(engine) {
  const store = engine.store;
  let source, cities = [], pixels = [];
  function all(c) {
    const data = c.asset('city-industry-blocks');
    if (!data) return [];
    if (source === data) return cities;
    source = data;
    const records = [...data.flat(),...[...municipalities].map(id => store.getRegion(id)).filter(Boolean)];
    cities = records.map(region => {
      const marker = engine.atlas.cities.find(city => city.name === region.short && store.cityMarkers.get(city.name)?.id === region.id);
      return { region,...describeIndustry(region,store.censusProfile),x:marker?.x ?? region.x,y:marker?.y ?? region.y };
    }).sort((a,b) => (b.region.metrics.pop ?? 0) - (a.region.metrics.pop ?? 0));
    return cities;
  }
  const filtered = c => all(c).filter(item => c.state.group === 'all' || item.group === c.state.group);
  const industryNote = '特色行业需有至少 100 个样本，占本地样本至少 3%，且为全国行业占比的 1.2 倍以上。';
  return {
    title:'城市产业',group:'城市与产业',dim:true,hideCities:true,defaults:{ group:'all', focus:'' },
    assets:() => ['city-industry-blocks'],
    legend:c => legend('城市产业','2020 年七普长表',Object.entries(industryGroups)
      .filter(([key]) => c.state.group === 'all' || c.state.group === key).map(([, [label,,color]]) => [color,label])),
    panel(c) {
      return { controls:[select('group','特色行业分组',[['all','全部城市'],...Object.entries(industryGroups)
        .map(([key,[label]]) => [key,label])],c.state.group)],note:industryNote,
      ...listed(filtered(c),c.state,item => row(item.region.id,item.region.name,item.signature ?
        number(item.signature.quotient,'倍') : '—',item.signature?.short ?? industryGroups[item.group][0]),18) };
    },
    drawScreen(ctx,c) {
      const items = filtered(c), focus = items.find(item => String(item.region.id) === c.state.focus);
      const zoom = engine.view.scale / engine.view.min, grid = zoom > 3 ? 13 : 19;
      const occupied = new Set(), labels = [];
      pixels = [];
      for (const item of focus ? [focus,...items.filter(item => item !== focus)] : items) {
        const {x,y} = engine.screenAt(item.x,item.y);
        if (!visible(engine,x,y,0)) continue;
        const cell = Math.floor(x/grid)+','+Math.floor(y/grid);
        if (occupied.has(cell)) continue;
        occupied.add(cell);
        const full = item === focus || zoom >= 2.2;
        const radius = item === focus ? 10 : full ? 7.4 : item.region.metrics.pop >= 6e6 ? 5.8 : 4.1;
        ctx.beginPath();
        for (let i=0;i<6;i++) {
          const angle = Math.PI*(i/3-.5);
          ctx[i ? 'lineTo' : 'moveTo'](x+Math.cos(angle)*radius,y+Math.sin(angle)*radius);
        }
        ctx.closePath();
        ctx.fillStyle = industryGroups[item.group][2];
        ctx.strokeStyle = item === focus ? '#fff1bf' : '#172826';
        ctx.lineWidth = item === focus ? 2 : 1.2;
        ctx.fill();
        ctx.stroke();
        if (full && item.signature) {
          ctx.font = '700 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#142723';
          ctx.fillText(industryGroups[item.group][1],x,y+.4);
        }
        pixels.push({ x,y,item });
        const {short,metrics,level} = item.region;
        if (!engine.citiesOn || item !== focus && zoom<2.2 && metrics.pop<1e7) continue;
        const subtitle = (item === focus || zoom >= 3.4) && Number.isFinite(metrics.gdp) ?
          indicatorValue(metrics.gdp,engine.registry.indicatorSpecs.economy,true)+' · '+(level === 'province' ? '2024' : '2022') : '';
        const left = x+radius+4;
        ctx.font = '600 11px sans-serif';
        const labelBounds = [left,y-8,left+Math.max(ctx.measureText(short).width,ctx.measureText(subtitle).width)+5,y+(subtitle ? 19 : 8)];
        if (item !== focus && labels.some(other => intersects(labelBounds,other))) continue;
        labels.push(labelBounds);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#192a26';
        ctx.fillStyle = '#f3e9c7';
        ctx.lineWidth = 3;
        ctx.strokeText(short,left,y);
        ctx.fillText(short,left,y);
        if (subtitle) {
          ctx.font = '500 9px sans-serif';
          ctx.fillStyle = '#d9caa0';
          ctx.strokeText(subtitle,left,y+12);
          ctx.fillText(subtitle,left,y+12);
        }
      }
    },
    hit:point => nearest(point,pixels,144),
    find(id,c) { return all(c).find(item => String(item.region.id) === String(id)); },
    detail(item,c,locate) {
      const {region,industries,signature} = item;
      c.state.focus = String(region.id);
      if (locate) engine.centerAt(item.x,item.y,Math.max(engine.view.scale,engine.view.min*2.45));
      const entries = [['常住人口',number(region.metrics.pop,'人',0)],['地区生产总值',number(region.metrics.gdp,'亿元')],
        ['特色行业',signature ? signature.name+' · '+number(signature.quotient,'倍') : '未达到特色阈值']];
      entries.push(...industries.map(item => [item.name,number(item.share == null ? null : item.share*100,'%')+' / 全国 '+number(item.baseline*100,'%')]));
      return detail(region.name+' · 地市产业档案',entries,industryNote,{ regionId:region.id });
    }
  };
}

module.exports = { createUrban, createIndustry, urbanModes, industryGroups, describeIndustry, urbanName };
