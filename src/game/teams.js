// What tells the two sides apart. Each team fires paint of its own family
// of colours: the green team cool ones, the red team warm ones. So a ball
// or a mark still tells which side it came from, and no two shots in a row
// need look the same. The same colours fill the hopper.
// Event bus: none.

export const PAINTS = {
	home: [ 0x55e62e, 0x19d6c8, 0x2f8bff, 0x9a5cff, 0xc8f02a ], // green, turquoise, blue, violet, lime
	away: [ 0xff2a1a, 0xff7a14, 0xffd21f, 0xff3fa0, 0xff5f6e ], // red, orange, yellow, pink, coral
};

// The colour a team is known by: the first of its family.
export const PAINT = { home: PAINTS.home[ 0 ], away: PAINTS.away[ 0 ] };

// The colour of a team's nth ball. A hash of n, so the order looks drawn
// by chance but a replay gives the same colours.
export function paintFor( team, n ) {

	const list = PAINTS[ team ] ?? PAINTS.home;
	let h = Math.imul( ( n | 0 ) + 0x9e3779b9, 0x85ebca6b );
	h ^= h >>> 13; h = Math.imul( h, 0xc2b2ae35 ); h ^= h >>> 16;
	return list[ ( h >>> 0 ) % list.length ];

}
