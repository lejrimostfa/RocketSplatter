// Hiding under a parked car or a truck. A block that stands off the ground
// on its wheels (levels/kit.js: a car 0.5 m up, the truck 1 m) leaves room
// for a prone body. A bot that falls back may crawl under one, lie there and
// fire from under it, then crawl out.
//
//   hideSpots   the blocks a body fits under
//   chooseHide  the one to take: near the bot, not near the threat, its
//               mouth on the side away from the threat
//   stepHide    one frame of the hide: walk to the mouth, crawl in, lie,
//               crawl out. The crawls are traverses for botRoutes.js
//               followLink, the same keys as a crawl under a shelf.
// No bus: botModes.js keeps state.hide, bot.js turns a step into keys.

import { boxAxes, bottomY, topY, hdist } from './geom.js';

export const HIDE = {
	minLift: 0.45, // m of room under the block: a prone body is 0.5 high and rests on the ground
	maxLift: 1.3, // higher, it is a roof or a deck, no hiding place
	minHalf: 0.7, // m, half of the block's shorter side: a car is 1.8 wide
	mouth: 0.8, // m from the block's side to where the crawl starts
	arrive: 0.45, // m from the mouth: start the crawl
	inside: 0.35, // m from the middle: lying in place
	crawlTime: 7, // s at most for a crawl in or out
};

const liftOf = ( c ) => ( Number.isFinite( c.lift ) ? c.lift : bottomY( c ) );

/** Colliders a prone body fits under. */
export function hideSpots( world ) {

	return ( ( world && world.colliders ) || [] ).filter( ( c ) => c.type === 'box' && c.cover !== false &&
		liftOf( c ) >= HIDE.minLift && liftOf( c ) <= HIDE.maxLift && Math.min( c.half.x, c.half.z ) >= HIDE.minHalf && topY( c ) < 4 );

}

/**
 * The block to hide under, or null.
 * @returns {null | { colliderId:string, mouth:{x:number,z:number}, inside:{x:number,y:number,z:number} }}
 */
export function chooseHide( { world, selfPos, threat, range } ) {

	const nav = world.nav, dist = nav ? nav.cost : hdist;
	let best = null;
	for ( const c of hideSpots( world ) ) {

		if ( hdist( c.center, selfPos ) > range ) continue;
		if ( threat && hdist( c.center, threat ) < 5 ) continue;
		// Crawl in across the shorter side, from the side away from the threat.
		const { ax, az } = boxAxes( c.yaw );
		const shortX = c.half.x <= c.half.z, across = shortX ? ax : az, hs = shortX ? c.half.x : c.half.z;
		const away = threat ? Math.sign( across.x * ( c.center.x - threat.x ) + across.z * ( c.center.z - threat.z ) ) || 1 : 1;
		for ( const side of [ away, - away ] ) {

			const r = hs + HIDE.mouth;
			const mouth = { x: c.center.x + across.x * r * side, z: c.center.z + across.z * r * side };
			if ( nav && ! nav.standable( mouth.x, mouth.z ) ) continue;
			const d = dist( mouth, selfPos ) + ( side === away ? 0 : 6 );
			if ( ! Number.isFinite( d ) || d > range * 1.6 ) continue;
			if ( ! best || d < best.score ) best = { colliderId: c.id, mouth, inside: { x: c.center.x, y: c.center.y, z: c.center.z }, score: d };
			break;

		}

	}

	return best && { colliderId: best.colliderId, mouth: best.mouth, inside: best.inside };

}

/** A crawl from a to b, as a traverse for followLink (hiddenRoutes.js). */
export const crawlLink = ( a, b ) => ( { act: 'prone', from: { x: a.x, z: a.z }, x: b.x, y: 0, z: b.z, len: hdist( a, b ), run: {} } );

/**
 * One frame of a hide. h: state.hide ({ colliderId, mouth, inside, phase, until, link }).
 * Moves h through its phases and says what the body does now:
 *   { walk: point } walk there; { link } crawl along it; { lie: true } stay flat; { done: true } out again
 * @param {{ h:any, self:any, t:number, P:any, enemyNear:boolean, rng:()=>number }} o
 */
export function stepHide( { h, self, t, P, enemyNear, rng } ) {

	const at = ( p, r ) => hdist( self.pos, p ) < r;
	if ( h.phase === 'go' ) {

		if ( t >= h.until ) return { done: true };
		if ( ! at( h.mouth, HIDE.arrive ) ) return { walk: h.mouth };
		h.phase = 'in'; h.until = t + HIDE.crawlTime; h.link = crawlLink( h.mouth, h.inside );

	}

	if ( h.phase === 'in' ) {

		if ( at( h.inside, HIDE.inside ) || t >= h.until ) {

			h.phase = 'lie';
			h.until = t + P.hideMin + ( P.hideMax - P.hideMin ) * rng();
			return { lie: true };

		}

		return { link: h.link };

	}

	if ( h.phase === 'lie' ) {

		if ( t < h.until && ! enemyNear ) return { lie: true };
		h.phase = 'out'; h.until = t + HIDE.crawlTime; h.link = crawlLink( self.pos, h.mouth );
		h.link.run.go = self.posture === 'prone';

	}

	if ( at( h.mouth, HIDE.arrive ) || t >= h.until ) return { done: true };
	return { link: h.link };

}
