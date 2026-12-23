// The tall grass: the wild Pokemon waiting for you (up to five, a day each), as a battle card
// that floats over the window. Pick one, throw a ball or run; closing leaves them waiting.
// The look matches pokemon-herdr's battle screen, drawn like a Game Boy's: the wild Pokemon and
// your lead on turf pads over a sage field, a status plate each, and under them the text box with
// the balls to throw. The tall grass waits below the screen, in the red housing.
import { game, nameOf, memberName, throwRate, partyOf, progress, ITEMS, ENCOUNTER_MS, WILD_MAX } from "../game.js";
import { call } from "../client.js";
import { artOf, wildNow, keepDialogAlive } from "../core.js";
import { C, art, runApp, clip, len, wrap } from "../term.js";

const BALLS = [["poke", "Poke Ball"], ["great", "Great Ball"], ["ultra", "Ultra Ball"]];
const same = (a, b) => a && b && a.id === b.id && a.at === b.at;
const until = (ms) => (ms >= 3600000 ? `${Math.floor(ms / 3600000)} H ${Math.floor((ms % 3600000) / 60000)} M` : `${Math.max(1, Math.ceil(ms / 60000))} M`);
const rep = (ch, n) => ch.repeat(Math.max(0, n));
const conclusion = (outcome, id) => outcome === "caught" ? `Gotcha! ${nameOf(id)} was caught!`
  : outcome === "fled" ? `${nameOf(id)} fled!` : outcome === "gone" ? `${nameOf(id)} is gone.` : null;

// Stage sprites are cropped no tighter than this many pixels of art, so a small Pokemon stays
// small beside a big one (the tall grass tiles crop tight instead, to fill their window).
const STAGE = { min: 56 };

// Battle atlases use 8x16 picture pixels per terminal cell. Keep their end caps at
// native size and crop the middle, so narrower windows keep the same pixel scale.
const PAD = 4;
function turf(s, x, y, w) {
  const width = Math.max(12, Math.min(26, Math.round(w / 2) * 2));
  s.image(`turf:${x}`, art("battle-pads"), x, y, width, 2,
    { rect: { x: 0, y: (width - 12) * 16, w: width * 8, h: 32 } });
}
function meter(s, x, y, w, into, on) {
  if (w < 3) return;
  const slot = `meter:${x}:${y}`;
  s.image(`${slot}:left`, art("battle-hud"), x, y, 1, 1, { rect: { x: 0, y: 0, w: 8, h: 16 } });
  s.image(`${slot}:tube`, art("battle-hud"), x + 1, y, w - 2, 1, { rect: { x: 8, y: 0, w: (w - 2) * 8, h: 16 } });
  s.image(`${slot}:right`, art("battle-hud"), x + w - 1, y, 1, 1, { rect: { x: 47 * 8, y: 0, w: 8, h: 16 } });
  const row = [C.done, C.amber, C.pink, C.cyan].indexOf(on);
  // Slide the opaque part of the fill strip into the tube by the real fraction.
  s.image(`${slot}:fill`, art("battle-fill"), x + 1, y, w - 2, 1, {
    rect: { x: Math.round(48 * 8 - Math.max(0, Math.min(1, into)) * (w - 2) * 8), y: row * 16, w: (w - 2) * 8, h: 16 },
  });
}
function plate(s, x, y, w, rows, side) {
  const width = side === "left" ? 36 : 32, sy = side === "left" ? 0 : 48;
  s.image(`plate:${side}:body`, art("battle-plates"), x, y, w - 2, rows + 1,
    { rect: { x: 0, y: sy, w: (w - 2) * 8, h: 48 } });
  s.image(`plate:${side}:end`, art("battle-plates"), x + w - 2, y, 2, rows + 1,
    { rect: { x: (width - 2) * 8, y: sy, w: 16, h: 48 } });
}
// A label on an ink chip that ends at column `right`. Returns the chip's width.
function chip(s, label, slot, right, y, text, ink) {
  const w = len(text) + 2;
  s.image(`chip:${slot}`, art("battle-hud"), right - w + 1, y, w, 1,
    { rect: { x: 0, y: 16, w: w * 8, h: 16 } });
  label(slot, right - w + 2, y, text, ink);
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
  let throwing = null; // frozen encounter while the server advances the real queue

  // Dump-only frame selection never throws a ball or changes server state.
  if (process.env.POKEDEX_DUMP && /^\d+$/.test(process.env.POKEDEX_ANIM_STEP ?? "")) {
    const outcome = process.env.POKEDEX_ANIM_OUTCOME ?? "caught";
    throwing = { ball: BALLS.find(([ball]) => ball === process.env.POKEDEX_ANIM_BALL)?.[0] ?? "poke",
      step: Math.min(31, Number(process.env.POKEDEX_ANIM_STEP)), shakes: 3, outcome,
      encounter: { ...pick }, lead: partyOf(game())[0], bag: { ...game().bag } };
    busy = true;
    if (throwing.step >= 26) {
      const text = conclusion(outcome, pick.id);
      if (text) result = { text, id: pick.id };
      else note = `${nameOf(pick.id)} broke free!`;
    }
  }

  // The chosen one's place in the queue now (what throwBall and runAway take), or -1 once it's gone.
  const indexOf = () => wildNow(game()).findIndex((e) => same(e, pick));
  const select = (i) => {
    if (busy) return;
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
      throwing = null;
      if (wildNow(game()).length) select(0);
      else app.quit();
      app.draw();
    }, 2200);
  };

  function toss(ball) {
    if (result || busy) return;
    const index = indexOf();
    if (index < 0) return select(0);
    const id = pick.id;
    busy = true;
    note = "";
    throwing = { ball, step: 0, shakes: 1 + Math.floor(Math.random() * 3), outcome: null,
      encounter: { ...pick }, lead: partyOf(game())[0], bag: { ...game().bag } };
    const flight = throwing;
    // Send at launch, but don't reveal even a fast reply until the ball has landed
    // and finished its shakes. A slow reply waits on the closed ball.
    call("throwBall", ball, index).then((outcome) => {
      flight.outcome = outcome;
    }, (error) => { flight.outcome = "error"; flight.error = error.message; });
    const advance = () => {
      const end = 14 + flight.shakes * 4;
      if (flight.step < end - 1 || flight.outcome !== null) flight.step++;
      if (flight.step === end) {
        const text = conclusion(flight.outcome, id);
        if (text) finish(text, id);
        else if (flight.outcome === "empty") note = `No ${ball === "poke" ? "Poke Balls" : ITEMS[ball].name + "s"} left.`;
        else if (flight.outcome === "error") note = flight.error;
        else note = `${nameOf(id)} broke free!`;
      }
      app.draw();
      if (flight.step < end + 5) setTimeout(advance, 120);
      else {
        busy = false;
        if (!result) throwing = null;
        app.draw();
      }
    };
    setTimeout(advance, 120);
    app.draw();
  }
  function run() {
    if (result || busy) return;
    const index = indexOf();
    if (index < 0) return select(0);
    const id = pick.id;
    // The server keeps a legendary from a milestone: there is no leaving it behind.
    if (pick.staying) { note = `${nameOf(id)} stays until it's caught.`; return; }
    busy = true;
    call("runAway", index).then(() => finish(`Got away from ${nameOf(id)}.`, id), (error) => { note = error.message; }).finally(() => { busy = false; });
  }

  function render(s) {
    // Pixel-font glyphs are images too: place them last so a passing ball cannot
    // cover the live status labels, even in the compact battle screen.
    const labels = [], label = (...args) => labels.push(args);
    const W = s.cols, H = s.rows;
    const g = game();
    const now = Date.now();
    const wild = wildNow(g, now);
    // Caught from another window, or it waited too long: the next one is up.
    if (!result && !busy && indexOf() < 0) {
      if (!wild.length) return app.quit();
      select(0);
    }
    const e = throwing?.encounter ?? wild.find((w) => same(w, pick)) ?? pick;
    const id = result?.id ?? e.id;
    const lead = throwing ? throwing.lead : partyOf(g)[0];
    const step = throwing?.step ?? -1, end = throwing ? 14 + throwing.shakes * 4 : -1;
    const revealed = throwing && step >= end;
    const escaped = revealed && !["caught", "fled", "gone"].includes(throwing.outcome);
    const fleeing = revealed && ["fled", "gone"].includes(throwing.outcome);
    // What can be thrown: Poke Balls (the encounter's free ones, then the bag's), and Great and Ultra Balls while the bag has some.
    const bag = throwing?.bag ?? g.bag;
    const balls = BALLS.map(([ball, label], i) => ({ ball, label, key: i + 1, n: (ball === "poke" ? e.balls : 0) + (bag[ball] ?? 0) }))
      .filter((b) => b.ball === "poke" || b.n);

    // The housing with the screen in it: the field over the text box. Under the screen, a gap
    // when there is room, the tall grass, and the bottom edge.
    const chin = H >= 24 ? 4 : 3, boxH = H >= 22 ? 6 : Math.max(5, balls.length + 3);
    const top = 1, fh = H - top - boxH - chin, by = top + fh, ty = H - 3;
    s.fill(0, 0, W, H, C.red, C.cream);
    ["cyan", "yellow", "lcd"].forEach((light, i) => s.image(`light:${i}`, art(`light-${light}`), 2 + i * 2, 0, 2, 1, { crop: false }));
    label("title", 9, 0, clip("WILD POKEMON", W - 11), "cream");
    s.image("battle-field", art("battle-field"), 1, top, W - 2, fh,
      { rect: { x: 0, y: 7 * 16, w: (W - 2) * 8, h: fh * 16 } });

    // The wild Pokemon, top right on its pad. A sprite is N columns by N/2 rows; with room for
    // the lead (bottom left, its plate bottom right) the two share the field's height.
    const roomy = fh >= 8 && W >= 48;
    const wh = Math.max(2, Math.min(9, fh - (fh >= 13 ? 7 : 5), Math.floor((W - 40) / 2))), ww = wh * 2;
    const wx = W - 7 - ww, wy = top + 1;
    turf(s, wx - PAD, wy + wh - 1, ww + 2 * PAD);
    if (!throwing || step < 9 || escaped || (fleeing && step < end + 3)) {
      const sw = ww, sh = wh;
      const fleeX = fleeing ? Math.min(W - sw, wx + (step - end) * 3) : wx;
      s.image("wild", artOf(id, e.shiny), fleeX, wy, sw, sh, { ...STAGE, dy: !throwing && !result && s.phase ? 5 : 0 });
    } else if (step === 9) {
      s.image("wild", artOf(id, e.shiny), wx + Math.floor(ww / 4), wy + Math.floor(wh / 4),
        Math.max(2, Math.floor(ww / 2)), Math.max(1, Math.floor(wh / 2)), STAGE);
    }

    const lh = Math.max(3, wh - 1), lw = lh * 2, ly = by - 2 - lh;
    if (roomy && lead) {
      turf(s, 3, ly + lh - 1, lw + 2 * PAD);
      s.image("lead", artOf(lead.id, lead.shiny), 3 + PAD, ly, lw, lh, { ...STAGE, dy: !result && !s.phase ? 3 : 0 });
    }

    if (throwing) {
      const bw = 6, bh = 4;
      const targetX = wx + Math.floor(ww / 2) - 3, targetY = wy + Math.floor(wh / 2) - 2;
      let bx = targetX, ballY = targetY, frame = 0;
      if (step < 8) {
        const t = step / 7, startX = 9, startY = Math.max(top, by - 6);
        bx = Math.round(startX + (targetX - startX) * t);
        ballY = Math.max(top, Math.round(startY + (targetY - startY) * t - Math.sin(Math.PI * t) * Math.min(4, fh / 3)));
        frame = step;
      } else if (step < 11) frame = 10;
      else if (step < 14) ballY += Math.round((step - 10) / 3 * Math.max(1, wh / 2 - 1));
      else {
        ballY += Math.max(1, Math.round(wh / 2 - 1));
        if (step < end) frame = [0, 8, 0, 9][(step - 14) % 4];
        else if (escaped || fleeing) frame = 10;
      }
      ballY = Math.min(by - bh, ballY);
      if (!revealed || !fleeing || step < end + 3) {
        s.image("throw-ball", art(`ball-${throwing.ball}`), bx, ballY, bw, bh,
          { rect: { x: frame * 48, y: 0, w: 48, h: 64 } });
      }
      const effect = step === 8 ? 0 : step === 10 ? 1
        : revealed && throwing.outcome === "caught" ? 3 + Math.min(4, step - end)
        : revealed && step < end + 2 ? 1 + step - end : -1;
      if (effect >= 0) s.image("throw-fx", art("battle-fx"),
        Math.max(1, Math.min(W - 13, bx - 3)), Math.max(top, Math.min(by - 6, ballY - 1)), 12, 6,
        { rect: { x: effect * 96, y: 0, w: 96, h: 96 } });
    }

    // Both HUD plates sit over the action, keeping their live meters and ink
    // chips readable when the compact screen's throw passes behind them.
    const px = 3, pw = Math.min(36, wx - 5), rate = throwRate(e);
    plate(s, px, wy, pw, 2, "left");
    const num = chip(s, label, "num", px + pw - 2, wy, `#${String(id).padStart(3, "0")}`, "lcd");
    label("name", px + 2, wy, clip(`WILD ${nameOf(id).toUpperCase()}`, pw - 4 - num), "ink");
    label("catch", px + 2, wy + 1, "CATCH", "band");
    let right = px + pw - 2;
    if (e.weak) right -= chip(s, label, "weak", right, wy + 1, `WEAK x${e.weak}`, "amber") + 1;
    const odds = `${Math.round(rate * 100)}%`;
    label("odds", right - len(odds) + 1, wy + 1, odds, "ink");
    meter(s, px + 8, wy + 1, right - px - 12, rate, rate >= 0.6 ? C.done : rate >= 0.3 ? C.amber : C.pink);
    if (roomy) {
      const lpw = Math.min(32, W - lw - 16), lpx = W - 3 - lpw, rows = lead ? 2 : 1, y = by - (fh < 13 ? 1 : 2) - rows;
      plate(s, lpx, y, lpw, rows, "right");
      if (!lead) label("ready", lpx + 1, y, clip("TRAINER READY", lpw - 3), "ink");
      else {
        const lv = chip(s, label, "lv", lpx + lpw - 3, y, `LV ${lead.level}`, "lcd");
        label("lead", lpx + 1, y, clip(memberName(lead.key).toUpperCase(), lpw - 4 - lv), "ink");
        label("xp", lpx + 1, y + 1, "XP", "band");
        meter(s, lpx + 4, y + 1, lpw - 6, progress(lead.xp).into, C.cyan);
      }
    }

    // The text box: what is happening, and beside it the balls to throw. A result takes all of it.
    const inner = boxH - 2, mw = Math.min(24, W - 16), mx = W - 2 - mw, edge = result ? W - 2 : mx - 1;
    paper(s, 1, by, W - 2, boxH);
    const say = result ? [result.text] : note ? [note] : throwing
      ? [step < 8 ? `You threw a ${ITEMS[throwing.ball].name}!` : step < 14 ? "Into the ball!" : "Will it stay inside?"]
      : [`A wild ${nameOf(id)} appeared!`, "Throw a Poke Ball."];
    const lines = say.flatMap((t) => wrap(t, edge - 5, inner)).slice(0, inner);
    lines.forEach((line, i) => label(`say:${i}`, 3, by + 1 + Math.floor((inner - lines.length) / 2) + i, line, !result && note ? "flame" : "ink"));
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
        label(`ball:${b.ball}`, mx + 2, y, clip(`${b.key} ${b.label.toUpperCase()}`, mw - 3), ink);
        label(`left:${b.ball}`, mx + 15, y, `x${b.n}`, ink);
        if (b.ball !== "poke") {
          const pct = `${Math.round(throwRate(e, b.ball) * 100)}%`;
          label(`odds:${b.ball}`, mx + mw - 1 - len(pct), y, pct, ink);
        }
        s.hit(mx, y, mw, 1, () => toss(b.ball));
        y++;
      }
      label("run", mx + 2, y, "R RUN", "band");
      s.hit(mx, y, mw, 1, () => run());
    }

    // The tall grass: a window per place, the chosen one lit and underlined. Click to choose.
    for (let i = 0; i < WILD_MAX; i++) {
      const x = 2 + i * 5, w = wild[i], on = same(w, pick);
      s.fill(x, ty, 4, 2, !w ? C.redDark : on ? C.lcd : C.lcdDim, C.ink);
      if (!w) continue;
      s.image(`q:${w.id}:${w.at}`, artOf(w.id, w.shiny), x, ty, 4, 2);
      if (on) s.put(x, ty + 2, "▀".repeat(4), { fg: C.amber });
      s.hit(x, ty, 4, 2, () => { if (!result) select(i); });
    }
    const gx = 3 + WILD_MAX * 5, keys = "← → CHOOSE  Q CLOSE";
    label("grass", gx, ty, clip(`TALL GRASS ${wild.length}/${WILD_MAX}`, W - gx - 2), "cream");
    if (!result) label("leaves", gx, ty + 1, clip(e.staying ? "STAYS UNTIL CAUGHT" : `LEAVES IN ${until(ENCOUNTER_MS - (now - e.at))}`, W - gx - 2), "rose");
    if (W - 2 - len(keys) >= gx) label("keys", W - 2 - len(keys), H - 1, keys, "rose");
    for (const args of labels) s.pixel(...args);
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
  keepDialogAlive(app, (args) => { const at = args.indexOf("--index"); if (at >= 0) select(Number(args[at + 1])); });
}
