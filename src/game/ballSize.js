// How wide a paintball is drawn, as an angle seen from the eye.
// A 17 mm ball is under a pixel past 15 m. So the drawn width gets help with
// distance. The help must not cancel perspective: a ball that keeps the same
// size on screen gives no cue of depth.
// Two terms, the widest wins:
// - true perspective, a little enlarged (BASE). It wins up close.
// - the helped width. It is a floor in render pixels, times a gain that
//   falls with distance: NEAR_GAIN at 5 m, 1 at FAR and beyond.
// Measured: after the lens and sensor pass (post.js), a still ball of 5
// render pixels is faint and one of 4 is lost. A ball in flight leaves a
// trail, and the eye follows it. So the cue of depth comes from drawing near
// balls wider.
// The floor depends on the post. The bodycam post blurs, so its floor is
// BODYCAM (3 px, gain 2). It was 6 px until 2026-12-08, when the user found
// the balls too big far away: at 1080 lines a ball at 10 m drew 9.5 px for a
// true width of 1.3 px. Now 4.8 px. Past about 25 m a ball is under 4 px and
// faint after the post: the user prefers that to balls drawn too big.
// The temple post has no lens and no sensor blur, so a ball keeps its edge.
// So TEMPLE has a lower floor (2 px), with a gain of 1.5 up close. Near balls stay
// wider than far ones, so the cue of depth stays.
// Pure maths, no three.js. Event bus: none.

export const BASE = 1.8; // size up close, in ball radii
export const MIN_PIXELS = 3; // drawn width never goes below this, in render pixels
export const FAR = 40; // metres, where the drawn width reaches the floor
export const NEAR_GAIN = 2; // the helped width tops at this many floors
export const BODYCAM = { minPixels: MIN_PIXELS, nearGain: NEAR_GAIN };
export const TEMPLE = { minPixels: 2, nearGain: 1.5 };
export const FALLOFF = 1 / 3; // the gain falls as distance to this power

// Render pixels per radian at the centre of the view, for a vertical fov in
// degrees and a view height in render pixels.
export function pixelsPerRadian( fovDeg, viewHeight ) {

	return viewHeight / ( 2 * Math.tan( fovDeg * Math.PI / 360 ) );

}

// Half width of the drawn ball, radians. dist and r in metres.
export function ballHalfAngle( dist, r, pxPerRad, look = BODYCAM ) {

	const d = Math.max( dist, 1e-3 );
	const real = BASE * r / d;
	if ( ! ( pxPerRad > 0 ) ) return real;
	const gain = Math.min( look.nearGain, Math.max( 1, Math.pow( FAR / d, FALLOFF ) ) );
	return Math.max( real, gain * look.minPixels / ( 2 * pxPerRad ) );

}

// The same, as a scale on a sphere of radius r.
export function ballWidthScale( dist, r, pxPerRad, look = BODYCAM ) {

	return ballHalfAngle( dist, r, pxPerRad, look ) * Math.max( dist, 1e-3 ) / r;

}
