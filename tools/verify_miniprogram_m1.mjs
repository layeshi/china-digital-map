import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { constants, gzipSync, gunzipSync as sourceGunzip } from 'node:zlib';

const root = fileURLToPath(new URL('../miniprogram/', import.meta.url));
const source = fileURLToPath(new URL('../work/huaxia-atlas/dist/assets/', import.meta.url));
const require = createRequire(import.meta.url);
const loader = require('../miniprogram/utils/data-loader');
const geometry = require('../miniprogram/utils/geometry');
const format = require('../miniprogram/utils/format');
const { gunzipSync, utf8Decode } = require('../miniprogram/lib/gunzip');
const manifest = loader.getManifest();
const assetKeys = Object.keys(manifest.assets);
const subpackageNames = new Set(manifest.subpackages.map(entry => entry.name));
const indicatorBindings = {
  'air-quality-indicators': ['airQualityTopics', 'airQualityIndicatorRows', 'airQualityMetricNotes'],
  'commuting-indicators': ['commutingTopics', 'commutingIndicatorRows', 'commutingMetricNotes'],
  'county-economy-indicators': ['countyEconomyTopics', 'countyEconomyIndicatorRows', 'countyEconomyMetricNotes'],
  'freight-city-indicators': ['freightCityTopics', 'freightCityIndicatorRows', 'freightCityMetricNotes'],
  'knowledge-indicators': ['knowledgeIndicatorRows'],
  'local-service-indicators': ['localServiceTopics', 'localServiceIndicatorRows', 'localServiceMetricNotes'],
  'monitoring-indicators': ['monitoringTopics', 'monitoringIndicatorRows', 'monitoringMetricNotes'],
  'public-service-indicators': ['publicServiceIndicatorRows', 'publicServiceTopics', 'publicServiceMetricNotes'],
  'transport-indicators': ['transportIndicatorRows', 'transportTopics', 'transportMetricNotes'],
  'urban-epochs': ['urbanEpochIndex'],
  'urban-wup-index': ['urbanWupIndex'],
  'freight-road-index': ['freightRoadIndex']
};

function filesIn(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    assert(!entry.isSymbolicLink(), 'Unexpected symlink ' + path);
    if (entry.isDirectory()) files.push(...filesIn(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

const relativeName = (base, file) => relative(base, file).split(sep).join('/');
const readPackage = name => readFileSync(join(root, name));
const readConfig = name => JSON.parse(readPackage(name));
const readSource = name => readFileSync(join(source, name));
const ascending = list => [...list].sort();
const formatBytes = size => size.toLocaleString('en-US');

function registration(file, symbol) {
  let calls = 0;
  vm.runInNewContext(readPackage(file).toString('utf8'), {
    require: createRequire(join(root, file)),
    [symbol]: config => {
      assert(config && typeof config === 'object', file + ' registration');
      calls++;
    }
  }, { filename: file, timeout: 1000 });
  assert.equal(calls, 1, file + ' registers exactly once');
}

function verifyPackages() {
  const project = readConfig('project.config.json');
  assert.deepEqual(project.packOptions, {
    include: [{ type: 'suffix', value: '.bin' }],
    ignore: [{ type: 'file', value: 'README.md' }]
  });
  const ignoredFiles = new Set(project.packOptions.ignore.map(entry => entry.value));
  const roots = readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.startsWith('pkg-'))
    .map(entry => entry.name);
  const sizes = new Map([['main', { bytes: 0, bins: 0 }]]);
  for (const name of roots) sizes.set(name, { bytes: 0, bins: 0 });
  const allFiles = filesIn(root);
  const binPaths = [];
  const forbidden = /\bwx\s*\.\s*(?:request|downloadFile)\b|\bfetch\s*\(|\b(?:XMLHttpRequest|DecompressionStream)\b|\bnew\s+(?:Path2D|Image)\b/;
  for (const file of allFiles) {
    const path = relativeName(root, file);
    if (ignoredFiles.has(path)) continue;
    const group = sizes.get(path.split('/')[0]) || sizes.get('main');
    const bytes = statSync(file).size;
    group.bytes += bytes;
    if (path.endsWith('.js')) assert(!forbidden.test(readFileSync(file, 'utf8')), 'Forbidden API in ' + path);
    if (path.endsWith('.bin')) {
      group.bins += bytes;
      binPaths.push(path);
    }
  }

  let total = 0;
  const widths = [24, 12, 12];
  const printRow = (name, bytes, bins) => console.log(
    name.padEnd(widths[0]) + bytes.padStart(widths[1]) + bins.padStart(widths[2])
  );
  printRow('Package', 'Bytes', '.bin bytes');
  for (const [name, { bytes, bins }] of sizes) {
    assert(bytes <= (name === 'main' ? 1_600_000 : 1_850_000), name + ' exceeds its package limit');
    if (name !== 'main') assert(bins <= 1_750_000, name + ' exceeds its .bin limit');
    total += bytes;
    printRow(name, formatBytes(bytes), formatBytes(bins));
  }
  assert(total <= 19_000_000, 'Total package size exceeds 19.00 MB');
  printRow('TOTAL', formatBytes(total), '');

  const app = readConfig('app.json');
  assert.deepEqual(app.subpackages, manifest.subpackages);
  assert.deepEqual(ascending(app.subpackages.map(entry => entry.root)), ascending(roots));
  assert.equal(subpackageNames.size, roots.length);
  assert.deepEqual(app.pages, ['pages/index/index']);
  assert.equal(app.window.navigationBarTitleText, '华夏数图');
  assert.equal(app.sitemapLocation, 'sitemap.json');
  assert(Array.isArray(readConfig('sitemap.json').rules));
  registration('app.js', 'App');
  registration('pages/index/index.js', 'Page');
  assert(readConfig('pages/index/index.json'));
  assert.match(readPackage('pages/index/index.wxml').toString(), /华夏数图/);
  assert(readPackage('pages/index/index.wxss').length);

  for (const { root: packageRoot, name, pages } of app.subpackages) {
    assert.equal(name, packageRoot);
    assert.deepEqual(pages, ['stub/index']);
    const stub = packageRoot + '/stub/index';
    registration(stub + '.js', 'Page');
    assert.deepEqual(readConfig(stub + '.json'), {});
    assert.match(readPackage(stub + '.wxml').toString().trim(), /^<view><\/view>$/);
    readPackage(stub + '.wxss');
    assert.equal(require(join(root, packageRoot, 'stub/ready.js')), true);
  }

  assert.equal(project.appid, 'touristappid');
  assert.equal(project.compileType, 'miniprogram');
  assert.equal(project.libVersion, '3.5.0');
  for (const key of ['es6', 'enhance', 'minified', 'postcss', 'urlCheck']) assert.equal(project.setting[key], true);

  const sourceKeys = filesIn(source).map(file => relativeName(source, file))
    .filter(name => name.endsWith('.bin') && name !== 'regions.bin')
    .map(name => name.slice(0, -4));
  assert.deepEqual(ascending(assetKeys), ascending([...sourceKeys, 'atlas', 'indicator-bundles', 'civil', 'catalog']));
  assert.deepEqual(ascending(Object.values(manifest.assets).map(asset => asset.path)), ascending(binPaths));
  for (const [key, asset] of Object.entries(manifest.assets)) {
    assert.deepEqual(ascending(Object.keys(asset)), ['codec', 'path', 'subpackage']);
    const name = key.split('/').at(-1);
    if (asset.subpackage === null) {
      assert(['atlas', 'regions-index', 'indicator-bundles'].includes(key), key + ' is in main');
      assert.equal(asset.path, 'assets/' + name + '.bin');
    } else {
      assert(subpackageNames.has(asset.subpackage), key + ' names a declared subpackage');
      assert.equal(asset.path, asset.subpackage + '/data/' + name + '.bin');
      const group = key.startsWith('region-data/') ? 'regions'
        : key.startsWith('hex-crops') ? 'hex-crops'
        : key.startsWith('hex-') ? 'hex-base'
        : ['earthquakes', 'cyclones'].includes(key) ? 'hazards'
        : key.startsWith('urban-') ? 'urban'
        : /^(?:freight-roads|freight-road-)/.test(key) ? 'freight' : 'thematic';
      assert.match(asset.subpackage, new RegExp('^pkg-' + group + '(?:-\\d+)?$'), key);
    }
    const expectedCodec = /^urban-(?:wup|epoch)-\d{4}$/.test(key) ? 'urban-compact'
      : /^freight-road-\d{6}$/.test(key) ? 'freight-compact'
      : key.startsWith('region-data/') ? 'region-compact' : 'json';
    assert.equal(asset.codec, expectedCodec, key);
  }
  assert.deepEqual(readPackage('assets/relief.webp'), readSource('relief.webp'));
  assert.deepEqual(readPackage('assets/regions-index.bin'), readSource('regions-index.bin'));
  assert.equal(readPackage('assets/atlas.bin').readUInt32LE(4), 0, 'atlas gzip mtime');
  console.log('PASS package budgets, native configuration, asset inventory, and offline API scan');
}

function verifyGunzip() {
  const payload = Buffer.from('华夏数图 🧭 UTF-8, overlap, and back-references\n'.repeat(4096));
  const modes = [
    [0, gzipSync(payload, { level: 0 })],
    [1, gzipSync(payload, { strategy: constants.Z_FIXED })],
    [2, gzipSync(payload, { level: 9 })]
  ];
  for (const [type, bytes] of modes) {
    assert.equal((bytes[10] >>> 1) & 3, type);
    assert.deepEqual(Buffer.from(gunzipSync(bytes)), payload);
  }

  const input = Buffer.concat([...modes.map(([, bytes]) => bytes), gzipSync(Buffer.alloc(0))]);
  const arrayBuffer = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
  assert.equal(utf8Decode(gunzipSync(arrayBuffer)), payload.toString().repeat(3));
  for (const [offset, message] of [[modes[2][1].length - 8, /CRC32/], [modes[2][1].length - 4, /ISIZE/]]) {
    const damaged = Buffer.from(modes[2][1]);
    damaged[offset] ^= 1;
    assert.throws(() => gunzipSync(damaged), message);
  }
  assert.throws(() => gunzipSync(modes[2][1].subarray(0, -1)), /Truncated gzip trailer/);
  const malformed = Uint8Array.from([0xef, 0xbb, 0xbf, 0xe2, 0x80, 0x41, 0xed, 0xa0, 0x80, 0xf0, 0x9f]);
  assert.equal(utf8Decode(malformed), new TextDecoder().decode(malformed));
  console.log('PASS stored, fixed, dynamic, and concatenated gzip streams, CRC/ISIZE, and UTF-8');
}

function indicatorContext() {
  const context = vm.createContext({});
  const expected = {};
  for (const [script, bindings] of Object.entries(indicatorBindings)) {
    vm.runInContext(readSource(script + '.js').toString('utf8'), context, { filename: script });
    for (const key of bindings) expected[key] = vm.runInContext(key, context);
  }
  return { context, expected: JSON.parse(JSON.stringify(expected)) };
}

function originalAsset(key) {
  if (['atlas', 'civil', 'catalog'].includes(key)) return readSource(key + '.json');
  return sourceGunzip(readSource(key + '.bin'));
}

function compareCompact(original, decoded, key, urban) {
  const recordKey = urban ? 'places' : 'segments';
  const { [recordKey]: expectedRows, ...expectedHeader } = original;
  const { [recordKey]: rows, ...header } = decoded;
  assert.deepEqual(header, expectedHeader, key + ' metadata');
  assert.equal(rows.length, expectedRows.length, key + ' record count');
  let maxError = 0;

  function compareGeometry(expected, actual) {
    assert(Array.isArray(actual), key + ' geometry nesting');
    assert.equal(actual.length, expected.length, key + ' coordinate or ring count');
    for (let i = 0; i < expected.length; i++) {
      if (Array.isArray(expected[i])) {
        compareGeometry(expected[i], actual[i]);
      } else {
        assert(Number.isFinite(actual[i]), key + ' numeric coordinate');
        maxError = Math.max(maxError, Math.abs(expected[i] - actual[i]));
      }
    }
  }

  for (let i = 0; i < expectedRows.length; i++) {
    const { parts: expectedParts, point: expectedPoint, bounds: expectedBounds, ...expectedFields } = expectedRows[i];
    const { parts, point, bounds, ...fields } = rows[i];
    assert.deepEqual(fields, expectedFields, key + ' record ' + i + ' IDs, fields and metrics');
    if (Object.hasOwn(expectedRows[i], 'point')) compareGeometry(expectedPoint, point);
    if (Object.hasOwn(expectedRows[i], 'bounds')) compareGeometry(expectedBounds, bounds);
    compareGeometry(expectedParts, parts);
    for (const field of ['point', 'bounds', 'parts']) {
      assert.equal(Object.hasOwn(rows[i], field), Object.hasOwn(expectedRows[i], field), key + ' presence of ' + field);
    }
  }
  assert(maxError <= (urban ? 0.1 : 0.05), key + ' max coordinate error: ' + maxError);
  return { count: rows.length, maxError };
}

function compareRegions(original, decoded, key) {
  assert.equal(decoded.length, original.length, key + ' row count');
  let maxError = 0;
  for (const [index, expected] of original.entries()) {
    const { path, ...fields } = expected;
    const { path: restored, rings, ...actualFields } = decoded[index];
    assert.deepEqual(actualFields, fields, key + ' region ' + expected.id + ' fields');
    assert.equal(Object.hasOwn(decoded[index], 'path'), Object.hasOwn(expected, 'path'));
    if (typeof path !== 'string') {
      assert.equal(restored, path);
      assert.equal(rings, undefined);
      continue;
    }
    const expectedRings = geometry.parseSvgPath(path);
    const restoredRings = geometry.parseSvgPath(restored);
    assert.equal(rings.length, expectedRings.length, key + ' ring count');
    assert.equal(restoredRings.length, expectedRings.length, key + ' SVG ring count');
    assert.deepEqual(restored.match(/[MLZ]/g), path.match(/[MLZ]/g), key + ' path commands');
    for (const [i, expectedRing] of expectedRings.entries()) {
      assert(rings[i] instanceof Float32Array);
      assert.equal(rings[i].length, expectedRing.length, key + ' vertex count');
      assert.equal(restoredRings[i].length, expectedRing.length, key + ' SVG vertex count');
      for (let j = 0; j < expectedRing.length; j++) {
        assert.equal(rings[i][j], restoredRings[i][j]);
        maxError = Math.max(maxError, Math.abs(rings[i][j] - expectedRing[j]));
      }
    }
  }
  assert(maxError <= 0.05, key + ' max coordinate error: ' + maxError);
  return maxError;
}

async function verifyAssets(expectedIndicators) {
  const edgeRows = loader.decodeRegionCompact({ v: 1, scale: 20, rows: [
    { id: 1, metrics: { pop: 0 } }, { id: 2, path: null }, { id: 3, rings: '' },
    { id: 4, rings: '3244640014' }
  ] });
  assert.deepEqual(edgeRows[0], { id: 1, metrics: { pop: 0 } });
  assert.deepEqual(edgeRows[1], { id: 2, path: null });
  assert.equal(edgeRows[2].path, '');
  assert.deepEqual(edgeRows[2].rings, []);
  assert.equal(edgeRows[3].path, 'M0.05,0.1L0.15,0.25ZM0,0L-0.05,0.1');
  assert.throws(() => loader.decodeRegionCompact({ v: 1, scale: 20, rows: [{ rings: 'Z' }] }), /Invalid region/);

  const loadedPackages = new Map();
  const reads = new Map();
  const byPath = new Map(Object.entries(manifest.assets).map(([key, asset]) => [asset.path, { ...asset, key }]));
  globalThis.wx = {
    loadSubpackage({ name, success }) {
      assert(subpackageNames.has(name));
      loadedPackages.set(name, (loadedPackages.get(name) || 0) + 1);
      queueMicrotask(success);
    },
    getFileSystemManager() {
      return {
        readFile(options) {
          assert(!Object.hasOwn(options, 'encoding'), 'Reading binary data without encoding');
          const { filePath, success } = options;
          assert(byPath.has(filePath), 'Unexpected path ' + filePath);
          const asset = byPath.get(filePath);
          if (asset.subpackage) assert(loadedPackages.has(asset.subpackage), asset.key + ' was loaded first');
          const data = readPackage(filePath);
          reads.set(asset.key, (reads.get(asset.key) || 0) + 1);
          const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
          queueMicrotask(() => success({ data: buffer }));
        }
      };
    }
  };
  loader.setRuntimeAdapter(null);

  const duplicate = loader.loadAsset('atlas');
  assert.equal(loader.loadAsset('atlas'), duplicate, 'Concurrent calls share the same asset promise');
  await duplicate;
  const first = manifest.subpackages[0].name;
  const preload = loader.preloadSubpackage(first);
  assert.equal(loader.preloadSubpackage(first), preload, 'Concurrent preload shares a promise');
  await preload;
  const samples = new Set(['urban-epoch-2025', 'urban-wup-2025', 'freight-road-510000']);
  let compactCount = 0;
  let regionBlocks = 0;
  let regionError = 0;
  for (const [key, asset] of Object.entries(manifest.assets)) {
    const value = await loader.loadAsset(key);
    if (key === 'indicator-bundles') {
      assert.deepEqual(value, expectedIndicators, 'All source indicator bindings, topic definitions and data');
    } else {
      const original = originalAsset(key);
      if (asset.codec === 'json') {
        assert.deepEqual(value, JSON.parse(original), key + ' JSON values');
        if (!key.startsWith('hex-crops')) {
          assert.deepEqual(Buffer.from(gunzipSync(readPackage(asset.path))), original, key + ' gzip payload');
        }
      } else if (asset.codec === 'region-compact') {
        regionError = Math.max(regionError, compareRegions(JSON.parse(original), value, key));
        regionBlocks++;
      } else {
        const result = compareCompact(JSON.parse(original), value, key, asset.codec === 'urban-compact');
        compactCount++;
        if (samples.has(key)) {
          console.log('PASS ' + key + ' ' + formatBytes(result.count) +
            ' records, max coordinate error ' + result.maxError.toFixed(6) + ' px');
        }
      }
    }
  }
  assert.equal(compactCount, 67);
  assert.equal(regionBlocks, 61);
  console.log('PASS ' + regionBlocks + '/61 region-compact round trips, max coordinate error ' +
    regionError.toFixed(6) + ' px');
  assert.equal(reads.size, assetKeys.length);
  assert([...reads.values()].every(count => count === 1), 'Every asset initially reads once');
  assert.equal(loadedPackages.size, subpackageNames.size);
  assert([...loadedPackages.values()].every(count => count === 1), 'Every subpackage loads once');
  const firstHeavy = assetKeys.find(key => manifest.assets[key].subpackage);
  await loader.loadAsset(firstHeavy);
  assert.equal(reads.get(firstHeavy), 2, 'Old subpackage data is evicted');
  const latestHeavy = assetKeys.findLast(key => manifest.assets[key].subpackage);
  await loader.loadAsset(latestHeavy);
  assert.equal(reads.get(latestHeavy), 1, 'Recent subpackage data remains cached');
  await loader.loadAsset('atlas');
  assert.equal(reads.get('atlas'), 1, 'Core assets survive LRU eviction');
  await loader.loadAsset('atlas', { cache: false });
  assert.equal(reads.get('atlas'), 2, 'Uncached reads can bypass the LRU');
  console.log('PASS ' + assetKeys.length + '/' + assetKeys.length +
    ' binary assets, ' + compactCount + ' full round trips, ' +
    Object.keys(expectedIndicators).length + ' indicator bindings and LRU');
}

async function verifyGeometry() {
  const atlas = await loader.loadAsset('atlas');
  const index = new Map((await loader.loadAsset('regions-index')).regions.map(region => [region.id, region]));
  const cases = [
    [110000, 'county', 110101],
    [310000, 'county', 310101],
    [440000, 'city', 440100],
    [510000, 'city', 510100],
    [540000, 'city', 540100],
    [710000, 'county', 'TW-10014']
  ];
  for (const [provinceId, level, localId] of cases) {
    const province = atlas.provinces.find(row => row.id === provinceId);
    const block = await loader.loadAsset('region-data/' + level + '-' + provinceId);
    const detail = block.find(row => row.id === localId);
    const local = { ...index.get(localId), ...detail };
    for (const region of [province, local]) {
      const rings = geometry.parseSvgPath(region.path);
      assert(rings.length > 0 && rings.every(ring => ring instanceof Float32Array && ring.length >= 6), region.name);
      assert(geometry.pointInRings(region.x, region.y, rings), region.name + ' own centroid');
      assert(!geometry.pointInRings(-10000, -10000, rings), region.name + ' far point');
      assert(geometry.pointInRegion(region.x, region.y, region, () => rings), region.name + ' region hit');
      if (region.bounds) {
        assert(!geometry.pointInRegion(-10000, -10000, region, () => assert.fail('AABB must short-circuit')));
      }
    }
  }
  const polygon = 'M0,0 L10 0 10 10 0 10Z m2,2 l2,0 0,2 -2,0z';
  const rings = geometry.parseSvgPath(polygon);
  assert(geometry.pointInRings(1, 1, rings));
  assert(!geometry.pointInRings(3, 3, rings));
  const drawn = [];
  const canvasPath = {
    moveTo: (...args) => drawn.push(['move', ...args]),
    lineTo: (...args) => drawn.push(['line', ...args]),
    closePath: () => drawn.push(['close'])
  };
  assert.equal(geometry.buildCanvasPath({ createPath2D: () => canvasPath }, 'M1,2 L3,4Z M5,6L7,8'), canvasPath);
  assert.deepEqual(drawn, [['move', 1, 2], ['line', 3, 4], ['close'], ['move', 5, 6], ['line', 7, 8]]);
  assert.equal(geometry.pointToPolylineDistSq(2, 3, [[[0, 0], [0, 0], [4, 0]]]), 9);
  assert.equal(geometry.pointToPolylineDistSq(6, 3, [Float32Array.of(0, 0, 4, 0)]), 13);
  console.log('PASS atlas and region-data centroid hits and misses for all six provinces, plus holes and polylines');
}

function verifyFormatting(context) {
  for (const script of ['public-services', 'indicators']) {
    vm.runInContext(readSource(script + '.js').toString('utf8'), context, { filename: script });
  }
  const reference = vm.runInContext('indicatorValue', context);
  const keys = vm.runInContext('Object.keys(publicServiceIndicatorTopics)', context);
  const formatPath = 'utils/format.js';
  const fallbackContext = {
    Intl: undefined,
    module: { exports: {} },
    require: createRequire(join(root, formatPath))
  };
  vm.runInNewContext(readPackage(formatPath).toString(), fallbackContext, { filename: formatPath });
  const fallback = fallbackContext.module.exports;
  for (const property of [...keys, 'pop', 'gdp', 'schooling', 'unknown', keys[0] + '_', keys[0] + '\n']) {
    for (const [value, unit, short] of [[null, '', false], [1, '', false], [1.23456, '%', true],
      [1.23456, '', false], [100000, '千元', true], [1234567.89, '亿元', true]]) {
      const spec = { property, unit };
      const expected = reference(value, spec, short);
      assert.equal(format.indicatorValue(value, spec, short), expected, property);
      assert.equal(fallback.indicatorValue(value, spec, short), expected, property + ' Intl fallback');
    }
  }
  for (const [fn, digits] of [['formatCount', 1], ['formatDetail', 2], ['formatFull', 4]]) {
    const referenceNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: digits });
    for (const value of [0, -0, 1234.55555, -0.00005, 0.00005, 1.005, -9.995, 999.999,
      1e30, 1e-30, NaN, Infinity, -Infinity, 12345678901234567890n]) {
      assert.equal(format[fn](value), referenceNumber.format(value));
      assert.equal(fallback[fn](value), referenceNumber.format(value), fn + ' fallback for ' + value);
    }
  }
  console.log('PASS zh-CN formatting against the web atlas, including the Intl fallback');
}

async function verifyAdapterRetries() {
  const key = 'hex-terrain';
  const { subpackage } = manifest.assets[key];
  let attempts = 0;
  let reads = 0;
  loader.setRuntimeAdapter({
    loadSubpackage(name) {
      assert.equal(name, subpackage);
      if (++attempts === 1) throw new Error('Mock package failure');
    },
    readFile(path) {
      if (++reads === 1) throw new Error('Mock read failure');
      return readPackage(path);
    }
  });
  await assert.rejects(loader.loadAsset(key), /Mock package failure/);
  await assert.rejects(loader.loadAsset(key), /Mock read failure/);
  await loader.loadAsset(key);
  await loader.loadAsset(key);
  assert.equal(attempts, 2);
  assert.equal(reads, 2);
  loader.clearCache();
  await loader.loadAsset(key);
  assert.equal(attempts, 3);
  assert.equal(reads, 3);
  await assert.rejects(loader.loadAsset('missing'), /Unknown atlas asset/);
  await assert.rejects(loader.preloadSubpackage('missing'), /Unknown subpackage/);
  loader.setRuntimeAdapter(null);
  delete globalThis.wx;
  console.log('PASS injected adapter, retry, and cache reset');
}

async function verifyAsyncImportFallback() {
  const key = 'hex-terrain';
  const { subpackage, path } = manifest.assets[key];
  const activated = [];
  const read = {
    getFileSystemManager: () => ({
      readFile({ filePath, success, ...options }) {
        assert(!Object.hasOwn(options, 'encoding'));
        assert.equal(filePath, path);
        assert.deepEqual(activated, [subpackage]);
        success({ data: readPackage(filePath) });
      }
    })
  };
  const modules = new Map();
  const utils = join(root, 'utils');
  function runModule(name) {
    if (modules.has(name)) return modules.get(name);
    const file = join(utils, name + '.js');
    const localRequire = createRequire(file);
    const load = importPath => importPath === './subpackage-loaders'
      ? runModule('subpackage-loaders') : localRequire(importPath);
    load.async = async importPath => {
      assert.equal(importPath, '../' + subpackage + '/stub/ready.js');
      activated.push(subpackage);
      return localRequire(importPath);
    };
    const sandbox = { wx: read, require: load, module: { exports: {} } };
    vm.runInNewContext(readFileSync(file, 'utf8'), sandbox, { filename: name });
    modules.set(name, sandbox.module.exports);
    return sandbox.module.exports;
  }
  const api = runModule('data-loader');
  assert.deepEqual(ascending(Object.keys(runModule('subpackage-loaders'))), ascending(subpackageNames));
  const value = await api.loadAsset(key);
  assert.equal(JSON.stringify(value), JSON.stringify(JSON.parse(originalAsset(key))));
  console.log('PASS async package activation when the native loader API is unavailable');
}

verifyPackages();
verifyGunzip();
const { context, expected } = indicatorContext();
await verifyAssets(expected);
await verifyGeometry();
verifyFormatting(context);
await verifyAdapterRetries();
await verifyAsyncImportFallback();
console.log('PASS Milestone 1 verification');
