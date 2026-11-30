// Paintball marker. Drawn from a generated mesh (useMarkerMesh,
// public/gear/marker.glb, Meshy from an OpenAI concept); the code parts
// below stand in when it is missing: receiver, 0.36 m barrel with a ported tip,
// a smoked hopper on top with its load of paintballs showing through, air
// tank at the back as the stock, grip frame, trigger with its guard, and a
// foregrip. The hopper, its lid, its balls and the pod are in hopperModel.js.
// Local frame: barrel along -Z, up +Y, origin at the trigger grip.
// Child markers: muzzle (barrel tip), gripR (trigger grip), gripL (foregrip
// under the barrel start), butt (back of the tank, against the shoulder).
// createMarkerHold() says how a body holds it: stock at the right shoulder,
// barrel on the aim, or carried low across the chest, or raised when out.
// It also says where the left hand holds a pod over the hopper (pourGrip).
// Event bus: none. The mannequin parents `object` to the right hand and
// `pod.object` to the left.

import * as THREE from 'three/webgpu';
import { aimQuaternion, eulerQuat, clamp } from './mannequinIK.js';
import { createHopperModel, createPodModel, HOPPER, SHELL, POD } from './hopperModel.js';
import { roundedSlab } from 'infinitex/src/tools/unfoldCoords.js';

const BARREL = 0.36;

// Every part's uv is in metres, so the Infinitex matters of players.js keep
// one scale on every face (docs: ~/infinitex/docs/edges.md).
// A box: edges rounded to 0.3 of its thinnest side (at most 3 mm), its
// coordinates unfolded over them, so the anodising runs on round the edges.
const box = ( w, h, d ) => roundedSlab( w, h, d, { radius: Math.min( 0.003, 0.3 * Math.min( w, h, d ) ), segments: 2 } );
// A cylinder: around times the radius, along in metres; its caps take their
// x and z. The tank's dome: unrolled from its pole.
function metric( geo ) {

	const P = geo.attributes.position, U = geo.attributes.uv, q = geo.parameters;
	if ( geo.type === 'SphereGeometry' ) for ( let i = 0; i < U.count; i ++ ) {

		// From the pole, the distance walked over the surface, in the direction
		// of the point: no pinch at the pole as with around and along.
		const x = P.getX( i ), z = P.getZ( i ), l = Math.hypot( x, z ), s = q.radius * Math.acos( Math.min( 1, P.getY( i ) / q.radius ) );
		U.setXY( i, l > 1e-9 ? x / l * s : 0, l > 1e-9 ? z / l * s : 0 );

	} else {

		// The side's vertices come first, the caps' after them.
		const side = ( q.radialSegments + 1 ) * ( q.heightSegments + 1 ), r = ( q.radiusTop + q.radiusBottom ) / 2;
		for ( let i = 0; i < U.count; i ++ ) {

			if ( i < side ) U.setXY( i, U.getX( i ) * 2 * Math.PI * r, U.getY( i ) * q.height );
			else U.setXY( i, P.getX( i ), P.getZ( i ) );

		}

	}

	return geo;

}

const cylinder = ( ...a ) => metric( new THREE.CylinderGeometry( ...a ) );

// Points of the marker, read from the generated mesh (tools/exportGear.py,
// marker frame: origin on top of the trigger grip): the muzzle, the
// foregrip, the end of the bottle against the shoulder. The foregrip post
// spans 20 to 25 cm ahead of the trigger: the left hand takes its back
// face, at 19 cm, which a prone body can still reach (mannequin tests).
// The glove's fist covers the post.
const ANCHORS = { muzzle: [ 0, 0.121, - 0.571 ], gripR: [ 0, 0, 0 ], gripL: [ 0, - 0.01, - 0.19 ], butt: [ 0, 0.073, 0.311 ] };
let markerMesh = null;
/** The generated marker (public/gear/marker.glb), shared by every marker made after. null: the code parts. */
export function useMarkerMesh( object ) { markerMesh = object; }

/** @param {{ ballColor?: number | number[] }} [o]  the colour, or colours, of the paint in the hopper. */
export function createMarkerModel( { ballColor = 0x55e62e } = {} ) {

	const object = new THREE.Group();
	object.name = 'marker';
	const mat = ( color, metalness, roughness, extra = {} ) => new THREE.MeshStandardNodeMaterial( { color, metalness, roughness, ...extra } );
	const body = mat( 0x262b33, 0.6, 0.35 ), dark = mat( 0x15171b, 0.2, 0.8 ), tank = mat( 0x3b424c, 0.85, 0.28 );
	const add = ( geo, material, x, y, z, rx = 0 ) => {

		const m = new THREE.Mesh( geo, material );
		m.position.set( x, y, z );
		m.rotation.x = rx;
		m.castShadow = true;
		object.add( m );
		return m;

	};

	add( box( 0.034, 0.07, 0.24 ), body, 0, 0.065, - 0.05 );
	add( cylinder( 0.014, 0.015, BARREL, 14 ), body, 0, 0.075, - 0.17 - BARREL / 2, Math.PI / 2 );
	add( cylinder( 0.042, 0.042, 0.24, 16 ), tank, 0, 0.045, 0.19, Math.PI / 2 );
	add( metric( new THREE.SphereGeometry( 0.042, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2 ) ), tank, 0, 0.045, 0.31, Math.PI / 2 );
	add( box( 0.03, 0.11, 0.045 ), dark, 0, - 0.02, 0.01, - 0.2 );
	add( box( 0.006, 0.03, 0.008 ), body, 0, 0.005, - 0.035, 0.3 );
	add( box( 0.004, 0.006, 0.06 ), body, 0, - 0.012, - 0.035 );
	add( box( 0.03, 0.08, 0.035 ), dark, 0, - 0.005, - 0.15 );
	add( cylinder( 0.018, 0.022, 0.03, 12 ), dark, 0, 0.11, - 0.04 );
	// Ported tip of the barrel, trigger guard, and the collar that clamps the feed neck.
	add( cylinder( 0.0185, 0.0185, 0.05, 14 ), dark, 0, 0.075, - 0.17 - BARREL + 0.03, Math.PI / 2 );
	add( box( 0.004, 0.004, 0.06 ), body, 0, - 0.034, - 0.03 );
	add( box( 0.004, 0.024, 0.004 ), body, 0, - 0.023, - 0.06 );
	add( cylinder( 0.024, 0.024, 0.012, 14 ), body, 0, 0.106, - 0.04 );
	// The hopper with its lid and its load, and the pod the left hand pours.
	const hopperModel = createHopperModel( { ballColor } ), pod = createPodModel( { ballColor } );
	object.add( hopperModel.group );

	const point = ( name, x, y, z ) => {

		const o = new THREE.Object3D();
		o.name = name;
		o.position.set( x, y, z );
		object.add( o );
		return o;

	};

	const muzzle = point( 'muzzle', ...ANCHORS.muzzle );
	const gripR = point( 'gripR', ...ANCHORS.gripR );
	const gripL = point( 'gripL', ...ANCHORS.gripL );
	const butt = point( 'butt', ...ANCHORS.butt );
	// The generated marker, when loaded (useMarkerMesh): it replaces the
	// parts above, which stay as the stand-in if it failed to load.
	if ( markerMesh ) {

		for ( const o of [ ...object.children ] ) if ( o.isMesh ) object.remove( o );
		const m = markerMesh.clone();
		m.traverse( ( o ) => { if ( o.isMesh ) o.castShadow = o.receiveShadow = true; } );
		object.add( m );

	}
	// Swaps the plain materials for others ( { body, dark, tank } ), on every part that uses them.
	const plain = { body, dark, tank };
	function setMaterials( mats ) {

		const by = new Map( Object.entries( mats ).filter( ( [ k, m ] ) => m && plain[ k ] ).map( ( [ k, m ] ) => [ plain[ k ], m ] ) );
		object.traverse( ( o ) => { if ( o.isMesh && by.has( o.material ) ) o.material = by.get( o.material ); } );

	}

	return { object, muzzle, gripR, gripL, butt, hopper: hopperModel.shell, balls: hopperModel.balls, hopperModel, pod, setMaterials, length: butt.position.z - muzzle.position.z };

}

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const DEG = Math.PI / 180, Z_AXIS = V( 0, 0, 1 );
// Chest frame offsets: shoulder pocket for the butt, carry and "out" grips.
const POCKET = V( - 0.07, 0.05, - 0.05 ), CARRY = V( 0.16, - 0.12, - 0.24 ), UP_AT = V( - 0.1, - 0.25, - 0.3 ), UP_LOW = V( - 0.05, - 0.05, - 0.3 );
// Eliminated: the marker is held up in front of the chest (UP_AT), the
// barrel at 65 degrees and across toward the left shoulder, both hands on
// it, the upper arms below the horizontal. It used to go up over the head:
// the body's shoulder has no clavicle that lifts (paintballer.js), so the
// skin folded into a point there and the sleeve creased. The grey outfit
// says the player is out. The player's own view (o.high 0) keeps its low
// hold (UP_LOW, 60 degrees).
// Wrist to knuckles direction of each hand in the marker frame, and on a planted palm.
const HAND_AXIS = { R: V( 0, - 0.35, - 1 ).normalize(), L: V( 0, - 0.5, - 0.85 ).normalize() };
const PLANT_AXIS = V( 0, - 0.25, - 1 ).normalize();
// Each hand on its grip: how far it turns about the post (radians, 0:
// knuckles along the barrel, + across the marker, away from the hand's own
// side) and tips along it (- down). The left hand slides round the
// foregrip freely. The right hand turns little: the index stays on the
// trigger.
const GRIPS = { L: { turn: [ - 0.3, 1.2 ], tip: [ - 1, 0.45 ], side: 1 }, R: { turn: [ - 0.25, 0.4 ], tip: [ - 0.8, 0.1 ], side: - 1 } };
// Sighting: a point of the bore (marker frame), where it sits from the eye
// (aim frame: 12 cm under the line of sight, 27 cm ahead), and the cant.
// With these the hopper sits low and to the right of the view's centre.
// That cant clears the view of the player behind the eye. Seen from
// outside, a marker laid 66 degrees on its side looks wrong, so a body seen
// from outside (a bot) may pass its own cant and sight point in its offsets.
// The ready hold's bore meets the line of sight this far out: where the shot is zeroed (main.js tryFire).
export const READY_ZERO = 30;
const BORE = V( 0, 0.121, - 0.05 ), SIGHT_AT = V( 0.02, - 0.12, - 0.27 ), SIGHT_CANT = - 1.15, _s = V( 0, 0, 0 ), _at = V( 0, 0, 0 );
// A bot's hold: canted 30 degrees, the bore 8 cm under the eye, the head
// tipped and rolled 0.25 rad onto the stock (mannequin.js). eyeDrop goes to
// the cover test (markerClearance.js), which looks along that bore.
export const BOT_SIGHT = Object.freeze( { cant: - 0.52, cheek: 0.25, sightAt: Object.freeze( [ 0.03, - 0.08, - 0.27 ] ), eyeDrop: 0.08 } );
// Pouring a pod: the opening of the hopper in the marker frame, where the
// mouth of the pod waits beside it (upright) and where it ends (tipped),
// and how far the forearm rolls to tip it, radians.
// Loading: the marker comes off the shoulder and up in front of the chest,
// so the player sees the hopper and the hand that pours. Where the hopper's
// centre goes from the eye (aim frame), and how the marker is turned there:
// nose down, barrel to the left, rolled to the left, lid toward the pod.
const HOPPER_AT = V( HOPPER.x, HOPPER.y, HOPPER.z ), LOAD_AT = V( 0.05, - 0.14, - 0.38 ), LOAD_Q = eulerQuat( - 0.3, 0.3, 0.25 );
const OPENING = HOPPER_AT.clone().add( SHELL.lidPoint );
const POUR = { wait: OPENING.clone().add( V( - 0.075, 0.055, 0 ) ), tip: OPENING.clone().addScaledVector( SHELL.lidNormal, 0.03 ).add( V( - 0.012, 0, 0 ) ), roll: [ 0.15, 2.2 ] };

/**
 * Holding rules for a body whose rest hands are `arms[k] = { d, palm }`
 * (wrist to fingers axis, palm normal). All maths in the body frame.
 */
export function createMarkerHold( model, arms ) {

	const butt = model.butt.position.clone(), wrist = {}, rel = {}, _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qo = new THREE.Quaternion();
	const _v = new THREE.Vector3();
	for ( const k of [ 'L', 'R' ] ) {

		const palm = V( k === 'R' ? - 1 : 1, 0, 0 ), grip = ( k === 'R' ? model.gripR : model.gripL ).position;
		wrist[ k ] = grip.clone().addScaledVector( palm, - 0.03 ).addScaledVector( HAND_AXIS[ k ], - 0.08 );
		rel[ k ] = aimQuaternion( arms[ k ].d, arms[ k ].palm, HAND_AXIS[ k ], palm );

	}

	const plantQ = aimQuaternion( arms.L.d, arms.L.palm, PLANT_AXIS, V( 0, - 1, 0 ) );
	// The pod in the left hand, in the hand bone's frame (origin at the
	// wrist): against the palm, its mouth on the thumb side. The hand holds
	// the lower half, so the mouth end shows past the fingers.
	const podAxis = V( 0, 0, 0 ).crossVectors( arms.L.palm, arms.L.d ).normalize();
	const pod = { position: arms.L.d.clone().multiplyScalar( 0.085 ).addScaledVector( arms.L.palm, POD.radius + 0.008 ).addScaledVector( podAxis, 0.045 ), quaternion: new THREE.Quaternion().setFromUnitVectors( V( 0, 1, 0 ), podAxis ) };
	const _a = V( 0, 0, 0 ), _p = V( 0, 0, 0 );
	return {
		butt, pod,
		/**
		 * Left hand holding the pod over the hopper, for marker pose M. tilt 0:
		 * the pod waits upright beside the opening. tilt 1: the forearm has
		 * rolled, the mouth is in the opening. Sets the wrist and the hand
		 * rotation, body frame.
		 * shoulder (body frame), when given: the hand grips the pod from the
		 * side the arm comes from, knuckles pointing away from the shoulder
		 * across the pod, as a hand holds a bottle. So the forearm can line up
		 * with the hand, and tipping the pod is a roll of the forearm. Without
		 * it the knuckles point along the barrel.
		 */
		pourGrip( M, tilt, outWrist, outQ, shoulder = null ) {

			const roll = POUR.roll[ 0 ] + ( POUR.roll[ 1 ] - POUR.roll[ 0 ] ) * tilt, sn = Math.sin( roll ), cs = Math.cos( roll );
			_a.set( sn, cs, 0 ); // the mouth of the pod, marker frame
			outWrist.lerpVectors( POUR.wait, POUR.tip, tilt ).addScaledVector( _a, - POD.length / 2 ).applyQuaternion( M.q ).add( M.pos ); // the pod's centre
			_a.applyQuaternion( M.q );
			_p.set( cs, - sn, 0 ).applyQuaternion( M.q ); // palm side, knuckles along the barrel
			if ( shoulder ) {

				// Knuckles: from the shoulder to the pod, across the pod. Palm = knuckles x pod.
				_v.subVectors( outWrist, shoulder ).addScaledVector( _a, - _v.subVectors( outWrist, shoulder ).dot( _a ) );
				if ( _v.lengthSq() > 1e-6 ) _p.crossVectors( _v.normalize(), _a );

			}

			aimQuaternion( podAxis, arms.L.palm, _a, _p, outQ );
			return outWrist.sub( _p.copy( pod.position ).applyQuaternion( outQ ) );

		},
		/**
		 * Marker pose M = { pos, q } from the aim and the chest. o: { shoulder,
		 * chestP, chestQ, aimPitch, yawRel, twist, carry, out, roll, offsets }.
		 * offsets = { pull, lower, swayX, swayY, recoil } in the marker frame,
		 * sight 0..1 and load 0..1 (both need o.eye, the eye in the body frame).
		 */
		place( M, o ) {

			eulerQuat( o.aimPitch, o.yawRel, 0, M.q ).multiply( _q.setFromAxisAngle( Z_AXIS, o.roll ) );
			M.pos.copy( butt ).applyQuaternion( M.q ).negate().add( _v.copy( POCKET ).applyQuaternion( o.chestQ ).add( o.shoulder ) );
			M.pos.lerp( _v.copy( CARRY ).applyQuaternion( o.chestQ ).add( o.chestP ), o.carry );
			M.q.slerp( eulerQuat( - 0.75, o.twist + 0.55, 0, _q2 ), o.carry );
			const hi = o.high ?? 1;
			M.pos.lerp( _v.copy( UP_LOW ).lerp( UP_AT, hi ).applyQuaternion( o.chestQ ).add( o.shoulder ), o.out );
			M.q.slerp( eulerQuat( ( 60 + 5 * hi ) * DEG, 0.25 + 0.2 * hi + o.twist, 0, _q2 ), o.out );
			const f = o.offsets ?? {};
			// Where the bore points away from the line of sight: sway and lag
			// (aimModel.js), minus the drop of a lowered marker.
			eulerQuat( ( f.swayY || 0 ) - ( f.lower || 0 ), f.swayX || 0, 0, _qo );
			M.q.multiply( _qo );
			// At the ready (f.ready, 0..1): held up in front of the chest, the
			// bore f.readyAt from the eye (aim frame), barely canted, the muzzle a
			// little down. High enough that the gloves and forearms show at the
			// bottom of the view, as in mask-camera footage, and the hopper sits
			// further out than when sighting.
			if ( f.ready > 0 && o.eye && f.readyAt ) {

				eulerQuat( o.aimPitch, o.yawRel, 0, _q2 );
				_v.copy( _at.fromArray( f.readyAt ) ).applyQuaternion( _q2 ).add( o.eye );
				// The bore points at what the eye looks at, READY_ZERO metres out:
				// carried beside the line of sight, it converges on it. The
				// offsets turn it from there (0 by default).
				const [ ax, ay, az ] = f.readyAt, far = READY_ZERO + az;
				const yaw = Math.atan2( ax, far ) + ( f.readyYaw ?? 0 ), pitch = Math.atan2( - ay, Math.hypot( ax, far ) ) + ( f.readyPitch ?? 0 );
				_q2.multiply( eulerQuat( pitch, yaw, 0, _q ) ).multiply( _qo ).multiply( _q.setFromAxisAngle( Z_AXIS, f.readyCant ?? 0 ) );
				M.q.slerp( _q2, f.ready );
				M.pos.lerp( _v.sub( _s.copy( BORE ).applyQuaternion( M.q ) ), f.ready );

			}

			// Sighting: the marker comes up under the eye and is canted to the
			// right, as players do, so the hopper leaves the line of sight and
			// the eye looks along the top of the barrel. The same offsets apply
			// before the cant, so the bore errs the same way in both holds.
			if ( f.sight > 0 && o.eye ) {

				eulerQuat( o.aimPitch, o.yawRel, 0, _q2 );
				_v.copy( f.sightAt ? _at.fromArray( f.sightAt ) : SIGHT_AT ).applyQuaternion( _q2 ).add( o.eye );
				M.q.slerp( _q2.multiply( _qo ).multiply( _q.setFromAxisAngle( Z_AXIS, f.cant ?? SIGHT_CANT ) ), f.sight );
				M.pos.lerp( _v.sub( _s.copy( BORE ).applyQuaternion( M.q ) ), f.sight );

			}

			// Loading a pod: the hopper comes up into view (f.load, 0..1).
			if ( f.load > 0 && o.eye ) {

				eulerQuat( o.aimPitch, o.yawRel, 0, _q2 );
				_v.copy( LOAD_AT ).applyQuaternion( _q2 ).add( o.eye );
				_v.sub( _s.copy( HOPPER_AT ).applyQuaternion( _q2.multiply( LOAD_Q ) ) );
				M.q.slerp( _q2, f.load );
				M.pos.lerp( _v, f.load );

			}

			// Recoil runs along the marker. The draw back from cover runs along
			// the line of sight, so a lowered marker still comes straight back.
			M.pos.add( _v.set( 0, 0, f.recoil || 0 ).applyQuaternion( M.q ) );
			if ( f.pull ) M.pos.add( _v.set( 0, 0, f.pull ).applyQuaternion( eulerQuat( o.aimPitch, o.yawRel, 0, _q2 ) ) );
			return M;

		},
		/**
		 * Hand k on its grip (the trigger grip, the foregrip), both posts
		 * under the marker, for marker pose M. The hand turns about the post,
		 * and tips along it a little, to face the forearm that comes from
		 * `shoulder` (body frame), as a real hand settles round a grip. So the
		 * wrist stays fairly straight when sighting or aiming low. Within
		 * GRIPS[ k ]. Writes the wrist and the hand rotation, body frame.
		 */
		grip( k, M, shoulder, outWrist, outQ ) {

			const G = GRIPS[ k ], sd = G.side, g = ( k === 'R' ? model.gripR : model.gripL ).position;
			_v.copy( g ).applyQuaternion( M.q ).add( M.pos ).sub( shoulder ).applyQuaternion( _q.copy( M.q ).invert() );
			const turn = clamp( Math.atan2( sd * _v.x, - _v.z ), G.turn[ 0 ], G.turn[ 1 ] );
			const tip = clamp( Math.atan2( _v.y, Math.hypot( _v.x, _v.z ) ), G.tip[ 0 ], G.tip[ 1 ] );
			const c = Math.cos( tip );
			_a.set( sd * Math.sin( turn ) * c, Math.sin( tip ), - Math.cos( turn ) * c ); // wrist to knuckles
			_p.set( sd * Math.cos( turn ), 0, Math.sin( turn ) ); // palm toward the post
			outWrist.copy( g ).addScaledVector( _p, - 0.03 ).addScaledVector( _a, - 0.08 ).applyQuaternion( M.q ).add( M.pos );
			return outQ.multiplyQuaternions( M.q, aimQuaternion( arms[ k ].d, arms[ k ].palm, _a, _p, _q2 ) );

		},
		/** The rotation of a left palm planted on a surface, body frame. */
		plantQ,
		/** Wrist target of hand k for marker pose M. */
		wrist: ( k, M, out ) => out.copy( wrist[ k ] ).applyQuaternion( M.q ).add( M.pos ),
		/** Wrist target of a left palm planted on `point`. */
		plantWrist: ( point, out ) => out.copy( PLANT_AXIS ).multiplyScalar( - 0.08 ).add( point ).add( _v.set( 0, 0.028, 0 ) ),
		/** Hand rotation on the marker, blended toward a planted palm by `plant`. */
		handQ: ( k, M, plant, out ) => {

			out.multiplyQuaternions( M.q, rel[ k ] );
			return plant > 0 ? out.slerp( plantQ, plant ) : out;

		},
	};

}
