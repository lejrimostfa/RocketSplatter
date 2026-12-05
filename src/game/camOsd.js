// The camera's data, top right, as a body camera burns it into its footage:
// a blinking REC, the unit, the date and the clock, then the mode line.
// Same words and place as the trailer (tools/trailer/assemble.py, osd).
// Event bus: listens to pausedChanged { paused }. Paused, the camera says
// STBY and the dot stops blinking. Nothing in the game writes to it directly.

const UNIT = 'RS-CAM 04', GPS = 'GPS 47.21N 6.02E';
const two = ( n ) => String( n ).padStart( 2, '0' );

// What the two lines say at a given moment. Pure, so it is tested without a page.
// now: a Date. height: the picture's height in pixels. The dot is lit half of each second.
export function osdLines( now, { height = 1080, recording = true } = {} ) {

	const date = `${ now.getFullYear() }-${ two( now.getMonth() + 1 ) }-${ two( now.getDate() ) }`;
	const clock = `${ two( now.getHours() ) }:${ two( now.getMinutes() ) }:${ two( now.getSeconds() ) }`;
	return {
		dot: recording ? now.getMilliseconds() < 500 : true,
		first: `${ recording ? 'REC' : 'STBY' }   ${ UNIT }   ${ date }  ${ clock }`,
		second: `BODY CAM ${ Math.round( height ) }P   ${ GPS }`,
	};

}

// parent: the HUD's root, so what hides the HUD hides this too.
// canvas: the game's picture, for its height.
export function createCamOsd( { bus, parent, canvas, now = () => new Date() } ) {

	const settings = { on: true };
	const root = document.createElement( 'div' );
	root.className = 'camosd';
	root.style.cssText = 'position:absolute;right:7%;top:6%;white-space:pre;text-align:left;font:700 clamp(13px,2.4vh,26px)/1.25 "DIN Condensed","Bahnschrift Condensed","Roboto Condensed","Arial Narrow",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.04em;color:rgba(240,240,235,.84);text-shadow:0 1px 3px rgba(0,0,0,.7)';
	root.innerHTML = '<i style="position:absolute;right:100%;top:.2em;width:.62em;height:.62em;margin-right:.45em;border-radius:50%"></i><div></div><div style="opacity:.7"></div>';
	// First in the HUD: the start screen and the banner draw over it.
	parent.insertBefore( root, parent.firstChild );
	const [ dot, first, second ] = root.children;

	let paused = false, shown = {};
	function refresh() {

		root.style.display = settings.on ? '' : 'none';
		if ( ! settings.on ) return;
		const l = osdLines( now(), { height: canvas?.height || 1080, recording: ! paused } );
		// The page is only touched when something changed: twice a second for the dot.
		if ( l.first !== shown.first ) first.textContent = l.first;
		if ( l.second !== shown.second ) second.textContent = l.second;
		if ( l.dot !== shown.dot || paused !== shown.paused ) { dot.style.background = paused ? 'rgba(200,200,195,.8)' : 'rgba(230,30,30,.9)'; dot.style.visibility = l.dot ? '' : 'hidden'; }
		shown = { ...l, paused };

	}

	const off = bus.on( 'pausedChanged', ( e ) => { paused = e.paused; refresh(); } );
	const timer = setInterval( refresh, 250 );
	refresh();

	return {
		root, settings, refresh,
		dispose() { off(); clearInterval( timer ); root.remove(); },
	};

}
