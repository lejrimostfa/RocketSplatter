// What is drawn around the open stretches of the village ditch
// (village.js DITCH_OPENINGS): an aluminium site ladder at one end (its
// collider is the `siteLadder` box of the layout), and road cones joined by
// red and white tape around each opening. Cones and tape are decor: no
// collider, no paint. A child walks under the tape.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { DITCH, DITCH_OPENINGS, groundHeight } from './village.js';

const CONE = { base: 0.03, height: 0.42, radius: 0.12, tape: 0.38 };
const SIDES = { east: DITCH.x + 1.0, west: DITCH.x - 0.92 }; // just off the rims, clear of the hedges
const SPACING = 1.6; // largest gap between two cones along a side

/** Red and white stripes, 0.25 m a pair along the tape. */
function tapeTexture() {

	const c = document.createElement( 'canvas' );
	c.width = 64; c.height = 16;
	const g = c.getContext( '2d' );
	g.fillStyle = '#f2f0ea'; g.fillRect( 0, 0, 64, 16 );
	g.fillStyle = '#c8261e';
	for ( let x = - 32; x < 64; x += 64 ) { g.beginPath(); g.moveTo( x, 16 ); g.lineTo( x + 32, 0 ); g.lineTo( x + 64, 0 ); g.lineTo( x + 32, 16 ); g.fill(); }
	const t = new THREE.CanvasTexture( c );
	t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

/** Cones at the corners of an opening and along its sides, in order round it. */
function coneRing( z0, z1 ) {

	const a = z0 - 0.15, b = z1 + 0.15, n = Math.ceil( ( b - a ) / SPACING );
	const side = ( x, from, to ) => Array.from( { length: n + 1 }, ( _, i ) => [ x, from + ( to - from ) * i / n ] );
	return [ ...side( SIDES.east, a, b ), ...side( SIDES.west, b, a ) ];

}

export function addDitchWorks( { group, colliders } ) {

	// Where a cone stands: on the ground, or on a cover of the ditch or the pipe.
	const tops = colliders.filter( ( c ) => c.walkable && c.type === 'box' && c.kind !== 'siteLadder' );
	const standY = ( x, z ) => {

		let y = groundHeight( x, z );
		for ( const c of tops ) {

			const t = c.center.y + c.half.y;
			if ( t < 0.3 && Math.abs( x - c.center.x ) <= c.half.x && Math.abs( z - c.center.z ) <= c.half.z ) y = Math.max( y, t );

		}

		return y;

	};

	// The ladders: two aluminium rails, flat rungs every 0.28 m and rubber feet.
	const alu = new THREE.MeshStandardNodeMaterial( { color: 0xb9bcbf, roughness: 0.38, metalness: 0.85 } );
	const rubber = new THREE.MeshStandardNodeMaterial( { color: 0x151515, roughness: 0.9 } );
	for ( const c of colliders ) {

		if ( c.kind !== 'siteLadder' ) continue;
		const [ w, h, d ] = c.size, g = new THREE.Group();
		g.position.set( c.center.x, c.center.y, c.center.z );
		const add = ( geo, mat, x, y ) => { const m = new THREE.Mesh( geo, mat ); m.position.set( x, y, 0 ); m.castShadow = m.receiveShadow = true; g.add( m ); return m; };
		for ( const sx of [ - 1, 1 ] ) {

			add( new THREE.BoxGeometry( 0.025, h, d * 0.8 ), alu, sx * ( w / 2 - 0.0125 ), 0 );
			add( new THREE.BoxGeometry( 0.04, 0.05, d ), rubber, sx * ( w / 2 - 0.0125 ), - h / 2 + 0.025 );

		}

		for ( let y = - h / 2 + 0.28; y < h / 2 - 0.08; y += 0.28 ) add( new THREE.BoxGeometry( w - 0.05, 0.03, d * 0.45 ), alu, 0, y );
		g.name = c.id;
		group.add( g );

	}

	// The cones: a black foot, an orange cone and a white band.
	const footGeo = new THREE.BoxGeometry( 0.3, CONE.base, 0.3 ), coneGeo = new THREE.ConeGeometry( CONE.radius, CONE.height, 20 );
	const bandGeo = new THREE.CylinderGeometry( 0.046, 0.0615, 0.06, 20, 1, true );
	const footMat = new THREE.MeshStandardNodeMaterial( { color: 0x1c1c1c, roughness: 0.8 } );
	const coneMat = new THREE.MeshStandardNodeMaterial( { color: 0xe0501a, roughness: 0.55 } );
	const bandMat = new THREE.MeshStandardNodeMaterial( { color: 0xeeeeea, roughness: 0.35 } );
	const tapeMat = new THREE.MeshStandardNodeMaterial( { map: tapeTexture(), roughness: 0.5, side: THREE.DoubleSide } );
	const X = new THREE.Vector3( 1, 0, 0 ), dir = new THREE.Vector3();

	for ( const o of DITCH_OPENINGS ) {

		const ring = coneRing( ...o.z ).map( ( [ x, z ] ) => new THREE.Vector3( x, standY( x, z ), z ) );
		for ( const p of ring ) {

			const cone = new THREE.Group();
			cone.position.copy( p );
			cone.rotation.y = ( p.x * 7.3 + p.z * 3.1 ) % Math.PI; // set down by hand, never twice the same way
			const parts = [ [ footGeo, footMat, CONE.base / 2 ], [ coneGeo, coneMat, CONE.base + CONE.height / 2 ], [ bandGeo, bandMat, CONE.base + 0.24 ] ];
			for ( const [ geo, mat, y ] of parts ) { const m = new THREE.Mesh( geo, mat ); m.position.y = y; m.castShadow = true; cone.add( m ); }
			cone.name = `cone${ o.id }`;
			group.add( cone );

		}

		// The tape, from cone to cone round the opening, tied under their tips.
		for ( let i = 0; i < ring.length; i ++ ) {

			const a = ring[ i ].clone(), b = ring[ ( i + 1 ) % ring.length ].clone();
			a.y += CONE.tape; b.y += CONE.tape;
			const len = a.distanceTo( b ), geo = new THREE.PlaneGeometry( len, 0.05 );
			const uv = geo.attributes.uv;
			for ( let k = 0; k < uv.count; k ++ ) uv.setX( k, uv.getX( k ) * len / 0.25 );
			const m = new THREE.Mesh( geo, tapeMat );
			m.position.copy( a ).add( b ).multiplyScalar( 0.5 );
			m.quaternion.setFromUnitVectors( X, dir.subVectors( b, a ).normalize() );
			m.name = `tape${ o.id }`;
			group.add( m );

		}

	}

}
