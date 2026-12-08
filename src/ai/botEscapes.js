// The ways out of a fight, as modes of the state machine (botModes.js):
//   flee     to cover farther from the threat, or under a car (hideUnder.js)
//   dodge    a strafe, a drop flat or a slide (botEvade.js chooseDodge), then
//            back to what the bot was doing
//   endHide  out from under the car: back to cover
// No bus: botModes.js makes it, bot.js calls flee and dodge from think().

import { chooseHide } from './hideUnder.js';

/**
 * @param {{ P:any, world:any, state:any, random:()=>number, setMode:(m:string,u:number)=>void,
 *   holdFor:(t:number,mul?:number)=>number, pickSpot:(self:any,mode:string)=>any, threat:()=>any }} o
 */
export function createEscapes( { P, world, state, random, setMode, holdFor, pickSpot, threat } ) {

	/** Falls back: under a car if one is near and the bot is minded to, else to cover farther from the threat. */
	function flee( t, self, why ) {

		state.fleeReadyAt = t + P.fleeCooldown;
		const h = P.hideUnderChance > 0 && random() < P.hideUnderChance ? chooseHide( { world, selfPos: self.pos, threat: threat(), range: P.hideRange } ) : null;
		if ( h ) {

			state.hide = { ...h, phase: 'go', until: t + P.fleeTime + 4 };
			setMode( 'hide', Infinity );

		} else {

			const sp = pickSpot( self, 'retreat' );
			if ( ! sp ) return false;
			state.spot = sp;
			setMode( 'flee', t + P.fleeTime );

		}

		state.fleeWhy = why;
		return true;

	}

	/** Dodges (botEvade.js chooseDodge), then takes up what it was doing. */
	function dodge( t, d ) {

		state.dodge = { ...d, prev: state.mode, prevUntil: state.until, slid: false };
		state.dodgeReadyAt = d.until + P.dodgeCooldown;
		setMode( 'dodge', d.until );

	}

	function afterDodge( t ) {

		const { prev, prevUntil } = state.dodge;
		if ( ( prev === 'advance' || prev === 'flee' ) && state.spot && t < prevUntil ) {

			state.mode = prev; state.until = prevUntil; // a run goes on, its slide and route drawn as they were
			return;

		}

		setMode( 'hold', holdFor( t, 0.5 ) );

	}

	/** The hide is over (hideUnder.js stepHide): back to cover. */
	function endHide( t ) {

		state.hide = null;
		state.spot = null;
		setMode( 'hold', holdFor( t ) );

	}

	return { flee, dodge, afterDodge, endHide };

}
