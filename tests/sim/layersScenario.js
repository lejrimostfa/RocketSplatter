// A scripted run on the old kind of world: heightfield, walls, a vault, a
// slide, a ledge, postures and lean. No collider is walkable.
// Not a test file. movementLayers.test.js runs it on the current mover and
// compares with numbers recorded on the mover before layers existed.
// It takes createMover and createBus as arguments, so the same script can
// run on an older copy of src.

const UP = { x: 0, y: 1, z: 0 };

function oldWorld() {

	const height = ( x, z ) => ( z < - 10.8 ? - 0.8 : 0.04 * Math.sin( x * 0.7 ) - 0.03 * z );
	const colliders = [
		{ id: 'vb', type: 'box', center: { x: 0.2, y: 0.9, z: - 7 }, half: { x: 2, y: 0.45, z: 0.2 }, yaw: 0.1, surface: 'vinyl', vaultable: true },
		{ id: 'cy', type: 'cyl', center: { x: - 1.2, y: 0, z: - 4 }, radius: 0.5, height: 2, surface: 'plywood' },
		{ id: 'rb', type: 'box', center: { x: 1.6, y: 1, z: - 11 }, half: { x: 1.2, y: 1, z: 0.1 }, yaw: 0.7, surface: 'plywood' },
		{ id: 'sb', type: 'box', center: { x: - 0.8, y: 0.8, z: - 13 }, half: { x: 0.8, y: 0.8, z: 0.4 }, yaw: 0, surface: 'vinyl', soft: true },
		{ id: 'tg', type: 'box', center: { x: 0.4, y: 1.3, z: - 2.5 }, half: { x: 0.3, y: 0.3, z: 0.015 }, yaw: 0, surface: 'plastic' },
		{ id: 'lo', type: 'box', center: { x: 0, y: 0.1, z: - 9 }, half: { x: 3, y: 0.1, z: 0.15 }, yaw: 0, surface: 'concrete' },
	];
	return {
		colliders,
		groundAt( x, z ) {

			const e = 0.01, y = height( x, z );
			const dx = ( height( x + e, z ) - height( x - e, z ) ) / ( 2 * e );
			const dz = ( height( x, z + e ) - height( x, z - e ) ) / ( 2 * e );
			const l = Math.hypot( dx, 1, dz );
			return { y, normal: dx === 0 && dz === 0 ? UP : { x: - dx / l, y: 1 / l, z: - dz / l }, surface: z < - 8 ? 'mud' : 'grass' };

		},
		segmentCast: () => null,
		setPlayerShape() {},
	};

}

// leanReach 0: no sidestep, the recorded numbers predate it.
const base = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, leanReach: 0, slide: false, vault: false };

const SCRIPTS = {
	// Sprint down the course: vault, slide, ledge.
	run: ( i ) => ( { ...base, moveZ: 1, moveX: Math.sin( i * 0.02 ) * 0.3, sprint: i > 10, yaw: Math.sin( i * 0.004 ) * 0.25, vault: i % 5 === 0, slide: i === 170, lean: i % 60 < 20 ? 1 : 0 } ),
	// Postures, lean and turns among the walls.
	weave: ( i ) => ( { ...base, moveZ: i < 60 ? 1 : 0.6, moveX: Math.cos( i * 0.05 ) * 0.3, yaw: Math.sin( i * 0.03 ) * 0.4, crouch: i > 20 && i < 70, prone: i > 70 && i < 110, lean: i % 40 < 20 ? - 1 : 0.5, vault: i % 9 === 0 } ),
};

/** Runs one script for 5 s. Returns sampled numbers and event counts. */
export function runScenario( { createMover, createBus }, name, dt ) {

	const bus = createBus();
	const counts = {};
	for ( const t of [ 'footstep', 'slideStarted', 'slideMoved', 'slideEnded', 'vaultStarted', 'vaultEnded', 'playerContact', 'postureChanged' ] ) {

		counts[ t ] = 0;
		bus.on( t, () => counts[ t ] ++ );

	}

	const mover = createMover( { id: 'p1', bus, world: oldWorld(), start: { pos: { x: 0, z: 0 }, yaw: 0 } } );
	const n = Math.round( 5 / dt ), every = Math.round( 0.25 / dt ), samples = [];
	for ( let i = 0; i < n; i ++ ) {

		mover.step( dt, SCRIPTS[ name ]( i ) );
		const s = mover.state;
		if ( ( i + 1 ) % every === 0 ) samples.push( s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.eyeHeight );

	}

	const s = mover.state;
	return { samples, end: [ s.mode, s.posture, s.surface, s.grounded ], counts };

}
