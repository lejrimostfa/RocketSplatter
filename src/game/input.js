// Keyboard and mouse to one MoveInput per frame.
// Keys are read by physical position (event.code), so the same hand shape
// works on AZERTY and QWERTY: the WASD cluster is ZQSD on a French board.
//   walk  W A S D        run  Shift held     crouch  C (press)
//   prone C held 1 s   lean  Q, E    slide   C while sprinting (or Alt, F)
//   vault, climb, jump  Space    fire  left mouse    wipe the visor  V
//   sight along the marker  right mouse or G (press)
//   reload  R            new round  N         settings  Tab
//   element ball  1, 2, 3 (also the numpad): edge `element`, 0 when none
// Crouch, prone and the sight are switches: they stay until the same key
// is pressed again or the player runs (Shift while moving). C held for a
// second lies the player down. A short press of C then goes one step up:
// prone to crouch, crouch to standing. C pressed during a sprint is a
// slide, and the slide ends crouched. A sprint into a low barrier vaults it
// by itself. Space vaults or climbs what the view faces, at any speed, and
// jumps when nothing is there.
// The mouse is captured (pointer lock) on the first click. Some windows
// refuse that: an embedded browser pane, a sandboxed frame. The game then
// plays with a free mouse: moving it over the view turns the head, and
// holding it near an edge of the view keeps turning. `onFreeMouse( true )`
// is called so the HUD can say so.
// A browser that captured the mouse once is able to: a later refusal is
// only a request too soon after Escape (Chrome waits about a second).
// That never frees the mouse: the next click captures it. A free mouse
// still asks for the capture on every click, and leaves free play the
// moment it gets it (`onFreeMouse( false )`).
// Event bus: emits nothing. main.js reads `state` and the edge flags.

// Free mouse: share of the view on each side that keeps the head turning,
// and the turn rates at the very edge, rad/s.
const EDGE = { band: 0.16, yawRate: 2.4, pitchRate: 1.2 };
const WALK = 0.5; // share of a full stick a key gives without Shift: the walk (movementParams.js walkInput)

/** 1, 2 or 3 when that key was pressed this frame (top row or numpad), else 0. `hit` takes key codes. */
export function elementEdge( hit ) {

	for ( const n of [ 1, 2, 3, 4 ] ) if ( hit( 'Digit' + n, 'Numpad' + n ) ) return n;
	return 0;

}

export const PRONE_HOLD = 1; // s the crouch key is held to lie down
export const SLIDE_LATCH = 1.2; // s a slide keeps the crouch against the sprint key

/**
 * The three switches. `press` flips the sight, `crouchKey` is fed the state
 * of the crouch key every frame, `run` takes the marker off the sight and, outside a slide, clears the rest, `slide` is the
 * crouch key pressed during a sprint: it crouches, and for SLIDE_LATCH
 * seconds the sprint does not stand the player up. `clear` always does.
 */
export function createToggles() {

	const t = { aim: false, crouch: false, prone: false };
	// held: seconds the crouch key has been down, -1 when it is up.
	// fresh: this press already crouched a standing player.
	// latch: seconds left of a slide. mute: the press that slid is ignored until released.
	let held = - 1, fresh = false, latch = 0, mute = false;
	const clear = () => { t.aim = t.crouch = t.prone = false; latch = 0; };
	return {
		state: t,
		press( name ) { t[ name ] = ! t[ name ]; },
		slide() { t.crouch = true; t.prone = false; latch = SLIDE_LATCH; mute = true; held = - 1; },
		crouchKey( down, dt ) {

			latch = Math.max( 0, latch - dt );
			if ( mute ) { mute = down; return; }
			if ( down && held < 0 ) {

				held = 0; fresh = ! t.crouch && ! t.prone;
				if ( fresh ) t.crouch = true;

			} else if ( down && held < PRONE_HOLD ) {

				held += dt;
				if ( held >= PRONE_HOLD ) { t.prone = true; t.crouch = false; }

			} else if ( ! down && held >= 0 ) {

				// A short press goes one step up, unless it just crouched.
				if ( held < PRONE_HOLD && ! fresh ) { t.crouch = t.prone; t.prone = false; }
				held = - 1;

			}

		},
		// The sprint always lowers the marker. The latch only guards the crouch.
		run() { t.aim = false; if ( latch <= 0 ) clear(); },
		clear,
	};

}

export function createInput( { element, sensitivity = 0.0022, onFreeMouse = null } ) {

	const keys = new Set(), pressed = new Set();
	const s = { yaw: 0, pitch: 0, fire: false, locked: false, free: false, sensitivity, zoom: 1 };
	const toggles = createToggles(), tg = toggles.state;
	// Free mouse only: how far into the edge bands the cursor is, -1..1.
	const edge = { x: 0, y: 0, t: 0 };
	const live = () => s.locked || s.free;
	// captured: the mouse was captured once in this page, so the window allows it.
	let captured = false;
	const refused = () => { if ( s.free || s.locked || captured ) return; s.free = true; onFreeMouse?.( true ); };
	// requestPointerLock answers by a promise, by an event, or by throwing,
	// depending on the browser. A refusal must never reach the page as an error.
	function requestLock() {

		if ( ! element.requestPointerLock ) return refused();
		try { element.requestPointerLock()?.catch?.( refused ); } catch { refused(); }

	}

	const onKey = ( e, down ) => {

		if ( [ 'Tab', 'Space', 'AltLeft', 'AltRight' ].includes( e.code ) ) e.preventDefault();
		if ( down && ! keys.has( e.code ) ) pressed.add( e.code );
		if ( down ) keys.add( e.code ); else keys.delete( e.code );

	};
	const kd = ( e ) => onKey( e, true ), ku = ( e ) => onKey( e, false );
	const mm = ( e ) => {

		if ( ! live() ) return;
		// `zoom` under 1 slows the hand while sighting, like the narrower view.
		// s.flip: the view is upside down (gravity inverted), so the mouse turns it the other way in the world.
		const f = s.flip ? - 1 : 1;
		s.yaw -= f * e.movementX * s.sensitivity * s.zoom;
		s.pitch = Math.max( - 1.45, Math.min( 1.45, s.pitch - f * e.movementY * s.sensitivity * s.zoom ) );
		if ( ! s.free ) return;
		const r = element.getBoundingClientRect(), u = ( e.clientX - r.left ) / r.width, v = ( e.clientY - r.top ) / r.height;
		const into = ( t ) => t < EDGE.band ? t / EDGE.band - 1 : t > 1 - EDGE.band ? ( t - 1 ) / EDGE.band + 1 : 0;
		const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;
		edge.x = inside ? into( u ) : 0; edge.y = inside ? into( v ) : 0;

	};
	const md = ( e ) => {

		if ( ! live() ) { requestLock(); return; }
		if ( s.free ) requestLock(); // a free mouse keeps asking: the window may allow it now
		if ( e.button === 0 ) s.fire = true;
		if ( e.button === 2 ) toggles.press( 'aim' );

	};
	const mu = ( e ) => { if ( e.button === 0 ) s.fire = false; };
	const cm = ( e ) => e.preventDefault();
	const lock = () => {

		s.locked = document.pointerLockElement === element;
		if ( s.locked ) { captured = true; if ( s.free ) { s.free = false; edge.x = edge.y = 0; onFreeMouse?.( false ); } } else if ( ! s.free ) { keys.clear(); s.fire = false; toggles.clear(); }

	};
	const still = () => { edge.x = edge.y = 0; };
	addEventListener( 'keydown', kd ); addEventListener( 'keyup', ku ); addEventListener( 'mousemove', mm );
	element.addEventListener( 'mousedown', md ); addEventListener( 'mouseup', mu ); element.addEventListener( 'contextmenu', cm );
	document.addEventListener( 'pointerlockchange', lock ); document.addEventListener( 'pointerlockerror', refused );
	element.addEventListener( 'mouseleave', still ); addEventListener( 'blur', still );

	const has = ( ...codes ) => codes.some( ( c ) => keys.has( c ) );
	const hit = ( ...codes ) => codes.some( ( c ) => pressed.has( c ) );

	// Call once per frame. Edge flags are true for that frame only.
	function read() {

		// Free mouse: the cursor held near an edge keeps the head turning.
		const now = performance.now(), dt = Math.min( 0.05, ( now - edge.t ) / 1000 );
		edge.t = now;
		if ( s.free && ( edge.x || edge.y ) ) {

			s.yaw -= edge.x * Math.abs( edge.x ) * EDGE.yawRate * s.zoom * dt;
			s.pitch = Math.max( - 1.45, Math.min( 1.45, s.pitch - edge.y * Math.abs( edge.y ) * EDGE.pitchRate * s.zoom * dt ) );

		}

		if ( hit( 'KeyG' ) ) toggles.press( 'aim' );
		const sprint = has( 'ShiftLeft', 'ShiftRight' );
		const move = {
			moveX: ( has( 'KeyD', 'ArrowRight' ) ? 1 : 0 ) - ( has( 'KeyA', 'ArrowLeft' ) ? 1 : 0 ),
			moveZ: ( has( 'KeyW', 'ArrowUp' ) ? 1 : 0 ) - ( has( 'KeyS', 'ArrowDown' ) ? 1 : 0 ),
			yaw: s.yaw, pitch: s.pitch,
			sprint, crouch: false, prone: false,
			lean: ( has( 'KeyE' ) ? 1 : 0 ) - ( has( 'KeyQ' ) ? 1 : 0 ),
			slide: hit( 'AltLeft', 'KeyF' ),
			// Space climbs or vaults what is ahead, else it jumps. A sprint vaults by itself.
			vault: hit( 'Space' ), jump: true, autoVault: true,
		};
		// Keys alone walk (sim/moveGait.js: a stick at walkInput is a walk, 2.4 m/s). Shift held runs.
		if ( ! sprint ) { move.moveX *= WALK; move.moveZ *= WALK; }
		// The crouch key during a sprint is a slide. Else a press and a
		// release inside one frame still count as a press.
		// C only: Ctrl with a movement key is a browser shortcut (Ctrl + W closes the tab).
		const cHit = hit( 'KeyC' );
		if ( cHit && sprint && move.moveZ > 0 ) { toggles.slide(); move.slide = true; } else if ( cHit ) toggles.crouchKey( true, 0 );
		toggles.crouchKey( has( 'KeyC' ), dt );
		// Running stands the player up and takes the marker off the sight.
		if ( sprint && ( move.moveX || move.moveZ ) ) toggles.run();
		move.crouch = tg.crouch; move.prone = tg.prone;
		// B: the other kind of ball (SPLAT!).
		const edges = { ball: hit( 'KeyB' ), wipe: hit( 'KeyV' ), reload: hit( 'KeyR' ), restart: hit( 'KeyN' ), element: elementEdge( hit ), settings: hit( 'Tab' ), skip: hit( 'KeyK' ), fire: s.fire, aim: tg.aim };
		pressed.clear();
		return { move, edges };

	}

	return { state: s, toggles: tg, read, reset: toggles.clear, dispose() {

		removeEventListener( 'keydown', kd ); removeEventListener( 'keyup', ku ); removeEventListener( 'mousemove', mm );
		element.removeEventListener( 'mousedown', md ); removeEventListener( 'mouseup', mu ); element.removeEventListener( 'contextmenu', cm );
		document.removeEventListener( 'pointerlockchange', lock ); document.removeEventListener( 'pointerlockerror', refused );
		element.removeEventListener( 'mouseleave', still ); removeEventListener( 'blur', still );

	} };

}
