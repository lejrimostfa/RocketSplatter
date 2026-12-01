// The living air of the outdoor levels (the field and the village street).
//   motes   dust and pollen floating around the player, bright in the sun
//   gnats   a few swarms hovering over the grass, and the odd lone fly
//   wisps   faint dust the wind pushes along the dry lane
// All three read the shared wind (src/render/wind.js), on the GPU for the
// motion and on the CPU for the few things that are born and die. The
// pieces live in airMotes.js, insects.js, airWisps.js. Their shared dot and
// the pure maths are in airSprite.js, airMath.js and airPools.js.
// Cost: 3 draw calls for the motes, gnats and wisps, one more for the flies.
// About 5000 + 240 + 10 + 3 small quads. No per-frame allocation.
// Not for the temple: it is indoors. main.js creates it for the field and
// the village only.
// Event bus: none. main.js calls update( dt, camera ) once a frame.

import { laneAmount } from './field.js';
import { createMotes } from './airMotes.js';
import { createInsects } from './insects.js';
import { createWisps } from './airWisps.js';
import { createWispPool, createFlyPool } from './airPools.js';
import { placeSwarms, normaliseArea, seeded } from './airMath.js';

export const AIR = {
	swarmCount: 6,
	flyCount: 3,
	wisps: false, // the dust wisps on the lane: off, they read as glitches (2026-12-01). params.wisps.on turns them on.
	wispCount: 10,
	wispReach: [ 3, 15 ], // m from the camera where a wisp may be born
	laneMin: 0.55, // how much of the lane a wisp needs under it
};

/**
 * `area` is { minX, maxX, minZ, maxZ } or { halfX, halfZ }. `groundAt( x, z )`
 * gives a height or { y }. `spots` ({ x, z }) are hints for the swarms
 * (nets, trees). `laneAt( x, z )` is 0 to 1 where the ground is dry and bare.
 */
export function createAirLife( { scene, wind, daylight, area, groundAt, spots = [], laneAt = laneAmount, seed = 4242, params = {} } ) {

	const A = { ...AIR, ...params }, rnd = seeded( seed ), box = normaliseArea( area );
	const ground = ( x, z ) => { const g = groundAt( x, z ); return typeof g === 'number' ? g : g.y; };
	const sunDir = daylight.uniforms.sunDir;
	const cam = { x: 0, z: 0 }, vel = { x: 0, z: 0 };

	const swarms = placeSwarms( { rnd, area, count: A.swarmCount, spots, avoid: ( x, z ) => laneAt( x, z ) > 0.4 } );
	swarms.forEach( ( s ) => { s.y = ground( s.x, s.z ) + s.lift; } );

	const flies = createFlyPool( { count: A.flyCount, rnd, ground } );
	const wispPool = createWispPool( {
		count: A.wispCount, rnd, ground,
		velocityAt: ( x, z, out ) => wind.velocityAt( x, z, out ),
		gustAt: ( x, z ) => wind.gustAt( x, z ),
		pick: ( out ) => {

			for ( let t = 0; t < 24; t ++ ) {

				const a = rnd() * Math.PI * 2, r = A.wispReach[ 0 ] + ( A.wispReach[ 1 ] - A.wispReach[ 0 ] ) * Math.sqrt( rnd() );
				const x = cam.x + Math.cos( a ) * r, z = cam.z + Math.sin( a ) * r;
				if ( x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ ) continue;
				if ( laneAt( x, z ) < A.laneMin ) continue;
				out.x = x; out.z = z;
				return true;

			}

			return false;

		},
	} );

	const motes = createMotes( { wind, sunDir, params: params.motes } );
	const insects = createInsects( { wind, swarms, flies, params: params.insects } );
	const wantWisps = params.wisps?.on ?? A.wisps;
	const wisps = wantWisps ? createWisps( { wind, sunDir, pool: wispPool, params: params.wisps } ) : null;
	const meshes = [ ...( wisps ? [ wisps.mesh ] : [] ), motes.mesh, ...insects.meshes ];
	meshes.forEach( ( m ) => scene.add( m ) );

	return {
		swarms, meshes, wispPool, flies,
		update( dt, camera ) {

			cam.x = camera.position.x; cam.z = camera.position.z;
			wind.velocityAt( cam.x, cam.z, vel );
			motes.update( dt, vel );
			flies.update( dt, cam.x, cam.z );
			if ( wisps ) wispPool.update( dt );
			insects.update( vel );
			wisps?.update();

		},
		dispose() {

			meshes.forEach( ( m ) => scene.remove( m ) );
			motes.dispose(); insects.dispose(); wisps?.dispose();

		},
	};

}
