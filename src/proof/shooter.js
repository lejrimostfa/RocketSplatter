// The proof's marker: balls flown with the real drag model (sim/flight via
// sim/ballistics) and tested against the surfaces as they are drawn, bent
// or moved. A break becomes a stamp; a bounce leaves nothing.
// Collision, paint and outcome stay apart: castWorld finds the hit,
// resolveImpact decides break or bounce, Paintable.splat deposits.

import * as THREE from 'three/webgpu';
import { integrateStep, PAINTBALL_DEFAULTS } from '../sim/ballistics.js';
import { resolveImpact } from '../sim/impact.js';
import { mulberry32 } from '../sim/rng.js';

const POOL = 48, SUB = 1 / 240;

export function createShooter( { scene, targets, onImpact = null } ) {

	const params = { ...PAINTBALL_DEFAULTS };
	const rng = mulberry32( 7 );
	const geo = new THREE.SphereGeometry( params.diameter / 2, 12, 8 );
	const balls = Array.from( { length: POOL }, () => {

		const mesh = new THREE.Mesh( geo, new THREE.MeshStandardNodeMaterial( { roughness: 0.25 } ) );
		mesh.visible = false;
		mesh.castShadow = true;
		scene.add( mesh );
		return { alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), prev: new THREE.Vector3(), color: new THREE.Color(), age: 0, bounces: 0, seed: 1, mesh };

	} );
	let acc = 0, seedCounter = 1;
	const stats = { fired: 0, breaks: 0, bounces: 0 };
	const list = Object.values( targets );

	function fire( origin, dir, color, speed = params.muzzleSpeed ) {

		const b = balls.find( ( x ) => ! x.alive ) ?? balls[ 0 ];
		b.alive = true; b.age = 0; b.bounces = 0; b.seed = seedCounter ++;
		b.pos.copy( origin ); b.prev.copy( origin );
		b.vel.copy( dir ).normalize().multiplyScalar( speed );
		b.color.copy( color );
		b.mesh.material.color.copy( color );
		b.mesh.visible = true;
		stats.fired ++;
		return b;

	}

	function stepBall( b ) {

		b.prev.copy( b.pos );
		integrateStep( b.pos, b.vel, params, SUB );
		b.age += SUB;
		// Nearest hit among the surfaces, then the ground plane.
		let best = null;
		for ( const t of list ) {

			const h = t.castWorld( b.prev, b.pos );
			if ( h && ( ! best || h.t < best.t ) ) best = h;

		}

		if ( ! best && b.pos.y <= 0 ) { b.alive = false; b.mesh.visible = false; return; }
		if ( ! best ) { if ( b.age > params.maxLife ) { b.alive = false; b.mesh.visible = false; } return; }
		const p = best.paintable;
		const res = resolveImpact( { velocity: b.vel, normal: best.normal, surface: p.surface, bounces: b.bounces, rng } );
		const dir = b.vel.clone().normalize();
		if ( res.outcome === 'break' ) {

			p.splat( { rest: best.rest, dirWorld: dir, speed: res.speed, color: b.color.clone(), seed: b.seed } );
			stats.breaks ++;
			b.alive = false; b.mesh.visible = false;

		} else {

			p.deformer?.poke( best.rest.point, p.toLocalDir( dir ), Math.min( 1, res.speed / 90 ) );
			stats.bounces ++;
			b.bounces ++;
			b.pos.copy( best.point ).addScaledVector( best.normal, 0.012 );
			b.vel.set( res.bounceVelocity.x, res.bounceVelocity.y, res.bounceVelocity.z );
			if ( b.bounces > params.maxBounces ) { b.alive = false; b.mesh.visible = false; }

		}

		onImpact?.( { target: p.name, outcome: res.outcome, rest: best.rest, point: best.point, speed: res.speed, angle: res.angle } );

	}

	function update( dt ) {

		acc = Math.min( acc + dt, 0.1 );
		while ( acc >= SUB ) {

			acc -= SUB;
			for ( const b of balls ) if ( b.alive ) stepBall( b );

		}

		for ( const b of balls ) if ( b.alive ) b.mesh.position.copy( b.pos );

	}

	function clear() {

		for ( const b of balls ) { b.alive = false; b.mesh.visible = false; }
		stats.fired = stats.breaks = stats.bounces = 0;

	}

	return { fire, update, clear, params, stats, balls };

}
