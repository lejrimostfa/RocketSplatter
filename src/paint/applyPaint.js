// Lays a PaintLayer over an Infinitex material.
//
// What was verified in Infinitex (src/index.js, core/states.js):
//   - createMaterial() returns a plain MeshPhysicalNodeMaterial whose
//     colorNode, normalNode, roughnessNode... are ordinary TSL nodes. They
//     can be replaced after creation and before the first render.
//   - `muddy`, `wetness` and the other states are uniforms: one amount for
//     the whole material. They cannot hold a mark at one place.
//   - The state builders (core/states_soil.js buildMud) are importable and
//     take their amount as a node, so a mud map could drive them. Two things
//     are in the way. Their gate() needs the coordinates and the footprint
//     as .toVar() nodes: a first try without that threw in the shader build
//     and every surface came out black. And buildMud places one fixed
//     "hero" splash on every material, whatever the amount. That second
//     point rules it out as a local layer without changing Infinitex.
// So no change to Infinitex is needed, and none is made. This file composes
// on top of the built material, the same way Infinitex's own lay() does:
//   mud    a deposit read from the layer's mud map
//   paint  a film, a stain or a dye, depending on the surface
//
// The stored coverage is soft (0.5 on the outline). It is thresholded here
// with noise in the material's own metres, so the outline is irregular and
// sharp at any distance, far below the texel size of the layer.
// Event bus: none.

import { texture, uv, uniform, float, vec2, vec3, floor, fract, mix, smoothstep, clamp, dot, max, normalView, tangentView, bitangentView } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { footprint, fadeIn, perturbNormal, surfaceGradient } from 'infinitex/src/core/lod.js';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { voronoi } from 'infinitex/src/core/voronoi.js';

// One clock and one drying speed for every painted surface.
export const paintClock = { now: uniform( 0 ), drySpeed: uniform( 1 ) };

// How paint looks on a kind of surface. Lengths in metres, times in seconds.
export const PAINT_PROFILES = {
	// Sits on top, glossy while wet, runs, dries to a film that crazes.
	vinyl: { absorb: 0.05, edgeAmp: 0.16, grain: [ 1 / 0.006, 1 / 0.006 ], fine: 1 / 0.0011, dry: 70, relief: 1.25e-3, crackle: 1, halo: 0 },
	// Half soaks in, the outline follows the wood grain.
	plywood: { absorb: 0.45, edgeAmp: 0.3, grain: [ 1 / 0.03, 1 / 0.0022 ], fine: 1 / 0.0009, dry: 35, relief: 0.9e-3, crackle: 0, halo: 0.5 },
	// Fir bark (treePaint.js): soaks in more than wood, a ragged outline along the furrows, which run up the trunk.
	bark: { absorb: 0.6, edgeAmp: 0.45, grain: [ 1 / 0.004, 1 / 0.02 ], fine: 1 / 0.0012, dry: 30, relief: 0, crackle: 0, halo: 0.4 },
	// Soaks along the threads, no film, a damp halo, never glossy.
	fabric: { absorb: 0.92, edgeAmp: 0.42, grain: [ 1 / 0.0007, 1 / 0.006 ], fine: 1 / 0.0006, dry: 16, relief: 0, crackle: 0, halo: 1 },
	plastic: { absorb: 0.02, edgeAmp: 0.14, grain: [ 1 / 0.005, 1 / 0.005 ], fine: 1 / 0.001, dry: 60, relief: 1.1e-3, crackle: 0.6, halo: 0 },
	// Glass: nothing soaks in, the film stays wet and glossy a long time, no crazing.
	glass: { absorb: 0, edgeAmp: 0.12, grain: [ 1 / 0.006, 1 / 0.006 ], fine: 1 / 0.0012, dry: 160, relief: 1.1e-3, crackle: 0, halo: 0 },
	concrete: { absorb: 0.35, edgeAmp: 0.34, grain: [ 1 / 0.004, 1 / 0.004 ], fine: 1 / 0.0008, dry: 40, relief: 0.65e-3, crackle: 0, halo: 0.4 },
	// Wet ground: the pigment mixes with the mud and stays dull.
	mud: { absorb: 0.6, edgeAmp: 0.45, grain: [ 1 / 0.012, 1 / 0.012 ], fine: 1 / 0.002, dry: 200, relief: 0, crackle: 0, halo: 0.3, soil: 0.45 },
	grass: { absorb: 0.75, edgeAmp: 0.5, grain: [ 1 / 0.004, 1 / 0.02 ], fine: 1 / 0.0015, dry: 60, relief: 0, crackle: 0, halo: 0.2, soil: 0.25 },
};

// Share of the wet shine that dry paint keeps.
const DRY_SHINE = 0.4;

// B-spline reconstruction of the alpha channel at mip 0, from four linear
// taps (the weights fold sixteen texels into four lookups).
function cubicAlpha( map, at, width, height ) {

	const size = vec2( width, height );
	const x = at.mul( size ).add( 0.5 );
	const i = floor( x ), f = fract( x );
	const w0 = f.mul( f.mul( f.negate().add( 3 ) ).sub( 3 ) ).add( 1 ).div( 6 );
	const w1 = f.mul( f ).mul( f.mul( 3 ).sub( 6 ) ).add( 4 ).div( 6 );
	const w2 = f.mul( f.mul( f.mul( - 3 ).add( 3 ) ).add( 3 ) ).add( 1 ).div( 6 );
	const w3 = f.mul( f ).mul( f ).div( 6 );
	const g0 = w0.add( w1 ), g1 = w2.add( w3 );
	const p0 = i.add( w1.div( g0 ) ).sub( 1.5 ).div( size ), p1 = i.add( w3.div( g1 ) ).add( 0.5 ).div( size );
	const tap = ( u, v ) => texture( map, vec2( u, v ) ).level( 0 ).a;
	return g0.y.mul( g0.x.mul( tap( p0.x, p0.y ) ).add( g1.x.mul( tap( p1.x, p0.y ) ) ) )
		.add( g1.y.mul( g0.x.mul( tap( p0.x, p1.y ) ).add( g1.x.mul( tap( p1.x, p1.y ) ) ) ) );

}

// ix      the InfinitexMaterial (its .material is edited in place)
// layer   PaintLayer
// coords  the same metres node given to createMaterial()
// opts.mud  true to show carried mud where the layer's mud map says so
// opts.uvNode  UVs of the layer when they are not the mesh's uv()
export function applyPaint( ix, layer, { coords, profile = 'plywood', mud = false, mudColor = '#4d3a26', uvNode = null } = {} ) {

	const m = ix.material;
	const P = typeof profile === 'string' ? PAINT_PROFILES[ profile ] : profile;
	const at = uvNode ?? uv();
	const st = texture( layer.state.texture, at );
	const pigment = texture( layer.color.texture, at ).rgb;
	const p = coords;
	const fp = footprint( p );
	const absorb = P.absorb;

	// Carried mud, under the paint: a deposit left by a sole, a knee or a
	// shoulder. A weak deposit is patchy, a strong one is a full crust with
	// a paler dry rim.
	if ( mud ) {

		const tint = uniform( new THREE.Color( mudColor ) );
		const pm = vec2( p.x.mul( 0.8 ).sub( p.y.mul( 0.6 ) ), p.x.mul( 0.6 ).add( p.y.mul( 0.8 ) ) );
		const clod = valueNoise( p.div( 0.011 ) ).mul( 0.6 ).add( valueNoise( pm.div( 0.0034 ) ).mul( 0.4 ).mul( fadeIn( 0.0034, fp, 3, 8 ) ) ).sub( 0.3 );
		const amount = st.g.add( clod.mul( 0.6 ).mul( smoothstep( 0.04, 0.3, st.g ) ) );
		const wm = clamp( fp.div( layer.band ).mul( 0.75 ), 0.02, 0.5 );
		const mcov = smoothstep( float( 0.4 ).sub( wm ), float( 0.4 ).add( wm ), amount ).toVar();
		const crust = smoothstep( 0.45, 0.85, amount );
		const silt = valueNoise( p.div( 0.0016 ) ).mul( 0.4 ).add( 0.8 ).mul( fadeIn( 0.0016, fp, 3, 8 ).mul( 0.5 ).add( 0.5 ) );
		const mudCol = mix( tint.mul( 1.45 ), tint, crust ).mul( silt );
		m.colorNode = mix( m.colorNode, mudCol, mcov.mul( 0.94 ) );
		m.roughnessNode = mix( m.roughnessNode ?? float( 0.6 ), float( 0.93 ), mcov );
		if ( m.metalnessNode ) m.metalnessNode = m.metalnessNode.mul( mcov.oneMinus() );
		if ( m.sheenNode ) m.sheenNode = m.sheenNode.mul( mcov.oneMinus() );
		if ( m.clearcoatNode ) m.clearcoatNode = m.clearcoatNode.mul( mcov.oneMinus() );
		const flatter = mix( m.normalNode ?? normalView, normalView, mcov.mul( crust ).mul( 0.6 ) ).normalize();
		m.normalNode = perturbNormal( flatter, surfaceGradient( crust.mul( mcov ).mul( 0.5e-3 ), p ), tangentView, bitangentView );

	}

	// Fine outline: two octaves of noise in surface metres, stretched along
	// the grain or the threads. They fade out before they would alias.
	const g = vec2( P.grain[ 0 ], P.grain[ 1 ] );
	const coarse = valueNoise( p.mul( g ) ).sub( 0.5 ).mul( fadeIn( 1 / Math.max( P.grain[ 0 ], P.grain[ 1 ] ), fp, 3, 8 ) );
	// The fine octave is turned 37 degrees off the lattice of the first and
	// waits until a cell is several pixels wide: value noise two pixels wide
	// reads as blocks.
	const pr = vec2( p.x.mul( 0.8 ).sub( p.y.mul( 0.6 ) ), p.x.mul( 0.6 ).add( p.y.mul( 0.8 ) ) );
	const fine = valueNoise( pr.mul( P.fine ).add( 7.3 ) ).sub( 0.5 ).mul( fadeIn( 1 / P.fine, fp, 4, 10 ) );
	// Up close the coverage is rebuilt with a cubic filter (four taps): a
	// linear one bends the outline at every texel. Far away the mips serve.
	const near = smoothstep( 1.0, 0.45, fp.div( layer.texelM ) );
	const raw = mix( st.a, cubicAlpha( layer.state.texture, at, layer.width, layer.height ), near );
	const a = raw.add( coarse.mul( 0.7 ).add( fine.mul( 0.3 ) ).mul( P.edgeAmp * 2 ).mul( smoothstep( 0.1, 0.4, raw ) ) ).toVar();
	// Antialias: `a` runs from 0 to 1 over the band, so one pixel is fp / band.
	const w = clamp( fp.div( layer.band ).mul( 0.75 ), 0.012, 0.5 );
	const cov = smoothstep( float( 0.5 ).sub( w ), float( 0.5 ).add( w ), a ).toVar();

	// Wet to dry, from the time written by the stamp.
	const age = paintClock.now.sub( st.r ).mul( paintClock.drySpeed );
	const wet = clamp( float( 1 ).sub( age.div( P.dry ) ), 0, 1 ).toVar();
	const gloss = wet.mul( wet );

	// Body of the deposit: thin at the rim, full in the heart.
	const heart = smoothstep( 0.5, 0.95, a );
	const body = heart.mul( 1 - absorb );

	const base = m.colorNode;
	const lum = dot( pigment, vec3( 0.2126, 0.7152, 0.0722 ) );
	// Dry paint is chalkier and a little lighter; wet paint is deeper.
	const dryCol = mix( pigment, vec3( lum ).mul( 1.08 ).add( 0.03 ), 0.1 );
	let paint = mix( dryCol, pigment.mul( 0.9 ), wet );
	// On an absorbent surface the pigment dyes the matter instead of hiding it.
	const dyed = base.mul( paint ).mul( 2.4 ).add( paint.mul( 0.3 ) );
	// Only the thin rim dyes the matter. The heart is an opaque skin, like
	// plastic: the surface under it does not show through.
	paint = mix( paint, dyed, heart.oneMinus().mul( absorb * 0.45 ) );
	// On soil the paint picks up the ground's own colour.
	if ( P.soil ) paint = mix( paint, base.mul( 1.4 ).add( paint.mul( 0.25 ) ), P.soil );

	// Dried film on a smooth surface crazes into small plates.
	let crack = float( 0 );
	if ( P.crackle ) {

		const cell = 0.0028;
		const V = voronoi( p.div( cell ).add( 3.1 ), 0.9 );
		crack = smoothstep( 0.07, 0.0, V.edge ).mul( float( 1 ).sub( wet ) ).mul( body ).mul( fadeIn( cell, fp, 2, 6 ) ).mul( P.crackle );
		paint = paint.mul( float( 1 ).sub( crack.mul( 0.45 ) ) );

	}

	// A damp halo around the deposit while it is wet (wood, cloth).
	const halo = smoothstep( 0.2, 0.5, a ).mul( cov.oneMinus() ).mul( wet ).mul( P.halo );
	// A thick film shades the surface along its outline, as a thin contact
	// shadow. It reads as thickness even where no light glances off the bead.
	const shade = P.relief > 0 ? smoothstep( 0.3, 0.5, a ).mul( cov.oneMinus() ).mul( 0.3 * ( 1 - absorb ) ) : float( 0 );
	m.colorNode = mix( base.mul( mix( float( 1 ), float( 0.6 ), halo ) ).mul( float( 1 ).sub( shade ) ), paint, cov );

	const baseRough = m.roughnessNode ?? float( 0.6 );
	const wetRough = 0.04 + 0.16 * absorb, dryRough = 0.26 + 0.45 * absorb;
	const paintRough = mix( float( dryRough ), float( wetRough ), gloss ).add( crack.mul( 0.25 ) );
	m.roughnessNode = mix( mix( baseRough, baseRough.mul( 0.72 ), halo ), paintRough, cov );

	if ( m.metalnessNode ) m.metalnessNode = m.metalnessNode.mul( cov.oneMinus() );
	if ( m.sheenNode ) m.sheenNode = m.sheenNode.mul( mix( float( 1 ), float( absorb ), cov ) );

	// A wet film on a surface that does not drink it: a clear coat.
	let coated = false;
	if ( absorb < 0.6 ) {

		// Dry paint keeps part of its shine: a paintball's fill dries to a
		// satin skin, not to chalk.
		const film = cov.mul( gloss.mul( 1 - DRY_SHINE ).add( DRY_SHINE ) ).mul( 1 - absorb * 0.5 );
		const coatRough = mix( float( 0.24 ), float( 0.06 ), gloss );
		m.clearcoatNode = m.clearcoatNode ? max( m.clearcoatNode, film ) : film;
		m.clearcoatRoughnessNode = m.clearcoatRoughnessNode ? mix( m.clearcoatRoughnessNode, coatRough, cov ) : coatRough;
		coated = true;

	}

	// Relief: the film buries the matter's grain and has a raised rim.
	const baseNormal = m.normalNode ?? normalView;
	const buried = mix( baseNormal, normalView, cov.mul( heart.mul( 0.5 ).add( 0.5 ) ) ).normalize();
	if ( P.relief > 0 ) {

		// Section of the deposit, outline to heart: a steep rise, a bead where
		// the paint piled up against its own edge (the meniscus), then a
		// shallow dome. Heights are fractions of the film's thickness.
		const rise = smoothstep( 0.42, 0.6, a );
		const bead = rise.mul( smoothstep( 1.0, 0.6, a ) ).mul( 0.9 );
		const dome = smoothstep( 0.6, 1.0, a ).mul( 0.2 );
		const h = rise.mul( 0.7 ).add( bead ).add( dome ).mul( P.relief ).add( crack.mul( - 0.15e-3 ) );
		m.normalNode = perturbNormal( buried, surfaceGradient( h, p ).mul( cov.add( 0.25 ).min( 1 ) ), tangentView, bitangentView );
		// The clear coat follows the same relief, so the bead catches the light.
		if ( coated ) m.clearcoatNormalNode = m.normalNode;

	} else m.normalNode = buried;

	return { coverage: cov, wet };

}
