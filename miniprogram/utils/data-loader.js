'use strict';

const { gunzipSync, utf8Decode } = require('../lib/gunzip');
const manifest = require('./data-manifest');
const brotliPaths = new Set(require('./brotli-assets'));
const subpackageLoaders = require('./subpackage-loaders');

const HEAVY_LIMIT = 12;
const REGION_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const REGION_VALUES = new Int8Array(128);
REGION_VALUES.fill(-1);
for (let i = 0; i < REGION_DIGITS.length; i++) REGION_VALUES[REGION_DIGITS.charCodeAt(i)] = i;
const URBAN_FIELDS = [
  'id', 'sourceId', 'sourceEpochId', 'name', 'sourceName', 'sourceTag',
  'sourceCountryId', 'provinceId', 'cityId', 'countyId', 'population',
  'area', 'elevation', 'point', 'bounds', 'parts'
];
const FREIGHT_FIELDS = [
  'id', 'regionId', 'districtId', 'sourceCityCode', 'sourceDistrictCode',
  'ppm', 'routeCount', 'lengthKm', 'parts'
];

function runtime() {
  if (typeof wx === 'undefined') throw new Error('No WeChat runtime adapter is available');
  return wx;
}

const defaultAdapter = {
  loadSubpackage(name) {
    return new Promise((resolve, reject) => {
      const api = runtime();
      const fail = error => reject(new Error(error.errMsg || String(error)));
      if (typeof api.loadSubpackage === 'function') {
        api.loadSubpackage({ name, success: resolve, fail });
      } else if (typeof require.async === 'function') {
        // Mini Program base libraries can also activate packages through an async import.
        resolve(subpackageLoaders[name]());
      } else {
        reject(new Error('This WeChat runtime does not expose a subpackage loading API'));
      }
    });
  },
  readFile(filePath, brotli) {
    return new Promise((resolve, reject) => {
      const fs = runtime().getFileSystemManager();
      const method = brotli ? 'readCompressedFile' : 'readFile';
      fs[method]({
        ...(brotli ? {compressionAlgorithm: 'br'} : {}),
        filePath,
        success: result => resolve(result.data),
        fail: error => reject(new Error(error.errMsg || String(error)))
      });
    });
  }
};

let adapter = defaultAdapter;
let state;

function clearCache() {
  state = {
    core: new Map(),
    heavy: new Map(),
    pending: new Map(),
    packages: new Map()
  };
}

clearCache();

function setRuntimeAdapter(next) {
  if (next != null && (typeof next.loadSubpackage !== 'function' || typeof next.readFile !== 'function')) {
    throw new TypeError('A runtime adapter must provide loadSubpackage(name) and readFile(filePath)');
  }
  adapter = next || defaultAdapter;
  clearCache();
}

function preloadSubpackage(name) {
  if (!manifest.subpackages.some(packageEntry => packageEntry.name === name)) {
    return Promise.reject(new Error('Unknown subpackage: ' + name));
  }
  const { packages } = state;
  if (packages.has(name)) return packages.get(name);
  const currentAdapter = adapter;
  const pending = Promise.resolve().then(() => currentAdapter.loadSubpackage(name)).catch(error => {
    packages.delete(name);
    throw error;
  });
  packages.set(name, pending);
  return pending;
}

function restoreRing(deltas, scale, flat) {
  const ring = new Array(flat ? deltas.length : deltas.length / 2);
  let x = 0;
  let y = 0;
  for (let i = 0; i < deltas.length; i += 2) {
    x += deltas[i];
    y += deltas[i + 1];
    if (flat) {
      ring[i] = x / scale;
      ring[i + 1] = y / scale;
    } else {
      ring[i / 2] = [x / scale, y / scale];
    }
  }
  return ring;
}

function omittedFields(omitted) {
  const fields = Object.create(null);
  for (const key of Object.keys(omitted || {})) {
    fields[key] = omitted[key] === true ? true : new Set(omitted[key]);
  }
  return fields;
}

function isOmitted(fields, key, index) {
  const omitted = fields[key];
  return omitted === true || (omitted && omitted.has(index));
}

function restoreRow(row, fields, omitted, index, scale, urban) {
  const record = {};
  for (let i = 0; i < fields.length; i++) {
    const key = fields[i];
    const value = row[i];
    if (value === undefined || isOmitted(omitted, key, index)) continue;
    if (value != null && (key === 'point' || key === 'bounds')) {
      record[key] = value.map(coordinate => coordinate / scale);
    } else if (value != null && key === 'parts') {
      record.parts = urban
        ? value.map(part => part.map(ring => restoreRing(ring, scale, true)))
        : value.map(part => restoreRing(part, scale, false));
    } else {
      record[key] = value;
    }
  }
  return record;
}

function decodeUrbanCompact(data) {
  const { v, scale, omitted, pointSources, places, ...metadata } = data;
  if (v !== 1 || scale !== 10 || !Array.isArray(places)) throw new Error('Invalid urban compact data');
  const missing = omittedFields(omitted);
  return {
    ...metadata,
    places: places.map((row, index) => {
      const place = restoreRow(row, URBAN_FIELDS, missing, index, scale, true);
      if (pointSources && pointSources[index] !== undefined && !isOmitted(missing, 'pointSource', index)) {
        place.pointSource = pointSources[index];
      }
      return place;
    })
  };
}

function decodeFreightCompact(data) {
  const { v, scale, omitted, segments, ...metadata } = data;
  if (v !== 1 || scale !== 20 || !Array.isArray(segments)) throw new Error('Invalid freight compact data');
  const missing = omittedFields(omitted);
  return {
    ...metadata,
    segments: segments.map((row, index) => restoreRow(row, FREIGHT_FIELDS, missing, index, scale, false))
  };
}

function ringsToSvgPath(rings, scale = 20) {
  return rings.map(ring => {
    const parts = [];
    for (let i = 0; i < ring.length; i += 2) {
      const x = Math.round(ring[i] * scale) / scale;
      const y = Math.round(ring[i + 1] * scale) / scale;
      parts.push((i ? 'L' : 'M') + x + ',' + y);
    }
    return parts.join('') + (ring.closed === false ? '' : 'Z');
  }).join('');
}

function decodeRegionCompact(data) {
  const { v, scale, rows, columns } = data;
  if (![1, 2].includes(v) || scale !== 20 || !Array.isArray(rows)) throw new Error('Invalid region compact data');
  if (v === 2) {
    for (const field of ['metrics', 'localSources']) {
      for (const [key, entries] of Object.entries(columns[field])) {
        if (entries.length === 1) {
          entries[0].forEach((value, index) => { (rows[index][field] ??= {})[key] = value; });
        } else {
          for (let offset = 0; offset < entries.length; offset += 2) {
            (rows[entries[offset]][field] ??= {})[key] = entries[offset + 1];
          }
        }
      }
    }
  }
  return rows.map(({ rings: encoded, ...record }) => {
    if (encoded === undefined) return record;
    if (typeof encoded !== 'string') throw new Error('Invalid region geometry');
    let offset = 0;
    function readInteger() {
      let value = 0;
      let shift = 0;
      do {
        const digit = REGION_VALUES[encoded.charCodeAt(offset++)];
        if (!(digit >= 0) || shift > 25) throw new Error('Invalid region coordinate');
        value += (digit & 31) * (2 ** shift);
        if (digit < 32) return value % 2 ? -(value + 1) / 2 : value / 2;
        shift += 5;
      } while (true);
    }
    const rings = [];
    while (offset < encoded.length) {
      const count = readInteger();
      const length = 2 * Math.abs(count);
      if (!length || length > encoded.length - offset) throw new Error('Invalid region ring length');
      const ring = new Float32Array(length);
      if (count > 0) ring.closed = false;
      let x = 0;
      let y = 0;
      for (let i = 0; i < length; i += 2) {
        x += readInteger();
        y += readInteger();
        ring[i] = x / scale;
        ring[i + 1] = y / scale;
      }
      rings.push(ring);
    }
    record.rings = rings;
    let path;
    Object.defineProperty(record, 'path', {
      enumerable: true,
      configurable: true,
      get() {
        if (path === undefined) path = ringsToSvgPath(rings, scale);
        return path;
      }
    });
    return record;
  });
}

function decode(bytes, codec, unpacked) {
  const data = JSON.parse(utf8Decode(unpacked ? new Uint8Array(bytes) : gunzipSync(bytes)));
  if (codec === 'json') return data;
  if (codec === 'urban-compact') return decodeUrbanCompact(data);
  if (codec === 'freight-compact') return decodeFreightCompact(data);
  if (codec === 'region-compact') return decodeRegionCompact(data);
  throw new Error('Unknown asset codec: ' + codec);
}

function loadAsset(key, options = {}) {
  if (!Object.prototype.hasOwnProperty.call(manifest.assets, key)) {
    return Promise.reject(new Error('Unknown atlas asset: ' + key));
  }
  const asset = manifest.assets[key];
  const { core, heavy, pending } = state;
  const cache = asset.subpackage ? heavy : core;
  const useCache = options.cache !== false;
  if (useCache && cache.has(key)) {
    const data = cache.get(key);
    if (asset.subpackage) {
      cache.delete(key);
      cache.set(key, data);
    }
    return Promise.resolve(data);
  }
  if (useCache && pending.has(key)) return pending.get(key);

  const currentAdapter = adapter;
  const ready = asset.subpackage ? preloadSubpackage(asset.subpackage) : Promise.resolve();
  const brotli = brotliPaths.has(asset.path);
  const result = ready.then(() => currentAdapter.readFile(asset.path, brotli))
    .then(bytes => decode(bytes, asset.codec, brotli));

  if (!useCache) return result;
  const cached = result.then(data => {
    cache.set(key, data);
    if (asset.subpackage && cache.size > HEAVY_LIMIT) cache.delete(cache.keys().next().value);
    pending.delete(key);
    return data;
  }, error => {
    pending.delete(key);
    throw error;
  });
  pending.set(key, cached);
  return cached;
}

function getManifest() {
  return manifest;
}

module.exports = {
  loadAsset,
  preloadSubpackage,
  clearCache,
  setRuntimeAdapter,
  decodeUrbanCompact,
  decodeFreightCompact,
  decodeRegionCompact,
  ringsToSvgPath,
  getManifest
};
