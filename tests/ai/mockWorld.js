// Hand-made world for the bot tests: box and cylinder colliders, players as
// vertical cylinders, and a brute force segmentCast that samples the segment.

const insideCollider = ( c, p ) => {

	if ( c.type === 'cyl' ) {

		const dx = p.x - c.center.x, dz = p.z - c.center.z;
		return dx * dx + dz * dz <= c.radius * c.radius && p.y >= c.center.y && p.y <= c.center.y + c.height;

	}

	const cs = Math.cos( c.yaw || 0 ), sn = Math.sin( c.yaw || 0 );
	const dx = p.x - c.center.x, dz = p.z - c.center.z;
	const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
	return Math.abs( lx ) <= c.half.x && Math.abs( p.y - c.center.y ) <= c.half.y && Math.abs( lz ) <= c.half.z;

};

export function box( id, x, y, z, hx, hy, hz, extra = {} ) {

	return { id, type: 'box', center: { x, y, z }, half: { x: hx, y: hy, z: hz }, yaw: 0, surface: 'plywood', ...extra };

}

export function createMockWorld( colliders = [] ) {

	const players = new Map();
	let casts = 0;
	return {
		colliders,
		players,
		get casts() {

			return casts;

		},
		groundAt: () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } ),
		setPlayerShape() {},
		/** Registers a player as a vertical cylinder at its feet. */
		setPlayer( id, pos, height = 1.8, radius = 0.3 ) {

			players.set( id, { pos, height, radius } );

		},
		segmentCast( a, b, opts = {} ) {

			casts ++;
			const len = Math.hypot( b.x - a.x, b.y - a.y, b.z - a.z );
			const n = Math.max( 2, Math.ceil( len / 0.02 ) );
			for ( let i = 1; i <= n; i ++ ) {

				const t = i / n;
				const p = { x: a.x + ( b.x - a.x ) * t, y: a.y + ( b.y - a.y ) * t, z: a.z + ( b.z - a.z ) * t };
				for ( const c of colliders ) {

					if ( insideCollider( c, p ) ) return { t, point: p, normal: { x: 0, y: 1, z: 0 }, surface: c.surface, colliderId: c.id, playerId: null, bodyPart: null };

				}

				for ( const [ id, pl ] of players ) {

					if ( id === opts.ignorePlayerId ) continue;
					const dx = p.x - pl.pos.x, dz = p.z - pl.pos.z;
					if ( dx * dx + dz * dz <= pl.radius * pl.radius && p.y >= pl.pos.y && p.y <= pl.pos.y + pl.height ) {

						return { t, point: p, normal: { x: 0, y: 1, z: 0 }, surface: 'fabric', colliderId: null, playerId: id, bodyPart: 'torso' };

					}

				}

			}

			return null;

		},
	};

}

export function makeSelf( x, z, extra = {} ) {

	return {
		pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, posture: 'stand', mode: 'ground',
		lean: 0, eyeHeight: 1.6, speed: 0, exertion: 0, stride: 0, surface: 'grass', grounded: true, alive: true, ...extra,
	};

}

export function enemy( id, x, z, extra = {} ) {

	return { id, pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, eyeHeight: 1.6, alive: true, ...extra };

}

/** World ground direction of a MoveInput. */
export function worldMove( input ) {

	const fx = - Math.sin( input.yaw ), fz = - Math.cos( input.yaw );
	const rx = Math.cos( input.yaw ), rz = - Math.sin( input.yaw );
	return { x: fx * input.moveZ + rx * input.moveX, z: fz * input.moveZ + rz * input.moveX };

}

/** Very small kinematic mover, enough to let a bot walk in a test. */
export function stepMover( self, input, dt ) {

	const v = input.sprint ? 6 : input.crouch ? 1.5 : 3;
	const m = worldMove( input );
	const l = Math.hypot( m.x, m.z );
	const s = l > 1 ? 1 / l : 1;
	self.vel = { x: m.x * v * s, y: 0, z: m.z * v * s };
	self.pos = { x: self.pos.x + self.vel.x * dt, y: 0, z: self.pos.z + self.vel.z * dt };
	self.speed = Math.hypot( self.vel.x, self.vel.z );
	self.yaw = input.yaw;
	self.pitch = input.pitch;
	self.lean = input.lean;
	self.eyeHeight = input.crouch ? 1.0 : 1.6;

}
