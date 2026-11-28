# RocketSplatter

A first-person paintball simulator. Three.js r187 on WebGPU, Infinitex materials, and an arena that keeps what happens to it: paint on cover, muddy footprints, slide furrows, mud carried on a uniform.

Status: the mandatory paint persistence proof is done and measured. The outdoor vertical slice is assembled. The indoor arena and multiplayer are not started. See "What works, what is approximate, what is missing".

## Run

Infinitex is read from the sibling checkout `../infinitex` (commit 08eeed2, unmodified). Nothing in Infinitex is changed.

```bash
npm install
npm run dev        # http://localhost:5321
npm test           # 135 unit tests of the simulation, the bots, the audio mix
```

| Page | What it is |
|---|---|
| `/` | The outdoor slice. Click to play. |
| `/proof.html` | The technical proof: a plywood panel and an inflatable bunker, with the six checks of the brief on the right. |
| `/field.html` | A free camera over the field, no players. |

Keys are read by position, so the WASD cluster is ZQSD on an AZERTY board. Shift sprint, C crouch, X prone, Q and E lean, Alt or F slide after a run, Space vault, mouse fire, V wipe the visor, R new round, Tab settings.

## What was verified in Infinitex

Read: `README.md`, `CLAUDE.md`, `src/index.js`, `src/core/states.js`, `states_soil.js`, `marks.js`, `lod.js`, `microshadow.js`, `slopelight.js`, `src/camera/stage.js`, `docs/performance.md`, the plastic, wood, woven and ground families, `demo/cubelist.js`.

- **API.** `createMaterial( preset, { coords, mask, base, colorMap } )` returns an object whose `.material` is a plain `MeshPhysicalNodeMaterial` (or the SSS one). `ix.set()` changes uniforms without a recompile. `coords` must be metres on the surface, same scale in u and v. Geometry needs tangents.
- **Requirements.** three r187 or later, `WebGPURenderer` (WebGL2 as a fallback), a reversed depth buffer for close views. MIT licence.
- **Composition.** There is no public hook for a custom layer. But the built material's `colorNode`, `normalNode`, `roughnessNode`, `clearcoatNode` are ordinary TSL nodes that can be replaced before the first render, and the helpers Infinitex uses for its own layers (`footprint`, `fadeIn`, `perturbNormal`, `surfaceGradient`, `valueNoise`, `voronoi`) are importable through the package's `./src/*` export. `mask` and `base` are an official way to put one matter beside another: the muddy lane uses them.
- **Limit found.** `wetness`, `muddy` and the other states are uniforms: one amount for the whole material. They cannot store a mark at one place. `buildMud` accepts a node as its amount, so it was tried with a texture: every surface came out black, and it also draws one fixed "hero" splash per material. It is not used. Carried mud is this project's own small layer.
- **Performance guidance followed.** Infinitex where the camera gets close (cover, mud, uniforms), cheap matter elsewhere (the soil under the grass, the blades, the trees). GPU cost is measured with batches of frames between two `onSubmittedWorkDone`, never with `requestAnimationFrame`.

No Infinitex modification was needed. The smallest useful extension, if one is wanted later: let `createMaterial` take node overrides for the state amounts, and make the hero splash of `buildMud` optional.

## The proof: persistent paint on rigid and deformable surfaces

### Technique

Surface-space accumulation, one small set of textures per paintable mesh (`src/paint`).

- **Storage.** Two render targets in the mesh's own UV space: pigment (RGBA8) and state (RGBA16F: time of the wet deposit, mud, ground pressed down, coverage). The UVs must not overlap, so a box gets an atlas (`geo/atlasBox.js`).
- **Stamp.** The mesh is rasterised with its UVs as positions. Each texel knows its REST position, and measures its 3D distance to the impact in the impact's tangent frame. So a splat keeps its shape across UV seams and on curved cover, and the deformation never enters the stamp. A facing test and a depth gate keep paint off the back of a thin panel.
- **Shape.** An irregular lobed core, thrown rays (longer forward when the ball grazes), up to ten satellite droplets, and drips that run down steep smooth faces as a short series of small stamps. Angle, speed and the surface's absorbency set the size, the stretch and the number of droplets. Everything derives from one seed, so two machines draw the same splat.
- **Display.** Coverage is stored soft (0.5 on the outline). The material thresholds it with noise in surface metres, so the outline is irregular and sharp far below the texel size. Up close the coverage is rebuilt with a cubic filter. Wet to dry comes from the stored time: nothing is updated per frame. The response depends on the surface: a glossy film with a raised rim that crazes when dry on vinyl, a half-soaked stain that follows the grain with a damp halo on plywood, a dye with no gloss on fabric, a dull mix on mud.
- **Deformation.** The bunker bends in the vertex stage (dents, bulge, sway). The same formula runs in JavaScript, so a ball that hits the bent surface is mapped back to the rest point by a short fixed-point cast (`hitDeformed`).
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

Fixed for the match: about 110 MB in the current slice, set once at load. Partitioning is by object: each cover and each player has its own atlas, the ground has one map. Cleanup is the round reset. Distance detail is the mip chain. When the stamp queue is full, drip steps are dropped first; impacts, prints and furrows are kept.

## What works, what is approximate, what is missing

See the end of the session report for the state at hand-over. This section is updated when a feature is verified in the browser.
