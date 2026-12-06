// The camera's data, top right, as a body camera burns it into its footage, and what the
// player needs to read in play, in the same block:
//   REC (blinking), the unit, the date and the clock    as in the trailer (tools/trailer/assemble.py, osd)
//   T+ the time played in the round, the time left on the match clock, the frames a second
//   the scores, best first, the local player in yellow
//   BODY CAM and the picture's height, the GPS
//   under the block, the body (bodyChart.js), only while the local player has just been hit
// It only listens to the bus. Nothing in the game writes to it directly:
//   pausedChanged              REC becomes STBY, the dot stops blinking, T+ stops
//   roundStarted, roundEnded, roundReset   T+ starts, stops, goes back to zero
//   frameRate { fps }          from main.js, twice a second
//   matchClock, scoreUpdated, territoryScore, rangeScoreChanged   the time left and the scores
//   bodyChanged                elements: the painted cells and the share, shown 3 s after each hit
//   hitAdjudicated, playerEliminated   the other modes: the part that was hit, 6 s, or until the body is back when he is out
//   playerRespawned            the body goes
// While it is on it hides the panels that said the same: the HUD's score board, the
// elements HUD's body, and the scores and the clock over the territory map. Turned off (Settings, Camera), they come back.

import { osdLines, createElapsed, scoreRows, hitParts } from './camOsdText.js';
import { drawBodyChart } from './bodyChartDraw.js';
import { PART } from './hud.js';

const SIZE = 118; // CSS px of the body's drawing
const SHOWN_SIZE = `min(${ SIZE }px,11vh)`; // on screen it follows the picture's height, so it ends above the elimination banner
const SHOWN = 3000; // ms the body stays after a hit in the elements mode
const HIT_SHOWN = 6000; // ms it stays after a hit that scored on the local player
const YELLOW = '#ffe36a';

// parent: the HUD's root, so what hides the HUD hides this too. canvas: the game's picture, for its height.
// mine: the ids whose score is the local player's (his own, and his team's).
export function createCamOsd( { bus, parent, canvas, localId, mine = [ localId ], names = {}, now = () => new Date(), ms = () => performance.now() } ) {

	const settings = { on: true };
	const root = document.createElement( 'div' );
	root.className = 'camosd';
	root.style.cssText = 'position:absolute;right:7%;top:6%;white-space:pre;text-align:left;font:700 clamp(13px,2.4vh,26px)/1.25 "DIN Condensed","Bahnschrift Condensed","Roboto Condensed","Arial Narrow",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.04em;color:rgba(240,240,235,.84);text-shadow:0 0 3px rgba(0,0,0,.9),0 1px 4px rgba(0,0,0,.8)';
	root.innerHTML = `<i style="position:absolute;right:100%;top:.2em;width:.62em;height:.62em;margin-right:.45em;border-radius:50%"></i><div></div><div></div><div class="scores" style="text-transform:uppercase"></div><div style="opacity:.7"></div><div class="hurt" style="display:none;width:${ SHOWN_SIZE };margin:.5em 0 0 auto;text-align:center"><canvas style="display:block;width:${ SHOWN_SIZE };height:${ SHOWN_SIZE }"></canvas><div style="font-size:.8em"></div></div>`;
	// First in the HUD: the start screen and the banner draw over it.
	parent.insertBefore( root, parent.firstChild );
	const [ dot, first, data, scoresEl, cam, hurt ] = root.children;
	const chart = hurt.children[ 0 ], caption = hurt.children[ 1 ];
	const dpr = Math.max( 1, globalThis.devicePixelRatio || 1 );
	chart.width = chart.height = Math.round( SIZE * dpr );

	const elapsed = createElapsed();
	let paused = false, left = null, fps = null, shown = {};

	function refresh() {

		root.style.display = settings.on ? '' : 'none';
		// The panels that say the same are hidden while this is on. They may be made after this one.
		const board = parent.querySelector( '.board' ), body = document.querySelector( '#elementHud .body' ), feed = parent.querySelector( '.feed' );
		if ( board && settings.on ) board.style.visibility = 'hidden'; else if ( board && shown.on ) board.style.visibility = '';
		if ( body ) body.style.display = settings.on ? 'none' : '';
		for ( const h of document.querySelectorAll( '#territoryMap .head' ) ) h.style.display = settings.on ? 'none' : 'flex';
		// The feed of the HUD starts under the block, however many lines it has.
		const bottom = settings.on ? Math.round( root.offsetTop + root.offsetHeight + 10 ) : 0;
		if ( feed && bottom !== shown.bottom ) feed.style.top = bottom ? bottom + 'px' : '';
		shown.on = settings.on; shown.bottom = bottom;
		if ( ! settings.on ) return;
		const l = osdLines( now(), { height: canvas?.height || 1080, recording: ! paused, elapsed: elapsed.seconds( ms() ), left, fps } );
		// The page is only touched when something changed.
		if ( l.first !== shown.first ) first.textContent = l.first;
		if ( l.data !== shown.data ) data.textContent = l.data;
		if ( l.cam !== shown.cam ) cam.textContent = l.cam;
		if ( l.dot !== shown.dot || paused !== shown.paused ) { dot.style.background = paused ? 'rgba(200,200,195,.8)' : 'rgba(230,30,30,.9)'; dot.style.visibility = l.dot ? '' : 'hidden'; }
		Object.assign( shown, l, { paused } );

	}

	const name = ( id ) => names[ id ] ?? id;
	function showScores( rows ) {

		scoresEl.replaceChildren( ...rows.flatMap( ( r, i ) => { const s = document.createElement( 'span' ); s.textContent = `${ r.label }: ${ r.n }`; if ( r.local ) s.style.color = YELLOW; return i ? [ i % 3 ? '   ' : '\n', s ] : [ s ]; } ) ); // three a line: six fighters would run off the screen
		refresh();

	}

	// The body: drawn at each hit, then left on screen for a while, or until the player is back.
	let hideTimer = 0, painted = false, share = 0;
	function hideHurt() { if ( hideTimer ) clearTimeout( hideTimer ); hideTimer = 0; hurt.style.display = 'none'; refresh(); }
	function showHurt( parts, text, forMs ) {

		const g = chart.getContext( '2d' );
		if ( g ) { g.setTransform( chart.width / SIZE, 0, 0, chart.height / SIZE, 0, 0 ); drawBodyChart( g, SIZE, SIZE, parts, { line: 'rgba(240,240,235,.9)' } ); }
		caption.textContent = text;
		if ( forMs === 0 ) return; // drawn, not shown: the paint did not grow
		hurt.style.display = 'block';
		refresh(); // the feed moves under it
		if ( hideTimer ) clearTimeout( hideTimer );
		hideTimer = forMs ? setTimeout( hideHurt, forMs ) : 0;

	}

	// A single hit that counts (match, supermarket): the part that was hit. forMs null: it stays until the body is back in play.
	const struck = ( bodyPart, forMs ) => { if ( ! painted ) showHurt( hitParts( bodyPart ), `HIT: ${ ( PART[ bodyPart ] ?? bodyPart ?? '' ).toUpperCase() }`, forMs ); };

	const offs = [
		bus.on( 'pausedChanged', ( e ) => { paused = e.paused; if ( paused ) elapsed.pause( ms() ); else elapsed.resume( ms() ); refresh(); } ),
		bus.on( 'roundStarted', () => { elapsed.start( ms() ); refresh(); } ),
		bus.on( 'roundEnded', () => elapsed.stop( ms() ) ),
		bus.on( 'roundReset', () => { elapsed.reset(); left = null; share = 0; hideHurt(); refresh(); } ),
		bus.on( 'frameRate', ( e ) => { fps = e.fps; } ),
		bus.on( 'matchClock', ( e ) => { left = e.left; refresh(); } ),
		bus.on( 'scoreUpdated', ( e ) => showScores( scoreRows( e.scores, name, mine ) ) ),
		bus.on( 'territoryScore', ( e ) => showScores( scoreRows( e.scores, name, mine ) ) ),
		bus.on( 'rangeScoreChanged', ( e ) => showScores( [ { label: 'Boards down', n: e.down, local: false } ] ) ),
		bus.on( 'bodyChanged', ( e ) => {

			if ( e.playerId !== localId ) return;
			painted = true;
			showHurt( e.parts, `PAINT ${ Math.round( e.fraction * 100 ) } % / ${ Math.round( ( e.threshold || 0.2 ) * 100 ) } %`, e.fraction > share + 1e-6 ? SHOWN : 0 );
			share = e.fraction;

		} ),
		bus.on( 'hitAdjudicated', ( e ) => { if ( e.valid && e.victimId === localId ) struck( e.bodyPart, HIT_SHOWN ); } ),
		bus.on( 'playerEliminated', ( e ) => { if ( e.playerId === localId ) struck( e.bodyPart, null ); } ),
		bus.on( 'playerRespawned', ( e ) => { if ( e.playerId === localId ) hideHurt(); } ),
	];
	const timer = setInterval( refresh, 250 );
	refresh();

	return {
		root, settings, refresh,
		dispose() { offs.forEach( ( o ) => o() ); clearInterval( timer ); hideHurt(); root.remove(); },
	};

}
