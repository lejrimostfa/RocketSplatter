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
import { createWarden } from '../../src/ai/warden.js';
import { STAFF_DEFAULTS } from '../../src/levels/staff.js';
import { mulberry32 } from '../../src/sim/rng.js';

vi.setConfig( { testTimeout: 60000 } );
useSite( 'training' );

function setup() {

	const bus = createBus(), colliders = buildColliders( 'training' ), world = createWorld( { groundAt, colliders } );
	const mover = createMover( { id: 'you', bus, world } ), events = [];
	for ( const n of [ 'standChanged', 'standCleared', 'standFailed', 'courseFinished' ] ) bus.on( n, ( e ) => events.push( { n, ...e } ) );
	const course = createCourse( { bus, stands: COURSE.stands, colliders, playerId: 'you', send: ( p ) => mover.teleport( p, mover.state.yaw ) } );
	mover.teleport( course.startOf( 0 ), - Math.PI / 2 );
	return { bus, colliders, world, mover, course, events };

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
			if ( here && run.step.aim ) { o.bus.emit( 'shotFired', { shooterId: 'you' } ); for ( const id of shoot.targets ) o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break' } ); }
			if ( here && run.step.notes ) { o.course.note( 'wipe' ); o.bus.emit( 'reloadEnded', { playerId: 'you', done: true } ); }
			const guard = guards.get( o.course.index ) ?? null; // only the current stand's guard is awake here
			guard?.step( 1 / 60, t );
			const input = here && ( run.step.aim || run.step.notes ) ? { moveX: 0, moveZ: 0, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: false, lean: run.step.lean ?? 0, slide: false, vault: false } : run.input( o.mover.state, guard?.state ?? null );
			if ( ! input ) break;
			o.mover.step( 1 / 60, input );
			o.course.update( o.mover.state, t );

		}

		const fails = o.events.filter( ( e ) => e.n === 'standFailed' ), at = o.mover.state.pos;
		expect( fails, JSON.stringify( fails ) ).toHaveLength( 0 );
		expect( o.events.filter( ( e ) => e.n === 'standCleared' ).map( ( e ) => e.index ), `stopped at stand ${ o.course.index }, x ${ at.x.toFixed( 1 ) } y ${ at.y.toFixed( 1 ) } z ${ at.z.toFixed( 1 ) }, step ${ JSON.stringify( run.step ) }` ).toEqual( STANDS.map( ( _, i ) => i ) );
		expect( o.course.finished ).toBe( true );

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

} );
