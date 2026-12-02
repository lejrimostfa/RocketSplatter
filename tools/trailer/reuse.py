# Pull shots out of the v1 master into <out>/<id>/f%05d.jpg, marked RAW
# (overlay, title and wake flicker are already burned in).
import json, os, subprocess, sys
master, out, ids = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
EDIT = ['S01','S02','S03','S04','S05','S06','S07','S08','S09','S10','S11','S12','S13','S14','S15','S16','S17','S18','S19','S20a','S20b','S21','S22','S23','BLACK','S24','S25']
DUR = {'BLACK': 1.14}; DUR.update({s['id']: s['dur'] for s in json.load(open('durations.json'))})
start = 0
for sid in EDIT:
    n = round(DUR[sid] * 60)
    if sid in ids:
        d = os.path.join(out, sid); os.makedirs(d, exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', '%.4f' % ((start + 0.5) / 60 - 0.0), '-i', master, '-frames:v', str(n), '-q:v', '2', '-start_number', '0', os.path.join(d, 'f%05d.jpg')], check=True)
        open(os.path.join(d, 'RAW'), 'w').write('from v1 master frame %d\n' % start)
        print(sid, start, n, len([f for f in os.listdir(d) if f.endswith('.jpg')]))
    start += n
