// PNG reading: where a sprite's art is (its size and the box around its opaque pixels), and a whole
// picture's pixels. In a terminal the picture itself is drawn by the terminal (kitty graphics), not by us.
import fs from "node:fs";
import zlib from "node:zlib";

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const cache = new Map();

export function pngInfo(file) {
  if (cache.has(file)) return cache.get(file);
  let info = null;
  try {
    info = read(fs.readFileSync(file));
  } catch {}
  cache.set(file, info);
  return info;
}

// A PNG's header and transparency, and its rows unfiltered one by one: `each(y, row)`.
function scan(buf, each) {
  let pos = 8, plte = null, trns = null;
  const png = { width: 0, height: 0, depth: 8, type: 6, interlace: 0 };
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), kind = buf.toString("latin1", pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (kind === "IHDR") Object.assign(png, { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], type: data[9], interlace: data[12] });
    else if (kind === "PLTE") plte = data;
    else if (kind === "tRNS") trns = data;
    else if (kind === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const { width, height, depth, type } = png, channels = CHANNELS[type];
  Object.assign(png, { channels, plte, trns });
  const row = each(png);
  if (!row) return png;
  const bpp = Math.max(1, (channels * depth) >> 3), stride = Math.ceil((width * channels * depth) / 8);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  let line = Buffer.alloc(stride), prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const at = y * (stride + 1), filter = raw[at];
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = raw[at + 1 + i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = v & 255;
    }
    row(y, line);
    [line, prev] = [prev, line];
  }
  return png;
}
// The value at `x` of a row with less than 8 bits per sample (a palette index, or a grey).
const packed = (line, x, depth) => {
  const bit = x * depth;
  return (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
};

function read(buf) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  const { width, height } = scan(buf, ({ width, depth, type, interlace, channels, trns }) => {
    // Without per-pixel transparency (or interlaced, which sprites aren't) the box is the picture.
    if (interlace || depth === 16 || type === 0 || type === 2) return null;
    return (y, line) => {
      for (let x = 0; x < width; x++) {
        let alpha;
        if (type === 3) {
          const index = packed(line, x, depth);
          alpha = trns && index < trns.length ? trns[index] : 255;
        } else alpha = line[x * channels + channels - 1];
        if (alpha <= 16) continue;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    };
  });
  return { width, height, box: x1 < 0 ? { x: 0, y: 0, w: width, h: height } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

// A whole picture as RGBA bytes, for the text cells of src/cells.js.
export function decodePng(buf) {
  let data;
  const { width, height } = scan(buf, ({ width, height, depth, type, interlace, channels, plte, trns }) => {
    if (interlace || depth === 16) throw new Error("interlaced and 16-bit PNGs are not supported");
    data = Buffer.alloc(width * height * 4);
    return (y, line) => {
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        if (type === 3) {
          const k = packed(line, x, depth);
          data[o] = plte[k * 3]; data[o + 1] = plte[k * 3 + 1]; data[o + 2] = plte[k * 3 + 2];
          data[o + 3] = trns && k < trns.length ? trns[k] : 255;
        } else if (type === 0 || type === 4) {
          data[o] = data[o + 1] = data[o + 2] = type === 4 || depth === 8 ? line[x * channels] : (packed(line, x, depth) * 255) / ((1 << depth) - 1);
          data[o + 3] = type === 4 ? line[x * 2 + 1] : 255;
        } else {
          for (let k = 0; k < 3; k++) data[o + k] = line[x * channels + k];
          data[o + 3] = type === 6 ? line[x * 4 + 3] : 255;
        }
      }
    };
  });
  return { width, height, data };
}

// A square crop around the art, at least `min` wide, kept inside the picture. Sprites have
// wide empty margins; cropping them lets a small cell box show the Pokemon, not the margin.
export function cropSquare(file, min = 40) {
  const info = pngInfo(file);
  if (!info) return null;
  const { width, height, box } = info;
  const side = Math.min(width, height, Math.max(min, box.w, box.h) + 2);
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const x = Math.round(Math.max(0, Math.min(width - side, cx - side / 2)));
  // Keep feet on the ground: bias the crop to the art's bottom edge.
  const y = Math.round(Math.max(0, Math.min(height - side, Math.min(cy - side / 2, box.y + box.h + 1 - side))));
  return { x, y: Math.max(0, y), w: side, h: side };
}
