// The visor of the local player's mask, as persistent state.
//   paint  a PaintLayer on a flat sheet in front of the eye. A ball that
//          breaks on the mask leaves a large splat where it came from; one
//          that breaks close by leaves small drops. It stays until wiped
//          or until the round resets.
//   wipe   a glove dragged across: a pass that multiplies the coverage
//          down in streaks, so paint is thinned and smeared, not erased.
//   water  fog, drops and their trails (visorWater.js), drawn by visorWaterView.js.
//          The fog follows the breath; the wipe pushes the drops off too.
// The visor never decides a hit: the rules do (sim/rules.js). A mask hit
// eliminates when the ruleset says so, whatever is drawn here.
// Event bus: listens to paintballImpact and roundReset.

import * as THREE from 'three/webgpu';
import { uniform, uv, vec4, float, smoothstep, abs, sin, fract } from 'three/tsl';
import { splatSpec, dotSpec } from '../paint/stamp.js';
import { createVisorWater } from './visorWater.js';
import { createVisorWaterView } from './visorWaterView.js';

const A = 1.6; // half width of the sheet; its half height is 1

export function createVisor( { bus, painter, renderer, camera, playerId } ) {

	const sheet = new THREE.BufferGeometry();
	sheet.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - A, 1, 0, A, 1, 0, - A, - 1, 0, A, - 1, 0 ], 3 ) );
	sheet.setAttribute( 'normal', new THREE.Float32BufferAttribute( [ 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1 ], 3 ) );
	sheet.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 0, 1, 0, 0, 1, 1, 1 ], 2 ) );
	sheet.setIndex( [ 0, 2, 3, 0, 3, 1 ] );
	const layer = painter.createLayer( { name: 'visor', geometry: sheet, width: 512, height: 512, texelM: 2 * A / 512 } );

	// Wipe: dst.a *= keep. Colour, time and mud are left as they are.
	const w = { x: uniform( 0 ), y: uniform( 0.5 ), strength: uniform( 0.5 ) };
	const wipeMat = new THREE.NodeMaterial();
	Object.assign( wipeMat, { depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending,
		blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
		blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor } );
	const p = uv();
	const under = smoothstep( 0.16, 0.05, abs( p.x.sub( w.x ) ) ).mul( smoothstep( 0.34, 0.2, abs( p.y.sub( w.y ).add( sin( p.x.mul( 5 ) ).mul( 0.05 ) ) ) ) );
	const streak = fract( sin( p.y.mul( 91.7 ) ).mul( 4375.5 ) ).mul( 0.55 ).add( 0.45 );
	wipeMat.fragmentNode = vec4( 1, 1, 1, float( 1 ).sub( under.mul( w.strength ).mul( streak ) ) );
	const wipeQuad = new THREE.QuadMesh( wipeMat );

	const water = createVisorWater();
	const view = createVisorWaterView( { renderer, water } );
	const state = { fog: 0, wiping: 0, wipeDir: 1, wipes: 0 };
	const v = new THREE.Vector3(), d = new THREE.Vector3();
	let seed = 1;

	const offs = [
		bus.on( 'paintballImpact', ( e ) => {

			if ( e.outcome !== 'break' ) return;
			const color = new THREE.Color( e.color );
			d.set( e.velocity.x, e.velocity.y, e.velocity.z ).normalize();
			if ( e.playerId === playerId && ( e.bodyPart === 'mask' || e.bodyPart === 'head' ) ) {

				// Where the ball came from, as seen through the visor.
				v.copy( camera.position ).addScaledVector( d, - 1 ).project( camera );
				const x = THREE.MathUtils.clamp( v.x, - 0.8, 0.8 ) * A, y = THREE.MathUtils.clamp( v.y, - 0.7, 0.7 );
				painter.enqueue( layer, splatSpec( { point: new THREE.Vector3( x, y, 0 ), normal: new THREE.Vector3( 0, 0, 1 ), dir: new THREE.Vector3( 0.2, - 0.15, - 1 ), speed: 90, seed: e.seed, color, profile: { absorb: 0 }, scale: 8.5 } ) );
				return;

			}

			// A break within arm's reach spatters a few drops.
			const dist = v.set( e.point.x, e.point.y, e.point.z ).distanceTo( camera.position );
			if ( dist > 1.1 ) return;
			v.project( camera );
			for ( let i = 0; i < 3; i ++ ) {

				const x = THREE.MathUtils.clamp( v.x + ( Math.random() - 0.5 ) * 0.7, - 0.9, 0.9 ) * A, y = THREE.MathUtils.clamp( v.y + ( Math.random() - 0.5 ) * 0.7, - 0.85, 0.85 );
				painter.enqueue( layer, dotSpec( { point: new THREE.Vector3( x, y, 0 ), normal: new THREE.Vector3( 0, 0, 1 ), radius: 0.03 + Math.random() * 0.05, color, wobble: 0.8, seed: seed ++ } ), 1 );

			}

		} ),
		bus.on( 'roundReset', () => { state.fog = 0; state.wiping = 0; water.reset(); } ),
	];

	// One pull of the glove across the visor, left to right then back.
	function wipe() {

		if ( state.wiping > 0 ) return;
		state.wiping = 0.38;
		state.wipeDir = state.wipes ++ % 2 ? - 1 : 1;
		w.y.value = 0.42 + Math.random() * 0.16;

	}

	function update( dt, mover ) {

		// Warm breath fogs the visor, the fog gathers into drops that run (visorWater.js).
		water.update( dt, mover, camera.aspect );
		if ( state.wiping > 0 ) {

			state.wiping = Math.max( 0, state.wiping - dt );
			const t = 1 - state.wiping / 0.38;
			w.x.value = state.wipeDir > 0 ? t : 1 - t;
			water.wipe( w.x.value, w.y.value );
			const prev = renderer.getRenderTarget(), auto = renderer.autoClear;
			renderer.autoClear = false;
			renderer.setRenderTarget( layer.state );
			wipeQuad.render( renderer );
			renderer.setRenderTarget( prev );
			renderer.autoClear = auto;
			layer.mipsDirty = 3;

		}

		state.fog = water.state.fog;
		view.draw();

	}

	return { layer, state, water, view, wipe, update, dispose: () => { offs.forEach( ( o ) => o() ); view.dispose(); } };

}
