// The target range's runtime (levels/registry.js): the boards that fall
// when hit and rise again (game/range.js). See runtime/README in main.js
// for when each hook runs.
// Bus: listens to targetRaised to clean a board that rises again.

import { createRange } from '../../game/range.js';

export function createRuntime() {

	let range = null, props = null;
	return {

		players( { bus, colliders, you, painter, props: p } ) {

			props = p;
			range = createRange( { bus, colliders, localId: you.id } );
			// A board that rises again is a clean board.
			bus.on( 'targetRaised', ( e ) => { const P = props.paintables[ e.targetId ]; if ( P ) painter.clear( P.layer ); } );
			return { range };

		},

		lateUpdate( dt ) {

			range.update( dt );
			for ( const t of range.targets.values() ) props.poseTarget( t.id, t.x, t.tilt );

		},

	};

}
