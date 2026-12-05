// Draws the training course's fixed gun (the trench stand): a dark barrel
// that sticks out of the far wall, a flash at its muzzle and a bright tracer
// to where the body stood, both for 0.15 s after each shot. No asset: three
// boxes. The meshes are always in the scene (scaled to nothing when idle), so
// the level's warm-up frame builds their shader before play.
// Bus: listens to shooterFired (levels/training/course.js). Emits nothing.

import * as THREE from 'three/webgpu';

const SHOW = 0.15, TINY = 0.0001;

/** @param {{ scene: THREE.Object3D, bus: object, stands: object[] }} o  stands: layoutCourse().stands */
export function createShooterView( { scene, bus, stands } ) {

	const dark = new THREE.MeshBasicNodeMaterial( { color: 0x2a2a2e } ), hot = new THREE.MeshBasicNodeMaterial( { color: 0xffc04a } );
	const guns = new Map();
	for ( const s of stands ) {

		const g = s.rule?.shooter;
		if ( ! g ) continue;
		const x = s.x0 + g.post.u, barrel = new THREE.Mesh( new THREE.BoxGeometry( 0.7, 0.14, 0.14 ), dark ), flash = new THREE.Mesh( new THREE.SphereGeometry( 0.22, 8, 6 ), hot ), tracer = new THREE.Mesh( new THREE.BoxGeometry( 1, 0.04, 0.04 ), hot );
		barrel.position.set( x - 0.35, g.post.y, g.post.z );
		flash.position.set( x - 0.8, g.post.y, g.post.z );
		for ( const m of [ barrel, flash, tracer ] ) { m.frustumCulled = false; scene.add( m ); }
		flash.scale.setScalar( TINY ); tracer.scale.setScalar( TINY );
		guns.set( s.index, { flash, tracer, left: 0 } );

	}

	const off = bus.on( 'shooterFired', ( e ) => {

		const gun = guns.get( e.index );
		if ( ! gun ) return;
		const a = new THREE.Vector3( e.post.x - 0.8, e.post.y, e.post.z ), b = new THREE.Vector3( e.at.x, e.at.y, e.at.z ), d = b.clone().sub( a );
		gun.tracer.position.copy( a ).addScaledVector( d, 0.5 );
		gun.tracer.scale.set( d.length(), 1, 1 );
		gun.tracer.quaternion.setFromUnitVectors( new THREE.Vector3( 1, 0, 0 ), d.normalize() );
		gun.flash.scale.setScalar( 1 );
		gun.left = SHOW;

	} );

	return {

		update( dt ) {

			for ( const gun of guns.values() ) {

				if ( gun.left <= 0 ) continue;
				gun.left -= dt;
				if ( gun.left <= 0 ) { gun.flash.scale.setScalar( TINY ); gun.tracer.scale.setScalar( TINY ); }

			}

		},
		dispose() { off(); for ( const { flash, tracer } of guns.values() ) { flash.removeFromParent(); tracer.removeFromParent(); } },

	};

}
