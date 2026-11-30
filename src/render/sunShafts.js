// Light shafts from the sun, in screen space: where the sky shows through
// branches, needles or the gap between two walls, its light streaks
// toward the eye. Each pixel walks toward the sun on screen and sums the
// bright sky it crosses, fainter with each step. Things in the way (trunks,
// boards) break the sum, so they cast dark lanes in the light.
// Cheap and approximate: it only knows what is on screen, so it fades out
// as the sun leaves the frame.
// Event bus: none. post.js adds it to the colour before the lens falloff;
// main.js sets the sun's position on screen (sunUV) every frame.

import { Fn, Loop, float, int, vec2, vec3, dot, smoothstep, exp } from 'three/tsl';

export const SHAFTS = { samples: 28, reach: 0.85, decay: 0.955, strength: 0.24 };

/**
 * @param sceneTex  the scene colour
 * @param uv        where this pixel sees the scene (the lens's undistorted uv)
 * @param isSky     ( uv ) -> 1 where the pixel is sky, 0 where something is in the way
 * @param sunAt     uniform vec2, the sun's position in screen uv
 * @param amount    uniform float, 0..1: on screen and not behind cover
 * @param aspect    uniform float, width over height
 */
export function sunShafts( { sceneTex, uv, isSky, sunAt, amount, aspect, P = SHAFTS } ) {

	return Fn( () => {

		const step = sunAt.sub( uv ).mul( P.reach / P.samples ).toVar();
		const at = uv.toVar();
		const sum = vec3( 0 ).toVar();
		const weight = float( 1 ).toVar();
		Loop( { start: int( 0 ), end: int( P.samples ), type: 'int', condition: '<' }, () => {

			at.addAssign( step );
			const c = sceneTex.sample( at ).rgb;
			// Only bright sky sends light: a cloud edge more than a blue patch.
			const lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
			sum.addAssign( c.mul( smoothstep( 0.6, 2.0, lum ) ).mul( isSky( at ) ).mul( weight ) );
			weight.mulAssign( P.decay );

		} );
		// Stronger close to the sun, none far from it.
		const toSun = sunAt.sub( uv ).mul( vec2( aspect, 1 ) );
		const near = exp( dot( toSun, toSun ).mul( - 2.4 ) );
		return sum.mul( P.strength / P.samples ).mul( near ).mul( amount ).mul( vec3( 1.0, 0.9, 0.75 ) );

	} )();

}
