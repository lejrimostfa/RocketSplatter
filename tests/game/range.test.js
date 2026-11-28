import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { buildColliders, groundAt, SPAWNS, SLIT, TARGET } from '../../src/game/field.js';
import { createRange, BULL } from '../../src/game/range.js';

const colliders = buildColliders( 'range' );
const world = createWorld( { groundAt, colliders } );
const target = ( id ) => colliders.find( ( c ) => c.id === id );
const eyeAt = ( x, z, h = 1.68 ) => ( { x, y: groundAt( x, z ).y + h, z } );
const sees = ( eye, id ) => { const c = target( id ), h = world.segmentCast( eye, c.center ); return !! h && h.colliderId === id; };

describe( 'range layout', () => {

	const spawn = SPAWNS.home[ 0 ], eye = eyeAt( spawn.x, spawn.z );

	it( 'keeps the match layout untouched', () => {

		expect( buildColliders().some( ( c ) => c.kind === 'target' ) ).toBe( false );
		expect( buildColliders().length ).toBe( buildColliders( 'match' ).length );

	} );

	it( 'puts each distance board in clear view of the spawn, at the distance it is named for', () => {

		for ( const [ id, metres ] of [ [ 'target8', 8 ], [ 'target12', 12 ], [ 'target16', 16 ], [ 'target20', 20 ], [ 'target25', 25 ] ] ) {

			const c = target( id );
			expect( sees( eye, id ), id ).toBe( true );
			expect( Math.abs( Math.hypot( c.center.x - spawn.x, c.center.z - spawn.z ) - metres ), id ).toBeLessThan( 0.3 );
			// The whole board is in view, not only its centre.
			for ( const sx of [ - 1, 1 ] ) { const p = { x: c.center.x + sx * 0.28, y: c.center.y, z: c.center.z }; expect( world.segmentCast( eye, p )?.colliderId, id ).toBe( id ); }

		}

	} );

	it( 'centres every board 1.3 m above its ground', () => {

		for ( const c of colliders.filter( ( k ) => k.kind === 'target' ) ) expect( c.center.y - groundAt( c.center.x, c.center.z ).y ).toBeCloseTo( TARGET.lift + TARGET.h / 2, 6 );

	} );

	it( 'shows the slit board through the slit and hides it a step to the side', () => {

		expect( sees( eyeAt( SLIT.x, SLIT.z + 1.0, 1.05 ), 'targetSlit' ) ).toBe( true );
		expect( sees( eyeAt( SLIT.x + 0.4, SLIT.z + 1.0, 1.05 ), 'targetSlit' ) ).toBe( false );

	} );

	it( 'hides the edge board behind the barricade and shows it to a lean past the right edge', () => {

		const b = target( 'barricade' ), ax = { x: Math.cos( b.yaw ), z: - Math.sin( b.yaw ) }, n = { x: Math.sin( b.yaw ), z: Math.cos( b.yaw ) };
		const at = ( along ) => eyeAt( b.center.x + ax.x * along + n.x * 0.5, b.center.z + ax.z * along + n.z * 0.5, 1.05 );
		expect( sees( at( b.half.x - 0.5 ), 'targetEdge' ) ).toBe( false );
		expect( sees( at( b.half.x + 0.15 ), 'targetEdge' ) ).toBe( true );

	} );

} );

describe( 'range score', () => {

	function setup() {

		const bus = createBus(), log = [];
		for ( const t of [ 'targetHit', 'rangeScoreChanged' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
		const range = createRange( { bus, colliders, localId: 'you' } );
		const shoot = ( projId, point, colliderId, shooterId = 'you' ) => {

			bus.emit( 'shotFired', { projId, shooterId, origin: { x: 0, y: 1.5, z: 12 } } );
			bus.emit( 'paintballImpact', { projId, shooterId, point, colliderId } );

		};

		return { bus, log, range, shoot, hits: () => log.filter( ( e ) => e.type === 'targetHit' ), last: () => log.filter( ( e ) => e.type === 'rangeScoreChanged' ).pop() };

	}

	const c = target( 'target12' );

	it( 'measures the offset on the board and the distance of the shot', () => {

		const s = setup();
		s.shoot( 1, { x: c.center.x + 0.06, y: c.center.y - 0.08, z: c.center.z + 0.015 }, 'target12' );
		const h = s.hits()[ 0 ];
		expect( h.label ).toBe( '12 m' );
		expect( h.x ).toBeCloseTo( 0.06, 6 );
		expect( h.y ).toBeCloseTo( - 0.08, 6 );
		expect( h.offset ).toBeCloseTo( 0.1, 6 );
		expect( h.bull ).toBe( false );
		expect( h.distance ).toBeGreaterThan( 11 );
		expect( s.last() ).toMatchObject( { shots: 1, hits: 1, bulls: 0 } );

	} );

	it( 'counts a ball inside the black centre as a bull', () => {

		const s = setup();
		s.shoot( 1, { x: c.center.x + BULL * 0.5, y: c.center.y, z: c.center.z }, 'target12' );
		expect( s.hits()[ 0 ].bull ).toBe( true );
		expect( s.last().bulls ).toBe( 1 );

	} );

	it( 'counts misses as shots, ignores other shooters and a bounce onto a board', () => {

		const s = setup();
		s.shoot( 1, { x: 0, y: 0, z: 0 }, 'ground' );
		s.shoot( 2, c.center, 'target12', 'bot1' );
		// Ball 3 touches the ground first, then a board: no hit.
		s.shoot( 3, { x: 0, y: 0, z: 0 }, 'ground' );
		s.bus.emit( 'paintballImpact', { projId: 3, shooterId: 'you', point: c.center, colliderId: 'target12' } );
		expect( s.hits().length ).toBe( 0 );
		expect( s.last() ).toMatchObject( { shots: 2, hits: 0 } );

	} );

	it( 'keeps a mean and a best, and clears on a new round', () => {

		const s = setup();
		s.shoot( 1, { x: c.center.x + 0.1, y: c.center.y, z: c.center.z }, 'target12' );
		s.shoot( 2, { x: c.center.x, y: c.center.y + 0.04, z: c.center.z }, 'target12' );
		expect( s.last().meanOffset ).toBeCloseTo( 0.07, 6 );
		expect( s.last().bestOffset ).toBeCloseTo( 0.04, 6 );
		expect( s.last().byTarget.target12.hits ).toBe( 2 );
		s.bus.emit( 'roundReset', {} );
		expect( s.last() ).toMatchObject( { shots: 0, hits: 0 } );

	} );

} );
