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
const { createRegionStore, employmentGroups, employmentShare } = require('../miniprogram/utils/region-store');
const { indicatorValue } = require('../miniprogram/utils/format');
const terrainArt = require('../miniprogram/utils/art-terrain');
const cityArt = require('../miniprogram/utils/art-cities');
const { clearCaches } = require('../miniprogram/utils/art-sprites');
const { mapBoxesOverlap, strategyObjectVisible } = require('../miniprogram/utils/strategy-map');
const { createThematicController } = require('../miniprogram/utils/thematic/controller');
const { civilDisplayName, civilLayers } = require('../miniprogram/utils/thematic/civil');
const manifest = loader.getManifest();
const assetKeys = new Map(Object.entries(manifest.assets).map(([key, asset]) => [asset.path, key]));
const packs = new Set();
const reads = new Set();
const canvases = new Map();
const offscreens = new Map();
const frames = new Map();
const canvasMocks = new Set();
const tick = () => new Promise(resolve => setImmediate(resolve));
const event = (dataset = {}, value) => ({ currentTarget: { dataset }, detail: { value } });
const closeTo = (actual, expected, tolerance = 1e-6) =>
  assert(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
let clock = Date.now(), frameId = 0, patches = 0, largestPatch = 0;

globalThis.wx = {
  loadSubpackage({ name, success }) {
    packs.add(name);
    queueMicrotask(success);
  },
  getFileSystemManager: () => ({
    readCompressedFile,
      readFile({ filePath, success }) {
      const key = assetKeys.get(filePath);
      assert(key, 'bundled asset ' + filePath);
      const pack = manifest.assets[key].subpackage;
      if (pack) assert(packs.has(pack), 'load subpackage before reading ' + key);
      reads.add(key);
      const data = readFileSync(join(root, filePath));
      queueMicrotask(() => success({ data }));
    }
  }),
  getWindowInfo: () => ({ pixelRatio: 2 }),
  createSelectorQuery() {
    const selectors = [];
    return {
      select(id) { selectors.push(id); return this; },
      fields() { return this; },
      exec(callback) { queueMicrotask(() => callback(selectors.map(id => canvases.get(id)))); }
    };
  },
  showShareMenu({ menus }) { assert.deepEqual(Array.from(menus), ['shareAppMessage']); },
  showToast() {}
};

function finite(...coords) {
  for (const coordinate of coords) assert(Number.isFinite(coordinate), 'invalid canvas coordinate ' + coordinate);
}

// Record styles and visible primitives without retaining every vertex of large packed paths.
function mockCanvas(nativePaths = true, record = true) {
  const stack = [], fills = new Map(), strokes = new Map(), images = new Map(), text = [];
  let operations = 0, patterns = 0, pathLines = 0, pathArcs = 0;
  let dash = [];
  const paint = (map, style, observation) => {
    operations++;
    if (record) {
      const entry = map.get(style) ?? { count: 0 };
      map.set(style, { count: entry.count + 1, ...observation });
    }
  };
  const coordinates = (...args) => { finite(...args); operations++; };
  const ctx = {
    save() {
      const { fillStyle, strokeStyle, lineWidth, globalAlpha, shadowColor, shadowBlur, font } = ctx;
      stack.push({ style: { fillStyle, strokeStyle, lineWidth, globalAlpha, shadowColor, shadowBlur, font }, dash });
    },
    restore() {
      assert(stack.length, 'unmatched canvas restore');
      const previous = stack.pop();
      Object.assign(ctx, previous.style);
      dash = previous.dash;
    },
    beginPath() { pathLines = pathArcs = 0; },
    closePath() {},
    lineTo(...args) { coordinates(...args); pathLines++; },
    arc(...args) { coordinates(...args); pathArcs++; },
    setLineDash(values) { finite(...values); dash = Array.from(values); },
    fill() { paint(fills, ctx.fillStyle); },
    fillRect(...args) { finite(...args); paint(fills, ctx.fillStyle); },
    stroke() { paint(strokes, ctx.strokeStyle, { width: ctx.lineWidth, dash, lines: pathLines, arcs: pathArcs }); },
    clip() { operations++; },
    drawImage(image, ...args) { finite(...args); paint(images, image); },
    fillText(value, ...args) {
      coordinates(...args);
      if (record) text.push({ value: String(value), x: args[0], y: args[1], color: ctx.fillStyle });
    },
    strokeText(value, ...args) { coordinates(...args); },
    measureText(value) { return { width: Array.from(String(value)).length * 7 }; },
    createLinearGradient(...args) { finite(...args); return { addColorStop(offset) { finite(offset); } }; },
    createRadialGradient(...args) { return ctx.createLinearGradient(...args); },
    createPattern(image, repetition) {
      assert(offscreens.has(image));
      assert.equal(repetition, 'repeat');
      patterns++;
      return { setTransform(matrix) { finite(...Object.values(matrix)); } };
    }
  };
  for (const name of ['setTransform', 'translate', 'scale', 'rotate', 'moveTo', 'rect', 'ellipse',
    'quadraticCurveTo', 'bezierCurveTo', 'strokeRect', 'clearRect']) ctx[name] = coordinates;
  const canvas = {
    getContext: () => ctx,
    createImage: () => ({ set src(_) { queueMicrotask(() => this.onload?.()); } }),
    requestAnimationFrame(callback) { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame(id) { frames.delete(id); }
  };
  if (nativePaths) canvas.createPath2D = () => ({ moveTo: finite, lineTo: finite, closePath() {} });
  const mock = {
    canvas, ctx, fills, strokes, images, text, operations: () => operations, patterns: () => patterns,
    depth: () => stack.length,
    reset() { fills.clear(); strokes.clear(); images.clear(); text.length = 0; }
  };
  if (record) canvasMocks.add(mock);
  return mock;
}

function render(engine, mock, draw = () => engine.draw()) {
  mock.reset();
  const before = mock.operations();
  draw();
  assert(mock.operations() > before, `${engine.layer} draws on the main canvas`);
  assert.equal(mock.depth(), 0, `${engine.layer} leaves the canvas stack balanced`);
}

function plainView(value, field) {
  if (value == null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    assert(Number.isFinite(value), field + ' contains a non-finite number');
    return;
  }
  assert.equal(typeof value, 'object', field + ' is not view data');
  const prototype = Object.getPrototypeOf(value);
  assert(Array.isArray(value) || prototype === null ||
    (Object.getPrototypeOf(prototype) === null && prototype.constructor?.name === 'Object'),
  field + ' is not a plain object');
  for (const [key, item] of Object.entries(value)) {
    assert(!['atlas', 'regions', 'rings', 'metrics', 'path', 'bundles', 'segments', 'parts'].includes(key),
      field + ' exposes raw data through ' + key);
    plainView(item, field + '.' + key);
  }
}

async function flushFrames() {
  for (let i = 0; i < 20; i++) {
    await tick();
    if (!frames.size) return;
    clock += 100;
    for (const id of [...frames.keys()]) {
      const callback = frames.get(id);
      frames.delete(id);
      callback?.();
    }
  }
  assert.fail('map animation did not settle');
}

async function createPage(query = {}) {
  for (const [id, width, height] of [['#map-canvas', 390, 750], ['#south-canvas', 86, 76], ['#scatter-canvas', 350, 180]]) {
    const mock = mockCanvas();
    canvases.set(id, { node: mock.canvas, width, height, left: 5, top: 7, mock });
  }
  const file = join(root, 'pages/index/index.js');
  let config;
  vm.runInNewContext(readFileSync(file, 'utf8'), {
    require: createRequire(file), wx, Page(value) { config = value; }, setTimeout, clearTimeout, console
  }, { filename: file });
  const page = {
    ...config,
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch, callback) {
      plainView(patch, 'setData');
      const bytes = Buffer.byteLength(JSON.stringify(patch));
      assert(bytes < 64_000, 'setData patch reached ' + bytes + ' bytes (' + Object.keys(patch).join(', ') + ')');
      patches++;
      largestPatch = Math.max(largestPatch, bytes);
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        const property = parts.pop();
        const target = parts.reduce((parent, part) => parent[part], this.data);
        target[property] = value;
      }
      callback?.();
    }
  };
  page.onLoad(query);
  clock = Math.max(clock, Date.now());
  await page.onReady();
  assert.equal(page.data.bootFailed, false, 'offline page boots');
  page.engine.clock = () => clock;
  await flushFrames();
  return { page, engine: page.engine, map: canvases.get('#map-canvas').mock };
}

function assertMapCentered(engine, x, y, sheetOpen = true) {
  const point = engine.screenAt(x, y);
  closeTo(point.x, engine.view.width / 2);
  closeTo(point.y, engine.view.height * (sheetOpen && engine.view.width <= 850 ? .225 : .47));
}

function centerAtZoom(engine, x, y, zoom) {
  engine.centerAt(x, y, engine.view.min * zoom);
  closeTo(engine.view.scale / engine.view.min, zoom);
}

const [atlas, index, bundles] = await Promise.all(['atlas', 'regions-index', 'indicator-bundles'].map(loader.loadAsset));

async function verifyStrategyMap() {
  const cells = [
    ['water', [0, 1, 0, 0, 0, 49, 1, 8]],
    ['fields', [100, 1, 0, 24, 0, 0, 1, 2]],
    ['broadleaf', [200, 1, 38, 0, 0, 0, 1, 1]],
    ['pine', [1600, 1, 38, 0, 0, 0, 1, 1]],
    ['sand', [200, 1, 11, 11, 0, 0, 1, 3], 500],
    ['rock', [2400, 1, 0, 0, 0, 0, 1, 15]],
    ['snow', [4000, 1, 0, 0, 0, 0, 1, 15]],
    ['town', [100, 1, 0, 0, 28, 0, 1, 4]],
    ['grass', [200, 1, 0, 0, 0, 0, 1, 3]],
    ['unknown', [null, 0, 0, 0, 0, 0, 0, 0]]
  ];
  for (const [expected, cell, x = 650] of cells) {
    assert.equal(terrainArt.classify([0, 0, ...cell], x, 350), expected);
  }

  const store = createRegionStore().initialize(atlas, index, bundles);
  const mock = mockCanvas(false);
  const { canvas, ctx } = mock;
  const engine = new MapEngine(canvas, atlas, store);
  engine.resize(820, 800, 1);
  const controller = createThematicController(engine);
  const { strategyMap } = controller;
  const original = strategyMap.cities.size;
  assert(original > 0 && original <= atlas.cities.length);
  assert([...strategyMap.cities.values()].every(city => city.original));
  render(engine, mock);
  await controller.ensure(['hex-terrain', 'city-industry-blocks']);
  assert(reads.has('hex-terrain') && engine.hexTerrainData === controller.asset('hex-terrain'));
  assert(!reads.has('civil') && !controller.asset('civil'), 'civil stays lazy at 1× on terrain');
  assert(strategyMap.cities.size >= 330 && strategyMap.cities.size > original);
  for (const id of [110000, 120000, 310000, 500000]) assert(strategyMap.cities.has(id), 'municipality ' + id);

  await verifyCivil({ engine, mock, controller });
  engine.fit();

  const beijing = strategyMap.cities.get(110000);
  const position = [beijing.x, beijing.y];
  assert.equal(cityArt.tier(beijing), 4);
  const flagModes = new Set();
  const hitTypes = new Set();
  function verifyFlags() {
    const { flags, visibleHeight } = strategyMap;
    assert(flags.some(flag => flag.design), 'brass banners are placed');
    assert(flags.some(flag => !flag.design), 'unlabeled city dots are placed');
    assert(mock.fills.has('#fbe8a74b') && mock.fills.has('#d6ac65'), 'banner trim and brass dots are drawn');
    for (const [i, flag] of flags.entries()) {
      assert(flag.left >= 0 && flag.right <= engine.view.width && flag.top >= 0 && flag.bottom <= visibleHeight);
      assert(!flags.slice(i + 1).some(other => mapBoxesOverlap(flag, other)), 'city markers overlap');
      if (flag.design) {
        flagModes.add(flag.design.items.length ? 'yield' : flag.design.full ? 'full' : 'compact');
        const center = { x: (flag.left + flag.right) / 2, y: (flag.top + flag.bottom) / 2 };
        const hit = strategyMap.hitFlag(center);
        assert.equal(hit?.region.id, flag.city.region.id);
        assert.equal(hit.type, flag.city.index == null ? 'region' : 'city');
        if (hit.type === 'region') assert.equal(hit.isStrategyCity, true);
        hitTypes.add(hit.type);
      }
    }
  }
  for (const [zoom, spacing] of [[1, 150], [5, 50], [16, 15]]) {
    if (zoom > 1) centerAtZoom(engine, ...position, zoom);
    render(engine, mock);
    assert.equal(engine.terrainScene?.level.spacingKm, spacing);
    assert(engine.terrainScene.cells.length > 0);
    assert.equal(engine.terrainSurface, null, 'terrain draws directly without offscreen support');
    assert(mock.fills.has(terrainArt.biomeColor('unknown')), '4X terrain background drawn');
    assert(mock.strokes.has('#f7e9b233'), '4X hex edges drawn');
    assert.equal(mock.images.size, 0);
    if (zoom < 16) verifyFlags();
  }
  assert.deepEqual([...flagModes].sort(), ['compact', 'full', 'yield']);
  assert.deepEqual([...hitTypes].sort(), ['city', 'region']);

  // Isolate the two city passes to distinguish courtyard artwork from ordinary towns and suburbs.
  centerAtZoom(engine, ...position, 1.49);
  mock.reset();
  strategyMap.drawCities(ctx, 'overBorders');
  assert(!mock.fills.has('#e8d7aa'));
  centerAtZoom(engine, ...position, 1.6);
  render(engine, mock);
  assert(mock.fills.has('#e8d7aa') && mock.fills.has('#e1ca94'), 'Beijing palace and courtyard at city tile zoom');
  assert(cityArt.rise(beijing, engine.view, true) > 0);
  assert.equal(cityArt.rise(beijing, engine.view, false), 0);
  centerAtZoom(engine, ...position, 16);
  render(engine, mock);
  assert(engine.terrainScene.cells.some(cell => cell.built >= 12 && cell.clipPct >= 24));
  mock.reset();
  strategyMap.drawCities(ctx, 'underBorders');
  assert(mock.fills.has('#ddcda4') && !mock.fills.has('#e8d7aa'), 'built hexes draw suburb tiles');
  assert.equal(mock.depth(), 0);

  clearCaches();
  wx.createOffscreenCanvas = ({ type, width, height }) => {
    assert.equal(type, '2d');
    assert(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0);
    const brush = mockCanvas(false, false);
    offscreens.set(brush.canvas, brush);
    return brush.canvas;
  };
  try {
    render(engine, mock);
    const surface = engine.terrainSurface?.image;
    assert(offscreens.has(surface) && mock.images.has(surface), 'draw uses an offscreen terrain surface');
    assert(offscreens.get(surface).patterns() > 0, 'offscreen surface uses repeating terrain textures');
    assert([...mock.images.keys()].some(image => image !== surface && offscreens.has(image)), 'cached sprites are composited');
    const allocations = offscreens.size;
    render(engine, mock);
    assert.equal(engine.terrainSurface.image, surface, 'same view reuses terrain surface');
    assert.equal(offscreens.size, allocations, 'same view reuses sprite and pattern caches');
    for (const brush of offscreens.values()) assert.equal(brush.depth(), 0, 'offscreen stack');
  } finally {
    delete wx.createOffscreenCanvas;
    clearCaches();
    offscreens.clear();
    engine.setHexTerrainData(null);
    engine.setHexTerrainData(controller.asset('hex-terrain'));
  }
  console.log('PASS 4X biomes and terrain tiers, direct and cached canvases, Beijing palace and suburbs, strategy banners and hits');
  return { engine, mock, controller };
}

async function verifyCivil({ engine, mock, controller }) {
  const point = controller.strategyMap.cities.get(110000);
  const zoomTo = (zoom, [x, y] = [point.x, point.y]) => {
    centerAtZoom(engine, x, y, zoom);
    render(engine, mock);
  };
  const objects = () => controller.getObjectsView();
  const toggles = () => objects().toggles.map(item => item.id);
  const enabled = id => objects().toggles.find(item => item.id === id).enabled;
  const kinds = ['heritage', 'park', 'road', 'rail', 'air', 'port', 'university'];
  const thresholds = [1.3, 1.3, 1.7, 1.7, 2.5, 2.5, 4];
  const roadStrokes = ['#3b2e1c', '#ede3c4'];
  const railStrokes = ['#352b25', '#d8ccb0', '#41362c', '#2c241b'];

  zoomTo(1.29);
  assert.equal(reads.has('civil'), false);
  assert.equal(objects().loading, false);
  zoomTo(1.3);
  assert.equal(objects().loading, true, 'drawing at 1.3× requests civil data');
  await controller.ensure(['civil']);
  const data = controller.asset('civil');
  assert(data?.points.length && reads.has('civil'));
  assert.deepEqual(toggles(), ['cities', ...Object.keys(civilLayers)]);
  const baselineToggles = toggles();
  assert.equal(baselineToggles.length, 10);
  for (const zoom of [1, 1.29, 1.3, 1.69, 1.7, 2.49, 2.5, 3.99, 4]) {
    zoomTo(zoom);
    assert.deepEqual(kinds.map(enabled), thresholds.map(threshold => zoom >= threshold), 'auto layers at ' + zoom);
    if (zoom < 1.7) {
      assert([...roadStrokes, ...railStrokes].every(color => !mock.strokes.has(color)));
    } else {
      assert(roadStrokes.every(color => mock.strokes.has(color)), 'dual-stroke roads');
      assert(mock.strokes.get(roadStrokes[0]).width > mock.strokes.get(roadStrokes[1]).width);
      assert(railStrokes.every(color => mock.strokes.has(color)), 'rail bed and sleepers');
      assert.equal(mock.strokes.get('#2c241b').dash.length, 2, 'sleepers are dashed');
    }
  }
  const action = (type, id) => controller.handleAction(type, { id });
  action('objectToggle', 'cities');
  for (const [kind, major, minor] of [
    ['air', data.points.find(item => item.id === 'air-PVG'), { weight: 1e7 - 1 }],
    ['port', data.points.find(item => item.name === '营口港'), { metrics: { cargo_tonnes: 1e7 - 1 } }]
  ]) {
    assert(major, 'bundled major ' + kind);
    const state = { active: new Set(), disabled: new Set(), hiddenAll: false };
    for (const [zoom, majorVisible, minorVisible] of [[2.49, false, false], [2.5, true, false], [4, true, true]]) {
      zoomTo(zoom, major.position);
      assert.equal(strategyObjectVisible(engine, kind, major, state), majorVisible);
      assert.equal(strategyObjectVisible(engine, kind, minor, state), minorVisible);
      if (zoom < 4) {
        const screen = engine.screenAt(...major.position);
        assert.equal(engine.hitTest(screen.x, screen.y)?.hit?.raw?.id === major.id, majorVisible,
          'major ' + kind + ' marker hit at ' + zoom);
      }
    }
  }
  for (const [kind, name, translated] of [
    ['power', 'Three Gorges Dam', '三峡水电站'],
    ['station', 'Beijing West Station', '北京西站'],
    ['heritage', 'The Grand Canal', '中国大运河']
  ]) assert.equal(civilDisplayName({ kind, name }), translated);

  const park = data.points.find(item => item.id === 'park-sanjiangyuan');
  assert(park);
  const plaques = () => mock.text.filter(label => label.color === '#ffeac0');
  zoomTo(2.19, park.position);
  assert.equal(plaques().length, 0);
  zoomTo(2.2, park.position);
  assert(plaques().length && mock.fills.has('#c8a764'), 'wonder plaques visible at 2.2×');
  const plaque = plaques().find(label => label.value === park.name);
  assert(plaque, 'national park has a name plaque');
  const hit = engine.hitTest(plaque.x, plaque.y);
  assert.equal(hit?.hit?.kind, 'civil');
  assert(['heritage', 'park'].includes(hit.hit.raw.kind));
  assert.equal(civilDisplayName(hit.hit.raw), plaque.value);
  const marker = engine.screenAt(...hit.hit.raw.position);
  assert(Math.hypot(plaque.x - marker.x, plaque.y - marker.y) > 13.2, 'plaque is hit outside the icon radius');

  const wonderKind = hit.hit.raw.kind;
  await action('objectToggle', wonderKind);
  assert.equal(enabled(wonderKind), false);
  zoomTo(2.201, park.position);
  assert.equal(enabled(wonderKind), false, 'disabled layer stays off across zoom changes');
  assert(!plaques().some(label => label.value === plaque.value), 'disabled wonder stops drawing');
  await action('objectToggle', 'road');
  zoomTo(4);
  assert.equal(enabled('road'), false);
  assert(roadStrokes.every(color => !mock.strokes.has(color)));
  await action('objectToggle', wonderKind);
  await action('objectToggle', 'road');
  action('objectToggle', 'cities');
  for (const kind of Object.keys(civilLayers)) if (!enabled(kind)) await action('objectToggle', kind);
  assert(objects().toggles.every(item => item.enabled));
  await action('objectToggle', 'rail');
  const visibility = objects().toggles.map(item => item.enabled);

  action('toggleHideAll');
  zoomTo(4);
  assert.equal(objects().hiddenAll, true);
  assert.deepEqual(toggles(), baselineToggles, 'hide-all retains all 10 controls');
  assert(objects().toggles.every(item => !item.enabled));
  assert.equal(controller.strategyMap.flags.length, 0);
  assert(!mock.fills.has('#e8d7aa'), 'Beijing palace tile also hides');
  assert.equal(plaques().length, 0);
  assert([...roadStrokes, ...railStrokes].every(color => !mock.strokes.has(color)));
  assert(!mock.fills.has('#040a13bd'), 'no facility medallions are rendered');
  action('toggleHideAll');
  zoomTo(4);
  assert.equal(objects().hiddenAll, false);
  assert.deepEqual(objects().toggles.map(item => item.enabled), visibility, 'restores previous object visibility');
  assert(controller.strategyMap.flags.length && mock.fills.has('#e8d7aa'));
  assert(roadStrokes.every(color => mock.strokes.has(color)));
  assert(railStrokes.every(color => !mock.strokes.has(color)));
  console.log('PASS lazy civil data and zoom thresholds, roads and rail sleepers, names, wonder plaques and facility toggles');
}

function assertSettlementFocus(page, engine, map, draw, settlement) {
  assert(settlement?.parts.length);
  const [left, top, right, bottom] = settlement.bounds;
  assertMapCentered(engine, (left + right) / 2, (top + bottom) / 2);
  render(engine, map, draw);
  const outline = map.strokes.get('#9fe1cd');
  assert(outline?.dash.length === 2, 'focused settlement has a dashed teal outline');
  assert(map.fills.has('#75d5bd48'));
}

async function verifyCityView({ page, engine, map }) {
  const markup = readFileSync(join(root, 'pages/index/index.wxml'), 'utf8');
  assert.match(markup, /<view wx:if="\{\{cityFocus\}\}" class="city-focus-pill">\s*<text>[^<]*\{\{cityFocus\.name\}\}/);
  assert.match(markup, /<button[^>]*bindtap="exitCityView"/);
  const draw = () => page.drawMap();
  const cityTab = value => page.cityControl(event({ id: 'tab', value }));
  const city = () => page.data.cityView;
  const profile = () => page.data.profile;
  const archive = id => profile().cityArchive.find(group => group.id === id);
  const select = id => page.regionTap(event({ id }));
  const focus = ({ kind, id }) => page.focusCitySite(event({ kind, id }));

  select(330100);
  assert.equal(profile().title, '杭州市');
  assert.equal(profile().canOpenCityView, true);
  assert.equal(profile().citySignature.short, '信息技术服务');
  closeTo(Number(profile().citySignature.quotientText.match(/[\d.]+/)[0]), 3.47, .01);
  assert(profile().similarCities.some(item => item.id === 320100));
  assert.deepEqual(profile().cityArchive.map(({ title, open }) => [title, open]), [['地图设施', false], ['模型聚居区', false]]);
  for (const id of ['facility', 'settlement']) {
    await page.cityArchiveToggle(event({ id }));
    assert(archive(id).open && archive(id).rows.length > 0 && !archive(id).error);
    assert(archive(id).rows.every(row => row.kind === id));
  }
  focus(archive('settlement').rows[0]);
  await flushFrames();
  assert(archive('settlement').rows[0].active);
  assertSettlementFocus(page, engine, map, draw, page.thematic.cityView.archive.settlement);
  for (const id of ['facility', 'settlement']) {
    await page.cityArchiveToggle(event({ id }));
    assert.equal(archive(id).open, false);
    assert.equal(archive(id).rows.length, 0);
  }
  render(engine, map, draw);
  assert(!map.strokes.has('#9fe1cd'), 'collapse clears settlement highlight');

  page.cityPeerArchive(event({ id: 320100 }));
  assert.equal(profile().title, '南京市');
  assert.deepEqual(profile().cityBack, { id: 330100, name: '杭州市' });
  page.cityPeerArchive(event({ id: profile().cityBack.id, back: true }));
  assert.equal(profile().title, '杭州市');
  assert.equal(profile().cityBack, null);

  let share;
  for (const [id, name] of [[330100, '杭州市'], [110000, '北京市']]) {
    select(id);
    await page.launchCityView(event({ id }));
    await flushFrames();
    assert.equal(page.data.panel, 'cityView');
    assert.deepEqual({ ...page.data.cityFocus }, { id, name });
    assert.equal(city().id, id);
    assert.equal(city().name, name);
    assert(city().crest && city().archetype);
    assert(!city().statisticsLoading && !city().statisticsError);
    if (id === 110000) assert.equal(city().subtitle, '直辖市');
    assert.deepEqual(city().tabs.map(tab => tab.id), ['citizens', 'districts', 'economy', 'sites', 'compare']);
    assert.deepEqual(city().ranks.map(rank => rank.key), ['population', 'gdp', 'perCapita', 'growth']);
    assert(city().ranks.every(rank => rank.rank >= 1 && rank.rank <= rank.total &&
      rank.formatted && rank.year && ['gold', 'silver', 'bronze'].includes(rank.tier)));

    assert.equal(city().tab, 'citizens');
    assert.equal(city().kpis.length, 4);
    assert(city().kpis.every(card => /^[▲▼≈]$/.test(card.arrow) && /城市中位 .+/.test(card.medianText)));
    assert(city().standout?.title && city().standout.note);
    assert.deepEqual(city().composition.map(card => [card.id, card.slots.length]), [
      ['occupation', 20], ['age', 12], ['education', 12]
    ]);
    for (const card of city().composition) closeTo(card.stripes.reduce((total, item) => total + item.width, 0), 100);

    cityTab('districts');
    assert(city().specialists.length > 0 && city().specialists.every(row => row.specialized));
    assert.equal(city().industries.length, 20);
    assert(city().industries.every(row => /^×[\d.]+$/.test(row.quotientText) && row.baselineShare.endsWith('%')));
    assert.equal(new Set(city().industries.map(row => row.id)).size, 20);

    cityTab('economy');
    assert.deepEqual(city().kpis.map(card => card.key), ['gdp', 'perCapita']);
    assert(city().kpis.every(card => card.year && /^同年城市中位 .+/.test(card.medianText)));
    assert.deepEqual(city().censusHistory.rows.map(row => row.year), [2010, 2020]);
    assert(city().censusHistory.growth);
    assert.equal(city().livingKpis.length, 9);
    assert(city().livingKpis.some(card => card.formatted !== '暂无数据'));

    cityTab('sites');
    assert(!city().loading && !city().error);
    assert.deepEqual(city().groups.map(group => group.id), ['heritage', 'transport', 'university', 'utility', 'settlements']);
    const facility = city().groups.find(group => group.id !== 'settlements' && group.rows.length).rows[0];
    focus(facility);
    assert.equal(page.data.modal, 'feature');
    assert.equal(page.data.feature.title, facility.name);
    assert(page.data.feature.lines.length);
    const item = page.thematic.asset('civil').points.find(point => point.id === facility.id);
    assertMapCentered(engine, ...item.position);
    page.closeModal();
    const settlement = city().groups.at(-1).rows[0];
    assert.match(settlement.note, /^2025 年/);
    focus(settlement);
    await flushFrames();
    assert(city().groups.at(-1).rows[0].active);
    assertSettlementFocus(page, engine, map, draw, page.thematic.strategyMap.cityView.settlement);
    assert(map.fills.has('#08172c69') && map.strokes.has('#ffecb0'), 'city focus draws shaded mask and boundary');

    cityTab('compare');
    assert(city().peers.length);
    assert(city().peers.some(peer => peer.active));
    for (const query of ['南京', '320100']) {
      page.cityControl(event({ id: 'peerQuery' }, query));
      assert.equal(city().peerQuery, query);
      assert(city().peerMatches.some(peer => peer.id === 320100));
    }
    page.cityControl(event({ id: 'peer', value: 320100 }));
    assert.equal(city().peer.id, 320100);
    assert.deepEqual(city().table.map(row => row.key), [
      'population', 'gdp', 'perCapita', 'growth', 'schooling', 'urban', 'manufacturing', 'knowledgeJobs', 'specialties'
    ]);
    assert(city().table.every(row => row.local && row.peer));
    if (id === 330100) share = page.onShareAppMessage().path;
    await page.launchCityView(event({ id: city().peer.id, from: id }));
    assert.equal(city().id, 320100);
    assert.equal(city().tab, 'compare');
    assert.equal(city().peer.id, id);
    page.exitCityView();
    assert.equal(page.data.panel, 'details');
    assert.equal(page.data.cityFocus, null);
    assert.equal(profile().title, '南京市');
    render(engine, map, draw);
    assert(!map.fills.has('#08172c69'));
  }
  console.log('PASS linked city archive and all five tabs for Hangzhou and Beijing, facility detail and settlement focus');
  return share;
}

function assertStack(stripes, length) {
  if (length != null) assert.equal(stripes.length, length);
  assert(stripes.every(item => item.name && item.width >= 0 && item.width <= 100 && item.percent.endsWith('%')));
  closeTo(stripes.reduce((total, item) => total + item.width, 0), 100);
}

function assertNextPage(before, after) {
  assert(before.pages > 1 && before.rows.length > 0);
  assert.equal(after.page, before.page + 1);
  assert(after.rows.length && after.rows.every(row => !before.rows.some(previous => previous.id === row.id)));
}

async function verifyAdvisors({ page, engine, map }) {
  page.resetNational();
  await page.openAdvisors();
  const explorer = () => page.data.explorer;
  const chart = id => explorer().advisorCharts.find(chart => chart.id === id);
  const card = id => explorer().cards.find(card => card.id === id);
  const action = (action, payload) => page.thematicAction(event({ action, ...payload }));
  const control = (id, value) => action('advisorControl', { id, value });
  async function topic(value) {
    await action('explorerControl', { id: 'topic', value });
    if (value !== 'explorer') {
      assert.equal(explorer().topic, value);
      assert.equal(explorer().mode, 'dashboard');
      assert(explorer().advisorRail.find(advisor => advisor.id === value).active);
      assert(!explorer().loading && !explorer().error);
    }
  }
  assert.equal(page.data.panel, 'explorer');
  assert.equal(explorer().topic, 'council');
  assert.deepEqual(explorer().advisorDirectory.map(({ id, role }) => [id, role]), [
    ['people', '司徒'], ['economy', '计相'], ['living', '府尹'], ['facilities', '通商令'],
    ['resources', '工部尚书'], ['land', '舆图总管'], ['culture', '太史令'], ['explorer', '制图师']
  ]);
  assert(explorer().advisorDirectory.every(advisor => advisor.name && advisor.blurb));

  await topic('people');
  page.switchLevel(event({ level: 'city' }));
  const distribution = chart('population');
  assert.equal(distribution.bars.length, 12);
  assert.equal(distribution.bars.reduce((sum, bin) => sum + bin.count, 0),
    page.store.visible.filter(region => Number.isFinite(region.metrics.pop)).length);
  const { rising, falling } = chart('movers');
  assert(rising.length && rising.every(row => row.regionId && !row.negative));
  assert(falling.length && falling.every(row => row.regionId && row.negative));
  for (const label of ['中位数', '中间一半', '最小值']) assert(card('population').lines.some(line => line.label === label));

  page.switchLevel(event({ level: 'province' }));
  render(engine, map, () => page.drawMap());
  const region = page.store.getRegion(510000);
  const point = engine.screenAt(region.x, region.y);
  assert.equal(engine.hitTest(point.x, point.y)?.region.id, region.id);
  page.touchStart({ touches: [point] });
  page.touchEnd({ touches: [], changedTouches: [point] });
  assert.equal(page.data.panel, 'explorer');
  assert.equal(page.store.selectedRegion().id, region.id);
  assert.equal(explorer().advisorRegionId, region.id);
  const population = page.store.visible.filter(row => Number.isFinite(row.metrics.pop));
  const rank = 1 + population.filter(row => row.metrics.pop > region.metrics.pop).length;
  assert(explorer().advisorEcho.startsWith('地图选中 · 四川省 · '));
  assert(explorer().advisorEcho.endsWith('#' + rank + ' / ' + population.length));
  render(engine, map, () => page.drawMap());
  assert(map.fills.has('#ffdb7b32') && map.strokes.has('#ffdc83'), 'map taps draw an advisor region highlight');

  await topic('economy');
  assertStack(chart('employment').stripes, 4);
  assert.equal(chart('gdp').rows.length, 5);
  assert(chart('gdp').rows.every(row => row.regionId));
  assert(card('agricultureJobs').lines.length && card('knowledgeJobs').lines.length);
  const share = page.onShareAppMessage().path;

  await topic('living');
  const income = chart('income');
  assert.match(income.note, /城乡均有记录.+中位数/);
  assert.deepEqual(income.rows.map(row => row.name), ['城镇居民', '农村居民']);
  assert(income.rows.every(row => row.width > 0 && row.formatted));
  const paired = page.store.visible.filter(region => ['incomeUrban', 'incomeRural'].every(key =>
    Number.isFinite(region.metrics[page.registry.indicatorSpecs[key].property])));
  const medians = ['incomeUrban', 'incomeRural'].map(key => {
    const values = paired.map(region => region.metrics[page.registry.indicatorSpecs[key].property]).sort((a, b) => a - b);
    const mid = (values.length - 1) / 2;
    return (values[Math.floor(mid)] + values[Math.ceil(mid)]) / 2;
  });
  for (const [index, row] of income.rows.entries()) closeTo(row.width, medians[index] / Math.max(...medians) * 100);

  await topic('facilities');
  const civil = page.thematic.asset('civil');
  assert.equal(chart('counts').rows.length, 7);
  for (const row of chart('counts').rows) {
    assert.equal(Number(row.formatted.replace(/[^0-9]/g, '')), civil.points.filter(item => item.kind === row.id).length);
  }
  for (const [id, length] of [['air', 3], ['port', 3], ['railHubs', 5]]) {
    const { rows } = chart(id);
    assert.equal(rows.length, length);
    assert(rows.every((row, i) => (row.objectId || row.regionId) && row.formatted && (!i || row.width <= rows[i - 1].width)));
  }
  assert(!chart('stations').open && !chart('stations').rows.length && chart('stations').count > 16);
  control('stationsOpen');
  const stations = chart('stations');
  assert(stations.open && stations.rows.length === 16);
  control('stationPage', 1);
  assertNextPage(stations, chart('stations'));
  control('stationsOpen');
  assert(!chart('stations').open && !chart('stations').rows.length);

  await topic('resources');
  const fuels = chart('fuelStack').stripes;
  assert(fuels.length > 1);
  assertStack(fuels);
  assert.equal(chart('powerLeaders').rows.length, 5);
  assert(chart('powerLeaders').rows.every(row => row.objectId && row.formatted.includes('兆瓦')));
  assert(card('crop').lines.length && card('mining').lines.length);

  await topic('land');
  const land = chart('cover');
  assert.match(land.note, /面积加权/);
  assertStack(land.stripes, 5);
  assert.deepEqual(land.stripes.map(item => item.name), ['林地', '耕地', '城市用地', '水面', '其他地表']);
  const totals = [0, 0, 0, 0];
  let area = 0;
  for (const region of page.store.visible) {
    const value = key => region.metrics[page.registry.indicatorSpecs[key].property];
    const covers = ['forest', 'cropland', 'built', 'watercover'].map(value);
    if (!(value('area') > 0) || !covers.every(Number.isFinite)) continue;
    area += value('area');
    covers.forEach((percent, i) => { totals[i] += value('area') * percent / 100; });
  }
  totals.push(Math.max(0, area - totals.reduce((sum, part) => sum + part, 0)));
  land.stripes.forEach((stripe, i) => closeTo(stripe.width, totals[i] / area * 100));

  await topic('culture');
  assert.deepEqual(chart('culture').tabs.map(tab => tab.id), ['heritage', 'park', 'university']);
  for (const value of ['heritage', 'park', 'university']) {
    control('culture', value);
    const directory = chart('culture');
    assert.equal(directory.page, 0);
    assert.equal(directory.tabs.find(tab => tab.active).id, value);
    assert(directory.rows.length);
    assert(directory.rows.every(row => civil.points.some(item => item.id === row.objectId && item.kind === value)));
    if (value === 'heritage') {
      control('culturePage', 1);
      assertNextPage(directory, chart('culture'));
    }
  }
  const facility = chart('culture').rows[0];
  await action('advisorObject', { id: facility.objectId, locate: true });
  assert.equal(page.data.modal, 'feature');
  assert.equal(page.data.feature.title, facility.name);
  assert.equal(explorer().advisorObjectId, facility.objectId);
  assertMapCentered(engine, ...civil.points.find(point => point.id === facility.objectId).position);
  render(engine, map, () => page.drawMap());
  const reticle = map.strokes.get('#ffe291');
  assert(reticle?.arcs === 1 && reticle.lines === 4, 'advisor draws a ring and four crosshair ticks');
  page.closeModal();

  await topic('explorer');
  await flushFrames();
  assert.equal(explorer().mode, 'compare');
  assert(explorer().rows.length > 0 && canvases.get('#scatter-canvas').mock.operations() > 0);
  console.log('PASS eight advisors, charts and directories, map rank echo, gold outline and facility crosshair');
  return share;
}

async function verifyNationalReport({ page, engine }) {
  page.resetNational();
  const indicators = new Map(page.data.nationalIndicators.map(item => [item.id, item.value]));
  assert.deepEqual([...indicators.keys()], ['population', 'economy', 'agricultureJobs', 'manufacturing', 'knowledgeJobs', 'provinces']);
  assert.equal(indicators.get('population'), '14.12 亿');
  assert.equal(indicators.get('economy'), '134.81 万亿元');
  assert.equal(indicators.get('provinces'), '34');
  const { nationalIndustry, sample } = page.store.censusProfile;
  for (const key of ['agricultureJobs', 'manufacturing', 'knowledgeJobs']) {
    const value = employmentShare(nationalIndustry, sample, employmentGroups[key]);
    assert(value > 0 && value < 100);
    assert.match(indicators.get(key), /%$/);
    assert.equal(indicators.get(key), indicatorValue(value, page.registry.indicatorSpecs[key], true));
  }

  const open = () => page.nationalTap(event({ key: 'population' }));
  const report = () => page.data.nationalReport;
  const control = (id, value) => page.reportControl(event({ id, value }));
  await open();
  assert.equal(page.data.panel, 'ranking');
  assert.equal(engine.layer, 'population');
  assert.equal(report().key, 'population');
  assert.equal(report().total, indicators.get('population'));
  assert.equal(report().scope, 'province');
  assert.equal(report().mode, 'size');
  const province = report().groups[0].rows[0];

  await control('scope', 'city');
  assert.equal(report().scope, 'city');
  assert.equal(report().mode, 'size');
  assert(!report().loading && !report().error);
  const city = report().groups[0].rows[0];
  assert.notEqual(city.id, province.id);
  await control('mode', 'growth');
  assert.equal(report().mode, 'growth');
  assert.match(report().coverage, /2010–2020/);
  assert(report().growthSource && report().groups.every(group => group.rows.length));
  assert(report().groups[0].rows.every(row => row.formatted.includes('%')));
  await control('mode', 'size');
  assert.equal(report().mode, 'size');
  assert.equal(report().groups[0].rows[0].id, city.id);
  await control('scope', 'province');
  assert.equal(report().scope, 'province');

  function assertReportSelection(row, level) {
    page.reportRegion(event({ id: row.id }));
    assert.equal(page.data.panel, 'details');
    assert.equal(page.data.profile.id, row.id);
    assert.equal(page.data.profile.title, row.name);
    assert.equal(page.data.level, level);
    const [left, top, right, bottom] = page.store.selectedRegion().bounds;
    assertMapCentered(engine, (left + right) / 2, (top + bottom) / 2);
  }
  assertReportSelection(province, 'province');
  await open();
  await control('scope', 'city');
  assertReportSelection(city, 'city');
  page.resetNational();
  await open();
  assert.equal(report().advisor, 'people');
  await page.openAdvisors(event({ topic: report().advisor }));
  assert.equal(page.data.panel, 'explorer');
  assert.equal(page.data.explorer.topic, 'people');
  console.log('PASS six national indicators and national report scope, growth, region location profiles and advisor link');
}

async function verifyLensFilters({ page, engine, map }) {
  page.resetNational();
  const visible = page.store.visible;
  const shares = {};
  for (const key of ['population', 'economy']) {
    await page.setLayer(key);
    page.openRanking();
    page.toggleLegendDistribution();
    assert.equal(page.data.legendExpanded, true);
    const distribution = () => page.data.legendDistribution;
    const ranking = () => page.data.ranking;
    const { indicatorSpecs, matchesLegend } = page.registry;
    const spec = indicatorSpecs[key];
    const values = visible.map(region => region.metrics[spec.property]).filter(Number.isFinite).sort((a, b) => a - b);
    assert.equal(distribution().bars.length, 24);
    assert.equal(distribution().valid, values.length);
    assert.equal(distribution().low, values[0]);
    assert.equal(distribution().high, values.at(-1));
    assert.equal(distribution().missing, visible.length - values.length);
    closeTo(Math.max(...distribution().bars.map(bar => bar.height)), 100);
    const lo = values[10], hi = values[13];
    page.legendInput(event({ key: 'minValue' }, String(lo)));
    page.legendInput(event({ key: 'maxValue' }, String(hi)));
    page.applyLegendRange();
    assert.deepEqual(Array.from(engine.legendRange), [lo, hi]);
    assert.equal(engine.legendBand, null);
    assert(distribution().bars.some(bar => bar.outside) && distribution().bars.some(bar => !bar.outside));
    const expected = visible.filter(region => {
      const value = region.metrics[spec.property];
      const included = Number.isFinite(value) && value >= lo && value <= hi;
      assert.equal(matchesLegend(region, spec, page.store.level, null, engine.legendRange), included);
      return included;
    }).sort((a, b) => b.metrics[spec.property] - a.metrics[spec.property]);
    assert(expected.length > 0 && expected.length < values.length);
    assert.equal(distribution().matching, expected.length);
    assert.deepEqual(ranking().rows.map(row => row.id), expected.map(region => region.id));
    render(engine, map, () => page.drawMap());
    const polygons = engine.viewRegions().visible;
    assert.equal(map.fills.get('#273330')?.count, polygons.filter(region => !expected.includes(region)).length);
    assert.equal(map.strokes.get('#ecd898b0')?.count, polygons.filter(region => expected.includes(region)).length);
    shares[key] = page.onShareAppMessage().path;
    page.clearBand();
    assert.equal(engine.legendRange, null);
    assert.equal(engine.legendBand, null);
    assert.equal(distribution().minValue, '');
    assert.equal(distribution().maxValue, '');
    assert(ranking().rows.length > expected.length);
    render(engine, map, () => page.drawMap());
    assert(!map.fills.has('#273330'));
  }

  const expected = ['urbanCenters', 'climate', 'railLink', 'hexPopulation'];
  for (const key of [...expected].reverse()) await page.setLayer(key);
  assert.deepEqual(Array.from(page.data.recentLenses, item => item.id), expected.slice(0, 3));
  await page.recentLensTap(event({ key: 'climate' }));
  assert.equal(engine.layer, 'climate');
  assert.deepEqual(Array.from(page.data.recentLenses, item => item.id), ['climate', 'urbanCenters', 'railLink']);
  assert(page.data.recentLenses.every(item => item.label));

  await page.setLayer('airRoutes');
  const control = (id, value) => page.thematicControl(event({ id, value }));
  const panel = () => page.data.thematicPanel;
  const options = id => panel().controls.find(item => item.id === id);
  await control('scope', 'rail-freight');
  const origin = String(options('railRegion').value);
  const pair = panel().rows.find(row => row.id.startsWith(origin + '-') && !row.id.endsWith('-' + origin) &&
    Number.parseFloat(row.value.replaceAll(',', '')) > 0);
  assert(pair, 'rail freight has a positive interprovincial route');
  const partner = pair.id.slice(origin.length + 1);
  assert(options('railPartner').options.some(option => option.id === partner));
  const all = panel().count;
  const previous = panel().rows.map(row => row.id);
  await control('railPartner', partner);
  assert.equal(options('railPartner').value, partner);
  assert.equal(panel().count, 1);
  assert.equal(panel().rows[0].id, pair.id);
  render(engine, map, () => page.drawMap());
  assert(map.strokes.has('#ffe39e') && !map.strokes.has('#8cd7e1b5'), 'only the selected route is drawn');
  await control('railPartner', '');
  assert.equal(options('railPartner').value, '');
  assert.equal(panel().count, all);
  assert.deepEqual(panel().rows.map(row => row.id), previous);
  render(engine, map, () => page.drawMap());
  assert(map.strokes.get('#8cd7e1b5')?.count > 1 && !map.strokes.has('#ffe39e'), 'clearing partner restores unselected routes');
  console.log('PASS population and economy histograms, map and ranking range filters, recent lenses, rail partner reset');
  return shares.economy;
}

async function verifyAlmanac({ page }) {
  page.openAbout();
  assert.equal(page.data.modal, 'about');
  const almanac = () => page.data.almanac;
  const chapters = ['about', 'yields', 'terrain', 'sites', 'tools', 'sources'];
  assert.deepEqual(almanac().chapters.map(item => item.id), chapters);
  for (const id of chapters) {
    await page.almanacChapterTap(event({ id }));
    assert.equal(almanac().chapter, id);
    assert.equal(almanac().chapters.find(item => item.active).id, id);
    assert(almanac().title && !almanac().loading && !almanac().error, id + ' chapter ready');
    if (id !== 'sources') assert(almanac().rows.length && almanac().rows.every(row => row.name && row.note));
    if (id === 'yields') {
      const note = almanac().rows.find(row => row.name === '城市类型与区位商 ×N');
      assert.equal(note?.note, '区位商等于本地行业占比除以全国占比。图志从样本人数至少 100、当地占比至少 3%、区位商至少 1.2 的行业中选取最高项生成代表行业与旗帜类型。');
    }
    if (id === 'terrain') assert(almanac().rows.some(row => row.color === terrainArt.biomeColor('snow')));
    if (id === 'sites') {
      const civil = page.thematic.asset('civil');
      assert.equal(almanac().rows.length, Object.keys(civilLayers).length);
      for (const row of almanac().rows) {
        assert.equal(Number(row.count.replace(/[^0-9]/g, '')), civil.counts[row.id]);
        assert(row.count.endsWith(['road', 'rail'].includes(row.id) ? ' 段' : ' 处'));
      }
    }
  }
  const sources = almanac();
  assert(sources.primarySources.some(item => item.name === '第七次全国人口普查公报'));
  assert(sources.primarySources.every(item => item.note && item.url.startsWith('https://')));
  assert(reads.has('catalog') && sources.secondarySources.length === 12);
  page.almanacPageTap(event({ step: 1 }));
  assertNextPage({ ...sources, rows: sources.secondarySources }, { ...almanac(), rows: almanac().secondarySources });
  assert(almanac().secondarySources.every(item => item.url.startsWith('https://')));
  assert.equal(almanac().license, '');
  page.almanacLicenseTap();
  assert.match(almanac().license, /^MIT License\b/);
  page.almanacLicenseTap();
  assert.equal(almanac().license, '');
  page.closeModal();
  assert.equal(page.data.modal, '');
  console.log('PASS all six almanac chapters, civil counts, source pagination and MIT license');
}

async function verifyShare({ cityShare, advisorShare, legendShare }) {
  const queryFrom = path => Object.fromEntries(new URL(path, 'https://atlas.invalid').searchParams);
  const legacyPath = '/pages/index/index?layer=climate&level=city&region=510100';
  let { page } = await createPage(queryFrom(legacyPath));
  assert.equal(page.data.activeLayer, 'climate');
  assert.equal(page.data.level, 'city');
  assert.equal(page.store.selectedRegion().name, '成都市');
  assert.equal(page.store.parent.id, 510000);
  assert.equal(page.onShareAppMessage().path, legacyPath);
  assert(!page.thematic.asset('city-industry-blocks'));
  const statistics = page.launchCityView(event({ id: 330100 }));
  assert.equal(page.data.cityView.statisticsLoading, true);
  assert(page.data.cityView.kpis.every(card => !card.medianText));
  await statistics;
  await flushFrames();
  assert.equal(page.data.cityView.statisticsLoading, false);
  assert(page.data.cityView.kpis.every(card => card.medianText), 'national medians appear after city blocks load');
  page.onUnload();

  const airportLink = require('../miniprogram/ai/atlas/features').queryFeatures({type:'airport',id:'air-TFU',operation:'detail'}).structuredContent.rows[0].detailPath;
  ({ page } = await createPage(queryFrom(airportLink)));
  assert.equal(page.data.modal,'feature');
  assert.match(page.data.feature.title,/天府/);
  page.onUnload();
  const cityQuery = queryFrom(cityShare);
  assert.equal(cityQuery.region, '330100');
  assert.equal(cityQuery.cityView, '1');
  assert.equal(cityQuery.cityTab, 'compare');
  assert.equal(cityQuery.cityPeer, '320100');
  ({ page } = await createPage(cityQuery));
  assert.equal(page.data.panel, 'cityView');
  assert.equal(page.data.cityFocus.id, 330100);
  assert.equal(page.data.cityView.tab, 'compare');
  assert.equal(page.data.cityView.peer.id, 320100);
  assert.equal(page.data.cityView.table.length, 9);
  assert.deepEqual(queryFrom(page.onShareAppMessage().path), cityQuery);
  page.onUnload();

  const legendQuery = queryFrom(legendShare);
  assert.equal(legendQuery.layer, 'economy');
  assert.match(legendQuery.values, /^[\d.]+,[\d.]+$/);
  ({ page } = await createPage(legendQuery));
  const range = legendQuery.values.split(',').map(Number);
  assert.deepEqual(page.engine.legendRange, range);
  assert.equal(page.data.legendExpanded, true);
  assert.equal(page.data.panel, 'ranking');
  assert(page.data.legendDistribution.matching > 0);
  assert(page.data.ranking.rows.every(row => row.value >= range[0] && row.value <= range[1]));
  assert.deepEqual(queryFrom(page.onShareAppMessage().path), legendQuery);
  page.onUnload();

  const advisorQuery = queryFrom(advisorShare);
  assert.equal(advisorQuery.panel, 'explorer');
  assert.equal(advisorQuery.topic, 'economy');
  ({ page } = await createPage(advisorQuery));
  assert.equal(page.data.panel, 'explorer');
  assert.equal(page.data.explorer.topic, 'economy');
  assert.equal(page.data.explorer.mode, 'dashboard');
  assert(page.data.explorer.advisorCharts.some(chart => chart.id === 'employment'));
  assert.deepEqual(queryFrom(page.onShareAppMessage().path), advisorQuery);
  page.onUnload();
  await flushFrames();
  console.log('PASS default share link and city comparison, legend range and economy advisor round-trips');
}

function verifyPackage() {
  function filesIn(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      const path = join(directory, entry.name);
      assert(!entry.isSymbolicLink(), 'unexpected symlink ' + path);
      return entry.isDirectory() ? filesIn(path) : [path];
    });
  }

  const files = filesIn(root);
  const project = JSON.parse(readFileSync(join(root, 'project.config.json'), 'utf8'));
  const ignored = new Set(project.packOptions.ignore.filter(item => item.type === 'file').map(item => item.value));
  const app = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
  assert.deepEqual(app.subpackages, [...manifest.subpackages, {root:'ai', independent:true, pages:[]}]);
  const sizes = new Map([['main', { total: 0, bins: 0 }],
    ...app.subpackages.map(item => [item.root, { total: 0, bins: 0 }])]);
  const forbidden = /\bwx\s*\.\s*(?:request|downloadFile)\b|\bfetch\s*\(|\b(?:XMLHttpRequest|DecompressionStream|document|window|isPointInPath)\b|\bnew\s+(?:Path2D|Image)\s*\(/;
  for (const file of files) {
    const local = relative(root, file);
    if (/\.(js|wxml|wxss)$/.test(file)) assert(!forbidden.test(readFileSync(file, 'utf8')), 'forbidden API in ' + local);
    if (ignored.has(local)) continue;
    const pack = sizes.get(local.split('/')[0]) ?? sizes.get('main');
    const bytes = statSync(file).size;
    pack.total += bytes;
    if (local.endsWith('.bin')) pack.bins += bytes;
  }
  let total = 0, largestSubpackage = 0;
  for (const [pack, size] of sizes) {
    total += size.total;
    if (pack === 'main') assert(size.total <= 1_600_000, 'main package budget');
    else {
      assert(size.total <= 1_850_000, pack + ' package budget');
      assert(size.bins <= 1_750_000, pack + ' binary data budget');
      largestSubpackage = Math.max(largestSubpackage, size.total);
    }
  }
  assert(total <= 19_000_000, 'total package budget: ' + total + ' bytes');
  console.log(`PASS offline API scan and budgets (main ${sizes.get('main').total}, largest subpackage ${largestSubpackage}, total ${total} bytes)`);

  const compiler = process.env.WECHAT_COMPILER_DIR ??
    '/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec';
  const outputFolder = mkdtempSync(join(tmpdir(), 'hxst-m4-'));
  const paths = suffix => files.filter(file => file.endsWith(suffix)).map(file => './' + relative(root, file)).sort();
  function compile(name, args) {
    const executable = join(compiler, name);
    const output = join(outputFolder, name + '.js');
    assert(existsSync(executable), name + ' missing at ' + executable + ' (set WECHAT_COMPILER_DIR)');
    const { status, error, stdout, stderr } = spawnSync(executable, ['-o', output, ...args], { cwd: root, encoding: 'utf8' });
    assert.ifError(error);
    assert.equal(status, 0, name + ' failed\n' + stdout + stderr);
    assert(statSync(output).size > 0, name + ' generated output');
  }
  try {
    const markup = paths('.wxml');
    const styles = paths('.wxss').filter(file => file !== './app.wxss');
    assert(markup.length && styles.length);
    compile('wcc', markup);
    compile('wcsc', ['-lc', '-pc', String(styles.length), ...styles, './app.wxss']);
    console.log(`PASS DevTools wcc (${markup.length} WXML) and wcsc (${styles.length + 1} WXSS)`);
  } finally {
    rmSync(outputFolder, { recursive: true, force: true });
  }
}

const strategy = await verifyStrategyMap();
strategy.controller.dispose();
const stage = await createPage();
const [industry] = await stage.page.thematic.ensure(['city-industry-blocks']);
assert(industry?.length && stage.page.thematic.strategyMap.cities.size >= 330);
await stage.page.previewTap(event({ key: 'objects' }));
assert.equal(stage.page.data.modal, 'objects');
stage.page.thematicAction(event({ action: 'toggleHideAll' }));
assert(stage.page.data.objects.hiddenAll && stage.page.data.objects.toggles.length === 10);
stage.page.thematicAction(event({ action: 'toggleHideAll' }));
assert.equal(stage.page.data.objects.hiddenAll, false);
stage.page.closeModal();
const cityShare = await verifyCityView(stage);
const advisorShare = await verifyAdvisors(stage);
await verifyNationalReport(stage);
const legendShare = await verifyLensFilters(stage);
await verifyAlmanac(stage);
stage.page.onUnload();
await flushFrames();
await verifyShare({ cityShare, advisorShare, legendShare });
for (const mock of canvasMocks) assert.equal(mock.depth(), 0, 'every canvas stack is balanced');
assert(patches > 0);
console.log(`PASS ${patches} plain-view setData patches (largest ${largestPatch} bytes, limit < 64,000)`);
verifyPackage();
console.log('PASS Milestone 4 verification');
