"""Download source assets from Poly Haven (CC0) into assets/source/polyhaven.

The sources are large and are not committed (see .gitignore). Only what is
baked from them goes into the game. Each asset gets its own folder.

    python3 tools/fetchPolyhaven.py model fir_tree_01 blend 2k
    python3 tools/fetchPolyhaven.py hdri meadow_2 2k
    python3 tools/fetchPolyhaven.py texture leafy_grass 2k

Files already present with the right size are kept. Every file is checked
against the md5 the API gives.
"""
import hashlib
import json
import os
import sys
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'source', 'polyhaven')
AGENT = {'User-Agent': 'asset-fetch-script'}


def api(path):
    return json.load(urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/' + path, headers=AGENT), timeout=60))


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def fetch(entry, dest):
    # Only plain relative paths under the asset folder are accepted.
    if os.path.isabs(dest) or '..' in dest.replace('\\', '/').split('/'):
        raise SystemExit(f'refused path {dest}')
    if os.path.dirname(dest):
        os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) == entry['size'] and md5(dest) == entry['md5']:
        print('kept   ', dest); return
    print(f'fetch   {dest} ({entry["size"] / 1e6:.1f} MB)', flush=True)
    req = urllib.request.Request(entry['url'], headers=AGENT)
    with urllib.request.urlopen(req, timeout=120) as r, open(dest + '.part', 'wb') as f:
        for chunk in iter(lambda: r.read(1 << 20), b''):
            f.write(chunk)
    if md5(dest + '.part') != entry['md5']:
        raise SystemExit(f'md5 mismatch for {dest}')
    os.replace(dest + '.part', dest)


def main():
    kind, asset = sys.argv[1], sys.argv[2]
    if not asset.replace('_', '').isalnum():
        raise SystemExit('bad asset id')
    files = api('files/' + asset)
    info = api('info/' + asset)
    folder = os.path.join(ROOT, asset)
    os.makedirs(folder, exist_ok=True)
    os.chdir(folder)
    if kind == 'model':
        fmt, res = sys.argv[3], sys.argv[4]
        main_file = files[fmt][res][fmt]
        fetch(main_file, os.path.basename(main_file['url']))
        for rel, inc in (main_file.get('include') or {}).items():
            fetch(inc, rel)
    elif kind == 'hdri':
        res = sys.argv[3]
        e = files['hdri'][res]['hdr']
        fetch(e, os.path.basename(e['url']))
        # The tone mapped JPG is sharper than the 2k HDR. bakeSky.py takes its detail.
        t = files.get('tonemapped')
        if t and t['size'] < 40e6:
            fetch(t, os.path.basename(t['url']))
    elif kind == 'texture':
        res = sys.argv[3]
        for m in ('Diffuse', 'nor_gl', 'Rough', 'AO'):
            e = files.get(m, {}).get(res, {}).get('jpg')
            if e:
                fetch(e, os.path.basename(e['url']))
    else:
        raise SystemExit('kind: model, hdri or texture')
    with open('SOURCE.json', 'w') as f:
        json.dump({'id': asset, 'name': info.get('name'), 'authors': info.get('authors'), 'licence': 'CC0 1.0', 'page': f'https://polyhaven.com/a/{asset}'}, f, indent=1)
    print('done', asset)


main()
