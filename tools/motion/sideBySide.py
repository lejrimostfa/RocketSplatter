"""Before and after, side by side, with the game's sound.

Each side is one shot filmed by tools/trailer/shoot.mjs: a folder of frames
(f00000.jpg ...) at 60 fps and its sound (sound.f32, stereo float32 at 48 kHz).
The left half is before, the right half after. The sound of each side goes to
its own ear: before on the left channel, after on the right. A title bar on top
says what changed; this ffmpeg has no drawtext, so Pillow draws the labels.

    python3 sideBySide.py <beforeDir> <afterDir> <out.mp4> "<title>" ["<before label>" "<after label>"]
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FPS, SR, BAR = 60, 48000, 64
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'


def frames(d):
    return sorted(Path(d).glob('f*.jpg'))


def mono(d, n):
    """The shot's sound as one channel, cut or padded to n samples."""
    a = np.fromfile(Path(d) / 'sound.f32', dtype=np.float32).reshape(-1, 2).mean(axis=1)
    return np.pad(a, (0, max(0, n - len(a))))[:n]


def bar(w, title, left, right):
    img = Image.new('RGB', (w, BAR), (12, 12, 12))
    g = ImageDraw.Draw(img)
    big, small = ImageFont.truetype(FONT, 26), ImageFont.truetype(FONT, 20)
    g.text((w // 2, 18), title, font=big, fill=(240, 240, 240), anchor='mm')
    g.text((w // 4, 50), left, font=small, fill=(255, 150, 120), anchor='mm')
    g.text((3 * w // 4, 50), right, font=small, fill=(140, 230, 140), anchor='mm')
    return img


def main():
    before, after, out, title = sys.argv[1:5]
    left = sys.argv[5] if len(sys.argv) > 5 else 'BEFORE'
    right = sys.argv[6] if len(sys.argv) > 6 else 'AFTER'
    fb, fa = frames(before), frames(after)
    n = min(len(fb), len(fa))
    w, h = Image.open(fa[0]).size
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        bar(2 * w, title, left, right).save(tmp / 'bar.png')
        samples = int(round(n / FPS * SR))
        np.stack([mono(before, samples), mono(after, samples)], axis=1).astype(np.float32).tofile(tmp / 'sound.f32')
        subprocess.run([
            'ffmpeg', '-y', '-v', 'error',
            '-framerate', str(FPS), '-i', str(Path(before) / 'f%05d.jpg'),
            '-framerate', str(FPS), '-i', str(Path(after) / 'f%05d.jpg'),
            '-i', str(tmp / 'bar.png'),
            '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', str(tmp / 'sound.f32'),
            '-filter_complex', f'[0:v][1:v]hstack=inputs=2,pad=iw:ih+{BAR}:0:{BAR}[s];[s][2:v]overlay=0:0,format=yuv420p[v]',
            '-map', '[v]', '-map', '3:a', '-frames:v', str(n),
            '-c:v', 'libx264', '-crf', '23', '-preset', 'medium', '-c:a', 'aac', '-b:a', '160k', '-shortest', out,
        ], check=True)
    print(out, n, 'frames')


if __name__ == '__main__':
    main()
