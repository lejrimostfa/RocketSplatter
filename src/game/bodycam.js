// The camera of a player wearing an action camera on the mask.
// It never invents motion: every term has a cause in the body.
//   body    the eye of the posed mannequin (footfalls, crouch, slide, vault)
//   gait    small roll and yaw with the stride, growing with speed
//   sprint  unstable: band-limited jitter above running speed, a head bob,
//           a shoulder swing and a jolt at each footfall (RUN_CAM); the
//           lowered marker bounces with the steps
//   inertia the head pitches into braking and rolls into side pushes
//   breath  slow pitch, faster and deeper with exertion
//   balance a standing body never stands still: the head drifts slowly as it
//           keeps its balance, and a fine tremor rides on top (HANDHELD)
//   knocks  springs kicked by landings, near misses and hits; they ring
//           and settle, so stopping behind cover lets the view come to rest
// The marker has its own lag: it trails the view when turning, drops when
// sprinting, kicks when fired, and is drawn back then lowered when cover
// is in its way (markerClearance.js).
// Sighting (right mouse) brings it up under the eye, canted, and narrows
// the field of view by aimZoom.
// Settings: `stabilization` 0..1 filters the fast terms, `intensity`
// scales all of them. Event bus: listens to paintballPassed, footstep
// (land), shotFired, playerEliminated for the local player.

import * as THREE from 'three/webgpu';
import { createAimModel } from './aimModel.js';
import { createTuck } from './markerClearance.js';

const CRAWL_PULL = 0.06; // m the marker rides forward and back with each crawl stroke
// Prone, the marker rests on the elbows: it pitches down to 17 degrees at
// most. Looking lower moves the head alone, so the hands stay in view.
const PRONE_REST = - 0.3;
// Over a vault the eyes go to the hand planted on the top: the view pitches
// down to it while the hand bears the weight (the same window as the pose,
// mannequinPose.js vault), then comes back to the aim for the landing.
const VAULT_LOOK = 1; // share of the pitch to the hand point
const BODY_REACH = 0.3; // m the lens may follow the posed eye away from the simulation's anchor
const smooth = ( a, b, x ) => { const u = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return u * u * ( 3 - 2 * u ); };
// A sprint seen through a camera on the mask, as in bodycam footage. Each
// footfall drops the head and jolts it toward the planted foot, and the
// stride swings the shoulders. Full at a sprint, nothing below a jog. The
// head is lowest at the footfall (state.stride at a multiple of PI).
// Amplitudes: m for the bob, rad for the angles, rad/s for the jolt kicks.
const RUN_CAM = { bob: 0.028, pitch: 0.022, roll: 0.045, yaw: 0.02, jitter: 1.6, joltPitch: 0.8, joltRoll: 0.45, joltYaw: 0.3, marker: 0.06 };
// Balance and tremor, from a camera worn on a head (the user, 2026-12-08:
// the view was as steady as a tripod). Standard deviations in rad, and in m
// for the head's sway across and along. `tau`: how slowly each one wanders.
// Crouched the body is steadier, prone it rests on the elbows; exertion
// makes both larger. The `handheld` setting scales them (0: off).
const HANDHELD = { tau: 1.1, pitch: 0.007, yaw: 0.009, roll: 0.006, across: 0.006, along: 0.004, tremorTau: 0.07, tremor: 0.0012, crouch: 0.6, prone: 0.25 };
// Band-limited noise: per axis an Ornstein-Uhlenbeck process of unit variance, smoothed once.
function createWander( tau ) {

	const raw = new THREE.Vector3(), out = new THREE.Vector3();
	return {
		out,
		step( dt ) {

			const a = Math.exp( - dt / tau ), s = Math.sqrt( 1 - a * a ) * 3.464; // 3.464: a uniform in -0.5..0.5 has std 1/3.464
			raw.set( a * raw.x + s * ( Math.random() - 0.5 ), a * raw.y + s * ( Math.random() - 0.5 ), a * raw.z + s * ( Math.random() - 0.5 ) );
			out.lerp( raw, Math.min( 1, dt / ( 0.25 * tau ) ) );
			return out;

		},
	};

}
const sprintShare = ( state ) => state.mode === 'ground' && state.posture === 'stand' ? smooth( 3.8, 6.4, state.speed ) : 0;

// The ready hold (markerModel.js place): where the bore sits from the eye
// (aim frame, m), its cant, pitch and yaw (rad). `ready` 0..1 is how far
// the marker is carried there from the shoulder when not sighting. Up in
// front of the chest, canted, so the left glove on the foregrip sits about
// 28 degrees under the gaze, inside the view, and the hopper right of
// centre. Lower and the hands fall under the visor's rim (lookdev
// round-03). The bore points at what the eye looks at, 30 m out
// (markerModel.js READY_ZERO): readyPitch and readyYaw only turn it from
// there. They once turned it 23 degrees left and 7 down, and the marker
// did not point at the target until sighted.
// Mount: where the camera rides. chestDrop (m) lowers it from the eye to the
// chest, chestForward (m) puts it in front of the chest, both scaled with the
// eye's height (crouched, prone). torso 0..1 is how much the view follows the
// chest rather than the head: the chest turns after the head (torsoRate, 1/s)
// and never more than torsoMax (rad) behind it. torsoPitch is the share of
// the head's pitch it comes to (1: all of it, later; less: a chest that stays upright).
// The aim always goes where the head looks: only the picture lags.
// aimZoom: how much sighting narrows the view. 1.5 by default; 1 is none, as a body camera's
// fixed lens (tried on 2026-12-06, the zoom came back on 2026-12-07 at the user's request).
// torsoMax 0.21 rad (12 degrees): at 0.6 the view caught up 34 degrees at 200 degrees a second
// once the mouse stopped, and a turn felt too fast (the user, 2026-12-07).
// readyAt and readyCant: the marker at the ready sits 6 cm lower, 8 cm further out and less
// canted (29 degrees, was 40) than before 2026-12-08, so the hopper leaves the middle of the
// view and the gloves still show, as in helmet-camera footage (the user, 2026-12-08).
export const BODYCAM_DEFAULTS = { stabilization: 0.35, intensity: 1, fov: 72, aimZoom: 1.5, chestDrop: 0, chestForward: 0, torso: 1, torsoRate: 6, torsoMax: 0.21, torsoPitch: 1, leanShift: 0.06, ready: 1, readyAt: [ 0.06, - 0.21, - 0.46 ], readyCant: - 0.5, readyPitch: 0, readyYaw: 0, handheld: 1 };

export function createBodycam( { camera, bus, playerId, world, markerLength = 0.5, stockLength = 0.35, settings = {} } ) {

	const S = { ...BODYCAM_DEFAULTS, ...settings };
	// Springs: angle (x pitch, y yaw, z roll) and a vertical dip.
	const rot = new THREE.Vector3(), rotVel = new THREE.Vector3();
	let dip = 0, dipVel = 0, breath = 0, jitterT = 0, recoil = 0, pull = 0, lower = 0, vaulting = 0, low = 0, runShare = 0;
	// Footfall jolts: a stiff spring (about 8 Hz) in radians, kicked by each sprint step.
	const jolt = new THREE.Vector3(), joltVel = new THREE.Vector3();
	const jitter = new THREE.Vector3(), jitterTo = new THREE.Vector3();
	const balance = createWander( HANDHELD.tau ), tremor = createWander( HANDHELD.tremorTau );
	const body = new THREE.Vector3(), eye = new THREE.Vector3(), base = new THREE.Vector3();
	const aim = createAimModel();
	const tuck = createTuck( { world, id: playerId, length: markerLength, stock: stockLength } );
	const e = new THREE.Euler( 0, 0, 0, 'YXZ' );
	const marker = { rest: 0, pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0, sight: 0, load: 0, ready: 0, readyAt: null, readyCant: 0, readyPitch: 0, readyYaw: 0 };
	let sight = 0, ready = 0, load = 0, proneUp = 0, torsoYaw = null, torsoPitch = 0;

	const kick = ( pitch, yaw, roll, down = 0 ) => { rotVel.x += pitch; rotVel.y += yaw; rotVel.z += roll; dipVel -= down; };
	const offs = [
		bus.on( 'paintballPassed', ( ev ) => { if ( ev.listenerId === playerId ) { kick( ( Math.random() - 0.3 ) * 0.9, ( Math.random() - 0.5 ) * 1.4, ( Math.random() - 0.5 ) * 0.8 ); aim.kick( ( Math.random() - 0.5 ) * 1.6, ( Math.random() - 0.5 ) * 1.6 ); } } ),
		bus.on( 'footstep', ( ev ) => { if ( ev.playerId === playerId && ev.kind === 'land' ) { kick( - 1.1, 0, 0, 0.9 ); aim.kick( ( Math.random() - 0.5 ) * 0.8, - 2.4 ); } } ),
		// A sprint step: the head drops and rolls toward the planted foot.
		bus.on( 'footstep', ( ev ) => {

			if ( ev.playerId !== playerId || runShare <= 0 || ( ev.kind !== 'sprint' && ev.kind !== 'walk' ) ) return;
			const side = ev.foot === 'L' ? 1 : - 1, w = runShare * ( 0.75 + 0.5 * Math.random() );
			joltVel.x -= RUN_CAM.joltPitch * w;
			joltVel.y += RUN_CAM.joltYaw * w * ( Math.random() - 0.5 ) * 2;
			joltVel.z += RUN_CAM.joltRoll * w * side;

		} ),
		bus.on( 'shotFired', ( ev ) => { if ( ev.shooterId === playerId ) { recoil = 0.022; kick( 0.12, ( Math.random() - 0.5 ) * 0.1, 0 ); aim.kick( ( Math.random() - 0.5 ) * 0.22, 0.34 ); } } ),
		bus.on( 'playerEliminated', ( ev ) => { if ( ev.playerId === playerId ) kick( - 1.6, 0.8, 1.2, 0.5 ); } ),
	];

	// Before the body is posed: what the marker should do this frame.
	// aiming: the player holds the sight button. body: { eye,
	// butt, muzzle } of the last pose in world space, or null before it.
	// loading: a pod is being poured into the hopper.
	function markerState( dt, state, aimYaw, aimPitch, aiming = false, body = null, loading = false ) {

		recoil *= Math.exp( - dt * 16 );
		// Cover in the marker's way: draw it back, then lower it.
		const T = body ? tuck.update( dt, { pos: state.pos, aimYaw, aimPitch, eye: body.eye, butt: body.butt, muzzle: body.muzzle, pull: marker.pull, lower: marker.lower } ) : tuck.out;
		pull = T.pull;
		const sprinting = state.mode === 'ground' && state.speed > 5.2 && state.posture === 'stand';
		// It comes down at a sprint. While a pod is poured it comes off the
		// shoulder and up in front of the chest (markerModel.js, load).
		lower += ( ( sprinting ? 0.6 : 0 ) - lower ) * Math.min( 1, dt * 7 );
		load += ( ( loading ? 1 : 0 ) - load ) * Math.min( 1, dt * 6 );
		// Sighting needs both hands and a steady body: not at a sprint, not in a
		// vault, and not with cover where the marker would be.
		const canSight = aiming && ! sprinting && ! loading && state.mode !== 'vault' && T.canSight;
		sight += ( ( canSight ? 1 : 0 ) - sight ) * Math.min( 1, dt * 9 );
		const loose = 1 - 0.75 * sight;
		// The bore's error comes from the aim model: inertia, stance, breath, gait.
		const A = aim.update( dt, state, aimYaw, aimPitch, sight );
		// How the marker is carried. Fully up on the sight. Standing or
		// crouched, at the ready (S.readyAt), so the gloves and the marker stay
		// in view. Almost fully up on the sight when prone, where a marker held
		// at the shoulder would put a forearm across the eyes.
		const prone = state.mode === 'ground' && state.posture === 'prone';
		// Crawling, the elbows work: the marker rides forward and back with
		// each pull, along the line of sight only, so the aim does not move.
		const crawl = prone ? Math.min( 1, state.speed / 0.5 ) * ( 1 - sight ) : 0;
		const wantReady = prone || sprinting || state.mode === 'vault' ? 0 : S.ready;
		ready += ( wantReady - ready ) * Math.min( 1, dt * 6 );
		proneUp += ( ( prone ? 0.9 : 0 ) - proneUp ) * Math.min( 1, dt * 6 );
		// How far the marker stays above the gaze (rad, 0 or more). Sighting
		// brings it back onto the line of sight.
		marker.rest = prone ? Math.max( 0, PRONE_REST - aimPitch ) * ( 1 - sight ) : 0;
		// At a run the lowered marker bounces with each step and swings with the shoulders.
		const run = sprintShare( state ) * RUN_CAM.marker * ( 1 - sight ), st = state.stride ?? 0;
		marker.pull = pull + crawl * CRAWL_PULL * Math.sin( st ); marker.lower = Math.max( lower * loose, T.lower ); marker.load = load;
		marker.swayX = A.swayX + run * 0.7 * Math.sin( st ); marker.swayY = A.swayY + run * Math.cos( 2 * st ); marker.recoil = recoil; marker.sight = Math.max( sight, proneUp );
		Object.assign( marker, { ready: ready * ( 1 - lower ), readyAt: S.readyAt, readyCant: S.readyCant, readyPitch: S.readyPitch, readyYaw: S.readyYaw } );
		return marker;

	}

	// After the body is posed. bodyEye: the mannequin's eye, or null.
	function update( dt, state, aimYaw, aimPitch, bodyEye ) {

		// Sighting steadies the head: the cheek is on the marker.
		const k = S.intensity * ( 1 - 0.45 * sight ), fast = 1 - 0.8 * S.stabilization;
		const run = Math.min( 1, state.speed / 6.6 ), grounded = state.mode === 'ground';
		// Anchor: the simulation's eye height, always trusted. A lean moves the body
		// (state.pos, 0.3 to 0.5 m); leanShift is only the head going a little past it.
		const rx = Math.cos( aimYaw ), rz = - Math.sin( aimYaw );
		base.set( state.pos.x + rx * state.lean * S.leanShift, state.pos.y + state.eyeHeight, state.pos.z + rz * state.lean * S.leanShift );
		// The chest: it turns after the head, and the camera on it with it.
		if ( torsoYaw === null ) { torsoYaw = aimYaw; torsoPitch = aimPitch; }
		let lag = Math.atan2( Math.sin( aimYaw - torsoYaw ), Math.cos( aimYaw - torsoYaw ) );
		lag *= Math.exp( - dt * S.torsoRate * ( 1 + 2 * sight ) );
		lag = Math.max( - S.torsoMax, Math.min( S.torsoMax, lag ) );
		torsoYaw = aimYaw - lag;
		torsoPitch += ( aimPitch * S.torsoPitch - torsoPitch ) * Math.min( 1, dt * S.torsoRate );
		const tw = S.torso * ( 1 - sight ), mount = Math.min( 1, Math.abs( state.eyeHeight ) / 1.68 );
		const viewYaw = aimYaw - lag * tw, viewPitch = aimPitch + ( torsoPitch - aimPitch ) * tw;
		// Applied after the head's motion (below), which is measured from the eye.
		const mountX = - Math.sin( viewYaw ) * S.chestForward * mount, mountY = - S.chestDrop * mount, mountZ = - Math.cos( viewYaw ) * S.chestForward * mount;
		// Over a barrier the simulation only lifts the feet. The body's own
		// arc is the truth there, so the camera rides the posed head.
		vaulting += ( ( state.mode === 'vault' && bodyEye ? 1 : 0 ) - vaulting ) * Math.min( 1, dt * 12 );
		if ( bodyEye && vaulting > 0.001 ) base.lerp( bodyEye, vaulting );
		// Crouched or prone the head leans out over the feet (11 cm crouched,
		// 65 cm prone): an anchor left over the feet put the eye in the neck.
		// So the camera rides the posed head across, the height stays the simulation's.
		const lowered = grounded && ( state.posture === 'crouch' || state.posture === 'prone' );
		low += ( ( lowered && bodyEye ? 1 : 0 ) - low ) * Math.min( 1, dt * 8 );
		if ( bodyEye && low > 0.001 ) { base.x += ( bodyEye.x - base.x ) * low; base.z += ( bodyEye.z - base.z ) * low; }
		// Body motion on top: how far the posed head is from that anchor.
		if ( bodyEye ) {

			// Looking 72 degrees down, the posed eye sits 22 cm ahead of the axis
			// and 8 cm under the anchor. A 14 cm cap left the lens inside the head,
			// and the view saw the body from inside. 30 cm covers every upright hold.
			eye.copy( bodyEye ).sub( base ).clampLength( 0, BODY_REACH );
			body.lerp( eye, Math.min( 1, dt * ( 30 - 22 * S.stabilization ) ) );

		} else body.multiplyScalar( Math.exp( - dt * 8 ) );

		// Sprint instability: a new random target a few times a second.
		jitterT -= dt;
		if ( jitterT <= 0 ) { jitterT = 0.05 + Math.random() * 0.09; jitterTo.set( Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5 ); }
		jitter.lerp( jitterTo, Math.min( 1, dt * 14 ) );
		const unstable = grounded ? Math.max( 0, ( state.speed - 4.6 ) / 2 ) : state.mode === 'slide' ? 0.5 : 0.2;
		// Running: the stride's swing and the footfall jolts (RUN_CAM).
		runShare = sprintShare( state );
		joltVel.addScaledVector( jolt, - 2500 * dt ).multiplyScalar( Math.exp( - dt * 22 ) );
		jolt.addScaledVector( joltVel, dt );
		const runK = runShare * fast, shake = 1 + RUN_CAM.jitter * runShare;

		// Springs settle: about 3 Hz, damped.
		rotVel.addScaledVector( rot, - 330 * dt ).multiplyScalar( Math.exp( - dt * 13 ) );
		rot.addScaledVector( rotVel, dt );
		dipVel += ( - dip * 300 - dipVel * 16 ) * dt; dip += dipVel * dt;

		breath += dt * ( 0.24 + 0.75 * state.exertion ) * Math.PI * 2;
		// A walk already swings the head: most of the gait comes by 2.4 m/s, the rest with speed.
		const stride = state.stride, gait = grounded ? smooth( 0.3, 2.4, state.speed ) * ( 0.7 + 0.3 * run ) : 0;
		// Balance: full standing still, less crouched or prone, more out of breath, and
		// much less on the sight (the cheek on the stock). The tremor is a fast term.
		const H = HANDHELD, held = S.handheld * k * ( 1 - 0.6 * sight ) * ( state.posture === 'prone' ? H.prone : state.posture === 'crouch' ? H.crouch : 1 );
		const bal = balance.step( dt ), trem = tremor.step( dt ), sway = held * ( 1 + state.exertion ), shiver = held * fast * ( 1 + 2 * state.exertion ) * H.tremor;
		const ax = THREE.MathUtils.clamp( state.accel?.x ?? 0, - 8, 8 ), az = THREE.MathUtils.clamp( state.accel?.z ?? 0, - 8, 8 );
		// On the sight the cheek rides the marker: the view takes a share of its sway.
		const weld = 0.3 * sight;
		// Vault: look down at the planted hand, then back up to land.
		const v = state.vault, hand = state.mode === 'vault' && v?.kind === 'vault' ? v.handPoint : null;
		let look = 0;
		if ( hand ) {

			const w = VAULT_LOOK * smooth( 0, 0.15, v.t ) * ( 1 - smooth( 0.5, 0.78, v.t ) );
			const down = Math.atan2( hand.y - base.y, Math.max( 0.2, Math.hypot( hand.x - base.x, hand.z - base.z ) ) );
			look = w * ( Math.max( - 1.4, down ) - aimPitch );

		}

		const pitch = viewPitch + look + aim.out.swayY * weld + sway * H.pitch * bal.x + shiver * trem.x
			+ k * ( Math.cos( stride * 2 ) * 0.006 * gait * fast + az * - 0.0035 + Math.sin( breath ) * 0.0035 * ( 0.35 + state.exertion ) + jitter.x * 0.014 * unstable * fast * shake + rot.x * 0.02
				+ runK * ( RUN_CAM.pitch * Math.cos( stride * 2 + 0.6 ) + jolt.x ) );
		const yaw = viewYaw + aim.out.swayX * weld + sway * H.yaw * bal.y + shiver * trem.y + k * ( Math.sin( stride ) * 0.005 * gait * fast + jitter.y * 0.012 * unstable * fast * shake + rot.y * 0.02
			+ runK * ( RUN_CAM.yaw * Math.sin( stride ) + jolt.y ) );
		const roll = - state.lean * 0.13 + sway * H.roll * bal.z + shiver * trem.z + k * ( Math.sin( stride ) * 0.011 * gait * fast + ax * - 0.004 + jitter.z * 0.016 * unstable * fast * shake + rot.z * 0.02
			+ runK * ( RUN_CAM.roll * Math.sin( stride ) + jolt.z ) );

		// The bob is the body's own: not filtered by the stabilization.
		camera.position.copy( base ).addScaledVector( body, k ).add( { x: mountX, y: mountY, z: mountZ } ).add( { x: 0, y: k * ( dip * 0.03 + Math.sin( breath ) * 0.0015 - runShare * RUN_CAM.bob * Math.cos( stride * 2 ) ), z: 0 } );
		// The head sways across and along with the balance.
		camera.position.x += sway * ( rx * H.across * bal.z - Math.sin( viewYaw ) * H.along * bal.x );
		camera.position.z += sway * ( rz * H.across * bal.z - Math.cos( viewYaw ) * H.along * bal.x );
		keepOut( camera.position, state.pos.y, state.pos.y + state.eyeHeight );
		camera.quaternion.setFromEuler( e.set( pitch, yaw, roll ) );
		const fov = S.fov / ( 1 + ( Math.max( 1, S.aimZoom ) - 1 ) * sight * sight * ( 3 - 2 * sight ) );
		if ( Math.abs( camera.fov - fov ) > 1e-3 ) { camera.fov = fov; camera.updateProjectionMatrix(); }
		camera.updateMatrixWorld();

	}

	// The lens never enters cover: a head pressed on a bunker stops at its
	// skin. Cover is the simulation's own shapes, padded by the lens.
	// A block raised over the ground (a truck's box, 1 m up) is a roof a
	// crouched or prone body passes under: the lens stays under its floor,
	// with the head, instead of being pushed out to its side. Pushed out, the
	// view stood at the truck's flank while the body crawled on alone.
	// Only a body whose eye is at most `fits` over that floor goes under it: a
	// standing body beside the truck is held off its flank as before.
	// feet, eye: the body's feet and eye heights.
	function keepOut( p, feet = - Infinity, eye = Infinity ) {

		const pad = 0.16, under = 0.05, overhead = 0.5, below = 0.04, fits = 0.12;
		for ( const c of world.colliders ) {

			// A hedge or a ladder is no skin to stop at. Neither is a layer the
			// body is under: a slab, a pipe's cover, a car.
			if ( c.surface === 'net' || c.passable || c.ladder ) continue;
			if ( c.type === 'cyl' ) {

				if ( p.y > c.center.y + c.height + pad || p.y < c.center.y - under ) continue;
				const dx = p.x - c.center.x, dz = p.z - c.center.z, d = Math.hypot( dx, dz ), min = c.radius + pad;
				if ( d < min && d > 1e-4 ) { p.x = c.center.x + dx / d * min; p.z = c.center.z + dz / d * min; }

			} else {

				if ( p.y > c.center.y + c.half.y + pad || p.y < c.center.y - c.half.y - under ) continue;
				const cs = Math.cos( c.yaw ), sn = Math.sin( c.yaw );
				const dx = p.x - c.center.x, dz = p.z - c.center.z;
				let lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
				const hx = c.half.x + pad, hz = c.half.z + pad;
				if ( Math.abs( lx ) >= hx || Math.abs( lz ) >= hz ) continue;
				const floor = c.center.y - c.half.y;
				if ( floor - feet > overhead && eye - floor < fits ) { p.y = Math.min( p.y, floor - below ); continue; }
				if ( hx - Math.abs( lx ) < hz - Math.abs( lz ) ) lx = Math.sign( lx || 1 ) * hx; else lz = Math.sign( lz || 1 ) * hz;
				p.x = c.center.x + lx * cs + lz * sn; p.z = c.center.z - lx * sn + lz * cs;

			}

		}

	}

	// Unit direction of the bore for the last frame: the line of sight, plus
	// the aim model's error, plus the rest of a prone marker, minus the drop
	// of a lowered marker.
	function boreDirection( aimYaw, aimPitch, target ) {

		const y = aimYaw + marker.swayX, p = aimPitch + marker.rest + marker.swayY - marker.lower;
		return target.set( - Math.sin( y ) * Math.cos( p ), Math.sin( p ), - Math.cos( y ) * Math.cos( p ) );

	}

	return { settings: S, markerState, update, kick, aim, tuck, boreDirection, get sight() { return sight; }, dispose: () => offs.forEach( ( o ) => o() ) };

}

