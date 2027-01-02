# Puts the squares from map.ts together, and saves the picture the map shows.
import json

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

N, PX, SIZE = 5, 420, 1024
FULL = N * PX
whole = Image.new('RGB', (FULL, FULL))
for j in range(N):
    for i in range(N):
        raw = open(f'/tmp/shots/map-{i}-{j}.{PX}x{PX}.raw', 'rb').read()
        tile = Image.frombytes('RGBA', (PX, PX), raw).convert('RGB')
        whole.paste(tile.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (i * PX, j * PX))

# The board fences are too thin to come out evenly from this high up, so they're drawn in, and throw no shadow.
fences = [[v * FULL for v in f] for f in json.load(open('/tmp/shots/map-fences.json'))]
thin = Image.new('L', whole.size)
for f in fences:
    ImageDraw.Draw(thin).line(f, 255, 7)

# Whatever stands up from the snow throws a long shadow to the north, as it does at this time of year.
stands = whole.convert('L').point(lambda v: 255 if v < 150 else 0)
stands = ImageChops.subtract(stands, thin).filter(ImageFilter.MaxFilter(3))
shade = Image.new('L', whole.size)
for n in range(1, 9):
    shade = ImageChops.lighter(shade, ImageChops.offset(stands, n, -n * 2))
shade = ImageChops.subtract(shade, stands).filter(ImageFilter.GaussianBlur(1.6)).point(lambda v: v * 0.42)
whole.paste((88, 116, 168), (0, 0), shade)

boards = Image.new('L', whole.size)
for f in fences:
    ImageDraw.Draw(boards).line(f, 185, 3)
whole.paste((120, 112, 112), (0, 0), boards)

roads = Image.new('L', whole.size)
draw = ImageDraw.Draw(roads)
for road in json.load(open('/tmp/shots/map-roads.json')):
    x0, y0, x1, y1 = (v * FULL for v in road)
    draw.rounded_rectangle((x0 - 2, y0 - 2, x1 + 2, y1 + 2), 12, 150)
whole.paste((104, 121, 152), (0, 0), roads)

small = whole.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
small = ImageEnhance.Contrast(small).enhance(1.12)
small.save('/tmp/shots/map.png')
small.save('src/view/map/town.webp', quality=80, method=6)
