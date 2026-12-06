// The tall grass: the wild Pokemon waiting for you (up to five, a day each), as a battle card
// that floats over the window. Pick one, throw a ball or run; closing leaves them waiting.
// The look matches pokemon-herdr's battle screen, drawn like a Game Boy's: the wild Pokemon and
// your lead on turf pads over a sage field, a status plate each, and under them the text box with
// the balls to throw. The tall grass waits below the screen, in the red housing.
import { game, nameOf, throwRate, partyOf, progress, ITEMS, ENCOUNTER_MS, WILD_MAX } from "../game.js";
import { call } from "../client.js";
import { sprite, artOf, wildNow } from "../core.js";
import { C, art, runApp, clip, len, wrap } from "../term.js";

const BALLS = [["poke", "Poke Ball"], ["great", "Great Ball"], ["ultra", "Ultra Ball"]];
const same = (a, b) => a && b && a.id === b.id && a.at === b.at;
const until = (ms) => (ms >= 3600000 ? `${Math.floor(ms / 3600000)} H ${Math.floor((ms % 3600000) / 60000)} M` : `${Math.max(1, Math.ceil(ms / 60000))} M`);
const rep = (ch, n) => ch.repeat(Math.max(0, n));

// Stage sprites are cropped no tighter than this many pixels of art, so a small Pokemon stays
// small beside a big one (the tall grass tiles crop tight instead, to fill their window).
const STAGE = { min: 56 };

// A turf pad for a Pokemon to stand on: two rows with round ends, reaching `PAD` cells past each
// side of the sprite. Pictures are drawn under text, so all but its two end cells are plain
// cells: the feet show over them.
const PAD = 4;
function turf(s, x, y, w) {
  s.fill(x + 2, y, w - 4, 2, C.lcdDim);
  s.put(x, y, "▗▟", { fg: C.lcdDim });
  s.put(x + w - 2, y, "▙▖", { fg: C.lcdDim });
  s.put(x, y + 1, "▝▜", { fg: C.lcdDim });
  s.put(x + w - 2, y + 1, "▛▘", { fg: C.lcdDim });
}
// A meter as an ink tube with the line of s.bar inside it.
function meter(s, x, y, w, into, on) {
  if (w < 2) return;
  s.fill(x, y, w, 1, C.ink);
  s.bar(x, y, w, into, on, C.band);
}
// A status plate like the Game Boy's: a darker panel of `rows` text rows with an ink bracket down
// one side and along the bottom (the rule is the lower half of one more row).
function plate(s, x, y, w, rows, side) {
  s.fill(x, y, w, rows + 1, C.lcdDim, C.ink);
  s.put(x, y + rows, rep("▄", w), { fg: C.ink });
  s.fill(side === "left" ? x : x + w - 1, y, 1, rows + 1, C.ink);
}
// A label on an ink chip that ends at column `right`. Returns the chip's width.
function chip(s, slot, right, y, text, ink) {
  const w = len(text) + 2;
  s.fill(right - w + 1, y, w, 1, C.ink);
  s.pixel(slot, right - w + 2, y, text, ink);
  return w;
}
// A Game Boy text box: cream paper in an ink frame. The frame's top and bottom rules are half of
// the first and last row, so text goes on the rows between.
function paper(s, x, y, w, h) {
  s.fill(x, y, w, h, C.cream, C.ink);
  s.put(x, y, rep("▀", w), { fg: C.ink });
  s.put(x, y + h - 1, rep("▄", w), { fg: C.ink });
  s.fill(x, y, 1, h, C.ink);
  s.fill(x + w - 1, y, 1, h, C.ink);
}

export function runEncounter() {
  if (!wildNow(game()).length) {
    console.log("The tall grass is empty.");
    setTimeout(() => process.exit(0), 1200);
    return;
  }
  let pick = wildNow(game())[0]; // the chosen Pokemon, followed by identity: the queue moves under it
  let result = null; // { text, id }
  let note = "";
  let busy = false; // one ball in the air at a time

  // The chosen one's place in the queue now (what throwBall and runAway take), or -1 once it's gone.
  const indexOf = () => wildNow(game()).findIndex((e) => same(e, pick));
  const select = (i) => {
    const wild = wildNow(game());
    if (!wild.length) return;
    pick = wild[(i + wild.length) % wild.length];
    note = "";
  };
  // A result stays on the card a moment, then the next waiting Pokemon is up, or the card closes.
  const finish = (text, id) => {
    result = { text, id };
    setTimeout(() => {
      result = null;
      if (wildNow(game()).length) select(0);
      else app.quit();
    }, 2200);
  };

  function toss(ball) {
    if (result || busy) return;
    const index = indexOf();
    if (index < 0) return select(0);
    const id = pick.id;
    busy = true;
    call("throwBall", ball, index).then((outcome) => {
      if (outcome === "caught") finish(`Gotcha! ${nameOf(id)} was caught!`, id);
      else if (outcome === "fled") finish(`${nameOf(id)} fled!`, id);
      else if (outcome === "gone") finish(`${nameOf(id)} is gone.`, id);
      else if (outcome === "empty") note = `No ${ball === "poke" ? "Poke Balls" : ITEMS[ball].name + "s"} left.`;
      else note = `${nameOf(id)} broke free!`;
    }, (error) => { note = error.message; }).finally(() => { busy = false; });
  }
  function run() {
    if (result || busy) return;
    const index = indexOf();
    if (index < 0) return select(0);
    const id = pick.id;
    busy = true;
    call("runAway", index).then(() => finish(`Got away from ${nameOf(id)}.`, id), (error) => { note = error.message; }).finally(() => { busy = false; });
  }

  function render(s) {
    const W = s.cols, H = s.rows;
    const g = game();
    const now = Date.now();
    const wild = wildNow(g, now);
    // Caught from another window, or it waited too long: the next one is up.
    if (!result && !busy && indexOf() < 0) {
      if (!wild.length) return app.quit();
      select(0);
    }
    const e = wild.find((w) => same(w, pick)) ?? pick;
    const id = result?.id ?? e.id;
    const lead = partyOf(g)[0];
    // What can be thrown: the encounter's Poke Balls, and Great and Ultra Balls while the bag has some.
    const balls = BALLS.map(([ball, label], i) => ({ ball, label, key: i + 1, n: ball === "poke" ? e.balls : g.bag[ball] ?? 0 }))
      .filter((b) => b.ball === "poke" || b.n);

    // The housing with the screen in it: the field over the text box. Under the screen, a gap
    // when there is room, the tall grass, and the bottom edge.
    const chin = H >= 24 ? 4 : 3, boxH = H >= 22 ? 6 : Math.max(5, balls.length + 3);
    const top = 1, fh = H - top - boxH - chin, by = top + fh, ty = H - 3;
    s.fill(0, 0, W, H, C.red, C.cream);
    ["cyan", "yellow", "lcd"].forEach((light, i) => s.image(`light:${i}`, art(`light-${light}`), 2 + i * 2, 0, 2, 1, { crop: false }));
    s.pixel("title", 9, 0, clip("WILD POKEMON", W - 11), "cream");
    s.fill(1, top, W - 2, fh, C.lcd, C.ink);

    // The wild Pokemon, top right on its pad. A sprite is N columns by N/2 rows; with room for
    // the lead (bottom left, its plate bottom right) the two share the field's height.
    const roomy = fh >= 13 && W >= 60;
    const wh = Math.max(2, Math.min(9, roomy ? fh - 7 : fh - 3, Math.floor((W - 40) / 2))), ww = wh * 2;
    const wx = W - 7 - ww, wy = top + 1;
    turf(s, wx - PAD, wy + wh - 1, ww + 2 * PAD);
    s.image("wild", sprite(id), wx, wy, ww, wh, { ...STAGE, dy: !result && s.phase ? 5 : 0 });

    // Its plate, top left: the name and number over the odds of one Poke Ball.
    const px = 3, pw = Math.min(36, wx - 5), rate = throwRate(e);
    plate(s, px, wy, pw, 2, "left");
    const num = chip(s, "num", px + pw - 2, wy, `#${String(id).padStart(3, "0")}`, "lcd");
    s.pixel("name", px + 2, wy, clip(`WILD ${nameOf(id).toUpperCase()}`, pw - 4 - num), "ink");
    s.pixel("catch", px + 2, wy + 1, "CATCH", "band");
    let right = px + pw - 2;
    if (e.weak) right -= chip(s, "weak", right, wy + 1, `WEAK x${e.weak}`, "amber") + 1;
    const odds = `${Math.round(rate * 100)}%`;
    s.pixel("odds", right - len(odds) + 1, wy + 1, odds, "ink");
    meter(s, px + 8, wy + 1, right - px - 12, rate, rate >= 0.6 ? C.done : rate >= 0.3 ? C.amber : C.pink);

    if (roomy) {
      const lh = wh - 1, lw = lh * 2, ly = by - 2 - lh;
      if (lead) {
        turf(s, 3, ly + lh - 1, lw + 2 * PAD);
        s.image("lead", artOf(lead.id), 3 + PAD, ly, lw, lh, { ...STAGE, dy: !result && !s.phase ? 3 : 0 });
      }
      // The lead's plate: its name and level over the XP bar. Before the starter, the trainer.
      const lpw = Math.min(32, W - lw - 16), lpx = W - 3 - lpw, rows = lead ? 2 : 1, y = by - 2 - rows;
      plate(s, lpx, y, lpw, rows, "right");
      if (!lead) s.pixel("ready", lpx + 1, y, clip("TRAINER READY", lpw - 3), "ink");
      else {
        const lv = chip(s, "lv", lpx + lpw - 3, y, `LV ${lead.level}`, "lcd");
        s.pixel("lead", lpx + 1, y, clip(nameOf(lead.id).toUpperCase(), lpw - 4 - lv), "ink");
        s.pixel("xp", lpx + 1, y + 1, "XP", "band");
        meter(s, lpx + 4, y + 1, lpw - 6, progress(lead.xp).into, C.cyan);
      }
    }

    // The text box: what is happening, and beside it the balls to throw. A result takes all of it.
    const inner = boxH - 2, mw = Math.min(24, W - 16), mx = W - 2 - mw, edge = result ? W - 2 : mx - 1;
    paper(s, 1, by, W - 2, boxH);
    const say = result ? [result.text] : note ? [note] : [`A wild ${nameOf(id)} appeared!`, "Throw a Poke Ball."];
    const lines = say.flatMap((t) => wrap(t, edge - 5, inner)).slice(0, inner);
    lines.forEach((line, i) => s.pixel(`say:${i}`, 3, by + 1 + Math.floor((inner - lines.length) / 2) + i, line, !result && note ? "flame" : "ink"));
    if (!s.phase) s.put(edge - 2, by + boxH - 2, "▼", { fg: C.red });
    if (!result) {
      s.fill(mx - 1, by, 1, boxH, C.ink);
      let y = by + 1 + Math.max(0, Math.floor((inner - balls.length - 1) / 2));
      for (const b of balls) {
        const primary = b.ball === "poke" && b.n > 0, ink = primary ? "cream" : b.n ? "ink" : "mute";
        if (primary) {
          s.fill(mx, y, mw, 1, C.ink);
          s.put(mx + 1, y, "▶", { fg: C.amber });
        }
        s.pixel(`ball:${b.ball}`, mx + 2, y, clip(`${b.key} ${b.label.toUpperCase()}`, mw - 3), ink);
        s.pixel(`left:${b.ball}`, mx + 15, y, `x${b.n}`, ink);
        if (b.ball !== "poke") {
          const pct = `${Math.round(throwRate(e, b.ball) * 100)}%`;
          s.pixel(`odds:${b.ball}`, mx + mw - 1 - len(pct), y, pct, ink);
        }
        s.hit(mx, y, mw, 1, () => toss(b.ball));
        y++;
      }
      s.pixel("run", mx + 2, y, "R RUN", "band");
      s.hit(mx, y, mw, 1, () => run());
    }

    // The tall grass: a window per place, the chosen one lit and underlined. Click to choose.
    for (let i = 0; i < WILD_MAX; i++) {
      const x = 2 + i * 5, w = wild[i], on = same(w, pick);
      s.fill(x, ty, 4, 2, !w ? C.redDark : on ? C.lcd : C.lcdDim, C.ink);
      if (!w) continue;
      s.image(`q:${w.id}:${w.at}`, sprite(w.id), x, ty, 4, 2);
      if (on) s.put(x, ty + 2, "▀".repeat(4), { fg: C.amber });
      s.hit(x, ty, 4, 2, () => { if (!result) select(i); });
    }
    const gx = 3 + WILD_MAX * 5, keys = "← → CHOOSE  Q CLOSE";
    s.pixel("grass", gx, ty, clip(`TALL GRASS ${wild.length}/${WILD_MAX}`, W - gx - 2), "cream");
    if (!result) s.pixel("leaves", gx, ty + 1, clip(`LEAVES IN ${until(ENCOUNTER_MS - (now - e.at))}`, W - gx - 2), "rose");
    if (W - 2 - len(keys) >= gx) s.pixel("keys", W - 2 - len(keys), H - 1, keys, "rose");
  }
  function onEvent(ev) {
    if (ev.key === "1" || ev.key === "enter" || ev.key === " ") toss("poke");
    else if (ev.key === "2") toss("great");
    else if (ev.key === "3") toss("ultra");
    else if (ev.key === "r") run();
    else if (!result && (ev.key === "right" || ev.key === "l" || ev.key === "tab")) select(Math.max(0, indexOf()) + 1);
    else if (!result && (ev.key === "left" || ev.key === "h")) select(Math.max(0, indexOf()) - 1);
    else if (ev.key === "escape" || ev.key === "q") app.quit();
  }
  const app = runApp({ render, onEvent, tick: 400 });
}
