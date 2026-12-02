// The temple's runtime (levels/registry.js). It draws through the infinitex
// demo's post (game/templePost.js) and its rooms' own light, not the day's.
// Its floors, walls and pools are templeView.js. Hooks: see levels/registry.js.
// Bus: none of its own. templeWake.js and templeBases.js listen on it.

import { SPAWNS, groundAt } from '../../game/field.js';

export function createRuntime() {

	let view = null, wake = null, bases = null;
	return {

		// The day's sun, sky, haze and environment go: each room has its own sun, baked light and reflections.
		async picture( { renderer, scene, camera, painter, colliders, query, bus, daylight, prepared } ) {

			const post = ( await import( '../../game/templePost.js' ) ).createTemplePost( { renderer, scene, camera, base: prepared.post } );
			daylight.sun.removeFromParent();
			scene.environment = null; scene.fogNode = null;
			view = await ( await import( '../../game/templeView.js' ) ).createTempleView( { scene, painter, colliders, renderer, post, query } );
			// Rings on the pool and the basin where a body wades (templeWake.js).
			wake = ( await import( '../../game/templeWake.js' ) ).createTempleWake( { bus, materials: [ view.baths.water?.material, view.gallery.water?.material ] } );
			// Each team's start on the floor, and a beam over the rivals' base when a round starts (templeBases.js).
			bases = ( await import( '../../game/templeBases.js' ) ).createTempleBases( { scene, bus, spawns: SPAWNS, groundHeight: ( x, z ) => groundAt( x, z ).y } );
			return { post, groundLayer: view.groundLayer, paintables: view.paintables, expose: { templeView: view } };

		},

		// The post blends frames (TRAA) along the motion and the depth it reads. A shell that writes no
		// depth was reprojected with the hall behind it: a ring trailed the marker when running. Writing its
		// depth (the balls inside are drawn before it) removed the ring. Hashed coverage also did, with grain.
		bodies( players ) {

			for ( const p of players ) { const m = p.mannequin.markerModel?.hopper?.material; if ( m ) Object.assign( m, { depthWrite: true, needsUpdate: true } ); }

		},

		beforeFrame( camera, dt ) { view.update( camera, dt ); bases.update( dt ); wake.update( dt ); },
		// Paused, the temple still shows the room the camera is in (a respawn may have moved it).
		paused( camera ) { view.update( camera, 0 ); },

		// The rooms are lit and drawn once from their own views, still behind the curtain (templeView.js warm).
		async warm( camera, { query, step } ) {

			if ( query.has( 'nowarm' ) ) return;
			await step( 'Lighting the temple' );
			await view.warm( camera );

		},

	};

}
