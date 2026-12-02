import sys, os
from PIL import Image, ImageDraw
d, ids, out = sys.argv[1], sys.argv[2].split(','), sys.argv[3]
rows=[]
for s in ids:
    fs=sorted(f for f in os.listdir(os.path.join(d,s)) if f.endswith('.jpg'))
    pick=[fs[0],fs[len(fs)//3],fs[2*len(fs)//3],fs[-1]]
    row=Image.new('RGB',(4*480+120,270),(20,20,20))
    ImageDraw.Draw(row).text((10,120),s,fill='white')
    for k,f in enumerate(pick): row.paste(Image.open(os.path.join(d,s,f)).resize((480,270)),(120+480*k,0))
    rows.append(row)
S=Image.new('RGB',(rows[0].width,270*len(rows)))
for i,r in enumerate(rows): S.paste(r,(0,270*i))
S.save(out)
