// The trainer's log: the last day you worked, as pokemon-herdr shows it on the first look of a new
// day. That day's turns, time at work, XP and quests come from the save's private stats
// (g.stats.days), its new catches from the Pokedex entries (g.dex), the streak from the server.
// The sidebar opens it once a day (STATE_DIR/recap.json); `pokedex open recap [day]` any time.
import path from "node:path";
import { remoteState, STATE_DIR, readJson, writeJson } from "herdr";
import { game, partyOf, progress, nameOf, memberName } from "../game.js";
import { artOf, streakNow, keepDialogAlive } from "../core.js";
import { C, runApp, clip, len } from "../term.js";
import { plate, section } from "./chrome.js";

const RECAP_FILE = path.join(STATE_DIR, "recap.json");
const WEEKDAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const spelled = (key) => { const [y, m, d] = key.split("-").map(Number); return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}`; };
// The last day before today with a finished turn, or null.
export const lastWorkDay = (g, today = dayKey(new Date())) =>
  Object.keys(g.stats?.days ?? {}).filter((k) => k < today && g.stats.days[k].turns > 0).sort().pop() ?? null;
const hours = (ms) => { const m = Math.round((ms ?? 0) / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };

// The day to show on this first look of a new day, at most once per day and once per work day;
// null when there is nothing new. Recorded before it's shown, so two sidebars don't both open it.
export function dueRecap(g, now = new Date()) {
  const today = dayKey(now), seen = readJson(RECAP_FILE, {});
  if (seen.checked === today || !Object.keys(g.stats?.days ?? {}).length) return null;
  const day = lastWorkDay(g, today);
  writeJson(RECAP_FILE, { checked: today, shown: day ?? seen.shown ?? null });
  return day && day !== seen.shown ? day : null;
}

export function runRecap(args = []) {
  const dayIn = (list) => list.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? null;
  let asked = dayIn(args);
  function render(s) {
    const W = s.cols, H = s.rows;
    s.fill(0, 0, W, H, C.red, C.cream);
    let y = plate(s, "TRAINER'S LOG", () => app.quit());
    s.fill(1, y, W - 2, H - y - 1, C.green, C.lcd);
    if (!remoteState()) return s.put(3, y + 1, "Waiting for the Pokedex server…", { fg: C.mute });
    const g = game();
    const key = asked ?? lastWorkDay(g);
    if (!key) {
      s.pixel("none", 3, y + 1, clip("NO WORK DAY YET", W - 6), "soft");
      s.put(3, y + 3, clip("Finish an agent turn today; the log shows it tomorrow.", W - 6), { fg: C.mute });
      return;
    }
    const d = { turns: 0, ms: 0, xp: 0, seen: 0, caught: 0, fled: 0, quests: 0, gold: 0, commit: 0, green: 0, merged: 0, ...g.stats?.days?.[key] };
    s.pixel("date", 3, y, clip(spelled(key), W - 6), "soft");
    y += 2;

    // Two rows of stat tiles: the day's numbers, big in the pixel font over their label.
    const tile = (slot, x, w, value, label, ink = "cream") => {
      s.fill(x, y, w, 2, C.band, C.lcd);
      s.pixel(slot, x + 1, y, clip(String(value), w - 2), ink);
      s.put(x + 1, y + 1, clip(label, w - 2), { fg: C.soft });
    };
    const IW = W - 6, tw = Math.floor((IW - 3) / 4);
    [["turns", d.turns, "TURNS"], ["work", hours(d.ms), "AT WORK"], ["xp", d.xp, "XP EARNED", "amber"], ["quests", d.quests, "QUESTS", d.gold ? "amber" : "cream"]]
      .forEach(([slot, v, label, ink], i) => tile(`s:${slot}`, 3 + i * (tw + 1), tw, v, label, ink));
    y += 3;
    const streak = streakNow(g);
    const wild = [`${d.seen} SEEN`, `${d.caught} CAUGHT`, d.fled ? `${d.fled} FLED` : ""].filter(Boolean).join(" · ");
    tile("s:streak", 3, tw, `${streak}D`, "STREAK", streak ? "cyan" : "mute");
    tile("s:wild", 3 + tw + 1, IW - tw - 1, wild, "WILD POKEMON", "lcd");
    y += 3;
    const results = [d.commit && `${d.commit} commit${d.commit > 1 ? "s" : ""}`, d.green && `${d.green} green`, d.merged && `${d.merged} merged`].filter(Boolean).join(" · ");
    if (results) { s.put(3, y, clip(results, IW), { fg: C.done }); y++; }

    // The lead: who earned the day's XP, and how far into its level it is.
    const lead = partyOf(g)[0];
    if (lead && y + 3 < H - 1) {
      s.image("lead", artOf(lead.id, lead.shiny), 3, y, 6, 3);
      const label = memberName(lead.key).toUpperCase();
      s.pixel("lead:n", 10, y, clip(label, IW - 8), "cream");
      s.put(11 + len(label), y, clip(`LEAD · Lv${lead.level}`, Math.max(0, IW - 9 - len(label))), { fg: C.soft });
      s.bar(10, y + 1, Math.max(4, IW - 8), progress(lead.xp).into, C.cyan, C.band);
      y += 4;
    }

    // That day's new entries in the Pokedex.
    const caughtThatDay = Object.entries(g.dex ?? {}).filter(([, e]) => e?.at && dayKey(new Date(e.at)) === key).map(([id]) => Number(id));
    if (y < H - 2) {
      section(s, "new", 3, y, caughtThatDay.length ? "NEW IN THE POKEDEX" : "NO NEW CATCHES", IW);
      y++;
      const fit = Math.max(0, Math.floor((IW + 1) / 8));
      caughtThatDay.slice(0, fit).forEach((id, i) => {
        if (y + 4 > H - 1) return;
        const shiny = g.dex[id].shiny;
        s.image(`c:${id}`, artOf(id, shiny), 3 + i * 8, y, 6, 3);
        s.put(3 + i * 8, y + 3, clip(nameOf(id), 7), { fg: shiny ? C.gold : C.lcd });
      });
      if (caughtThatDay.length > fit && fit) s.put(3 + fit * 8 - 2, y + 1, `+${caughtThatDay.length - fit}`, { fg: C.soft });
    }
    s.fill(0, H - 1, W, 1, C.red, C.cream);
    s.put(2, H - 1, clip("q close", W - 4), { fg: C.rose });
  }
  const app = runApp({ render, onEvent: (ev) => { if (ev.key === "q" || ev.key === "escape") app.quit(); }, tick: 1000 });
  // Hidden on close and shown again for the next request, which may ask for another day.
  keepDialogAlive(app, (next) => { asked = dayIn(next); });
}
