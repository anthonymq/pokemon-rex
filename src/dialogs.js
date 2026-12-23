// Floating dialog motion and the lifecycle shared by terminal views.
import fs from "node:fs";
import path from "node:path";
import { STATE_DIR, readJson, writeJson } from "./herdr.js";
import { api, blockCall, ownSession, view, findWindow, windowBlocks } from "./rex.js";

const requestFile = (block) => path.join(STATE_DIR, `dialog-${block.replaceAll(":", "-")}.json`);
export const dialogRequest = (block = process.env.REX_BLOCK) => block ? readJson(requestFile(block), null) : null;
export function requestDialog(block, request) {
  writeJson(requestFile(block), request);
}
export function forgetDialog(block) {
  fs.rmSync(requestFile(block), { force: true });
}
function signalDialog(pid, signal) {
  try {
    process.kill(pid, signal);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

// Rex requires every frame to fit inside the window. A top banner unfolds down
// from its top edge; a centered dialog grows around its final center.
export function newAnimatedLayer(session, { window_id, bounds, layout, focus, place }) {
  const [x, y, w, h] = bounds;
  const start = place === "center"
    ? [x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.4]
    : [x, 0, w, h * 0.15];
  const opened = api(session, "session.new_layer", { window_id, bounds: start, layout, focus });
  if (!opened.ok) return opened;
  const began = performance.now();
  for (let step = 1; step <= 7; step++) {
    Bun.sleepSync(Math.max(0, began + step * 250 / 7 - performance.now()));
    const t = 1 - (1 - step / 7) ** 3;
    const resized = api(session, "session.resize_layer", {
      layer_id: opened.value.layer_id,
      bounds: start.map((n, i) => n + (bounds[i] - n) * t),
    });
    if (!resized.ok) return { ...resized, value: opened.value };
  }
  return opened;
}

export function showDialog(session, open, args) {
  const request = dialogRequest(open.block);
  // The view registers its own process ID. Until it has, a terminal's child tells (Rex's is its login
  // wrapper; a native block has none).
  const alive = request?.pid ? signalDialog(request.pid, 0) : Boolean(blockCall(session, open.block, "process").value?.child);
  if (!alive) return { ok: false, error: "dialog process exited" };
  if (args.length && JSON.stringify(args) !== JSON.stringify(request?.args ?? [])) {
    // A view opts into changed arguments only when it supplies an onShow callback.
    if (!request?.acceptsArgs) return { ok: false, error: "dialog arguments changed" };
    requestDialog(open.block, { ...request, args });
  }
  const shown = api(session, "session.set_layer_state", { layer_id: open.layer, state: "normal", focus: true });
  if (shown.ok && request?.pid && !signalDialog(request.pid, "SIGUSR2")) return { ok: false, error: "dialog process exited" };
  return shown;
}

export function hideDialog() {
  const session = ownSession(), block = process.env.REX_BLOCK;
  const win = findWindow(view(session), { block });
  const open = win && windowBlocks(win).find((b) => b.block === block && b.kind === "floating");
  return open ? api(session, "session.set_layer_state", { layer_id: open.layer, state: "minimized" })
    : { ok: false, error: "this view is not a floating dialog" };
}

// Call immediately after runApp(). Existing q/Escape/click handlers already call
// app.quit(), so they now hide. Ctrl-C, SIGTERM and SIGHUP still really exit.
// onShow(args) also runs initially; encounter uses it to select --index.
export function keepDialogAlive(app, onShow) {
  const block = process.env.REX_BLOCK;
  if (!block || process.env.POKEDEX_DUMP) return app;
  const session = ownSession();
  const win = findWindow(view(session), { block });
  if (!win || !windowBlocks(win).some((b) => b.block === block && b.kind === "floating")) return app;
  const initial = dialogRequest(block);
  requestDialog(block, { args: initial?.args ?? process.argv.slice(3), pid: process.pid, acceptsArgs: !!onShow });
  const quit = app.quit;
  app.quit = (code = 0, error = null) => {
    if (code || error) return quit(code, error);
    const hidden = hideDialog();
    if (!hidden.ok) console.error(`pokedex: ${hidden.error}`);
  };
  const show = () => {
    onShow?.(dialogRequest(block)?.args ?? []);
    app.screen.refresh();
    app.draw();
  };
  process.on("SIGUSR1", () => app.quit());
  process.on("SIGUSR2", show);
  process.on("exit", () => forgetDialog(block));
  show();
  return app;
}
