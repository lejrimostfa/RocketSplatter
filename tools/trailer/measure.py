import librosa, numpy as np, sys
for k in range(3):
    y, sr = librosa.load(f'takes/theme/{k}.mp3', sr=22050, mono=True)
    dur = len(y)/sr
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
    hop=512
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]; db = 20*np.log10(rms+1e-6)
    S = np.abs(librosa.stft(y, hop_length=hop)); f = librosa.fft_frequencies(sr=sr)
    sub = 20*np.log10(S[(f>20)&(f<150)].mean(0)+1e-6)
    t = librosa.frames_to_time(np.arange(len(db)), sr=sr, hop_length=hop)
    # per second profile
    prof = [round(float(db[(t>=s)&(t<s+1)].mean()),1) for s in range(int(dur))]
    subp = [round(float(sub[(t>=s)&(t<s+1)].mean()),1) for s in range(int(dur))]
    # stops: 0.25 s windows 12 dB under rolling median
    med = np.median(db)
    holes = []
    w = int(0.25*sr/hop)
    for i in range(0, len(db)-w, w//2):
        if db[i:i+w].max() < med-14: holes.append(round(float(t[i]),2))
    print(f'take {k}: {dur:.2f}s tempo {float(np.atleast_1d(tempo)[0]):.1f} beats {len(beats)} first {librosa.frames_to_time(beats[:2],sr=sr,hop_length=hop)}')
    print('  rms/s', prof)
    print('  sub/s', subp)
    print('  holes', holes)
    print('  tail last 3 s', [round(float(x),1) for x in db[-int(3*sr/hop)::int(0.25*sr/hop)]])
