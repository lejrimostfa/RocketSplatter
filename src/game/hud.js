// The HUD: as little as possible, and no doubt about an elimination.
// It only listens to the bus. Nothing in the game writes to it directly.
//   roundStarting, roundStarted, roundEnded, roundReset   the top line
//   hitAdjudicated     a short line for the shooter (hit, or bounce: no hit)
//   playerEliminated   a full-width banner for the local player, a short
//                      line for the others
//   points mode (sim/rulesPoints.js): scoreUpdated and matchClock fill the
//   board at the top right; respawnClock, playerRespawned, playerJailed,
//   cellClock and playerReleased drive the banner for the local player;
//   staffNoticed (levels/staff.js): a line when a staff member sees him;
//   civilianHit (levels/life.js): a line when he hits a civilian;
//   staffHit (levels/staff.js): a line when he hits a staff member
//   vaultHintChanged   "Space: vault", in the yellow of the bumpers
//   crawlHintChanged   "Hold C: lie down to crawl under", same place

// The body's parts in words. Also read by the camera's data (camOsd.js).
export const PART = { head: 'head', mask: 'mask', torso: 'torso', pack: 'pack', armL: 'left arm', armR: 'right arm', legL: 'left leg', legR: 'right leg', marker: 'marker' };

export function createHud( { bus, localId, names = {}, mode = 'match' } ) {

	// The other modes are on the title screen (index.html), one click away.
	// The page reloads: the place is built at load.
	const href = location.pathname;
	const WHAT = { match: 'Match against two rivals. Click to play', range: 'Target range. Click to start', village: 'SPLAT! The village street. Click to walk in', elements: 'Elements, in the temple, three against three. Stand 5 s alone on a point (A to E) to take it: a point per second for each one held, five for a rival put out. The map, top left, shows who holds what. No reload: walk over the glowing reservoirs to take their balls. Pink is paint. Blue frost, red magma, green bounce and violet gravity are rare. Out at 20 % of the body painted. Click to play', supermarket: 'Supermarket: every player for himself, five minutes, a point per hit. Click to play', training: 'Training course. One stand per move: do what the panel says and the gate opens. K skips a stand. Click to start' };
	const link = `<a href="${ href }" style="pointer-events:auto;color:#ffe36a;font-size:15px">Back to the title screen: match, target range, SPLAT!</a>`;
	const cm = ( m ) => ( m * 100 ).toFixed( m < 0.1 ? 1 : 0 ) + ' cm';

	const root = document.createElement( 'div' );
	root.id = 'hud';
	root.innerHTML = `
		<div class="top"></div>
		<div class="feed"></div>
		<div class="dot"></div>
		<div class="banner"></div>
		<div class="stats"></div>
		<div class="notice" style="display:none;position:absolute;left:50%;top:56px;transform:translateX(-50%);max-width:min(560px,86vw);padding:8px 12px;border-radius:6px;background:rgba(0,0,0,.6);color:#f4e8c8;font:13px/1.4 system-ui,sans-serif;text-align:center"></div>
		<div class="score" style="position:absolute;left:0;right:0;top:9%;text-align:center;font-size:13px;text-shadow:0 1px 5px #000"></div>
		<div class="keys" style="position:absolute;left:0;right:0;bottom:3%;text-align:center;font-size:12px;opacity:.75;text-shadow:0 1px 4px #000">Right mouse or G: sight along the marker. C: crouch, hold it 1 s to lie down. Press again or run to get up. Q E: lean (A E on AZERTY). R: reload. Escape: menu</div>
		<div class="vault" style="display:none;position:absolute;left:50%;top:60%;transform:translateX(-50%);padding:4px 10px;border-radius:4px;background:rgba(232,180,25,.85);color:#1b1404;font:600 13px system-ui,sans-serif">Space: vault</div>
		<div class="crawl" style="display:none;position:absolute;left:50%;top:60%;transform:translateX(-50%);padding:4px 10px;border-radius:4px;background:rgba(232,180,25,.85);color:#1b1404;font:600 13px system-ui,sans-serif">Hold C: lie down to crawl under</div>
		<div class="eye" style="display:none;position:absolute;left:50%;top:calc(9% + 22px);transform:translateX(-50%);width:54px;height:30px"></div>
		<div class="board" style="display:none;position:absolute;left:2.5%;top:6%;min-width:150px;padding:8px 12px;border-radius:6px;background:rgba(0,0,0,.45);font:13px/1.6 system-ui,sans-serif;text-shadow:0 1px 3px #000"></div>
		<div class="stand" style="display:none;position:absolute;left:2.5%;top:6%;width:min(330px,40vw);padding:10px 14px;border-radius:6px;background:rgba(0,0,0,.55);font:14px/1.45 system-ui,sans-serif;text-shadow:0 1px 3px #000"><small style="opacity:.7"></small><br><b style="font-size:17px;color:#ffe36a"></b><div></div></div>
		<div class="ammo" style="position:absolute;right:7%;bottom:9%;text-align:right;font-size:15px;text-shadow:0 1px 5px #000"></div>
		<div class="start"><b>RocketSplatter</b><span>${ WHAT[ mode ] ?? WHAT.match }</span>${ link }
			<small>W A S D move (Z Q S D on AZERTY), Shift sprint, C crouch, C held 1 s prone (press again or run to get up), Q E lean<br>C during a sprint slide, Space vault, climb or jump (a sprint vaults by itself), forward on a ladder to go up, left mouse fire, right mouse or G sight along the marker<br>R reload, Escape pause menu (new round, settings, change mode). The visor wipes itself when you stand still${ mode === 'village' ? '<br>B paint or soap. Soap cleans a mark and makes the ground slippery' : '' }</small></div>`;
	document.body.appendChild( root );
	const q = ( c ) => root.querySelector( c );
	const top = q( '.top' ), feed = q( '.feed' ), banner = q( '.banner' ), stats = q( '.stats' ), start = q( '.start' );
	const name = ( id ) => names[ id ] ?? id;

	function line( text, cls = '' ) {

		const el = document.createElement( 'div' );
		el.className = cls;
		el.textContent = text;
		feed.prepend( el );
		setTimeout( () => el.remove(), 5000 );
		while ( feed.children.length > 4 ) feed.lastChild.remove();

	}

	const score = q( '.score' ), ammo = q( '.ammo' ), eye = q( '.eye' ), board = q( '.board' );
	// Points mode: the scores, best first, the local player in yellow, and the time left on top.
	let points = null, matchLeft = null;
	const showBoard = () => {

		if ( ! points ) return;
		const rows = Object.entries( points ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] );
		board.style.display = 'block';
		board.innerHTML = ( matchLeft != null ? `<div style="text-align:center;font-size:17px;font-weight:600">${ clock( matchLeft ) }</div>` : '' )
			+ rows.map( ( [ id, n ] ) => `<div style="display:flex;justify-content:space-between;gap:18px${ id === localId ? ';color:#ffe36a' : '' }"><span>${ name( id ) }</span><b>${ n }</b></div>` ).join( '' );

	};
	const say = ( title, text, background = '' ) => { banner.innerHTML = `<b>${ title }</b><span>${ text }</span>`; banner.className = 'banner on'; banner.style.background = background; };
	const CELL_BG = 'rgba(30, 70, 140, .88)';
	let caughtBy = '';
	// SPLAT!: an eye says what the adults know (awareness.js). Shut and grey:
	// nothing. Half open and yellow: he suspects. Wide open and red: he sees you.
	const EYES = {
		unaware: '<svg viewBox="0 0 54 30" width="54" height="30"><path d="M5 15 Q27 27 49 15" fill="none" stroke="#c8c8c8" stroke-width="3.5" stroke-linecap="round"/></svg>',
		suspicious: '<svg viewBox="0 0 54 30" width="54" height="30"><path d="M5 17 Q27 5 49 17 Q27 27 5 17Z" fill="rgba(0,0,0,.45)" stroke="#ffd23a" stroke-width="3.5"/><circle cx="27" cy="18" r="5" fill="#ffd23a"/></svg>',
		seen: '<svg viewBox="0 0 54 30" width="54" height="30"><path d="M3 15 Q27 -6 51 15 Q27 36 3 15Z" fill="rgba(0,0,0,.45)" stroke="#ff3b2f" stroke-width="4"/><circle cx="27" cy="15" r="8" fill="#ff3b2f"/></svg>',
	};
	const showEye = ( level ) => { eye.innerHTML = EYES[ level ] ?? EYES.unaware; eye.title = level; };
	// Several adults keep the street: the eye shows the one who knows most.
	const RANK = { unaware: 0, suspicious: 1, seen: 2 }, levels = {};
	const worstLevel = () => Object.values( levels ).reduce( ( a, l ) => ( RANK[ l ] > RANK[ a ] ? l : a ), 'unaware' );
	if ( mode === 'village' ) { eye.style.display = ''; showEye( 'unaware' ); }
	// The paint carried (ammo.js): the hopper's load, the pods, and the reload.
	let load = null, loading = false;
	const showAmmo = () => {

		if ( ! load ) return;
		const pods = Number.isFinite( load.pods ) ? `${ load.pods } pod${ load.pods === 1 ? '' : 's' }` : 'pods without end';
		const empty = load.hopper === 0;
		ammo.style.color = empty ? '#ff7a66' : load.hopper <= 20 ? '#ffe36a' : '';
		ammo.innerHTML = `<b style="font-size:26px">${ load.hopper }</b> / ${ load.capacity }<br><span style="font-size:12px;opacity:.85">${ loading ? 'Loading a pod' : empty ? ( load.spare > 0 ? 'Empty. R to reload' : 'Out of paint' ) : pods }</span>`;

	};
	// SPLAT!: what the score line says during an outing.
	let prank = { left: 0, cover: 0, goal: 0.2, escape: null, ball: 'paint' };
	const clock = ( t ) => `${ Math.floor( t / 60 ) }:${ String( Math.floor( t % 60 ) ).padStart( 2, '0' ) }`;
	const showPrank = () => {

		const pct = ( f ) => Math.floor( f * 100 ) + ' %';
		score.textContent = prank.escape != null
			? `Hide: ${ clock( prank.escape ) } without being found. Seen or caught, the minute starts over.`
			: `${ clock( prank.left ) }   Paint the mayor's car: ${ pct( prank.cover ) } of ${ pct( prank.goal ) }   Ball: ${ prank.ball } (B)`;

	};
	const offs = [
		// vaultHint.js: a vaultable cover in reach ahead.
		bus.on( 'vaultHintChanged', ( e ) => { if ( e.playerId === localId ) q( '.vault' ).style.display = e.colliderId ? '' : 'none'; } ),
		// vaultHint.js: a gap ahead only a prone body passes.
		bus.on( 'crawlHintChanged', ( e ) => { if ( e.playerId === localId ) q( '.crawl' ).style.display = e.colliderId ? '' : 'none'; } ),
		bus.on( 'ammoChanged', ( e ) => { if ( e.playerId === localId ) { load = e; showAmmo(); } } ),
		// SPLAT!, the outing (prank.js, splat.js): the target and the clock on
		// the score line, the mayor's words and what happens in the feed, the
		// end on the banner. The eye says what he knows (adultAwareness).
		bus.on( 'prankStarted', ( e ) => { prank = { left: e.time, cover: 0, goal: prank.goal, escape: null, ball: prank.ball }; showPrank(); } ),
		bus.on( 'prankClock', ( e ) => { prank.left = e.left; showPrank(); } ),
		bus.on( 'carCovered', ( e ) => { prank.cover = e.cover; prank.goal = e.goal; showPrank(); } ),
		bus.on( 'escapeStarted', ( e ) => { prank.escape = e.time; showPrank(); line( 'The car is painted. Now hide: one minute without being found.', 'good' ); } ),
		bus.on( 'escapeClock', ( e ) => { prank.escape = e.left; showPrank(); } ),
		bus.on( 'childFound', ( e ) => { prank.escape = e.time; showPrank(); line( 'Found! The minute starts over.' ); } ),
		bus.on( 'ballChanged', ( e ) => { if ( e.playerId === localId ) { prank.ball = e.kind; showPrank(); } } ),
		bus.on( 'adultNoticed', ( e ) => { if ( e.type === 'said' ) line( `${ e.name ?? 'The mayor' }: "${ e.line }"` ); } ),
		bus.on( 'folkNoticed', ( e ) => { if ( e.type === 'said' ) line( `${ e.name }: "${ e.line }"` ); } ),
		bus.on( 'adultAwareness', ( e ) => { levels[ e.adultId ] = e.level; showEye( worstLevel() ); } ),
		bus.on( 'childCaught', ( e ) => line( `Caught. Taken home, pods confiscated${ e.lost ? `, ${ e.lost } s lost` : '' }.` ) ),
		bus.on( 'prankEnded', ( e ) => {

			const won = e.result === 'escaped';
			banner.innerHTML = won ? `<b>SPLAT!</b><span>The car is painted and nobody found you. ${ e.caught ? `Caught ${ e.caught } time${ e.caught > 1 ? 's' : '' }.` : e.seen ? 'You were seen.' : 'Nobody saw you.' } N for another outing</span>` : `<b>TOO LATE</b><span>The five minutes are over. N for another outing</span>`;
			banner.className = 'banner on';
			banner.style.background = won ? 'rgba(20, 110, 40, .88)' : '';

		} ),
		// SPLAT!: in a hedge the body is out of sight (sim/moveHide.js).
		bus.on( 'hiddenChanged', ( e ) => { if ( e.playerId === localId ) top.textContent = e.colliderId ? 'In the hedge: out of sight' : ''; } ),
		bus.on( 'reloadStarted', ( e ) => { if ( e.playerId === localId ) { loading = true; showAmmo(); } } ),
		bus.on( 'reloadEnded', ( e ) => { if ( e.playerId === localId ) { loading = false; showAmmo(); } } ),
		// The target range (range.js): one line per hit, and the running score.
		bus.on( 'targetHit', ( e ) => line( `${ e.bull ? 'Centre' : cm( e.offset ) + ' off' }, ${ e.label }, from ${ e.distance.toFixed( 1 ) } m`, e.bull ? 'good' : '' ) ),
		bus.on( 'rangeScoreChanged', ( e ) => { score.textContent = e.shots ? `Boards down: ${ e.down }. Shots: ${ e.shots } (${ Math.round( 100 * e.hits / e.shots ) } % on a board)` + ( e.hits ? `, mean ${ cm( e.meanOffset ) } off centre, best ${ cm( e.bestOffset ) }, ${ e.bulls } in the centre` : '' ) : 'A board falls when you hit it and another rises. Two slide on a rail. One is seen through the slit on the left, one past the barricade on the right.'; } ),
		bus.on( 'roundStarting', ( e ) => { top.textContent = `Round starts in ${ Math.ceil( e.countdown ) }`; banner.className = 'banner'; } ),
		bus.on( 'roundStarted', () => { top.textContent = 'Game on'; setTimeout( () => { if ( top.textContent === 'Game on' ) top.textContent = ''; }, 1800 ); } ),
		bus.on( 'roundEnded', ( e ) => { top.textContent = e.winner === 'draw' ? 'Round over: draw. N for a new round' : `Round over: ${ name( e.winner ) } wins. N for a new round`; } ),
		bus.on( 'scoreUpdated', ( e ) => { points = e.scores; showBoard(); } ),
		bus.on( 'matchClock', ( e ) => { matchLeft = e.left; showBoard(); } ),
		bus.on( 'respawnClock', ( e ) => { if ( e.playerId === localId ) banner.querySelector( 'span' ).textContent = `Back in ${ e.left } s.`; } ),
		bus.on( 'playerRespawned', ( e ) => { if ( e.playerId === localId ) banner.className = 'banner'; } ),
		bus.on( 'playerJailed', ( e ) => {

			if ( e.playerId === localId ) {

				caughtBy = `Caught${ e.byId ? ` by ${ name( e.byId ).toLowerCase() }` : '' }.`;
				say( 'IN THE CELL', `${ caughtBy } Out in ${ Math.ceil( e.seconds ) } s. Your shots do not count in here.`, CELL_BG );

			} else line( `${ name( e.playerId ) } is in the cell`, '' );

		} ),
		// Only a guard takes you to the cell (levels/staff.js): the others call him.
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'sawChild' && e.targetId === localId ) line( e.jails === false ? `${ e.name } has seen you. He will call the guard.` : `${ e.name } has seen you. Run, or the cell!` ); } ),
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'scolded' && e.targetId === localId ) line( `${ e.name } shouts at you and shoves you off. He calls the guard.` ); } ),
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'forgot' && e.targetId === localId ) line( `${ e.name } has lost track of you.`, 'good' ); } ),
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'called' && e.targetId === localId ) line( `${ e.name } is coming for you.` ); } ),
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'winded' && e.targetId === localId ) line( `${ e.name } is out of breath.`, 'good' ); } ),
		bus.on( 'shelfToppled', ( e ) => { if ( e.byId === localId && ! e.knockedBy ) line( 'You pushed a shelf over. The staff heard it.' ); } ),
		bus.on( 'staffHit', ( e ) => { if ( e.shooterId === localId ) line( `Hit: ${ e.name.toLowerCase() }. Stopped for ${ e.seconds } s${ e.points ? ', one point' : '' }. The others are coming.`, 'good' ); } ),
		bus.on( 'civilianHit', ( e ) => { if ( e.shooterId === localId ) line( 'You hit a shopper: one point off, and every staff member is after you.' ); } ),
		bus.on( 'cellClock', ( e ) => { if ( e.playerId === localId ) banner.querySelector( 'span' ).textContent = `${ caughtBy } Out in ${ e.left } s. Your shots do not count in here.`; } ),
		bus.on( 'playerReleased', ( e ) => { if ( e.playerId === localId ) { banner.className = 'banner'; banner.style.background = ''; } } ),
		// The training course (levels/training/course.js): the current stand's panel, top left.
		bus.on( 'standChanged', ( e ) => { const s = q( '.stand' ); s.style.display = ''; s.style.borderLeft = '4px solid #ffe36a'; s.children[ 0 ].textContent = `Stand ${ e.index + 1 } of ${ e.total }`; s.children[ 2 ].textContent = e.title; s.children[ 3 ].textContent = e.text; } ),
		bus.on( 'standCleared', ( e ) => { const s = q( '.stand' ); s.style.borderLeft = '4px solid #6ad36a'; s.children[ 3 ].textContent = e.skipped ? 'Skipped. The gate is open.' : `Done in ${ e.seconds.toFixed( 1 ) } s. The gate is open.`; line( e.skipped ? `${ e.title }: skipped` : `${ e.title }: done in ${ e.seconds.toFixed( 1 ) } s`, 'good' ); } ),
		bus.on( 'standFailed', ( e ) => line( e.text ) ),
		bus.on( 'standHint', ( e ) => line( e.text ) ),
		bus.on( 'targetDown', ( e ) => line( e.left ? `Board down. ${ e.left } left` : 'All boards down', 'good' ) ),
		bus.on( 'courseFinished', ( e ) => { const s = q( '.stand' ); s.children[ 2 ].textContent = 'Course done'; s.children[ 3 ].textContent = `${ Math.floor( e.seconds / 60 ) } min ${ Math.round( e.seconds % 60 ) } s${ e.medal ? `, ${ e.medal } medal` : ', no medal' }. N starts it again.`; } ),
		bus.on( 'roundReset', () => { top.textContent = ''; banner.className = 'banner'; banner.style.background = ''; feed.innerHTML = ''; } ),
		bus.on( 'hitAdjudicated', ( e ) => {

			if ( e.shooterId !== localId ) return;
			if ( e.valid ) line( `Hit: ${ name( e.victimId ) }, ${ PART[ e.bodyPart ] ?? e.bodyPart }`, 'good' );
			else if ( e.reason === 'bounce' ) line( `Bounce on ${ name( e.victimId ) }: no hit` );

		} ),
		bus.on( 'playerEliminated', ( e ) => {

			if ( e.playerId === localId ) {

				// In points mode the player comes back (respawnClock counts down in the same line).
				say( 'ELIMINATED', `Paint on your ${ PART[ e.bodyPart ] ?? e.bodyPart }, from ${ name( e.byId ) }. ${ points ? 'Back in a moment.' : 'Marker up, walk off.' }` );

			} else line( `${ name( e.playerId ) } is out`, e.byId === localId ? 'good' : '' );

		} ),
	];

	return {
		root,
		setStarted( on ) { start.style.display = on ? 'none' : 'flex'; },
		setStats( text ) { stats.textContent = text; },
		setTop( text ) { top.textContent = text; },
		// A standing message under the top line, or none.
		setNotice( text ) { const n = q( '.notice' ); n.textContent = text ?? ''; n.style.display = text ? 'block' : 'none'; },
		setDot( on ) { q( '.dot' ).style.display = on ? 'block' : 'none'; },
		// x, y in 0..1 of the screen: where the bore points.
		setDotAt( x, y ) { const d = q( '.dot' ); d.style.left = `${ x * 100 }%`; d.style.top = `${ y * 100 }%`; },
		dispose() { offs.forEach( ( o ) => o() ); root.remove(); },
	};

}
