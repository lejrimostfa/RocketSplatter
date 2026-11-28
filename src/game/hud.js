// The HUD: as little as possible, and no doubt about an elimination.
// It only listens to the bus. Nothing in the game writes to it directly.
//   roundStarting, roundStarted, roundEnded, roundReset   the top line
//   hitAdjudicated     a short line for the shooter (hit, or bounce: no hit)
//   playerEliminated   a full-width banner for the local player, a short
//                      line for the others

export function createHud( { bus, localId, names = {} } ) {

	const root = document.createElement( 'div' );
	root.id = 'hud';
	root.innerHTML = `
		<div class="top"></div>
		<div class="feed"></div>
		<div class="dot"></div>
		<div class="banner"></div>
		<div class="stats"></div>
		<div class="notice" style="display:none;position:absolute;left:50%;top:56px;transform:translateX(-50%);max-width:min(560px,86vw);padding:8px 12px;border-radius:6px;background:rgba(0,0,0,.6);color:#f4e8c8;font:13px/1.4 system-ui,sans-serif;text-align:center"></div>
		<div class="start"><b>RocketSplatter</b><span>Click to play</span>
			<small>W A S D move (Z Q S D on AZERTY), Shift sprint, C crouch, X prone, Q E lean<br>Alt or F slide after a run, Space vault, left mouse fire, right mouse sight along the marker<br>V wipe the visor, R new round, Tab settings</small></div>`;
	document.body.appendChild( root );
	const q = ( c ) => root.querySelector( c );
	const top = q( '.top' ), feed = q( '.feed' ), banner = q( '.banner' ), stats = q( '.stats' ), start = q( '.start' );
	const name = ( id ) => names[ id ] ?? id;
	const PART = { head: 'head', mask: 'mask', torso: 'torso', pack: 'pack', armL: 'left arm', armR: 'right arm', legL: 'left leg', legR: 'right leg', marker: 'marker' };

	function line( text, cls = '' ) {

		const el = document.createElement( 'div' );
		el.className = cls;
		el.textContent = text;
		feed.prepend( el );
		setTimeout( () => el.remove(), 5000 );
		while ( feed.children.length > 4 ) feed.lastChild.remove();

	}

	const offs = [
		bus.on( 'roundStarting', ( e ) => { top.textContent = `Round starts in ${ Math.ceil( e.countdown ) }`; banner.className = 'banner'; } ),
		bus.on( 'roundStarted', () => { top.textContent = 'Game on'; setTimeout( () => { if ( top.textContent === 'Game on' ) top.textContent = ''; }, 1800 ); } ),
		bus.on( 'roundEnded', ( e ) => { top.textContent = e.winner === 'draw' ? 'Round over: draw. R for a new round' : `Round over: ${ e.winner } wins. R for a new round`; } ),
		bus.on( 'roundReset', () => { top.textContent = ''; banner.className = 'banner'; feed.innerHTML = ''; } ),
		bus.on( 'hitAdjudicated', ( e ) => {

			if ( e.shooterId !== localId ) return;
			if ( e.valid ) line( `Hit: ${ name( e.victimId ) }, ${ PART[ e.bodyPart ] ?? e.bodyPart }`, 'good' );
			else if ( e.reason === 'bounce' ) line( `Bounce on ${ name( e.victimId ) }: no hit` );

		} ),
		bus.on( 'playerEliminated', ( e ) => {

			if ( e.playerId === localId ) {

				banner.innerHTML = `<b>ELIMINATED</b><span>Paint on your ${ PART[ e.bodyPart ] ?? e.bodyPart }, from ${ name( e.byId ) }. Marker up, walk off.</span>`;
				banner.className = 'banner on';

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
