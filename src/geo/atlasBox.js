// Paint layer size for an atlas (roundedAtlasBox.js, bunker.js).
// Event bus: none.

// Texture size for a UV square of `metres`, aiming at `texelM` per texel,
// rounded to powers of two and capped.
export function atlasSize( metres, texelM, cap = 2048 ) {

	const pow2 = ( v ) => Math.min( cap, Math.max( 64, 2 ** Math.round( Math.log2( v ) ) ) );
	const width = pow2( metres[ 0 ] / texelM ), height = pow2( metres[ 1 ] / texelM );
	return { width, height, texelM: Math.max( metres[ 0 ] / width, metres[ 1 ] / height ) };

}
