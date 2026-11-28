// The gestures of a reload, as numbers a body can pose. The phases and
// their lengths come from ammo.js. This file turns them into:
//   reach  0..1  the left hand has left the marker
//   at     0..1  where that hand is: 0 at the pack, 1 over the hopper
//   tilt   0..1  the pod is tipped into the opening
//   lid    0..1  the lid of the hopper is open
//   pod    the pod is in the hand
//   drop   true for one update: the empty pod has just been let go
// The order of a full reload: the hand goes back to the pack, comes round
// with a pod, the thumb flips the lid, the forearm rolls and the balls run,
// the pod is tipped back, the lid is shut, the pod is dropped and the hand
// returns. A reload cut short lets everything come back at once.
// No three.js: plain numbers, unit tested.
// Event bus: none. hopper.js feeds it the reload events and reads `out`.

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

/**
 * Where the gestures should be at progress u (0..1) of a phase. `phase`
 * null: at rest, nothing in the hand. Writes reach, at, tilt, lid, pod.
 */
export function reloadTargets( phase, u, out = {} ) {

	out.reach = 1; out.at = 1; out.tilt = 0; out.lid = 1; out.pod = true;
	if ( phase === 'fetch' ) { out.reach = smooth( 0, 0.35, u ); out.at = smooth( 0.5, 1, u ); out.lid = 0; out.pod = u >= 0.45; }
	else if ( phase === 'open' ) { out.lid = smooth( 0, 0.8, u ); out.tilt = 0.25 * smooth( 0.3, 1, u ); }
	else if ( phase === 'pour' ) out.tilt = 1;
	else if ( phase === 'close' ) { out.tilt = 1 - smooth( 0, 0.6, u ); out.lid = 1 - smooth( 0.45, 1, u ); }
	else if ( phase === 'back' ) { out.reach = 1 - smooth( 0, 1, u ); out.lid = 0; out.pod = false; }
	else { out.reach = 0; out.lid = 0; out.pod = false; }
	return out;

}

export function createReloadAnim() {

	const out = { reach: 0, at: 0, tilt: 0, lid: 0, pod: false, drop: false }, want = {};
	let phase = null, t = 0, duration = 1, letGo = false;
	return {
		out,
		get phase() { return phase; },
		/** A phase of the reload begins (reloadPhase). */
		setPhase( name, seconds ) { phase = name; t = 0; duration = Math.max( 1e-6, seconds ); if ( name === 'back' ) letGo = true; },
		/** The reload is over (reloadEnded), finished or cut short. */
		end() { phase = null; },
		update( dt ) {

			t += dt;
			reloadTargets( phase, Math.min( 1, t / duration ), want );
			// The hand and the pod have weight: they follow, a little late.
			const k = 1 - Math.exp( - dt / 0.045 ), kLid = 1 - Math.exp( - dt / 0.025 );
			out.reach += ( want.reach - out.reach ) * k;
			out.tilt += ( want.tilt - out.tilt ) * k;
			out.lid += ( want.lid - out.lid ) * kLid;
			// Cut short: the hand goes straight back from where it was.
			if ( phase ) out.at += ( want.at - out.at ) * k; else if ( out.reach < 0.01 ) out.at = 0;
			out.pod = phase ? want.pod : out.pod && out.reach > 0.5;
			out.drop = letGo; letGo = false;
			return out;

		},
	};

}
