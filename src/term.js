// A small terminal UI kit: a cell buffer with true color, kitty-graphics pictures placed on
// cell boxes, keyboard and mouse input, and a redraw loop. No dependencies.
import fs from "node:fs";
import path from "node:path";
import { STATE_DIR, ROOT, readJson } from "./herdr.js";
import { cropSquare } from "./png.js";
import { paint, runs } from "./cells.js";

// The Pokedex device palette, from pokemon-herdr's layout.
export const C = {
  red: "#9b293a", redDark: "#641b2b", body: "#812535", pink: "#e8797d", rose: "#f3bfba", cream: "#f7eed7",
  lcd: "#d9e8bc", lcdDim: "#b9cc9b", green: "#244438", band: "#355746", ink: "#17251f", cyan: "#71d5df",
  lens: "#298eaa", yellow: "#ffcc67", amber: "#ffd07a", gold: "#e8c35a", flame: "#b4472f", mute: "#819788",
  soft: "#b6c6b8", off: "#6e2930", done: "#b9dc92",
};

// In a native Rex block (src/blocks.js) a view has no terminal: frames go out on stdout as the rows that
// changed, input comes in on stdin, one JSON message a line. Pictures become text cells (cells.js).
export const IN_BLOCK = process.env.POKEDEX_UI === "block";

// The pixel font (PxPlus IBM VGA) as pictures: one strip of glyphs per ink, drawn by
// tools/make_art.py. A glyph has the shape of a terminal cell, so text set with
// Screen.pixel() lines up with ordinary text.
export const art = (name) => path.join(ROOT, "assets", "ui", `${name}.png`);
// A status light, as a picture of 2 cells or a dot.
const LIGHTS = { yellow: C.yellow, cyan: C.cyan, lcd: C.lcd, off: C.off };
export const light = (s, slot, colour, x, y) => s.image(slot, art(`light-${colour}`), x, y, 2, 1, { crop: false, alt: ["●", LIGHTS[colour]] });
const FONT = readJson(art("font").replace(/\.png$/, ".json"), { glyphs: "", w: 32, h: 64 });
const INKS = { cream: C.cream, ink: C.ink, rose: C.rose, lcd: C.lcd, mute: C.mute, band: C.band, flame: C.flame, cyan: C.cyan, amber: C.amber, soft: C.soft };

const rgb = (hex) => `${parseInt(hex.slice(1, 3), 16)};${parseInt(hex.slice(3, 5), 16)};${parseInt(hex.slice(5, 7), 16)}`;
const ESC = "\x1b";

export const clip = (text, w) => {
  const chars = [...String(text ?? "")];
  if (w <= 0) return "";
  return chars.length <= w ? chars.join("") : `${chars.slice(0, Math.max(0, w - 1)).join("")}…`;
};
export const pad = (text, w) => {
  const s = clip(text, w);
  return s + " ".repeat(Math.max(0, w - [...s].length));
};
export const len = (text) => [...String(text ?? "")].length;
export const ago = (ms) => {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
};
export const wrap = (text, w, max = 3) => {
  const lines = [];
  let line = "";
  for (const word of String(text ?? "").split(/\s+/).filter(Boolean)) {
    if (len(line) + len(word) + (line ? 1 : 0) > w && line) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.slice(0, max).map((l) => clip(l, w));
};

export class Screen {
  constructor(out = process.stdout) {
    this.out = out;
    this.cols = out.columns || 80;
    this.rows = out.rows || 24;
    this.prevRows = [];
    this.images = new Map(); // file -> image id
    this.slots = new Map(); // slot -> { id, pid, sig }
    this.pids = new Map(); // slot -> placement id, kept so a redrawn picture replaces itself
    this.sent = new Set(); // image ids the terminal has been given since the last refresh
    this.wanted = new Map();
    this.nextImage = 1;
    this.nextPlacement = 1;
    this.phase = 0;
    this.hits = [];
    this.cells = [];
  }
  start() {
    this.out.write(`${ESC}[?1049h${ESC}[?25l${ESC}[?1000h${ESC}[?1006h${ESC}[?1004h${ESC}[2J`);
  }
  stop() {
    this.out.write(`${ESC}_Ga=d,d=A,q=2${ESC}\\${ESC}[?1004l${ESC}[?1006l${ESC}[?1000l${ESC}[?25h${ESC}[?1049l`);
  }
  resize() {
    this.cols = this.out.columns || 80;
    this.rows = this.out.rows || 24;
    this.out.write(`${ESC}_Ga=d,d=a,q=2${ESC}\\${ESC}[2J`);
    this.refresh();
  }
  // Forget what the terminal is believed to show, so the next flush sends everything again:
  // text, picture data and placements. Rex can drop a pane's pictures when its tab is hidden
  // and shown again (after a teleport, say) without telling the program, so views call this
  // on a timer and whenever the pane is resized or focused. Ids stay the same, so pictures
  // that are still there are replaced in place.
  refresh() {
    this.prevRows = [];
    this.slots.clear();
    this.sent.clear();
  }
  begin(bg = C.red, fg = C.cream) {
    this.base = { bg, fg };
    this.cells = Array.from({ length: this.rows }, () => Array.from({ length: this.cols }, () => ({ ch: " ", fg, bg, bold: false })));
    this.wanted = new Map();
    this.hits = [];
  }
  // Text at a cell. Style keys left out keep what the cell already has (its background, mostly).
  put(x, y, text, style = {}) {
    if (y < 0 || y >= this.rows) return;
    let i = 0;
    for (const ch of String(text)) {
      const cx = x + i++;
      if (cx < 0 || cx >= this.cols) continue;
      const cell = this.cells[y][cx];
      cell.ch = ch;
      if (style.fg) cell.fg = style.fg;
      if (style.bg) cell.bg = style.bg;
      cell.bold = !!style.bold;
    }
  }
  fill(x, y, w, h, bg, fg) {
    for (let r = Math.max(0, y); r < Math.min(this.rows, y + h); r++) {
      for (let c = Math.max(0, x); c < Math.min(this.cols, x + w); c++) {
        const cell = this.cells[r][c];
        cell.ch = " ";
        cell.bg = bg;
        if (fg) cell.fg = fg;
        cell.bold = false;
      }
    }
  }
  // A horizontal meter of `w` cells.
  bar(x, y, w, into, on, off) {
    const n = Math.round(Math.max(0, Math.min(1, into)) * w);
    this.put(x, y, "━".repeat(n), { fg: on });
    this.put(x + n, y, "━".repeat(Math.max(0, w - n)), { fg: off });
  }
  // A picture over a box of cells. `slot` names the place so a moved picture replaces itself.
  // The art is cropped square around its opaque pixels; `dy` nudges it down by pixels (bobbing).
  // `rect` shows one part of the picture instead. `alt` ([text, colour]) stands for a picture of words
  // where pictures are drawn as text cells, too coarse to read.
  image(slot, file, x, y, cols, rows, { dy = 0, crop = true, min = 40, rect = null, alt = null } = {}) {
    if (IN_BLOCK && alt) return this.put(x, y, clip(alt[0], cols), { fg: alt[1], bold: true });
    if (x < 0 || y < 0 || x + cols > this.cols || y + rows > this.rows) return;
    this.wanted.set(slot, { file, x, y, cols, rows, dy, crop: rect ?? (crop ? cropSquare(file, min) : null) });
  }
  // Text in the pixel font, one picture per letter. `ink` is a palette name; `size` 2 doubles
  // the letters (two cells by two rows each). Returns the cells used. A letter the font strip
  // lacks is written as ordinary text.
  pixel(slot, x, y, text, ink = "cream", size = 1) {
    if (IN_BLOCK) {
      const letters = [...String(text)];
      this.put(x, y, letters.join(" ".repeat(size - 1)), { fg: INKS[ink] ?? C.cream, bold: size > 1 });
      return letters.length * size;
    }
    const file = art(`font-${ink}`);
    let i = 0;
    for (const ch of String(text)) {
      const at = FONT.glyphs.indexOf(ch), cx = x + i * size;
      i++;
      if (ch === " ") continue;
      if (at < 0) this.put(cx, y, ch, { fg: INKS[ink] ?? C.cream });
      else this.image(`${slot}:${i}`, file, cx, y, size, size, { rect: { x: at * FONT.w, y: 0, w: FONT.w, h: FONT.h } });
    }
    return i * size;
  }
  // A clickable box: `fn(ev)` runs on a mouse press inside it. Later boxes win.
  hit(x, y, w, h, fn) {
    this.hits.push({ x, y, w, h, fn });
  }
  click(ev) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (ev.x >= h.x && ev.x < h.x + h.w && ev.y >= h.y && ev.y < h.y + h.h) return h.fn(ev), true;
    }
    return false;
  }
  // The cells with the pictures in them, as rows of runs (cells.js), for a native block.
  rowsAsText() {
    paint(this.cells, [...this.wanted.values()]);
    return this.cells.map(runs);
  }
  flush() {
    if (IN_BLOCK) return this.send();
    let out = "";
    this.pending = "";
    for (let y = 0; y < this.rows; y++) {
      let line = "", last = "";
      for (const cell of this.cells[y]) {
        const style = `${cell.bold ? "1" : "22"};38;2;${rgb(cell.fg)};48;2;${rgb(cell.bg)}`;
        if (style !== last) {
          line += `${ESC}[${style}m`;
          last = style;
        }
        line += cell.ch;
      }
      if (line !== this.prevRows[y]) {
        out += `${ESC}[${y + 1};1H${line}`;
        this.prevRows[y] = line;
      }
    }
    for (const [slot, old] of this.slots) {
      const want = this.wanted.get(slot);
      if (want && sig(want) === old.sig) continue;
      out += `${ESC}_Ga=d,d=i,i=${old.id},p=${old.pid},q=2${ESC}\\`;
      this.slots.delete(slot);
    }
    for (const [slot, want] of this.wanted) {
      if (this.slots.has(slot)) continue;
      const id = this.load(want.file);
      if (!id) continue;
      out += this.pending; // the picture's data, when the terminal doesn't have it yet
      this.pending = "";
      if (!this.pids.has(slot)) this.pids.set(slot, this.nextPlacement++);
      const pid = this.pids.get(slot);
      const crop = want.crop ? `,x=${want.crop.x},y=${want.crop.y},w=${want.crop.w},h=${want.crop.h}` : "";
      // z=-1 draws under text, so marks written on the same cells stay readable.
      out += `${ESC}[${want.y + 1};${want.x + 1}H${ESC}_Ga=p,i=${id},p=${pid},c=${want.cols},r=${want.rows}${crop}${want.dy ? `,Y=${want.dy}` : ""},z=-1,C=1,q=2${ESC}\\`;
      this.slots.set(slot, { id, pid, sig: sig(want) });
    }
    if (out) this.out.write(`${ESC}[?2026h${out}${ESC}[0m${ESC}[?2026l`);
  }
  // To a native block: the rows that changed since the last frame, all of them after a refresh().
  send() {
    const full = !this.prevRows.length, rows = {};
    this.rowsAsText().forEach((row, y) => {
      const now = JSON.stringify(row);
      if (now === this.prevRows[y]) return;
      this.prevRows[y] = now;
      rows[y + 1] = row;
    });
    if (full || Object.keys(rows).length) this.out.write(`${JSON.stringify({ rows, full })}\n`);
  }
  // Sends a PNG to the terminal; placements refer to it by id afterwards. Returns the escape
  // text to send (empty when the terminal already has it) and the id.
  load(file) {
    let id = this.images.get(file);
    if (id === 0) return 0;
    if (id && this.sent.has(id)) return id;
    let data;
    try {
      data = fs.readFileSync(file).toString("base64");
    } catch {
      this.images.set(file, 0);
      return 0;
    }
    id ??= this.nextImage++;
    let out = "";
    for (let at = 0; at < data.length; at += 4096) {
      const more = at + 4096 < data.length ? 1 : 0;
      out += `${ESC}_G${at === 0 ? `a=t,f=100,i=${id},q=2,` : ""}m=${more};${data.slice(at, at + 4096)}${ESC}\\`;
    }
    this.pending += out;
    this.images.set(file, id);
    this.sent.add(id);
    return id;
  }
}
const sig = (w) => `${w.file}:${w.x}:${w.y}:${w.cols}:${w.rows}:${w.dy}:${w.crop ? `${w.crop.x},${w.crop.y},${w.crop.w},${w.crop.h}` : ""}`;

// Turns raw terminal input into events: { key } for keys, { mouse, x, y, button } for presses.
const KEYS = { "[A": "up", "[B": "down", "[C": "right", "[D": "left", "[H": "home", "[F": "end", "[5~": "pageup", "[6~": "pagedown", "[Z": "shift+tab", OA: "up", OB: "down", OC: "right", OD: "left" };
export function parseInput(data) {
  const events = [];
  let s = data;
  while (s.length) {
    let m;
    if ((m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(s))) {
      const b = Number(m[1]);
      if (b & 64) events.push({ wheel: b & 1 ? 1 : -1, x: Number(m[2]) - 1, y: Number(m[3]) - 1 });
      else if (m[4] === "M" && !(b & 32)) events.push({ mouse: true, button: b & 3, x: Number(m[2]) - 1, y: Number(m[3]) - 1 });
      s = s.slice(m[0].length);
    } else if ((m = /^\x1b(\[[0-9;?]*[A-Za-z~]|O[A-D])/.exec(s))) {
      if (KEYS[m[1]]) events.push({ key: KEYS[m[1]] });
      else if (m[1] === "[I") events.push({ focus: true });
      s = s.slice(m[0].length);
    } else if ((m = /^\x1b[_P\]][^\x1b\x07]*(\x1b\\|\x07)/.exec(s))) {
      s = s.slice(m[0].length); // a terminal reply (graphics, colors): not for us
    } else if (s[0] === ESC) {
      events.push({ key: "escape" });
      s = s.slice(1);
    } else {
      const ch = [...s][0];
      const code = ch.codePointAt(0);
      if (ch === "\r" || ch === "\n") events.push({ key: "enter" });
      else if (ch === "\t") events.push({ key: "tab" });
      else if (code === 127 || code === 8) events.push({ key: "backspace" });
      else if (code === 3) events.push({ key: "ctrl+c" });
      else if (code === 4) events.push({ key: "ctrl+d" });
      else if (code === 19) events.push({ key: "ctrl+s" });
      else if (code >= 32) events.push({ key: ch, char: ch });
      s = s.slice(ch.length);
    }
  }
  return events;
}

// Runs a view: `render(screen)` draws a frame; `onEvent(ev)` handles a key, wheel or click that
// no hit box took. The frame is redrawn after input, when state files change, and every tick
// (the tick flips screen.phase, which is all the animation there is).
export function runApp({ render, onEvent, tick = 500, onTick }) {
  const screen = new Screen();
  let closed = false, sized = !IN_BLOCK;
  const draw = () => {
    if (closed || !sized) return;
    try {
      screen.begin();
      render(screen);
      screen.flush();
    } catch (error) {
      quit(1, error);
    }
  };
  const quit = (code = 0, error = null) => {
    if (closed) return;
    closed = true;
    if (!IN_BLOCK) screen.stop();
    try { process.stdin.setRawMode?.(false); } catch {}
    if (error) console.error(error);
    process.exit(code);
  };
  // POKEDEX_DUMP=<file> [POKEDEX_SIZE=100x34]: draw one frame without a terminal and write it
  // out as JSON (cells and pictures) for tools/preview.py, which turns it into a PNG.
  if (process.env.POKEDEX_DUMP) {
    const [cols, rows] = (process.env.POKEDEX_SIZE ?? "80x24").split("x").map(Number);
    const fake = new Screen({ columns: cols, rows, write() {} });
    fake.phase = Number(process.env.POKEDEX_PHASE ?? 0);
    fake.begin();
    render(fake);
    if (IN_BLOCK) {
      fake.rowsAsText();
      fake.wanted.clear();
    }
    fs.writeFileSync(process.env.POKEDEX_DUMP, JSON.stringify({
      cols, rows, cells: fake.cells.map((row) => row.map((c) => [c.ch, c.fg, c.bg, c.bold ? 1 : 0])),
      images: [...fake.wanted.values()],
    }));
    process.exit(0);
  }
  const take = (ev) => {
    if (ev.key === "ctrl+c") return quit();
    if (ev.focus) return screen.refresh();
    if (ev.mouse && screen.click(ev)) return;
    onEvent?.(ev, screen);
  };
  if (IN_BLOCK) {
    // The daemon's messages: { size: [cols, rows] }, { refresh: true } or { ev } (an event as below). The
    // first size starts the drawing; the daemon going away ends the view.
    let buf = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => {
      const messages = (buf + d).split("\n");
      buf = messages.pop();
      for (const m of messages.map((line) => JSON.parse(line))) {
        if (m.size) [screen.cols, screen.rows] = m.size;
        if (m.size || m.refresh) screen.refresh();
        if (m.size) sized = true;
        if (m.ev) take(m.ev);
      }
      draw();
    });
    process.stdin.on("end", () => quit());
  } else {
    if (!process.stdout.isTTY || !process.stdin.isTTY) {
      console.error("pokedex: this view needs a terminal");
      process.exit(1);
    }
    process.stdin.setRawMode(true);
    process.stdin.resume();
    screen.start();
    process.stdin.on("data", (d) => {
      parseInput(d.toString("utf8")).forEach(take);
      draw();
    });
    process.stdout.on("resize", () => { screen.resize(); draw(); });
  }
  process.on("SIGTERM", () => quit());
  process.on("SIGHUP", () => quit());
  let pending = null;
  try {
    fs.watch(STATE_DIR, () => {
      pending ??= setTimeout(() => { pending = null; draw(); }, 60);
    });
  } catch {}
  let ticks = 0;
  setInterval(() => {
    screen.phase ^= 1;
    if (++ticks % Math.max(1, Math.round(2500 / tick)) === 0 && !IN_BLOCK) screen.refresh();
    onTick?.(screen);
    draw();
  }, tick);
  draw();
  return { screen, draw, quit };
}
