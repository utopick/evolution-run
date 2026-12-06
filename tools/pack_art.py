#!/usr/bin/env python3
"""Turns the master pictures in art/ into the small WebP files the game loads
(assets/img/) and writes assets/manifest.json. Also makes the app icons.

Run from the repo root with Pillow and NumPy installed:  python3 tools/pack_art.py
"""
import colorsys
import json
import os
import shutil
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, "art")
OUT = os.path.join(ROOT, "assets", "img")
LEVELS = 35  # creatures and habitats; a missing picture gets a numbered placeholder

# folder or file pattern -> (target width or None to keep size, quality, crop to the drawing)
def rule(rel):
    d, name = os.path.split(rel)
    base = os.path.splitext(name)[0]
    if d == "creatures":
        return 256, 85, True
    if d == "habitats":
        return 320, 82, False
    if d == "board":
        if base in ("cell", "cell-locked"):
            return 192, 85, False
        if base in ("pocket", "meteor", "mutation"):
            return 256, 85, False
        return None, 72, False  # the big boards keep their size
    if d == "fx":
        return {"pop": 512, "bubbles": 256, "rays": 1024, "sparkle": 128}[base], 80, False
    if d == "map":
        if base == "panorama":
            return None, 78, False
        if base == "habitat-growing":
            return 256, 82, False
        return 512, 80, False
    if d == "menu":
        return (1024 if base == "cast" else None), 74, False
    if d == "ui":
        if base == "logo":
            return 1024, 85, False
        if base in ("window", "guide", "guide-happy"):
            return 640, 85, False
        if base.startswith("pill") or base == "bar":
            return 512, 85, False
        if base.startswith("switch") or base == "tag":
            return 256, 85, False
        if base == "app-icon":
            return 512, 85, False
        if base == "pointer":
            return 256, 85, False
        if base.startswith("icon-"):
            return 128, 85, False
        return 192, 85, False  # round buttons
    return None, 80, False


def crop_square(im, margin=0.04):
    box = im.getchannel("A").getbbox()
    if not box:
        return im
    im = im.crop(box)
    w, h = im.size
    side = int(max(w, h) * (1 + 2 * margin))
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - w) // 2, (side - h) // 2))
    return sq


# The painted clearings of the panorama are erased (the game draws its own under every plot, see .clear in
# index.html). Set ERASE_CLEARINGS to False for a panorama whose clearings are meant to stay. Keep in step with
# `clearings` in assets/manifest.json, which app.js reads to skip the drawn rings.
ERASE_CLEARINGS = True
# centres of the 28 painted rings (the PATH in app.js), in panorama pixels
RINGS = [[106, 699], [201, 656], [298, 638], [397, 643], [493, 668], [588, 704], [690, 729], [878, 702], [974, 662], [1069, 636], [1165, 633], [1261, 655], [1353, 693], [1447, 734],
         [1624, 702], [1715, 658], [1808, 631], [1904, 631], [1998, 654], [2093, 692], [2190, 727], [2401, 703], [2507, 665], [2603, 637], [2701, 631], [2799, 644], [2895, 675], [2985, 718]]


def _blur(a, sigma):
    k = np.exp(-0.5 * (np.arange(-int(3 * sigma), int(3 * sigma) + 1) / sigma) ** 2); k /= k.sum()
    for ax in (0, 1):
        a = np.apply_along_axis(lambda v: np.convolve(v, k, "same"), ax, a)
    return a


def erase_clearings(im):
    """Paints the sand over the dark-brown ring strokes near each RINGS centre."""
    a = np.array(im.convert("RGB")).astype(np.float32)
    H, W, _ = a.shape
    n = 0
    for cx, cy in RINGS:
        x0, x1, y0, y1 = max(0, cx - 75), min(W, cx + 75), max(0, cy - 55), min(H, cy + 55)
        win = a[y0:y1, x0:x1]
        r, g, b = win[..., 0], win[..., 1], win[..., 2]
        yy, xx = np.mgrid[y0:y1, x0:x1]
        near = ((xx - cx) / 62.0) ** 2 + ((yy - cy) / 46.0) ** 2 <= 1  # the ring itself is about 95 x 65
        ring = near & (r < 205) & (g < 135) & (b < 80) & (r - b > 40)
        if ring.sum() < 200:
            print("no ring found near", cx, cy); continue
        # grow the mask over the soft anti-aliased edge of the stroke, then fill with the blurred nearby sand
        m = ring.astype(np.float32)
        for _ in range(4):
            p = np.pad(m, 1); m = np.maximum.reduce([p[1:-1, 1:-1], p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:], p[:-2, :-2], p[2:, 2:], p[:-2, 2:], p[2:, :-2]])
        w = (1 - m) * near  # sand pixels only, inside the ellipse
        w2 = np.maximum(w, 0)
        sand = np.stack([_blur(win[..., c] * w2, 7) for c in range(3)], -1) / np.maximum(_blur(w2, 7), 1e-4)[..., None]
        rng = np.random.default_rng(cx)
        sand += rng.normal(0, 1.2, sand.shape)
        soft = _blur(m, 1.0).clip(0, 1)[..., None]
        win[:] = win * (1 - soft) + sand * soft
        n += 1
    print("erased %d painted clearings" % n)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def make_rays(size=1024, rays=14):
    """Soft golden sun rays, drawn here because art/fx/rays.png has the character lineup baked into it."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    x -= size / 2; y -= size / 2
    r = np.sqrt(x * x + y * y) / (size / 2)
    ang = np.arctan2(y, x)
    beam = np.clip(np.cos(ang * rays) * 1.4 - 0.1, 0, 1) ** 1.5
    alpha = beam * np.clip(1 - r, 0, 1) ** 1.4 + np.clip(1 - r * 1.8, 0, 1) ** 2 * 0.8
    alpha = np.clip(alpha, 0, 1)
    out = np.zeros((size, size, 4), np.uint8)
    out[..., 0] = 255; out[..., 1] = (215 + 30 * (1 - r)).clip(0, 255); out[..., 2] = (90 + 120 * np.clip(1 - r * 2, 0, 1)).clip(0, 255)
    out[..., 3] = (alpha * 235).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def placeholder(n, habitat):
    """A soft coloured shape with the number on it, for a creature or habitat whose picture is not drawn yet."""
    size = 320 if habitat else 256
    k = 4
    im = Image.new("RGBA", (size * k, size * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r, g, b = [int(255 * c) for c in colorsys.hsv_to_rgb((n * 0.137) % 1, 0.35, 1.0)]
    dark = (r * 2 // 3, g * 2 // 3, b * 2 // 3, 255)
    m = size * k
    if habitat:
        d.ellipse([m * .06, m * .3, m * .94, m * .86], fill=dark)
        d.ellipse([m * .06, m * .24, m * .94, m * .8], fill=(r, g, b, 255), outline=dark, width=k * 4)
    else:
        d.ellipse([m * .08, m * .08, m * .92, m * .92], fill=(r, g, b, 255), outline=dark, width=k * 5)
        d.ellipse([m * .22, m * .16, m * .5, m * .34], fill=(255, 255, 255, 110))
    font = ImageFont.load_default()
    try:
        font = ImageFont.truetype(os.path.join(ROOT, "fonts", "Fredoka.ttf"), int(m * .34))
        font.set_variation_by_name("Bold")
    except Exception:
        pass
    cy = m * (.52 if habitat else .5)
    d.text((m / 2, cy), str(n), font=font, fill=(255, 255, 255, 255), anchor="mm", stroke_width=k * 4, stroke_fill=dark)
    return im.resize((size, size), Image.LANCZOS)


def main():
    manifest = {}
    total = 0
    shutil.rmtree(OUT, ignore_errors=True)  # no stale files from an older numbering
    for dirpath, _, files in sorted(os.walk(ART)):
        for f in sorted(files):
            if not f.endswith(".png"):
                continue
            rel = os.path.relpath(os.path.join(dirpath, f), ART)
            if rel == "style-sheet.png":
                continue
            key = os.path.splitext(rel)[0]
            width, quality, crop = rule(rel)
            im = make_rays() if key == "fx/rays" else Image.open(os.path.join(ART, rel))
            im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
            if key == "map/panorama" and ERASE_CLEARINGS:
                im = erase_clearings(im)
            if crop:
                im = crop_square(im)
            if width and im.width > width:
                im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
            dest = os.path.join(OUT, key + ".webp")
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            im.save(dest, "WEBP", quality=quality, alpha_quality=90, method=6)
            size = os.path.getsize(dest)
            total += size
            manifest[key] = {"src": "assets/img/%s.webp" % key, "w": im.width, "h": im.height, "bytes": size}
    for folder, habitat, quality in (("creatures", False, 85), ("habitats", True, 82)):
        for n in range(1, LEVELS + 1):
            key = "%s/%02d" % (folder, n)
            if key in manifest:
                continue
            im = placeholder(n, habitat)
            dest = os.path.join(OUT, key + ".webp")
            im.save(dest, "WEBP", quality=quality, alpha_quality=90, method=6)
            size = os.path.getsize(dest)
            total += size
            manifest[key] = {"src": "assets/img/%s.webp" % key, "w": im.width, "h": im.height, "bytes": size, "placeholder": True}
            print("placeholder for", key)
    with open(os.path.join(ROOT, "assets", "manifest.json"), "w") as fh:
        # the game only fetches the sounds listed here, so a missing sound never causes an error
        adir = os.path.join(ROOT, "assets", "audio")
        audio = sorted(os.path.splitext(f)[0] for f in os.listdir(adir) if f.endswith(".ogg")) if os.path.isdir(adir) else []
        json.dump({"images": manifest, "audio": audio, "clearings": ERASE_CLEARINGS}, fh, indent=1, sort_keys=True)
        fh.write("\n")

    # app icons: plain 192 and 512, and a maskable one with a safe margin
    icon = Image.open(os.path.join(ART, "ui", "app-icon.png")).convert("RGB")
    icons = os.path.join(ROOT, "icons")
    os.makedirs(icons, exist_ok=True)
    for s in (192, 512):
        icon.resize((s, s), Image.LANCZOS).save(os.path.join(icons, "icon-%d.png" % s), optimize=True)
    bg = icon.getpixel((2, 2))
    canvas = Image.new("RGB", (512, 512), bg)
    inner = icon.resize((384, 384), Image.LANCZOS)
    canvas.paste(inner, (64, 64))
    canvas.save(os.path.join(icons, "icon-maskable-512.png"), optimize=True)
    print("%d pictures, %.1f MB" % (len(manifest), total / 1e6))


if __name__ == "__main__":
    sys.exit(main())
