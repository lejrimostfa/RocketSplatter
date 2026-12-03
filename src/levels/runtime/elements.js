// The elements mode's runtime (levels/registry.js): the temple, with balls
// that carry an element (sim/elements.js). Nobody chooses his balls and
// nobody reloads: reservoirs of balls appear at fixed spots of the level
// (sim/reservoirs.js, game/templeSpots.js) and a body that walks over one
// takes it. Reservoirs stack on the body (sim/ballStack.js): the last one
// taken is fired first, and the one under it comes back when it is empty.
// A body comes in with one small reservoir of plain paint. An empty rival
// walks to the nearest reservoir. A body that is out lets go of his
// reservoirs: they lie where he fell for 30 s.
// Two teams of three fight for five points of the temple until the clock
// ends (runtime/elementsCapture.js): the points, the map, the score.
// A gravity ball: a body it hits falls to the ceiling for a while and walks
// there head down, and on a floor it leaves a column in which gravity is inverted.
// The ceiling is the temple's where it is low, else a level 8 m up. A body is out when a share of it is painted (sim/rulesPaint.js),
// and a ball that breaks on a floor leaves a patch that acts
// (sim/groundEffects.js): ice to slip on, magma that paints the legs, a pad
// that throws a body up. The place itself is the temple's runtime.
// Bus: emits ballsChanged. Listens to reservoirTaken, statusChanged,
// playerPushed and bouncePad.

import { createRuntime as createTemple } from './temple.js';
import { PLAIN, ballColor } from '../../sim/elements.js';
import { createBallStack } from '../../sim/ballStack.js';
import { createReservoirs } from '../../sim/reservoirs.js';
import { createReservoirView } from '../../game/reservoirView.js';
import { TEMPLE_SPOTS } from '../../game/templeSpots.js';
import { ELEMENTS_SPAWNS } from '../../game/templePoints.js';
import { createElementsCapture } from './elementsCapture.js';
import { toBodyFrame } from '../../ai/botMove.js';
import { createGroundEffects } from '../../sim/groundEffects.js';
import { mulberry32 } from '../../sim/rng.js';
import { createElementGround } from '../../game/elementGround.js';
import { createElementHud } from '../../game/elementHud.js';
import { createElementBursts } from '../../game/elementBursts.js';
import { createMirrorWorld } from '../../sim/mirrorWorld.js';
import { templeZone, toGallery, VESTIBULE, STUB } from '../../game/templeFrame.js';

const SPLASH = 1.7; // the marks are this many times a plain ball's
const RARE = { paint: 10, frost: 1, magma: 1, bounce: 1, gravity: 1 }; // seven reservoirs in ten are plain paint
const DROP_RING = 0.7; // m, a fallen body's reservoirs lie this far from him
const SLOWED = 0.5; // share of the pace a slowed body keeps
const CEILING = 8, LOW = 4.2; // m: where an inverted body stands in the halls, and under the corridor's vault
// The ceiling an inverted body falls to. The halls are 22 to 44 m high: there it stops at CEILING.
function ceilingAt( x, z ) {

	if ( templeZone( x, z ) === 'corridor' ) return LOW;
	const g = toGallery( x, z );
	if ( Math.abs( g.x ) < STUB.half + 0.5 && g.z > STUB.from - 0.5 && g.z < STUB.to + 0.5 ) return LOW;
	if ( Math.abs( x ) < VESTIBULE.half + 0.5 && z > VESTIBULE.from - 0.5 && z < VESTIBULE.to + 0.5 ) return Math.min( CEILING, VESTIBULE.height - 0.3 );
	return CEILING;

}


export function createRuntime( o ) {

	const base = createTemple( o );
	let fx = null, view = null, bursts = null, all = [], bus = null, ember = 0, rules = null, mirror = null, roll = 0;
	let reservoirs = null, tanks = null, world = null, now = 0, territory = null;
	const status = new Map(), stacks = new Map(), glows = new Map(), shown = new Map();

	// The balls a body carries changed: the hopper holds them all, in the colour of the next one.
	const tell = ( p ) => {

		if ( ! p.ammo ) return; // before main.js has made the hoppers: update() tells on its first frame
		const stack = stacks.get( p.id ), next = stack.next();
		const refill = p.ammo.state.hopper !== stack.total();
		if ( refill ) p.ammo.set( stack.total() ); // the heap is made again, in mixed paint
		if ( next && ( refill || next !== shown.get( p.id ) ) ) p.hopper?.recolor( ballColor( next ) );
		shown.set( p.id, next );
		glows.get( p.id )?.( next ? ballColor( next ) : null );
		bus.emit( 'ballsChanged', { playerId: p.id, next, total: stack.total(), stack: stack.list() } );

	};
	// A body comes in with one small reservoir of plain paint.
	const restock = ( p ) => { stacks.get( p.id ).reset(); tell( p ); };

	return {

		...base,

		// Three spawns a team, in place of the temple's own.
		spawns: ELEMENTS_SPAWNS,
		bots( bots ) { territory?.bots( bots ); },
		spawn: ( p ) => territory?.spawn( p ),

		// A patch changes the floor under it: ice, magma, a bounce pad.
		ground( g, x, z ) { const s = fx?.surfaceAt( x, z ); return s ? { ...g, surface: s } : g; },

		async players( ctx ) {

			( { bus, rules } = ctx );
			mirror = createMirrorWorld( ctx.world, ceilingAt );
			all = ctx.players;
			const byId = Object.fromEntries( all.map( ( p ) => [ p.id, p ] ) );
			fx = createGroundEffects( { bus } );
			view = createElementGround( { scene: ctx.scene, bus } );
			bursts = createElementBursts( { scene: ctx.scene, bus, rng: mulberry32( 77 ) } );
			createElementHud( { bus, localId: ctx.you.id } );
			ctx.marks.settings.size = SPLASH;
			world = ctx.world;
			reservoirs = createReservoirs( { bus, spots: TEMPLE_SPOTS, rng: mulberry32( 912 ), params: { weights: RARE } } );
			tanks = createReservoirView( { scene: ctx.scene, bus, spots: TEMPLE_SPOTS, first: reservoirs.list() } );
			for ( const p of all ) {

				stacks.set( p.id, createBallStack() );
				const hopper = p.mannequin?.markerModel?.hopperModel?.group;
				if ( hopper ) glows.set( p.id, tanks.glowOn( hopper ) );
				restock( p );

			}

			bus.on( 'reservoirTaken', ( e ) => { const p = byId[ e.playerId ]; if ( ! p ) return; stacks.get( p.id ).push( { kind: e.kind, balls: e.balls } ); tell( p ); } );
			// A fallen body lets go of his reservoirs: they lie in a ring round him, for whoever comes.
			bus.on( 'playerEliminated', ( e ) => {

				const p = byId[ e.playerId ];
				if ( ! p ) return;
				const stack = stacks.get( p.id ), held = stack.list(), at = p.mover.state.pos;
				const y = p.mover.state.inverted ? ctx.world.groundAt( at.x, at.z ).y : at.y; // from a ceiling they fall to the floor
				held.forEach( ( r, i ) => { const a = i / held.length * 2 * Math.PI, d = held.length > 1 ? DROP_RING : 0; reservoirs.drop( { x: at.x + Math.sin( a ) * d, y, z: at.z + Math.cos( a ) * d }, r, now ); } );
				while ( stack.take() );
				tell( p );

			} );
			bus.on( 'playerRespawned', ( e ) => { if ( byId[ e.playerId ] ) restock( byId[ e.playerId ] ); } );
			bus.on( 'playerPushed', ( e ) => byId[ e.playerId ]?.mover.push( e.velocity ) );
			bus.on( 'bouncePad', ( e ) => byId[ e.playerId ]?.mover.push( { x: 0, y: e.speed, z: 0 } ) );
			// The body shows its status: pale blue on ice, a flicker of orange on fire (players.js chill, heat).
			bus.on( 'statusChanged', ( e ) => { status.set( e.playerId, e.status ); } );
			territory = createElementsCapture( { bus, scene: ctx.scene, world, rules, players: all, you: ctx.you } );
			return { groundEffects: fx, elementGround: view, mirrorWorld: mirror, reservoirs, ballStacks: stacks, capture: territory.capture };

		},

		// A shot takes the next ball of the body's reservoirs.
		ball( p ) {

			const kind = stacks.get( p.id )?.take();
			if ( ! kind ) return PLAIN;
			tell( p );
			return kind === 'paint' ? PLAIN : { kind, color: ballColor( kind ) };

		},

		newRound() { base.newRound?.(); territory?.newRound(); reservoirs?.reset( now ); for ( const p of all ) restock( p ); },

		// Frozen: the legs do not answer. Slowed: half the pace, no sprint, no slide.
		move( p, input ) {

			const s = status.get( p.id );
			// A rival with nothing left walks to the nearest reservoir.
			if ( ! p.local && reservoirs && stacks.get( p.id )?.total() === 0 ) {

				const at = p.mover.state.pos, goal = reservoirs.nearest( at )?.pos;
				const to = goal && world?.nav ? world.nav.route( at, goal, p.id ) : goal;
				const d = to ? Math.hypot( to.x - at.x, to.z - at.z ) : 0;
				if ( d > 0.05 ) input = { ...input, ...toBodyFrame( { x: ( to.x - at.x ) / d, z: ( to.z - at.z ) / d }, input.yaw ), sprint: false, slide: false };

			} else if ( ! p.local ) input = territory?.move( p, input ) ?? input; // a bot that sees nobody goes for a point

			if ( s === 'frozen' ) return { ...input, moveX: 0, moveZ: 0, sprint: false, slide: false, vault: false, lean: 0 };
			if ( s === 'slowed' ) return { ...input, moveX: ( input.moveX || 0 ) * SLOWED, moveZ: ( input.moveZ || 0 ) * SLOWED, sprint: false, slide: false };
			return input;

		},
		holdFire: ( p ) => status.get( p.id ) === 'frozen',

		// On a ceiling the view rolls over with the body.
		view( camera, dt ) {

			const you = all.find( ( p ) => p.local );
			roll += ( ( you?.mover.state.inverted ? Math.PI : 0 ) - roll ) * Math.min( 1, dt * 10 );
			if ( roll < 0.002 ) return;
			camera.rotateZ( roll );
			camera.updateMatrixWorld();

		},

		update( dt, live, t ) {

			base.update?.( dt, live, t );
			now = t;
			if ( live ) reservoirs.update( t, all.map( ( p ) => ( { id: p.id, pos: p.mover.state.pos, alive: p.alive && ! p.mover.state.inverted } ) ) );
			// A round or a respawn fills the hopper (main.js): it holds the reservoirs' balls, no more.
			for ( const p of all ) if ( p.ammo.state.hopper !== stacks.get( p.id ).total() ) tell( p );
			tanks.update( t );
			territory.update( t, live );
			if ( live ) fx.update( dt, t, all.map( ( p ) => ( { id: p.id, pos: p.mover.state.pos, grounded: p.mover.state.mode === 'ground' && ! p.mover.state.inverted, alive: p.alive } ) ) );
			// Gravity: inverted while a gravity ball's time runs (rulesPaint.js), or inside the column over a gravity patch.
			const columns = fx.patches().filter( ( q ) => q.kind === 'gravity' );
			for ( const p of all ) {

				const at = p.mover.state.pos;
				const want = p.alive && ( rules.flipped( p.id ) || columns.some( ( q ) => at.y > q.y - 0.5 && Math.hypot( at.x - q.x, at.z - q.z ) < q.r ) );
				if ( want !== !! p.mover.state.inverted ) p.mover.invert( want, mirror );

			}

			view.update( t );
			bursts.update( dt );
			// A burning body sheds embers.
			ember += dt;
			const shed = ember > 0.12;
			if ( shed ) ember = 0;
			for ( const p of all ) {

				const s = status.get( p.id ), k = Math.min( 1, dt * 6 );
				if ( p.chill ) p.chill.value += ( ( s === 'frozen' ? 1 : s === 'slowed' ? 0.45 : 0 ) - p.chill.value ) * k;
				if ( p.heat ) p.heat.value += ( ( s === 'burning' ? 1 : 0 ) - p.heat.value ) * k;
				if ( shed && p.mover.state.inverted ) { const at = p.mover.state.pos; bursts.burst( 'gravity', { x: at.x, y: at.y - 0.3, z: at.z }, undefined, 2, 0.3 ); }
				if ( shed && s === 'burning' ) { const at = p.mover.state.pos; bursts.burst( 'magma', { x: at.x, y: at.y + 1, z: at.z }, undefined, 3, 0.25 ); }

			}

		},

	};

}
