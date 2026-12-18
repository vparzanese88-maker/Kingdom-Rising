#!/usr/bin/env python3
"""Stylized key art for the itch.io page, painted from a real in-game screenshot.

    python3 tools/itch-keyart.py [--src docs/screenshots/city.jpg] [--font <Cinzel-Bold.ttf>] [--out release/itch]

Writes   screenshots/01-key-art.jpg   (1920x1080, the store page's first picture: a painting of the game with its title)
         cover-stylized-630x500.png   (the same painting as the itch.io cover; cover-630x500.png is the plain one)

The picture is the game's own render (no invented content): upscaled, then painted with a Kuwahara filter (flat
oil-paint strokes that keep edges), inked along its edges, colour-graded warm, laid on a canvas grain, with a
gold Greek-key (meander) border and the title. Needs Pillow and numpy. The title face: Cinzel Bold (SIL Open Font
License 1.1, from fonts.google.com) if --font points to it, else Liberation Serif Bold / DejaVu Serif Bold.
"""
import argparse
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOLD = (232, 213, 160)
GOLD_DEEP = (176, 138, 62)
INK = (38, 24, 14)


def box_mean(a, k):
    """Mean over a k×k window whose top-left corner is each pixel (edge-padded), for an HxW or HxWxC array."""
    pad = [(0, k - 1), (0, k - 1)] + [(0, 0)] * (a.ndim - 2)
    p = np.pad(a, pad, mode='edge')
    s = np.cumsum(np.cumsum(p, axis=0), axis=1)
    s = np.pad(s, [(1, 0), (1, 0)] + [(0, 0)] * (a.ndim - 2))
    h, w = a.shape[:2]
    return (s[k:k + h, k:k + w] - s[:h, k:k + w] - s[k:k + h, :w] + s[:h, :w]) / (k * k)


def kuwahara(img, r):
    """Classic Kuwahara: each pixel takes the mean colour of the least-varied of its four (r+1)² quadrants."""
    k = r + 1
    lum = img @ np.array([0.299, 0.587, 0.114])
    m = box_mean(img, k)
    ml = box_mean(lum, k)
    v = box_mean(lum * lum, k) - ml * ml
    h, w = lum.shape
    best = np.full((h, w), np.inf)
    out = np.zeros_like(img)
    for dy in (-r, 0):
        for dx in (-r, 0):
            # quadrant whose top-left is (y+dy, x+dx)
            ys = np.clip(np.arange(h) + dy, 0, h - 1)
            xs = np.clip(np.arange(w) + dx, 0, w - 1)
            vq = v[ys][:, xs]
            mq = m[ys][:, xs]
            sel = vq < best
            best = np.where(sel, vq, best)
            out[sel] = mq[sel]
    return out


def sobel(l):
    p = np.pad(l, 1, mode='edge')
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return np.hypot(gx, gy)


def canvas_grain(w, h, seed=7):
    """A woven-canvas grain plus soft brush streaks, centred on 1.0 (multiply it in)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    weave = 0.5 * np.sin(xx * 1.9) * np.sin(yy * 1.9)
    fine = rng.normal(0, 1, (h, w))
    streak_src = Image.fromarray(((rng.random((h // 6, w // 6)) * 255)).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    streaks = np.asarray(streak_src.filter(ImageFilter.GaussianBlur(3)), dtype=np.float64) / 255 - 0.5
    return 1 + 0.018 * weave + 0.022 * fine + 0.05 * streaks


def paint(src, size, focus=None):
    """The painted picture at `size` (w, h), cropped from `src` around `focus` (fx, fy in 0..1)."""
    W, H = size
    im = Image.open(src).convert('RGB')
    sw, sh = im.size
    scale = max(W / sw, H / sh)
    im = im.resize((round(sw * scale), round(sh * scale)), Image.LANCZOS)
    fx, fy = focus or (0.5, 0.5)
    x0 = int(min(max(fx * im.width - W / 2, 0), im.width - W))
    y0 = int(min(max(fy * im.height - H / 2, 0), im.height - H))
    im = im.crop((x0, y0, x0 + W, y0 + H))
    a = np.asarray(im, dtype=np.float64) / 255
    r = max(2, round(W / 640))                       # stroke size follows the picture size
    p = kuwahara(a, r)
    p = kuwahara(p, max(1, r - 1))
    p = 0.82 * p + 0.18 * a                          # keep a breath of the render's detail under the paint
    # ink: dark warm lines where the painted shapes meet
    lum = p @ np.array([0.299, 0.587, 0.114])
    e = sobel(np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float64) / 255)
    e = np.clip((e - 0.12) / 0.5, 0, 1) ** 1.2
    ink = np.array(INK) / 255
    p = p * (1 - 0.45 * e[..., None]) + ink * (0.45 * e[..., None])
    # grade: a little more colour, warm light, deep teal-brown shadows, a soft painterly bloom
    lum = p @ np.array([0.299, 0.587, 0.114])
    p = lum[..., None] + (p - lum[..., None]) * 1.18
    warm = np.array([1.06, 1.0, 0.88])
    cool = np.array([0.90, 0.97, 1.04])
    t = np.clip(lum, 0, 1)[..., None]
    p = p * (cool * (1 - t) + warm * t)
    bloom = np.asarray(Image.fromarray((np.clip(p, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(W / 120)), dtype=np.float64) / 255
    p = 1 - (1 - p) * (1 - 0.18 * bloom)            # screen
    p = p * canvas_grain(W, H)[..., None]
    return np.clip(p, 0, 1)


def vignette(p, strength=0.55, top=0.0):
    H, W = p.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    d = np.hypot((xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2))
    v = 1 - strength * np.clip((d - 0.55) / 0.75, 0, 1) ** 1.6
    if top:
        v = v * (1 - top * np.clip(1 - yy / (H * 0.42), 0, 1) ** 1.8)
    return p * v[..., None]


def god_glow(p, cx, cy, radius, amount=0.35):
    H, W = p.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    g = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * radius ** 2)))[..., None]
    light = np.array([1.0, 0.92, 0.70])
    return 1 - (1 - p) * (1 - amount * g * light)


def meander_band(draw, x0, x1, y, h, color, width):
    """A Greek-key (meander) band between x0 and x1, h tall, its top at y."""
    u = h / 4
    x = x0
    draw.line([(x0, y), (x1, y)], fill=color, width=width)
    draw.line([(x0, y + h), (x1, y + h)], fill=color, width=width)
    while x + 5 * u <= x1:
        pts = [(x, y + h), (x, y + u), (x + 3 * u, y + u), (x + 3 * u, y + 3 * u), (x + 2 * u, y + 3 * u),
               (x + 2 * u, y + 2 * u)]
        draw.line(pts, fill=color, width=width, joint='curve')
        draw.line([(x + 4 * u, y + h), (x + 4 * u, y)], fill=color, width=width)
        x += 5 * u


def eye_mark(draw, cx, cy, s, color, width):
    """The game's mark (src/ui/menus/title.js EYE_MARK): an open eye beneath a rising sun-crown; s = its width."""
    k = s / 120
    P = lambda x, y: (cx + (x - 60) * k, cy + (y - 34) * k)
    for a, b in [((60, 4), (60, 13)), ((42, 8), (45, 16)), ((78, 8), (75, 16)), ((26, 16), (32, 23)), ((94, 16), (88, 23))]:
        draw.line([P(*a), P(*b)], fill=color, width=width)
    upper = [P(8 + i * 104 / 40, 40 - 24 * np.sin(np.pi * i / 40) ** 0.9) for i in range(41)]
    lower = [P(8 + i * 104 / 40, 40 + 20 * np.sin(np.pi * i / 40) ** 0.9) for i in range(41)]
    draw.line(upper, fill=color, width=width, joint='curve')
    draw.line(lower, fill=color, width=width, joint='curve')
    r = 12.5 * k
    c = P(60, 38)
    draw.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], outline=color, width=width)
    r2 = 5 * k
    draw.ellipse([c[0] - r2, c[1] - r2, c[0] + r2, c[1] + r2], fill=color)


def spaced(draw, xy, text, font, fill, spacing, anchor_center=True):
    """Draw text with letter spacing; xy is its centre-left baseline box centre when anchor_center."""
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x = xy[0] - total / 2 if anchor_center else xy[0]
    for ch, w in zip(text, widths):
        draw.text((x, xy[1]), ch, font=font, fill=fill, anchor='ls')
        x += w + spacing
    return total


def title_layer(size, cx, base_y, scale, font_path, strap):
    """The title block as an RGBA layer: a soft dark cartouche, halo, gold letters, rule, strapline, mark above."""
    W, H = size
    yy, xx = np.mgrid[0:H, 0:W]
    cy = base_y - 10 * scale
    d2 = ((xx - cx) / (560 * scale)) ** 2 + ((yy - cy) / (230 * scale)) ** 2
    shade = Image.fromarray((np.clip(1 - d2, 0, 1) ** 0.7 * 175).astype(np.uint8))
    big = ImageFont.truetype(font_path, round(96 * scale))
    small_of = ImageFont.truetype(font_path, round(44 * scale))
    strap_f = ImageFont.truetype(font_path, round(26 * scale))
    words = [('EYES', big), (' of ', small_of), ('OLYMPUS', big)]
    sp = 10 * scale
    tmp = ImageDraw.Draw(Image.new('L', (1, 1)))
    lens = [sum(tmp.textlength(c, font=f) for c in t) + sp * (len(t) - 1) for t, f in words]
    total = sum(lens)
    # letters as a mask, filled with a vertical gold gradient
    mask = Image.new('L', size, 0)
    md = ImageDraw.Draw(mask)
    x = cx - total / 2
    for (t, f), L in zip(words, lens):
        if t.strip() == 'of':
            md.text((x + L / 2, base_y), 'of', font=f, fill=255, anchor='ms')
        else:
            spaced(md, (x, base_y), t, f, 255, sp, anchor_center=False)
        x += L
    cap = big.getbbox('E')
    top, bottom = base_y - (cap[3] - cap[1]), base_y
    grad = np.zeros((H, W, 3))
    yy = np.arange(H)[:, None]
    t = np.clip((yy - top) / max(1, bottom - top), 0, 1)
    hi, lo = np.array([255, 241, 196]), np.array(GOLD_DEEP)
    grad[:] = (hi * (1 - t) + lo * t)[:, None, :]          # (H, 1, 3) down the rows
    gold = Image.fromarray(grad.astype(np.uint8))
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    layer.paste((12, 8, 4, 255), (0, 0), shade)
    # dark halo behind the letters, then a thin dark edge, then the gold
    halo = mask.filter(ImageFilter.GaussianBlur(18 * scale)).point(lambda v: min(255, int(v * 1.6)))
    layer.paste((10, 6, 2, 200), (0, 0), halo)
    edge = mask.filter(ImageFilter.MaxFilter(3))
    layer.paste((40, 24, 8, 255), (0, 0), edge)
    layer.paste(gold, (0, 0), mask)
    d = ImageDraw.Draw(layer)
    # rule with a diamond, then the strapline
    ry = base_y + 34 * scale
    half = total * 0.36
    d.line([(cx - half, ry), (cx - 14 * scale, ry)], fill=GOLD + (230,), width=max(1, round(2 * scale)))
    d.line([(cx + 14 * scale, ry), (cx + half, ry)], fill=GOLD + (230,), width=max(1, round(2 * scale)))
    dm = 7 * scale
    d.polygon([(cx, ry - dm), (cx + dm, ry), (cx, ry + dm), (cx - dm, ry)], outline=GOLD + (255,), width=max(1, round(2 * scale)))
    smask = Image.new('L', size, 0)
    spaced(ImageDraw.Draw(smask), (cx, ry + 46 * scale), strap.upper(), strap_f, 255, 7 * scale)
    shalo = smask.filter(ImageFilter.GaussianBlur(8 * scale))
    layer.paste((10, 6, 2, 170), (0, 0), shalo)
    layer.paste((240, 228, 200, 255), (0, 0), smask)
    # the mark above the title
    mk = Image.new('L', size, 0)
    eye_mark(ImageDraw.Draw(mk), cx, top - 72 * scale, 150 * scale, 255, max(2, round(3 * scale)))
    layer.paste((10, 6, 2, 150), (0, 0), mk.filter(ImageFilter.GaussianBlur(6 * scale)))
    layer.paste(GOLD + (255,), (0, 0), mk)
    return layer


def frame(img, scale):
    """Gold meander bands top and bottom, and a thin inner gold line round the picture."""
    W, H = img.size
    d = ImageDraw.Draw(img, 'RGBA')
    m = round(26 * scale)
    band = round(28 * scale)
    lw = max(2, round(3 * scale))
    for y in (m, H - m - band):
        d.rectangle([0, y - 8 * scale, W, y + band + 8 * scale], fill=(14, 9, 4, 150))
        meander_band(d, m, W - m, y, band, GOLD + (235,), lw)
    d.rectangle([m * 0.45, m * 0.45, W - m * 0.45, H - m * 0.45], outline=GOLD + (170,), width=max(1, round(1.5 * scale)))
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=os.path.join(ROOT, 'docs', 'screenshots', 'city.jpg'))
    ap.add_argument('--font', default=None)
    ap.add_argument('--out', default=os.path.join(ROOT, 'release', 'itch'))
    ap.add_argument('--strap', default='A god game of ancient Greece')
    a = ap.parse_args()
    font = a.font
    if not font or not os.path.exists(font):
        for f in ['/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf']:
            if os.path.exists(f):
                font = f
                break
    os.makedirs(a.out, exist_ok=True)

    # key art 1920x1080: the whole view; the god's halo glows; the title sits over the forest and walls at the top
    W, H = 1920, 1080
    p = paint(a.src, (W, H), focus=(0.5, 0.5))
    p = god_glow(p, 0.15 * W, 0.15 * H, 0.05 * W, 0.12)
    p = vignette(p, 0.6, top=0.5)
    img = Image.fromarray((p * 255).astype(np.uint8))
    img = frame(img, 1.0)
    img = Image.alpha_composite(img.convert('RGBA'), title_layer((W, H), 0.6 * W, 0.235 * H, 1.0, font, a.strap)).convert('RGB')
    os.makedirs(os.path.join(a.out, 'screenshots'), exist_ok=True)
    f1 = os.path.join(a.out, 'screenshots', '01-key-art.jpg')
    img.save(f1, quality=92, optimize=True, progressive=True)

    # cover 630x500, painted at 2x and reduced: the god and the city above, the title across the foot
    CW, CH = 1260, 1000
    p = paint(a.src, (CW, CH), focus=(0.30, 0.5))
    p = vignette(p, 0.6, top=0.15)
    img = Image.fromarray((p * 255).astype(np.uint8))
    img = frame(img, 1.15)
    img = Image.alpha_composite(img.convert('RGBA'), title_layer((CW, CH), CW / 2, 0.80 * CH, 1.0, font, a.strap)).convert('RGB')
    img = img.resize((630, 500), Image.LANCZOS)
    f2 = os.path.join(a.out, 'cover-stylized-630x500.png')
    img.save(f2, optimize=True)
    print('wrote', f1, 'and', f2, 'title font:', os.path.basename(font))


if __name__ == '__main__':
    main()
