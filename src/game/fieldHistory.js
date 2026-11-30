// Old paint on a used field. A real field is never clean: every bunker and
// the ground round it carry dry splats from the games before. A spotless
// field was the critic's first change to make (lookdev round-04).
//
// The old paint is not painted on by hand. Old shots are simulated: from
// standing or kneeling players on both halves toward the cover, along the
// world's own segment cast, so a splat lands where a ball would have
// broken: on the faces turned to each half, at body height, and on the
// ground in front of and round the cover where low shots fall short.
//   planHistory()  pure: the impacts, in the shape of a paintballImpact.
//                  A few old fills (palette), weathered; on the ground
//                  smaller and soaked into the soil, rarer in the grass
//   createFieldHistory()  stamps them dry through marks.stampImpact, a few
//                  per frame, and again after each roundReset (the round
//                  wipe takes them away)
// Nothing here is gameplay: no event is emitted, no sound plays, no score.
// Event bus: listens to roundReset.

import { mulberry32 } from '../sim/rng.js';
import { FIELD } from './field.js';

export const HISTORY = {
	shots: 650, // old shots fired; the misses leave nothing
	short: 0.2, // share aimed at the ground in front of the cover
	scale: 0.5, // of the splat the game draws now (marks.js SPLASH, 2.3 times life size): about life size
	fade: 0.45, // share of the colour gone to the weather: bleached by sun, washed by rain, dusted
	dull: 0x8a8270, // what a faded splat drifts toward: dusty grey-beige
	// The field's old paint is a few fills, not the rainbow of today's game:
	// fields sell one or two brands, so most of what dried there shares colours.
	palette: 3,
	// On the ground a ball breaks into the soil: the fill soaks in and
	// darkens it, and boots and rain spread it thin. So a smaller mark, mostly
	// the soil's own colour. Grass hides most of it: a third is kept there.
	ground: { scale: 0.25, soak: 0.72, soil: 0x4b3b2a, grassKeep: 0.33 },
	perFrame: 6, // impacts stamped per frame (the paint queue holds 96 a layer)
	age: 600, // seconds since they broke: long dry
	speed: [ 55, 85 ], // m/s at impact
	seed: 2024,
};

const COVER = new Set( [ 'bunker', 'wall', 'panel' ] );

// A colour weathered toward `dull` by share t (0..1), as a hex number.
export function faded( hex, dull, t ) {

	const k = Math.min( 1, Math.max( 0, t ) ), ch = ( c, s ) => ( c >> s ) & 255;
	const mixC = ( s ) => Math.round( ch( hex, s ) * ( 1 - k ) + ch( dull, s ) * k );
	return ( mixC( 16 ) << 16 ) | ( mixC( 8 ) << 8 ) | mixC( 0 );

}

/**
 * The old impacts: [ { point, normal, velocity, speed, colliderId, surface,
 * outcome: 'break', kind: 'paint', color (weathered), seed, scale } ]. world.segmentCast finds
 * what each shot hit first; colliders gives the cover to aim at.
 */
export function planHistory( { world, colliders, colors, ...o } ) {

	const P = { ...HISTORY, ...o }, rnd = mulberry32( P.seed ), out = [];
	const cover = colliders.filter( ( c ) => COVER.has( c.kind ) );
	if ( cover.length === 0 ) return out;
	const opts = { radius: 0.0087 };
	// The old fills: palette colours drawn once from today's.
	const pick = mulberry32( P.seed + 7 ), old = [];
	while ( old.length < Math.min( P.palette, colors.length ) ) { const c = colors[ Math.floor( pick() * colors.length ) ]; if ( ! old.includes( c ) ) old.push( c ); }
	for ( let i = 0; i < P.shots; i ++ ) {

		// A shooter on one half, standing or kneeling.
		const side = rnd() < 0.5 ? 1 : - 1;
		const from = { x: ( rnd() * 2 - 1 ) * ( FIELD.halfX - 1.5 ), y: rnd() < 0.6 ? 1.45 : 0.95, z: side * ( 4 + rnd() * ( FIELD.halfZ - 5 ) ) };
		const c = cover[ Math.floor( rnd() * cover.length ) ];
		const size = c.type === 'cyl' ? { x: c.radius, y: c.height / 2, z: c.radius } : c.half;
		const low = rnd() < P.short;
		// At the cover, anywhere on it, a little wide of it, or short on the ground.
		const to = {
			x: c.center.x + ( rnd() * 2 - 1 ) * size.x * 1.3,
			y: low ? 0 : c.center.y + ( rnd() * 2 - 1 ) * size.y * 1.1,
			z: c.center.z + ( rnd() * 2 - 1 ) * size.z * 1.3 + ( low ? side * ( 0.3 + rnd() * 1.2 ) : 0 ),
		};
		const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot( dx, dy, dz );
		if ( len < 1 ) continue;
		const end = { x: from.x + dx / len * ( len + 2 ), y: from.y + dy / len * ( len + 2 ), z: from.z + dz / len * ( len + 2 ) };
		const hit = world.segmentCast( from, end, opts );
		if ( ! hit || hit.playerId || ! hit.colliderId || hit.surface === 'net' ) continue;
		const speed = P.speed[ 0 ] + rnd() * ( P.speed[ 1 ] - P.speed[ 0 ] );
		const ground = hit.colliderId === 'ground', keep = rnd(), weather = P.fade * ( 0.6 + 0.8 * rnd() ), fill = old[ Math.floor( rnd() * old.length ) ];
		if ( ground && /grass/i.test( hit.surface ?? '' ) && keep > P.ground.grassKeep ) continue;
		const color = ground ? faded( faded( fill, P.dull, weather ), P.ground.soil, P.ground.soak ) : faded( fill, P.dull, weather );
		out.push( {
			point: { ...hit.point }, normal: { ...hit.normal }, velocity: { x: dx / len * speed, y: dy / len * speed, z: dz / len * speed },
			speed, colliderId: hit.colliderId, surface: hit.surface, outcome: 'break', kind: 'paint',
			color, seed: 100000 + i, scale: ground ? P.ground.scale : P.scale,
		} );

	}

	return out;

}

/** Stamps the plan dry, perFrame at a time. update() each frame; done once all are in. */
export function createFieldHistory( { bus, marks, world, colliders, colors, ...o } ) {

	const P = { ...HISTORY, ...o };
	const plan = planHistory( { world, colliders, colors, ...o } );
	let next = 0;
	const off = bus.on( 'roundReset', () => { next = 0; } );
	return {
		plan,
		get done() { return next >= plan.length; },
		update() {

			for ( let n = 0; n < P.perFrame && next < plan.length; n ++ ) marks.stampImpact( plan[ next ++ ], P.age );

		},
		dispose: off,
	};

}
