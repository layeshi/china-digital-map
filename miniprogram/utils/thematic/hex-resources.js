'use strict';

const { number, detail, legend, select, dot, worldBounds, intersects, path, memoize, shape, buildCanvasPath,
  parseSvgPath, pointInRings } = require('./view');

const elevations = [
  ['#8cb19d','低于 100 米'], ['#849867','100–500 米'], ['#a7a16d','500–1,500 米'],
  ['#b49674','1,500–3,000 米'], ['#bcb3a0','3,000 米及以上'], ['#535e60','无高程样本']
];
const densities = [
  ['#345155','低于 10 人/平方公里'], ['#4b7065','10–50'], ['#718f62','50–200'],
  ['#abb06d','200–1,000'], ['#e0cd8b','1,000 及以上'], ['#535e60','无人口样本']
];
const cropColors = ['#626852','#89855a','#afa25c','#cfc173','#f2d98f'];
const measures = { area: ['收获面积','公顷'], production: ['产量','吨'], yield: ['单产','吨/公顷'] };
const metrics = [['elevation','平均海拔'], ['population','人口密度'], ['crop','作物估计']];
const suffix = year => String(year) === '2010' ? '-2010' : '';

function levelRows(data) {
  return data.levels.map(level => {
    const rows = new Map();
    for (const entry of level.cells) {
      if (!rows.has(entry[1])) rows.set(entry[1], new Map());
      rows.get(entry[1]).set(entry[0], entry);
    }
    return { ...level, rows };
  });
}

function cropValue(values, index, measure) {
  const area = values?.[index * 2];
  const production = values?.[index * 2 + 1];
  const value = measure === 'area' ? area : measure === 'production' ? production
    : area > 0 && Number.isFinite(production) ? production / area : null;
  return Number.isFinite(value) ? value : null;
}

const adminIndex = memoize(data => new Map(data.levels.flatMap(level => level.regions.map(row => [String(row[0]), row]))));

function cropRegionProfile(data, id) {
  if (!data) return null;
  const row = adminIndex(data).get(String(id));
  return detail(data.year + ' 年区划作物估计', data.crops.map((crop, index) => [crop.name,
    Object.entries(measures).map(([key, [name, unit]]) => name + ' ' + number(cropValue(row?.[2], index, key), unit)).join(' · ')
  ]), (row ? row[1] + ' 个源像元有配对估计。' : '区划内暂无配对源像元。') + (data.adminNotes || ''));
}

function createHex(engine) {
  const index = memoize(levelRows);
  const distributions = new WeakMap();
  const key = (name, state) => name + suffix(state.year);
  const get = c => {
    const terrain = c.asset('hex-terrain');
    if (!terrain) return null;
    const levels = index(terrain);
    const min = engine.view.width < 550 ? 20 : 17;
    const level = levels.slice().reverse().find(item => item.spacing * engine.view.scale >= min) ?? levels[0];
    const { metric, crop, measure } = c.state;
    const source = c.asset(metric === 'crop' ? key('hex-crops', c.state) : 'hex-population');
    const values = source && index(source).find(item => item.spacingKm === level.spacingKm);
    const cropIndex = source?.crops?.findIndex(item => item.code === crop) ?? -1;
    let colors = metric === 'population' ? densities : elevations;
    let breaks = metric === 'population' ? [10,50,200,1000] : [100,500,1500,3000];
    if (metric === 'crop') {
      const stamp = crop + ':' + measure;
      let cache = values && distributions.get(values);
      if (values && !cache) distributions.set(values, cache = new Map());
      if (!cache?.has(stamp)) {
        const sorted = (values?.cells ?? []).map(row => cropValue(row[3], cropIndex, measure))
          .filter(value => value > 0).sort((a, b) => a - b);
        const snap = measure === 'yield' ? 10 : 1;
        const limits = sorted.length ? [...new Set([.2,.4,.6,.8].map(q =>
          Math.round(sorted[Math.floor((sorted.length - 1) * q)] * snap) / snap))]
          .filter(value => value > sorted[0] && value < sorted[sorted.length - 1]) : [];
        cache?.set(stamp, limits);
        breaks = limits;
      } else breaks = cache.get(stamp);
      const fmt = value => number(value, measures[measure][1]);
      colors = [['#424d46','模型值为零'], ...breaks.map((value, i) => [cropColors[i],
        i ? number(breaks[i - 1]) + '–' + fmt(value) : '低于 ' + fmt(value)]),
      ['#f2d98f', breaks.length ? fmt(breaks[breaks.length - 1]) + '及以上' : '正值'], ['#535e60','无模型值']];
    }
    return { terrain, level, source, values, cropIndex, colors, breaks };
  };

  function hexAt(point, c) {
    const model = get(c);
    if (!model || !engine.isPointInCountry(point.x, point.y)) return null;
    const { terrain, level } = model;
    const [ox, oy] = terrain.origin;
    const rf = (point.y - oy) * 2 / (level.spacing * Math.sqrt(3));
    const qf = (point.x - ox) / level.spacing - rf / 2;
    const sf = -rf - qf;
    let q = Math.round(qf), r = Math.round(rf);
    const s = Math.round(sf);
    const qe = Math.abs(q - qf), re = Math.abs(r - rf), se = Math.abs(s - sf);
    if (qe > re && qe > se) q = -r - s;
    else if (re > se) r = -q - s;
    const entry = level.rows.get(r)?.get(q);
    return entry ? { entry, model } : null;
  }

  return {
    title: '六角格', group: '地形与资源',
    defaults: { metric: 'elevation', year: '2020', crop: 'rice', measure: 'area' },
    assets(s) {
      return ['hex-terrain', ...(s.metric === 'population' ? ['hex-population'] :
        s.metric === 'crop' ? [key('hex-crops', s), key('crop-admin', s)] : [])];
    },
    legend(c) {
      const model = get(c);
      const { metric, year, measure } = c.state;
      const title = metric === 'crop' ? year + ' 年 ' + (model?.source?.crops[model.cropIndex]?.name ?? '作物') +
        measures[measure][0] + '估计' : metric === 'population' ? '2020 年估算人口密度' : '平均海拔';
      return legend('六角格', model ? title + ' · 约 ' + model.level.spacingKm + ' 公里格点间距' : title, model?.colors);
    },
    panel(c) {
      const s = c.state;
      const crops = c.asset(key('hex-crops', s))?.crops ?? [];
      const controls = [select('metric', '格网指标', metrics, s.metric, true)];
      if (s.metric === 'crop') controls.push(select('year', '估算年份', [2020,2010], s.year, true),
        select('crop', '作物', crops.map(item => [item.code, item.name]), s.crop),
        select('measure', '作物指标', Object.entries(measures).map(([id, [name]]) => [id, name]), s.measure, true));
      return { controls, detail: s.metric === 'crop' ? cropRegionProfile(c.asset(key('crop-admin', s)),
        engine.store.selectedRegion()?.id) : null };
    },
    drawUnderWater(ctx, c) {
      const model = get(c);
      if (!model) return;
      const { metric, measure } = c.state;
      const { level, terrain, values, breaks, colors, cropIndex } = model;
      const [left, top, right, bottom] = worldBounds(engine);
      const [ox, oy] = terrain.origin;
      const gap = level.spacing, stride = gap * Math.sqrt(3) / 2, radius = gap / Math.sqrt(3);
      const bins = colors.map(() => []);
      for (let r = Math.floor((top - oy) / stride) - 1; r <= Math.ceil((bottom - oy) / stride) + 1; r++) {
        const row = level.rows.get(r);
        if (!row) continue;
        for (let q = Math.floor((left - ox) / gap - r / 2) - 1; q <= Math.ceil((right - ox) / gap - r / 2) + 1; q++) {
          const entry = row.get(q);
          if (!entry) continue;
          const sample = values?.rows.get(r)?.get(q);
          const value = metric === 'crop' ? cropValue(sample?.[3], cropIndex, measure) :
            metric === 'population' ? sample?.[4] > 0 ? sample[2] / sample[4] : null : entry[2];
          let band = breaks.findIndex(limit => value < limit);
          if (band < 0) band = breaks.length;
          if (metric === 'crop') band = value === 0 ? 0 : band + 1;
          if (value == null) band = bins.length - 1;
          bins[band].push([ox + gap * (q + r / 2), oy + stride * r]);
        }
      }
      function hexPath(centers) {
        return path(engine.canvas, target => {
          for (const [x, y] of centers) {
            const half = gap / 2;
            target.moveTo(x, y - radius);
            target.lineTo(x + half, y - radius / 2);
            target.lineTo(x + half, y + radius / 2);
            target.lineTo(x, y + radius);
            target.lineTo(x - half, y + radius / 2);
            target.lineTo(x - half, y - radius / 2);
            target.closePath();
          }
        });
      }
      ctx.lineWidth = .65 / engine.view.scale;
      ctx.strokeStyle = '#27392bb0';
      bins.forEach((centers, i) => {
        if (!centers.length) return;
        const outline = hexPath(centers);
        ctx.fillStyle = colors[i][0];
        ctx.globalAlpha = .74;
        shape(ctx, outline, 'fill');
        ctx.globalAlpha = 1;
        shape(ctx, outline, 'stroke');
      });
      if (c.state.cell?.model.level === level) {
        const [q, r] = c.state.cell.entry;
        const outline = hexPath([[ox + gap * (q + r / 2), oy + stride * r]]);
        ctx.fillStyle = '#fff0ba35';
        ctx.strokeStyle = '#fff0ba';
        ctx.lineWidth = 1.8 / engine.view.scale;
        shape(ctx, outline, 'fill');
        shape(ctx, outline, 'stroke');
      }
    },
    hit: (_, world, c) => hexAt(world, c),
    detail(cell, c) {
      c.state.cell = cell;
      const { entry, model } = cell;
      const [q,r,elevation,dem,forest,crops,built,water,cover,,clip] = entry;
      const sample = model.values?.rows.get(r)?.get(q);
      const entries = [['格点编号', q + '，' + r], ['平均海拔', number(elevation,'米')],
        ['高程栅格样本',number(dem,'个')], ['地表覆盖样本',number(cover,'个')], ['绘图范围内占格面积',number(clip,'%')],
        ...[['林地',forest],['耕地',crops],['城市用地',built],['水面',water],
          ['其他地表',cover ? 100 - forest - crops - built - water : null]].map(([name,value]) => [name,number(value,'%')])];
      if (c.state.metric === 'population') entries.push(['估算人口',number(sample?.[2],'人')],
        ['样本面积人口密度',number(sample?.[4] > 0 ? sample[2] / sample[4] : null,'人/平方公里')],
        ['有效像元',number(sample?.[3],'个')], ['有效像元面积',number(sample?.[4],'平方公里')]);
      if (c.state.metric === 'crop') {
        const name = model.source?.crops[model.cropIndex]?.name ?? '作物';
        for (const [key,[measure,unit]] of Object.entries(measures))
          entries.push([c.state.year + ' 年 ' + name + measure,number(cropValue(sample?.[3],model.cropIndex,key),unit)]);
        entries.push(['该作物有效源像元',number(sample?.[4]?.[model.cropIndex],'个')]);
      }
      return detail('约 ' + model.level.spacingKm + ' 公里六角格',entries,
        '地表比例按格内有效遥感像元面积估算。约 ' + model.level.spacingKm + ' 公里指投影上的格点间距。');
    }
  };
}

function createMining(engine) {
  const features = memoize(data => data.features.slice().sort((a,b) => b.area - a.area));
  const rings = memoize(item => parseSvgPath(item.path));
  const paths = memoize(item => buildCanvasPath(engine.canvas, rings(item)));
  let pixels = [];
  return {
    title: '矿业用地', group: '地形与资源', dim: true, assets: () => ['mining-footprints'],
    legend: () => legend('矿业用地','2019 年影像标绘',[['#ebae70','已标绘矿业用地']]),
    panel(c) {
      const data = c.asset('mining-footprints');
      return { note: data ? '已收录 ' + number(data.features.length,'处') + '矿业用地。点选地图查看面积。' : '' };
    },
    drawOverBorders(ctx,c) {
      pixels = [];
      const data = c.asset('mining-footprints');
      if (!data) return;
      const bounds = worldBounds(engine);
      const { scale, min } = engine.view;
      const clusters = new Set();
      for (const item of features(data)) {
        if (!intersects(item.bounds,bounds)) continue;
        const [l,t,r,b] = item.bounds;
        const outlined = scale / min >= 3.4 && Math.max(r-l,b-t) * scale >= 3;
        ctx.globalAlpha = .73;
        if (outlined) {
          ctx.lineWidth = .9 / scale;
          ctx.fillStyle = '#e5a168';
          ctx.strokeStyle = '#452c21';
          shape(ctx,paths(item),'fill','evenodd');
          shape(ctx,paths(item),'stroke');
        } else {
          const screen = engine.screenAt(item.x,item.y);
          const cell = Math.floor(screen.x / 8) + ',' + Math.floor(screen.y / 8);
          if (clusters.has(cell)) continue;
          clusters.add(cell);
          dot(ctx,item.x,item.y,Math.min(3.6,1.8 + Math.sqrt(item.area)*.17)/scale,'#e5a168','#452c21',.9/scale);
        }
        pixels.push({ item, outlined });
      }
    },
    hit(_, point) {
      let match, nearest = (7 / engine.view.scale) ** 2;
      for (const { item, outlined } of pixels) {
        const { x, y } = point;
        if (outlined && intersects(item.bounds,[x,y,x,y]) && pointInRings(x,y,rings(item))) return item;
        const distance = (x-item.x)**2 + (y-item.y)**2;
        if (distance < nearest) { match = item; nearest = distance; }
      }
      return match;
    },
    detail(item) {
      return detail('矿业用地', [['影像期','2019 年'],['记录编号',item.id],['地图边界内用地面积',
        item.area > 0 && item.area < .01 ? '小于 0.01 平方公里' : number(item.area,'平方公里')]],
      '用地边界来自卫星影像标绘，可能包含采场、堆场、水池和加工设施。未标绘地点的矿业活动情况未知。');
    }
  };
}

module.exports = { createHex, createMining, cropRegionProfile, cropValue, cropMeasures:measures };
