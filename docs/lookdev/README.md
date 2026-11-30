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
