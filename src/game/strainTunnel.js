// Tunnel vision when the body fails: the edges darken and lose colour, inward as `strain` grows (0..1).
// Measured on the screen, not the scene: 1 at the middle of each edge, 2 in the corners.
// c: the screen point centred (uv - 0.5), q: screen uv scaled by the aspect, time: seconds (the edge wanders).
// Returns the colour after the tunnel. post.js uses it for exertion; ORBITERR imports it for the lack of air.
// No events.

import { float, vec3, mix, smoothstep, dot } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';

export const TUNNEL = { dark: 0.97, grey: 0.5 };

export function strainTunnel( col, c, q, strain, time, { dark = TUNNEL.dark, grey = TUNNEL.grey } = {} ) {

	const lum = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
	const tunnel = smoothstep( float( 1.0 ).sub( strain.mul( 0.85 ) ), 1.45, dot( c, c ).mul( 4 ).add( valueNoise( q.mul( 1.7 ).add( time.mul( 0.15 ) ) ).mul( 0.2 ) ) ).mul( strain );
	return mix( col, vec3( lum ), tunnel.mul( grey ) ).mul( float( 1 ).sub( tunnel.mul( dark ) ) );

}
