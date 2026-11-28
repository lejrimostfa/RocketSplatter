import { describe, it, expect } from 'vitest';
import { createHopperSim, HOPPER_SIM_DEFAULTS } from '../../src/game/hopperSim.js';

// The game's hopper: the box the ball centres stay in, the neck, the inlet.
const half = { x: 0.0434, y: 0.0484, z: 0.0834 }, R = 0.00865, D = 2 * R;
const neck = { x: 0, y: - half.y, z: 0 }, inlet = { x: 0, y: 0.55 * half.y, z: 0.5 * half.z };
const make = ( o = {} ) => createHopperSim( { half, radius: R, capacity: 200, neck, inlet, ...o } );
const level = () => ( { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } );

// Steps the sim for `seconds` at 60 Hz. move( pose, t ) may change the pose. each( sim ) runs after each step.
function run( sim, seconds, pose = level(), move = null, each = null ) {

	for ( let i = 0, k = Math.round( seconds * 60 ); i < k; i ++ ) {

		move?.( pose, i / 60 );
		sim.step( 1 / 60, pose );
		each?.( sim );

	}

	return pose;

}

// How far the worst centre is outside the ellipsoid, metres (0 when all are in).
function outside( sim ) {

	const p = sim.positions;
	let m = 0;
	for ( let i = 0; i < sim.count; i ++ ) {

		const x = p[ i * 3 ], y = p[ i * 3 + 1 ], z = p[ i * 3 + 2 ];
		const s = Math.sqrt( ( x / half.x ) ** 2 + ( y / half.y ) ** 2 + ( z / half.z ) ** 2 );
		m = Math.max( m, ( s - 1 ) * Math.hypot( x, y, z ) / s );

	}

	return m;

}

// The worst overlap of two balls, as a fraction of the diameter.
function overlap( sim ) {

	const p = sim.positions;
	let m = 0;
	for ( let i = 0; i < sim.count; i ++ ) for ( let j = i + 1; j < sim.count; j ++ ) {

		m = Math.max( m, D - Math.hypot( p[ i * 3 ] - p[ j * 3 ], p[ i * 3 + 1 ] - p[ j * 3 + 1 ], p[ i * 3 + 2 ] - p[ j * 3 + 2 ] ) );

	}

	return m / D;

}

function com( sim ) {

	const c = { x: 0, y: 0, z: 0 }, p = sim.positions, n = sim.count;
	for ( let i = 0; i < n; i ++ ) { c.x += p[ i * 3 ] / n; c.y += p[ i * 3 + 1 ] / n; c.z += p[ i * 3 + 2 ] / n; }
	return c;

}

const topY = ( sim ) => Math.max( ...Array.from( { length: sim.count }, ( _, i ) => sim.positions[ i * 3 + 1 ] ) );
const indexOf = ( sim, id ) => Array.from( sim.ids.subarray( 0, sim.count ) ).indexOf( id );
const ballAt = ( sim, i ) => [ sim.positions[ i * 3 ], sim.positions[ i * 3 + 1 ], sim.positions[ i * 3 + 2 ] ];

// Largest move of a ball in one step.
function maxMove( sim, before ) {

	let m = 0;
	for ( let i = 0; i < sim.count * 3; i += 3 ) m = Math.max( m, Math.hypot( sim.positions[ i ] - before[ i ], sim.positions[ i + 1 ] - before[ i + 1 ], sim.positions[ i + 2 ] - before[ i + 2 ] ) );
	return m;

}

// Rest as specified: no ball moves more than 0.05 mm per step, agitation under 0.01 m/s.
function expectStill( sim, pose = level() ) {

	for ( let k = 0; k < 20; k ++ ) {

		const before = Float32Array.from( sim.positions );
		sim.step( 1 / 60, pose );
		expect( maxMove( sim, before ) ).toBeLessThan( 0.05e-3 );
		expect( sim.stats.agitation ).toBeLessThan( 0.01 );

	}

}

describe( 'hopperSim', () => {

	it( 'starts with a settled full heap, inside the shell, without overlap', () => {

		const sim = make();
		expect( sim.capacity ).toBe( 200 );
		expect( sim.count ).toBe( 200 );
		expect( sim.positions.length ).toBe( 600 );
		expect( sim.occlusion.length ).toBe( 800 );
		expect( outside( sim ) ).toBeLessThan( 0.2e-3 );
		expect( overlap( sim ) ).toBeLessThan( 0.05 );
		expect( HOPPER_SIM_DEFAULTS.gravity ).toBe( 9.81 );
		expectStill( sim );

	} );

	it( 'takes the ball nearest the neck, and the heap above comes down', () => {

		const sim = make(), p = sim.positions;
		let near = 0;
		for ( let i = 1; i < 200; i ++ ) if ( Math.hypot( ...ballAt( sim, i ).map( ( v, k ) => v - [ neck.x, neck.y, neck.z ][ k ] ) ) < Math.hypot( ...ballAt( sim, near ).map( ( v, k ) => v - [ neck.x, neck.y, neck.z ][ k ] ) ) ) near = i;
		const gone = sim.ids[ near ], top = topY( sim );
		expect( sim.take() ).toBe( true );
		expect( sim.count ).toBe( 199 );
		expect( indexOf( sim, gone ) ).toBe( - 1 );
		// Twenty shots, a few frames apart: the heap goes down.
		for ( let k = 0; k < 19; k ++ ) { sim.take(); run( sim, 0.1 ); }
		run( sim, 0.5 );
		expect( topY( sim ) ).toBeLessThan( top - 0.002 );
		run( sim, 1.5 );
		expect( outside( sim ) ).toBeLessThan( 0.2e-3 );
		expect( overlap( sim ) ).toBeLessThan( 0.05 );
		expectStill( sim );
		expect( p ).toBe( sim.positions );

	} );

	it( 'empties to zero, then take() says no', () => {

		const sim = make();
		for ( let k = 0; k < 200; k ++ ) {

			expect( sim.take() ).toBe( true );
			if ( k % 4 === 0 ) run( sim, 1 / 60 );

		}

		expect( sim.count ).toBe( 0 );
		expect( sim.take() ).toBe( false );
		run( sim, 0.2 );
		expect( sim.stats.agitation ).toBe( 0 );

	} );

	it( 'pours up to the capacity, then pour() says no', () => {

		const sim = make( { count: 150 } );
		let poured = 0;
		while ( sim.pour() ) { poured ++; run( sim, 3 / 60, level(), null, ( s ) => expect( outside( s ) ).toBeLessThan( 0.2e-3 ) ); }
		expect( poured ).toBe( 50 );
		expect( sim.count ).toBe( 200 );
		expect( sim.pour() ).toBe( false );
		run( sim, 2 );
		expect( outside( sim ) ).toBeLessThan( 0.2e-3 );
		expect( overlap( sim ) ).toBeLessThan( 0.05 );

	} );

	it( 'poured balls fall onto the heap and rest there', () => {

		const sim = make( { count: 60 } ), top = topY( sim );
		for ( let k = 0; k < 30; k ++ ) { expect( sim.pour() ).toBe( true ); run( sim, 4 / 60 ); }
		run( sim, 2 );
		for ( let i = 0; i < sim.count; i ++ ) if ( sim.ids[ i ] >= 200 ) {

			// Not above the pile under the inlet, and resting on balls or on the wall.
			const [ x, y, z ] = ballAt( sim, i );
			expect( y ).toBeLessThan( inlet.y + D );
			let touch = Math.sqrt( ( x / half.x ) ** 2 + ( y / half.y ) ** 2 + ( z / half.z ) ** 2 ) > 0.999 ? 1 : 0;
			for ( let j = 0; j < sim.count; j ++ ) if ( j !== i && Math.hypot( ...ballAt( sim, j ).map( ( v, k ) => v - [ x, y, z ][ k ] ) ) < D * 1.03 ) touch ++;
			expect( touch ).toBeGreaterThan( 0 );

		}

		expect( topY( sim ) ).toBeGreaterThan( top );
		expect( overlap( sim ) ).toBeLessThan( 0.05 );
		expectStill( sim );

	} );

	it( 'keeps each ball on its id across takes and pours', () => {

		const sim = make( { count: 120 } );
		expect( Array.from( sim.ids.subarray( 0, 120 ) ) ).toEqual( Array.from( { length: 120 }, ( _, i ) => i ) );
		for ( let k = 0; k < 12; k ++ ) {

			// Follow the last slot's ball: a take of another ball may move it to a new index.
			const id = sim.ids[ sim.count - 1 ], at = ballAt( sim, sim.count - 1 );
			sim.take();
			const i = indexOf( sim, id );
			if ( i >= 0 ) expect( ballAt( sim, i ) ).toEqual( at );
			if ( k % 3 === 0 ) sim.pour();
			run( sim, 5 / 60 );
			const live = Array.from( sim.ids.subarray( 0, sim.count ) );
			expect( new Set( live ).size ).toBe( sim.count );

		}

		expect( sim.ids.length ).toBe( 200 );
		expect( Math.max( ...sim.ids.subarray( 0, sim.count ) ) ).toBeGreaterThanOrEqual( 200 );

	} );

	it( 'does not stir at a constant shell velocity', () => {

		const sim = make(), before = Float32Array.from( sim.positions );
		let agit = 0;
		run( sim, 1, level(), ( p, t ) => { p.position.x = 5 * t; p.position.z = - 2 * t; }, ( s ) => { agit = Math.max( agit, s.stats.agitation ); } );
		expect( agit ).toBeLessThan( 0.01 );
		expect( maxMove( sim, before ) ).toBeLessThan( 0.05e-3 );

	} );

	it( 'throws the heap forward on a sudden stop, then it settles back', () => {

		const sim = make( { count: 100 } ), c0 = com( sim );
		let z = 0, minZ = Infinity, knock = 0;
		const pose = run( sim, 0.5, level(), ( p ) => { z -= 5 / 60; p.position.z = z; } );
		run( sim, 0.5, pose, null, ( s ) => { minZ = Math.min( minZ, com( s ).z ); knock = Math.max( knock, s.stats.knock ); } );
		expect( minZ ).toBeLessThan( c0.z - 0.003 );
		expect( knock ).toBeGreaterThan( 0 );
		run( sim, 2, pose );
		expect( com( sim ).z ).toBeGreaterThan( minZ );
		expect( outside( sim ) ).toBeLessThan( 0.2e-3 );
		expect( overlap( sim ) ).toBeLessThan( 0.05 );
		expectStill( sim, pose );

	} );

	it( 'rolls to the new low side when the marker rolls 90 degrees', () => {

		const sim = make( { count: 100 } ), c0 = com( sim );
		// Roll about the barrel (Z) by +90 degrees over 0.3 s: shell +X turns to world up, so -X is low.
		const pose = run( sim, 0.3, level(), ( p, t ) => { const a = Math.min( 1, ( t + 1 / 60 ) / 0.3 ) * Math.PI / 4; p.quaternion.z = Math.sin( a ); p.quaternion.w = Math.cos( a ); } );
		run( sim, 2, pose );
		const c = com( sim );
		expect( c.x ).toBeLessThan( c0.x - 0.008 );
		expect( c.y ).toBeGreaterThan( c0.y + 0.004 );
		expect( outside( sim ) ).toBeLessThan( 0.2e-3 );
		expectStill( sim, pose );

	} );

	it( 'gives no impulse on a teleport or a 10 m jump', () => {

		const sim = make(), before = Float32Array.from( sim.positions ), pose = level();
		run( sim, 0.2, pose );
		sim.teleport();
		pose.position.x = 40;
		run( sim, 0.2, pose );
		pose.position.z = 10;
		run( sim, 0.2, pose );
		expect( sim.stats.agitation ).toBe( 0 );
		expect( maxMove( sim, before ) ).toBe( 0 );

	} );

	it( 'stirs the heap on a fast yaw about an axis 0.4 m away, and keeps it in', () => {

		const sim = make( { count: 150 } );
		let agit = 0, worst = 0;
		const turn = ( p, t ) => {

			const a = 10 * Math.min( t, 0.2 );
			p.position.x = 0.4 * Math.cos( a ); p.position.z = - 0.4 * Math.sin( a );
			p.quaternion.y = Math.sin( a / 2 ); p.quaternion.w = Math.cos( a / 2 );

		};

		const pose = run( sim, 0.6, level(), turn, ( s ) => { agit = Math.max( agit, s.stats.agitation ); worst = Math.max( worst, outside( s ) ); } );
		expect( agit ).toBeGreaterThan( 0.05 );
		expect( worst ).toBeLessThan( 0.2e-3 );
		expect( sim.positions.every( Number.isFinite ) ).toBe( true );
		run( sim, 2, pose );
		expect( overlap( sim ) ).toBeLessThan( 0.05 );

	} );

	it( 'is deterministic', () => {

		const play = () => {

			const sim = make( { seed: 3 } );
			for ( let k = 0; k < 30; k ++ ) sim.take();
			run( sim, 0.5, level(), ( p, t ) => { p.position.x = 0.05 * Math.sin( t * 20 ); } );
			for ( let k = 0; k < 10; k ++ ) { sim.pour(); run( sim, 2 / 60 ); }
			return Array.from( sim.positions );

		};

		expect( play() ).toEqual( play() );

	} );

	it( 'resets to exactly n settled balls', () => {

		const sim = make();
		for ( let k = 0; k < 40; k ++ ) sim.take();
		run( sim, 0.3, level(), ( p, t ) => { p.position.y = 0.03 * Math.sin( t * 30 ); } );
		for ( const n of [ 0, 1, 37, 150, 200 ] ) {

			sim.reset( n );
			expect( sim.count ).toBe( n );
			expect( Array.from( sim.ids.subarray( 0, n ) ) ).toEqual( Array.from( { length: n }, ( _, i ) => i ) );
			expect( outside( sim ) ).toBeLessThan( 0.2e-3 );
			expect( overlap( sim ) ).toBeLessThan( 0.05 );
			expectStill( sim );

		}

		const a = make( { count: 80 } );
		sim.reset( 80 );
		expect( Array.from( sim.positions.subarray( 0, 240 ) ) ).toEqual( Array.from( a.positions.subarray( 0, 240 ) ) );

	} );

	it( 'shades each ball: unit vectors toward the open, a buried bottom, an open top', () => {

		const sim = make( { count: 150 } ), o = sim.occlusion;
		let top = 0, bottom = 0;
		for ( let i = 0; i < sim.count; i ++ ) {

			expect( Math.hypot( o[ i * 4 ], o[ i * 4 + 1 ], o[ i * 4 + 2 ] ) ).toBeCloseTo( 1, 5 );
			expect( o[ i * 4 + 3 ] ).toBeGreaterThanOrEqual( 0 );
			expect( o[ i * 4 + 3 ] ).toBeLessThanOrEqual( 1 );
			if ( sim.positions[ i * 3 + 1 ] > sim.positions[ top * 3 + 1 ] ) top = i;
			if ( sim.positions[ i * 3 + 1 ] < sim.positions[ bottom * 3 + 1 ] ) bottom = i;

		}

		expect( o[ top * 4 + 3 ] ).toBeLessThan( o[ bottom * 4 + 3 ] );
		expect( o[ top * 4 + 1 ] ).toBeGreaterThan( 0.3 ); // the top faces up
		const occ = o;
		run( sim, 0.1 );
		expect( sim.occlusion ).toBe( occ );

	} );

	it( 'steps 200 balls well inside the frame budget, resting or shaken', () => {

		const sim = make(), pose = level();
		const time = ( k, move ) => {

			const t0 = performance.now();
			for ( let i = 0; i < k; i ++ ) { move?.( pose, i / 60 ); sim.step( 1 / 60, pose ); }
			return ( performance.now() - t0 ) / k;

		};

		time( 60 );
		expect( time( 300 ) ).toBeLessThan( 1 );
		// A walk with a bob, a stop, a turn: awake all the time.
		let z = 0;
		const walk = ( p, t ) => { z -= 4 / 60; p.position.z = z; p.position.y = 0.012 * Math.sin( t * 12.6 ); p.quaternion.y = Math.sin( t / 2 ); p.quaternion.w = Math.cos( t / 2 ); };
		time( 60, walk );
		expect( time( 300, walk ) ).toBeLessThan( 1 );
		const t0 = performance.now();
		sim.reset( 120 );
		expect( performance.now() - t0 ).toBeLessThan( 15 );

	} );

} );
