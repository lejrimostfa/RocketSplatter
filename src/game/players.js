// One player: a mover (simulation), a mannequin (body, marker, hit shapes),
// an Infinitex uniform with its own paint and mud layer.
// The local player's body is the same as a bot's, minus the head: looking
// down shows the real torso, legs and marker.
// Event bus: none here. The mover emits its own events.

import * as THREE from 'three/webgpu';
import { uv, uniform, vec2, vec3, float, attribute, texture, mix, max, min, dot, smoothstep, normalMap, sin, time } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { createMover } from '../sim/movement.js';
import { MOVEMENT_DEFAULTS } from '../sim/movementParams.js';
import { PAINTS } from './teams.js';
import { applyPaint } from '../paint/applyPaint.js';
import { atlasSize } from '../geo/atlasBox.js';

const jersey = ( warp, weft, seed ) => ( { family: 'woven', intent: 'paintball jersey, cotton twill', weave: 'twill22', ends_per_cm: 22, picks_per_cm: 18, warp_color: warp, weft_color: weft, color_variation: 0.14, fiber_um: 16, roughness: 0.84, sheen: 0.3, relief_march: 0, seed } );
// staff: the orange of the shop's staff in the living levels (levels/staff.js).
const UNIFORMS = { home: [ '#3d4a37', '#2f3a2c' ], away: [ '#6b2f24', '#54251d' ], staff: [ '#c4661a', '#a85512' ] };

// Slides in the mover's table run long (9 m in mud). A body in pads on a
// real field stops in 3 to 5 m: more drag, same ordering between surfaces.
// Prone is propped on the elbows, eye at 0.42 m: lower, the forearms lie
// across the view.
// A prone body is 0.46 m thick where it passes under a layer: it fits under
// the mayor's car, 0.5 m off the road.
export const MOVER_PARAMS = { slideMuScale: 2.1, eye: { prone: 0.42 }, headroom: { prone: 0.46 } };

// body: { createMannequin, createMarkerModel }, the real one or the stub.
// stature: 1 for an adult, CHILD for the prankster of SPLAT!.
// hideHead: the local player's head is left out, the camera sits there.
// An outside camera wants it back (?head in the URL).
// The generated body brings its own textures: a green jersey and charcoal
// trousers. The rivals are told apart by their clothes: their jersey is the
// same one with red and green swapped where green leads, and their
// trousers are sand.
function skinMaterial( skin, team ) {

	const m = new THREE.MeshPhysicalNodeMaterial();
	const at = attribute( 'uvTex', 'vec2' ), T = skin.textures;
	const c = texture( T.map, at ).rgb;
	const lead = smoothstep( 0.04, 0.16, c.g.sub( max( c.r, c.b ) ) );
	// The rivals: a bright red jersey, and sand trousers where ours are charcoal.
	// The trousers are the texels that are grey and neither black (gloves, mask, pods, shoes) nor bright (skin).
	const lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), top = max( c.r, max( c.g, c.b ) ), grey = float( 1 ).sub( smoothstep( 0.25, 0.5, top.sub( min( c.r, min( c.g, c.b ) ) ).div( top.add( 1e-4 ) ) ) );
	const trousers = smoothstep( 0.017, 0.026, lum ).mul( smoothstep( 0.07, 0.12, lum ).oneMinus() ).mul( grey ).mul( lead.oneMinus() );
	const red = vec3( c.g, c.r.mul( 0.55 ), c.b.mul( 0.5 ) ).mul( 1.6 ), sand = vec3( 0.62, 0.53, 0.36 ).mul( lum.mul( 7 ) );
	// The staff of a living level: an orange top over dark trousers.
	const orange = vec3( c.g.mul( 1.9 ), c.g.mul( 0.8 ), c.b.mul( 0.25 ) ), dark = vec3( 0.03, 0.035, 0.05 ).mul( lum.mul( 9 ) );
	m.colorNode = team === 'away' ? mix( mix( c, red, lead ), sand, trousers ) : team === 'staff' ? mix( mix( c, orange, lead ), dark, trousers ) : c;
	const orm = T.roughnessMap ? texture( T.roughnessMap, at ) : null;
	m.roughnessNode = orm ? orm.g.max( 0.35 ) : float( 0.8 );
	m.metalnessNode = float( 0 );
	if ( T.normalMap ) m.normalNode = normalMap( texture( T.normalMap, at ) );
	return m;

}

// The prankster of SPLAT! is a child: the same body at 0.76 of its size,
// 1.37 m tall. Every height of the mover shrinks with it: the capsule, the
// eye, the room a posture needs under a layer. Reach does not: a child
// climbs as high as it can jump and pull, so stepUp and climbMax stay.
export const CHILD = 0.76;
export const CHILD_PACE = 0.86; // share of an adult's jog and sprint speed
const scaled = ( o, k ) => Object.fromEntries( Object.entries( o ).map( ( [ n, v ] ) => [ n, v * k ] ) );
export function moverParams( size = 1 ) {

	if ( size === 1 ) return MOVER_PARAMS;
	const D = MOVEMENT_DEFAULTS;
	// Short legs: an adult outruns a child in the open.
	return { ...MOVER_PARAMS, sprint: D.sprint * CHILD_PACE, jog: D.jog * CHILD_PACE, height: scaled( D.height, size ), eye: scaled( { ...D.eye, ...MOVER_PARAMS.eye }, size ), headroom: scaled( { ...D.headroom, ...MOVER_PARAMS.headroom }, size ) };

}

// The marker in Infinitex matters, made once and shared by every marker:
//   body  the receiver and the barrel: dark anodised housing, bead blasted,
//         fingerprinted where the hands go, scratched
//   dark  grips, frame, foregrip: textured black rubber, fingerprinted
//   tank  the air bottle: carbon fibre wrap under a satin clear coat, scuffed
//         and fingerprinted. Brushed steel mirrored the sky into a white
//         blob under the view at the ready (lookdev round-03)
// The parts are small rounded boxes and cylinders with uv in metres
// (markerModel.js), so the matter keeps its real scale on every face.
let markerMatters = null;
function markerMaterials() {

	if ( markerMatters ) return markerMatters;
	const at = uv(), make = ( preset ) => createMaterial( preset, { coords: at } ).material;
	markerMatters = {
		body: make( { family: 'plastic', intent: 'dark anodised marker housing', color: '#262b33', roughness: 0.38, blast: 0.4, blast_um: 40, scuffs: 0.2, fingerprinted: 0.6, fingerprinted_mm: 40, scratched: 0.35, scratched_mm: 30, scratched_deg: 0, seed: 11 } ),
		dark: make( { family: 'plastic', intent: 'textured black rubber grip', color: '#15171b', roughness: 0.82, grain: 0.6, grain_um: 120, fingerprinted: 0.7, fingerprinted_mm: 35, seed: 12 } ),
		tank: make( { family: 'plastic', intent: 'carbon fibre wrapped air bottle, satin clear coat', color: '#1d2024', roughness: 0.42, grain: 0.35, grain_um: 400, scuffs: 0.35, scratched: 0.3, scratched_mm: 25, scratched_deg: 90, fingerprinted: 0.5, fingerprinted_mm: 45, seed: 13 } ),
	};
	return markerMatters;

}

// skin: the generated body (paintballer.js), or null for the tubes of the mannequin.
export function createPlayer( { id, team, name, local = false, hideHead = local, spawn, scene, painter, bus, world, seed = 1, body, skin = null, stature = 1 } ) {

	const mover = createMover( { id, bus, world, params: moverParams( stature ), start: { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: spawn.yaw } } );
	const markerModel = body.createMarkerModel( { ballColor: PAINTS } );
	markerModel.setMaterials?.( markerMaterials() );
	const mannequin = body.createMannequin( { hideHead, skin, markerModel } );
	const size = atlasSize( mannequin.atlasMetres, 0.004, 1024 );
	const layer = painter.createLayer( { name: `uniform_${ id }`, geometry: mannequin.geometry, ...size } );
	const coords = () => uv().mul( vec2( mannequin.atlasMetres[ 0 ], mannequin.atlasMetres[ 1 ] ) );
	const [ warp, weft ] = UNIFORMS[ team ] ?? UNIFORMS.home;
	const ix = skin ? { material: skinMaterial( skin, team ) } : createMaterial( jersey( warp, weft, seed ), { coords: coords() } );
	// Eliminated: the outfit goes dull grey, driven by one uniform per player
	// (0 alive, 1 out). main.js feeds it from the pose, which eases the same
	// value into the raised marker, so a respawn fades both back. It is read
	// before the paint goes on: a splat on a grey body keeps its own colour.
	const tone = uniform( 0 );
	const base = ix.material.colorNode, lum = dot( base, vec3( 0.2126, 0.7152, 0.0722 ) );
	// The elements mode: pale blue under ice (chill), an orange flicker on fire (heat). 0 elsewhere.
	const chill = uniform( 0 ), heat = uniform( 0 );
	const toned = mix( base, vec3( lum.mul( 0.8 ).add( 0.07 ) ), tone.mul( 0.9 ) );
	const flicker = sin( time.mul( 23 ) ).mul( sin( time.mul( 7.3 ) ) ).mul( 0.25 ).add( 0.75 );
	ix.material.colorNode = mix( toned, vec3( 0.5, 0.8, 1 ).mul( lum.mul( 0.4 ).add( 0.6 ) ), chill.mul( 0.9 ) ).add( vec3( 1.4, 0.38, 0.05 ).mul( heat ).mul( flicker ) );
	applyPaint( ix, layer, { coords: coords(), profile: 'fabric', mud: true, mudColor: '#4a3826' } );
	mannequin.setMaterial( ix.material );
	scene.add( mannequin.root );
	// A smaller body is the same body, scaled. Its poser works in its own
	// units, so it is given the eye height of the full-size body.
	if ( stature !== 1 ) {

		mannequin.root.scale.setScalar( stature );
		const pose = mannequin.pose, st = {};
		mannequin.pose = ( state, dt, opts ) => pose( Object.assign( st, state, { eyeHeight: state.eyeHeight / stature } ), dt, opts );

	}


	const player = {
		id, team, name, local, mover, mannequin, layer, spawn,
		tone, chill, heat, aim: { yaw: spawn.yaw, pitch: 0 }, alive: true, cooldown: 0, nearMisses: 0,
		eye: new THREE.Vector3(), muzzle: new THREE.Vector3(), muzzleDir: new THREE.Vector3(),
		respawn() {

			mover.teleport( { x: spawn.x, y: 0, z: spawn.z }, spawn.yaw );
			player.aim.yaw = player.bodyYaw = spawn.yaw; player.aim.pitch = 0; player.alive = true; player.cooldown = 0; player.nearMisses = 0;

		},
	};
	return player;

}
