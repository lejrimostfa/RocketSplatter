// The ball stack of a player: order, merge, cap, empty and reset.
import { describe, it, expect } from 'vitest';
import { createBallStack, STACK_DEFAULTS } from '../../src/sim/ballStack.js';

describe( 'start', () => {

	it( 'holds one start reservoir', () => {

		const s = createBallStack();
		expect( s.list() ).toEqual( [ { kind: 'paint', balls: 30 } ] );
		expect( s.next() ).toBe( 'paint' );
		expect( s.total() ).toBe( 30 );

	} );

	it( 'is empty when start is null', () => {

		const s = createBallStack( { start: null } );
		expect( s.list() ).toEqual( [] );
		expect( s.next() ).toBe( null );
		expect( s.take() ).toBe( null );
		expect( s.total() ).toBe( 0 );

	} );

	it( 'does not change the defaults', () => {

		const s = createBallStack();
		s.take();
		expect( STACK_DEFAULTS.start.balls ).toBe( 30 );

	} );

} );

describe( 'stacking', () => {

	it( 'fires the last reservoir taken first, then the one under it', () => {

		const s = createBallStack();
		s.push( { kind: 'frost', balls: 2 } );
		expect( s.next() ).toBe( 'frost' );
		expect( s.take() ).toBe( 'frost' );
		expect( s.take() ).toBe( 'frost' );
		expect( s.next() ).toBe( 'paint' );
		expect( s.take() ).toBe( 'paint' );
		expect( s.total() ).toBe( 29 );

	} );

	it( 'lists the top first, as a copy', () => {

		const s = createBallStack();
		s.push( { kind: 'magma', balls: 5 } );
		s.push( { kind: 'frost', balls: 3 } );
		const l = s.list();
		expect( l.map( ( r ) => r.kind ) ).toEqual( [ 'frost', 'magma', 'paint' ] );
		l[ 0 ].balls = 99;
		l.pop();
		expect( s.list()[ 0 ].balls ).toBe( 3 );
		expect( s.list() ).toHaveLength( 3 );

	} );

	it( 'adds the balls of a same kind to the top reservoir', () => {

		const s = createBallStack();
		s.push( { kind: 'paint', balls: 10 } );
		expect( s.list() ).toEqual( [ { kind: 'paint', balls: 40 } ] );

	} );

	it( 'does not merge with a reservoir that is not on top', () => {

		const s = createBallStack();
		s.push( { kind: 'frost', balls: 2 } );
		s.push( { kind: 'paint', balls: 10 } );
		expect( s.list().map( ( r ) => r.kind ) ).toEqual( [ 'paint', 'frost', 'paint' ] );

	} );

	it( 'drops the bottom reservoir above max', () => {

		const s = createBallStack( { max: 3 } );
		s.push( { kind: 'frost', balls: 1 } );
		s.push( { kind: 'magma', balls: 1 } );
		expect( s.list().map( ( r ) => r.kind ) ).toEqual( [ 'magma', 'frost', 'paint' ] );
		s.push( { kind: 'bounce', balls: 1 } );
		expect( s.list().map( ( r ) => r.kind ) ).toEqual( [ 'bounce', 'magma', 'frost' ] );

	} );

	it( 'keeps six reservoirs by default', () => {

		const s = createBallStack();
		for ( const k of [ 'frost', 'magma', 'bounce', 'gravity', 'frost', 'magma' ] ) s.push( { kind: k, balls: 1 } );
		expect( s.list() ).toHaveLength( 6 );
		expect( s.list()[ 5 ].kind ).toBe( 'frost' );

	} );

} );

describe( 'take', () => {

	it( 'removes one ball and removes an emptied reservoir', () => {

		const s = createBallStack( { start: { kind: 'paint', balls: 2 } } );
		expect( s.take() ).toBe( 'paint' );
		expect( s.list() ).toEqual( [ { kind: 'paint', balls: 1 } ] );
		expect( s.take() ).toBe( 'paint' );
		expect( s.list() ).toEqual( [] );
		expect( s.next() ).toBe( null );
		expect( s.take() ).toBe( null );

	} );

} );

describe( 'reset', () => {

	it( 'goes back to one start reservoir', () => {

		const s = createBallStack();
		s.push( { kind: 'frost', balls: 5 } );
		for ( let i = 0; i < 20; i ++ ) s.take();
		s.reset();
		expect( s.list() ).toEqual( [ { kind: 'paint', balls: 30 } ] );

	} );

	it( 'gives an empty stack when start is null', () => {

		const s = createBallStack( { start: null } );
		s.push( { kind: 'frost', balls: 5 } );
		s.reset();
		expect( s.list() ).toEqual( [] );

	} );

} );
