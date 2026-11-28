// The target range: scores every ball of the local player that lands on a
// board. It measures, in the plane of the board, how far the ball landed
// from the centre, and from how far it was fired.
// Event bus: listens to shotFired, paintballImpact and roundReset. Emits
//   targetHit          { targetId, label, distance, offset, x, y, bull }
//                      distance: shot to board, metres. offset: centre to
//                      impact, metres. x right, y up, on the board.
//   rangeScoreChanged  { shots, hits, bulls, meanOffset, bestOffset, byTarget }
// The HUD listens to both. Nothing here draws.

export const BULL = 0.025; // m: inside the black centre

export function createRange( { bus, colliders, localId } ) {

	const targets = new Map( colliders.filter( ( c ) => c.kind === 'target' ).map( ( c ) => [ c.id, c ] ) );
	const origins = new Map(); // projId -> where that ball left the marker
	const stats = { shots: 0, hits: 0, bulls: 0, sum: 0, bestOffset: Infinity, byTarget: {} };
	const score = () => ( { shots: stats.shots, hits: stats.hits, bulls: stats.bulls, meanOffset: stats.hits ? stats.sum / stats.hits : 0, bestOffset: stats.bestOffset, byTarget: stats.byTarget } );
	const changed = () => bus.emit( 'rangeScoreChanged', score() );

	const offs = [
		bus.on( 'shotFired', ( e ) => {

			if ( e.shooterId !== localId ) return;
			origins.set( e.projId, e.origin );
			stats.shots ++;
			changed();

		} ),
		bus.on( 'paintballImpact', ( e ) => {

			const from = origins.get( e.projId );
			if ( ! from ) return;
			// Only the first thing a ball touches counts: a bounce onto a board is no hit.
			origins.delete( e.projId );
			const c = targets.get( e.colliderId );
			if ( ! c ) return;
			// Board axes: right is the X of a box turned by its yaw, up is Y.
			const dx = e.point.x - c.center.x, dz = e.point.z - c.center.z;
			const x = dx * Math.cos( c.yaw ) - dz * Math.sin( c.yaw ), y = e.point.y - c.center.y;
			const offset = Math.hypot( x, y ), bull = offset <= BULL;
			const distance = Math.hypot( e.point.x - from.x, e.point.y - from.y, e.point.z - from.z );
			stats.hits ++; stats.sum += offset; stats.bestOffset = Math.min( stats.bestOffset, offset );
			if ( bull ) stats.bulls ++;
			const t = stats.byTarget[ c.id ] ??= { label: c.label, hits: 0, sum: 0 };
			t.hits ++; t.sum += offset;
			bus.emit( 'targetHit', { targetId: c.id, label: c.label, distance, offset, x, y, bull } );
			changed();

		} ),
		bus.on( 'roundReset', () => {

			origins.clear();
			Object.assign( stats, { shots: 0, hits: 0, bulls: 0, sum: 0, bestOffset: Infinity, byTarget: {} } );
			changed();

		} ),
	];

	return { targets, stats, score, dispose() { offs.forEach( ( o ) => o() ); } };

}
