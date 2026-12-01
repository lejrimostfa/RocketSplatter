// Small tactical choices of a bot: where the threat is assumed to be before
// any enemy was seen, and which way to peek out of a cover spot. Pure apart
// from world.segmentCast. No bus.

/**
 * Before first contact the bot assumes the enemy starts on the far side of
 * the field: its own start mirrored through the centre of the colliders.
 */
export function initialThreat( world, self ) {

	// The ring of trees around the field is not part of it.
	const cols = ( ( world && world.colliders ) || [] ).filter( ( c ) => c.kind !== 'tree' );
	let cx = 0, cz = 0;
	for ( const c of cols ) {

		cx += c.center.x;
		cz += c.center.z;

	}

	if ( cols.length ) {

		cx /= cols.length;
		cz /= cols.length;

	}

	let dx = cx - self.pos.x, dz = cz - self.pos.z;
	if ( Math.hypot( dx, dz ) < 1 ) {

		const yaw = self.yaw || 0;
		dx = - Math.sin( yaw ) * 15;
		dz = - Math.cos( yaw ) * 15;

	}

	return { x: self.pos.x + 2 * dx, y: self.pos.y, z: self.pos.z + 2 * dz };

}

/**
 * Peek side: 0 to stand up over low cover, -1 or 1 to lean out of tall cover,
 * on the side whose leaned eye sees the threat point.
 */
export function choosePeekSide( { world, id, spot, threatPoint, params, rng } ) {

	const first = rng() < 0.5 ? - 1 : 1;
	if ( ! spot || spot.height < params.standEyeHeight - 0.2 ) return 0;
	const yaw = Math.atan2( - ( threatPoint.x - spot.x ), - ( threatPoint.z - spot.z ) );
	const rx = Math.cos( yaw ), rz = - Math.sin( yaw );
	for ( const side of [ first, - first ] ) {

		const eye = { x: spot.x + rx * side * params.leanOffset, y: spot.y + params.standEyeHeight, z: spot.z + rz * side * params.leanOffset };
		const hit = world.segmentCast( eye, threatPoint, { ignorePlayerId: id } );
		if ( ! hit || hit.playerId ) return side;

	}

	return first;

}
