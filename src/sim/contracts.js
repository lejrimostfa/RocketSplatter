// Shared data shapes of the simulation. Types only, no code: every module of
// src/sim, src/ai and src/game agrees on these.
//
// Vectors are plain objects { x, y, z }. Metres, seconds, radians, Y up.
// Yaw 0 looks along -Z, positive yaw turns left (three.js camera convention).

/**
 * @typedef {{x:number,y:number,z:number}} V3
 *
 * A static obstacle. `center` is the centre of the shape.
 * @typedef {Object} BoxCollider
 * @property {string} id
 * @property {'box'} type
 * @property {V3} center
 * @property {V3} half        half extents before the yaw
 * @property {number} yaw     rotation about Y
 * @property {string} surface key of SURFACES
 * @property {boolean} [vaultable]  a low barrier a runner may vault
 * @property {boolean} [soft]       inflatable: gives a little under pressure
 *
 * A vertical cylinder. `center` is the centre of its base.
 * @typedef {Object} CylCollider
 * @property {string} id
 * @property {'cyl'} type
 * @property {V3} center
 * @property {number} radius
 * @property {number} height
 * @property {string} surface
 * @property {boolean} [vaultable]
 * @property {boolean} [soft]
 *
 * @typedef {BoxCollider|CylCollider} Collider
 *
 * One capsule of a player's hit shape, in world space.
 * @typedef {Object} HitCapsule
 * @property {string} part  'head' | 'mask' | 'torso' | 'pack' | 'armL' | 'armR' | 'legL' | 'legR' | 'marker'
 * @property {V3} a
 * @property {V3} b
 * @property {number} r
 * @property {string} surface
 *
 * @typedef {Object} GroundSample
 * @property {number} y
 * @property {V3} normal
 * @property {string} surface
 *
 * @typedef {Object} CastHit
 * @property {number} t        0..1 along the segment
 * @property {V3} point
 * @property {V3} normal
 * @property {string} surface
 * @property {string|null} colliderId   'ground' for the ground
 * @property {string|null} playerId
 * @property {string|null} bodyPart
 *
 * What createWorld() returns (src/sim/world.js).
 * @typedef {Object} World
 * @property {Collider[]} colliders
 * @property {(x:number,z:number)=>GroundSample} groundAt
 * @property {(a:V3,b:V3,opts?:{ignorePlayerId?:string})=>CastHit|null} segmentCast
 * @property {(id:string,capsules:HitCapsule[]|null)=>void} setPlayerShape
 *
 * One frame of intent for a mover, from the keyboard or from a bot.
 * @typedef {Object} MoveInput
 * @property {number} moveX   -1 left .. 1 right, in the body frame
 * @property {number} moveZ   -1 back .. 1 forward
 * @property {number} yaw
 * @property {number} pitch
 * @property {boolean} sprint
 * @property {boolean} crouch    held
 * @property {boolean} prone     held
 * @property {number} lean       -1 left .. 1 right
 * @property {boolean} slide     pressed this frame
 * @property {boolean} vault     pressed this frame
 *
 * @typedef {Object} MoverState
 * @property {V3} pos          feet
 * @property {V3} vel
 * @property {number} yaw
 * @property {number} pitch
 * @property {'stand'|'crouch'|'prone'} posture
 * @property {'ground'|'air'|'slide'|'kneeSlide'|'vault'} mode
 * @property {number} lean       smoothed -1..1
 * @property {number} bodyYaw    where the hips face: the yaw unless the input gives its own
 * @property {number} eyeHeight  smoothed, above the feet
 * @property {number} speed      horizontal
 * @property {number} exertion   0 rested .. 1 out of breath
 * @property {number} stride     phase of the gait, radians, 2 PI = two steps
 * @property {string} surface
 * @property {boolean} grounded
 */

export {};
