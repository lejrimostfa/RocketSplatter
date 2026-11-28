// How the gelatin shell of a paintball changes shape.
// The shell is elastic and full of liquid. So a kick makes it ring: long,
// then flat, then long again along the axis of the kick, less each time.
// Its volume stays the same: when it gets shorter it gets wider.
// Three kicks:
// - the shot. The ball leaves the barrel stretched along the bore.
// - a bounce. The ball leaves the surface flattened against it.
// - a break. The ball flattens on the surface, then it is gone and the mark
//   is what remains.
// Real shells ring at hundreds of hertz and break in under a millisecond.
// Nobody sees that at 60 pictures a second. So the times here are slowed to
// a few pictures, and the amounts are kept moderate.
// Pure maths, no three.js. Event bus: none. balls.js listens and draws.

export const SHAPE = {
	launchStretch: 0.3, // share of length added as the ball leaves the barrel
	wobbleHz: 10, // ringing of the shell, slowed to be seen: six pictures a swing at 60 a second
	wobbleTau: 0.18, // s, the ringing falls to a third in this time
	bounceSquash: 0.5, // share of thickness lost by the hardest bounce
	squashSpeed: 40, // m/s into the surface for that hardest bounce
	splatTime: 0.06, // s a breaking ball stays on the surface
	splatFlat: 0.3, // share of thickness left when it is gone
	maxAcross: 2, // the ball never gets wider than this, in its own widths
};

// Length along the axis of the kick, t seconds after it. 1 is the ball at
// rest. amp > 0 starts long, amp < 0 starts flat.
export function wobble( t, amp, S = SHAPE ) {

	if ( ! ( t >= 0 ) ) return 1;
	return 1 + amp * Math.exp( - t / S.wobbleTau ) * Math.cos( 2 * Math.PI * S.wobbleHz * t );

}

// Width across the axis for a given length along it, at constant volume.
export function across( along, S = SHAPE ) {

	return Math.min( S.maxAcross, 1 / Math.sqrt( Math.max( along, 1e-3 ) ) );

}

// The kick of a bounce, from the speed into the surface. Negative: flat first.
export function bounceKick( normalSpeed, S = SHAPE ) {

	return - S.bounceSquash * Math.min( 1, Math.max( 0, normalSpeed ) / S.squashSpeed );

}

// Thickness of a breaking ball along the normal, t seconds after contact.
// Fast at first, as the liquid has nowhere else to go.
export function splatAlong( t, S = SHAPE ) {

	const u = Math.min( 1, Math.max( 0, t / S.splatTime ) );
	return 1 - ( 1 - S.splatFlat ) * ( 1 - ( 1 - u ) * ( 1 - u ) );

}

/**
 * The 3 by 3 matrix that turns the unit ball into the drawn one.
 * wide * Streak( v, k ) * Deform( n, along, acr ):
 *   Deform scales by `along` on the axis n and by `acr` across it;
 *   Streak then scales by k along the travel v (the shutter streak).
 * @param out  9 numbers, column major
 * @param v, n  unit vectors { x, y, z }. A zero v gives no streak.
 */
export function shapeBasis( out, v, k, n, along, acr, wide ) {

	const vn = v.x * n.x + v.y * n.y + v.z * n.z, g = ( k - 1 ) * vn, d = along - acr;
	// Streak applied to n.
	const sx = n.x + g * v.x, sy = n.y + g * v.y, sz = n.z + g * v.z;
	const V = [ v.x, v.y, v.z ], N = [ n.x, n.y, n.z ], SN = [ sx, sy, sz ];
	for ( let c = 0; c < 3; c ++ ) for ( let r = 0; r < 3; r ++ )
		out[ c * 3 + r ] = wide * ( acr * ( ( r === c ? 1 : 0 ) + ( k - 1 ) * V[ r ] * V[ c ] ) + d * SN[ r ] * N[ c ] );
	return out;

}
