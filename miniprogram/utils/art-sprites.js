'use strict';

const sprites = new Map();
const pixelBudget = 12_000_000;
let patterns = new WeakMap();
let pixels = 0;

function rng(q, r = 0, salt = 0) {
  let seed = Math.imul(q, 0x9e3779b1) ^ Math.imul(r, 0x85ebca77) ^ Math.imul(salt, 0xc2b2ae3d);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ (seed >>> 15), seed | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function bucket(pixelsPerUnit) {
  return Number.isFinite(pixelsPerUnit) ? Math.max(8, Math.min(192, Math.ceil(pixelsPerUnit / 8) * 8)) : 8;
}

function offscreen(width, height) {
  if (typeof wx === 'undefined' || typeof wx.createOffscreenCanvas !== 'function') return null;
  if (![width, height].every(Number.isFinite) || width < 1 || height < 1) return null;
  try {
    return wx.createOffscreenCanvas({ type: '2d', width, height }) || null;
  } catch (_) {
    return null;
  }
}

function getSprite(key, density, [left, top, width, height], paint) {
  const fallback = { paint, left, top, width, height };
  if (![left, top, width, height, density].every(Number.isFinite) || density <= 0) return fallback;
  key += '@' + density;
  const cached = sprites.get(key);
  if (cached) {
    sprites.delete(key);
    sprites.set(key, cached);
    return cached;
  }
  const w = Math.ceil(width * density), h = Math.ceil(height * density);
  const cost = w * h;
  if (cost > pixelBudget) return fallback;
  const image = offscreen(w, h);
  const brush = image?.getContext('2d');
  if (!brush || typeof brush.setTransform !== 'function') return fallback;
  brush.setTransform(density, 0, 0, density, -left * density, -top * density);
  brush.lineJoin = brush.lineCap = 'round';
  paint(brush);
  const sprite = { image, left, top, width: w / density, height: h / density, paint, cost };
  sprites.set(key, sprite);
  pixels += cost;
  while (pixels > pixelBudget) {
    const [oldKey, old] = sprites.entries().next().value;
    pixels -= old.cost;
    sprites.delete(oldKey);
  }
  return sprite;
}

function drawSprite(g, { image, paint, left, top, width, height }, x, y, size = 1) {
  if (![left, top, width, height, x, y, size].every(Number.isFinite) || size <= 0 || width <= 0 || height <= 0) return;
  if (image && typeof g.drawImage === 'function') {
    const rect = [x + left * size, y + top * size, width * size, height * size];
    if (rect.every(Number.isFinite)) g.drawImage(image, ...rect);
    return;
  }
  g.save();
  try {
    g.translate(x, y);
    g.scale(size, size);
    g.lineJoin = g.lineCap = 'round';
    paint(g);
  } finally {
    g.restore();
  }
}

function makePattern(g, key, size, dpr, paint) {
  if (typeof g.createPattern !== 'function' || !Number.isFinite(size) || size <= 0 || size > 1024) return null;
  let cache = patterns.get(g);
  if (!cache) patterns.set(g, cache = new Map());
  const side = Math.max(1, Math.round(size));
  const sampledSide = Math.max(side, Math.min(384, Math.ceil(192 * dpr) || 192));
  key += ':' + side + ':' + sampledSide;
  if (cache.has(key)) return cache.get(key);

  function tilePattern(pixels) {
    const tile = offscreen(pixels, pixels);
    const brush = tile?.getContext('2d');
    if (!brush) return null;
    brush.scale(pixels / 192, pixels / 192);
    paint(brush, 192);
    return g.createPattern(tile, 'repeat');
  }

  let pattern = tilePattern(side);
  if (pattern && sampledSide > side && typeof pattern.setTransform === 'function') {
    const larger = tilePattern(sampledSide);
    if (typeof larger?.setTransform === 'function') {
      try {
        const scale = size / sampledSide;
        larger.setTransform({ a:scale,b:0,c:0,d:scale,e:0,f:0 });
        pattern = larger;
      } catch (_) {
        // The original tile already repeats at the requested size.
      }
    }
  }
  if (pattern) {
    cache.set(key, pattern);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
  }
  return pattern;
}

function polygon(g, color, ...points) {
  if (!points.length || points.some(point => !point.every(Number.isFinite))) return;
  g.beginPath();
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function ellipse(g, color, x, y, rx, ry) {
  if (![x, y, rx, ry].every(Number.isFinite) || rx <= 0 || ry <= 0) return;
  if (typeof g.ellipse === 'function') {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    return;
  }
  g.save();
  try {
    g.translate(x, y);
    g.scale(rx, ry);
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  } finally {
    g.restore();
  }
}

function gradient(g, top, bottom, ...colors) {
  const fallback = colors[Math.floor(colors.length / 2)];
  if (colors.length < 2 || ![top, bottom].every(Number.isFinite) || typeof g.createLinearGradient !== 'function') return fallback;
  const fill = g.createLinearGradient(0, top, 0, bottom);
  if (!fill || typeof fill.addColorStop !== 'function') return fallback;
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function radialGradient(g, x0, y0, r0, x1, y1, r1, stops) {
  const fallback = stops[Math.floor(stops.length / 2)]?.[1];
  if (![x0, y0, r0, x1, y1, r1].every(Number.isFinite) || r0 < 0 || r1 < 0 ||
      typeof g.createRadialGradient !== 'function') return fallback;
  const fill = g.createRadialGradient(x0, y0, r0, x1, y1, r1);
  if (!fill || typeof fill.addColorStop !== 'function') return fallback;
  for (const [offset, color] of stops) fill.addColorStop(offset, color);
  return fill;
}

function rounded(g, x, y, width, height, radius, fill) {
  if (![x, y, width, height, radius, x + width, y + height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + width - r, y);
  g.quadraticCurveTo(x + width, y, x + width, y + r);
  g.lineTo(x + width, y + height - r);
  g.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  g.lineTo(x + r, y + height);
  g.quadraticCurveTo(x, y + height, x, y + height - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

function bezier(g, cp1x, cp1y, cp2x, cp2y, x, y) {
  if (![cp1x, cp1y, cp2x, cp2y, x, y].every(Number.isFinite)) return;
  if (typeof g.bezierCurveTo === 'function') g.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y);
  else g.quadraticCurveTo(cp1x / 2 + cp2x / 2, cp1y / 2 + cp2y / 2, x, y);
}

function clearCaches() {
  sprites.clear();
  patterns = new WeakMap();
  pixels = 0;
}

module.exports = { rng, bucket, getSprite, drawSprite, makePattern, polygon, ellipse, gradient, radialGradient,
  rounded, bezier, clearCaches, offscreen };
