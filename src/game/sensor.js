// What a small sensor and its processor do to the picture after the lens.
//   detail   digital sharpening: each pixel is pushed away from the mean of
//            its neighbours, by a ratio, so the halo follows the brightness
//   chroma   colour is kept at a lower resolution than brightness, as in
//            compressed video
//   balance  the camera's white balance, set for sunlight. The scene's
//            shadows are lit by the blue sky, and a renderer shows that
//            blue at full strength: grass in shade turns teal, the sky
//            deep blue. A camera set for daylight warms all of it a little.
//   curve    the renderer's tone curve, then the sensor's own limits:
//            highlights clip to white channel by channel, blacks never
//            reach zero, colours are a little washed
// `amount` scales the curve part, so 0 gives the renderer's picture back.
// Both parts run inside the one post pass. Event bus: none. post.js owns
// the uniforms.

import { vec3, vec4, float, dot, mix, min, max, clamp, smoothstep, renderOutput } from 'three/tsl';

const lumOf = ( x ) => dot( x, vec3( 0.2126, 0.7152, 0.0722 ) );

// balance: gains on linear red, green and blue before the tone curve.
// Measured against the photographs the scene uses (Poly Haven meadow_2 sky,
// leafy_grass): the upper sky had a saturation of 0.47 against 0.35, the
// grass in shade a blue channel as strong as its green.
export const SENSOR = { clip: 0.3, lift: 0.035, saturation: 0.6, balance: [ 1.06, 1, 0.84 ] };

// The same curve in plain numbers, one channel, for tests and tuning.
// v is the display value after the tone curve, 0..1.
export function sensorCurve( v, amount = 1, S = SENSOR ) {

	const t = Math.min( 1, Math.max( 0, ( v - 0.5 ) / 0.4 ) );
	const pushed = Math.min( 1, v * ( 1 + S.clip * amount * t * t * ( 3 - 2 * t ) ) );
	const lift = S.lift * amount;
	return lift + pushed * ( 1 - lift );

}

/**
 * Sharpening and colour softness, on the picture right after the lens.
 * The detail is read from the scene, so it costs no extra pass.
 * @param col  the picture after the lens (linear)
 * @param centre, around, sharpness  from lensColour()
 * @param u  uniforms: sharpen, chroma
 */
export function sensorDetail( { col, centre, around, sharpness, u } ) {

	const l0 = lumOf( centre ).max( 1e-5 ), lm = lumOf( around ).max( 1e-5 );
	// Brightness is pushed away from the neighbourhood by a bounded ratio.
	const gain = clamp( float( 1 ).add( u.sharpen.mul( l0.sub( lm ) ).div( lm.add( 0.02 ) ) ), 0.55, 1.7 );
	// Colour from the neighbourhood, brightness from the pixel.
	const soft = mix( col, around.mul( lumOf( col ).div( lm ) ), u.chroma.mul( sharpness ) );
	return max( soft.mul( mix( float( 1 ), gain, sharpness ) ), vec3( 0 ) );

}

/**
 * The tone curve and the sensor's limits. Last step of the picture.
 * @param col  linear colour, exposed
 * @param u  uniforms: sensor (0: the renderer's curve alone, 1: calibrated), saturation (optional, SENSOR.saturation by default)
 * @returns display colour (vec4), tone mapped and encoded
 */
export function sensorCurveNode( { col, u, toneMapping, colorSpace } ) {

	const wb = mix( vec3( 1 ), vec3( ...SENSOR.balance ), u.sensor );
	const out = renderOutput( vec4( col.mul( wb ), 1 ), toneMapping, colorSpace ).rgb;
	const t = smoothstep( 0.5, 0.9, out );
	const pushed = min( out.mul( t.mul( SENSOR.clip ).mul( u.sensor ).add( 1 ) ), vec3( 1 ) );
	const washed = mix( vec3( lumOf( pushed ) ), pushed, mix( float( 1 ), u.saturation ?? float( SENSOR.saturation ), u.sensor ) );
	const lift = u.sensor.mul( SENSOR.lift );
	return vec4( washed.mul( lift.oneMinus() ).add( lift ), 1 );

}
