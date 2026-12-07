'use strict';

const loader = require('../data-loader');
const { assets } = require('../data-manifest');
const { createHex,createMining,cropRegionProfile } = require('./hex-resources');
const { createCivil } = require('./civil');
const { createRail,createAirRoutes,createFreightRoads } = require('./transport-flows');
const { createUrban,createIndustry,urbanModes } = require('./urban-industry');
const { createHazard,createImpact,createClimate,createWater } = require('./environment-hazards');
const { createFacilities,createResearch,createRegionalStatistics,energyFields } = require('./services-energy-knowledge');
const { createExplorer } = require('./explorer-dashboard');
const { createCityView } = require('./city-view');
const { createStrategyMap } = require('../strategy-map');

const groupColors = { '地形与资源':'#c9bd8d','交通与流动':'#8dc6c2','城市与产业':'#e5ba82',
  '自然环境与灾害':'#9bbbc8','电力与能源':'#dfbd85','科教与文化':'#c4b9d8' };
const pointFamilyNames = { transport:'交通运输代表点',commuting:'城市通勤','freight-city':'公路货运城市汇总',
  'air-monitoring':'空气质量实测' };
const aliases = {
  hexPopulation:['hex',{metric:'population'}],hexCrop:['hex',{metric:'crop',year:'2020'}],
  hexCrop2010:['hex',{metric:'crop',year:'2010'}],disasterLoss:['impactDirectLoss',{}],
  publicServices:['hospitalBedUsePct',{}]
};
const aliasNames = { hexPopulation:'六角格 · 人口密度',hexCrop:'六角格 · 2020 年作物',
  hexCrop2010:'六角格 · 2010 年作物' };
const has = (object,key) => Object.prototype.hasOwnProperty.call(object,key);

function createThematicController(engine, options = {}) {
  const {store,registry} = engine;
  const load = options.loadAsset ?? loader.loadAsset;
  const notify = options.onChange ?? (() => {});
  const loaded = new Map(), pending = new Map(), errors = new Map();
  const cityBlocks = Object.keys(assets).filter(key => key.startsWith('region-data/city-')).map(key=>key.split('/')[1]);
  const entries = {
    hex:createHex(engine),mining:createMining(engine),
    railLink:createRail(engine),airRoutes:createAirRoutes(engine),freightRoads:createFreightRoads(engine),
    ...Object.fromEntries(Object.keys(urbanModes).map(key => [key,createUrban(engine,key)])),cityIndustry:createIndustry(engine),
    quake:createHazard(engine,'quake'),cyclone:createHazard(engine,'cyclone'),disasterCases:createImpact(engine,'disasterCases'),
    disasterArchive:createImpact(engine,'disasterArchive'),climate:createClimate(engine),surfaceWater:createWater(engine),
    powerPlants:createFacilities(engine,true),knowledgeSites:createFacilities(engine,false),universityResearch:createResearch(engine)
  };
  for (const [key,spec] of Object.entries(registry.indicatorSpecs)) {
    if (spec.group === 'impact') entries[key] = createImpact(engine,key);
    if (energyFields[key] || ['science','culture'].includes(spec.group) || registry.isPublicServiceLayer(key))
      entries[key] = createRegionalStatistics(engine,key);
  }
  const topicState = new Map();
  for (const entry of Object.values(entries)) {
    if (!entry.topic) entry.state = { page:0,...entry.defaults };
    else {
      if (!topicState.has(entry.topic)) topicState.set(entry.topic,{ page:0,...entry.defaults });
      entry.state = topicState.get(entry.topic);
    }
  }
  const entry = () => has(entries,engine.layer) ? entries[engine.layer] : null;
  const asset = key => loaded.get(key);
  const context = (item = entry()) => ({ state:item?.state,asset });
  const needed = () => entry()?.assets(entry().state) ?? [];
  let objectsOpen = false;
  let disposed = false;

  function strategyAssets() {
    const {scale,min}=engine.view;
    return [
      ...(engine.layer==='terrain' ? ['hex-terrain','city-industry-blocks',...(scale/min>=1.3?['civil']:[])] : []),
      ...cityView.needed()
    ];
  }
  function protectedKeys() {
    return new Set([...needed(),...strategyAssets(),...(explorer.state.active ? explorer.needed() : []),
      'civil','city-industry-blocks','hex-terrain']);
  }
  function trim() {
    const keep = protectedKeys();
    for (const key of loaded.keys()) {
      if (loaded.size <= 12) break;
      if (!keep.has(key)) loaded.delete(key);
    }
  }

  async function loadSource(key) {
    if (key !== 'city-industry-blocks') return load(key);
    await store.loadRegionBlocks(cityBlocks,()=>!disposed);
    return cityBlocks.map(block=>store.blocks.records.get(block)??[]);
  }

  function ensure(keys,retry = false) {
    const requests = keys.map(key => {
      if (loaded.has(key)) {
        const data = loaded.get(key);
        loaded.delete(key);
        loaded.set(key,data);
        return Promise.resolve(data);
      }
      if (pending.has(key)) return pending.get(key);
      if (errors.has(key) && !retry) return Promise.resolve(null);
      errors.delete(key);
      const job = Promise.resolve().then(() => loadSource(key)).then(data => {
        if (disposed) return data;
        if (key==='hex-terrain') engine.setHexTerrainData(data);
        if (key==='city-industry-blocks') strategyMap.setCityIndustryData(data);
        loaded.set(key,data);
        return data;
      }).catch(error => {
        if (!disposed) errors.set(key,error);
        return null;
      }).finally(() => {
        pending.delete(key);
        trim();
        if (!disposed && (needed().includes(key) || strategyAssets().includes(key) || key === 'city-industry-blocks' || key === 'civil' && objectsOpen ||
            explorer.state.active && explorer.needed().includes(key))) notify();
      });
      pending.set(key,job);
      return job;
    });
    return Promise.all(requests);
  }

  function status(keys) {
    return { loading:keys.some(key => pending.has(key)),error:keys.some(key => errors.has(key)) };
  }
  const strategyMap = createStrategyMap(engine);
  engine.setStrategyMap(strategyMap);
  const civil = createCivil(engine,ensure,asset);
  const explorer = createExplorer(engine,asset,() => entries.hex.state,entries.railLink.nodes);
  function locateFacility(id,sheetOpen=false) {
    const view=civil.locate(id,sheetOpen);
    if (view) options.onDetail?.(view);
    return view;
  }
  const cityView = createCityView(engine,strategyMap,{asset,ensure,status,locateFacility:id=>locateFacility(id,true)});
  function prepareFrame() {
    const keys=strategyAssets().filter(key=>!loaded.has(key) && !pending.has(key) && !errors.has(key));
    if (keys.length) ensure(keys);
    if (cityView.state.active) strategyMap.cityView.settlements=cityView.settlements();
  }

  function feature(item,raw,locate = false) {
    if (!raw || !item?.detail) return null;
    const view = item.detail(raw,context(item),locate);
    if (view) {
      options.onDetail?.(view);
      notify();
    }
    return view;
  }

  function draw(slot,ctx) {
    const item = entry();
    item?.[slot]?.(ctx,context(item));
  }
  function isolate(ctx,callback) {
    ctx.save();
    try { callback(); }
    finally { ctx.restore(); }
  }

  const unregister = engine.registerOverlay({
    prepareFrame,
    strategyOptions:() => ({airHubs:civil.airHubs()}),
    dimBackdrop:() => Boolean(entry()?.dim),
    hideCities:() => civil.hiddenAll || Boolean(entry()?.hideCities),
    handlesPoints:() => Boolean(entry()?.handlesPoints),
    blocksBaseHits:() => ['freightRoads','surfaceWater'].includes(engine.layer),
    getPanExtent:() => entry()?.getPanExtent?.(context()),
    drawUnderWater:ctx => draw('drawUnderWater',ctx),
    drawUnderBorders:ctx => civil.drawUnderBorders(ctx),
    drawOverBorders(ctx) {
      if (engine.layer === 'freightRoads') isolate(ctx,() => draw('drawOverBorders',ctx));
      isolate(ctx,() => explorer.drawOverBorders(ctx));
      if (engine.layer !== 'freightRoads') draw('drawOverBorders',ctx);
      if (engine.strategyOptions?.panel==='details' && engine.strategyOptions.sheet!=='collapsed' &&
          !cityView.state.active && store.selectedRegion()?.id===cityView.archive.regionId)
        strategyMap.drawCitySettlement(ctx,cityView.archive.settlement);
    },
    drawUnclipped:ctx => draw('drawUnclipped',ctx),
    drawScreen(ctx) {
      isolate(ctx,() => civil.drawScreen(ctx));
      draw('drawScreen',ctx);
      if (explorer.dashboardActive()) explorer.council.drawAdvisorObjectHighlight(ctx);
    },
    hitTest(point,world) {
      const item = entry();
      const tapCivil = () => {
        const raw = civil.hit(point);
        return raw ? { kind:'civil',raw } : null;
      };
      if (engine.layer === 'hex') {
        const object = tapCivil();
        if (object) return object;
      }
      const raw = item?.hit?.(point,world,context(item));
      if (raw) return { kind:engine.layer,raw };
      return engine.layer === 'hex' || ['freightRoads','surfaceWater'].includes(engine.layer) ? null : tapCivil();
    },
    onSelect(hit) {
      if (hit.kind !== 'civil') return feature(entries[hit.kind],hit.raw);
      const view = civil.detail(hit.raw);
      options.onDetail?.(view);
      return view;
    }
  });

  function activate(key) {
    if (!api.hasLayer(key)) return Promise.resolve([]);
    const [target,patch] = has(aliases,key) ? aliases[key] : [key,{}];
    if (has(entries,target)) Object.assign(entries[target].state,patch);
    if (engine.layer !== target) {
      engine.legendBand = null;
      engine.legendRange = null;
    }
    engine.layer = target;
    const result = ensure([...new Set([...needed(),...strategyAssets()])],true);
    notify();
    return result;
  }

  function getThemePickerSections(ranking = false) {
    const groups = registry.getThemeGroups(store.level);
    if (ranking) return groups;
    const added = new Set(groups.flatMap(group => group.indicators.map(item => item.id)));
    const custom = new Map();
    function append(group,id,name,year = '') {
      if (added.has(id)) return;
      if (!custom.has(group)) custom.set(group,{ key:'topic-'+group,name:group,color:groupColors[group] ?? '#9abcbf',indicators:[] });
      custom.get(group).indicators.push({ id,name,year });
      added.add(id);
    }
    for (const [id,item] of Object.entries(entries)) {
      if (item.group) append(item.group,id,item.title);
      else if (!added.has(id)) {
        const topic = item.topic;
        if (topic?.scope === 710000 && topic.defaultKey !== id) continue;
        const label = pointFamilyNames[topic?.assetFamily ?? topic?.family] ?? '公共服务';
        const spec = registry.indicatorSpecs[id];
        append(label,id,spec.name,registry.indicatorYear(spec,store.level) ?? topic?.period ?? '');
      }
    }
    for (const [id,name] of Object.entries(aliasNames)) append('地形与资源',id,name);
    return [...custom.values(),...groups];
  }

  function handleAction(action,payload = {}) {
    const { id,value,step } = payload;
    const item = entry(), c = context(item);
    let result;
    if (action === 'control' && item) {
      if (id === 'layer') return options.onLayer ? options.onLayer(String(value)) : activate(String(value));
      if (item.change) item.change(id,String(value),c.state);
      else if (has(c.state,id) && id !== 'page') c.state[id] = String(value);
      c.state.page = 0;
      const job = ensure(needed());
      notify();
      return job;
    }
    if (action === 'row' && item) return feature(item,item.find?.(id,c),true);
    if (action === 'page' && item) item.state.page = (api.getPanelView().page || 0)+(Number(step) || 0);
    if (action === 'retry') {
      const job = ensure(needed(),true);
      notify();
      return job;
    }
    if (action === 'objectsOpen') {
      objectsOpen = true;
      result = ensure(['civil'],true);
    }
    if (action === 'objectsClose') {
      objectsOpen = false;
      civil.clearSelection();
    }
    if (action === 'toggleHideAll') civil.toggleHideAll();
    if (action === 'objectToggle') {
      civil.toggle(id);
      if (id !== 'cities' && civil.active.size) result = ensure(['civil']);
    }
    if (action === 'objectInput') Object.assign(civil.state,{ query:String(value),page:0 });
    if (action === 'objectPage') civil.state.page = civil.view().page+(Number(step) || 0);
    if (action === 'objectRow') {
      result = locateFacility(id);
    }
    if (action === 'explorerOpen') {
      explorer.state.active = Boolean(value);
      if (value) result = ensure(explorer.needed());
      else { explorer.council.clear(); return; }
    }
    if (action === 'explorerControl') {
      if (id === 'clear' || id === 'clearChip' && value === 'legend') {
        engine.legendBand = null;
        engine.legendRange = null;
        options.onExplorerLegendClear?.();
      }
      explorer.change(id,value);
      result = ensure(explorer.needed());
    }
    if (action === 'explorerRetry') result = ensure(explorer.needed(),true);
    if (action === 'explorerPage') explorer.change('page',(explorer.view().page || 0)+(Number(step) || 0));
    if (action === 'explorerRow') result = explorer.choose(id,Boolean(payload.locate));
    if (action === 'scatterTap') result = explorer.selectScatter(payload);
    if (action === 'advisorControl') explorer.council.change(id,value);
    if (action === 'advisorRegion') {
      const region=store.getRegion(id);
      if (!region) return;
      explorer.council.region(region.id);
      if (payload.locate) engine.fitRegion(region,.7,true,true);
      if (region.level==='city' && !store.visible.includes(region) &&
          ['facilities','resources','culture'].includes(explorer.state.topic)) result=ensure(['city-industry-blocks']);
    }
    if (action === 'advisorObject') {
      result=locateFacility(id,true);
      if (result) explorer.council.object(id);
    }
    notify();
    return result;
  }

  const api = {
    activate,asset,ensure,status,handleAction,getThemePickerSections,cityView,strategyMap,
    explorerSample:()=>explorer.sample(),searchObjects:q=>civil.searchObjects(q),
    getExplorerState:()=>explorer.state,
    hasLayer:key => has(entries,key) || has(aliases,key) || has(registry.indicatorSpecs,key) || ['terrain','waters'].includes(key),
    getActiveTab:() => entry() ? { key:'thematic',title:entry().title } : null,
    getShareLayer() {
      if (engine.layer !== 'hex') return engine.layer;
      const {metric,year} = entries.hex.state;
      return metric === 'population' ? 'hexPopulation' : metric === 'crop' ? year === '2010' ?
        'hexCrop2010' : 'hexCrop' : 'hex';
    },
    getScopeHint:() => entry()?.topic ?? null,
    getLegendRows:rows => entry()?.legendRows?.(context()) ?? rows,
    getLegend(rows) {
      const item = entry(), c=context(item);
      const base=item?.legend?.(c) ?? registry.getLegend(engine.layer,store.level,rows??item?.legendRows?.(c));
      if (!item) return base;
      const { loading,error } = status(needed());
      return loading || error ? { ...base,description:error ? '专题资料暂不可用' : '正在载入 '+item.title+'…' } : base;
    },
    getPanelView() {
      const item = entry();
      if (!item) return null;
      return { title:item.title,controls:[],rows:[],...status(needed()),...item.panel?.(context(item)) };
    },
    getObjectsView:() => ({ title:'地图对象',...civil.view(),...status(['civil']) }),
    getExplorerView:() => ({ ...explorer.view(),...status(explorer.needed()) }),
    getExplorerMetric:id => explorer.state[id] ?? explorer.state.filters[Number(id.replace('filterMetric',''))]?.metric ?? '',
    getCropProfile(id,year) { return cropRegionProfile(asset(Number(year) === 2010 ? 'crop-admin-2010' : 'crop-admin'),id); },
    drawScatter:explorer.drawScatter,
    regionDetail(region,locate = false) {
      const item = entry();
      if (!item?.topic && !['电力与能源','科教与文化','自然环境与灾害'].includes(item?.group)) return null;
      if (!registry.indicatorSpecs[engine.layer]) return null;
      return feature(item,item?.find?.(region.id,context(item)),locate);
    },
    buildCSV:mode => mode === 'explorer' ? explorer.csv() : entry()?.csv?.(context()) ?? '',
    dispose() {
      disposed = true;
      unregister();
      if (engine.strategyMap===strategyMap) engine.setStrategyMap(null);
      loaded.clear();
      errors.clear();
    }
  };
  return api;
}

module.exports = { createThematicController };
