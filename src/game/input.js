// Keyboard and mouse to one MoveInput per frame.
// Keys are read by physical position (event.code), so the same hand shape
// works on AZERTY and QWERTY: the WASD cluster is ZQSD on a French board.
//   move  W A S D        sprint  Shift       crouch  C or Ctrl (hold)
//   prone X (hold)       lean    Q, E        slide   Alt or F (while running)
//   vault Space          fire    left mouse  wipe the visor  V
//   sight along the marker  right mouse (hold), or G
//   new round  R         settings  Tab
// Event bus: emits nothing. main.js reads `state` and the edge flags.

export function createInput( { element, sensitivity = 0.0022 } ) {

	const keys = new Set(), pressed = new Set();
	const s = { yaw: 0, pitch: 0, fire: false, aim: false, locked: false, sensitivity, zoom: 1 };
	const onKey = ( e, down ) => {

		if ( [ 'Tab', 'Space', 'AltLeft', 'AltRight' ].includes( e.code ) ) e.preventDefault();
		if ( down && ! keys.has( e.code ) ) pressed.add( e.code );
		if ( down ) keys.add( e.code ); else keys.delete( e.code );

	};
	const kd = ( e ) => onKey( e, true ), ku = ( e ) => onKey( e, false );
	const mm = ( e ) => {

		if ( ! s.locked ) return;
		// `zoom` under 1 slows the hand while sighting, like the narrower view.
		s.yaw -= e.movementX * s.sensitivity * s.zoom;
		s.pitch = Math.max( - 1.45, Math.min( 1.45, s.pitch - e.movementY * s.sensitivity * s.zoom ) );

	};
	const md = ( e ) => {

		if ( ! s.locked ) { element.requestPointerLock?.(); return; }
		if ( e.button === 0 ) s.fire = true;
		if ( e.button === 2 ) s.aim = true;

	};
	const mu = ( e ) => { if ( e.button === 0 ) s.fire = false; if ( e.button === 2 ) s.aim = false; };
	const cm = ( e ) => e.preventDefault();
	const lock = () => { s.locked = document.pointerLockElement === element; if ( ! s.locked ) { keys.clear(); s.fire = false; s.aim = false; } };
	addEventListener( 'keydown', kd ); addEventListener( 'keyup', ku ); addEventListener( 'mousemove', mm );
	element.addEventListener( 'mousedown', md ); addEventListener( 'mouseup', mu ); element.addEventListener( 'contextmenu', cm );
	document.addEventListener( 'pointerlockchange', lock );

	const has = ( ...codes ) => codes.some( ( c ) => keys.has( c ) );
	const hit = ( ...codes ) => codes.some( ( c ) => pressed.has( c ) );

	// Call once per frame. Edge flags are true for that frame only.
	function read() {

		const move = {
			moveX: ( has( 'KeyD', 'ArrowRight' ) ? 1 : 0 ) - ( has( 'KeyA', 'ArrowLeft' ) ? 1 : 0 ),
			moveZ: ( has( 'KeyW', 'ArrowUp' ) ? 1 : 0 ) - ( has( 'KeyS', 'ArrowDown' ) ? 1 : 0 ),
			yaw: s.yaw, pitch: s.pitch,
			sprint: has( 'ShiftLeft', 'ShiftRight' ),
			crouch: has( 'KeyC', 'ControlLeft' ),
			prone: has( 'KeyX' ),
			lean: ( has( 'KeyE' ) ? 1 : 0 ) - ( has( 'KeyQ' ) ? 1 : 0 ),
			slide: hit( 'AltLeft', 'KeyF' ),
			vault: hit( 'Space' ),
		};
		const edges = { wipe: hit( 'KeyV' ), restart: hit( 'KeyR' ), settings: hit( 'Tab' ), fire: s.fire, aim: s.aim || has( 'KeyG' ) };
		pressed.clear();
		return { move, edges };

	}

	return { state: s, read, dispose() {

		removeEventListener( 'keydown', kd ); removeEventListener( 'keyup', ku ); removeEventListener( 'mousemove', mm );
		element.removeEventListener( 'mousedown', md ); removeEventListener( 'mouseup', mu ); element.removeEventListener( 'contextmenu', cm );
		document.removeEventListener( 'pointerlockchange', lock );

	} };

}
