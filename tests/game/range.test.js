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

		for ( const [ id, metres ] of [ [ 'target6', 6 ], [ 'target8', 8 ], [ 'target10', 10 ], [ 'target12', 12 ], [ 'target16', 16 ], [ 'target20', 20 ], [ 'target25', 25 ] ] ) {

			const c = target( id );
			expect( sees( eye, id ), id ).toBe( true );
			expect( Math.abs( Math.hypot( c.center.x - spawn.x, c.center.z - spawn.z ) - metres ), id ).toBeLessThan( 0.3 );
			// The whole board is in view, not only its centre.
			for ( const sx of [ - 1, 1 ] ) { const p = { x: c.center.x + sx * 0.28, y: c.center.y, z: c.center.z }; expect( world.segmentCast( eye, p )?.colliderId, id ).toBe( id ); }

		}

	} );

	it( 'keeps a mover in clear view of the spawn along its whole rail, and clear of every other board', () => {

		const open = colliders.filter( ( c ) => c.kind === 'target' && ! c.stay );
		for ( const m of open.filter( ( c ) => c.rail ) ) for ( const k of [ - 1, - 0.5, 0, 0.5, 1 ] ) {

			m.center.x = m.home.x + k * m.rail;
			for ( const sx of [ - 0.28, 0, 0.28 ] ) expect( world.segmentCast( eye, { x: m.center.x + sx, y: m.center.y, z: m.center.z } )?.colliderId, `${ m.id } at ${ k }` ).toBe( m.id );
			// With the mover there, every other board is still seen whole.
			for ( const c of open ) if ( c !== m ) for ( const sx of [ - 0.28, 0.28 ] ) expect( world.segmentCast( eye, { x: c.center.x + sx, y: c.center.y, z: c.center.z } )?.colliderId, `${ c.id } behind ${ m.id } at ${ k }` ).toBe( c.id );
			m.center.x = m.home.x;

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

describe( 'range boards and score', () => {

	// Each test gets its own colliders: the range moves and parks them.
	function setup( params ) {

		const cols = buildColliders( 'range' ), w = createWorld( { groundAt, colliders: cols } );
		const bus = createBus(), log = [];
		for ( const t of [ 'targetHit', 'targetFell', 'targetRaised', 'rangeScoreChanged' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
		const range = createRange( { bus, colliders: cols, localId: 'you', params } );
		let id = 0;
		const shoot = ( point, colliderId, shooterId = 'you' ) => {

			bus.emit( 'shotFired', { projId: ++ id, shooterId, origin: { x: 0, y: 1.5, z: 12 } } );
			bus.emit( 'paintballImpact', { projId: id, shooterId, point, colliderId } );
			return id;

		};

		const run = ( seconds ) => { for ( let i = 0; i < Math.round( seconds * 60 ); i ++ ) range.update( 1 / 60 ); };
		const T = ( k ) => range.targets.get( k );
		const up = () => [ ...range.targets.values() ].filter( ( t ) => t.state === 'up' );
		return { bus, log, range, world: w, cols, shoot, run, T, up, of: ( type ) => log.filter( ( e ) => e.type === type ), last: () => log.filter( ( e ) => e.type === 'rangeScoreChanged' ).pop() };

	}

	it( 'opens with four places, both movers and both stay boards standing', () => {

		const s = setup();
		expect( s.up().length ).toBe( 0 ); // still rising
		s.run( 1 );
		expect( s.up().filter( ( t ) => ! t.c.rail && ! t.c.stay ).length ).toBe( 4 );
		expect( s.up().filter( ( t ) => t.c.rail ).length ).toBe( 2 );
		expect( s.up().filter( ( t ) => t.c.stay ).length ).toBe( 2 );
		expect( s.of( 'targetRaised' ).length ).toBe( 8 );
		// A board that is down has no collider in play.
		const down = [ ...s.range.targets.values() ].find( ( t ) => t.state === 'down' );
		expect( s.world.segmentCast( { x: down.c.home.x, y: down.c.home.y, z: down.c.home.z + 2 }, { x: down.c.home.x, y: down.c.home.y, z: down.c.home.z - 2 } ) ).toBe( null );

	} );

	it( 'measures the offset on the board and the distance of the shot', () => {

		const s = setup(); s.run( 1 );
		const c = s.T( 'targetEdge' ).c;
		s.shoot( { x: c.center.x + 0.06, y: c.center.y - 0.08, z: c.center.z + 0.015 }, 'targetEdge' );
		const h = s.of( 'targetHit' )[ 0 ];
		expect( h.label ).toBe( 'past the barricade' );
		expect( h.x ).toBeCloseTo( 0.06, 6 );
		expect( h.y ).toBeCloseTo( - 0.08, 6 );
		expect( h.offset ).toBeCloseTo( 0.1, 6 );
		expect( h.bull ).toBe( false );
		expect( h.distance ).toBeGreaterThan( 11 );
		expect( s.last() ).toMatchObject( { shots: 1, hits: 1, bulls: 0, down: 1 } );

	} );

	it( 'counts a ball inside the black centre as a bull', () => {

		const s = setup(); s.run( 1 );
		const c = s.T( 'targetSlit' ).c;
		s.shoot( { x: c.center.x + BULL * 0.5, y: c.center.y, z: c.center.z }, 'targetSlit' );
		expect( s.of( 'targetHit' )[ 0 ].bull ).toBe( true );
		expect( s.last().bulls ).toBe( 1 );

	} );

	it( 'counts misses as shots, ignores other shooters and a bounce onto a board', () => {

		const s = setup(); s.run( 1 );
		const c = s.T( 'targetEdge' ).c;
		s.shoot( { x: 0, y: 0, z: 0 }, 'ground' );
		s.shoot( { ...c.center }, 'targetEdge', 'bot1' );
		// The third ball touches the ground first, then a board: no hit.
		const id = s.shoot( { x: 0, y: 0, z: 0 }, 'ground' );
		s.bus.emit( 'paintballImpact', { projId: id, shooterId: 'you', point: { ...c.center }, colliderId: 'targetEdge' } );
		expect( s.of( 'targetHit' ).length ).toBe( 0 );
		expect( s.T( 'targetEdge' ).state ).toBe( 'up' );
		expect( s.last() ).toMatchObject( { shots: 2, hits: 0 } );

	} );

	it( 'drops a board that is hit, parks its collider, and scores it once', () => {

		const s = setup(); s.run( 1 );
		const t = s.T( 'targetEdge' ), at = { ...t.c.center };
		s.shoot( at, 'targetEdge' );
		expect( t.state ).toBe( 'falling' );
		expect( s.of( 'targetFell' )[ 0 ].targetId ).toBe( 'targetEdge' );
		expect( s.world.segmentCast( { x: at.x, y: at.y, z: at.z + 2 }, { x: at.x, y: at.y, z: at.z - 2 } ) ).toBe( null );
		// A second ball on the falling board is a miss.
		s.shoot( at, 'targetEdge' );
		expect( s.last() ).toMatchObject( { shots: 2, hits: 1, down: 1 } );
		s.run( 0.5 );
		expect( t.state ).toBe( 'down' );
		expect( t.tilt ).toBe( 1 );

	} );

	it( 'raises another place when a place falls, and keeps four standing', () => {

		const s = setup(); s.run( 1 );
		const first = s.up().find( ( t ) => ! t.c.rail && ! t.c.stay );
		const before = new Set( s.up().map( ( t ) => t.id ) );
		s.shoot( { ...first.c.center }, first.id );
		s.run( 2 );
		const places = s.up().filter( ( t ) => ! t.c.rail && ! t.c.stay );
		expect( places.length ).toBe( 4 );
		expect( first.state ).toBe( 'down' );
		const fresh = places.filter( ( t ) => ! before.has( t.id ) );
		expect( fresh.length ).toBe( 1 );
		// Ten boards in a row: there is always something to shoot, and never more than four places up.
		for ( let i = 0; i < 10; i ++ ) {

			const t = s.up().find( ( k ) => ! k.c.rail && ! k.c.stay );
			s.shoot( { ...t.c.center }, t.id );
			s.run( 2 );
			expect( s.up().filter( ( k ) => ! k.c.rail && ! k.c.stay ).length ).toBe( 4 );

		}

		expect( s.last().down ).toBe( 11 );

	} );

	it( 'slides a mover along its rail with its collider, and brings it back after a fall', () => {

		const s = setup(); s.run( 1 );
		const t = s.T( 'mover17' ), c = t.c, xs = [];
		for ( let i = 0; i < 300; i ++ ) { s.run( 0.05 ); xs.push( c.center.x ); expect( Math.abs( c.center.x - c.home.x ) ).toBeLessThanOrEqual( c.rail + 1e-9 ); expect( t.x ).toBe( c.center.x ); }
		expect( Math.max( ...xs ) - Math.min( ...xs ) ).toBeGreaterThan( c.rail * 1.8 );
		// Never faster than its speed.
		for ( let i = 1; i < xs.length; i ++ ) expect( Math.abs( xs[ i ] - xs[ i - 1 ] ) / 0.05 ).toBeLessThanOrEqual( c.speed + 1e-6 );
		s.shoot( { ...c.center }, 'mover17' );
		s.run( 1 );
		expect( t.state ).toBe( 'down' );
		s.run( 3 );
		expect( t.state ).toBe( 'up' );
		expect( c.center.y ).toBe( c.home.y );

	} );

	it( 'brings a stay board back in place, clean', () => {

		const s = setup(); s.run( 1 );
		const t = s.T( 'targetSlit' ), n = s.of( 'targetRaised' ).length;
		s.shoot( { ...t.c.center }, 'targetSlit' );
		s.run( 0.35 + 2.5 + 0.45 + 0.2 );
		expect( t.state ).toBe( 'up' );
		expect( t.c.center.x ).toBe( t.c.home.x );
		expect( s.of( 'targetRaised' ).slice( n ).some( ( e ) => e.targetId === 'targetSlit' ) ).toBe( true );

	} );

	it( 'keeps a mean and a best, and starts over on a new round', () => {

		const s = setup(); s.run( 1 );
		const a = s.T( 'targetEdge' ).c, b = s.T( 'targetSlit' ).c;
		s.shoot( { x: a.center.x + 0.1, y: a.center.y, z: a.center.z }, 'targetEdge' );
		s.shoot( { x: b.center.x, y: b.center.y + 0.04, z: b.center.z }, 'targetSlit' );
		expect( s.last().meanOffset ).toBeCloseTo( 0.07, 6 );
		expect( s.last().bestOffset ).toBeCloseTo( 0.04, 6 );
		expect( s.last().byTarget.targetEdge.hits ).toBe( 1 );
		s.bus.emit( 'roundReset', {} );
		expect( s.last() ).toMatchObject( { shots: 0, hits: 0, down: 0 } );
		s.run( 1 );
		expect( s.up().length ).toBe( 8 );

	} );

} );
