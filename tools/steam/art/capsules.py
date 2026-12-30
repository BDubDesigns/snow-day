#!/usr/bin/env python3
"""Every picture Valve asks for around the store page, from the game's own pictures and its name.

capsules.py <folder take.mjs filled> <font.ttf> <out folder>

Needs what name.py needs. Sizes are from Valve's pages (partner.steamgames.com/doc/store/assets), read Dec 30, 2026.
"""
import os
import sys

from PIL import Image, ImageEnhance, ImageFilter

from name import make

# What it's called, its size, the picture, where that's cut (left, top and width, of the picture's own width and
# height), then the name: which, its middle (across and down) and how wide, all of the piece's own size.
PIECES = [
    ('header-capsule', (920, 430), 'a1-art-a', (0.0, 0.19, 0.83), ('two', 0.27, 0.5, 0.5)),
    ('small-capsule', (462, 174), 'a1-art-a', (0.1, 0.42, 0.62), ('bare', 0.5, 0.5, 0.97)),
    ('main-capsule', (1232, 706), 'a1-art-a', (0.0, 0.0, 1.0), ('two', 0.29, 0.29, 0.5)),
    ('vertical-capsule', (748, 896), 'a2-tall-b', (0.0, 0.02, 1.0), ('two', 0.5, 0.21, 0.86)),
    ('library-capsule', (600, 900), 'a2-tall-b', (0.0, 0.0, 1.0), ('two', 0.5, 0.2, 0.9)),
    ('library-header', (920, 430), 'a1-art-a', (0.0, 0.19, 0.83), ('two', 0.27, 0.5, 0.5)),
    ('library-hero', (3840, 1240), 'a3-hero', (0.0, 0.0, 1.0), None),
    ('page-background', (1438, 810), 'a1-art-b', (0.0, 0.0, 1.0), None),
]


def main(shots, font, out):
    os.makedirs(out, exist_ok=True)
    two = ['It’s', 'Sticking!']
    sub = 'A Snow Shoveling Game'
    names = {
        'two': make(font, two, sub, 2560),
        'one': make(font, ['It’s Sticking!'], sub, 2560),
        # Down where the small line can't be read, it's left off.
        'bare': make(font, ['It’s Sticking!'], '', 2560),
    }
    for piece, (w, h), shot, (x, y, wide), name in PIECES:
        art = Image.open(f'{shots}/{shot}.png').convert('RGB')
        cw = min(art.width * wide, art.height * w / h)
        ch = cw * h / w
        left, top = art.width * x, min(art.height * y, art.height - ch)
        art = art.resize((w, h), Image.LANCZOS, (left, top, left + cw, top + ch))
        if piece == 'page-background':
            # It sits behind the words, so it's quiet.
            art = ImageEnhance.Brightness(art.filter(ImageFilter.GaussianBlur(3))).enhance(0.6)
        if name:
            which, nx, ny, nw = name
            n = names[which]
            n = n.resize((round(w * nw), round(n.height * w * nw / n.width)), Image.LANCZOS)
            art.paste(n, (round(w * nx - n.width / 2), round(h * ny - n.height / 2)), n)
        art.save(f'{out}/{piece}.png', optimize=True)
    n = names['two']
    n.resize((1280, round(n.height * 1280 / n.width)), Image.LANCZOS).save(f'{out}/library-logo.png', optimize=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
