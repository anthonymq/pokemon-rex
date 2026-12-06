#!/usr/bin/env python3
"""Paints the wild encounter's battle art into assets/ui/: the backdrop, the turf pads, the
status plates and their meters, the three balls and the throw's effects. The terminal shows them
with kitty graphics, under the text.

    python3 tools/make_battle.py        (needs Pillow)

Everything is drawn in Game Boy pixels, four across a terminal cell and eight down, and saved at
twice that: a cell is 8x16 picture pixels, the shape of the pixel font's glyph. So
src/views/encounter.js cuts each piece out by cells and nothing is ever stretched. The sizes
below (FIELD, PADS, PLATES, TUBE, CHIP, FILL, BALL, FX) are the ones it counts on: change them
in both files.

The colours are the Pokedex palette, read from src/term.js; tones between two of them are
dithered, not mixed, the way a Game Boy would.
"""
import math
import random
import re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "ui"
U = 2  # picture pixels per Game Boy pixel
CW, CH = 4, 8  # a terminal cell, in Game Boy pixels

FIELD = (128, 40, 10)  # the backdrop: columns, rows, and the row its horizon is the top of
PADS = range(12, 28, 2)  # a pad for each width in columns, two rows each, one under the other
PLATES = {"wild": 36, "lead": 32}  # columns; three rows each, the wild one first
TUBE, CHIP = 48, 16  # columns of the meter tube (row 0 of battle-hud) and the label chip (row 1)
FILL = ("done", "amber", "pink", "cyan")  # the meter's fills, a row each: FILL_COLS of colour, then nothing
FILL_COLS = 48
BALL = (6, 4, 11)  # a ball's tile: columns, rows, tiles (8 turning, tilted left, tilted right, open)
FX = (12, 6)  # an effect's tile: columns, rows


def palette():
    body = re.search(r"export const C = \{(.*?)\};", (ROOT / "src" / "term.js").read_text(), re.S).group(1)
    return {name: tuple(int(value[i:i + 2], 16) for i in (1, 3, 5)) + (255,) for name, value in re.findall(r'(\w+): "(#[0-9a-fA-F]{6})"', body)}


C = palette()
CLEAR = (0, 0, 0, 0)
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def mix(x, y, a, b, level):
    """Colour `a` with `level` sixteenths of `b` dithered in."""
    return C[b] if BAYER[y % 4][x % 4] < level else C[a]


class Art:
    """A picture in Game Boy pixels."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = [[CLEAR] * w for _ in range(h)]

    def get(self, x, y):
        return self.px[y][x] if 0 <= x < self.w and 0 <= y < self.h else CLEAR

    def set(self, x, y, color):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[y][x] = C[color] if isinstance(color, str) else color

    def rect(self, x, y, w, h, color):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.set(xx, yy, color)

    def dots(self, x, y, rows, colors):
        """A small shape from rows of text: each letter is a key of `colors`, a dot is nothing."""
        for dy, row in enumerate(rows):
            for dx, key in enumerate(row):
                if key in colors:
                    self.set(x + dx, y + dy, colors[key])

    def disc(self, cx, cy, r, color):
        for y in range(int(cy - r - 1), int(cy + r + 2)):
            for x in range(int(cx - r - 1), int(cx + r + 2)):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                    self.set(x, y, color)

    def outline(self, color, box=None):
        """Rings every painted shape (inside `box`) with one pixel of `color`."""
        x0, y0, x1, y1 = box or (0, 0, self.w, self.h)
        edge = [(x, y) for y in range(y0, y1) for x in range(x0, x1) if self.get(x, y) == CLEAR
                and any(self.get(x + dx, y + dy) != CLEAR for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        for x, y in edge:
            self.set(x, y, color)

    def paste(self, other, x, y):
        for yy in range(other.h):
            for xx in range(other.w):
                if other.px[yy][xx] != CLEAR:
                    self.set(x + xx, y + yy, other.px[yy][xx])

    def save(self, name):
        """As a PNG with a palette (a few hundred bytes to a few KB: the terminal is sent it often)."""
        flat = [c for row in self.px for c in row]
        colors = sorted(set(flat))
        small = Image.new("P", (self.w, self.h))
        small.putpalette([v for c in colors for v in c[:3]])
        index = {c: i for i, c in enumerate(colors)}
        small.putdata([index[c] for c in flat])
        big = small.resize((self.w * U, self.h * U), Image.NEAREST)
        big.save(OUT / f"{name}.png", optimize=True, **({"transparency": index[CLEAR]} if CLEAR in index else {}))
        return name


# --- The backdrop: a sky that pales toward the horizon, far hills, a line of trees, and the sage
# field coming toward you with mown stripes and tufts of grass. encounter.js shows the part of it
# that puts the horizon just behind the wild Pokemon.
TUFTS = {
    1: ["m.m", ".m."],
    2: ["m.m.m", ".mbm.", ".bbb."],
    3: ["m..b..m", ".m.b.m.", ".mbbbm.", "..bbb..", ".bbbbb."],
}


def field():
    cols, rows, horizon = FIELD
    w, h, hz = cols * CW, rows * CH, horizon * CH
    art, rng = Art(w, h), random.Random(151)
    for y in range(hz):
        level = (0, 0, 1, 2, 3, 4, 5, 6)[min(7, (hz - 1 - y) * 8 // hz)]
        for x in range(w):
            art.set(x, y, mix(x, y, "lcd", "lcdDim", level))
    # Clouds: flat-bottomed, the sky's lightest tone, shaded along the bottom.
    for cx, cy, s in [(58, 22, 1.0), (150, 38, 0.7), (236, 14, 1.2), (318, 34, 0.8), (402, 20, 1.0), (474, 40, 0.7)]:
        body = set()
        for ox, oy, r in [(-9, 1, 4), (-3, -2, 6), (5, -1, 5), (11, 2, 3)]:
            for y in range(int(cy - 12 * s), int(cy + 4 * s)):
                for x in range(int(cx - 16 * s), int(cx + 16 * s)):
                    if (x - cx - ox * s) ** 2 + (y - cy - oy * s) ** 2 <= (r * s) ** 2 and y <= cy + 2 * s:
                        body.add((x, y))
        for x, y in body:
            art.set(x, y, "lcdDim" if (x, y + 1) not in body else "lcd")
    # Far hills, their right flanks in shade.
    peaks = [(34, 15, 44), (104, 24, 62), (186, 13, 40), (262, 22, 58), (338, 16, 44), (418, 25, 64), (492, 14, 42)]
    for x in range(w):
        height, peak = max((ph * (1 - abs(x - px) / half), px) for px, ph, half in peaks)
        for y in range(hz - max(0, int(height)), hz):
            art.set(x, y, mix(x, y, "lcdDim", "mute", 5 if x > peak else 0))
    # The line of trees along the horizon: round crowns, darker at the foot.
    x = -3
    while x < w:
        r, foot = rng.choice([3, 4, 4, 5, 6]), rng.choice([1, 2, 3])
        cx, cy = x + r, hz - foot - 1
        for yy in range(cy - r, hz):
            for xx in range(cx - r, cx + r + 1):
                if yy >= cy or (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r:
                    art.set(xx, yy, mix(xx, yy, "mute", "band", 8 if yy >= hz - 2 else 0))
        art.set(cx - r // 2, cy - r + 1, "lcdDim")
        art.set(cx - r // 2 - 1, cy - r + 2, "lcdDim")
        x += 2 * r - rng.choice([0, 1, 2])
    # The field: hazy at the horizon, a touch darker toward you.
    for y in range(hz, h):
        d = y - hz
        for x in range(w):
            art.set(x, y, mix(x, y, "lcdDim", "lcd", 8 if d < 2 else 4) if d < 6 else mix(x, y, "lcdDim", "mute", min(3, (d - 6) // 30)))
    # Mown stripes, wider apart and longer as they come closer.
    d, k = 9, 0
    while hz + d < h:
        dash, gap, x = 7 + 3 * k, 5 + 2 * k, -rng.randrange(20)
        while x < w:
            art.rect(x, hz + d, dash, 1 if k < 4 else 2, C["lcd"])
            x += dash + gap
        d, k = d + 6 + 2 * k, k + 1
    # Tufts, bigger as they come closer, never crowded.
    placed = []
    for size, top, bottom, count in [(1, 8, 28, 40), (2, 28, 76, 44), (3, 76, h - hz - 2, 70)]:
        shape = TUFTS[size]
        for _ in range(count * 6):
            if sum(1 for p in placed if p[2] == size) >= count:
                break
            x, y = rng.randrange(2, w - 9), hz + rng.randrange(top, bottom)
            if all(abs(x - px) > 9 + 3 * size or abs(y - py) > 5 + 2 * size for px, py, _ in placed):
                placed.append((x, y, size))
                art.dots(x, y - len(shape), shape, {"m": "mute", "b": "band"})
    return art.save("battle-field")


# --- The turf pads the two Pokemon stand on: a light disc seen from the side, with a rim.
def pad(cols):
    w = cols * CW
    art = Art(w, 2 * CH)
    cx, cy, rx, ry = w / 2 - 0.5, 6.5, w / 2 - 0.5, 6.0
    inside = lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
    for y in range(2 * CH):
        for x in range(w):
            if inside(x, y):  # the top: lit, dimmer toward its front edge
                art.set(x, y, mix(x, y, "lcd", "lcdDim", 8 if not inside(x, y + 2) else 0))
            elif inside(x, y - 3):  # the rim under it
                art.set(x, y, mix(x, y, "mute", "band", 8 if not inside(x, y - 2) else 0))
    for at in (0.16, 0.5, 0.86):  # grass over the front edge
        x = int(w * at)
        y = next(y for y in range(2 * CH - 1, 0, -1) if inside(x, y))
        art.dots(x - 2, y - 1, TUFTS[2], {"m": "band", "b": "band"})
    return art


def pads():
    art = Art(PADS[-1] * CW, len(PADS) * 2 * CH)
    for i, cols in enumerate(PADS):
        art.paste(pad(cols), 0, i * 2 * CH)
    return art.save("battle-pads")


# --- The status plates, like Red and Blue's: paper for a name and a meter, held by a bracket
# that runs down one side and along the bottom to an arrowhead. The middle is the same all the
# way along, so encounter.js shows a narrower plate as its left end and its right end.
def plate(cols, side):
    w = cols * CW
    art = Art(w, 3 * CH)
    art.rect(0, 0, w, 19, C["cream"])
    art.set(0, 0, CLEAR)
    art.set(w - 1, 0, CLEAR)
    art.rect(0, 21, w, 1, C["mute"])  # the shadow it casts on the field
    art.rect(0, 19, w, 2, C["ink"])  # the bracket's foot
    art.rect(1, 1, 2, 20, C["ink"])  # its upright, on the left
    art.rect(w - 6, 17, 6, 6, CLEAR)
    art.dots(w - 7, 16, ["cccc...", "iicc...", "iiiic..", "iiiiii.", "iiiiii.", "iiiim..", "iimm...", "mm....."], {"c": "cream", "i": "ink", "m": "mute"})
    if side == "right":
        for row in art.px:
            row.reverse()
    return art


def plates():
    art = Art(max(PLATES.values()) * CW, len(PLATES) * 3 * CH)
    art.paste(plate(PLATES["wild"], "left"), 0, 0)
    art.paste(plate(PLATES["lead"], "right"), 0, 3 * CH)
    return art.save("battle-plates")


# --- The meter's tube (a round-ended ink pipe with a dark channel, a cap in the cell before the
# channel and one in the cell after it) and the ink chip a number sits on.
def hud():
    art = Art(TUBE * CW, 2 * CH)
    art.rect(CW, 2, (TUBE - 2) * CW, 4, C["ink"])
    art.rect(CW, 3, (TUBE - 2) * CW, 2, C["band"])
    for x0, cap in ((0, ["....", "....", "..ii", ".iii", ".iii", "..ii"]), ((TUBE - 1) * CW, ["....", "....", "ii..", "iii.", "iii.", "ii.."])):
        art.dots(x0, 0, cap, {"i": "ink"})
    art.rect(0, CH, CHIP * CW, CH, C["ink"])
    for x, y in ((0, CH), (CHIP * CW - 1, CH), (0, 2 * CH - 1), (CHIP * CW - 1, 2 * CH - 1)):
        art.set(x, y, CLEAR)
    return art.save("battle-hud")


def fill():
    art = Art(2 * FILL_COLS * CW, len(FILL) * CH)
    for i, color in enumerate(FILL):
        art.rect(0, i * CH + 3, FILL_COLS * CW, 2, C[color])
    return art.save("battle-fill")


# --- The balls: sixteen pixels across, lit from the top left however they turn.
BALLS = {
    "poke": {"shell": "red", "shine": "pink", "shade": "redDark"},
    "great": {"shell": "lens", "shine": "cyan", "shade": "green", "mark": "flame"},
    "ultra": {"shell": "green", "shine": "band", "shade": "ink", "mark": "yellow"},
}
R2 = 65  # a sixteen-pixel disc


def ball(kind, angle=0.0, half=None):
    """One ball turned by `angle` (radians), or just its top or bottom `half`."""
    look, art = BALLS[kind], Art(16, 16)
    cos, sin = math.cos(angle), math.sin(angle)
    disc = lambda x, y: (x - 7.5) ** 2 + (y - 7.5) ** 2 <= R2
    for y in range(16):
        for x in range(16):
            dx, dy = x - 7.5, y - 7.5
            if not disc(x, y):
                continue
            u, v = dx * cos + dy * sin, -dx * sin + dy * cos  # across the ball, and from its top to its bottom
            if half == "top" and v > 1 or half == "bottom" and v < -1:
                continue
            rim = not all(disc(x + ox, y + oy) for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            lit, dark = (dx + 3) ** 2 + (dy + 3.5) ** 2 < 3, dx + dy > 5 and dx * dx + dy * dy > 22
            if rim or abs(v) < 1 or (abs(u) < 2 and abs(v) < 2 and not (abs(u) < 1 and abs(v) < 1)):
                color = "ink"  # the outline, the seam, the button's ring
            elif abs(u) < 1 and abs(v) < 1:
                color = "cream"  # the button
            elif v > 0:
                color = "soft" if dark else "cream"
            elif "mark" in look and (2.4 < abs(u) < 4.9 if kind == "ultra" else 3.2 < abs(u) < 5.6 and v > -5.2):
                color = look["mark"]
            else:
                color = look["shine"] if lit else look["shade"] if dark else look["shell"]
            art.set(x, y, color)
    return art


def balls():
    cols, rows, tiles = BALL
    names = []
    for kind in BALLS:
        strip = Art(tiles * cols * CW, rows * CH)
        at = lambda i: (i * cols * CW + CW, CH)  # a ball sits a cell in from its tile's corner
        for i in range(8):
            strip.paste(ball(kind, i * math.pi / 4), *at(i))
        for i, (angle, lean) in ((8, (-0.42, -1)), (9, (0.42, 1))):
            x, y = at(i)
            strip.paste(ball(kind, angle), x + lean, y)
        # Open: the lid lifted off the cup, light between them.
        x, y = at(10)
        for yy in range(5, 12):
            for xx in range(1, 15):
                if ((xx - 7.5) / 6.5) ** 2 + ((yy - 8) / 3.2) ** 2 <= 1:
                    strip.set(x + xx, y + yy, mix(xx, yy, "cream", "yellow", 8 if ((xx - 7.5) / 6.5) ** 2 + ((yy - 8) / 3.2) ** 2 > 0.45 else 0))
        strip.paste(ball(kind, -0.3, "top"), x - 1, y - 4)
        strip.paste(ball(kind, 0, "bottom"), x, y + 3)
        names.append(strip.save(f"ball-{kind}"))
    return names


# --- The throw's effects, a tile each, drawn around the tile's middle (where the ball is) so they
# read the same whichever of the two the terminal draws on top.
STARS = {
    "spark": [".y.", "ycy", ".y."],
    "glint": ["..y..", "..y..", "yycyy", "..y..", "..y.."],
    "small": ["...y...", "...y...", "yyycyyy", ".yycyy.", "..yyy..", ".yy.yy.", ".y...y."],
    "big": ["....y....", "....y....", "...yyy...", "yyyycyyyy", ".yycccyy.", "..yycyy..", "..yyyyy..", ".yyy.yyy.", ".y.....y."],
}


def star(art, cx, cy, name):
    shape = STARS[name]
    art.dots(cx - len(shape[0]) // 2, cy - len(shape) // 2, shape, {"y": "yellow", "c": "cream"})


def puff(art, cx, cy, r):
    art.disc(cx, cy, r, C["cream"])
    for y in range(int(cy - r), int(cy + r + 1)):
        for x in range(int(cx - r), int(cx + r + 1)):
            if art.get(x, y) == C["cream"] and (x - cx) + (y - cy) > r * 0.9:
                art.set(x, y, "lcdDim")


def fx():
    cols, rows = FX
    w, h = cols * CW, rows * CH
    tiles = []

    def tile(paint, ring="band"):
        art = Art(w, h)
        paint(art, w / 2 - 0.5, h / 2 - 0.5)
        art.outline(ring)
        tiles.append(art)

    def flash(art, cx, cy):  # 0: the ball strikes
        for i in range(8):
            a = i * math.pi / 4
            for t in range(5, 15 if i % 2 == 0 else 11):
                art.set(round(cx + math.cos(a) * t), round(cy + math.sin(a) * t), "yellow" if t > 8 else "cream")

    def poof(spread, sizes):  # 1, 2: smoke bursting out, then thinning
        def paint(art, cx, cy):
            for i, r in enumerate(sizes):
                a = i * 2 * math.pi / len(sizes) + 0.4
                puff(art, cx + math.cos(a) * spread * 1.15, cy + math.sin(a) * spread * 0.85, r)
        return paint

    def burst(reach, names):  # 3, 4, 5: stars flying up out of the ball
        def paint(art, cx, cy):
            for (a, name) in zip((-2.5, -1.57, -0.64), names):
                star(art, round(cx + math.cos(a) * reach), round(cy + math.sin(a) * reach * 0.9), name)
        return paint

    def twinkle(spots):  # 6, 7: what is left glinting over a caught Pokemon's ball
        def paint(art, cx, cy):
            for ox, oy, name in spots:
                star(art, round(cx + ox), round(cy + oy), name)
        return paint

    def dust(art, cx, cy):  # 8: kicked up at the feet
        for ox, r in ((-9, 2), (-3, 3), (4, 2), (9, 1.5)):
            puff(art, cx + ox, h - 5 - r, r)

    tile(flash, "ink")
    tile(poof(13, [5, 4, 5, 4, 5, 4]))
    tile(poof(18, [3, 2, 3, 2, 3, 2]))
    tile(burst(11, ["small", "small", "small"]), "ink")
    tile(burst(16, ["big", "big", "big"]), "ink")
    tile(burst(20, ["glint", "small", "glint"]), "ink")
    tile(twinkle([(-13, -9, "glint"), (12, -4, "spark"), (5, -14, "spark")]), "ink")
    tile(twinkle([(-11, -5, "spark"), (13, -10, "glint"), (-3, -15, "spark")]), "ink")
    tile(dust)
    strip = Art(len(tiles) * w, h)
    for i, art in enumerate(tiles):
        strip.paste(art, i * w, 0)
    return strip.save("battle-fx")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    made = [field(), pads(), plates(), hud(), fill(), *balls(), fx()]
    print("wrote", ", ".join(f"{name}.png ({(OUT / (name + '.png')).stat().st_size} B)" for name in made))
