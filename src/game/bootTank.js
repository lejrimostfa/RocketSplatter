// The loading tank: a clear hopper that fills with paint balls as the game
// loads. Each ball is one share of the load (bootProgress.js gives the
// fraction). A new ball drops from the mouth and settles on the pile,
// row by row, so the level is the percentage. The number shows under it.
// Drawn on a 2D canvas in #boot, before three.js is loaded.
// Event bus: none. boot.js calls set( fraction ) and stop().

import { PAINTS } from './teams.js';

const W = 150, H = 210; // CSS pixels
const R = 8.5; // ball radius
const WALL = 6, TOP = 26, BOTTOM = H - 8; // inner tank, in CSS pixels
const G = 2200; // px/s², the fall
const FALLING = 4; // at most this many balls behind the level are still in the air
const colorOf = ( n ) => PAINTS[ ( n * 7 + 3 ) % PAINTS.length ];

const hex = ( c ) => '#' + c.toString( 16 ).padStart( 6, '0' );
const shade = ( c, k ) => `rgb(${ [ 16, 8, 0 ].map( ( s ) => Math.min( 255, Math.round( ( ( c >> s ) & 255 ) * k ) ) ).join( ',' ) })`;

/** Slots of a hex pile in the tank, bottom row first. */
function pileSlots() {

	const slots = [], left = WALL + R, right = W - WALL - R, dy = R * Math.sqrt( 3 );
	for ( let row = 0, y = BOTTOM - R; y > TOP + R; row ++, y -= dy ) {

		const odd = row % 2, xs = [];
		for ( let x = left + ( odd ? R : 0 ); x <= right + 0.01; x += 2 * R ) xs.push( x );
		// A row fills in a shuffled order, the same every load.
		xs.sort( ( a, b ) => Math.sin( a * 12.9898 + row * 78.233 ) - Math.sin( b * 12.9898 + row * 78.233 ) );
		for ( const x of xs ) slots.push( { x, y } );

	}

	return slots;

}

/**
 * @param {object} o
 * @param {HTMLElement} o.parent  where the tank and its number go
 * @returns {{ set( f: number ): void, stop(): void, capacity: number }}
 */
export function createBootTank( { parent } ) {

	const wrap = document.createElement( 'div' );
	wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;margin:6px 0';
	const canvas = document.createElement( 'canvas' ), dpr = Math.min( 2, devicePixelRatio || 1 );
	canvas.width = W * dpr; canvas.height = H * dpr;
	canvas.style.cssText = `width:${ W }px;height:${ H }px`;
	const pct = document.createElement( 'div' );
	pct.style.cssText = 'font:700 22px system-ui,sans-serif;color:#f7d21e;font-variant-numeric:tabular-nums';
	pct.textContent = '0 %';
	wrap.append( canvas, pct );
	parent.append( wrap );
	const g = canvas.getContext( '2d' );
	g.scale( dpr, dpr );

	const slots = pileSlots(), balls = [];
	let target = 0, last = performance.now(), raf = 0, n = 0;

	function ball( c, x, y ) {

		const grad = g.createRadialGradient( x - R * 0.35, y - R * 0.4, R * 0.15, x, y, R );
		grad.addColorStop( 0, shade( c, 1.35 ) );
		grad.addColorStop( 0.55, hex( c ) );
		grad.addColorStop( 1, shade( c, 0.55 ) );
		g.fillStyle = grad;
		g.beginPath(); g.arc( x, y, R, 0, Math.PI * 2 ); g.fill();

	}

	function glass() {

		// The body: thin walls, a faint tint, a highlight down the left side.
		const r = 14;
		g.beginPath();
		g.moveTo( 2, TOP - 6 ); g.lineTo( 2, H - 2 - r ); g.quadraticCurveTo( 2, H - 2, 2 + r, H - 2 );
		g.lineTo( W - 2 - r, H - 2 ); g.quadraticCurveTo( W - 2, H - 2, W - 2, H - 2 - r ); g.lineTo( W - 2, TOP - 6 );
		g.fillStyle = 'rgba(190,220,255,0.05)'; g.fill();
		g.strokeStyle = 'rgba(210,230,255,0.55)'; g.lineWidth = 2; g.stroke();
		g.fillStyle = 'rgba(255,255,255,0.13)';
		g.fillRect( 7, TOP + 4, 4, H - TOP - 22 );
		// The neck it pours through, and the lid ring.
		g.strokeStyle = 'rgba(210,230,255,0.45)';
		g.beginPath(); g.moveTo( W / 2 - 22, TOP - 6 ); g.lineTo( W / 2 - 22, 4 ); g.moveTo( W / 2 + 22, TOP - 6 ); g.lineTo( W / 2 + 22, 4 ); g.stroke();
		g.beginPath(); g.moveTo( 2, TOP - 6 ); g.lineTo( W / 2 - 22, TOP - 6 ); g.moveTo( W / 2 + 22, TOP - 6 ); g.lineTo( W - 2, TOP - 6 ); g.stroke();

	}

	function frame( now ) {

		const dt = Math.min( 0.05, ( now - last ) / 1000 );
		last = now;
		// One new ball per frame, from the neck, toward the next slot. Frames
		// are rare while shaders compile: a pile far behind takes its balls
		// at once, so the level always says the percentage.
		const want = Math.min( target, slots.length );
		while ( want - n > FALLING ) { const s = slots[ n ]; balls.push( { s, x: s.x, y: s.y, vy: 0, c: colorOf( n ), landed: true } ); n ++; }
		if ( n < want ) {

			const s = slots[ n ];
			balls.push( { s, x: W / 2 + ( ( n * 7 ) % 9 - 4 ), y: 2, vy: 0, c: colorOf( n ), landed: false } );
			n ++;

		}

		g.clearRect( 0, 0, W, H );
		for ( const b of balls ) {

			if ( ! b.landed ) {

				b.vy += G * dt; b.y += b.vy * dt;
				// Drift to the slot's column on the way down.
				b.x += ( b.s.x - b.x ) * Math.min( 1, dt * 9 );
				if ( b.y >= b.s.y ) { b.y = b.s.y; b.x = b.s.x; b.landed = true; }

			}

			ball( b.c, b.x, b.y );

		}

		glass();
		raf = requestAnimationFrame( frame );

	}

	raf = requestAnimationFrame( frame );
	return {
		capacity: slots.length,
		set( f ) {

			const p = Math.max( 0, Math.min( 1, f ) );
			target = Math.round( p * slots.length );
			pct.textContent = Math.floor( p * 100 ) + ' %';

		},
		stop() { cancelAnimationFrame( raf ); },
	};

}
