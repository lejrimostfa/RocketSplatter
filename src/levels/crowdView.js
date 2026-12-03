// Draws the crowd (levels/crowd.js) as block people: a rounded body and a
// head, two instanced meshes for the whole crowd, so two draw calls. Each
// civilian has a shirt colour and a skin tone. Walking bobs, running bobs
// more and leans forward, hiding crouches, out is not drawn. A turn and a
// lean are eased: the crowd's own yaw snaps to each new way, the drawn one comes round. A ball that
// broke on one tints his shirt toward the paint (he has no paint layer).
// Event bus: none. levels/life.js updates it after the crowd.

import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const SHIRTS = [ 0x3a6ea5, 0xc8553d, 0x5b8c51, 0xe0b34a, 0x7d5ba6, 0xd9d4c7, 0x2e3440, 0xb35a7a, 0x4fa3a5, 0x8a6a4a ];
const SKINS = [ 0xf1c9a5, 0xd9a273, 0xa86b45, 0x6e4529, 0xe8b894 ];
const BODY = { w: 0.44, h: 1.42, d: 0.27 }, HEAD = 0.12;

export function createCrowdView( { scene, crowd } ) {

	const n = crowd.agents.length;
	const bodyGeo = new RoundedBoxGeometry( BODY.w, BODY.h, BODY.d, 2, 0.08 ).translate( 0, BODY.h / 2, 0 );
	const headGeo = new THREE.SphereGeometry( HEAD, 12, 8 );
	const mat = () => new THREE.MeshStandardNodeMaterial( { roughness: 0.8 } );
	const body = new THREE.InstancedMesh( bodyGeo, mat(), n ), head = new THREE.InstancedMesh( headGeo, mat(), n );
	for ( const m of [ body, head ] ) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage( THREE.DynamicDrawUsage ); scene.add( m ); }
	body.name = 'crowd'; head.name = 'crowdHeads';
	const shirt = crowd.agents.map( ( a, i ) => new THREE.Color( SHIRTS[ ( i * 7 + Math.floor( a.look * 10 ) ) % SHIRTS.length ] ) );
	// Colours set before the first compile, so the shaders are built with them (main.js compileAsync).
	crowd.agents.forEach( ( a, i ) => { head.setColorAt( i, new THREE.Color( SKINS[ i % SKINS.length ] ) ); body.setColorAt( i, shirt[ i ] ); } );
	const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
	let time = 0;
	// What is drawn of each one: his yaw and his lean, which follow the crowd's.
	const shown = crowd.agents.map( ( a ) => ( { yaw: a.yaw, lean: 0 } ) );

	return {

		update( dt ) {

			time += dt;
			crowd.agents.forEach( ( a, i ) => {

				const out = a.state === 'out', running = a.state === 'flee' || ( a.state === 'hide' && a.crouch < 0.5 );
				const bob = a.wait > 0 || a.crouch > 0.5 ? 0 : Math.abs( Math.sin( time * ( running ? 11 : 6 ) + i ) ) * ( running ? 0.07 : 0.03 );
				const squat = 1 - 0.42 * a.crouch;
				const sh = shown[ i ], k = 1 - Math.exp( - dt / 0.12 );
				sh.yaw += Math.atan2( Math.sin( a.yaw - sh.yaw ), Math.cos( a.yaw - sh.yaw ) ) * k;
				sh.lean += ( ( running ? - 0.25 : 0 ) - sh.lean ) * ( 1 - Math.exp( - dt / 0.2 ) );
				e.set( sh.lean, sh.yaw, 0, 'YXZ' );
				q.setFromEuler( e );
				p.set( a.x, bob, a.z );
				s.set( 1, out ? 0 : squat, 1 ).multiplyScalar( out ? 0 : 1 );
				body.setMatrixAt( i, m4.compose( p, q, s ) );
				// The head sits on the body, forward when he runs bent over.
				const top = BODY.h * squat + HEAD * 0.9;
				const fwd = - sh.lean * 0.48;
				p.set( a.x - Math.sin( sh.yaw ) * fwd, bob + top, a.z - Math.cos( sh.yaw ) * fwd );
				s.setScalar( out ? 0 : 1 );
				head.setMatrixAt( i, m4.compose( p, q, s ) );
				c.copy( shirt[ i ] );
				if ( a.paint != null ) c.lerp( new THREE.Color( a.paint ), Math.min( 0.8, 0.45 * a.hits ) );
				body.setColorAt( i, c );

			} );
			body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
			body.instanceColor.needsUpdate = true;
			head.instanceColor.needsUpdate = true;

		},

		dispose() { for ( const m of [ body, head ] ) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },

	};

}
