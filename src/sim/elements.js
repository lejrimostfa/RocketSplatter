// The element balls of the elements mode: what each colour of ball does.
// One table for the rules (rulesPaint.js), the ground (groundEffects.js),
// the HUD (game/elementHud.js) and the picture, so a colour means the same
// thing everywhere. Plain data, no three.js. Event bus: none.
//
//   key          1, 2, 3, 4: its rank (no key selects a ball: they come from reservoirs, sim/reservoirs.js)
//   color        the ball, its splat and its HUD chip
//   ground       the surface its patch gives the floor (core/surfaces.js)
//   groundRadius m, the patch a ball leaves on a floor
//   groundLife   s the patch acts. After that it is plain dry paint
//   splat        the mark is this many times wider than a plain ball's

export const ELEMENTS = {
	frost: { key: 1, name: 'Frost', color: 0x49b6ff, ground: 'ice', groundRadius: 1.1, groundLife: 25, splat: 1.7 },
	magma: { key: 2, name: 'Magma', color: 0xff4a1c, ground: 'magma', groundRadius: 0.9, groundLife: 20, splat: 1.7 },
	bounce: { key: 3, name: 'Bounce', color: 0x52e06a, ground: 'bouncePad', groundRadius: 0.8, groundLife: 25, splat: 1.7 },
	// Gravity: its patch does not change the floor. It inverts gravity in the column above it.
	gravity: { key: 4, name: 'Gravity', color: 0x9a5cff, ground: null, groundRadius: 1.3, groundLife: 20, splat: 1.7 },
};

// The plain ball: paint and nothing else. Most reservoirs hold it.
export const PLAIN = { kind: 'paint', name: 'Paint', color: 0xff3fa4 };
/** The colour of a ball of this kind ( 'paint' or an element ). */
export const ballColor = ( kind ) => ELEMENTS[ kind ]?.color ?? PLAIN.color;
/** Its name on the HUD. */
export const ballName = ( kind ) => ELEMENTS[ kind ]?.name ?? PLAIN.name;

export const ELEMENT_KINDS = Object.keys( ELEMENTS );
export const isElement = ( kind ) => kind in ELEMENTS;
/** 1, 2, 3, 4 -> 'frost', 'magma', 'bounce', 'gravity', else null. */
export const elementOfKey = ( n ) => ELEMENT_KINDS.find( ( k ) => ELEMENTS[ k ].key === n ) ?? null;
