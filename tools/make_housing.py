#!/usr/bin/env python3
"""Paint the Kanto MK-I housing. Run `python3 make_housing.py` here (Pillow).

The sidebar keeps 20px side caps fixed at one cell and stretches the centre.
The bezel has 40px top/bottom caps; its transparent centre lets terminal cell
backgrounds, selection colours and text remain live under kitty z=-1 pictures.
"""
from pathlib import Path
from typing import Final

from PIL import Image, ImageDraw, ImageFont

ROOT: Final = Path(__file__).resolve().parent.parent
OUT: Final = ROOT / "assets" / "ui"
WIDTH: Final = 600
RED: Final = "#9b293a"
DARK: Final = "#491724"
LIGHT: Final = "#e8797d"
FONT: Final = ROOT / "assets" / "fonts" / "PxPlus_IBM_VGA_8x16.ttf"


def shell(height: int) -> Image.Image:
    """Paint the continuous moulded side rails, leaving the centre transparent."""
    image = Image.new("RGBA", (WIDTH, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    for left, right, colour in (
        (0, 3, DARK), (4, 7, "#b94c58"), (8, 11, LIGHT),
        (12, 16, "#bd4354"), (17, 19, RED),
        (580, 583, RED), (584, 587, "#852637"),
        (588, 591, "#6a2131"), (592, 595, "#521925"), (596, 599, DARK),
    ):
        draw.rectangle((left, 0, right, height - 1), fill=colour)
    return image


def screw(draw: ImageDraw.ImageDraw, centre: tuple[int, int]) -> None:
    """An inset screw with a lit rim, shared by the shell end caps."""
    x, y = centre
    draw.ellipse((x - 6, y - 6, x + 7, y + 7), fill=DARK)
    draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill="#cb7580")
    draw.ellipse((x - 3, y - 3, x + 4, y + 4), fill="#852637")
    draw.line((x - 2, y + 2, x + 2, y - 2), fill=DARK, width=2)


def main() -> None:
    """Write reusable PNG slices without depending on the working directory."""
    OUT.mkdir(parents=True, exist_ok=True)
    font = ImageFont.truetype(str(FONT), 16)
    top = shell(120)
    draw = ImageDraw.Draw(top)
    draw.rectangle((20, 0, 579, 119), fill=RED)
    draw.line((12, 4, 587, 4), fill=DARK, width=4)
    draw.line((12, 8, 587, 8), fill=LIGHT, width=3)
    draw.line((20, 12, 579, 12), fill="#bd4354", width=3)
    # The characteristic stepped seam under the lens.
    seam = [(20, 106), (116, 106), (146, 86), (578, 86)]
    draw.line(seam, fill=DARK, width=6)
    draw.line([(x, y + 5) for x, y in seam], fill="#d55b68", width=2)
    draw.text((172, 98), "KANTO  /  MK-I", font=font, fill="#f3bfba")
    for x in range(504, 565, 12):
        draw.line((x, 99, x + 5, 99), fill=DARK, width=3)
    top.save(OUT / "housing-top.png")

    shell(40).save(OUT / "housing-body.png")
    bottom = shell(80)
    draw = ImageDraw.Draw(bottom)
    draw.rectangle((20, 0, 579, 79), fill=RED)
    draw.rectangle((20, 40, 579, 73), fill=(0, 0, 0, 0))
    draw.line((20, 74, 579, 74), fill="#d55b68", width=2)
    draw.line((12, 78, 587, 78), fill=DARK, width=4)
    screw(draw, (30, 17))
    screw(draw, (568, 17))
    bottom.save(OUT / "housing-bottom.png")

    # A recessed graphite frame. Cut out the LCD: an opaque centre would cover
    # Screen.fill() selection colours because negative-z images sit above cell BGs.
    bezel = Image.new("RGBA", (WIDTH, 120), (0, 0, 0, 0))
    draw = ImageDraw.Draw(bezel)
    for box, radius, colour in (
        ((2, 2, 597, 117), 15, DARK),
        ((4, 4, 595, 115), 13, "#ed9a99"),
        ((7, 7, 594, 115), 11, "#682736"),
        ((9, 8, 591, 111), 9, "#162a26"),
        ((14, 14, 586, 106), 7, "#466052"),
        ((18, 19, 581, 103), 4, "#819788"),
    ):
        draw.rounded_rectangle(box, radius=radius, fill=colour)
    draw.rectangle((20, 25, 579, 94), fill=(0, 0, 0, 0))
    for name, box in (
        ("top", (0, 0, WIDTH, 40)),
        ("body", (0, 40, WIDTH, 80)),
        ("bottom", (0, 80, WIDTH, 120)),
    ):
        bezel.crop(box).save(OUT / f"housing-screen-{name}.png")
    for name in ("top", "body", "bottom", "screen-top", "screen-body", "screen-bottom"):
        print(OUT / f"housing-{name}.png")


if __name__ == "__main__":
    main()
