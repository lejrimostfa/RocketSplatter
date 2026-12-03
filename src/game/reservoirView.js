// The ball reservoirs of the elements mode, drawn in the level: at each full
// spot a small tank of balls turns above the floor, in the colour of its
// balls, with a halo and a ring of light on the floor. Nothing is lit for
// real: the tank, the halo and the ring are unlit and bright, so they read
// as a light in a dark hall and cost no light.
// It also puts a halo on a marker's hopper, in the colour of the next ball.
// Bus: listens to reservoirSpawned, reservoirTaken. Emits nothing.
// createReservoirView( { scene, bus, spots, first } ) -> { update( t ), glowOn( object ), dispose() }

import * as THREE from 'three/webgpu';
import { ballColor } from '../sim/elements.js';

const HEIGHT = 0.95; // m above the floor

// A soft round spot, white in the middle, for the halos.
function haloTexture() {

	const c = document.createElement( 'canvas' );
	c.width = c.height = 64;
	const g = c.getContext( '2d' ), grad = g.createRadialGradient( 32, 32, 0, 32, 32, 32 );
	grad.addColorStop( 0, 'rgba(255,255,255,1)' ); grad.addColorStop( 0.25, 'rgba(255,255,255,.45)' ); grad.addColorStop( 1, 'rgba(255,255,255,0)' );
	g.fillStyle = grad; g.fillRect( 0, 0, 64, 64 );
	return new THREE.CanvasTexture( c );

}

export function createReservoirView( { scene, bus, spots, first = [] } ) {

	const map = haloTexture();
	const tankGeo = new THREE.CapsuleGeometry( 0.16, 0.26, 4, 12 ), ringGeo = new THREE.RingGeometry( 0.55, 0.75, 40 );
	ringGeo.rotateX( - Math.PI / 2 );
	const halo = ( scale, opacity ) => {

		const s = new THREE.Sprite( new THREE.SpriteNodeMaterial( { map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity } ) );
		s.scale.setScalar( scale );
		return s;

	};
	const items = spots.map( ( at ) => {

		const group = new THREE.Group();
		group.position.set( at.x, at.y, at.z );
		const tank = new THREE.Mesh( tankGeo, new THREE.MeshBasicNodeMaterial() );
		tank.position.y = HEIGHT; tank.rotation.z = Math.PI / 2;
		const glow = halo( 1.5, 0.75 );
		glow.position.y = HEIGHT;
		const ring = new THREE.Mesh( ringGeo, new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 } ) );
		ring.position.y = 0.03;
		group.add( tank, glow, ring );
		group.visible = false;
		scene.add( group );
		return { group, tank, glow, ring };

	} );
	const show = ( e ) => {

		const it = items[ e.spotId ];
		if ( ! it ) return;
		for ( const o of [ it.tank, it.glow, it.ring ] ) o.material.color.setHex( ballColor( e.kind ) );
		it.group.visible = true;

	};
	for ( const e of first ) show( e );
	const offs = [ bus.on( 'reservoirSpawned', show ), bus.on( 'reservoirTaken', ( e ) => { if ( items[ e.spotId ] ) items[ e.spotId ].group.visible = false; } ) ];

	return {
		update( t ) {

			for ( let i = 0; i < items.length; i ++ ) {

				const it = items[ i ];
				if ( ! it.group.visible ) continue;
				it.tank.rotation.y = t * 1.6 + i;
				it.tank.position.y = it.glow.position.y = HEIGHT + Math.sin( t * 2 + i ) * 0.07;
				it.glow.material.opacity = 0.65 + 0.15 * Math.sin( t * 3 + i );

			}

		},
		/** A halo fixed on an object (a marker's hopper). Returns setColor( hex | null ): null hides it. */
		glowOn( object, scale = 0.11 ) {

			const s = halo( scale, 0.4 );
			s.visible = false;
			object.add( s );
			return ( hex ) => { s.visible = hex != null; if ( hex != null ) s.material.color.setHex( hex ); };

		},
		dispose() {

			for ( const off of offs ) if ( typeof off === 'function' ) off();
			for ( const it of items ) scene.remove( it.group );
			map.dispose(); tankGeo.dispose(); ringGeo.dispose();

		},
	};

}
