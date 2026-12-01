// The pause menu. Escape frees the mouse: the game stops and this menu
// shows what can be done, so nobody has to learn keys for it:
//   Resume        back in the game (Escape again, or a click outside the menu)
//   New round     the round starts over
//   Settings      the settings panel (it stays open beside the menu)
//   Change mode   the title screen: match, target range, SPLAT!
// and the controls, one line each.
// The browser may refuse to take the mouse back at once after Escape. Then
// the menu closes and asks for one click in the view.
// Pure part (createPauseState) for the tests. DOM part (createPauseMenu).
// Event bus: emits pausedChanged { paused }. main.js stops the simulation
// while paused and calls enable() once the game has started.

export const RELOCK_DELAY = 1.2; // seconds the browser wants between Escape and a new capture

/** Pause logic without the page. */
export function createPauseState() {

	let enabled = false, paused = false, menu = false;
	return {
		get paused() { return paused; },
		get menu() { return menu; },
		get enabled() { return enabled; },
		enable() { enabled = true; },
		/** The mouse was freed (Escape) or Escape was pressed with a free mouse. Returns true when it pauses. */
		escape() { if ( ! enabled || paused ) return false; paused = true; menu = true; return true; },
		/** Resume asked: the menu goes. The game runs again once the mouse is back (captured). */
		resume() { menu = false; },
		/** The mouse is back in the game (captured, or a free mouse confirmed). */
		captured() { if ( menu ) return false; const was = paused; paused = false; return was; },
	};

}

const CONTROLS = [
	[ 'W A S D', 'move (Z Q S D on AZERTY)' ], [ 'Shift', 'sprint' ], [ 'Left mouse', 'fire' ],
	[ 'Right mouse or G', 'sight along the marker' ], [ 'C', 'crouch, hold 1 s to lie down' ],
	[ 'C while sprinting', 'slide' ], [ 'Space', 'vault, climb or jump' ], [ 'Q E', 'lean (A E on AZERTY)' ],
	[ 'R', 'reload' ], [ 'Escape', 'this menu' ],
];

/**
 * @param {{ bus: { emit: Function }, canvas: HTMLElement, mode?: string,
 *   onNewRound: () => void, onSettings: () => void, extra?: [string, string][] }} o
 */
export function createPauseMenu( { bus, canvas, mode = 'match', onNewRound, onSettings, extra = [] } ) {

	const st = createPauseState();
	let freedAt = - Infinity;
	const root = document.createElement( 'div' );
	root.id = 'pause';
	root.style.cssText = 'display:none;position:fixed;inset:0;z-index:900;background:rgba(6,8,10,.55);align-items:center;justify-content:center;font:14px/1.45 system-ui,sans-serif;color:#f4e8c8';
	const button = ( act, text ) => `<button data-act="${ act }" style="display:block;width:100%;margin:6px 0;padding:10px 14px;border:0;border-radius:6px;background:${ act === 'resume' ? '#e8b419' : 'rgba(255,255,255,.12)' };color:${ act === 'resume' ? '#1b1404' : '#f4e8c8' };font:600 15px system-ui,sans-serif;text-align:left;cursor:pointer">${ text }</button>`;
	const rows = [ ...CONTROLS, ...extra ].map( ( [ k, v ] ) => `<div style="display:flex;gap:12px"><b style="min-width:150px;color:#ffe36a">${ k }</b><span>${ v }</span></div>` ).join( '' );
	root.innerHTML = `<div class="panel" style="display:flex;gap:28px;max-width:min(760px,92vw);padding:22px 26px;border-radius:10px;background:rgba(14,16,20,.92);box-shadow:0 10px 40px rgba(0,0,0,.5)">
		<div style="min-width:220px"><div style="font:700 24px system-ui,sans-serif;margin-bottom:10px">Paused</div>
			${ button( 'resume', 'Resume' ) }${ button( 'round', mode === 'range' ? 'Start over' : 'New round' ) }${ button( 'settings', 'Settings' ) }${ button( 'title', 'Change mode (title screen)' ) }</div>
		<div style="font-size:13px"><div style="font:600 13px system-ui,sans-serif;opacity:.7;margin:6px 0 8px">Controls</div>${ rows }
			<div style="margin-top:8px;opacity:.75">The visor wipes itself when you stand still for 5 s.</div></div></div>
		<div class="hint" style="display:none;position:fixed;left:50%;top:46%;transform:translateX(-50%);padding:10px 16px;border-radius:6px;background:rgba(0,0,0,.65);font:600 15px system-ui,sans-serif">Click to resume</div>`;
	document.body.appendChild( root );
	const panel = root.querySelector( '.panel' ), hint = root.querySelector( '.hint' );

	const show = () => {

		root.style.display = st.paused ? 'flex' : 'none';
		panel.style.display = st.menu ? 'flex' : 'none';
		hint.style.display = st.paused && ! st.menu ? 'block' : 'none';
		// Without the menu, the click goes through to the view and takes the mouse back.
		root.style.pointerEvents = st.menu ? 'auto' : 'none';
		root.style.background = st.menu ? 'rgba(6,8,10,.55)' : 'transparent';

	};

	const emit = () => bus.emit( 'pausedChanged', { paused: st.paused } );
	const captured = () => { if ( st.captured() ) emit(); show(); };
	const pause = () => { if ( st.escape() ) { emit(); show(); } };
	function resume() {

		st.resume();
		const free = document.pointerLockElement !== canvas && root.dataset.free === '1';
		if ( free ) { captured(); return; }
		// A capture asked too soon after Escape is refused by the browser: then one click in the view does it.
		if ( performance.now() / 1000 - freedAt > RELOCK_DELAY ) { try { canvas.requestPointerLock?.()?.catch?.( () => {} ); } catch { /* refused: the click in the view does it */ } }
		show();

	}

	root.addEventListener( 'click', ( e ) => {

		const act = e.target.closest?.( 'button' )?.dataset.act;
		if ( act === 'resume' ) resume();
		else if ( act === 'round' ) { onNewRound(); resume(); }
		else if ( act === 'settings' ) onSettings();
		else if ( act === 'title' ) location.assign( location.pathname );
		else if ( ! act && ! panel.contains( e.target ) ) resume(); // a click beside the menu

	} );

	const onLock = () => {

		if ( document.pointerLockElement === canvas ) captured();
		else { freedAt = performance.now() / 1000; pause(); }

	};
	// A free mouse (capture refused) has no lock to lose: Escape opens and closes the menu.
	const onKey = ( e ) => {

		if ( e.key !== 'Escape' || document.pointerLockElement === canvas ) return;
		if ( st.menu ) resume(); else pause();

	};
	document.addEventListener( 'pointerlockchange', onLock );
	addEventListener( 'keydown', onKey );

	return {
		get paused() { return st.paused; },
		/** The game has started: from now on Escape pauses. */
		enable() { st.enable(); },
		/** The game runs with a free mouse (no capture): resuming needs no capture. */
		setFreeMouse( on ) { root.dataset.free = on ? '1' : '0'; },
		dispose() { document.removeEventListener( 'pointerlockchange', onLock ); removeEventListener( 'keydown', onKey ); root.remove(); },
	};

}
