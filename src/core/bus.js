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
