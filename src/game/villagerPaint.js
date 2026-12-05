// Paint on a villager (villager.js): his own paint layer, a material that
// shows it, and the way a hit finds its place on the drawn body.
//   layer          a PaintLayer on his rest surface, in metres. The Meshy UVs
//                  do not overlap (checked in Blender: 0 shared texels), so
//                  they hold the paint as they are.
//   material       the Meshy textures as nodes, then applyPaint (fabric).
//   restFromWorld  the hit point on the posed body, skinned on the CPU, its
//                  nearest triangle, and the same place on the rest surface.
// marks.js stamps the layer through restFromWorld, as for a player.
// A crowd (levels/crowdBodies.js) has many bodies of one model: captureRest() takes the rest surface
// once per model, and each body gets a small layer on it (`rest`, `texel`, `cap`).
// Event bus: none.

import * as THREE from 'three/webgpu';
import { uv, vec2, texture, float, normalMap } from 'three/tsl';
import { applyPaint } from '../paint/applyPaint.js';
import { atlasSize } from '../geo/atlasBox.js';
import { metresPerUV } from './skinFit.js';

/**
 * The rest surface of a body in its root's frame, in metres: what a layer stamps.
 * @param {THREE.SkinnedMesh} skin  the drawn body, in its rest pose, under a root at the origin
 * @returns {{ geometry: THREE.BufferGeometry, metres: number }}  metres: the side of the UV square
 */
export function captureRest( skin ) {

	// It goes through the skinning, as a hit does: the body's own node is
	// scaled 0.01 and only its bones bring it back to size.
	// updateMatrixWorld, not updateWorldMatrix: only the former refreshes the skin's bindMatrixInverse.
	let r = skin; while ( r.parent ) r = r.parent;
	r.updateMatrixWorld( true );
	skin.skeleton.update();
	const rest = skin.geometry.clone(), rp = rest.attributes.position, sv = new THREE.Vector3();
	for ( let i = 0; i < rp.count; i ++ ) { skin.getVertexPosition( i, sv ).applyMatrix4( skin.matrixWorld ); rp.setXYZ( i, sv.x, sv.y, sv.z ); }
	rest.computeVertexNormals();
	return { geometry: rest, metres: metresPerUV( rest.attributes.position.array, rest.attributes.uv.array, rest.index.array ) };

}

/**
 * @param {object} o
 * @param {THREE.SkinnedMesh} o.skin   the drawn body. Without `rest`: in its rest pose, under a root at the origin
 * @param {object} o.painter
 * @param {string} o.name
 * @param {{ geometry, metres }} [o.rest]  a rest surface taken before (captureRest), of a body of the same model.
 *        The skin may then stand anywhere, in any pose.
 * @param {number} [o.texel]  metres a texel of the layer covers, and `cap`, its largest side in texels
 * @returns {{ layer, material, restFromWorld, anchors }}
 */
export function createVillagerPaint( { skin, painter, name, rest: taken = null, texel = 0.004, cap = 1024 } ) {

	const { geometry: rest, metres } = taken ?? captureRest( skin );
	const pos = rest.attributes.position.array, nrm = rest.attributes.normal.array, index = rest.index.array;
	const layer = painter.createLayer( { name, geometry: rest, ...atlasSize( [ metres, metres ], texel, cap ) } );

	// The Meshy material as nodes, so applyPaint can lay paint over it.
	const src = skin.material, m = new THREE.MeshStandardNodeMaterial();
	m.colorNode = src.map ? texture( src.map ).rgb : float( 0.5 );
	m.roughnessNode = src.roughnessMap ? texture( src.roughnessMap ).g.max( 0.35 ) : float( 0.8 );
	m.metalnessNode = float( 0 );
	if ( src.normalMap ) m.normalNode = normalMap( texture( src.normalMap ) );
	applyPaint( { material: m }, layer, { coords: uv().mul( vec2( metres, metres ) ), profile: 'fabric' } );

	// Scratch for a hit: the posed body in world space.
	const n = skin.geometry.attributes.position.count, posed = new Float32Array( n * 3 ), v = new THREE.Vector3();
	const tri = new THREE.Triangle(), best = new THREE.Vector3(), q = new THREE.Vector3(), bary = new THREE.Vector3();
	const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), nPosed = new THREE.Vector3(), nRest = new THREE.Vector3();
	const turn = new THREE.Quaternion();

	/** World hit -> { point, normal, dir } on the rest surface. part is ignored: the nearest surface wins. */
	function restFromWorld( part, worldPoint, worldDir ) {

		// The pose last drawn: the render has just refreshed every matrix.
		skin.skeleton.update();
		for ( let i = 0; i < n; i ++ ) skin.getVertexPosition( i, v ).applyMatrix4( skin.matrixWorld ).toArray( posed, i * 3 );
		let d2 = Infinity, hitAt = - 1;
		for ( let i = 0; i < index.length; i += 3 ) {

			tri.set( A.fromArray( posed, index[ i ] * 3 ), B.fromArray( posed, index[ i + 1 ] * 3 ), C.fromArray( posed, index[ i + 2 ] * 3 ) );
			tri.closestPointToPoint( worldPoint, q );
			const e = q.distanceToSquared( worldPoint );
			if ( e < d2 ) { d2 = e; hitAt = i; best.copy( q ); }

		}

		if ( hitAt < 0 ) return null;
		const [ a, b, c ] = [ index[ hitAt ], index[ hitAt + 1 ], index[ hitAt + 2 ] ];
		tri.set( A.fromArray( posed, a * 3 ), B.fromArray( posed, b * 3 ), C.fromArray( posed, c * 3 ) );
		tri.getBarycoord( best, bary );
		tri.getNormal( nPosed );
		const point = new THREE.Vector3(), normal = new THREE.Vector3();
		for ( const [ k, w ] of [ [ a, bary.x ], [ b, bary.y ], [ c, bary.z ] ] ) {

			point.addScaledVector( v.fromArray( pos, k * 3 ), w );
			normal.addScaledVector( v.fromArray( nrm, k * 3 ), w );

		}

		tri.set( A.fromArray( pos, a * 3 ), B.fromArray( pos, b * 3 ), C.fromArray( pos, c * 3 ) );
		tri.getNormal( nRest );
		// The ball's way, turned as the surface turned from rest to pose.
		turn.setFromUnitVectors( nPosed, nRest );
		return { point, normal: normal.normalize(), dir: worldDir ? new THREE.Vector3().copy( worldDir ).applyQuaternion( turn ) : null };

	}

	// A villager never slides: no slide anchors.
	return { layer, material: m, restFromWorld, anchors: {} };

}
