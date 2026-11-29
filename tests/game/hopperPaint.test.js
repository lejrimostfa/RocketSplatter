import { describe, it, expect } from 'vitest';
import { createHopperPaint } from '../../src/game/hopperPaint.js';
import { createHopperSim } from '../../src/game/hopperSim.js';
import { SHELL } from '../../src/game/hopperModel.js';
import { PAINTS } from '../../src/game/teams.js';

describe( 'colour of the balls carried', () => {

	it( 'starts with a mixed hopper', () => {

		const paint = createHopperPaint( { seed: 3 } );
		paint.reset( 200 );
		const seen = new Set();
		for ( let id = 0; id < 200; id ++ ) seen.add( paint.colorOf( id ) );
		expect( seen.size ).toBe( PAINTS.length );
		expect( paint.size ).toBe( 200 );

	} );

	it( 'fires the colour of the ball that left', () => {

		const paint = createHopperPaint( { seed: 3 } );
		paint.reset( 10 );
		const want = paint.colorOf( 4 );
		expect( paint.taken( 4 ) ).toBe( want );
		expect( paint.last ).toBe( want );
		expect( paint.size ).toBe( 9 );

	} );

	it( 'gives a pod one colour, and the next pod another', () => {

		const paint = createHopperPaint( { seed: 5 } );
		paint.reset( 0 );
		let before = null;
		for ( let k = 0; k < 12; k ++ ) {

			const c = paint.startPod();
			expect( PAINTS ).toContain( c );
			expect( c ).not.toBe( before );
			for ( let id = 1000 + k * 10; id < 1005 + k * 10; id ++ ) { paint.poured( id ); expect( paint.colorOf( id ) ).toBe( c ); }
			before = c;

		}

	} );

	const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
	// A hopper holding `start` balls gets a pod of 140, then is fired empty.
	function fireAll( start ) {

		const sim = createHopperSim( { half: SHELL.half, radius: SHELL.radius, capacity: 200, count: start, neck: SHELL.neck, inlet: SHELL.inlet, seed: 3 } );
		const paint = createHopperPaint( { seed: 3 } );
		paint.reset( sim.count );
		const old = new Map( Array.from( sim.ids.subarray( 0, start ), ( id ) => [ id, paint.colorOf( id ) ] ) );
		const pod = paint.startPod();
		for ( let k = 0; k < 140; k ++ ) { expect( sim.pour() ).toBe( true ); paint.poured( sim.lastPoured ); }
		const fired = [];
		for ( let k = 0; k < start + 140; k ++ ) {

			for ( let q = 0; q < 6; q ++ ) sim.step( 1 / 60, pose );
			expect( sim.take() ).toBe( true );
			const id = sim.lastTaken, c = paint.taken( id );
			// Each shot is the colour of the very ball that left.
			expect( c ).toBe( old.has( id ) ? old.get( id ) : pod );
			fired.push( { c, old: old.has( id ) } );

		}

		expect( sim.count ).toBe( 0 );
		expect( paint.size ).toBe( 0 );
		return { fired, pod };

	}

	it( 'fires only the pod\'s colour from an empty hopper reloaded', () => {

		const { fired, pod } = fireAll( 0 );
		expect( fired.length ).toBe( 140 );
		for ( const f of fired ) expect( f.c ).toBe( pod );

	} );

	it( 'fires the old colours while old balls are left, then only the pod\'s', () => {

		const { fired, pod } = fireAll( 30 );
		expect( fired.filter( ( f ) => f.old ).length ).toBe( 30 );
		expect( fired.filter( ( f ) => ! f.old ).length ).toBe( 140 );
		const lastOld = fired.reduce( ( at, f, i ) => ( f.old ? i : at ), - 1 );
		for ( let i = lastOld + 1; i < fired.length; i ++ ) expect( fired[ i ].c ).toBe( pod );

	} );

} );
