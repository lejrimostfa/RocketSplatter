// The visor in a sprint then at rest, seen through the player's eye.
//   node tools/trailer/shoot.mjs tools/captures/visorShots.mjs <outDir> V1 960 540
// PORT=<n> picks the dev server. Before and after: film the base commit's server, then the branch's.
// V1: 24 s of sprint round the field (a rectangle inside its nets), then 16 s standing
//     still facing its middle. The visor wipes itself 5 s after the stop (autoWipe.js).
import { HELPERS } from '../trailer/shots.mjs';

export { HELPERS };

export const shots = [

	{ id: 'V1', url: 'match', dur: 40, setup( S ) {

		F.reset(); F.idle( 0 ); F.idle( 1 );
		F.place( game.bots[ 0 ].player, - 3.6, - 30, 0 ); F.place( game.bots[ 1 ].player, 0.8, - 30, 0 );
		F.place( game.you, - 8, 12.5, - Math.PI / 2 ); F.fp();
		S.yaw = - Math.PI / 2; S.t = 0; S.leg = 0;
		const corners = [ [ 8, 13 ], [ 8, - 13 ], [ - 8, - 13 ], [ - 8, 13 ] ];
		F.drive( ( pl, dt, m ) => {

			S.t += dt;
			const at = pl.mover.state.pos;
			if ( S.t < 24 ) {

				const [ x, z ] = corners[ S.leg % 4 ];
				if ( Math.hypot( at.x - x, at.z - z ) < 2.5 ) S.leg ++;
				S.yaw = F.turn( S.yaw, F.yawTo( at, ...corners[ S.leg % 4 ] ), 3, dt ); m.moveZ = 1; m.sprint = true;

			}

			else S.yaw = F.turn( S.yaw, F.yawTo( at, 0, 0 ), 1.2, dt );
			m.yaw = S.yaw; m.pitch = 0;

		} );

	}, frame() {} },

];
