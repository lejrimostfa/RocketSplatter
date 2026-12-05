// Bodies bump: two that stand in the same place push each other apart, so nobody walks through a
// guard, a rival or a shopper. Pure, no three.js.
//   movers    players, bots and staff (sim/movement.js states). Two within `gap` of each other are
//             moved apart, half each, at most `most` metres a frame. The mover's own collision puts a
//             body back out of a wall at its next step, so a push never leaves it inside one.
//   civilians the crowd's agents (levels/crowd.js), which make room by themselves. A shopper is solid:
//             a mover that runs into one is put back out of him, all the overlap at once, so one who
//             stands, crouches or walks is an obstacle to go round. One who runs (faster than
//             `runs` m/s: vx, vz, the way he moved last frame, levels/life.js) bowls a mover over: it
//             is shoved `shove` m/s away from him, once per `shoveEvery` s for the same two.
//             A civilian is never moved here.
// Only bodies on the ground, at the same height, count: not one on a ladder, in a vault, in the
// duct above, or out of the round.
// bump() returns the pairs that met at more than `hard` m/s, for a sound: [ { a, b, speed, point } ].
// Event bus: none (levels/life.js emits bodiesBumped).

export const BUMP_DEFAULTS = { gap: 0.62, withCivilian: 0.55, most: 0.07, hard: 2.5, runs: 2.4, shove: 3, shoveEvery: 0.6 };

/**
 * @param {Array<{ id: string, state: object, on: boolean }>} movers  state: the mover's (pos, vel, mode); on: in the round
 * @param {Array<{ id: string, x: number, z: number, state: string, vx?: number, vz?: number }>} civilians
 * @param {object} [params]
 * @param {number} [time]  s, for the shove's once per shoveEvery
 */
export function bump( movers, civilians = [], params = BUMP_DEFAULTS, time = 0 ) {

	const P = params, met = [];
	const ok = ( m ) => m.on && m.state.mode === 'ground';
	for ( let i = 0; i < movers.length; i ++ ) {

		const A = movers[ i ], a = A.state.pos;
		if ( ! ok( A ) ) continue;
		for ( let j = i + 1; j < movers.length; j ++ ) {

			const B = movers[ j ], b = B.state.pos;
			if ( ! ok( B ) || Math.abs( a.y - b.y ) > 0.6 ) continue;
			const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot( dx, dz );
			if ( d >= P.gap ) continue;
			// On the very same spot (two bodies put there at once): apart along x, whatever the way.
			const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, k = Math.min( P.most, ( P.gap - d ) / 2 );
			a.x -= nx * k; a.z -= nz * k; b.x += nx * k; b.z += nz * k;
			const closing = ( A.state.vel.x - B.state.vel.x ) * nx + ( A.state.vel.z - B.state.vel.z ) * nz;
			if ( closing > P.hard ) met.push( { a: A.id, b: B.id, speed: closing, point: { x: ( a.x + b.x ) / 2, y: a.y + 1.2, z: ( a.z + b.z ) / 2 } } );

		}

		for ( const c of civilians ) {

			if ( a.y > 0.6 ) continue;
			const dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot( dx, dz );
			if ( d >= P.withCivilian || d < 1e-6 ) continue;
			const nx = dx / d, nz = dz / d, k = P.withCivilian - d;
			a.x -= nx * k; a.z -= nz * k;
			// He runs into the mover: it is shoved away from him.
			const cv = Math.hypot( c.vx ?? 0, c.vz ?? 0 ), into = - ( ( c.vx ?? 0 ) * nx + ( c.vz ?? 0 ) * nz );
			c.shoved ??= {};
			if ( cv > P.runs && into > 0 && ! ( time - ( c.shoved[ A.id ] ?? - Infinity ) < P.shoveEvery ) ) {

				c.shoved[ A.id ] = time;
				A.state.vel.x -= nx * P.shove; A.state.vel.z -= nz * P.shove;
				met.push( { a: c.id, b: A.id, speed: cv, point: { x: c.x, y: 1.2, z: c.z }, shove: true } );
				continue;

			}

			// The mover's way into him stops there.
			const closing = ( A.state.vel.x * nx + A.state.vel.z * nz );
			if ( closing > 0 ) { A.state.vel.x -= nx * closing; A.state.vel.z -= nz * closing; }
			if ( closing > P.hard ) met.push( { a: A.id, b: c.id, speed: closing, point: { x: c.x, y: 1.2, z: c.z } } );

		}

	}

	return met;

}
