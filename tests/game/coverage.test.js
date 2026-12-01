// The painted share of the mayor's car (src/game/coverage.js).
import { describe, it, expect } from 'vitest';
import { createCoverage, surfaceCells } from '../../src/game/coverage.js';
import { buildVillageColliders } from '../../src/game/village.js';

const CARS = buildVillageColliders().filter( ( c ) => c.id === 'car' || c.id === 'carCabin' );

describe( 'car coverage', () => {

	it( 'cuts the car in 10 cm cells: no bottom, no roof under the cabin', () => {

		const cells = surfaceCells( CARS );
		// Body 1.85 x 0.7 x 4.4 and cabin 1.6 x 0.6 x 2.2: about 21 m² seen.
		expect( cells.length ).toBeGreaterThan( 1900 );
		expect( cells.length ).toBeLessThan( 2300 );
		const [ body, cabin ] = CARS;
		const under = cells.filter( ( c ) => Math.abs( c.y - ( body.center.y + body.half.y ) ) < 1e-6 && Math.abs( c.x - cabin.center.x ) < cabin.half.x - 0.05 && Math.abs( c.z - cabin.center.z ) < cabin.half.z - 0.05 );
		expect( under.length ).toBe( 0 );

	} );

	it( 'a splat paints about its disc, soap cleans it, the same splat twice counts once', () => {

		const c = createCoverage( { boxes: CARS } );
		const top = { x: 0.45, y: CARS[ 0 ].center.y + CARS[ 0 ].half.y, z: - 5.2 };
		c.paint( top );
		const one = c.fraction * c.cells;
		expect( one ).toBeGreaterThan( 0.8 * Math.PI * 4 ); // pi 0.2² / 0.1², about 12.6 cells
		expect( one ).toBeLessThan( 1.3 * Math.PI * 4 );
		c.paint( top );
		expect( c.fraction * c.cells ).toBe( one );
		c.wash( top, 0.5 );
		expect( c.fraction ).toBe( 0 );

	} );

} );
