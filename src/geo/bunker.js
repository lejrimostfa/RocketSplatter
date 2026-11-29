// An inflatable bunker: a standing can with a domed top, sewn from gores.
// Geometry, a bounded deformation, and the same deformation in JavaScript.
//
// The deformation is not a soft body. It is three cheap, stable terms:
//   dents   up to four local pushes (a ball, a shoulder), each a smooth
//           compact bump on a damped spring
//   bulge   the air pushed out of a dent swells the rest a little
//   sway    the whole can bends from its base and wobbles back
// The vertex shader and deformPoint() run the same formula, so a hit on the
// bent surface can be mapped back to the rest surface exactly (hitDeformed).
//
// Event bus: none here. The game calls poke() from paintballImpact and
// press() from playerContact.

import * as THREE from 'three/webgpu';
import { Fn, uniform, uniformArray, positionLocal, normalLocal, tangentLocal, vec3, float, clamp, cross, normalize, length, max } from 'three/tsl';

export const MAX_DENTS = 4;

export function createBunkerGeometry( { radius = 0.55, height = 1.45, gores = 10, radial = 120, rings = 72, dome = 0.24, foot = 0.1 } = {} ) {

	// Profile from the centre of the base, up the wall, over the dome.
	const prof = [];
	const add = ( r, y ) => prof.push( [ r, y ] );
	const nb = 5, nw = 28, nd = 16;
	add( 0, 0 );
	add( radius - foot, 0 );
	for ( let i = 1; i <= nb; i ++ ) { const a = ( i / nb ) * Math.PI / 2; add( radius - foot + Math.sin( a ) * foot, foot - Math.cos( a ) * foot ); }
	const wallTop = height - dome;
	for ( let i = 1; i <= nw; i ++ ) add( radius, foot + ( wallTop - foot ) * ( i / nw ) );
	for ( let i = 1; i <= nd; i ++ ) { const a = ( i / nd ) * Math.PI / 2; add( Math.cos( a ) * radius, wallTop + Math.sin( a ) * dome ); }
	// Resample by arc length so v is metres along the profile.
	const acc = [ 0 ];
	for ( let i = 1; i < prof.length; i ++ ) acc.push( acc[ i - 1 ] + Math.hypot( prof[ i ][ 0 ] - prof[ i - 1 ][ 0 ], prof[ i ][ 1 ] - prof[ i - 1 ][ 1 ] ) );
	const L = acc[ acc.length - 1 ];
	const at = ( s ) => {

		let i = 1;
		while ( i < acc.length - 1 && acc[ i ] < s ) i ++;
		const t = ( s - acc[ i - 1 ] ) / Math.max( 1e-9, acc[ i ] - acc[ i - 1 ] );
		return [ prof[ i - 1 ][ 0 ] + ( prof[ i ][ 0 ] - prof[ i - 1 ][ 0 ] ) * t, prof[ i - 1 ][ 1 ] + ( prof[ i ][ 1 ] - prof[ i - 1 ][ 1 ] ) * t ];

	};

	const pos = [], uvs = [], idx = [];
	for ( let j = 0; j <= rings; j ++ ) {

		const [ r0, y ] = at( ( j / rings ) * L );
		for ( let i = 0; i <= radial; i ++ ) {

			const th = ( i / radial ) * Math.PI * 2;
			// Seams pull the skin in; the gores swell between them.
			const seam = Math.pow( Math.abs( Math.cos( th * gores / 2 ) ), 10 );
			const r = r0 * ( 1 + 0.012 - 0.03 * seam );
			pos.push( Math.sin( th ) * r, y, Math.cos( th ) * r );
			uvs.push( i / radial, j / rings );

		}

	}

	for ( let j = 0; j < rings; j ++ ) for ( let i = 0; i < radial; i ++ ) {

		const a = j * ( radial + 1 ) + i, b = a + 1, c = a + radial + 1, d = c + 1;
		idx.push( a, b, d, a, d, c );

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( uvs, 2 ) );
	geometry.setIndex( idx );
	geometry.computeVertexNormals();
	// The seam column is two copies of the same vertices: one normal for both.
	const n = geometry.attributes.normal;
	for ( let j = 0; j <= rings; j ++ ) {

		const a = j * ( radial + 1 ), b = a + radial;
		const v = new THREE.Vector3( n.getX( a ) + n.getX( b ), n.getY( a ) + n.getY( b ), n.getZ( a ) + n.getZ( b ) ).normalize();
		n.setXYZ( a, v.x, v.y, v.z ); n.setXYZ( b, v.x, v.y, v.z );

	}

	geometry.computeTangents();
	geometry.computeBoundingSphere();
	geometry.boundingSphere.radius += 0.3; // room for the sway
	return { geometry, metres: [ Math.PI * 2 * radius, L ], radius, height };

}

export function createDeformer( { height = 1.45 } = {} ) {

	const u = {
		dentPos: uniformArray( Array.from( { length: MAX_DENTS }, () => new THREE.Vector4( 0, 0, 0, 0.3 ) ) ), // xyz centre, w radius
		dentDir: uniformArray( Array.from( { length: MAX_DENTS }, () => new THREE.Vector4( 0, 0, - 1, 0 ) ) ), // xyz push, w depth
		sway: uniform( new THREE.Vector3() ), // x, z lean of the top, y squash
	};
	const dents = Array.from( { length: MAX_DENTS }, () => ( { pos: new THREE.Vector3(), dir: new THREE.Vector3( 0, 0, - 1 ), radius: 0.3, depth: 0, vel: 0, target: 0, age: 1e3 } ) );
	const sway = { x: 0, z: 0, vx: 0, vz: 0, squash: 0, vs: 0 };
	// An inflatable is soft: it sways slowly and rings a few times. A ball at
	// match speed leans the top about 10 cm, at 1.6 Hz, and it dies in about
	// a second. The old numbers (sway 190, 0.45 a poke) gave under 3 cm: one
	// or two pixels at play distance, so nobody saw it.
	const SPRING = { dent: 520, dentDamp: 17, sway: 100, swayDamp: 2, squash: 420, squashDamp: 9 };
	const KICK = { dent: 2.4, dentRadius: 0.26, sway: 0.95, squash: 0.25 };
	const MAX_SWAY = 0.25; // m at the top, however fast the hits come

	// The same formula twice: TSL for the GPU, plain numbers for the CPU.
	const deformNode = ( p ) => {

		let q = p, wsum = float( 0 ), total = float( 0 );
		for ( let i = 0; i < MAX_DENTS; i ++ ) {

			const c = u.dentPos.element( i ), d = u.dentDir.element( i );
			const s = clamp( length( p.sub( c.xyz ) ).div( c.w ), 0, 1 );
			const w = float( 1 ).sub( s.mul( s ) );
			const w2 = w.mul( w );
			q = q.add( d.xyz.mul( d.w ).mul( w2 ) );
			wsum = wsum.add( w2 );
			total = total.add( d.w );

		}

		const t = clamp( p.y.div( height ), 0, 1 );
		const out = vec3( p.x, 0, p.z ).div( max( length( vec3( p.x, 0, p.z ) ), 1e-4 ) );
		q = q.add( out.mul( total.mul( 0.07 ).mul( float( 1 ).sub( clamp( wsum, 0, 1 ) ) ).mul( t.mul( float( 1 ).sub( t ) ).mul( 4 ) ) ) );
		const k = t.mul( t );
		return vec3( q.x.add( u.sway.x.mul( k ) ), q.y.sub( u.sway.y.mul( t ) ), q.z.add( u.sway.z.mul( k ) ) );

	};

	const tmp = new THREE.Vector3();
	function deformPoint( p, target = new THREE.Vector3() ) {

		let qx = p.x, qy = p.y, qz = p.z, wsum = 0, total = 0;
		for ( let i = 0; i < MAX_DENTS; i ++ ) {

			const c = u.dentPos.array[ i ], d = u.dentDir.array[ i ];
			const s = Math.min( 1, tmp.set( p.x - c.x, p.y - c.y, p.z - c.z ).length() / c.w );
			const w = 1 - s * s, w2 = w * w;
			qx += d.x * d.w * w2; qy += d.y * d.w * w2; qz += d.z * d.w * w2;
			wsum += w2; total += d.w;

		}

		const t = Math.min( 1, Math.max( 0, p.y / height ) );
		const len = Math.max( Math.hypot( p.x, p.z ), 1e-4 );
		const b = total * 0.07 * ( 1 - Math.min( 1, wsum ) ) * t * ( 1 - t ) * 4;
		qx += p.x / len * b; qz += p.z / len * b;
		const k = t * t, sw = u.sway.value;
		return target.set( qx + sw.x * k, qy - sw.y * t, qz + sw.z * k );

	}

	// Moves the vertices and rebuilds the normal from two neighbours, so the
	// lighting follows the dent.
	function install( material ) {

		material.positionNode = Fn( () => {

			const p0 = positionLocal.toVar(), n0 = normalLocal.toVar(), t0 = tangentLocal.toVar();
			const b0 = cross( n0, t0 );
			const e = 0.012;
			const p = deformNode( p0 ).toVar();
			const pt = deformNode( p0.add( t0.mul( e ) ) ), pb = deformNode( p0.add( b0.mul( e ) ) );
			normalLocal.assign( normalize( cross( pt.sub( p ), pb.sub( p ) ) ) );
			tangentLocal.assign( normalize( pt.sub( p ) ) );
			return p;

		} )();
		return material;

	}

	// A short hit: a dent that rings and dies, and a push on the sway.
	function poke( point, dir, strength = 1 ) {

		const d = freeDent();
		d.pos.copy( point ); d.dir.copy( dir ).normalize(); d.radius = KICK.dentRadius; d.target = 0; d.age = 0;
		d.vel += KICK.dent * strength;
		const l = Math.hypot( dir.x, dir.y, dir.z ) || 1;
		sway.vx += dir.x / l * KICK.sway * strength; sway.vz += dir.z / l * KICK.sway * strength;
		sway.vs += KICK.squash * strength; // the top bobs

	}

	// A held push (a body leaning on the cover). Call every frame while it lasts.
	function press( point, dir, pressure ) {

		let d = dents.find( ( x ) => x.held && x.pos.distanceToSquared( point ) < 0.09 ) ?? freeDent();
		d.held = true; d.fresh = true;
		d.pos.lerp( point, d.age < 0.05 ? 1 : 0.2 ); d.dir.copy( dir ).normalize(); d.radius = 0.36; d.age = 0;
		d.target = 0.075 * Math.min( 1, pressure );
		sway.vx += dir.x * 0.5 * pressure * 0.016; sway.vz += dir.z * 0.5 * pressure * 0.016;

	}

	function freeDent() {

		let best = dents[ 0 ];
		for ( const d of dents ) if ( Math.abs( d.depth ) + Math.abs( d.vel ) * 0.05 < Math.abs( best.depth ) + Math.abs( best.vel ) * 0.05 ) best = d;
		best.depth = 0; best.vel = 0; best.target = 0; best.held = false;
		return best;

	}

	function update( dt ) {

		const h = Math.min( dt, 1 / 30 );
		for ( let i = 0; i < MAX_DENTS; i ++ ) {

			const d = dents[ i ];
			if ( d.held && ! d.fresh ) { d.held = false; d.target = 0; }
			d.fresh = false;
			d.vel += ( ( d.target - d.depth ) * SPRING.dent - d.vel * SPRING.dentDamp ) * h;
			d.depth += d.vel * h;
			d.age += h;
			u.dentPos.array[ i ].set( d.pos.x, d.pos.y, d.pos.z, d.radius );
			u.dentDir.array[ i ].set( d.dir.x, d.dir.y, d.dir.z, d.depth );

		}

		sway.vx += ( - sway.x * SPRING.sway - sway.vx * SPRING.swayDamp ) * h; sway.x += sway.vx * h;
		sway.vz += ( - sway.z * SPRING.sway - sway.vz * SPRING.swayDamp ) * h; sway.z += sway.vz * h;
		const lean = Math.hypot( sway.x, sway.z );
		if ( lean > MAX_SWAY ) { const k = MAX_SWAY / lean; sway.x *= k; sway.z *= k; sway.vx *= k; sway.vz *= k; }
		sway.vs += ( - sway.squash * SPRING.squash - sway.vs * SPRING.squashDamp ) * h; sway.squash += sway.vs * h;
		u.sway.value.set( sway.x, sway.squash, sway.z );

	}

	function reset() {

		for ( const d of dents ) { d.depth = 0; d.vel = 0; d.target = 0; d.held = false; }
		Object.assign( sway, { x: 0, z: 0, vx: 0, vz: 0, squash: 0, vs: 0 } );
		update( 0 );

	}

	// How far the surface is from rest right now, for the HUD and the tests.
	const amount = () => Math.hypot( sway.x, sway.z ) + dents.reduce( ( m, d ) => Math.max( m, Math.abs( d.depth ) ), 0 );

	return { uniforms: u, install, deformPoint, poke, press, update, reset, amount, sway, dents, SPRING, KICK, MAX_SWAY };

}

// Casts a ray at the bent surface and returns the REST point it hits.
// The rest mesh is tested with the ray shifted back by the local
// deformation; three rounds settle it to well under a millimetre for the
// smooth bends above.
//   raycastRest( origin, dir ) -> { point, normal, distance } | null   (rest space)
export function hitDeformed( raycastRest, deformPoint, origin, dir, rounds = 4 ) {

	const off = new THREE.Vector3(), o = new THREE.Vector3(), q = new THREE.Vector3();
	let hit = null;
	for ( let i = 0; i < rounds; i ++ ) {

		hit = raycastRest( o.copy( origin ).sub( off ), dir );
		if ( ! hit ) return null;
		deformPoint( hit.point, q ).sub( hit.point );
		if ( q.distanceToSquared( off ) < 1e-8 ) break;
		off.copy( q );

	}

	hit.offset = off.clone();
	return hit;

}
