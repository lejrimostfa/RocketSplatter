// The squares of the territory map (src/game/territoryCells.js).
import { describe, it, expect } from 'vitest';
import { territoryCells, onTempleFloor } from '../../src/game/territoryCells.js';
import { TEMPLE_POINTS, ELEMENTS_SPAWNS } from '../../src/game/templePoints.js';
import { templeZone } from '../../src/game/temple.js';

const sites = [ ...TEMPLE_POINTS, ELEMENTS_SPAWNS.home[ 0 ], ELEMENTS_SPAWNS.away[ 0 ] ];
const map = territoryCells( sites );

describe( 'the territory squares', () => {

	it( 'covers the three rooms and nothing outside the building', () => {

		const zones = new Set( map.cells.map( ( c ) => templeZone( c.x, c.z ) ) );
		expect( [ ...zones ].sort() ).toEqual( [ 'baths', 'corridor', 'gallery' ] );
		expect( map.cells.length ).toBeGreaterThan( 800 );
		expect( onTempleFloor( - 28, 40 ) ).toBe( false );
		expect( onTempleFloor( 20, 30 ) ).toBe( false ); // inside the U, between its arms
		for ( const c of map.cells ) expect( onTempleFloor( c.x, c.z ) ).toBe( true );

	} );

	it( 'bounds every square', () => {

		const b = map.bounds;
		for ( const c of map.cells ) { expect( c.x ).toBeGreaterThan( b.minX ); expect( c.x ).toBeLessThan( b.maxX ); expect( c.z ).toBeGreaterThan( b.minZ ); expect( c.z ).toBeLessThan( b.maxZ ); }
		expect( b.maxX - b.minX ).toBeLessThan( 90 );

	} );

	it( 'gives every site some floor, and the square under a site to that site', () => {

		sites.forEach( ( s, i ) => {

			const own = map.cells.filter( ( c ) => c.site === i );
			expect( own.length, 'site ' + i ).toBeGreaterThan( 10 );
			const under = map.cells.reduce( ( a, c ) => ( Math.hypot( c.x - s.x, c.z - s.z ) < Math.hypot( a.x - s.x, a.z - s.z ) ? c : a ) );
			expect( under.site, 'site ' + i ).toBe( i );

		} );

	} );

	it( 'splits the corridor between its three points by the way on foot', () => {

		const at = ( id ) => sites.findIndex( ( s ) => s.id === id );
		const inCorridor = map.cells.filter( ( c ) => templeZone( c.x, c.z ) === 'corridor' );
		const owners = new Set( inCorridor.map( ( c ) => c.site ) );
		for ( const id of [ 'B', 'C', 'D' ] ) expect( owners.has( at( id ) ) ).toBe( true );

	} );

	it( 'is the same twice', () => { expect( territoryCells( sites ) ).toEqual( map ); } );

} );
