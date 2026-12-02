import librosa, numpy as np
y, sr = librosa.load('takes/theme/1.mp3', sr=44100, mono=True)
hop=256
on = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
tempo, beats = librosa.beat.beat_track(onset_envelope=on, sr=sr, hop_length=hop, start_bpm=100, tightness=400)
bt = librosa.frames_to_time(beats, sr=sr, hop_length=hop)
# fit a straight line on beats in 34..84
m = (bt>34)&(bt<84); idx=np.arange(len(bt))[m]
A=np.vstack([idx,np.ones_like(idx)]).T; per,off=np.linalg.lstsq(A,bt[m],rcond=None)[0]
res = bt[m]-(idx*per+off)
print('bpm', 60/per, 'resid ms', np.abs(res).max()*1000)
# strongest onsets
ot = librosa.frames_to_time(np.arange(len(on)), sr=sr, hop_length=hop)
pk = librosa.util.peak_pick(on, pre_max=20, post_max=20, pre_avg=40, post_avg=40, delta=on.max()*0.25, wait=20)
big = sorted(pk, key=lambda i:-on[i])[:30]
print('big hits', sorted(round(float(ot[i]),3) for i in big))
for c in [9.0, 19.0, 32.5, 33.3, 34.0, 51.9, 76.16, 77.0, 83.5]:
    k = (c-off)/per
    print(c, 'beat index', round(k,2))
np.save('beats.npy', bt)
print('beats around 30-36', [round(x,3) for x in bt if 30<x<36])
print('beats around 50-54', [round(x,3) for x in bt if 49<x<54])
print('beats around 75-79', [round(x,3) for x in bt if 74<x<79])
print('beats around 82-86', [round(x,3) for x in bt if 81<x<87])
