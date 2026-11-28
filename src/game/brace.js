// Leaning on cover. A player who pushes into an obstacle becomes braced, and
// stays braced after letting go of the key for as long as the body rests
// against the same obstacle. Walking off, or losing contact, ends it.
// Braced means: a steadier bore (aimModel.js), a dent held in an inflatable,
// and one thud when the body meets the cover.
// Pure: no three.js. main.js runs it for every player and emits
// `coverTouched` on the bus when `touched` comes back true.

export const BRACE = { push: 0.15, rise: 8, fall: 5, restSpeed: 0.7 };

// b: { value, on, wasTouching } kept per player. s: MoverState.
// Returns { value 0..1, touched: true on the frame the body meets cover, strength }.
export function updateBrace( dt, b, s ) {

	const c = s.contact, id = c?.colliderId ?? null;
	const grounded = s.mode === 'ground', pushing = grounded && id && ( c.pressure ?? 0 ) > BRACE.push;
	if ( pushing ) b.on = id;
	// Resting: still against the obstacle that was pushed, and not walking away.
	const resting = grounded && id && id === b.on && ( s.speed ?? 0 ) < BRACE.restSpeed;
	const want = pushing || ( resting && b.value > 0.05 ) ? 1 : 0;
	if ( ! resting && ! pushing ) b.on = null;
	b.value += ( want - b.value ) * Math.min( 1, dt * ( want ? BRACE.rise : BRACE.fall ) );
	// One thud per meeting: the first frame of pushing after not touching.
	const touched = pushing && ! b.wasPushing;
	const strength = touched ? Math.min( 1, 0.25 + ( b.lastSpeed ?? 0 ) / 5 ) : 0;
	b.wasPushing = pushing || ( b.wasPushing && resting );
	b.lastSpeed = s.speed ?? 0;
	return { value: b.value, touched, strength };

}

export const createBrace = () => ( { value: 0, on: null, wasPushing: false, lastSpeed: 0 } );
