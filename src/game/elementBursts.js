// The small things that fly when an element ball breaks: shards of ice,
// embers that rise, green drops that jump, and white puffs where magma meets
// ice. A burning body sheds embers too. One instanced mesh of small lumps,
// moved on the processor: a pool, the oldest goes first. Picture only.
// Bus: listens to paintballImpact and steamRaised. Emits nothing.

import * as THREE from 'three/webgpu';
import { colourOnly } from '../render/colourOnly.js';
import { attribute } from 'three/tsl';
import { ELEMENTS } from '../sim/elements.js';

const MAX = 320;
// n per burst, speed m/s, up: share of the speed along the normal, g: gravity m/s2, life s, size m, glow: colour gain,
// alpha: how solid a lump is (steam is thin, so it never hides the room).
const LOOK = {
	frost: { n: 14, speed: 4.5, up: 0.7, g: 9.8, life: 0.7, size: 0.035, color: 0xcfeaff, glow: 0.4, alpha: 0.9 },
	magma: { n: 12, speed: 1.6, up: 1, g: - 1.2, life: 1.3, size: 0.03, color: 0xff7a1c, glow: 0.8, alpha: 0.9 },
	bounce: { n: 14, speed: 5.5, up: 1, g: 9.8, life: 0.9, size: 0.04, color: ELEMENTS.bounce.color, glow: 0.5, alpha: 0.9 },
	gravity: { n: 12, speed: 1.6, up: 1, g: - 7, life: 0.8, size: 0.03, color: ELEMENTS.gravity.color, glow: 0.7, alpha: 0.9 },
	steam: { n: 18, speed: 1.1, up: 1, g: - 1.6, life: 2.2, size: 0.12, color: 0xdfe6ea, glow: 0.12, alpha: 0.14 },
};

export function createElementBursts( { scene, bus, rng = Math.random } ) {

	const geo = new THREE.IcosahedronGeometry( 1, 0 );
	const tint = new THREE.InstancedBufferAttribute( new Float32Array( MAX * 4 ), 4 );
	tint.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aTint', tint );
	const mat = colourOnly( new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false } ) ); // (render/colourOnly.js)
	mat.colorNode = attribute( 'aTint', 'vec4' ).rgb;
	mat.opacityNode = attribute( 'aTint', 'vec4' ).a;
	const mesh = new THREE.InstancedMesh( geo, mat, MAX );
	mesh.frustumCulled = false; mesh.castShadow = false;
	const hide = new THREE.Matrix4().makeScale( 0, 0, 0 ), m = new THREE.Matrix4(), c = new THREE.Color();
	for ( let i = 0; i < MAX; i ++ ) mesh.setMatrixAt( i, hide );
	scene.add( mesh );

	const parts = Array.from( { length: MAX }, () => ( { on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, look: null } ) );
	let next = 0;

	/** n lumps of a look from a point, thrown round a normal. spread: metres round the point. */
	function burst( kind, point, normal = { x: 0, y: 1, z: 0 }, n = LOOK[ kind ]?.n, spread = 0 ) {

		const L = LOOK[ kind ];
		if ( ! L ) return;
		for ( let k = 0; k < n; k ++ ) {

			const i = next; next = ( next + 1 ) % MAX;
			const p = parts[ i ], s = L.speed * ( 0.4 + 0.6 * rng() );
			const rx = rng() * 2 - 1, ry = rng() * 2 - 1, rz = rng() * 2 - 1;
			p.on = true; p.age = 0; p.look = L;
			p.x = point.x + rx * spread; p.y = point.y + Math.abs( ry ) * spread * 0.3; p.z = point.z + rz * spread;
			p.vx = ( normal.x * L.up + rx * 0.7 ) * s; p.vy = ( normal.y * L.up + ry * 0.4 ) * s; p.vz = ( normal.z * L.up + rz * 0.7 ) * s;
			c.set( L.color ).multiplyScalar( L.glow ).toArray( tint.array, i * 4 );
			tint.array[ i * 4 + 3 ] = L.alpha;

		}

		tint.needsUpdate = true;

	}

	const offs = [
		bus.on( 'paintballImpact', ( e ) => { if ( e.outcome === 'break' ) burst( e.kind, e.point, e.normal ); } ),
		bus.on( 'steamRaised', ( e ) => burst( 'steam', e.point, undefined, undefined, e.radius * 0.7 ) ),
	];

	return {
		mesh, burst,
		update( dt ) {

			for ( let i = 0; i < MAX; i ++ ) {

				const p = parts[ i ];
				if ( ! p.on ) continue;
				p.age += dt;
				const L = p.look, k = p.age / L.life;
				if ( k >= 1 ) { p.on = false; mesh.setMatrixAt( i, hide ); continue; }
				p.vy -= L.g * dt;
				p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
				// Steam swells as it rises. The rest shrinks to nothing.
				const s = L === LOOK.steam ? L.size * ( 0.5 + 1.5 * k ) * ( 1 - k * k ) : L.size * ( 1 - k );
				mesh.setMatrixAt( i, m.makeScale( s, s, s ).setPosition( p.x, p.y, p.z ) );

			}

			mesh.instanceMatrix.needsUpdate = true;

		},
		dispose() { for ( const off of offs ) off(); mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
	};

}
