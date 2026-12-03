// The temple's floor cut in squares for the territory map (territoryMap.js).
// Each square belongs to the site nearest by foot (templeFrame.js pathCost):
// a capture point or a team's base. The map paints a square in the colour of
// whoever holds its site. Made once: the floor and the sites do not move.
// Plain numbers. Event bus: none.

import { HALL, ROOM, alongCorridor, toGallery, pathCost } from './templeFrame.js';

/** True where the temple has a floor: the round hall, the passage, the gallery. */
export function onTempleFloor( x, z ) {

	if ( Math.hypot( x, z ) < HALL.R ) return true;
	if ( alongCorridor( x, z, 0 ) !== null ) return true;
	const g = toGallery( x, z );
	return Math.abs( g.x ) < ROOM.X && Math.abs( g.z ) < ROOM.Z;

}

/**
 * @param {{ x: number, z: number }[]} sites
 * @param {{ step?: number, inside?: ( x: number, z: number ) => boolean, cost?: Function }} [o] step: the square's side, metres
 * @returns {{ step: number, bounds: { minX: number, maxX: number, minZ: number, maxZ: number }, cells: { x: number, z: number, site: number }[] }}
 *   x, z: the square's middle. site: the index of its site.
 */
export function territoryCells( sites, { step = 1.5, inside = onTempleFloor, cost = pathCost } = {} ) {

	const cells = [], bounds = { minX: Infinity, maxX: - Infinity, minZ: Infinity, maxZ: - Infinity };
	for ( let x = - 30 + step / 2; x < 60; x += step ) for ( let z = - 30 + step / 2; z < 70; z += step ) {

		if ( ! inside( x, z ) ) continue;
		let site = 0, best = Infinity;
		sites.forEach( ( s, i ) => { const c = cost( { x, z }, s ); if ( c < best ) { best = c; site = i; } } );
		cells.push( { x, z, site } );
		bounds.minX = Math.min( bounds.minX, x - step / 2 ); bounds.maxX = Math.max( bounds.maxX, x + step / 2 );
		bounds.minZ = Math.min( bounds.minZ, z - step / 2 ); bounds.maxZ = Math.max( bounds.maxZ, z + step / 2 );

	}

	return { step, bounds, cells };

}
