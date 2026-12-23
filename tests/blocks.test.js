// Native blocks: pictures as text cells, the input a block reports, and the whole way from a block's hello
// to its frame, with a stand-in `rex` (blocks/*.lua themselves only run inside Rex).
import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokedex-blocks-"));
process.env.POKEDEX_STATE = dir;
const { sextant, quantize, paint, runs } = await import("../src/cells.js");
const { inputOf, mergeFrames } = await import("../src/blocks.js");
const { offersBlocks, CREATOR } = await import("../src/rex.js");
const ROOT = path.resolve(import.meta.dir, "..");
const CLI = path.join(ROOT, "bin", "pokedex.js");
const started = [];
afterAll(() => {
  for (const proc of started) proc.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a sextant fills the dots of its mask", () => {
  expect([0, 1, 20, 21, 22, 41, 42, 43, 62, 63].map(sextant)).toEqual([" ", "\u{1fb00}", "\u{1fb13}", "▌", "\u{1fb14}", "\u{1fb27}", "▐", "\u{1fb28}", "\u{1fb3b}", "█"]);
});

test("a cell takes its two most different colours, or one when they are close", () => {
  const red = [200, 0, 0], ink = [10, 10, 10];
  expect(quantize([red, ink, red, ink, red, ink])).toEqual({ ch: "▐", fg: "#0a0a0a", bg: "#c80000" });
  expect(quantize([red, red, [205, 3, 3], red, red, red]).ch).toBe(" ");
});

test("a picture is drawn over the cells' background and under their text", () => {
  const cells = Array.from({ length: 3 }, () => Array.from({ length: 6 }, () => ({ ch: " ", fg: "#ffffff", bg: "#000000", bold: false })));
  cells[1][3].ch = "x";
  paint(cells, [{ file: path.join(ROOT, "assets/pokemon/25.png"), x: 0, y: 0, cols: 6, rows: 3, dy: 0, crop: null }]);
  expect(cells[1][3]).toMatchObject({ ch: "x", fg: "#ffffff" });
  expect(cells[1][3].bg).not.toBe("#000000");
  expect(cells[0][0]).toMatchObject({ ch: " ", bg: "#000000" }); // a clear corner of the sprite
  expect([...runs(cells[1]).filter((_, k) => k % 4 === 0).join("")]).toHaveLength(6); // no cell is lost to the runs
});

test("a block's input becomes the views' own events", () => {
  expect(inputOf({ key: "shift+l", text: "L" })).toEqual([{ key: "L", char: "L" }]);
  expect(inputOf({ key: "esc" })).toEqual([{ key: "escape" }]);
  expect(inputOf({ key: "space", text: " " })).toEqual([{ key: " ", char: " " }]);
  expect(inputOf({ key: "ctrl+s" })).toEqual([{ key: "ctrl+s" }]);
  expect(inputOf({ mouse: "press", button: "right", x: 3, y: 1 })).toEqual([{ mouse: true, button: 2, x: 2, y: 0 }]);
  expect(inputOf({ mouse: "wheel", dy: -1, x: 1, y: 1 })).toEqual([{ wheel: -1, x: 0, y: 0 }]);
  expect(inputOf({ paste: "a\nb" }).map((e) => e.char)).toEqual(["a", "b"]);
  expect(inputOf({})).toEqual([]);
});

test("frames waiting for a block merge into one", () => {
  expect(mergeFrames({ rows: { 1: "a", 2: "b" }, full: true }, { rows: { 2: "c" }, full: false })).toEqual({ rows: { 1: "a", 2: "c" }, full: true });
  expect(mergeFrames({ rows: { 1: "a" }, full: false }, { rows: { 2: "c" }, full: true })).toEqual({ rows: { 2: "c" }, full: true });
});

test("dialogs open as blocks only on a Rex that has them, with their plugin running", () => {
  const ours = { name: CREATOR, flavors: [{ name: "collection" }] };
  expect(offersBlocks({ creators: [{ name: "com.superlogical.terminal", flavors: [] }, ours] })).toBe(true);
  expect(offersBlocks({ creators: [{ ...ours, availability: { reason: "plugin_failed" } }] })).toBe(false);
  expect(offersBlocks({ creators: [] })).toBe(false);
  expect(offersBlocks(null)).toBe(false);
});

test("a block says hello and gets its view's frames; its keys reach the view, which can close it", async () => {
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1", idleTimeout: 0,
    fetch: () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(`event: state\ndata: ${JSON.stringify({ shared: {}, notes: [] })}\n\n`)) }), { headers: { "content-type": "text/event-stream" } }),
  });
  const own = path.join(dir, "daemon"), frames = path.join(dir, "frames"), calls = path.join(dir, "calls"), go = path.join(dir, "go");
  fs.mkdirSync(own);
  const event = (name, payload) => JSON.stringify({ type: "session_event", payload: { session_id: "s", event: { type: "block_event", payload: { block_id: "b", creator_name: CREATOR, name, payload } } } });
  fs.writeFileSync(path.join(dir, "rex"), `#!/bin/sh
case "$1 $2" in
  "events --all") sleep 0.3; echo '${event("hello", { view: "party", args: ["gone"] })}'
    while [ ! -f ${go} ]; do sleep 0.1; done; echo '${event("input", { ev: { key: "q", text: "q" } })}'; sleep 30;;
  "do "*) while read -r line; do echo "$line" >> ${frames}; echo ok; done;;
  "block call") case "$*" in *" size"*) echo '{"columns":56,"rows":20}';; *) echo '{}';; esac;;
  *) echo "$*" >> ${calls}; echo '{}';;
esac
`, { mode: 0o755 });
  started.push(Bun.spawn([process.execPath, CLI, "daemon"], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, POKEDEX_STATE: own, POKEDEX_PORT: String(server.port) }, stdout: "ignore", stderr: "ignore", stdin: "ignore",
  }));
  const until = async (fn) => { for (let i = 0; i < 80; i++) { if (fn()) return true; await Bun.sleep(100); } return false; };
  const sent = () => (fs.existsSync(frames) ? fs.readFileSync(frames, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
  expect(await until(() => sent().length)).toBe(true);
  const first = sent()[0];
  expect(first).toMatchObject({ session: "s", block: "b", full: true });
  expect(Object.keys(first.rows)).toHaveLength(20);
  const text = Object.values(first.rows).map((row) => row.filter((_, i) => i % 4 === 0).join("")).join("\n");
  expect(text).toContain("P A R T Y");
  expect(text).toContain("That agent is gone.");
  fs.writeFileSync(go, "");
  expect(await until(() => fs.readFileSync(calls, "utf8").includes('block.close {"block_id":"b"}'))).toBe(true);
  server.stop(true);
}, 20000);
