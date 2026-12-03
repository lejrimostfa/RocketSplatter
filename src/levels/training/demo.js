// Plays the training course from its stands' demo steps (stands.js): the
// input of one frame for a body that does every stand as it should. The
// tests walk the whole course with it, so a stand that can no longer be
// done fails a test. No bus.

const still = () => ( { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false } );

/** @param {object[]} stands  layoutCourse().stands */
export function createDemoRun( stands ) {

	const steps = stands.flatMap( ( s ) => s.demo.map( ( d ) => ( { ...d, x: s.x0 + d.to[ 0 ], z: d.to[ 1 ], stand: s.index } ) ) );
	let i = 0, frames = 0;
	return {

		get step() { return steps[ i ] ?? null; },
		/** The input for this frame, or null when the last step is done. s: the mover's state. guard: the stand's guard ({ pos, vel }), if any. */
		input( s, guard = null ) {

			for ( ; i < steps.length; i ++, frames = 0 ) {

				const d = steps[ i ], near = Math.hypot( d.x - s.pos.x, d.z - s.pos.z );
				if ( ! ( d.fall ? near < 1 && s.pos.y < 0.3 && s.mode === 'ground' : near < ( d.within ?? 0.35 ) && Math.abs( s.pos.y - ( d.y ?? 0 ) ) < 0.4 ) ) break;

			}

			const d = steps[ i ];
			if ( ! d ) return null;
			const dx = d.x - s.pos.x, dz = d.z - s.pos.z, lying = s.posture === 'prone', input = still();
			// A step that waits for the guard: still, as low as the step before left it, until he is where the step wants him.
			if ( d.when && ! d.go ) { if ( guard && d.when( guard ) ) d.go = true; else { input.yaw = s.yaw; input.crouch = !! steps[ i - 1 ]?.crouch; input.prone = !! steps[ i - 1 ]?.prone; return input; } }
			input.yaw = Math.atan2( - dx, - dz ); input.pitch = d.pitch ?? 0;
			input.prone = !! d.prone; input.crouch = !! d.crouch; input.sprint = !! d.sprint; input.lean = d.lean ?? 0;
			// Lying down first, then the crawl: a body that lies down while it walks slides on.
			input.moveZ = d.prone && ! lying ? 0 : 1;
			input.slide = !! d.slide && frames === 0;
			input.vault = !! d.vault && frames % 15 === 14;
			frames ++;
			return input;

		},

	};

}
