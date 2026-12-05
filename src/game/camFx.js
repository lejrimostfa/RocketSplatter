// The interface seen through the body camera's screen. Everything drawn over the picture
// (the HUD, the camera's data, the elements HUD, the territory map) gets:
//   pixels      a mosaic of 3 px cells mixed into the text, through one SVG filter
//   a fringe    a red and a cyan ghost on each side, wider on the panels near the left and
//               right edges of the screen than in the middle, as a lens splits colours
//   a glitch    every few seconds, and when the local player is hit, the interface jumps
//               sideways for a moment and its fringe widens
// It is all CSS on the interface's own elements: the game's picture is not touched, and
// nothing is redrawn between two glitches.
// Event bus: listens to hitAdjudicated and playerEliminated (a glitch when the local player
// is hit). Emits nothing.
// settings.amount: 0 turns it all off, 1 is the default, 1.5 the most.
// The mosaic is for Chromium only: Safari drops an element under an SVG filter each time
// its text changes, so the whole interface blinked there. Elsewhere: the fringe and the glitch.

const R = '#hud > .camosd, #hud > .feed, #hud > .ammo';
const L = '#hud > .stats, #hud > .board, #hud > .stand, #territoryMap';
const C = '#hud > .top, #hud > .score, #hud > .keys, #hud > .notice, #hud > .vault, #hud > .crawl, #hud > .eye, #hud > .banner, #elementHud > .balls, #elementHud > .status, #elementHud > .grav, #elementHud > .body';

// What an amount gives. Pure, so it is tested without a page.
// edge, centre: the fringe's offset in px. mix: the share of the mosaic in the text, 0..1.
// jolt: the widest sideways jump of a glitch, in px.
export function fxValues( amount ) {

	const k = Math.max( 0, Math.min( 1.5, amount ) );
	return { on: k > 0, edge: + ( 1.1 * k ).toFixed( 2 ), centre: + ( 0.45 * k ).toFixed( 2 ), mix: + Math.min( 0.6, 0.32 * k ).toFixed( 2 ), jolt: + ( 5 * k ).toFixed( 1 ) };

}

// One glitch from two random numbers in 0..1: its jump in px (never under 40 % of the widest,
// to either side) and how long it lasts in ms.
export function joltOf( a, b, widest ) {

	const side = a < 0.5 ? - 1 : 1, size = 0.4 + 0.6 * Math.abs( a * 2 - 1 );
	return { x: + ( side * size * widest ).toFixed( 1 ), ms: Math.round( 70 + 110 * b ) };

}

// Whether the browser draws an SVG filter over changing HTML text without dropping it.
export function mosaicSupported( nav = globalThis.navigator ) {

	if ( nav?.userAgentData?.brands ) return nav.userAgentData.brands.some( ( b ) => b.brand === 'Chromium' );
	return /Chrome\//.test( nav?.userAgent ?? '' );

}

export function createCamFx( { bus, localId, amount = 1, random = Math.random, mosaic = mosaicSupported() } ) {

	const settings = { amount };
	const fringe = ( v, sign ) => `drop-shadow(calc(${ sign } * var(--camfx-${ v })) 0 0 rgba(255,40,70,.55)) drop-shadow(calc(${ - sign } * var(--camfx-${ v })) 0 0 rgba(40,210,255,.55))`;
	const pixels = mosaic ? 'url(#camfx-pixels) ' : '';
	const style = document.createElement( 'style' );
	style.textContent = `
		body.camfx :is(${ R }) { filter: ${ pixels }${ fringe( 'edge', 1 ) }; }
		body.camfx :is(${ L }) { filter: ${ pixels }${ fringe( 'edge', - 1 ) }; }
		body.camfx :is(${ C }) { filter: ${ pixels }${ fringe( 'centre', 1 ) }; }
		body.camfx.camfx-jolt :is(${ R }, ${ L }, ${ C }) { translate: var(--camfx-x) 0; }`;
	document.head.appendChild( style );
	// The mosaic: one pixel kept in each 3 px cell, spread over the cell, then mixed with the sharp text.
	const holder = document.createElement( 'div' );
	holder.innerHTML = `<svg width="0" height="0" style="position:absolute"><filter id="camfx-pixels" x="-15%" y="-30%" width="130%" height="160%" color-interpolation-filters="sRGB">
		<feFlood x="1" y="1" width="1" height="1"/><feComposite width="3" height="3"/><feTile result="grid"/>
		<feComposite in="SourceGraphic" in2="grid" operator="in"/><feMorphology operator="dilate" radius="1" result="cells"/>
		<feComposite class="mix" in="cells" in2="SourceGraphic" operator="arithmetic" k1="0" k2="0" k3="1" k4="0"/></filter></svg>`;
	const svg = holder.firstChild, mix = svg.querySelector( '.mix' );
	document.body.appendChild( svg );

	let values = fxValues( settings.amount ), joltTimer = 0, nextTimer = 0;
	const fringes = ( wide ) => { document.body.style.setProperty( '--camfx-edge', values.edge * wide + 'px' ); document.body.style.setProperty( '--camfx-centre', values.centre * wide + 'px' ); };

	function jolt() {

		if ( ! values.on ) return;
		const j = joltOf( random(), random(), values.jolt );
		document.body.style.setProperty( '--camfx-x', j.x + 'px' );
		document.body.classList.add( 'camfx-jolt' );
		fringes( 3 );
		clearTimeout( joltTimer );
		joltTimer = setTimeout( () => { document.body.classList.remove( 'camfx-jolt' ); fringes( 1 ); }, j.ms );

	}

	// A glitch by itself every 3 to 9 s.
	function schedule() { clearTimeout( nextTimer ); nextTimer = setTimeout( () => { jolt(); schedule(); }, 3000 + 6000 * random() ); }

	function apply() {

		values = fxValues( settings.amount );
		document.body.classList.toggle( 'camfx', values.on );
		mix.setAttribute( 'k2', values.mix ); mix.setAttribute( 'k3', 1 - values.mix );
		fringes( 1 );

	}

	const offs = [
		bus.on( 'hitAdjudicated', ( e ) => { if ( e.valid && e.victimId === localId ) jolt(); } ),
		bus.on( 'playerEliminated', ( e ) => { if ( e.playerId === localId ) jolt(); } ),
	];
	apply();
	schedule();

	return {
		settings, apply, jolt,
		dispose() { offs.forEach( ( o ) => o() ); clearTimeout( joltTimer ); clearTimeout( nextTimer ); document.body.classList.remove( 'camfx', 'camfx-jolt' ); style.remove(); svg.remove(); },
	};

}
