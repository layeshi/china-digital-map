'use strict';

const { buildCanvasPath, parseSvgPath, pointInRings, pointToPolylineDistSq } = require('../geometry');
const { shape } = require('../map-engine');

function number(value, unit = '', digits = 2) {
  return Number.isFinite(value) ? value.toLocaleString('zh-CN', { maximumFractionDigits: digits }) +
    (unit ? (unit === '%' ? unit : ' ' + unit) : '') : '暂无数据';
}

function lines(entries) {
  return entries.map(([label, value]) => ({ label, value: value == null || value === '' ? '暂无数据' : String(value) }));
}

function detail(title, entries = [], note = '', extra = {}) {
  return { title, lines: lines(entries), note, ...extra };
}

function legend(title, description = title, colors = []) {
  return { title, description, items: colors.map(([color, label], id) => ({ id, color, label })) };
}

function options(items) {
  return items.map(item => {
    const [id, label] = Array.isArray(item) ? item : [item, item];
    return { id: String(id), label: String(label) };
  });
}

function select(id, label, input, value, chips = false) {
  const items = options(input);
  const index = Math.max(0, items.findIndex(item => item.id === String(value)));
  return { id, label, kind: chips ? 'chips' : 'picker', options: items,
    index, value: items[index]?.id ?? '', text: items[index]?.label ?? '暂无选项' };
}

function input(id, label, value = '', numeric = false) {
  return { id, label, kind: 'input', value: String(value ?? ''), numeric };
}

function matching(value, query) {
  return String(value ?? '').toLowerCase().includes(String(query ?? '').trim().toLowerCase());
}

function listed(items, state, makeRow, size = 16) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.max(0, Math.min(pages - 1, Number(state.page) || 0));
  return { count: items.length, page, pages, rows: items.slice(page * size, (page + 1) * size).map(makeRow) };
}

function row(id, title, value = '', note = '', bar = 0) {
  return { id: String(id), title: String(title), value: String(value ?? ''), note: String(note ?? ''), bar };
}

function csv(header, rows) {
  const escape = value => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  return [header, ...rows].map(values => values.map(escape).join(',')).join('\r\n');
}

function dot(ctx, x, y, radius, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function nearest(point, pixels, limit = 121) {
  let result = null;
  for (const pixel of pixels) {
    const distance = (point.x - pixel.x) ** 2 + (point.y - pixel.y) ** 2;
    if (distance < (pixel.radius ? pixel.radius ** 2 : limit) && distance < limit) {
      limit = distance;
      result = pixel.item;
    }
  }
  return result;
}

function visible(engine, x, y, pad = 12) {
  const view = engine.view;
  return x > -pad && x < view.width + pad && y > -pad && y < view.height + pad;
}

function worldBounds(engine, pad = 0) {
  const first = engine.worldAt(-pad, -pad);
  const last = engine.worldAt(engine.view.width + pad, engine.view.height + pad);
  return [first.x, first.y, last.x, last.y];
}

function intersects([l, t, r, b], [left, top, right, bottom]) {
  return l <= right && r >= left && t <= bottom && b >= top;
}

function path(canvas, trace) {
  if (typeof canvas.createPath2D !== 'function') return { trace };
  const target = canvas.createPath2D();
  trace(target);
  return target;
}

function memoize(make) {
  const cache = new WeakMap();
  return value => {
    if (!cache.has(value)) cache.set(value, make(value));
    return cache.get(value);
  };
}

function position(entry) {
  return entry.position ?? entry.point ?? [entry.x, entry.y];
}

function points(ctx, engine, items, style, cell = 0) {
  const occupied = new Set();
  const pixels = [];
  for (const item of items) {
    const [wx, wy] = position(item);
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) continue;
    const { x, y } = engine.screenAt(wx, wy);
    if (!visible(engine, x, y)) continue;
    const key = cell && Math.floor(x / cell) + ',' + Math.floor(y / cell);
    if (key && occupied.has(key)) continue;
    if (key) occupied.add(key);
    const { radius = 5, color, stroke = '#172629', width = 1 } = style(item);
    dot(ctx, x, y, radius, color, stroke, width);
    pixels.push({ x, y, item, radius: Math.max(10, radius + 3) });
  }
  return pixels;
}

module.exports = { number, lines, detail, legend, select, input, matching, listed, row, csv, dot, nearest, visible,
  worldBounds, intersects, path, memoize, position, points, shape, buildCanvasPath, parseSvgPath,
  pointInRings, pointToPolylineDistSq };
