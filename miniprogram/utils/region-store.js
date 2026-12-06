'use strict';

const competitionRanks = require('./indicator-order');

const dataLoader = require('./data-loader');
const { createIndicatorRegistry, levelLabels } = require('./indicator-registry');
const { formatCount, formatDetail, indicatorValue } = require('./format');

const levels = Object.keys(levelLabels);
const blockBatchSize = 4;
const featuredRegions = [110108, 310115, 440305, 510100, 330100, 540100];
const municipalities = new Set([110000, 120000, 310000, 500000]);
const employmentGroups = { agricultureJobs: [0], manufacturing: [2], knowledgeJobs: [8, 12, 15] };
const industryShortNames = [
  '农林牧渔','采矿','制造业','电力、燃气和水','建筑','批发和零售','交通运输和邮政','住宿和餐饮',
  '信息技术服务','金融','房地产','租赁和商务服务','科研和技术服务','水利、环境和公共设施',
  '居民服务和修理','教育','卫生和社会工作','文化、体育和娱乐','公共管理和社会保障','国际组织'
];

function employmentShare(counts, total, indices) {
  if (!(total > 0) || !counts || counts.reduce((sum, count) => sum + (count ?? 0), 0) !== total) return null;
  return 100 * indices.reduce((sum, index) => sum + (counts[index] ?? 0), 0) / total;
}

function setEmploymentMetrics(region) {
  const profile = region.profile;
  if (!profile?.industry) return;
  // The loader can share the original metrics across stores.
  const metrics = { ...region.metrics };
  for (const [key, indices] of Object.entries(employmentGroups)) {
    const value = employmentShare(profile.industry, profile.industrySample, indices);
    if (value !== null) metrics[key] = value;
  }
  region.metrics = metrics;
}

function historicalPopulationGrowth(region) {
  const [before, after] = region.profile?.populationHistory ?? [];
  return Number.isFinite(before) && before > 0 && Number.isFinite(after) && after > 0 ? after / before - 1 : null;
}

function profileIndustryRows(profile, census) {
  if (!profile?.industry || !profile.industrySample || !census?.sample) return [];
  const { industries, nationalIndustry, sample } = census;
  return profile.industry.map((count, index) => {
    const baseline = nationalIndustry[index] / sample;
    const share = count == null ? null : count / profile.industrySample;
    return {
      index, name: industries[index], short: industryShortNames[index], count, baseline, share,
      quotient: share == null || !baseline ? null : share / baseline
    };
  }).sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
}

function profileSignature(region, industry) {
  if (!region.profile?.industrySample) return null;
  return industry.filter(row => row.count >= 100 && row.share >= 0.03 && row.quotient >= 1.2)
    .reduce((best, row) => !best || row.quotient > best.quotient ? row : best, null);
}

function locationView(region) {
  return { id: region.id, name: region.name, short: region.short, level: region.level };
}

function industryView(region, census) {
  const rows = profileIndustryRows(region.profile, census);
  if (!rows.length) return null;
  const feature = profileSignature(region, rows);
  const visible = rows.filter(row => row.share != null).slice(0, 6);
  const max = Math.max(0.001, ...visible.map(row => Math.max(row.share, row.baseline)));
  const percent = share => share == null ? '暂无数据' : (share * 100).toFixed(1) + '%';
  const viewRow = row => ({
    index: row.index, name: row.name, short: row.short,
    share: percent(row.share), baseline: percent(row.baseline),
    bar: row.share / max * 100, benchmark: row.baseline / max * 100
  });
  return {
    title: '行业结构',
    caption: '2020 年七普长表 · 有行业记录 ' + formatCount(region.profile.industrySample) + ' 人',
    signature: feature ? { name: feature.short, text: '样本占比为全国的 ' + formatDetail(feature.quotient) + ' 倍' } : null,
    rows: visible.map(viewRow),
    allRows: rows.map(row => ({ index: row.index, name: row.short, share: percent(row.share), baseline: percent(row.baseline) })),
    note: '本地占比以本地有行业记录的样本为分母，保留来源空值。特色行业至少有 100 个样本，本地占比至少为 3%，且达到全国占比的 1.2 倍。'
  };
}

const study=require('./study');
class RegionStore {
  constructor(loader = dataLoader) {
    this.loader = loader;
  }

  initialize(atlas, regionsIndex, bundles) {
    this.atlas = atlas;
    this.registry = createIndicatorRegistry(bundles, regionsIndex.economySources);
    this.coverage = regionsIndex.coverage;
    this.censusProfile = regionsIndex.censusProfile;
    this.all = regionsIndex.regions.map(region => ({ ...region, metrics: region.metrics || {} }));
    this.byId = new Map(this.all.map(region => [String(region.id), region]));
    this.byLevel = new Map(levels.map(level => [level, []]));
    this.children = new Map();
    this.cityMarkers = new Map();
    const blocks = this.blocks = {
      records: new Map(), loaded: new Set(), request: null, batch: Promise.resolve()
    };
    for (const region of this.all) {
      setEmploymentMetrics(region);
      this.byLevel.get(region.level).push(region);
      if (region.block) {
        if (!blocks.records.has(region.block)) blocks.records.set(region.block, []);
        blocks.records.get(region.block).push(region);
      }
      if (region.parent != null) {
        if (!this.children.has(region.parent)) this.children.set(region.parent, []);
        this.children.get(region.parent).push(region);
      }
    }
    for (const city of atlas.cities) {
      const province = this.getRegion(city.region);
      const branch = this.children.get(city.region) || [];
      const names = [city.name, ...['市','县','区'].map(suffix => city.name + suffix)];
      const corresponding = branch.find(region => names.includes(region.name)) ??
        this.byLevel.get('county').find(region => names.includes(region.name) && this.namedAncestors(region)[0] === province);
      this.cityMarkers.set(city.name, corresponding ?? province);
    }
    this.level = 'province';
    this.parent = null;
    this.selected = atlas.cities.length ? { type: 'city', index: 0 } : null;
    this.rankingLayer = 'population';
    this.refreshScope();
    return this;
  }

  getRegion(id) {
    return this.byId.get(String(id));
  }

  similarIndustryCities(region, includeMunicipality = false, limit = 3) {
    if (region.level !== 'city' && !(includeMunicipality && municipalities.has(region.id))) return [];
    const { industry, industrySample } = region.profile ?? {};
    if (!industry || !industrySample) return [];
    const values = industry.map(count => Math.sqrt((count ?? 0) / industrySample));
    return this.byLevel.get('city')
      .filter(other => other !== region && other.profile?.industry && other.profile.industrySample)
      .map(other => {
        const profile = other.profile;
        const distance = values.reduce((sum, value, index) =>
          sum + (value - Math.sqrt((profile.industry[index] ?? 0) / profile.industrySample)) ** 2, 0);
        return { other, distance };
      }).sort((a, b) => a.distance - b.distance || a.other.id - b.other.id).slice(0, limit).map(item => item.other);
  }

  namedAncestors(region) {
    const ancestors = [];
    for (let item = this.getRegion(region?.parent); item; item = this.getRegion(item.parent)) {
      ancestors.unshift(item);
    }
    return ancestors;
  }

  regionHint(region) {
    const parent = this.getRegion(region.parent);
    return parent ? parent.name + ' · ' + levelLabels[region.level] : levelLabels[region.level];
  }

  refreshScope() {
    const pool = this.byLevel.get(this.level);
    const parent = this.parent;
    this.visible = parent ? pool.filter(region => region.parent === parent.id
      || this.getRegion(region.parent)?.parent === parent.id) : pool;
    this.scope = [...new Set([parent?.block, ...this.visible.map(region => region.block)].filter(Boolean))];
    this.page = 0;
  }

  selectedRegion(selected = this.selected) {
    if (selected == null) return null;
    if (selected.type === 'city') {
      const city = this.atlas.cities[selected.index];
      return city ? this.cityMarkers.get(city.name) || null : null;
    }
    return this.getRegion(selected.index ?? selected.id ?? selected) || null;
  }

  changeLevel(level) {
    if (!levels.includes(level)) return false;
    this.level = level;
    while (this.parent && levels.indexOf(this.parent.level) >= levels.indexOf(level)) {
      this.parent = this.getRegion(this.parent.parent) || null;
    }
    this.refreshScope();
    return true;
  }

  drillRegion(regionId) {
    const region = this.getRegion(regionId);
    const children = region && this.children.get(region.id);
    if (!children?.length) return false;
    this.level = children.some(child => child.level === 'city') ? 'city' : 'county';
    this.parent = region;
    this.selected = { type: 'region', index: region.id };
    this.refreshScope();
    return true;
  }

  selectRegion(regionId, locate = false) {
    const region = this.getRegion(regionId);
    if (!region) return null;
    if (locate) {
      this.level = region.level;
      this.parent = this.getRegion(region.parent) || null;
      this.refreshScope();
    }
    this.selected = { type: 'region', index: region.id };
    return region;
  }

  selectCity(cityIndex) {
    const index = Number(cityIndex);
    if (!this.atlas.cities[index]) return null;
    this.selected = { type: 'city', index };
    return this.selectedRegion();
  }

  resetNational() {
    this.level = 'province';
    this.parent = null;
    this.refreshScope();
  }

  regionScopeReady() {
    return this.scope.every(block => this.blocks.loaded.has(block));
  }

  async loadBlock(block, state) {
    const rows = await this.loader.loadAsset('region-data/' + block);
    if (this.blocks !== state) return;
    const expected = state.records.get(block);
    if (!Array.isArray(rows) || rows.length !== expected.length ||
        new Set(rows.map(row => String(row.id))).size !== rows.length ||
        rows.some(row => this.getRegion(row.id)?.block !== block)) {
      throw new Error('区划数据与索引不匹配');
    }
    for (const row of rows) {
      const region = this.getRegion(row.id);
      const descriptors = Object.getOwnPropertyDescriptors(row);
      // Preserve the lazy SVG getter and let the renderer use rings directly.
      Object.defineProperties(region, descriptors);
      setEmploymentMetrics(region);
    }
    state.loaded.add(block);
  }

  async loadRegionBlocks(blocks, current = () => true) {
    const state = this.blocks;
    for (;;) {
      const previous = state.batch;
      await previous;
      if (this.blocks !== state || !current()) return;
      if (state.batch !== previous) continue;
      const remaining = blocks.filter(block => !state.loaded.has(block));
      if (!remaining.length) return;
      state.batch = Promise.allSettled(remaining.slice(0, blockBatchSize).map(block => this.loadBlock(block, state)));
      const failed = (await state.batch).find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
  }

  syncRegionView(selected = this.selected, panelMode = 'details', onChange) {
    const state = this.blocks;
    const chosen = selected?.type === 'region' || panelMode === 'details' ? this.selectedRegion(selected)?.block : null;
    const desired = [...new Set([...this.scope, chosen].filter(Boolean))].sort();
    const key = desired.join(',');
    const previous = state.request;
    if (previous?.key === key) {
      if (onChange && !previous.listeners.has(onChange)) {
        previous.listeners.add(onChange);
        onChange(previous.status);
      }
      return previous.promise;
    }
    const loading = desired.some(block => !state.loaded.has(block));
    const request = {
      key, status: { loading, error: null }, listeners: new Set(onChange ? [onChange] : []),
      selected, panelMode
    };
    state.request = request;
    const current = () => this.blocks === state && state.request === request;
    const notify = () => {
      for (const listener of request.listeners) listener(request.status);
    };
    request.promise = Promise.resolve().then(async () => {
      if (!loading) return request.status;
      try {
        await this.loadRegionBlocks(desired,current);
        request.status = { loading: false, error: null };
      } catch (error) {
        request.status = { loading: false, error };
      }
      if (current()) notify();
      return request.status;
    });
    notify();
    return request.promise;
  }

  retry() {
    const request = this.blocks.request;
    if (!request?.status.error) return request?.promise ?? Promise.resolve({ loading: false, error: null });
    this.blocks.request = null;
    const pending = this.syncRegionView(request.selected, request.panelMode);
    const current = this.blocks.request;
    current.listeners = request.listeners;
    for (const listener of current.listeners) listener(current.status);
    return pending;
  }

  searchRegions(query = '') {
    const normalize = value => String(value).toLowerCase().replace(/\s+/g, '');
    const needle = normalize(query);
    const result = region => ({ ...locationView(region), hint: this.regionHint(region) });
    if (!needle) return featuredRegions.map(id => this.getRegion(id)).filter(Boolean).map(result);
    const matches = [];
    for (const region of this.all) {
      const ancestors = this.namedAncestors(region);
      const stripped = region.name.replace(/[市县区旗]$/, '');
      const names = [region.name, region.short, region.id, stripped];
      if (ancestors.length) {
        for (const field of ['short', 'name']) {
          const parent = ancestors.map(item => item[field]).join('');
          names.push(parent + region.name, parent + stripped);
        }
      }
      let score = Infinity;
      for (const name of names.map(normalize)) {
        if (name === needle) { score = 0; break; }
        if (name.startsWith(needle)) score = Math.min(score, 1);
        else if (name.includes(needle)) score = Math.min(score, 2);
      }
      if (Number.isFinite(score)) matches.push({ ...result(region), score });
    }
    return matches.sort((a, b) => a.score - b.score).slice(0, 12);
  }

  getRankingPage(indicatorKey = this.rankingLayer, page = this.page, pageSize = 20, { legendBand, legendRange } = {}) {
    const { indicatorSpecs, indicatorYear, matchesLegend } = this.registry;
    const spec = indicatorSpecs[indicatorKey];
    if (!spec) return null;
    const property = spec.property;
    const candidates = this.visible;
    const valid = candidates.filter(region => Number.isFinite(region.metrics[property]));
    const f=study.catalog(this.registry.indicatorSpecs,this.level).byKey[indicatorKey],basis=study.coverage(f,candidates),fixed=this.commonFamily===f;
    const sorted = (fixed?basis.common:valid).filter(region => matchesLegend(region, spec, this.level, legendBand, legendRange))
      .sort((a, b) => b.metrics[property] - a.metrics[property]);
    const size = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 20;
    const pages = Math.max(1, Math.ceil(sorted.length / size));
    const current = Math.max(0, Math.min(pages - 1, Math.floor(page) || 0));
    const offset = current * size;
    const maximum = Math.max(0, sorted[0]?.metrics[property] ?? 0);
    const minimum = Math.min(0, sorted[sorted.length - 1]?.metrics[property] ?? 0);
    const span = maximum - minimum || 1;
    const ranks = competitionRanks(sorted, property);
    const rows = sorted.slice(offset, offset + size).map(region => {
      const value = region.metrics[property];
      return { ...locationView(region), rank: ranks.get(value), value, formatted: indicatorValue(value, spec, true),
        bar: (value - minimum) / span * 78 };
    });
    return {
      fixed,commonCount:basis.common.length,bestKey:basis.best.key,bestYear:basis.best.year,ranked:sorted.length,yearIndex:basis.years.findIndex(m=>m.key===indicatorKey),yearKeys:basis.years.map(m=>m.key),yearChoices:basis.years.map(m=>m.year+" · "+m.count+" / "+candidates.length),
      key: indicatorKey, title: spec.name, year: indicatorYear(spec, this.level), level: levelLabels[this.level],
      scope: this.parent?.name || '全国', covered: valid.length, total: candidates.length,
      page: current, pages, pageSize: size, rows
    };
  }

  getProfileView(selected = this.selected, activeLayer = 'terrain', registry = this.registry) {
    const region = this.selectedRegion(selected);
    if (!region) return null;
    const { indicatorSpecs, indicatorGroups, indicatorYear } = registry;
    const marker = selected?.type === 'city' ? this.atlas.cities[selected.index] : null;
    const ancestors = this.namedAncestors(region);
    const children = this.children.get(region.id) || [];
    const taiwan = (region.id === 710000 || region.parent === 710000) && indicatorSpecs.taiwanRegisteredPopulation2025;
    const population = taiwan ? 'taiwanRegisteredPopulation2025' : 'population';
    const preferred = taiwan ? (region.level === 'province' ? 'taiwanRegisteredDensity2025' : 'taiwanResidentPopulation2026') :
      (region.metrics.gdp == null && region.level === 'county' ? 'density' : 'economy');
    const featured = activeLayer !== 'population' && activeLayer !== population && indicatorSpecs[activeLayer] ? activeLayer : preferred;
    const details = [];
    if (ancestors.length) details.push({ label: '所属地区', value: ancestors.map(item => item.name).join(' · ') });
    if (marker) details.push({ label: '城市坐标', value: '北纬 ' + marker.lat.toFixed(2) + '°，东经 ' + marker.lon.toFixed(2) + '°' });
    if (typeof region.id === 'number') details.push({ label: '区划代码', value: String(region.id) });
    const metric = (key, spec, short) => ({
      key, name: spec.name, year: indicatorYear(spec, region.level),
      value: indicatorValue(region.metrics[spec.property], spec, short)
    });
    const groups = new Map();
    for (const [key, spec] of Object.entries(indicatorSpecs)) {
      const group = indicatorGroups[spec.group];
      const showMissing = group.showMissingInProfile && (group.levels ?? [group.level]).includes(region.level);
      if (key === 'population' || key === population || key === featured ||
          (region.metrics[spec.property] == null && key !== 'economy' && activeLayer !== key && !showMissing)) continue;
      if (!groups.has(spec.group)) groups.set(spec.group, []);
      groups.get(spec.group).push(metric(key, spec, false));
    }
    const title = marker?.name ?? region.name;
    return {
      id: region.id, regionLevel: region.level, title, level: marker?.kind ?? levelLabels[region.level],
      note: marker?.note || '', tags: marker?.tags || [], ancestors: ancestors.map(locationView),
      specialties: region.specialties ?? [],
      drill: children.length > 0 && region !== this.parent, childCount: children.length,
      children: region === this.parent ? children.map(locationView) : [],
      statsTitle: (marker && marker.name + '市' !== region.name ? region.name + ' · ' : '') + levelLabels[region.level] + '数据',
      highlights: [population, featured].map(key => metric(key, indicatorSpecs[key], true)),
      details, industry: industryView(region, this.censusProfile),
      groups: Object.entries(indicatorGroups).filter(([key]) => groups.has(key))
        .map(([key, group]) => ({ key, title: group.name, rows: groups.get(key) }))
    };
  }
}

function createRegionStore(loader) {
  return new RegionStore(loader);
}

module.exports = Object.assign(createRegionStore(), {
  createRegionStore, profileIndustryRows, profileSignature,
  municipalities, employmentGroups, employmentShare, historicalPopulationGrowth
});
