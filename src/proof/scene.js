// The proof scene: one rigid plywood panel and one inflatable bunker, both
// in Infinitex materials, each with its own PaintLayer.
// Every material exists twice: with the paint layer, and plain. The plain
// set is only there to measure what the layer costs.

import * as THREE from 'three/webgpu';
import { uv, vec2 } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { atlasSize } from '../geo/atlasBox.js';
import { createRoundedAtlasBox } from '../geo/roundedAtlasBox.js';
import { createBunkerGeometry, createDeformer } from '../geo/bunker.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';

const PLYWOOD = { family: 'wood', intent: 'birch plywood face, weathered outdoors', cut: 'rotary', early_color: '#d9c097', late_color: '#b88f62', ring_mm: 2.5, figure: 0.8, pores: 0.4, pore_um: 90, ring_porous: 0, knots: 0.25, knot_mm: 6, rays: 0.3, ray_mm: 0.4, roughness: 0.62, wear: 0.25, dusty: 0.2, seed: 6 };
const VINYL = { family: 'plastic', intent: 'PVC tarpaulin of an inflatable paintball bunker', color: '#1d4f9e', roughness: 0.3, orange_peel: 0.5, scratches: 0.4, scuffs: 0.45, dust: 0.3, swirl: 0.2, seed: 4 };
const SOIL = { family: 'ground', mode: 'soil', intent: 'trampled field soil', grain_mm: 8, color: '#4a3a2a', color2: '#6e5a44', color3: '#1e1710', stones: 0.3, roots: 0.3, specks: 0.5, roughness: 0.9, seed: 1 };

export function buildProofScene( { scene, painter, texelM = 0.0025 } ) {

	// Ground: Infinitex soil, no paint layer in this test.
	const groundSize = 16;
	const groundGeo = new THREE.PlaneGeometry( groundSize, groundSize, 1, 1 ).rotateX( - Math.PI / 2 );
	groundGeo.computeTangents();
	const ground = new THREE.Mesh( groundGeo, createMaterial( SOIL, { coords: uv().mul( groundSize ) } ).material );
	ground.receiveShadow = true;
	scene.add( ground );

	// Rigid panel: an 18 mm plywood sheet on two posts.
	// Edges rounded 6 mm, grain coordinates over them (roundedAtlasBox.js).
	const box = createRoundedAtlasBox( 1.22, 1.22, 0.018, { radius: 0.006 } );
	const panelSize = atlasSize( box.metres, texelM );
	const panelLayer = painter.createLayer( { name: 'panel', geometry: box.geometry, ...panelSize } );
	const panelCoords = () => uv( 1 );
	const panelIx = createMaterial( PLYWOOD, { coords: panelCoords() } );
	applyPaint( panelIx, panelLayer, { coords: panelCoords(), profile: 'plywood' } );
	const panelPlain = createMaterial( PLYWOOD, { coords: panelCoords() } );
	const panel = new THREE.Mesh( box.geometry, panelIx.material );
	panel.position.set( - 1.05, 0.95, 0 );
	panel.rotation.y = 0.18;
	panel.castShadow = panel.receiveShadow = true;
	scene.add( panel );
	const postMat = new THREE.MeshStandardNodeMaterial( { color: 0x5a4632, roughness: 0.85 } );
	for ( const x of [ - 0.5, 0.5 ] ) {

		const post = new THREE.Mesh( new THREE.BoxGeometry( 0.07, 1.7, 0.07 ), postMat );
		post.position.set( x, - 0.1, - 0.045 );
		post.castShadow = post.receiveShadow = true;
		panel.add( post );

	}

	// Deformable bunker.
	const can = createBunkerGeometry();
	const bunkerSize = atlasSize( can.metres, texelM * 1.3 );
	const bunkerLayer = painter.createLayer( { name: 'bunker', geometry: can.geometry, ...bunkerSize } );
	const bunkerCoords = () => uv().mul( vec2( can.metres[ 0 ], can.metres[ 1 ] ) );
	const deformer = createDeformer( { height: can.height } );
	const bunkerIx = createMaterial( VINYL, { coords: bunkerCoords() } );
	applyPaint( bunkerIx, bunkerLayer, { coords: bunkerCoords(), profile: 'vinyl' } );
	deformer.install( bunkerIx.material );
	const bunkerPlain = createMaterial( VINYL, { coords: bunkerCoords() } );
	deformer.install( bunkerPlain.material );
	const bunker = new THREE.Mesh( can.geometry, bunkerIx.material );
	bunker.castShadow = bunker.receiveShadow = true;
	const bunkerRoot = new THREE.Group();
	bunkerRoot.position.set( 1.05, 0, 0 );
	bunkerRoot.add( bunker );
	scene.add( bunkerRoot );
	scene.updateMatrixWorld( true );

	const targets = {
		panel: new Paintable( { name: 'panel', mesh: panel, layer: panelLayer, painter, surface: 'plywood' } ),
		bunker: new Paintable( { name: 'bunker', mesh: bunker, layer: bunkerLayer, painter, surface: 'vinyl', deformer } ),
	};

	function setPaintLayer( on ) {

		panel.material = on ? panelIx.material : panelPlain.material;
		bunker.material = on ? bunkerIx.material : bunkerPlain.material;

	}

	return { ground, panel, bunker, bunkerRoot, deformer, targets, can, box, setPaintLayer, sizes: { panel: panelSize, bunker: bunkerSize } };

}
