# RocketSplatter

<p align="center"><img src="docs/captures/29-two-teams-front.jpg" width="820" alt="Two paintball players on the outdoor field, one aiming, one at the ready"></p>

<p align="center"><b>First-person paintball in the browser, where every ball leaves a mark that stays.</b><br>
Three.js r187 on WebGPU, Infinitex materials, and a world that remembers: paint on cover, mud on boots, furrows in the lane, splats on the rival's jersey.</p>

<p align="center"><a href="https://lejrimostfa.github.io/RocketSplatter/"><b>▶ Play it in your browser</b></a><br><sub>Chrome or Edge with WebGPU. The first load compiles the shaders on your GPU: a few seconds.</sub></p>

<p align="center">
<a href="#play-it">Run it locally</a> &nbsp;|&nbsp;
<a href="#three-modes">Three modes</a> &nbsp;|&nbsp;
<a href="#what-makes-it-feel-real">What makes it feel real</a> &nbsp;|&nbsp;
<a href="#what-works-what-is-approximate-what-is-missing">Status</a> &nbsp;|&nbsp;
<a href="https://github.com/lejrimostfa/infinitex">Infinitex</a>
</p>

## Three modes

The game opens on a title screen. Press 1, 2 or 3. While you read it, everything the three modes share is prepared, so the one you pick starts in about three seconds.

<table>
<tr>
<td width="33%"><img src="docs/captures/23-red-rival-hit.jpg" alt="A red rival hit on the torso, green paint on his jersey"></td>
<td width="33%"><img src="docs/captures/27-bigger-splats.jpg" alt="Splats of several colours on a plywood barricade at the target range"></td>
<td width="33%"><img src="docs/captures/village-overview.jpg" alt="The village street from above: the mayor's car, his house, his garage, the ditch"></td>
</tr>
<tr>
<td><b>Match</b><br>You against two rivals on a wooded field: inflatable bunkers, plywood barricades, a muddy lane. One hit and you are out. The rivals flank, take cover, peek and reload.</td>
<td><b>Target range</b><br>Boards from 6 to 25 m, two on a rail, one seen only through a slit. Every shot is measured from the centre. Nobody shoots back.</td>
<td><b>SPLAT!</b><br>A stealth comedy. You are a child with a washable marker and five minutes to paint the mayor's car and get home unseen. Climb, hide in hedges, crawl through the pipe under the road.</td>
</tr>
</table>

**Supermarket** (key 5, `?supermarket`): the first of the living levels, as a blockout of simple blocks. You against two rivals among seven aisles of shelves, freezers and tills. Shoppers, staff and a cell come next: see `docs/levels-plan.md`.

## What makes it feel real

<table>
<tr>
<td width="50%"><img src="docs/captures/reload-pour.jpg" alt="First-person reload: the left hand pours a pod of balls into the open hopper"></td>
<td width="50%"><img src="docs/captures/village-mayor.jpg" alt="The mayor at his door, behind his garden wall"></td>
</tr>
<tr>
<td><b>A hopper you can watch.</b> Each ball in it is simulated. The heap drains shot by shot, sloshes when you turn hard, and fills ball by ball when your other hand pours a pod in.</td>
<td><b>A neighbour who only knows what he perceives.</b> The mayor hears a shot with an error that grows with distance, finds the paint on his car, follows muddy footprints, chases what he sees and searches where he lost you.</td>
</tr>
<tr>
<td width="50%"><img src="docs/captures/village-in-the-pipe.jpg" alt="Lying prone inside the concrete pipe under the road"></td>
<td width="50%"><img src="docs/captures/14-green-balls-in-flight.jpg" alt="Paintballs in flight over the field, seen through the bodycam lens"></td>
</tr>
<tr>
<td><b>A body that moves like one.</b> Sprint, slide, vault, climb, jump, lean, crouch, crawl. Ladders, hedges to hide in, a car to crawl under, a pipe to crawl through.</td>
<td><b>Seen through an action camera.</b> A wide lens with its distortion, a sensor that clips and lifts, grain, a mask and a visor that fogs and takes paint. The camera never invents motion: every shake has a cause in the body.</td>
</tr>
</table>

- **Persistent paint and mud.** A splat is stamped into the surface's own texture, on its rest shape, so it stays right on a bent bunker or a moving body. Soap washes it off for real.
- **Real ballistics.** A .68 ball with drag, wind, dispersion and shot-to-shot speed. It breaks or bounces depending on the surface and the angle.
- **Procedural sound.** Impacts, footsteps on each surface, the hopper rattle, the referee's whistle, all synthesised, placed in space and muffled by cover.
- **Balls you hear.** A ball that passes whistles on the side it passed and runs from front to back along its line. Each ball has its own whistle, from its seed (`src/audio/mixWhizz.js`). A bounce ricochets off hard faces with a falling whine, thuds on soft ground. Twelve impact sounds, one a material, plus a visor and a body hit. A break pops, slaps, hisses and patters (`src/audio/voicesSplash.js`).
- **Tested.** Over 460 unit tests cover the simulation, the bots, the mayor, the hopper, the stamps and the sound mix.

## Play it

Online: **https://lejrimostfa.github.io/RocketSplatter/**. Every push to `main` rebuilds and republishes it (`.github/workflows/pages.yml`, about two minutes). Infinitex is taken at its `main` branch, so push Infinitex first when a game change needs new Infinitex code. A push to Infinitex alone does not rebuild the site: rerun the workflow from the Actions tab for that.


Status: the paint persistence proof is done and measured. The match, the range and the first SPLAT! outing run and were played by script, not yet tuned by players. Multiplayer and the indoor arena are not started. See [What works, what is approximate, what is missing](#what-works-what-is-approximate-what-is-missing).

### Run

Infinitex is read from the sibling checkout `../infinitex` (commit 08eeed2, unmodified). Nothing in Infinitex is changed.

```bash
npm install
npm run dev        # http://localhost:5321
npm test           # unit tests: simulation, bots, the mayor, hopper, audio mix, body, stamps, places
```

| Page | What it is |
|---|---|
| `/` | The title screen: three modes, by click or by the keys 1, 2, 3 (`docs/captures/title-screen.jpg`). While it shows, what every mode shares is prepared behind it. A choice then builds only its place, without reloading the page. |
| `/?match` | The outdoor slice against two rivals. `?stub` swaps the body for a capsule. |
| `/?range` | The target range: the same field with a few pieces of cover, eleven boards that fall when hit, and no rivals. |
| `/?village` | SPLAT!, the first outing: five minutes to put paint on the mayor's car and get home, in a village street on three levels, with the mayor about. See below. |
| `/?temple` | A match in the temple of Infinitex: the round baths, the U corridor and the gallery in one world, two rivals who start in the gallery. See below. |
| `/proof.html` | The technical proof: a plywood panel and an inflatable bunker, with the six checks of the brief on the right. |
| `/field.html` | A free camera over the field, no players. `?post` adds the mask and the visor. |

Keys are read by position, so the WASD cluster is ZQSD on an AZERTY board. Shift sprint, C crouch, C held one second prone, Q and E lean, C during a sprint slide (Alt or F too), Space vault, climb or jump, left mouse fire, right mouse or G sight along the marker, R reload. Escape stops the game and opens a pause menu: resume, new round, settings, change mode, and the controls (`src/game/pauseMenu.js`, unit tested). N, Tab and V still work for those who know them. The visor wipes itself after 5 s standing still, then every 6 s (`src/game/autoWipe.js`, unit tested). Crouch, prone and the sight are switches: they stay until the same key is pressed again or the player runs. A short press of C goes one step up, from prone to crouch and from crouch to standing. C pressed during a sprint is a slide, which ends crouched. A sprint into a low barrier vaults it without a key, and climbs a top the same way. Space vaults or climbs what the view faces at any speed, even standing against it, and jumps 40 cm when nothing is there. The match field has six low covers to vault, four walls and two crates from 0.9 to 1.1 m. The tall panels and the bunkers are not vaulted. In the vault the left hand plants on the top, the body lies on its side over it and the legs stretch out to the right, near level. A cover that can be vaulted has a yellow rubber bumper along its top edges, and the HUD says "Space: vault" when one is in reach. The tall panels are framed in grey steel and have no yellow. The edges of every board are really rounded, in the village too: a car more than a wall. Their Infinitex coordinates run on over the rounded top edges, so wood grain, brick and concrete show no hard line there (src/geo/roundedAtlasBox.js, Infinitex docs/edges.md, checked by tests/geo/edges.test.js). On the street the garden walls to vault wear a pale stone coping instead of the yellow bumper.

## What was verified in Infinitex

Read: `README.md`, `CLAUDE.md`, `src/index.js`, `src/core/states.js`, `states_soil.js`, `marks.js`, `lod.js`, `microshadow.js`, `slopelight.js`, `src/camera/stage.js`, `docs/performance.md`, the plastic, wood, woven and ground families, `demo/cubelist.js`.

- **API.** `createMaterial( preset, { coords, mask, base, colorMap } )` returns an object whose `.material` is a plain `MeshPhysicalNodeMaterial` (or the SSS one). `ix.set()` changes uniforms without a recompile. `coords` must be metres on the surface, same scale in u and v. Geometry needs tangents.
- **Requirements.** three r187 or later, `WebGPURenderer` (WebGL2 as a fallback), a reversed depth buffer for close views. MIT licence.
- **Composition.** There is no public hook for a custom layer. But the built material's `colorNode`, `normalNode`, `roughnessNode`, `clearcoatNode` are ordinary TSL nodes that can be replaced before the first render, and the helpers Infinitex uses for its own layers (`footprint`, `fadeIn`, `perturbNormal`, `surfaceGradient`, `valueNoise`, `voronoi`) are importable through the package's `./src/*` export. `mask` and `base` are an official way to put one matter beside another: the muddy lane uses them.
- **Limit found.** `wetness`, `muddy` and the other states are uniforms: one amount for the whole material. They cannot store a mark at one place. `buildMud` accepts a node as its amount, so a mud map could drive it, but it draws one fixed "hero" splash on every material whatever the amount. My first try also came out black: its `gate()` needs the coordinates and the footprint as `.toVar()` nodes and I had not passed them that way. Not retried, because of the hero splash. Carried mud is this project's own small layer.
- **Performance guidance followed.** Infinitex where the camera gets close (cover, mud, uniforms), cheap matter elsewhere (the soil under the grass, the blades, the trees). GPU cost is measured with batches of frames between two `onSubmittedWorkDone`, never with `requestAnimationFrame`.

No Infinitex modification was needed. The smallest useful extension, if one is wanted later: let `createMaterial` take node overrides for the state amounts, and make the hero splash of `buildMud` optional.

## The proof: persistent paint on rigid and deformable surfaces

### Technique

Surface-space accumulation, one small set of textures per paintable mesh (`src/paint`).

- **Storage.** Two render targets in the mesh's own UV space: pigment (RGBA8) and state (RGBA16F: time of the wet deposit, mud, ground pressed down, coverage). The UVs must not overlap, so a box gets an atlas (`geo/atlasBox.js`).
- **Stamp.** The mesh is rasterised with its UVs as positions. Each texel knows its REST position, and measures its 3D distance to the impact in the impact's tangent frame. So a splat keeps its shape across UV seams and on curved cover, and the deformation never enters the stamp. A facing test and a depth gate keep paint off the back of a thin panel.
- **Shape.** An irregular lobed core, thrown rays (longer forward when the ball grazes), up to ten satellite droplets, and drips that run down steep smooth faces as a short series of small stamps. Angle, speed and the surface's absorbency set the size, the stretch and the number of droplets. Everything derives from one seed, so two machines draw the same splat.
- **Display.** Coverage is stored soft (0.5 on the outline). The material thresholds it with noise in surface metres, so the outline is irregular and sharp far below the texel size. Up close the coverage is rebuilt with a cubic filter. Wet to dry comes from the stored time: nothing is updated per frame. The response depends on the surface: a glossy film with a raised rim that crazes when dry on vinyl, a half-soaked stain that follows the grain with a damp halo on plywood, a dye with no gloss on fabric, a dull mix on mud.
- **Deformation.** The bunker bends in the vertex stage (dents, bulge, sway). The same formula runs in JavaScript, so a ball that hits the bent surface is mapped back to the rest point by a short fixed-point cast (`hitDeformed`). A ball leans the top of an inflatable about 9 cm the way it flew, and the can rings at 1.6 Hz for about a second (`src/geo/bunker.js`, unit tested, `docs/captures/51-inflatable-bunker-sway.jpg`). Before, a hit moved it under 3 cm: invisible at play distance.
- **Why not the others.** Mesh decals are objects per impact, need re-projection on a bending mesh, and their count grows with the match. A world-space or triplanar accumulation does not follow a mesh that moves. Only UV-space storage carries over to skinned clothing, which is why the player body is one skinned mesh with an atlas.

### Checks, on the available hardware

Apple M1 Max, 32 GB, Chrome's WebGPU in the Claude desktop browser pane, 1536x1152. The pane was hidden during the runs, so timings are a little pessimistic. Other programs were using the GPU.

| Check of the brief | Result |
|---|---|
| 1. Two Infinitex materials, rigid and deformable | plywood (wood family) on the panel, PVC (plastic family) on the bunker |
| 2. Fire a paintball at each | real drag model, break or bounce from the impact model, 12 of 12 broke in the first run |
| 3. Localized irregular deposit with colour, coverage, wetness, roughness | yes, see the technique |
| 4. Move and deform, paint stays attached | numeric test, below |
| 5. Overlaps, lighting, distance, reset | 1 420 overlapping impacts, four lightings, 0.25 m to 24 m, reset wipes both layers |
| 6. Frame time and memory | below |

**Attachment test** (`proof.attach()`): twelve dots of 18 mm radius are stamped, then the bunker is moved, turned, dented and swayed through 24 poses, up to 18 cm off rest. For each pose the frame is read back. At the place where the JavaScript deformation says each dot is, the pixel must be pigment, and four points 11 mm outside the dot must be bare vinyl. Result: 228 of 228 centres and 912 of 912 ring points. Paint drift is under 11 mm in every pose. The first run of this test failed and exposed a real bug (the stamp was mirrored in V); it passes since the fix.

**Frame time** (GPU wall time per frame, best of 5 batches of 20):

| View | plain Infinitex | with the paint layer, empty | after 300 impacts |
|---|---|---|---|
| mid, 3.4 m | 4.1 ms | 3.9 ms | 4.1 ms |
| near, 0.25 m | 11.4 ms | 11.7 to 14.7 ms | 11.6 ms |
| far, 20 m | 1.3 ms | 1.4 to 1.7 ms | 1.4 ms |

The layer's cost is inside the noise of the measurement (about 0.5 ms, more on the near view). The near view is expensive because of the Infinitex plastic itself filling the screen, with or without paint. Impacts do not change the frame time.

**Stamp cost**: 0.6 to 0.75 ms per stamp (two passes), at most 6 per frame. Mips are rebuilt one texture per frame at most.

**Memory**: 24 MB for the two layers (1024x512 and 1024x1024, mips included), identical before and after 1 420 impacts. Renderer texture memory 86.5 MB before and after. Geometry count unchanged. JavaScript heap did not grow. No object is created per impact.

### Limits observed

- **Texel size.** 2.5 mm on the panel, 3.4 mm on the bunker. The outline is procedural below that, but a ray or a droplet thinner than about two texels is lost or thickened.
- **UV quality.** The technique needs non-overlapping UVs at a roughly uniform scale. On the bunker's dome the texels shrink in u.
- **One pigment per texel.** A new hit replaces the colour under it. Colours do not mix physically.
- **Drips** follow the tangent plane of the impact. Fine for 3 to 15 cm on these shapes, wrong on sharply curved cover.
- **Deformation mapping** assumes smooth, bounded bends. A fold or a self-contact would break the fixed-point cast.
- **Clothing** is covered by construction (rest-space stamps on a skinned mesh) and unit tested for the mapping, but the body is rigid segments: there is no cloth to stretch the paint.

## Budgets of persistent state

| Layer | Resolution | Texel | Memory |
|---|---|---|---|
| Ground, 18 x 28 m | 1024 x 2048 | 1.8 cm | 32 MB |
| Inflatable bunker, each of 3 | 1024 x 512 | 4.2 mm | 8 MB |
| Plywood wall or panel, each of 6 | up to 1024 x 1024 | 3.4 mm | 4 to 16 MB |
| Player uniform, each of 3 | up to 1024 x 1024 | 4 mm | 4 to 16 MB |
| Visor | 512 x 512 | | 4 MB |

Fixed for the match: 128 MB in the current slice (16 layers), set once at load. Partitioning is by object: each cover and each player has its own atlas, the ground has one map. Cleanup is the round reset. Distance detail is the mip chain. When the stamp queue is full, drip steps are dropped first; impacts, prints and furrows are kept.

## The outdoor slice, measured

Same machine, 1280x960, WebGPU, the view after the vault: 3.1 ms per frame for simulation, three bodies, paint, post and the mask (2.8 ms for the scene alone, 0.2 ms for the grass, about 0.2 ms for the lens and the visor). The three movers cost 0.02 ms. Memory: 120 MB of paint layers, 184 MB of textures in all, 65 shader programs. One view was measured, not a whole match. A close look at Infinitex vinyl cost 11 ms in the proof at 1536x1152: expect the same here with the face against a bunker.

Ambient occlusion (GTAO) and temporal anti-aliasing (TRAA) run on the scene pass before the lens (`src/render/scenePass.js`, `docs/captures/63-ambient-occlusion-and-traa.jpg`). Bunkers and walls sit on the ground, the grass and the trees look denser, and thin edges stop shimmering. TRAA replaces MSAA, so the pair costs little: 6.1 to 6.8 ms per frame on the range, 7.9 to 8.0 ms in the village (1280x960, whole frame, GPU). The occlusion alone costs about 1.5 ms. `?noao` and `?notaa` turn each one off, and the settings panel has an ambient occlusion slider. The cost: the asphalt and fine textures are a little softer. No ghosting was seen on a moving rival in a scripted run.

Then light and air (`docs/captures/64-shadows-haze-shafts-blur.jpg`):
- **Cascaded shadows** (`src/render/sky.js`, three cascades to 90 m). The firs now shade the whole field and the village street, not only the 30 m around the player. Each fir casts the shadow of its decimated version, drawn only by the shadow cameras (`SHADOW_LAYER`). The near cascade is redrawn every frame, the middle one every second frame, the far one every fourth.
- **Haze** (`sky.js`): far things take the colour of the sky behind them, 13 % at 50 m and 43 % at 100 m.
- **Sun shafts** (`src/render/sunShafts.js`): light streaks from the sky seen through branches toward the eye. They are worked out on screen, so they fade as the sun leaves the frame. A wall in front of the sun stops them.
- **Motion blur** (`scenePass.js`): a shutter open for half a frame. The hands, the marker and the hopper move with the camera, so they stay sharp.

All four cost about 1 ms per frame on the range and were within the noise in the village. The timings were noisy because other sessions were using the GPU: one run on the range read 15 ms and was not reproduced. Flags: `?nocsm`, `?nohaze`, `?noblur`. The settings panel has sliders for the sun shafts and the shutter.

The scripted acceptance run (`play the acceptance run` in the settings, or `game.demo()`) was played headless with fixed steps and checked by events and screenshots: sprint down the lane, hip slide of 2.5 m in the mud that stops behind the bunker, shoulder pressed into it (pressure 0.55, the bunker dents and recovers), 8 balls lobbed down the field, run to the low wall, vault. After it: 16 furrow segments, 30 footprints, 19 mud transfers (thigh, hip, shin of the slider, then the bunker it leaned on), visible from an outside camera. Rivals then eliminated the player with a valid hit and the round ended for their team.

## What works, what is approximate, what is missing

**Working, checked in the browser**
- Paint persistence on rigid and deformable cover, the ground and the visor. Reset per round.
- Finite-speed paintballs with drag, gravity, shot-to-shot variation and wind, drawn as shutter streaks. A ball is drawn wider than its 17 mm so it stays readable, and that width shrinks with distance: 12 render pixels at 5 m, 6 at 40 m and beyond (`src/game/ballSize.js`, unit tested). The shell is elastic (`src/game/ballShape.js`, unit tested): it leaves the barrel stretched by 30 % and rings at constant volume, a bounce sends it off flattened by up to half, and a ball that breaks flattens on the surface for 60 ms before only the mark is left. Break or bounce from normal speed and surface. Calibration sliders in the settings.
- Rules: valid hits, bounces, mask and marker options, elimination, round start, end and reset. One authority, deterministic for a given event stream (unit tested, every reason).
- Movement with momentum: walk, jog, sprint, crouch, prone, lean, hip slide and knee slide with cooldown, speed vault. Friction per surface (unit tested).
- Footprints pressed into soft ground, slide furrows with real depth in the lane, grass laid down, mud carried by soles and by the uniform, weaker marks left on cover.
- Standing behind a 1.5 m panel the marker on the sight is above its top (1.58 m), so the shot goes over it.
- Bodycam driven by the body, with stabilization and intensity settings. Marker lag, sprint carry, recoil. The lens stays out of cover.
- Looking down, the lens stays on the posed eye (`bodycam.js` BODY_REACH, unit tested; `docs/captures/look-down-against-wall-before-after.png`). At 72 degrees down the eye is 22 cm ahead of the body axis. The lens could follow it by 14 cm only, so it sat up to 9 cm behind the eye, inside the head, and the view saw the body from inside. Now it may follow by 30 cm: 1 mm off the eye at every pitch, against a panel or in the open, and inside no body part over a slide, a crouch walk or a lean.
- The firs around the field and the street are obstacles (`src/game/trunks.js`, unit tested; `docs/captures/tree-trunk-obstacle.png`). Each trunk is two stacked cylinders that follow the scanned bark: 8 to 14 cm in radius at the foot, off the tree's origin and leaning as the scan does, from under the ground into the crown. A body stops on it, the lens stays out of it and a ball breaks or bounces on it. The bots take no cover behind a tree, and the trees do not count when a bot guesses where the enemy starts. The stand-in trees (`?trees=off`) stand at the same spots.
- A ball leaves paint on a trunk (`src/game/treePaint.js`, unit tested; `docs/captures/tree-trunk-paint-front-back.jpg`). The firs share one bark texture, so the paint goes on a sleeve that hugs each trunk from the roots to 6 m and shows only where paint landed. Only the side facing the ball takes it. Two layers: the 14 firs nearest the nets at 6 mm a texel, the 42 others at 11 mm. Cost: 64 MB of paint layers, no frame time measured (1.75 ms with and without). A ball higher in the crown leaves nothing, and the stand-in trees take no paint.
- A sprint shakes the view as bodycam footage does (`bodycam.js` RUN_CAM, unit tested; `docs/captures/sprint-bodycam-strip.png`): a head bob lowest at each footfall, a shoulder swing in roll and yaw, a jolt toward the planted foot at each step, and the lowered marker bounces. Measured at 6.5 m/s, peak to peak: head 7 cm (1.7 before), roll 4.7 degrees (1.3), pitch 3.1 (1.6), yaw 2.7 (0.7). Nothing below a jog: a walk is unchanged. The stabilization setting softens the angles, the intensity setting scales all of it.
- Sighting: the marker comes up under the eye, canted so the hopper clears the view, the field of view narrows and the hand slows.
- Weight of the marker and of the body (`src/game/aimModel.js`, unit tested). The ball leaves along the bore, and the bore is off the line of sight by the marker's lag behind a turn, the breath, the steps, a tremor, arm fatigue on the sight and knocks. Posture sets the size of all of it. The hips trail the view and limit it: a prone body pivots slowly. Measured in the game, as the RMS error of the bore and what it means at 20 m (the marker's own dispersion is 0.2 degrees, 7 cm):

| Stance | Bore error | At 20 m |
|---|---|---|
| prone, on the sight | 0.05 deg | 2 cm |
| crouched, on the sight | 0.11 deg | 4 cm |
| standing, on the sight | 0.15 deg | 5 cm |
| leaning, on the sight | 0.22 deg | 8 cm |
| standing, marker at the ready | 0.32 deg | 11 cm |
| walking, on the sight | 0.40 deg | 14 cm |
| out of breath, standing, on the sight | 0.79 deg | 28 cm |
| jogging, marker at the ready | 1.06 deg | 37 cm |

  A turn of 170 degrees per second leaves the marker 10.6 degrees behind at the ready and 3.7 on the sight.
- Mask: frame, auto exposure, sun flare when the sun is in view and unblocked, scratches and dust lit by the sun, paint on the visor, wiping.
- Water on the visor (`src/game/visorWater.js`, unit tested; `visorWaterView.js`; `docs/captures/visor-fog-drops-before-after.mp4`). The fog follows the breath: it builds over a sprint, puffs with each breath out, thicker at the sides and the bottom, and clears over about 30 s at rest. Where it is thick it gathers into drops that grow, merge and run down, clearing a trail that fogs over again. Through each drop the scene shows upside down, with a dark rim, a highlight and a bright crescent below. The wipe pushes the drops off. About 0.9 ms a frame at 1600x900 (`tools/perf/visorWaterCost.mjs`).
- The mask's frame in 3D, a test (`src/game/maskFrame.js`, `maskSway.js`, unit tested; `docs/captures/82-mask-frame-flat-before.jpg`, `82-mask-frame-3d-match.jpg`, `82-mask-frame-3d-supermarket.jpg`). The flat black frame of the post pass is replaced by a mesh 6 cm in front of the camera: the flat frame's own outline with an opening 6 % smaller, a rounded lip, then a wall that widens toward the eye. Black plastic with a varnish, in the scene, so it takes the sun, the shadows and the sky's reflection, and it goes through the lens with the picture. It follows the head with five damped springs (7 Hz): 3.5 thousandths of a radian late at the start and at the end of a turn of 4 rad/s, at most 1.5 mm on a landing. 60 frames a second with the flat frame and with this one, in headless Chrome. Not in the temple, whose picture has no visor. Settings, Camera, "mask frame in 3D" goes back to the flat one.
- Lens of a body camera (`src/game/lens.js`, unit tested), one setting from wide (0) to fisheye (1). At 0.25: about 106 degrees across at 16:9, a clear barrel. Default 0.85: about 128 degrees, the corners just outside the image circle. At 1: about 133 degrees, corners outside the image circle, smeared edges. Colour fringes and softness grow toward the edge. Depth of field: the focus settles on what the view points at, near things blur over what is behind them, the far field stays sharp. The aim dot and the sun flare pass through the same distortion. Cost of the width, measured with `tools/perf/lensCost.mjs` (1600x900, whole frame on the GPU, six headings, alternating batches, a busy machine): in the supermarket 6.2 ms at 0.25 and 6.3 ms at 0.85, inside the noise; on the field 8.7 ms at 0.25 and 7.9 ms at 0.85. The wider view costs nothing measurable.
- Sensor (`src/game/sensor.js`): digital sharpening, colour at a lower resolution than brightness, highlights that clip channel by channel, blacks lifted, colours washed by a fifth, a haze when much of the frame is past what the sensor holds. Captures before and after in `docs/look/`.
- Leaning on cover (`src/game/brace.js`, unit tested): pushing into an obstacle braces the body, and the brace holds after the key is released while the body rests there. It halves the bore error, keeps an inflatable dented (7.4 cm while pushing, 3.1 cm at rest) and gives one thud in the voice of the surface. Walking off ends it.
- Firing from cover (`src/game/markerClearance.js`, unit tested). The marker is drawn back, then lowered, by how far it would stand in cover, tested along the marker itself from stock to muzzle. So a marker leaned past the edge of a panel is free while the body is behind it. If cover is still between the body and the muzzle at the shot, the ball breaks on it, on the shooter's side. The ball is a sphere of 17.3 mm in the simulation and does not pass a gap narrower than itself. The field has a firing slit of 12 cm between two tall panels (`SLIT` in `field.js`). Measured by script, six or eight balls each time:

| Position | Result |
|---|---|
| crouched 50 to 90 cm behind a panel, facing it | muzzle held 8 to 9 cm short of the panel, every ball breaks on the near side or on the ground at the feet |
| crouched 35 cm inside a panel edge, no lean | marker lowered, every ball breaks on the ground at the feet |
| same, leaning out | sight granted, every ball passes |
| slit, crouched 1.4 m back, eye in line | every ball breaks on the right panel: the bore is 11 cm right of the eye |
| slit, crouched, leaning to it, 1.4 m or 0.5 m back | every ball passes. At 0.5 m the barrel is through the slit |
| slit, standing on the sight, eye in line | every ball passes: standing, the bore is under the eye |

- The body's footprint follows the posture (`src/sim/moveCollide.js`, unit tested). Standing it reaches 46 cm ahead of the body axis, for the arms that hold the marker out, and 30 cm behind. Crouched it reaches 48 cm ahead, for the knees. Prone it runs from 1.13 m behind to 72 cm ahead, along the line of the hips. A full lean adds 10 cm on its side, for the head and the hand. Measured on the skinned body pushed into a bunker, a low wall and a barricade, 60 cases of posture, facing and lean: nothing enters the cover, except 2 cm of an arm over the top edge of a 1.5 m barricade when leaning left. Before, a standing body put its left arm 14 cm into a bunker and a prone body backed its feet 8 cm into a wall. Pressed into a thin panel, measured on the posed body: crouched, the knees touch the panel and the head, arms and marker stop 2 to 5 cm short. Prone, the arms stop 2 cm short and the head 7 cm. Standing, everything stops 4 cm short or more.
- Two bots using the same mover and marker, with line of sight, cover, reaction time and aim error. They bring the marker up on the sight once they face a target (within 15 degrees) at a walk at most, not while still turning or at a jog. Seen from outside, a bot's sight is its own (`markerModel.js` BOT_SIGHT, `docs/captures/bot-sight-before-after.png`): the marker canted 30 degrees instead of the player's 66, the bore 8 cm under the eye instead of 12, and the head tipped and rolled onto the stock. The player's view keeps its own hold. Every body's elbows bend round cover instead of through it (`markerClearance.js` createReachTest, `docs/captures/bot-elbow-wall-before-after.png`): the elbow search adds the elbow's depth in cover to its cost, only when cover stands within an arm, 0.02 ms a frame in the open, 0.3 ms with a bot at a wall. They hold fire while their own cover is in front of the muzzle or in the first 1.5 m of the ball's way. Over eight rounds none of their 49 balls broke on their own cover. Before these rules they fired through their bunkers.
- Bots differ from one another (`src/ai/temperament.js`). Each one gets a temperament in turn: cautious, bold, coward, steady. Skill says how well a bot aims. Temperament says what it chooses. They have ways out of a fight (`botEvade.js`, `botEscapes.js`, `hideUnder.js`, unit tested):
  - Fall back to cover farther from the threat when outnumbered, hit, or short of paint. Then reload in cover.
  - Dodge a ball that passed close: a strafe square to its flight on the free side, a drop flat, or a slide when already running.
  - Ambush: hold behind cover, then come out at its edge with the marker up on where the enemy was, and wait for him.
  - Hide under a parked car or the truck (the supermarket car park): crawl in from the side away from the threat, lie and fire from under it, crawl out after 6 to 14 s or when an enemy comes within 3.5 m.
  - Proof: `docs/captures/bots-*-before-after.mp4`, filmed with `tools/motion/bots.mjs` and `tools/motion/sideBySide.py` (left before, right after, each side's sound in its own ear). `BOT_CLASSIC` in `botParams.js` turns all of it off.
- Three levels for the rivals (`src/game/botSkill.js`, `rivals` in the settings): `hard` is the bots' own limits, `normal` (the default) reacts in 0.7 to 1.4 s instead of 0.25 to 0.55 and aims 2.5 times wider, `easy` is slower and wider again. Against a player standing still in the open, over four rounds each: 9 s to be eliminated on `hard`, 19 s or more on `normal` with one round of four survived. Too few rounds to tell `easy` from `normal` by that measure.
- Target range (`src/game/range.js`, unit tested): white boards with a ring every 5 cm. A board that is hit falls on its back and is out of play. Seven places at 6 to 25 m from the spawn hold four standing boards: when one falls, another rises at a free place. Two boards slide on a rail, at 7 m and at 17 m, and come back after a fall. One board is seen only through the slit, one only by leaning past the barricade. Each ball of the player that lands on a standing board is scored: distance of the shot, and how far from the centre it landed. A board rises clean. R starts over. Fired by script, crouched on the sight: a board at 8 m and the mover at 7 m, led by its speed, each fell to the first ball, 8 and 6 cm off centre.
- The marker (`src/game/markerModel.js`) carries its load in a smoked hopper (`src/game/hopperModel.js`): one drawn ball per ball counted, 200 when full. They are glossy shells, and each is shaded by its neighbours, dark where it touches the heap and lit where it faces the open. A ball in flight is glossy too, shaded by hand so that full sun does not burn its colour to white.
- Paint carried (`src/game/ammo.js`, unit tested): a hopper of 200 balls and three pods of 140. A shot takes one ball. An empty hopper only clicks. R loads a pod in 3.2 s, in five phases: the left hand fetches a pod from the pack, the lid opens, the balls pour at 90 a second and the count rises ball by ball, the lid shuts, the hand goes back. The marker cannot fire or come on the sight meanwhile. A sprint, a slide or a vault cuts the reload short: the balls already poured stay in the hopper. The rivals carry the same paint and reload when empty. On the range the pods never run out. Checked by script: 10 balls left gave 10 shots then clicks, a reload gave 140 balls and left 2 pods, a rival emptied by hand reloaded on its own.
- The balls in the hopper are simulated (`src/game/hopperSim.js` with its parts `hopperParams.js`, `hopperFrame.js`, `hopperStep.js`, `hopperGrid.js` and `hopperSettle.js`, unit tested; `src/game/hopper.js` wires it). Position based dynamics in the frame of the shell, 4 substeps a frame, a neighbour grid, a heap that sleeps when still. A shot removes the ball at the feed neck and the heap above settles. A poured ball enters under the lid and falls on the heap. The shell moves with the marker and the balls keep their own motion: a hard start, a stop, a fast turn or a tilt throws the heap against the wall, and a knock over 0.5 m/s makes a rattle. Each ball keeps its colour as the heap moves. Measured in the game: the top of the heap goes from 48 mm above the centre at 200 balls to 12 mm at 56. A turn at 8 rad/s gives a knock of 2.3 m/s, then the heap is at rest again within 1.5 s. A walk gives 0.1 m/s. Cost for one hopper: under 0.05 ms a frame at rest, 0.13 to 0.18 ms when it moves.
- Loading is seen by the player who loads (`src/game/reloadAnim.js`, unit tested; `docs/captures/reload-pour.jpg`): the marker comes off the shoulder and up in front of the chest, the lid flips open to the right, the left hand comes round from the pack with a clear pod of 140 balls, the forearm rolls and the pod empties while the hopper fills. The empty pod is dropped and lies on the ground for 8 s. The rivals load with the same gesture (`docs/captures/reload-rival.jpg`).
- The loading arm stays anatomical (`src/game/armTwist.js`, unit tested; `docs/captures/50-reload-arm-before-after.jpg`). The hand grips the pod from the side the arm comes from, as it holds a bottle, so tipping it is a roll of the forearm. The elbow is chosen on the arm's reach circle for a straight, untwisted wrist, and moves from frame to frame without jumping. Both arm bones take their roll from the elbow's hinge, and the forearm takes half of the hand's roll. Measured over a reload: wrist twist 57 degrees at most (170 before), wrist bend 36 degrees through the pour (95 before).
- The left hand holds the foregrip like a real hand (`markerModel.js` foregrip, `mannequin.js`, unit tested; `docs/captures/52-left-hand-grip-before-after.jpg`). The foregrip is a post: the hand turns round it, and tips along it a little, to face the forearm coming from the shoulder. The elbow is chosen on the reach circle as for loading, but a raised elbow costs, so the arm hangs. Measured on 24 holds (stand, lean, crouch, prone, 40 degrees up, level and down, sighting or not): left wrist bend 65 degrees at most (120 before), 24 on average (70 before). Over a reload, frames with more than 70 degrees of wrist rotation fell from 248 of 300 to 36, and the wrist at rest after it from 87 to 33 degrees.
- The right hand settles on the trigger grip the same way (`markerModel.js` grip, unit tested; `docs/captures/53-right-hand-grip-before-after.jpg`). It turns less round its post, 23 degrees at most, so the index stays on the trigger. Its elbow is chosen with the same cost on a raised elbow. The marker does not move: the view is unchanged. Measured on the same 24 holds: right wrist bend 62 degrees at most (98 before), 36 on average (53 before), wrist twist 27 degrees at most (91 before), and the elbow always hangs. In the game, the wrist's whole rotation at the hip, sighting and sighting low: 47, 45 and 51 degrees (73, 75 and 100 before).
- The view tilts 54 degrees down at most. Further down, the camera was inside the collar of the player's own body.
- Ten paint colours, shared by everyone (`src/game/teams.js`, unit tested): green, turquoise, blue, violet, lime, red, orange, yellow, pink and coral. Each ball takes one of them, in flight, in its mark and in the hopper. The colour says nothing about the side: hits are decided by the shooter's id.
- A shot has the colour of the ball it takes from the hopper (`src/game/hopperPaint.js`, unit tested). A round starts with a mixed hopper. A pod holds one colour, and each pod its own. So after a reload the old balls still in the heap come out in their colours, among the new ones, and then every shot is the pod's colour.
- The mouse is captured on the first click. Where the window refuses it (an embedded browser pane), the game plays with a free mouse and says so.
- Elimination banner and a minimal HUD, with the keys for the sight, the lean and the crouch at the bottom of the screen.
- The camera's data on the picture, top right, as in the trailer, with what the player needs in the same block (`src/game/camOsd.js`, words and clock in `camOsdText.js`, unit tested). Line 1: a blinking REC, the unit, the date and the real clock. Line 2: the time played in the round (T+), the time left, the frames a second. Line 3: the scores, best first, the local player in yellow. Line 4: the picture's height. Under the block, the body of the elements mode (`bodyChartDraw.js`) comes up only when the local player is hit, and goes after a few seconds: the painted cells and the share in the elements mode, the part that was hit in the others (`docs/captures/78-camera-data-score-and-hit.jpg`, `79-camera-data-elements-body.jpg`). Paused, it says STBY and T+ stops. While it is on, the old score board, the old body panel, the scores over the territory map and the frames a second of the debug lines are hidden. Settings, Camera, "camera data" turns it off and brings them back.
- The interface as a camera's screen shows it (`src/game/camFx.js`, unit tested; `docs/captures/81-interface-camera-screen.jpg` and its close view). Everything drawn over the picture gets a mosaic of 3 px cells mixed into the text, a red and cyan fringe (1.1 px on the panels at the left and right edges, 0.45 px in the middle), and a glitch every 3 to 9 s and at each hit on the local player: the interface jumps 2 to 5 px sideways for 70 to 180 ms and its fringe triples. It is CSS on the interface only, the game's picture is not touched: 60 frames a second with and without, measured twice in headless Chrome. Settings, Camera, "interface glitch" sets the amount, 0 turns it off.

**Approximations**
- The body is a generated character (`assets/generated/paintballer`, Meshy: 35 credits and one OpenAI image) drawn on the game's own 18 bones (`src/game/paintballer.js`, `src/game/skinFit.js`, unit tested). The poser and the two-bone IK still make every pose: no animation clip is played. Each of the character's 24 joints rides the logical bone it stands for, with its fit as bind matrix, so the skin goes in one step from its modelled pose to the pose of the frame. `?mannequin` brings back the tubes.
  - Meshy modelled the right arm pointing forward and its rig lost it. The loader keeps the left half and copies it across the spine. So the body is exactly symmetric, and the two halves show the same texels of the colour texture.
  - The game's arms are the character's own: shoulder joints 18.8 cm from the middle and 1.437 m up, upper arm 24 cm, forearm 25 cm, measured on its rig at the game's scale (`mannequinGeometry.js`). So the fit does not stretch them. It still stretches the thigh by 17 % and the shin by 6 %, and shortens the spine by 4 %. The grips were laid out for the old, longer arms. So a hand that cannot reach its grip brings its shoulder toward it first, as the shoulder blade does, by up to 10 cm (`mannequin.js`, unit tested). Holding 40 degrees up or down, sighting or leaning, the left shoulder comes 5 to 9 cm forward. Checked in the game on 13 holds (ready, sight looking up and down, walk, sprint, crouch, both leans, prone, reload): both hands on their grips, 0 cm off. At 57 degrees, leaning and sighting, the left hand can still miss by up to 1.4 cm.
  - The rig has no finger bones and the hands were modelled open. The loader curls the fingers once, along an arc toward the palm, and rolls each hand so its palm faces the grip (`src/game/skinHands.js`, unit tested). So the hands are closed on the grips, and they stay closed: a hand planted on a wall is a fist, and the trigger finger does not move.
  - The hit capsules are still those of the mannequin. They were not refitted to the new surface.
- Bodies move less like machines (`docs/captures/motion-before-after.mp4`, filmed on the game clock by `tools/motion/shots.mjs`, before on the left, after on the right, with the game's sound). Every pose is still computed, no clip was added and nothing was paid for. What changed:
  - A rival's hips trail its aim, as the player's trail the view (`aimModel.js` `trailHips`). The chest and head turn first. Before, the whole body turned with the aim as one block. The supermarket staff do the same.
  - Standing or crouching still, the feet stay planted on the ground in world space and step when the hips have turned or shifted too far (`mannequinFeet.js`, unit tested). A turn on the spot is now made of steps.
  - The marker goes to the sprint carry and back to the shoulder on a damped spring (`mannequinIK.js` `damp`). Before, it followed the raw speed and snapped when the sprint ended.
  - Seen from outside, the trunk walks: the hips swing over the standing foot, the hip of the swinging leg drops, the shoulders turn back against the hips. A body at rest breathes and shifts its weight. A rival's marker rides its steps. The player's own body keeps only the turns, so the view does not move.
  - Standing to lying and back go through the crouch, and the three postures blend on eased weights. A body seen from outside eases its eye height in and out. The player's own eye is still the mover's.
  - The vault: the right leg goes over first and reaches for the ground while the left one is still crossing. Before, both legs tucked together and the body hung in one pose.
  - Clip-driven people (mayor, cop, folk) turn after their gaze on a damped spring, the head and spine lead, and the Walk clip is mixed in while they turn on the spot, so the feet step (`villagerMotion.js`). Idle, Walk and Run are mixed by weight, with no cut at a speed threshold. The folk speed up and slow down into their stops (`ai/folk.js`). The crowd's blocks come round to a new way instead of snapping.
  - Not done: no new clips (turn in place, sudden stop). They exist in Meshy's library at 3 credits per clip and per character. Feet still slide a little under a clip played far from its pace. Not played by hand.
  - Paint and mud land on it: a hit on the posed body finds its place on the modelled surface through a BVH. Checked on one rival: five balls, marks on the torso, the knee and the arm.
  - The rivals are told apart by their clothes: a bright red jersey (the green one with red and green swapped where green leads) and sand trousers where ours are charcoal.
  - The Meshy rig ran the spine along the skin of the chest, 12 cm ahead of the middle of the trunk, and the leg joints 7 cm ahead of the legs. Fitted as they were, the trunk stood behind its own shoulders, which read as huge shoulders and a thin waist. The loader puts these joints back in the middle of their limb before the fit (`centreJoints`).
  - The two halves share every point of the middle seam with the same weights, so the body does not open when it is posed.
  - Measured against the Meshy model, front view, at rest. Before (`docs/captures/31-silhouettes-game-vs-meshy.png`): chest, waist and hips matched within 2 cm, but the game's skeleton put the shoulders 3 cm higher and 3 cm wider and the hands 12 cm lower (upper arm 30 cm against 24). So the shoulders read square and raised, and the arms long. After (`32-silhouettes-after-fix.png`, `33-game-vs-meshy-after-fix.png`): shoulders and hands where the model has them. Still different: at rest the arms hang 10 degrees out where the model's hang 17, and the feet stand 7 cm closer together.
  - Not used: the Walk and Run clips that come with the rig, and the free clip library.
- The bunker is a bounded deformation (dents, bulge, sway), not a soft body. The simulation collides with its rest shape.
- The footprint of the body is a row of circles along the line of the hips, plus one for a lean. It is a plan shape: it does not know the height of each limb.
- A marker kept out of cover at close range ends up near vertical, stock up beside the head. It stays on the right side of the cover, the pose is stiff.
- The marker is kept out of cover as a line 3 cm thick. The hands and the hopper are not tested: at a 12 cm slit the left hand goes through with the barrel.
- The lean moves the camera 28 cm. The posed head moves 17 to 28 cm with the posture, and the bots assume 35 cm.
- A ball that clips the edge of a panel breaks, but its paint mark can be missing: the stamp looks for the surface along the flight line.
- Grown shapes stand for the ball's size, so the corners of a box are square by 9 mm.
- The ground layer is 1.8 cm per texel: a footprint reads as a sole-sized print without tread.
- Mud lane: Infinitex's mud is a drying, cracked mud. A churned wet lane would need its own mode.
- Sky: a photographed sky (Poly Haven `meadow_2`, CC0) is the picture behind the scene and the light of the scene. `tools/bakeSky.py` turns the HDRI into two JPGs that hold radiance (3 MB and 60 KB) and scales it to the level of the analytic sky. The sun takes its height in the picture, 27 degrees, and the picture turns so the two suns agree. `?sky=off` keeps the analytic sky.
- Woodland: 56 real firs (Poly Haven `fir_tree_01`, CC0, three scanned trees), exported by `tools/exportTrees.py` into one 15 MB file. The 14 nearest the nets use the 30 to 70 thousand triangle models and cast shadows, the others a decimated copy. 1.36 million triangles in all, about 0.95 ms per frame at 1600x900. `?trees=off` keeps the stand-in trees. Layout unit tested (`src/game/trees.js`).
- Ground beyond the nets (`src/game/outerGround.js`, unit tested): one sheet out to 130 m, with a hole for the field. Two photographed grounds (Poly Haven `leafy_grass` and `forrest_ground_03`, CC0, `tools/bakeGround.py`): grass with dead leaves in the open, fir needles in the belt of trees and at the foot of each fir. Each photo is read twice, turned, so it does not repeat. The far trees, which cast no real shadow, paint a soft shade on it.
- On the field the same grass photo is the soil between the blades, and it gives the blades their patches. The ground and the blades are darker around the foot of cover (`src/game/wear.js`).
- Understory (`src/game/understory.js`, unit tested): 170 ferns, 46 dead branches and 5 logs beyond the nets (Poly Haven `fern_02`, `dry_branches_medium_01`, `dead_tree_trunk`, CC0, `tools/exportUnderstory.py`), 2 MB, 0.37 million triangles. Ground and understory together cost about 0.1 ms per frame. `?ground=off` removes both.
- Wear on cover (`src/game/wear.js`), under the paint layer: mud thrown up at the foot, dust on the dome of a bunker, rain streaks, darker and shinier welds between gores, colours faded by a fifth.
- Sources are fetched by `tools/fetchPolyhaven.py` into `assets/source/` (510 MB, not committed). What the game loads is in `public/` (29 MB).
- Wear states of Infinitex (updated to its version of 2026-11-29): the vinyl bunkers are `scratched`, vertical scuffs from bodies sliding on them; the plywood is `streaked`, grime with the tracks the rain washed in it. The marker is made of Infinitex matters shared by every marker: a dark bead-blasted housing and black rubber grips, both `fingerprinted`, and a brushed steel air bottle, `pitted`. Its smoked hopper stays a plain see-through material. The prints are seen by their gloss, so they show only when the light catches them. The cost of these matters is not measured: timing is not reliable in the embedded browser.
- Nets and grass blades are simple geometry, not Infinitex. The netting is a pattern that turns into a veil of its mean cover where its mesh is finer than a pixel, so it does not beat against the pixel grid.
- Paintballs are drawn larger than life (never under about ten pixels wide) and as shutter streaks, for readability.
- Splats are drawn 1.8 times the size of a real break, so a hit reads at range: about 30 to 45 cm with its rays on a panel. `splash size` in the settings brings it back to 1.
- Exposure adapts from 64 points of the lower two thirds of the frame. The grade is the tone curve, then the sensor's curve. No LUT.
- The lens and the sensor stay in the one post pass. Next to the old pass in the same page (1600x900, a busy machine, alternating batches) they cost 0.6 to 1.1 ms more per frame. A bloom pass for the haze cost 3 to 7 ms, so the haze is metered with the exposure instead.

**Loading**

The load is split in two (`src/game/boot.js`, `prepare.js`, `main.js` `play`). Behind the title screen: the renderer, the photographed sky and grounds, the wood beyond the field, the ground beyond it with its ferns in both versions (the field's has the muddy lane running on, the street's has none; the choice keeps one), the generated body, the visor and the lens, and the shaders of all that plus a body of each team with its marker and hopper (stand-ins, removed once compiled). After the choice: the place, its players, and the shaders of its own cover and ground. Each step is timed in `window.bootTimes` and printed in the console.

A shader compiled on the player's GPU cannot be shipped ready: it belongs to that GPU and its driver. So the work is moved to a time the player does not wait for, not removed.

Measured in headless Chrome with WebGPU on this machine (busy, load average 14), from the choice to a playable frame, three fresh browsers each, medians: match 8.0 s before, 3.1 s after; target range 6.9 s and 3.4 s; SPLAT! 4.4 s and 2.8 s. The title is ready after 1.0 to 2.1 s. What is left after the choice is mostly the compile of the place's own Infinitex materials and the first frame. Compiling one piece of each kind of cover behind the title was tried: it did not make the same kind faster after the choice, since each material builds its own shader, and it cost 2.5 to 4.5 s, so it was dropped.

**Not verified**
- Loading and the hopper's balls: checked by script and on still frames, in first person and from outside. Nobody has watched them in motion with mouse and keyboard yet. Known limits of the heap: a poured ball can stay perched on another until the next jolt, and a fast pour onto a nearly full heap packs loose, then shifts a millimetre or two when it falls asleep.
- Sound: unit tested and rendered offline by its author, never heard by a person in the game. Two reels were left in the session scratchpad.
- Play by a human with mouse and keyboard: every check above was scripted. Feel, bot difficulty and motion comfort are untuned.
- Poses seen only in a few screenshots: prone, crawl, knee slide, the hands on the grips.
- The sun now stands behind the home side (azimuth 25, height 27 degrees). The away side looks toward it. Not play tested for fairness.
- The firs do not move in the wind, and no one walked close to one: bark and needles were only seen from the field.
- The painted shade of the far trees is fixed at load for the sun of the sky's picture. Ferns and branches do not move in the wind. The blades stop at the nets: beyond them the grass is a photo on a flat sheet.
- The wear on cover was seen on one bunker and four panels from two metres, on stills.
- The look of the lens and the sensor was judged on six stills against two reference frames, never in motion and never by a player. The cost above is from a hidden browser pane with other work on the GPU.
- WebGL2 fallback (`?webgl`), other GPUs, other browsers.
- Wet to dry over minutes, and long matches.

**The temple (`/?temple`), first version, 2026-11-30**

The temple of the sibling project Infinitex (`../infinitex/temple.html`) as a match: the round baths (44 m, a pool with a fountain), the corridor of 83 m in a U, and the gallery (26 m square, a shallow basin, a ramp on the east wall). Captures: `docs/captures/temple-baths.jpg`, `temple-corridor.jpg`, `temple-gallery.jpg`, `temple-paint.jpg`.

- Drawn by the Infinitex demo's own code, unmodified, through the alias `infinitex/demo/*` (`src/game/templeView.js`, `templePieces.js`). Lighter than the demo: one world instead of two, the matters without their micro relief octaves (`micro: 0`) and without their worn states, no light bake, no tank, whale, statues, paintings, beams, dust, mobile, reflection probe or doors. A room is hidden while the corridor's curve hides it.
- Lit by the game's own sun and sky only, as a first try. The halls read darker and bluer than the demo. If that look is refused, the next step is the Infinitex vertex bake on the lighter scene.
- Simulation (`src/game/temple.js`, `templeArch.js`, `templeRamp.js`, `templeFrame.js`): 374 colliders, 26 pieces of cover, the first three flights of the ramp walkable to 14 m, a pool curb raised to 0.46 m so it can be vaulted, and a ledge under the water to climb out by (neither is in the demo, both are drawn). Surfaces `stone` and `water`: a ball in water never breaks.
- Bots route through waypoints when a wall stands between them and their goal (`src/ai/waypoints.js`). Checked by script: both rivals leave the gallery, take the corridor and come down to the baths in about 30 s.
- Paint: one floor layer seen from above, and a layer per wall, column and fitting on UVs packed for paint (`src/geo/packCharts.js`), 5 cm texels. 123 MB of paint for the temple. Checked by script: splats on a column base and on the floor.
- Not verified: played with mouse and keyboard, frame time, the look in a visible window (captures come from headless Chrome).

**SPLAT!, the village street (first step)**

The third mode is a stealth comedy about a prankster in a village. Its design asks for a first street before anything else. Built so far: the place, the ways to move in it, and a first outing with one inhabitant and two kinds of ball.

- The street (`src/game/village.js`, unit tested; `docs/captures/village-overview.jpg`): a cambered road, a raised pavement, the mayor's garden wall with a gate, his house, his garage, his car by the kerb, a wheeled bin, a drainage ditch 1.4 m deep with a muddy floor, the slab of a drive over it, a culvert, the neighbour's house, a shed and a crate. `field.js` serves it in place of the paintball field (`useSite`), so ground, grass, marks, paint and sound read it through the same functions.
- Three levels (`src/sim/moveSupport.js`, `moveClimb.js`, `moveShape.js`, `world-support.js`, unit tested). A collider flagged `walkable` has a top to stand on. A step up to 0.3 m is taken by itself. Space climbs onto a top up to 1.35 m above the feet. Walking off an edge is a fall. A layer blocks a body only where it overlaps it, so a crouched body passes under the slab and only a prone one under the culvert. Standing up under a ceiling is refused.
- Checked in the game by script: from the garden, Space climbs the bin (feet at 1.11 m), then the garage roof (2.45 m) (`docs/captures/village-from-garage-roof.jpg`). Walking off the roof lands in the street. In the ditch a standing body stops at the slab, a crouched one passes, stops at the culvert, and a prone one passes. The ditch is closed at both ends.
- The prankster is a child (`players.js`, `CHILD` 0.76): the same body at 1.37 m, eye at 1.28 m (`docs/captures/village-child.jpg`). The capsule, the eye and the room each posture needs shrink with it. Its reach does not. The other modes keep the adult.
- More routes (`src/sim/moveJump.js`, `moveLadder.js`, `moveLadderFrame.js`, `moveHide.js`, unit tested). Space climbs if it can, else vaults, else jumps: 0.4 m high at any speed, about 3.7 m far at a sprint, enough for the ditch. A cooldown after the landing stops hopping. A ladder (`ladder`) is taken by walking into its foot: forward goes up, backward down, Space or crouch lets go, and the top steps onto the roof. Walking off the roof over a ladder takes hold of it. A hedge (`passable`) lets a body in at about half speed, sets `state.hidden`, rustles, and still stops a ball and a line of sight.
- Weightless (`src/sim/moveFloat.js`, unit tested, off by default). `mover.float( true, kick )` turns gravity off: `state.mode` becomes `'float'`, momentum is kept, the move keys push along the view (with its pitch) only while a surface is within `floatReach` (0.6 m), a hit bounces softly (`floatBounce`) and a hard one damps the rest (`floatGlide`), crouch curls the body with the head kept in place. The ceiling is `world.ceilingAt( x, z )` (a new optional `createWorld` option) or a walkable layer overhead. `mover.float( false )` hands the body to the air mode: it falls and lands. Emits `floatHit`. The mannequin has a matching `float` family: legs loose and bent, slow drift, a curl. Used by ORBITERR when its artificial gravity fails.
- New places for them: ladders against the garage and the shed, three hedges, a pipe under the road from the ditch to a pit in the mayor's garden (prone only, `docs/captures/village-in-the-pipe.jpg`), and the mayor's car is now a tall 4x4 with 0.5 m under it (prone only, `docs/captures/village-under-the-car.jpg`).
- Checked in the game by script: the jump leaves the ground and lands. The ladder ends on the garage roof. The hedge sets and clears the hidden state and rustles. A prone child passes under the car and a crouched one stops at it. A prone child goes through the pipe and out of the pit. The camera is no longer pushed sideways when the body is under a layer.
- Crawling is plainly prone only, and the walls hold (`village.js`, `sim/moveSupport.js` liftsIntoLayer, `sim/moveCollide.js` axisCrossed, `vaultHint.js` crawlAhead; unit tested in `tests/game/villageCrawl.test.js`; `docs/captures/village-pipe-crawl.jpg`). The pipe had 0.70 m free and the culvert 0.65 m, just under the 0.72 m a crouched child needs: nothing said which one fits. Now 0.55 m and 0.50 m, and the HUD says "Hold C: lie down to crawl under" in front of the pipe, the culvert and the car. The pipe is a round tube 0.6 m wide, its top on the underside of the road. Before, its top was 18 cm above where the head stopped. Three ways through a wall are closed. The trench's sides were only the ground's slope: a prone body pushing sideways climbed them and came out on the road. Rising ground under a layer is now a wall, and two walls line the pipe. A long prone body swinging round, in the pipe or beside a garden wall, put its feet past the middle of the wall and the push out threw it to the other side. Now the body's axis never crosses a collider in a step: the step is taken back and the hips keep their heading, so the view stops turning there.
- The pipe is entered flat (`village.js`, `villageProps.js`; `docs/captures/village-pipe-headwalls.jpg`). Its mouth sat halfway up the bank of the ditch, 0.6 m above the floor, with the road's cover hanging over the bank and the earth of the trench poking into the tube. Now the pipe's floor is level with the floor of the ditch and with the pit, 1.4 m down, still 0.55 m free. A concrete headwall with a round mouth closes each end. The trench is wider than the tube, and the ground mesh is fine up to the pit, so no slope shows inside or around it.
- The ditch is covered for about two thirds of its length (`village.js` DITCH_OPENINGS, `ditchWorks.js`; unit tested in `tests/game/villageDitch.test.js`; `docs/captures/village-ditch-covers.jpg`). Concrete covers at street level leave 1.24 m under them, so a crouched child walks the ditch unseen. Three stretches stay open, at the north end, between the drive and the culvert, and in front of the pipe. Each is fenced with road cones and red and white tape, which a child walks under. Each has an aluminium site ladder at one end, on the floor against the edge of the cover and 0.9 m above the street. The child climbs it and steps off onto the cover. Concrete steps came first, but steps in a ditch looked wrong.
- Drawn with Infinitex (`src/game/villageProps.js`): lime plaster, brick, concrete, asphalt, planks, plastic. Every box takes paint and mud on its own layer. Roofs, windows and wheels are decor without a collider. Paint memory on the street: 188 MB in 19 layers.
- On the old field the mover gives the same numbers as before, bit for bit, at about 7 % more cost per step (12.1 against 11.3 microseconds with 30 colliders).

- The first outing, "The Mayor's Car" (`src/game/prank.js`, unit tested; `src/game/splat.js` wires it): five minutes to put paint on the mayor's car, then to walk home. The target is an outcome, not a way. The street keeps a small logical record for whoever lives there: the sounds of the frame, each with the distance it carries, and the evidence that stays (paint marks, muddy footprints after the ditch, wet soap patches). The picture of a splat is drawn elsewhere and nobody reasons on it.
- The mayor (`src/ai/warden.js`, built on `adultSenses.js`, `adultNav.js`, `adultSteer.js`, `adultLines.js`, `adultParams.js`; tests in `tests/ai/warden.test.js` and `adultNav.test.js`). A stealth game sentry, modelled on the SpyKid guards and Metal Gear Solid: a predictable automaton, not clever and not omniscient. He walks one fixed round of about 45 s in front of his house (door, car from the pavement, north end, car from the road, gate). Sight: a cone of 8 m and 74 degrees, 5.2 m on a crouched child, 3.2 m on a prone one, 1 m into a hedge, never through a wall. Seen, a gauge fills (as in SpyKid) and drains when he loses sight. Five states: patrol; suspicious ("?": he stops and faces the point for 2 s); check (walks to the exact point, looks left, right, ahead, goes back); alert ("!": jogs after the child, catches at 0.9 m); search (the last seen point, the same fixed look round for 8 s, then back). He hears a shot at 12 m, an impact at 8 m, running at 4 m, walking at 2 m; crouched and prone steps are silent; a wall halves the reach. He sees paint on his car. No footprint trails, no random spots, no memory. A "?" or "!" over his head and an eye in the HUD say what he knows (`src/game/awareness.js`).
- The mayor looks like a villager, not a paintball player (`src/game/villager.js`, `assets/generated/mayor`, `docs/captures/village-mayor-walking.jpg`): a man in a navy suit generated by Meshy (38 credits) with four clips. Idle (a calm stand, UAL Idle_Loop retargeted), LookAround (when he searches, investigates or is curious and stands still), Walk and Run, paced by his speed. The paintball mannequin still poses unseen under him for the hit capsules. Paint lands on the suit itself (`src/game/villagerPaint.js`, `docs/captures/village-mayor-painted.jpg`): his own paint layer on the Meshy UVs, and a hit finds its place on the posed body skinned on the CPU, about 4 ms per hit. A failed load leaves him the paintball body. The cop now has his own body too: a municipal police officer in navy, with the same paint layer as the mayor (`assets/generated/policeman`).
- The street has other people (`src/ai/folk.js`, `src/game/villageFolk.js`; unit tested in `tests/ai/folk.test.js` and `tests/game/villageFolk.test.js`; `docs/captures/village-folk-street.jpg`). Nobody among them chases or catches. Each keeps a fixed routine, so a child can learn it. A neighbour gardens in front of her house: 7 s head down, then 3 s looking up. An old man sits on a bench by the shed (`docs/captures/village-folk-bench.jpg`). The postman walks his round, from the north end to the neighbour's door over the drive's slab, then to the mayor's gate and home. A boy kicks his ball at the north wall. A jogger runs the west lane. The mayor's German shepherd walks his garden behind the hedge.
- A lady in a green satin dress walks the mayor's pavement (`assets/generated/socialite`, `docs/captures/village-folk-lady.jpg`): heels, gold hoops, big black sunglasses, a cognac leather handbag in her right hand and her phone in her left. The bag and the phone are built in code and ride on the hand bones (villager.js `carry`). The bag hangs straight down whatever the hand does. She stops twice to talk on the phone, and she is a witness too: she phones the mayor. Meshy gave her body a third arm out of her left shoulder, straight in front of her chest. The export rebuilds her left half as the mirror of her right and moves its weights to the Left bones (`npc_export.py`). 46 credits and 1 image. The library's Confident Strut was bought but not used: it threw her arms forward.
- Five of them are witnesses: the neighbour, the old man, the postman, the lady and the dog. One that sees the child calls out, or barks. The call is a sound at the child's place, 22 m loud (the bark 16 m). The mayor and the cop hear it with their own ears, as a shot, so they turn, walk over and check (`docs/captures/village-folk-call.jpg`). A witness is slower to notice than the mayor, sees nothing while busy and calls at most every 12 s. The HUD shows what they say.
- Their bodies are Meshy characters, the mayor's recipe (`assets/generated/<name>`, `assets/generated/npc_prompts.py`, `npc_export.py`): an OpenAI turnaround, a mesh, a rig, Walk and Run free with the rig, a procedural Idle and a few library clips (gardening, a wave for help, sitting, a shout, a kick, picking up). The dog has its quadruped rig's walk and run, a still stance and a bark made in Blender. A shopper and a shelf stocker are ready for the supermarket (`public/characters/shopper.glb`, `clerk.glb`) but are not placed. In all, 10 characters for 388 Meshy credits and 10 images. They have no collider and take no paint: a ball goes through them.
- Two balls, B swaps them. Paint marks. Soap washes paint and mud off a patch 0.38 m wide for real (a MIN pass in `src/paint/stamp.js`), removes the marks there from the record and leaves a wet one. On the ground it makes 0.9 m slippery for 45 s (surface `soap`, grip 0.16), for the child and for the mayor.
- Caught: the mayor within 0.9 m of a child he sees. The child is taken home, its pods are confiscated, 25 s are lost, and the outing goes on. Being carried home does not count as coming home.
- A child's legs: 0.86 of an adult's jog and sprint speed. The mayor wins a race in the open.
- Checked in the game by script, one run: the mayor did his round for 40 s. A shot at the car from 9 m: he heard the shot, then the impact, walked to the car, said "My car! My lovely car!", and searched for 26 s while the child lay under the culvert, unseen. The child then stood 5 m in front of him: seen, chased, caught in 2 s, taken home with no pods. Another run: paint on the car, soap on the mark (the target is undone), paint again, the walk home, the SPLAT! banner (`docs/captures/village-outing-won.jpg`). Soap on the road: the surface reads `soap` and a stop slides 1.4 m further.

Not in this step, from the design: other inhabitants, routines that open routes, sticky and fluorescent balls, the police, the movable bin, a list of several targets, the review after an outing. Known limits: the mayor wears a paintball player's body, mask and all, with his hands held as if on a marker. He can catch a child he sees inside a hedge at arm's length. On soap he may slide into the ditch and not climb out. Sound does not go round corners: a wall only halves the reach. The banks of the ditch are ground, so they can be walked up. A step moves the feet at once, the camera does not smooth it. A climb reuses the body's vault pose, and a ladder the standing one: no hands on the rungs. Jumps, ladders, hedges and the mayor's voice make no sound yet: his lines are text. No air control in a jump. The prone arms of the small body look stretched. The car and the houses are boxes. Soap shows no foam. Nobody has played an outing with mouse and keyboard yet: the acceptance test of the design (a plan the tutorial did not teach) needs a person.

**Not done**
- Indoor arena, reverberant acoustics in use, exposure transitions between spaces.
- Multiplayer. The pieces meant for it exist (rules as one authority, seeded splats, a small event stream), nothing is networked.
- Motion blur, compression artifacts, rain on the visor, insects, pollen, dust from dry ground, wildlife, hanging nets that flex.
- Knee and elbow folds, cloth secondary motion.

**Files over 200 lines, to split next**: `src/game/main.js`, `mannequinGeometry.js`, `mannequinPose.js`, `mannequin.js`, `villager.js`, `sim/world.js`, `sim/rules.js`, `audio/engine.js`.
