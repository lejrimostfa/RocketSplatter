// How far a body steps sideways when it leans (the sim's input.leanReach).
// From the eye, as it is without the step, cast along the aim from 0.3 to
// 0.6 m to the lean side. The smallest step whose line is clear wins, else
// 0.6. With `gun` (riseToFire.js gunSide) the bore must clear too: a line
// `gun` m to the right of the eye and `drop` m under it, `boreRange` m long,
// for a marker of real thickness. The marker hangs right of the eye, so a
// lean to the left steps a little farther. The ground does not block, a
// player does not either: only cover does. No events: main.js calls it once
// per frame, for the player and for each leaning bot.

export const LEAN_STEPS = [ 0.3, 0.4, 0.5, 0.6 ];
const A = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 };
const BORE = { ignorePlayerId: undefined, radius: 0.03 };
const clear = ( h ) => ! h || h.playerId || h.colliderId === 'ground';

/**
 * @param {import('../sim/contracts.js').World} world
 * @param {import('../sim/contracts.js').MoverState} st
 * @param {number} side  sign of the lean, -1 left, 1 right
 * @param {string} id    the player, so his own capsule is ignored
 * @param {number} [range]  metres of the line
 * @param {{ gun?: number, drop?: number, boreRange?: number }} [bore]  the marker's line, see above
 */
export function chooseLeanReach( world, st, side, id, range = 6, { gun = null, drop = 0.12, boreRange = 1.5 } = {} ) {

	const sy = Math.sin( st.yaw ), cy = Math.cos( st.yaw ), cp = Math.cos( st.pitch ), sp = Math.sin( st.pitch );
	const rx = cy, rz = - sy;
	const off = st.leanOff || { x: 0, z: 0 };
	const ex = st.pos.x - off.x, ez = st.pos.z - off.z, ey = st.pos.y + st.eyeHeight;
	for ( const r of LEAN_STEPS ) {

		A.x = ex + rx * side * r; A.y = ey; A.z = ez + rz * side * r;
		B.x = A.x - sy * cp * range; B.y = A.y + sp * range; B.z = A.z - cy * cp * range;
		if ( ! clear( world.segmentCast( A, B, { ignorePlayerId: id } ) ) ) continue;
		if ( gun === null ) return r;
		A.x += rx * gun; A.y -= drop; A.z += rz * gun;
		B.x = A.x - sy * cp * boreRange; B.y = A.y + sp * boreRange; B.z = A.z - cy * cp * boreRange;
		BORE.ignorePlayerId = id;
		if ( clear( world.segmentCast( A, B, BORE ) ) ) return r;

	}

	return LEAN_STEPS[ LEAN_STEPS.length - 1 ];

}
