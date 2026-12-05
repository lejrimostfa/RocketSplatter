// The player body: one SkinnedMesh of rigid segments, a plain THREE.Skeleton
// bound in the rest pose, a marker in the hands, and the solver that sets
// every bone from a MoverState and the aim (FK down the spine, two bone IK
// for legs and arms, a fit that puts the eye at state.eyeHeight). pose()
// ends with root.updateMatrixWorld(true), so eyeWorld, muzzleWorld,
// hitCapsules and restFromWorld read exactly what is drawn.
// Event bus: none. The owner calls pose() each frame, puts its camera at
// eyeWorld(), gives hitCapsules() to world.setPlayerShape, and maps paint
// hits with restFromWorld() before stamping the rest geometry.

import * as THREE from 'three/webgpu';
import { MOVEMENT_DEFAULTS } from '../sim/movementParams.js';
import { buildMannequinGeometry, BONES, REST, LEN, ARMS, EYE, CAPSULES, SEGMENTS } from './mannequinGeometry.js';
import { createPoser, vaultEye, O } from './mannequinPose.js';
import { solveTwoBone, floorMid, aimQuaternion, eulerQuat, clamp, wrapAngle, follow, smooth, damp, closestOnTube, secant } from './mannequinIK.js';
import { createFootPlanter } from './mannequinFeet.js';
import { createMarkerModel, createMarkerHold } from './markerModel.js';
import { bestElbow, shareTwist, hingeFrames, ELBOW_SEARCH } from './armTwist.js';
import { OUTSIDE_LAYER } from '../render/layers.js';

const TWIST = 70 * Math.PI / 180;
// Share of the hand's roll the forearm bone takes (armTwist.js). The wrist keeps the rest.
const FOREARM_ROLL = 0.5;
// Each hand on its grip also picks its elbow, but a raised elbow costs:
// the arm hangs unless the wrist needs it up. On the left LIFT fades out
// while the hand loads a pod, which keeps the loading arm as measured.
const LIFT = 6, GRIP_ELBOW = { ...ELBOW_SEARCH }, RIGHT_ELBOW = { ...ELBOW_SEARCH, lift: LIFT };
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const FRONT = V( 0, 0, - 1 ), BACK = V( 0, 0, 1 ), X_AXIS = V( 1, 0, 0 ), Y_AXIS = V( 0, 1, 0 );
const ARM_LENS = [ LEN.upperArm, LEN.lowerArm ], LEG_LENS = [ LEN.thigh, LEN.shin ];
const sub = ( a, b ) => REST[ a ].clone().sub( REST[ b ] );
const LEG_AXES = { L: [ sub( 'shinL', 'thighL' ), sub( 'footL', 'shinL' ) ], R: [ sub( 'shinR', 'thighR' ), sub( 'footR', 'shinR' ) ] };
const EYE_LOCAL = EYE.clone().sub( REST.head ), _eyeBody = new THREE.Vector3();

// Normal of triangle `face` of an indexed geometry.
function faceNormal( g, face, out ) {

	const i = g.index.array, p = g.attributes.position, a = V().fromBufferAttribute( p, i[ face * 3 ] ), b = V().fromBufferAttribute( p, i[ face * 3 + 1 ] ), c = V().fromBufferAttribute( p, i[ face * 3 + 2 ] );
	return out.subVectors( b, a ).cross( c.sub( a ) ).normalize();

}

// The contact points of the tubes (seat, knees, shoulders), found again on a
// skin. A point of the game's rest pose is taken through the inverse fit of
// every joint. The joint that lands it nearest to the modelled surface is
// the one it belongs to, and the point is put on that surface.
function skinAnchors( skin, anchors ) {

	const out = {}, m = new THREE.Matrix4(), p = V(), hit = {};
	const inv = skin.fit.map( ( j ) => { const a = j.matrix; return new THREE.Matrix4().set( a[ 0 ], a[ 1 ], a[ 2 ], a[ 3 ], a[ 4 ], a[ 5 ], a[ 6 ], a[ 7 ], a[ 8 ], a[ 9 ], a[ 10 ], a[ 11 ], 0, 0, 0, 1 ).invert(); } );
	for ( const [ name, at ] of Object.entries( anchors ) ) {

		let best = Infinity, point = null, face = - 1;
		for ( const k of inv ) { const h = skin.bvh.closestPointToPoint( p.copy( at.point ).applyMatrix4( k ), hit ); if ( h && h.distance < best ) { best = h.distance; point = h.point.clone(); face = h.faceIndex; } }
		out[ name ] = point ? { ...at, point, normal: faceNormal( skin.geometry, face, V() ) } : at;

	}

	return out;

}

/** The triangles of the skin that the headless body left out, on the body's skeleton. */
function headMesh( skin, body ) {

	const all = skin.geometry.index.array, kept = new Set(), h = skin.headlessIndex, key = ( a, b, c ) => a + ',' + b + ',' + c;
	for ( let i = 0; i < h.length; i += 3 ) kept.add( key( h[ i ], h[ i + 1 ], h[ i + 2 ] ) );
	const rest = [];
	for ( let i = 0; i < all.length; i += 3 ) if ( ! kept.has( key( all[ i ], all[ i + 1 ], all[ i + 2 ] ) ) ) rest.push( all[ i ], all[ i + 1 ], all[ i + 2 ] );
	const g = skin.geometry.clone();
	g.setIndex( new THREE.BufferAttribute( Uint32Array.from( rest ), 1 ) );
	const m = new THREE.SkinnedMesh( g, body.material );
	m.name = 'head';
	m.castShadow = m.receiveShadow = true;
	m.frustumCulled = false;
	m.layers.set( OUTSIDE_LAYER );
	m.bind( body.skeleton, body.bindMatrix );
	return m;

}

/**
 * @param {{ hideHead?: boolean, markerModel?: ReturnType<typeof createMarkerModel>, params?: object, skin?: object }} [o]
 *   params: the mover's params (step length, speeds), MOVEMENT_DEFAULTS by default.
 *   skin: a generated body (paintballer.js). It is drawn in place of the
 *   tubes, on the same bones. Each of its joints rides the logical bone it
 *   stands for, with its fit as bind matrix.
 */
// A glove on the hand bone of side k. skin.glove = { object, d, palm }: the
// mesh of a left glove and its axes (wrist to fist, out of the palm) in its
// own frame. The right one is its mirror. The bone's rest frame is the
// arm's (ARMS: all rest rotations are identity), so the glove's axes are
// turned onto ARMS[ k ].d and ARMS[ k ].palm.
function gloveFor( glove, k ) {

	const g = new THREE.Group(), m = glove.object.clone(), x = k === 'L' ? 1 : - 1;
	m.scale.x *= x;
	m.traverse( ( o ) => { if ( o.isMesh ) { o.castShadow = o.receiveShadow = true; } } );
	g.add( m );
	const d = glove.d.clone(), palm = glove.palm.clone();
	d.x *= x; palm.x *= x;
	aimQuaternion( d, palm, ARMS[ k ].d, ARMS[ k ].palm, g.quaternion );
	if ( glove.offset ) g.position.copy( glove.offset[ k ] );
	g.name = 'glove' + k;
	return g;

}

let bodyCount = 0;

export function createMannequin( { hideHead = false, markerModel = createMarkerModel(), params = MOVEMENT_DEFAULTS, skin = null } = {} ) {

	const tubes = buildMannequinGeometry( { hideHead } ), { segments } = tubes;
	let { geometry, atlasMetres, anchors } = tubes;
	if ( skin ) {

		// First person: the same surface without the head's triangles. With
		// gloves, without the hands too. The attributes are shared.
		geometry = skin.geometry;
		const index = skin.glove ? ( hideHead ? skin.headlessHandlessIndex : skin.handlessIndex ) : hideHead ? skin.headlessIndex : null;
		if ( index ) {

			geometry = new THREE.BufferGeometry();
			for ( const [ k, a ] of Object.entries( skin.geometry.attributes ) ) geometry.setAttribute( k, a );
			geometry.setIndex( new THREE.BufferAttribute( index, 1 ) );
			geometry.boundingBox = skin.geometry.boundingBox; geometry.boundingSphere = skin.geometry.boundingSphere;

		}
		atlasMetres = skin.atlasMetres;

	}

	const root = new THREE.Group(), bones = {}, list = [], P = {}, Q = {}, OFF = {};
	root.name = 'mannequin';
	for ( const [ name, parent, rest ] of BONES ) {

		const b = new THREE.Bone();
		b.name = name;
		b.position.copy( rest ).sub( parent ? REST[ parent ] : V() );
		( parent ? bones[ parent ] : root ).add( b );
		bones[ name ] = b; list.push( b );
		P[ name ] = V(); Q[ name ] = new THREE.Quaternion(); OFF[ name ] = b.position.clone();

	}

	const mesh = new THREE.SkinnedMesh( geometry, new THREE.MeshStandardNodeMaterial( { color: 0x4d5b6b, roughness: 0.85 } ) );
	mesh.castShadow = mesh.receiveShadow = true;
	mesh.frustumCulled = false;
	root.add( mesh );
	root.updateMatrixWorld( true );
	const skeleton = new THREE.Skeleton( list );
	const restWorld = skeleton.boneInverses.map( ( m ) => m.clone().invert() ), boneIdx = Object.fromEntries( list.map( ( b, i ) => [ b.name, i ] ) );
	// Bind matrices of the skin: the fit of a joint, then into its bone's rest frame.
	const skinInv = skin ? skin.fit.map( ( j ) => { const a = j.matrix; return new THREE.Matrix4().set( a[ 0 ], a[ 1 ], a[ 2 ], a[ 3 ], a[ 4 ], a[ 5 ], a[ 6 ], a[ 7 ], a[ 8 ], a[ 9 ], a[ 10 ], a[ 11 ], 0, 0, 0, 1 ).premultiply( skeleton.boneInverses[ boneIdx[ j.bone ] ] ); } ) : null;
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

	const caps = CAPSULES.map( ( [ part, bone, a, b, r, surface ] ) => ( { bone, la: a.clone().sub( REST[ bone ] ), lb: b.clone().sub( REST[ bone ] ), cap: { part, bone, a: V(), b: V(), r, surface } } ) );
	caps.push( { bone: null, la: hold.butt.clone(), lb: markerModel.muzzle.position.clone(), cap: { part: 'marker', a: V(), b: V(), r: 0.045, surface: 'plastic' } } );
	const hitList = caps.map( ( c ) => c.cap ), bareList = hitList.filter( ( c ) => c.part !== 'marker' ), partSegs = {};
	for ( const s of SEGMENTS ) ( partSegs[ s.part ] ??= [] ).push( s );

	// Each body breathes and shifts its weight on its own beat.
	const poser = createPoser( params ), mem = { travelYaw: 0, first: true, dead: 0, travel: 0, t: 0, breath: 0, seed: ( bodyCount ++ ) * 2.4, carry: { x: 0, v: 0 }, eye: { x: 0, v: 0 } };
	// Standing still, the feet stay on the ground and step when the hips turn (mannequinFeet.js).
	const planter = createFootPlanter(), feet = { L: { x: 0, y: 0, z: 0, yaw: 0 }, R: { x: 0, y: 0, z: 0, yaw: 0 }, home: { L: [ 0, 0 ], R: [ 0, 0 ] } };
	const t = { q: new THREE.Quaternion(), q2: new THREE.Quaternion(), v: V(), v2: V(), m: new THREE.Matrix4() };
	const tmp = { w: V(), e: V(), pole: V(), d: V(), plant: V(), p: V(), n: V(), hd: V(), straight: V() };
	// Loading a pod: where the left hand finds one on the pack (pack frame),
	// and how far it swings out around the flank on the way to the hopper.
	const POD_AT = V( - 0.2, 0.02, 0.08 ), SWING = V( - 0.12, 0, - 0.05 ), ld = { pour: V(), pack: V(), q: new THREE.Quaternion() };
	const M = { pos: V(), q: new THREE.Quaternion() }, eye = V(), ho = { offsets: null, unarmed: false };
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

	// A hand that cannot reach its target brings its shoulder toward it first,
	// as the shoulder blade does, by up to REACH_MORE. Then the two bone IK.
	// The arms are the generated body's, 8 cm shorter than the grips were
	// laid out for: holding at 40 degrees up or down, sighting or leaning,
	// the left shoulder comes 5 to 9 cm forward.
	// The hand's rotation Q[ 'hand' + k ] is set before. `free` 0..1 moves the
	// elbow toward where the forearm lines up with the hand (armTwist.js):
	// used while the left hand loads a pod, far from its grip. Then the
	// forearm takes its share of the hand's roll.
	// The memories of the frame before (elbow chosen, twist of the wrist). The
	// eye fit solves several times a frame: each pass reads `was`, writes
	// `now`, and pose() commits once the frame is solved.
	// The elbow search reads cover through this: body frame to world, then the test.
	const avoidCtx = { test: null, st: null, yaw: 0 }, avoidPt = V();
	const avoidElbow = ( e ) => avoidCtx.test( avoidCtx.st.pos, avoidPt.copy( e ).applyAxisAngle( Y_AXIS, avoidCtx.yaw ).add( avoidCtx.st.pos ) );
	const REACH_MORE = 0.1, mem2 = Object.fromEntries( [ 'L', 'R' ].map( ( k ) => [ k, { was: V(), now: V(), on: false, next: false, twist: null, twistNow: null } ] ) );
	const commitArms = () => { for ( const m of Object.values( mem2 ) ) { m.was.copy( m.now ); m.on = m.next; m.twist = m.twistNow; } };
	const arm = ( k, target, free = 0, search = ELBOW_SEARCH ) => {

		const sh = P[ 'upperArm' + k ], short = sh.distanceTo( target ) - ( ARM_LENS[ 0 ] + ARM_LENS[ 1 ] ) * 0.999;
		if ( short > 0 ) sh.add( tmp.p.subVectors( target, sh ).setLength( Math.min( short, REACH_MORE ) ) );
		vec( 'armPole' + k, tmp.pole ).applyQuaternion( Q.chest );
		if ( free > 0 ) {

			const len = tmp.pole.length() || 1, m = mem2[ k ];
			m.next = false;
			if ( bestElbow( sh, target, ARM_LENS[ 0 ], ARM_LENS[ 1 ], Q[ 'hand' + k ], ARMS[ k ].d, BACK, m.on ? m.was : null, tmp.straight, m.twist, search ) ) {

				m.now.copy( tmp.straight ); m.next = true;
				// The pole toward that elbow, from the middle of shoulder and wrist.
				tmp.hd.addVectors( sh, target ).multiplyScalar( 0.5 );
				tmp.pole.multiplyScalar( 1 / len ).lerp( tmp.straight.sub( tmp.hd ).normalize(), free );

			}

		} else mem2[ k ].next = false;

		chain( sh, P[ 'lowerArm' + k ], P[ 'hand' + k ], ARM_LENS, target,
			tmp.pole, 0.05, [ ARMS[ k ].d, ARMS[ k ].d ], BACK, Q[ 'upperArm' + k ], Q[ 'lowerArm' + k ] );
		// Rolls from the elbow's hinge, then the forearm's share of the hand's roll.
		hingeFrames( sh, P[ 'lowerArm' + k ], P[ 'hand' + k ], ARMS[ k ].d, BACK, tmp.pole, Q[ 'upperArm' + k ], Q[ 'lowerArm' + k ] );
		mem2[ k ].twistNow = shareTwist( Q[ 'lowerArm' + k ], Q[ 'hand' + k ], ARMS[ k ].d, FOREARM_ROLL, mem2[ k ].twist );

	};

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

		if ( ho.unarmed ) return hang();
		// Marker from the aim, right hand on its grip (the marker follows if out of reach), then the left hand.
		// offsets.rest keeps a prone marker above the gaze (bodycam.js); the head still looks down.
		const plant = spec[ O.misc + 1 ];
		Object.assign( ho, { shoulder: P.upperArmR, chestP: P.chest, chestQ: Q.chest, aimPitch: aimPitch + ( ho.offsets?.rest || 0 ), yawRel, twist, carry: spec[ O.misc ], out: mem.dead, high: hideHead ? 0 : 1, roll: spec[ O.extra + 1 ], eye: _eyeBody.copy( EYE_LOCAL ).applyQuaternion( Q.head ).add( P.head ) } );
		const w = hold.grip( 'R', hold.place( M, ho ), P.upperArmR, tmp.w, Q.handR ) && tmp.w; // Q.handR from M.q only: the shift below does not change it
		arm( 'R', w, 1, RIGHT_ELBOW );
		M.pos.add( t.v.subVectors( P.handR, w ) );
		hold.grip( 'L', M, P.upperArmL, tmp.w, Q.handL );
		if ( plant > 0 ) tmp.w.lerp( hold.plantWrist( ctx.plantPoint, t.v ), plant );
		// Loading (reloadAnim.js): the left hand leaves the marker for the pack
		// (at 0), then holds the pod over the hopper (at 1) and tips it.
		const load = ctx.reload?.reach > 0 ? ctx.reload : null;
		if ( load ) {

			hold.pourGrip( M, load.tilt, ld.pour, ld.q, P.upperArmL );
			ld.pack.copy( POD_AT ).applyQuaternion( Q.pack ).add( P.pack ).lerp( ld.pour, load.at );
			ld.pack.add( t.v.copy( SWING ).applyQuaternion( Q.chest ).multiplyScalar( Math.sin( Math.PI * load.at ) ) );
			tmp.w.lerp( ld.pack, load.reach );

		}

		if ( plant > 0 ) Q.handL.slerp( hold.plantQ, plant );
		if ( load ) Q.handL.slerp( t.q.copy( Q.pack ).slerp( ld.q, load.at ), load.reach );
		GRIP_ELBOW.lift = LIFT * ( 1 - Math.min( 1, ( load?.reach ?? 0 ) * 2.5 ) );
		arm( 'L', tmp.w, 1, GRIP_ELBOW );
		return eye.copy( EYE_LOCAL ).applyQuaternion( Q.head ).add( P.head ).y;

	}

	// A body with no marker (opts.unarmed: levels/staff.js): each arm hangs from its shoulder, the palm to
	// the thigh, and swings with the walk, one against the other.
	function hang() {

		for ( const k of [ 'L', 'R' ] ) {

			const s = k === 'L' ? - 1 : 1, swing = Math.sin( ctx.phase + ( s > 0 ? Math.PI : 0 ) ) * 0.2 * ctx.amp;
			t.v2.set( s * 0.06, - 1, - 0.06 - swing ).normalize();
			tmp.w.copy( P[ 'upperArm' + k ] ).addScaledVector( t.v2, ( ARM_LENS[ 0 ] + ARM_LENS[ 1 ] ) * 0.97 );
			aimQuaternion( ARMS[ k ].d, ARMS[ k ].palm, t.v2, t.v.set( - s, 0, 0 ), Q[ 'hand' + k ] );
			arm( k, tmp.w );

		}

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

	function writeBones( st, bodyYaw ) {

		root.position.set( st.pos.x, st.pos.y, st.pos.z );
		yawQ( bodyYaw, root.quaternion );
		for ( const [ name, parent ] of BONES ) {

			const b = bones[ name ];
			if ( ! parent ) { b.position.copy( P[ name ] ); b.quaternion.copy( Q[ name ] ); continue; }
			t.q.copy( Q[ parent ] ).invert();
			b.position.subVectors( P[ name ], P[ parent ] ).applyQuaternion( t.q );
			b.quaternion.multiplyQuaternions( t.q, Q[ name ] );

		}

		t.q.copy( Q.handR ).invert();
		marker.position.subVectors( M.pos, P.handR ).applyQuaternion( t.q );
		marker.quaternion.multiplyQuaternions( t.q, M.q );
		root.updateMatrixWorld( true );

	}

	/** World point into the body frame (feet origin, turned by bodyYaw). */
	const toBody = ( w, bodyYaw, st, out ) => out.set( w.x - st.pos.x, w.y - st.pos.y, w.z - st.pos.z ).applyAxisAngle( Y_AXIS, - bodyYaw );

	/**
	 * Sets every bone from the mover state. opts: { aimYaw, aimPitch, alive,
	 * firstPerson, marker: { pull, lower, swayX, swayY, recoil }, vaultArc, reachTest,
	 * reload: { reach, at, tilt } while a pod is loaded (reloadAnim.js) }.
	 * vaultArc = false keeps the eye on the mover's vault arc.
	 * unarmed: no marker in the hands: the arms hang, and the marker is no hit shape.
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
		Object.assign( avoidCtx, { test: alive && opts.reachTest?.near( st.pos ) ? opts.reachTest : null, st, yaw: bodyYaw } );
		GRIP_ELBOW.avoid = RIGHT_ELBOW.avoid = avoidCtx.test ? avoidElbow : null;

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
		};
		spec = poser.update( st, dt, ctx );
		wC = clamp( spec[ O.misc + 2 ], 0, 1 );
		ff = mode === 'vault' ? 1 : spec[ O.extra + 2 ];
		for ( const s of [ 'L', 'R' ] ) {

			const f = feet[ s ], o = O[ 'foot' + s ];
			spec[ o ] += f.x; spec[ o + 1 ] += f.y; spec[ o + 2 ] += f.z; spec[ O[ 'footRot' + s ] + 1 ] += f.yaw;

		}

		let eyeAt = st.eyeHeight ?? p.eye.stand;
		if ( ! outside || first || Math.abs( eyeAt - mem.eye.x ) > 1.2 ) { mem.eye.x = eyeAt; mem.eye.v = 0; }
		else eyeAt = damp( mem.eye, eyeAt, W.prone > 0.05 || st.posture === 'prone' ? 0.1 : 0.05, dt );
		fitEye( eyeAt + spec[ O.eye ] + ctx.vaultEye );
		commitArms();
		writeBones( st, bodyYaw );

	}

	/** HitCapsule list in world space for the last pose. Same objects every call. */
	function hitCapsules() {

		for ( const { bone, la, lb, cap } of caps ) {

			const m = bone ? bones[ bone ].matrixWorld : marker.matrixWorld;
			cap.a.copy( la ).applyMatrix4( m ); cap.b.copy( lb ).applyMatrix4( m );

		}

		return ho.unarmed ? bareList : hitList;

	}

	/**
	 * Maps a hit on the posed body to the rest geometry. Among the segments of
	 * that hit part, the one whose surface is nearest to the point (in its own
	 * bone's rest frame) wins. Returns { point, normal, dir } in rest space,
	 * the point on the rest surface, or null for 'marker' or an unknown part.
	 */
	function restFromWorld( part, worldPoint, worldDir ) {

		if ( skin ) return skinFromWorld( part, worldPoint, worldDir );
		const cand = partSegs[ part ];
		if ( ! cand ) return null;
		const point = V(), normal = V();
		let best = Infinity, bone = null;
		for ( const s of cand ) {

			t.m.copy( bones[ s.bone ].matrixWorld ).invert().premultiply( restWorld[ boneIdx[ s.bone ] ] );
			const d = closestOnTube( s, s.frame, t.v.copy( worldPoint ).applyMatrix4( t.m ), tmp.p, tmp.n );
			if ( d < best ) { best = d; bone = s.bone; point.copy( tmp.p ); normal.copy( tmp.n ); }

		}

		t.m.copy( bones[ bone ].matrixWorld ).invert().premultiply( restWorld[ boneIdx[ bone ] ] );
		return { point, normal, dir: worldDir ? V().copy( worldDir ).transformDirection( t.m ) : null };

	}

	// The skin's version: the hit is taken back to the modelled pose through
	// each joint of the part that was hit, and the joint that lands nearest
	// to the modelled surface wins. The point is then put on that surface.
	const partBones = {}, hitTarget = {};
	for ( const [ part, bone ] of CAPSULES ) ( partBones[ part ] ??= new Set() ).add( bone );
	function skinFromWorld( part, worldPoint, worldDir ) {

		const set = partBones[ part ];
		if ( ! set ) return null;
		let best = Infinity, point = null, face = - 1, joint = - 1;
		for ( let j = 0; j < skin.fit.length; j ++ ) {

			if ( ! set.has( skin.fit[ j ].bone ) ) continue;
			t.m.multiplyMatrices( bones[ skin.fit[ j ].bone ].matrixWorld, skinInv[ j ] ).invert();
			const h = skin.bvh.closestPointToPoint( t.v.copy( worldPoint ).applyMatrix4( t.m ), hitTarget );
			if ( h && h.distance < best ) { best = h.distance; point = h.point.clone(); face = h.faceIndex; joint = j; }

		}

		if ( ! point ) return null;
		t.m.multiplyMatrices( bones[ skin.fit[ joint ].bone ].matrixWorld, skinInv[ joint ] ).invert();
		return { point, normal: faceNormal( skin.geometry, face, V() ), dir: worldDir ? V().copy( worldDir ).transformDirection( t.m ) : null };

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
