'use strict';

function readSvgPath(d) {
  const tokens = /[A-Za-z]|[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?/g;
  const separator = /^[,\s]*$/;
  const paths = [];
  let points = [];
  let position = 0;
  let command;
  let pendingX;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let match;

  function finish(closed) {
    if (points.length) paths.push({ ring: new Float32Array(points), closed });
    points = [];
  }

  while ((match = tokens.exec(d))) {
    if (!separator.test(d.slice(position, match.index))) throw new Error('Invalid SVG path separator');
    position = tokens.lastIndex;
    const token = match[0];
    if (/^[A-Za-z]$/.test(token)) {
      if (pendingX !== undefined || (command && !points.length)) throw new Error('Incomplete SVG point');
      if (token === 'Z' || token === 'z') {
        if (points.length === 0) throw new Error('Unexpected SVG close command');
        finish(true);
        x = startX;
        y = startY;
        command = undefined;
      } else {
        if (!/^[MLml]$/.test(token)) throw new Error('Unsupported SVG command: ' + token);
        if ((token === 'L' || token === 'l') && points.length === 0) {
          if (!paths.length) throw new Error('SVG path must start with a move');
          points.push(x, y);
        }
        command = token;
      }
      continue;
    }
    if (!command) throw new Error('Missing SVG path command');
    const coordinate = Number(token);
    if (!Number.isFinite(coordinate)) throw new Error('Invalid SVG coordinate');
    if (pendingX === undefined) {
      pendingX = coordinate;
      continue;
    }
    const relative = command === 'm' || command === 'l';
    x = relative ? x + pendingX : pendingX;
    y = relative ? y + coordinate : coordinate;
    pendingX = undefined;
    if (command === 'M' || command === 'm') {
      finish(false);
      startX = x;
      startY = y;
      command = relative ? 'l' : 'L';
    }
    points.push(x, y);
  }
  if (pendingX !== undefined || (command && !points.length) || !separator.test(d.slice(position))) {
    throw new Error('Incomplete SVG path');
  }
  finish(false);
  return paths;
}

function parseSvgPath(d) {
  return readSvgPath(d).map(path => path.ring);
}

function buildCanvasPath(canvas, ringsOrPathStr) {
  const rings = (typeof ringsOrPathStr === 'string'
    ? readSvgPath(ringsOrPathStr)
    : ringsOrPathStr.map(ring => ({ ring, closed: ring.closed !== false })))
    .filter(({ ring }) => ring.length && ring.length % 2 === 0 && ring.every(Number.isFinite));
  function trace(target) {
    for (const { ring, closed } of rings) {
      target.moveTo(ring[0], ring[1]);
      for (let i = 2; i < ring.length; i += 2) target.lineTo(ring[i], ring[i + 1]);
      if (closed) target.closePath();
    }
  }
  if (typeof canvas?.createPath2D !== 'function') return { trace };
  const path = canvas.createPath2D();
  trace(path);
  return path;
}

function shape(ctx, path, mode, rule) {
  if (!path) return;
  if (typeof path.trace === 'function') {
    ctx.beginPath();
    path.trace(ctx);
    if (rule) ctx[mode](rule);
    else ctx[mode]();
  } else if (rule) ctx[mode](path, rule);
  else ctx[mode](path);
}

function pointInRings(x, y, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ay = ring[i + 1];
      const by = ring[j + 1];
      if ((ay > y) !== (by > y)) {
        const ax = ring[i];
        if (x < ax + (ring[j] - ax) * (y - ay) / (by - ay)) inside = !inside;
      }
    }
  }
  return inside;
}

function pointInRegion(x, y, region, getRings) {
  if (region.bounds) {
    const [left, top, right, bottom] = region.bounds;
    if (x < left || x > right || y < top || y > bottom) return false;
  }
  const rings = getRings(region);
  return Boolean(rings && pointInRings(x, y, rings));
}

function pointToPolylineDistSq(x, y, parts) {
  let closest = Infinity;
  for (const part of parts) {
    if (part.length === 0) continue;
    const flat = typeof part[0] === 'number';
    let ax = flat ? part[0] : part[0][0];
    let ay = flat ? part[1] : part[0][1];
    closest = Math.min(closest, (x - ax) ** 2 + (y - ay) ** 2);
    const stride = flat ? 2 : 1;
    for (let i = stride; i < part.length; i += stride) {
      const bx = flat ? part[i] : part[i][0];
      const by = flat ? part[i + 1] : part[i][1];
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSq = dx * dx + dy * dy;
      if (lengthSq) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSq));
        closest = Math.min(closest, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
      }
      ax = bx;
      ay = by;
    }
  }
  return closest;
}

module.exports = { readSvgPath, parseSvgPath, buildCanvasPath, shape, pointInRings, pointInRegion, pointToPolylineDistSq };
