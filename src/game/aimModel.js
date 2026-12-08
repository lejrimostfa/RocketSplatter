// Where the barrel really points, relative to where the eye looks.
// The marker is a mass held by two arms on a body. This module turns the
// state of that body into the angle between the bore and the line of sight.
// The shot leaves along the bore, so everything here decides where the
// ball goes. No three.js: it is pure, seeded, and unit tested.
//
//   inertia   the marker trails a turn of the view and overshoots when the
//             turn stops. Shouldered and sighted it is stiff, at the hip
//             it is loose.
//   stance    prone is the steadiest, then crouch, then standing. A slide
//             or a jump is the worst. Leaning costs a little. A body braced
//             on cover is steadier.
//   breath    a slow figure of eight that grows with exertion.
//   pulse     out of breath, each heartbeat jerks the muzzle up a little,
//             faster and harder as exertion grows.
//   gait      every step throws the muzzle; faster steps throw it farther.
//   tremor    small random motion of the hands.
//   fatigue   a marker held up on the sight gets heavy after a few seconds.
//   knocks    recoil, a landing, a ball passing close.
//
// update() returns the offsets the body pose takes for the marker
// ( swayX, swayY in radians ) and `error`, their size, for a readout.
// Event bus: none. bodycam.js feeds it and listens for the knocks.

export const AIM_DEFAULTS = {
	stance: { stand: 1, crouch: 0.6, prone: 0.3, slide: 1.9, kneeSlide: 1.5, air: 2.6, vault: 3 },
	leanCost: 0.3, // added share at full lean
	braced: 0.55, // multiplier when pressed on cover
	sighted: 0.5, // multiplier with the marker on the sight
	// Out of breath the aim must suffer (the user, 2026-12-08): breathExertion was 0.026
	// (0.9 degree on the sight at full exertion), the tremor grew 3 times, and there was no pulse.
	breath: 0.0065, breathExertion: 0.05, // radians at rest, and added at full exertion
	pulse: 0.004, pulseRest: 1.2, pulseRun: 1.7, // radians at full exertion; beats a second at rest, and added at full exertion
	tremorExertion: 4, // the tremor at full exertion is 1 + this times its rest
	gait: 0.0075, // radians per m/s of speed
	tremor: 0.0032,
	fatigueAfter: 5, fatigueFull: 16, fatigueGain: 1.6, // seconds on the sight, and the extra sway at the end
	hip: { freq: 3.2, damp: 0.5, inertia: 0.055 }, // spring of the marker held low
	sight: { freq: 6.5, damp: 0.7, inertia: 0.022 }, // and on the shoulder
	maxLag: 0.2, // radians: the arms stop the marker there
};

export function createAimModel( { params = {}, rng = Math.random } = {} ) {

	const P = { ...AIM_DEFAULTS, ...params };
	// Lag of the marker behind the view, a spring in each axis.
	const lag = { x: 0, y: 0, vx: 0, vy: 0 };
	const knock = { x: 0, y: 0, vx: 0, vy: 0 };
	const noise = { x: 0, y: 0, tx: 0, ty: 0, t: 0 };
	let breath = 0, beat = 0, fatigue = 0, held = 0, lastYaw = null, lastPitch = 0;
	const out = { swayX: 0, swayY: 0, error: 0, stability: 1, fatigue: 0 };
	const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );

	// How unsteady the body is: 1 is standing still, lower is better.
	function stanceFactor( s, sight ) {

		const mode = s.mode === 'ground' ? s.posture : s.mode;
		let f = P.stance[ mode ] ?? 1;
		f *= 1 + P.leanCost * Math.abs( s.lean ?? 0 );
		// `brace` (brace.js) holds after the push; without it, the raw pressure serves.
		const brace = s.brace ?? ( ( s.contact?.pressure ?? 0 ) > 0.1 ? 1 : 0 );
		if ( s.mode === 'ground' ) f *= 1 + ( P.braced - 1 ) * Math.min( 1, brace );
		return f * ( 1 + ( P.sighted - 1 ) * sight );

	}

	// A blow to the hands, in radians per second: recoil, a landing, a near miss.
	function kick( x, y ) { knock.vx += x; knock.vy += y; }

	// s: MoverState. sight: 0..1. Returns the shared `out` object.
	function update( dt, s, aimYaw, aimPitch, sight = 0 ) {

		if ( dt <= 0 ) return out;
		if ( lastYaw === null ) { lastYaw = aimYaw; lastPitch = aimPitch; }
		const wy = wrap( aimYaw - lastYaw ) / dt, wp = ( aimPitch - lastPitch ) / dt;
		lastYaw = aimYaw; lastPitch = aimPitch;
		const stance = stanceFactor( s, sight );

		// Inertia: the view turns, the mass stays behind, the arms pull it back.
		const mix = ( a, b ) => a + ( b - a ) * sight;
		const w0 = 2 * Math.PI * mix( P.hip.freq, P.sight.freq ), z = mix( P.hip.damp, P.sight.damp ), m = mix( P.hip.inertia, P.sight.inertia );
		const h = Math.min( dt, 1 / 60 ), steps = Math.ceil( dt / h );
		for ( let i = 0; i < steps; i ++ ) {

			const k = dt / steps;
			lag.vx += ( - w0 * w0 * lag.x - 2 * z * w0 * lag.vx ) * k - wy * m * w0 * w0 * k;
			lag.vy += ( - w0 * w0 * lag.y - 2 * z * w0 * lag.vy ) * k - wp * m * w0 * w0 * k;
			lag.x += lag.vx * k; lag.y += lag.vy * k;
			knock.vx += ( - 260 * knock.x - 20 * knock.vx ) * k; knock.vy += ( - 260 * knock.y - 20 * knock.vy ) * k;
			knock.x += knock.vx * k; knock.y += knock.vy * k;

		}

		lag.x = Math.max( - P.maxLag, Math.min( P.maxLag, lag.x ) ); lag.y = Math.max( - P.maxLag, Math.min( P.maxLag, lag.y ) );

		// Fatigue of the arms on the sight.
		held = sight > 0.5 ? held + dt : Math.max( 0, held - dt * 2.5 );
		fatigue = Math.max( 0, Math.min( 1, ( held - P.fatigueAfter ) / ( P.fatigueFull - P.fatigueAfter ) ) );
		const tired = 1 + P.fatigueGain * fatigue;

		// Breath: slow figure of eight, faster and wider when out of breath.
		const ex = s.exertion ?? 0;
		breath += dt * ( 0.25 + 0.7 * ex ) * Math.PI * 2;
		const bAmp = ( P.breath + P.breathExertion * ex ) * stance * tired;
		const bx = Math.sin( breath * 0.5 ) * 0.55 * bAmp, by = Math.sin( breath ) * bAmp;
		// Pulse: a short jerk up at each beat, felt only once the heart pounds.
		beat += dt * ( P.pulseRest + P.pulseRun * ex ) * Math.PI * 2;
		const kick = Math.pow( Math.max( 0, Math.sin( beat ) ), 8 ) * P.pulse * ex * ex * stance * tired;

		// Gait: the muzzle dips at each footfall and swings with the hips.
		const grounded = s.mode === 'ground', speed = grounded ? ( s.speed ?? 0 ) : 0;
		const gAmp = P.gait * speed * stance;
		const gx = Math.sin( s.stride ?? 0 ) * 0.7 * gAmp, gy = - Math.abs( Math.sin( s.stride ?? 0 ) ) * gAmp + ( s.stepImpulse ?? 0 ) * gAmp * 0.6;

		// Tremor: a new small target several times a second.
		noise.t -= dt;
		if ( noise.t <= 0 ) { noise.t = 0.06 + rng() * 0.1; noise.tx = rng() - 0.5; noise.ty = rng() - 0.5; }
		const a = Math.min( 1, dt * 11 );
		noise.x += ( noise.tx - noise.x ) * a; noise.y += ( noise.ty - noise.y ) * a;
		const tAmp = P.tremor * stance * tired * ( 1 + P.tremorExertion * ex ) * 2;

		out.swayX = lag.x + knock.x + bx + gx + noise.x * tAmp + kick * 0.3;
		out.swayY = lag.y + knock.y + by + gy + noise.y * tAmp + kick;
		out.error = Math.hypot( out.swayX, out.swayY );
		out.stability = stance;
		out.fatigue = fatigue;
		return out;

	}

	function reset() {

		Object.assign( lag, { x: 0, y: 0, vx: 0, vy: 0 } ); Object.assign( knock, { x: 0, y: 0, vx: 0, vy: 0 } );
		breath = 0; beat = 0; fatigue = 0; held = 0; lastYaw = null;

	}

	return { params: P, update, kick, reset, stanceFactor, out };

}

// How fast the body can turn to follow the view, and how far the view may
// twist away from it, by posture. A prone body pivots slowly on its elbows.
export const BODY_TURN = {
	stand: { rate: 4.2, twist: 1.25 }, crouch: { rate: 2.8, twist: 1.1 }, prone: { rate: 1.1, twist: 0.7 },
	slide: { rate: 0, twist: 1.35 }, kneeSlide: { rate: 1.0, twist: 1.2 }, air: { rate: 1.5, twist: 1.3 }, vault: { rate: 0, twist: 0.6 },
};

// The hips of a body whose view is not limited (a bot, a scripted body):
// they trail the view as turnBody says, and a view that twists past the
// body's reach drags them along. Returns the new body yaw.
export function trailHips( dt, s, bodyYaw, aimYaw, sight = 0 ) {

	if ( ! Number.isFinite( bodyYaw ) ) return aimYaw;
	const tb = turnBody( dt, s, bodyYaw, aimYaw, sight );
	return tb.aimYaw === aimYaw ? tb.bodyYaw : aimYaw - tb.twist;

}

// Moves the body yaw toward the view and limits the view to the body's
// reach. Returns { bodyYaw, aimYaw }: the caller writes aimYaw back to the
// mouse state, so a view held at the limit does not wind up.
export function turnBody( dt, s, bodyYaw, aimYaw, sight = 0 ) {

	const key = s.mode === 'ground' ? s.posture : s.mode, B = BODY_TURN[ key ] ?? BODY_TURN.stand;
	const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
	let d = wrap( aimYaw - bodyYaw );
	// The feet follow once the twist passes a comfortable angle, faster when it is large.
	const comfy = 0.25, rate = B.rate * ( 1 - 0.3 * sight ) * Math.min( 1, Math.max( 0, ( Math.abs( d ) - comfy ) / 0.5 ) + ( ( s.speed ?? 0 ) > 0.6 ? 0.6 : 0 ) );
	const step = Math.sign( d ) * Math.min( Math.abs( d ), rate * dt );
	bodyYaw += step; d -= step;
	if ( Math.abs( d ) > B.twist ) { d = Math.sign( d ) * B.twist; aimYaw = bodyYaw + d; }
	return { bodyYaw, aimYaw, twist: d };

}
