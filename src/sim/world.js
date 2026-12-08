// Static world for the simulation: a heightfield ground, box and cylinder
// cover, and the hit capsules of every player. segmentCast() finds the
// nearest hit along a segment. Ballistics and line of sight use it.
// supportAt() gives the heightfield or walkable top under a point (world-support.js).
// No bus traffic: the world only answers queries.

import { castBox, castCyl, castCapsule, castNormal } from './world-shapes.js';
import { supportAt } from './world-support.js';

const D = { x: 0, y: 0, z: 0 };
const P = { x: 0, y: 0, z: 0 };
// Shapes grown by the radius of the thing cast (a ball): sweeping a sphere
// along a segment is casting its centre against the grown shapes. Corners
// come out square instead of round, an error under the radius itself.
const FAT_BOX = { center: null, half: { x: 0, y: 0, z: 0 }, yaw: 0 };
const FAT_CYL = { center: { x: 0, y: 0, z: 0 }, radius: 0, height: 0 };
const FAT_CAP = { a: null, b: null, r: 0 };

/**
 * @param {{ groundAt: (x:number,z:number)=>import('./contracts.js').GroundSample,
 *   colliders?: import('./contracts.js').Collider[], groundStep?: number, ceilingAt?: (x:number,z:number)=>number }} opts
 *   groundStep: march step against the heightfield, metres.
 *   ceilingAt( x, z ): optional, the height of the ceiling over a point. Only a weightless
 *   body reads it (moveFloat.js). Without it the sky is open.
 * @returns {import('./contracts.js').World}
 */
export function createWorld( { groundAt, colliders = [], groundStep = 0.5, ceilingAt = null } ) {

	/** @type {Map<string, import('./contracts.js').HitCapsule[]>} */
	const players = new Map();
	let lift = 0; // radius of the cast, taken off the height above the ground

	// yaw: where the body's front points (yaw 0 looks along -Z). A hit then says how far round the body it landed.
	const facings = new Map();
	function setPlayerShape( id, capsules, yaw ) {

		if ( capsules ) { players.set( id, capsules ); if ( Number.isFinite( yaw ) ) facings.set( id, yaw ); }
		else { players.delete( id ); facings.delete( id ); }

	}

	// Height of a point above the ground. Negative is under it.
	function above( t, a ) {

		P.x = a.x + D.x * t; P.y = a.y + D.y * t; P.z = a.z + D.z * t;
		return P.y - groundAt( P.x, P.z ).y - lift;

	}

	// March from a towards tEnd, then bisect the first crossing.
	// A start under the ground is ignored, so a ball resting on it can leave.
	function castGround( a, len, tEnd ) {

		let f0 = above( 0, a );
		if ( f0 <= 0 ) return Infinity;
		const n = Math.max( 1, Math.ceil( len * tEnd / groundStep ) );
		let t0 = 0;
		for ( let i = 1; i <= n; i ++ ) {

			const t1 = tEnd * i / n;
			const f1 = above( t1, a );
			if ( f1 <= 0 ) {

				let lo = t0, hi = t1;
				for ( let k = 0; k < 24; k ++ ) {

					const mid = ( lo + hi ) / 2;
					if ( above( mid, a ) > 0 ) lo = mid; else hi = mid;

				}

				return hi;

			}

			t0 = t1; f0 = f1;

		}

		return Infinity;

	}

	/**
	 * Nearest hit along a -> b, or null.
	 * @param {import('./contracts.js').V3} a
	 * @param {import('./contracts.js').V3} b
	 * @param {{ ignorePlayerId?: string, radius?: number, ignorePassable?: boolean }} [opts]
	 *   radius: the segment is the path of the centre of a sphere of this radius.
	 *   `point` is where it touches, `t` where its centre is then. A `passable`
	 *   collider (a hedge) is hit unless ignorePassable is true. A collider with `flightCast`
 *   ( a, d, radius, n ) -> t answers itself a cast with a radius: a ball finds its gaps, an eye its plain box.
	 *   A `seeThrough` collider (a pane of glass, a vent's grille) is not there for a cast with no radius: an eye.
	 * @returns {import('./contracts.js').CastHit|null}
	 */
	function segmentCast( a, b, opts ) {

		D.x = b.x - a.x; D.y = b.y - a.y; D.z = b.z - a.z;
		const dd = D.x * D.x + D.y * D.y + D.z * D.z;
		if ( dd < 1e-18 ) return null;
		const len = Math.sqrt( dd );
		const minX = Math.min( a.x, b.x ), maxX = Math.max( a.x, b.x );
		const minY = Math.min( a.y, b.y ), maxY = Math.max( a.y, b.y );
		const minZ = Math.min( a.z, b.z ), maxZ = Math.max( a.z, b.z );

		let best = Infinity, kind = 0, hitShape = null, hitPlayer = null;
		const rad = opts?.radius > 0 ? opts.radius : 0, seeThrough = opts?.ignorePassable === true;
		lift = rad;

		for ( let i = 0; i < colliders.length; i ++ ) {

			const c = colliders[ i ];
			let r, y0, y1;
			if ( c.type === 'box' ) {

				r = Math.hypot( c.half.x, c.half.z ); y0 = c.center.y - c.half.y; y1 = c.center.y + c.half.y;

			} else {

				r = c.radius; y0 = c.center.y; y1 = c.center.y + c.height;

			}

			r += rad;
			if ( maxX < c.center.x - r || minX > c.center.x + r || maxZ < c.center.z - r || minZ > c.center.z + r ) continue;
			if ( maxY < y0 - rad || minY > y1 + rad || ( seeThrough && c.passable ) || ( ! rad && c.seeThrough ) ) continue;
			let shape = c;
			if ( rad && c.type === 'box' ) {

				shape = FAT_BOX; shape.center = c.center; shape.yaw = c.yaw;
				shape.half.x = c.half.x + rad; shape.half.y = c.half.y + rad; shape.half.z = c.half.z + rad;

			} else if ( rad ) {

				shape = FAT_CYL; shape.radius = c.radius + rad; shape.height = c.height + 2 * rad;
				shape.center.x = c.center.x; shape.center.y = c.center.y - rad; shape.center.z = c.center.z;

			}

			// A collider that is not solid to what flies (a rack of shelves: levels/rack.js) casts itself, for a cast with a radius.
			const t = rad && c.flightCast ? c.flightCast( a, D, rad, castNormal.scratch ) : c.type === 'box' ? castBox( shape, a, D ) : castCyl( shape, a, D );
			if ( t < best ) {

				best = t; kind = 1; hitShape = c; castNormal.save();

			}

		}

		const ignore = opts?.ignorePlayerId;
		for ( const [ id, caps ] of players ) {

			if ( id === ignore ) continue;
			for ( let i = 0; i < caps.length; i ++ ) {

				const k = caps[ i ];
				const r = k.r + rad;
				if ( maxX < Math.min( k.a.x, k.b.x ) - r || minX > Math.max( k.a.x, k.b.x ) + r ) continue;
				if ( maxY < Math.min( k.a.y, k.b.y ) - r || minY > Math.max( k.a.y, k.b.y ) + r ) continue;
				if ( maxZ < Math.min( k.a.z, k.b.z ) - r || minZ > Math.max( k.a.z, k.b.z ) + r ) continue;
				let cap = k;
				if ( rad ) { cap = FAT_CAP; cap.a = k.a; cap.b = k.b; cap.r = r; }
				const t = castCapsule( cap, a, D, dd );
				if ( t < best ) {

					best = t; kind = 2; hitShape = k; hitPlayer = id; castNormal.save();

				}

			}

		}

		const tg = castGround( a, len, Math.min( 1, best ) );
		if ( tg < best ) {

			best = tg; kind = 3;

		}

		if ( kind === 0 ) return null;

		const point = { x: a.x + D.x * best, y: a.y + D.y * best, z: a.z + D.z * best };
		let normal, surface, colliderId = null, playerId = null, bodyPart = null;
		if ( kind === 3 ) {

			const g = groundAt( point.x, point.z );
			normal = { x: g.normal.x, y: g.normal.y, z: g.normal.z };
			surface = g.surface; colliderId = 'ground';

		} else {

			normal = castNormal.saved();
			surface = hitShape.surface;
			if ( kind === 1 ) colliderId = hitShape.id;
			else { playerId = hitPlayer; bodyPart = hitShape.part; }

		}

		// Normals face against the travel direction.
		if ( normal.x * D.x + normal.y * D.y + normal.z * D.z > 0 ) {

			normal.x = - normal.x; normal.y = - normal.y; normal.z = - normal.z;

		}

		// From the centre of the sphere to where it touches.
		if ( rad ) { point.x -= normal.x * rad; point.y -= normal.y * rad; point.z -= normal.z * rad; }

		if ( playerId == null ) return { t: best, point, normal, surface, colliderId, playerId, bodyPart };
		// On a body: which capsule (segment: its bone), how far along it (0 at a, 1 at b), and how far round
		// the body (0 = the front, PI = the back, positive toward the body's left).
		const k = hitShape, ax = k.b.x - k.a.x, ay = k.b.y - k.a.y, az = k.b.z - k.a.z, l2 = ax * ax + ay * ay + az * az;
		const along = l2 > 0 ? Math.max( 0, Math.min( 1, ( ( point.x - k.a.x ) * ax + ( point.y - k.a.y ) * ay + ( point.z - k.a.z ) * az ) / l2 ) ) : 0.5;
		const yaw = facings.get( playerId ) ?? 0, sy = Math.sin( yaw ), cy = Math.cos( yaw );
		const around = Math.atan2( - normal.x * cy + normal.z * sy, - normal.x * sy - normal.z * cy );
		return { t: best, point, normal, surface, colliderId, playerId, bodyPart, segment: k.bone ?? null, along, around };

	}

	const world = { colliders, groundAt, segmentCast, setPlayerShape };
	if ( ceilingAt ) world.ceilingAt = ceilingAt;
	world.supportAt = ( x, z, y = Infinity ) => supportAt( world, x, z, y );
	return world;

}
