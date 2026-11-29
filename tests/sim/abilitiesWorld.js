// Test helpers for the jump, ladder and hiding place tests: colliders and
// runs that press the jump key at a chosen moment.
// Not a test file (no .test.js suffix).

import { run } from './movementWorld.js';

const dt = 1 / 120;

/** A ladder: a thin box 0.5 wide, 0.08 deep, its centre at (x, z), its foot at `bottom`. */
export const ladderAt = ( id, { x = 0, z = 0, bottom = 0, height = 2.6, yaw = 0, ...rest } = {} ) => ( {
	id, type: 'box', center: { x, y: bottom + height / 2, z }, half: { x: 0.25, y: height / 2, z: 0.04 }, yaw, surface: 'plywood', ladder: true, ...rest,
} );

/** A hedge: a passable box. */
export const hedgeAt = ( id, { x = 0, z = 0, height = 1.6, hx = 1, hz = 1, ...rest } = {} ) => ( {
	id, type: 'box', center: { x, y: height / 2, z }, half: { x: hx, y: height / 2, z: hz }, yaw: 0, surface: 'grass', passable: true, ...rest,
} );

/**
 * Runs `inp` and presses jump once, on the last step before the feet pass
 * `edge` along -Z (or along `axis`), `lead` metres earlier. Stops at the
 * first landing after the press. Returns the take-off and the landing.
 */
export function jumpBefore( t, inp, { edge = 0, lead = 0, axis = 'z', seconds = 9 } = {} ) {

	let from = null, land = null, air = false;
	run( t.mover, seconds, () => {

		const s = t.mover.state;
		if ( from || s.pos[ axis ] - s.speed * dt > edge + lead ) return inp;
		from = { ...s.pos };
		return { ...inp, vault: true, jump: true };

	}, dt, ( s ) => {

		air ||= from !== null && s.mode === 'air';
		if ( air && s.mode === 'ground' ) land = { ...s.pos, support: s.support };
		return land !== null;

	} );
	return { from, land, start: t.rec.of( 'jumpStarted' )[ 0 ] ?? null };

}

/** Steps until `until( state )` or `seconds`, returns every state.y seen. */
export function track( t, seconds, inp, until ) {

	const ys = [];
	run( t.mover, seconds, inp, dt, ( s ) => { ys.push( s.pos.y ); return until ? until( s ) : false; } );
	return ys;

}
