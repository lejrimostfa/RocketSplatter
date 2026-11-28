"""Turn Poly Haven ground textures (CC0) into what the game loads.

    python -I tools/bakeGround.py leafy_grass forrest_ground_03

For each one, in public/ground/:
  <name>_color.webp   2048, the photographed colour
  <name>_detail.webp  1024, normal in red and green, roughness in blue,
                      occlusion in alpha (one fetch for the three)
Needs Pillow and numpy.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(ROOT, 'public', 'ground')
os.makedirs(out, exist_ok=True)
meta = {}

for name in sys.argv[1:]:
    src = os.path.join(ROOT, 'assets', 'source', 'polyhaven', name)
    load = lambda kind, mode: Image.open(os.path.join(src, f'{name}_{kind}_2k.jpg')).convert(mode)
    color = load('diff', 'RGB')
    color.save(os.path.join(out, f'{name}_color.webp'), quality=86, method=6)
    nor = np.asarray(load('nor_gl', 'RGB').resize((1024, 1024), Image.LANCZOS))
    rough = np.asarray(load('rough', 'L').resize((1024, 1024), Image.LANCZOS))
    ao = np.asarray(load('ao', 'L').resize((1024, 1024), Image.LANCZOS))
    detail = np.dstack([nor[..., 0], nor[..., 1], rough, ao]).astype(np.uint8)
    # Lossless: a lossy alpha channel would also disturb the normal.
    Image.fromarray(detail, 'RGBA').save(os.path.join(out, f'{name}_detail.webp'), lossless=True, method=4)
    # Mean colour, linear: the game uses it to read the photo as a variation.
    srgb = np.asarray(color.resize((64, 64), Image.BOX)).reshape(-1, 3) / 255
    lin = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4).mean(0)
    meta[name] = {'color': f'{name}_color.webp', 'detail': f'{name}_detail.webp', 'mean': [round(float(v), 4) for v in lin],
                  'source': f'https://polyhaven.com/a/{name}', 'licence': 'CC0 1.0'}
    print(name, meta[name]['mean'], {f: round(os.path.getsize(os.path.join(out, f)) / 1e6, 2) for f in (f'{name}_color.webp', f'{name}_detail.webp')})

json.dump(meta, open(os.path.join(out, 'ground.json'), 'w'), indent=1)
