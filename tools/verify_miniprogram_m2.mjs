import {readCompressedFile} from './wechat_br_mock.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../miniprogram/', import.meta.url));
const source = fileURLToPath(new URL('../dist/assets/', import.meta.url));
const require = createRequire(import.meta.url);
const loader = require('../miniprogram/utils/data-loader');
const { createIndicatorRegistry } = require('../miniprogram/utils/indicator-registry');
const { createRegionStore, profileIndustryRows, profileSignature } = require('../miniprogram/utils/region-store');
const { MapEngine, drawSouthInset, worldBounds, countryView } = require('../miniprogram/utils/map-engine');

const copy = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
const asset = Object.fromEntries(Object.entries(loader.getManifest().assets).map(([key, value]) => [value.path, key]));
const reads = [];
const packages = new Set();
const toasts = [];
const clipboard = [];
let canvasNodes;

globalThis.wx = {
  loadSubpackage({ name, success }) {
    packages.add(name);
    queueMicrotask(success);
  },
  getFileSystemManager() {
    return {
      readCompressedFile,
      readFile({ filePath, success }) {
        assert(Object.hasOwn(asset, filePath), filePath + ' is an offline asset');
        const entry = loader.getManifest().assets[asset[filePath]];
        if (entry.subpackage) assert(packages.has(entry.subpackage), 'subpackage activated before read');
        reads.push(asset[filePath]);
        const data = readFileSync(join(root, filePath));
        queueMicrotask(() => success({ data }));
      }
    };
  },
  getWindowInfo: () => ({ pixelRatio: 2 }),
  createSelectorQuery() {
    return {
      select() { return this; },
      fields() { return this; },
      exec(callback) { queueMicrotask(() => callback(canvasNodes)); }
    };
  },
  showToast(options) { toasts.push(options); },
  setClipboardData({ data }) { clipboard.push(data); }
};

const [atlas, index, bundles] = await Promise.all(['atlas','regions-index','indicator-bundles'].map(key => loader.loadAsset(key)));

function verifyRegistry() {
  const registry = createIndicatorRegistry(bundles, index.economySources);
  const reference = vm.createContext({
    ...bundles, regionalCore:require('../miniprogram/utils/regional-core'), layer: 'population', geography: { level: 'province', censusProfile: index.censusProfile },
    isImpactLayer: key => registry.indicatorSpecs[key]?.group === 'impact',
    isEnergyLayer: key => registry.indicatorSpecs[key]?.group === 'energy',
    isKnowledgeLayer: key => ['science','culture'].includes(registry.indicatorSpecs[key]?.group)
  });
  for (const name of ['public-services','indicators','region-sources','atlas-tools','profiles']) {
    vm.runInContext(readFileSync(join(source, name + '.js'), 'utf8'), reference, { filename: name + '.js' });
  }
  const ref = name => vm.runInContext(name, reference);
  for (const key of ['indicatorGroups','indicatorSpecs','indicatorRows','levelLabels','statisticTopics','rosterLegend','indicatorNotes']) {
    assert.deepEqual(registry[key], copy(ref(key)), key + ' agrees with the source');
  }
  assert.deepEqual(registry.atlasSources, { ...copy(ref('atlasSources')), ...index.economySources });
  assert.equal(Object.keys(registry.indicatorGroups).length, 19 + Object.keys(bundles.registeredGroups).length);
  const keys = Object.keys(registry.indicatorSpecs);
  assert.equal(keys.length, 1663 + bundles.registeredIndicatorRows.length);
  const inPicker = key => {
    const topic = registry.statisticTopic(key);
    return !topic?.points && (topic?.scope !== 710000 || topic.defaultKey === key);
  };
  for (const level of Object.keys(registry.levelLabels)) {
    const themed = registry.getThemeGroups(level).flatMap(group => group.indicators.map(item => item.id));
    assert.equal(new Set(themed).size, themed.length, 'no duplicate picker entries');
    assert.deepEqual([...themed].sort(), keys.filter(inPicker).sort());
    for (const key of keys) {
      const spec = registry.indicatorSpecs[key];
      assert.equal(registry.indicatorYear(spec, level), ref('indicatorYear')(spec, level));
      assert.deepEqual(registry.indicatorBreaks(spec, level), copy(ref('indicatorBreaks')(spec, level)));
      assert.equal(registry.publicServiceMode(key), ref('publicServiceMode')(key));
      assert.equal(registry.isPublicServiceLayer(key), ref('isPublicServiceLayer')(key));
    }
    const sample = registry.indicatorSpecs.population;
    const [first, second] = registry.indicatorBreaks(sample, level);
    const checks = [[first - 1, 0], [first, 1], [second, 2], [null, 5]];
    for (const [pop, bin] of checks) {
      const region = { metrics: { pop } };
      assert.equal(registry.indicatorBin(region, sample, level), bin);
      assert.equal(registry.regionColor(region, sample, level), registry.indicatorGroups.population.colors[bin] ?? '#626b65');
    }
    assert.equal(registry.getLegend('population', level,
      [{ metrics: { pop: first } }, { metrics: {} }]).items[1].count, 1);
  }
  const rosterKey = keys.find(key => registry.isRosterLayer(key));
  assert(rosterKey);
  assert.equal(registry.indicatorBin({ metrics: { [rosterKey]: 1 } }, registry.indicatorSpecs[rosterKey], 'county'), 0);
  assert.equal(registry.regionColor({ metrics: {} }, registry.indicatorSpecs[rosterKey], 'county'), '#626b65');
  const sourceCheck = ref('sourcesForIndicator');
  for (const [key, level] of [['population','province'],['density','city'],['area','county'],['economy','county'],['schooling','county']]) {
    const records = [{ id: 440305, metrics: { pop: 1, density: 2, area: 3, gdp: 4, schooling: 5 } }];
    assert.deepEqual(registry.sourcesForIndicator(key, level, records), copy(sourceCheck(key, level, records)));
  }
  console.log('PASS registry:', Object.keys(registry.indicatorGroups).length, 'groups,', keys.length,
    'source-matched specs, thematic picker and three-level breaks/colors/sources');
  return reference;
}

async function verifyStore(reference) {
  const store = createRegionStore().initialize(atlas, index, bundles);
  assert.equal(store.all.length, 3257);
  for (const [level, count] of Object.entries(index.counts)) assert.equal(store.byLevel.get(level).length, count);
  assert.equal(store.cityMarkers.size, atlas.cities.length);
  assert.equal(store.selectedRegion().id, 110000);
  assert.equal(store.registry.atlasSources.guangdong.name, index.economySources.guangdong.name);
  assert.deepEqual(store.searchRegions().map(region => region.id), [110108,310115,440305,510100,330100,540100]);
  const lookups = [
    ['海淀',110108], ['440305',440305], ['成都',510100], ['台湾',710000],
    ['广东深圳市南山',440305], [' 广 东 省 ',440000]
  ];
  for (const [search, id] of lookups) assert.equal(store.searchRegions(search)[0]?.id, id, search);
  assert.equal(store.searchRegions('市').length, 12);
  assert.deepEqual(store.searchRegions('无匹配123'), []);

  assert(store.drillRegion(440000));
  assert.equal(store.parent.name, '广东省');
  assert.equal(store.level, 'city');
  assert.deepEqual(store.scope, ['city-440000']);
  const statuses = [];
  const status = value => statuses.push(value);
  const request = store.syncRegionView(store.selected, 'details', status);
  assert.equal(store.syncRegionView(store.selected, 'details', status), request, 'same scope deduplicated');
  assert.deepEqual(await request, { loading: false, error: null });
  assert.deepEqual(statuses.map(item => item.loading), [true, false]);
  const shenzhen = store.getRegion(440300);
  assert(shenzhen.rings.length > 0);
  assert(Object.getOwnPropertyDescriptor(shenzhen, 'path').get, 'store keeps the lazy SVG getter');
  assert(store.drillRegion(shenzhen.id));
  assert.equal(store.level, 'county');
  assert.equal(store.parent.name, '深圳市');
  assert.deepEqual([...store.scope].sort(), ['city-440000','county-440000']);
  await store.syncRegionView();
  const nanshan = store.selectRegion(440305);
  assert.equal(nanshan.name, '南山区');
  assert(nanshan.rings.every(ring => ring instanceof Float32Array));
  assert.deepEqual(store.namedAncestors(nanshan).map(record => record.name), ['广东省','深圳市']);
  assert.equal(store.regionHint(nanshan), '深圳市 · 区县');
  const profile = store.getProfileView(undefined, 'schooling');
  assert.deepEqual(profile.highlights.map(metric => metric.key), ['population','schooling']);
  assert.deepEqual(profile.details, [{ label: '所属地区', value: '广东省 · 深圳市' }, { label: '区划代码', value: '440305' }]);
  assert(profile.industry.caption.includes('2020 年七普长表'));
  assert.equal(profile.industry.rows.length, 6);
  assert.equal(profile.industry.allRows.length, 20);
  assert.equal(profile.industry.signature.name, '信息技术服务');
  assert(profile.industry.rows.every(row => row.bar >= 0 && row.bar <= 100 && row.benchmark <= 100));
  assert(profile.groups.some(group => group.rows.some(row => row.key === 'economy')));
  const industry = profileIndustryRows(nanshan.profile, store.censusProfile);
  assert.deepEqual(industry, copy(vm.runInContext('profileIndustryRows', reference)(nanshan.profile)));
  assert.deepEqual(profileSignature(nanshan, industry), copy(vm.runInContext('profileSignature', reference)(nanshan, industry)));
  const sourceView = store.registry.buildIndicatorSourceView('economy', 'county', nanshan.id, store);
  assert.equal(sourceView.regionName, '南山区');
  assert(sourceView.hasData);
  assert.equal(sourceView.lines.length, 4);
  assert.equal(sourceView.lines[2].label, '深圳市 · 区县覆盖');
  assert.equal(sourceView.sources[0].id, nanshan.localSources.gdp);
  assert(sourceView.sources[0].url.startsWith('https://'));
  const ranking = store.getRankingPage('population', 0, 3);
  assert.equal(ranking.scope, '深圳市');
  assert.equal(ranking.rows.length, 3);
  assert(ranking.covered <= ranking.total);
  assert(ranking.rows.every((row, i, items) => !i || row.value <= items[i - 1].value));
  assert.equal(ranking.rows[0].bar, 78);
  assert.equal(store.getRankingPage('population', 1, 3).rows[0].rank, 4);
  assert.equal(store.getRankingPage('population', 999, 3).page, ranking.pages - 1);

  assert(store.changeLevel('city'));
  assert.equal(store.parent.id, 440000);
  store.resetNational();
  assert.equal(store.level, 'province');
  assert.equal(store.parent, null);
  assert(store.drillRegion(510000));
  await store.syncRegionView();
  assert(store.visible.some(row => row.id === 510100 && row.metrics.gdp > 0));
  assert.equal(store.selectRegion(510100).name, '成都市');
  assert(store.getProfileView().drill);
  assert(store.getProfileView().childCount > 0);
  assert.equal(store.selectCity(0).name, '北京市');
  assert.match(store.getProfileView().details[0].value, /北纬.+东经/);
  console.log('PASS store: Guangdong → Shenzhen → Nanshan, Sichuan → Chengdu, search, ranking, profiles and documented sources');

  let concurrent = 0;
  let maximum = 0;
  let failOnce = true;
  const batchReads = [];
  const second = createRegionStore({
    async loadAsset(key) {
      concurrent++;
      maximum = Math.max(concurrent, maximum);
      batchReads.push(key);
      try {
        await tick();
        if (failOnce && key === 'region-data/city-130000') {
          failOnce = false;
          throw new Error('模拟读取失败');
        }
        return await loader.loadAsset(key);
      } finally {
        concurrent--;
      }
    }
  }).initialize(atlas, index, bundles);
  second.changeLevel('city');
  const states = [];
  const failed = await second.syncRegionView(undefined, 'ranking', state => states.push(state));
  assert.match(failed.error.message, /模拟读取失败/);
  assert(!second.regionScopeReady());
  assert.deepEqual(await second.retry(), { loading: false, error: null });
  assert(second.regionScopeReady());
  assert.equal(maximum, 4);
  assert.equal(batchReads.filter(key => key === 'region-data/city-130000').length, 2);
  assert.deepEqual(states.map(state => [state.loading, Boolean(state.error)]), [[true,false],[false,true],[true,false],[false,false]]);
  assert.equal(second.getRankingPage('population', 1).rows[0].rank, 21);

  second.changeLevel('county');
  const obsoleteStates = [];
  const obsolete = second.syncRegionView(undefined, 'details', state => obsoleteStates.push(state));
  await Promise.resolve();
  await Promise.resolve();
  second.selectRegion(110108, true);
  const current = second.syncRegionView();
  await Promise.all([obsolete, current]);
  assert.equal(obsoleteStates.length, 1, 'superseded sync sends no late callbacks');
  assert.equal(second.selectedRegion().id, 110108);
  assert(second.regionScopeReady());
  assert.equal(maximum, 4, 'changing scope never exceeds the batch limit');
  console.log('PASS block loading: four at a time, deduplication, retry, cached merges and stale-view suppression');
}

function mockCanvas({ native = true, recordTrace = false } = {}) {
  const commands = [];
  let pathCreations = 0;
  let depth = 0;
  const frames = new Map();
  let nextFrame = 1;
  const ctx = {
    measureText(words) { return { width: String(words).length * 8 }; },
    save() { depth++; },
    restore() { assert(depth > 0, 'restore requires save'); depth--; }
  };
  for (const command of ['setTransform','fillRect','translate','scale','drawImage','beginPath','rect',
    'clip','setLineDash','stroke','fill','rotate','strokeText','fillText','arc','moveTo','lineTo','closePath','quadraticCurveTo']) {
    ctx[command] = (...args) => {
      assert(args.every(value => typeof value !== 'number' || Number.isFinite(value)), command + ' received invalid coordinates');
      if (recordTrace || !['moveTo','lineTo','closePath'].includes(command)) {
        commands.push({ command, args, fill: ctx.fillStyle, stroke: ctx.strokeStyle });
      }
    };
  }
  const canvas = {
    getContext(type) { assert.equal(type, '2d'); return ctx; },
    createImage() {
      return {
        set src(path) {
          assert.equal(path, '/assets/relief.webp');
          queueMicrotask(() => this.onload?.());
        }
      };
    },
    requestAnimationFrame(callback) {
      const id = nextFrame++;
      const time = setImmediate(() => {
        frames.delete(id);
        callback();
      });
      frames.set(id, time);
      return id;
    },
    cancelAnimationFrame(id) {
      clearImmediate(frames.get(id));
      frames.delete(id);
    }
  };
  if (native) {
    canvas.createPath2D = () => {
      pathCreations++;
      return { moveTo() {}, lineTo() {}, closePath() {} };
    };
  }
  return { canvas, ctx, commands, pathCreations: () => pathCreations, depth: () => depth };
}

function closeTo(actual, expected) {
  assert(Math.abs(actual - expected) < 1e-8, actual + ' should equal ' + expected);
}

async function verifyMap() {
  const store = createRegionStore().initialize(atlas, index, bundles);
  const mock = mockCanvas();
  const engine = new MapEngine(mock.canvas, atlas, store);
  assert.deepEqual(worldBounds, { width: 1040, height: 790 });
  assert.deepEqual(countryView, { left: 44, right: 922, top: 25, bottom: 751 });
  engine.resize(390, 740, 3);
  assert.equal(mock.canvas.width, 780);
  assert.equal(mock.canvas.height, 1480);
  assert.equal(engine.view.scale, engine.view.min);
  assert.equal(engine.view.max, 42);
  assert.equal(engine.getScaleBar().canZoomOut, false);
  const screen = engine.screenAt(480, 380);
  let point = engine.worldAt(screen.x, screen.y);
  closeTo(point.x, 480);
  closeTo(point.y, 380);
  engine.zoom(2, screen.x, screen.y);
  point = engine.worldAt(screen.x, screen.y);
  closeTo(point.x, 480);
  closeTo(point.y, 380);
  assert(engine.getScaleBar().canZoomOut);

  const start = { x: 180, y: 236 };
  const beforePan = { ...engine.view };
  engine.touchStart([start]);
  engine.touchMove([{ x: 182, y: 237 }]);
  assert.equal(engine.view.x, beforePan.x, '4px pan deadzone');
  engine.touchMove([{ x: 200, y: 250 }]);
  closeTo(engine.view.x, beforePan.x + 20);
  closeTo(engine.view.y, beforePan.y + 14);
  assert.equal(engine.touchEnd([], [{ x: 200, y: 250 }]), null);
  const originalScale = engine.view.scale;
  const anchor = engine.worldAt(190, 240);
  engine.touchStart([{ x: 165, y: 240 }, { x: 215, y: 240 }]);
  engine.touchMove([{ x: 149, y: 249 }, { x: 249, y: 249 }]);
  closeTo(engine.view.scale, originalScale * 2);
  closeTo(engine.worldAt(199, 249).x, anchor.x);
  closeTo(engine.worldAt(199, 249).y, anchor.y);
  engine.touchEnd([{ x: 249, y: 249 }]);
  assert.equal(engine.touchEnd([], [{ x: 249, y: 249 }]), null, 'pinch release is not a tap');

  engine.fit();
  const tap = (p, time) => {
    engine.touchStart([p]);
    return engine.touchEnd([], [p], time);
  };
  const locate = id => {
    const row = store.getRegion(id);
    const province = atlas.provinces.find(item => item.id === id);
    return engine.screenAt(province?.x ?? row.x, province?.y ?? row.y);
  };
  engine.citiesOn = false;
  for (const [id, time] of [[110000, 1000], [440000, 1500], [510000, 2000]]) {
    const hit = tap(locate(id), time);
    assert.equal(hit?.region.id, id);
    assert.equal(hit?.type, 'region');
  }
  assert.equal(engine.hitTest(-999, -999), null);
  const gd = locate(440000);
  assert.equal(tap(gd, 2500).region.id, 440000);
  assert.equal(tap(gd, 2660).type, 'drill');
  assert.equal(store.parent.id, 440000);
  assert.equal(store.level, 'city');
  await store.syncRegionView();
  const sz = store.getRegion(440300);
  engine.fitRegion(sz);
  const [left, top, right, bottom] = sz.bounds;
  const center = engine.screenAt((left + right) / 2, (top + bottom) / 2);
  closeTo(center.x, engine.view.width / 2);
  closeTo(center.y, engine.view.height * 0.47);
  assert.equal(tap(locate(sz.id), 3200)?.region.id, sz.id);
  const guangzhou = atlas.cities.find(item => item.name === '广州');
  engine.fitRegion(store.parent);
  engine.citiesOn = true;
  assert.equal(engine.hitTest(...Object.values(engine.screenAt(guangzhou.x, guangzhou.y)))?.type, 'city');
  engine.citiesOn = false;
  store.resetNational();
  store.changeLevel('city');
  engine.fitRegion(store.getRegion(110000));
  assert.equal(tap(locate(110000), 3900).region.id, 110000, 'province fallback at city level');
  engine.fit();
  const offMap = { x: 1, y: 15 };
  assert.equal(tap(offMap, 4700), null);
  assert.equal(tap(offMap, 4850).type, 'zoom');
  engine.zoom(10000);
  assert.equal(engine.view.scale, 42);

  const inset = mockCanvas();
  const calls = [];
  const unregister = engine.registerOverlay({
    drawUnderBorders(ctx, map) { assert.equal(map, engine); calls.push('under'); },
    drawOverBorders() { calls.push('over'); },
    drawScreen() { calls.push('screen'); },
    hitTest(point) { return point.x === 99 ? { id: 'overlay-object' } : null; }
  });
  assert.equal(engine.hitTest(99, 120).hit.id, 'overlay-object');
  engine.loadRelief();
  await tick();
  let draws = 0;
  for (const level of ['province','city','county']) {
    store.resetNational();
    if (level !== 'province') store.drillRegion(440000);
    if (level === 'county') store.drillRegion(440300);
    await store.syncRegionView();
    if (store.parent) engine.fitRegion(store.parent);
    else engine.fit();
    engine.citiesOn = true;
    for (const layer of ['terrain','population','economy','waters','schooling']) {
      engine.layer = layer;
      engine.legendBand = layer === 'population' ? 5 : null;
      mock.commands.length = 0;
      calls.length = 0;
      engine.draw();
      assert.equal(mock.depth(), 0, 'canvas save/restore balance');
      assert.deepEqual(calls, ['under','over','screen']);
      assert(mock.commands.some(item => item.command === 'fillRect' && item.fill === '#133753'));
      assert(mock.commands.some(item => item.command === 'drawImage'));
      assert(mock.commands.some(item => item.command === 'stroke'));
      assert(mock.commands.some(item => item.command === 'fillText'));
      if (layer === 'waters') assert(mock.commands.some(item => item.command === 'fill' && item.fill === '#4fb5bd'));
      if (layer === 'population') assert(mock.commands.some(item => item.command === 'fill' && item.fill === '#273330'));
      const cached = mock.pathCreations();
      engine.draw();
      assert.equal(mock.pathCreations(), cached, 'repeated frame reuses all paths');
      inset.commands.length = 0;
      drawSouthInset(inset.canvas, inset.ctx, 86, 80, 2, atlas);
      assert.equal(inset.canvas.width, 172);
      assert.equal(inset.commands.filter(item => item.command === 'stroke' && item.stroke === '#e0cc96').length, atlas.maritime.length);
      assert(inset.commands.some(item => item.command === 'fillText' && item.args[0] === '南沙'));
      draws++;
    }
  }
  unregister();
  assert.notEqual(engine.hitTest(99, 120)?.type, 'overlay');
  const withoutPathApi = mockCanvas({ native: false });
  const fallback = new MapEngine(withoutPathApi.canvas, atlas, store);
  fallback.resize(390, 740, 1);
  fallback.fitRegion(store.parent);
  fallback.layer = 'schooling';
  fallback.draw();
  assert.equal(withoutPathApi.depth(), 0);
  assert(withoutPathApi.commands.some(item => item.command === 'fill' && item.args[0] === 'evenodd'));
  assert(!withoutPathApi.commands.some(item => item.command === 'drawImage'), 'unloaded relief can be skipped');
  console.log('PASS map: viewport, pan/pinch, tap/double-tap, overlay priority, path cache/fallback and ' +
    draws + ' map + inset layer/level combinations');
}

function subtreeFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? subtreeFiles(path) : [path];
  });
}

function verifyCompilers(files) {
  const compiler = '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec';
  const directory = mkdtempSync(join(tmpdir(), 'hxst-m2-compile-'));
  const paths = suffix => files.filter(file => file.endsWith(suffix)).map(file => './' + relative(root, file)).sort();
  const wxml = paths('.wxml');
  const wxss = paths('.wxss');
  const appStyle = './app.wxss';
  const pages = wxss.filter(path => path !== appStyle);
  const compile = (name, args) => {
    const output = join(directory, name + '.js');
    const result = spawnSync(join(compiler, name), ['-o', output, ...args], { cwd: root, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, 0, name + ' failed\n' + result.stdout + result.stderr);
    assert(statSync(output).size > 0, name + ' produced compiled output');
  };
  try {
    compile('wcc', wxml);
    compile('wcsc', ['-lc', '-pc', String(pages.length), ...pages, appStyle]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  console.log('PASS WeChat DevTools: wcc ' + wxml.length + '/' + wxml.length +
    ' WXML, wcsc ' + wxss.length + '/' + wxss.length + ' WXSS');
}

async function verifyPage(files) {
  const blocked = /\bwx\s*\.\s*(?:request|downloadFile)\b|\bfetch\s*\(|\b(?:XMLHttpRequest|DecompressionStream|document|window)\b|\bnew\s+(?:Path2D|Image)\b/;
  for (const file of files.filter(file => file.endsWith('.js'))) {
    assert(!blocked.test(readFileSync(file, 'utf8')), 'Forbidden API in ' + relative(root, file));
  }
  const file = join(root, 'pages/index/index.js');
  let config;
  const context = vm.createContext({
    Page(value) { assert(!config); config = value; },
    require: createRequire(file), wx, setTimeout, clearTimeout, console
  });
  vm.runInContext(readFileSync(file, 'utf8'), context, { filename: file });
  assert(config);
  const markup = readFileSync(join(root, 'pages/index/index.wxml'), 'utf8');
  for (const match of markup.matchAll(/(?:bind|catch)[a-z]+="(\w+)"/g)) assert.equal(typeof config[match[1]], 'function', match[1]);
  assert.match(markup, /id="map-canvas".*disable-scroll="true"/);
  const settings = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8')).window;
  assert.deepEqual(settings, { navigationBarTitleText: '九域图志', navigationBarBackgroundColor: '#152331',
    navigationBarTextStyle: 'white', backgroundColor: '#0d2237' });

  const checkViewModel = value => {
    if (!value || typeof value !== 'object') return;
    assert(!ArrayBuffer.isView(value), 'raw packed coordinates passed to setData');
    for (const [key, child] of Object.entries(value)) {
      assert(!['atlas','regions','regionsIndex','rings','metrics','path','bundles'].includes(key), 'raw state field ' + key);
      checkViewModel(child);
    }
  };
  const page = {
    ...config, data: copy(config.data),
    setData(patch) {
      checkViewModel(patch);
      assert(JSON.stringify(patch).length < 64_000, 'expected a compact page patch');
      Object.assign(this.data, copy(patch));
    }
  };
  canvasNodes = [
    { node: mockCanvas().canvas, width: 390, height: 750, left: 0, top: 0 },
    { node: mockCanvas().canvas, width: 88, height: 76 }
  ];
  const tap = dataset => ({ currentTarget: { dataset } });
  assert(!reads.includes('catalog'), 'catalog is lazy');
  await page.boot();
  await tick();
  assert.equal(page.data.boot, '');
  assert.match(page.data.scale.text, /公里$/);
  assert.equal(page.data.selectionTitle, '北京市');
  page.openSearch();
  page.searchInput({ detail: { value: '440305' } });
  assert.equal(page.data.results[0].name, '南山区');
  page.selectResult(tap({ id: 440305 }));
  await page.store.syncRegionView();
  assert.equal(page.data.profile.title, '南山区');
  assert.equal(page.data.sheet, 'half');
  assert.equal(page.data.level, 'county');
  page.openSource(tap({ key: 'economy', level: 'county', id: 440305 }));
  assert.equal(page.data.source.title, '地区生产总值');
  page.copySource(tap({ id: page.data.source.sources[0].id }));
  assert(clipboard[0].startsWith('https://'));
  page.closeModal();
  page.toggleSheet();
  assert.equal(page.data.sheet, 'full');
  page.openRanking();
  assert.equal(page.data.panel, 'ranking');
  assert(page.data.ranking.covered > 0);
  page.openTheme(tap({ mode: 'ranking' }));
  assert(page.data.themeGroups.length >= 10);
  page.themeInput({ detail: { value: '平均受教育年限' } });
  assert.equal(page.data.themeItems[0].id, 'schooling');
  page.themeTap(tap({ key: 'schooling' }));
  assert.equal(page.data.activeLayer, 'schooling');
  page.bandTap(tap({ id: 3 }));
  assert.equal(page.data.legendBand, 3);
  page.clearBand();
  assert.equal(page.data.legendBand, null);
  page.previewTap();
  assert.deepEqual(copy(toasts[0]), { title: '将在下一阶段启用', icon: 'none' });
  page.openAbout();
  assert.equal(page.data.modal, 'about');
  await page.openCatalog();
  assert.equal(reads.filter(key => key === 'catalog').length, 1);
  assert(page.data.catalog.count > 50);
  const catalogId = page.data.catalog.items[0].id;
  page.catalogItemTap(tap({ id: catalogId }));
  assert.match(page.data.catalogItem.sha256, /^[a-f0-9]{64}$/);
  page.copyCatalogSource(tap({ id: catalogId, field: 'source' }));
  assert(clipboard[1].startsWith('https://'));
  page.closeModal();
  await page.openCatalog();
  assert.equal(reads.filter(key => key === 'catalog').length, 1);
  page.resetNational();
  assert.equal(page.data.level, 'province');
  assert.equal(page.data.sheet, 'collapsed');
  assert.equal(page.store.getRegion(110000).metrics.ds_fiscal_budgetExpenditureWan_2024_jurisdiction,8396.486);
  page.store.changeLevel('city');
  await page.store.syncRegionView();
  const lifeRanking=page.store.getRankingPage('ds_lifeexpectancy_lifeExpectancy_2020_birth',1,25);
  assert.equal(lifeRanking.rows[0].rank,25,'tie across a pagination boundary');
  assert.equal(lifeRanking.rows[0].value,81);
  page.store.changeLevel('province');
  const fiscalKey = 'ds_fiscal_taxRevenueWan_2024_government_level';
  await page.themeTap(tap({ key: fiscalKey }));
  assert.equal(page.store.level, 'province');
  page.store.changeLevel('county');
  await page.store.syncRegionView();
  assert.equal(page.store.getRegion(340802).metrics[fiscalKey], 216027);
  page.openSource(tap({ key: fiscalKey, level: 'county', id: 340802 }));
  assert.equal(page.data.source.sources[0].name, '安庆统计年鉴2025');
  assert.match(page.data.source.sources[0].owner, /迎江区列/);
  page.closeModal();
  const lifeKey = 'ds_lifeexpectancy_lifeExpectancy_2020_birth';
  await page.themeTap(tap({ key: lifeKey }));
  assert.equal(page.store.level, 'city');
  page.resetNational();
  await page.themeTap(tap({ key: lifeKey }));
  assert.equal(page.store.level, 'province');
  assert.equal(page.store.getRegion(330000).metrics[lifeKey], 80.19);
  assert(page.store.drillRegion(330000));
  await page.store.syncRegionView();
  assert.equal(page.store.level, 'city');
  assert.equal(page.store.getRegion(330100).metrics[lifeKey], 82.95);
  page.openSource(tap({ key: lifeKey, level: 'city', id: 330100 }));
  assert.match(page.data.source.note, /插值或外推/);
  page.copySource(tap({ id: page.data.source.sources[0].id }));
  assert.equal(clipboard.at(-1), 'https://doi.org/10.5281/zenodo.14747744');
  page.closeModal();
  page.openSearch();page.searchInput({detail:{value:'人均预期寿命'}});
  assert.equal(page.data.results.filter(r=>r.kind==='metric').length,1);
  page.selectResult(tap(page.data.results.find(r=>r.kind==='metric')));
  await page.openStudy(tap({id:330100}));
  for(const id of [320100,320500])await page.studyAction(tap({a:'insert',id}));
  assert.deepEqual(copy(page.data.study.rows.at(-1).cells),['4.21','5.43','4.09']);
  assert.equal(page.data.study.trend.lines.length,3);
  page.studySource(tap({key:lifeKey,id:320100,value:'83.88'}));assert.equal(page.data.modal,'source');
  page.closeModal();assert.equal(page.data.modal,'study');
  await page.copyStudyNote(tap({mode:'study'}));assert.match(clipboard.at(-1),/第四十版/);assert.match(clipboard.at(-1),/zenodo/);
  page.closeModal();page.resetNational();page.store.drillRegion(510000);page.store.changeLevel('county');
  await page.store.syncRegionView();
  await page.setLayer('ds_fiscal_budgetRevenueWan_2025_jurisdiction',{ranking:true});page.openRanking();
  assert.equal(page.data.ranking.covered,52);assert.equal(page.data.ranking.total,183);
  await page.rankStudyAction(tap({a:'best'}));assert.equal(page.data.ranking.covered,167);
  page.rankStudyAction(tap({a:'common'}));assert(page.data.ranking.ranked<=52&&page.data.ranking.ranked>0);
  await page.copyStudyNote(tap({}));assert.match(clipboard.at(-1),/各年共同样本/);
  page.openSearch();await page.thematic.ensure(['civil']);page.searchInput({detail:{value:'成都天府'}});
  const airport=page.data.results.find(r=>r.kind==='object');assert(airport);page.selectResult(tap(airport));
  assert.equal(page.data.modal,'feature');assert.match(page.data.feature.title,/天府/);
  console.log('PASS native search, three-city trends, common-sample fiscal ranking and cited notes');
  page.onUnload();
  console.log('PASS native page: offline API scan, WXML handlers, compact setData, map/search/profile/rank/theme/legend/preview flows and lazy catalog');
}

const reference = verifyRegistry();
await verifyStore(reference);
await verifyMap();
const files = subtreeFiles(root);
assert(files.reduce((total, file) => total + statSync(file).size, 0) <= 19_000_000,
  'Milestone 2 total package exceeds 19.00 MB');
await verifyPage(files);
verifyCompilers(files);
console.log('PASS Milestone 2 verification');
