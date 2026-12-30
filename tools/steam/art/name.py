#!/usr/bin/env python3
"""The game's name for the store: navy letters on packed snow, with snow sticking to the tops of them.

name.py <font.ttf> <out.png> <one|two> <px wide> [sub]        the name, on one line or two
name.py <font.ttf> <out.png> strip <px tall> <words>          a few words for the trailer

Needs Pillow, numpy and scipy.
The font is Fredoka SemiBold, the one the game is written in (SIL Open Font License).
"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

INK = np.array([0x17, 0x33, 0x5C]) / 255
RNG = np.random.default_rng(7)
SUN = np.array([-0.52, -0.62, 0.59])
SUN /= np.linalg.norm(SUN)
WARM = np.array([1.0, 0.965, 0.9])
SKY = np.array([0.66, 0.76, 0.96])


def noise(shape, px, octaves=3):
    """Soft lumps about `px` across, from -1 to 1."""
    out = np.zeros(shape)
    for o in range(octaves):
        s = max(1.0, px / 2**o)
        small = RNG.normal(size=(int(shape[0] / s) + 4, int(shape[1] / s) + 4))
        big = nd.zoom(small, s, order=3)[: shape[0], : shape[1]]
        out += big / 2**o
    return out / np.abs(out).max()


def dome(d, r):
    """How high something rounded stands, this far in from its edge."""
    t = np.clip(d / r, 0, 1)
    return np.sqrt(1 - (1 - t) ** 2)


def lit(h, base, shine=0.0, wrap=0.35):
    gy, gx = np.gradient(h)
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    sun = np.clip((n @ SUN + wrap) / (1 + wrap), 0, 1)[..., None]
    up = (n[..., 2] * 0.5 + 0.5)[..., None]
    colour = base * (SKY * 0.5 * up + WARM * 0.86 * sun)
    if shine:
        half = SUN + np.array([0, 0, 1])
        half /= np.linalg.norm(half)
        colour += shine * np.clip(n @ half, 0, 1)[..., None] ** 40
    return colour


def over(under, alpha, colour, a):
    a = a[..., None]
    return colour * a + under * (1 - a), a[..., 0] + alpha * (1 - a[..., 0])


def strip(font, text, px):
    """A few words on a strip of packed snow, the way the game writes on its screen. `px` is how tall the letters are."""
    k = px / 44
    f = ImageFont.truetype(font, int(px * 1.25))
    b = f.getbbox(text)
    pad = int(40 * k)
    im = Image.new('L', (b[2] - b[0] + pad * 2, b[3] - b[1] + pad * 2))
    ImageDraw.Draw(im).text((pad - b[0], pad - b[1]), text, font=f, fill=255)
    ink = np.asarray(im) / 255.0
    ys, xs = np.mgrid[: ink.shape[0], : ink.shape[1]]
    # A long low drift: the same distance from the words all the way along.
    x0, x1, y0, y1 = pad, ink.shape[1] - pad, pad * 1.2, ink.shape[0] - pad * 1.2
    away = np.hypot(np.clip(x0 - xs, 0, None) + np.clip(xs - x1, 0, None), np.clip(y0 - ys, 0, None) + np.clip(ys - y1, 0, None))
    slab = (26 + 3 * noise(ink.shape, 50 * k, 2) + 1.2 * noise(ink.shape, 12 * k, 2)) * k - away > 0
    high = 11 * k * dome(nd.distance_transform_edt(slab), 13 * k) + 1.2 * k * noise(ink.shape, 40 * k, 3) + 0.3 * k * noise(ink.shape, 5 * k, 2)
    snow = lit(nd.gaussian_filter(high, 0.7 * k), np.array([0.985, 0.99, 1.0]))
    a_slab = np.clip(nd.gaussian_filter(slab.astype(float), 0.7) * 1.6 - 0.3, 0, 1)
    pic, alpha = np.zeros((*ink.shape, 3)), np.zeros(ink.shape)
    shade = nd.shift(nd.gaussian_filter(slab.astype(float), 5 * k), (4 * k, 3 * k), order=1)
    pic, alpha = over(pic, alpha, np.ones_like(pic) * INK * 0.55, np.clip(shade, 0, 1) * 0.4)
    pic, alpha = over(pic, alpha, np.clip(snow, 0, 1), a_slab)
    pic, alpha = over(pic, alpha, np.ones_like(pic) * INK, ink)
    out = np.dstack([np.where(alpha[..., None] > 0, pic / np.maximum(alpha, 1e-6)[..., None], 0), alpha])
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA')


def make(font, lines, sub, wide):
    k = wide / 1280  # Everything below is in px at 1280 wide.
    size = (150 if len(lines) == 1 else 252) * k * 1.0
    pad = int(64 * k)
    big = ImageFont.truetype(font, int(size))
    small = ImageFont.truetype(font, int(size * (0.3 if len(lines) == 1 else 0.27)))
    texts = [(t, big) for t in lines] + ([(sub, small)] if sub else [])
    boxes = [f.getbbox(t) for t, f in texts]
    w = max(b[2] - b[0] for b in boxes) + pad * 2
    gap = [size * 0.8] * len(lines) + ([size * (0.42 if len(lines) == 1 else 0.38)] if sub else [])
    h = int(sum(gap) + pad * 2 + size * 0.22)
    im = Image.new('L', (int(w), h))
    minor = Image.new('L', im.size)
    d, d2 = ImageDraw.Draw(im), ImageDraw.Draw(minor)
    y = pad - size * 0.14
    for i, ((t, f), b) in enumerate(zip(texts, boxes)):
        x = (w - (b[2] - b[0])) / 2 - b[0]
        if i < len(lines):
            if len(lines) == 2:
                x += (-0.42 if i == 0 else 0.0) * size
            d.text((x, y), t, font=f, fill=255)
            y += gap[i]
        else:
            y += size * 0.2
            # The tail of the g comes down on the right, so it sits to the left of that.
            x = pad + size * 0.05 - b[0] if len(lines) == 2 else x
            d2.text((x, y), t, font=f, fill=255)
    main, other = np.asarray(im) / 255.0, np.asarray(minor) / 255.0
    ink = np.maximum(main, other)

    # The slab of packed snow under it: whatever's near a letter, with lumpy edges.
    away = nd.distance_transform_edt(ink < 0.5)
    away = nd.gaussian_filter(away, 7 * k)
    edge = (33 + 7 * noise(ink.shape, 60 * k, 2) + 2.5 * noise(ink.shape, 14 * k, 2)) * k - away
    slab = nd.binary_fill_holes(edge > 0)
    inside = nd.distance_transform_edt(slab)
    grain = noise(ink.shape, 5 * k, 2)
    high = 21 * k * dome(inside, 26 * k) + 2.2 * k * noise(ink.shape, 46 * k, 3) + 0.42 * k * grain
    snow = lit(nd.gaussian_filter(high, 0.7 * k), np.array([0.985, 0.99, 1.0]))
    a_slab = np.clip(nd.gaussian_filter(slab.astype(float), 0.7 * k) * 1.6 - 0.3, 0, 1)

    pic, alpha = np.zeros((*ink.shape, 3)), np.zeros(ink.shape)
    # What it throws on whatever it's laid over.
    shade = nd.shift(nd.gaussian_filter(slab.astype(float), 7 * k), (7 * k, 5 * k), order=1)
    pic, alpha = over(pic, alpha, np.ones_like(pic) * INK * 0.55, np.clip(shade, 0, 1) * 0.42)
    pic, alpha = over(pic, alpha, np.clip(snow, 0, 1), a_slab)

    # The letters stand up out of it a little, and shade it.
    solid = ink > 0.5
    fall = nd.shift(nd.gaussian_filter(ink, 3.2 * k), (5 * k, 4 * k), order=1)
    pic, alpha = over(pic, alpha, np.ones_like(pic) * np.array([0.36, 0.48, 0.74]), np.clip(fall, 0, 1) * 0.62 * a_slab)
    d_in = nd.distance_transform_edt(solid)
    face = 9 * k * dome(d_in, 9 * k)
    letters = lit(nd.gaussian_filter(face, 0.9 * k), INK * 1.25, shine=0.16, wrap=0.6)
    # A touch lighter up top, so it isn't one flat blue.
    letters *= np.linspace(1.12, 0.94, ink.shape[0])[:, None, None]
    pic, alpha = over(pic, alpha, np.clip(letters, 0, 1), ink)

    # Snow on top of everything it can lie on: the upward edges of the big letters.
    solid = main > 0.5
    rows = np.arange(solid.shape[0])[:, None]
    top = solid & ~np.roll(solid, 1, axis=0)
    # How far below its nearest upper edge each bit of letter is, up its own column.
    last = np.maximum.accumulate(np.where(top, rows, -10**6), axis=0)
    below = np.where(solid, rows - last, 10**6)
    level = nd.uniform_filter1d(noise((1, solid.shape[1]), 30 * k, 3)[0], int(5 * k) or 1)
    deep = (size / 252 / k if len(lines) == 2 else size / 252 / k) * k * (25 + 9 * level + 5 * noise(ink.shape, 26 * k, 2))
    cap = below < deep
    # Only where it's wide enough to hold any, and it leans out over the edge a bit.
    cap = nd.binary_opening(cap, iterations=max(1, int(3 * k)))
    grown = nd.distance_transform_edt(~cap) < 5.5 * k
    side = nd.shift(cap.astype(float), (-5 * k, 0), order=0) > 0.5
    cap = nd.gaussian_filter((cap | side | (grown & ~solid & (nd.shift(cap.astype(float), (-7 * k, 0), order=0) > 0.5))).astype(float), 3 * k) > 0.5
    c_in = nd.distance_transform_edt(cap)
    puff = 15 * k * dome(c_in, 15 * k) + 1.1 * k * noise(ink.shape, 18 * k, 2) + 0.35 * k * grain
    capped = lit(nd.gaussian_filter(puff, 0.8 * k), np.array([1.0, 1.0, 1.0]), wrap=0.45)
    a_cap = np.clip(nd.gaussian_filter(cap.astype(float), 0.7 * k) * 1.6 - 0.3, 0, 1)
    under = nd.shift(nd.gaussian_filter(cap.astype(float), 2.5 * k), (4.5 * k, 2.5 * k), order=1)
    pic, alpha = over(pic, alpha, np.ones_like(pic) * INK * 0.4, np.clip(under, 0, 1) * 0.5 * np.maximum(ink, a_slab * 0.4))
    pic, alpha = over(pic, alpha, np.clip(capped, 0, 1), a_cap)

    out = np.dstack([np.where(alpha[..., None] > 0, pic / np.maximum(alpha, 1e-6)[..., None], 0), alpha])
    im = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA')
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox())


if __name__ == '__main__':
    font, out, how, wide, *sub = sys.argv[1:]
    if how == 'strip':
        made = strip(font, sub[0], int(wide) * 2)
        made.resize((made.width // 2, made.height // 2), Image.LANCZOS).save(out)
        sys.exit()
    lines = ["It’s Sticking!"] if how == 'one' else ['It’s', 'Sticking!']
    made = make(font, lines, 'A Snow Shoveling Game' if sub else '', int(wide) * 2)
    made = made.resize((int(wide), round(made.height * int(wide) / made.width)), Image.LANCZOS)
    made.save(out)
