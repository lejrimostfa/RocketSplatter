# RocketSplatter: relay document

State on 2026-12-08, after the camera, shelf and flicker work of 2026-12-06 to 2026-12-08. Read this first when you pick the project up. It sums up what is built, what is not verified, what is left, and the traps. Details live in `README.md`, `docs/levels-plan.md` and `docs/elements-plan.md`.

## The project

- First-person paintball in the browser. three r187 on WebGPU, WebGL2 fallback (`?webgl`).
- Materials and room builders come from the sibling repo `../infinitex` (the user's own). The game imports it unmodified.
- Public repo: https://github.com/lejrimostfa/RocketSplatter, branch `main`.
- Live build: https://lejrimostfa.github.io/RocketSplatter/. `.github/workflows/pages.yml` rebuilds on every push to `main`, with infinitex at its `main`. So push infinitex first when a game commit needs new infinitex code.
- Started 2026-11-28. 221 commits up to 2026-12-03.

## Modes (title screen keys)

| Key | URL | Mode | State |
|---|---|---|---|
| 1 | `/` | Outdoor match, 3 v 3 with bots | built, the first slice |
| 2 | range | Target range | built |
| 3 | `?village` | SPLAT!, stealth prank in a village street | built, played little |
| 4 | `?temple` | Match in the Infinitex temple, full look | built |
| 5 | `?supermarket` | Living level 1: free for all, staff, shoppers | built, first play test done, leftovers done 2026-12-05 |
| 6 | `?elements` | Element balls, capture points, in the temple | steps 1 to 3 built |
| 7 | `?training` | Training course, one stand per move | 18 stands, a medal |

Other pages: `/proof.html` (paint persistence proof), `/field.html`.

## What is done

### Engine and feel
- Paint: persistent surface-space layers over Infinitex, on rigid and deformable surfaces. Pigment mix, a new splat covers 75 %, plastic skin with a rim bead, oval splat from the impact angle, balls live 8 s.
- Body: a Meshy paintballer, hands on the grips, reload ball by ball, a simulated hopper. Crouch, prone, slide, vault, speed vault, jump, ladders, lean as a sidestep, crawl under layers.
- Movement rules: a body does not stand up under a hung block, a slide goes flat under a low passage, the axis never crosses a wall.
- Bodies move less like machines: hips trail the aim, planted feet, damped springs (`mannequinFeet.js`, `villagerMotion.js`).
- Bodycam look: lens and sensor (`lens.js`, `sensor.js`), GTAO, TRAA, motion blur, cascaded shadows, haze, sun shafts.
- Sound: whizz, ricochets, materials, steps. Never heard by a person in game.
- Loading: a paint ball tank in a worker. Pipelines are compiled in parallel (`parallelCompile.js`), shadow maps too. Cold loads 2 to 3 times shorter. `?serial` and `?serialshadows` give the old way.

### SPLAT! (village)
- A child prankster. Mission: paint 20 % of the mayor's car, then hide 60 s unseen.
- Mayor and cop run the warden sentry automaton (`ai/warden.js`, 8 m, 74 degree cone, ? and !).
- Ten Meshy villagers (`ai/folk.js`, `game/villageFolk.js`), four of them witnesses who call the adults.
- Ditch, pipe, culvert, hedges, ladders, a 4x4 to crawl under.

### Living levels (`docs/levels-plan.md`)
- Steps 0 to 5 done: level registry (`src/levels/registry.js`), block kit, nav grid, points mode with respawn and cell, staff on the warden brain, a crowd of 30 shoppers, 4859 goods that fall.
- Routes: roof and skylights, crawl bays in shelves, doors and windows, staff corridor, toilets, office, storage, outside (car park, yard, alleys), an air duct with ladders and grilles. Bots take the hidden routes (`ai/hiddenRoutes.js`).
- Staff and shoppers wear Meshy bodies. A hiding shopper crouches. Blocks are dressed in code.
- The first play test (2026-12-03) found freezes on the first look round. Fixed by shared block shaders and a warm frame.
- The supermarket's leftovers, done 2026-12-05 (four commits, `85d708e` to `b8b1f11`):
  - Staff are targets. A ball stops one for 3 s, scores a point (once per 12 s per member), and the others come. Their hands are empty: the mannequin has an unarmed pose (`staff.js`, `mannequin.js`). The training course's guards are no targets (`stunTime: 0`).
  - Fallen goods are in the way (`productsFloor.js`). A ball breaks on a pack and paints it, a body kicks the packs along, and they clatter on the floor. A body is not stopped by them.
  - A grille leaves a ledge on its north side. A body that hugs it crawls past the hole. Bots take it to the middle grille. Staff who are after a player gone into the duct wait at its ways out (`staffWait.js`, `zones.hides`).
  - Each shopper has a small paint layer (1 MB, 26 MB for the thirty): a splat stays where the ball broke. A shopper hit cries out, frightened ones scream.
  - Proof shots: `docs/captures/65` to `71`, taken by `tools/captures/supermarket.mjs`.
- The same day, second pass (commits `5d69832` to `f64e5d3`):
  - Shelves are open racks (`levels/rack.js`): one sees the next aisle through them, a ball flies through an emptied row, and a pack struck from the front crosses the shelf and falls in the next aisle. A body and an eye still meet the shelf's box. The shelves take no paint: paint memory went from 474 MB to 306, then 322 with the outdoor models.
  - Staff run after a shooter seven times in ten, at 3.8 m/s for 6 s, then drag until their breath is back (`levels/staffRun.js`).
  - Staff flinch with a Meshy clip when a ball stops them (9 credits, see Paid assets).
  - Bots cross the whole duct by the ledges and come down by any grille.
  - Outdoors is dressed: the cars, the truck and the containers are models built by code in Blender, the facade and the fence too (`levels/models.js`, `assets/generated/supermarket_yard/build/build.py`, `public/props`). The block keeps the collider, the model is drawn and painted.
  - Proof shots `72` to `80`.
- 2026-12-08, the user's idea: verticality (`site.js` ROOF_WAY, `kit.js` `duct` vents and shafts, `levels/skylights.js`). A ladder in the yard climbs the back wall to the roof, over a steel step on the coping. The roof is walked on. A hatch opens on a shaft down to the duct, with a ladder; its floor is a grille, and a body crouches there. The skylights are 66 panes of glass, 2 m each: a ball breaks one, so does a body that lands on it from a jump, and the hole drops it 4.4 m into the aisle. Shards rain down and lie on the floor, a sound `glassBroken` (`audio/voicesGlass.js`). A body that walks or crawls onto a pane is held. Three vents in the duct's floor and the shaft's floor are grilles: a body lies on them, a ball passes between their bars (`grilleParts`, a `flightCast`), an eye passes them (`seeThrough`, `sim/world.js`). The roof and its plates are `offNav`: the bots' nav never stands on them. A new round mends the glass. Capture `docs/captures/roof-route-before-after.mp4` (R1 to R3 before then after, R4 and R5 new), with the game's sound. Shots in `tools/captures/roofShots.mjs`, cut by `tools/captures/roofCut.py`.
- The same evening, the user's idea: a run of shelves can be pushed over and falls like a domino on the next (`levels/topple.js`, `toppleWire.js`). The player runs into it or leans on it 1.4 s; a bot pushes one onto a rival in the next aisle. The staff walk to an end of the run, lift it, then put its packs back one by one (`levels/toppleJobs.js`): it keeps them busy for minutes, a diversion. Shoppers keep out of an aisle where a run lies. Proof shots `81` to `84`. The runs are 0.9 m deep (1.2 m before, too wide), the aisles 2.5 m.

- After the user's play of 2026-12-05 (commits `fceff75` to `0300b90`), seven things he reported:
  - Bodies bump (`levels/bump.js`): nobody walks through a guard, a rival or a shopper.
  - Each shopper calms down on his own, 20 s after the last noise he heard. Before, the crowd waited for quiet everywhere, which a fight never gives.
  - No more queue going round in a doorway: a door is no hiding place, and one who stands at his node stays where he was pushed.
  - Nobody comes back on somebody (`game/spawnPick.js`): spawns, the cell's places, the cell's door.
  - A run that goes over groans and crashes (`audio` creak, crash).
  - The staff put back what balls knocked off a run that stands, not only a run that lay, and work through a far fight.
  - The cars' bonnet had a hole (faces wound the wrong way in `build.py`); a test now looks at each model from five sides.
- The night of 2026-12-05, after a second play (commits `8fc877e` and the next):
  - Firing from cover (`game/riseToFire.js`). Crouched behind low cover, the sight or the trigger brings the body up on its knee until the bore clears, at most 0.35 m (`input.eyeLift`). The first shot waits for it, at most 0.6 s. A lean steps far enough for the marker, not only the eye. Bots do the same, and peek over low cover crouched. Measured for the player; the bots' shots were not counted (too few fights in a scripted match).
  - A car is vaulted over, across or along: its block has `vaultTop: 1.5` above the walker's 1.25 (`kit.js`, `moveVault.js`).
  - Only the guard sends to the cell. The manager and the clerk (`jails: false` in the crew) shout, shove the shooter off at 4.5 m/s and call the guard, who searches from where he stands (`staff.js` call, HUD lines).
  - Shoppers are solid: a body is put out of one at once. Only a shopper who walks makes room; one who stands or crouches is in the way, one who runs barges through and shoves a body at 3 m/s (`bump.js`, `crowd.js` spread). In the real game 3 runners of 5 put in the way shoved the player; the bots still crossed the shop (150 to 250 m in 90 s).

- 2026-12-06, asked by the user (commits `8b622e2` to `b06b434`):
  - A ball on a staff member scores nothing (`hitPoints` 0). He is still stopped 3 s and the others still come.
  - Five rivals, six fighters on the level, six more spawns. The cell has three ways out, and a body leaves by one with nobody within 6 m (`spawnPick.js` freeExit).
  - Staff forget: a shooter unseen and silent for 20 s is forgotten (`forgetAfter`). A wait at the duct lasts 20 s at most.
  - Staff wait at the mouth of a crawl bay where they saw a shooter lie down (`zones.hides`, prone).
  - A run pushed over no longer knocks the next one down. It rests on it, 65 degrees from upright, and the aisle under it is crawled (0.54 to 0.92 m of room). Aisles are 2 m on a 2.9 m pitch, eight runs a row. The nav grid has a step per axis (`navGrid.js` step `{ x, z }`).

### Camera and look (2026-12-06 to 2026-12-08)
- Lens 0.85 by default (128 degrees across), chosen by the user from captures. Its cost is not measurable: `tools/perf/lensCost.mjs` gives 6.2 ms at 0.25 and 6.3 at 0.85 in the supermarket, 1600x900.
- The view lags the head on a fast turn, 12 degrees at most (`torsoMax` 0.21). 34 degrees (0.6) felt too fast to the user.
- The sight zooms x1.5 (`aimZoom`). It was off for one day, the user asked for it back.
- The marker at the ready sits lower and less canted (`readyAt` [0.06, -0.21, -0.46], `readyCant` -0.5).
- The view keeps its balance like a head: a slow sway and a fine tremor (`HANDHELD` in `bodycam.js`), slider "balance sway and tremor".
- Transparent things write colour only (`render/colourOnly.js`): no dark square round the reservoirs, the capture points or the nets.
- No flicker where two faces share a plane. `tools/checks/coplanar.mjs` scans a level and lists them. Fixed in the supermarket: rack posts 3 mm proud of the boards (`dress.js` POST_PROUD), the duct's top and the landing rails 4 mm off (`kit.js` TUCK). 22 pairs left, all unseen (faces down on the floor, same-colour instances).
- Mannequin hooks for another game (`0805dff`): finger curl morphs, arm reach, a pose edit hook. All off by default.

- 2026-12-09: the tunnel of exhaustion is a shared function, `src/game/strainTunnel.js`. post.js uses it as before; ORBITERR imports it for the lack of air.

## In progress (uncommitted in the main folder, 2026-12-08)

Another session is working on these. They are not committed. Do not commit them for it.
- Exhaustion: out of breath, the aim gets a pulse and more breath and tremor (`aimModel.js`), and the view blurs and darkens at the edges (`post.js` STRAIN, `lens.js`, slider "exhaustion blur and dark edges").
- Smaller far balls: the drawn floor goes from 6 px to 3 px (`ballSize.js`), as the user found far balls too big.
- The lens stays under a raised block (a truck's box) when the body crawls under it (`bodycam.js` keepOut).
- A weightless mode, off unless a game turns it on (`sim/moveFloat.js`, `mover.float( true )`, `world.ceilingAt`). It seems meant for another game, like the mannequin hooks.

### Elements mode (`docs/elements-plan.md`)
- Frost, magma, bounce and gravity balls. A body is out at 20 % painted.
- Balls come from reservoirs. A fallen body drops his.
- Five capture points, two teams of three, a live map.

### Training course
- 18 stands in `src/levels/training/stands.js`, gates locked until done, K skips. Tested in `tests/levels/training.test.js`.
- Added 2026-12-05: a stand where a shelf is pushed over and knocks the next, a gun over the trench that hits a standing body, cutouts that rise by surprise (an armed one sometimes with an innocent one beside it), a lob over a wall, and a medal for the total time (gold under 200 s).
- User rule: add a stand each time a move is added.

### Media
- Trailer v2 (`docs/captures/trailer.mp4`, scripts in `tools/trailer`). On hold until the game advances.
- Captures in `docs/captures`, all labels in English.

## Not verified

- Play by a human with mouse and keyboard, except the supermarket and the training course (one session each).
- Sound in game. The new clatter of goods and the screams are synthesized and were never heard by anyone: only their events and voices are tested.
- Staff as targets: the numbers (3 s stopped, a point once per 12 s) are a first guess, to tune at the play test.
- The ledge past a grille: crossed by a bot and by a scripted body, not by a hand on the keys.
- The open racks: the bots and the staff do not see through them, the player does. To judge at the play test.
- The staff's run (3.8 m/s for 6 s, seven chases in ten) and the new training stands: numbers from scripts, not from a hand on the keys.
- Shelves pushed over: the numbers are a first guess (a run at 4.5 m/s or a lean of 1.4 s, a lift of 2.5 s, a pack back every 0.3 s, a bot pushing six times in ten). The resting run (2026-12-06) was checked in one scripted match only.
- The camera changes of 2026-12-06 to 2026-12-08 (lag, zoom, ready pose, balance sway): tests and captures only. The user plays and reports.
- The flicker fixes of the duct and landing rails: proven by the scan, not seen, the greys are too close. A whole row down is about 1600 packs on the floor: the frame time with that many was not measured in a visible window.
- The fixes of the user's play (bumps, calm, doorways, spawns, the crash, restocking): checked by tests and by scripted matches of 150 to 200 s, not by a hand on the keys. The crash and the groan were never heard. Three shoppers in 200 s still paced in a small room.
- The outdoor models were looked at in four captures, not walked round. The yellow car's bonnet may read dark from a low angle.
- Bot difficulty, witness reach in SPLAT! (22 m call, 12 s pause), goal share and cop route.
- The new body motion: never played by hand.
- Frame time in a visible window. Most numbers come from headless Chrome.
- WebGL2 fallback, other GPUs, other browsers.
- Long matches, wet to dry over minutes.
- Whether the match and village have first-look freezes like the supermarket had. Not measured.

## What is left to do

### Next, by the user
1. Play test each mode and report: feel, sound, bot difficulty. Step 6 of the levels plan is mostly waiting on this.

### Supermarket
- Truck, containers, walls are plain. A car is still one rounded box.
- Fallen goods do not stop a body, by choice. A pack takes a tint, not a splat.
- The duct has no branch. Bots do not climb down a ladder from it.
- Nobody but the player uses the roof route: no hidden route for the bots up the yard's ladder, down the hatch or through a pane. Staff who saw a player go up wait at the foot of the yard's ladder (`zones.hides` roof). Not played by a human yet.
- The outdoor models are plain low poly: no textures, flat colours. Parking lines, bollards and trolleys are not there (a thing with no collider must not stand in the way).
- Shelves pushed over: the bots and the staff do not plan a way round a run that lies. A bot vaults it; a staff member who meets one on a chase gives up that way. A body under a run that lands is put on top of it and takes no hit: scoring a point for it was not asked. A staff member has no clip for lifting or stocking, he stands and faces the run (the clerk plays his Pick).

### Living levels 2 to 6
- High school, LA street, football pitch mid-match, yacht, mountain village. One per step, each with its twist. Each needs the warm step against first-look freezes.

### Elements mode
- Step 4: a level with several floors, bots that route between floors.
- Planned balls: glue, ink, soap.
- Rivals: pick reservoirs early, choose a colour, avoid magma and ice, know they are head down.
- Frost on water gives ice, not a bridge. Balls do not bounce off a pad. The 8 m level in the halls is not drawn.

### Training course
- Nothing asked is left. `course.js` (209 lines) and `stands.js` (236) are over 200 lines.

### Temple
- Marker and hands look dark there.

### Other
- Multiplayer: not started. The rules run from the bus alone, so it can come later.
- Trailer: a new one once the game has advanced. Do not fix S09 or polish v2 meanwhile.
- Meshy turn and stop clips for the characters (3 credits per clip per character): offered, not chosen.
- `bevel.js` and `createAtlasBox` are unused, kept until the user says.
- Split on 2026-12-05, behaviour unchanged: `levels/staff.js` (197 lines, with `staffFrame.js`, `staffFlee.js`), `levels/products.js` (148, with `productsStock.js`, `productsMotion.js`), `game/mannequin.js` (274, with `mannequinSkin.js`, `mannequinHits.js`, `mannequinArms.js`, `mannequinRig.js`). The solver left in `mannequin.js` shares ten variables a frame: going lower means rewriting it.
- `game/main.js` (686 lines) is not split: other sessions edit it often. Proposed order, one small commit each, a headless run after each: the settings panel, the warm-up, the firing, the cover and view parts, the spawns and cell listeners, the bots and bodies of a frame, the placing of the level, then the local input once its state is one object. No test imports `main.js`.
- `.gitignore` has an uncommitted `.gstack/` line from another session.

## How to work on it

- Dev: `npm run dev`. Tests: `npx vitest run --testTimeout 30000` (1040 tests on 2026-12-08). Timing tests fail when the machine is loaded and pass alone (`hopperSim` did on 2026-12-05, with a load of 18).
- Do not chain a commit after `vitest | tail`: the pipe hides a failure. Read the result first.
- Faces in one plane: `node tools/checks/coplanar.mjs "http://localhost:5324/?supermarket"`. Lens cost: `node tools/perf/lensCost.mjs URL CHROME 1600 900`.
- Proof shots: `node tools/captures/supermarket.mjs <scene>` with the dev server on 5324. Scenes: `idle`, `staffHit`, `guardHands`, `goods`, `ductWatch`, `crowdPaint`, `rack`, `staffRun`, `yard`, and `training` for the course's new stands. Each prints what it measured and the pipelines built in play.
- Outdoor models: `Blender -b --factory-startup --python assets/generated/supermarket_yard/build/build.py`, then copy `export/*.glb` to `public/props`. Three.js draws one side of a face: `build.py` winds each face away from its piece's middle, Blender's own recalculation fails on pieces that overlap.
- To find an oddity the user describes, play a real match by script and measure it (who walks far in a small box, who comes back how near to whom): a pure test of the crowd alone did not show the queue in the doorway, the real game did.
- A static model (`facade`, `fence`) must never be looked up as a block's model: the fence's walls are blocks of kind `fence`. That name clash drew the lot's posts four times, 24 m off, through the shop, with no collider, and left the fence's walls undrawn, from `0115753` to the fix (`models.js` `modelOf`). The user saw it: shelves fell through posts. Look at a capture for what should not be there, not only for what should.
- A staff body with a new clip: add it to `assets/generated/npc_export.py` (or `mayor/build/export.py`), run it in Blender, copy the GLB to `public/characters`.
- Headless captures: use the system Chrome, `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`. The Playwright Chromium cache is gone.
- That headless system Chrome stops the owner's Chrome icon from opening a window. Fix to make: `docs/chrome-for-testing.md`.
- Infinitex tests need `IX_CHROMIUM` set to the installed Chrome.
- Compare two Infinitex versions: a git worktree of infinitex and `INFINITEX=../that-worktree`. Set `post.settings.autoExposure = false` and advance 8 s before capturing.
- Load timing: `tools/perf/coldLoad.mjs` (a salt makes the GPU cache miss). Pipelines built in play: the count tool in `tools/perf`.
- In `game.script()` mode the bots stand down, and the script must set `G.you.aim.yaw` itself.
- A new level is a registry entry, a site and a runtime. Keep the registry's hook contract stable: other sessions use it.
- Other sessions commit in the main folder. Never switch branch there. Add files by path.
- A push with big Meshy assets once said "cannot lock ref" though it had landed. Check `git ls-remote` before retrying.

## Paid assets: never delete

- `assets/generated/` Meshy bodies: paintballer, mayor (38 credits), ten village folk (342 credits), socialite (46 credits), marker and gloves (60 credits), shopper, clerk, policeman and others. Raw outputs are committed.
- `assets/generated/trailer`: three ElevenLabs music takes ($0.97) and six voice lines (194 credits).
- An unused paid clip: Confident Strut.
- 2026-12-05: Meshy clip 178, Hit Reaction, for the policeman, the mayor and the clerk: 9 credits (`meshy/03_animate` in each). Balance after: 639.
- The Meshy `task.json` files in the repo, public since 2026-11-30, carry the account's Google id in their expired links. Not new, not cleaned: it would need a history rewrite, to ask first.
- In doubt, treat a file as paid and ask twice.

## TLDR

All seven modes run. The supermarket's leftovers and its outdoor decor are done and tested, and the training course has 18 stands. Since 2026-12-06 the work is the camera's feel (lens, lag, zoom, sway) and flicker. Exhaustion and smaller far balls are in progress, uncommitted. The big gap is still play by a human: most of it was checked by script, and no sound was ever heard. Next is the user's play test, then the second living level.
