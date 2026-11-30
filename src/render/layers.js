// Camera layers shared by the game. Layer 0 is everything.
//   OUTSIDE_LAYER  what only outside views see: the local player's head
//                  (mannequin.js). The player's camera leaves it out, the
//                  sun's shadow camera (prepare.js) and game.spectate see it.
export const OUTSIDE_LAYER = 1;
//   SHADOW_LAYER   stand-ins only the sun's shadow cameras draw: the firs,
//                  decimated (trees.js), cast the woodland's shadow for a
//                  quarter of the triangles of the trees on screen.
export const SHADOW_LAYER = 2;
