// Says when the local player faces a cover the vault key can cross, so the
// HUD can show "Space: vault". The same reach and heights as the mover's
// own vault (sim/moveVault.js), read from its params; the test is a ray at
// knee height along the view. It shows the chance, it does not start
// anything: the mover still decides at the key press.
// Event bus: emits vaultHintChanged { playerId, colliderId } when what is
// ahead changes (colliderId null: nothing to vault). hud.js listens.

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
	return rise >= ( c.vaultMin ?? p.vaultMinHeight ) && rise <= p.vaultMaxHeight ? c : null;

}

export function createVaultHint( { bus, world, colliders, playerId } ) {

	const byId = new Map( colliders.map( ( c ) => [ c.id, c ] ) );
	let last = null;
	return {
		update( state, params ) {

			const c = vaultAhead( world, byId, state, params, playerId )?.id ?? null;
			if ( c !== last ) { last = c; bus.emit( 'vaultHintChanged', { playerId, colliderId: c } ); }

		},
	};

}
