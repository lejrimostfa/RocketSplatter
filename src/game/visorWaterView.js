// Draws the water of visorWater.js for the post pass, and shades it there.
//   drops   each drop is a quad in a small target the size of half the picture:
//           where it covers, (lx, ly, r, 1), lx and ly from its middle to its
//           rim (-1..1, y up), r its radius in screen heights. Nothing elsewhere,
//           so a linear read gives a soft edge: divide by the 4th channel.
//   clear   the trails and the glove's passes, a grid uploaded when it changed
//   shade   (visorWaterNode, in the post pass) fog where the grid and the drops
//           leave it; through each drop the scene upside down and smaller, a
//           dark rim, a highlight from the sky and a bright crescent below it
//           where the drop focuses the light (a pseudo-caustic)
// Cost: the drop target is drawn again (48 quads) only when a drop moved by a
// pixel of it; the post pass reads it once, the grid once, the scene once more.
// Event bus: none. visor.js calls draw() each frame, post.js calls visorWaterNode().

import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, vec2, vec3, vec4, float, smoothstep, mix, max, min, length, dot, clamp, fract, sin, cos, Discard, If } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';

const SIZE = [ 800, 450 ];

export function createVisorWaterView( { renderer, water } ) {

	const P = water.P, N = P.maxDrops;
	const target = new THREE.RenderTarget( SIZE[ 0 ], SIZE[ 1 ], { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } );
	const [ GW, GH ] = P.grid;
	const grid = new Uint8Array( GW * GH );
	const clearTex = new THREE.DataTexture( grid, GW, GH, THREE.RedFormat, THREE.UnsignedByteType );
	clearTex.magFilter = clearTex.minFilter = THREE.LinearFilter;
	clearTex.needsUpdate = true;

	// N quads, rewritten each frame. corner: -1..1 across the quad. rad: the radius.
	const geometry = new THREE.BufferGeometry();
	const pos = new Float32Array( N * 4 * 3 ), corner = new Float32Array( N * 4 * 2 ), rad = new Float32Array( N * 4 ), index = [];
	for ( let i = 0; i < N; i ++ ) {

		corner.set( [ - 1, - 1, 1, - 1, - 1, 1, 1, 1 ], i * 8 );
		index.push( i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3 );

	}

	geometry.setIndex( index );
	geometry.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ).setUsage( THREE.DynamicDrawUsage ) );
	geometry.setAttribute( 'corner', new THREE.BufferAttribute( corner, 2 ) );
	geometry.setAttribute( 'rad', new THREE.BufferAttribute( rad, 1 ).setUsage( THREE.DynamicDrawUsage ) );
	const material = new THREE.NodeMaterial();
	Object.assign( material, { depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending } );
	const l = attribute( 'corner', 'vec2' );
	material.fragmentNode = Fn( () => {

		// A teardrop: round at the bottom, narrower up the tail.
		If( length( vec2( l.x.div( float( 1 ).sub( max( l.y, 0 ).mul( 0.6 ) ) ), l.y ) ).greaterThan( 1 ), () => Discard() );
		return vec4( l, attribute( 'rad', 'float' ), 1 );

	} )();
	const mesh = new THREE.Mesh( geometry, material );
	mesh.frustumCulled = false;
	const scene = new THREE.Scene();
	scene.add( mesh );
	// Screen uv to the scene: x 0..1, y 0 at the top, down to -1.
	const camera = new THREE.OrthographicCamera( 0, 1, 0, - 1, - 1, 1 );
	const prevColor = new THREE.Color();

	let drawn = '';
	function draw( force = false ) {

		const S = water.state, a = S.aspect;
		// Drawn again only when a drop moved or grew by a pixel of the target, or the count changed.
		let key = `${ S.drops.length }|${ a.toFixed( 3 ) }`;
		for ( const d of S.drops ) key += `|${ Math.round( d.x * SIZE[ 0 ] ) },${ Math.round( d.y * SIZE[ 1 ] ) },${ Math.round( d.r * SIZE[ 1 ] * 2 ) },${ Math.round( d.vy * 20 ) }`;
		if ( S.dirty ) {

			for ( let k = 0; k < grid.length; k ++ ) grid[ k ] = S.clear[ k ] * 255;
			clearTex.needsUpdate = true;
			S.dirty = false;

		}

		if ( key === drawn && ! force ) return;
		drawn = key;
		for ( let i = 0; i < N; i ++ ) {

			const d = S.drops[ i ];
			let x = 0, y = 0, hx = 0, hy = 0;
			if ( d ) {

				// A running drop stretches upward, its head round at the bottom.
				const stretch = 1 + Math.min( 1.5, d.vy * 4 );
				x = d.x; y = - d.y + d.r * ( stretch - 1 ); hx = d.r / a; hy = d.r * stretch;

			}

			pos.set( [ x - hx, y - hy, 0, x + hx, y - hy, 0, x - hx, y + hy, 0, x + hx, y + hy, 0 ], i * 12 );
			rad.fill( d ? d.r : 0, i * 4, i * 4 + 4 );

		}

		geometry.attributes.position.needsUpdate = true;
		geometry.attributes.rad.needsUpdate = true;

		const prev = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
		renderer.getClearColor( prevColor );
		renderer.setClearColor( 0x000000, 0 );
		renderer.autoClear = true;
		renderer.setRenderTarget( target );
		renderer.render( scene, camera );
		renderer.setRenderTarget( prev );
		renderer.setClearColor( prevColor, alpha );
		renderer.autoClear = auto;

	}

	return { target, clearTex, draw, dispose() { target.dispose(); clearTex.dispose(); geometry.dispose(); material.dispose(); } };

}

const lumOf = ( x ) => dot( x, vec3( 0.2126, 0.7152, 0.0722 ) );

/**
 * Fog, trails and drops on the visor, in the post pass. Replaces post.js's own fog.
 * @param col  the picture so far. sceneTex, uvd: the scene and where the lens reads it.
 * @param v  screen uv. c = v - 0.5. q = v scaled to square. u: post uniforms (fog, visor, aspect).
 * @param view  createVisorWaterView(), or null for the fog alone.
 * @returns { col, blur, fogged }: blur, the fogged picture, is what paint on the visor is lit by.
 */
export function visorWaterNode( { col, sceneTex, uvd, v, c, q, u, view, glare } ) {

	const drop = view ? texture( view.target.texture, v ) : vec4( 0 );
	const cover = drop.a, inv = float( 1 ).div( max( cover, 1e-3 ) );
	const lx = drop.x.mul( inv ), ly = drop.y.mul( inv ), r = drop.z.mul( inv );
	const len = length( vec2( lx, ly ) );
	const inDrop = cover.mul( smoothstep( 1.0, 0.86, len ) ).mul( u.visor );
	// The grid is coarse: a little noise on where it is read frays the trails' edges.
	// One hash per speck of a few pixels: the fog's grain, the trails' frayed edges.
	const speck = fract( sin( dot( q.mul( 150 ).floor(), vec2( 12.9898, 78.233 ) ) ).mul( 43758.5453 ) );
	const fray = speck.sub( 0.5 ).mul( 0.005 );
	const cleared = view ? smoothstep( 0.1, 0.9, texture( view.clearTex, v.add( vec2( fray, fray.mul( - 0.7 ) ) ) ).r ) : float( 0 );

	// Fog: from the bottom and the sides inward, in soft patches, less where a drop ran or the glove passed.
	const edge = max( c.x.abs().mul( 1.7 ), c.y.mul( 1.5 ).add( 0.35 ) ).add( valueNoise( q.mul( 3.1 ) ).mul( 0.35 ) );
	const thick = smoothstep( float( 1.25 ).sub( u.fog.mul( 1.5 ) ), float( 1.5 ).sub( u.fog.mul( 1.2 ) ), edge );
	const fogged = thick.mul( float( 1 ).sub( cleared.mul( 0.9 ) ) ).mul( inDrop.oneMinus() ).mul( u.visor );
	// Frosted: four taps on a cross that turns over a few pixels, so the blur has a grain, not ghosts.
	// The turn is smooth: turned at random per pixel, the reads scatter and cost twice as much.
	const off = fogged.mul( 0.013 ), turn = valueNoise( q.mul( 30 ) ).mul( 12.566 );
	const a = vec2( cos( turn ), sin( turn ) ).mul( off ), b = vec2( a.y.negate(), a.x ).mul( 0.6 );
	// Each read is held under a bright sky's level: fog spreads a highlight, it does not sparkle with it.
	const on = ( d ) => min( sceneTex.sample( uvd.add( vec2( d.x, d.y.mul( u.aspect ) ) ) ).rgb, vec3( 1 ) );
	const blur = on( a ).add( on( a.negate() ) ).add( on( b ) ).add( on( b.negate() ) ).mul( 0.25 );
	// Fine condensation: the fog is made of droplets too small to see one by one, that catch the light.
	const grain = smoothstep( 0.7, 1.0, speck ).mul( 0.06 );
	let out = mix( col, mix( blur, vec3( lumOf( blur ) ).mul( 0.7 ).add( 0.1 ), 0.55 ).add( grain.mul( min( lumOf( blur ), 1 ).add( 0.05 ) ) ), fogged );
	// The wet trail: the glass is clear there, with a faint sheen at the trail's edges.
	out = out.add( vec3( lumOf( blur ).mul( 0.12 ) ).mul( smoothstep( 0.05, 0.4, cleared ).mul( smoothstep( 0.95, 0.5, cleared ) ) ).mul( thick ).mul( u.visor ) );
	if ( ! view ) return { col: out, blur, fogged };

	// Through a drop: a small lens. The scene comes upside down and three times smaller.
	const lens = vec2( lx.div( u.aspect ), ly.negate() ).mul( r ).mul( 4 );
	const seen = sceneTex.sample( uvd.sub( lens ) ).rgb;
	const sky = lumOf( seen ).add( lumOf( blur ) ).mul( 0.5 ).add( glare );
	const h = float( 1 ).sub( min( len.mul( len ), 1 ) ).sqrt();
	// The rim bends the light away: dark. The sky's highlight sits up and to the left.
	const rim = smoothstep( 0.55, 0.98, len );
	const spec = smoothstep( 0.32, 0.08, length( vec2( lx.add( 0.32 ), ly.sub( 0.42 ) ) ) ).mul( sky.mul( 0.9 ).add( 0.15 ) );
	// The light the drop focuses lands on its lower rim, a crescent.
	const caustic = smoothstep( 0.45, 0.82, len ).mul( smoothstep( 1.0, 0.86, len ) ).mul( clamp( ly.negate().mul( 1.4 ), 0, 1 ) ).mul( sky.mul( 1.4 ).add( 0.05 ) );
	const water = seen.mul( float( 0.82 ).add( h.mul( 0.1 ) ) ).mul( float( 1 ).sub( rim.mul( 0.65 ) ) ).add( vec3( 1, 0.98, 0.95 ).mul( spec.add( caustic ) ) );
	out = mix( out, water, inDrop );
	return { col: out, blur, fogged };

}
