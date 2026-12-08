// The lens of the camera on the mask: what the glass does before the sensor.
//   preset   one number, `lens` 0..1, from a moderate wide angle to a
//            fisheye. It sets the field of view, the barrel distortion, how
//            far the corners leave the image circle, the softness and the
//            colour fringes toward the edge.
//   warp     screen to scene, the barrel. unwarp is its inverse: where a
//            point of the scene lands on screen (aim dot, sun).
//   blur     one gather for depth of field and edge softness. A point is
//            spread over a disc; a pixel collects the discs that cover it.
//            Near things blur over what is behind them, sharp things are
//            not smeared by what is behind them.
// The numbers are in units of the frame height, so they hold at any size.
// Event bus: none. post.js owns the uniforms and calls lensColour().

import { vec2, vec3, float, dot, max, abs, clamp, smoothstep, select, sin, cos, sqrt, screenCoordinate, interleavedGradientNoise } from 'three/tsl';

export const LENS_DEFAULT = 0.85; // chosen by the user on 2026-12-06 over 0.25 and 0.6
// The closest and farthest distance the focus settles on, metres.
export const FOCUS_RANGE = [ 1.2, 40 ];

const lerp = ( a, b, t ) => a + ( b - a ) * t;

// lens 0: almost rectilinear. 0.25: about 105 degrees across at 16:9.
// 0.85, the default: about 128 degrees, the corners just out of the image
// circle. 1: about 133 degrees across, dark corners, smeared edges.
export function lensPreset( lens ) {

	const s = Math.min( 1, Math.max( 0, lens ) );
	return {
		fov: lerp( 64, 105, s ), // vertical, degrees, of the scene render
		distortion: s, // k of the barrel
		rim: lerp( 0.9, 0.8, s ), // lower: the corners fall outside the image circle
		edgeBlur: lerp( 0.0012, 0.011, s ), // disc radius at the corner
		fringe: lerp( 0.5, 1.5, s ),
		smear: s, // how much the edge blur stretches along the radius
	};

}

// Screen uv (0..1) to scene uv. Barrel: the centre is magnified.
export function warp( k, rim, aspect, x, y, out = { x: 0, y: 0 } ) {

	const cx = x - 0.5, cy = y - 0.5, px = cx * aspect;
	const m = ( 1 + k * ( px * px + cy * cy ) ) / ( 1 + k * rim );
	out.x = cx * m + 0.5; out.y = cy * m + 0.5;
	return out;

}

// Scene uv to screen uv: the radius r with r ( 1 + k r^2 ) = R ( 1 + k rim ).
export function unwarp( k, rim, aspect, x, y, out = { x: 0, y: 0 } ) {

	const cx = x - 0.5, cy = y - 0.5, px = cx * aspect;
	const R = Math.hypot( px, cy );
	if ( R < 1e-9 || k <= 0 ) { const m = 1 + Math.max( 0, k ) * rim; out.x = cx * m + 0.5; out.y = cy * m + 0.5; return out; }
	const A = R * ( 1 + k * rim );
	let r = A;
	for ( let i = 0; i < 12; i ++ ) r -= ( k * r * r * r + r - A ) / ( 3 * k * r * r + 1 );
	out.x = cx * r / R + 0.5; out.y = cy * r / R + 0.5;
	return out;

}

// Horizontal field of view on screen, degrees, for a vertical fov of the
// scene render. Past the image circle the frame is dark, not wider.
export function horizontalFov( fov, k, rim, aspect ) {

	const edge = Math.min( 0.5, warp( k, rim, aspect, 1, 0.5 ).x - 0.5 );
	return 2 * Math.atan( Math.tan( fov * Math.PI / 360 ) * aspect * edge * 2 ) * 180 / Math.PI;

}

// Radius of the blur disc of a point at `depth` metres when the lens is
// focused at `focus`: proportional to the difference in dioptres.
export function cocRadius( depth, focus, strength, limit ) {

	return Math.min( limit, strength * Math.abs( 1 / Math.max( depth, 0.05 ) - 1 / focus ) );

}

// Taps of the gather: a spiral with radii evenly spaced, so small blurs
// still get several taps. `area` is the share of the disc each one stands
// for; `tint` spreads the colours along the spectrum for the fringes.
const N = 16;
export const TAPS = Array.from( { length: N }, ( _, i ) => {

	const u = ( i + 0.5 ) / N, ang = i * 2.399963;
	const t = ( ( i * 7 ) % N + 0.5 ) / N * 2 - 1;
	const w = ( c ) => Math.max( 0, 1 - Math.abs( t - c ) / 0.9 );
	return { x: Math.cos( ang ) * u, y: Math.sin( ang ) * u, u, area: 2 * u / N, t, tint: [ w( 0.7 ), w( 0 ), w( - 0.7 ) ] };

} );

/**
 * The picture after the lens, as a TSL colour (scene referred, linear).
 * @param sceneTex, depthTex  the scene pass: colour and depth
 * @param toViewZ  ( depth sample ) -> view z, negative in front of the camera
 * @param uv  screen uv of the pixel
 * @param u  uniforms: distortion, rim, aspect, fringe, edgeBlur, smear,
 *           dof (disc radius per dioptre), dofMax, focus (m), px (one pixel
 *           in frame heights), pxUV (one pixel in uv)
 * @returns {{ col, uvd, r2, inside, centre, around, sharpness }}
 *   uvd: scene uv of the pixel centre. centre, around: the scene at the
 *   pixel and the mean of four neighbours, for the sensor's sharpening.
 *   sharpness: 1 where the lens leaves the pixel sharp, toward 0 in blur.
 */
export function lensColour( { sceneTex, depthTex, toViewZ, uv, u } ) {

	const c = uv.sub( 0.5 );
	const asp = vec2( u.aspect, 1 );
	const p = c.mul( asp );
	const r2 = dot( p, p );
	const warpN = ( cc, k ) => { const q = cc.mul( asp ); return cc.mul( float( 1 ).add( k.mul( dot( q, q ) ) ) ).div( float( 1 ).add( k.mul( u.rim ) ) ).add( 0.5 ); };
	const uvd = warpN( c, u.distortion );
	const split = u.fringe.mul( 0.008 );
	const centre = sceneTex.sample( uvd ).rgb;
	const sharp = vec3( sceneTex.sample( warpN( c, u.distortion.add( split ) ) ).r, centre.g, sceneTex.sample( warpN( c, u.distortion.sub( split ) ) ).b );
	const d = u.pxUV.mul( 1.25 );
	const around = [ vec2( 1, 0.4 ), vec2( - 0.4, 1 ), vec2( - 1, - 0.4 ), vec2( 0.4, - 1 ) ].reduce( ( a, o ) => a.add( sceneTex.sample( uvd.add( o.mul( d ) ) ).rgb ), vec3( 0 ) ).mul( 0.25 );

	const depthAt = ( st ) => toViewZ( depthTex.sample( st ).r ).negate().max( 0.05 );
	const coc = ( d ) => clamp( u.dof.mul( abs( d.reciprocal().sub( u.focus.reciprocal() ) ) ), 0, u.dofMax );
	// Softness of the glass: none in the middle, growing toward the corner.
	const corner = u.aspect.mul( u.aspect ).add( 1 ).mul( 0.25 );
	const edge = u.edgeBlur.mul( smoothstep( 0.2, 1.0, r2.div( corner ) ).pow( 1.5 ) )
		// An exhausted eye (post.js strain): a blur all over, more toward the edge. Absent: none.
		.add( u.strainBlur ? u.strainBlur.x.add( u.strainBlur.y.mul( smoothstep( 0.05, 1.0, r2.div( corner ) ) ) ) : 0 );
	const dC = depthAt( uvd );
	const rC = coc( dC ).add( edge );
	const floor = u.px.mul( 0.56 ); // a disc is never smaller than a pixel
	// The gather reaches as far as the nearest thing could blur.
	const reach = max( rC, u.dofMax.min( u.dof.mul( 3 ) ) ).max( u.px );
	const turn = interleavedGradientNoise( screenCoordinate.xy ).mul( 6.2832 );
	const ct = cos( turn ), st = sin( turn );
	const radial = p.div( sqrt( r2 ).max( 1e-4 ) );
	const stretch = u.smear.mul( edge.div( rC.max( 1e-5 ) ) );

	// The pixel itself: one pixel of light spread over its own disc.
	const own = float( 1 ).div( rC.div( u.px ).pow2().mul( 3.1416 ).max( 1 ) );
	let sum = sharp.mul( own ), wsum = vec3( own );
	for ( const tap of TAPS ) {

		const o = vec2( ct.mul( tap.x ).sub( st.mul( tap.y ) ), st.mul( tap.x ).add( ct.mul( tap.y ) ) ).mul( reach );
		const along = radial.mul( dot( o, radial ) ).mul( stretch );
		const cc = c.add( o.add( along ).div( asp ) );
		const dist = reach.mul( tap.u );
		const k = u.distortion.add( split.mul( tap.t ) );
		const uvT = warpN( cc, k );
		const dT = depthAt( warpN( cc, u.distortion ) );
		// A tap in front spreads over its own disc. A tap behind is seen only
		// through this pixel's disc.
		const rT = select( dT.lessThan( dC.mul( 1.03 ).add( 0.03 ) ), coc( dT ).add( edge ), rC ).max( floor );
		// The disc must pass the pixel by a margin, or a sharp neighbour half a
		// pixel away would count and soften everything in focus.
		const cover = smoothstep( dist.add( u.px.mul( 0.25 ) ), dist.add( u.px.mul( 1.25 ) ), rT );
		const w = cover.mul( reach.mul( reach ).mul( tap.area ) ).div( rT.mul( rT ) );
		sum = sum.add( sceneTex.sample( uvT ).rgb.mul( vec3( ...tap.tint ) ).mul( w ) );
		wsum = wsum.add( vec3( ...tap.tint ).mul( w ) );

	}

	// Outside the image circle the lens sees its own barrel.
	const out = max( abs( uvd.x.sub( 0.5 ) ), abs( uvd.y.sub( 0.5 ) ) ).mul( 2 );
	const inside = smoothstep( 1.03, 0.97, out );
	return { col: sum.div( wsum.max( 1e-5 ) ).mul( inside ), uvd, r2, inside, centre, around, sharpness: own };

}
