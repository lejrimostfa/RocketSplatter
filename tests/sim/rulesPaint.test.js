// The paint damage of the elements mode: bodyPaint.js and rulesPaint.js through rules.js.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createRules } from '../../src/sim/rules.js';
import { createBodyPaint, partAlong, BODY } from '../../src/sim/bodyPaint.js';

describe( 'body paint', () => {

	it( 'counts a splat on the torso as about 6 % of the body', () => {

		const b = createBodyPaint();
		const gain = b.paint( 'torso', 0.5, 0, 0.2, 0xff0000 );
		expect( gain ).toBeGreaterThan( 0.04 );
		expect( gain ).toBeLessThan( 0.08 );
		expect( b.fraction ).toBeCloseTo( gain, 9 );

	} );

	it( 'adds nothing for paint on paint, and keeps front apart from back', () => {

		const b = createBodyPaint();
		b.paint( 'torso', 0.5, 0, 0.15, 1 );
		expect( b.paint( 'torso', 0.5, 0, 0.15, 2 ) ).toBe( 0 );
		expect( b.paint( 'torso', 0.5, Math.PI, 0.15, 2 ) ).toBeGreaterThan( 0.02 );

	} );

	it( 'covers a small part whole, and ignores the marker', () => {

		const b = createBodyPaint();
		expect( b.paint( 'mask', 0.5, 0, 0.01, 1 ) ).toBeGreaterThan( 0 );
		expect( [ ...b.parts.mask.colors ].every( ( c ) => c === 1 ) ).toBe( true );
		expect( b.paint( 'marker', 0.5, 0, 0.2, 1 ) ).toBe( 0 );

	} );

	it( 'scalds the legs from the feet up, and water washes them', () => {

		const b = createBodyPaint();
		const low = b.scald( 0.2, 3 ), more = b.scald( 0.5, 3 );
		expect( low ).toBeGreaterThan( 0 );
		expect( more ).toBeGreaterThan( 0 );
		expect( b.parts.legL.colors[ 0 ] ).toBe( 0 ); // the hip is clean
		expect( b.washLegs( 0.45 ) ).toBeGreaterThan( 0 );
		expect( b.fraction ).toBeLessThan( low + more );
		b.reset();
		expect( b.fraction ).toBe( 0 );

	} );

	it( 'maps a capsule to its place along the part', () => {

		expect( partAlong( 'shinL', 1 ) ).toBe( 1 );
		expect( partAlong( 'thighL', 0 ) ).toBe( 0 );
		expect( partAlong( 'chest', 0 ) ).toBeCloseTo( 0.55 );
		expect( Object.keys( BODY ) ).toContain( 'pack' );

	} );

} );

describe( 'paint damage in the rules', () => {

	function setup( paint = {} ) {

		const bus = createBus(), log = [];
		for ( const type of [ 'playerEliminated', 'bodyChanged', 'statusChanged', 'playerPushed', 'playerRespawned' ] ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
		const rules = createRules( { bus, config: { countdown: 0, scoring: 'points', damage: 'paint', roundTime: 300, paint } } );
		rules.addPlayer( { id: 'a', team: 'home' } ); rules.addPlayer( { id: 'b', team: 'away' } );
		rules.startRound();
		let n = 0;
		// The first eight hits each land on a fresh place of the torso, unless told otherwise.
		const hit = ( kind = 'paint', o = {} ) => bus.emit( 'paintballImpact', { projId: ++ n, shooterId: 'a', playerId: 'b', bodyPart: 'torso', segment: 'belly', along: ( ( n - 1 ) >> 2 ) % 2 ? 0.8 : 0.25, around: ( ( n - 1 ) % 4 ) * 1.6 - 2.4, outcome: 'break', color: 0x123456, kind, velocity: { x: 0, y: 0, z: - 60 }, t: rules.time, ...o } );
		const of = ( type ) => log.filter( ( e ) => e.type === type );
		return { bus, rules, log, hit, of };

	}

	it( 'does not put a player out on the first hit, and does at 20 %', () => {

		const { rules, hit, of } = setup();
		const fresh = [ { around: 0 }, { around: Math.PI }, { bodyPart: 'legL', segment: 'thighL', along: 1 }, { bodyPart: 'legR', segment: 'thighR', along: 1 }, { bodyPart: 'armL', segment: 'upperArmL', along: 1 } ];
		hit( 'paint', { along: 0.5, ...fresh[ 0 ] } );
		expect( rules.isAlive( 'b' ) ).toBe( true );
		expect( rules.bodyFraction( 'b' ) ).toBeGreaterThan( 0.04 );
		let shots = 1;
		while ( rules.isAlive( 'b' ) && shots < 5 ) hit( 'paint', { along: 0.5, ...fresh[ shots ++ ] } );
		expect( rules.isAlive( 'b' ) ).toBe( false );
		expect( shots ).toBeGreaterThanOrEqual( 3 );
		expect( of( 'playerEliminated' ) ).toHaveLength( 1 );
		expect( rules.scores().a ).toBe( 1 );

	} );

	it( 'gives the least gain for a hit on paint already there, and more for the mask', () => {

		const { rules, hit } = setup();
		hit( 'paint', { around: 0, along: 0.5 } );
		const f = rules.bodyFraction( 'b' );
		hit( 'paint', { around: 0, along: 0.5 } );
		expect( rules.bodyFraction( 'b' ) - f ).toBeCloseTo( 0.02, 5 );
		hit( 'paint', { bodyPart: 'mask', segment: 'head' } );
		expect( rules.bodyFraction( 'b' ) - f - 0.02 ).toBeCloseTo( 0.12, 5 );

	} );

	it( 'freezes, then slows, then frees, with no second freeze meanwhile', () => {

		const { rules, hit, of } = setup();
		hit( 'frost' );
		expect( rules.status( 'b' ) ).toBe( 'frozen' );
		rules.update( 2.1 );
		expect( rules.status( 'b' ) ).toBe( 'slowed' );
		hit( 'frost' );
		expect( rules.status( 'b' ) ).toBe( 'slowed' );
		rules.update( 3.1 );
		expect( rules.status( 'b' ) ).toBe( null );
		hit( 'frost' ); // still safe for a moment
		expect( rules.status( 'b' ) ).toBe( null );
		expect( of( 'statusChanged' ).map( ( e ) => e.status ) ).toEqual( [ 'frozen', 'slowed', null ] );

	} );

	it( 'counts a hit on ice double', () => {

		const plain = setup(), iced = setup();
		plain.hit(); plain.hit();
		iced.hit( 'frost' ); iced.hit();
		const first = 0.5 * ( plain.rules.bodyFraction( 'b' ) );
		expect( iced.rules.bodyFraction( 'b' ) ).toBeGreaterThan( plain.rules.bodyFraction( 'b' ) + first * 0.5 );

	} );

	it( 'burns for five seconds, the stain growing, and water puts it out', () => {

		const { bus, rules, hit } = setup();
		hit( 'magma' );
		const f0 = rules.bodyFraction( 'b' );
		expect( rules.status( 'b' ) ).toBe( 'burning' );
		for ( let i = 0; i < 3; i ++ ) rules.update( 1.01 );
		expect( rules.bodyFraction( 'b' ) ).toBeGreaterThanOrEqual( f0 + 0.03 - 1e-9 );
		bus.emit( 'footstep', { playerId: 'b', surface: 'water' } );
		expect( rules.status( 'b' ) ).toBe( null );

	} );

	it( 'magma thaws ice and frost puts a fire out', () => {

		const one = setup(), two = setup();
		one.hit( 'frost' ); one.hit( 'magma' );
		expect( one.rules.status( 'b' ) ).toBe( null );
		two.hit( 'magma' ); two.hit( 'frost' );
		expect( two.rules.status( 'b' ) ).toBe( null );

	} );

	it( 'a bounce ball pushes along its way, further on ice', () => {

		const { hit, of } = setup();
		hit( 'bounce' );
		const v = of( 'playerPushed' )[ 0 ].velocity;
		expect( v.z ).toBeLessThan( - 5 );
		expect( v.y ).toBeGreaterThan( 0 );
		hit( 'frost' ); hit( 'bounce' );
		expect( of( 'playerPushed' )[ 1 ].velocity.z ).toBeLessThan( v.z * 1.5 );

	} );

	it( 'standing in magma can put a player out, and a respawn cleans the body', () => {

		const { bus, rules, of } = setup();
		for ( let i = 0; i < 80 && rules.isAlive( 'b' ); i ++ ) bus.emit( 'groundBurn', { playerId: 'b', seconds: 0.25 } );
		expect( rules.isAlive( 'b' ) ).toBe( false );
		rules.update( 3.1 );
		expect( of( 'playerRespawned' ) ).toHaveLength( 1 );
		expect( rules.bodyFraction( 'b' ) ).toBe( 0 );

	} );

} );

describe( 'gravity ball in the rules', () => {

	it( 'inverts for six seconds, and a second ball turns it back at once', () => {

		const bus = createBus(), log = [];
		bus.on( 'gravityChanged', ( e ) => log.push( e.inverted ) );
		const rules = createRules( { bus, config: { countdown: 0, scoring: 'points', damage: 'paint' } } );
		rules.addPlayer( { id: 'a', team: 'home' } ); rules.addPlayer( { id: 'b', team: 'away' } );
		rules.startRound();
		const hit = () => bus.emit( 'paintballImpact', { projId: 1, shooterId: 'a', playerId: 'b', bodyPart: 'marker', outcome: 'break', kind: 'gravity', color: 1, velocity: { x: 0, y: 0, z: - 1 }, t: 0 } );
		hit();
		expect( rules.flipped( 'b' ) ).toBe( true );
		hit();
		expect( rules.flipped( 'b' ) ).toBe( false );
		hit();
		rules.update( 5.9 );
		expect( rules.flipped( 'b' ) ).toBe( true );
		rules.update( 0.2 );
		expect( rules.flipped( 'b' ) ).toBe( false );
		expect( log ).toEqual( [ true, false, true, false ] );

	} );

} );
