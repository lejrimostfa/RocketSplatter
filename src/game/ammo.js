// The paint a player carries: the load of the hopper on the marker, and the
// spare balls in the pods on the pack. A shot takes one ball from the
// hopper. An empty hopper only clicks. A reload pours a pod into the
// hopper, ball by ball. It has five phases, in order:
//   fetch  the left hand takes a pod from the pack
//   open   the lid of the hopper opens
//   pour   the balls run in at pourRate. The hopper's count goes up live.
//   close  the pod is tipped back, the lid shuts
//   back   the hand returns to the marker
// The marker is down for all of it. A reload cut short keeps the balls
// already in the hopper. The rest stay in the pod.
// No three.js: plain state, unit tested.
// Event bus: emits
//   ammoChanged    { playerId, hopper, capacity, spare, pods, cause }
//                  cause: 'shot', 'pour', 'refill' or 'confiscated'
//   reloadStarted  { playerId, duration, balls }
//   reloadPhase    { playerId, phase, duration }
//   reloadEnded    { playerId, done }      done: false when it was cut short
//   markerEvent    { playerId, kind }      'dryFire', 'lid' and 'reload', for the sound
// main.js asks canFire() before a shot and calls spend() after it. The HUD
// listens to ammoChanged. The hopper on the marker (hopper.js) follows the
// same events: one ball out per shot, one ball in per ball poured.

export const AMMO_DEFAULTS = {
	hopper: 200, // balls a full hopper holds
	pod: 140, // balls in one pod
	pods: 3, // pods carried at the start of a round
	fetch: 0.8, // seconds for the hand to bring a pod over the hopper
	open: 0.2, // seconds to flip the lid
	pourRate: 90, // balls per second out of a tipped pod
	close: 0.3, // seconds to tip the pod back and shut the lid
	back: 0.35, // seconds for the hand to return to the marker
	pourSound: 0.3, // seconds between two rattles while the balls run
	dryGap: 0.3, // seconds between two clicks of an empty marker
};

export const RELOAD_PHASES = [ 'fetch', 'open', 'pour', 'close', 'back' ];

/** Seconds a reload of `balls` balls takes: 3.2 s for a full pod. */
export const reloadTime = ( balls = AMMO_DEFAULTS.pod, P = AMMO_DEFAULTS ) => P.fetch + P.open + balls / P.pourRate + P.close + P.back;

export function createAmmo( { bus, playerId, params = {} } ) {

	const P = { ...AMMO_DEFAULTS, ...params };
	const s = { hopper: P.hopper, capacity: P.hopper, spare: P.pods * P.pod, reloading: false, phase: null, progress: 0, toPour: 0, poured: 0 };
	let t = 0, elapsed = 0, total = 0, sound = 0, lastDry = - Infinity, clock = 0;
	const emit = ( type, payload ) => bus?.emit( type, { playerId, ...payload } );
	const pods = () => ( Number.isFinite( s.spare ) ? Math.ceil( s.spare / P.pod ) : Infinity );
	const changed = ( cause ) => emit( 'ammoChanged', { hopper: s.hopper, capacity: s.capacity, spare: s.spare, pods: pods(), cause } );
	const phaseTime = ( phase ) => Math.max( 1e-6, phase === 'pour' ? s.toPour / P.pourRate : P[ phase ] );

	function enter( phase ) {

		s.phase = phase; t = 0;
		if ( phase === 'open' || phase === 'close' ) emit( 'markerEvent', { kind: 'lid' } );
		if ( phase === 'pour' ) sound = 0;
		emit( 'reloadPhase', { phase, duration: phaseTime( phase ) } );

	}

	function stop( done ) {

		s.reloading = false; s.phase = null; s.progress = 0;
		emit( 'reloadEnded', { done } );

	}

	/** Balls that have left the pod by now go into the hopper, one event each. */
	function pourTo( n ) {

		while ( s.poured < Math.min( n, s.toPour ) ) {

			s.hopper ++; s.spare --; s.poured ++;
			changed( 'pour' );

		}

	}

	return {
		params: P, state: s,
		get pods() { return pods(); },
		/** A ball is ready and the marker is not being loaded. */
		canFire: () => s.hopper > 0 && ! s.reloading,
		/** One ball has left the marker. */
		spend() {

			if ( s.hopper <= 0 ) return false;
			s.hopper --;
			changed( 'shot' );
			return true;

		},
		/** The trigger was pulled on an empty hopper: a click, not too often. */
		dry() {

			if ( s.hopper > 0 || s.reloading || clock - lastDry < P.dryGap ) return false;
			lastDry = clock;
			emit( 'markerEvent', { kind: 'dryFire' } );
			return true;

		},
		/** Starts a reload. False if there is nothing to pour or no room for it. */
		startReload() {

			if ( s.reloading || s.spare <= 0 || s.hopper >= s.capacity ) return false;
			s.reloading = true; s.progress = 0; s.poured = 0; elapsed = 0;
			s.toPour = Math.min( P.pod, s.spare, s.capacity - s.hopper );
			total = reloadTime( s.toPour, P );
			emit( 'reloadStarted', { duration: total, balls: s.toPour } );
			enter( 'fetch' );
			return true;

		},
		/** Cuts a reload short. The balls already poured stay in the hopper. */
		cancel() {

			if ( ! s.reloading ) return false;
			stop( false );
			return true;

		},
		update( dt ) {

			clock += dt;
			let left = dt;
			while ( s.reloading && left > 0 ) {

				const duration = phaseTime( s.phase ), use = Math.min( left, duration - t );
				t += use; left -= use; elapsed += use;
				if ( s.phase === 'pour' ) {

					// The balls knock all the way down: one rattle now, then one every pourSound.
					sound -= use;
					if ( sound <= 0 ) { sound += P.pourSound; emit( 'markerEvent', { kind: 'reload' } ); }
					pourTo( Math.floor( t * P.pourRate + 1e-6 ) );

				}

				if ( t < duration - 1e-9 ) break;
				if ( s.phase === 'pour' ) pourTo( s.toPour );
				const next = RELOAD_PHASES[ RELOAD_PHASES.indexOf( s.phase ) + 1 ];
				if ( next ) enter( next ); else stop( true );

			}

			if ( s.reloading ) s.progress = Math.min( 1, elapsed / total );

		},
		/** The pods are taken away (SPLAT!, being caught). The hopper keeps its balls. */
		confiscate() {

			const was = s.reloading;
			s.spare = 0;
			if ( was ) stop( false );
			changed( 'confiscated' );

		},
		/** The hopper holds exactly n balls, with no pod (the elements mode: the balls come from reservoirs). */
		set( n ) {

			const was = s.reloading;
			s.hopper = Math.max( 0, Math.min( s.capacity, Math.round( n ) ) ); s.spare = 0;
			if ( was ) stop( false );
			changed( 'refill' );

		},
		/** A new round: a full hopper and all the pods. */
		refill() {

			const was = s.reloading;
			s.hopper = s.capacity; s.spare = P.pods * P.pod;
			if ( was ) stop( false );
			changed( 'refill' );

		},
	};

}
