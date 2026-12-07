// Cover and scenery of the outdoor field, built from the colliders of
// field.js so that what is drawn is what the simulation hits.
//   bunker  inflatable can: Infinitex vinyl, deformer, its own PaintLayer
//   wall    low plywood barrier or crate to vault: Infinitex plywood,
//           PaintLayer, yellow bumpers on the top edges (coverTrim.js)
//   panel   plywood barricade on posts: same, in a steel frame
// Every box has really rounded edges, and Infinitex coordinates that run
// on over them (geo/roundedAtlasBox.js): no hard line at the top edge.
//   net     safety netting on poles: a procedural mesh pattern, no paint
//   target  white board on a post, rings every 5 cm, its own PaintLayer
// Every painted prop takes mud too (applyPaint mud: true), so a muddy
// shoulder or hand leaves a mark on it.
// Returns `paintables`, keyed by collider id, for game/marks.js.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { colourOnly } from '../render/colourOnly.js';
import { uv, vec2, vec3, float, fract, abs, min, max, mix, length, smoothstep, fwidth, dFdx, dFdy, positionWorld, positionLocal } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { atlasSize } from '../geo/atlasBox.js';
import { createRoundedAtlasBox } from '../geo/roundedAtlasBox.js';
import { createBunkerGeometry, createDeformer } from '../geo/bunker.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { FIELD, TARGET, groundHeight } from './field.js';
import { BULL } from './range.js';
import { mulberry } from '../paint/stamp.js';
import { wearOutdoors, aboveGround } from './wear.js';
import { trimCover } from './coverTrim.js';
import { placeFirs } from './trees.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PLYWOOD = { family: 'wood', intent: 'birch plywood face, weathered outdoors', cut: 'rotary', early_color: '#d2b98f', late_color: '#b0895d', ring_mm: 2.5, figure: 0.8, pores: 0.4, pore_um: 90, ring_porous: 0, knots: 0.25, knot_mm: 6, rays: 0.3, ray_mm: 0.4, roughness: 0.64, wear: 0.3, dusty: 0.25, seed: 6, streaked: 0.45, streaked_mm: 14 };
const BOARD = { family: 'plastic', intent: 'white corrugated plastic board of a shooting target', color: '#e9e7df', roughness: 0.55, orange_peel: 0.2, scratches: 0.3, scuffs: 0.3, dust: 0.3, swirl: 0.1 };
const vinyl = ( color, seed ) => ( { family: 'plastic', intent: 'PVC tarpaulin of an inflatable paintball bunker', color, roughness: 0.3, orange_peel: 0.5, scratches: 0.4, scuffs: 0.45, dust: 0.3, swirl: 0.2, seed, scratched: 0.95, scratched_mm: 22, scratched_deg: 80 } );

// Infinitex wear states on top of the matter (infinitex/src/core/states.js):
// the plywood is `streaked`, grime with the tracks the rain washed in it;
// the vinyl is `scratched`, scuffs left by bodies sliding up and down it.
// Resolution of the layers: metres per texel wanted for each kind of cover.
export const TEXEL = { bunker: 0.0042, wood: 0.0034 };
// Edge radius of each kind of box, metres: sanded plywood, a thin board.
export const ROUND = { wall: 0.015, panel: 0.015, target: 0.006 };

// nets: false leaves the safety netting out (the village street has walls).
export function createProps( { scene, painter, colliders, nets = true } ) {

	const paintables = {}, deformers = [], targets = {};
	const can = createBunkerGeometry();
	const postMat = new THREE.MeshStandardNodeMaterial( { color: 0x54402c, roughness: 0.88 } );
	let seed = 3;

	for ( const c of colliders ) {

		if ( c.kind === 'bunker' ) {

			const size = atlasSize( can.metres, TEXEL.bunker, 1024 );
			const layer = painter.createLayer( { name: c.id, geometry: can.geometry, ...size } );
			const coords = () => uv().mul( vec2( can.metres[ 0 ], can.metres[ 1 ] ) );
			const ix = createMaterial( vinyl( c.color, seed ++ ), { coords: coords() } );
			// A season outdoors, under the paint: mud at the foot, dust on the dome, welds.
			wearOutdoors( ix.material, aboveGround( 0 ), { top: can.height, gores: 10, seed } );
			applyPaint( ix, layer, { coords: coords(), profile: 'vinyl', mud: true } );
			const deformer = createDeformer( { height: can.height } );
			deformer.install( ix.material );
			const mesh = new THREE.Mesh( can.geometry, ix.material );
			mesh.position.set( c.center.x, c.center.y, c.center.z );
			mesh.rotation.y = seed * 1.3;
			mesh.castShadow = mesh.receiveShadow = true;
			scene.add( mesh );
			deformers.push( deformer );
			paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: 'vinyl', deformer } );

		} else if ( c.kind === 'wall' || c.kind === 'panel' ) {

			const [ w, h, d ] = c.size;
			// Sanded edges: rounded 1.5 cm. Then the trims (coverTrim.js).
			const box = createRoundedAtlasBox( w, h, d, { radius: ROUND[ c.kind ] } );
			const size = atlasSize( box.metres, TEXEL.wood, 1024 );
			const layer = painter.createLayer( { name: c.id, geometry: box.geometry, ...size } );
			const coords = () => uv( 1 );
			const ix = createMaterial( { ...PLYWOOD, seed: seed ++ }, { coords: coords() } );
			wearOutdoors( ix.material, aboveGround( h / 2 ), { seed } );
			applyPaint( ix, layer, { coords: coords(), profile: 'plywood', mud: true } );
			// Trims: yellow bumpers on what can be vaulted, a steel frame on the tall panels.
			const mesh = new THREE.Mesh( box.geometry, ix.material );
			mesh.position.set( c.center.x, c.center.y, c.center.z );
			mesh.rotation.y = c.yaw;
			mesh.castShadow = mesh.receiveShadow = true;
			scene.add( mesh );
			trimCover( mesh, c );
			if ( c.kind === 'panel' ) for ( const sx of [ - 0.42, 0.42 ] ) {

				const post = new THREE.Mesh( new RoundedBoxGeometry( 0.07, h + 0.5, 0.07, 2, 0.012 ), postMat );
				post.position.set( sx * w, - 0.2, - d / 2 - 0.04 );
				post.castShadow = post.receiveShadow = true;
				mesh.add( post );

			}

			paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: 'plywood' } );

		} else if ( c.kind === 'target' ) {

			// A board of the range: white, so paint of any colour reads on it,
			// with a ring every 5 cm and a black centre the size of a ball's splat.
			const [ w, h, d ] = c.size;
			const box = createRoundedAtlasBox( w, h, d, { radius: ROUND.target } );
			const size = atlasSize( box.metres, TEXEL.wood, 1024 );
			const layer = painter.createLayer( { name: c.id, geometry: box.geometry, ...size } );
			const coords = () => uv( 1 );
			const ix = createMaterial( { ...BOARD, seed: seed ++ }, { coords: coords() } );
			const r = length( positionLocal.xy ), px = fwidth( r ).add( 1e-4 );
			const onRing = abs( fract( r.div( TARGET.ring ).add( 0.5 ) ).sub( 0.5 ) ).mul( TARGET.ring );
			const rings = smoothstep( float( 0.002 ), px.mul( 1.5 ).add( 0.002 ), onRing ).oneMinus().mul( smoothstep( w / 2, w / 2 + 0.01, r ).oneMinus() ).mul( smoothstep( 0.03, 0.04, r ) );
			const ink = max( rings, smoothstep( float( BULL ).sub( px ), float( BULL ).add( px ), r ).oneMinus() );
			ix.material.colorNode = mix( ix.material.colorNode, vec3( 0.02, 0.02, 0.025 ), ink.mul( 0.92 ) );
			applyPaint( ix, layer, { coords: coords(), profile: 'plastic' } );
			// The board hangs on a hinge at the ground, so it can fall on its
			// back. The hinge slides along X for a board on a rail.
			const hinge = new THREE.Group();
			hinge.position.set( c.home.x, c.home.ground, c.home.z );
			hinge.rotation.y = c.yaw;
			const mesh = new THREE.Mesh( box.geometry, ix.material );
			mesh.position.set( 0, c.home.y - c.home.ground, 0 );
			mesh.castShadow = mesh.receiveShadow = true;
			const post = new THREE.Mesh( new RoundedBoxGeometry( 0.05, c.lift + h, 0.05, 2, 0.01 ), postMat );
			post.position.set( 0, - c.lift / 2, - d / 2 - 0.03 );
			post.castShadow = post.receiveShadow = true;
			mesh.add( post );
			hinge.add( mesh );
			scene.add( hinge );
			targets[ c.id ] = hinge;
			paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: 'plastic' } );

		}

	}

	// The stand-in woodland. main.js swaps it for real firs (trees.js).
	const woodland = createTrees();
	scene.add( woodland );
	if ( nets ) scene.add( createNets() );
	scene.updateMatrixWorld( true );
	return {
		paintables, deformers, woodland, targets,
		update( dt ) { for ( const d of deformers ) d.update( dt ); },
		// A board of the range: where it is on its rail, and how far it has
		// fallen back (0 standing, 1 flat). range.js decides both.
		poseTarget( id, x, tilt ) {

			const hinge = targets[ id ];
			if ( ! hinge || ( hinge.position.x === x && hinge.userData.tilt === tilt ) ) return;
			hinge.position.x = x; hinge.userData.tilt = tilt;
			hinge.rotation.x = - tilt * tilt * ( 3 - 2 * tilt ) * 1.52;
			hinge.updateMatrixWorld( true );

		},
	};

}

// Netting: a knotless diamond mesh drawn as a pattern on four sheets, on
// wooden poles. The mesh is 4.5 cm wide, so past a few metres it is finer
// than a pixel. A pattern cut by an alpha test then beats against the pixel
// grid as moire. So the lines are widened by the size of a pixel, and where
// a pixel covers about a cell the pattern gives way to its mean cover: a net
// to about 8 m, a veil past 16 m. That needs blending, not an alpha test.
function createNets() {

	const { halfX: X, halfZ: Z } = FIELD, H = 3.4;
	const group = new THREE.Group();
	// Colour only: the open cells keep the normal and motion of the field behind (render/colourOnly.js).
	const mat = colourOnly( new THREE.MeshStandardNodeMaterial( { side: THREE.DoubleSide, roughness: 0.9, transparent: true, depthWrite: false } ) );
	const cell = 0.045, THREAD = 0.07, COVER = 0.26; // half width of a thread in cells, and the share of a cell the threads cover
	const g = vec2( positionWorld.x.add( positionWorld.z ), positionWorld.y ).div( cell );
	const a = g.x.add( g.y ), b = g.x.sub( g.y );
	const d1 = abs( fract( a ).sub( 0.5 ) ), d2 = abs( fract( b ).sub( 0.5 ) );
	// Cells under one pixel. The length of the gradient, not fwidth: fwidth
	// adds both screen axes and reads a diagonal line as 1.4 times finer,
	// which turned the mesh into a veil from 3 m.
	const rate = ( s ) => length( vec2( dFdx( s ), dFdy( s ) ) );
	const px = max( rate( a ), rate( b ) );
	const soft = px.mul( 0.75 ).add( 0.02 );
	const line = smoothstep( float( THREAD ).sub( soft ), float( THREAD ).add( soft ), min( d1, d2 ) ).oneMinus();
	// The rope along the top edge stays solid: it shows the sheet at range.
	const top = uv().y, rope = 0.04 / H;
	const edge = smoothstep( float( 1 - rope ).sub( fwidth( top ) ), float( 1 - rope ), top );
	// Grey green nylon: dark enough over the sky, light enough over the
	// shade of the woods.
	mat.colorNode = vec3( 0.07, 0.085, 0.075 );
	mat.opacityNode = max( edge, mix( line, float( COVER ), smoothstep( 0.45, 0.95, px ) ) );
	const pole = new THREE.MeshStandardNodeMaterial( { color: 0x4a3a2a, roughness: 0.9 } );
	const side = ( len, x, z, ry ) => {

		const m = new THREE.Mesh( new THREE.PlaneGeometry( len, H ), mat );
		m.position.set( x, H / 2 - 0.2, z );
		m.rotation.y = ry;
		group.add( m );
		for ( let i = 0; i <= len / 4.5; i ++ ) {

			const t = i / Math.floor( len / 4.5 ) - 0.5;
			const p = new THREE.Mesh( new THREE.CylinderGeometry( 0.045, 0.055, H + 0.6, 8 ), pole );
			const px = x + Math.cos( ry ) * t * len, pz = z - Math.sin( ry ) * t * len;
			p.position.set( px, groundHeight( px, pz ) + H / 2, pz );
			p.castShadow = true;
			group.add( p );

		}

	};
	side( 2 * X + 0.4, 0, - Z - 0.1, 0 ); side( 2 * X + 0.4, 0, Z + 0.1, 0 );
	side( 2 * Z + 0.4, - X - 0.1, 0, Math.PI / 2 ); side( 2 * Z + 0.4, X + 0.1, 0, Math.PI / 2 );
	return group;

}

// A ring of woodland beyond the nets: trunks and soft crowns, instanced.
// At the spots of the real firs (trees.js placeFirs), where their trunks
// are colliders (main.js), so a stand-in blocks a body as a fir would.
// Its trunk is as thin as a fir's (trunks.js). It takes no paint.
function createTrees() {

	const rnd = mulberry( 31 ), spots = placeFirs(), N = spots.length;
	const trunk = new THREE.InstancedMesh( new THREE.CylinderGeometry( 0.07, 0.12, 1, 7 ), new THREE.MeshStandardNodeMaterial( { color: 0x3a2c20, roughness: 0.95 } ), N );
	const crown = new THREE.InstancedMesh( new THREE.IcosahedronGeometry( 1, 1 ), new THREE.MeshStandardNodeMaterial( { color: 0x25401b, roughness: 0.9, flatShading: false } ), N * 2 );
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
	for ( let i = 0; i < N; i ++ ) {

		const { x, z } = spots[ i ], h = 5 + rnd() * 6;
		trunk.setMatrixAt( i, m.compose( p.set( x, h / 2 - 0.3, z ), q, s.set( 1, h, 1 ) ) );
		for ( let k = 0; k < 2; k ++ ) {

			const w = 1.8 + rnd() * 1.6;
			crown.setMatrixAt( i * 2 + k, m.compose( p.set( x + ( rnd() - 0.5 ) * 1.5, h - 0.4 + k * 1.2 + rnd(), z + ( rnd() - 0.5 ) * 1.5 ), q, s.set( w, w * ( 0.8 + rnd() * 0.5 ), w ) ) );

		}

	}

	trunk.castShadow = crown.castShadow = true;
	const g = new THREE.Group();
	g.add( trunk, crown );
	return g;

}
