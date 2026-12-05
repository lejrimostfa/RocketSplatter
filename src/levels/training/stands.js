// The training course, stand by stand. One entry per thing a player can do:
// a new feature of the game adds an entry here, and nothing else.
// The course runs east (+X) down a lane 8 m wide. Each stand is a stretch of
// it, shut at its end by a wall with a gate that opens when the stand is
// done (levels/training/course.js). Places are local: u metres from the
// stand's start, z across the lane (0 its middle).
//
// A stand:
//   id, title   its name
//   text        what to do, with the key. Shown while the stand is the current one.
//   length      metres, the gate wall at its end
//   line        a firing line across the lane, u metres from the start: a board counts only for a ball fired from behind it
//   ground      a strip of another ground across the lane: { from, to, surface, color } (core/surfaces.js)
//   blocks( b ) its obstacles, as kit layout entries (levels/kit.js). b: the helpers below.
//   rule        how it is done (course.js). Default: the body reaches the line, 2 m before the gate.
//                 { time }      ... within `time` seconds of leaving the first 2 m
//                 { slide }     ... having slid in this stand
//                 { head, from, to }  the eyes stay under `head` m between u `from` and `to`
//                 { targets }   every board of the stand is hit. A ball on a cutout that is not a target
//                               (a civilian) starts the stand again. With `lean`: only a ball fired
//                               while leaning counts. With `lob`: only a ball that comes down on the board counts (its fall per metre, at least this).
//                               With `pop` (and the stand's `pop` data, levels/training/pop.js): the cutouts rise by surprise, an armed one not hit in time starts it again.
//                 { notes }     each thing named is done once: 'reload', 'wipe' (course.note)
//                 { shooter }   a fixed shooter (course.js): { cover, from, to, first, every, post: { u, z, y } }. A body whose eyes are over `cover` m
//                               between u `from` and `to` when it fires is hit and starts again
//                 { guard }     ... without the stand's guard seeing the body (levels/staff.js)
//   guard       the stand's guard: { name, route: [ [ u, z, wait, face ] ] }, a round of stops
//   demo        how a body does it, for the tests and a later replay: steps
//               { to: [ u, z ], y?, within?, sprint?, prone?, crouch?, lean?, slide?, vault?, pitch?, fall?, aim?, notes?, when? }
//               walked in order, straight to each point (tests/levels/training.test.js). aim: the boards are
//               shot from there. notes: the stand's things are done there. when( guard ): waits for it.
//               (levels/training/demo.js)
// Event bus: none.

import { DUCT, car, duct, landing, shelfRun, wallAlong } from '../kit.js';

export const LANE = { half: 4, wall: 0.3, gate: 1.6 };
const TZ = - 1; // the duct's line across the ladder stand
const board = ( id, u, z, size = 0.5 ) => ( { id, kind: 'partition', u, z, w: 0.08, d: size, h: size + 0.1, at: 1.0, color: '#e9e1c6', target: true } );
const WEST = Math.PI / 2; // a guard facing the way the player comes from

// A cardboard cutout with a picture (levels/training/cutouts.js): 'foe' is a target, 'adult' and 'child' must be spared.
const SIZE = { foe: [ 0.6, 1.7 ], adult: [ 0.6, 1.7 ], child: [ 0.46, 1.15 ] };
const cutout = ( id, who, u, z ) => ( { id, kind: 'partition', u, z, w: 0.05, d: SIZE[ who ][ 0 ], h: SIZE[ who ][ 1 ], color: '#b89b6a', who, target: who === 'foe', spare: who !== 'foe' } );

export const STANDS = [
	{
		id: 'run', title: 'Run', length: 34, rule: { time: 6.5 },
		text: 'Keys alone walk. Hold Shift to run. Reach the line, 30 m away, in under 6.5 s.',
		blocks: () => [],
		demo: [ { to: [ 33, 0 ], sprint: true } ],
	},
	{
		id: 'crouch', title: 'Crouch', length: 12,
		text: 'Press C to crouch and go under the low roof. Press C again, or run, to stand up.',
		blocks: () => [ { id: 'low', kind: 'lintel', u: 6, z: 0, w: 4, d: 2 * LANE.half, at: 1.3, h: 1.3 } ],
		demo: [ { to: [ 3.2, 0 ] }, { to: [ 9, 0 ], crouch: true }, { to: [ 11, 0 ] } ],
	},
	{
		id: 'crawl', title: 'Crawl', length: 12,
		text: 'Hold C for one second to lie down, then crawl under the car, between its wheels.',
		// A wall across, open only where the car stands: over it a lintel, under it half a metre.
		blocks: ( b ) => [ ...b.wall( 'carWall', 6, [ { at: 0, width: 4.2, kind: 'door', top: 1.5 } ] ), ...b.local( car( 'car', 6, 0, 1 ) ) ],
		demo: [ { to: [ 4.2, 0 ] }, { to: [ 8, 0 ], prone: true }, { to: [ 11, 0 ] } ],
	},
	{
		id: 'shelf', title: 'Through a shelf', length: 12,
		text: 'Some shelves have a way under them, full of goods. Lie down and crawl through: your body pushes the goods out.',
		// A run of shelves across the whole lane, its crawl bay in the middle, full.
		blocks: ( b ) => b.local( shelfRun( { id: 'run', x: 6, z: 0, w: 0.9, d: 2 * LANE.half }, 0, true ) ),
		demo: [ { to: [ 4.3, 0 ] }, { to: [ 8, 0 ], prone: true }, { to: [ 11, 0 ] } ],
	},
	{
		id: 'push', title: 'Push a shelf over', length: 18, rule: { topple: 2 },
		text: 'Run into the shelf, or lean on it for a second and a half: it goes over and knocks the next one down, like dominoes. Both must lie. Then climb over them: a run at one vaults it.',
		// Two runs of shelves across the lane, an aisle apart: the first falls on the second (levels/toppleWire.js).
		blocks: ( b ) => [ ...b.local( shelfRun( { id: 'row0', x: 6, z: 0, w: 0.9, d: 2 * LANE.half }, 2.6, false ) ), ...b.local( shelfRun( { id: 'row1', x: 9.4, z: 0, w: 0.9, d: 2 * LANE.half }, - 2.6, false ) ) ],
		demo: [ { to: [ 5.0, 0 ], sprint: true, within: 0.45 }, { to: [ 7.6, 0 ], sprint: true, vault: true, y: 0.9 }, { to: [ 9.3, 0 ] }, { to: [ 11.0, 0 ], sprint: true, vault: true, y: 0.9 }, { to: [ 15.5, 0 ] } ],
	},
	{
		id: 'slide', title: 'Slide', length: 22, rule: { slide: true },
		text: 'Run down the green strip and press F (or C) two steps before the bar: slide under it. Crawling under does not count.',
		// A slide is short on concrete (under 2 m in play). On the strip of turf it goes twice as far.
		ground: { from: 4, to: 20, surface: 'turf', color: '#3d7a3c' },
		blocks: () => [ { id: 'bar', kind: 'lintel', u: 14, z: 0, w: 0.2, d: 2 * LANE.half, at: 0.9, h: 1.7 } ],
		demo: [ { to: [ 12.2, 0 ], sprint: true }, { to: [ 16, 0 ], sprint: true, slide: true }, { to: [ 21, 0 ] } ],
	},
	{
		id: 'vault', title: 'Vault and climb', length: 16,
		text: 'Space vaults the window. A run at it vaults by itself. Then Space again, facing the platform, to climb onto it.',
		blocks: ( b ) => [ ...b.wall( 'winWall', 5, [ { at: 0, width: 1.6, kind: 'window' } ] ), { id: 'deck', kind: 'pallet', u: 11, z: 0, w: 2, d: 2 * LANE.half } ],
		demo: [ { to: [ 3.2, 0 ], sprint: true }, { to: [ 7, 0 ], sprint: true, vault: true }, { to: [ 9.6, 0 ] }, { to: [ 13.5, 0 ], vault: true }, { to: [ 15, 0 ] } ],
	},
	{
		id: 'ladder', title: 'Ladder and duct', length: 18,
		text: 'Walk into the ladder and keep forward to climb. On top, lie down (hold C), crawl into the duct and drop through the grille.',
		// A landing with its ladder, a duct from it through a wall, and a grille beyond the wall.
		blocks: ( b ) => [
			...b.wall( 'ductWall', 8, [ { at: TZ, width: 1.4, kind: 'vent', top: DUCT.hole } ] ),
			...b.local( landing( 'land', 3, 5.5, TZ - 0.55, TZ + 1.5, 4.25, 1, [ 5.47, TZ + 0.61, TZ + 1.5 ] ) ),
			...b.local( duct( 'duct', TZ, 5.5, 13, [ 11.5 ] ) ),
			// The wall the landing stands on: a ladder needs one behind it (sim/moveLadderFrame.js).
			{ id: 'landWall', kind: 'wall', u: 4.25, z: TZ + 1.4, w: 2.5, d: 0.2, h: DUCT.floor - 0.1 },
		],
		demo: [ { to: [ 4.25, TZ + 2.4 ], within: 0.08 }, { to: [ 4.25, TZ ], y: DUCT.floor, pitch: 0.2 }, { to: [ 11.7, TZ ], prone: true, fall: true }, { to: [ 17, 0 ] } ],
	},
	{
		id: 'trench', title: 'Trench', length: 18,
		// A fixed shooter, a gun port in the far wall, fires every 2.2 s at where the body stands. The banks are 1.3 m: a crouched body is under the ball.
		rule: { shooter: { cover: 1.3, from: 3.2, to: 14.4, first: 1.6, every: 2.2, post: { u: 14.75, z: - 2.2, y: 1.6 } } },
		text: 'A gun port in the far wall fires every two seconds at head height. Crouch before the trench and stay low to its end: the banks cover you. Hit standing, you start again.',
		blocks: ( b ) => [
			...b.wall( 'trenchIn', 3, [ { at: 0, width: 1.4, kind: 'door' } ] ), ...b.wall( 'trenchOut', 15, [ { at: 0, width: 1.4, kind: 'door' } ] ),
			...[ - 1, 1 ].map( ( s ) => ( { id: `bank${ s }`, kind: 'wall', u: 9, z: s * 0.85, w: 11.7, d: 0.3, h: 1.3 } ) ),
		],
		demo: [ { to: [ 2, 0 ] }, { to: [ 15.8, 0 ], crouch: true }, { to: [ 17, 0 ] } ],
	},
	{
		id: 'shoot', title: 'Shoot', length: 24, rule: { targets: true }, line: 5,
		text: 'Left mouse fires. Right mouse or G sights along the marker. Knock down the five boards from behind the yellow line. R reloads.',
		blocks: () => [ board( 't0', 12, - 2.5 ), board( 't1', 14, 2.5 ), board( 't2', 16, - 1 ), board( 't3', 18, 1.5 ), board( 't4', 20, 0 ) ],
		demo: [ { to: [ 4, 0 ], aim: true }, { to: [ 23, 0 ] } ],
	},
	{
		id: 'friendOrFoe', title: 'Who to shoot', length: 24, rule: { targets: true }, line: 5,
		text: 'Four cutouts are armed and masked: knock them down. Three are civilians, one a child, with empty hands: a ball on one of them and you start again. Look before you fire, and fire from behind the yellow line.',
		blocks: () => [
			cutout( 'f0', 'foe', 10, - 2.6 ), cutout( 'c0', 'adult', 11.5, 2.4 ), cutout( 'f1', 'foe', 13, 1.2 ), cutout( 'c1', 'adult', 15, - 2.8 ),
			cutout( 'f2', 'foe', 16, - 0.6 ), cutout( 'c2', 'child', 17.5, 0.9 ), cutout( 'f3', 'foe', 19, 3.0 ),
		],
		demo: [ { to: [ 4, 0 ], aim: true }, { to: [ 23, 0 ] } ],
	},
	{
		id: 'pop', title: 'Surprise', length: 24, rule: { targets: true, pop: true }, line: 5,
		// All six start down and rise one by one (levels/training/pop.js), or sooner when the body comes near. Armed ones stay up 3.5 s.
		// Two of the three armed ones do not rise alone: an adult stands beside the first, a child beside the second, and rises with it.
		pop: { seed: 11, first: 1.5, gap: 1.8, stay: 3.5, near: 9, with: { p1: 'p0', p3: 'p2' } },
		text: 'Cutouts are down, then rise by surprise. An armed one stays up 3.5 s: hit it in time or it gets away and you start again. Sometimes an unarmed one, a child or an adult with empty hands, rises right beside it: put the ball on the armed one only. One rises alone too: hold your fire. Fire from behind the yellow line.',
		blocks: () => [
			cutout( 'p0', 'foe', 12, - 2.4 ), cutout( 'p1', 'adult', 12, - 1.5 ), cutout( 'p2', 'foe', 15, 0.8 ),
			cutout( 'p3', 'child', 15, 1.6 ), cutout( 'p4', 'foe', 19, 2.2 ), cutout( 'p5', 'adult', 20.5, - 2.6 ),
		],
		demo: [ { to: [ 4, 0 ], aim: true }, { to: [ 23, 0 ] } ],
	},
	{
		id: 'ballistics', title: 'The ball drops', length: 56, rule: { targets: true }, line: 4,
		text: 'A ball falls as it flies. From the yellow line the boards are 14, 30 and 46 m away. Aim at the first, a hand above the second, well above the third. Watch where your ball lands and correct.',
		blocks: () => [ board( 'far0', 18, - 2, 0.6 ), board( 'far1', 34, 2, 0.7 ), board( 'far2', 50, 0, 0.8 ) ],
		demo: [ { to: [ 4, 0 ], aim: true }, { to: [ 55, 0 ] } ],
	},
	{
		id: 'lob', title: 'Lob over a wall', length: 80, rule: { targets: true, lob: 0.15 }, line: 4,
		// A wall 4.2 m high, its door off to one side, and a board 30 m behind it: a flat ball hits the wall. A ball fired about 10 degrees up
		// clears the wall and comes down on the board (70 m from the line: it falls 0.4 m for each metre it goes on).
		text: 'A tall wall hides the board, 70 m from the yellow line. A flat shot hits the wall. Aim well up, about ten degrees, so your ball flies over and drops on the board. Only a ball that comes down on it counts.',
		blocks: ( b ) => [
			...b.wall( 'high', 44, [ { at: 3, width: 1.4, kind: 'door' } ] ),
			{ id: 'mark', kind: 'partition', u: 74, z: - 1.5, w: 0.08, d: 2.4, h: 2.5, at: 0.3, color: '#e9e1c6', target: true },
		],
		// lob: the shot is fired about 10 degrees up (the driver of a real run reads it).
		demo: [ { to: [ 4, 0 ], aim: true, lob: true, pitch: 0.17 }, { to: [ 40, 3 ] }, { to: [ 79, 0 ] } ],
	},
	{
		id: 'lean', title: 'Lean out', length: 20, rule: { targets: true, lean: true }, line: 8.3,
		text: 'Stand behind the corner of the wall. Hold E (or Q) to lean out, and fire while you lean: only your head and marker show. A ball fired standing straight does not count.',
		blocks: () => [ { id: 'corner', kind: 'wall', u: 8, z: - 1.9, w: 0.3, d: 4.2 }, board( 'l0', 15, 1.6 ), board( 'l1', 17, 3 ) ],
		demo: [ { to: [ 7, 0.55 ], aim: true, lean: 1 }, { to: [ 19, 1 ] } ],
	},
	{
		id: 'reload', title: 'Reload and wipe', length: 12, rule: { notes: [ 'reload', 'wipe' ] },
		text: 'Fire a few balls, then press R to reload: it takes both hands and a body that stands still. Press V to wipe your visor. Do both and the gate opens.',
		blocks: () => [],
		demo: [ { to: [ 4, 0 ], notes: true }, { to: [ 11, 0 ] } ],
	},
	{
		id: 'guard', title: 'Past the guard', length: 26, rule: { guard: true },
		text: 'The guard walks his round and stops to look this way. Crouch behind a crate while he looks. Move while he walks, and pass behind his back. "?" over his head: he suspects. "!": he saw you, and you start again.',
		guard: { name: 'The guard', route: [ [ 16, - 2.8, 3, WEST ], [ 16, 2.8, 3, WEST ] ] },
		// Crates 1.5 m high: a crouched body is hidden behind one, a standing one is not.
		blocks: () => [ { id: 'crateA', kind: 'pallet', u: 6, z: - 1.6, w: 1, d: 2.4, h: 1.5 }, { id: 'crateB', kind: 'pallet', u: 10.5, z: 1.8, w: 1, d: 2.4, h: 1.5 } ],
		// Waits out of his reach, goes behind the first crate while he walks, then runs along the wall behind his back.
		demo: [
			{ to: [ 2, - 1.6 ] }, { to: [ 4.9, - 1.6 ], crouch: true, when: ( g ) => Math.abs( g.vel.z ) > 0.3 },
			{ to: [ 6, - 3.4 ], sprint: true, when: ( g ) => g.vel.z > 0.3 && g.pos.z > - 2.4 && g.pos.z < - 1.6 }, { to: [ 25, - 3.4 ], sprint: true }, { to: [ 28.6, 0 ] },
		],
	},
	{
		id: 'yard', title: 'Through the yard', length: 30, rule: { guard: true },
		text: 'A wall with three ways in. The door: he looks at it from inside, so only when he is behind the hut. The window on the left: vault it. The hole on the right: crawl through. Inside, he walks round the hut: wait behind a crate, keep the hut between you and him, and go when his back is turned.',
		caught: 'The guard saw you. Come in by the window or the hole, wait behind the crate, and cross while he walks away behind the hut.',
		// His round: he looks at the door, walks round the hut, looks at the way out, and comes back.
		guard: { name: 'The yard guard', route: [ [ 13.5, 0, 3, WEST ], [ 17, 3, 0.2, - WEST ], [ 20.5, 0, 2, - WEST ], [ 17, - 3, 0.2, WEST ] ] },
		blocks: ( b ) => [
			// A screen before the door: from the start line he is not seen through it.
			{ id: 'screen', kind: 'wall', u: 4.5, z: 0, w: 0.3, d: 2.4 },
			...b.wall( 'in', 8, [ { at: - 2.8, width: 1.4, kind: 'window' }, { at: 0, width: 1.4, kind: 'door' }, { at: 2.9, width: 1.2, kind: 'door', top: 0.6 } ] ),
			// A crate behind the window and one behind the hole, 1.5 m high: a crouched body is hidden there. A way round each along the lane's wall.
			{ id: 'crateL', kind: 'pallet', u: 10.5, z: - 2.3, w: 1, d: 2.0, h: 1.5 }, { id: 'crateR', kind: 'pallet', u: 10.5, z: 2.3, w: 1, d: 2.0, h: 1.5 },
			{ id: 'hut', kind: 'wall', u: 17, z: 0, w: 3, d: 2 },
		],
		// By the hole: crawls in, waits lying behind the crate until he leaves the far side of the hut, then runs along the wall behind his back.
		demo: [
			{ to: [ 6.6, 2.9 ] }, { to: [ 9.3, 2.9 ], prone: true },
			{ to: [ 9.7, 3.65 ], crouch: true, when: ( g ) => g.pos.x > 18.8 && g.vel.z < - 0.3 }, { to: [ 12.2, 3.65 ], sprint: true }, { to: [ 27, 3.4 ], sprint: true }, { to: [ 32, 0 ] },
		],
	},
];

/** After the last gate: the end of the course. */
export const END = 6;

/**
 * The course laid out: each stand with its start `x0` in the world, and the
 * layout of the lot (kit entries, world places): the lane's two long walls,
 * each stand's obstacles, its end wall and its gate.
 */
export function layoutCourse( stands = STANDS ) {

	const total = stands.reduce( ( n, s ) => n + s.length, 0 ) + END, start = - total / 2;
	const out = [], placed = [];
	let x0 = start;
	stands.forEach( ( s, k ) => {

		const at = x0, name = ( o ) => ( { ...o, id: `${ s.id }_${ o.id }` } );
		const local = ( list ) => list.map( ( o ) => ( { ...o, u: o.u ?? o.x } ) );
		const wall = ( id, u, openings ) => wallAlong( id, 'z', u, - LANE.half, LANE.half, openings, LANE.wall ).map( ( o ) => ( { ...o, u: o.x } ) );
		const world = ( o ) => { const { u, ...rest } = name( o ); return { ...rest, x: at + u }; };
		const blocks = s.blocks( { wall, local } ).map( world );
		const gate = { id: `gate${ k }`, kind: 'partition', x: at + s.length, z: 0, w: 0.2, d: LANE.gate, h: 2.1, color: '#c0392b', gate: true };
		out.push( ...blocks, ...wall( 'end', s.length, [ { at: 0, width: LANE.gate, kind: 'door' } ] ).map( world ), gate );
		// The lane's walls, a piece per stand: each keeps a fine paint layer.
		for ( const side of [ - 1, 1 ] ) out.push( { id: `${ s.id }_side${ side }`, kind: 'wall', x: at + s.length / 2, z: side * ( LANE.half + LANE.wall / 2 ), w: s.length, d: LANE.wall } );
		placed.push( { ...s, index: k, x0: at, lineX: s.line ? at + s.line : null, ground: s.ground ? { ...s.ground, x0: at + s.ground.from, x1: at + s.ground.to } : null,
			guard: s.guard ? { ...s.guard, id: `${ s.id }Guard`, route: s.guard.route.map( ( [ u, z, wait, face ] ) => ( { x: at + u, z, wait, face } ) ) } : null, gate: gate.id, targets: blocks.filter( ( o ) => o.target ).map( ( o ) => o.id ),
			spares: blocks.filter( ( o ) => o.spare ).map( ( o ) => o.id ), cutouts: blocks.filter( ( o ) => o.who ).map( ( o ) => ( { id: o.id, who: o.who } ) ) } );
		x0 += s.length;

	} );
	for ( const side of [ - 1, 1 ] ) out.push( { id: `end_side${ side }`, kind: 'wall', x: x0 + END / 2, z: side * ( LANE.half + LANE.wall / 2 ), w: END, d: LANE.wall } );
	out.push( { id: 'startWall', kind: 'wall', x: start - LANE.wall / 2, z: 0, w: LANE.wall, d: 2 * LANE.half + 2 * LANE.wall }, { id: 'endWall', kind: 'wall', x: x0 + END + LANE.wall / 2, z: 0, w: LANE.wall, d: 2 * LANE.half + 2 * LANE.wall } );
	return { stands: placed, layout: out, start, end: x0 + END, total };

}
