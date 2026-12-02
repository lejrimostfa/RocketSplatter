// The elements mode's runtime (levels/registry.js): the temple, with balls
// A marker fires plain paint. Each player also carries a few special balls
// that carry an element (sim/elements.js): keys 1, 2, 3 arm frost, magma or
// bounce for the next shots, the same key again goes back to paint, and the
// HUD shows the ball the next shot fires and the stock. Key 4 is the gravity
// ball: a body it hits falls to the ceiling for a while and walks there head
// down, and on a floor it leaves a column in which gravity is inverted.
// The ceiling is the temple's where it is low, else a level 8 m up. A body is out when a share of it is painted (sim/rulesPaint.js),
// and a ball that breaks on a floor leaves a patch that acts
// (sim/groundEffects.js): ice to slip on, magma that paints the legs, a pad
// that throws a body up. The place itself is the temple's runtime.
// Bus: emits elementSelected. Listens to statusChanged, playerPushed and
// bouncePad to move and tint the bodies.

import { createRuntime as createTemple } from './temple.js';
import { ELEMENTS, ELEMENT_KINDS, PLAIN, START_STOCK, elementOfKey } from '../../sim/elements.js';
import { createGroundEffects } from '../../sim/groundEffects.js';
import { mulberry32 } from '../../sim/rng.js';
import { createElementGround } from '../../game/elementGround.js';
import { createElementHud } from '../../game/elementHud.js';
import { createElementBursts } from '../../game/elementBursts.js';
import { createMirrorWorld } from '../../sim/mirrorWorld.js';
import { templeZone, toGallery, VESTIBULE, STUB } from '../../game/templeFrame.js';

const SPLASH = 1.7; // the marks are this many times a plain ball's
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

const BOT_SPECIAL = 1 / 8; // share of a rival's shots that are a special ball, while it has some

export function createRuntime( o ) {

	const base = createTemple( o );
	let fx = null, view = null, bursts = null, all = [], bus = null, ember = 0, rules = null, mirror = null, roll = 0;
	const rng = mulberry32( 311 ), status = new Map();

	const tell = ( p ) => { if ( p.local ) bus.emit( 'elementSelected', { playerId: p.id, element: p.element, stock: { ...p.stock } } ); };
	// A body comes in with plain paint armed and the few special balls of the start.
	const restock = ( p ) => { p.element = null; p.stock = { ...START_STOCK }; tell( p ); };

	return {

		...base,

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
			for ( const p of all ) restock( p );
			bus.on( 'playerRespawned', ( e ) => { if ( byId[ e.playerId ] ) restock( byId[ e.playerId ] ); } );
			bus.on( 'playerPushed', ( e ) => byId[ e.playerId ]?.mover.push( e.velocity ) );
			bus.on( 'bouncePad', ( e ) => byId[ e.playerId ]?.mover.push( { x: 0, y: e.speed, z: 0 } ) );
			// The body shows its status: pale blue on ice, a flicker of orange on fire (players.js chill, heat).
			bus.on( 'statusChanged', ( e ) => { status.set( e.playerId, e.status ); } );
			return { groundEffects: fx, elementGround: view, mirrorWorld: mirror };

		},

		// Plain paint, unless a special ball is armed and left. A rival fires one now and then.
		ball( p ) {

			let el = p.element;
			if ( ! p.local && rng() < BOT_SPECIAL ) { const have = ELEMENT_KINDS.filter( ( k ) => p.stock[ k ] > 0 ); el = have[ Math.floor( rng() * have.length ) ] ?? null; }
			if ( ! el || ! ( p.stock[ el ] > 0 ) ) return PLAIN;
			p.stock[ el ] --;
			if ( p.stock[ el ] === 0 && p.element === el ) p.element = null; // the last one: back to paint
			tell( p );
			return { kind: el, color: ELEMENTS[ el ].color };

		},

		// 1, 2, 3 arm a special ball while there is one. The same key again: back to paint.
		edges( edges ) {

			const you = all.find( ( p ) => p.local ), el = elementOfKey( edges.element );
			if ( ! you || ! el ) return;
			if ( you.element === el ) you.element = null;
			else if ( you.stock[ el ] > 0 ) you.element = el;
			tell( you );

		},

		newRound() { base.newRound?.(); for ( const p of all ) restock( p ); },

		// Frozen: the legs do not answer. Slowed: half the pace, no sprint, no slide.
		move( p, input ) {

			const s = status.get( p.id );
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
