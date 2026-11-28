// How wide a paintball is drawn, as an angle seen from the eye.
// A 17 mm ball is under a pixel past 15 m. So the drawn width gets help with
// distance. The help must not cancel perspective: a ball that keeps the same
// size on screen gives no cue of depth.
// Three terms, the widest wins:
// - up close, true perspective, a little enlarged (BASE);
// - past the knee (about 3 m), the angle falls as the square root of the
//   distance, so a ball twice as far is drawn 0.7 times as wide;
// - far away, a hard floor in pixels, so the ball never vanishes.
// Pure maths, no three.js. Event bus: none.

export const BASE = 1.8; // size up close, in ball radii
export const KNEE_ANGLE = 0.005; // radians of half width where the help starts
export const MIN_PIXELS = 3; // drawn width never goes below this, on screen

// Pixels per radian at the centre of the view, for a vertical fov in degrees.
export function pixelsPerRadian( fovDeg, viewHeight ) {

	return viewHeight / ( 2 * Math.tan( fovDeg * Math.PI / 360 ) );

}

// Half width of the drawn ball, radians. dist and r in metres.
export function ballHalfAngle( dist, r, pxPerRad ) {

	const d = Math.max( dist, 1e-3 );
	const real = BASE * r / d;
	const knee = BASE * r / KNEE_ANGLE; // metres
	const helped = KNEE_ANGLE * Math.min( 1, Math.sqrt( knee / d ) );
	const floor = pxPerRad > 0 ? MIN_PIXELS / ( 2 * pxPerRad ) : 0;
	return Math.max( real, helped, floor );

}

// The same, as a scale on a sphere of radius r.
export function ballWidthScale( dist, r, pxPerRad ) {

	return ballHalfAngle( dist, r, pxPerRad ) * Math.max( dist, 1e-3 ) / r;

}
