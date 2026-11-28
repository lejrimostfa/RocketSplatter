// The acceptance scenario as a script, played through the same inputs a
// keyboard would give. It is used to check the slice without a human at the
// keys, and as a showcase:
//   sprint down the muddy lane, hip slide behind the inflatable bunker,
//   press against it, lean out and fire several balls, stand, run to the
//   low wall and vault it.
// Returns ( player, dt ) -> { move, edges, done, phase }.

import { laneCentre } from './field.js';

export function createDemo( { colliders } ) {

	const bunker = colliders.find( ( c ) => c.id === 'bunkerA' ), wall = colliders.find( ( c ) => c.id === 'lowWall' );
	let phase = 'sprint', t = 0, shots = 0, fireT = 0;
	const next = ( p ) => { phase = p; t = 0; };
	const yawTo = ( s, x, z ) => Math.atan2( - ( x - s.pos.x ), - ( z - s.pos.z ) );
	const turn = ( from, to, rate, dt ) => { const d = Math.atan2( Math.sin( to - from ), Math.cos( to - from ) ); return from + Math.max( - rate * dt, Math.min( rate * dt, d ) ); };

	return function step( player, dt ) {

		const s = player.mover.state, aim = player.aim;
		const move = { moveX: 0, moveZ: 0, yaw: aim.yaw, pitch: aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
		const edges = { fire: false, wipe: false, restart: false, settings: false };
		t += dt;
		let wantYaw = aim.yaw, wantPitch = 0;
		const behind = { x: bunker.center.x, z: bunker.center.z + bunker.radius + 0.45 };
		if ( phase === 'sprint' ) {

			// Follow the lane toward the back of the bunker.
			const ahead = Math.max( behind.z, s.pos.z - 3 );
			wantYaw = yawTo( s, s.pos.z - behind.z > 3.5 ? laneCentre( ahead ) : behind.x, ahead );
			move.moveZ = 1; move.sprint = true;
			if ( s.pos.z - behind.z < 4.3 && s.speed > 5.6 ) { move.slide = true; next( 'slide' ); }

		} else if ( phase === 'slide' ) {

			wantYaw = yawTo( s, behind.x, behind.z - 0.6 );
			move.moveZ = 1; move.crouch = true;
			if ( ! s.slide.active && t > 0.3 ) next( 'press' );

		} else if ( phase === 'press' ) {

			// Shoulder into the bunker.
			wantYaw = yawTo( s, bunker.center.x, bunker.center.z );
			move.crouch = true; move.moveZ = 1;
			if ( t > 1.6 ) next( 'fire' );

		} else if ( phase === 'fire' ) {

			// Step out to the right, lean, and lob balls down the field.
			wantYaw = 0.06; wantPitch = 0.07;
			move.crouch = t < 0.5; move.moveX = t < 0.7 ? 1 : 0; move.lean = 1;
			fireT -= dt;
			if ( t > 1.0 && fireT <= 0 && shots < 8 ) { edges.fire = true; fireT = 0.2; shots ++; } else edges.fire = false;
			if ( shots >= 8 && t > 3.2 ) next( 'toWall' );

		} else if ( phase === 'toWall' ) {

			const gate = { x: wall.center.x, z: wall.center.z + 2.6 };
			wantYaw = yawTo( s, gate.x, gate.z );
			move.moveZ = 1; move.sprint = t > 0.3;
			if ( Math.hypot( s.pos.x - gate.x, s.pos.z - gate.z ) < 0.6 ) next( 'vault' );

		} else if ( phase === 'vault' ) {

			wantYaw = yawTo( s, wall.center.x, wall.center.z - 3 );
			move.moveZ = 1; move.sprint = true;
			if ( s.pos.z - wall.center.z < 1.05 && ! s.vault.active && s.pos.z > wall.center.z ) move.vault = true;
			if ( s.pos.z < wall.center.z - 1.6 ) next( 'done' );

		} else { move.crouch = t < 3; }

		aim.yaw = turn( aim.yaw, wantYaw, phase === 'sprint' ? 2.2 : 3.6, dt );
		aim.pitch += ( wantPitch - aim.pitch ) * Math.min( 1, dt * 5 );
		move.yaw = aim.yaw; move.pitch = aim.pitch;
		return { move, edges, done: phase === 'done', phase };

	};

}
