# Lookdev loop

A way to make the game look more like real chest-cam footage, one
physical fix at a time. Each round:

1. Capture the six fixed frames:
   `node tools/lookdev/capture.mjs round-NN`
   It starts its own Vite server and a headless Chrome with the GPU, and
   writes `docs/lookdev/round-NN/*.jpg` and `frames.json` (commit, exposure
   per frame). About 3 minutes.
2. Give `critic.md` to a fresh agent, with the round folder. It sees only
   the six images: no code, no earlier rounds, no list of changes.
3. Fix the worst one or two giveaways it names, by their physical cause
   (light, material, scale, optics, sensor). Never by a filter that only
   hides them.
4. Capture again under a new round name and compare. Write the round in
   `docs/lookdev/README.md`: score, giveaways, what was fixed, cost.

Rules that keep two rounds comparable:

- Never change a frame in `frames.mjs`. Add one instead.
- Nothing moves but the camera. The rivals stand down while the script
  runs, nobody fires, the clock is stepped by hand.
- The capture waits until the exposure meter agrees with itself and the
  exposure has reached it. Two runs of the same code agree to about 4
  percent in exposure.

Files:

- `session.mjs` opens the game headless (Vite, Chrome, WebGPU flags).
- `frames.mjs` holds the six frames.
- `capture.mjs` renders them.
- `probe.mjs` prints where the players and objects stand, to choose frames.
- `critic.md` is the critic prompt.

The loop comes from the method of a public SkillBay demo (a typhoon port
seen through a chest cam): fixed frames, a blind critic each round, one or
two physical fixes at a time. Only the method is taken. No code.
