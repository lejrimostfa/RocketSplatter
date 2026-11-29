// Camera layers shared by the game. Layer 0 is everything.
//   OUTSIDE_LAYER  what only outside views see: the local player's head
//                  (mannequin.js). The player's camera leaves it out, the
//                  sun's shadow camera (prepare.js) and game.spectate see it.
export const OUTSIDE_LAYER = 1;
