# Lookdev rounds

How the loop works: `tools/lookdev/README.md`. One entry per round, newest
last. Score: the blind critic's 0 (obviously a game) to 10 (would air it
as real).

## round-01 (2026-11-30, before any fix)

Score 2/10. The critic (Fable, blind) named, worst first:

1. The marker reads as a floating glass jar of candy-coloured balls, with
   no hands, forearms, tank or hose. Looking down (frame 5) shows no
   chest or legs, and the player's shadow holds nothing. 6 of 6 frames.
   Checked: this is the game, not the capture. The body is posed the same
   way under the capture script. At eye level the arms stay out of view.
2. The firs are flat dark cutouts: crowns near black on the sunlit side,
   thin straight trunks, a repeated shape, a sharpening halo on the sky,
   and a hard seam to the soft photographed tree line behind. Backlit
   needles do not glow (frame 4). 5 of 6.
3. The ground is three clean surfaces with hard seams: an even carpet of
   grass, mud as outlined cells like cracked tile, a lane like wet
   plastic, backlit grass turning chalk white. Bunkers meet the grass on a
   straight line with no contact shadow, no trampling, no paint. 6 of 6.
4. The picture treatment: a thick rounded black mask (a chest camera has
   no visor), lines that stay straight to the edge, heavy sharpening
   outlines, a soft blob of a sun with no ghosts. 6 of 6.
5. Props and people are new and rigid: even flutes on the inflatables, no
   seams, tethers or sag, no paint hits anywhere. Rivals stand upright in
   the open, no visible mask or hopper. 6 of 6.

Its one change to raise the score most: a real marker held in two gloved
hands with forearms, and the body visible looking down.

Notes before fixing. Some items go against choices already made: the
clear hopper with balls of every colour was asked for (any ball colour,
the colour of the ball consumed). The mask border is the visor, which the
critic was told sits in front of the eyes, not the camera. These need the
user's call before a fix.

## round-02 (2026-11-30, the firs)

Fixed, from round-01 item 2:

- The needle texture was 3.5 times too dark. Blender's glTF exporter
  linearised the colour twice when it merged colour and alpha into one
  image: sRGB (25, 21, 8) on average where the photo is (87, 79, 50). The
  bark images were fine. `tools/repackFirTwig.py` rebuilds that image from
  the source and `exportTrees.py` now runs it after each export.
- Needle cards are lit as one cone (`trees.js` crownNormals, FIR_LIGHT):
  normals lean out from the trunk and up, the same on both sides of a card.
- Sunlight passes through the needles toward the eye when looking at the
  sun, most at the rim of the crown (`trees.js` throughLight). One extra
  texture sample per needle pixel. `?rawfirs` turns both off to compare.

Measured with a fixed exposure: crowns went from near black to olive green
in front light, and glow green at the rim against the sun.

Score 2/10. The critic no longer names black crowns or missing glow. Trees
fell from second to third. What it names now:

1. No hands, forearms or marker body; a clear hopper of candy-coloured
   balls; a shadow with hanging arms; rivals stiff, maskless, upright.
2. The ground: a lane like lacquer, soil as even cracked cells, an even
   carpet of grass with hard edges, motion smear on the grass in frame 5,
   no paint, shells, prints or ruts.
3. The trees: thin straight trunks of even width at even spacing, sparse
   tufts, a soft photographed backdrop of another colour and sharpness,
   an empty plane beyond the fence.
4. The bunkers: exact boxes with a printed speckle, a flat yellow cap,
   rigid ribbed inflatables with white glitter, no seams or tie-downs, a
   clean line at the ground, thin panels standing unsupported.
5. Light and lens: the sun a soft white cloud, the backlit trees "stay
   green" where it expects near black against the sun (round-01 asked for
   glowing rims: the glow may now be too even inside the crown), scratches
   on a camera that has no visor, the black border, straight lines.

The score is coarse: item 1 sits in every frame and caps it.

## round-03 (2026-11-30, hands and marker)

The critic prompt was wrong until here: it said the camera was strapped to
the chest. It is in the mask, at the eye (bodycam.js). Corrected in
`tools/lookdev/critic.md`. So round-03 is judged on a fairer brief.

Fixed, from round-01 and round-02 item 1:

- A ready hold (`bodycam.js` BODYCAM_DEFAULTS readyAt, readyCant,
  readyPitch, readyYaw; `markerModel.js` place). The old "ready" was 35
  percent of the way to the sight hold: under the eye, canted 66 degrees.
  The hopper sat 29 cm from the eye and the hands 37 to 57 degrees under
  the gaze, under the frame and the visor's rim. Now the marker is held up
  in front of the chest, the stock turned to the right shoulder, the muzzle
  a little left and down. Measured in frame 1: left glove 29 degrees under
  the gaze (was 37), hopper 40 cm away (was 29). Sighting and prone holds
  unchanged, checked in game.
- The air bottle is carbon wrap, not brushed steel: the steel mirrored the
  sky into a white blob under the view at the ready (`players.js`).
- The hopper keeps its clear shell and every colour (asked for), but is
  worn: milky dust low and in patches, fine scratches, a smear of dried
  paint, each raising roughness and opacity (`hopperModel.js` smoked).
  Balls have a soft sheen instead of a mirror clear coat, a step duller.
- The player's shadow in frame 5 has no arms out: checked, it is right.
  The sun is behind at 27 degrees and the arms hold the marker in front of
  the chest, so the torso hides them from the sun.

Score 2/10. Item 1 changed nature: no longer "no hands", now "the hands
and marker are poor models". What it names:

1. The marker is flat grey blocks, no screws, hoses, logo or wear; the
   glove a dark lump with no fingers; the sleeve a smooth tube; the hopper
   still reads as candy; the group sits at the same pixels in all six
   frames (the capture holds still on purpose); lit flat against the sun.
2. Trees: one tree repeated at even spacing, straight poles, sparse flat
   tufts, a soft bright backdrop lit from another side.
3. Ground and cover spotless and pasted: even grass, a repeating cracked
   path, rigid symmetric inflatables, oversized print on the boards, no
   paint, no contact shading.
4. People: rivals upright in the open, same top, same pose, weak shadows.
   It still expects arms in the player's shadow (see above: they are
   hidden by the torso).
5. Exposure and visor: no clipped sun core or ghosts, visor dirt only in
   frame 4, unclipped white panels, a uniform rounded dark frame, edge blur.

Next for item 1 is a better model, not a pose: a marker with real detail
and a glove with fingers. That is asset work (pipeline-3d).

## round-04 (2026-11-30, a generated marker and gloves)

Paid: two OpenAI concept images and two Meshy image-to-3D meshes, 30
credits each (60 in all, balance 1036 after). Sources kept in
`assets/generated/marker` and `assets/generated/glove`: never delete them.

- The marker is a Meshy mesh (6106 triangles, textures at 1024) from a
  concept of a speedball marker: black anodised body with screws and
  grooves, ported barrel, vertical foregrip, braided hose, carbon bottle
  with a regulator, dried paint flecks. `tools/exportGear.py` puts it in
  the marker frame (0.882 m long, origin on the trigger grip). The anchors
  follow the mesh (`markerModel.js` ANCHORS, BORE; `hopperModel.js`
  HOPPER on its feed neck). The left hand takes the back face of the
  foregrip, 19 cm out, so a prone body still reaches it (mannequin tests).
- Gloves: a Meshy left glove closed in a fist (5134 triangles), mirrored
  for the right hand, on the hand bones (`mannequin.js` gloveFor, axes in
  `gear.js` GLOVE_AXES). The body's own hands are left out
  (`paintballer.js` handlessIndex).
- `?nogear` keeps the code marker and the bare hands.

Score 2/10. The marker and hands fell from first to fourth. What it names:

1. The ground: cracked tiles of dirt, a glossy lane like wet asphalt,
   an even carpet of grass with a straight edge, bunkers on a hard line.
2. The trees: thin straight trunks, sparse flat crowns, a haloed edge, a
   brighter photographed backdrop lit from another side.
3. Cover: clean primitives, printed speckle, rigid lathed inflatables, not
   one paint hit on the whole field.
4. The marker group: same place in every frame (the capture holds still),
   a hopper of rainbow balls, the left glove an unreadable dark lump at
   the bottom (it sits in the near blur), the gun sharper than the scene,
   evenly lit against the sun.
5. Camera: a uniform black border, thick sharpening halos, a soft sun with
   no ghosts, painted scratch arcs; stiff upright rivals.

Its one change to raise the score most: a used field. Bare trampled earth,
patchy grass, litter, and paint on the ground and on every bunker.

## round-05 (2026-11-30, the ground)

Fixed, from round-04 items 1 and 3:

- The lane was Infinitex's drying mud flat, which cracks into 3 to 10 cm
  polygons: read as cracked tiles. It is now trampled dry soil (`ground.js`
  MUD, mode soil): packed crumbs, stones, root fibres, low relief, light
  brown.
- Puddles covered a third of the lane at a roughness of 0.03 and mirrored
  the sky into a blue slab. Now a few small ones in the deepest ruts, at
  0.12, with a ring of soaked soil round them (`puddleMask`, `soakMask`).
- A used field (`fieldHistory.js`): 650 old shots are simulated at load,
  from both halves toward the cover along the world's own ray cast, and
  stamped dry through `marks.stampImpact` (age 600 s, no drips, no sound,
  no score). Life size, colours weathered toward a dusty beige. Again
  after each round reset. The match only; `?cleanfield` turns it off.

Score 2/10. The cracked tiles and the blue slab are gone from the critique
(the lane now reads "smooth brown"). The old paint went straight to first:

1. Paint: in frame 5, close to the ground, the old splats on the dirt read
   40 to 80 cm wide, flat, clean edged, in many bright colours; whole
   grass tufts tinted; the same shapes repeat. It asks for many small
   hits, soaked into the dirt, in one or two faded colours.
2. Cover: perfect boxes with one speckle pattern, smooth fluted
   inflatables with milky highlights, a hard line at the ground.
3. Marker: same spot in every frame (on purpose), the candy hopper, the
   hopper blurred while the body is sharp, a smooth green sleeve.
4. Ground: an even grass carpet, a crisp lane edge, an empty plane past
   the fence.
5. Trees and background, the net nearly invisible, the sun into the visor.

Next for item 1: old splats on the ground smaller and soaked (darker,
toward the soil), fewer on the grass, two or three colours of old paint.

## round-06 (2026-11-30, old paint toned down)

Fixed, from round-05 item 1 (`fieldHistory.js` HISTORY):

- Old paint is three fills drawn once from today's colours (`palette`),
  not the rainbow of the game in progress: fields sell one or two brands.
- On the ground a splat is a quarter of the game's size and mostly the
  soil's own colour (`ground.soak`): the fill soaked in. Two thirds of the
  ground hits in the grass are dropped: blades hide them.

Score 2/10. Paint fell from first to third ("mint, cyan and purple
stars, all matte, none run"). The trees are first again. What it names:

1. Trees and backdrop: identical pines on straight poles, cut-out crowns,
   a brighter glowing treeline behind, a bare plane past the fence.
2. Ground: puddles opaque pale and reflecting nothing, an airbrushed lane,
   an even grass carpet with a clean edge, a white disc under a rival.
3. Bunkers and paint: perfect slabs with a repeated swirl, smooth ribbed
   inflatables; old splats similar in size, evenly spread, matte, no runs.
4. Light and lens: black shade, no clipping on sunlit panels, an even
   wash into the sun, straight lines at the edges, halos, the hopper's
   blur.
5. Players and kit: the candy hopper, rivals upright in the open, the
   player's shadow without the marker, the sleeve at the frame bottom.

The puddles now read too pale and flat: their reflection needs a look
(roughness 0.12 under the film may be too rough for a mirror at a grazing
angle).
