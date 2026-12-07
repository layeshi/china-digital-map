import {readCompressedFile} from './wechat_br_mock.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../miniprogram/', import.meta.url));
const require = createRequire(import.meta.url);
const loader = require('../miniprogram/utils/data-loader');
const { MapEngine } = require('../miniprogram/utils/map-engine');
const { createRegionStore } = require('../miniprogram/utils/region-store');
const { createThematicController } = require('../miniprogram/utils/thematic/controller');
const { createExplorer, normalizedBounds, computeStats } = require('../miniprogram/utils/thematic/explorer-dashboard');
const { airRouteScopes } = require('../miniprogram/utils/thematic/transport-flows');
const manifest = loader.getManifest();
const names = new Map(Object.entries(manifest.assets).map(([key,value]) => [value.path,key]));
const packs = new Set(), read = new Set(), clipboard = [], notices = [];
const canvases = new Map();
const tick = () => new Promise(resolve => setImmediate(resolve));
let photoAllowed = true, exports = 0, saves = 0, previews = 0;

globalThis.wx = {
  loadSubpackage({name,success}) { packs.add(name); queueMicrotask(success); },
  getFileSystemManager:() => ({
    readCompressedFile,
      readFile({filePath,success}) {
      const key = names.get(filePath);
      assert(key,'offline file '+filePath);
      const pack = manifest.assets[key].subpackage;
      if (pack) assert(packs.has(pack),'activate '+pack+' before opening '+key);
      read.add(key);
      const data = readFileSync(join(root,filePath));
      queueMicrotask(() => success({ data }));
    }
  }),
  getWindowInfo:() => ({ pixelRatio:2 }),
  createSelectorQuery() {
    const ids = [];
    return {
      select(id) { ids.push(id); return this; },
      fields() { return this; },
      exec(callback) { queueMicrotask(() => callback(ids.map(id => canvases.get(id)))); }
    };
  },
  showShareMenu({menus}) { assert.deepEqual(Array.from(menus),['shareAppMessage']); },
  showToast(options) { notices.push(options.title); },
  setClipboardData({data,success}) { clipboard.push(data); success?.(); },
  canvasToTempFilePath({canvas,fileType,success}) {
    assert.equal(canvas,canvases.get('#map-canvas').node);
    assert.equal(fileType,'png');
    exports++;
    success({ tempFilePath:'wxfile://atlas.png' });
  },
  saveImageToPhotosAlbum({filePath,success,fail}) {
    assert.equal(filePath,'wxfile://atlas.png');
    if (photoAllowed) { saves++; success(); }
    else fail();
  },
  previewImage({current,urls}) {
    assert.equal(current,'wxfile://atlas.png');
    assert.equal(urls[0],current);
    previews++;
  }
};

function mockCanvas(native = true, record = false) {
  const arcs = [], curves = [], log = [], stack = [];
  const calls = [];
  let transformed = [1,1,0,0];
  let dpr = 1, paths = 0, operations = 0;
  const finite = (...args) => args.forEach(arg => {
    if (typeof arg === 'number') assert(Number.isFinite(arg),'Invalid Canvas coordinate '+arg);
  });
  const ctx = {
    save() { stack.push(transformed.slice()); },
    restore() { assert(stack.length,'save/restore balance'); transformed = stack.pop(); },
    setTransform(x,_,__,y,tx,ty) { dpr = x; transformed = [x,y,tx,ty]; },
    translate(x,y) { transformed[2] += x*transformed[0]; transformed[3] += y*transformed[1]; },
    scale(x,y) { transformed[0] *= x; transformed[1] *= y; },
    measureText(value) { return { width:String(value).length*8 }; },
    arc(x,y,...tail) {
      finite(x,y,...tail);
      arcs.push({ x:(x*transformed[0]+transformed[2])/dpr,y:(y*transformed[1]+transformed[3])/dpr });
      if (record) calls.push({method:'arc',args:[x,y,...tail]});
    },
    quadraticCurveTo(...args) { finite(...args); curves.push(args); },
    clip() { log.push('clip'); },
    fillRect(...args) { finite(...args); log.push(ctx.fillStyle); }
  };
  for (const method of ['beginPath','moveTo','lineTo','closePath','rect','fill','stroke','strokeRect','strokeText','fillText',
    'setLineDash','rotate','drawImage']) ctx[method] = (...args) => {
      finite(...args);
      if (record) calls.push({method,args,fill:ctx.fillStyle,stroke:ctx.strokeStyle});
      operations++;
    };
  const canvas = { getContext:() => ctx, createImage:() => ({ set src(_) { queueMicrotask(() => this.onload?.()); } }),
    requestAnimationFrame:setImmediate,cancelAnimationFrame:clearImmediate };
  if (native) canvas.createPath2D = () => { paths++; return { moveTo:finite,lineTo:finite,closePath() {} }; };
  return { canvas,ctx,arcs,curves,log,calls,depth:() => stack.length,paths:() => paths,operations:() => operations };
}

function plainView(value) {
  if (!value || typeof value !== 'object') return;
  assert(!ArrayBuffer.isView(value),'no packed geometry in view data');
  for (const [key,item] of Object.entries(value)) {
    assert(!['atlas','regions','rings','metrics','path','bundles','segments','parts'].includes(key),'raw view field '+key);
    plainView(item);
  }
}

const [atlas,index,bundles] = await Promise.all(['atlas','regions-index','indicator-bundles'].map(loader.loadAsset));

async function verifyLayers() {
  const store = createRegionStore().initialize(atlas,index,bundles);
  const mock = mockCanvas(), engine = new MapEngine(mock.canvas,atlas,store);
  engine.resize(600,850,2);
  assert(!read.has('civil'),'civil is lazy');
  const controller = createThematicController(engine);
  const action = (id,value) => controller.handleAction('control',{id,value});
  const panel = () => {
    const view = controller.getPanelView();
    assert(view?.title,engine.layer);
    assert(!view.error,engine.layer+' loaded');
    plainView(view);
    return view;
  };
  const render = () => {
    mock.arcs.length = 0;
    mock.curves.length = 0;
    mock.log.length = 0;
    const before = mock.operations();
    engine.draw();
    assert(mock.operations() > before,engine.layer+' draws');
    assert.equal(mock.depth(),0,engine.layer+' balanced context');
    plainView(controller.getLegend());
  };
  async function activate(key) {
    await controller.activate(key);
    assert(controller.getActiveTab());
    panel();
    render();
  }
  function feature(hit) {
    assert.equal(hit?.type,'overlay',engine.layer+' has a feature hit');
    const view = hit.overlay.onSelect(hit.hit);
    assert(view?.title && view.lines.length,engine.layer+' feature has details');
    plainView(view);
    return view;
  }
  const hitAt = (x,y) => {
    const point = engine.screenAt(x,y);
    return engine.hitTest(point.x,point.y);
  };
  function hitDrawn(kind = engine.layer) {
    for (const p of mock.arcs) {
      const hit = engine.hitTest(p.x,p.y);
      if (hit?.hit?.kind === kind) return feature(hit);
    }
    assert.fail(kind+' has a tappable marker');
  }
  function firstRow() {
    const view = panel();
    assert(view.rows.length,'nonempty list in '+engine.layer);
    const result = controller.handleAction('row',{id:view.rows[0].id});
    assert(result?.lines.length,engine.layer+' list detail');
    plainView(result);
    return result;
  }

  const keys = controller.getThemePickerSections().flatMap(group => group.indicators.map(item => item.id));
  for (const key of Object.keys(store.registry.indicatorSpecs)) {
    const topic = store.registry.statisticTopic(key);
    assert.equal(keys.includes(key),topic?.scope !== 710000 || topic.defaultKey === key,'theme picker entry '+key);
  }
  assert.equal(new Set(keys).size,keys.length);
  const steps = [];
  const unplug = engine.registerOverlay(Object.fromEntries(['drawUnderWater','drawUnderBorders','drawOverBorders',
    'drawUnclipped','drawScreen'].map(slot => [slot,() => steps.push(slot)])));
  const fallback = mockCanvas(false);
  const mapWithoutNativePaths = new MapEngine(fallback.canvas,atlas,store);
  mapWithoutNativePaths.resize(390,750,1);
  const basic = createThematicController(mapWithoutNativePaths);
  await basic.activate('hex');
  mapWithoutNativePaths.draw();
  assert.equal(fallback.depth(),0,'trace fallback works for thematic paths');
  assert.equal(fallback.paths(),0);
  basic.dispose();

  for (const layer of ['hex','hexPopulation','hexCrop','hexCrop2010']) {
    engine.fit();
    await activate(layer);
    const result = feature(hitAt(480,360));
    assert.match(result.title,/150 公里/);
    assert.equal(engine.isPointInCountry(-10,-10),false);
    assert.equal(engine.hitTest(-1000,-1000),null);
    if (layer.startsWith('hexCrop')) {
      assert(panel().detail.lines.some(item => item.label === '水稻' || item.label === '稻谷'));
      const year = layer.endsWith('2010') ? 2010 : 2020;
      assert.match(controller.getCropProfile(510000,year).title,new RegExp(String(year)));
      await action('measure','yield');
      assert(feature(hitAt(480,360)).lines.some(item => item.label.includes('单产')));
    }
    if (layer === 'hexPopulation') assert(result.lines.some(item => item.label === '样本面积人口密度'));
  }
  assert.deepEqual(steps.slice(0,5),['drawUnderWater','drawUnderBorders','drawOverBorders','drawUnclipped','drawScreen']);
  unplug();
  engine.zoom(7);
  render();
  assert.match(controller.getLegend().description,/50 公里/);
  engine.zoom(3);
  render();
  assert.match(controller.getLegend().description,/15 公里/);
  engine.fit();
  await activate('mining');
  hitDrawn();
  const mine = controller.asset('mining-footprints').features.find(item => item.area > 20);
  engine.centerAt(mine.x,mine.y,engine.view.min*7);
  render();
  assert(mock.paths() > 0);
  assert.equal(feature(hitAt(mine.x,mine.y)).title,'矿业用地');

  await controller.handleAction('objectsOpen');
  const objects = controller.getObjectsView();
  assert.equal(objects.toggles.length,10);
  for (const item of objects.toggles) controller.handleAction('objectToggle',{id:item.id});
  assert(!engine.citiesOn);
  await controller.activate('terrain');
  engine.fit();
  render();
  hitDrawn('civil');
  controller.handleAction('objectInput',{value:'PEK'});
  const object = controller.getObjectsView().rows[0];
  assert(object?.title);
  assert(controller.handleAction('objectRow',{id:object.id}).lines.some(line => line.label === '国际航协代码'));
  for (const item of objects.toggles) controller.handleAction('objectToggle',{id:item.id});
  controller.handleAction('objectsClose');

  engine.fit();
  await activate('railLink');
  assert(mock.curves.length>0);
  hitDrawn();
  await action('direction','in');
  firstRow();
  await action('query','成都');
  assert(panel().rows.some(item => item.title.includes('成都')));
  firstRow();

  for (const scope of Object.keys(airRouteScopes)) {
    engine.fit();
    await activate('airRoutes');
    await action('scope',scope);
    const view = panel();
    const metric = view.controls.find(item => item.id === 'metric');
    assert(metric,scope);
    if (metric.options.length>1) await action('metric',metric.options[1].id);
    const period = view.controls.find(item => ['year','railYear','periodKey'].includes(item.id));
    if (period?.options.length > 1) await action(period.id,period.options[1].id);
    render();
    assert(mock.curves.length || mock.arcs.length,scope+' draws arcs or ports');
    if (scope === 'portTraffic') hitDrawn();
    else {
      const curve = mock.curves[0];
      assert(curve,scope+' has curve');
      feature(engine.hitTest(curve[2],curve[3]));
    }
    firstRow();
    assert(controller.buildCSV().includes('\r\n'),scope+' CSV');
  }

  engine.fit();
  await activate('freightRoads');
  assert.equal(panel().controls[0].options.length,31);
  for (const [scope,key,count] of [['overview','freight-road-overview',1856],['all','freight-roads',5000],
    ['510000','freight-road-510000',19143]]) {
    await action('province',scope);
    assert.equal(panel().count,count);
    await action('metric','routeCount');
    render();
    const item = controller.asset(key).segments.find(item => String(item.id) === panel().rows[0].id);
    feature(hitAt(...item.parts[0][0]));
    firstRow();
    assert.match(controller.buildCSV(),/原路段编号,地市,区县/);
  }
  const city = panel().controls.find(item => item.id === 'city').options[1].id;
  await action('city',city);
  const district = panel().controls.find(item => item.id === 'district').options[1].id;
  const old = panel().count;
  await action('district',district);
  assert(panel().count > 0 && panel().count <= old && old < 19143);
  render();
  firstRow();

  for (const [layer,years] of [['urbanCenters',[2025]],['urbanEvolution',[1975,2025]],['urbanWup',[2025,2100]]]) {
    engine.fit();
    await activate(layer);
    for (const year of years) {
      if (layer !== 'urbanCenters') await action('year',year);
      render();
      hitDrawn();
      const result = firstRow();
      assert(result.regionId);
      render();
      const focusRow = panel().rows[0];
      const data = controller.asset(layer === 'urbanCenters' ? 'urban-centres' : (layer === 'urbanWup' ? 'urban-wup-' : 'urban-epoch-')+year);
      const entry = data.places.find(item => String(item.id) === focusRow.id);
      if (entry.parts[0]?.[0]) {
        const outline = entry.parts[0][0];
        feature(hitAt(outline[0],outline[1]));
      }
      assert(controller.buildCSV().includes(String(year)));
      engine.fit();
    }
  }
  assert(!read.has('urban-wup-backcast'),'backcast initially lazy');
  await action('backcast','yes');
  assert(read.has('urban-wup-backcast'));
  assert(panel().detail.lines.some(item => item.label.includes('回推人口')));
  await action('query','无匹配的聚居区');
  assert.equal(panel().count,0);

  engine.fit();
  await activate('cityIndustry');
  assert(panel().count >= 300);
  assert(firstRow().lines.length > 10);
  render();
  feature(engine.hitTest(engine.view.width*.5,engine.view.height*.47));
  await action('group','industry');
  assert(panel().count > 0 && panel().count < 300);

  for (const key of ['quake','cyclone','disasterCases','disasterArchive','impactDirectLoss','climate']) {
    engine.fit();
    await activate(key);
    if (key === 'quake' || key === 'climate') hitDrawn();
    if (key === 'disasterCases' || key === 'disasterArchive') {
      const regionHit = atlas.provinces.map(region => hitAt(region.x,region.y)).find(hit => hit?.hit?.kind === key);
      feature(regionHit);
    }
    assert(mock.log.includes('#10253a65'),key+' dimmed backdrop');
    const result = firstRow();
    if (key === 'climate') {
      assert.equal(result.lines.length,14);
      await action('month','7');
      await action('metric','precipitationMm');
      assert.match(controller.getLegend().description,/7 月/);
    }
    if (key === 'quake') {
      const before = panel().count;
      await action('minimum','6');
      assert(panel().count < before);
    }
    if (key === 'cyclone') {
      const first = controller.asset('cyclones').tracks.find(item => item.season >= 2016);
      const ix = controller.asset('cyclones').pointFields.indexOf('x'), iy = controller.asset('cyclones').pointFields.indexOf('y');
      const p = first.segments[0][0];
      engine.centerAt(p[ix],p[iy],engine.view.min*3);
      render();
      feature(hitAt(p[ix],p[iy]));
      engine.centerAt(1500,400,engine.view.min*3);
      engine.constrain();
      assert(engine.worldAt(engine.view.width/2,engine.view.height/2).x>1000,'cyclone pan beyond country extent');
    }
  }

  engine.fit();
  await activate('surfaceWater');
  for (const mode of ['basins','lakes','cities','border','samples','stations','poyang','poyangFlood','gloria','lakeSync']) {
    await action('mode',mode);
    if (mode === 'cities') await action('year','2024');
    const view = panel();
    assert(view.count>0,mode+' water records');
    const result = firstRow();
    render();
    if (!['basins','border'].includes(mode)) hitDrawn();
    if (view.exportable) assert.match(controller.buildCSV(),/站点,时间/);
    if (mode === 'poyang') assert(result.lines.some(line => /水深|次/.test(line.value)));
    engine.fit();
  }

  for (const key of ['powerPlants','pvTotal','energyTotalConsumption','knowledgeSites','universityResearch','rdSpending','libraryCount']) {
    engine.fit();
    await activate(key);
    if (['powerPlants','knowledgeSites','universityResearch'].includes(key)) hitDrawn();
    firstRow();
  }
  await activate('universityResearch');
  await action('year','2024');
  assert(firstRow().lines.some(line => line.label.startsWith('2024')));
  await action('year','2025');
  await action('metric','researchFundingReceived');
  assert(firstRow().lines.some(line => line.label === '原文到账'));

  const families = new Set();
  for (const [mode,topic] of Object.entries(store.registry.statisticTopics)) {
    const family = topic.assetFamily ?? topic.family ?? 'public-services';
    families.add(family);
    store.resetNational();
    if (topic.scope) store.drillRegion(topic.scope);
    if (topic.level && !topic.points) store.changeLevel(topic.level);
    if (topic.levels?.length && !topic.levels.includes(store.level)) store.changeLevel(topic.levels[0]);
    engine.fit();
    await activate(topic.defaultKey);
    firstRow();
    if (topic.points) { render(); hitDrawn(); }
    assert(read.has(family));
    assert(controller.buildCSV().includes('区划代码'));
    if (mode === 'taiwanRegistered') {
      assert.equal(store.parent.id,710000);
      assert.match(controller.buildCSV(),/TW-63000.*2025 年底.*2439507/);
      const year = panel().controls.find(item => item.label === '统计年份');
      assert.deepEqual(year.options.map(item => item.label),['2025 年底 · 民国 114 年','2024 年底 · 民国 113 年']);
      await activate('taiwanRegisteredSeniorShare2024');
      const taipei = controller.handleAction('row',{id:'TW-63000'});
      assert(taipei.lines.some(item => item.value === '23.06%'));
      assert.match(JSON.stringify(taipei),/data\.gov\.tw\/dataset\/6326/);
    }
    if (mode === 'hkHouseholds') {
      const view = panel();
      const years = view.controls.find(item => item.label === '统计年份');
      assert.equal(years.options.length,25);
      const metrics = view.controls.find(item => item.label === '统计指标');
      assert.equal(metrics.options.length,38);
      assert(firstRow().lines.length < 80);
    }
  }
  assert.equal(families.size,8);
  console.log('PASS thematic data, overlays, hit tests, details, filters and CSV across all requested layer families');
  return {controller,engine,store,mock};
}

async function verifyRecovery() {
  const store = createRegionStore().initialize(atlas,index,bundles);
  const mock = mockCanvas(), engine = new MapEngine(mock.canvas,atlas,store);
  engine.resize(390,750);
  let attempts = 0, release;
  const controller = createThematicController(engine,{
    loadAsset(key) {
      if (key === 'city-climate' && attempts++ === 0) return new Promise((_,reject) => { release = reject; });
      return loader.loadAsset(key);
    }
  });
  const pending = controller.activate('climate');
  assert.equal(controller.getPanelView().loading,true);
  await tick();
  await controller.activate('hex');
  release(new Error('simulated offline reads failing'));
  await pending;
  assert.equal(engine.layer,'hex');
  assert.equal(controller.getPanelView().error,false);
  const running = controller.activate('climate');
  assert.equal(controller.getPanelView().loading,true);
  await running;
  assert.equal(controller.getPanelView().error,false);
  assert(controller.getPanelView().rows.length>0);
  const failed = createThematicController(new MapEngine(mockCanvas().canvas,atlas,store),{
    loadAsset(key) {
      if (attempts++ === 2) return Promise.reject(new Error('simulated disk failure'));
      return loader.loadAsset(key);
    }
  });
  await failed.activate('climate');
  assert.equal(failed.getPanelView().error,true);
  await failed.handleAction('retry');
  assert.equal(failed.getPanelView().error,false);
  assert(failed.getPanelView().rows.length>0);
  failed.dispose();
  controller.dispose();
  console.log('PASS offline retries, in-flight layer switching and load status');
}

async function verifyExplorer({controller,engine,store,mock}) {
  store.resetNational();
  engine.fit();
  await controller.activate('terrain');
  await controller.handleAction('explorerOpen',{value:true});
  const edit = (id,value) => controller.handleAction('explorerControl',{id,value});
  for (const [key,value] of [['x','schooling'],['y','manufacturing'],['size','population'],['color','density']]) await edit(key,value);
  const scatter = mockCanvas();
  controller.drawScatter(scatter.canvas,scatter.ctx,350,190,3);
  assert.equal(scatter.canvas.width,700);
  assert(scatter.arcs.length>10);
  const point = scatter.arcs[0];
  const result = controller.handleAction('scatterTap',point);
  assert(result?.id);
  assert.equal(controller.getExplorerView().detail.title,result.name);
  const previous = controller.getExplorerView();
  assert.equal(previous.rows.length,24);
  assert.equal(previous.columns.length,5);
  assert.equal(previous.rows[0].cells.length,4);
  for (const [channel,metric] of [['size','population'],['color','density']]) {
    await edit('sort',metric);
    await edit(channel,'');
    assert.equal(controller.getExplorerState().sort,'');
    assert.equal(controller.getExplorerView().controls.find(control => control.id === 'sort').value,'manufacturing');
    await edit(channel,metric);
  }
  await edit('sort','');
  await edit('sortBy','manufacturing');
  assert.equal(controller.getExplorerView().columns.find(item => item.id === 'manufacturing').order,'↑');
  await controller.handleAction('explorerPage',{step:1});
  assert.equal(controller.getExplorerView().page,1);
  await edit('setRange',[8,12,5,32]);
  await edit('setFilters',[{metric:'population',min:10e6,max:100e6},{metric:'senior',min:8,max:20}]);
  await edit('sort','population');
  await edit('direction','1');
  const next = controller.getExplorerView();
  assert(next.count>0 && next.count<previous.count);
  const population = next.rows.map(item => store.getRegion(item.id).metrics.pop);
  assert.deepEqual(population,population.slice().sort((a,b) => a-b));
  await edit('query',next.rows[0].title);
  assert.equal(controller.getExplorerView().count,1);
  assert.match(controller.buildCSV('explorer'),/区划代码,地区,上级区划,层级/);
  assert(controller.buildCSV('explorer').includes(next.rows[0].title));
  engine.draw();
  assert.equal(mock.depth(),0);
  await edit('mode','dashboard');
  assert(controller.getExplorerView().cards[0].lines.some(line => line.label === '中位数'));
  await edit('topic','facilities');
  assert(controller.getExplorerView().cards.some(card => card.title.includes('机场旅客')));
  await edit('topic','resources');
  const resource = controller.getExplorerView().cards.find(card => card.id === 'crop');
  assert(resource.title.includes('水稻'));
  assert.equal(resource.layerKey,'hexCrop2010');
  console.log('PASS scatter, filters, sort, pagination, map highlights, dashboard quantiles, facilities and resources');

  verifyScatterAnalytics(engine.registry);
  await edit('mode','compare');
  await edit('clear');
  const coverage = [];
  for (const level of ['province','city','county']) {
    store.changeLevel(level);
    await store.syncRegionView();
    for (let preset=0;preset<4;preset++) {
      await edit('preset',preset);
      const view = controller.getExplorerView();
      const plotted = Number(/可绘图 (\d+) 个/.exec(view.note)[1]);
      const {x,y,logX,logY} = controller.getExplorerState();
      const specs = engine.registry.indicatorSpecs;
      const covered = store.visible.filter(region => [[x,logX],[y,logY]].every(([key,log]) => {
        const amount = region.metrics[specs[key].property];
        return Number.isFinite(amount) && (!log || amount>0);
      })).length;
      assert.equal(plotted,covered);
      assert(plotted>0,`${level} ${view.presets[preset].label} has data`);
      coverage.push(`${level} ${preset+1}: ${plotted}/${view.count}`);
    }
  }
  console.log('PASS preset coverage: '+coverage.join(', '));
  controller.dispose();
}

function verifyScatterAnalytics(registry) {
  assert.deepEqual(normalizedBounds(' -5 ', ' -12.5 '),[-12.5,-5]);
  assert.deepEqual(normalizedBounds(' +.05 ', '1e2'),[.05,100]);
  for (const invalid of ['-','.','-.',' ','1e-','Infinity','1e999']) {
    assert.deepEqual(normalizedBounds(invalid,invalid),[null,null]);
  }
  const close = (actual,expected) => assert(Math.abs(actual-expected)<1e-9,`${actual} ≈ ${expected}`);
  const stats = computeStats([[1,1],[1,2],[2,2],[3,3]].map(([x,y]) => ({x,y})));
  assert.deepEqual([stats.n,stats.medianX,stats.medianY],[4,1.5,2]);
  close(stats.r,2/Math.sqrt(5.5));
  close(stats.rho,5/6);
  close(stats.r2,4/5.5);
  close(stats.slope,8/11);
  close(stats.intercept,8/11);
  const constant = computeStats([{x:1,y:2},{x:1,y:3}]);
  assert.deepEqual([constant.r,constant.rho,constant.r2,constant.slope],[null,null,null,null]);

  const { indicatorSpecs:specs } = registry;
  const keys = ['population','economy','gdpGrowth','density'];
  const store = { level:'province',regionScopeReady:() => true,namedAncestors:() => [] };
  const explorer = createExplorer({store,registry,layer:'terrain'},() => null,() => ({}),null);
  const { state,change:edit,view } = explorer;
  const load = rows => {
    store.visible = rows.map((values,i) => ({ id:i+1,name:'地区'+(i+1),level:'province',
      metrics:Object.fromEntries(keys.map((key,j) => [specs[key].property,values[j]])) }));
  };
  const draw = () => {
    const plot = mockCanvas(true,true);
    explorer.drawScatter(plot.canvas,plot.ctx,350,190);
    assert.equal(plot.depth(),0);
    return plot;
  };
  const calls = (plot,method) => plot.calls.filter(call => call.method === method);
  const hasBox = plot => calls(plot,'strokeRect').some(call => call.stroke === '#ecd087');
  const toggles = () => Object.fromEntries(view().plotToggles.map(item => [item.id,item.active]));
  const ids = () => view().rows.map(row => Number(row.id)).sort((a,b) => a-b);
  load([[10,100,-12.5,5],[100,1e4,-5,2],[1e3,1e6,2,1],[1e4,1e8,10,10],[0,500,-22,8],
    [750,-1,12,6],[100,1e4,13,15]]);
  assert.deepEqual(toggles(),{trend:false,medians:false,logX:false,logY:false,zoomShown:false});
  for (const [id,x,y,log] of [[0,'schooling','manufacturing',false],[1,'urban','higher',false],
    [2,'population','economy',true],[3,'senior','urban',false]]) {
    edit('setRange',[1,2,3,4]);
    edit('preset',id);
    assert.deepEqual([state.x,state.y,state.logX,state.logY,state.box],[x,y,log,log,[]]);
    assert.deepEqual(view().mapTargets.map(target => target.key),[x,y]);
  }
  edit('preset',2);
  let plot = draw();
  assert.match(view().stats,/Pearson r = 1.00 · Spearman ρ = 1.00 · R² = 1.00（n = 5）.*略去 2 个非正值/);
  assert.match(view().note,/可绘图 5 个/);
  const tickTexts = calls(plot,'fillText').map(call => call.args[0]);
  assert(tickTexts.some(label => label.includes('（万人） [对数]')));
  assert(tickTexts.some(label => label.includes('（万亿元） [对数]')));
  assert.equal(plot.arcs.length,5);
  for (const axis of ['x','y']) {
    close(plot.arcs[1][axis]-plot.arcs[0][axis],plot.arcs[2][axis]-plot.arcs[1][axis]);
    close(plot.arcs[2][axis]-plot.arcs[1][axis],plot.arcs[3][axis]-plot.arcs[2][axis]);
  }
  edit('toggle','trend');
  edit('toggle','medians');
  edit('setRange',[-10,1e5,1,1e9]);
  plot = draw();
  assert(hasBox(plot));
  assert.equal(calls(plot,'stroke').filter(call => call.stroke === '#e4c88c').length,1);
  assert.equal(calls(plot,'stroke').filter(call => call.stroke === '#c6d8a8a0').length,2);
  assert.deepEqual(calls(plot,'setLineDash').map(call => call.args[0]),[[4,4],[]]);
  edit('toggle','logY');
  edit('swap');
  assert.deepEqual([state.x,state.y,state.logX,state.logY,state.box],['economy','population',false,true,[1,1e9,-10,1e5]]);
  edit('swap');
  edit('setRange',[-10,0]);
  assert(!hasBox(draw()),'non-positive box lies outside the log domain');
  edit('setRange',[1e7,1e8]);
  assert(!hasBox(draw()),'positive box beyond the log domain');
  edit('toggle','logX');
  edit('setRange',[-1e9,-1e8]);
  assert(!hasBox(draw()),'box beyond the linear domain');
  edit('clearChip','box');
  edit('x','gdpGrowth');
  edit('setRange',[' -12.5 ',' -5 ']);
  assert.deepEqual(ids(),[1,2]);
  assert.deepEqual(view().chips.map(chip => chip.id),['box']);
  edit('clearChip','box');
  edit('setFilters',[{metric:'gdpGrowth',min:' -12.5 ',max:' -5 '}]);
  assert.deepEqual(ids(),[1,2]);
  assert.match(view().chips[0].label,/-12\.5 至 -5/);
  edit('filterMetric0','population');
  assert.deepEqual(state.filters,[{metric:'population',min:'',max:''}]);
  assert.equal(view().chips.length,0);
  edit('filterMin0','-');
  edit('filterMax0','.');
  assert.equal(view().count,7);
  edit('query',' 地区2 ');
  assert.deepEqual(ids(),[2]);
  assert.deepEqual(view().chips,[{id:'query',label:'地区 · 地区2'}]);
  edit('clearChip','query');
  assert.equal(view().count,7);

  edit('preset',2);
  edit('size','density');
  edit('setFilters',[{metric:'gdpGrowth',min:-12.5,max:-5}]);
  const filtered = draw();
  const fills = calls(filtered,'fill').map(call => call.fill);
  assert.deepEqual(fills,['#71837f45','#71837f45','#71837f45','#a6cab5be','#a6cab5be']);
  const radii = calls(filtered,'arc').map(call => call.args[2]);
  assert(radii[0]>radii[1] && radii[1]>radii[2] && radii[3]>radii[4]);
  assert.equal(explorer.selectScatter(filtered.arcs[1]),null,'a dimmed point with no nearby match cannot be focused');
  assert.equal(explorer.choose(4,true),null);
  assert.deepEqual([view().focus,view().detail],['',null]);
  assert.equal(explorer.selectScatter(filtered.arcs[0]).id,2,'a dimmed overlap cannot steal a matched point tap');
  assert.equal(view().focus,'2');
  assert.equal(view().detail.regionId,2);
  assert.equal(calls(draw(),'fill').at(-1).fill,'#ffe39b');
  assert.match(view().stats,/n = 2/);
  edit('toggle','zoomShown');
  const zoom = draw();
  assert.equal(zoom.arcs.length,4,'zoom clips points outside the matched domain');
  assert(zoom.arcs[2].x-zoom.arcs[1].x > filtered.arcs[4].x-filtered.arcs[3].x,'zoom expands the matched range');
  assert.equal(toggles().zoomShown,true);
  edit('query','地区1');
  assert.deepEqual([view().focus,view().detail],['',null]);
  const positions = plot => plot.arcs.map(({x,y}) => x+','+y).sort();
  assert.deepEqual(positions(draw()),positions(filtered),'one match retains the full domain');
  edit('clearChip','query');
  edit('clearChip','filter:0');
  assert.equal(view().chips.length,0);
  assert.equal(view().count,7);

  edit('x','gdpGrowth');
  edit('toggle','logX');
  edit('toggle','logY');
  load([[1,1e13,.01001,1],[2,1e14,.01002,2],[3,1e15,.01003,3]]);
  plot = draw();
  const labels = calls(plot,'fillText').map(call => call.args[0]);
  assert.equal(new Set(labels.slice(0,5)).size,5,'ticks stay distinct on a small span');
  assert(labels.slice(5,10).some(label => label.endsWith('亿')),'large scaled values use compact tick labels');
  console.log('PASS signed bounds, filter and sort resets, stats, overlays, log and linear bounds, paint and hit order, and matched zoom');
}

function createPage(query) {
  const file = join(root,'pages/index/index.js');
  let config;
  vm.runInNewContext(readFileSync(file,'utf8'),{
    require:createRequire(file),wx,Page(value) { config = value; },setTimeout,clearTimeout,console
  },{ filename:file });
  const data = JSON.parse(JSON.stringify(config.data));
  const page = { ...config,data,setData(patch,callback) {
    plainView(patch);
    assert(JSON.stringify(patch).length<64000,'compact setData patch');
    for (const [key,value] of Object.entries(patch)) {
      const [head,tail] = key.split('.');
      if (tail) data[head][tail] = value;
      else data[key] = value;
    }
    callback?.();
  } };
  page.onLoad(query);
  return page;
}

async function verifyPage() {
  const markup = readFileSync(join(root,'pages/index/index.wxml'),'utf8');
  assert.match(markup,/<input wx:else class="topic-picker" type="text"/);
  assert.match(markup,/result.id === vm.focus \? 'linked-row'/);
  const scatter = mockCanvas();
  for (const [id,node,width,height] of [['#map-canvas',mockCanvas().canvas,390,750],['#south-canvas',mockCanvas().canvas,86,76],
    ['#scatter-canvas',scatter.canvas,350,180]]) canvases.set(id,{node,width,height,left:5,top:7});
  const tap = dataset => ({currentTarget:{dataset}});
  const page = createPage({layer:'climate',level:'city',region:'510100'});
  await page.onReady();
  await tick();
  assert.equal(page.data.activeLayer,'climate');
  assert.equal(page.data.level,'city');
  assert.equal(page.store.selectedRegion().id,510100);
  assert.equal(page.store.parent.id,510000);
  const share = page.onShareAppMessage();
  assert.equal(share.path,'/pages/index/index?layer=climate&level=city&region=510100');
  await page.previewTap(tap({key:'hex'}));
  const metric = page.data.thematicPanel.controls.find(item => item.id === 'metric');
  assert.equal(metric.options.length,3);
  await page.thematicControl(tap({id:'metric',value:'crop',mode:'thematic'}));
  assert(page.data.thematicPanel.detail.lines.length>0);
  assert.match(page.onShareAppMessage().path,/layer=hexCrop&/);
  page.openTheme(tap({}));
  page.themeInput({detail:{value:'历史地震'}});
  assert.equal(page.data.themeItems[0].id,'quake');
  await page.themeTap(tap({key:'quake'}));
  assert.equal(page.data.thematicTab.key,'thematic');
  await page.previewTap(tap({key:'objects'}));
  assert.equal(page.data.modal,'objects');
  page.thematicAction(tap({action:'objectToggle',id:'air'}));
  page.objectInput({detail:{value:'PEK'}});
  page.thematicAction(tap({action:'objectRow',id:page.data.objects.rows[0].id}));
  assert.equal(page.data.modal,'feature');
  assert(page.data.feature.lines.some(item => item.label === '旅客吞吐量'));
  page.closeModal();
  page.resetNational();
  await page.previewTap(tap({key:'explorer'}));
  await tick();
  assert.equal(page.data.panel,'explorer');
  assert(scatter.arcs.length);
  page.scatterTap({changedTouches:[scatter.arcs[0]]});
  assert(page.data.explorer.detail.title);
  page.copyCSV(tap({mode:'explorer'}));
  assert(clipboard.at(-1).includes('区划代码'));
  assert(notices.includes('已复制 CSV 到剪贴板'));
  const edit = (id,value) => page.thematicAction(tap({action:'explorerControl',id,value}));
  await edit('preset',3);
  const [x,y] = page.data.explorer.mapTargets;
  page.layerTap(tap({key:x.key}));
  assert.equal(page.data.activeLayer,'senior');
  page.layerTap(tap({key:y.key}));
  assert.equal(page.data.activeLayer,'urban');
  assert.equal(page.data.panel,'explorer');
  const total = page.data.explorer.count;
  page.bandTap(tap({id:0}));
  assert.equal(page.data.legendBand,0);
  assert(page.data.explorer.count<total);
  assert.deepEqual(page.data.explorer.chips.map(chip => chip.id),['legend']);
  await edit('clearChip','legend');
  assert.equal(page.data.explorer.count,total);
  assert.equal(page.data.legendBand,null);
  page.engine.legendRange = [20,80];
  page.refreshLegendFilter();
  page.legendDraft = {minValue:'25'};
  assert.match(page.data.explorer.chips[0].label,/20% 至 80%/);
  await edit('clear','');
  assert.deepEqual([page.engine.legendBand,page.engine.legendRange,page.legendDraft],[null,null,null]);
  assert.equal(page.data.explorer.count,total);
  assert.equal(page.data.explorer.chips.length,0);

  const shown = page.thematic.explorerSample().rows;
  const focus = shown[8];
  page.thematicAction(tap({action:'explorerRow',id:String(focus.id),locate:false}));
  assert.equal(page.data.explorer.focus,String(focus.id));
  await page.explorerBatchStudy();
  const batch = [focus.id,...shown.slice(0,5).map(region => region.id)];
  assert.equal(page.data.modal,'study');
  assert.deepEqual(page.notebook().selected.map(region => region.id),batch);
  await page.explorerBatchStudy();
  assert.deepEqual(page.notebook().selected.map(region => region.id),batch);
  page.closeModal();
  const single = shown[10];
  page.thematicAction(tap({action:'explorerRow',id:String(single.id),locate:false}));
  await page.openStudy(tap({id:page.data.explorer.detail.regionId}));
  assert.equal(page.data.modal,'study');
  assert.deepEqual(page.notebook().selected.map(region => region.id),[...batch,single.id]);
  page.closeModal();
  await page.thematicControl(tap({id:'mode',value:'dashboard',mode:'explorer'}));
  assert.equal(page.data.explorer.title,'专题顾问');
  page.openAbout();
  page.exportMap();
  photoAllowed = false;
  page.exportMap();
  assert.deepEqual([exports,saves,previews],[2,1,1]);
  page.onUnload();
  const restored = createPage(Object.fromEntries(new URLSearchParams(share.path.split('?')[1])));
  await restored.onReady();
  assert.equal(restored.data.activeLayer,'climate');
  assert.equal(restored.store.selectedRegion().name,'成都市');
  restored.onUnload();
  const countyShare = createPage({ layer:'incomeAll2024',level:'county',region:'330105',panel:'ranking' });
  await countyShare.onReady();
  await countyShare.store.syncRegionView();
  assert.equal(countyShare.data.activeLayer,'incomeAll2024');
  assert.equal(countyShare.store.rankingLayer,'incomeAll2024');
  assert.equal(countyShare.store.selectedRegion().metrics.incomeAll2024,86062);
  assert.equal(countyShare.registry.statisticTopic('incomeAll2024').defaultKey,'gdp2024');
  countyShare.onUnload();
  for (const [layer,value] of [['pvTotal',251.4],['energyWindUse',98.4],['impactDirectLoss',0.5]]) {
    const provinceShare = createPage({layer,level:'province',region:'110000',panel:'thematic'});
    await provinceShare.onReady();
    assert.equal(provinceShare.data.activeLayer,layer);
    assert.equal(provinceShare.store.selectedRegion().metrics[layer],value);
    assert.equal(provinceShare.data.panel,'thematic');
    provinceShare.onUnload();
  }
  console.log('PASS page layer controls, objects, Explorer scatter and CSV, PNG album/preview and offline share restoration');
}

function verifyPackage() {
  const files = directory => readdirSync(directory,{withFileTypes:true}).flatMap(entry =>
    entry.isDirectory() ? files(join(directory,entry.name)) : [join(directory,entry.name)]);
  const all = files(root);
  const sizes = new Map(JSON.parse(readFileSync(join(root,'app.json'),'utf8')).subpackages.map(item => [item.root,0]));
  let main = 0, total = 0;
  const forbidden = /\bwx\s*\.\s*(?:request|downloadFile)\b|\bfetch\s*\(|\b(?:XMLHttpRequest|DecompressionStream|document|window|isPointInPath)\b|\bnew\s+(?:Path2D|Image)\s*\(/;
  for (const file of all) {
    const local = relative(root,file), first = local.split('/')[0], size = statSync(file).size;
    total += size;
    if (sizes.has(first)) sizes.set(first,sizes.get(first)+size);
    else main += size;
    if (/\.(js|wxml|wxss)$/.test(file)) assert(!forbidden.test(readFileSync(file,'utf8')),'forbidden API in '+local);
  }
  assert(main <= 1600000 && total <= 19000000);
  for (const [pack,size] of sizes) assert(size <= 1850000,pack+' budget');
  const compiler = process.env.WECHAT_COMPILER_DIR ??
    '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec';
  const folder = mkdtempSync(join(tmpdir(),'hxst-m3-'));
  const paths = suffix => all.filter(file => file.endsWith(suffix)).map(file => './'+relative(root,file)).sort();
  const compile = (name,args) => {
    const executable = join(compiler,name), output = join(folder,name+'.js');
    assert(existsSync(executable),name+' missing at '+executable);
    const {status,error,stdout,stderr} = spawnSync(executable,['-o',output,...args],{ cwd:root,encoding:'utf8' });
    assert.ifError(error);
    assert.equal(status,0,name+' failed\n'+stdout+stderr);
    assert(statSync(output).size>0,name+' output');
  };
  try {
    const markup = paths('.wxml'), styles = paths('.wxss').filter(path => path !== './app.wxss');
    compile('wcc',markup);
    compile('wcsc',['-lc','-pc',String(styles.length),...styles,'./app.wxss']);
    console.log('PASS DevTools wcc '+markup.length+' WXML and wcsc '+(styles.length+1)+' WXSS');
  } finally {
    rmSync(folder,{recursive:true,force:true});
  }
  console.log('PASS offline API scan and package budgets, main '+main+', largest subpackage '+Math.max(...sizes.values())+', total '+total+' bytes');
}

await verifyExplorer(await verifyLayers());
await verifyRecovery();
await verifyPage();
verifyPackage();
console.log('PASS Milestone 3 verification');
