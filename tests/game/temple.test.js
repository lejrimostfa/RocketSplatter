// The temple as a paintball site (game/temple.js, templeFrame.js, templeArch.js):
// its floor, its rooms, its colliders, its spawns, and the bots' graph.
import { describe, it, expect } from 'vitest';
import {
	TEMPLE_LAYOUT, TEMPLE_SPAWNS, TEMPLE_NAV, POOL_CURB, POOL_LEDGE, RAMP_STEPS, CORRIDOR, GALLERY_AT, HALL, RAMP, ROOM, VESTIBULE, Z0,
	buildTempleColliders, createTempleNav, templeStandable, templeZone, alongCorridor, corridorAt, fromGallery,
	groundAt, groundHeight, groundSurface, waterLevel, pathCost,
} from '../../src/game/temple.js';
import { useSite, siteName, siteNav, buildColliders, SPAWNS, groundHeight as fieldHeight, groundSurface as fieldSurface, laneAmount } from '../../src/game/field.js';
import { createWorld } from '../../src/sim/world.js';
import { capsuleBlocked, footprint } from '../../src/sim/moveShape.js';
import { MOVEMENT_DEFAULTS as P } from '../../src/sim/movementParams.js';

const colliders = buildTempleColliders();
const world = createWorld( { groundAt, colliders } );
const byId = Object.fromEntries( colliders.map( ( c ) => [ c.id, c ] ) );
const top = ( c ) => ( c.type === 'cyl' ? c.center.y + c.height : c.center.y + c.half.y );
const bottom = ( c ) => ( c.type === 'cyl' ? c.center.y : c.center.y - c.half.y );
// A standing body with its feet on the support under (x, z), or at height y.
const free = ( x, z, y = world.supportAt( x, z ).y ) => ! capsuleBlocked( world, { x, y, z }, P.height.stand, P, P.headroom.stand );

describe( 'the temple as data', () => {

	it( 'has a stone floor, a sunk pool and the gallery basin under water', () => {

		expect( groundHeight( 15, 0 ) ).toBe( 0 );
		expect( groundSurface( 15, 0 ) ).toBe( 'stone' );
		expect( groundHeight( 3, 3 ) ).toBe( - HALL.poolDepth );
		expect( groundSurface( 3, 3 ) ).toBe( 'water' );
		expect( waterLevel( 3, 3 ) ).toBeCloseTo( - 0.18, 6 );
		expect( waterLevel( 15, 0 ) ).toBeNull();
		// The gallery's basin: four steps of 0.15 m, the two lowest under water.
		const g = ( x, z ) => fromGallery( x, z );
		expect( groundHeight( g( 0, 0 ).x, g( 0, 0 ).z ) ).toBeCloseTo( - 0.6, 6 );
		expect( groundSurface( g( 0, 0 ).x, g( 0, 0 ).z ) ).toBe( 'water' );
		expect( groundHeight( g( 0, 11 ).x, g( 0, 11 ).z ) ).toBe( 0 );
		let last = 0;
		for ( let z = 9.5; z > 0; z -= 0.02 ) { const y = groundHeight( g( 0, z ).x, g( 0, z ).z ); expect( last - y ).toBeLessThanOrEqual( P.stepUp ); last = y; }
		expect( groundAt( 3, 3 ).normal ).toEqual( { x: 0, y: 1, z: 0 } );

	} );

	it( 'keeps under 400 colliders, every one named, in a room', () => {

		expect( colliders.length ).toBeLessThan( 400 );
		expect( new Set( colliders.map( ( c ) => c.id ) ).size ).toBe( colliders.length );
		for ( const c of colliders ) {

			expect( [ 'baths', 'corridor', 'gallery' ], c.id ).toContain( c.room );
			if ( c.kind === 'arch' ) expect( typeof c.cover, c.id ).toBe( 'boolean' );
			else expect( [ 'bunker', 'wall', 'panel' ], c.id ).toContain( c.kind );

		}

	} );

	it( 'walls in the halls high enough that no ball flies over them', () => {

		expect( top( byId[ 'baths.wall.alcove26.0' ] ) ).toBeGreaterThanOrEqual( HALL.crown );
		expect( top( byId[ 'gallery.wall.north' ] ) ).toBeGreaterThan( ROOM.top );
		// The corridor has a ceiling at its crown.
		expect( bottom( byId[ 'corridor.ceiling.5' ] ) ).toBeCloseTo( CORRIDOR.crown, 6 );

	} );

	it( 'closes the baths with a ring of wall, open at the alcoves and the vestibule', () => {

		const blockedAt = ( deg, r ) => ! free( r * Math.sin( deg * Math.PI / 180 ), r * Math.cos( deg * Math.PI / 180 ), 0 );
		for ( let d = - 180; d < 180; d += 1 ) {

			// Half widths of the openings: 6 degrees for an alcove, 4 for the vestibule. A body is 0.3 m wide.
			const off = Math.min( ...[ 0, 26, 78, - 26, - 78 ].map( ( a ) => Math.abs( d - a ) - ( a ? 6 : 4 ) ) );
			if ( off >= 1 ) expect( blockedAt( d, HALL.R + 0.1 ), `${d} degrees` ).toBe( true );
			// A body steps into an alcove's mouth. The statue stands further in (templeFrame.js STATUES).
			else if ( off <= - 1.5 ) expect( blockedAt( d, HALL.R + 0.1 ), `${d} degrees` ).toBe( false );

		}

		// The aquarium's glass is wall too, and the alcoves have a back.
		expect( blockedAt( 180, HALL.R ) ).toBe( true );
		expect( blockedAt( 26, HALL.R * Math.cos( 6 * Math.PI / 180 ) + 2.8 ) ).toBe( true );

	} );

	it( 'gives the bots cover behind columns, piers, urns and statues only', () => {

		const cover = colliders.filter( ( c ) => c.kind === 'arch' && c.cover ).map( ( c ) => c.part );
		expect( new Set( cover ) ).toEqual( new Set( [ 'column', 'pier', 'urn', 'statue' ] ) );

	} );

	it( 'stands a collider on each of the four statues, so a ball stops and paints there', () => {

		const statues = colliders.filter( ( c ) => c.part === 'statue' );
		expect( statues.length ).toBe( 4 );
		for ( const c of statues ) expect( c.height ).toBeGreaterThan( 4 );

	} );

	it( 'lets a walker vault the bunkers sunk in the gallery basin, from the floor round it', () => {

		const sunk = colliders.filter( ( c ) => c.kind === 'bunker' && c.center.y + c.height <= P.vaultMaxHeight );
		expect( sunk.map( ( c ) => c.id ).sort() ).toEqual( [ 'galleryBunkerA', 'galleryBunkerB' ] );
		for ( const c of sunk ) { expect( c.vaultable ).toBe( true ); expect( c.botVault ).toBe( false ); }

	} );

} );

describe( 'spawns', () => {

	it( 'stands every spawn on the floor, clear of every collider', () => {

		for ( const s of [ ...TEMPLE_SPAWNS.home, ...TEMPLE_SPAWNS.away ] ) {

			const g = world.supportAt( s.x, s.z );
			expect( g.colliderId ).toBeNull();
			expect( g.y ).toBe( 0 );
			expect( free( s.x, s.z ), JSON.stringify( s ) ).toBe( true );
			// And with room round it: half a metre more than the body.
			for ( let k = 0; k < 8; k ++ ) expect( free( s.x + 0.5 * Math.cos( k * Math.PI / 4 ), s.z + 0.5 * Math.sin( k * Math.PI / 4 ) ) ).toBe( true );

		}

	} );

	it( 'puts home in the baths facing the pool, the rivals in the gallery facing the door', () => {

		const home = TEMPLE_SPAWNS.home[ 0 ];
		expect( templeZone( home.x, home.z ) ).toBe( 'baths' );
		expect( home.z ).toBeGreaterThan( 10 );
		// Yaw 0 looks along -Z, positive turns left: the view is ( - sin yaw, - cos yaw ).
		const view = { x: - Math.sin( home.yaw ), z: - Math.cos( home.yaw ) }, toPool = { x: - home.x, z: - home.z }, l = Math.hypot( toPool.x, toPool.z );
		expect( ( view.x * toPool.x + view.z * toPool.z ) / l ).toBeGreaterThan( 0.999 );
		for ( const s of TEMPLE_SPAWNS.away ) {

			expect( templeZone( s.x, s.z ) ).toBe( 'gallery' );
			expect( - Math.cos( s.yaw ) ).toBeCloseTo( 1, 6 ); // towards +Z, the door

		}

	} );

} );

describe( 'cover', () => {

	it( 'stands every piece on the floor, inside the walls, off the architecture', () => {

		const arch = colliders.filter( ( c ) => c.kind === 'arch' );
		const props = colliders.filter( ( c ) => c.kind !== 'arch' );
		expect( props.length ).toBe( TEMPLE_LAYOUT.length );
		for ( const c of props ) {

			expect( templeStandable( c.center.x, c.center.z, 0 ), c.id ).toBe( true );
			expect( Math.abs( bottom( c ) - groundHeight( c.center.x, c.center.z ) ), c.id ).toBeLessThan( 0.05 );
			// No point of its footprint inside a piece of the building at its height.
			const reach = c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z );
			for ( let i = - 6; i <= 6; i ++ ) for ( let j = - 6; j <= 6; j ++ ) {

				const x = c.center.x + reach * i / 6, z = c.center.z + reach * j / 6;
				if ( footprint( c, x, z ).dist > 0 ) continue;
				for ( const a of arch ) if ( bottom( a ) < top( c ) && top( a ) > bottom( c ) ) expect( footprint( a, x, z ).dist, `${c.id} in ${a.id}` ).toBeGreaterThan( 0.05 );

			}

			expect( props.filter( ( o ) => o !== c && Math.hypot( o.center.x - c.center.x, o.center.z - c.center.z ) < 2 ), c.id ).toHaveLength( 0 );

		}

	} );

	it( 'keeps 3 m between the pool curb and the cover round it', () => {

		for ( const c of colliders.filter( ( o ) => o.room === 'baths' && o.kind !== 'arch' ) ) {

			const reach = c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z );
			expect( Math.hypot( c.center.x, c.center.z ) - reach - POOL_CURB.outer, c.id ).toBeGreaterThan( 3 );

		}

	} );

} );

describe( 'the pool', () => {

	it( 'has a curb a vault clears and bots leave alone, and a ledge under the water', () => {

		const curb = colliders.filter( ( c ) => c.part === 'curb' ), ledge = colliders.filter( ( c ) => c.part === 'ledge' );
		expect( curb.length ).toBeGreaterThan( 20 );
		for ( const c of curb ) {

			expect( c.vaultable ).toBe( true );
			expect( c.walkable ).toBeFalsy();
			expect( c.botVault ).toBe( false );
			// From the hall floor and from the ledge: within the vault's heights.
			expect( top( c ) ).toBeGreaterThanOrEqual( c.vaultMin ?? P.vaultMinHeight );
			expect( top( c ) ).toBeGreaterThan( P.stepUp );
			expect( top( c ) - POOL_LEDGE.top ).toBeLessThanOrEqual( P.vaultMaxHeight );
			expect( bottom( c ) ).toBeLessThanOrEqual( - HALL.poolDepth );

		}

		for ( const c of ledge ) {

			expect( c.walkable ).toBe( true );
			expect( top( c ) + HALL.poolDepth ).toBeLessThanOrEqual( P.climbMax );

		}

		// No gap between the ledge and the curb, all the way round.
		for ( let d = 0; d < 360; d += 0.5 ) {

			const a = d * Math.PI / 180, r = POOL_LEDGE.inner + 0.15;
			expect( world.supportAt( r * Math.sin( a ), r * Math.cos( a ), 0 ).y, `${d}` ).toBeCloseTo( POOL_LEDGE.top, 6 );
			expect( free( 9.25 * Math.sin( a ), 9.25 * Math.cos( a ), 0 ), `${d}` ).toBe( false );

		}

	} );

} );

describe( 'the ramp', () => {

	const flight = ( name ) => colliders.filter( ( c ) => c.id.startsWith( `gallery.ramp.${name}.` ) && c.part === 'ramp' );

	it( 'climbs in steps a walker takes, three flights to the walls\' top', () => {

		expect( flight( 'flight1' ) ).toHaveLength( RAMP_STEPS );
		let last = 0;
		for ( const name of [ 'flight1', 'flight2', 'flight3' ] ) {

			for ( const c of flight( name ) ) {

				expect( top( c ) - last, c.id ).toBeLessThanOrEqual( P.stepUp );
				expect( top( c ) - last, c.id ).toBeGreaterThan( 0 );
				last = top( c );

			}

			const landing = byId[ `gallery.ramp.landing${name.slice( - 1 )}` ];
			expect( top( landing ) - last ).toBeLessThanOrEqual( P.stepUp );
			last = top( landing );

		}

		expect( last ).toBeCloseTo( ROOM.H, 6 );

	} );

	it( 'leads a body up from its foot to the top landing, and no higher', () => {

		const nav = createTempleNav( world );
		const node = ( id ) => nav.nodes.find( ( n ) => n.id === id );
		expect( node( 'landing3' ).y ).toBeCloseTo( ROOM.H, 6 );
		expect( nav.walkable( node( 'rampFoot' ), node( 'flight1Top' ) ) ).toBe( true );
		// The spiral beyond the top landing is closed by a barrier: no walk west of it at 14 m.
		const l3 = node( 'landing3' ), west = fromGallery( RAMP.lane - 1, - 11.4 );
		expect( nav.walkable( l3, { ...west, y: ROOM.H } ) ).toBe( false );
		expect( free( west.x, west.z, ROOM.H ) ).toBe( true ); // the barrier, not thin air, stops it
		// Nobody climbs onto a flight from below: the decks are far above a body on the floor.
		const under = fromGallery( RAMP.lane, 0 );
		expect( world.supportAt( under.x, under.z, P.stepUp ).y ).toBe( 0 );
		expect( free( under.x + 0.3, under.z ) ).toBe( true );

	} );

} );

describe( 'rooms and the passage', () => {

	it( 'tells the room a point is in', () => {

		expect( templeZone( 0, 0 ) ).toBe( 'baths' );
		expect( templeZone( 15, - 10 ) ).toBe( 'baths' );
		expect( templeZone( 0, ( VESTIBULE.from + Z0 ) / 2 ) ).toBe( 'baths' );
		const alcove = 22 + 1.4, a = 78 * Math.PI / 180;
		expect( templeZone( alcove * Math.sin( a ), alcove * Math.cos( a ) ) ).toBe( 'baths' );
		for ( const s of [ 0.5, 10, 30, 41, 60, 80 ] ) { const p = corridorAt( s, 1.2 ); expect( templeZone( p.x, p.z ), `s ${s}` ).toBe( 'corridor' ); }
		expect( templeZone( GALLERY_AT.x, GALLERY_AT.z ) ).toBe( 'gallery' );
		const stub = fromGallery( 0, ROOM.Z + 5 );
		expect( templeZone( stub.x, stub.z ) ).toBe( 'gallery' );
		// Outside the building: the nearest room.
		expect( templeZone( 0, - 40 ) ).toBe( 'baths' );
		expect( templeZone( 60, 0 ) ).toBe( 'gallery' );
		expect( templeZone( 20, Z0 + 10 + 25 ) ).toBe( 'corridor' );

	} );

	it( 'measures the passage from the vestibule to the gallery\'s door', () => {

		for ( const s of [ 0, 5, 10, 25, 41.4, 70, CORRIDOR.length ] ) {

			const p = corridorAt( s, 0.7 );
			expect( alongCorridor( p.x, p.z ) ).toBeCloseTo( s, 6 );

		}

		expect( alongCorridor( 0, Z0 - 4 ) ).toBeCloseTo( - 4, 6 ); // the vestibule
		expect( alongCorridor( GALLERY_AT.x, Z0 - 6 ) ).toBeCloseTo( CORRIDOR.length + 6, 6 ); // the stub
		expect( alongCorridor( 0, 0 ) ).toBeNull();
		expect( alongCorridor( GALLERY_AT.x, GALLERY_AT.z ) ).toBeNull();
		expect( alongCorridor( 20, Z0 + 10 ) ).toBeNull(); // the U's middle
		// The walking cost between the rooms goes round the U.
		expect( pathCost( TEMPLE_SPAWNS.home[ 0 ], TEMPLE_SPAWNS.away[ 0 ] ) ).toBeGreaterThan( CORRIDOR.length + 19 );

	} );

	it( 'lets a body walk from the baths spawn to the gallery spawn', () => {

		// The way: the spawn, the vestibule, the corridor's middle line, the stub, the door, the rival spawn.
		const home = TEMPLE_SPAWNS.home[ 0 ], away = TEMPLE_SPAWNS.away[ 0 ];
		const way = [ home, { x: 0, z: 19.5 }, ...Array.from( { length: Math.ceil( CORRIDOR.length ) + 1 }, ( _, i ) => corridorAt( Math.min( i, CORRIDOR.length ) ) ), fromGallery( 0, ROOM.Z + 5 ), fromGallery( 0, ROOM.Z - 1.7 ), away ];
		way.splice( 2, 0, { x: 0, z: VESTIBULE.from + 0.5 } );
		let samples = 0;
		for ( let k = 1; k < way.length; k ++ ) {

			const a = way[ k - 1 ], b = way[ k ], n = Math.ceil( Math.hypot( b.x - a.x, b.z - a.z ) / 0.1 );
			for ( let i = 0; i <= n; i ++ ) {

				const x = a.x + ( b.x - a.x ) * i / n, z = a.z + ( b.z - a.z ) * i / n;
				expect( free( x, z ), `${x.toFixed( 2 )}, ${z.toFixed( 2 )}` ).toBe( true );
				samples ++;

			}

		}

		expect( samples ).toBeGreaterThan( 1000 );

	} );

} );

describe( 'the bots\' graph', () => {

	const nav = createTempleNav( world );
	const at = ( id ) => nav.nodes.find( ( n ) => n.id === id );

	it( 'links nodes a body walks between, both ways, into one graph', () => {

		for ( const [ a, b ] of TEMPLE_NAV.links ) {

			expect( nav.walkable( at( a ), at( b ) ), `${a} > ${b}` ).toBe( true );
			expect( nav.walkable( at( b ), at( a ) ), `${b} > ${a}` ).toBe( true );

		}

		const seen = new Set( [ TEMPLE_NAV.nodes[ 0 ].id ] ), todo = [ TEMPLE_NAV.nodes[ 0 ].id ];
		while ( todo.length ) { const n = todo.pop(); for ( const [ a, b ] of TEMPLE_NAV.links ) for ( const [ p, q ] of [ [ a, b ], [ b, a ] ] ) if ( p === n && ! seen.has( q ) ) { seen.add( q ); todo.push( q ); } }
		expect( seen.size ).toBe( TEMPLE_NAV.nodes.length );

	} );

	it( 'routes from the baths to the gallery through the corridor, and up the ramp', () => {

		const follow = ( from, goal ) => {

			const hops = [];
			let p = { ...from };
			for ( let i = 0; i < 40; i ++ ) {

				const t = nav.route( p, goal, `hop${hops.length}` );
				if ( ! t.waypoint ) return hops;
				hops.push( t.node );
				p = { x: t.x, y: t.y, z: t.z };

			}

			return null;

		};
		const home = { ...TEMPLE_SPAWNS.home[ 0 ], y: 0 }, away = { ...TEMPLE_SPAWNS.away[ 1 ], y: 0 };
		const there = follow( home, away );
		expect( there ).not.toBeNull();
		expect( there[ 0 ] ).toBe( 'bathsMouth' );
		expect( there ).toContain( 'arc4' );
		expect( there[ there.length - 1 ] ).toBe( 'stub' );
		const back = follow( away, home );
		expect( back ).toContain( 'arc4' );
		// A rival on the second landing: up the first flight and along the second.
		const up = follow( { ...fromGallery( 0, - 5 ), y: groundHeight( fromGallery( 0, - 5 ).x, fromGallery( 0, - 5 ).z ) }, { ...fromGallery( RAMP.lane, 11.4 ), y: RAMP.y2 } );
		expect( up ).toEqual( expect.arrayContaining( [ 'rampFoot', 'flight1Top', 'landing1', 'landing1Lane' ] ) );
		// Across the baths, round the pool and never through it.
		const across = follow( { x: 0, y: 0, z: 14 }, { x: 0, y: 0, z: - 14 } );
		expect( across.every( ( id ) => id.startsWith( 'ring' ) ) ).toBe( true );
		expect( across.length ).toBeGreaterThan( 0 );

	} );

	it( 'walks straight when nothing of the building is in the way', () => {

		const goal = { x: 14, y: 0, z: 3 };
		expect( nav.route( { x: 14, y: 0, z: - 3 }, goal, 'straight' ) ).toBe( goal );

	} );

	it( 'sends a bot to the edge of the pool, not into it', () => {

		const t = nav.route( { x: 0, y: 0, z: 14 }, { x: 0, y: - 1.2, z: 3 }, 'pool' );
		expect( t.waypoint ).toBe( true );
		expect( Math.hypot( t.x, t.z ) ).toBeGreaterThan( POOL_CURB.outer );

	} );

	it( 'takes no cover spot outside the walls, in the pool or in a wall', () => {

		expect( nav.standable( 0, 14 ) ).toBe( true );
		expect( nav.standable( 0, 5 ) ).toBe( false );
		expect( nav.standable( 0, - 22.2 ) ).toBe( false );
		expect( nav.standable( 0, - 30 ) ).toBe( false );
		expect( nav.standable( GALLERY_AT.x, GALLERY_AT.z ) ).toBe( true );
		const c = byId.bathsBunkerN;
		expect( nav.standable( c.center.x, c.center.z ) ).toBe( false );

	} );

} );

describe( 'field.js serves the temple', () => {

	it( 'switches ground, spawns and colliders with useSite( \'temple\' )', () => {

		expect( useSite( 'temple' ) ).toBe( 'temple' );
		expect( siteName() ).toBe( 'temple' );
		expect( fieldHeight( 3, 3 ) ).toBe( - HALL.poolDepth );
		expect( fieldSurface( 15, 0 ) ).toBe( 'stone' );
		expect( laneAmount( 15, 0 ) ).toBe( 1 );
		expect( SPAWNS.home ).toEqual( TEMPLE_SPAWNS.home );
		expect( SPAWNS.away ).toEqual( TEMPLE_SPAWNS.away );
		expect( buildColliders( 'temple' ).length ).toBe( colliders.length );
		expect( buildColliders( 'temple' ).some( ( c ) => c.kind === 'net' ) ).toBe( false );
		expect( siteNav( world ) ).not.toBeNull();
		useSite( 'field' );
		expect( siteNav( world ) ).toBeNull();
		expect( SPAWNS.home[ 0 ].z ).toBeCloseTo( 12.2, 6 );

	} );

} );
