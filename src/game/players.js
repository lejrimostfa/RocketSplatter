// One player: a mover (simulation), a mannequin (body, marker, hit shapes),
// an Infinitex uniform with its own paint and mud layer.
// The local player's body is the same as a bot's, minus the head: looking
// down shows the real torso, legs and marker.
// Event bus: none here. The mover emits its own events.

import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, attribute, texture, mix, max, smoothstep, normalMap } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { createMover } from '../sim/movement.js';
import { PAINTS } from './teams.js';
import { applyPaint } from '../paint/applyPaint.js';
import { atlasSize } from '../geo/atlasBox.js';

const jersey = ( warp, weft, seed ) => ( { family: 'woven', intent: 'paintball jersey, cotton twill', weave: 'twill22', ends_per_cm: 22, picks_per_cm: 18, warp_color: warp, weft_color: weft, color_variation: 0.14, fiber_um: 16, roughness: 0.84, sheen: 0.3, relief_march: 0, seed } );
const UNIFORMS = { home: [ '#3d4a37', '#2f3a2c' ], away: [ '#6b2f24', '#54251d' ] };

// Slides in the mover's table run long (9 m in mud). A body in pads on a
// real field stops in 3 to 5 m: more drag, same ordering between surfaces.
// Prone is propped on the elbows, eye at 0.42 m: lower, the forearms lie
// across the view.
export const MOVER_PARAMS = { slideMuScale: 2.1, eye: { prone: 0.42 } };

// body: { createMannequin, createMarkerModel }, the real one or the stub.
// hideHead: the local player's head is left out, the camera sits there.
// An outside camera wants it back (?head in the URL).
// The generated body brings its own textures. The jersey was made green:
// the red team gets its colour by swapping the red and green of the texels
// where green leads, which touches the jersey and nothing else.
function skinMaterial( skin, team ) {

	const m = new THREE.MeshPhysicalNodeMaterial();
	const at = attribute( 'uvTex', 'vec2' ), T = skin.textures;
	const c = texture( T.map, at ).rgb;
	const lead = smoothstep( 0.04, 0.16, c.g.sub( max( c.r, c.b ) ) );
	m.colorNode = team === 'away' ? mix( c, vec3( c.g, c.r.mul( 0.55 ), c.b.mul( 0.5 ) ), lead ) : c;
	const orm = T.roughnessMap ? texture( T.roughnessMap, at ) : null;
	m.roughnessNode = orm ? orm.g.max( 0.35 ) : float( 0.8 );
	m.metalnessNode = float( 0 );
	if ( T.normalMap ) m.normalNode = normalMap( texture( T.normalMap, at ) );
	return m;

}

// skin: the generated body (paintballer.js), or null for the tubes of the mannequin.
export function createPlayer( { id, team, name, local = false, hideHead = local, spawn, scene, painter, bus, world, seed = 1, body, skin = null } ) {

	const mover = createMover( { id, bus, world, params: MOVER_PARAMS, start: { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: spawn.yaw } } );
	const mannequin = body.createMannequin( { hideHead, skin, markerModel: body.createMarkerModel( { ballColor: PAINTS[ team ] ?? PAINTS.home } ) } );
	const size = atlasSize( mannequin.atlasMetres, 0.004, 1024 );
	const layer = painter.createLayer( { name: `uniform_${ id }`, geometry: mannequin.geometry, ...size } );
	const coords = () => uv().mul( vec2( mannequin.atlasMetres[ 0 ], mannequin.atlasMetres[ 1 ] ) );
	const [ warp, weft ] = UNIFORMS[ team ] ?? UNIFORMS.home;
	const ix = skin ? { material: skinMaterial( skin, team ) } : createMaterial( jersey( warp, weft, seed ), { coords: coords() } );
	applyPaint( ix, layer, { coords: coords(), profile: 'fabric', mud: true, mudColor: '#4a3826' } );
	mannequin.setMaterial( ix.material );
	scene.add( mannequin.root );

	const player = {
		id, team, name, local, mover, mannequin, layer, spawn,
		aim: { yaw: spawn.yaw, pitch: 0 }, alive: true, cooldown: 0, nearMisses: 0,
		eye: new THREE.Vector3(), muzzle: new THREE.Vector3(), muzzleDir: new THREE.Vector3(),
		respawn() {

			mover.teleport( { x: spawn.x, y: 0, z: spawn.z }, spawn.yaw );
			player.aim.yaw = spawn.yaw; player.aim.pitch = 0; player.alive = true; player.cooldown = 0; player.nearMisses = 0;

		},
	};
	return player;

}
