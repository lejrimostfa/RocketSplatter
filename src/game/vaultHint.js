// Says when the local player faces a cover the vault key can cross, so the
// HUD can show "Space: vault". The same reach and heights as the mover's
// own vault (sim/moveVault.js), read from its params; the test is a ray at
// knee height along the view. It shows the chance, it does not start
// anything: the mover still decides at the key press.
// crawlAhead() does the same for a gap only a prone body passes: the pipe,
// the culvert, under the mayor's car. Too low to pass crouched, high enough
// to crawl, so the HUD says to lie down.
// Event bus: emits vaultHintChanged and crawlHintChanged { playerId,
// colliderId } when what is ahead changes (colliderId null: nothing).
// hud.js listens.

const opts = { ignorePlayerId: undefined, radius: 0 };
const A = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 };

/** The vaultable collider in reach along the view, or null. */
export function vaultAhead( world, byId, state, p, id ) {

	if ( state.mode !== 'ground' || state.posture === 'prone' ) return null;
	const dx = - Math.sin( state.yaw ), dz = - Math.cos( state.yaw ), reach = p.radius + p.vaultReach + 0.05;
	A.x = state.pos.x; A.y = state.pos.y + 0.35; A.z = state.pos.z;
	B.x = A.x + dx * reach; B.y = A.y; B.z = A.z + dz * reach;
	opts.ignorePlayerId = id;
	const hit = world.segmentCast( A, B, opts );
	const c = hit && ! hit.playerId ? byId.get( hit.colliderId ) : null;
	if ( ! c?.vaultable ) return null;
	const rise = c.center.y + c.half.y - state.pos.y;
	return rise >= ( c.vaultMin ?? p.vaultMinHeight ) && rise <= ( c.vaultTop ?? p.vaultMaxHeight ) ? c : null;

}

/**
 * The walkable layer just ahead along the view that a standing or crouched
 * body cannot pass under and a prone one can, or null. Its underside is
 * above the feet (not the road over the pipe) and the free height under it,
 * down to the ground there, fits the prone headroom and not the crouched one.
 */
export function crawlAhead( world, state, p ) {

	if ( state.mode !== 'ground' || state.posture === 'prone' ) return null;
	const dx = - Math.sin( state.yaw ), dz = - Math.cos( state.yaw );
	for ( const d of [ 0.25, 0.5, 0.8 ] ) {

		const x = state.pos.x + dx * ( p.radius + d ), z = state.pos.z + dz * ( p.radius + d );
		for ( const c of world.colliders ) {

			if ( ! c.walkable || c.passable || c.ladder || c.type !== 'box' ) continue;
			const b = c.center.y - c.half.y;
			if ( b <= state.pos.y + p.stepUp || b >= state.pos.y + p.headroom.stand ) continue;
			const cs = Math.cos( c.yaw || 0 ), sn = Math.sin( c.yaw || 0 ), wx = x - c.center.x, wz = z - c.center.z;
			if ( Math.abs( wx * cs - wz * sn ) > c.half.x || Math.abs( wx * sn + wz * cs ) > c.half.z ) continue;
			const room = b - world.groundAt( x, z ).y;
			if ( room >= p.headroom.prone && room < p.headroom.crouch ) return c;

		}

	}

	return null;

}

export function createVaultHint( { bus, world, colliders, playerId } ) {

	const byId = new Map( colliders.map( ( c ) => [ c.id, c ] ) );
	let last = null, lastCrawl = null;
	return {
		update( state, params ) {

			const c = vaultAhead( world, byId, state, params, playerId )?.id ?? null;
			if ( c !== last ) { last = c; bus.emit( 'vaultHintChanged', { playerId, colliderId: c } ); }
			const k = c ? null : crawlAhead( world, state, params )?.id ?? null;
			if ( k !== lastCrawl ) { lastCrawl = k; bus.emit( 'crawlHintChanged', { playerId, colliderId: k } ); }

		},
	};

}
