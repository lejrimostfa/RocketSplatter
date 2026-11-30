import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { buildColliders, groundAt } from '../../src/game/field.js';
import { planHistory, createFieldHistory, HISTORY } from '../../src/game/fieldHistory.js';
import { createBus } from '../../src/core/bus.js';

const colliders = buildColliders( 'match' );
const world = createWorld( { groundAt, colliders } );
const colors = [ 0xff0000, 0x00ff00 ];

describe( 'old paint on a used field', () => {

	it( 'lands on the cover and the ground round it, never on the nets, the same every time', () => {

		const a = planHistory( { world, colliders, colors } ), b = planHistory( { world, colliders, colors } );
		expect( a ).toEqual( b );
		expect( a.length ).toBeGreaterThan( HISTORY.shots * 0.4 );
		const kinds = new Map( colliders.map( ( c ) => [ c.id, c.kind ] ) );
		const onCover = a.filter( ( e ) => [ 'bunker', 'wall', 'panel' ].includes( kinds.get( e.colliderId ) ) ).length;
		const onGround = a.filter( ( e ) => e.colliderId === 'ground' ).length;
		expect( onCover ).toBeGreaterThan( a.length * 0.5 );
		expect( onGround ).toBeGreaterThan( 10 );
		for ( const e of a ) expect( kinds.get( e.colliderId ) ).not.toBe( 'net' );
		for ( const e of a ) expect( e.outcome ).toBe( 'break' );

	} );

	it( 'breaks on the face turned to the shooter', () => {

		for ( const e of planHistory( { world, colliders, colors } ) ) {

			const n = e.normal, v = e.velocity;
			expect( n.x * v.x + n.y * v.y + n.z * v.z ).toBeLessThan( 0 );

		}

	} );

	it( 'stamps a few a frame, dry, and starts again after a round reset', () => {

		const bus = createBus(), got = [];
		const marks = { stampImpact: ( e, age ) => got.push( age ) };
		const h = createFieldHistory( { bus, marks, world, colliders, colors, perFrame: 5 } );
		h.update();
		expect( got ).toHaveLength( 5 );
		expect( got.every( ( age ) => age === HISTORY.age ) ).toBe( true );
		while ( ! h.done ) h.update();
		expect( got ).toHaveLength( h.plan.length );
		bus.emit( 'roundReset', {} );
		expect( h.done ).toBe( false );

	} );

} );
