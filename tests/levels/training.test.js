// The training course (src/levels/training): its layout, its rules, and a
// body that plays every stand from the stands' own demo steps. A stand that
// can no longer be done, or that can be done the wrong way, fails here.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { useSite, buildColliders, groundAt } from '../../src/game/field.js';
import { COURSE } from '../../src/levels/training/site.js';
import { STANDS } from '../../src/levels/training/stands.js';
import { createCourse } from '../../src/levels/training/course.js';
import { createDemoRun } from '../../src/levels/training/demo.js';
import { createPops } from '../../src/levels/training/pop.js';
import { MEDAL_SECONDS, medalFor } from '../../src/levels/training/medal.js';
import { createWarden } from '../../src/ai/warden.js';
import { STAFF_DEFAULTS } from '../../src/levels/staff.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { createProducts } from '../../src/levels/products.js';
import { createToppleWire } from '../../src/levels/toppleWire.js';

vi.setConfig( { testTimeout: 60000 } );
useSite( 'training' );

function setup() {

	const bus = createBus(), colliders = buildColliders( 'training' ), world = createWorld( { groundAt, colliders } );
	const mover = createMover( { id: 'you', bus, world } ), events = [];
	for ( const n of [ 'standChanged', 'standCleared', 'standFailed', 'courseFinished', 'shooterFired', 'cutoutRose', 'standHint' ] ) bus.on( n, ( e ) => events.push( { n, ...e } ) );
	const course = createCourse( { bus, stands: COURSE.stands, colliders, playerId: 'you', send: ( p ) => mover.teleport( p, mover.state.yaw ) } );
	mover.teleport( course.startOf( 0 ), - Math.PI / 2 );
	// The shelves of the stand `push` go over, as in the game's runtime (levels/runtime/training.js).
	const products = createProducts( { colliders, rng: mulberry32( 17 ) } ), rng = mulberry32( 73 );
	const topple = createToppleWire( { bus, colliders, products, bodies: [ { id: 'you', local: true, alive: true, mover } ], rng, only: ( id ) => id.startsWith( 'push_' ) } );
	return { bus, colliders, world, mover, course, events, topple, products };

}

// A guard stand's guard, as levels/staff.js runs him: the sentry's brain on a mover, watching the player.
function guardOf( o, stand = COURSE.stands.find( ( s ) => s.guard ) ) {

	const g = stand.guard, mover = createMover( { id: g.id, bus: o.bus, world: o.world } );
	mover.teleport( { x: g.route[ 0 ].x, y: 0, z: g.route[ 0 ].z }, g.route[ 0 ].face );
	const brain = createWarden( { id: g.id, world: o.world, route: g.route, params: { ...STAFF_DEFAULTS.brain, sightRange: 12 }, nav: null, rng: mulberry32( 3 ) } );
	return {

		state: mover.state,
		step( dt, t ) {

			const y = o.mover.state;
			const out = brain.think( dt, mover.state, { t, sounds: [], evidence: [], child: { id: 'you', pos: y.pos, vel: y.vel, eyeHeight: y.eyeHeight, posture: y.posture, hidden: null, speed: y.speed } } );
			mover.step( dt, out.input );
			for ( const e of out.events ?? [] ) o.bus.emit( 'staffNoticed', { staffId: g.id, targetId: 'you', ...e } );

		},

	};

}

// Takes the course to the start of stand `id`, every stand before it skipped.
function reach( o, id, t0 = 0 ) {

	const s = COURSE.stands.find( ( x ) => x.id === id );
	o.course.update( o.mover.state, t0 );
	for ( let k = 0; k < s.index; k ++ ) { o.course.skip(); o.mover.teleport( { x: COURSE.stands[ k + 1 ].x0 + 1.2, y: 0, z: 0 }, - Math.PI / 2 ); o.course.update( o.mover.state, t0 + k + 1 ); }
	return s;

}

// Walks east with `flags` for `seconds`, the course running.
function walk( o, seconds, flags = {}, t0 = 0 ) {

	for ( let t = 0; t < seconds; t += 1 / 60 ) {

		o.mover.step( 1 / 60, { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, ...flags } );
		o.course.update( o.mover.state, t0 + t );

	}

}

describe( 'training course', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'lays the stands end to end, each with a gate and unique ids', () => {

		expect( COURSE.stands.map( ( s ) => s.id ) ).toEqual( STANDS.map( ( s ) => s.id ) );
		COURSE.stands.reduce( ( x, s ) => { expect( s.x0 ).toBeCloseTo( x, 6 ); return x + s.length; }, COURSE.start );
		const ids = COURSE.layout.map( ( o ) => o.id );
		expect( new Set( ids ).size ).toBe( ids.length );
		for ( const s of COURSE.stands ) { expect( ids ).toContain( s.gate ); expect( s.text.length ).toBeGreaterThan( 20 ); expect( s.demo.length ).toBeGreaterThan( 0 ); }
		expect( COURSE.stands.find( ( s ) => s.id === 'shoot' ).targets ).toHaveLength( 5 );

	} );

	it( 'is done from start to end by the stands\' own demo', () => {

		const o = setup(), run = createDemoRun( COURSE.stands ), guards = new Map( COURSE.stands.filter( ( s ) => s.guard ).map( ( s ) => [ s.index, guardOf( o, s ) ] ) );
		let t = 0;
		for ( ; t < 400 && ! o.course.finished; t += 1 / 60 ) {

			// The shots are not played here: a ball is said to break on each board.
			const shoot = COURSE.stands[ o.course.index ];
			const here = run.step?.stand === shoot.index && ! o.course.done && Math.hypot( o.mover.state.pos.x - run.step.x, o.mover.state.pos.z - run.step.z ) < 0.4;
			// A lob comes down steeply, a flat shot does not. A cutout still down cannot be hit.
			const velocity = shoot.rule?.lob ? { x: 30, y: - 10, z: 0 } : { x: 80, y: 0, z: 0 };
			if ( here && run.step.aim ) { o.bus.emit( 'shotFired', { shooterId: 'you' } ); for ( const id of shoot.targets ) if ( o.course.isUp( id ) ) o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break', velocity } ); }
			if ( here && run.step.notes ) { o.course.note( 'wipe' ); o.bus.emit( 'reloadEnded', { playerId: 'you', done: true } ); }
			const guard = guards.get( o.course.index ) ?? null; // only the current stand's guard is awake here
			guard?.step( 1 / 60, t );
			const input = here && ( run.step.aim || run.step.notes ) ? { moveX: 0, moveZ: 0, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: false, lean: run.step.lean ?? 0, slide: false, vault: false } : run.input( o.mover.state, guard?.state ?? null );
			if ( ! input ) break;
			o.mover.step( 1 / 60, input );
			o.topple.update( 1 / 60, true );
			o.course.update( o.mover.state, t );

		}

		const fails = o.events.filter( ( e ) => e.n === 'standFailed' ), at = o.mover.state.pos;
		expect( fails, JSON.stringify( fails ) ).toHaveLength( 0 );
		expect( o.events.filter( ( e ) => e.n === 'standCleared' ).map( ( e ) => e.index ), `stopped at stand ${ o.course.index }, x ${ at.x.toFixed( 1 ) } y ${ at.y.toFixed( 1 ) } z ${ at.z.toFixed( 1 ) }, step ${ JSON.stringify( run.step ) }` ).toEqual( STANDS.map( ( _, i ) => i ) );
		expect( o.course.finished ).toBe( true );
		// The whole course, as the demo does it: the medal thresholds are set from this total: gold 1.2x, silver 1.6x, bronze 2x.
		const end = o.events.find( ( e ) => e.n === 'courseFinished' );
		expect( end.seconds, 'the demo total (166 s when the thresholds were set)' ).toBeLessThan( MEDAL_SECONDS.gold );
		expect( end.medal ).toBe( 'gold' );

	} );

	it( 'keeps a gate shut until its stand is done, and sends a walker back to the line', () => {

		const o = setup();
		walk( o, 20 ); // walking, not running: too slow
		const e = o.events.find( ( x ) => x.n === 'standFailed' );
		expect( e?.text ).toMatch( /Too slow/ );
		expect( o.course.index ).toBe( 0 );
		expect( o.course.done ).toBe( false );
		expect( o.mover.state.pos.x ).toBeLessThan( COURSE.stands[ 0 ].x0 + COURSE.stands[ 0 ].length );

	} );

	it( 'stops a standing body at each obstacle', () => {

		// From each stand's start, walking straight on never reaches the next stand.
		for ( const s of COURSE.stands.slice( 1 ) ) {

			const o = setup();
			o.mover.teleport( { x: s.x0 + 1.2, y: 0, z: 0 }, - Math.PI / 2 );
			for ( let t = 0; t < 25; t += 1 / 60 ) o.mover.step( 1 / 60, { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false } );
			expect( o.mover.state.pos.x, s.id ).toBeLessThan( s.x0 + s.length );

		}

	} );

	it( 'keeps a body crouched under the low roof when the crouch is let go for a run, and never throws it back', () => {

		const o = setup(), s = COURSE.stands.find( ( x ) => x.id === 'crouch' ), keys = { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: true, prone: false, lean: 0, slide: false, vault: false };
		o.mover.teleport( { x: s.x0 + 3, y: 0, z: 0 }, - Math.PI / 2 );
		while ( o.mover.state.pos.x < s.x0 + 5 ) o.mover.step( 1 / 60, keys ); // under the roof, crouched
		let last = o.mover.state.pos.x, under = true;
		for ( let t = 0; t < 6; t += 1 / 60 ) {

			o.mover.step( 1 / 60, { ...keys, crouch: false, sprint: true } );
			const x = o.mover.state.pos.x;
			expect( x ).toBeGreaterThan( last - 0.02 );
			if ( x < s.x0 + 7.5 ) expect( o.mover.state.posture ).toBe( 'crouch' ); else under = false;
			last = x;

		}

		expect( under ).toBe( false );
		expect( o.mover.state.posture ).toBe( 'stand' );
		expect( last ).toBeGreaterThan( s.x0 + 9 );

	} );

	it( 'slides flat under the open shelf from a run, ends lying down under it, and crawls out', () => {

		const o = setup(), s = COURSE.stands.find( ( x ) => x.id === 'shelf' ), keys = { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: true, crouch: false, prone: false, lean: 0, slide: false, vault: false };
		o.mover.teleport( { x: s.x0 + 0.5, y: 0, z: 0 }, - Math.PI / 2 );
		const st = o.mover.state;
		for ( let n = 0; n < 600 && st.pos.x < s.x0 + 4.4; n ++ ) o.mover.step( 1 / 60, keys ); // a run at the shelf (5.4 to 6.6 m)
		o.mover.step( 1 / 60, { ...keys, slide: true } );
		expect( st.mode ).toBe( 'slide' );
		let flat = false, last = st.pos.x;
		for ( let t = 0; t < 3 && st.mode === 'slide'; t += 1 / 60 ) { o.mover.step( 1 / 60, { ...keys, sprint: false, crouch: true } ); flat ||= st.slide.flat; expect( st.pos.x ).toBeGreaterThan( last - 0.02 ); last = st.pos.x; }
		expect( flat ).toBe( true );
		expect( st.pos.x ).toBeGreaterThan( s.x0 + 5.4 );
		if ( st.pos.x < s.x0 + 6.6 ) expect( st.posture ).toBe( 'prone' );
		// Keys let go but forward: the body stays down under the shelf, comes out and stands.
		for ( let t = 0; t < 8; t += 1 / 60 ) { o.mover.step( 1 / 60, { ...keys, sprint: false } ); expect( st.pos.x ).toBeGreaterThan( last - 0.02 ); last = st.pos.x; }
		expect( st.pos.x ).toBeGreaterThan( s.x0 + 7.5 );
		expect( st.posture ).toBe( 'stand' );

	} );

	it( 'counts a board only for a ball fired from behind the firing line', () => {

		const o = setup(), s = COURSE.stands.find( ( x ) => x.id === 'shoot' );
		expect( COURSE.stands.filter( ( x ) => x.rule?.targets ).every( ( x ) => x.line > 0 ) ).toBe( true );
		o.course.update( o.mover.state, 0 );
		for ( let k = 0; k < s.index; k ++ ) { o.course.skip(); o.mover.teleport( { x: COURSE.stands[ k + 1 ].x0 + 1, y: 0, z: 0 }, 0 ); o.course.update( o.mover.state, k + 1 ); }
		const hints = []; o.bus.on( 'standHint', ( e ) => hints.push( e ) );
		o.mover.teleport( { x: s.x0 + s.line + 3, y: 0, z: 0 }, 0 ); o.course.update( o.mover.state, 50 );
		o.bus.emit( 'shotFired', { shooterId: 'you' } );
		o.bus.emit( 'paintballImpact', { colliderId: s.targets[ 0 ], outcome: 'break' } );
		expect( o.course.isDown( s.targets[ 0 ] ) ).toBe( false );
		expect( hints ).toHaveLength( 1 );
		o.mover.teleport( { x: s.x0 + s.line - 0.5, y: 0, z: 0 }, 0 ); o.course.update( o.mover.state, 51 );
		o.bus.emit( 'shotFired', { shooterId: 'you' } );
		for ( const id of s.targets ) o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break' } );
		expect( o.course.done ).toBe( true );

	} );

	it( 'starts the stand again when a civilian is hit', () => {

		const o = setup(), s = COURSE.stands.find( ( x ) => x.id === 'friendOrFoe' );
		expect( s.targets ).toHaveLength( 4 );
		expect( s.spares ).toHaveLength( 3 );
		o.course.update( o.mover.state, 0 );
		for ( let k = 0; k < s.index; k ++ ) { o.course.skip(); o.mover.teleport( { x: COURSE.stands[ k + 1 ].x0 + 1, y: 0, z: 0 }, 0 ); o.course.update( o.mover.state, k + 1 ); }
		expect( o.course.index ).toBe( s.index );
		o.mover.teleport( { x: s.x0 + 6, y: 0, z: 0 }, 0 );
		o.bus.emit( 'paintballImpact', { colliderId: s.targets[ 0 ], outcome: 'break' } );
		expect( o.course.isDown( s.targets[ 0 ] ) ).toBe( true );
		o.bus.emit( 'paintballImpact', { colliderId: s.spares[ 2 ], outcome: 'break' } );
		expect( o.events.at( - 1 ) ).toMatchObject( { n: 'standFailed' } );
		expect( o.events.at( - 1 ).text ).toMatch( /civilian/ );
		expect( o.course.isDown( s.targets[ 0 ] ) ).toBe( false ); // the boards stand again
		expect( o.mover.state.pos.x ).toBeCloseTo( s.x0 + 1.2, 3 );
		expect( o.course.done ).toBe( false );

	} );

	it( 'starts the guard stand again when the guard sees the body', () => {

		const o = setup(), s = COURSE.stands.find( ( x ) => x.guard ), guard = guardOf( o );
		o.course.update( o.mover.state, 0 );
		for ( let k = 0; k < s.index; k ++ ) { o.course.skip(); o.mover.teleport( { x: COURSE.stands[ k + 1 ].x0 + 1, y: 0, z: 0 }, 0 ); o.course.update( o.mover.state, k + 1 ); }
		expect( o.course.index ).toBe( s.index );
		// Standing in the open, 6 m in front of him while he looks this way.
		o.mover.teleport( { x: s.x0 + 10, y: 0, z: - 2.8 }, - Math.PI / 2 );
		for ( let t = 0; t < 6 && ! o.events.some( ( e ) => e.n === 'standFailed' ); t += 1 / 60 ) { guard.step( 1 / 60, t ); o.course.update( o.mover.state, 20 + t ); }
		expect( o.events.at( - 1 ) ).toMatchObject( { n: 'standFailed' } );
		expect( o.events.at( - 1 ).text ).toMatch( /guard saw you/ );
		expect( o.mover.state.pos.x ).toBeCloseTo( s.x0 + 1.2, 3 );

	} );

	it( 'has a yard whose guard sees a body that walks in by the door, and a window that is vaulted', () => {

		const yard = COURSE.stands.find( ( x ) => x.id === 'yard' ), east = - Math.PI / 2;
		const reach = ( o ) => { o.course.update( o.mover.state, 0 ); for ( let k = 0; k < yard.index; k ++ ) { o.course.skip(); o.mover.teleport( { x: COURSE.stands[ k + 1 ].x0 + 1.2, y: 0, z: 0 }, east ); o.course.update( o.mover.state, k + 1 ); } };
		const keys = { moveX: 0, moveZ: 1, yaw: east, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
		// By the door, standing, while he looks at it.
		const o = setup(), guard = guardOf( o, yard );
		reach( o );
		expect( o.course.index ).toBe( yard.index );
		o.mover.teleport( { x: yard.x0 + 6.5, y: 0, z: 0 }, east );
		for ( let t = 100; t < 104 && ! o.events.some( ( e ) => e.n === 'standFailed' ); t += 1 / 60 ) { guard.step( 1 / 60, t ); o.mover.step( 1 / 60, keys ); o.course.update( o.mover.state, t ); }
		expect( o.events.at( - 1 ) ).toMatchObject( { n: 'standFailed', index: yard.index } );
		expect( o.mover.state.pos.x ).toBeCloseTo( o.course.startOf().x, 1 );
		// The window: a run at it goes over.
		const w = setup();
		w.mover.teleport( { x: yard.x0 + 3.5, y: 0, z: - 2.8 }, east );
		for ( let n = 0; n < 240; n ++ ) w.mover.step( 1 / 60, { ...keys, sprint: true, vault: n % 15 === 14 } );
		expect( w.mover.state.pos.x ).toBeGreaterThan( yard.x0 + 8.6 );
		// The hole is too low to walk or crouch through.
		const h = setup();
		h.mover.teleport( { x: yard.x0 + 6.5, y: 0, z: 2.9 }, east );
		for ( let n = 0; n < 240; n ++ ) h.mover.step( 1 / 60, { ...keys, crouch: true } );
		expect( h.mover.state.pos.x ).toBeLessThan( yard.x0 + 8 );

	} );

	it( 'counts a board only for a ball fired leaning, and opens the gate when reload and wipe are done', () => {

		const o = setup(), go = ( id ) => { const s = COURSE.stands.find( ( x ) => x.id === id ); while ( o.course.index < s.index ) { o.course.skip(); o.mover.teleport( { x: COURSE.stands[ o.course.index + 1 ].x0 + 1, y: 0, z: 0 }, 0 ); o.course.update( o.mover.state, 1 ); } return s; };
		o.course.update( o.mover.state, 0 );
		const lean = go( 'lean' );
		o.bus.emit( 'shotFired', { shooterId: 'you' } );
		o.bus.emit( 'paintballImpact', { colliderId: lean.targets[ 0 ], outcome: 'break' } );
		expect( o.course.isDown( lean.targets[ 0 ] ) ).toBe( false );
		o.course.update( { ...o.mover.state, lean: 1 }, 2 );
		o.bus.emit( 'shotFired', { shooterId: 'you' } );
		for ( const id of lean.targets ) o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break' } );
		expect( o.course.done ).toBe( true );
		go( 'reload' );
		o.course.note( 'wipe' );
		expect( o.course.done ).toBe( false );
		o.bus.emit( 'reloadEnded', { playerId: 'you', done: true } );
		expect( o.course.done ).toBe( true );

	} );

	it( 'skips a stand and starts over', () => {

		const o = setup();
		o.course.update( o.mover.state, 0 );
		o.course.skip();
		expect( o.course.done ).toBe( true );
		expect( o.course.isDown( 'gate0' ) ).toBe( true );
		expect( o.events.at( - 1 ) ).toMatchObject( { n: 'standCleared', skipped: true } );
		o.course.reset();
		expect( o.course.isDown( 'gate0' ) ).toBe( false );
		expect( o.colliders.find( ( c ) => c.id === 'gate0' ).center.y ).toBeCloseTo( 1.05, 6 );

	} );

	it( 'fires the trench gun at a steady rhythm: a standing body in the trench is hit, a crouched one is not', () => {

		const stand = COURSE.stands.find( ( x ) => x.id === 'trench' ), g = stand.rule.shooter, keys = { moveX: 0, moveZ: 0, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
		// Standing at the middle of the trench: the first shot hits.
		const a = setup(); reach( a, 'trench' );
		a.mover.teleport( { x: stand.x0 + 8, y: 0, z: 0 }, - Math.PI / 2 );
		let t = 100;
		for ( ; t < 100 + g.first + 0.5 && ! a.events.some( ( e ) => e.n === 'standFailed' ); t += 1 / 60 ) a.course.update( a.mover.state, t );
		const shot = a.events.find( ( e ) => e.n === 'shooterFired' );
		expect( shot ).toMatchObject( { hit: true, index: stand.index } );
		expect( shot.post.x ).toBeCloseTo( stand.x0 + g.post.u, 6 );
		expect( a.events.at( - 1 ) ).toMatchObject( { n: 'standFailed' } );
		expect( a.events.at( - 1 ).text ).toMatch( /gun hit you/ );
		expect( a.mover.state.pos.x ).toBeCloseTo( stand.x0 + 1.2, 3 );
		// Crouched: five shots go over, nothing starts again.
		const b = setup(); reach( b, 'trench' );
		b.mover.teleport( { x: stand.x0 + 8, y: 0, z: 0 }, - Math.PI / 2 );
		for ( let n = 0; n < 60; n ++ ) b.mover.step( 1 / 60, { ...keys, crouch: true } ); // down before the clock starts
		for ( let u = 0; u < g.first + 5 * g.every + 0.3; u += 1 / 60 ) { b.mover.step( 1 / 60, { ...keys, crouch: true } ); b.course.update( b.mover.state, 200 + u ); }
		const shots = b.events.filter( ( e ) => e.n === 'shooterFired' );
		expect( shots.length ).toBeGreaterThanOrEqual( 5 );
		expect( shots.every( ( e ) => ! e.hit ) ).toBe( true );
		expect( b.events.some( ( e ) => e.n === 'standFailed' ) ).toBe( false );
		// The rhythm is steady.
		expect( shots.length ).toBeLessThanOrEqual( 6 );

	} );

	it( 'counts the lob board only for a ball that came down on it', () => {

		const o = setup(), s = reach( o, 'lob' ), id = s.targets[ 0 ], hints = [];
		o.bus.on( 'standHint', ( e ) => hints.push( e ) );
		expect( s.targets ).toHaveLength( 1 );
		o.mover.teleport( { x: s.x0 + 2, y: 0, z: 0 }, - Math.PI / 2 ); o.course.update( o.mover.state, 50 );
		o.bus.emit( 'shotFired', { shooterId: 'you' } );
		o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break', velocity: { x: 80, y: - 4, z: 0 } } ); // nearly flat
		expect( o.course.isDown( id ) ).toBe( false );
		expect( hints ).toHaveLength( 1 );
		o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break' } ); // no velocity: no lob
		expect( o.course.done ).toBe( false );
		o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break', velocity: { x: 30, y: - 10, z: 0 } } );
		expect( o.course.done ).toBe( true );
		// The wall is too high for a flat shot: its door is off the board's line.
		const wall = o.colliders.filter( ( c ) => c.id.startsWith( 'lob_high' ) );
		expect( Math.max( ...wall.map( ( c ) => c.center.y + c.size[ 1 ] / 2 ) ) ).toBeGreaterThan( 4 );

	} );

	it( 'raises the cutouts by surprise in a fixed order, spares the unarmed and sends back a body that hits one or lets a foe go', () => {

		const s = COURSE.stands.find( ( x ) => x.id === 'pop' ), P = s.pop, T = 100 + s.index; // the stand begins at T
		const mk = () => { const o = setup(); reach( o, 'pop', 100 ); o.mover.teleport( { x: s.x0 + 1.5, y: 0, z: 0 }, - Math.PI / 2 ); return o; };
		// Deterministic: the same seed gives the same order and times, and the course rises them in that order.
		const items = [ ...s.targets.map( ( id ) => ( { id, armed: true, x: 0 } ) ), ...s.spares.map( ( id ) => ( { id, armed: false, x: 0 } ) ) ];
		const W = Object.fromEntries( Object.entries( P.with ).map( ( [ a, b ] ) => [ `pop_${ a }`, `pop_${ b }` ] ) ), PW = { ...P, with: W };
		const sched = createPops( items, PW ).schedule();
		expect( createPops( items, PW ).schedule() ).toEqual( sched );
		expect( createPops( items, { ...PW, seed: P.seed + 1 } ).schedule().map( ( p ) => p.id ) ).not.toEqual( sched.map( ( p ) => p.id ) );
		expect( sched ).toHaveLength( 6 );
		const o = mk();
		for ( let t = T; t < T + sched[ 1 ].rise + 0.5; t += 1 / 60 ) o.course.update( o.mover.state, t );
		expect( o.events.filter( ( e ) => e.n === 'cutoutRose' ).map( ( e ) => e.targetId ).slice( 0, 2 ) ).toEqual( [ sched[ 0 ].id, sched[ 1 ].id ] );
		// Sometimes an armed one comes with an unarmed one beside it: both rise in the same frame, by the timer or when the body comes near.
		expect( Object.keys( P.with ) ).toHaveLength( 2 );
		for ( const [ id, lead ] of Object.entries( W ) ) {

			expect( s.spares ).toContain( id ); expect( s.targets ).toContain( lead );
			expect( sched.find( ( p ) => p.id === id ) ).toMatchObject( { armed: false, with: lead } );
			const pair = [ o, mk() ][ 1 ], seen = [];
			pair.bus.on( 'cutoutRose', ( e ) => seen.push( [ e.targetId, pair.course.isUp( lead ) ] ) );
			for ( let t = T; t < T + 14 && ! seen.some( ( k ) => k[ 0 ] === id ); t += 1 / 60 ) { const before = seen.length; pair.course.update( pair.mover.state, t ); if ( seen.length > before && seen.slice( before ).some( ( k ) => k[ 0 ] === lead ) ) expect( seen.slice( before ).map( ( k ) => k[ 0 ] ) ).toContain( id ); }
			expect( seen.some( ( k ) => k[ 0 ] === id ) ).toBe( true );
			// Side by side: under a metre apart, and not one behind the other.
			const a = o.colliders.find( ( c ) => c.id === id ), b = o.colliders.find( ( c ) => c.id === lead );
			expect( Math.abs( a.center.x - b.center.x ) ).toBeLessThan( 0.1 );
			expect( Math.abs( a.center.z - b.center.z ) ).toBeLessThan( 1 );
			expect( Math.abs( a.center.z - b.center.z ) ).toBeGreaterThan( ( a.size[ 2 ] + b.size[ 2 ] ) / 2 );

		}

		// Everything starts down: no board can be hit before it rises.
		const a = mk(); a.course.update( a.mover.state, T );
		expect( s.targets.every( ( id ) => ! a.course.isUp( id ) ) ).toBe( true );
		a.bus.emit( 'shotFired', { shooterId: 'you' } );
		a.bus.emit( 'paintballImpact', { colliderId: s.targets[ 0 ], outcome: 'break' } );
		expect( a.course.done ).toBe( false );
		// A ball on an unarmed cutout that is up starts the stand again.
		const b = mk(); b.course.update( b.mover.state, T );
		let t = T;
		while ( ! s.spares.some( ( id ) => b.course.isUp( id ) ) && t < 120 ) { t += 1 / 60; b.course.update( b.mover.state, t ); if ( s.targets.some( ( id ) => b.course.isUp( id ) ) ) for ( const id of s.targets ) if ( b.course.isUp( id ) ) b.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break' } ); }
		const spare = s.spares.find( ( id ) => b.course.isUp( id ) );
		expect( spare ).toBeDefined();
		b.bus.emit( 'paintballImpact', { colliderId: spare, outcome: 'break' } );
		expect( b.events.at( - 1 ) ).toMatchObject( { n: 'standFailed' } );
		expect( b.events.at( - 1 ).text ).toMatch( /civilian/ );
		// An armed one left up too long has got away.
		const c = mk();
		for ( let u = T; u < T + 12 + P.stay && ! c.events.some( ( e ) => e.n === 'standFailed' ); u += 1 / 60 ) c.course.update( c.mover.state, u );
		expect( c.events.at( - 1 ) ).toMatchObject( { n: 'standFailed' } );
		expect( c.events.at( - 1 ).text ).toMatch( /got away/ );
		// A cutout a body walks up to rises sooner than its timer.
		const d = mk(); d.mover.teleport( { x: s.x0 + 12, y: 0, z: 0 }, - Math.PI / 2 ); d.course.update( d.mover.state, T ); d.course.update( d.mover.state, T + 0.1 );
		expect( d.events.some( ( e ) => e.n === 'cutoutRose' ) ).toBe( true );

	} );

	it( 'has a stand where a shelf is pushed over: a run at it or a lean topples both runs, a touch does not, and only its own shelves fall', () => {

		const s = COURSE.stands.find( ( x ) => x.id === 'push' ), east = { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, crouch: false, prone: false, lean: 0, slide: false, vault: false };
		const play = ( o, seconds, keys, t0 ) => { for ( let t = 0; t < seconds; t += 1 / 60 ) { o.mover.step( 1 / 60, { ...east, ...keys } ); o.topple.update( 1 / 60, true ); o.course.update( o.mover.state, t0 + t ); } };
		const lying = ( o ) => o.topple.topples.runs.filter( ( r ) => r.state === 'down' ).map( ( r ) => r.id );
		// A walk up to it and a touch of half a second: it stands.
		const a = setup(); reach( a, 'push', 100 );
		a.mover.teleport( { x: s.x0 + 4.6, y: 0, z: 0 }, - Math.PI / 2 );
		play( a, 0.8, { moveZ: 0.45, sprint: false }, 200 );
		expect( lying( a ) ).toEqual( [] );
		expect( a.course.done ).toBe( false );
		// Leaning on: over, and the second with it. The stand is done when both lie.
		play( a, 5, { moveZ: 0.45, sprint: false }, 201 );
		expect( lying( a ) ).toEqual( [ 'push_row0', 'push_row1' ] );
		expect( a.course.done ).toBe( true );
		// A run at it from the start of the stand: over at the touch.
		const b = setup(); reach( b, 'push', 100 );
		b.mover.teleport( { x: s.x0 + 0.8, y: 0, z: 0 }, - Math.PI / 2 );
		const log = []; b.bus.on( 'shelfToppled', ( e ) => log.push( e ) );
		let touched = null, fell = null;
		for ( let t = 0; t < 4 && fell === null; t += 1 / 60 ) { b.mover.step( 1 / 60, { ...east, sprint: true } ); b.topple.update( 1 / 60, true ); b.course.update( b.mover.state, 300 + t ); if ( touched === null && b.mover.state.pos.x > s.x0 + 4.9 ) touched = t; if ( log.length ) fell = t; }
		expect( fell ).not.toBeNull();
		expect( fell - touched ).toBeLessThan( 0.5 ); // not the second and a half of a lean
		expect( log[ 0 ] ).toMatchObject( { runId: 'push_row0', byId: 'you', dir: 1 } );
		// The crawl stand's shelf, before it, cannot be pushed over.
		const c = setup(), sh = COURSE.stands.find( ( x ) => x.id === 'shelf' ); reach( c, 'shelf', 100 );
		c.mover.teleport( { x: sh.x0 + 4.6, y: 0, z: 2 }, - Math.PI / 2 );
		play( c, 4, { moveZ: 0.45, sprint: false }, 400 );
		expect( lying( c ) ).toEqual( [] );

	} );

	it( 'gives the whole course a medal by its total time, and none to a run that skipped a stand', () => {

		expect( MEDAL_SECONDS.gold ).toBeLessThan( MEDAL_SECONDS.silver );
		expect( MEDAL_SECONDS.silver ).toBeLessThan( MEDAL_SECONDS.bronze );
		expect( medalFor( MEDAL_SECONDS.gold ) ).toBe( 'gold' );
		expect( medalFor( MEDAL_SECONDS.gold + 1 ) ).toBe( 'silver' );
		expect( medalFor( MEDAL_SECONDS.silver + 1 ) ).toBe( 'bronze' );
		expect( medalFor( MEDAL_SECONDS.bronze + 1 ) ).toBe( null );
		expect( medalFor( 10, true ) ).toBe( null );
		// Skipping every stand ends the course at once: no medal, whatever the time.
		const o = setup(); o.course.update( o.mover.state, 0 );
		for ( let k = 0; k < COURSE.stands.length; k ++ ) {

			o.course.skip(); o.mover.teleport( { x: COURSE.stands[ k ].x0 + COURSE.stands[ k ].length + 2, y: 0, z: 0 }, - Math.PI / 2 ); o.course.update( o.mover.state, 1 + k );

		}

		const end = o.events.find( ( e ) => e.n === 'courseFinished' );
		expect( end ).toBeDefined();
		expect( end.medal ).toBe( null );

	} );

} );
