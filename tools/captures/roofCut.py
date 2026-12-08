"""Cuts the roof route's captures (tools/captures/roofShots.mjs, filmed with tools/trailer/shoot.mjs) into one video
with the game's sound: each of R1 to R3 before then after, then R4 and R5 (after only). English labels on the frames.
    python3 tools/captures/roofCut.py <beforeDir> <afterDir> <out.mp4>
Needs ffmpeg, numpy and Pillow."""
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFont

before, after, out = sys.argv[1:4]
FPS, SR = 60, 48000
TITLES = {
    'R1': 'Yard: walk into the back wall at x 8.4',
    'R2': 'Under a skylight: three balls at the glass',
    'R3': 'Lying in the air duct: three balls down ahead',
    'R4': 'On the roof: jump onto a skylight pane',
    'R5': 'Roof hatch: down the shaft, fire through its grille, crawl to a vent, fire down',
}
CLIPS = [(before, 'R1', 'Before'), (after, 'R1', 'After: a ladder to the roof'),
         (before, 'R2', 'Before'), (after, 'R2', 'After: the pane breaks'),
         (before, 'R3', 'Before'), (after, 'R3', 'After: a vent in the duct floor'),
         (after, 'R4', 'New: the pane breaks, the body drops into the aisle'),
         (after, 'R5', 'New: hatch, shaft and vents')]


def font(size):
    for f in ('/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/System/Library/Fonts/Helvetica.ttc'):
        if os.path.exists(f):
            return ImageFont.truetype(f, size)
    return ImageFont.load_default()


BIG, SMALL = font(26), font(18)
tmp = tempfile.mkdtemp(prefix='roofcut')
parts = []
for n, (root, shot, label) in enumerate(CLIPS):
    d = os.path.join(root, shot)
    frames = sorted(f for f in os.listdir(d) if f.endswith('.jpg'))
    fd = os.path.join(tmp, f'c{n}')
    os.makedirs(fd)
    for i, f in enumerate(frames):
        im = Image.open(os.path.join(d, f)).convert('RGB')
        g = ImageDraw.Draw(im)
        colour = (255, 210, 60) if label == 'Before' else (120, 230, 140)
        g.rectangle((0, 0, im.width, 64), fill=(0, 0, 0))
        g.text((16, 6), label, font=BIG, fill=colour)
        g.text((16, 38), f'{shot}  {TITLES[shot]}', font=SMALL, fill=(235, 235, 235))
        im.save(os.path.join(fd, f'f{i:05d}.jpg'), quality=92)
    # The shot's sound, cut to its frames.
    pcm = np.fromfile(os.path.join(d, 'sound.f32'), dtype=np.float32).reshape(-1, 2)
    need = int(round(len(frames) / FPS * SR))
    pcm = np.pad(pcm[:need], ((0, max(0, need - len(pcm))), (0, 0)))
    wav = os.path.join(tmp, f'c{n}.f32')
    pcm.astype(np.float32).tofile(wav)
    mp4 = os.path.join(tmp, f'c{n}.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', os.path.join(fd, 'f%05d.jpg'),
                    '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', wav, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20',
                    '-c:a', 'aac', '-b:a', '192k', '-shortest', mp4], check=True)
    parts.append(mp4)
lst = os.path.join(tmp, 'list.txt')
with open(lst, 'w') as f:
    f.writelines(f"file '{p}'\n" for p in parts)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', out], check=True)
print(out, len(parts), 'clips')
