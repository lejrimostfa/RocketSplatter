// The ground patches of the elements mode: made by a breaking ball, steam,
// expiry, burn, bounce, reset and the cap.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createGroundEffects } from '../../src/sim/groundEffects.js';
import { ELEMENTS } from '../../src/sim/elements.js';

const TYPES = [ 'groundEffectStarted', 'groundEffectEnded', 'steamRaised', 'groundBurn', 'bouncePad' ];

function setup( params ) {

	const bus = createBus(), log = [];
	for ( const type of TYPES ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
	const g = createGroundEffects( { bus, params } );
	const impact = ( kind, x, z, o = {} ) => bus.emit( 'paintballImpact', {
		kind, playerId: null, outcome: 'break', surface: 'concrete', normal: { x: 0, y: 1, z: 0 },
		point: { x, y: 0, z }, t: 0, ...o,
	} );
	const of = ( type ) => log.filter( ( e ) => e.type === type );
	const body = ( x, z, o = {} ) => ( { id: 'p', pos: { x, y: 0, z }, grounded: true, alive: true, ...o } );
	return { bus, g, impact, of, body, log };

}

describe( 'patch made', () => {

	it( 'on a floor, with the element radius and life', () => {

		const { g, impact, of } = setup();
		impact( 'frost', 2, 3, { t: 5 } );
		const [ p ] = g.patches();
		expect( p ).toMatchObject( { kind: 'frost', x: 2, z: 3, y: 0, r: ELEMENTS.frost.groundRadius, t0: 5, until: 5 + ELEMENTS.frost.groundLife } );
		expect( of( 'groundEffectStarted' )[ 0 ] ).toMatchObject( { id: p.id, kind: 'frost', radius: p.r, until: p.until, t: 5 } );
		expect( g.surfaceAt( 2, 3 ) ).toBe( 'ice' );
		expect( g.kindAt( 2, 3 ) ).toBe( 'frost' );
		expect( g.surfaceAt( 9, 9 ) ).toBe( null );
		expect( g.kindAt( 9, 9 ) ).toBe( null );

	} );

	it( 'not on a wall, a bounce, a player or a plain ball', () => {

		const { g, impact } = setup();
		impact( 'magma', 0, 0, { normal: { x: 1, y: 0, z: 0 } } );
		impact( 'magma', 0, 0, { outcome: 'bounce' } );
		impact( 'magma', 0, 0, { playerId: 'bot1' } );
		impact( 'paint', 0, 0 );
		expect( g.patches() ).toHaveLength( 0 );

	} );

	it( 'frost freezes water, 1.5 times wider, even on a bounce', () => {

		const { g, impact } = setup();
		impact( 'frost', 0, 0, { surface: 'water', outcome: 'bounce' } );
		expect( g.patches()[ 0 ].r ).toBeCloseTo( ELEMENTS.frost.groundRadius * 1.5 );
		impact( 'magma', 20, 0, { surface: 'water', outcome: 'bounce' } );
		expect( g.patches() ).toHaveLength( 1 );

	} );

} );

describe( 'overlap', () => {

	it( 'the last patch wins and covers an older centre inside it', () => {

		const { g, impact, of } = setup();
		impact( 'frost', 0, 0 );
		impact( 'bounce', 0.5, 0, { t: 1 } );
		expect( g.surfaceAt( 0.2, 0 ) ).toBe( 'bouncePad' );
		expect( g.patches() ).toHaveLength( 1 );
		expect( of( 'groundEffectEnded' )[ 0 ] ).toMatchObject( { reason: 'covered' } );

	} );

	it( 'an older patch whose centre is outside stays and shows where the new one is not', () => {

		const { g, impact } = setup();
		impact( 'frost', 0, 0 );
		impact( 'bounce', 1.5, 0, { t: 1 } );
		expect( g.patches() ).toHaveLength( 2 );
		expect( g.surfaceAt( 0.2, 0 ) ).toBe( 'ice' );
		expect( g.surfaceAt( 1.0, 0 ) ).toBe( 'bouncePad' );

	} );

	it( 'keeps at most max patches, the oldest goes', () => {

		const { g, impact, of } = setup( { max: 3 } );
		for ( let i = 0; i < 5; i ++ ) impact( 'bounce', i * 10, 0, { t: i } );
		expect( g.patches().map( ( p ) => p.x ) ).toEqual( [ 20, 30, 40 ] );
		expect( of( 'groundEffectEnded' ).map( ( e ) => e.reason ) ).toEqual( [ 'covered', 'covered' ] );

	} );

} );

describe( 'steam', () => {

	it( 'magma on ice clears the ice and makes no patch', () => {

		const { g, impact, of } = setup();
		impact( 'frost', 0, 0 );
		const id = g.patches()[ 0 ].id;
		impact( 'magma', 0.3, 0, { t: 2 } );
		expect( g.patches() ).toHaveLength( 0 );
		expect( of( 'groundEffectEnded' )[ 0 ] ).toEqual( { type: 'groundEffectEnded', id, reason: 'steam' } );
		expect( of( 'steamRaised' ) ).toEqual( [ { type: 'steamRaised', point: { x: 0.3, y: 0, z: 0 }, radius: ELEMENTS.magma.groundRadius, t: 2 } ] );
		expect( of( 'groundEffectStarted' ) ).toHaveLength( 1 );

	} );

	it( 'frost on magma clears the magma, and a far patch of that kind stays', () => {

		const { g, impact, of } = setup();
		impact( 'magma', 0, 0 );
		impact( 'magma', 3, 0 );
		impact( 'frost', 0.2, 0, { t: 1 } );
		expect( g.patches().map( ( p ) => p.x ) ).toEqual( [ 3 ] );
		expect( of( 'steamRaised' ) ).toHaveLength( 1 );

	} );

	it( 'also clears a neighbour within radius plus half its radius', () => {

		const { g, impact } = setup();
		impact( 'frost', 0, 0 );
		impact( 'frost', 2.3, 0 ); // 1.3 from the impact: inside 0.9 + 0.55
		impact( 'frost', 2.6, 0 ); // 1.6 from the impact: outside
		impact( 'magma', 1.0, 0, { t: 1 } );
		expect( g.patches().map( ( p ) => p.x ) ).toEqual( [ 2.6 ] );

	} );

	it( 'a magma ball beside ice, not on it, is a plain patch', () => {

		const { g, impact, of } = setup();
		impact( 'frost', 0, 0 );
		impact( 'magma', 5, 0 );
		expect( g.patches() ).toHaveLength( 2 );
		expect( of( 'steamRaised' ) ).toHaveLength( 0 );

	} );

} );

describe( 'update', () => {

	it( 'expires patches by time', () => {

		const { g, impact, of } = setup();
		impact( 'magma', 0, 0, { t: 1 } );
		g.update( 0.1, 20.9, [] );
		expect( g.patches() ).toHaveLength( 1 );
		g.update( 0.1, 21, [] );
		expect( g.patches() ).toHaveLength( 0 );
		expect( of( 'groundEffectEnded' )[ 0 ].reason ).toBe( 'time' );

	} );

	it( 'burn ticks add up to the time stood', () => {

		const { g, impact, of, body } = setup();
		impact( 'magma', 0, 0 );
		for ( let i = 1; i <= 20; i ++ ) g.update( 0.05, i * 0.05, [ body( 0, 0 ) ] );
		const burns = of( 'groundBurn' );
		expect( burns ).toHaveLength( 4 );
		expect( burns.every( ( b ) => b.playerId === 'p' ) ).toBe( true );
		expect( burns.reduce( ( s, b ) => s + b.seconds, 0 ) ).toBeCloseTo( 1 );

	} );

	it( 'no burn in the air, dead, off the patch or on another floor', () => {

		const { g, impact, of, body } = setup();
		impact( 'magma', 0, 0 );
		g.update( 1, 1, [ body( 0, 0, { grounded: false } ), body( 0, 0, { alive: false } ), body( 5, 0 ), { ...body( 0, 0 ), pos: { x: 0, y: 3, z: 0 } } ] );
		expect( of( 'groundBurn' ) ).toHaveLength( 0 );

	} );

	it( 'bounce throws a grounded body, at most once per cooldown', () => {

		const { g, impact, of, body } = setup();
		impact( 'bounce', 0, 0 );
		g.update( 0.1, 0.1, [ body( 0.1, 0 ) ] );
		g.update( 0.1, 0.2, [ body( 0.1, 0 ) ] );
		expect( of( 'bouncePad' ) ).toEqual( [ { type: 'bouncePad', playerId: 'p', point: { x: 0.1, y: 0, z: 0 }, speed: 7.5 } ] );
		g.update( 0.2, 0.4, [ body( 0.1, 0 ) ] );
		expect( of( 'bouncePad' ) ).toHaveLength( 1 );
		g.update( 0.1, 0.6, [ body( 0.1, 0 ) ] );
		expect( of( 'bouncePad' ) ).toHaveLength( 2 );

	} );

	it( 'a body on another floor is not on the patch', () => {

		const { g, impact, of } = setup();
		impact( 'bounce', 0, 0 );
		g.update( 0.1, 0.1, [ { id: 'p', pos: { x: 0, y: 4, z: 0 }, grounded: true, alive: true } ] );
		expect( of( 'bouncePad' ) ).toHaveLength( 0 );

	} );

} );

describe( 'reset and dispose', () => {

	it( 'reset removes all, and roundReset does the same', () => {

		const { g, bus, impact, of } = setup();
		impact( 'frost', 0, 0 );
		impact( 'bounce', 9, 0 );
		bus.emit( 'roundReset', {} );
		expect( g.patches() ).toHaveLength( 0 );
		expect( of( 'groundEffectEnded' ).map( ( e ) => e.reason ) ).toEqual( [ 'reset', 'reset' ] );
		impact( 'frost', 0, 0 );
		g.reset();
		expect( of( 'groundEffectEnded' ) ).toHaveLength( 3 );

	} );

	it( 'dispose stops listening', () => {

		const { g, impact } = setup();
		g.dispose();
		impact( 'frost', 0, 0 );
		expect( g.patches() ).toHaveLength( 0 );

	} );

} );
