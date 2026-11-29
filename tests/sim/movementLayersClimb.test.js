// Vertical layers, part two: the vault key climbs onto walkable tops, a thin
// vaultable wall is still crossed, a low body passes under a slab and cannot
// stand up under it. Standing and edges are in movementLayers.test.js.
import { describe, it, expect } from 'vitest';
import { setup, run, input, JOG, IDLE } from './movementWorld.js';
import { boxAt } from './layersWorld.js';

const dt = 1 / 120;
const VAULT = { ...IDLE, vault: true };

// A wheeled bin 1.0 m high against the face of a garage roof 2.2 m high.
const bin = boxAt( 'bin', { z: - 3, hx: 0.4, hz: 0.35, surface: 'plastic' } );
const roof = boxAt( 'roof', { z: - 4.85, height: 2.2, hx: 3, hz: 1.5, surface: 'concrete' } );

/** Runs `inp` until the n-th vaultEnded. Returns the state.vault seen mid arc. */
function until( t, n, inp, seconds = 4 ) {

	let mid = null;
	run( t.mover, seconds, inp, dt, ( s ) => {

		if ( s.mode === 'vault' && s.vault.t > 0.5 && ! mid ) mid = structuredClone( s.vault );
		return t.rec.of( 'vaultEnded' ).length >= n;

	} );
	return mid;

}

describe( 'climb onto a walkable top', () => {

	it( 'climbs a 1.0 m bin from a stand still, then the 2.2 m roof from the bin', () => {

		const t = setup( { colliders: [ bin, roof ], surface: 'grass' } );
		run( t.mover, 2, JOG );
		expect( t.mover.state.speed ).toBeLessThan( 0.1 );
		const mid = until( t, 1, VAULT );
		const s = t.mover.state;
		expect( t.rec.of( 'vaultStarted' )[ 0 ] ).toMatchObject( { colliderId: 'bin', kind: 'climb', to: { y: 1 } } );
		expect( t.rec.of( 'vaultStarted' )[ 0 ].height ).toBeCloseTo( 1, 9 );
		expect( t.rec.of( 'vaultEnded' )[ 0 ] ).toMatchObject( { colliderId: 'bin', kind: 'climb' } );
		expect( [ mid.top, mid.to.y, mid.handPoint.y, mid.kind ] ).toEqual( [ 1, 1, 1, 'climb' ] );
		expect( mid.handPoint.z ).toBeLessThan( - 2.65 );
		run( t.mover, 1, IDLE );
		expect( [ s.pos.y, s.mode, s.posture, s.support, s.surface ] ).toEqual( [ 1, 'ground', 'stand', 'bin', 'plastic' ] );
		expect( s.pos.z ).toBeLessThan( - 2.65 );
		const land = t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' );
		expect( land.map( ( e ) => e.surface ) ).toEqual( [ 'plastic' ] );

		until( t, 2, VAULT );
		run( t.mover, 1, IDLE );
		expect( t.rec.of( 'vaultStarted' )[ 1 ] ).toMatchObject( { colliderId: 'roof', kind: 'climb' } );
		expect( t.rec.of( 'vaultStarted' )[ 1 ].height ).toBeCloseTo( 1.2, 9 );
		expect( [ s.pos.y, s.support, s.surface ] ).toEqual( [ 2.2, 'roof', 'concrete' ] );
		expect( s.pos.z ).toBeLessThan( - 3.35 );

	} );

	it( 'climbs while jogging with the key held, before the face', () => {

		const t = setup( { colliders: [ bin ] } );
		until( t, 1, { ...JOG, vault: true } );
		expect( t.rec.of( 'vaultStarted' )[ 0 ].from.z ).toBeGreaterThan( - 2.65 + 0.5 );
		expect( t.mover.state.pos.y ).toBe( 1 );
		// The exit speed is capped, so the jog does not throw the body off the far side at once.
		expect( t.mover.state.speed ).toBeLessThanOrEqual( t.mover.params.climbExit + 1e-9 );

	} );

	it( 'is refused on the 2.2 m roof from the ground, and with no room to stand on the top', () => {

		const t = setup( { colliders: [ roof ] } );
		run( t.mover, 4, { ...JOG, vault: true } );
		expect( t.rec.of( 'vaultStarted' ).length ).toBe( 0 );
		expect( t.mover.state.pos.y ).toBe( 0 );

		const awning = boxAt( 'awning', { z: - 3, bottom: 1.5, height: 0.2, hx: 1, hz: 1, walkable: false } );
		const low = setup( { colliders: [ bin, awning ] } );
		run( low.mover, 2, JOG );
		run( low.mover, 1, VAULT );
		expect( low.rec.of( 'vaultStarted' ).length ).toBe( 0 );

	} );

} );

describe( 'vault and walkable', () => {

	const wall = ( o ) => boxAt( 'wall', { z: - 6, height: 0.9, hx: 2, hz: 0.15, vaultable: true, ...o } );
	const attempt = ( c, after ) => { const t = setup( { colliders: [ c ] } ); until( t, 1, { ...JOG, vault: true } ); run( t.mover, after, JOG ); return t; };

	it( 'still crosses a thin vaultable wall, walkable or not', () => {

		for ( const walkable of [ true, false ] ) {

			const t = attempt( wall( { walkable } ), 0.5 );
			expect( t.rec.of( 'vaultStarted' )[ 0 ].kind ).toBe( 'vault' );
			expect( t.mover.state.pos.z ).toBeLessThan( - 6.15 - t.mover.params.radius );
			expect( [ t.mover.state.pos.y, t.mover.state.support ] ).toEqual( [ 0, null ] );

		}

	} );

	it( 'climbs onto a vaultable walkable top 0.5 m deep or more', () => {

		const t = attempt( wall( { hz: 0.4 } ), 0.05 );
		expect( t.rec.of( 'vaultStarted' )[ 0 ].kind ).toBe( 'climb' );
		expect( t.mover.state.support ).toBe( 'wall' );
		expect( t.mover.state.pos.y ).toBeCloseTo( 0.9, 9 );

	} );

} );

describe( 'pass under a layer', () => {

	// A slab whose underside is 1.0 m above the floor, from z -2 to -4.
	const slab = boxAt( 'slab', { z: - 3, bottom: 1, height: 0.2, hx: 3, hz: 1, surface: 'concrete' } );
	const crouchIn = ( prone ) => {

		const t = setup( { colliders: [ slab ] } );
		run( t.mover, 10, input( { moveZ: 1, crouch: ! prone, prone } ), dt, ( s ) => s.pos.z < - 3 );
		return t;

	};

	it( 'lets a crouched or prone body pass and blocks a standing one', () => {

		for ( const prone of [ false, true ] ) {

			const t = crouchIn( prone );
			run( t.mover, 6, input( { moveZ: 1, crouch: ! prone, prone } ), dt, ( s ) => s.pos.z < - 5.5 );
			expect( t.mover.state.pos.z ).toBeLessThan( - 5.5 );
			expect( t.mover.state.pos.y ).toBe( 0 );

		}

		const { mover } = setup( { colliders: [ slab ] } );
		run( mover, 4, JOG );
		expect( mover.state.pos.z ).toBeCloseTo( - 2 + mover.params.radius + mover.params.reach.stand[ 0 ], 5 );
		expect( mover.state.contact.colliderId ).toBe( 'slab' );

	} );

	it( 'cannot stand up under it, and stands once out', () => {

		const t = crouchIn( false );
		const s = t.mover.state;
		run( t.mover, 1, IDLE );
		expect( [ s.posture, s.postureBlocked ] ).toEqual( [ 'crouch', 'stand' ] );
		expect( s.headroom ).toBeCloseTo( 1, 9 );
		expect( t.rec.log.filter( ( e ) => e.type === 'postureChanged' ).at( - 1 ).posture ).toBe( 'crouch' );
		let stoodAt = null;
		run( t.mover, 6, JOG, dt, ( st ) => { if ( st.posture === 'stand' ) stoodAt = st.pos.z; return stoodAt !== null; } );
		expect( stoodAt ).toBeLessThan( - 4 - t.mover.params.radius );
		expect( [ s.postureBlocked, s.headroom ] ).toEqual( [ null, Infinity ] );

	} );

	it( 'rises from prone to crouch under it, not to a stand', () => {

		const t = crouchIn( true );
		run( t.mover, 1, IDLE );
		expect( [ t.mover.state.posture, t.mover.state.postureBlocked ] ).toEqual( [ 'crouch', 'stand' ] );

	} );

	it( 'in a ditch under a slab at street level, the floor holds a crawler and the slab a walker', () => {

		const ditch = ( x, z ) => ( z < - 2 && z > - 4 ? - 1.2 : 0 );
		const deck = boxAt( 'deck', { z: - 3, bottom: - 0.2, height: 0.2, hx: 1, hz: 1.5, surface: 'concrete' } );
		const walker = setup( { colliders: [ deck ], height: ditch } );
		let low = 0;
		run( walker.mover, 3, JOG, dt, ( s ) => { low = Math.min( low, s.pos.y ); return false; } );
		expect( low ).toBe( 0 );
		expect( walker.mover.state.pos.z ).toBeLessThan( - 5 );

		// In the ditch beside the deck, facing -X, crouched along the ditch under it.
		const crawler = setup( { colliders: [ deck ], height: ditch }, { x: 3, y: - 1.2, z: - 3 } );
		const along = input( { moveZ: 1, crouch: true, yaw: Math.PI / 2 } );
		run( crawler.mover, 8, along, dt, ( s ) => s.pos.x < - 2 );
		expect( crawler.mover.state.pos.x ).toBeLessThan( - 2 );
		expect( crawler.mover.state.pos.y ).toBe( - 1.2 );
		const stander = setup( { colliders: [ deck ], height: ditch }, { x: 3, y: - 1.2, z: - 3 } );
		run( stander.mover, 4, input( { moveZ: 1, yaw: Math.PI / 2 } ) );
		expect( stander.mover.state.pos.x ).toBeGreaterThan( 1 );

	} );

} );
