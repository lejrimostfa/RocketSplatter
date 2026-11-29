// Rounded edges for a box, in the shader. The normal of a box with edges
// rounded to radius r is the direction from the inner box (the box shrunk
// by r) to the point: along the face in the middle, turning over the edge
// within r of it. The light then rolls over the edge as on a sanded or
// chamfered board. The geometry stays the box, so its UV atlas, its paint
// layer and its collider do not change. At a few centimetres the
// silhouette's sharp corner does not read; the shading did.
// Event bus: none.

import { positionLocal, normalView, transformNormalToView, vec3, clamp, normalize } from 'three/tsl';

/**
 * Bends material.normalNode (or the flat normal) over the edges of a box of
 * size [ w, h, d ] centred on the mesh origin. r: radius in metres, held
 * under half the thinnest side.
 */
export function roundEdges( material, [ w, h, d ], r = 0.012 ) {

	const rr = Math.min( r, 0.45 * Math.min( w, h, d ) );
	const inner = vec3( w / 2 - rr, h / 2 - rr, d / 2 - rr );
	const p = positionLocal;
	const round = transformNormalToView( normalize( p.sub( clamp( p, inner.negate(), inner ) ) ) );
	// The material's own relief rides on the rounded normal.
	const base = material.normalNode ?? normalView;
	material.normalNode = normalize( base.add( round.sub( normalView ) ) );
	return material;

}
