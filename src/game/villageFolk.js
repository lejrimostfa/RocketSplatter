// The other people of the village street (SPLAT!), each a routine from
// ai/folk.js and a Meshy body (villager.js createFolkBody):
//   neighbour  gardens in front of her house, 7 s head down, 3 s looking up.
//              She sees the car from there. Seeing the child, she waves and calls.
//   oldman     sits on the bench by the shed, looking up the street. Slow to notice.
//   postman    walks his round: up the road, over the drive's slab to the
//              neighbour's door, to the mayor's gate, down the pavement, home.
//   kid        kicks his ball at the north wall, all day. No eyes.
//   jogger     runs the west lane, end to end. No eyes.
//   socialite  a lady in a green satin dress, heels and sunglasses, a leather bag
//              in her right hand and her phone in her left. She walks the
//              mayor's pavement and stops twice to phone. A witness: she phones him.
//   dog        the mayor's German shepherd, in his garden behind the hedge.
//              Seeing the child, it barks.
// A call is a sound at the child's place (ai/folk.js); splat.js hands it to
// the mayor and the cop with the rest of what the street heard. Nobody here
// chases or catches. No collider and no paint: balls go through them.
// Event bus: none. splat.js forwards their events (said, called).

import * as THREE from 'three/webgpu';
import { createFolk } from '../ai/folk.js';
import { createFolkBody } from './villager.js';
import { groundHeight, BENCH, OLDMAN_POST as BENCH_SEAT } from './village.js';

const EAST = - Math.PI / 2, WEST = Math.PI / 2, NORTH = 0, SOUTH = Math.PI;
const SHOUT = { loudness: 22, every: 12, clip: 'Call', time: 3 };

// The bench by the shed and where the old man stands to sit on it: village.js.
const OLDMAN_POST = { ...BENCH_SEAT, face: EAST };
export const NEIGHBOUR_POST = { x: - 6.05, z: - 5.0, face: EAST };
const KID_POST = { x: - 1.0, z: - 12.2, face: NORTH };
const WALL_Z = - 13.98;

export const FOLK = {
	neighbour: {
		name: 'The neighbour', height: 1.63, route: [ { ...NEIGHBOUR_POST, wait: Infinity } ],
		busy: { clip: 'Garden', on: 7, off: 3 }, sight: { sightRange: 7, fovDeg: 110 }, call: SHOUT,
		lines: { call: [ 'Mayor! There is a child at your car!', 'Yoo-hoo! Mayor! Look!', 'You there! I can see you!' ] },
	},
	oldman: {
		name: 'The old man', height: 1.70, idle: 'Sit', route: [ { ...OLDMAN_POST, wait: Infinity } ], eyeHeight: 1.05,
		sight: { sightRange: 6, fovDeg: 100, noticeNear: 1.0, noticeFar: 4.0 }, call: { ...SHOUT, every: 15 },
		lines: { call: [ 'Hey! Hey, Mayor! Over here!', 'Ah, these children...', 'Mayor! Someone is up to no good!' ] },
	},
	postman: {
		name: 'The postman', height: 1.78, speed: 1.3, sight: { sightRange: 7, fovDeg: 100 }, call: SHOUT,
		route: [
			{ x: - 1.6, z: - 12.5, wait: 2, face: SOUTH }, { x: - 1.6, z: - 1.0 }, { x: - 4.7, z: - 1.0 }, { x: - 6.1, z: - 1.0, wait: 4, face: WEST },
			{ x: - 4.7, z: - 1.0 }, { x: - 1.6, z: - 1.0 }, { x: 2.3, z: 2.25, wait: 4, face: EAST }, { x: 2.2, z: 8.0 }, { x: - 1.6, z: 12.5, wait: 2, face: NORTH },
		],
		lines: { call: [ 'Mayor! Someone is at your car!', 'Oi! What are you doing there?', 'I will tell the mayor!' ] },
	},
	kid: { name: 'The boy', height: 1.30, idle: 'Kick', route: [ { ...KID_POST, wait: Infinity } ] },
	jogger: {
		name: 'The jogger', height: 1.70, speed: 3.0, gait: 'Run',
		route: [ { x: - 2.4, z: - 12.8, wait: 1.5, face: SOUTH }, { x: - 2.4, z: 12.8, wait: 1.5, face: NORTH } ],
	},
	socialite: {
		name: 'The lady in green', height: 1.78, speed: 1.2, idle: 'Phone', sight: { sightRange: 7, fovDeg: 100 }, call: { ...SHOUT, clip: 'Phone' },
		// The mayor's pavement, 0.4 m east of his line, stopping where he does not.
		route: [
			{ x: 2.6, z: - 12.6, wait: 2, face: SOUTH }, { x: 2.6, z: - 7.0, wait: 8, face: WEST }, { x: 2.6, z: 5.0, wait: 6, face: WEST },
			{ x: 2.5, z: 12.6, wait: 2, face: NORTH },
		],
		lines: { call: [ 'Mayor? Darling, there is a child all over your car.', 'Oh my God. A kid is painting the mayor\'s car.', 'Hello? Yes, the mayor, please. It is urgent.' ] },
		carry: 'socialite',
	},
	dog: {
		name: 'The dog', height: 0.9, speed: 1.1, eyeHeight: 0.62, pace: { walk: 1.1, run: 4 },
		route: [ { x: 5.6, z: - 4.6, wait: 5, face: WEST }, { x: 7.6, z: - 3.0, wait: 3 }, { x: 4.8, z: - 2.6, wait: 4, face: WEST } ],
		sight: { sightRange: 6, fovDeg: 150, noticeNear: 0.4, noticeFar: 2.0 }, call: { loudness: 16, every: 8, clip: 'Call', time: 2.5 },
		lines: { call: [ 'Woof! Woof!', 'Grrr... WOOF!' ] },
	},
};

export const FOLK_IDS = Object.keys( FOLK );
export const folkUrl = ( id ) => `${ import.meta.env?.BASE_URL ?? '/' }characters/${ id }.glb`;

/**
 * Where a folk stands: the ground, or a walkable top at street level over it
 * (the drive's slab over the ditch, the covers of the pipe), as ditchWorks.js does.
 * @param {Array} colliders  the village's
 */
export function standOn( colliders ) {

	const tops = colliders.filter( ( c ) => c.walkable && c.type === 'box' && ! c.ladder );
	return ( x, z ) => {

		let y = groundHeight( x, z );
		for ( const c of tops ) {

			const t = c.center.y + c.half.y;
			if ( t < 0.3 && t > y && Math.abs( x - c.center.x ) <= c.half.x && Math.abs( z - c.center.z ) <= c.half.z ) y = t;

		}

		return y;

	};

}

/** The brains alone (no scene): what the tests and splat.js need. */
export function createFolkBrains( { world, rng } ) {

	const ground = standOn( world.colliders );
	const w = { ...world, groundAt: ( x, z ) => ( { y: ground( x, z ) } ) };
	return FOLK_IDS.map( ( id ) => {

		const f = FOLK[ id ];
		return createFolk( { id, world: w, route: f.route, speed: f.speed, gait: f.gait, idle: f.idle, busy: f.busy,
			sight: f.sight ?? null, call: f.call ?? null, lines: f.lines ?? null, eyeHeight: f.eyeHeight ?? f.height * 0.93, rng } );

	} );

}

/** What the lady holds: a cognac leather bag in her right hand, her phone in her left. */
function socialiteCarry() {

	const leather = new THREE.MeshStandardNodeMaterial( { color: 0x5e2f14, roughness: 0.38 } );
	const dark = new THREE.MeshStandardNodeMaterial( { color: 0x3a1a0a, roughness: 0.45 } );
	const gold = new THREE.MeshStandardNodeMaterial( { color: 0xd8b25a, roughness: 0.25, metalness: 1 } );
	const bag = new THREE.Group();
	bag.name = 'bag';
	const add = ( geo, mat, x, y, z ) => { const m = new THREE.Mesh( geo, mat ); m.position.set( x, y, z ); m.castShadow = true; bag.add( m ); return m; };
	// The origin is the top of the handle, in her hand. The bag's length runs fore and aft.
	// A handbag, narrower at the top than at the base, with a flap and a gold clasp.
	const body = new THREE.BoxGeometry( 0.1, 0.19, 0.28, 1, 2, 1 ), pos = body.attributes.position;
	for ( let i = 0; i < pos.count; i ++ ) if ( pos.getY( i ) > 0 ) { pos.setZ( i, pos.getZ( i ) * 0.78 ); pos.setX( i, pos.getX( i ) * 0.8 ); }
	body.computeVertexNormals();
	add( body, leather, 0, - 0.185, 0 );
	add( new THREE.BoxGeometry( 0.086, 0.06, 0.222 ), dark, 0, - 0.12, 0 ).rotation.z = 0.02;
	add( new THREE.BoxGeometry( 0.012, 0.022, 0.034 ), gold, 0.047, - 0.148, 0 );
	const handle = add( new THREE.TorusGeometry( 0.065, 0.008, 8, 16, Math.PI ), dark, 0, - 0.09, 0 );
	handle.rotation.y = Math.PI / 2;
	const phone = new THREE.Group();
	phone.name = 'phone';
	const handset = new THREE.Mesh( new THREE.BoxGeometry( 0.009, 0.15, 0.072 ), new THREE.MeshStandardNodeMaterial( { color: 0x101012, roughness: 0.2, metalness: 0.4 } ) );
	handset.castShadow = true;
	phone.add( handset );
	return [
		{ bone: 'RightHand', object: bag, offset: [ 0, - 0.03, 0 ], hang: true },
		{ bone: 'LeftHand', object: phone, offset: [ 0, - 0.07, 0 ] },
	];

}

/** The bench's back and legs, the flower bed and the ball: decor. */
function addDecor( scene ) {

	const group = new THREE.Group();
	group.name = 'villageFolkDecor';
	const wood = new THREE.MeshStandardNodeMaterial( { color: 0x7a5a3a, roughness: 0.8 } );
	const iron = new THREE.MeshStandardNodeMaterial( { color: 0x2a2a2a, roughness: 0.6, metalness: 0.6 } );
	const box = ( w, h, d, mat, x, y, z ) => { const m = new THREE.Mesh( new THREE.BoxGeometry( w, h, d ), mat ); m.position.set( x, y, z ); m.castShadow = m.receiveShadow = true; group.add( m ); return m; };
	// Bench: its collider is a plain box (village.js, not drawn by villageProps).
	// Drawn here: three seat slats, two back slats, cast iron legs and arms.
	const by = groundHeight( BENCH.x, BENCH.z ), seat = by + BENCH.h, back = BENCH.x - BENCH.w / 2;
	for ( let i = 0; i < 3; i ++ ) box( BENCH.w / 3 - 0.012, 0.035, BENCH.d, wood, back + ( i + 0.5 ) * BENCH.w / 3, seat - 0.018, BENCH.z );
	for ( const y of [ 0.2, 0.36 ] ) box( 0.03, 0.1, BENCH.d, wood, back - 0.01 - y * 0.12, seat + y, BENCH.z ).rotation.z = 0.12;
	for ( const s of [ - 1, 1 ] ) {

		const z = BENCH.z + s * ( BENCH.d / 2 - 0.08 );
		box( 0.045, BENCH.h, 0.045, iron, back + BENCH.w - 0.04, by + BENCH.h / 2, z );
		box( 0.045, BENCH.h + 0.46, 0.045, iron, back + 0.02 - 0.03, by + ( BENCH.h + 0.46 ) / 2, z ).rotation.z = 0.06;
		box( BENCH.w + 0.04, 0.035, 0.05, iron, back + BENCH.w / 2, seat + 0.22, z );
		box( BENCH.w, 0.035, 0.04, iron, back + BENCH.w / 2, by + 0.12, z );

	}
	// The flower bed she tends, along her house.
	const soil = new THREE.MeshStandardNodeMaterial( { color: 0x3b2a1e, roughness: 1 } );
	const ny = groundHeight( NEIGHBOUR_POST.x, NEIGHBOUR_POST.z );
	box( 0.55, 0.06, 3.2, soil, NEIGHBOUR_POST.x - 0.3, ny + 0.02, NEIGHBOUR_POST.z );
	const leaf = new THREE.MeshStandardNodeMaterial( { color: 0x3f6b2a, roughness: 0.9 } );
	const bloom = [ 0xd2443a, 0xe8c23a, 0xf2f0ea, 0xb04aa0 ].map( ( c ) => new THREE.MeshStandardNodeMaterial( { color: c, roughness: 0.7 } ) );
	const bush = new THREE.IcosahedronGeometry( 0.12, 1 ), flower = new THREE.IcosahedronGeometry( 0.035, 0 );
	for ( let i = 0; i < 9; i ++ ) {

		const z = NEIGHBOUR_POST.z - 1.45 + i * 0.36, x = NEIGHBOUR_POST.x - 0.3 + ( ( i * 37 ) % 7 - 3 ) * 0.03;
		const b = new THREE.Mesh( bush, leaf ); b.position.set( x, ny + 0.13, z ); b.scale.y = 0.8; b.castShadow = true; group.add( b );
		for ( let k = 0; k < 4; k ++ ) { const f = new THREE.Mesh( flower, bloom[ ( i + k ) % 4 ] ); f.position.set( x + Math.cos( k * 1.7 + i ) * 0.09, ny + 0.2 + ( k % 2 ) * 0.03, z + Math.sin( k * 1.7 + i ) * 0.09 ); group.add( f ); }

	}

	// The boy's ball.
	const ball = new THREE.Mesh( new THREE.IcosahedronGeometry( 0.11, 2 ), new THREE.MeshStandardNodeMaterial( { color: 0xf2f2ee, roughness: 0.5 } ) );
	ball.castShadow = true;
	group.add( ball );
	scene.add( group );
	return { group, ball };

}

/**
 * The folk of the street, drawn. A body whose GLB did not load is skipped.
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {object} o.world
 * @param {Record<string, object>} o.gltfs  id -> loadVillager( folkUrl( id ) )
 */
export function createVillageFolk( { scene, world, gltfs = {}, rng } ) {

	const brains = createFolkBrains( { world, rng } );
	const bodies = new Map();
	for ( const b of brains ) {

		const g = gltfs[ b.id ];
		const carry = FOLK[ b.id ].carry === 'socialite' ? socialiteCarry() : [];
		if ( g && scene ) bodies.set( b.id, createFolkBody( { scene, gltf: g, height: FOLK[ b.id ].height, pace: FOLK[ b.id ].pace, carry } ) );

	}

	const decor = scene ? addDecor( scene ) : null;
	const kick = gltfs.kid?.animations.find( ( a ) => a.name === 'Kick' )?.duration ?? 2;
	let t = 0;

	return {
		brains, bodies,
		reset() { t = 0; for ( const b of brains ) b.reset(); },
		/**
		 * One frame: each folk lives its routine and looks at the child.
		 * @returns {{ sounds: Array, events: Array<{ id, name, e }> }}
		 */
		update( dt, frame ) {

			t += dt;
			const sounds = [], events = [];
			for ( const b of brains ) {

				const o = b.think( dt, frame );
				bodies.get( b.id )?.update( dt, o.pos, o.yaw, o.clip, o.speed );
				sounds.push( ...o.sounds );
				for ( const e of o.events ) events.push( { id: b.id, name: FOLK[ b.id ].name, e } );

			}

			// The ball: kicked at the middle of the clip, off the wall and back to his foot.
			if ( decor ) {

				const p = ( ( t / kick ) + 0.5 ) % 1, out = p < 0.45 ? p / 0.45 : 1 - ( p - 0.45 ) / 0.55;
				const z0 = KID_POST.z - 0.35, z = z0 + ( WALL_Z + 0.12 - z0 ) * out;
				decor.ball.position.set( KID_POST.x + 0.1, groundHeight( KID_POST.x, z ) + 0.11, z );
				decor.ball.rotation.x -= dt * 6 * ( p < 0.45 ? 1 : - 1 );

			}

			return { sounds, events };

		},
	};

}
