// Trims of the plywood cover, in other materials, and the sign that says
// which cover can be vaulted.
//   vaultable  a yellow rubber bumper along the four top edges: where the
//              hand plants. Seen from across the field, a low cover with a
//              yellow top is one to vault; nothing else on the field has it.
//   crate      dark stained battens on the four upright corners.
//   panel      a galvanised steel channel over the top and both sides: a
//              tall barricade is framed in grey and has no yellow.
//   coping    the village's garden walls: a pale stone slab on the top,
//              a little wider than the brick. On the street it is the sign
//              of a wall to vault; a bumper would not belong there.
// The trims sit on the edges, half in the board, so they add about a
// centimetre to what is drawn and nothing to the collider. They take no
// paint: a ball that breaks there marks the board just under them.
// Event bus: none. props.js calls trimCover once per cover.

import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const TRIM = {
	bumper: { radius: 0.024, color: 0xe8b419, roughness: 0.62 },
	batten: { size: 0.05, color: 0x4a3524, roughness: 0.8 },
	channel: { size: 0.03, lip: 0.012, color: 0x9ea3a6, roughness: 0.38, metalness: 0.9 },
	coping: { height: 0.05, over: 0.03, color: 0xc9c1af, roughness: 0.85 },
};

/** A box with rounded edges, for small parts. r is held under half the thinnest side. */
export const roundedBox = ( w, h, d, r = 0.008 ) => new RoundedBoxGeometry( w, h, d, 2, Math.min( r, 0.45 * Math.min( w, h, d ) ) );

let shared = null;
function materials() {

	shared ??= {
		bumper: new THREE.MeshStandardNodeMaterial( { color: TRIM.bumper.color, roughness: TRIM.bumper.roughness } ),
		batten: new THREE.MeshStandardNodeMaterial( { color: TRIM.batten.color, roughness: TRIM.batten.roughness } ),
		channel: new THREE.MeshStandardNodeMaterial( { color: TRIM.channel.color, roughness: TRIM.channel.roughness, metalness: TRIM.channel.metalness } ),
		coping: new THREE.MeshStandardNodeMaterial( { color: TRIM.coping.color, roughness: TRIM.coping.roughness } ),
	};
	return shared;

}

const piece = ( parent, geometry, material, x, y, z ) => {

	const m = new THREE.Mesh( geometry, material );
	m.position.set( x, y, z );
	m.castShadow = m.receiveShadow = true;
	parent.add( m );
	return m;

};

// A bar of square section s along one axis, edges rounded.
const bar = ( len, s, axis ) => {

	const size = axis === 'x' ? [ len, s, s ] : axis === 'y' ? [ s, len, s ] : [ s, s, len ];
	return new RoundedBoxGeometry( ...size, 2, s * 0.35 );

};

/**
 * mesh: the cover's box, centred, size c.size. Adds the trims as children.
 * Returns the names of the trims added, for the tests.
 */
export function trimCover( mesh, c ) {

	const M = materials(), [ w, h, d ] = c.size, added = [];
	if ( c.vaultable ) {

		// Rubber bumper: a rounded rod centred on each top edge.
		const r = TRIM.bumper.radius, y = h / 2;
		for ( const sz of [ - 1, 1 ] ) piece( mesh, bar( w + r, 2 * r, 'x' ), M.bumper, 0, y, sz * d / 2 );
		for ( const sx of [ - 1, 1 ] ) piece( mesh, bar( d - r, 2 * r, 'z' ), M.bumper, sx * w / 2, y, 0 );
		added.push( 'bumper' );

	}

	if ( c.look === 'crate' ) {

		const s = TRIM.batten.size;
		for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) piece( mesh, bar( h - 2 * TRIM.bumper.radius, s, 'y' ), M.batten, sx * ( w / 2 - s * 0.3 ), - TRIM.bumper.radius, sz * ( d / 2 - s * 0.3 ) );
		added.push( 'batten' );

	}

	if ( c.kind === 'panel' ) {

		// A U channel: wider than the board by a lip on each face.
		const s = TRIM.channel.size, t = d + 2 * TRIM.channel.lip;
		piece( mesh, new RoundedBoxGeometry( w + s, s, t, 2, 0.006 ), M.channel, 0, h / 2, 0 );
		for ( const sx of [ - 1, 1 ] ) piece( mesh, new RoundedBoxGeometry( s, h, t, 2, 0.006 ), M.channel, sx * w / 2, 0, 0 );
		added.push( 'channel' );

	}

	return added;

}

/** The stone coping of a garden wall, on the top of `mesh` (size c.size). */
export function copeWall( mesh, c ) {

	const [ w, h, d ] = c.size, T = TRIM.coping;
	// Most of it in the brick: it shows 1 cm above the collider's top.
	piece( mesh, roundedBox( w + 2 * T.over, T.height, d + T.over, 0.012 ), materials().coping, 0, h / 2 + 0.01 - T.height / 2, 0 );
	return [ 'coping' ];

}
