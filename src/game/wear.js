// What a season outdoors leaves on cover, added to an Infinitex material
// before the paint layer goes on top of it.
//   splash  mud thrown up from the ground: dense at the foot, ragged above
//   dust    settled on what faces the sky (the dome of a bunker)
//   streaks rain marks running down, thin and faint
//   seams   a bunker is welded from gores: the weld is a darker, shinier band
//   fade    colours lose a little of their strength in the sun
// contactShade() is the same idea for the ground: it is darker right
// around the foot of cover, where the sky is hidden. It is pure and tested;
// contactTexture() bakes it over the field for the ground and the grass.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { vec2, vec3, float, mix, smoothstep, abs, cos, dot, pow, positionLocal, uv } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { FIELD } from './field.js';

const MUD = vec3( 0.085, 0.062, 0.038 ), DUST = vec3( 0.33, 0.31, 0.26 );

/**
 * @param material  an Infinitex material, before applyPaint()
 * @param fromGround  node: metres above the ground of the point
 * @param o.top  metres above the ground where dust settles, or 0 for none
 * @param o.gores  number of welded gores around a bunker, or 0
 * @param o.seed  shifts the noise, so two covers do not wear alike
 */
export function wearOutdoors( material, fromGround, { top = 0, gores = 0, seed = 0 } = {} ) {

	const around = uv().x.mul( 6.2832 ).add( seed * 1.7 );
	const q = vec2( around.mul( 1.6 ), fromGround.mul( 2.2 ).add( seed ) );
	let col = material.colorNode, rough = material.roughnessNode;
	// Sun fade: toward the grey of its own brightness.
	col = mix( vec3( dot( col, vec3( 0.2126, 0.7152, 0.0722 ) ) ), col, 0.82 );
	// Rain streaks: thin, vertical, only a tenth darker.
	const streak = smoothstep( 0.62, 0.9, valueNoise( vec2( around.mul( 14 ), fromGround.mul( 0.7 ).add( seed ) ) ) ).mul( smoothstep( 0.1, 0.5, fromGround ) );
	col = col.mul( float( 1 ).sub( streak.mul( 0.12 ) ) );
	if ( gores > 0 ) {

		const weld = pow( abs( cos( uv().x.mul( Math.PI * gores ) ) ), 26 );
		col = col.mul( float( 1 ).sub( weld.mul( 0.2 ) ) );
		rough = mix( rough, rough.mul( 0.6 ), weld );

	}

	if ( top > 0 ) {

		const dust = smoothstep( top - 0.3, top, fromGround ).mul( valueNoise( q.mul( 3 ) ).mul( 0.5 ).add( 0.3 ) );
		col = mix( col, DUST, dust.mul( 0.55 ) );
		rough = mix( rough, float( 0.9 ), dust );

	}

	const reach = valueNoise( q.mul( 2.3 ) ).mul( 0.34 ).add( valueNoise( q.mul( 9 ) ).mul( 0.1 ) ).add( 0.06 );
	const splash = smoothstep( reach, reach.mul( 0.25 ), fromGround ).mul( 0.85 ).add( smoothstep( 0.9, 0.3, fromGround ).mul( smoothstep( 0.6, 0.85, valueNoise( q.mul( 21 ) ) ) ).mul( 0.5 ) );
	material.colorNode = mix( col, MUD.mul( valueNoise( q.mul( 30 ) ).mul( 0.5 ).add( 0.75 ) ), splash.min( 0.9 ) );
	material.roughnessNode = mix( rough, float( 0.86 ), splash.min( 1 ) );
	return material;

}

// Height above the ground of a point of a mesh whose origin is at `base`
// metres under its lowest point (a box centred on its middle: half height).
export const aboveGround = ( base = 0 ) => positionLocal.y.add( base );

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

// How much sky a point of the ground still sees next to cover: 1 in the
// open, down to about 0.45 against the foot of a bunker or a wall.
export function contactShade( x, z, colliders ) {

	let lit = 1;
	for ( const c of colliders ) {

		if ( c.kind === 'net' || c.kind === 'tree' ) continue;
		let d, h;
		if ( c.radius !== undefined ) { d = Math.hypot( x - c.center.x, z - c.center.z ) - c.radius; h = 1.4; } else {

			// Distance to the footprint of a turned box.
			const cs = Math.cos( c.yaw ?? 0 ), sn = Math.sin( c.yaw ?? 0 ), dx = x - c.center.x, dz = z - c.center.z;
			const lx = Math.abs( dx * cs - dz * sn ) - c.half.x, lz = Math.abs( dx * sn + dz * cs ) - c.half.z;
			d = Math.hypot( Math.max( lx, 0 ), Math.max( lz, 0 ) ) + Math.min( Math.max( lx, lz ), 0 );
			h = ( c.half.y ?? 0.6 ) * 2;

		}

		// Taller cover hides more sky, and from farther away.
		lit *= 1 - 0.55 * smooth( 0.25 + 0.35 * h, 0, Math.max( d, 0 ) );

	}

	return lit;

}

// contactShade over the field, one byte per texel, addressed by fieldUV.
export function contactTexture( colliders, { width = 192, height = 288, field = FIELD } = {} ) {

	const data = new Uint8Array( width * height );
	for ( let j = 0; j < height; j ++ ) for ( let i = 0; i < width; i ++ ) {

		const x = ( ( i + 0.5 ) / width * 2 - 1 ) * field.halfX, z = ( ( j + 0.5 ) / height * 2 - 1 ) * field.halfZ;
		data[ j * width + i ] = Math.round( contactShade( x, z, colliders ) * 255 );

	}

	const tex = new THREE.DataTexture( data, width, height, THREE.RedFormat, THREE.UnsignedByteType );
	tex.magFilter = tex.minFilter = THREE.LinearFilter;
	tex.needsUpdate = true;
	return tex;

}
