// Getting out of the way. Two choices of a bot, pure apart from the rng:
//   fleeReason   when to fall back: outnumbered, hit, or short of paint
//   chooseDodge  how to dodge a ball that passed close: a strafe across its
//                line, a drop flat, or a slide when already running
// botModes.js acts on them (modes 'flee' and 'dodge'). The numbers are in
// botParams.js and the temperament (temperament.js) sets most of them.
// No bus: bot.js reads the near misses and the hits from its perception.

import { firstBlocker, hdist } from './geom.js';

/** Enemies seen lately and near, and the bot with its near allies. */
export function headcount( { P, memory, allies, self, t } ) {

	let enemies = 0, friends = 1;
	for ( const r of memory.values() ) {

		const seen = r.sightT ?? ( r.heard ? - Infinity : r.seenT );
		if ( t - seen <= P.fleeRecent && hdist( r.pos, self.pos ) <= P.fleeNear ) enemies ++;

	}

	for ( const a of allies || [] ) if ( a && a.pos && a.alive !== false && hdist( a.pos, self.pos ) <= P.allyNear ) friends ++;
	return { enemies, friends };

}

/**
 * Why the bot should fall back now, or ''.
 * @param {{ P:any, memory:Map<string,any>, allies?:any[], self:any, t:number,
 *   hit?:boolean, ammo?:{ hopper:number, capacity:number, spare:number }, rng:()=>number }} o
 */
export function fleeReason( { P, memory, allies, self, t, hit, ammo, rng } ) {

	const { enemies, friends } = headcount( { P, memory, allies, self, t } );
	if ( enemies > 0 && enemies - friends >= P.fleeOutnumbered ) return 'outnumbered';
	if ( hit && P.fleeOnHit > 0 && rng() < P.fleeOnHit ) return 'hit';
	if ( enemies > 0 && ammo && ammo.capacity > 0 && ammo.hopper < ammo.capacity * P.fleeAmmo ) return 'ammo';
	return '';

}

const pick = ( weights, r ) => {

	const total = weights.reduce( ( s, [ , w ] ) => s + Math.max( 0, w ), 0 );
	if ( total <= 0 ) return null;
	let x = r * total;
	for ( const [ k, w ] of weights ) if ( ( x -= Math.max( 0, w ) ) < 0 ) return k;
	return weights[ weights.length - 1 ][ 0 ];

};

/**
 * A dodge, or null when the bot takes the ball without one.
 * passDir: the passing ball's flight ({x,y,z}), else the line from the threat.
 * @returns {null | { kind:'strafe'|'prone'|'slide', dir:{x:number,z:number}|null, until:number }}
 */
export function chooseDodge( { P, self, threat, passDir, colliders, rng, t } ) {

	if ( ! ( P.dodgeChance > 0 ) || rng() >= P.dodgeChance ) return null;
	const v = self.vel || { x: 0, z: 0 }, speed = Math.hypot( v.x, v.z );
	const grounded = ! self.mode || self.mode === 'ground';
	const canSlide = grounded && speed >= P.slideMinSpeed && self.posture !== 'prone';
	const kind = pick( [ [ 'strafe', P.dodgeStrafe + ( canSlide ? 0 : P.dodgeSlide ) ], [ 'slide', canSlide ? P.dodgeSlide : 0 ], [ 'prone', P.dodgeProne ] ], rng() ) || 'strafe';
	const span = ( a, b ) => a + ( b - a ) * rng();
	if ( kind === 'prone' ) return { kind, dir: null, until: t + span( P.proneDodgeMin, P.proneDodgeMax ) };
	if ( kind === 'slide' ) return { kind, dir: { x: v.x / speed, z: v.z / speed }, until: t + 0.9 };

	// Across the ball's line: the ball came along `line`, the body steps square to it.
	let lx = passDir ? passDir.x : self.pos.x - ( threat ? threat.x : self.pos.x );
	let lz = passDir ? passDir.z : self.pos.z - ( threat ? threat.z : self.pos.z - 1 );
	const l = Math.hypot( lx, lz ) || 1;
	lx /= l; lz /= l;
	const first = rng() < 0.5 ? 1 : - 1;
	let dir = null;
	for ( const side of [ first, - first ] ) {

		const d = { x: - lz * side, z: lx * side };
		if ( ! firstBlocker( colliders || [], self.pos, d, 1.6, P.bodyRadius, null, { stepUp: 0.3, head: 1.9 } ) ) {

			dir = d;
			break;

		}

	}

	// Walled in on both sides: flat on the ground instead.
	if ( ! dir ) return { kind: 'prone', dir: null, until: t + span( P.proneDodgeMin, P.proneDodgeMax ) };
	return { kind, dir, until: t + span( P.dodgeMin, P.dodgeMax ) };

}

/** One frame of a dodge: a strafe or a slide along its direction, or flat on the ground. */
export function dodgeMove( d ) {

	if ( ! d || d.kind === 'prone' ) return { dir: null, scale: 0, sprint: false, slide: false, vault: false, prone: true };
	const slide = d.kind === 'slide' && ! d.slid;
	if ( slide ) d.slid = true;
	return { dir: d.dir, scale: 1, sprint: slide, slide, vault: false, prone: false };

}
