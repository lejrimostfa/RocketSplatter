// The paint. Every player fires from the same ten colours, whatever the
// team: the colour of a ball says nothing about its side. Who hit whom is
// decided by the shooter's id (rules.js), never by the colour.
// The same mix fills every hopper.
// Event bus: none.

export const PAINTS = [
	0x55e62e, 0x19d6c8, 0x2f8bff, 0x9a5cff, 0xc8f02a, // green, turquoise, blue, violet, lime
	0xff2a1a, 0xff7a14, 0xffd21f, 0xff3fa0, 0xff5f6e, // red, orange, yellow, pink, coral
];

// The colour of the nth ball. A hash of n, so the order looks drawn by
// chance but a replay gives the same colours.
export function paintFor( n ) {

	let h = Math.imul( ( n | 0 ) + 0x9e3779b9, 0x85ebca6b );
	h ^= h >>> 13; h = Math.imul( h, 0xc2b2ae35 ); h ^= h >>> 16;
	return PAINTS[ ( h >>> 0 ) % PAINTS.length ];

}
