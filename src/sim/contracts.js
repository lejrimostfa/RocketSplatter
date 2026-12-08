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
 * @property {boolean} [walkable]   a layer: its flat top (the rotated rectangle)
 *   holds a mover and anything dropped, it is stepped onto up to stepUp and
 *   climbed up to climbMax with the vault key. Its underside is a ceiling: a
 *   posture passes under it when its headroom fits (movementParams.js).
 * @property {boolean} [ladder]     a thin box against a wall (moveLadder.js). It
 *   never blocks a mover and is no support. Its open side is the side no
 *   blocking collider touches. Box only.
 * @property {boolean} [passable]   a hedge, tall grass, a curtain (moveHide.js).
 *   It never blocks a mover and has no top, but segmentCast still hits it.
 * @property {number} [drag]        speed factor inside a passable collider, 0..1,
 *   default p.passableDrag (0.6)
 * @property {boolean} [cover]      false: the bots take no cover behind it (a wall of a building)
 * @property {boolean} [botVault]   false: the bots never vault it (the temple's pool curb)
 * @property {number} [vaultMin]    lowest rise a vault takes over it, m (default movementParams vaultMinHeight)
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
 * @property {boolean} [walkable]   its top disc is a layer, as for a box
 * @property {boolean} [passable]   as for a box
 * @property {number} [drag]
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
 * What holds a point up: the heightfield or a walkable top (world.supportAt).
 * @typedef {Object} SupportSample
 * @property {number} y
 * @property {V3} normal              straight up on a top
 * @property {string} surface         the collider's surface on a top
 * @property {string|null} colliderId null on the heightfield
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
 * @property {(a:V3,b:V3,opts?:{ignorePlayerId?:string,radius?:number,ignorePassable?:boolean})=>CastHit|null} segmentCast
 *   a passable collider is hit unless ignorePassable is true
 * @property {(x:number,z:number,y?:number)=>SupportSample} supportAt
 *   the highest support at or below y (default Infinity: the top one). The
 *   heightfield always counts, so under it you get the heightfield.
 * @property {(id:string,capsules:HitCapsule[]|null)=>void} setPlayerShape
 * @property {object} [nav]  the site's waypoint navigation for the bots (ai/waypoints.js), set after
 *   createWorld (field.js siteNav). Absent on open sites: the bots walk straight.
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
 * @property {number} [eyeLift]  m a crouched body rises to fire over low cover (game/riseToFire.js). 0 to p.crouchLift.
 * @property {number} [leanReach]  m the body sidesteps at full lean (about 0.3 to 0.5). Default p.leanStep.
 *   The game picks the smallest step whose line of sight is clear.
 * @property {boolean} slide     pressed this frame
 * @property {boolean} vault     pressed this frame: climb or vault what is ahead. On a ladder: let go.
 * @property {boolean} [jump]    with vault: jump when nothing is there to climb or vault.
 *   Bots never send it, so they never jump.
 * @property {boolean} [autoVault]  a sprint into a barrier climbs or vaults it without the key
 *
 * @typedef {Object} MoverState
 * @property {V3} pos          feet
 * @property {V3} vel
 * @property {number} yaw
 * @property {number} pitch
 * @property {'stand'|'crouch'|'prone'} posture
 * @property {'ground'|'air'|'slide'|'kneeSlide'|'vault'|'ladder'|'float'} mode   float: weightless (mover.float, moveFloat.js)
 * @property {number} lean       smoothed -1..1
 * @property {{x:number,z:number}} leanOff  world offset of the body from where its lean began: what the sidestep really moved
 * @property {number} bodyYaw    where the hips face: the yaw unless the input gives its own
 * @property {number} eyeHeight  smoothed, above the feet
 * @property {number} speed      horizontal
 * @property {number} exertion   0 rested .. 1 out of breath
 * @property {number} stride     phase of the gait, radians, 2 PI = two steps
 * @property {string} surface   of the support under the feet
 * @property {boolean} grounded
 * @property {string|null} support      id of the walkable collider stood on, null on the heightfield or off the ground
 * @property {number} headroom          free height above the feet under a walkable layer, Infinity when open. Updated on the ground.
 * @property {string|null} postureBlocked the posture wanted but refused for lack of headroom, else null
 * @property {string|null} ladder       id of the ladder held in mode 'ladder', else null
 * @property {string|null} hidden       id of the passable collider holding the body centre, else null
 * @property {boolean} jumped           in the air after a jump. False after a landing or a plain fall.
 * @property {{active:boolean, kind:'vault'|'climb'|null, t:number, colliderId:string|null, from:V3|null, to:V3|null, top:number, handPoint:V3|null}} vault
 *   a climb is a vault whose `to` is on the top of the collider
 */

/*
 * Events of the mover on the bus (movement.js lists them all):
 *   jumpStarted   { playerId, point, speed, height }  speed: horizontal at take-off, height: the rise
 *   ladderGrabbed { playerId, colliderId }
 *   ladderLeft    { playerId, colliderId, top }        top: true when stepped onto the top support
 *   hiddenChanged { playerId, colliderId }             colliderId null on leaving
 *   rustle        { playerId, colliderId, point, speed } at most every p.rustleInterval
 *   footstep      kind 'ladder' every p.ladderStep climbed, surface of the ladder
 */

export {};
