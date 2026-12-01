// Plants in the wind: a vertex offset for instanced trees and ferns.
//   lean     the whole plant bends downwind, more toward its top
//            (height fraction squared, 0 at the foot, so the foot is fixed)
//   flutter  small fast shake that grows toward the tips (far from the axis)
// Both scale with the wind strength and with the gust at the plant's root,
// read from its instance matrix. The root's position gives each plant its
// own phase, so neighbours do not move together.
// The geometry's origin is the foot and its y axis is the stem, so the
// unscaled y and the distance from the y axis give height and tip.
// The same positionNode serves the sun's shadow pass: shadows sway too.
// Event bus: none. main.js updates the wind that createWind() returns.

import { Fn, buffer, clamp, float, instanceIndex, length, positionGeometry, positionLocal, sin, vec2, vec3 } from 'three/tsl';

export const SWAY = {
	fir: { lean: 0.4, leanHz: 0.12, flutter: 0.07, flutterHz: [ 1.6, 2.5 ], radius: 3.2 },
	fern: { lean: 0.1, leanHz: 0.25, flutter: 0.035, flutterHz: [ 2.4, 3.6 ], radius: 0.5 },
	branch: { lean: 0.03, leanHz: 0.25, flutter: 0.01, flutterHz: [ 2.4, 3.6 ], radius: 0.5 },
};

/** Share of the top displacement at height fraction h: 0 at the foot, 1 at the top. */
export function swayCurve( h ) {

	const x = Math.max( 0, Math.min( 1, h ) );
	return x * x;

}

/**
 * Gives an InstancedMesh its own copy of the material, moving with the wind.
 * `height` is the plant's height in geometry units. `set` is one entry of SWAY.
 */
export function applySway( inst, wind, height, set ) {

	const mat = inst.material.clone();
	const TAU = Math.PI * 2;
	const m = buffer( inst.instanceMatrix.array, 'mat4', Math.max( inst.count, 1 ) ).element( instanceIndex );
	const root = vec3( m.element( 3 ).x, m.element( 3 ).y, m.element( 3 ).z );
	const scale = length( vec3( m.element( 0 ).x, m.element( 0 ).y, m.element( 0 ).z ) );
	const { time, dir, strength } = wind.uniforms;

	mat.positionNode = Fn( () => {

		const phase = root.x.mul( 0.137 ).add( root.z.mul( 0.291 ) ).fract().mul( TAU );
		const air = strength.mul( wind.gust( vec2( root.x, root.z ) ).mul( 0.7 ).add( 0.3 ) );
		const h = clamp( positionGeometry.y.div( height ), 0, 1 );
		const tip = clamp( length( vec2( positionGeometry.x, positionGeometry.z ) ).div( set.radius ), 0, 1 );
		const side = vec2( dir.y.negate(), dir.x );

		// A slow roll about the downwind lean, and a little across it.
		const roll = sin( time.mul( TAU * set.leanHz ).add( phase ) );
		const lean = h.mul( h ).mul( air ).mul( scale ).mul( set.lean );
		const along = lean.mul( float( 0.8 ).add( roll.mul( 0.2 ) ) );
		const across = lean.mul( sin( time.mul( TAU * set.leanHz * 0.6 ).add( phase.mul( 1.7 ) ) ) ).mul( 0.25 );

		// Fast shake of the tips, its phase moving across the plant.
		const here = positionGeometry.x.mul( 1.3 ).add( positionGeometry.y.mul( 0.7 ) ).add( positionGeometry.z.mul( 1.9 ) ).add( phase );
		const a = sin( time.mul( TAU * set.flutterHz[ 0 ] ).add( here ) );
		const b = sin( time.mul( TAU * set.flutterHz[ 1 ] ).add( here.mul( 1.7 ) ) );
		const shake = tip.mul( h.mul( 0.5 ).add( 0.5 ) ).mul( air ).mul( scale ).mul( set.flutter );

		const flat = dir.mul( along.add( shake.mul( a ) ) ).add( side.mul( across.add( shake.mul( b ).mul( 0.5 ) ) ) );
		return positionLocal.add( vec3( flat.x, shake.mul( b ).mul( 0.4 ), flat.y ) );

	} )();

	inst.material = mat;
	return mat;

}
