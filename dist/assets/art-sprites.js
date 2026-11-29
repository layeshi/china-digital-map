'use strict';

const atlasArt = (() => {
  const sprites = new Map();
  const patterns = new WeakMap();
  const budget = 12_000_000;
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
    return Math.max(8, Math.min(192, Math.ceil(pixelsPerUnit / 8) * 8));
  }

  function getSprite(key, density, [left, top, width, height], paint) {
    key += '@' + density;
    let sprite = sprites.get(key);
    if (sprite) {
      sprites.delete(key);
      sprites.set(key, sprite);
      return sprite;
    }
    const image = document.createElement('canvas');
    image.width = Math.ceil(width * density);
    image.height = Math.ceil(height * density);
    const g = image.getContext('2d');
    g.setTransform(density, 0, 0, density, -left * density, -top * density);
    g.lineJoin = g.lineCap = 'round';
    paint(g);
    sprite = {image,left,top,width:image.width / density,height:image.height / density};
    sprites.set(key,sprite);
    pixels += image.width * image.height;
    while (pixels > budget && sprites.size > 1) {
      const [oldKey, old] = sprites.entries().next().value;
      pixels -= old.image.width * old.image.height;
      sprites.delete(oldKey);
    }
    return sprite;
  }

  function drawSprite(g,{image,left,top,width,height},x,y,size = 1) {
    g.drawImage(image,x + left*size,y + top*size,width*size,height*size);
  }

  function makePattern(g,key,size,dpr,paint) {
    let cache = patterns.get(g);
    if (!cache) patterns.set(g,cache = new Map());
    key += ':' + size + ':' + dpr;
    if (cache.has(key)) return cache.get(key);
    const tile = document.createElement('canvas');
    tile.width = tile.height = Math.ceil(192*dpr);
    const brush = tile.getContext('2d');
    brush.scale(tile.width/192,tile.height/192);
    paint(brush,192);
    const pattern = g.createPattern(tile,'repeat');
    pattern.setTransform(new DOMMatrix().scaleSelf(size/tile.width));
    cache.set(key,pattern);
    return pattern;
  }

  function polygon(g,color,...points) {
    g.beginPath();
    for (const [i,[x,y]] of points.entries()) {
      if (i === 0) g.moveTo(x,y);
      else g.lineTo(x,y);
    }
    g.closePath();
    g.fillStyle = color;
    g.fill();
  }

  function ellipse(g,color,x,y,rx,ry) {
    g.beginPath();
    g.ellipse(x,y,rx,ry,0,0,2*Math.PI);
    g.fillStyle=color;
    g.fill();
  }

  function gradient(g,top,bottom,...colors) {
    const fill = g.createLinearGradient(0,top,0,bottom);
    for (const [index,color] of colors.entries()) fill.addColorStop(index/(colors.length-1),color);
    return fill;
  }

  return {rng,bucket,getSprite,drawSprite,makePattern,polygon,ellipse,gradient};
})();
