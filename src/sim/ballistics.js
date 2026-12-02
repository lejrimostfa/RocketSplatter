// Live paintballs: finite speed, never hitscan. A fixed pool of balls is
// stepped in fixed substeps; each substep casts its swept segment against
// the world and asks impact.js whether the ball breaks or bounces.
// Bus: emits shotFired, paintballImpact, paintballExpired, paintballPassed.
// It only reports impacts. rules.js decides eliminations.

import { PAINTBALL_DEFAULTS, dragAccel, dragK, integrateStep, simulateTrajectory } from './flight.js';
import { IMPACT_DEFAULTS, resolveImpact } from './impact.js';
import { gauss, mulberry32 } from './rng.js';

export { PAINTBALL_DEFAULTS, dragAccel, dragK, integrateStep, simulateTrajectory };

const SHOOTER_GRACE = 0.05; // s, the shooter's own capsules are ignored this long
const MAX_SUBSTEPS = 64; // per step() call, so a long stall cannot spiral
const MIN_BOUNCE_SPEED = 1; // m/s, a slower bounce comes to rest
const LIFT_OFF = 0.002; // m, a bounced ball restarts this far off the surface
const FLOOR_Y = - 100; // m, below this a ball has left the world

/**
 * @param {{ bus?: { emit: Function }, world?: import('./contracts.js').World,
 *   params?: Partial<typeof PAINTBALL_DEFAULTS> & { impact?: object }, rng?: () => number }} opts
 *   params.impact: overrides of IMPACT_DEFAULTS.
 */
export function createBallistics( { bus, world, params = {}, rng = mulberry32( 0x9e3779b9 ) } = {} ) {

	const p = { ...PAINTBALL_DEFAULTS, ...params };
	p.wind = { ...PAINTBALL_DEFAULTS.wind, ...params.wind };
	p.impact = { ...IMPACT_DEFAULTS, ...params.impact };
	const emit = bus ? ( type, payload ) => bus.emit( type, payload ) : () => {};

	const projectiles = [];
	for ( let i = 0; i < p.maxProjectiles; i ++ ) {

		projectiles.push( {
			alive: false, id: - 1, shooterId: null, color: null, age: 0, bounces: 0, seed: 0,
			pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, prev: { x: 0, y: 0, z: 0 },
			passed: new Set(), // listeners already told about this ball
		} );

	}

	const listeners = new Map();
	// The ball is a sphere: it does not fit through a gap narrower than itself.
	const castOpts = { ignorePlayerId: undefined, radius: p.diameter / 2 };
	let nextId = 1, acc = 0, clock = 0;

	function expire( b, reason ) {

		b.alive = false;
		emit( 'paintballExpired', { projId: b.id, reason } );

	}

	// kind: what the ball is filled with ('paint' by default, 'soap' in SPLAT!). It rides on the events.
	function fire( { shooterId, origin, dir, color, t, kind = 'paint' } ) {

		let b = projectiles.find( ( q ) => ! q.alive );
		if ( ! b ) {

			b = projectiles.reduce( ( o, q ) => ( q.age > o.age ? q : o ) );
			expire( b, 'time' );

		}

		// Unit dir, then two perpendicular axes for the dispersion.
		const dl = Math.hypot( dir.x, dir.y, dir.z ) || 1;
		const dx = dir.x / dl, dy = dir.y / dl, dz = dir.z / dl;
		const upY = Math.abs( dy ) < 0.99;
		let ux = upY ? - dz : 0, uy = upY ? 0 : dz, uz = upY ? dx : - dy;
		const ul = Math.hypot( ux, uy, uz );
		ux /= ul; uy /= ul; uz /= ul;
		const wx = uy * dz - uz * dy, wy = uz * dx - ux * dz, wz = ux * dy - uy * dx;
		const ta = Math.tan( gauss( rng ) * p.dispersionSigma ), tb = Math.tan( gauss( rng ) * p.dispersionSigma );
		let nx = dx + ux * ta + wx * tb, ny = dy + uy * ta + wy * tb, nz = dz + uz * ta + wz * tb;
		const speed = Math.max( 0, p.muzzleSpeed + gauss( rng ) * p.speedSigma );
		const s = speed / Math.hypot( nx, ny, nz );
		nx *= s; ny *= s; nz *= s;

		b.alive = true; b.id = nextId ++; b.shooterId = shooterId; b.color = color; b.kind = kind;
		b.age = 0; b.bounces = 0; b.seed = Math.floor( rng() * 4294967296 ) >>> 0;
		b.passed.clear();
		b.pos.x = b.prev.x = origin.x; b.pos.y = b.prev.y = origin.y; b.pos.z = b.prev.z = origin.z;
		b.vel.x = nx; b.vel.y = ny; b.vel.z = nz;
		emit( 'shotFired', {
			projId: b.id, shooterId, origin: { ...origin }, velocity: { x: nx, y: ny, z: nz }, color, kind, t: t ?? clock,
		} );
		return b.id;

	}

	// Near miss: the ball passed its closest point to a listener on a -> e.
	function nearMiss( b, a, e ) {

		const ex = e.x - a.x, ey = e.y - a.y, ez = e.z - a.z;
		const dd = ex * ex + ey * ey + ez * ez;
		for ( const [ id, L ] of listeners ) {

			if ( id === b.shooterId || b.passed.has( id ) ) continue;
			const u = dd > 0 ? ( ( L.x - a.x ) * ex + ( L.y - a.y ) * ey + ( L.z - a.z ) * ez ) / dd : 0;
			if ( u >= 1 ) continue; // still closing in
			const uc = Math.max( 0, u );
			const point = { x: a.x + ex * uc, y: a.y + ey * uc, z: a.z + ez * uc };
			const distance = Math.hypot( L.x - point.x, L.y - point.y, L.z - point.z );
			if ( distance >= p.nearMissRadius ) continue;
			b.passed.add( id );
			const speed = Math.hypot( b.vel.x, b.vel.y, b.vel.z ) || 1;
			emit( 'paintballPassed', { projId: b.id, listenerId: id, distance, speed, point, dir: { x: b.vel.x / speed, y: b.vel.y / speed, z: b.vel.z / speed }, seed: b.seed } );

		}

	}

	function impact( b, hit ) {

		const r = resolveImpact( { velocity: b.vel, normal: hit.normal, surface: hit.surface, bounces: b.bounces, rng, params: p.impact } );
		emit( 'paintballImpact', {
			projId: b.id, shooterId: b.shooterId, point: hit.point, normal: hit.normal,
			velocity: { ...b.vel }, speed: r.speed, angle: r.angle, surface: hit.surface,
			colliderId: hit.colliderId, playerId: hit.playerId, bodyPart: hit.bodyPart,
			segment: hit.segment ?? null, along: hit.along ?? null, around: hit.around ?? null,
			outcome: r.outcome, color: b.color, kind: b.kind, seed: b.seed, t: clock,
		} );
		if ( r.outcome === 'break' ) {

			b.alive = false;
			return;

		}

		b.bounces ++;
		const v = r.bounceVelocity;
		if ( b.bounces > p.maxBounces || Math.hypot( v.x, v.y, v.z ) < MIN_BOUNCE_SPEED ) return expire( b, 'ground' );
		const n = hit.normal;
		// hit.point is where the ball touched: its centre restarts a radius off.
		const off = castOpts.radius + LIFT_OFF;
		b.prev.x = b.pos.x = hit.point.x + n.x * off; b.prev.y = b.pos.y = hit.point.y + n.y * off; b.prev.z = b.pos.z = hit.point.z + n.z * off;
		b.vel.x = v.x; b.vel.y = v.y; b.vel.z = v.z;

	}

	function advance( b, h ) {

		castOpts.ignorePlayerId = b.age < SHOOTER_GRACE ? b.shooterId : undefined;
		b.prev.x = b.pos.x; b.prev.y = b.pos.y; b.prev.z = b.pos.z;
		integrateStep( b.pos, b.vel, p, h );
		b.age += h;
		const hit = world ? world.segmentCast( b.prev, b.pos, castOpts ) : null;
		if ( hit?.playerId != null ) b.passed.add( hit.playerId ); // a hit is not a near miss
		if ( listeners.size ) nearMiss( b, b.prev, hit ? hit.point : b.pos );
		if ( hit ) impact( b, hit );
		if ( ! b.alive ) return;
		if ( b.age >= p.maxLife ) expire( b, 'time' );
		else if ( b.pos.y < FLOOR_Y ) expire( b, 'range' );

	}

	/** Advance by dt in fixed substeps. t: round clock, stamped on events. */
	function step( dt, t ) {

		if ( t !== undefined ) clock = t;
		const h = p.substep;
		acc += dt;
		let n = 0;
		while ( acc >= h - 1e-9 && n < MAX_SUBSTEPS ) {

			acc -= h; n ++;
			for ( let i = 0; i < projectiles.length; i ++ ) if ( projectiles[ i ].alive ) advance( projectiles[ i ], h );

		}

		if ( n === MAX_SUBSTEPS ) acc = 0;

	}

	function setListener( id, pos ) {

		if ( ! pos ) return void listeners.delete( id );
		const L = listeners.get( id );
		if ( L ) { L.x = pos.x; L.y = pos.y; L.z = pos.z; } else listeners.set( id, { x: pos.x, y: pos.y, z: pos.z } );

	}

	function clear() {

		for ( const b of projectiles ) b.alive = false;
		acc = 0;

	}

	return {
		get params() { return p; },
		set params( v ) { Object.assign( p, v ); },
		projectiles, fire, step, setListener, clear,
	};

}
