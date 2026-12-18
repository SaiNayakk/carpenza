"""Generates the 1200x630 Open Graph share image at src/assets/og.jpg.

Composites src/assets/lockup.webp over a darkened crop of an existing project
photo (src/assets/work/dark-marble-wardrobe-l.webp).

Usage: python scripts/og.py
"""
import os
from PIL import Image, ImageDraw, ImageEnhance, ImageOps

ASSETS = os.path.join(os.path.dirname(__file__), "..", "src", "assets")
BG_PHOTO = os.path.join(ASSETS, "work", "dark-marble-wardrobe-l.webp")
LOCKUP = os.path.join(ASSETS, "lockup.webp")
OUT = os.path.join(ASSETS, "og.jpg")
SIZE = (1200, 630)


def build_og():
    bg = ImageOps.fit(Image.open(BG_PHOTO).convert("RGB"), SIZE, Image.LANCZOS)
    bg = ImageEnhance.Contrast(bg).enhance(1.08)
    bg = ImageEnhance.Brightness(bg).enhance(0.28)

    # Subtle dark radial/vertical framing so the gold lockup stays legible edge to edge
    overlay = Image.new("RGBA", SIZE, (11, 10, 9, 95))
    draw = ImageDraw.Draw(overlay)
    draw.rectangle((40, 40, SIZE[0] - 40, SIZE[1] - 40), outline=(201, 169, 110, 90), width=1)
    canvas = Image.alpha_composite(bg.convert("RGBA"), overlay)

    lockup = Image.open(LOCKUP).convert("RGBA")
    target_w = min(640, lockup.width)
    if target_w != lockup.width:
        target_h = round(lockup.height * (target_w / lockup.width))
        lockup = lockup.resize((target_w, target_h), Image.LANCZOS)
    else:
        target_h = lockup.height

    x = (SIZE[0] - target_w) // 2
    y = (SIZE[1] - target_h) // 2
    canvas.alpha_composite(lockup, (x, y))

    canvas.convert("RGB").save(OUT, "JPEG", quality=84, optimize=True, progressive=True)
    kb = os.path.getsize(OUT) / 1024
    print(f"wrote {OUT} ({SIZE[0]}x{SIZE[1]}, {kb:.1f} KB)")


if __name__ == "__main__":
    build_og()
