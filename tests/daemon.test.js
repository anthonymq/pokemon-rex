// The daemon and the tall grass, without a real Rex or server: a stand-in `rex` command plays one agent's
// turn, and a small HTTP server records what the daemon reports.
import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokedex-rex-"));
process.env.POKEDEX_STATE = dir;
const { wildNow, daemonPid, PID_FILE } = await import("../src/core.js");
const CLI = path.resolve(import.meta.dir, "../bin/pokedex.js");
const started = [];
const run = (cmd, env = {}) => {
  const proc = Bun.spawn(cmd, { env: { ...process.env, ...env }, stdout: "ignore", stderr: "ignore", stdin: "ignore" });
  started.push(proc);
  return proc;
};
afterAll(() => {
  for (const proc of started) proc.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the queue is the server's: only Pokemon that can flee expire, so positions match", () => {
  const now = Date.now(), H = 3600000;
  const wild = [{ id: 151, at: now - 30 * H, staying: true }, { id: 10, at: now - 25 * H }, { id: 16, at: now - H }];
  expect(wildNow({ wild }, now).map((e) => e.id)).toEqual([151, 16]);
});

test("a pid file left by a crash doesn't pass another process for the daemon", async () => {
  fs.writeFileSync(PID_FILE, String(run(["sleep", "30"]).pid));
  await Bun.sleep(100);
  expect(daemonPid()).toBeNull();
  fs.rmSync(PID_FILE);
});

test("a turn's length is the time it worked, before and after waiting on the person", async () => {
  const calls = [];
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1", idleTimeout: 0,
    fetch: async (req) => {
      if (new URL(req.url).pathname === "/call") {
        calls.push(await req.json());
        return Response.json({ ok: true, value: null });
      }
      const state = `event: state\ndata: ${JSON.stringify({ shared: {}, notes: [] })}\n\n`;
      return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(state)) }), { headers: { "content-type": "text/event-stream" } });
    },
  });
  const report = (state) => JSON.stringify({ type: "session_event", payload: { session_id: "s", event: { type: "block_event", payload: {
    creator_name: "com.superlogical.terminal", block_id: "b", name: "program_status_changed", payload: { id: "", record: { state, app: "claude" } } } } } });
  const rex = path.join(dir, "rex");
  fs.writeFileSync(rex, `#!/bin/sh
[ "$1" = events ] || { echo '{}'; exit 0; }
sleep 0.5
echo '${report("idle")}'; echo '${report("working")}'; sleep 1.2
echo '${report("blocked")}'; sleep 0.8
echo '${report("working")}'; sleep 0.4
echo '${report("done")}'; sleep 30
`, { mode: 0o755 });
  const daemon = run([process.execPath, CLI, "daemon"], { PATH: `${dir}:${process.env.PATH}`, POKEDEX_PORT: String(server.port) });
  const turn = () => calls.find((c) => c.action === "taskFinished");
  for (let i = 0; i < 80 && !turn(); i++) await Bun.sleep(100);
  expect(daemonPid()).toBe(daemon.pid);
  expect(turn().args[2]).toBeGreaterThan(1450);
  expect(turn().args[2]).toBeLessThan(2100); // 1.6 s of work; the 0.8 s of waiting is left out
  expect(calls.find((c) => c.action === "unblocked").args[1]).toBeGreaterThan(700);
  server.stop(true);
}, 15000);
