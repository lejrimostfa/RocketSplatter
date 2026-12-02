"""Cuts the trailer: shots in order on the music grid, the bodycam overlay on first-person shots,
the title, the mix (music, the game's sound per shot, voice lines).
  python assemble.py <shotsDir> <out.mp4> [W H]
"""
import json, os, subprocess, sys, math
import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHOTS, OUT = sys.argv[1], sys.argv[2]
W, H = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1920, 1080)
FPS, SR = 60, 48000

# id, first person (bodycam overlay), game sound gain (dB)
EDIT = [('S01', 1, 0), ('S02', 0, -2), ('S03', 1, 0), ('S04', 1, 0), ('S05', 0, -3), ('S06', 1, 0),
        ('S07', 0, -2), ('S08', 0, 0), ('S09', 0, -2), ('S10', 1, 0), ('S11', 1, 0), ('S12', 1, 0),
        ('S13', 0, 0), ('S14', 0, 0), ('S15', 1, 0), ('S16', 1, 0), ('S17', 0, -2), ('S18', 1, -2),
        ('S19', 0, 0), ('S20a', 1, -30), ('S20b', 1, 2), ('S21', 0, 0), ('S22', 0, 0), ('S23', 0, -4),
        ('BLACK', 0, 0), ('S24', 0, -6), ('S25', 0, -4)]
DUR = {'BLACK': 1.14}
for s in json.load(open(os.path.join(HERE, 'durations.json'))):
    DUR[s['id']] = s['dur']
VOICE = os.path.join(ROOT, 'voice/out/lignes')
LINES = [(0, 20.75, 1.0), (1, 43.25, 1.0), (2, 38.75, 1.1), (3, 41.0, 1.0), (4, 51.75, 1.0), (5, 60.45, 0.95)]
TITLE_AT, TITLE_SUB_AT = 55.72, 57.5
# The temple hall is dark. So its shots get a gamma lift that keeps the blacks.
LIFT = {'S08': 1.35, 'S21': 1.35}

F_OSD = ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', int(H * 0.034))
F_TITLE = ImageFont.truetype('/System/Library/Fonts/Supplemental/Impact.ttf', int(H * 0.15))
F_SUB = ImageFont.truetype('/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf', int(H * 0.05))

def osd(img, tout, shot):
    """Bodycam data burned in: a blinking REC, the unit, the clock running from 09:42:07."""
    d = ImageDraw.Draw(img, 'RGBA')
    secs = 9 * 3600 + 42 * 60 + 7 + tout
    clock = '%02d:%02d:%02d' % (secs // 3600, (secs // 60) % 60, secs % 60)
    x, y = int(W * 0.66), int(H * 0.07)
    if int(tout * 2) % 2 == 0:
        r = int(H * 0.011)
        d.ellipse([x - 3 * r, y + r, x - r, y + 3 * r], fill=(230, 30, 30, 230))
    d.text((x, y), 'REC   RS-CAM 04   2026-12-02  ' + clock, font=F_OSD, fill=(240, 240, 235, 215))
    d.text((x, y + int(H * 0.04)), 'BODY CAM 1080P60   GPS 47.21N 6.02E', font=F_OSD, fill=(240, 240, 235, 150))

def title(img, tout):
    k = tout - TITLE_AT
    if k < 0:
        return
    d = ImageDraw.Draw(img, 'RGBA')
    s = 'ROCKETSPLATTER'
    sc = 1.0 + 0.10 * max(0, 1 - k / 0.12)
    f = F_TITLE if sc == 1.0 else ImageFont.truetype('/System/Library/Fonts/Supplemental/Impact.ttf', int(H * 0.15 * sc))
    tw = d.textlength(s, font=f)
    x, y = (W - tw) / 2, H * 0.36 - (sc - 1) * H * 0.07
    # A shadow so it holds on the bright sky, then the letters.
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0)); ImageDraw.Draw(sh).text((x + 4, y + 6), s, font=f, fill=(0, 0, 0, 170))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(H * 0.008)))
    d = ImageDraw.Draw(img, 'RGBA')
    d.text((x, y), s, font=f, fill=(250, 248, 240, 255))
    # Paint: one splat colour per letter group, a stroke under the word.
    cols = [(255, 58, 42), (255, 210, 26), (40, 150, 255), (60, 220, 90)]
    bw = tw * min(1, k / 0.25)
    by = y + H * 0.17
    for i in range(4):
        d.rectangle([x + bw * i / 4, by, x + bw * (i + 1) / 4 - 4, by + H * 0.012], fill=cols[i] + (235,))
    if tout >= TITLE_SUB_AT:
        a = int(255 * min(1, (tout - TITLE_SUB_AT) / 0.15))
        sub = 'PAINT EVERYTHING.  GET AWAY WITH IT.'
        sw = d.textlength(sub, font=F_SUB)
        # A soft dark halo and a thin outline, so it reads over the pale panels.
        sx, sy = (W - sw) / 2, by + H * 0.035
        sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).text((sx, sy), sub, font=F_SUB, fill=(0, 0, 0, int(a * 0.85)), stroke_width=int(H * 0.006), stroke_fill=(0, 0, 0, int(a * 0.85)))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(H * 0.006)))
        d = ImageDraw.Draw(img, 'RGBA')
        d.text((sx, sy), sub, font=F_SUB, fill=(245, 245, 240, a), stroke_width=2, stroke_fill=(10, 10, 10, a))

def frames():
    t0 = 0.0
    for sid, fp, _ in EDIT:
        n = round(DUR[sid] * FPS)
        for i in range(n):
            tout = t0 + i / FPS
            if sid == 'BLACK':
                img = Image.new('RGBA', (W, H), (0, 0, 0, 255))
            else:
                p = os.path.join(SHOTS, sid, 'f%05d.jpg' % i)
                if not os.path.exists(p):
                    p = os.path.join(SHOTS, sid, 'f%05d.jpg' % (n - 1))
                img = Image.open(p).convert('RGBA')
                if img.size != (W, H):
                    img = img.resize((W, H), Image.LANCZOS)
            # A shot reused from the v1 master already carries its overlay.
            raw = sid != 'BLACK' and os.path.exists(os.path.join(SHOTS, sid, 'RAW'))
            if raw:
                yield img.convert('RGB')
                continue
            if sid in LIFT:
                g = LIFT[sid]
                img = img.point([int(255 * (v / 255) ** (1 / g)) for v in range(256)] * 3 + list(range(256)))
            if sid == 'S01' and i < 18:
                # The camera wakes: black, a flicker, then the picture.
                a = 0 if i < 6 else (0.6 if i in (8, 9) else min(1, (i - 6) / 12))
                img = Image.blend(Image.new('RGBA', (W, H), (0, 0, 0, 255)), img, a)
            if fp:
                osd(img, tout, sid)
            if sid == 'S24':
                title(img, tout)
            yield img.convert('RGB')
        t0 += n / FPS

def mix(total):
    n = int(total * SR) + SR
    bus = np.zeros((n, 2))
    music, sr = sf.read(os.path.join(ROOT, 'music/track.wav'))
    assert sr == SR
    bus[:len(music)] += music * 10 ** (-3 / 20)
    sfx = np.zeros_like(bus)
    t0 = 0.0
    for sid, _, g in EDIT:
        if sid != 'BLACK':
            f = os.path.join(SHOTS, sid, 'sound.f32')
            if os.path.exists(f):
                a = np.fromfile(f, dtype=np.float32).reshape(-1, 2).astype(float)
                keep = int(DUR[sid] * SR)
                tail = a[keep:keep + int(0.4 * SR)] * np.linspace(1, 0, min(len(a) - keep, int(0.4 * SR)))[:, None] if len(a) > keep else np.zeros((0, 2))
                a = np.concatenate([a[:keep], tail])
                i0 = int(t0 * SR)
                sfx[i0:i0 + len(a)] += a[:n - i0] * 10 ** (g / 20)
        t0 += round(DUR[sid] * FPS) / FPS
    # The designed silence: everything but the slam goes quiet.
    s0, s1 = int(44.42 * SR), int(45.0 * SR)
    sfx[s0:s1] *= 0.05
    vox = np.zeros_like(bus)
    for i, t, g in LINES:
        v, vsr = sf.read(os.path.join(VOICE, '%d.wav' % i))
        if vsr != SR:
            idx = np.arange(0, len(v), vsr / SR)
            v = np.interp(idx, np.arange(len(v)), v)
        v = np.stack([v, v], 1) * g
        i0 = int(t * SR)
        vox[i0:i0 + len(v)] += v[:n - i0]
    # Music dips 3 dB under a voice line, with 80 ms ramps.
    env = np.abs(vox[:, 0])
    win = int(0.08 * SR)
    duck = np.convolve((env > 0.01).astype(float), np.ones(win) / win, 'same')
    duck = np.clip(np.convolve(duck, np.ones(win * 3) / (win * 3), 'same') * 3, 0, 1)
    bus *= (1 - 0.3 * duck)[:, None]
    out = bus + sfx * 1.6 + vox * 0.9
    out = out[:int(total * SR)]
    pk = np.abs(out).max()
    if pk > 0.97:
        out *= 0.97 / pk
    sf.write(os.path.join(HERE, 'mix.wav'), out, SR, subtype='PCM_24')
    return os.path.join(HERE, 'mix.wav')

total = sum(round(DUR[s] * FPS) for s, _, _ in EDIT) / FPS
wav = mix(total)
enc = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H), '-r', str(FPS), '-i', '-',
                        '-i', wav, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,alimiter=limit=0.7:level=disabled', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
                        '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
for img in frames():
    enc.stdin.write(img.tobytes())
enc.stdin.close(); enc.wait()
print('total', total, 'out', OUT)
