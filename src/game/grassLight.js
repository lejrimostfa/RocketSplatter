// How a grass blade takes the light (grass.js). Three things a lawn does
// that a flat surface does not:
//   canopy   the blades around shade the lower part of each blade: the sun
//            reaches the tips, the sky barely reaches the roots. The sun's
//            light is cut toward the root, the sky's by the occlusion term.
//   through  a blade is a thin leaf: lit from behind, it glows. Light that
//            comes through the far side of the blade and light the viewer
//            looks into (the sun low behind the lawn) both pass, tinted by
//            the leaf. It uses the light as the shadow map left it, so a
//            blade in a tree's shade does not glow.
// The rest is the standard physical model (three.js PhysicalLightingModel).
// Event bus: none.

import * as THREE from 'three/webgpu';
import { float, vec3, mix, diffuseColor, normalView, positionViewDirection } from 'three/tsl';

export const GRASS_LIGHT = {
	canopyFloor: 0.3, // share of the sun a root still gets
	through: 0.55, // light passing through the blade, from its far side
	forward: 0.7, // light the viewer looks into, through the blade
	forwardPower: 4, // how narrow that forward glow is
	leaf: [ 0.95, 1.1, 0.6 ], // what the leaf lets through: a little greener
};

class GrassLightingModel extends THREE.PhysicalLightingModel {

	constructor( height, P ) {

		super();
		this.height = height;
		this.P = P;

	}

	direct( input, builder ) {

		const { lightDirection, lightColor, reflectedLight } = input;
		const P = this.P, t = this.height;
		const canopy = mix( float( P.canopyFloor ), float( 1 ), t.mul( t ) );
		const lit = lightColor.mul( canopy );
		super.direct( { ...input, lightColor: lit }, builder );
		// Through the leaf: from the far side of the blade, and toward the eye.
		const behind = normalView.dot( lightDirection ).negate().clamp();
		const toward = positionViewDirection.negate().dot( lightDirection ).clamp().pow( P.forwardPower );
		const amount = behind.mul( P.through ).add( toward.mul( P.forward ) ).mul( t.mul( 0.7 ).add( 0.3 ) );
		reflectedLight.directDiffuse.addAssign( diffuseColor.rgb.mul( vec3( ...P.leaf ) ).mul( lit ).mul( amount ) );

	}

}

/** A standard material whose lighting knows the blade: height is the 0 (root) to 1 (tip) node. */
export class GrassMaterial extends THREE.MeshStandardNodeMaterial {

	constructor( height, params = {}, options = {} ) {

		super( options );
		this.grassHeight = height;
		this.grassLight = { ...GRASS_LIGHT, ...params };

	}

	setupLightingModel() { return new GrassLightingModel( this.grassHeight, this.grassLight ); }

}
