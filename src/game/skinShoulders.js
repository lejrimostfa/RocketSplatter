// Shoulders of a generated body. Meshy's rig gives the upper arm joint
// weight far onto the back and the chest: still 14 percent at 12 cm toward
// the spine. The game turns the upper arm a lot (aiming, sighting) and its
// clavicle joint rides the chest, rigid. So the whole shoulder blade
// followed the arm: seen from behind, the back ballooned out at each
// shoulder and folded into a point when the arm went up.
//   softenShoulders  hands the upper arm's weight on the medial side of
//                    its joint back to the trunk, fading over FADE metres.
//                    The deltoid, over and outside the joint, keeps its
//                    weight. The back and the chest stay with the chest.
// Runs once at load, before mirrorHalf. No three.js: plain arrays, unit
// tested. Event bus: none.

export const SHOULDER_DEFAULTS = {
	start: 0.02, // metres medial of the arm joint where the fade begins
	fade: 0.07, // metres over which the arm's weight goes to the trunk
};

const TRUNK = [ 'LeftShoulder', 'RightShoulder', 'Spine', 'Spine01', 'Spine02', 'neck' ];
const smooth = ( t ) => { t = Math.min( 1, Math.max( 0, t ) ); return t * t * ( 3 - 2 * t ); };

/**
 * Moves weight from the upper arm joints (LeftArm, RightArm) to the trunk
 * on vertices medial of the arm joint along X. Writes skinIndex and
 * skinWeight in place. Returns the number of vertices changed.
 * @param {{ positions: ArrayLike<number>, skinIndex: Uint16Array|Uint8Array|number[], skinWeight: Float32Array|number[], joints: { name: string, pos: number[] }[] }} o
 */
export function softenShoulders( { positions, skinIndex, skinWeight, joints }, P = SHOULDER_DEFAULTS ) {

	const at = Object.fromEntries( joints.map( ( j, i ) => [ j.name, i ] ) ), x0 = joints[ at.Hips ]?.pos[ 0 ] ?? 0;
	const trunk = new Set( TRUNK.map( ( n ) => at[ n ] ).filter( ( i ) => i !== undefined ) );
	let changed = 0;
	for ( const side of [ 'Left', 'Right' ] ) {

		const arm = at[ side + 'Arm' ], clav = at[ side + 'Shoulder' ];
		if ( arm === undefined || clav === undefined ) continue;
		const ax = joints[ arm ].pos[ 0 ] - x0, sx = Math.sign( ax ) || 1, reach = Math.abs( ax );
		for ( let v = 0; v < positions.length / 3; v ++ ) {

			const x = ( positions[ v * 3 ] - x0 ) * sx;
			if ( x <= 0 ) continue; // the other half
			const k = smooth( ( reach - x - P.start ) / P.fade );
			if ( k <= 0 ) continue;
			let slot = - 1, to = - 1;
			for ( let s = 0; s < 4; s ++ ) {

				const j = skinIndex[ v * 4 + s ];
				if ( j === arm && skinWeight[ v * 4 + s ] > 0 ) slot = s;
				else if ( skinWeight[ v * 4 + s ] > 0 && trunk.has( j ) && ( to < 0 || j === clav ) ) to = s;

			}

			if ( slot < 0 ) continue;
			const w = skinWeight[ v * 4 + slot ] * k;
			// A trunk joint already on the vertex takes it. Without one, the
			// arm's slot becomes the clavicle's once most of it should go.
			if ( to >= 0 ) { skinWeight[ v * 4 + slot ] -= w; skinWeight[ v * 4 + to ] += w; }
			else if ( k >= 0.5 ) skinIndex[ v * 4 + slot ] = clav;
			else continue;
			changed ++;

		}

	}

	return changed;

}
