// The firs around the field are obstacles: a body stops on a trunk, a ball
// hits it, and the bots neither hide behind them nor read them as the field.
// A ball leaves paint on a trunk: a sleeve hugs each one (treePaint.js).
import { describe, it, expect } from 'vitest';
import { treeColliders, trunkAt, TRUNK } from '../../src/game/trunks.js';
import { sleeveGeometry, SLEEVE } from '../../src/game/treePaint.js';
import { placeFirs } from '../../src/game/trees.js';
import { createWorld } from '../../src/sim/world.js';
import { initialThreat } from '../../src/ai/botTactics.js';
import { coverSpots } from '../../src/ai/cover.js';
import { setup, run, SPRINT } from '../sim/movementWorld.js';

const flat = () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } );

describe( 'tree trunks', () => {

	const spots = placeFirs(), trees = treeColliders( spots );

	it( 'gives every fir a trunk in two pieces, as wide as its bark', () => {

		expect( trees.length ).toBe( 2 * spots.length );
		spots.forEach( ( t, i ) => {

			const [ low, high ] = trees.filter( ( c ) => c.tree === i );
			for ( const c of [ low, high ] ) expect( c ).toMatchObject( { type: 'cyl', kind: 'tree', surface: 'bark', cover: false } );
			// A trunk 8 to 14 cm wide at the foot, near its spot (a scanned trunk is off its origin by a few cm).
			expect( low.radius ).toBeGreaterThan( 0.07 );
			expect( low.radius ).toBeLessThan( 0.15 );
			expect( Math.hypot( low.center.x - t.x, low.center.z - t.z ) ).toBeLessThan( 0.12 );
			// From under the ground into the crown, without a gap.
			expect( low.center.y ).toBe( TRUNK.base );
			expect( high.center.y ).toBeCloseTo( low.center.y + low.height, 9 );
			expect( high.center.y + high.height ).toBeGreaterThan( 7 );
			expect( high.radius ).toBeLessThan( low.radius );

		} );

	} );

	it( 'stops a sprinting body at the bark', () => {

		const t = { x: 0, z: - 6, scale: 0.7, yaw: 0, kind: 1 }, cols = treeColliders( [ t ] ), c = cols[ 0 ];
		const { mover } = setup( { colliders: cols }, { x: c.center.x, z: 0 } );
		let closest = Infinity;
		run( mover, 3, SPRINT, 1 / 30, () => {

			closest = Math.min( closest, Math.hypot( mover.state.pos.x - c.center.x, mover.state.pos.z - c.center.z ) );
			return false;

		} );
		// It ran into the trunk, and no further.
		expect( closest ).toBeLessThan( c.radius + mover.params.radius + 0.2 );
		expect( closest ).toBeGreaterThan( c.radius + mover.params.radius - 0.02 );

	} );

	it( 'stops a ball low on the trunk and high in it', () => {

		const t = { x: 0, z: - 6, scale: 0.8, yaw: 1.1, kind: 2 }, cols = treeColliders( [ t ] );
		const world = createWorld( { groundAt: flat, colliders: cols } );
		for ( const y of [ 1.5, 5.5 ] ) {

			const at = trunkAt( t, ( y + TRUNK.sink ) / t.scale );
			const hit = world.segmentCast( { x: at.x, y, z: 0 }, { x: at.x, y, z: - 12 } );
			expect( hit?.colliderId ).toBe( y < 3 ? 'tree0' : 'tree0top' );
			// On the bark the sleeve follows, within 3 cm.
			expect( Math.abs( hit.point.z - ( at.z + at.r ) ) ).toBeLessThan( 0.03 );

		}

	} );

	it( 'is no cover and does not move the field\'s centre for the bots', () => {

		const field = [ { id: 'b', type: 'cyl', center: { x: 0, y: 0, z: 0 }, radius: 0.5, height: 1.4, surface: 'vinyl' } ];
		const self = { pos: { x: 0, y: 0, z: 12 }, yaw: 0 };
		const alone = createWorld( { groundAt: flat, colliders: field } );
		const wooded = createWorld( { groundAt: flat, colliders: [ ...field, ...trees ] } );
		expect( initialThreat( wooded, self ) ).toEqual( initialThreat( alone, self ) );
		expect( coverSpots( wooded, { x: 0, y: 1, z: - 12 }, 0.5 ).every( ( s ) => s.colliderId === 'b' ) ).toBe( true );

	} );

} );

describe( 'paint sleeves on the trunks', () => {

	const spots = placeFirs(), S = sleeveGeometry( spots ), G = S.geometry;
	const perTree = ( SLEEVE.rings + 1 ) * ( SLEEVE.sides + 1 );

	it( 'hugs every trunk just outside its bark, from the roots into the crown', () => {

		expect( G.position.length / 3 ).toBe( perTree * spots.length );
		const at = { x: 0, y: 0, z: 0, r: 0 };
		spots.forEach( ( t, i ) => {

			for ( const j of [ 0, SLEEVE.rings ] ) {

				const v = ( i * perTree + j * ( SLEEVE.sides + 1 ) ) * 3, y = G.position[ v + 1 ];
				trunkAt( t, ( y + TRUNK.sink ) / t.scale, at );
				const r = Math.hypot( G.position[ v ] - at.x, G.position[ v + 2 ] - at.z );
				expect( r ).toBeCloseTo( at.r * SLEEVE.out, 6 );

			}

		} );

	} );

	it( 'gives each tree its own island of the atlas, a texel of 6 mm near the nets, 11 mm beyond', () => {

		expect( sleeveGeometry( spots.filter( ( t ) => t.near ) ).texelM ).toBeLessThan( 0.0065 );
		expect( sleeveGeometry( spots.filter( ( t ) => ! t.near ) ).texelM ).toBeLessThan( 0.0115 );
		const box = spots.map( ( _, i ) => {

			let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
			for ( let k = i * perTree; k < ( i + 1 ) * perTree; k ++ ) {

				const u = G.uv[ k * 2 ], v = G.uv[ k * 2 + 1 ];
				u0 = Math.min( u0, u ); u1 = Math.max( u1, u ); v0 = Math.min( v0, v ); v1 = Math.max( v1, v );

			}

			return { u0, u1, v0, v1 };

		} );
		for ( const b of box ) expect( b.u0 >= 0 && b.u1 <= 1 && b.v0 >= 0 && b.v1 <= 1 ).toBe( true );
		// Two texels apart at least.
		const gap = 2 / SLEEVE.atlas[ 0 ];
		for ( let i = 0; i < box.length; i ++ ) for ( let j = i + 1; j < box.length; j ++ ) {

			const a = box[ i ], b = box[ j ];
			const apart = a.u1 + gap <= b.u0 || b.u1 + gap <= a.u0 || a.v1 + gap / 2 <= b.v0 || b.v1 + gap / 2 <= a.v0;
			expect( apart ).toBe( true );

		}

	} );

} );
