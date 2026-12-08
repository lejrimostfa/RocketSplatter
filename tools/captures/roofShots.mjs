// The supermarket's roof route, filmed with tools/trailer/shoot.mjs (game clock, the game's sound):
//   PORT=5340 node tools/trailer/shoot.mjs tools/captures/roofShots.mjs <outDir> [ids|all] 960 540
// R1 to R3 run on any build, so the same script films a before and an after:
//   R1 yard     seen from the yard: the player walks into the back wall at the roof ladder (x 8.4) and keeps going
//   R2 skylight under a skylight, aim up and fire three balls at the glass
//   R3 vent     lying in the air duct, look down at the vent ahead and fire three balls
// R4 and R5 need the roof route (levels/supermarket/site.js ROOF_WAY):
//   R4 drop     on the roof by a skylight, jump onto its glass: it breaks and the body falls into the aisle
//   R5 hatch    walk off the roof into the hatch, down the shaft's ladder, crouch on its grille and fire down,
//               lie down, crawl east to the next vent and fire down through it
import { HELPERS as H1 } from '../trailer/shots.mjs';

const EXTRA = ( F ) => {

	// The player at a height (on the roof, in the duct), facing yaw. prone: lying down from the first frame.
	F.put = ( x, y, z, yaw, prone = false ) => {

		const p = game.you;
		p.mover.teleport( { x, y, z }, yaw );
		if ( prone ) p.mover.state.posture = 'prone';
		p.aim.yaw = p.bodyYaw = yaw; p.aim.pitch = 0;
		game.input.state.yaw = yaw; game.input.state.pitch = 0;

	};
	// The shoppers and staff keep out of the shot's way: each crouches where it stands.
	F.calm = () => game.bus.on( 'matchClock', () => { for ( const a of game.crowd?.agents ?? [] ) { a.state = 'hide'; a.refuge = a.node; a.route = null; a.heardAt = Infinity; } } );
	return F;

};

export const HELPERS = { toString: () => '() => ( ' + EXTRA.toString() + ' )( ( ' + H1.toString() + ' )() )' };

// The numbers are written out: each function runs in the page, away from this module.
// A skylight over the aisle at x -1.85, a vent at x -4.75 in the duct along z -1.7, the hatch at x 1.05.

export const shots = [

	{ id: 'R1', url: 'supermarket', dur: 9, env: 'outdoor', setup( S ) {

		F.reset(); F.calm();
		F.put( 8.4, 0, - 25.2, Math.PI );
		F.drive( ( pl, dt, m ) => { m.yaw = Math.PI; m.pitch = 0.2; if ( film.t > 0.4 ) m.moveZ = 1; } );

	}, frame() { F.cam( [ 12.6, 3.2, - 29.6 ], [ 8.4, 2.6, - 22.4 ] ); } },

	{ id: 'R2', url: 'supermarket', dur: 4.5, env: 'indoor', setup( S ) {

		F.reset(); F.calm();
		F.put( - 1.85, 0, 10, 0 );
		F.drive( ( pl, dt, m, e ) => { m.yaw = 0; m.pitch = Math.min( 1.25, film.t * 1.2 ); e.fire = F.fireAt( film.t, [ 1.3, 1.9, 2.5 ] ); } );

	}, frame() {} },

	{ id: 'R3', url: 'supermarket', dur: 5, env: 'indoor', setup( S ) {

		F.reset(); F.calm();
		F.put( - 4.75 - 1.85, 2.2, - 1.7, - Math.PI / 2, true ); // the muzzle 1.3 m ahead of the body, short of the vent
		F.drive( ( pl, dt, m, e ) => { m.prone = true; m.yaw = - Math.PI / 2; m.pitch = - Math.min( 0.8, film.t * 0.6 ); e.fire = F.fireAt( film.t, [ 2.0, 2.7, 3.4 ] ); } );

	}, frame() {} },

	{ id: 'R4', url: 'supermarket', dur: 5, env: 'indoor', setup( S ) {

		F.reset(); F.calm();
		F.put( 3.95 + 1.6, 4.4, 9, Math.PI / 2 );
		F.drive( ( pl, dt, m ) => { m.yaw = Math.PI / 2; m.pitch = - 0.35; if ( film.t > 0.6 && film.t < 1.3 ) { m.moveZ = 1; m.vault = m.jump = film.t > 1.0; } } );

	}, frame() {} },

	{ id: 'R5', url: 'supermarket', dur: 15, env: 'indoor', setup( S ) {

		F.reset(); F.calm();
		F.put( 1.05, 4.44, - 1.7 - 1.6, Math.PI );
		F.drive( ( pl, dt, m, e ) => {

			const t = film.t, s = pl.mover.state;
			if ( t < 4.2 ) { m.yaw = Math.PI; m.pitch = - 0.5; m.moveZ = t > 0.5 ? 1 : 0; return; } // off the edge, onto the ladder, down
			if ( t < 6.4 ) { m.yaw = Math.PI; m.crouch = true; m.pitch = - Math.min( 1.5, ( t - 4.2 ) * 1.2 ); e.fire = F.fireAt( t, [ 5.6 ] ); return; } // crouched on the shaft's grille
			m.prone = true; m.yaw = F.turn( pl.aim.yaw, - Math.PI / 2, 3, dt );
			if ( t > 7.4 ) m.moveX = Math.max( - 1, Math.min( 1, ( - 1.7 - s.pos.z ) * 6 ) ); // back to the duct's axis: the muzzle, 10 cm right of it, falls between two bars
			if ( t < 10.8 ) { m.pitch = 0; m.moveZ = t > 7 && s.pos.x < 3.95 - 1.85 ? 1 : 0; return; } // crawl east to the next vent
			m.pitch = - Math.min( 0.8, ( t - 10.8 ) * 0.8 ); e.fire = F.fireAt( t, [ 12.4, 13.1, 13.8 ] );

		} );

	}, frame() {} },

];
