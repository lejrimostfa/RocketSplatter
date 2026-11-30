// The temple's numbers are copied from infinitex (game/templeFrame.js). This
// file checks the copies against the originals when the sibling repository
// is there (../infinitex next to this checkout). Its modules import
// three/webgpu, which loads in node. Without the repository it is skipped.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as T from '../../src/game/templeFrame.js';
import { buildTempleColliders } from '../../src/game/temple.js';
import { footprint, overlapsBand } from '../../src/sim/moveShape.js';
import { MOVEMENT_DEFAULTS as P } from '../../src/sim/movementParams.js';

const DEMO = new URL( '../../../infinitex/demo/', import.meta.url );
const here = existsSync( fileURLToPath( new URL( 'temple/corridor.js', DEMO ) ) );
const load = ( path ) => import( /* @vite-ignore */ new URL( path, DEMO ).href );

describe.skipIf( ! here )( 'the temple against infinitex', () => {

	it( 'copies the baths', async () => {

		const b = await load( 'thermes/building.js' ), f = await load( 'thermes/fountain.js' );
		for ( const k of Object.keys( T.HALL ) ) expect( T.HALL[ k ], k ).toBe( b.HALL[ k ] );
		expect( T.WINDOW ).toEqual( b.WINDOW );
		expect( T.NICHES ).toEqual( b.NICHES );
		expect( T.COLUMNS ).toEqual( b.COLUMNS );
		expect( T.PIERS ).toEqual( b.PIERS );
		expect( T.URNS ).toEqual( b.URNS );
		expect( T.POOL_WATER ).toBe( f.WATER );

	} );

	it( 'copies the corridor and where the gallery stands', async () => {

		const c = await load( 'temple/corridor.js' );
		for ( const k of [ 'half', 'wall', 'length', 'crown' ] ) expect( T.CORRIDOR[ k ], k ).toBeCloseTo( c.CORRIDOR[ k ], 9 );
		for ( const k of [ 'x', 'y', 'z' ] ) expect( T.GALLERY_AT[ k ], k ).toBeCloseTo( c.GALLERY_AT[ k ], 9 );
		// Its own measure along it, from the vestibule's end to the gallery's stub.
		const corridor = c.createCorridor( {} );
		expect( corridor.length ).toBeCloseTo( T.CORRIDOR.length, 9 );
		for ( let s = 0; s <= T.CORRIDOR.length; s += 2.5 ) for ( const a of [ - 1.2, 0, 1.2 ] ) {

			const p = T.corridorAt( s, a ), q = corridor.at( s, a );
			expect( p.x ).toBeCloseTo( q.x, 6 ); expect( p.z ).toBeCloseTo( q.z, 6 );
			expect( T.alongCorridor( p.x, p.z ) ).toBeCloseTo( corridor.along( { x: p.x, y: 0, z: p.z } ), 6 );

		}

	} );

	it( 'copies the gallery, its basin and its ramp', async () => {

		const r = await load( 'gallery/room.js' );
		for ( const k of [ 'X', 'Z', 'H', 'apex', 'top' ] ) expect( T.ROOM[ k ], k ).toBe( r.ROOM[ k ] );
		expect( T.ROOM.basin ).toEqual( r.ROOM.basin );
		for ( let x = - 12; x <= 12; x += 0.37 ) for ( let z = - 12; z <= 12; z += 0.41 ) expect( T.floorAt( x, z ) ).toBe( r.floorAt( x, z ) );
		expect( T.RAMP_LINE ).toEqual( r.RAMP.slice( 0, T.RAMP_LINE.length ) );
		expect( T.RAMP.width ).toBe( r.RAMP_WIDTH );
		// The ramp's posts: built with the room.
		r.buildGallery( { openCorridor: true } );
		const posts = buildTempleColliders().filter( ( c ) => c.part === 'post' ).map( ( c ) => [ c.center.x - T.GALLERY_AT.x, c.center.z - T.GALLERY_AT.z ] );
		expect( posts ).toHaveLength( r.RAMP_POSTS.length );
		for ( const [ x, z ] of r.RAMP_POSTS ) expect( posts.some( ( p ) => Math.hypot( p[ 0 ] - x, p[ 1 ] - z ) < 1e-6 ), `${x}, ${z}` ).toBe( true );

	} );

	it( 'lets a body stand wherever the baths\' own walker may', async () => {

		// Its walker is 0.35 m wide and keeps off circles round each obstacle. Ours is 0.3 m, against the
		// true shapes. Where they differ: its piers are three circles, which come 0.1 m short of the
		// corners of their plinths. And at the pool's very middle it divides by zero and keeps the point.
		const { stand } = await load( 'thermes/fps.js' );
		const arch = buildTempleColliders().filter( ( c ) => c.kind === 'arch' );
		let kept = 0;
		const bad = [];
		for ( let x = - 24; x <= 24; x += 0.25 ) for ( let z = - 24; z <= 31; z += 0.25 ) {

			const p = { x, y: 1.7, z };
			stand( p );
			if ( Math.abs( p.x - x ) > 1e-9 || Math.abs( p.z - z ) > 1e-9 || Math.hypot( x, z ) < 1e-3 ) continue;
			kept ++;
			const y = T.groundHeight( x, z );
			for ( const c of arch ) if ( overlapsBand( c, y, P.height.stand, P ) && footprint( c, x, z ).dist < P.radius - ( c.part === 'pier' ? 0.1 : 0 ) ) bad.push( `${c.id} at ${x}, ${z}` );

		}

		expect( bad.slice( 0, 5 ) ).toEqual( [] );
		expect( kept ).toBeGreaterThan( 12000 );

	} );

} );
