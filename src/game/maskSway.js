// How the mask's frame lags behind the head. The mask hangs on the face by a strap and a
// foam: when the head turns, stops or lands, the frame is a little late, overshoots by a
// millimetre and comes back. Five damped springs: pitch, yaw and roll (radians), and a
// shift sideways and up (metres), all in the camera's own frame.
// Pure maths: no three.js, no DOM. Event bus: none. maskFrame.js feeds it every frame.

export const SWAY = {
	hz: 7, damping: 0.35, // the strap: how fast it rings and how soon it settles
	turn: 0.07, roll: 0.1, // share of a change of the head's turn rate given to the frame, the other way
	push: 0.012, // same for a change of the head's speed, in m/s of the frame per m/s of the head
	maxAngle: 0.014, maxShift: 0.0015, // it never goes further: 0.8 degree, 1.5 mm
	maxTurnStep: 4, maxSpeedStep: 3, // a change larger than this in one frame is a teleport, not a motion
};

const AXES = [ 'rx', 'ry', 'rz', 'x', 'y' ];

export function createMaskSway( params = {} ) {

	const P = { ...SWAY, ...params }, w = 2 * Math.PI * P.hz;
	const pos = { rx: 0, ry: 0, rz: 0, x: 0, y: 0 }, vel = { rx: 0, ry: 0, rz: 0, x: 0, y: 0 };
	let last = null;
	const cut = ( v, m ) => Math.max( - m, Math.min( m, v ) );

	return {
		state: pos,
		reset() { for ( const a of AXES ) pos[ a ] = vel[ a ] = 0; last = null; },
		// omega: the head's turn rate (rad/s) round its own x (pitch), y (yaw), z (roll).
		// speed: the head's velocity (m/s) along its own x (right) and y (up).
		step( dt, omega, speed ) {

			if ( ! ( dt > 0 ) ) return pos;
			if ( last ) {

				// The frame keeps its motion while the head changes its own: it is kicked the other way.
				vel.rx -= cut( omega.x - last.ox, P.maxTurnStep ) * P.turn;
				vel.ry -= cut( omega.y - last.oy, P.maxTurnStep ) * P.turn;
				vel.rz -= cut( omega.z - last.oz, P.maxTurnStep ) * P.roll;
				vel.x -= cut( speed.x - last.sx, P.maxSpeedStep ) * P.push;
				vel.y -= cut( speed.y - last.sy, P.maxSpeedStep ) * P.push;

			}

			last = { ox: omega.x, oy: omega.y, oz: omega.z, sx: speed.x, sy: speed.y };
			// Small steps, so a long frame does not blow the springs up.
			const n = Math.max( 1, Math.ceil( dt * 240 ) ), h = dt / n;
			for ( let i = 0; i < n; i ++ ) for ( const a of AXES ) {

				vel[ a ] += ( - w * w * pos[ a ] - 2 * P.damping * w * vel[ a ] ) * h;
				pos[ a ] += vel[ a ] * h;
				const m = a === 'x' || a === 'y' ? P.maxShift : P.maxAngle;
				if ( Math.abs( pos[ a ] ) > m ) { pos[ a ] = cut( pos[ a ], m ); vel[ a ] = 0; }

			}

			return pos;

		},
	};

}
