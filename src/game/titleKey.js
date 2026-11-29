// Back to the title screen from inside a mode, with one key.
// M (the letter, so it is the same key in QWERTY and AZERTY) asks first:
// a notice says to press it again. A second press within CONFIRM seconds
// leaves. So one stray key never ends a match.
// Typing in a field (the settings panel) does not count.
// The page goes to its own address without a mode: boot.js shows the title.
// Event bus: none. main.js creates it with the HUD's notice.

export const CONFIRM = 2; // seconds to press again

/**
 * Pure core, for the tests: press( now ) returns 'ask' or 'leave'.
 */
export function createTitleConfirm( confirm = CONFIRM ) {

	let askedAt = - Infinity;
	return {
		press( now ) {

			if ( now - askedAt <= confirm ) { askedAt = - Infinity; return 'leave'; }
			askedAt = now;
			return 'ask';

		},
		get pending() { return askedAt > - Infinity; },
		expired( now ) { return askedAt > - Infinity && now - askedAt > confirm; },
		cancel() { askedAt = - Infinity; },
	};

}

const typing = ( t ) => !! t && ( t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test( t.tagName ) );

/**
 * @param {{ notice: (text: string|null) => void, leave?: () => void, target?: EventTarget }} o
 */
export function createTitleKey( { notice, leave = () => location.assign( location.pathname ), target = globalThis } ) {

	const core = createTitleConfirm();
	let timer = null;
	const onKey = ( e ) => {

		if ( e.repeat || ( e.key !== 'm' && e.key !== 'M' ) || typing( e.target ) ) return;
		const now = performance.now() / 1000;
		if ( core.press( now ) === 'leave' ) { clearTimeout( timer ); notice( null ); leave(); return; }
		notice( 'Press M again to go back to the title screen (match, target range, SPLAT!).' );
		clearTimeout( timer );
		timer = setTimeout( () => { if ( core.expired( performance.now() / 1000 ) ) { core.cancel(); notice( null ); } }, CONFIRM * 1000 + 50 );

	};

	target.addEventListener( 'keydown', onKey );
	return { dispose() { target.removeEventListener( 'keydown', onKey ); clearTimeout( timer ); } };

}
