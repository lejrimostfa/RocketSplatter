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

vi.setConfig( { testTimeout: 60000 } );
useSite( 'training' );

function setup() {

	const bus = createBus(), colliders = buildColliders( 'training' ), world = createWorld( { groundAt, colliders } );
	const mover = createMover( { id: 'you', bus, world } ), events = [];
	for ( const n of [ 'standChanged', 'standCleared', 'standFailed', 'courseFinished' ] ) bus.on( n, ( e ) => events.push( { n, ...e } ) );
	const course = createCourse( { bus, stands: COURSE.stands, colliders, playerId: 'you', send: ( p ) => mover.teleport( p, mover.state.yaw ) } );
	mover.teleport( course.startOf( 0 ), - Math.PI / 2 );
	return { bus, colliders, mover, course, events };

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

		const o = setup(), run = createDemoRun( COURSE.stands );
		let t = 0;
		for ( ; t < 240 && ! o.course.finished; t += 1 / 60 ) {

			// The shots are not played here: a ball is said to break on each board.
			const shoot = COURSE.stands[ o.course.index ];
			if ( run.step?.aim && run.step.stand === shoot.index && ! o.course.done ) for ( const id of shoot.targets ) o.bus.emit( 'paintballImpact', { colliderId: id, outcome: 'break' } );
			const input = run.input( o.mover.state );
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
