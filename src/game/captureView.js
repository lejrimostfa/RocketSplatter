// The capture points of the elements mode, drawn in the level: a ring on the
// floor as wide as the point, a disc that fills while a team takes it, a thin
// beam and the point's letter above it. All in the colour of the team that
// holds it, pale when nobody does. Unlit and bright, like the reservoirs.
// Bus: listens to pointChanged. Emits nothing.
// createCaptureView( { scene, bus, points, radius } ) -> { update( t, list ), dispose() }
// list: sim/capture.js list(), read each frame for the progress.

import * as THREE from 'three/webgpu';
import { colourOnly } from '../render/colourOnly.js';
import { TEAM_COLOR } from './templePoints.js';

const BEAM = { height: 3.2, radius: 0.07 }; // m, under the corridor's vault
const LETTER = 2.3; // m above the floor

function letterTexture( letter ) {

	const c = document.createElement( 'canvas' );
	c.width = c.height = 128;
	const g = c.getContext( '2d' );
	g.font = '700 96px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
	g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText( letter, 64, 70 );
	g.fillStyle = '#fff'; g.fillText( letter, 64, 70 );
	return new THREE.CanvasTexture( c );

}

export function createCaptureView( { scene, bus, points, radius = 2.5 } ) {

	// Everything here writes colour only: the normal and motion under it stay (render/colourOnly.js).
	const flat = ( o ) => colourOnly( new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2, ...o } ) );
	const ringGeo = new THREE.RingGeometry( radius - 0.16, radius, 72 ).rotateX( - Math.PI / 2 );
	const discGeo = new THREE.CircleGeometry( radius - 0.2, 56 ).rotateX( - Math.PI / 2 );
	const beamGeo = new THREE.CylinderGeometry( BEAM.radius, BEAM.radius, BEAM.height, 10, 1, true );
	const maps = [];
	const items = points.map( ( p ) => {

		const group = new THREE.Group();
		group.position.set( p.x, p.y + 0.02, p.z );
		const ring = new THREE.Mesh( ringGeo, flat( { opacity: 0.8 } ) );
		const ground = new THREE.Mesh( discGeo, flat( { opacity: 0.1 } ) );
		const fill = new THREE.Mesh( discGeo, flat( { opacity: 0.4 } ) );
		fill.position.y = 0.01; fill.visible = false;
		const beam = new THREE.Mesh( beamGeo, colourOnly( new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 } ) ) );
		beam.position.y = BEAM.height / 2;
		const map = letterTexture( p.id );
		maps.push( map );
		const letter = new THREE.Sprite( colourOnly( new THREE.SpriteNodeMaterial( { map, transparent: true, depthWrite: false } ) ) );
		letter.position.y = LETTER; letter.scale.setScalar( 0.8 );
		for ( const m of [ ring, ground, fill ] ) m.renderOrder = 1;
		group.add( ring, ground, fill, beam, letter );
		scene.add( group );
		return { id: p.id, group, ring, ground, fill, beam, letter };

	} );
	const byId = Object.fromEntries( items.map( ( it ) => [ it.id, it ] ) );
	const paint = ( it, owner ) => { for ( const o of [ it.ring, it.ground, it.beam, it.letter ] ) o.material.color.setHex( TEAM_COLOR[ owner ] ?? TEAM_COLOR.none ); };
	for ( const it of items ) paint( it, null );
	const off = bus.on( 'pointChanged', ( e ) => { if ( byId[ e.pointId ] ) paint( byId[ e.pointId ], e.owner ); } );

	return {
		update( t, list ) {

			for ( const q of list ) {

				const it = byId[ q.id ];
				if ( ! it ) continue;
				it.fill.visible = q.progress > 0.001 && !! q.taker;
				if ( it.fill.visible ) { it.fill.scale.setScalar( Math.max( 0.02, q.progress ) ); it.fill.material.color.setHex( TEAM_COLOR[ q.taker ] ); }
				// Two teams on it: the ring blinks.
				it.ring.material.opacity = q.contested ? 0.45 + 0.4 * Math.sin( t * 12 ) : 0.8;
				it.beam.material.opacity = 0.42 + 0.1 * Math.sin( t * 2 + it.group.position.x );

			}

		},
		dispose() {

			if ( typeof off === 'function' ) off();
			for ( const it of items ) scene.remove( it.group );
			for ( const m of maps ) m.dispose();
			ringGeo.dispose(); discGeo.dispose(); beamGeo.dispose();

		},
	};

}
