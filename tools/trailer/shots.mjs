// The trailer's shots. Times are output seconds (music grid: a beat every 0.6 s).
// setup( S ) runs once in the page, frame( S, k, t, speed ) every output frame
// before the sim steps speed / 60 s. Everything runs in the page: use `game` and `F`.

export const HELPERS = () => {

	const F = {};
	const V3 = game.camera.position.constructor;
	F.V3 = V3;
	F.lerp = ( a, b, k ) => Array.isArray( a ) ? a.map( ( v, i ) => v + ( b[ i ] - v ) * k ) : a + ( b - a ) * k;
	F.ease = ( k ) => k * k * ( 3 - 2 * k );
	F.yawTo = ( p, x, z ) => Math.atan2( - ( x - p.x ), - ( z - p.z ) );
	F.place = ( pl, x, z, yaw ) => { pl.mover.teleport( { x, y: 0, z }, yaw ); pl.aim.yaw = yaw; pl.aim.pitch = 0; pl.bodyYaw = yaw; };
	F.reset = ( sec = 3.4 ) => { game.start(); game.spectate( null ); F.still(); game.advance( sec ); };
	// The local player from a script: fn( player, dt, move, edges ).
	F.drive = ( fn ) => game.script( ( pl, dt ) => {

		const m = { moveX: 0, moveZ: 0, yaw: pl.aim.yaw, pitch: pl.aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
		const e = { fire: false, aim: false, wipe: false, restart: false, settings: false };
		fn( pl, dt, m, e );
		pl.aim.yaw = m.yaw; pl.aim.pitch = m.pitch;
		return { move: m, edges: e, done: false };

	} );
	F.still = () => F.drive( () => {} );
	F.cam = ( pos, target ) => game.spectate( pos, target );
	F.fp = () => game.spectate( null );
	F.dirTo = ( from, to ) => new V3( to[ 0 ] - from.x, to[ 1 ] - from.y, to[ 2 ] - from.z );
	// A bot from a script: fn( player, dt, input, out ). out.fire = { dir } fires.
	F.puppetBot = ( i, fn ) => {

		const b = game.bots[ i ];
		b.brain.think = ( dt, s ) => {

			const input = { moveX: 0, moveZ: 0, yaw: b.player.aim.yaw, pitch: b.player.aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
			const out = { input, fire: null, sight: false };
			fn( b.player, dt, input, out, s );
			return out;

		};

	};
	// An adult of the village from a script: fn( player, dt, input ).
	F.puppetAdult = ( i, fn ) => {

		const a = game.splat.adults[ i ];
		a.brain.think = ( dt, ms ) => {

			const input = { moveX: 0, moveZ: 0, yaw: a.player.aim.yaw, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
			fn( a.player, dt, input, ms );
			return { input, events: [] };

		};

	};
	// Turn toward a yaw at a rate (rad/s), and walk toward a point.
	F.turn = ( from, to, rate, dt ) => { const d = Math.atan2( Math.sin( to - from ), Math.cos( to - from ) ); return from + Math.max( - rate * dt, Math.min( rate * dt, d ) ); };
	F.walkTo = ( pl, inp, x, z, dt, run = false ) => {

		const s = pl.mover.state, d = Math.hypot( x - s.pos.x, z - s.pos.z );
		if ( d < 0.25 ) return true;
		inp.yaw = F.turn( pl.aim.yaw, F.yawTo( s.pos, x, z ), 6, dt ); inp.moveZ = 1; inp.sprint = run;
		return false;

	};
	F.fireAt = ( t, times ) => times.some( ( x ) => t >= x - 1e-6 && t < x + 1 / 60 - 1e-6 );
	F.idle = ( i ) => F.puppetBot( i, ( p, dt, inp ) => {} );
	return F;

};

// Fire on these output times (s), with the aim set by aimAt.
const FIRE_AT = ( S, t, times ) => times.some( ( x ) => t >= x && t < x + 1 / 60 - 1e-6 );

export const shots = [

	// ---------------- MATCH ----------------
	{ id: 'S01', url: 'match', dur: 3.6, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.bots[ 0 ].player, - 3.6, - 8.6, 0 ); F.place( game.bots[ 1 ].player, 0.8, - 9, 0 );
		F.place( game.you, - 0.47, 12.2, 0.3 ); F.fp();
		S.y = 0.32;
		F.drive( ( pl, dt, m ) => { S.y = F.turn( S.y, - 0.22, 0.17, dt ); m.yaw = S.y; m.pitch = 0.0; } );

	}, frame() {} },

	{ id: 'S02', url: 'match', dur: 2.4, frame( S, k ) {

		F.cam( F.lerp( [ - 3.4, 0.42, - 3.6 ], [ - 2.7, 0.5, - 2.4 ], F.ease( k ) ), F.lerp( [ 2, 1.4, 4 ], [ 2.6, 1.55, 4.6 ], F.ease( k ) ) );

	} },

	// Rivals move up between the bunkers, toward the lens.
	{ id: 'S09', url: 'match', dur: 2.4, setup( S ) {

		F.reset();
		F.place( game.you, - 0.47, 12.2, 0 ); F.still();
		F.place( game.bots[ 0 ].player, - 4.2, - 10.5, 0 ); F.place( game.bots[ 1 ].player, - 2.6, - 11.8, 0 );
		F.puppetBot( 0, ( p, dt, inp ) => { F.walkTo( p, inp, - 5.6, - 4.2, dt, true ); } );
		F.puppetBot( 1, ( p, dt, inp ) => { S.t1 = ( S.t1 ?? 0 ) + dt; if ( S.t1 > 0.5 ) F.walkTo( p, inp, - 2.2, - 7.3, dt, true ); } );

	}, frame( S, k ) {

		F.cam( F.lerp( [ - 3.2, 0.6, - 3.4 ], [ - 3.5, 0.66, - 3.9 ], k ), F.lerp( [ - 4.0, 1.0, - 8.5 ], [ - 4.6, 1.05, - 6.6 ], k ) );

	} },

	// The run: sprint down the lane, slide behind the inflatable bunker (game demo).
	{ id: 'S10', url: 'match', dur: 2.26, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.bots[ 0 ].player, - 5.4, - 4.6, 0 ); F.place( game.bots[ 1 ].player, - 2.2, - 7.0, 0 );
		F.place( game.you, - 0.47, 12.2, 0 ); F.fp();
		game.demo();

	}, frame() {} },

	{ id: 'S11', url: 'match', dur: 1.94, speed: ( k ) => 0.32 + 0.0 * k, frame() {} },

	{ id: 'S12', url: 'match', dur: 2.4, setup( S ) { game.advance( 1.45 ); }, frame() {} },

	// Balls fired from behind bunker A land on the low wall right in front of the lens.
	{ id: 'S13', url: 'match', dur: 2.4, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.bots[ 0 ].player, - 6.4, - 5.6, 0 ); F.place( game.bots[ 1 ].player, - 2.4, - 7.4, 0 );
		F.place( game.you, 0.6, 3.1, 0 );
		const tgt = [ - 1.5, 1.0, - 5.6 ];
		F.drive( ( pl, dt, m, e ) => {

			m.yaw = F.yawTo( pl.mover.state.pos, tgt[ 0 ], tgt[ 2 ] ); m.pitch = 0.035; m.lean = - 1; m.crouch = false;
			e.aim = true; e.fire = F.fireAt( film.t, [ 0.05, 0.62, 1.22, 1.82 ] );

		} );

	}, frame( S, k ) {

		F.cam( [ 1.2 - 0.1 * k, 1.75, 4.0 - 0.15 * k ], [ - 1.5, 1.0, - 5.6 ] );

	} },

	// Third person: a sprint into the low wall and over it.
	{ id: 'S14', url: 'match', dur: 2.4, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.you, 3.1, 4.4, 0 );
		F.drive( ( pl, dt, m ) => { const z = pl.mover.state.pos.z; m.yaw = 0; m.moveZ = 1; m.sprint = true; if ( z - ( - 0.6 ) < 1.0 && ! pl.mover.state.vault?.active ) m.vault = true; } );

	}, frame( S, k ) {

		const p = game.you.mover.state.pos, a = 1.9 - 1.0 * F.ease( k );
		F.cam( [ p.x + 2.8 * Math.cos( a ), 0.7 + 0.3 * k, p.z + 2.8 * Math.sin( a ) - 0.6 ], [ p.x, 0.95, p.z - 0.4 ] );

	} },

	// A rival leans out from bunker B and fires at us. "Got you!"
	{ id: 'S19', url: 'match', dur: 1.22, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, - 1.0, 3.3, F.yawTo( { x: - 1.0, z: 3.3 }, - 5, - 2.6 ) ); F.still();
		F.place( game.bots[ 0 ].player, - 4.6, - 3.7, 0 );
		S.eye = () => { const e = game.you.eye; return [ e.x, e.y + 0.05, e.z ]; };
		F.puppetBot( 0, ( p, dt, inp, out ) => {

			S.b = ( S.b ?? 0 ) + 1;
			inp.yaw = F.yawTo( p.mover.state.pos, game.you.mover.state.pos.x, game.you.mover.state.pos.z ); inp.lean = 1; inp.moveX = S.b < 20 ? 1 : 0;
			if ( [ 34, 52, 70 ].includes( S.b ) ) out.fire = { dir: F.dirTo( p.muzzle, S.eye() ).add( new F.V3( 0.75, 0.25, 0.3 ) ) };
			out.sight = true;

		} );

	}, frame( S, k ) {

		const e = game.you.eye;
		F.cam( [ e.x + 0.35, e.y - 0.05, e.z + 0.5 ], [ - 4.6, 1.2, - 3.7 ] );

	} },

	// The silence: the ball hangs in the air on its way to the lens.
	{ id: 'S20a', url: 'match', dur: 0.58, speed: () => 0.06, setup() {

		F.fp(); window.__hit = false;
		game.bus.on( 'paintballImpact', ( e ) => { if ( e.playerId === 'you' ) window.__hit = true; } );
		const e = game.you.eye, from = game.bots[ 0 ].player.eye;
		const d = new F.V3( from.x - e.x, from.y - e.y, from.z - e.z ).normalize();
		const o = new F.V3( e.x, e.y, e.z ).addScaledVector( d, 3.3 );
		game.ballistics.fire( { shooterId: 'bot1', origin: o, dir: new F.V3( e.x - o.x, e.y + 0.02 - o.y, e.z - o.z ), color: 0xffd21a, t: game.time } );

	}, frame() {} },

	// The slam: the ball breaks on the mask.
	{ id: 'S20b', url: 'match', dur: 1.8, speed: ( k ) => 0.25 + 0.75 * Math.min( 1, k * 3 ), setup() {

		const c = game.camera.position;
		if ( ! window.__hit ) game.bus.emit( 'paintballImpact', { projId: 'film', shooterId: 'bot1', playerId: 'you', bodyPart: 'mask', point: { x: c.x, y: c.y, z: c.z - 0.1 }, normal: { x: 0, y: 0, z: 1 }, velocity: { x: 6, y: - 2, z: 60 }, speed: 75, angle: 0.1, surface: 'mask', colliderId: null, outcome: 'break', color: 0xffd21a, seed: 11, t: 0 } );

	}, frame() {} },

	// Slow motion: our ball breaks on the rival's chest.
	{ id: 'S22', url: 'match', dur: 2.4, speed: ( k, t ) => t < 0.5 ? 1 : t < 1.9 ? 0.15 : 0.5, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, 2.2, 1.6, 0 );
		F.place( game.bots[ 0 ].player, 1.0, - 5.0, Math.PI );
		F.puppetBot( 0, ( p, dt, inp ) => { inp.yaw = F.yawTo( p.mover.state.pos, 2.2, 1.6 ); } );
		F.drive( ( pl, dt, m, e ) => {

			const q = game.bots[ 0 ].player.mover.state.pos;
			m.yaw = F.yawTo( pl.mover.state.pos, q.x, q.z ); m.pitch = - 0.025; e.aim = true;
			e.fire = F.fireAt( film.t, [ 0.44 ] );

		} );

	}, frame( S, k ) {

		const q = game.bots[ 0 ].player.mover.state.pos;
		F.cam( [ q.x - 1.5 + 0.2 * k, 1.2, q.z + 1.9 - 0.2 * k ], [ q.x, 1.2, q.z ] );

	} },

	// Title: the field from above, rising.
	{ id: 'S24', url: 'match', dur: 5.28, setup( S ) { F.reset(); F.idle( 0 ); F.idle( 1 ); F.place( game.you, - 0.47, 9.5, 0 ); F.still(); }, frame( S, k ) {

		F.cam( F.lerp( [ - 6.0, 2.0, 12.0 ], [ - 5.0, 5.2, 11.0 ], F.ease( k ) ), F.lerp( [ 0, 1.0, 0 ], [ 0, 0.4, - 1.5 ], F.ease( k ) ) );

	} },

	// ---------------- RANGE ----------------
	{ id: 'S03', url: 'range', dur: 2.4, setup( S ) {

		F.reset(); F.place( game.you, - 0.47, 12.2, 0 ); F.fp();
		F.drive( ( pl, dt, m, e ) => {

			m.yaw = F.turn( pl.aim.yaw, F.yawTo( pl.mover.state.pos, 4.5, 3.6 ), 1.6, dt ); m.pitch = 0.0; e.aim = film.t > 0.2;
			e.fire = F.fireAt( film.t, [ 0.95, 1.55 ] );

		} );

	}, frame() {} },

	{ id: 'S04', url: 'range', dur: 2.4, setup( S ) {

		F.reset(); F.place( game.you, - 0.47, 12.2, 0 ); F.fp();
		F.drive( ( pl, dt, m, e ) => {

			const t = game.colliders.find( ( q ) => q.id === 'mover7' ), c = t?.center ?? { x: - 2.53, z: 5.6 };
			m.yaw = F.turn( pl.aim.yaw, F.yawTo( pl.mover.state.pos, c.x - 0.25, c.z ), 2.5, dt ); m.pitch = - 0.02; e.aim = true;
			e.fire = F.fireAt( film.t, [ 0.6, 1.2, 1.8 ] );

		} );

	}, frame() {} },

	// Two targets down, one after the other.
	{ id: 'S15', url: 'range', dur: 1.8, setup( S ) {

		F.reset(); F.place( game.you, - 0.47, 12.2, 0 ); F.fp();
		const order = [ [ 3.9, 7.9 ], [ - 0.5, 4.2 ], [ 4.5, 3.6 ] ];
		F.drive( ( pl, dt, m, e ) => {

			// Two targets, each held long enough to see it hit and fall.
			const [ x, z ] = order[ film.t < 0.7 ? 0 : 1 ];
			m.yaw = F.turn( pl.aim.yaw, F.yawTo( pl.mover.state.pos, x, z ), 3.5, dt ); m.pitch = 0.01; e.aim = true;
			e.fire = F.fireAt( film.t, [ 0.1, 0.35, 1.1, 1.3 ] );

		} );
		game.you.aim.yaw = F.yawTo( { x: - 0.47, z: 12.2 }, 3.9, 7.9 );

	}, frame() {} },

	// ---------------- VILLAGE ----------------
	{ id: 'S05', url: 'village', dur: 2.4, setup( S ) {

		F.reset(); F.place( game.you, - 4.7, - 4.6, 0 ); F.still();
		F.puppetAdult( 0, ( p, dt, inp ) => { inp.yaw = Math.PI / 4; } );
		F.puppetAdult( 1, ( p, dt, inp ) => { F.walkTo( p, inp, - 3.3, 6, dt ); } );
		F.place( game.splat.adults[ 0 ].player, 3.68, 0.6, Math.PI / 4 );
		F.place( game.splat.adults[ 1 ].player, - 3.0, - 6, Math.PI );

	}, frame( S, k ) {

		F.cam( F.lerp( [ - 1.5, 6.5, - 13.5 ], [ - 1.0, 3.6, - 11.5 ], F.ease( k ) ), F.lerp( [ 1.5, 0.5, 0 ], [ 1.8, 1.0, 0.5 ], F.ease( k ) ) );

	} },

	// The child, crouched behind the hedge, watches the car.
	{ id: 'S06', url: 'village', dur: 2.4, setup( S ) {

		F.place( game.you, 1.9, 0.6, F.yawTo( { x: 1.9, z: 0.6 }, 0.45, - 4.0 ) + 0.3 ); F.fp();
		F.puppetAdult( 0, ( p, dt, inp ) => { F.walkTo( p, inp, 2.2, - 11.0, dt ); } );
		F.place( game.splat.adults[ 0 ].player, 2.0, - 7.0, Math.PI );
		F.drive( ( pl, dt, m ) => { m.crouch = true; m.yaw = F.turn( pl.aim.yaw, F.yawTo( pl.mover.state.pos, 0.45, - 4.0 ), 0.5, dt ); m.pitch = - 0.05; } );

	}, frame() {} },

	// Paint on the mayor's car, one ball a beat.
	{ id: 'S16', url: 'village', dur: 2.4, setup( S ) {

		F.place( game.you, 1.9, 0.6, F.yawTo( { x: 1.9, z: 0.6 }, 0.45, - 4.0 ) ); F.fp();
		F.puppetAdult( 0, ( p, dt, inp ) => {} );
		F.place( game.splat.adults[ 0 ].player, 2.0, - 12.0, 0 );
		F.drive( ( pl, dt, m, e ) => {

			m.crouch = true; const sway = Math.sin( film.t * 2.6 ) * 0.25;
			m.yaw = F.turn( pl.aim.yaw, F.yawTo( pl.mover.state.pos, 0.45 + sway, - 4.0 ), 3, dt ); m.pitch = - 0.03; e.aim = true;
			e.fire = F.fireAt( film.t, [ 0.0, 0.6, 1.2, 1.8 ] );

		} );

	}, frame() {} },

	// The mayor turns: "Hey! You there!"
	{ id: 'S17', url: 'village', dur: 2.4, setup( S ) {

		F.place( game.splat.adults[ 0 ].player, 2.0, - 8.6, 0 );
		F.puppetAdult( 1, ( p, dt, inp ) => {} ); F.place( game.splat.adults[ 1 ].player, - 4.0, 9.0, 0 );
		F.puppetAdult( 0, ( p, dt, inp ) => { inp.yaw = F.turn( p.aim.yaw, F.yawTo( p.mover.state.pos, 1.9, 0.6 ), 2.6, dt ); if ( film.t > 1.2 ) { inp.moveZ = 1; inp.sprint = true; } } );
		F.drive( ( pl, dt, m ) => { m.crouch = true; } );

	}, frame( S, k ) {

		const q = game.splat.adults[ 0 ].player.mover.state.pos;
		F.cam( [ q.x + 0.5, 1.55, q.z + 2.4 ], [ q.x, 1.6, q.z ] );

	} },

	// Under the car, prone, while the cop walks by.
	{ id: 'S18', url: 'village', dur: 2.4, setup( S ) {

		F.puppetAdult( 0, ( p, dt, inp ) => {} );
		F.place( game.splat.adults[ 0 ].player, 6.0, - 9.0, 0 );
		F.place( game.you, 0.45, - 1.2, 0 ); F.fp();
		F.place( game.splat.adults[ 1 ].player, - 0.75, - 10.0, Math.PI );
		F.puppetAdult( 1, ( p, dt, inp ) => { F.walkTo( p, inp, - 0.75, 1.5, dt ); } );
		F.drive( ( pl, dt, m ) => { m.prone = true; m.moveZ = film.t > 0.5 ? 1 : 0; m.yaw = 0; m.pitch = 0.05; } );
		game.advance( 1.2 );

	}, frame() {} },

	// "My car! My lovely car!"
	{ id: 'S23', url: 'village', dur: 2.98, setup( S ) {

		F.place( game.you, - 4.7, 10, 0 ); F.still();
		F.puppetAdult( 1, ( p, dt, inp ) => {} ); F.place( game.splat.adults[ 1 ].player, - 4.0, 8, 0 );
		F.place( game.splat.adults[ 0 ].player, 1.6, - 0.6, - 0.5 );
		F.puppetAdult( 0, ( p, dt, inp ) => { inp.yaw = F.turn( p.aim.yaw, F.yawTo( p.mover.state.pos, 0.45, - 2.0 ), 1.5, dt ); } );

	}, frame( S, k ) {

		F.cam( F.lerp( [ - 0.5, 1.45, - 1.2 ], [ - 0.25, 1.45, - 1.0 ], F.ease( k ) ), [ 1.6, 1.5, - 0.6 ] );

	} },

	// Button: "Oh, not the car. Not again."
	{ id: 'S25', url: 'village', dur: 3.32, setup( S ) {

		F.puppetAdult( 0, ( p, dt, inp ) => {} );

	}, frame( S, k ) {

		F.cam( F.lerp( [ 1.9, 1.6, 3.6 ], [ 2.0, 1.75, 4.4 ], k ), [ 0.9, 1.0, - 2.4 ] );

	} },

	// ---------------- IN PLACE OF THE TEMPLE (its picture does not update in capture) ----------------
	// The cop on his round, low on the road.
	{ id: 'S07', url: 'village', dur: 2.4, setup( S ) {

		F.place( game.you, - 4.7, 10, 0 ); F.still();
		F.puppetAdult( 0, ( p, dt, inp ) => {} ); F.place( game.splat.adults[ 0 ].player, 6.0, 1.5, 0 );
		F.place( game.splat.adults[ 1 ].player, - 0.8, - 9.5, Math.PI );
		F.puppetAdult( 1, ( p, dt, inp ) => { F.walkTo( p, inp, - 0.8, 6, dt ); } );

	}, frame( S, k ) {

		const q = game.splat.adults[ 1 ].player.mover.state.pos;
		F.cam( [ q.x - 1.4, 0.35, q.z + 3.2 ], [ q.x, 1.1, q.z ] );

	} },

	// Crouched behind a barricade, a peek at the far end.
	{ id: 'S08', url: 'match', dur: 2.4, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.bots[ 0 ].player, - 3.6, - 8.4, 0 ); F.place( game.bots[ 1 ].player, 1.0, - 8.8, 0 );
		F.place( game.you, - 5.2, 7.2, 0 ); F.fp();
		F.drive( ( pl, dt, m ) => { m.crouch = true; m.lean = film.t > 0.7 ? 1 : 0; m.yaw = F.turn( pl.aim.yaw, F.yawTo( pl.mover.state.pos, - 2.0, - 8.5 ), 1.2, dt ); m.pitch = 0.0; } );

	}, frame() {} },

	// Slow motion: a burst breaks across bunker B, the lens beside it.
	{ id: 'S21', url: 'match', dur: 2.4, speed: ( k ) => 0.28, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.bots[ 0 ].player, - 7.5, - 6.0, 0 ); F.place( game.bots[ 1 ].player, 2.0, - 9.0, 0 );
		F.place( game.you, - 2.2, 3.2, 0 );
		F.drive( ( pl, dt, m, e ) => { m.yaw = F.yawTo( pl.mover.state.pos, - 5.0 + Math.sin( film.t * 3 ) * 0.4, - 2.6 ); m.pitch = 0.02; e.aim = true; e.fire = F.fireAt( film.t, [ 0.0, 0.17, 0.34, 0.51, 0.68 ] ); } );

	}, frame( S, k ) {

		F.cam( F.lerp( [ - 2.3, 1.05, - 0.9 ], [ - 2.5, 1.1, - 1.1 ], k ), [ - 5.0, 0.95, - 2.3 ] );

	} },

];
