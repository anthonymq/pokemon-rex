// Thin wrappers over the `rex` CLI. Every call is one short-lived process.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, STATE_DIR, settings, readJson, writeJson } from "./herdr.js";
import { newAnimatedLayer } from "./dialogs.js";

const CANDIDATES = [
  process.env.REX_BIN,
  path.join(os.homedir(), "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex"),
  "/usr/local/bin/rex",
  "/opt/homebrew/bin/rex",
  "/usr/bin/rex",
];
export const REX = Bun.which("rex") ?? CANDIDATES.find((p) => p && fs.existsSync(p)) ?? "rex";
export const BUN = process.execPath;
export const CLI = path.join(ROOT, "bin", "pokedex.js");
export const TERMINAL = "com.superlogical.terminal";

export function rex(args, { json = true, timeout = 8000 } = {}) {
  const r = Bun.spawnSync([REX, ...args], { stdout: "pipe", stderr: "pipe", timeout });
  const out = r.stdout.toString();
  if (r.exitCode !== 0) return { ok: false, error: r.stderr.toString().trim() || `rex exited ${r.exitCode}` };
  if (!json) return { ok: true, value: out };
  try {
    return { ok: true, value: out.trim() ? JSON.parse(out) : null };
  } catch {
    return { ok: true, value: out };
  }
}
export const api = (session, method, args = {}) => rex(["api", "call", "-s", session, method, JSON.stringify(args)]);
export const blockCall = (session, block, method, args) =>
  rex(["block", "call", "-s", session, "-b", block, method, ...(args ? [JSON.stringify(args)] : [])]);

export const sessions = () => rex(["ls", "--json"]).value?.sessions ?? [];
// The session a block is in, or null.
export function sessionOfBlock(block) {
  if (!block) return null;
  for (const s of sessions()) {
    const blocks = rex(["block", "ls", "-s", s.session_id, "--json"]).value?.blocks ?? [];
    if (blocks.some((b) => b.block_id === block)) return s.session_id;
  }
  return null;
}
// This pane's session. Rex gives its panes REX_BLOCK, but newer versions no longer set
// REX_SESSION: then it's the session holding REX_BLOCK, looked up once.
let own;
export function ownSession() {
  if (own === undefined) own = process.env.REX_SESSION || sessionOfBlock(process.env.REX_BLOCK) || null;
  return own;
}
export const view = (session) => api(session, "session.view").value;

// Every tiled or floating block of a window with its rect, as fractions of the window.
export function windowBlocks(win) {
  const out = [];
  const walk = (node, layer) => {
    if (!node) return;
    if (node.block_id) out.push({ block: node.block_id, rect: node.rect, layer: layer.layer_id, kind: layer.kind });
    if (node.split) {
      walk(node.split.before, layer);
      walk(node.split.after, layer);
    }
  };
  for (const layer of win.layers ?? []) walk(layer.layout, layer);
  return out;
}
export const labelOf = (win, block) => {
  for (const layer of win.layers ?? []) for (const b of layer.blocks ?? []) if (b.block_id === block) return b.label;
  return null;
};
export function findWindow(v, { window, block } = {}) {
  const wins = v?.windows ?? [];
  if (block) {
    const hit = wins.find((w) => windowBlocks(w).some((b) => b.block === block));
    if (hit) return hit;
  }
  return wins.find((w) => w.window_id === window) ?? wins.find((w) => w.window_id === v?.active_window_id) ?? wins[0];
}

// A window's size in terminal cells, worked out from one of its tiled terminals.
export function windowCells(session, win) {
  for (const b of windowBlocks(win)) {
    if (b.kind !== "tiled" || !b.rect?.[2] || !b.rect?.[3]) continue;
    const size = blockCall(session, b.block, "size").value;
    if (size?.columns) return { cols: Math.round(size.columns / b.rect[2]), rows: Math.round(size.rows / b.rect[3]) };
  }
  return { cols: 160, rows: 48 };
}

// Native blocks (blocks/init.lua, src/blocks.js): this creator offers one block type per dialog. The sidebar
// stays a terminal: a block can't show its pictures or report its news as a program status.
export const CREATOR = "com.anthonymq.pokedex";
export const VIEWS = ["collection", "trainer", "encounter", "recap", "party", "toast"];
// Whether `types` (rex block types --json) offers ours, with its plugin running.
export const offersBlocks = (types) => (types?.creators ?? []).some((c) => c.name === CREATOR && !c.availability && c.flavors?.some((f) => f.name === VIEWS[0]));
// Dialogs open as native blocks when this Rex has them ready, unless config.json says { "ui": "terminal" }.
let offered = { at: 0, ready: false };
function useBlocks() {
  if (settings().ui === "terminal") return false;
  if (Date.now() - offered.at > 5000) offered = { at: Date.now(), ready: offersBlocks(rex(["block", "types", "--json"]).value) };
  return offered.ready;
}
// The pane a view runs in: our own block type, else a terminal running it.
const pane = (view, args = []) => (VIEWS.includes(view) && useBlocks() ? {
  flavor: `${CREATOR}.${view}`, label: LABELS[view] ?? "Pokedex", options: { args },
} : {
  flavor: `${TERMINAL}.shell`,
  label: LABELS[view] ?? "Pokedex",
  options: { command: [BUN, CLI, view, ...args], shell: "none", cwd: ROOT },
});
export const LABELS = { sidebar: "Pokedex", collection: "Kanto Dex", trainer: "Trainer Card", encounter: "Wild Pokemon", toast: "Pokedex News", recap: "Trainer's Log", party: "Party" };
const SIZES = { collection: [100, 34], trainer: [96, 36], encounter: [76, 26], toast: [48, 7], recap: [64, 22], party: [56, 20] };

// Opens a view as a floating pane over a window, sized in cells and placed like a dialog
// (centered), a banner (top center) or a toast (top right).
export function openFloat(session, win, name, { args = [], focus = true, place = "center" } = {}) {
  const cells = windowCells(session, win);
  const [wantW, wantH] = SIZES[name] ?? [80, 24];
  const w = Math.min(0.96, wantW / cells.cols), h = Math.min(0.94, wantH / cells.rows);
  const x = place === "right" ? 1 - w - 0.01 : (1 - w) / 2;
  const y = place === "center" ? (1 - h) / 2 : 0.03;
  return newAnimatedLayer(session, {
    window_id: win.window_id, bounds: [x, y, w, h], focus, place, layout: { block: pane(name, args) },
  });
}

// The sidebar is a full-height pane at one edge of a window: the right edge and a quarter
// of the width unless config.json says otherwise:
//   { "sidebar": { "side": "left", "columns": 30, "auto": true } }
// `columns` is a width in terminal cells, the same in every window; `width` is a share of the
// window (0.25) and is used when `columns` is absent.
//
// Turning columns into a share needs the window's width in cells, and Rex only knows a
// terminal's real size while a client shows it: a pane in a background tab reports a stale
// one. So the width in cells is taken from the last sidebar that was on screen (it measures
// itself, see fitColumns) and kept in window-cols.json.
const COLS_FILE = path.join(STATE_DIR, "window-cols.json");
export function sidebarPrefs() {
  const c = settings().sidebar ?? {};
  let width = Number(c.width);
  width = width > 0.05 && width < 0.6 ? width : 0.25;
  const columns = Number(c.columns) >= 8 ? Number(c.columns) : null;
  if (columns) {
    const total = Number(readJson(COLS_FILE, {}).cols);
    width = total > 20 ? Math.max(0.05, Math.min(0.6, (columns + 0.5) / total)) : 0.2;
  }
  return { side: c.side === "left" ? "left" : "right", width, columns, auto: c.auto === true };
}
// Called by a sidebar about itself, when it starts and whenever it is resized: if a client
// is showing it and it isn't the configured number of columns wide, it moves its border.
export function fitColumns(session, block) {
  const { columns } = sidebarPrefs();
  if (!columns || !session || !block) return;
  const size = blockCall(session, block, "size").value;
  if (!size?.owner || !size.columns) return; // not on screen: the size means nothing
  const win = findWindow(view(session), { block });
  const me = win && windowBlocks(win).find((b) => b.block === block);
  if (!me || me.kind !== "tiled" || !me.rect[2]) return;
  writeJson(COLS_FILE, { cols: size.columns / me.rect[2], at: Date.now() });
  if (Math.abs(size.columns - columns) >= 1) fitSidebar(session, win.window_id);
}
const sidebarsIn = (win) => windowBlocks(win).filter((b) => labelOf(win, b.block) === LABELS.sidebar);
function openSidebar(session, win) {
  const { side, width } = sidebarPrefs();
  const tiled = (win.layers ?? []).find((l) => l.kind === "tiled");
  const anchor = tiled?.layout?.split?.split_id ?? tiled?.layout?.block_id;
  if (!anchor) return { ok: false, error: "no tiled pane to split" };
  // `ratio` is the share of the part that comes first, so a right-hand sidebar leaves 1 - width.
  return api(session, "session.new_split", {
    anchor_id: anchor, direction: "horizontal", side: side === "left" ? "before" : "after",
    ratio: side === "left" ? width : 1 - width, focus: false, layout: { block: pane("sidebar") },
  });
}
// Puts an open sidebar back to the configured width by moving its border. Rex's "Autobalance
// splits" setting evens out the panes just after a split is made, so the width asked for at
// creation doesn't always hold; callers run this again a moment later. True when the window
// has a sidebar on the configured edge.
export function fitSidebar(session, windowId) {
  const win = findWindow(view(session), { window: windowId });
  if (!win) return false;
  const { side, width } = sidebarPrefs();
  const right = side === "right";
  const sb = sidebarsIn(win).find((b) => b.kind === "tiled" && b.rect[3] > 0.99 && (right ? b.rect[0] + b.rect[2] > 0.99 : b.rect[0] < 0.01));
  if (!sb) return false;
  if (Math.abs(sb.rect[2] - width) < 0.008) return true;
  // The pane on the other side of the sidebar's inner border.
  const edge = right ? sb.rect[0] : sb.rect[0] + sb.rect[2];
  const neighbour = windowBlocks(win).find((b) => b.kind === "tiled" && b.block !== sb.block && Math.abs((right ? b.rect[0] + b.rect[2] : b.rect[0]) - edge) < 0.005);
  if (neighbour) {
    api(session, "session.resize_pane", {
      before_block_id: right ? neighbour.block : sb.block, after_block_id: right ? sb.block : neighbour.block,
      direction: "horizontal", ratio: right ? 1 - width : width,
    });
  }
  return true;
}
// Opening it again closes it.
export function toggleSidebar(session, target) {
  const win = findWindow(view(session), target);
  if (!win) return { ok: false, error: "no window" };
  const open = sidebarsIn(win);
  if (open.length) {
    for (const b of open) api(session, "block.close", { block_id: b.block });
    return { ok: true, value: "closed" };
  }
  const r = openSidebar(session, win);
  if (r.ok) {
    // Rex may even out the panes just after the split; put the width back as soon as it has.
    for (const ms of [60, 140, 300, 700]) {
      Bun.sleepSync(ms);
      fitSidebar(session, win.window_id);
    }
  }
  return r;
}
// Makes sure a window shows the sidebar on the configured edge at the configured width:
// opens one if there is none, resizes one of another width, replaces one that sits elsewhere.
// "opened" means the caller should fit it again shortly (see fitSidebar).
export function ensureSidebar(session, windowId) {
  let win = findWindow(view(session), { window: windowId });
  if (!win) return { ok: false, error: "no window" };
  if (fitSidebar(session, win.window_id)) return { ok: true, value: "there", window: win.window_id };
  const stray = sidebarsIn(win);
  if (stray.length) {
    for (const b of stray) api(session, "block.close", { block_id: b.block });
    // Wait for them to be gone, or the new split would be anchored to a layout that is going away.
    for (let i = 0; i < 15; i++) {
      Bun.sleepSync(100);
      win = findWindow(view(session), { window: win.window_id });
      if (!win || !sidebarsIn(win).length) break;
    }
    if (!win) return { ok: false, error: "window closed" };
  }
  // Only a window with something else in it: a sidebar alone would be an empty tab.
  if (!windowBlocks(win).some((b) => b.kind === "tiled")) return { ok: true, value: "nothing to split", window: win.window_id };
  const r = openSidebar(session, win);
  return r.ok ? { ok: true, value: "opened", window: win.window_id } : r;
}
