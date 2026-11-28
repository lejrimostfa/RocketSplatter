// Tactical and knee slides: friction per surface, anti exploit, events.
import { describe, it, expect } from 'vitest';
import { SURFACES } from '../../src/core/surfaces.js';
import { setup, run, input, SPRINT, JOG, WALK } from './movementWorld.js';

const dt = 1 / 120;
const RUNWAY = - 20; // concrete for z > RUNWAY, the test surface beyond

/** Sprint on a concrete runway, press slide on crossing onto `surface`. */
function slideOn( surface, inp = SPRINT, params ) {

	const t = setup( { surface: ( x, z ) => ( z > RUNWAY ? 'concrete' : surface ) }, { x: 0, z: 0 }, params );
	const ended = () => t.rec.of( 'slideEnded' ).length > 0;
	run( t.mover, 20, () => ( { ...inp, slide: t.mover.state.pos.z < RUNWAY } ), dt, ended );
	const start = t.rec.of( 'slideStarted' )[ 0 ], end = t.rec.of( 'slideEnded' )[ 0 ];
	return { ...t, start, end };

}

describe( 'tactical slide', () => {

	it( 'distance from the same entry speed orders like 1 / slideMu', () => {

		const names = [ 'wetGrass', 'mud', 'turf', 'concrete' ];
		const res = names.map( ( n ) => slideOn( n ) );
		for ( const r of res ) {

			expect( r.start.kind ).toBe( 'tactical' );
			expect( r.start.speed ).toBeCloseTo( res[ 0 ].start.speed, 6 );

		}

		const byDist = [ ...names ].sort( ( a, b ) => res[ names.indexOf( b ) ].end.distance - res[ names.indexOf( a ) ].end.distance );
		const byMu = [ ...names ].sort( ( a, b ) => SURFACES[ a ].slideMu - SURFACES[ b ].slideMu );
		expect( byDist ).toEqual( byMu );
		// Flat ground, pure Coulomb friction: distance times mu is constant.
		const k = res.map( ( r, i ) => r.end.distance * SURFACES[ names[ i ] ].slideMu );
		for ( const v of k ) expect( Math.abs( v - k[ 0 ] ) / k[ 0 ] ).toBeLessThan( 0.05 );

	} );

	it( 'keeps momentum (no boost) and reads the surface continuously', () => {

		const a = 'wetGrass', b = 'concrete';
		const cross = RUNWAY - 2;
		const t = setup( { surface: ( x, z ) => ( z > RUNWAY ? 'concrete' : z > cross ? a : b ) } );
		const samples = [];
		run( t.mover, 20, () => ( { ...SPRINT, slide: t.mover.state.pos.z < RUNWAY } ), dt, ( s ) => {

			if ( s.slide.active ) samples.push( { z: s.pos.z, v: s.speed } );
			return t.rec.of( 'slideEnded' ).length > 0;

		} );
		expect( samples[ 0 ].v ).toBeLessThanOrEqual( t.mover.params.sprint );
		const decel = ( from, to ) => ( from.v - to.v ) / ( ( samples.indexOf( to ) - samples.indexOf( from ) ) * dt );
		const onA = samples.filter( ( e ) => e.z > cross ), onB = samples.filter( ( e ) => e.z < cross );
		expect( onB.length ).toBeGreaterThan( 5 );
		const dA = decel( onA[ 1 ], onA.at( - 2 ) ), dB = decel( onB[ 1 ], onB.at( - 2 ) );
		const ratio = SURFACES[ b ].slideMu / SURFACES[ a ].slideMu;
		expect( dB / dA ).toBeCloseTo( ratio, 1 );

	} );

	it( 'slides further downhill and shorter uphill', () => {

		const dist = ( height ) => {

			const t = setup( { surface: 'grass', height } );
			run( t.mover, 3, SPRINT );
			t.mover.step( dt, { ...SPRINT, slide: true } );
			run( t.mover, 6, input(), dt, () => t.rec.of( 'slideEnded' ).length > 0 );
			return t.rec.of( 'slideEnded' )[ 0 ].distance;

		};

		const flat = dist( undefined );
		// Running along -Z: y = 0.1 z goes down, y = -0.1 z goes up.
		expect( dist( ( x, z ) => 0.1 * z ) ).toBeGreaterThan( flat * 1.2 );
		expect( dist( ( x, z ) => - 0.1 * z ) ).toBeLessThan( flat * 0.8 );

	} );

	it( 'emits furrow segments of 0.15 m that add up to the distance', () => {

		const r = slideOn( 'turf' );
		const segs = r.rec.of( 'slideMoved' );
		let sum = 0;
		segs.forEach( ( e, i ) => {

			const len = Math.hypot( e.to.x - e.from.x, e.to.z - e.from.z );
			if ( i < segs.length - 1 ) expect( len ).toBeGreaterThanOrEqual( 0.15 - 1e-9 );
			if ( i > 0 ) expect( e.from ).toEqual( segs[ i - 1 ].to );
			sum += len;

		} );
		expect( sum ).toBeCloseTo( r.end.distance, 3 );
		expect( segs[ 0 ].surface ).toBe( 'turf' );
		const order = r.rec.log.filter( ( e ) => e.type.startsWith( 'slide' ) ).map( ( e ) => e.type );
		expect( order[ 0 ] ).toBe( 'slideStarted' );
		expect( order.at( - 1 ) ).toBe( 'slideEnded' );

	} );

	it( 'lowers the eye, ends under the end speed in crouch, or prone if held', () => {

		const r = slideOn( 'grass' );
		const s = r.mover.state;
		expect( s.mode ).toBe( 'ground' );
		expect( s.speed ).toBeLessThan( r.mover.params.slideEnd );
		expect( s.posture ).toBe( 'crouch' );
		expect( s.eyeHeight ).toBeLessThan( r.mover.params.eye.crouch );
		const prone = slideOn( 'grass', { ...SPRINT, prone: true } );
		expect( prone.mover.state.posture ).toBe( 'prone' );
		expect( r.rec.of( 'footstep' ).some( ( e ) => e.point.z < r.start.point.z - 0.5 && e.point.z > r.end.point.z + 0.5 ) ).toBe( false );

	} );

	it( 'steers weakly', () => {

		const t = setup();
		run( t.mover, 3, SPRINT );
		t.mover.step( dt, { ...SPRINT, slide: true } );
		expect( t.mover.state.slide.active ).toBe( true );
		const h0 = Math.atan2( t.mover.state.vel.x, t.mover.state.vel.z );
		run( t.mover, 0.5, input( { moveX: 1 } ) );
		const h1 = Math.atan2( t.mover.state.vel.x, t.mover.state.vel.z );
		expect( Math.abs( h1 - h0 ) ).toBeLessThanOrEqual( t.mover.params.slideSteer * 0.5 + 1e-6 );
		expect( Math.abs( h1 - h0 ) ).toBeGreaterThan( 0.1 );

	} );

	it( 'ends when hitting an obstacle', () => {

		const wall = { id: 'w', type: 'box', center: { x: 0, y: 1, z: - 14 }, half: { x: 3, y: 1, z: 0.2 }, yaw: 0, surface: 'plywood' };
		const t = setup( { colliders: [ wall ] } );
		run( t.mover, 2, SPRINT );
		t.mover.step( dt, { ...SPRINT, slide: true } );
		run( t.mover, 3, input() );
		expect( t.rec.of( 'slideEnded' ).length ).toBe( 1 );
		expect( t.mover.state.pos.z ).toBeGreaterThan( - 13.8 + t.mover.params.radius - 1e-6 );

	} );

} );

describe( 'slide anti exploit and knee slide', () => {

	it( 'cannot start from a walk', () => {

		const t = setup();
		run( t.mover, 3, { ...WALK, slide: true } );
		expect( t.rec.of( 'slideStarted' ).length ).toBe( 0 );

	} );

	it( 'refuses a second slide during the cooldown', () => {

		const t = setup( {}, { x: 0, z: 0 }, { slideRunBefore: 0 } );
		const times = [];
		let time = 0;
		run( t.mover, 12, { ...SPRINT, slide: true }, dt, () => {

			time += dt;
			times.push( [ time, t.rec.of( 'slideStarted' ).length, t.rec.of( 'slideEnded' ).length ] );
			return t.rec.of( 'slideStarted' ).length >= 2;

		} );
		const end1 = times.find( ( e ) => e[ 2 ] === 1 )[ 0 ], start2 = times.find( ( e ) => e[ 1 ] === 2 )[ 0 ];
		expect( start2 - end1 ).toBeGreaterThanOrEqual( t.mover.params.slideCooldown - 1e-9 );

	} );

	it( 'refuses a second slide before running again for 0.6 s', () => {

		const t = setup( {}, { x: 0, z: 0 }, { slideCooldown: 0 } );
		let time = 0, ran = - 1;
		run( t.mover, 12, { ...JOG, slide: true }, dt, ( s ) => {

			time += dt;
			const started = t.rec.of( 'slideStarted' ).length;
			if ( started === 1 && ! s.slide.active && ran < 0 && s.speed >= t.mover.params.slideRunSpeed ) ran = time;
			return started >= 2;

		} );
		const starts = t.rec.of( 'slideStarted' );
		expect( starts.length ).toBe( 2 );
		expect( starts[ 0 ].kind ).toBe( 'knee' );
		expect( time - ran ).toBeGreaterThanOrEqual( t.mover.params.slideRunBefore - dt - 1e-9 );

	} );

	it( 'knee slide is upright and shorter than the hip slide', () => {

		const hip = slideOn( 'turf' );
		const knee = setup( { surface: 'turf' } );
		run( knee.mover, 3, JOG );
		knee.mover.step( dt, { ...JOG, slide: true } );
		expect( knee.mover.state.mode ).toBe( 'kneeSlide' );
		run( knee.mover, 0.3, input() );
		expect( knee.mover.state.eyeHeight ).toBeGreaterThan( hip.mover.params.eye.slide + 0.2 );
		run( knee.mover, 5, input(), dt, () => knee.rec.of( 'slideEnded' ).length > 0 );
		const kEnd = knee.rec.of( 'slideEnded' )[ 0 ];
		expect( kEnd.kind ).toBe( 'knee' );
		expect( kEnd.distance ).toBeLessThan( hip.end.distance * 0.5 );
		expect( knee.mover.state.posture ).toBe( 'crouch' );
		// Gets up after the recovery time when crouch is not held.
		run( knee.mover, 1, input() );
		expect( knee.mover.state.posture ).toBe( 'stand' );

	} );

} );
