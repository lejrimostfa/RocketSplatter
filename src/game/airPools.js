// The things of the living air that are born, live and fade on the CPU.
// A few dozen at most, written into small buffers the GPU reads.
//   createWispPool  faint dust wisps that slide along the lane in the wind.
//                   Born on the lane near the camera, carried by the wind,
//                   gone after some seconds. A gust strengthens them.
//   createFlyPool   the odd lone insect that crosses near the camera.
// Each pool keeps `data`: 4 floats a member, x, y, z and alpha (0 is unseen).
// Pure code, no three.js: it runs in the unit tests.
// Event bus: none. airLife.js calls update( dt, ... ) once a frame.

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

/**
 * `pick( out )` fills out.x, out.z with a birth point near the camera on the
 * lane and returns false when it found none. `ground( x, z )` is the height.
 * `velocityAt( x, z, out )` and `gustAt( x, z )` are the wind.
 */
export function createWispPool( { count = 10, rnd, pick, ground, velocityAt, gustAt, life = [ 6, 12 ], drag = 0.8 } ) {

	const data = new Float32Array( count * 4 ), shape = new Float32Array( count * 4 ); // shape: length, width, seed, strength
	const age = new Float32Array( count ), span = new Float32Array( count ), px = new Float32Array( count ), pz = new Float32Array( count ), lift = new Float32Array( count );
	const p = { x: 0, z: 0 }, v = { x: 0, z: 0 };
	let born = 0;

	const birth = ( i, early ) => {

		if ( ! pick( p ) ) { span[ i ] = 0; age[ i ] = 0; data[ i * 4 + 3 ] = 0; return false; }
		px[ i ] = p.x; pz[ i ] = p.z;
		span[ i ] = life[ 0 ] + ( life[ 1 ] - life[ 0 ] ) * rnd();
		age[ i ] = early ? rnd() * span[ i ] : 0; // at the start, spread so they do not all rise together
		shape[ i * 4 ] = 1.6 + 1.6 * rnd(); shape[ i * 4 + 1 ] = 0.22 + 0.2 * rnd(); shape[ i * 4 + 2 ] = rnd() * 100; shape[ i * 4 + 3 ] = 0.4 + 0.6 * rnd();
		lift[ i ] = 0.04 + 0.12 * rnd();
		born ++;
		return true;

	};

	for ( let i = 0; i < count; i ++ ) birth( i, true );

	return {
		count, data, shape,
		get born() { return born; },
		/** Moves every wisp with the wind, fades it in and out, and replaces the dead. */
		update( dt ) {

			for ( let i = 0; i < count; i ++ ) {

				const o = i * 4;
				if ( span[ i ] <= 0 ) { birth( i, false ); if ( span[ i ] <= 0 ) continue; }
				age[ i ] += dt;
				if ( age[ i ] >= span[ i ] ) { birth( i, false ); continue; }
				velocityAt( px[ i ], pz[ i ], v );
				px[ i ] += v.x * drag * dt; pz[ i ] += v.z * drag * dt;
				const k = age[ i ] / span[ i ];
				// In: first fifth. Out: last half. The gust decides the strength.
				const env = smooth( 0, 0.2, k ) * ( 1 - smooth( 0.5, 1, k ) );
				data[ o ] = px[ i ]; data[ o + 2 ] = pz[ i ];
				data[ o + 1 ] = ground( px[ i ], pz[ i ] ) + lift[ i ] + shape[ o + 1 ] * 0.5;
				data[ o + 3 ] = env * shape[ o + 3 ] * ( 0.25 + 0.75 * gustAt( px[ i ], pz[ i ] ) );

			}

		},
	};

}

/**
 * Lone flies. One flies at a time per slot: it starts about `reach` metres
 * from the camera, crosses on a line that passes within 1 to 3 m, zigzags a
 * little and is gone at the other side. Then it rests some seconds.
 */
export function createFlyPool( { count = 3, rnd, ground, reach = 7, speed = [ 1.2, 2.6 ], rest = [ 3, 14 ] } ) {

	const data = new Float32Array( count * 4 );
	const sx = new Float32Array( count ), sz = new Float32Array( count ), ex = new Float32Array( count ), ez = new Float32Array( count );
	const t = new Float32Array( count ), dur = new Float32Array( count ), wait = new Float32Array( count ), hgt = new Float32Array( count ), ph = new Float32Array( count );
	for ( let i = 0; i < count; i ++ ) wait[ i ] = rest[ 0 ] * rnd() * 2;

	return {
		count, data,
		update( dt, cx, cz ) {

			for ( let i = 0; i < count; i ++ ) {

				const o = i * 4;
				if ( wait[ i ] > 0 ) {

					wait[ i ] -= dt; data[ o + 3 ] = 0;
					if ( wait[ i ] > 0 ) continue;
					// Start: a point on a ring around the camera, aimed past it.
					const a = rnd() * Math.PI * 2, off = ( rnd() < 0.5 ? - 1 : 1 ) * ( 1 + 2 * rnd() ), c = Math.cos( a ), s = Math.sin( a );
					sx[ i ] = cx + c * reach - s * off; sz[ i ] = cz + s * reach + c * off;
					ex[ i ] = cx - c * reach - s * off; ez[ i ] = cz - s * reach + c * off;
					dur[ i ] = 2 * reach / ( speed[ 0 ] + ( speed[ 1 ] - speed[ 0 ] ) * rnd() );
					t[ i ] = 0; hgt[ i ] = 0.7 + 1.5 * rnd(); ph[ i ] = rnd() * 6.28;

				}

				t[ i ] += dt;
				const k = t[ i ] / dur[ i ];
				if ( k >= 1 ) { wait[ i ] = rest[ 0 ] + ( rest[ 1 ] - rest[ 0 ] ) * rnd(); data[ o + 3 ] = 0; continue; }
				// A zigzag across the line, and a bob.
				const zz = 0.35 * Math.sin( t[ i ] * 7 + ph[ i ] ) + 0.2 * Math.sin( t[ i ] * 13.3 );
				const dx = ex[ i ] - sx[ i ], dz = ez[ i ] - sz[ i ], len = Math.hypot( dx, dz ) || 1;
				const x = sx[ i ] + dx * k - dz / len * zz, z = sz[ i ] + dz * k + dx / len * zz;
				data[ o ] = x; data[ o + 2 ] = z;
				data[ o + 1 ] = ground( x, z ) + hgt[ i ] + 0.25 * Math.sin( t[ i ] * 5 + ph[ i ] * 2 );
				data[ o + 3 ] = smooth( 0, 0.12, k ) * ( 1 - smooth( 0.88, 1, k ) );

			}

		},
	};

}
