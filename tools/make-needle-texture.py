"""Generate two seamless-looking fir sprig alpha textures for the V5 canopy."""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "assets" / "v5"
OUT.mkdir(parents=True, exist_ok=True)

SIZE = 1024
FINAL = 512


def needle_polygon(x: float, y: float, angle: float, length: float, width: float):
    tipx = x + math.cos(angle) * length
    tipy = y - math.sin(angle) * length
    nx = math.cos(angle + math.pi / 2) * width
    ny = -math.sin(angle + math.pi / 2) * width
    mx = x + math.cos(angle) * length * 0.55
    my = y - math.sin(angle) * length * 0.55
    return [
        (x - nx, y - ny),
        (x + nx, y + ny),
        (mx + nx * 0.55, my + ny * 0.55),
        (tipx, tipy),
        (mx - nx * 0.55, my - ny * 0.55),
    ]


def draw_sprig(seed: int, name: str, lean: float = 0.0) -> None:
    rng = random.Random(seed)
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    # Main stem, slightly curved, from bottom centre to the top.
    stem = []
    for i in range(41):
        t = i / 40
        x = SIZE * 0.5 + math.sin(t * 3.0 + seed) * 7 + lean * SIZE * (0.5 - t) * 0.25
        y = SIZE * (0.96 - t * 0.9)
        stem.append((x, y))
    draw.line(stem, fill=(74, 61, 38, 255), width=10, joint="curve")

    # Needles are drew back-to-front: dark back layer, mid layer, lit front layer.
    layers = [
        (155, 0.34, (28, 58, 34, 255), 15, 34, 45, 68),
        (360, 0.5, (58, 102, 50, 255), 12, 30, 44, 74),
        (280, 0.42, (94, 146, 76, 255), 10, 26, 48, 80),
    ]
    for count, radius_scale, color, wmin, wmax, amin, amax in layers:
        for _ in range(count):
            t = rng.uniform(0.03, 0.92)
            side = -1 if rng.random() < 0.5 else 1
            base_x = SIZE * 0.5 + math.sin(t * 3.0 + seed) * 7 + lean * SIZE * (0.5 - t) * 0.25
            base_y = SIZE * (0.96 - t * 0.9)
            spread = rng.uniform(0.0, 1.0) ** 1.4
            angle = side * (0.14 + spread * 0.52)
            if side < 0:
                angle = math.pi - angle
            angle += math.radians(rng.uniform(-6, 6))
            length = SIZE * rng.uniform(0.1, 0.3) * radius_scale
            length *= 0.72 + 0.4 * math.sin(min(1.0, t * 1.5) * math.pi)
            width = rng.uniform(wmin, wmax) * 0.55
            x = base_x + side * rng.uniform(0, 9)
            y = base_y + rng.uniform(-8, 8)
            # A few needles curve down at the tip.
            pts = needle_polygon(x, y, angle, length, width)
            draw.polygon(pts, fill=color)

    # Small bright tips catch the moon / window light.
    for _ in range(150):
        t = rng.uniform(0.08, 0.9)
        side = -1 if rng.random() < 0.5 else 1
        base_x = SIZE * 0.5 + math.sin(t * 3.0 + seed) * 7 + lean * SIZE * (0.5 - t) * 0.25
        base_y = SIZE * (0.96 - t * 0.9)
        angle = side * rng.uniform(0.18, 0.62)
        if side < 0:
            angle = math.pi - angle
        length = SIZE * rng.uniform(0.09, 0.22)
        x = base_x + side * rng.uniform(0, 6)
        y = base_y
        pts = needle_polygon(x, y, angle, length, rng.uniform(1.0, 2.4))
        draw.polygon(pts, fill=(126, 174, 104, rng.randint(140, 220)))

    image = image.filter(ImageFilter.GaussianBlur(1.1))
    image = image.resize((FINAL, FINAL), Image.LANCZOS)
    # Fade the extreme edges so square card borders never show.
    alpha = image.getchannel("A")
    mask = Image.new("L", (FINAL, FINAL), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.ellipse((6, 6, FINAL - 6, FINAL - 6), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(22))
    image.putalpha(Image.composite(alpha, Image.new("L", (FINAL, FINAL), 0), mask))
    image.save(OUT / name)
    print(name, image.size)


if __name__ == "__main__":
    draw_sprig(31, "needle-sprig-a.png", lean=-0.08)
    draw_sprig(77, "needle-sprig-b.png", lean=0.1)
