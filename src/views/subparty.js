// An agent's party: its sub-agents, as pokemon-herdr's party popup lists them. Rex's sub-agents are
// records the agent reports beside its own (src/daemon.js `subs`), so each row shows what the agent
// said about it: the Pokemon of its title (subSpecies), its status, its title and latest message.
// `pokedex open party <block>`, or the +n chip and `a` in the sidebar. It follows agents.json live.
import { projectLabel, mascotShiny } from "../game.js";
import { agentsSnapshot, artOf, sprite, subSpecies, keepDialogAlive } from "../core.js";
import { C, runApp, clip, len } from "../term.js";
import { plate } from "./chrome.js";

const WORD = { working: "WORKING", blocked: "NEEDS YOU", done: "DONE", idle: "WAITING" };
const ORDER = { blocked: 0, working: 1, idle: 2, done: 3 };

export function runParty(args = []) {
  let block = args.find((a) => !a.startsWith("--")) ?? null;
  let scroll = 0;
  function render(s) {
    const W = s.cols, H = s.rows;
    const a = agentsSnapshot().agents.find((x) => x.block === block) ?? null;
    s.fill(0, 0, W, H, C.red, C.cream);
    let y = plate(s, "PARTY", () => app.quit());
    s.fill(1, y, W - 2, H - y - 1, C.green, C.lcd);
    if (!a) {
      s.put(3, y + 1, clip("That agent is gone.", W - 6), { fg: C.mute });
      return;
    }
    // The trainer: the agent's own mascot and project, then one row per sub-agent.
    s.image("trainer", artOf(a.partner, mascotShiny(a.partner)), 3, y, 4, 2);
    s.pixel("who", 8, y, clip(projectLabel(a.project).toUpperCase(), W - 12), "cream");
    s.put(8, y + 1, clip(`${a.subs.length} sub-agent${a.subs.length === 1 ? "" : "s"} · ${a.app || "agent"}`, W - 12), { fg: C.soft });
    y += 3;
    const subs = [...a.subs].sort((p, q) => (ORDER[p.state] ?? 4) - (ORDER[q.state] ?? 4));
    if (!subs.length) {
      s.put(3, y, clip("Every sub-agent is back in its Poke Ball.", W - 6), { fg: C.mute });
      return;
    }
    const rowH = 3, fit = Math.max(1, Math.floor((H - 1 - y) / rowH));
    scroll = Math.max(0, Math.min(scroll, subs.length - fit));
    subs.slice(scroll, scroll + fit).forEach((k, i) => {
      const ry = y + i * rowH, blocked = k.state === "blocked";
      s.fill(2, ry, W - 4, rowH - 1, blocked ? C.amber : C.band, blocked ? C.ink : C.lcd);
      s.image(`k:${k.id}`, sprite(subSpecies(k)), 3, ry, 4, 2);
      const word = WORD[k.state] ?? String(k.state ?? "").toUpperCase();
      s.pixel(`w:${k.id}`, 8, ry, clip(word, 12), blocked ? "flame" : k.state === "working" ? "cyan" : "soft");
      s.put(9 + len(clip(word, 12)), ry, clip(k.title || k.id, W - 12 - len(clip(word, 12))), { fg: blocked ? C.ink : C.cream, bold: true });
      s.put(8, ry + 1, clip(k.msg || " ", W - 11), { fg: blocked ? C.ink : C.soft });
    });
    if (subs.length > fit) s.put(W - 2, y + Math.round((scroll / (subs.length - fit)) * (fit * rowH - 1)), "┃", { fg: C.pink });
    s.fill(0, H - 1, W, 1, C.red, C.cream);
    s.put(2, H - 1, clip("j k scroll · q close", W - 4), { fg: C.rose });
  }
  function onEvent(ev) {
    if (ev.key === "q" || ev.key === "escape") app.quit();
    else if (ev.key === "j" || ev.key === "down" || ev.wheel > 0) scroll++;
    else if (ev.key === "k" || ev.key === "up" || ev.wheel < 0) scroll = Math.max(0, scroll - 1);
  }
  const app = runApp({ render, onEvent, tick: 1000 });
  // Hidden on close and shown again for the next request, which may name another agent.
  keepDialogAlive(app, (next) => { block = next.find((a) => !a.startsWith("--")) ?? block; scroll = 0; });
}
