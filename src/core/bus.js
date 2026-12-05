// Event bus. Every system talks through it: the simulation emits facts, the
// renderer, the paint layers, the audio and the HUD listen. No system calls
// another one directly.
//
// Event names and payloads (all positions in metres, world space, Y up,
// times in seconds since the round clock started):
//
//   shotFired         { projId, shooterId, origin, velocity, color, t }
//   paintballImpact   { projId, shooterId, point, normal, velocity, speed, angle,
//                       surface, colliderId, playerId, bodyPart,
//                       outcome: 'break' | 'bounce', color, seed, t }
//                     angle: radians between the path and the surface (PI/2 = head on).
//   paintballExpired  { projId, reason: 'range' | 'ground' | 'time' }
//   paintballPassed   { projId, listenerId, distance, speed, point, dir, seed }   a near miss
//                     point: closest to the listener. dir: unit, the way the ball flies. seed: the ball's own.
//   hitAdjudicated    { projId, shooterId, victimId, bodyPart, valid, reason, t }
//   playerEliminated  { playerId, byId, bodyPart, t }
//   roundStarting     { countdown }
//   roundStarted      { t }
//   roundEnded        { winner, reason, t }
//   roundReset        {}
//   frameRate         { fps }                      frames a second, measured over half a second (game/main.js)
//   footstep          { playerId, foot: 'L' | 'R', point, yaw, surface, speed,
//                       kind: 'walk' | 'sprint' | 'crouch' | 'crawl' | 'land' }
//   slideStarted      { playerId, kind: 'tactical' | 'knee', point, dir, speed, surface }
//   slideMoved        { playerId, kind, from, to, speed, surface }     one segment of the furrow
//   slideEnded        { playerId, kind, point, distance, surface }
//   vaultStarted      { playerId, colliderId, from, to, height }
//   vaultEnded        { playerId, colliderId }
//   playerContact     { playerId, colliderId, point, normal, pressure } pressing on cover
//   coverTouched      { playerId, colliderId, point, surface, strength }  the body meets cover
//   postureChanged    { playerId, posture: 'stand' | 'crouch' | 'prone' }
//   jumpStarted       { playerId, point, speed, height }
//   ladderGrabbed     { playerId, colliderId }
//   ladderLeft        { playerId, colliderId, top }
//   hiddenChanged     { playerId, colliderId }     in or out of a hedge (colliderId null: out)
//   rustle            { playerId, colliderId, point, speed }   moving inside a hedge
//   postureBlocked    { playerId, posture, headroom }   no room to rise under a layer
//   prankStarted      { time, target }                     SPLAT!, an outing (prank.js)
//   prankClock        { left }
//   carCovered        { cover, goal }                      share of the car painted (coverage.js)
//   escapeStarted     { time }                             the car is done: hide for a minute
//   escapeClock       { left }
//   childFound        { adultId, time }                    found while hiding: the minute starts over
//   ballChanged       { playerId, kind: 'paint' | 'soap' }
//   childCaught       { count, lost }
//   prankEnded        { result: 'escaped' | 'timeout', seen, caught, left }
//   adultNoticed      { adultId, name, type, ... }   what an inhabitant reports (splat.js, ai/warden.js)
//   folkNoticed       { folkId, name, type, ... }    what the other people do: called, said (splat.js, ai/folk.js)
//   markerEvent       { playerId, kind: 'dryFire' | 'lid' | 'reload' | 'rattle', soft? }
//   staffHit          { staffId, name, shooterId, bodyPart, seconds, points }   a ball stopped a staff member (levels/staff.js)
//   bodiesBumped      { a, b, speed, point }   two bodies met hard (levels/bump.js, levels/life.js)
//   civilianScreamed  { civilianId, point, kind: 'hit' | 'fright', pitch }   a civilian cries out (levels/life.js)
//   shelfToppled      { runId, byId, dir, point, knockedBy }   a run of shelves goes over (levels/toppleWire.js); knockedBy: the run that fell on it
//   shelfLanded       { runId, byId, point, under }   it lies in the aisle; under: the bodies it fell on
//   shelfRaised       { runId }, shelfRestocked { runId }   the staff stood it up, then put its last pack back
//   goodsFell         { point, count, speed }      packs of a shelf struck the floor (levels/runtime/supermarket.js)
//
// Elements mode (sim/elements.js, sim/rulesPaint.js, sim/groundEffects.js). A ball's `kind` is an element there,
// and paintballImpact on a player also carries segment (the bone of the hit capsule), along (0..1 from its
// first end to its second) and around (radians, 0 = the body's front, PI = its back, positive = its left).
//   bodyChanged       { playerId, fraction, threshold, parts }   the painted share of a body, 0..1. parts:
//                     { [part]: { nU, nV, colors: Uint32Array( nU * nV ) } }, a live view, read only.
//                     Cell ( u, v ) is colors[ v * nU + u ]: 0 clean, else the hex colour. u goes round the
//                     part: around = ( u + 0.5 ) / nU * 2 PI - PI. v goes up it: along = ( v + 0.5 ) / nV.
//                     Parts: head, mask, torso, pack, armL, armR, legL, legR.
//   statusChanged     { playerId, status: 'frozen' | 'slowed' | 'burning' | null, seconds, t }
//   playerPushed      { playerId, velocity, byId, t }            a bounce ball throws the body
//   gravityChanged    { playerId, inverted, seconds, t }         a gravity ball inverts a body's gravity for a while.
//                     A second one turns it back at once
//   ballsChanged      { playerId, next, total, stack }            the balls a body carries (elements): next kind or null, stack: [ { kind, balls } ] top first
//                     for the plain ball. stock: { frost, magma, bounce }, the special balls left
//   groundEffectStarted { id, kind, point, radius, until, t }    a patch of ice, magma or bounce on a floor
//   groundEffectEnded { id, reason: 'time' | 'steam' | 'covered' | 'reset' }
//   steamRaised       { point, radius, t }                       magma met ice: both are gone
//   groundBurn        { playerId, seconds }                      time just spent standing in magma
//   bouncePad         { playerId, point, speed }                 a body stepped on a bounce patch: up at speed m/s
//   reservoirSpawned  { spotId, kind, balls, pos, t }            a ball reservoir appears on its spot
//   reservoirTaken    { spotId, playerId, kind, balls, pos, t }  a body walked over a reservoir and took it
//   pointChanged      { pointId, owner, taker, contested, t }      a capture point's holder, taker or contest changed (sim/capture.js)
//   pointCaptured     { pointId, team, from, byIds, t }            a team took a point
//   territoryScore    { scores, held, t }                          the teams' whole points and how many points each holds
//   reservoirGone     { spotId, t }                                a dropped reservoir went untouched (spotId 'dropN'; its spawn and take events say dropped: true)

export function createBus() {

	const map = new Map();
	return {
		on( type, fn ) {

			if ( ! map.has( type ) ) map.set( type, new Set() );
			map.get( type ).add( fn );
			return () => map.get( type )?.delete( fn );

		},
		off( type, fn ) {

			map.get( type )?.delete( fn );

		},
		emit( type, payload ) {

			const set = map.get( type );
			if ( set ) for ( const fn of set ) fn( payload );

		},
	};

}
