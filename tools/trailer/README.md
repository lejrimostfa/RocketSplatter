# Trailer tools

These scripts made `docs/captures/trailer.mp4`: 64 s, 1080p60, edited to music.

## Files

- `shots.mjs`: the 26 shots of the first cut. Each one scripts the game through `window.game` (start, advance, spectate, script) and puppets the bots and adults.
- `shots2.mjs`: the second cut. It imports `shots.mjs` and replaces seven shots: S09, S13, S19 and S22 (players who run and fire, with aim led on the target), S07 (the village crawl past the mayor), S08 and S21 (the temple).
- `reuse.py`: pulls unchanged shots out of a previous master into `<out>/<id>/f%05d.jpg` and writes a `RAW` marker. `assemble.py` passes RAW shots through untouched, because they already carry their overlay.
  Usage: `python reuse.py <master.mp4> <outDir> S01,S02,...`.
- `shoot.mjs`: the harness. Headless Chrome with WebGPU loads the dev server, steps the game frame by frame and saves JPEG frames, the game's sound per shot (`sound.f32`, rendered offline) and the bus events.
  Usage: `node shoot.mjs shots.mjs <outDir> [ids|all] [W] [H]`.
  `DRY=1` keeps the frames and writes only the sound and the events. So reused shots get their game sound back in seconds. `HITS=1` prints each paint impact: time, shooter, target, body part, outcome.
- `assemble.py`: the edit. It holds the shot order, the bodycam overlay on first-person shots, the title, and the mix (music, game sound, voice). Then it encodes with ffmpeg.
  Usage: `python assemble.py <shotsDir> <out.mp4> [W H]`. It needs `soundfile`, `numpy` and `Pillow`.
- `sheet.py`: contact sheets of shot frames.
- `grid.py`, `measure.py`: the music measurement (beats, hits, silences).

## Expected layout

`assemble.py` reads paths relative to its parent folder:

- `film/durations.json`: written from `shots.mjs` (id and duration of each shot).
- `music/track.wav`: the edit of take 1 (`assets/generated/trailer/music/1.mp3`). It keeps src 7.24 to 61.82 s, with a 0.3 s fade-in and a 0.12 s fade-out. Then it keeps src 76.26 to 86.0 s, with a 1.2 s fade at the end. Total 64.32 s.
- `voice/out/lignes/<n>.wav`: the voice lines from `assets/generated/trailer/voice/<n>.mp3`.

The paid music and voice files live in `assets/generated/trailer/`. Never delete them.

## Known limits

- The temple map takes 3 to 4 minutes to load headless.
- The first frame of a shot can show the camera before it settles. Check frame 0 and replace it with frame 1 if needed.
- Chrome crashes at random during long captures. So `shoot.mjs` uses a fresh browser per group and retries a group up to 3 times.
