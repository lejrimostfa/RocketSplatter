// The supermarket's skylights (levels/supermarket/site.js, kit.js 'skylight'): a pane of glass in each 2 m bay
// of each skylight, with a metal bar across the skylight between two panes. Each pane is a collider: a body stands
// on it, a ball breaks on it, an eye sees through it (seeThrough, sim/world.js).
// A pane breaks when a ball strikes it, or when a body lands on it from a jump or a fall (a 'land' footstep on it).
// A body that walks or crawls onto one is held. A broken pane leaves a hole: its collider goes far under the
// level, so a body on it falls into the aisle, and its shards rain down and lie on the floor. A new round
// puts the panes back.
// One instanced mesh for the panes, one for the bars, one for the shards (a fixed pool, the unused ones at scale 0,
// all drawn from the start: no shader is built when glass first breaks).
// Bus: listens to paintballImpact and footstep, emits glassBroken { colliderId, point, size, fall, byId }
// (audio/mixMove.js glassVoice).

import * as THREE from 'three/webgpu';

export const SKYLIGHTS = {
	glass: 0xbfd6e0, opacity: 0.22, frame: 0x8a8e92, bar: 0.06, // the panes and the bars between them, as before
	shards: 288, perPane: 40, shard: [ 0.07, 0.004, 0.05 ], tint: 0xd5e6ec, // the pool of shards, how many a pane gives, their size, m
	spread: 1.1, kick: 0.025, gravity: 9.81, away: - 50, // m/s sideways at most, share of the ball's velocity they take, m/s2, where a broken pane's collider goes
};

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale( 0, 0, 0 );

export function createSkylights( { scene, colliders, rng = Math.random, P: K = SKYLIGHTS } ) {

	const panes = colliders.filter( ( c ) => c.block === 'skylight' ), index = new Map( panes.map( ( c, i ) => [ c.id, i ] ) );
	const home = panes.map( ( c ) => c.center.y ), broken = new Set();
	let bus = null, world = null;

	// The panes: the glass between the bars, as thin as before.
	const glass = new THREE.InstancedMesh( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardNodeMaterial( { color: K.glass, roughness: 0.05, metalness: 0, transparent: true, opacity: K.opacity, depthWrite: false } ), panes.length );
	const place = ( i ) => { const c = panes[ i ]; glass.setMatrixAt( i, M.compose( P.set( c.center.x, c.center.y + c.half.y - 0.01, c.center.z ), Q.identity(), S.set( c.size[ 0 ], 0.02, c.size[ 2 ] - K.bar ) ) ); };
	panes.forEach( ( _, i ) => place( i ) );
	glass.name = 'skylightGlass';
	// A bar at each end of each pane: where two panes meet one bar serves both.
	const ends = new Map();
	for ( const c of panes ) for ( const s of [ - 1, 1 ] ) { const z = c.center.z + s * c.half.z; ends.set( `${ c.center.x.toFixed( 2 ) },${ z.toFixed( 2 ) }`, { x: c.center.x, y: c.center.y - c.half.y - K.bar / 2 + 0.015, z, w: c.size[ 0 ] } ); }
	const bars = new THREE.InstancedMesh( new THREE.BoxGeometry( 1, K.bar, K.bar ), new THREE.MeshStandardNodeMaterial( { color: K.frame, roughness: 0.4, metalness: 0.7 } ), ends.size );
	[ ...ends.values() ].forEach( ( b, i ) => bars.setMatrixAt( i, M.compose( P.set( b.x, b.y, b.z ), Q.identity(), S.set( b.w, 1, 1 ) ) ) );
	bars.castShadow = true; bars.name = 'skylightBars';
	// The shards: a pool, each flat and turning as it falls, then lying where it landed.
	const pool = Array.from( { length: K.shards }, () => ( { live: false, rest: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, floor: 0, s: 1 } ) );
	const shards = new THREE.InstancedMesh( new THREE.BoxGeometry( ...K.shard ), new THREE.MeshStandardNodeMaterial( { color: K.tint, roughness: 0.08, metalness: 0.15 } ), K.shards );
	for ( let i = 0; i < K.shards; i ++ ) shards.setMatrixAt( i, ZERO );
	shards.frustumCulled = false; shards.name = 'skylightShards';
	let next = 0;
	scene.add( glass, bars, shards );

	const drawShard = ( i ) => { const d = pool[ i ]; shards.setMatrixAt( i, M.compose( P.set( d.x, d.y, d.z ), Q.setFromEuler( E.set( d.rx, d.ry, d.rz ) ), S.setScalar( d.s ) ) ); };

	/** Breaks pane `id` at `point`. vel: what struck it (a ball's velocity, a falling body's), byId: who. */
	function shatter( id, point, vel = null, byId = null ) {

		const i = index.get( id );
		if ( i === undefined || broken.has( i ) ) return false;
		const c = panes[ i ], y = home[ i ] + c.half.y;
		broken.add( i );
		c.center.y = K.away; // no longer stands, stops nor holds anything
		glass.setMatrixAt( i, ZERO ); glass.instanceMatrix.needsUpdate = true;
		const under = world ? world.supportAt( c.center.x, c.center.z, y - 0.1 ).y : 0;
		for ( let k = 0; k < K.perPane; k ++ ) {

			const d = pool[ next ];
			next = ( next + 1 ) % pool.length;
			d.live = true; d.rest = false; d.s = 0.5 + rng();
			d.x = c.center.x + ( rng() - 0.5 ) * c.size[ 0 ]; d.y = y; d.z = c.center.z + ( rng() - 0.5 ) * ( c.size[ 2 ] - K.bar );
			d.vx = ( rng() - 0.5 ) * K.spread + ( vel?.x ?? 0 ) * K.kick; d.vz = ( rng() - 0.5 ) * K.spread + ( vel?.z ?? 0 ) * K.kick;
			d.vy = - rng() * 1.2 + Math.min( 1.5, Math.max( - 3, ( vel?.y ?? 0 ) * K.kick ) );
			d.rx = rng() * 6.3; d.ry = rng() * 6.3; d.rz = rng() * 6.3; d.wx = ( rng() - 0.5 ) * 30; d.wy = ( rng() - 0.5 ) * 20; d.wz = ( rng() - 0.5 ) * 30;
			d.floor = world ? world.supportAt( d.x, d.z, y - 0.1 ).y : under;

		}

		bus?.emit( 'glassBroken', { colliderId: id, point: { x: point?.x ?? c.center.x, y, z: point?.z ?? c.center.z }, size: 1, fall: Math.sqrt( 2 * Math.max( 0, y - under ) / K.gravity ), byId } );
		return true;

	}

	return {

		panes, glass, bars, shards,
		get broken() { return broken.size; },
		isBroken: ( id ) => broken.has( index.get( id ) ),
		shatter,

		/** Listens: a ball on a pane breaks it, a body that lands on one breaks it. */
		wire( { bus: b, world: w } ) {

			bus = b; world = w;
			bus.on( 'paintballImpact', ( e ) => { if ( e.colliderId && index.has( e.colliderId ) ) shatter( e.colliderId, e.point, e.velocity, e.shooterId ?? null ); } );
			bus.on( 'footstep', ( e ) => {

				if ( e.kind !== 'land' || ! e.point ) return;
				const g = world.supportAt( e.point.x, e.point.z, e.point.y + 0.02 );
				if ( g.colliderId && index.has( g.colliderId ) ) shatter( g.colliderId, e.point, { x: 0, y: - 4, z: 0 }, e.playerId );

			} );

		},

		update( dt ) {

			let moved = false;
			for ( let i = 0; i < pool.length; i ++ ) {

				const d = pool[ i ];
				if ( ! d.live || d.rest ) continue;
				d.vy -= K.gravity * dt;
				d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
				d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
				// On the floor it lies flat.
				if ( d.y <= d.floor + 0.003 ) { d.y = d.floor + 0.003; d.rx = 0; d.rz = 0; d.rest = true; }
				drawShard( i ); moved = true;

			}

			if ( moved ) shards.instanceMatrix.needsUpdate = true;

		},

		/** A new round: every pane back in its place, no shard left. */
		reset() {

			for ( const i of broken ) { panes[ i ].center.y = home[ i ]; place( i ); }
			broken.clear();
			glass.instanceMatrix.needsUpdate = true;
			for ( let i = 0; i < pool.length; i ++ ) { pool[ i ].live = false; shards.setMatrixAt( i, ZERO ); }
			shards.instanceMatrix.needsUpdate = true;

		},

	};

}
