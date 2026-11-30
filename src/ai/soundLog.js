// Collects the noises of one frame for the bots. Event bus: listens to
// shotFired (the muzzle) and footstep (a foot down). The game calls
// `take()` once per frame, hands the list to each bot as `perception.sounds`
// and the log empties. hearing.js decides who hears what.

/** @param {{ on:Function }} bus  @param {()=>number} clock  round time */
export function createSoundLog( bus, clock ) {

	let list = [];
	const offs = [
		bus.on( 'shotFired', ( e ) => { if ( e.origin ) list.push( { type: 'shot', sourceId: e.shooterId, pos: e.origin, t: clock() } ); } ),
		bus.on( 'footstep', ( e ) => { if ( e.point ) list.push( { type: 'step', sourceId: e.playerId, pos: e.point, speed: e.speed, kind: e.kind, t: clock() } ); } ),
	];
	return {
		take() { const out = list; list = []; return out; },
		dispose() { for ( const off of offs ) if ( typeof off === 'function' ) off(); },
	};

}
