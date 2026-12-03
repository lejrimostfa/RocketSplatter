// Where the ball reservoirs of the elements mode appear in the temple
// (sim/reservoirs.js). Fixed spots, spread over the baths, the vestibule,
// the corridor and the gallery, with one up the gallery's ramp.
// Plain numbers in the temple's frame. Event bus: none.

import { HALL, DEG, VESTIBULE, CORRIDOR, RAMP, onWall, corridorAt, fromGallery, groundHeight } from './templeFrame.js';

const floor = ( p ) => ( { x: p.x, y: groundHeight( p.x, p.z ), z: p.z } );
const RING = ( HALL.pool + HALL.columns ) / 2; // between the pool and the columns

export const TEMPLE_SPOTS = [
	// The baths: four round the pool.
	...[ 50, 130, 230, 310 ].map( ( d ) => floor( onWall( d * DEG, RING ) ) ),
	// The way out of the baths, and three along the corridor.
	floor( { x: 0, z: ( VESTIBULE.from + VESTIBULE.to ) / 2 } ),
	...[ 0.2, 0.5, 0.8 ].map( ( f ) => floor( corridorAt( CORRIDOR.length * f ) ) ),
	// The gallery: its west side, and the first landing of the ramp.
	floor( fromGallery( - 10.8, 6 ) ), floor( fromGallery( - 10.8, - 6 ) ),
	{ ...fromGallery( RAMP.east, - RAMP.turn + 0.3 ), y: RAMP.y1 },
];
