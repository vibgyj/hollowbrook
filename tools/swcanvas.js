/* A minimal software Canvas2D: enough of the API for this game's renderer,
   so frames can actually be rasterised (and written to PNG) without a browser. */
'use strict';
const zlib = require('zlib');
const fs = require('fs');

// ---------------------------------------------------------------- colours
const colorCache = new Map();
function parseColor(s) {
  if (typeof s !== 'string') return [0, 0, 0, 0];
  let v = colorCache.get(s);
  if (v) return v;
  let out = [0, 0, 0, 255];
  if (s[0] === '#') {
    if (s.length === 4) out = [parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16), parseInt(s[3] + s[3], 16), 255];
    else out = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 255];
  } else if (s.startsWith('rgba') || s.startsWith('rgb')) {
    const n = s.replace(/[^0-9.,-]/g, '').split(',').map(Number);
    out = [n[0] | 0, n[1] | 0, n[2] | 0, Math.round((n[3] == null ? 1 : n[3]) * 255)];
  }
  colorCache.set(s, out);
  return out;
}

function Gradient(kind, coords) {
  this.kind = kind; this.c = coords; this.stops = [];
}
Gradient.prototype.addColorStop = function (t, col) {
  this.stops.push([t, parseColor(col)]);
  this.stops.sort((a, b) => a[0] - b[0]);
};
Gradient.prototype.sample = function (x, y) {
  let t;
  if (this.kind === 'radial') {
    const [x0, y0, r0, x1, y1, r1] = this.c;
    const d = Math.hypot(x - x1, y - y1);
    t = (d - r0) / Math.max(0.0001, r1 - r0);
  } else {
    const [x0, y0, x1, y1] = this.c;
    const dx = x1 - x0, dy = y1 - y0;
    t = ((x - x0) * dx + (y - y0) * dy) / Math.max(0.0001, dx * dx + dy * dy);
  }
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const st = this.stops;
  if (!st.length) return [0, 0, 0, 0];
  if (t <= st[0][0]) return st[0][1];
  for (let i = 1; i < st.length; i++) {
    if (t <= st[i][0]) {
      const a = st[i - 1], b = st[i];
      const k = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
      return [a[1][0] + (b[1][0] - a[1][0]) * k, a[1][1] + (b[1][1] - a[1][1]) * k,
              a[1][2] + (b[1][2] - a[1][2]) * k, a[1][3] + (b[1][3] - a[1][3]) * k];
    }
  }
  return st[st.length - 1][1];
};

// ---------------------------------------------------------------- context
function Ctx(canvas) {
  this.canvas = canvas;
  this.fillStyle = '#000';
  this.globalAlpha = 1;
  this.globalCompositeOperation = 'source-over';
  this.imageSmoothingEnabled = false;
  this.font = '8px monospace';
  this.textAlign = 'left';
  this.textBaseline = 'top';
  this.m = [1, 0, 0, 1, 0, 0];
  this.stack = [];
}

Ctx.prototype.save = function () { this.stack.push(this.m.slice().concat([this.globalAlpha, this.globalCompositeOperation])); };
Ctx.prototype.restore = function () {
  const s = this.stack.pop();
  if (!s) return;
  this.m = s.slice(0, 6);
  this.globalAlpha = s[6];
  this.globalCompositeOperation = s[7];
};
Ctx.prototype.translate = function (x, y) {
  const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y;
};
Ctx.prototype.scale = function (sx, sy) {
  const m = this.m; m[0] *= sx; m[1] *= sx; m[2] *= sy; m[3] *= sy;
};
Ctx.prototype.rotate = function (a) {
  const m = this.m, c = Math.cos(a), s = Math.sin(a);
  const a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3];
  m[0] = a0 * c + c0 * s; m[1] = b0 * c + d0 * s;
  m[2] = a0 * -s + c0 * c; m[3] = b0 * -s + d0 * c;
};
Ctx.prototype.setTransform = function (a, b, c, d, e, f) {
  this.m = [a, b, c, d, e, f];
};
Ctx.prototype.xf = function (x, y) {
  const m = this.m;
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
};

function rotatedM(m) { return Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6; }

function blend(d, i, sr, sg, sb, sa, op) {
  if (op === 'destination-out') { d[i + 3] = d[i + 3] * (1 - sa); return; }
  if (op === 'destination-in') { d[i + 3] = d[i + 3] * sa; return; }
  if (op === 'lighter') {
    d[i] = Math.min(255, d[i] + sr * sa);
    d[i + 1] = Math.min(255, d[i + 1] + sg * sa);
    d[i + 2] = Math.min(255, d[i + 2] + sb * sa);
    d[i + 3] = Math.min(255, d[i + 3] + sa * 255);
    return;
  }
  if (op === 'source-atop') {
    const da = d[i + 3] / 255;
    if (da <= 0) return;
    const f = sa;
    d[i] = d[i] * (1 - f) + sr * f;
    d[i + 1] = d[i + 1] * (1 - f) + sg * f;
    d[i + 2] = d[i + 2] * (1 - f) + sb * f;
    return;
  }
  // source-over
  if (sa <= 0) return;
  const da = d[i + 3] / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 0) { d[i + 3] = 0; return; }
  d[i] = (sr * sa + d[i] * da * (1 - sa)) / oa;
  d[i + 1] = (sg * sa + d[i + 1] * da * (1 - sa)) / oa;
  d[i + 2] = (sb * sa + d[i + 2] * da * (1 - sa)) / oa;
  d[i + 3] = oa * 255;
}

Ctx.prototype.fillRect = function (x, y, w, h) {
  const cv = this.canvas, d = cv.data, W = cv.width, H = cv.height;
  const m = this.m;
  const rotated = Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6;
  let x0, y0, x1, y1;
  if (!rotated) {
    const p0 = this.xf(x, y), p1 = this.xf(x + w, y + h);
    x0 = Math.round(Math.min(p0[0], p1[0])); x1 = Math.round(Math.max(p0[0], p1[0]));
    y0 = Math.round(Math.min(p0[1], p1[1])); y1 = Math.round(Math.max(p0[1], p1[1]));
  } else {
    const pts = [this.xf(x, y), this.xf(x + w, y), this.xf(x, y + h), this.xf(x + w, y + h)];
    x0 = Math.round(Math.min(...pts.map(p => p[0]))); x1 = Math.round(Math.max(...pts.map(p => p[0])));
    y0 = Math.round(Math.min(...pts.map(p => p[1]))); y1 = Math.round(Math.max(...pts.map(p => p[1])));
  }
  const grad = this.fillStyle instanceof Gradient ? this.fillStyle : null;
  const col = grad ? null : parseColor(this.fillStyle);
  const ga = this.globalAlpha, op = this.globalCompositeOperation;
  for (let py = Math.max(0, y0); py < Math.min(H, y1); py++)
    for (let px = Math.max(0, x0); px < Math.min(W, x1); px++) {
      const c = grad ? grad.sample(px + 0.5, py + 0.5) : col;
      blend(d, (py * W + px) * 4, c[0], c[1], c[2], (c[3] / 255) * ga, op);
    }
};

Ctx.prototype.clearRect = function (x, y, w, h) {
  const cv = this.canvas, d = cv.data, W = cv.width, H = cv.height;
  const p0 = this.xf(x, y), p1 = this.xf(x + w, y + h);
  for (let py = Math.max(0, Math.round(p0[1])); py < Math.min(H, Math.round(p1[1])); py++)
    for (let px = Math.max(0, Math.round(p0[0])); px < Math.min(W, Math.round(p1[0])); px++) {
      const i = (py * W + px) * 4;
      d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
    }
};

Ctx.prototype.drawImage = function (img) {
  if (!img || !img.data) throw new Error('drawImage: not a canvas');
  let sx = 0, sy = 0, sw = img.width, sh = img.height, dx, dy, dw, dh;
  if (arguments.length === 3) { dx = arguments[1]; dy = arguments[2]; dw = sw; dh = sh; }
  else if (arguments.length === 5) { dx = arguments[1]; dy = arguments[2]; dw = arguments[3]; dh = arguments[4]; }
  else {
    sx = arguments[1]; sy = arguments[2]; sw = arguments[3]; sh = arguments[4];
    dx = arguments[5]; dy = arguments[6]; dw = arguments[7]; dh = arguments[8];
  }
  const cv = this.canvas, d = cv.data, W = cv.width, H = cv.height;
  const m = this.m;
  // destination bounding box of the transformed quad
  const pts = [this.xf(dx, dy), this.xf(dx + dw, dy), this.xf(dx, dy + dh), this.xf(dx + dw, dy + dh)];
  const bx0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0]))));
  const bx1 = Math.min(W, Math.ceil(Math.max(...pts.map(p => p[0]))));
  const by0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1]))));
  const by1 = Math.min(H, Math.ceil(Math.max(...pts.map(p => p[1]))));
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return;
  const i0 = m[3] / det, i1 = -m[1] / det, i2 = -m[2] / det, i3 = m[0] / det;
  const ie = -(m[4] * i0 + m[5] * i2), if_ = -(m[4] * i1 + m[5] * i3);
  const ga = this.globalAlpha, op = this.globalCompositeOperation;
  const opaque = ga >= 1 && op === 'source-over';
  const sd = img.data, sW = img.width;

  /* Fast path for the frame's biggest single operation: blitting the world
     buffer to the screen, unrotated and at a whole-number scale. Stepping
     through the source and filling blocks skips an inverse transform per
     destination pixel, which is most of the cost at full resolution. */
  const zx = dw / sw, zy = dh / sh;
  if (opaque && !rotatedM(m) && m[0] === 1 && m[3] === 1 &&
      zx === zy && zx >= 1 && zx === Math.round(zx)) {
    const z = zx;
    const px0 = dx + m[4], py0 = dy + m[5];
    for (let j = 0; j < sh; j++) {
      const oy0 = Math.round(py0 + j * z);
      if (oy0 + z <= 0 || oy0 >= H) continue;
      for (let i = 0; i < sw; i++) {
        const si = ((sy + j) * sW + (sx + i)) * 4;
        if (!sd[si + 3]) continue;
        const ox0 = Math.round(px0 + i * z);
        for (let yy = Math.max(0, oy0); yy < Math.min(H, oy0 + z); yy++)
          for (let xx = Math.max(0, ox0); xx < Math.min(W, ox0 + z); xx++) {
            const di = (yy * W + xx) * 4;
            d[di] = sd[si]; d[di + 1] = sd[si + 1];
            d[di + 2] = sd[si + 2]; d[di + 3] = sd[si + 3];
          }
      }
    }
    return;
  }
  for (let py = by0; py < by1; py++)
    for (let px = bx0; px < bx1; px++) {
      const cx = px + 0.5, cy = py + 0.5;
      const ux = cx * i0 + cy * i2 + ie, uy = cx * i1 + cy * i3 + if_;
      if (ux < dx || ux >= dx + dw || uy < dy || uy >= dy + dh) continue;
      const tx = sx + Math.floor((ux - dx) / dw * sw);
      const ty = sy + Math.floor((uy - dy) / dh * sh);
      if (tx < 0 || ty < 0 || tx >= img.width || ty >= img.height) continue;
      const si = (ty * sW + tx) * 4;
      const di = (py * W + px) * 4;
      // Fast path for the big one: an opaque source-over blit, which is what
      // upscaling the world buffer to the screen is every single frame.
      if (opaque && sd[si + 3] === 255) {
        d[di] = sd[si]; d[di + 1] = sd[si + 1]; d[di + 2] = sd[si + 2]; d[di + 3] = 255;
      } else {
        blend(d, di, sd[si], sd[si + 1], sd[si + 2], (sd[si + 3] / 255) * ga, op);
      }
    }
};

Ctx.prototype.fillText = function () { /* text is verified numerically, not visually */ };
Ctx.prototype.measureText = function (s) {
  const size = parseInt((this.font.match(/(\d+)px/) || [0, 8])[1], 10) || 8;
  return { width: String(s).length * size * 0.6 };
};
/* Gradients are sampled in device pixels, so their coordinates are baked
   through the transform in force when they are created — which is what a real
   canvas does, and what keeps a gradient drawn inside a scaled layer honest. */
Ctx.prototype.createRadialGradient = function (x0, y0, r0, x1, y1, r1) {
  const m = this.m;
  const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
  const a = this.xf(x0, y0), b = this.xf(x1, y1);
  return new Gradient('radial', [a[0], a[1], r0 * k, b[0], b[1], r1 * k]);
};
Ctx.prototype.createLinearGradient = function (x0, y0, x1, y1) {
  const a = this.xf(x0, y0), b = this.xf(x1, y1);
  return new Gradient('linear', [a[0], a[1], b[0], b[1]]);
};
Ctx.prototype.beginPath = Ctx.prototype.closePath = Ctx.prototype.fill =
  Ctx.prototype.stroke = Ctx.prototype.arc = Ctx.prototype.moveTo =
  Ctx.prototype.lineTo = function () {};

// ----------------------------------------------------------------- canvas
function createCanvas(w, h) {
  const c = {
    nodeName: 'CANVAS',
    style: {},
    data: new Uint8ClampedArray(Math.max(1, w | 0) * Math.max(1, h | 0) * 4),
    on: {},
    addEventListener(n, f) { (c.on[n] = c.on[n] || []).push(f); },
    removeEventListener() {},
    toDataURL: () => 'data:image/png;base64,'
  };
  let ctx = null;
  Object.defineProperty(c, 'width', {
    get() { return c._w; },
    set(v) { c._w = Math.max(1, v | 0); c.data = new Uint8ClampedArray(c._w * (c._h || 1) * 4); }
  });
  Object.defineProperty(c, 'height', {
    get() { return c._h; },
    set(v) { c._h = Math.max(1, v | 0); c.data = new Uint8ClampedArray((c._w || 1) * c._h * 4); }
  });
  c._w = Math.max(1, w | 0); c._h = Math.max(1, h | 0);
  c.data = new Uint8ClampedArray(c._w * c._h * 4);
  c.getContext = () => (ctx || (ctx = new Ctx(c)));
  return c;
}

// -------------------------------------------------------------------- PNG
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Write a canvas to a PNG, optionally nearest-neighbour upscaled. */
function writePNG(canvas, file, zoom) {
  zoom = zoom || 1;
  const W = canvas.width * zoom, H = canvas.height * zoom;
  const raw = Buffer.alloc(H * (W * 4 + 1));
  const src = canvas.data;
  let o = 0;
  for (let y = 0; y < H; y++) {
    raw[o++] = 0;
    const sy = (y / zoom) | 0;
    for (let x = 0; x < W; x++) {
      const sx = (x / zoom) | 0;
      const i = (sy * canvas.width + sx) * 4;
      raw[o++] = src[i]; raw[o++] = src[i + 1]; raw[o++] = src[i + 2]; raw[o++] = src[i + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]));
  return file;
}

module.exports = { createCanvas, writePNG };
