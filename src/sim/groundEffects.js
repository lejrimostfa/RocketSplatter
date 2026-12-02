// The ground part of the elements mode: a frost, magma or bounce ball that
// breaks on a floor leaves a patch that acts on whoever stands on it.
// Ice slides, magma burns, a bounce patch throws the body up. A magma ball on
// ice (or frost on magma) makes steam and clears both. Frost on water freezes
// it. The last patch laid wins where two overlap.
// Pure simulation: no three.js, no DOM. Deterministic for a given event stream.
// Bus: listens to paintballImpact, roundReset. Emits groundEffectStarted
// { id, kind, point, radius, until, t }, groundEffectEnded { id, reason },
// steamRaised { point, radius, t }, groundBurn { playerId, seconds },
// bouncePad { playerId, point, speed }.

import { ELEMENTS, isElement } from './elements.js';

export const GROUND_EFFECTS_DEFAULTS = {
	max: 48, // patches alive at once, the oldest goes first
	burnTick: 0.25, // s between two groundBurn events
	bounceSpeed: 7.5, // m/s up
	bounceCooldown: 0.35, // s between two throws of one body
	floorTol: 0.6, // m, a body is on a patch only within this height
	waterScale: 1.5, // a frozen water patch is this many times wider
};

const OPPOSITE = { frost: 'magma', magma: 'frost' };

export function createGroundEffects( { bus, params } = {} ) {

	const P = { ...GROUND_EFFECTS_DEFAULTS, ...params };
	let list = [], nextId = 1, now = 0;
	const burn = new Map(); // body id -> seconds not yet emitted
	const lastBounce = new Map(); // body id -> time of the last throw

	const inside = ( p, x, z ) => ( x - p.x ) ** 2 + ( z - p.z ) ** 2 < p.r * p.r;
	const drop = ( p, reason ) => {

		list = list.filter( ( q ) => q !== p );
		bus.emit( 'groundEffectEnded', { id: p.id, reason } );

	};
	// The newest live patch that holds the point (and the floor, when y is given).
	const top = ( x, z, y ) => {

		for ( let i = list.length - 1; i >= 0; i -- ) {

			const p = list[ i ];
			if ( inside( p, x, z ) && ( y === undefined || Math.abs( y - p.y ) < P.floorTol ) ) return p;

		}
		return null;

	};

	function onImpact( e ) {

		if ( ! isElement( e.kind ) || e.playerId != null || ! e.point ) return;
		const water = e.kind === 'frost' && e.surface === 'water';
		const floor = e.outcome === 'break' && e.normal && e.normal.y >= 0.6;
		if ( ! floor && ! water ) return;
		const el = ELEMENTS[ e.kind ];
		const r = el.groundRadius * ( water ? P.waterScale : 1 );
		const { x, y, z } = e.point;
		now = e.t ?? now;

		const hit = top( x, z, y );
		if ( hit && hit.kind === OPPOSITE[ e.kind ] ) {

			for ( const p of list.filter( ( q ) => q.kind === hit.kind && Math.hypot( q.x - x, q.z - z ) < r + q.r / 2 ) ) drop( p, 'steam' );
			bus.emit( 'steamRaised', { point: { x, y, z }, radius: r, t: e.t } );
			return;

		}

		for ( const p of list.filter( ( q ) => Math.abs( q.y - y ) < P.floorTol && Math.hypot( q.x - x, q.z - z ) < r ) ) drop( p, 'covered' );
		const patch = { id: nextId ++, kind: e.kind, x, z, y, r, until: e.t + el.groundLife, t0: e.t };
		list.push( patch );
		while ( list.length > P.max ) drop( list[ 0 ], 'covered' );
		bus.emit( 'groundEffectStarted', { id: patch.id, kind: patch.kind, point: { x, y, z }, radius: r, until: patch.until, t: e.t } );

	}

	function reset() {

		for ( const p of [ ...list ] ) drop( p, 'reset' );
		burn.clear();
		lastBounce.clear();

	}

	const offs = [ bus.on( 'paintballImpact', onImpact ), bus.on( 'roundReset', reset ) ];

	return {

		surfaceAt( x, z ) {

			for ( let i = list.length - 1; i >= 0; i -- ) if ( inside( list[ i ], x, z ) ) return ELEMENTS[ list[ i ].kind ].ground;
			return null;

		},

		kindAt( x, z ) {

			for ( let i = list.length - 1; i >= 0; i -- ) if ( inside( list[ i ], x, z ) ) return list[ i ].kind;
			return null;

		},

		update( dt, t, bodies ) {

			now = t;
			for ( const p of list.filter( ( q ) => t >= q.until ) ) drop( p, 'time' );
			for ( const b of bodies ) {

				if ( ! b.alive || ! b.grounded ) continue;
				const p = top( b.pos.x, b.pos.z, b.pos.y );
				if ( ! p ) continue;
				if ( p.kind === 'magma' ) {

					const s = ( burn.get( b.id ) ?? 0 ) + dt;
					if ( s >= P.burnTick ) {

						burn.set( b.id, 0 );
						bus.emit( 'groundBurn', { playerId: b.id, seconds: s } );

					} else burn.set( b.id, s );

				} else if ( p.kind === 'bounce' && t - ( lastBounce.get( b.id ) ?? - Infinity ) >= P.bounceCooldown ) {

					lastBounce.set( b.id, t );
					bus.emit( 'bouncePad', { playerId: b.id, point: { x: b.pos.x, y: p.y, z: b.pos.z }, speed: P.bounceSpeed } );

				}

			}

		},

		patches: () => list,
		reset,
		dispose() {

			for ( const off of offs ) off();

		},

	};

}
