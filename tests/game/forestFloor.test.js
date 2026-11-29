import { describe, it, expect } from 'vitest';
import { FIELD, groundHeight, buildColliders, laneCentre } from '../../src/game/field.js';
import { placeFirs } from '../../src/game/trees.js';
import { OUTER, outside, outerHeight, outerLane, woodAmount, treeShade } from '../../src/game/outerGround.js';
import { placeUnderstory, UNDERSTORY } from '../../src/game/understory.js';
import { contactShade } from '../../src/game/wear.js';
import { PRESS_DEPTH } from '../../src/game/ground.js';

const firs = placeFirs();

describe( 'ground beyond the field', () => {

	it( 'sits under the edge of the field by more than a furrow is deep', () => {

		for ( const [ x, z ] of [ [ FIELD.halfX, 0 ], [ - FIELD.halfX, 5 ], [ 0, FIELD.halfZ ], [ - 1, - FIELD.halfZ ] ] ) {

			expect( groundHeight( x, z ) - outerHeight( x, z ) ).toBeGreaterThan( PRESS_DEPTH - 1e-9 );

		}

		expect( OUTER.sink ).toBeGreaterThan( PRESS_DEPTH );

	} );

	it( 'continues the relief of the field a metre out, with no step', () => {

		// Outside the lane the two heights are the same formula there.
		expect( outerHeight( FIELD.halfX + 1.5, 6 ) ).toBeCloseTo( groundHeight( FIELD.halfX + 1.5, 6 ), 6 );
		expect( Math.abs( outerHeight( 40, 40 ) ) ).toBeLessThan( 0.4 );

	} );

	it( 'is open grass at the nets, needles in the belt of trees, grass again beyond', () => {

		expect( woodAmount( FIELD.halfX + 1, 0 ) ).toBeLessThan( 0.1 );
		expect( woodAmount( FIELD.halfX + 16, 0 ) ).toBeGreaterThan( 0.7 );
		expect( woodAmount( FIELD.halfX + 60, 0 ) ).toBe( 0 );

	} );

	it( 'lays needles at the foot of every fir', () => {

		for ( const t of firs ) expect( woodAmount( t.x + 0.3, t.z, firs ) ).toBeGreaterThan( 0.9 );

	} );

} );

describe( 'painted shade of the far trees', () => {

	const sun = { x: 0.38, y: 0.45, z: 0.81 }; // 27 degrees up
	const far = firs.find( ( t ) => ! t.near ), near = firs.find( ( t ) => t.near );
	const flat = Math.hypot( sun.x, sun.z ), away = { x: - sun.x / flat, z: - sun.z / flat };

	it( 'falls away from the sun, a crown length from the trunk', () => {

		const reach = 14 * far.scale * 0.6 * flat / sun.y;
		expect( treeShade( far.x + away.x * reach, far.z + away.z * reach, [ far ], sun ) ).toBeGreaterThan( 0.5 );
		expect( treeShade( far.x - away.x * reach, far.z - away.z * reach, [ far ], sun ) ).toBe( 0 );

	} );

	it( 'leaves the near trees to the real shadow map', () => {

		expect( treeShade( near.x + away.x * 8, near.z + away.z * 8, [ near ], sun ) ).toBe( 0 );

	} );

	it( 'never reaches full black, and a sun at the horizon paints nothing', () => {

		let most = 0;
		for ( let x = - 40; x <= 40; x += 2 ) for ( let z = - 40; z <= 40; z += 2 ) most = Math.max( most, treeShade( x, z, firs, sun ) );
		expect( most ).toBeGreaterThan( 0.6 ); expect( most ).toBeLessThan( 1 );
		expect( treeShade( 20, 20, firs, { x: 1, y: 0, z: 0 } ) ).toBe( 0 );

	} );

} );

describe( 'understory', () => {

	const pieces = placeUnderstory( { spots: firs } );

	it( 'lays every piece asked for, the same way each time', () => {

		expect( pieces.length ).toBe( UNDERSTORY.fern.count + UNDERSTORY.branch.count + UNDERSTORY.log.count );
		expect( placeUnderstory( { spots: firs } ) ).toEqual( pieces );

	} );

	it( 'keeps everything outside the nets: nothing there collides or takes paint', () => {

		for ( const t of pieces ) expect( outside( t.x, t.z ) ).toBeGreaterThanOrEqual( 0.7 );
		for ( const t of pieces.filter( ( q ) => q.kind === 'log' ) ) expect( outside( t.x, t.z ) ).toBeGreaterThanOrEqual( UNDERSTORY.log.from );

	} );

	it( 'gathers ferns at the foot of trees', () => {

		const ferns = pieces.filter( ( t ) => t.kind.startsWith( 'fern' ) );
		const close = ferns.filter( ( f ) => firs.some( ( t ) => Math.hypot( t.x - f.x, t.z - f.z ) < 3 ) );
		expect( close.length ).toBeGreaterThan( ferns.length * 0.5 );

	} );

} );

describe( 'contact shade on the ground', () => {

	const colliders = buildColliders();
	const bunker = colliders.find( ( c ) => c.kind === 'bunker' ), wall = colliders.find( ( c ) => c.kind === 'wall' );

	it( 'is darkest against the foot of cover and gone a metre and a half away', () => {

		const at = ( d ) => contactShade( bunker.center.x + bunker.radius + d, bunker.center.z, [ bunker ] );
		expect( at( 0.01 ) ).toBeLessThan( 0.55 );
		expect( at( 0.3 ) ).toBeGreaterThan( at( 0.01 ) );
		expect( at( 1.5 ) ).toBe( 1 );

	} );

	it( 'follows a turned wall on both sides, and ignores the nets', () => {

		const nx = Math.sin( wall.yaw ), nz = Math.cos( wall.yaw ), d = wall.half.z + 0.05;
		expect( contactShade( wall.center.x + nx * d, wall.center.z + nz * d, [ wall ] ) ).toBeLessThan( 0.7 );
		expect( contactShade( wall.center.x - nx * d, wall.center.z - nz * d, [ wall ] ) ).toBeLessThan( 0.7 );
		expect( contactShade( FIELD.halfX - 0.05, 0, colliders.filter( ( c ) => c.kind === 'net' ) ) ).toBe( 1 );

	} );

	it( 'stays between 0 and 1 over the whole field', () => {

		for ( let x = - FIELD.halfX; x <= FIELD.halfX; x += 0.5 ) for ( let z = - FIELD.halfZ; z <= FIELD.halfZ; z += 0.5 ) {

			const v = contactShade( x, z, colliders );
			expect( v ).toBeGreaterThan( 0 ); expect( v ).toBeLessThanOrEqual( 1 );

		}

	} );

} );

describe( 'lane past the nets', () => {

	it( 'runs on beyond the end nets and fades out', () => {

		const z = FIELD.halfZ + 0.5, x = laneCentre( z );
		expect( outerLane( x, z ) ).toBeGreaterThan( 0.8 );
		expect( outerLane( laneCentre( FIELD.halfZ + OUTER.laneFade ), FIELD.halfZ + OUTER.laneFade ) ).toBeCloseTo( 0, 6 );
		expect( outerLane( x + 4, z ) ).toBeCloseTo( 0, 6 );

	} );

	it( 'keeps its ditch a little way out, then the ground fills it', () => {

		const z1 = FIELD.halfZ + 1.5, z2 = FIELD.halfZ + OUTER.laneFade + 1;
		// In the ditch: lower than the same relief with no lane.
		expect( outerHeight( laneCentre( z1 ), z1 ) ).toBeLessThan( groundHeight( laneCentre( z1 ), z1 ) + 0.09 - 0.05 );
		expect( outerHeight( laneCentre( z2 ), z2 ) ).toBeCloseTo( groundHeight( laneCentre( z2 ), z2 ) + 0.09, 6 );

	} );

	it( 'has no ferns or logs on it', () => {

		for ( const t of placeUnderstory( { spots: firs } ) ) expect( outerLane( t.x, t.z ) ).toBeLessThanOrEqual( 0.25 );

	} );

} );
