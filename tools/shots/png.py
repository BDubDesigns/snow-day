import glob, os, sys
from PIL import Image
for f in glob.glob(f"/tmp/shots/{(sys.argv[1] if len(sys.argv) > 1 else '')}*.raw"):
    n, size, _ = os.path.basename(f).rsplit('.', 2)
    w, h = map(int, size.split('x'))
    Image.frombytes('RGBA', (w, h), open(f, 'rb').read()).convert('RGB').transpose(Image.FLIP_TOP_BOTTOM).save(f'/tmp/shots/{n}.png')
    os.remove(f)
