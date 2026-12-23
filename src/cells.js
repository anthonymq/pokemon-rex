// Pictures as text, for Rex blocks: a Lua block can't show images, only styled text. Every cell becomes
// a "sextant" (Unicode block characters of 2 x 3 dots) in the two colours that fit its dots best.
import fs from "node:fs";
import { decodePng } from "./png.js";

const DX = 2, DY = 3, DOTS = DX * DY;
const CELL_PX = 16; // the height a picture's `dy` nudge is measured in

// The character with the dots of `mask` set (bit 0 top left, 1 top right, 2 middle left...).
export function sextant(mask) {
  if (mask === 0) return " ";
  if (mask === 63) return "█";
  if (mask === 21) return "▌";
  if (mask === 42) return "▐";
  return String.fromCodePoint(0x1fb00 + mask - 1 - (mask > 21) - (mask > 42));
}

const pictures = new Map(); // file -> decoded, or null
function picture(file) {
  if (!pictures.has(file)) {
    let p = null;
    try { p = decodePng(fs.readFileSync(file)); } catch {}
    pictures.set(file, p);
  }
  return pictures.get(file);
}
// A picture (or its `crop`) scaled to cols x rows cells: r, g, b, a for each dot, averaged over its pixels.
const samples = new Map();
const MAX_SAMPLES = 2000;
function sample({ file, cols, rows, dy, crop }) {
  const key = `${file}:${cols}:${rows}:${dy}:${crop ? [crop.x, crop.y, crop.w, crop.h] : ""}`;
  if (samples.has(key)) return samples.get(key);
  const p = picture(file);
  let out = null;
  if (p) {
    const c = crop ?? { x: 0, y: 0, w: p.width, h: p.height };
    const W = cols * DX, H = rows * DY, down = Math.round((dy * DY) / CELL_PX);
    out = new Float32Array(W * H * 4);
    for (let y = down; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = c.x + Math.floor((x * c.w) / W), x1 = Math.max(x0 + 1, c.x + Math.floor(((x + 1) * c.w) / W));
      const y0 = c.y + Math.floor(((y - down) * c.h) / H), y1 = Math.max(y0 + 1, c.y + Math.floor(((y - down + 1) * c.h) / H));
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        if (i < 0 || j < 0 || i >= p.width || j >= p.height) continue;
        const o = (j * p.width + i) * 4, alpha = p.data[o + 3] / 255;
        r += p.data[o] * alpha; g += p.data[o + 1] * alpha; b += p.data[o + 2] * alpha; a += alpha;
      }
      const o = (y * W + x) * 4;
      if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = a / ((x1 - x0) * (y1 - y0));
    }
  }
  if (samples.size >= MAX_SAMPLES) samples.clear();
  samples.set(key, out);
  return out;
}

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const far = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const mean = (list) => [0, 1, 2].map((k) => list.reduce((n, c) => n + c[k], 0) / list.length);
const SAME = 300; // squared distance under which two colours count as one

// One cell's dots as { ch, fg, bg }: split between its two most different colours.
export function quantize(dots) {
  let a = 0, b = 0, most = SAME;
  for (let i = 0; i < DOTS; i++) for (let j = i + 1; j < DOTS; j++) {
    const d = far(dots[i], dots[j]);
    if (d > most) [a, b, most] = [i, j, d];
  }
  if (a === b) {
    const c = hex(mean(dots));
    return { ch: " ", fg: c, bg: c };
  }
  const back = [], front = [];
  let mask = 0;
  dots.forEach((c, i) => {
    if (far(c, dots[b]) < far(c, dots[a])) { front.push(c); mask |= 1 << i; } else back.push(c);
  });
  return { ch: sextant(mask), fg: hex(mean(front)), bg: hex(mean(back)) };
}

// `cells` with `images` (Screen's placements, first to last) drawn into them, as the terminal does it: over
// the cell's background, under its text.
export function paint(cells, images) {
  const drawn = new Map(); // cell -> its dots
  for (const im of images) {
    const px = sample(im);
    if (!px) continue;
    const W = im.cols * DX;
    for (let r = 0; r < im.rows; r++) for (let c = 0; c < im.cols; c++) {
      const cell = cells[im.y + r]?.[im.x + c];
      if (!cell) continue;
      let dots = drawn.get(cell);
      for (let d = 0; d < DOTS; d++) {
        const o = ((r * DY + Math.floor(d / DX)) * W + c * DX + (d % DX)) * 4;
        // Pixel art: a dot is the picture's or it isn't. Blending edges would only blur them.
        if (px[o + 3] < 0.5) continue;
        if (!dots) drawn.set(cell, (dots = Array(DOTS).fill(rgb(cell.bg))));
        dots[d] = [px[o], px[o + 1], px[o + 2]];
      }
    }
  }
  for (const [cell, dots] of drawn) {
    if (cell.ch === " ") Object.assign(cell, quantize(dots), { bold: false });
    else cell.bg = hex(mean(dots));
  }
}

// A row of cells as the block takes it: text, fg, bg, bold (0 or 1) for each run of one style.
export function runs(row) {
  const out = [];
  for (const { ch, fg, bg, bold } of row) {
    const n = out.length, b = bold ? 1 : 0;
    // A space shows no ink: it joins the run before it when the background is the same.
    if (n && out[n - 2] === bg && (ch === " " || (out[n - 3] === fg && out[n - 1] === b))) out[n - 4] += ch;
    else out.push(ch, fg, bg, b);
  }
  return out;
}
