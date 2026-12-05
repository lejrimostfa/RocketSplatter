// Paint on a body of a crowd (src/game/villagerPaint.js): the rest surface is taken once for a
// model, each body of that model gets its own small layer on it, and a hit on a body that stands
// elsewhere, in another pose, lands at the same place of the rest surface.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { PaintLayer } from '../../src/paint/paintLayer.js';
import { captureRest, createVillagerPaint } from '../../src/game/villagerPaint.js';
import { PAINT } from '../../src/levels/crowdBodies.js';

// A body of one bone: a box 0.4 x 1.7 x 0.3 m standing on the ground, under a root.
function body() {

	const g = new THREE.BoxGeometry( 0.4, 1.7, 0.3, 4, 12, 3 ).translate( 0, 0.85, 0 ), n = g.attributes.position.count;
	g.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( new Uint16Array( n * 4 ), 4 ) );
	g.setAttribute( 'skinWeight', new THREE.Float32BufferAttribute( Float32Array.from( { length: n * 4 }, ( _, i ) => ( i % 4 === 0 ? 1 : 0 ) ), 4 ) );
	const bone = new THREE.Bone(), skin = new THREE.SkinnedMesh( g, new THREE.MeshStandardMaterial() ), root = new THREE.Group();
	skin.add( bone ); skin.bind( new THREE.Skeleton( [ bone ] ) );
	root.add( skin );
	return { root, skin, bone };

}

const painter = { layers: [], createLayer( o ) { const l = new PaintLayer( o ); this.layers.push( l ); return l; } };

describe( 'paint on the bodies of a crowd', () => {

	it( 'takes the rest surface once and gives each body its own small layer on it', () => {

		const a = body(), b = body(), rest = captureRest( a.skin );
		expect( rest.metres ).toBeGreaterThan( 0.2 );
		const pa = createVillagerPaint( { skin: a.skin, painter, name: 'a', rest, ...PAINT } ), pb = createVillagerPaint( { skin: b.skin, painter, name: 'b', rest, ...PAINT } );
		expect( pa.layer ).not.toBe( pb.layer );
		expect( pa.layer.geometry ).toBe( rest.geometry );
		expect( pb.layer.geometry ).toBe( rest.geometry );
		expect( pa.material ).not.toBe( pb.material );
		// Small: at most 256 texels a side, about 1 MB each. A player's is 1024.
		for ( const p of [ pa, pb ] ) { expect( Math.max( p.layer.width, p.layer.height ) ).toBeLessThanOrEqual( 256 ); expect( p.layer.bytes ).toBeLessThan( 1.5e6 ); }

	} );

	it( 'maps a hit on a body that stands elsewhere, turned and bent, to the same place at rest', () => {

		const a = body(), rest = captureRest( a.skin );
		const paint = createVillagerPaint( { skin: a.skin, painter, name: 'c', rest, ...PAINT } );
		// The body walks off and turns; its bone leans.
		a.root.position.set( 7, 0, - 3 ); a.root.rotation.y = 1.1; a.bone.rotation.z = 0.3;
		a.root.updateMatrixWorld( true );
		// A point of its chest's front, at rest, and where that point is now.
		const at = new THREE.Vector3( 0.05, 1.2, 0.15 ), now = at.clone().applyMatrix4( a.bone.matrixWorld );
		const hit = paint.restFromWorld( 'torso', now, new THREE.Vector3( 0, 0, - 1 ) );
		expect( hit.point.distanceTo( at ) ).toBeLessThan( 0.02 );
		expect( hit.normal.z ).toBeGreaterThan( 0.9 ); // the front face, at rest

	} );

	it( 'still takes its own rest surface when none is given (the village\'s mayor)', () => {

		const a = body(), before = painter.layers.length;
		const paint = createVillagerPaint( { skin: a.skin, painter, name: 'd' } );
		expect( painter.layers.length ).toBe( before + 1 );
		expect( paint.layer.geometry.attributes.position.count ).toBe( a.skin.geometry.attributes.position.count );
		const hit = paint.restFromWorld( 'torso', new THREE.Vector3( 0, 1, 0.15 ), null );
		expect( hit.point.distanceTo( new THREE.Vector3( 0, 1, 0.15 ) ) ).toBeLessThan( 0.02 );

	} );

} );
