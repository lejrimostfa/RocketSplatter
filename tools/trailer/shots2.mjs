// Second cut: real aim (lead and drop from the muzzle), more movement in the
// match, the child crawling unseen in the village, and the temple.
// It takes the v1 shots and replaces the ones listed here, by id.
import { HELPERS as H1, shots as v1 } from './shots.mjs';

const EXTRA = ( F ) => {

	// Where to aim at a player: the chest, led by its velocity over the flight
	// time, raised by the drop (85 m/s, drag about 15 % over 10 m).
	F.lead = ( from, pl, chest = 0.4 ) => {

		const e = pl.eye, v = pl.mover.state.vel ?? { x: 0, y: 0, z: 0 };
		let P = [ e.x, e.y - chest, e.z ];
		for ( let i = 0; i < 2; i ++ ) {

			const d = Math.hypot( P[ 0 ] - from.x, P[ 1 ] - from.y, P[ 2 ] - from.z ), t = d / 80;
			P = [ e.x + v.x * t, e.y - chest + 0.5 * 9.81 * t * t * 1.15, e.z + v.z * t ];

		}
		return P;

	};
	F.drop = ( from, P ) => { const d = Math.hypot( P[ 0 ] - from.x, P[ 1 ] - from.y, P[ 2 ] - from.z ), t = d / 80; return [ P[ 0 ], P[ 1 ] + 0.5 * 9.81 * t * t * 1.15, P[ 2 ] ]; };
	F.angles = ( from, P ) => ( { yaw: Math.atan2( - ( P[ 0 ] - from.x ), - ( P[ 2 ] - from.z ) ), pitch: Math.atan2( P[ 1 ] - from.y, Math.hypot( P[ 0 ] - from.x, P[ 2 ] - from.z ) ) } );
	F.muzzle = ( pl ) => pl.muzzle ?? pl.eye;
	// A bot aims its body and marker at P, and fires there when fire is true.
	F.botAim = ( p, inp, out, P, fire ) => {

		const m = F.muzzle( p ), a = F.angles( m, P );
		inp.yaw = a.yaw; inp.pitch = a.pitch; out.sight = true;
		if ( fire ) out.fire = { dir: new F.V3( P[ 0 ] - m.x, P[ 1 ] - m.y, P[ 2 ] - m.z ) };

	};
	return F;

};
// The page gets the helpers as source text: v1 helpers, then the extra ones.
export const HELPERS = { toString: () => '() => ( ' + EXTRA.toString() + ' )( ( ' + H1.toString() + ' )() )' };

const NEW = [

	// The rivals sprint up between the bunkers and fire on the run: the balls
	// pass the lens toward our side.
	{ id: 'S09', url: 'match', dur: 2.4, setup( S ) {

		F.reset();
		F.place( game.you, - 0.47, 12.2, 0 ); F.still();
		F.place( game.bots[ 0 ].player, - 4.2, - 10.5, 0 ); F.place( game.bots[ 1 ].player, - 2.6, - 11.8, 0 );
		const you = () => F.lead( { x: - 3.3, y: 1.2, z: - 3.6 }, game.you );
		F.puppetBot( 0, ( p, dt, inp, out ) => {

			// Sprint in, then shoulder the marker 0.25 s before the first shot.
			F.walkTo( p, inp, - 5.6, - 4.2, dt, film.t < 0.9 );
			const run = inp.yaw;
			F.botAim( p, inp, out, you(), F.fireAt( film.t, [ 1.15, 1.45, 1.75 ] ) );
			inp.yaw = film.t < 1.0 ? run : inp.yaw;

		} );
		F.puppetBot( 1, ( p, dt, inp, out ) => {

			if ( film.t > 0.3 ) F.walkTo( p, inp, - 2.2, - 7.3, dt, film.t < 1.35 );
			const run = inp.yaw;
			F.botAim( p, inp, out, you(), F.fireAt( film.t, [ 1.6, 1.9, 2.2 ] ) );
			inp.yaw = film.t < 1.4 ? run : inp.yaw;

		} );

	}, frame( S, k ) {

		F.cam( F.lerp( [ - 3.2, 0.6, - 3.4 ], [ - 3.5, 0.66, - 3.9 ], k ), F.lerp( [ - 4.0, 1.0, - 8.5 ], [ - 4.6, 1.05, - 6.6 ], k ) );

	} },

	// Over the shoulder: we strafe along the low wall and lead a rival who
	// sprints across the lane. The third ball takes him.
	{ id: 'S13', url: 'match', dur: 2.4, setup( S ) {

		F.reset(); F.idle( 0 );
		F.place( game.bots[ 0 ].player, - 9, - 9, 0 );
		F.place( game.bots[ 1 ].player, - 4.8, - 6.2, - Math.PI / 2 );
		F.puppetBot( 1, ( p, dt, inp ) => { F.walkTo( p, inp, 2.5, - 6.2, dt, true ); } );
		F.place( game.you, 0.9, 3.1, 0 );
		F.drive( ( pl, dt, m, e ) => {

			const P = F.lead( F.muzzle( pl ), game.bots[ 1 ].player ), a = F.angles( F.muzzle( pl ), P );
			m.yaw = F.turn( pl.aim.yaw, a.yaw, 4, dt ); m.pitch = a.pitch; m.moveX = film.t < 1.6 ? - 0.6 : 0;
			e.aim = true; e.fire = F.fireAt( film.t, [ 0.55, 0.9, 1.25, 1.6 ] );

		} );

	}, frame( S, k ) {

		const p = game.you.mover.state.pos, q = game.bots[ 1 ].player.mover.state.pos;
		F.cam( [ p.x + 0.55, 1.75, p.z + 1.05 ], [ ( p.x + q.x * 2 ) / 3, 1.1, ( p.z + q.z * 2 ) / 3 ] );

	} },

	// A rival breaks from bunker B at a run and fires: the balls crack past
	// the lens, a hand's width from the mask. "Got you!"
	{ id: 'S19', url: 'match', dur: 1.22, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, - 1.0, 3.3, F.yawTo( { x: - 1.0, z: 3.3 }, - 5, - 2.6 ) ); F.still();
		F.place( game.bots[ 0 ].player, - 5.4, - 3.2, 0 );
		F.puppetBot( 0, ( p, dt, inp, out ) => {

			F.walkTo( p, inp, - 2.6, - 4.6, dt, false );
			const e = game.you.eye;
			F.botAim( p, inp, out, F.drop( F.muzzle( p ), [ e.x + 0.32, e.y + 0.12, e.z ] ), F.fireAt( film.t, [ 0.3, 0.55, 0.8 ] ) );

		} );

	}, frame( S, k ) {

		const e = game.you.eye, q = game.bots[ 0 ].player.mover.state.pos;
		F.cam( [ e.x + 0.35, e.y - 0.05, e.z + 0.5 ], [ q.x, 1.2, q.z ] );

	} },

	// Slow motion: the rival sprints across, our ball meets him mid-stride.
	{ id: 'S22', url: 'match', dur: 2.4, speed: ( k, t ) => t < 0.5 ? 1 : t < 1.9 ? 0.15 : 0.5, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, 2.2, 1.6, 0 );
		F.place( game.bots[ 0 ].player, - 1.2, - 5.0, - Math.PI / 2 );
		F.puppetBot( 0, ( p, dt, inp ) => { F.walkTo( p, inp, 5, - 5.0, dt, true ); } );
		F.drive( ( pl, dt, m, e ) => {

			const P = F.lead( F.muzzle( pl ), game.bots[ 0 ].player, 0.08 ), a = F.angles( F.muzzle( pl ), P );
			m.yaw = a.yaw; m.pitch = a.pitch; e.aim = true;
			e.fire = F.fireAt( film.t, [ 0.44 ] );

		} );

	}, frame( S, k ) {

		const q = game.bots[ 0 ].player.mover.state.pos;
		F.cam( [ q.x - 1.2, 1.2, q.z + 2.0 ], [ q.x + 0.3, 1.2, q.z ] );

	} },

	// SPLAT!: flat on the ground, the child crawls up along the wall. The mayor
	// turns, the child freezes, the mayor looks away, the crawl goes on.
	{ id: 'S07', url: 'village', dur: 2.4, setup( S ) {

		F.puppetAdult( 1, ( p, dt, inp ) => {} ); F.place( game.splat.adults[ 1 ].player, - 4.0, 9.0, 0 );
		F.place( game.splat.adults[ 0 ].player, 1.4, - 3.2, Math.PI );
		F.place( game.you, 2.0, 5.2, 0 );
		F.drive( ( pl, dt, m ) => { m.prone = true; m.yaw = 0; m.pitch = 0.08; } );
		game.advance( 1.3 );
		F.puppetAdult( 0, ( p, dt, inp ) => {

			const look = film.t > 0.75 && film.t < 1.65 ? F.yawTo( p.mover.state.pos, 2.0, 4.0 ) : Math.PI - 0.6;
			inp.yaw = F.turn( p.aim.yaw, look, 3.2, dt );

		} );
		F.drive( ( pl, dt, m ) => { m.prone = true; m.yaw = 0; m.pitch = 0.08; m.moveZ = film.t < 0.85 || film.t > 1.75 ? 1 : 0; } );

	}, frame( S, k ) {

		const p = game.you.mover.state.pos;
		F.cam( [ p.x - 0.75, 0.42, p.z + 1.5 ], [ 1.5, 0.9, - 3.0 ] );

	} },

	// ---------------- TEMPLE ----------------
	// The hall under the aquarium: a rival sprints across the ring around the
	// fountain, our balls lead him, the last one takes him. The lens dollies in.
	{ id: 'S08', url: 'temple', env: 'indoor', dur: 2.4, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.bots[ 1 ].player, 30, - 3, 0 );
		F.place( game.bots[ 0 ].player, 9.5, 11.0, Math.PI / 2 );
		F.puppetBot( 0, ( p, dt, inp ) => { F.walkTo( p, inp, - 7.5, 12.5, dt, true ); } );
		F.place( game.you, - 13.5, 12.5, - Math.PI / 2 );
		F.drive( ( pl, dt, m, e ) => {

			const P = F.lead( F.muzzle( pl ), game.bots[ 0 ].player ), a = F.angles( F.muzzle( pl ), P );
			m.yaw = F.turn( pl.aim.yaw, a.yaw, 5, dt ); m.pitch = a.pitch; e.aim = true;
			e.fire = F.fireAt( film.t, [ 1.55, 1.8 ] );

		} );

	}, frame( S, k ) {

		const q = game.bots[ 0 ].player.mover.state.pos;
		S.look = S.look ?? [ q.x * 0.6, 2.0, q.z - 6 ];
		S.look = F.lerp( S.look, [ q.x * 0.6, 2.0, q.z - 6 ], 0.12 );
		F.cam( F.lerp( [ 2.0, 1.1, 19.5 ], [ - 0.5, 1.3, 18.0 ], F.ease( k ) ), S.look );

	} },

	// Slow motion in the temple: a rival dives for the east bunker, our burst
	// chases him across the ring and breaks on the bunker and on him.
	{ id: 'S21', url: 'temple', env: 'indoor', dur: 2.4, speed: () => 0.3, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.bots[ 1 ].player, 30, - 3, 0 );
		F.place( game.bots[ 0 ].player, 11.0, 7.0, Math.PI );
		F.puppetBot( 0, ( p, dt, inp ) => { inp.crouch = film.t > 1.5; F.walkTo( p, inp, 14.2, 1.6, dt, true ); } );
		F.place( game.you, 6.5, 15.5, 0 );
		F.drive( ( pl, dt, m, e ) => {

			const P = F.lead( F.muzzle( pl ), game.bots[ 0 ].player ), a = F.angles( F.muzzle( pl ), P );
			m.yaw = F.turn( pl.aim.yaw, a.yaw, 6, dt ); m.pitch = a.pitch; e.aim = true;
			e.fire = F.fireAt( film.t, [ 0.0, 0.4, 0.8, 1.2, 1.6 ] );

		} );

	}, frame( S, k ) {

		const q = game.bots[ 0 ].player.mover.state.pos;
		F.cam( F.lerp( [ 12.2, 1.0, 0.8 ], [ 12.5, 1.05, 1.1 ], k ), [ q.x, 1.1, q.z ] );

	} },

];

const ids = new Set( NEW.map( ( s ) => s.id ) );
export const shots = v1.map( ( s ) => ids.has( s.id ) ? NEW.find( ( n ) => n.id === s.id ) : s );
