// Motion test shots: the same scripted moves filmed from a fixed side camera,
// to compare how bodies move before and after a change to the animation.
//   node ../trailer/shoot.mjs shots.mjs <outDir> all 960 540
// (run from tools/motion; the dev server listens on port 5324, or PORT=<n>).
// Before and after: film once against the main checkout's server, once against the branch's.
// M1 bot: stand, walk, sprint, stop, shoulder and fire.
// M2 bot: turn round on the spot, crouch, prone, stand.
// M3 player seen from outside: sprint and vault the low wall.
// M4 village: the mayor walks, stops, turns round, walks back.
// M5 player seen from outside: the moves of M1.
// M6 bot: goes prone and crawls.
import { HELPERS as H1 } from '../trailer/shots.mjs';

const EXTRA = ( F ) => {

	// Stand, walk, sprint, stop, then turn a quarter toward the camera and aim.
	F.runLine = ( t, inp, yaw0 ) => {

		inp.yaw = yaw0; inp.pitch = 0;
		if ( t > 0.6 && t < 2.0 ) inp.moveZ = 0.5;
		if ( t >= 2.0 && t < 3.6 ) { inp.moveZ = 1; inp.sprint = true; }
		return t > 4.3;

	};
	F.side = ( pos, dist = 4, h = 1.05 ) => F.cam( [ pos.x, h, pos.z + dist ], [ pos.x, 0.95, pos.z ] );
	return F;

};

export const HELPERS = { toString: () => '() => ( ' + EXTRA.toString() + ' )( ( ' + H1.toString() + ' )() )' };

const RIGHT = - Math.PI / 2; // yaw that faces +X

export const shots = [

	{ id: 'M1', url: 'match', dur: 6, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, 9, - 2, 0 ); F.still();
		const b = game.bots[ 0 ].player;
		F.place( b, - 7, 7.5, - Math.PI / 2 );
		F.puppetBot( 0, ( p, dt, inp, out ) => {

			const t = film.t;
			if ( F.runLine( t, inp, - Math.PI / 2 ) ) {

				inp.yaw = F.turn( p.aim.yaw, - Math.PI, 4.19, dt );
				out.sight = true;
				if ( F.fireAt( t, [ 5.2, 5.5 ] ) ) out.fire = { dir: new F.V3( 0, 0, 1 ) };

			}

		} );

	}, frame( S ) { F.side( game.bots[ 0 ].player.mover.state.pos ); } },

	{ id: 'M2', url: 'match', dur: 6, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, 9, - 2, 0 ); F.still();
		F.place( game.bots[ 0 ].player, - 4, 7.5, - Math.PI / 2 );
		F.puppetBot( 0, ( p, dt, inp ) => {

			const t = film.t;
			inp.yaw = F.turn( p.aim.yaw, t > 0.5 ? Math.PI / 2 : - Math.PI / 2, 4.19, dt );
			inp.crouch = t > 2.0 && t < 3.2;
			inp.prone = t >= 3.2 && t < 4.6;

		} );

	}, frame( S ) { F.side( game.bots[ 0 ].player.mover.state.pos, 3.2, 0.9 ); } },

	{ id: 'M3', url: 'match', dur: 2.4, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.you, 3.1, 4.4, 0 );
		F.drive( ( pl, dt, m ) => { const z = pl.mover.state.pos.z; m.yaw = 0; m.moveZ = 1; m.sprint = true; if ( z - ( - 0.6 ) < 1.0 && ! pl.mover.state.vault?.active ) m.vault = true; } );

	}, frame( S ) { const p = game.you.mover.state.pos; F.cam( [ p.x + 4, 1.0, p.z ], [ p.x, 0.95, p.z ] ); } },

	{ id: 'M4', url: 'village', dur: 7, setup( S ) {

		F.reset();
		// On the road, south of his car, facing north: a clear stretch.
		const a = game.splat.adults[ 0 ].player;
		F.place( a, 0.3, 10.2, 0 ); S.yaw0 = 0;
		F.puppetAdult( 1, () => {} ); F.place( game.splat.adults[ 1 ].player, - 4.0, - 9.0, 0 );
		F.puppetAdult( 0, ( p, dt, inp ) => {

			const t = film.t, back = t > 3.2;
			inp.yaw = F.turn( p.aim.yaw, back ? S.yaw0 + Math.PI : S.yaw0, 3.84, dt );
			if ( ( t > 0.4 && t < 2.4 ) || t > 4.6 ) inp.moveZ = 0.42;

		} );

	}, frame( S ) {

		// A fixed camera on the west verge, across the road from him.
		const p = game.splat.adults[ 0 ].player.mover.state.pos;
		F.cam( [ - 3.4, 1.3, 8.4 ], [ p.x, 1.0, p.z ] );

	} },

	{ id: 'M5', url: 'match', dur: 6, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.you, - 7, 7.5, - Math.PI / 2 );
		F.drive( ( pl, dt, m, e ) => {

			const t = film.t;
			if ( F.runLine( t, m, - Math.PI / 2 ) ) { m.yaw = F.turn( pl.aim.yaw, - Math.PI, 4.19, dt ); e.aim = true; e.fire = F.fireAt( t, [ 5.2, 5.5 ] ); }

		} );

	}, frame( S ) { F.side( game.you.mover.state.pos ); } },

	{ id: 'M6', url: 'match', dur: 5, setup( S ) {

		F.reset(); F.idle( 1 );
		F.place( game.you, 9, - 2, 0 ); F.still();
		F.place( game.bots[ 0 ].player, - 7, 7.5, - Math.PI / 2 );
		F.puppetBot( 0, ( p, dt, inp ) => { inp.yaw = - Math.PI / 2; inp.prone = film.t > 0.3; if ( film.t > 1.2 ) inp.moveZ = 1; } );

	}, frame( S ) { const p = game.bots[ 0 ].player.mover.state.pos; F.cam( [ p.x + 0.6, 1.5, p.z + 2.6 ], [ p.x, 0.2, p.z ] ); } },

];
