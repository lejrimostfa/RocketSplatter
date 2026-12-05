// The goods that lie on the floor (levels/products.js `fallen`) as things in the way.
//   shapes()  one hit capsule per pack, for world.setPlayerShape( GOODS, ... ): a ball breaks on a
//             pack as on a body. Capsules, because the world casts boxes only for its static colliders.
//             The newest `maxShapes` packs: the cast walks them all.
//   hit()     a ball broke on one: it takes the paint and is knocked along the ball's way.
//   kick()    a body walks into them: they are pushed along its way and roll off. A body is not
//             stopped: the packs are 10 to 30 cm, and the nav of 35 people is not rebuilt for them.
// No three.js. Event bus: none: the level's runtime wires it (levels/runtime/supermarket.js).

/** The world's id for the packs on the floor (a paintballImpact's playerId). */
export const GOODS = 'goods';

export const FLOOR_DEFAULTS = {
	maxShapes: 400,
	kickReach: 0.4, kickFrom: 0.4, // m round a body's feet, and the speed (m/s) under which it kicks nothing
	kickPush: [ 0.6, 1.1 ], kickLift: [ 0.3, 1.0 ], // share of the body's speed a pack leaves with, and m/s up
	hitPush: [ 1.2, 2.6 ], hitLift: [ 0.6, 1.6 ], spin: 7,
	hitPaint: 0.85, // how much of a ball's colour a pack hit shows
};

const lerp = ( [ a, b ], t ) => a + ( b - a ) * t;

export function createGoodsFloor( { products, params = {} } ) {

	const P = { ...FLOOR_DEFAULTS, ...params }, byId = products.packs;
	let caps = [], seen = - 1;

	function send( p, dx, dz, push, lift, rng ) {

		const side = ( rng() - 0.5 ) * 0.6;
		p.vx = ( dx - dz * side ) * push; p.vz = ( dz + dx * side ) * push; p.vy = lift;
		p.wx = ( rng() - 0.5 ) * P.spin; p.wy = ( rng() - 0.5 ) * P.spin; p.wz = ( rng() - 0.5 ) * P.spin;
		products.loosen( p );

	}

	return {

		params: P,

		/** The capsules of the packs lying on the floor. The same list until that set changes. */
		shapes() {

			if ( seen === products.version ) return caps;
			seen = products.version;
			caps = products.fallen.slice( - P.maxShapes ).map( ( p ) => {

				// Lying: its height runs along its width's axis. `long`: the longer of its two sides on the floor.
				const lie = p.rx !== 0, up = lie ? p.size[ 2 ] : p.size[ 1 ], along = lie ? p.size[ 1 ] : p.size[ 2 ], deep = p.size[ 0 ];
				const yaw = p.yaw + p.ry, cos = Math.cos( yaw ), sin = Math.sin( yaw );
				const [ ax, az, long, short ] = along > deep ? [ sin, cos, along, deep ] : [ cos, - sin, deep, along ];
				const r = Math.min( up, short ) / 2, h = Math.max( 0, long / 2 - r ), y = Math.max( r, up / 2 );
				return { part: 'pack', bone: p.id, r, surface: 'plastic', a: { x: p.x - ax * h, y, z: p.z - az * h }, b: { x: p.x + ax * h, y, z: p.z + az * h } };

			} );
			return caps;

		},

		/** A ball of `color` moving at `velocity` broke on pack `id`. Returns the pack, or null if it no longer lies there. */
		hit( id, color, velocity, rng ) {

			const p = byId[ id ];
			if ( ! p || ! p.down ) return null;
			const l = Math.hypot( velocity.x, velocity.z ) || 1;
			products.paintPack( p, color, P.hitPaint );
			send( p, velocity.x / l, velocity.z / l, lerp( P.hitPush, rng() ), lerp( P.hitLift, rng() ), rng );
			return p;

		},

		/** A body with its feet at `pos`, moving at `vel` (m/s, in plan): the packs at its feet are pushed along. Returns how many. */
		kick( pos, vel, rng ) {

			const speed = Math.hypot( vel.x, vel.z );
			if ( speed < P.kickFrom || ! products.fallen.length ) return 0;
			let n = 0;
			for ( let i = products.fallen.length - 1; i >= 0; i -- ) {

				const p = products.fallen[ i ];
				if ( Math.abs( p.x - pos.x ) > P.kickReach || Math.abs( p.z - pos.z ) > P.kickReach || ( pos.y ?? 0 ) > 0.5 ) continue;
				send( p, vel.x / speed, vel.z / speed, speed * lerp( P.kickPush, rng() ), lerp( P.kickLift, rng() ), rng );
				n ++;

			}

			return n;

		},

	};

}
