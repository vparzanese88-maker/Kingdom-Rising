"""Make the itch.io cover image (630 x 500, itch.io's recommended size) from one of the game's own screenshots.

    python3 tools/itch-cover.py [screenshot.jpg] [out.png]

Crops the screenshot to the cover's shape around the point of interest, darkens the foot of the picture and sets
the title and a strapline over it in the game's gold. Needs Pillow (pip install pillow) and a serif font
(Liberation Serif, DejaVu Serif or FreeSerif; any TTF can be given with FONT=/path/to/font.ttf).
"""
import os
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'docs', 'screenshots', 'lightning.jpg')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', 'release', 'itch', 'cover-630x500.png')
W, H = 630, 500
FOCUS_X = 0.40  # where across the screenshot the crop is centred (lightning.jpg: between Zeus and the fires)
GOLD, GOLD_DIM = (232, 213, 160), (217, 201, 163)


def font(size, bold=False):
    cands = [os.environ.get('FONT', '')]
    for d in ('/usr/share/fonts/truetype/liberation/', '/usr/share/fonts/truetype/dejavu/', '/usr/share/fonts/truetype/freefont/',
              '/Library/Fonts/', 'C:/Windows/Fonts/'):
        cands += [d + n for n in (['LiberationSerif-Bold.ttf', 'DejaVuSerif-Bold.ttf', 'FreeSerifBold.ttf', 'georgiab.ttf', 'Georgia Bold.ttf'] if bold
                                  else ['LiberationSerif-Regular.ttf', 'DejaVuSerif.ttf', 'FreeSerif.ttf', 'georgia.ttf', 'Georgia.ttf'])]
    for c in cands:
        if c and os.path.exists(c):
            return ImageFont.truetype(c, size)
    raise SystemExit('no serif font found: set FONT=/path/to/a/serif.ttf')


def spaced(draw, text, f, spacing):
    """Width of text drawn letter by letter with extra spacing."""
    return sum(draw.textlength(ch, font=f) for ch in text) + spacing * (len(text) - 1)


def draw_spaced(draw, x, y, text, f, spacing, fill):
    for ch in text:
        draw.text((x, y), ch, font=f, fill=fill)
        x += draw.textlength(ch, font=f) + spacing


img = Image.open(SRC).convert('RGB')
sw, sh = img.size
cw = round(sh * W / H)  # the crop at the cover's aspect, full height
x0 = min(max(0, round(sw * FOCUS_X - cw / 2)), sw - cw)
cover = img.crop((x0, 0, x0 + cw, sh)).resize((W, H), Image.LANCZOS)

# a dark band rising from the foot of the picture, for the title
shade = Image.new('L', (W, H), 0)
sd = ImageDraw.Draw(shade)
for y in range(H):
    t = max(0.0, (y - H * 0.52) / (H * 0.48))
    sd.line([(0, y), (W, y)], fill=int(235 * min(1.0, t) ** 1.3))
cover = Image.composite(Image.new('RGB', (W, H), (7, 8, 12)), cover, shade)

d = ImageDraw.Draw(cover)
title, sub = 'EYES OF OLYMPUS', 'A god game of ancient Greece'
ft, fs = font(46, bold=True), font(20)
tw = spaced(d, title, ft, 6)
tx, ty = (W - tw) / 2, H - 118
# a soft dark halo behind the letters, so they read over any part of the picture
halo = Image.new('L', (W, H), 0)
draw_spaced(ImageDraw.Draw(halo), tx, ty, title, ft, 6, 255)
halo = halo.filter(ImageFilter.GaussianBlur(7))
cover = Image.composite(Image.new('RGB', (W, H), (0, 0, 0)), cover, halo.point(lambda v: int(v * 0.65)))
d = ImageDraw.Draw(cover)
draw_spaced(d, tx, ty, title, ft, 6, GOLD)
# a thin rule and the strapline
d.line([(W / 2 - 120, H - 58), (W / 2 + 120, H - 58)], fill=(GOLD[0], GOLD[1], GOLD[2]), width=1)
sw2 = d.textlength(sub, font=fs)
d.text(((W - sw2) / 2, H - 48), sub, font=fs, fill=GOLD_DIM)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
cover.save(OUT, optimize=True)
print(f'cover: {OUT} ({W} x {H})')
