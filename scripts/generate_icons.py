#!/usr/bin/env python3
"""Generate crisp geometric Euler Forge desktop & favicon icons using Pillow."""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "src-tauri" / "icons"
PUBLIC_DIR = ROOT / "public"
ICONS_DIR.mkdir(parents=True, exist_ok=True)
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)


LANCZOS = getattr(getattr(Image, "Resampling", Image), "LANCZOS")


def render_icon(size: int = 512) -> Image.Image:
    s = size * 2  # 2x supersampling
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded obsidian squircle base
    pad = int(s * 0.05)
    rad = int(s * 0.22)
    draw.rounded_rectangle([pad, pad, s - pad, s - pad], radius=rad, fill=(9, 13, 22, 255))

    # Subtle radial glow layer
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy = s // 2, s // 2
    gd.ellipse([cx - int(s * 0.36), cy - int(s * 0.36), cx + int(s * 0.36), cy + int(s * 0.36)], fill=(45, 212, 191, 48))
    gd.ellipse([cx - int(s * 0.18), cy - int(s * 0.28), cx + int(s * 0.26), cy + int(s * 0.16)], fill=(251, 191, 36, 36))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=int(s * 0.08)))
    img = Image.alpha_composite(img, glow)
    draw = ImageDraw.Draw(img)

    # Crisp outer rim
    draw.rounded_rectangle(
        [pad, pad, s - pad, s - pad],
        radius=rad,
        outline=(45, 212, 191, 180),
        width=max(2, int(s * 0.018)),
    )

    # Hexagonal anvil / forge frame
    r_hex = s * 0.32
    pts = []
    for i in range(6):
        ang = math.radians(60 * i - 90)
        pts.append((cx + r_hex * math.cos(ang), cy + r_hex * math.sin(ang)))
    draw.polygon(pts, fill=(14, 21, 36, 255), outline=(45, 212, 191, 220))
    draw.line(pts + [pts[0]], fill=(45, 212, 191, 235), width=max(2, int(s * 0.016)), joint="curve")

    # Geometric stylized "lim / ∑ / Euler curve" inside hex
    # Golden infinity / asymptote ribbon
    curve_pts = []
    for i in range(80):
        t = -1.0 + 2.0 * (i / 79.0)
        x = cx + t * s * 0.21
        y = cy - math.tanh(t * 2.1) * s * 0.12
        curve_pts.append((x, y))
    draw.line(curve_pts, fill=(251, 191, 36, 255), width=max(3, int(s * 0.032)), joint="curve")

    # Teal stylized limit bar / asymptote dashed
    ay_top = int(cy - s * 0.12)
    for k in range(6):
        x0 = cx - int(s * 0.21) + k * int(s * 0.072)
        draw.line([(x0, ay_top), (x0 + int(s * 0.042), ay_top)], fill=(45, 212, 191, 190), width=max(2, int(s * 0.014)))

    # Crisp Euler node spark at origin and top-right limit
    nr = max(3, int(s * 0.032))
    draw.ellipse([cx - nr, cy - nr, cx + nr, cy + nr], fill=(255, 255, 255, 255), outline=(45, 212, 191, 255), width=max(2, int(s * 0.012)))
    lx, ly = curve_pts[-4]
    sr = max(2, int(s * 0.024))
    draw.ellipse([lx - sr, ly - sr, lx + sr, ly + sr], fill=(251, 191, 36, 255), outline=(255, 255, 255, 255), width=max(1, int(s * 0.008)))

    # Lower horizontal forge bar representing fraction / anvil line
    by = cy + int(s * 0.19)
    draw.rounded_rectangle([cx - int(s * 0.16), by - int(s * 0.016), cx + int(s * 0.16), by + int(s * 0.016)], radius=int(s * 0.016), fill=(74, 222, 128, 240))

    return img.resize((size, size), LANCZOS)


def main() -> None:
    base = render_icon(512)
    base.save(ICONS_DIR / "icon.png")
    base.resize((256, 256), LANCZOS).save(ICONS_DIR / "128x128@2x.png")
    base.resize((128, 128), LANCZOS).save(ICONS_DIR / "128x128.png")
    base.resize((32, 32), LANCZOS).save(ICONS_DIR / "32x32.png")
    base.resize((64, 64), LANCZOS).save(PUBLIC_DIR / "favicon.png")
    base.save(
        ICONS_DIR / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("Generated Euler Forge icons in", ICONS_DIR)


if __name__ == "__main__":
    main()
