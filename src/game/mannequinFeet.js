// Feet that stay where they stand. A body that turns or shifts on the spot
// keeps each foot planted on the ground, in world space, until it is too far
// from where it should be under the hips. Then that foot steps there in a
// short arc while the other one bears the weight. So a turn on the spot is
// made of steps, not of a body that spins on its soles.
// Pure: no scene objects. mannequin.js feeds it the body's place and yaw and
// blends the result into the foot targets while the body stands or crouches
// still. Body frame: -Z forward, +X right, turned by yaw about Y.
// Event bus: none.

const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
const ease = ( t ) => t * t * ( 3 - 2 * t );

export const FEET = {
	far: 0.13, // m a planted foot may be from its place before it steps
	turned: 0.5, // rad it may be turned from the hips
	lift: 0.07, // m, height of a step
	time: [ 0.16, 0.3 ], // s, a step during a fast turn and a slow one
	lead: 0.12, // s, a step lands where the hips will be by then
};

export function createFootPlanter( params = {} ) {

	const P = { ...FEET, ...params };
	const foot = () => ( { x: 0, z: 0, yaw: 0, t: - 1, fx: 0, fz: 0, fyaw: 0, T: P.time[ 1 ] } );
	const f = { L: foot(), R: foot() };
	const out = { L: { x: 0, y: 0, z: 0, yaw: 0 }, R: { x: 0, y: 0, z: 0, yaw: 0 }, swing: 0 };
	let last = 'R', yawWas = null, rate = 0, set = false;

	const home = ( o, k, yaw, at ) => {

		const h = o.home[ k ], c = Math.cos( yaw ), s = Math.sin( yaw );
		at.x = o.pos.x + ( h[ 0 ] * c + h[ 1 ] * s ) * o.scale;
		at.z = o.pos.z + ( - h[ 0 ] * s + h[ 1 ] * c ) * o.scale;
		return at;

	};
	const at = { x: 0, z: 0 };

	/**
	 * @param {number} dt
	 * @param {{ pos:{x:number,z:number}, yaw:number, scale:number, home:{L:number[],R:number[]}, hold:boolean }} o
	 *   home: where each foot belongs, [ x, z ] in the body frame. hold false: the feet follow the body.
	 * @returns the shared `out`: each foot's offset from its home place (body frame, metres of the body),
	 *   its lift and its turn from the hips; swing -1..1, which foot is in the air (L negative).
	 */
	function update( dt, o ) {

		const turn = yawWas === null ? 0 : wrap( o.yaw - yawWas );
		yawWas = o.yaw;
		if ( dt > 0 ) rate += ( turn / dt - rate ) * Math.min( 1, dt * 12 );
		out.swing = 0;
		for ( const k of [ 'L', 'R' ] ) {

			const p = f[ k ];
			// Not held, the first time, or a body moved from afar (a respawn): the foot is where it belongs.
			if ( ! o.hold || ! set || Math.hypot( p.x - o.pos.x, p.z - o.pos.z ) > 0.9 * o.scale ) { home( o, k, o.yaw, p ); p.yaw = o.yaw; p.t = - 1; }

		}

		set = true;
		if ( o.hold ) {

			const lead = Math.max( - 0.5, Math.min( 0.5, rate * P.lead ) );
			// A foot in the air goes on to where the hips will be.
			for ( const k of [ 'L', 'R' ] ) {

				const p = f[ k ];
				if ( p.t < 0 ) continue;
				p.t += dt / p.T;
				const u = Math.min( 1, p.t ), e = ease( u ), to = home( o, k, o.yaw + lead * ( 1 - u ), at );
				p.x = p.fx + ( to.x - p.fx ) * e; p.z = p.fz + ( to.z - p.fz ) * e;
				p.yaw = p.fyaw + wrap( o.yaw + lead * ( 1 - u ) - p.fyaw ) * e;
				if ( u >= 1 ) p.t = - 1; else out.swing = ( k === 'L' ? - 1 : 1 ) * Math.sin( Math.PI * u );

			}

			if ( f.L.t < 0 && f.R.t < 0 ) {

				// The foot that is furthest out steps. Even, the one on the side of the turn opens the way, then they alternate.
				let pick = null, worst = 1;
				for ( const k of [ 'L', 'R' ] ) {

					const p = f[ k ], h = home( o, k, o.yaw, at );
					let e = Math.hypot( p.x - h.x, p.z - h.z ) / ( P.far * o.scale ) + Math.abs( wrap( o.yaw - p.yaw ) ) / P.turned;
					if ( k !== last ) e += 0.15;
					if ( ( rate > 0.3 && k === 'L' ) || ( rate < - 0.3 && k === 'R' ) ) e += 0.1;
					if ( e > worst ) { worst = e; pick = k; }

				}

				if ( pick ) {

					const p = f[ pick ];
					p.t = 0; p.fx = p.x; p.fz = p.z; p.fyaw = p.yaw; last = pick;
					p.T = Math.max( P.time[ 0 ], Math.min( P.time[ 1 ], P.time[ 1 ] - 0.04 * Math.abs( rate ) ) );

				}

			}

		}

		const c = Math.cos( o.yaw ), s = Math.sin( o.yaw );
		for ( const k of [ 'L', 'R' ] ) {

			const p = f[ k ], q = out[ k ], h = home( o, k, o.yaw, at ), dx = ( p.x - h.x ) / o.scale, dz = ( p.z - h.z ) / o.scale;
			q.x = dx * c - dz * s; q.z = dx * s + dz * c;
			q.y = p.t >= 0 ? Math.sin( Math.PI * Math.min( 1, p.t ) ) * P.lift : 0;
			q.yaw = wrap( p.yaw - o.yaw );

		}

		return out;

	}

	return { update, out, params: P, reset() { yawWas = null; rate = 0; set = false; f.L.t = f.R.t = - 1; } };

}
