// Firing from cover. Two rules, shared by the local player and the bots.
//
//   chooseLift   A crouched body behind low cover sees over it before its
//                marker does: the bore hangs under the eye. To fire, it
//                rises just enough for the bore to clear the top, as a
//                kneeling shooter comes up on his knee: head and shoulders
//                out, the rest still behind. The mover takes the height as
//                input.eyeLift (sim/movement.js, at most p.crouchLift).
//                Cover too tall for that rise gives 0: the body stays down.
//   gunSide      How far the marker hangs to the side of the eye, along the
//                view's right. leanReach.js steps a lean far enough for the
//                bore to pass the edge, not only the eye.
//
// The test is the one of markerClearance.js: a line from the body's axis at
// bore height, out along the aim to a little past the muzzle, for a marker of
// real thickness. What clears it is what lets a ball leave.
// No events: main.js calls it every frame for each body that wants to fire.

export const RISE = {
	step: 0.05, // m between the heights tried
	reach: 0.8, // m from the body's axis to a little past the muzzle on the sight
	radius: 0.06, // m, half the thickness of the marker and a margin: the marker's tuck (markerClearance.js) keeps 0.06 from cover
	eyeDrop: 0.12, // m from the eye down to the bore on the sight
	hipDrop: 0.22, // m from the eye down to the bore of a marker fired from the hip (measured crouched: 0.20)
	hold: 0.7, // s a fire press keeps a body up, without the sight
	wait: 0.6, // s a shot waits for the body to come up and the marker to rise over the top
};

const A = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 };
const opts = { ignorePlayerId: undefined, radius: 0 };

function boreClear( world, id, x, y, z, fx, fy, fz, P ) {

	A.x = x; A.y = y; A.z = z;
	B.x = x + fx * P.reach; B.y = y + fy * P.reach; B.z = z + fz * P.reach;
	opts.ignorePlayerId = id; opts.radius = P.radius;
	const h = world.segmentCast( A, B, opts );
	return ! h || !! h.playerId;

}

/**
 * The rise a crouched body needs to fire along its aim, in metres. 0 when the
 * bore is clear as it is, null when no rise up to p.crouchLift clears it.
 * @param {object} world
 * @param {object} st     the mover's state ({ pos, posture, mode })
 * @param {string} id     the body, whose own capsules are ignored
 * @param {number} yaw    the aim
 * @param {number} pitch
 * @param {object} mp     the mover's params ({ eye.crouch, crouchLift })
 * @param {object} [params]  RISE overrides (eyeDrop: a bot's hold)
 */
export function chooseLift( world, st, id, yaw, pitch, mp, params = {} ) {

	if ( st.mode !== 'ground' || st.posture !== 'crouch' ) return null;
	const P = { ...RISE, ...params };
	const cp = Math.cos( pitch ), fx = - Math.sin( yaw ) * cp, fy = Math.sin( pitch ), fz = - Math.cos( yaw ) * cp;
	const y0 = st.pos.y + mp.eye.crouch - P.eyeDrop;
	for ( let lift = 0; lift <= mp.crouchLift + 1e-6; lift += P.step ) {

		if ( boreClear( world, id, st.pos.x, y0 + lift, st.pos.z, fx, fy, fz, P ) ) return lift;

	}

	return null;

}

/**
 * One body's rise, frame after frame. A fire press keeps it up for `hold` s,
 * so a body that fires in bursts does not bob. mayFire holds a shot while the
 * body comes up, at most `wait` s; after that the shot goes, and breaks on
 * the cover as before (main.js barrelCut). The body is up when its eye has
 * reached the rise and its marker is no longer drawn down (markerClearance.js
 * tuck): a marker still lowered points at the floor, under the cover's top,
 * and a ball fired then breaks on the cover though nothing cuts the barrel.
 */
export function createRiser( params = {} ) {

	const P = { ...RISE, ...params };
	let hold = 0, waited = 0, lifting = 0;
	return {

		/** The input.eyeLift for this frame. want: the sight is on. fire: the trigger is down. */
		lift( dt, world, st, id, yaw, pitch, mp, want, fire ) {

			hold = fire ? P.hold : Math.max( 0, hold - dt );
			// Off the sight the marker hangs lower: the body comes up farther.
			const l = want || hold > 0 ? chooseLift( world, st, id, yaw, pitch, mp, want ? P : { ...P, eyeDrop: P.hipDrop } ) ?? 0 : 0;
			lifting = l;
			return l;

		},

		/**
		 * False while the body is still coming up behind its cover. cut: cover stands before the muzzle.
		 * st, mp: the mover's state and params. lowered: radians the marker is drawn down (tuck.out.lower).
		 */
		mayFire( dt, cut, st, mp, lowered = 0 ) {

			const up = ! cut && lowered < 0.05 && st.eyeHeight >= mp.eye.crouch + lifting - 0.02;
			if ( ! lifting || up || waited >= P.wait ) { waited = 0; return true; }
			waited += dt;
			return false;

		},

	};

}

/**
 * The marker's offset from the eye along the view's right, in metres:
 * positive when it hangs to the right. eye and muzzle: world points of the
 * last pose. 0 when the body has none.
 */
export function gunSide( eye, muzzle, yaw ) {

	if ( ! eye || ! muzzle ) return 0;
	return ( muzzle.x - eye.x ) * Math.cos( yaw ) - ( muzzle.z - eye.z ) * Math.sin( yaw );

}
