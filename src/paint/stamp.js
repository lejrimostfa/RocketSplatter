// The stamp: one deposit drawn into a surface's own texture space.
//
// The mesh is rasterised with its UVs as positions, so every texel knows
// which point of the REST surface it covers. The fragment measures the 3D
// distance from that rest point to the impact, in the impact's tangent
// frame. So a splat has its true shape across UV seams, on curved cover and
// on a mesh that is bent or skinned when the ball lands: deformation never
// enters the stamp, only the rest pose does.
//
// Two passes per stamp:
//   colour  rgb = pigment, blended "over" with a wide mask; a = where paint
//           has ever been (MAX). A ball breaking on paint already there mixes
//           with it: the pass reads a copy of the layer taken just before
//           (`under`, the Painter makes it) and mixes the two pigments the
//           way paints mix, subtractively (kmMix): yellow on blue gives green
//   state   r = time of the deposit, g = mud, b = how deep the ground was
//           pressed, a = coverage, blended with MAX
// A wash (soap) is one pass instead: it lowers coverage and mud, with MIN.
// MAX is idempotent, so the same stamp can be drawn five times with a one
// texel jitter. That fills the texels along UV seams that the rasteriser
// skips, without growing the splat.
//
// Coverage is stored soft: 0.5 on the outline, 1 inside, 0 outside, over a
// band a few texels wide. The display shader thresholds it with fine noise
// (applyPaint.js), so the outline stays crisp far below the texel size.
// Event bus: none. The Painter (paintLayer.js) drives these uniforms.

import * as THREE from 'three/webgpu';
import { Fn, uniform, uniformArray, vec2, vec4, float, positionGeometry, normalGeometry, uv, instanceIndex, texture,
	atan, sin, cos, floor, fract, max, clamp, smoothstep, step, mix, sqrt, If } from 'three/tsl';

export const MAX_DROPS = 10;
export const SCRATCH = 2048; // texels: the largest paint layer
const RAYS = 13;
const JITTER = [ [ 0, 0 ], [ 1, 0 ], [ - 1, 0 ], [ 0, 1 ], [ 0, - 1 ] ];
export const JITTER_COUNT = JITTER.length;

// Two paints mixed the way pigments mix (Kubelka-Munk, one layer per channel):
// each reflectance R is turned into its absorption over scattering
// K/S = (1 - R)^2 / 2R, the two are averaged with weight t, and the result
// turned back into a reflectance. Light is taken away twice, so yellow and
// blue give green, not the grey an average of the colours gives.
// How much a new splat covers older paint. The two pigments first mix in
// equal amounts (kmMix), then the new colour covers that mix by this share.
// Weighting kmMix alone is not enough: the darker pigment always wins there,
// and the old splat showed through as if it lay on top.
export const NEW_PAINT_COVER = 0.75;

// How much an oblique splat narrows across its travel: width = stretch^-NARROW.
const NARROW = 0.3;

export function kmMix( a, b, t ) {

	const ks = ( R ) => { const r = R.clamp( 0.02, 1 ); return float( 1 ).sub( r ).pow( 2 ).div( r.mul( 2 ) ); };
	const k = mix( ks( a ), ks( b ), t );
	return k.add( 1 ).sub( sqrt( k.mul( k ).add( k.mul( 2 ) ) ) );

}

// Same, on the CPU, for tests: a, b as [ r, g, b ] in 0..1.
export function kmMixRGB( a, b, t ) {

	return a.map( ( x, i ) => {

		const ks = ( R ) => { const r = Math.min( 1, Math.max( 0.02, R ) ); return ( 1 - r ) ** 2 / ( 2 * r ); };
		const k = ks( x ) * ( 1 - t ) + ks( b[ i ] ) * t;
		return 1 + k - Math.sqrt( k * k + 2 * k );

	} );

}

export function createStamp() {

	const u = {
		point: uniform( new THREE.Vector3() ), // impact, rest space of the mesh
		n: uniform( new THREE.Vector3( 0, 0, 1 ) ), // surface normal there
		e: uniform( new THREE.Vector3( 1, 0, 0 ) ), // travel direction along the surface
		f: uniform( new THREE.Vector3( 0, 1, 0 ) ),
		radius: uniform( 0.04 ),
		stretch: uniform( 1 ), // length over width before narrowing: 1 head on, up to 3.5 grazing
		band: uniform( 0.01 ), // width of the soft outline, metres
		depth: uniform( 0.05 ), // how far behind the tangent plane the stamp reaches
		reach: uniform( 0.3 ), // nothing is deposited farther than this from the impact
		lobes: uniform( new THREE.Vector4() ), // three phases and an amplitude
		spike: uniform( 1 ), // length of the thrown rays
		seed: uniform( 0 ),
		color: uniform( new THREE.Color() ),
		time: uniform( 0 ),
		paint: uniform( 1 ), // 1 paint, 0 mud
		mud: uniform( 0 ),
		press: uniform( 0 ), // how deep a sole or a hip sinks, 0..1
		texel: uniform( new THREE.Vector2() ), // one texel in clip units
		drops: uniformArray( Array.from( { length: MAX_DROPS }, () => new THREE.Vector4() ) ), // x, y in the frame, radius
		jitter: uniformArray( JITTER.map( ( j ) => new THREE.Vector2( j[ 0 ], j[ 1 ] ) ) ),
		// 1: a new splat mixes with the paint under it, then covers the mix
		// by NEW_PAINT_COVER; 0: it covers it fully (drip steps).
		blend: uniform( 0 ),
	};
	// The layer's colour as it was before this stamp: the Painter copies the
	// layer into the corner of this one target (SCRATCH square) before each
	// mixing stamp. One texture for every layer: swapping the texture of a
	// compiled material did not reach its bindings, and the mix read nothing.
	const scratch = new THREE.RenderTarget( SCRATCH, SCRATCH, { depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } );
	scratch.texture.colorSpace = THREE.NoColorSpace;
	u.underScale = uniform( new THREE.Vector2( 1, 1 ) ); // layer size / SCRATCH
	const under = texture( scratch.texture );

	// Every texel of the layer runs this, so the shape is only evaluated
	// inside `reach`: a real branch, the rest of the atlas costs a distance.
	const coverage = Fn( () => {

		const d = positionGeometry.sub( u.point );
		const result = float( 0 ).toVar();
		If( d.dot( d ).lessThan( u.reach.mul( u.reach ) ), () => {

			result.assign( shape( d ) );

		} );
		return result;

	} );

	const shape = ( d ) => {

		const dn = d.dot( u.n );
		const x = d.dot( u.e ), y = d.dot( u.f );
		// A ball that comes in at an angle throws its paint forward: an oval,
		// longer along e and a little narrower across, pushed along e.
		const q = vec2( x.sub( u.radius.mul( u.stretch.sub( 1 ) ).mul( 0.5 ) ).div( u.stretch ), y.mul( u.stretch.pow( NARROW ) ) );
		const r = q.length();
		const th = atan( q.y, q.x );
		const lob = sin( th.mul( 2 ).add( u.lobes.x ) ).mul( 0.10 )
			.add( sin( th.mul( 3 ).add( u.lobes.y ) ).mul( 0.08 ) )
			.add( sin( th.mul( 5 ).add( u.lobes.z ) ).mul( 0.05 ) ).mul( u.lobes.w );
		// Rays: one per angular cell, most of them short, longer forward.
		const ra = th.div( Math.PI * 2 ).add( 0.5 ).mul( RAYS ).add( u.seed );
		const cell = floor( ra ), fr = fract( ra ).sub( 0.5 ).abs();
		const h1 = fract( sin( cell.mul( 12.9898 ).add( u.seed ) ).mul( 43758.5453 ) );
		const h2 = fract( sin( cell.mul( 78.233 ).add( u.seed.mul( 1.7 ) ) ).mul( 24634.6345 ) );
		const fwd = cos( th ).mul( 0.5 ).add( 0.5 );
		const len = h1.pow( 3 ).mul( 1.6 ).mul( mix( float( 1 ), fwd.mul( 1.8 ).add( 0.3 ), clamp( u.stretch.sub( 1 ), 0, 1 ) ) ).mul( u.spike );
		const tri = clamp( float( 1 ).sub( fr.div( h2.mul( 0.25 ).add( 0.12 ) ) ), 0, 1 );
		const edge = u.radius.mul( float( 0.8 ).add( lob ).add( len.mul( tri.pow( 1.5 ) ) ) );
		let a = clamp( float( 0.5 ).sub( r.sub( edge ).div( u.band ) ), 0, 1 );
		// Satellite droplets, placed by the CPU in the same frame.
		for ( let i = 0; i < MAX_DROPS; i ++ ) {

			const dp = u.drops.element( i );
			const sd = vec2( x, y ).sub( dp.xy ).length().sub( dp.z );
			a = max( a, clamp( float( 0.5 ).sub( sd.div( u.band ) ), 0, 1 ).mul( step( 1e-5, dp.z ) ) );

		}

		// Only the side that faces the ball, and only near the tangent plane:
		// a thin panel is never painted on its back.
		const facing = smoothstep( 0.05, 0.4, normalGeometry.normalize().dot( u.n ) );
		const near = smoothstep( u.depth, u.depth.mul( 0.6 ), dn.abs() );
		return a.mul( facing ).mul( near );

	};

	const vertex = Fn( () => {

		// Row 0 of a render target is the top of clip space (three's own
		// convention for both backends), so v runs downward here.
		const j = u.jitter.element( instanceIndex ).mul( u.texel );
		const t = uv();
		return vec4( t.x.mul( 2 ).sub( 1 ).add( j.x ), float( 1 ).sub( t.y.mul( 2 ) ).add( j.y ), 0.5, 1 );

	} );

	const base = { side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending };

	// Pigment. The mask is wider than the outline, so the thresholded edge
	// never shows a texel of the old colour. Alpha of the target is kept.
	// Its alpha keeps the largest mask ever drawn: where there is paint to mix with.
	const colorMaterial = new THREE.NodeMaterial();
	Object.assign( colorMaterial, base, {
		blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
		blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
	} );
	colorMaterial.vertexNode = vertex();
	colorMaterial.fragmentNode = Fn( () => {

		const mask = smoothstep( 0.06, 0.28, coverage() ).mul( u.paint );
		const old = under.sample( uv().mul( u.underScale ) ).level( 0 );
		const rgb = mix( u.color, mix( kmMix( old.rgb, u.color, 0.5 ), u.color, NEW_PAINT_COVER ), old.a.mul( u.blend ) );
		return vec4( rgb, mask );

	} )();

	const stateMaterial = new THREE.NodeMaterial();
	Object.assign( stateMaterial, base, {
		blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
		blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
	} );
	stateMaterial.vertexNode = vertex();
	stateMaterial.fragmentNode = Fn( () => {

		const a = coverage();
		return vec4( u.time.mul( step( 0.03, a ) ).mul( u.paint ), a.mul( u.mud ), a.mul( u.press ), a.mul( u.paint ) );

	} )();

	// Wash: soap takes paint and mud off where it lands. Drawn into the state
	// target with MIN, so coverage and mud can only go down, and the time
	// and the pressed depth are left as they are. MIN is idempotent too.
	const washMaterial = new THREE.NodeMaterial();
	Object.assign( washMaterial, base, {
		blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
		blendEquationAlpha: THREE.MinEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
	} );
	washMaterial.vertexNode = vertex();
	washMaterial.fragmentNode = Fn( () => {

		const left = float( 1 ).sub( smoothstep( 0.1, 0.6, coverage() ) );
		return vec4( 1e6, left, 1e6, left );

	} )();

	return { uniforms: u, scratch, colorMaterial, stateMaterial, washMaterial };

}

// Turns an impact into the numbers of one stamp. All randomness comes from
// the seed, so the same impact gives the same splat on every machine.
//   point, normal  rest space of the painted mesh
//   dir            travel direction of the ball, same space
//   profile        the surface row of SURFACES (absorb)
export function splatSpec( { point, normal, dir, speed = 80, seed = 1, color, profile = {}, scale = 1 } ) {

	const rnd = mulberry( seed );
	const n = new THREE.Vector3().copy( normal ).normalize();
	const d = new THREE.Vector3().copy( dir ).normalize();
	const sinA = Math.min( 1, Math.abs( d.dot( n ) ) );
	const e = d.clone().addScaledVector( n, - d.dot( n ) );
	if ( e.lengthSq() < 1e-4 ) {

		const a = rnd() * Math.PI * 2;
		const t = Math.abs( n.y ) < 0.9 ? new THREE.Vector3( 0, 1, 0 ) : new THREE.Vector3( 1, 0, 0 );
		const t1 = t.clone().cross( n ).normalize(), t2 = n.clone().cross( t1 );
		e.copy( t1 ).multiplyScalar( Math.cos( a ) ).addScaledVector( t2, Math.sin( a ) );

	}

	e.normalize();
	const f = new THREE.Vector3().crossVectors( n, e );
	const absorb = profile.absorb ?? 0.3;
	const energy = THREE.MathUtils.clamp( ( speed - 15 ) / 75, 0, 1 );
	// Length over width of the oval: 1 / sin of the angle to the surface, as
	// for a drop that lands at an angle. 1.4 at 45 degrees, 2 at 30, 3.5 at most.
	const stretch = THREE.MathUtils.clamp( 1 / Math.max( sinA, 0.25 ), 1, 3.5 );
	const radius = scale * ( 0.034 + 0.036 * energy ) * ( 0.85 + 0.3 * rnd() ) * ( 1.1 - 0.3 * absorb );
	const spike = ( 0.45 + 1.0 * energy ) * ( 1 - 0.5 * absorb );
	const drops = [];
	const count = Math.round( ( 5 + 5 * energy ) * ( 1 - 0.4 * absorb ) );
	for ( let i = 0; i < MAX_DROPS; i ++ ) {

		if ( i >= count ) { drops.push( [ 0, 0, 0 ] ); continue; }
		// Thrown forward when the ball grazes.
		let a = rnd() * Math.PI * 2;
		a *= 1 - 0.75 * Math.min( 1, stretch - 1 ) * rnd();
		if ( rnd() < 0.5 ) a = - a;
		const dist = radius * ( 1.35 + 2.4 * Math.pow( rnd(), 1.5 ) ) * ( 1 + ( stretch - 1 ) * Math.max( 0, Math.cos( a ) ) );
		drops.push( [ Math.cos( a ) * dist, Math.sin( a ) * dist, radius * ( 0.07 + 0.17 * rnd() * rnd() ) ] );

	}

	let reach = radius * stretch * ( 1.1 + 3.4 * spike ) + radius * ( stretch - 1 ) * 0.5;
	for ( const d of drops ) reach = Math.max( reach, Math.hypot( d[ 0 ], d[ 1 ] ) + d[ 2 ] );
	return {
		reach, point: point.clone ? point.clone() : new THREE.Vector3().copy( point ), n, e, f, radius, stretch, spike,
		lobes: [ rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, 1 ],
		seed: rnd() * 97, drops, color, paint: 1, mud: 0,
		depth: Math.max( radius * stretch * 0.8, 0.03 ),
	};

}

// A plain round deposit: a drip step, a muddy sole, a knee.
export function dotSpec( { point, normal, radius, color = null, mud = 0, press = 0, stretch = 1, along = null, wobble = 0, seed = 1 } ) {

	const rnd = mulberry( seed );
	const n = new THREE.Vector3().copy( normal ).normalize();
	const e = along ? new THREE.Vector3().copy( along ) : ( Math.abs( n.y ) < 0.9 ? new THREE.Vector3( 0, 1, 0 ) : new THREE.Vector3( 1, 0, 0 ) );
	e.addScaledVector( n, - e.dot( n ) ).normalize();
	const f = new THREE.Vector3().crossVectors( n, e );
	return {
		reach: radius * ( stretch + wobble ) * 1.3, point: new THREE.Vector3().copy( point ), n, e, f, radius, stretch, spike: 0,
		lobes: [ rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, wobble ],
		seed: rnd() * 97, drops: null, color, paint: color ? 1 : 0, mud, press,
		depth: Math.max( radius * stretch, 0.03 ),
	};

}

export function mulberry( seed ) {

	let a = ( seed * 2654435761 ) >>> 0 || 1;
	return () => {

		a = ( a + 0x6D2B79F5 ) | 0;
		let t = Math.imul( a ^ ( a >>> 15 ), 1 | a );
		t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t;
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

/** A wash: soap takes the paint and the mud off a round patch. Same frame as dotSpec. */
export function washSpec( { point, normal, radius, seed = 1 } ) {

	return { ...dotSpec( { point, normal, radius, wobble: 0.35, seed } ), wash: true, paint: 0, mud: 0, press: 0 };

}
