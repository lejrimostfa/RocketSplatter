// Where each team starts in the temple (temple.js TEMPLE_SPAWNS): a zone in
// the team's colour on the floor under each spawn, and at the start of each
// round a beam over the rivals' base, seen through the walls, that fades
// out. The rivals start in the gallery, 100 m away by the corridor: without
// it the player did not know where they came from.
//
// Colours: the jerseys (players.js), green for home, red for the rivals.
//
// createTempleBases( { scene, bus, spawns, groundHeight } ) -> { update( dt ), group }
// Event bus: listens to roundStarted (shows the beam), roundEnded and
// roundReset (hides it). main.js calls update( dt ) once a frame.

import * as THREE from 'three/webgpu';
import { colourOnly } from '../render/colourOnly.js';

const COLOR = { home: 0x3fbf5f, away: 0xd8403a };
const ZONE = { radius: 2.4, ring: 0.18 }; // m
const BEAM = { height: 9, radius: 0.6, shown: 6, fade: 2 }; // m, m, s at full, s to fade

export function createTempleBases( { scene, bus, spawns, groundHeight } ) {

	const group = new THREE.Group();
	group.name = 'temple bases';
	scene.add( group );

	// A soft disc and a sharper ring, flat on the floor, drawn over it without writing depth.
	const disc = new THREE.CircleGeometry( ZONE.radius, 48 ).rotateX( - Math.PI / 2 );
	const ring = new THREE.RingGeometry( ZONE.radius - ZONE.ring, ZONE.radius, 64 ).rotateX( - Math.PI / 2 );
	// Disc, ring and beam write colour only (render/colourOnly.js).
	const flat = ( color, opacity ) => colourOnly( new THREE.MeshBasicNodeMaterial( { color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 } ) );
	for ( const [ team, list ] of Object.entries( spawns ) ) for ( const s of list ) {

		const y = groundHeight( s.x, s.z ) + 0.01;
		for ( const [ g, m ] of [ [ disc, flat( COLOR[ team ], 0.16 ) ], [ ring, flat( COLOR[ team ], 0.55 ) ] ] ) {

			const mesh = new THREE.Mesh( g, m );
			mesh.position.set( s.x, y, s.z );
			mesh.renderOrder = 1;
			group.add( mesh );

		}

	}

	// The beam over the rivals' base: at the middle of their spawns, drawn through every wall.
	const away = spawns.away, at = new THREE.Vector3();
	for ( const s of away ) at.x += s.x / away.length, at.z += s.z / away.length;
	at.y = groundHeight( at.x, at.z );
	const beamMaterial = colourOnly( new THREE.MeshBasicNodeMaterial( { color: COLOR.away, transparent: true, opacity: 0, depthTest: false, depthWrite: false } ) );
	const beam = new THREE.Mesh( new THREE.CylinderGeometry( BEAM.radius, BEAM.radius, BEAM.height, 16, 1, true ), beamMaterial );
	beam.position.set( at.x, at.y + BEAM.height / 2, at.z );
	beam.renderOrder = 10;
	beam.visible = false;
	group.add( beam );

	let left = 0; // s the beam still shows
	bus.on( 'roundStarted', () => { left = BEAM.shown + BEAM.fade; } );
	bus.on( 'roundEnded', () => { left = 0; } );
	bus.on( 'roundReset', () => { left = 0; } );

	function update( dt ) {

		left = Math.max( 0, left - dt );
		beam.visible = left > 0;
		beamMaterial.opacity = 0.5 * Math.min( 1, left / BEAM.fade );

	}

	return { group, update };

}
