// How far the local player steps sideways when he leans (the sim's
// input.leanReach). From the eye, as it is without the step, cast along the
// aim from 0.3, 0.4 and 0.5 m to the lean side. The smallest step whose line
// is clear wins, else 0.5. The ground does not block, a player does not
// either: only cover does. No events: main.js calls it once per frame.

export const LEAN_STEPS = [ 0.3, 0.4, 0.5 ];
const A = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 };

/**
 * @param {import('../sim/contracts.js').World} world
 * @param {import('../sim/contracts.js').MoverState} st
 * @param {number} side  sign of the lean, -1 left, 1 right
 * @param {string} id    the player, so his own capsule is ignored
 * @param {number} [range]  metres of the line
 */
export function chooseLeanReach( world, st, side, id, range = 6 ) {

	const sy = Math.sin( st.yaw ), cy = Math.cos( st.yaw ), cp = Math.cos( st.pitch ), sp = Math.sin( st.pitch );
	const rx = cy, rz = - sy;
	const off = st.leanOff || { x: 0, z: 0 };
	const ex = st.pos.x - off.x, ez = st.pos.z - off.z, ey = st.pos.y + st.eyeHeight;
	for ( const r of LEAN_STEPS ) {

		A.x = ex + rx * side * r; A.y = ey; A.z = ez + rz * side * r;
		B.x = A.x - sy * cp * range; B.y = A.y + sp * range; B.z = A.z - cy * cp * range;
		const hit = world.segmentCast( A, B, { ignorePlayerId: id } );
		if ( ! hit || hit.playerId || hit.colliderId === 'ground' ) return r;

	}

	return LEAN_STEPS[ LEAN_STEPS.length - 1 ];

}
