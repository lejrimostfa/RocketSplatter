"""Bake a Poly Haven HDRI into what the game loads: public/sky/<name>*.

    python -I tools/bakeSky.py meadow_2 4k

Needs numpy, opencv and Pillow. Writes:
  <name>_sky.jpg   4096x2048, the picture behind the scene
  <name>_env.jpg   512x256, the light it gives (the sun itself removed:
                   the game's own sun light does that part, with shadows)
  <name>.json      where the sun is, and the scale that was applied

Both pictures hold radiance in a plain JPG: v = c / ( c + 1 ), stored with
the sRGB curve. The game decodes c = v / ( 1 - v ) (src/render/photoSky.js).
The radiance is scaled so the mean of the sky dome matches the analytic sky
of src/render/sky.js, so exposure and light levels do not jump.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

os.environ.setdefault('OPENCV_IO_ENABLE_OPENEXR', '0')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKY_MEAN = 0.5      # mean luminance of the analytic sky dome, solid angle weighted
SUN_CAP = 24.0      # brightest value kept in the picture (the sun disc clips)
ENV_CAP = 5.0       # brightest value kept in the light: no sun, no fireflies

name, res = sys.argv[1], sys.argv[2]
src = os.path.join(ROOT, 'assets', 'source', 'polyhaven', name, f'{name}_{res}.hdr')
hdr = cv2.cvtColor(cv2.imread(src, cv2.IMREAD_UNCHANGED), cv2.COLOR_BGR2RGB).astype(np.float32)
H, W = hdr.shape[:2]
lum = hdr @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)

# Directions of the pixels, in the frame of three.js equirectUV:
# u = atan2( z, x ) / 2pi + 0.5, v = asin( y ) / pi + 0.5, v up.
u = (np.arange(W) + 0.5) / W
v = 1 - (np.arange(H) + 0.5) / H
phi, el = np.meshgrid((u - 0.5) * 2 * np.pi, (v - 0.5) * np.pi)
d = np.stack([np.cos(el) * np.cos(phi), np.sin(el), np.cos(el) * np.sin(phi)], -1)

# The sun: centre of the brightest pixels.
top = lum > lum.max() * 0.5
sun = (d[top] * lum[top][:, None]).sum(0)
sun /= np.linalg.norm(sun)
sun_el, sun_phi = float(np.arcsin(sun[1])), float(np.arctan2(sun[2], sun[0]))

# Mean of the sky dome away from the sun, weighted by solid angle.
away = (d @ sun) < np.cos(np.radians(8))
dome = (el > 0) & away
wgt = np.cos(el)
mean = float((lum * wgt)[dome].sum() / wgt[dome].sum())
scale = SKY_MEAN / mean


def encode(c):
    vv = c / (c + 1)
    s = np.where(vv <= 0.0031308, vv * 12.92, 1.055 * np.power(np.maximum(vv, 1e-8), 1 / 2.4) - 0.055)
    return Image.fromarray(np.clip(s * 255 + 0.5, 0, 255).astype(np.uint8))


out = os.path.join(ROOT, 'public', 'sky')
os.makedirs(out, exist_ok=True)
sky = np.minimum(hdr * scale, SUN_CAP)
big = cv2.resize(sky, (4096, 2048), interpolation=cv2.INTER_CUBIC if W < 4096 else cv2.INTER_AREA)
encode(np.maximum(big, 0)).save(os.path.join(out, f'{name}_sky.jpg'), quality=93, subsampling=0)

# The light: the sun disc is filled with the sky around it, then all is capped.
env = hdr * scale
ring = ((d @ sun) < np.cos(np.radians(4))) & ((d @ sun) > np.cos(np.radians(9)))
env[~away] = np.minimum(env[~away], env[ring].mean(0) * 1.5)
env = np.minimum(env, ENV_CAP)
small = cv2.resize(env, (512, 256), interpolation=cv2.INTER_AREA)
encode(np.maximum(small, 0)).save(os.path.join(out, f'{name}_env.jpg'), quality=95, subsampling=0)

meta = {
    'name': name, 'source': f'https://polyhaven.com/a/{name}', 'licence': 'CC0 1.0',
    'sky': f'{name}_sky.jpg', 'environment': f'{name}_env.jpg',
    'sunPhi': round(sun_phi, 5), 'sunElevation': round(float(np.degrees(sun_el)), 2),
    'scale': round(scale, 4), 'sunCap': SUN_CAP,
}
json.dump(meta, open(os.path.join(out, f'{name}.json'), 'w'), indent=1)
print(meta, 'dome mean before scale', round(mean, 3), 'max', float(lum.max()))
