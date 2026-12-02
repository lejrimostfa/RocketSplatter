// The elements mode's runtime (levels/registry.js): the temple, with balls
// A marker fires plain paint. Each player also carries a few special balls
// that carry an element (sim/elements.js): keys 1, 2, 3 arm frost, magma or
// bounce for the next shots, the same key again goes back to paint, and the
// HUD shows the ball the next shot fires and the stock. A body is out when a share of it is painted (sim/rulesPaint.js),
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

const SPLASH = 1.7; // the marks are this many times a plain ball's
const SLOWED = 0.5; // share of the pace a slowed body keeps
const BOT_SPECIAL = 1 / 8; // share of a rival's shots that are a special ball, while it has some

export function createRuntime( o ) {

	const base = createTemple( o );
	let fx = null, view = null, bursts = null, all = [], bus = null, ember = 0;
	const rng = mulberry32( 311 ), status = new Map();

	const tell = ( p ) => { if ( p.local ) bus.emit( 'elementSelected', { playerId: p.id, element: p.element, stock: { ...p.stock } } ); };
	// A body comes in with plain paint armed and the few special balls of the start.
	const restock = ( p ) => { p.element = null; p.stock = { ...START_STOCK }; tell( p ); };

	return {

		...base,

		// A patch changes the floor under it: ice, magma, a bounce pad.
		ground( g, x, z ) { const s = fx?.surfaceAt( x, z ); return s ? { ...g, surface: s } : g; },

		async players( ctx ) {

			( { bus } = ctx );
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
			return { groundEffects: fx, elementGround: view };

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

		update( dt, live, t ) {

			base.update?.( dt, live, t );
			if ( live ) fx.update( dt, t, all.map( ( p ) => ( { id: p.id, pos: p.mover.state.pos, grounded: p.mover.state.mode === 'ground', alive: p.alive } ) ) );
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
				if ( shed && s === 'burning' ) { const at = p.mover.state.pos; bursts.burst( 'magma', { x: at.x, y: at.y + 1, z: at.z }, undefined, 3, 0.25 ); }

			}

		},

	};

}
