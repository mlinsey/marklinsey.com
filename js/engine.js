// Shared canvas drawing kit.
window.Play = (() => {
  'use strict';

  // ---------- drawing kit ----------

  function mulberry(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const canvasOf = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    return [c, g];
  };
  const rect = (g, color, x, y, w = 1, h = 1) => {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  // A hard-edged disc: canvas arcs antialias, which smears at pixel scale.
  const disc = (g, color, cx, cy, r, squash = 1) => {
    g.fillStyle = color;
    const ry = r * squash;
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
      const t = dy / ry;
      if (Math.abs(t) > 1) continue;
      const half = Math.round(r * Math.sqrt(1 - t * t));
      if (half > 0) g.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2, 1);
    }
  };
  // A sprite from rows of characters and a palette; '.' is transparent.
  const grid = (rows, pal) => {
    const [c, g] = canvasOf(Math.max(...rows.map((r) => r.length)), rows.length);
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== '.' && row[x] !== ' ') rect(g, pal[row[x]], x, y);
      }
    });
    return c;
  };
  const flip = (image) => {
    const [c, g] = canvasOf(image.width, image.height);
    g.translate(image.width, 0);
    g.scale(-1, 1);
    g.drawImage(image, 0, 0);
    return c;
  };
  const hexRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mix = (a, b, t) => {
    const p = hexRgb(a);
    const q = hexRgb(b);
    return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  const kit = { mulberry, clamp, canvasOf, rect, disc, grid, flip, mix, hexRgb };

  return { kit };
})();
