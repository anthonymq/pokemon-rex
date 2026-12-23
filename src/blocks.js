// Native Rex blocks (blocks/init.lua): the daemon runs the view behind each one. A block says hello and
// reports its size and input as events; the view (the same process a terminal pane would run, with
// POKEDEX_UI=block) answers with the rows that changed, and one `rex do blocks/pump.lua` hands them to
// the blocks, a frame at a time each.
import path from "node:path";
import { ROOT } from "./herdr.js";
import { REX, BUN, CLI, CREATOR, VIEWS, api, blockCall } from "./rex.js";

// A block's input event as term.js's views take it (src/term.js parseInput).
const KEYS = { esc: "escape", space: " ", return: "enter" };
const BUTTONS = { left: 0, middle: 1, right: 2 };
export function inputOf(ev) {
  if (ev.mouse === "wheel") return ev.dy ? [{ wheel: ev.dy > 0 ? 1 : -1, x: ev.x - 1, y: ev.y - 1 }] : [];
  if (ev.mouse === "press") return [{ mouse: true, button: BUTTONS[ev.button] ?? 0, x: ev.x - 1, y: ev.y - 1 }];
  if (typeof ev.paste === "string") return [...ev.paste.replace(/[\x00-\x1f\x7f]/g, "")].map((ch) => ({ key: ch, char: ch }));
  if (typeof ev.key !== "string") return [];
  // Typed text is the character itself (shift+l is "L"); anything else goes by its name.
  if (ev.text && ev.text >= " " && !/^(ctrl|alt|cmd|super)\+/.test(ev.key)) return [{ key: ev.text, char: ev.text }];
  return [{ key: KEYS[ev.key] ?? ev.key }];
}

// Frames waiting for a block, merged: a later row replaces an earlier one, a full frame all of them.
export const mergeFrames = (a, b) => (!a || b.full ? b : { rows: { ...a.rows, ...b.rows }, full: a.full });

const hosted = new Map(); // block id -> { session, view, args, proc, size, next: frame | null, busy }
let pump = null; // { proc, queue: [block id] }: the blocks whose frames it is sending, in order
let log = () => {};
export const hostedBlocks = () => hosted;

function startPump() {
  const proc = Bun.spawn([REX, "do", path.join(ROOT, "blocks", "pump.lua")], { stdin: "pipe", stdout: "pipe", stderr: "ignore" });
  const mine = { proc, queue: [] };
  pump = mine;
  (async () => {
    for await (const line of lines(proc.stdout)) {
      const b = hosted.get(mine.queue.shift());
      if (line !== "ok") log(`block frame refused: ${line}`);
      if (b) { b.busy = false; send(b); }
    }
    if (pump !== mine) return;
    // Rex restarted, or closed the connection: what was on its way is lost, so ask for whole frames.
    pump = null;
    for (const b of hosted.values()) { b.busy = false; tell(b, { refresh: true }); }
  })();
}
async function* lines(stream) {
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of stream) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      yield buf.slice(0, nl);
      buf = buf.slice(nl + 1);
    }
  }
}
function send(b) {
  if (b.busy || !b.next) return;
  if (!pump) startPump();
  const frame = b.next;
  b.next = null;
  b.busy = true;
  pump.queue.push(b.block);
  pump.proc.stdin.write(`${JSON.stringify({ session: b.session, block: b.block, ...frame })}\n`);
  pump.proc.stdin.flush();
}
function tell(b, message) {
  try {
    b.proc.stdin.write(`${JSON.stringify(message)}\n`);
    b.proc.stdin.flush();
  } catch {} // it is on its way out
}

function start(session, block, view, args) {
  const proc = Bun.spawn([BUN, CLI, view, ...args], {
    cwd: ROOT, stdin: "pipe", stdout: "pipe", stderr: "inherit",
    env: { ...process.env, POKEDEX_UI: "block", REX_SESSION: session, REX_BLOCK: block },
  });
  const b = { session, block, view, args, proc, size: null, next: null, busy: false };
  hosted.set(block, b);
  (async () => {
    for await (const line of lines(proc.stdout)) {
      // Anything else a view prints is for a terminal.
      if (!line.startsWith("{")) continue;
      b.next = mergeFrames(b.next, JSON.parse(line));
      send(b);
    }
    const code = await proc.exited;
    if (hosted.get(block) !== b) return; // its block closed, or Rex went away
    hosted.delete(block);
    if (code) log(`block ${view} failed (exit ${code})`);
    // Closed from its own screen, or stopped by an error: the pane goes too, as a terminal's would.
    api(session, "block.close", { block_id: block });
  })().catch((error) => log(`block ${view}: ${error}`));
  const size = blockCall(session, block, "size").value;
  if (size?.columns && size.rows) resize(b, size);
}
function resize(b, { columns, rows }) {
  if (!columns || !rows || (b.size?.[0] === columns && b.size[1] === rows)) return;
  b.size = [columns, rows];
  tell(b, { size: b.size });
}
function stop(block) {
  const b = hosted.get(block);
  hosted.delete(block);
  b?.proc.kill();
}

// A Rex event about one of our blocks; `p` is the event's payload (block_id, creator_name, name, payload).
export function onBlockEvent(session, p) {
  if (p.creator_name !== CREATOR) return;
  const b = hosted.get(p.block_id), data = p.payload ?? {};
  if (p.name === "hello") {
    if (b) return tell(b, { refresh: true }); // the plugin restarted: the block forgot what it showed
    if (VIEWS.includes(data.view)) start(session, p.block_id, data.view, (Array.isArray(data.args) ? data.args : []).map(String));
  } else if (p.name === "size_changed" && b) resize(b, data);
  else if (p.name === "input" && b) for (const ev of inputOf(data.ev ?? {})) tell(b, { ev });
}
export const onBlockClosed = (block) => { if (hosted.has(block)) stop(block); };
export function onSessionDestroyed(session) {
  for (const b of [...hosted.values()]) if (b.session === session) stop(b.block);
}
// The daemon started, or Rex did: blocks already open introduce themselves again.
export function hostBlocks(session, blocks, logger) {
  log = logger;
  for (const blk of blocks) if (blk.creator_name === CREATOR && !hosted.has(blk.block_id)) blockCall(session, blk.block_id, "hello");
}
export function stopBlocks() {
  for (const block of [...hosted.keys()]) stop(block);
  const p = pump;
  pump = null;
  // It waits in a read, where a signal doesn't reach it: the end of its input does.
  try { p?.proc.stdin.end(); } catch {}
  p?.proc.kill("SIGKILL");
}
