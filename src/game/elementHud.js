// The HUD of the elements mode. There is no health bar: a player is out when
// a share of his body (the threshold) is covered in paint. It shows:
//   bottom left    the local body, only for a few seconds after a hit: one
//                  figure in outline, arms out, in a circle and a square, with
//                  the painted cells in their real colours, and a bar of the
//                  painted share up to the threshold (maths in game/bodyChart.js)
//   bottom centre  the balls: plain paint, then the three special ones with their key
//                  (1, 2, 3) and how many are left. The armed one is lit
//   by the dot     a disc of the colour the next shot fires, and its name when special
//   centre         the status line (FROZEN 1.4) counting down, and a screen tint
// DOM only, one container, pointer-events none. Nothing is touched at import.
// Bus: listens to bodyChanged, statusChanged, gravityChanged, elementSelected,
// playerRespawned, roundReset. Emits nothing.

import { ELEMENTS, PLAIN } from '../sim/elements.js';
import { chartCells, chartOutline, FRAME } from './bodyChart.js';

const W = 150, H = 150; // CSS px of the drawing
const SHOWN = 3000; // ms the body stays on screen after a hit
const FONT = 'font-family:system-ui,sans-serif;text-shadow:0 1px 4px #000;color:#f4e8c8';
const NAMES = { frozen: 'FROZEN', slowed: 'SLOWED', burning: 'BURNING' };
const TINT = {
	frozen: 'radial-gradient(ellipse at center, rgba(120,200,255,0) 35%, rgba(120,200,255,.5) 100%)',
	slowed: 'radial-gradient(ellipse at center, rgba(120,200,255,0) 45%, rgba(120,200,255,.2) 100%)',
	burning: 'radial-gradient(ellipse at center, rgba(255,120,30,0) 35%, rgba(255,110,20,.42) 100%)',
};
const hex = ( n ) => '#' + ( n & 0xffffff ).toString( 16 ).padStart( 6, '0' );
// White at 0, red at 1.
const fillColor = ( t ) => { const g = Math.round( 255 * ( 1 - t ) ); return `rgb(255,${ g },${ g })`; };

export function createElementHud( { bus, localId, root = document.body } ) {

	const element = document.createElement( 'div' );
	element.id = 'elementHud';
	element.style.cssText = 'position:fixed;inset:0;pointer-events:none;' + FONT;
	// One chip per ball: plain paint first, then the special balls with their key and how many are left.
	const chip = ( kind, key, name, color ) => `<div data-kind="${ kind }" style="display:flex;align-items:center;gap:6px;padding:5px 10px;border-radius:6px;border:2px solid transparent;background:rgba(0,0,0,.4);opacity:.55;font-size:13px">${ key ? `<b>${ key }</b>` : '' }<span>${ name }</span><i style="width:10px;height:10px;border-radius:50%;background:${ hex( color ) }"></i><em style="font-style:normal;font-weight:700"></em></div>`;
	const chips = chip( 'paint', '', PLAIN.name, PLAIN.color ) + Object.keys( ELEMENTS ).map( ( kind ) => chip( kind, ELEMENTS[ kind ].key, ELEMENTS[ kind ].name, ELEMENTS[ kind ].color ) ).join( '' );
	const canvas = `<canvas width="${ W }" height="${ H }" style="width:${ W }px;height:${ H }px"></canvas>`;
	element.innerHTML = `
		<div class="tint" style="position:absolute;inset:0;opacity:0;transition:opacity .2s"></div>
		<div class="body" style="position:absolute;left:2.5%;bottom:24%;padding:8px;border-radius:6px;background:rgba(0,0,0,.45);opacity:0;transition:opacity .35s">
			${ canvas }
			<div style="margin-top:6px;height:10px;border-radius:3px;background:rgba(255,255,255,.15);position:relative;overflow:hidden">
				<div class="fill" style="height:100%;width:0"></div>
				<div class="mark" style="position:absolute;top:0;bottom:0;width:2px;background:#fff;right:0"></div>
			</div>
			<div class="pct" style="margin-top:3px;font-size:12px;text-align:center">0 % / 20 %</div>
		</div>
		<div class="chips" style="position:absolute;left:0;right:0;bottom:4%;display:flex;justify-content:center;gap:10px">${ chips }</div>
		<div class="next" style="position:absolute;left:calc(50% + 26px);top:calc(50% + 14px);display:flex;align-items:center;gap:6px;font-size:12px;text-shadow:0 1px 4px #000"><i style="width:14px;height:14px;border-radius:50%;border:2px solid rgba(255,255,255,.85)"></i><span></span></div>
		<div class="grav" style="display:none;position:absolute;left:50%;top:64%;transform:translateX(-50%);font-size:18px;font-weight:700;letter-spacing:.06em;color:#c9a8ff"></div>
		<div class="status" style="display:none;position:absolute;left:50%;top:58%;transform:translateX(-50%);font-size:22px;font-weight:700;letter-spacing:.06em"></div>`;
	root.appendChild( element );

	const q = ( c ) => element.querySelector( c );
	const canvasEl = q( 'canvas' ), bodyEl = q( '.body' );
	const fill = q( '.fill' ), mark = q( '.mark' ), pct = q( '.pct' ), tint = q( '.tint' ), statusEl = q( '.status' );
	const dpr = Math.max( 1, globalThis.devicePixelRatio || 1 );
	canvasEl.width = Math.round( W * dpr ); canvasEl.height = Math.round( H * dpr );

	let last = null; // the last bodyChanged of the local player
	const trace = ( g, points ) => { g.moveTo( points[ 0 ][ 0 ] * W, points[ 0 ][ 1 ] * H ); for ( let i = 1; i < points.length; i ++ ) g.lineTo( points[ i ][ 0 ] * W, points[ i ][ 1 ] * H ); g.closePath(); };

	function drawBody() {

		const fraction = last?.fraction ?? 0, threshold = last?.threshold || 0.2;
		const g = canvasEl.getContext( '2d' );
		if ( g ) {

			g.setTransform( canvasEl.width / W, 0, 0, canvasEl.height / H, 0, 0 );
			g.clearRect( 0, 0, W, H );
			// The circle and the square, faint.
			const { circle, square } = FRAME;
			g.strokeStyle = 'rgba(230,230,230,.3)'; g.lineWidth = 1;
			g.strokeRect( square.x * W, square.y * H, square.w * W, square.h * H );
			g.beginPath(); g.arc( circle.x * W, circle.y * H, circle.r * W, 0, 2 * Math.PI ); g.stroke();
			// The body is the union of its parts. Stroked thick then emptied: only the outer line is left.
			const body = () => { g.beginPath(); for ( const o of chartOutline() ) trace( g, o.points ); };
			g.strokeStyle = 'rgba(244,232,200,.95)'; g.lineWidth = 3; g.lineJoin = 'round';
			body(); g.stroke();
			g.globalCompositeOperation = 'destination-out'; g.fill(); g.globalCompositeOperation = 'source-over';
			// The paint, kept inside the line.
			if ( last?.parts ) {

				g.save(); body(); g.clip();
				for ( const c of chartCells( last.parts ) ) { g.fillStyle = g.strokeStyle = hex( c.color ); g.lineWidth = 0.6; g.beginPath(); trace( g, c.points ); g.fill(); g.stroke(); }
				g.restore();

			}

		}

		const t = Math.min( 1, fraction / threshold );
		fill.style.width = ( t * 100 ) + '%';
		fill.style.background = fillColor( t );
		pct.textContent = `${ Math.round( fraction * 100 ) } % / ${ Math.round( threshold * 100 ) } %`;

	}

	// The body comes up when more of it is painted, and goes after a few seconds.
	let hideTimer = 0, shownFraction = 0;
	function hideBody() { if ( hideTimer ) clearTimeout( hideTimer ); hideTimer = 0; bodyEl.style.opacity = '0'; }
	function bodyChanged( e ) {

		last = e;
		drawBody();
		if ( e.fraction > shownFraction + 1e-6 ) { bodyEl.style.opacity = '1'; if ( hideTimer ) clearTimeout( hideTimer ); hideTimer = setTimeout( hideBody, SHOWN ); }
		shownFraction = e.fraction;

	}

	// The ball the next shot fires (null: plain paint), and the special balls left.
	const next = q( '.next' );
	function select( kind, stock = {} ) {

		const armed = kind ?? 'paint', color = hex( ELEMENTS[ armed ]?.color ?? PLAIN.color );
		for ( const c of element.querySelectorAll( '.chips > div' ) ) {

			const k = c.dataset.kind, on = k === armed, left = stock[ k ];
			if ( k !== 'paint' ) c.lastChild.textContent = 'x' + ( left ?? 0 );
			c.style.opacity = on ? '1' : left === 0 ? '.28' : '.6';
			c.style.borderColor = on ? color : 'transparent';
			c.style.background = on ? 'rgba(0,0,0,.65)' : 'rgba(0,0,0,.4)';

		}

		next.firstChild.style.background = color;
		next.lastChild.textContent = kind ? `${ ELEMENTS[ kind ].name } x${ stock[ kind ] ?? 0 }` : '';

	}

	// Status: counts down from `seconds` on the animation frame clock.
	let status = null, endAt = 0, raf = 0;
	function showStatus() {

		const left = ( endAt - performance.now() ) / 1000;
		if ( ! status || left <= 0 ) { clearStatus(); return; }
		statusEl.textContent = `${ NAMES[ status ] ?? status.toUpperCase() } ${ left.toFixed( 1 ) }`;
		raf = requestAnimationFrame( showStatus );

	}

	function clearStatus() {

		status = null;
		if ( raf ) cancelAnimationFrame( raf );
		raf = 0;
		statusEl.style.display = 'none';
		tint.style.opacity = '0';

	}

	// Gravity inverted by a ball: its own line, counted down the same way.
	const gravEl = q( '.grav' );
	let gravEnd = 0, gravRaf = 0;
	function showGrav() {

		const left = ( gravEnd - performance.now() ) / 1000;
		gravRaf = 0;
		if ( left <= 0 ) { gravEl.style.display = 'none'; return; }
		gravEl.style.display = 'block';
		gravEl.textContent = `GRAVITY INVERTED ${ left.toFixed( 1 ) }`;
		gravRaf = requestAnimationFrame( showGrav );

	}

	function setGrav( seconds ) {

		if ( gravRaf ) cancelAnimationFrame( gravRaf );
		gravEnd = performance.now() + Math.max( 0, seconds ) * 1000;
		showGrav();

	}

	const offs = [
		bus.on( 'gravityChanged', ( e ) => { if ( e.playerId === localId ) setGrav( e.inverted ? e.seconds : 0 ); } ),
		bus.on( 'bodyChanged', ( e ) => { if ( e.playerId === localId ) bodyChanged( e ); } ),
		bus.on( 'elementSelected', ( e ) => { if ( e.playerId === localId ) select( e.element, e.stock ); } ),
		bus.on( 'statusChanged', ( e ) => {

			if ( e.playerId !== localId ) return;
			clearStatus();
			if ( ! e.status || ! ( e.seconds > 0 ) ) return;
			status = e.status;
			endAt = performance.now() + e.seconds * 1000;
			statusEl.style.display = 'block';
			tint.style.background = TINT[ status ] ?? TINT.slowed;
			tint.style.opacity = '1';
			showStatus();

		} ),
		bus.on( 'playerRespawned', ( e ) => { if ( e.playerId === localId ) { clearStatus(); hideBody(); } } ),
		bus.on( 'roundReset', () => { clearStatus(); hideBody(); } ),
	];

	// The fill is relative to the threshold, so the mark is the right end of the bar.
	drawBody();
	select( null );

	return {
		element,
		dispose() {

			for ( const off of offs ) if ( typeof off === 'function' ) off();
			clearStatus(); setGrav( 0 ); hideBody();
			element.remove();

		},
	};

}
