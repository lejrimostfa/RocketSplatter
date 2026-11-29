// Photographed ground (Poly Haven, CC0), baked by tools/bakeGround.py.
// Each ground is two textures: its colour, and a detail texture with the
// normal in red and green, the roughness in blue, the occlusion in alpha.
// A photo of two metres repeats. sample() hides it: the same photo is read
// twice, the second time turned and shifted, and a slow noise chooses
// between the two.
// The colour is used as a variation around its mean, so the caller keeps
// the say on how dark and how green the ground is: tinted( mean wanted ).
// Event bus: none.

import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, mix, smoothstep } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';

export const GROUND_SIZE = 2; // metres covered by one repeat of a photo

export async function loadGroundPhotos( base = `${ import.meta.env.BASE_URL }ground/` ) {

	const res = await fetch( `${ base }ground.json` );
	if ( ! res.ok ) throw new Error( `ground photos: ${ res.status }` );
	const meta = await res.json();
	const loader = new THREE.TextureLoader();
	const load = async ( file, colour ) => {

		const t = await loader.loadAsync( base + file );
		t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.anisotropy = 8;
		return t;

	};

	const out = {};
	for ( const [ name, m ] of Object.entries( meta ) ) {

		const [ color, detail ] = await Promise.all( [ load( m.color, true ), load( m.detail, false ) ] );
		out[ name ] = { color, detail, mean: m.mean, sample: ( p ) => sample( color, detail, m.mean, p ) };

	}

	return out;

}

// p: world x and z, metres. Returns nodes.
function sample( color, detail, mean, p ) {

	const a = p.div( GROUND_SIZE );
	// Turned by 67 degrees and shifted: never lines up with the first read.
	const b = vec2( a.x.mul( 0.3907 ).sub( a.y.mul( 0.9205 ) ), a.x.mul( 0.9205 ).add( a.y.mul( 0.3907 ) ) ).add( vec2( 0.37, 0.71 ) );
	const pick = smoothstep( 0.38, 0.62, valueNoise( p.mul( 0.27 ) ) );
	const c = mix( texture( color, a ).rgb, texture( color, b ).rgb, pick );
	const d = mix( texture( detail, a ), texture( detail, b ), pick );
	const variation = c.div( vec3( ...mean ) );
	return {
		color: c, variation,
		// The photo's detail, around the mean colour the caller wants (linear).
		tinted: ( r, g, bl ) => variation.mul( vec3( r, g, bl ) ),
		slope: d.rg.mul( 2 ).sub( 1 ), // tangent space x and y of the normal, x east, y north
		roughness: d.b, occlusion: d.a,
	};

}
