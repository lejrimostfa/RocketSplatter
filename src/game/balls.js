// Paintballs in flight. One instanced mesh reads the ballistics pool every
// frame. A ball at 85 m/s crosses more than a metre between two frames, so
// each one is drawn as the streak a 1/120 s shutter would record: that is
// what makes the arc readable, as in real footage.
// Readability over strict size: a 17 mm ball is under a pixel past 15 m, so
// its drawn width gets help with distance. It still shrinks as it flies away,
// down to a floor of a few render pixels (ballSize.js).
// The shell is elastic (ballShape.js). It leaves the barrel stretched and
// rings. A bounce sends it off flattened, and it rings again. A ball that
// breaks is drawn a few more pictures, flattening on the surface.
// The shell is glossy gelatin. It is shaded by hand, not by the scene's
// lights: its own pigment, darker on the side turned from the sun, with a
// small highlight toward it. So the colour still tells whose ball it is,
// and full sun does not burn it to white.
// The colour is an instanced attribute of the geometry. It exists from the
// start: a colour buffer made at the first shot would come after the
// shaders are compiled, and every ball would be white.
// Event bus: listens to shotFired (the stretch out of the barrel) and to
// paintballImpact (the kick of a bounce, the flattening of a break).
// Emits nothing.

import * as THREE from 'three/webgpu';
import { attribute, normalWorld, positionWorld, cameraPosition, uniform, dot, max, mix, smoothstep, float, vec3 } from 'three/tsl';
import { BASE, BODYCAM, ballWidthScale, pixelsPerRadian } from './ballSize.js';
import { SHAPE, wobble, across, bounceKick, splatAlong, shapeBasis } from './ballShape.js';

const SHUTTER = 1 / 120, SPLATS = 24; // breaking balls drawn at once, at most

// viewHeight: () => height of the picture in render pixels, for the floor on the drawn width.
// look: the floor and gain of that width ({ minPixels, nearGain }, ballSize.js). It depends on the post.
export function createBalls( { scene, ballistics, bus, sunDir = uniform( new THREE.Vector3( 0.4, 0.8, 0.3 ).normalize() ), viewHeight = () => globalThis.innerHeight || 1080, look = BODYCAM } ) {

	const pool = ballistics.projectiles, r = ballistics.params.diameter / 2, count = pool.length + SPLATS;
	const geo = new THREE.SphereGeometry( r, 12, 8 );
	const tint = new THREE.InstancedBufferAttribute( new Float32Array( count * 3 ).fill( 1 ), 3 );
	tint.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aTint', tint );
	const mat = new THREE.MeshBasicNodeMaterial();
	const n = normalWorld.normalize(), toEye = cameraPosition.sub( positionWorld ).normalize();
	const lit = smoothstep( - 0.55, 0.75, dot( n, sunDir ) ); // the shell shades itself
	const gloss = max( dot( n, sunDir.add( toEye ).normalize() ), 0 ).pow( 60 ).mul( 0.5 );
	const rim = float( 1 ).sub( max( dot( n, toEye ), 0 ) ).pow( 3 ).mul( 0.12 );
	mat.colorNode = attribute( 'aTint', 'vec3' ).mul( mix( float( 0.4 ), float( 0.95 ), lit ) ).add( vec3( gloss.add( rim ) ) );
	const mesh = new THREE.InstancedMesh( geo, mat, count );
	mesh.frustumCulled = false;
	mesh.castShadow = false;
	const m = new THREE.Matrix4(), p = new THREE.Vector3(), v = new THREE.Vector3(), axis = new THREE.Vector3(), c = new THREE.Color(), e = new Array( 9 );
	const hide = new THREE.Matrix4().makeScale( 0, 0, 0 );
	for ( let i = 0; i < count; i ++ ) mesh.setMatrixAt( i, hide );
	scene.add( mesh );

	// The last kick each ball of the pool took. `id` tells whether the slot
	// still holds that ball. `fixed`: the axis is the surface normal, else it
	// is the travel.
	const kicks = pool.map( () => ( { id: - 1, t0: 0, amp: 0, fixed: false, x: 0, y: 0, z: 1 } ) );
	// Balls that broke, drawn until they are flat. A ring: the oldest goes first.
	const splats = Array.from( { length: SPLATS }, () => ( { on: false, t0: 0, color: null, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0 } ) );
	let now = 0, nextSplat = 0;

	function kick( projId, amp, normal ) {

		const i = pool.findIndex( ( b ) => b.alive && b.id === projId );
		if ( i < 0 ) return;
		const k = kicks[ i ];
		k.id = projId; k.t0 = now; k.amp = amp; k.fixed = !! normal;
		if ( normal ) { k.x = normal.x; k.y = normal.y; k.z = normal.z; }

	}

	bus?.on( 'shotFired', ( ev ) => kick( ev.projId, SHAPE.launchStretch ) );
	bus?.on( 'paintballImpact', ( ev ) => {

		if ( ev.outcome === 'bounce' ) return kick( ev.projId, bounceKick( ev.speed * Math.sin( ev.angle ) ), ev.normal );
		const s = splats[ nextSplat ];
		nextSplat = ( nextSplat + 1 ) % SPLATS;
		s.on = true; s.t0 = now; s.color = ev.color;
		s.px = ev.point.x; s.py = ev.point.y; s.pz = ev.point.z;
		s.nx = ev.normal.x; s.ny = ev.normal.y; s.nz = ev.normal.z;

	} );

	// One instance: the ball at p, streaked k times along dir, with the
	// length `along` on the axis ax.
	function put( i, dir, k, ax, along, wide, color ) {

		shapeBasis( e, dir, k, ax, along, across( along ), wide );
		mesh.setMatrixAt( i, m.set( e[ 0 ], e[ 3 ], e[ 6 ], p.x, e[ 1 ], e[ 4 ], e[ 7 ], p.y, e[ 2 ], e[ 5 ], e[ 8 ], p.z, 0, 0, 0, 1 ) );
		c.set( color ).toArray( tint.array, i * 3 );

	}

	// dt: seconds of game time since the last call. It drives the ringing.
	function update( camera, dt = 0 ) {

		const ppr = camera ? pixelsPerRadian( camera.fov, viewHeight() ) : 0;
		const widthAt = () => ( camera ? ballWidthScale( p.distanceTo( camera.position ), r, ppr, look ) : BASE );
		for ( let i = 0; i < pool.length; i ++ ) {

			const b = pool[ i ];
			if ( ! b.alive ) { mesh.setMatrixAt( i, hide ); continue; }
			v.set( b.vel.x, b.vel.y, b.vel.z );
			const speed = v.length();
			v.divideScalar( speed || 1 );
			const len = Math.max( 1, speed * SHUTTER / ( 2 * r ) );
			p.set( b.pos.x, b.pos.y, b.pos.z );
			const wide = widthAt(), k = kicks[ i ], rings = k.id === b.id;
			const along = rings ? wobble( now - k.t0, k.amp ) : 1;
			if ( rings && k.fixed ) axis.set( k.x, k.y, k.z ); else axis.copy( v );
			p.addScaledVector( v, - r * len * 0.5 );
			// Never shorter than wide: a slow ball far away stays a ball, not a flat disc.
			put( i, v, Math.max( len, wide ) / wide, axis, along, wide, b.color );

		}

		for ( let j = 0; j < SPLATS; j ++ ) {

			const s = splats[ j ], age = now - s.t0;
			if ( ! s.on || age > SHAPE.splatTime ) { s.on = false; mesh.setMatrixAt( pool.length + j, hide ); continue; }
			const along = splatAlong( age );
			p.set( s.px, s.py, s.pz );
			const wide = widthAt();
			axis.set( s.nx, s.ny, s.nz );
			p.addScaledVector( axis, r * wide * along ); // it sits on the surface
			put( pool.length + j, axis, 1, axis, along, wide, s.color );

		}

		mesh.instanceMatrix.needsUpdate = true;
		tint.needsUpdate = true;
		// The clock moves after the picture. So a kick of this frame is drawn
		// at its strongest, at age zero.
		now += dt;

	}

	return { mesh, update };

}
