"""Puts the right needle texture back into public/trees/firs.glb.

Blender's glTF exporter merges the twig colour and its alpha into one
image. In doing so it linearises the colour twice: the needles came out
at sRGB (25, 21, 8) on average where the photo is (87, 79, 50), about
3.5 times too dark. So the crowns read black even in full sun (lookdev
round-01). This script rebuilds that image from the Poly Haven source
(colour and alpha, 2k) with ImageMagick and rewrites the GLB around it.
The other images are untouched: they were checked against their sources.

    python3 tools/repackFirTwig.py [public/trees/firs.glb]

exportTrees.py runs it after each export. Needs `magick` on the PATH and
the source in assets/source/polyhaven/fir_tree_01 (fetchPolyhaven.py).
"""
import json
import os
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets/source/polyhaven/fir_tree_01/textures')
QUALITY = 85


def read_glb(path):
    data = open(path, 'rb').read()
    magic, version, _ = struct.unpack('<4sII', data[:12])
    assert magic == b'glTF' and version == 2, 'not a glTF 2 binary'
    jlen = struct.unpack('<I', data[12:16])[0]
    doc = json.loads(data[20:20 + jlen])
    blen = struct.unpack('<I', data[20 + jlen:24 + jlen])[0]
    return doc, data[28 + jlen:28 + jlen + blen]


def write_glb(path, doc, views):
    """Writes doc with each bufferView's bytes from `views`, 4-byte aligned."""
    out = bytearray()
    for i, bv in enumerate(doc['bufferViews']):
        out += b'\0' * (-len(out) % 4)
        bv['byteOffset'] = len(out)
        bv['byteLength'] = len(views[i])
        out += views[i]
    out += b'\0' * (-len(out) % 4)
    doc['buffers'][0]['byteLength'] = len(out)
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(out), b'BIN\0') + out)


def twig_webp():
    diff = os.path.join(SRC, 'fir_tree_01_twig_diff_2k.png')
    alpha = os.path.join(SRC, 'fir_tree_01_twig_alpha_2k.png')
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, 'twig.webp')
        subprocess.run(['magick', diff, '(', alpha, '-colorspace', 'gray', ')', '-alpha', 'off', '-compose', 'CopyOpacity',
                        '-composite', '-quality', str(QUALITY), out], check=True)
        return open(out, 'rb').read()


def main(path):
    doc, bin_ = read_glb(path)
    views = [bin_[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']] for bv in doc['bufferViews']]
    hits = [i for i, im in enumerate(doc['images']) if 'twig_diff' in im.get('name', '')]
    assert len(hits) == 1, f'expected one twig colour image, found {hits}'
    im = doc['images'][hits[0]]
    before = len(views[im['bufferView']])
    views[im['bufferView']] = twig_webp()
    im['mimeType'] = 'image/webp'
    write_glb(path, doc, views)
    print(f'twig image {im["name"]}: {before / 1e6:.2f} MB -> {len(views[im["bufferView"]]) / 1e6:.2f} MB; {path} {os.path.getsize(path) / 1e6:.1f} MB')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'public/trees/firs.glb'))
