// Fire decision of a bot for one frame. It applies the human limits: the
// reaction time, the rate of fire cap, no fire while sprinting, sliding or
// vaulting, the aim tolerance, the aim error and the ally check. The result
// goes back to the game, whose marker emits shotFired on the bus.

import { DEG, aimError, aimSigma, allyOnLine, dirOf, perturb } from './aiming.js';

const NO_FIRE_MOVER_MODES = new Set( [ 'slide', 'kneeSlide', 'vault' ] );

/**
 * @returns {{ fire: null | { origin:any, dir:any }, why:string, sigma:number }}
 */
export function decideFire( { P, state, target, desired, input, self, eye, t, dt, allies, id, rng } ) {

	if ( ! target ) {

		state.targetId = null;
		state.onTarget = 0;
		return { fire: null, why: 'no target', sigma: 0 };

	}

	const err = aimError( state.yaw, state.pitch, desired.yaw, desired.pitch );
	if ( state.targetId !== target.id ) {

		state.targetId = target.id;
		state.onTarget = 0;

	}

	const onAim = err < P.fireToleranceDeg * DEG;
	state.onTarget = onAim ? state.onTarget + dt : 0;
	const sigma = aimSigma( P, state.onTarget, self.speed );
	const m = state.mode;
	let why = '';
	if ( m === 'suppressed' || ( m === 'peek' && state.burstLeft <= 0 ) ) why = 'mode';
	else if ( input.sprint || input.slide || input.vault || NO_FIRE_MOVER_MODES.has( self.mode ) ) why = 'moving';
	else if ( t < target.reactAt ) why = 'reacting';
	else if ( t - state.lastFireT < 1 / P.maxFireRate - 1e-9 ) why = 'rate';
	else if ( ! onAim ) why = 'turning';
	if ( why ) return { fire: null, why, sigma };

	// The ally check uses the intended line, not the line the error picks.
	const p = target.aimPoint;
	const range = Math.hypot( p.x - eye.x, p.y - eye.y, p.z - eye.z );
	if ( allyOnLine( eye, dirOf( state.yaw, state.pitch ), range, allies, id, P ) ) return { fire: null, why: 'ally', sigma };
	const dir = perturb( state.yaw, state.pitch, sigma, rng );

	state.lastFireT = t;
	if ( m === 'peek' ) state.burstLeft --;
	return { fire: { origin: { x: eye.x, y: eye.y, z: eye.z }, dir }, why: 'fire', sigma };

}
