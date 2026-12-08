// The player body: one SkinnedMesh of rigid segments, a plain THREE.Skeleton
// bound in the rest pose, a marker in the hands, and the solver that sets
// every bone from a MoverState and the aim (FK down the spine, two bone IK
// for legs and arms, a fit that puts the eye at state.eyeHeight). pose()
// ends with root.updateMatrixWorld(true), so eyeWorld, muzzleWorld,
// hitCapsules and restFromWorld read exactly what is drawn.
// Event bus: none. The owner calls pose() each frame, puts its camera at
// eyeWorld(), gives hitCapsules() to world.setPlayerShape, and maps paint
// hits with restFromWorld() before stamping the rest geometry.
// Split out: the skin (mannequinSkin.js), the hit capsules and paint map
// (mannequinHits.js), the arms (mannequinArms.js), the bone tree (mannequinRig.js).

import * as THREE from 'three/webgpu';
import { MOVEMENT_DEFAULTS } from '../sim/movementParams.js';
import { buildMannequinGeometry, REST, LEN, ARMS, EYE } from './mannequinGeometry.js';
import { createPoser, vaultEye, O } from './mannequinPose.js';
import { solveTwoBone, floorMid, aimQuaternion, eulerQuat, clamp, wrapAngle, follow, smooth, damp, secant } from './mannequinIK.js';
import { createFootPlanter } from './mannequinFeet.js';
import { createMarkerModel, createMarkerHold } from './markerModel.js';
import { skinGeometry, skinBindInverses, skinAnchors, headMesh, gloveFor } from './mannequinSkin.js';
import { createHitMap } from './mannequinHits.js';
import { createArmSolver } from './mannequinArms.js';
import { buildBones, writeBones } from './mannequinRig.js';

const TWIST = 70 * Math.PI / 180;
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const FRONT = V( 0, 0, - 1 ), X_AXIS = V( 1, 0, 0 ), Y_AXIS = V( 0, 1, 0 );
const LEG_LENS = [ LEN.thigh, LEN.shin ];
const sub = ( a, b ) => REST[ a ].clone().sub( REST[ b ] );
const LEG_AXES = { L: [ sub( 'shinL', 'thighL' ), sub( 'footL', 'shinL' ) ], R: [ sub( 'shinR', 'thighR' ), sub( 'footR', 'shinR' ) ] };
const EYE_LOCAL = EYE.clone().sub( REST.head );

let bodyCount = 0;

/**
 * @param {{ hideHead?: boolean, markerModel?: ReturnType<typeof createMarkerModel>, params?: object, skin?: object }} [o]
 *   params: the mover's params (step length, speeds), MOVEMENT_DEFAULTS by default.
 *   skin: a generated body (paintballer.js). It is drawn in place of the
 *   tubes, on the same bones. Each of its joints rides the logical bone it
 *   stands for, with its fit as bind matrix.
 */
export function createMannequin( { hideHead = false, markerModel = createMarkerModel(), params = MOVEMENT_DEFAULTS, skin = null } = {} ) {

	const tubes = buildMannequinGeometry( { hideHead } ), { segments } = tubes;
	let { geometry, atlasMetres, anchors } = tubes;
	// A skin is drawn in place of the tubes, on the same bones (mannequinSkin.js).
	if ( skin ) { geometry = skinGeometry( skin, hideHead ); atlasMetres = skin.atlasMetres; }

	// The bone tree, and the solver's body space pose of each bone (mannequinRig.js).
	const { root, bones, list, P, Q, OFF } = buildBones();
	const mesh = new THREE.SkinnedMesh( geometry, new THREE.MeshStandardNodeMaterial( { color: 0x4d5b6b, roughness: 0.85 } ) );
	mesh.castShadow = mesh.receiveShadow = true;
	mesh.frustumCulled = false;
	root.add( mesh );
	root.updateMatrixWorld( true );
	const skeleton = new THREE.Skeleton( list );
	const restWorld = skeleton.boneInverses.map( ( m ) => m.clone().invert() ), boneIdx = Object.fromEntries( list.map( ( b, i ) => [ b.name, i ] ) );
	// Bind matrices of the skin: the fit of a joint, then into its bone's rest frame.
	const skinInv = skin ? skinBindInverses( skin, skeleton.boneInverses, boneIdx ) : null;
	if ( skin ) mesh.bind( new THREE.Skeleton( skin.fit.map( ( j ) => bones[ j.bone ] ), skinInv ), new THREE.Matrix4() );
	else mesh.bind( skeleton );
	// First person: the head left out of the body is drawn on its own, on
	// OUTSIDE_LAYER. The player's own camera does not see that layer, the
	// sun's shadow and any outside view (game.spectate) do.
	const head = skin && hideHead ? headMesh( skin, mesh ) : null;
	if ( head ) root.add( head );
	if ( skin ) anchors = skinAnchors( skin, anchors );
	const marker = markerModel.object, hold = createMarkerHold( markerModel, ARMS );
	bones.handR.add( marker );
	if ( skin?.glove ) for ( const k of [ 'L', 'R' ] ) bones[ 'hand' + k ].add( gloveFor( skin.glove, k ) );
	// The pod rides in the left hand. hopper.js shows it during a reload.
	const podObject = markerModel.pod?.object;
	if ( podObject ) { bones.handL.add( podObject ); podObject.position.copy( hold.pod.position ); podObject.quaternion.copy( hold.pod.quaternion ); }

	// Each body breathes and shifts its weight on its own beat.
	const poser = createPoser( params ), mem = { travelYaw: 0, first: true, dead: 0, travel: 0, t: 0, breath: 0, seed: ( bodyCount ++ ) * 2.4, carry: { x: 0, v: 0 }, eye: { x: 0, v: 0 } };
	// Standing still, the feet stay on the ground and step when the hips turn (mannequinFeet.js).
	const planter = createFootPlanter(), feet = { L: { x: 0, y: 0, z: 0, yaw: 0 }, R: { x: 0, y: 0, z: 0, yaw: 0 }, home: { L: [ 0, 0 ], R: [ 0, 0 ] } };
	const t = { q: new THREE.Quaternion(), q2: new THREE.Quaternion(), v: V(), v2: V() };
	const tmp = { w: V(), e: V(), pole: V(), d: V(), plant: V(), p: V(), hd: V(), straight: V() };
	const M = { pos: V(), q: new THREE.Quaternion() }, eye = V(), ho = { offsets: null, unarmed: false }, rig = { root, bones, P, Q, M, marker };
	// The hit capsules and the paint's map onto the rest body (mannequinHits.js).
	const { hitCapsules, restFromWorld } = createHitMap( { bones, marker, markerModel, hold, ho, skin, skinInv, restWorld, boneIdx } );
	let ctx = null, spec = null, wC = 0, ff = 0, yawRel = 0, aimPitch = 0;
	const reachErr = { L: 0, R: 0 }, armErr = { L: 0, R: 0 };

	const place = ( n, parent ) => P[ n ].copy( OFF[ n ] ).applyQuaternion( Q[ parent ] ).add( P[ parent ] );
	const euler = ( k, out ) => eulerQuat( spec[ O[ k ] ], spec[ O[ k ] + 1 ], spec[ O[ k ] + 2 ], out );
	const vec = ( k, out ) => out.set( spec[ O[ k ] ], spec[ O[ k ] + 1 ], spec[ O[ k ] + 2 ] );
	const yawQ = ( a, out ) => out.setFromAxisAngle( Y_AXIS, a );

	/** Two bone chain a, b, c: IK, floor, then both rotations from the bend actually used. */
	function chain( a, b, c, lens, target, pole, floor, axes, side, q1, q2 ) {

		solveTwoBone( a, target, lens[ 0 ], lens[ 1 ], pole, b, c );
		if ( lens === LEG_LENS ) reachErr[ a === P.thighL ? 'L' : 'R' ] = c.distanceTo( target );
		else armErr[ a === P.upperArmL ? 'L' : 'R' ] = c.distanceTo( target );
		const bend = floorMid( a, c, b, floor ) ? tmp.e.addVectors( a, c ).multiplyScalar( - 0.5 ).add( b ) : pole;
		aimQuaternion( axes[ 0 ], side, tmp.d.subVectors( b, a ), bend, q1 );
		aimQuaternion( axes[ 1 ], side, tmp.d.subVectors( c, b ), bend, q2 );

	}

	// The arms: the marker in both hands, a pod loaded, or empty hands that hang (mannequinArms.js).
	const arms = createArmSolver( { P, Q, t, tmp, hold, M, ho, hideHead, vec, chain } );

	/** FK and IK in body space, pelvis raised by kp, chest pitched by kc. Returns the eye height. */
	function solve( kp, kc ) {

		const twist = clamp( yawRel, - TWIST, TWIST ), body = twist + spec[ O.extra ];
		P.pelvis.set( spec[ O.pelvis ], spec[ O.pelvis + 1 ] + kp, spec[ O.pelvis + 2 ] );
		euler( 'pelvisRot', Q.pelvis );
		place( 'belly', 'pelvis' );
		Q.belly.multiplyQuaternions( Q.pelvis, euler( 'belly', t.q ) ).premultiply( yawQ( body * 0.4, t.q2 ) );
		place( 'chest', 'belly' ).add( vec( 'chestShift', t.v ) );
		Q.chest.multiplyQuaternions( Q.belly, euler( 'chest', t.q ) ).premultiply( yawQ( body * 0.6, t.q2 ) );
		Q.chest.multiply( t.q.setFromAxisAngle( X_AXIS, clamp( kc, - 1.2, 1.2 ) + aimPitch * 0.2 ) );
		place( 'neck', 'chest' );
		// A body seen from outside (a bot, offsets.cheek) sights with its head
		// on the marker: the head takes the whole aim pitch, then tips down and
		// rolls toward the stock by `cheek` radians. The player's own camera
		// rides this head, so the player's offsets carry no cheek.
		const f = ho.offsets, k = f?.cheek ? f.sight || 0 : 0, cheek = k * ( f?.cheek || 0 );
		eulerQuat( clamp( aimPitch, - 1.3, 1.3 ) * ( 0.65 + 0.35 * k ) - cheek * 0.5, clamp( yawRel, - 1.6, 1.6 ), - cheek, Q.head ).multiply( euler( 'head', t.q ) );
		Q.neck.slerpQuaternions( Q.chest, Q.head, 0.35 );
		place( 'head', 'neck' );
		place( 'pack', 'pelvis' ); Q.pack.copy( Q.pelvis );
		for ( const k of [ 'L', 'R' ] ) {

			const th = 'thigh' + k, ft = 'foot' + k, fr = O[ 'footRot' + k ];
			place( th, 'pelvis' );
			vec( ft, tmp.w ).y += kp * ff;
			chain( P[ th ], P[ 'shin' + k ], P[ ft ], LEG_LENS, tmp.w, vec( 'pole' + k, tmp.pole ), 0.06, LEG_AXES[ k ], FRONT, Q[ th ], Q[ 'shin' + k ] );
			eulerQuat( spec[ fr ], spec[ fr + 1 ] + spec[ O.pelvisRot + 1 ] * 0.5, spec[ fr + 2 ], Q[ ft ] );
			place( 'upperArm' + k, 'chest' );

		}

		if ( ho.unarmed ) arms.hang( ctx );
		else arms.holdMarker( spec, ctx, aimPitch, yawRel, twist, mem.dead );
		return eye.copy( EYE_LOCAL ).applyQuaternion( Q.head ).add( P.head ).y;

	}

	/**
	 * Puts the eye at the target height. The knob is the pelvis height for the
	 * upright families and the chest pitch for prone and slide (blended by wC).
	 * When the legs run out of reach, the chest pitch takes the rest.
	 */
	function fitEye( target ) {

		const dp = 1 - wC, dc = 3 * wC, reach = ( LEN.thigh + LEN.shin ) * 0.998, lift = dp * ( 1 - ff );
		solve( 0, 0 );
		let uMax = Infinity;
		if ( lift > 0.01 ) for ( const k of [ 'L', 'R' ] ) {

			const h = P[ 'thigh' + k ], f = vec( 'foot' + k, t.v ), dxz2 = ( h.x - f.x ) ** 2 + ( h.z - f.z ) ** 2;
			if ( dxz2 < reach * reach ) uMax = Math.min( uMax, ( f.y - h.y + Math.sqrt( reach * reach - dxz2 ) ) / lift );

		}

		const a = secant( ( u ) => solve( u * dp, u * dc ) - target, uMax );
		let kc = a.u * dc;
		if ( Math.abs( a.e ) > 0.004 ) kc += clamp( secant( ( u ) => solve( a.u * dp, kc + u ) - target, Infinity ).u, - 0.5, 0.5 );
		solve( a.u * dp, kc );

	}

	/** World point into the body frame (feet origin, turned by bodyYaw). */
	const toBody = ( w, bodyYaw, st, out ) => out.set( w.x - st.pos.x, w.y - st.pos.y, w.z - st.pos.z ).applyAxisAngle( Y_AXIS, - bodyYaw );

	/**
	 * Sets every bone from the mover state. opts: { aimYaw, aimPitch, alive,
	 * firstPerson, marker: { pull, lower, swayX, swayY, recoil }, vaultArc, reachTest,
	 * reload: { reach, at, tilt } while a pod is loaded (reloadAnim.js) }.
	 * vaultArc = false keeps the eye on the mover's vault arc.
	 * unarmed: no marker in the hands: the arms hang, and the marker is no hit shape.
	 * reach: { L, R } for unarmed arms, each { w, at, q } or null: the wrist goes toward `at` and
	 *   the hand turns toward `q` by w (0..1), both in the body frame (the feet, turned by bodyYaw).
	 *   A game whose hands act (ORBITERR player/body.js) uses it. mannequinArms.js hang.
	 * edit( spec, O ): a last change to the blended pose spec before the fit (O: its offsets),
	 *   for a posture the poser has no family for (ORBITERR: seated). Called once a frame.
	 */
	function pose( st, dt = 0, opts = {} ) {

		const alive = opts.alive ?? true, aimYaw = opts.aimYaw ?? st.yaw ?? 0, p = params, mode = st.mode, v = st.vault;
		aimPitch = opts.aimPitch ?? st.pitch ?? 0;
		ho.offsets = opts.marker ?? null; ho.unarmed = !! opts.unarmed;
		const first = mem.first, k = first ? 1 : follow( 0.07, dt ), sliding = mode === 'slide' || mode === 'kneeSlide';
		mem.first = false;
		if ( sliding && st.slide?.dir ) mem.travelYaw = Math.atan2( - st.slide.dir.x, - st.slide.dir.z );
		if ( mode === 'vault' && v?.from && v?.to && Math.hypot( v.to.x - v.from.x, v.to.z - v.from.z ) > 1e-4 ) mem.travelYaw = Math.atan2( v.from.x - v.to.x, v.from.z - v.to.z );
		mem.dead += ( ( alive ? 0 : 1 ) - mem.dead ) * k;
		mem.travel += ( ( alive && ( sliding || mode === 'vault' ) ? 1 : 0 ) - mem.travel ) * k;
		// opts.bodyYaw: the hips may trail the view (aimModel.js turnBody). The chest and head make up the twist.
		const baseYaw = opts.bodyYaw ?? aimYaw;
		const bodyYaw = baseYaw + mem.travel * wrapAngle( mem.travelYaw - baseYaw );
		yawRel = wrapAngle( aimYaw - bodyYaw );
		// opts.reachTest (markerClearance.js): an elbow in cover costs the
		// elbow search, so an arm over a low panel bends round it.
		arms.avoid( alive && opts.reachTest?.near( st.pos ) ? opts.reachTest : null, st, bodyYaw );

		// Velocity in the body frame: right = (cos, 0, -sin), forward = (-sin, 0, -cos).
		const sy = Math.sin( bodyYaw ), cy = Math.cos( bodyYaw ), vx = st.vel?.x ?? 0, vz = st.vel?.z ?? 0;
		const vr = vx * cy - vz * sy, vf = - vx * sy - vz * cy, vl = Math.hypot( vr, vf ), speed = st.speed ?? vl;
		const sprint = alive && mode === 'ground' && st.posture === 'stand' ? smooth( p.jog + 0.3, p.sprint - 0.5, speed ) : 0;
		const c = st.contact, contact = { x: 0, z: 0, roll: 0 };
		if ( alive && c?.colliderId && c.pressure > 0 && mode === 'ground' ) {

			const b = toBody( c.point, bodyYaw, st, tmp.d ), l = Math.hypot( b.x, b.z ) || 1, pr = clamp( c.pressure, 0, 1 );
			Object.assign( contact, { x: b.x / l * 0.035 * pr, z: b.z / l * 0.035 * pr, roll: - Math.sign( b.x ) * 0.08 * pr } );

		}

		// The marker goes to the sprint carry and comes back to the shoulder on a
		// damped spring: it starts and ends slowly, whatever the speed does.
		if ( first ) { mem.carry.x = sprint; mem.carry.v = 0; }
		const carry = clamp( damp( mem.carry, sprint, 0.1, dt ), 0, 1 );
		// Seen from outside, the body has the walk of its trunk, its breath and
		// an eye height that eases in and out. The player's own view rides the
		// head: there the eye stays on the mover's.
		const outside = opts.firstPerson ? 0 : 1;
		mem.t += dt; mem.breath += dt * ( 1.5 + 4.5 * ( st.exertion ?? 0 ) );
		// Feet: planted while the body stands or crouches still, stepping when the hips turn or shift.
		const W = poser.weights, up = W.stand + W.crouch, cr = up > 1e-3 ? W.crouch / up : 0, amp = smooth( 0.05, 0.6, speed );
		const hold = alive && mode === 'ground' && up > 0.9 && amp < 0.3;
		feet.home.L[ 0 ] = - ( p.footOffset + 0.05 * cr ); feet.home.L[ 1 ] = - 0.12 * cr;
		feet.home.R[ 0 ] = p.footOffset + 0.05 * cr; feet.home.R[ 1 ] = 0.08 * cr;
		const planted = planter.update( dt, { pos: st.pos, yaw: bodyYaw, scale: root.scale.x || 1, home: feet.home, hold } );
		const fk = hold || first ? 1 : follow( 0.06, dt );
		for ( const s of [ 'L', 'R' ] ) for ( const a of [ 'x', 'y', 'z', 'yaw' ] ) feet[ s ][ a ] += ( planted[ s ][ a ] - feet[ s ][ a ] ) * fk;

		ctx = {
			outside, time: mem.t, breath: mem.breath, seed: mem.seed, swing: planted.swing,
			alive, amp: smooth( 0.05, 0.6, speed ), phase: st.stride ?? 0, speed, run: clamp( speed / p.sprint, 0, 1 ),
			dirX: vl > 1e-3 ? vr / vl : 0, dirZ: vl > 1e-3 ? vf / vl : 1, lean: alive ? st.lean ?? 0 : 0,
			ax: st.accel?.x ?? 0, az: st.accel?.z ?? 0, carry: Math.max( carry, mem.dead ), contact, reload: alive ? opts.reload : null,
			vaultT: v?.t ?? 0, plantPoint: v?.handPoint ? toBody( v.handPoint, bodyYaw, st, tmp.plant ) : null,
			vaultEye: mode === 'vault' && opts.vaultArc !== false ? vaultEye( st, params ) : 0,
			reach: opts.reach ?? null,
		};
		spec = poser.update( st, dt, ctx );
		wC = clamp( spec[ O.misc + 2 ], 0, 1 );
		ff = mode === 'vault' ? 1 : spec[ O.extra + 2 ];
		for ( const s of [ 'L', 'R' ] ) {

			const f = feet[ s ], o = O[ 'foot' + s ];
			spec[ o ] += f.x; spec[ o + 1 ] += f.y; spec[ o + 2 ] += f.z; spec[ O[ 'footRot' + s ] + 1 ] += f.yaw;

		}

		opts.edit?.( spec, O );

		let eyeAt = st.eyeHeight ?? p.eye.stand;
		if ( ! outside || first || Math.abs( eyeAt - mem.eye.x ) > 1.2 ) { mem.eye.x = eyeAt; mem.eye.v = 0; }
		else eyeAt = damp( mem.eye, eyeAt, W.prone > 0.05 || st.posture === 'prone' ? 0.1 : 0.05, dt );
		fitEye( eyeAt + spec[ O.eye ] + ctx.vaultEye );
		arms.commit();
		writeBones( rig, st, bodyYaw );

	}

	return {
		root, mesh, geometry, atlasMetres, segments, anchors, skeleton, bones, marker, markerModel,
		setMaterial( material ) { mesh.material = material; if ( head ) head.material = material; },
		pose, hitCapsules, restFromWorld,
		/** 0 alive .. 1 eliminated, eased with the raised-marker pose. */
		get dead() { return mem.dead; },
		eyeWorld: ( target = V() ) => target.copy( EYE_LOCAL ).applyMatrix4( bones.head.matrixWorld ),
		headQuaternion: ( target = new THREE.Quaternion() ) => bones.head.getWorldQuaternion( target ),
		muzzleWorld( outPos = V(), outDir = V() ) {

			markerModel.muzzle.getWorldPosition( outPos );
			outDir.setFromMatrixColumn( marker.matrixWorld, 2 ).negate().normalize();
			return outPos;

		},
		/** Family weights, body space eye and the leg and arm IK misses of the last pose, for a debug panel. */
		debug: () => ( { weights: { ...poser.weights }, eyeBody: eye.clone(), legReachError: { ...reachErr }, armReachError: { ...armErr } } ),
	};

}
