// A mesh that can receive paint: its PaintLayer, its surface kind, a BVH of
// its REST geometry for exact hits, and its deformer when it has one.
//
// castWorld() answers "where does this segment hit the surface as it is
// drawn now" and returns the REST point, which is what the stamp needs.
// splat() turns a hit into a stamp, drips and a poke on soft cover.
//
// Event bus: none. game/marks.js calls splat() on paintballImpact.

import * as THREE from 'three/webgpu';
import { MeshBVH } from 'three-mesh-bvh';
import { SURFACES } from '../core/surfaces.js';
import { splatSpec, mulberry } from './stamp.js';
import { hitDeformed } from '../geo/bunker.js';

const _ray = new THREE.Ray(), _inv = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Vector3();
const _tri = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), na: new THREE.Vector3(), nb: new THREE.Vector3(), nc: new THREE.Vector3() };
const DOWN = new THREE.Vector3( 0, - 1, 0 );

export class Paintable {

	constructor( { name, mesh, layer, painter, surface, deformer = null } ) {

		this.name = name;
		this.mesh = mesh;
		this.layer = layer;
		this.painter = painter;
		this.surface = surface;
		this.deformer = deformer;
		this.bvh = new MeshBVH( mesh.geometry );
		this.raycastRest = ( origin, dir ) => {

			_ray.origin.copy( origin ); _ray.direction.copy( dir );
			const h = this.bvh.raycastFirst( _ray, THREE.FrontSide );
			if ( ! h ) return null;
			return { point: h.point.clone(), normal: this.#smoothNormal( h ), distance: h.distance };

		};

	}

	// Vertex normals blended at the hit: a faceted normal would turn the
	// stamp's frame from one triangle to the next on round cover.
	#smoothNormal( h ) {

		const g = this.mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, f = h.face;
		_tri.a.fromBufferAttribute( pos, f.a ); _tri.b.fromBufferAttribute( pos, f.b ); _tri.c.fromBufferAttribute( pos, f.c );
		_tri.na.fromBufferAttribute( nor, f.a ); _tri.nb.fromBufferAttribute( nor, f.b ); _tri.nc.fromBufferAttribute( nor, f.c );
		const n = THREE.Triangle.getInterpolation( h.point, _tri.a, _tri.b, _tri.c, _tri.na, _tri.nb, _tri.nc, new THREE.Vector3() );
		return n ? n.normalize() : f.normal.clone();

	}

	// Segment a -> b in world space. Returns null or
	// { paintable, rest: { point, normal }, point, normal, t } (point, normal in world space).
	castWorld( a, b ) {

		const m = this.mesh;
		_inv.copy( m.matrixWorld ).invert();
		_o.copy( a ).applyMatrix4( _inv );
		_d.copy( b ).applyMatrix4( _inv ).sub( _o );
		const len = _d.length();
		if ( len < 1e-9 ) return null;
		_d.divideScalar( len );
		const hit = this.deformer ? hitDeformed( this.raycastRest, this.deformer.deformPoint, _o, _d ) : this.raycastRest( _o, _d );
		if ( ! hit ) return null;
		const shown = this.deformer ? this.deformer.deformPoint( hit.point, _q ) : _q.copy( hit.point );
		const dist = shown.clone().sub( _o ).dot( _d );
		if ( dist < - 1e-4 || dist > len + 1e-4 ) return null;
		return {
			paintable: this, rest: { point: hit.point, normal: hit.normal },
			point: shown.clone().applyMatrix4( m.matrixWorld ),
			normal: hit.normal.clone().transformDirection( m.matrixWorld ),
			t: dist / len,
		};

	}

	// World direction into the mesh's rest space.
	toLocalDir( dirWorld, target = new THREE.Vector3() ) {

		_inv.copy( this.mesh.matrixWorld ).invert();
		return target.copy( dirWorld ).transformDirection( _inv );

	}

	// A ball broke here: one stamp, a few drips on a steep smooth face, and
	// a poke when the cover is soft. age (s) > 0: old paint, stamped dry.
	splat( { rest, dirWorld, speed, color, seed = 1, scale = 1, age = 0 } ) {

		const S = SURFACES[ this.surface ] ?? SURFACES.plywood;
		const dir = this.toLocalDir( dirWorld );
		const spec = splatSpec( { point: rest.point, normal: rest.normal, dir, speed, seed, color, profile: S, scale } );
		spec.age = age;
		this.painter.enqueue( this.layer, spec, 0 );
		if ( age > 0 ) return; // old paint: dry, its drips ran long ago
		const down = this.toLocalDir( DOWN );
		const along = down.clone().addScaledVector( rest.normal, - down.dot( rest.normal ) );
		const steep = along.length();
		if ( S.drip > 0 && steep > 0.5 ) {

			along.divideScalar( steep );
			const rnd = mulberry( seed + 17 );
			const side = new THREE.Vector3().crossVectors( rest.normal, along );
			const run = S.dripRun ?? 1, count = Math.round( ( 0.6 + rnd() * 3 ) * S.drip * Math.sqrt( run ) );
			for ( let i = 0; i < count; i ++ ) {

				const start = rest.point.clone().addScaledVector( along, spec.radius * ( 0.25 + 0.5 * rnd() ) ).addScaledVector( side, ( rnd() - 0.5 ) * spec.radius * 1.5 );
				this.painter.addDrip( this.layer, {
					point: start, normal: rest.normal, down: along, color, seed: seed + i * 7 + 3,
					// A long run (glass) is a sheet, never thinner than most of a texel of its layer: thinner, it did not show.
					radius: Math.max( 0.004 + 0.004 * rnd(), run > 1 ? this.layer.texelM * 0.75 : 0 ), length: S.drip * run * ( 0.05 + 0.22 * rnd() * rnd() ) * steep, run,
				} );

			}

		}

		this.deformer?.poke( rest.point, dir, Math.min( 1.4, speed / 70 ) );
		return spec;

	}

}
