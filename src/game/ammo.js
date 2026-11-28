// The paint a player carries: the load of the hopper on the marker, and the
// spare balls in the pods on the pack. A shot takes one ball from the
// hopper. An empty hopper only clicks. A reload pours a pod into the
// hopper: it takes a few seconds, the marker is down for that time, and it
// pours what fits, one pod at most.
// No three.js: plain state, unit tested.
// Event bus: emits
//   ammoChanged    { playerId, hopper, capacity, spare, pods }
//   reloadStarted  { playerId, duration }
//   reloadEnded    { playerId, done }      done: false when it was cut short
//   markerEvent    { playerId, kind }      'dryFire' and 'reload', for the sound
// main.js asks canFire() before a shot and calls spend() after it. The HUD
// and the hopper's heap of balls listen to ammoChanged.

export const AMMO_DEFAULTS = {
	hopper: 200, // balls a full hopper holds
	pod: 140, // balls in one pod
	pods: 3, // pods carried at the start of a round
	reloadTime: 3.2, // seconds to open, pour and close
	dryGap: 0.3, // seconds between two clicks of an empty marker
};

export function createAmmo( { bus, playerId, params = {} } ) {

	const P = { ...AMMO_DEFAULTS, ...params };
	const s = { hopper: P.hopper, capacity: P.hopper, spare: P.pods * P.pod, reloading: false, progress: 0 };
	let t = 0, lastDry = - Infinity, clock = 0;
	const emit = ( type, payload ) => bus?.emit( type, { playerId, ...payload } );
	const pods = () => ( Number.isFinite( s.spare ) ? Math.ceil( s.spare / P.pod ) : Infinity );
	const changed = () => emit( 'ammoChanged', { hopper: s.hopper, capacity: s.capacity, spare: s.spare, pods: pods() } );

	return {
		params: P, state: s,
		get pods() { return pods(); },
		/** A ball is ready and the marker is not being loaded. */
		canFire: () => s.hopper > 0 && ! s.reloading,
		/** One ball has left the marker. */
		spend() {

			if ( s.hopper <= 0 ) return false;
			s.hopper --;
			changed();
			return true;

		},
		/** The trigger was pulled on an empty hopper: a click, not too often. */
		dry() {

			if ( s.hopper > 0 || s.reloading || clock - lastDry < P.dryGap ) return false;
			lastDry = clock;
			emit( 'markerEvent', { kind: 'dryFire' } );
			return true;

		},
		/** Starts pouring a pod. False if there is nothing to pour or no room for it. */
		startReload() {

			if ( s.reloading || s.spare <= 0 || s.hopper >= s.capacity ) return false;
			s.reloading = true; s.progress = 0; t = 0;
			emit( 'markerEvent', { kind: 'reload' } );
			emit( 'reloadStarted', { duration: P.reloadTime } );
			return true;

		},
		/** Cuts a reload short: nothing was poured. */
		cancel() {

			if ( ! s.reloading ) return false;
			s.reloading = false; s.progress = 0;
			emit( 'reloadEnded', { done: false } );
			return true;

		},
		update( dt ) {

			clock += dt;
			if ( ! s.reloading ) return;
			t += dt; s.progress = Math.min( 1, t / P.reloadTime );
			if ( t < P.reloadTime ) return;
			const poured = Math.min( P.pod, s.spare, s.capacity - s.hopper );
			s.hopper += poured; s.spare -= poured;
			s.reloading = false; s.progress = 0;
			changed();
			emit( 'reloadEnded', { done: true } );

		},
		/** A new round: a full hopper and all the pods. */
		refill() {

			s.hopper = s.capacity; s.spare = P.pods * P.pod; s.reloading = false; s.progress = 0;
			changed();

		},
	};

}
