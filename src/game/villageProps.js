// What is drawn of the village street, built from the colliders of
// village.js so that what is seen is what the simulation hits.
//   house       plastered box, tiled roof, windows and a door
//   garage      plastered box with a flat roof to stand on, and its door
//   gardenWall  low brick wall
//   stoneWall   the tall brick walls that close the street
//   slab        concrete over the ditch: the drive, the culvert and the covers
//   bin         wheeled plastic bin, the step to the garage roof
//   car, carCabin  the mayor's tall 4x4: painted body, dark cabin, four wheels
//   shed, crate    planks
//   roadPatch   the asphalt cover of the pipe's trench
//   ladder      two rails and rungs. No paint, it is too thin to matter.
//   hedge       a clipped hedge a body can enter: leaves on a dark core, and inside
//               a tangle of branches and leaves that darken toward the middle
// And the pipe under the road, seen from inside: a concrete tube.
// The steps, cones and tape of the ditch's openings: ditchWorks.js.
// Every box takes paint and mud on its own PaintLayer (paintables, keyed
// by collider id, for game/marks.js). Roofs, windows and wheels are decor:
// they have no collider and take no paint.
// Also here: how the ground of the street is dressed (villageGround), for
// ground.js.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, mix, smoothstep, abs, min, pow, step, fract, sin, dot, screenCoordinate, cameraPosition, positionWorld } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { atlasSize } from '../geo/atlasBox.js';
import { createRoundedAtlasBox } from '../geo/roundedAtlasBox.js';
import { trimCover, copeWall, roundedBox } from './coverTrim.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { wearOutdoors, aboveGround } from './wear.js';
import { ROAD, PAVEMENT, DITCH, PIPE, PIPE_MOUTH, groundHeight } from './village.js';
import { addDitchWorks } from './ditchWorks.js';

const stone = ( o ) => ( { family: 'stone', polish: 0, roughness: 0.85, ...o } );
const PLASTER = stone( { mode: 'plaster', intent: 'lime render of a village house, weathered', color: '#d9cfbb', trowel: 0.5, trowel_mm: 160, pores: 0.35 } );
const BRICK = stone( { mode: 'brick', intent: 'old red brick garden wall, lime mortar', color: '#8e4a36', color2: '#5e3327', color3: '#b9b0a0', color4: '#3a2a22', chips: 0.6, color_variation: 0.3 } );
const CONCRETE = stone( { mode: 'concrete', intent: 'cast concrete slab, weathered', color: '#8d8b85', color2: '#6a675f', color3: '#a39f95', color4: '#77736b', bubbles: 0.5, aggregate: 0.35, formwork: 0.3 } );
const ASPHALT = stone( { mode: 'concrete', intent: 'worn asphalt of a village road', color: '#34353a', color2: '#55555a', color3: '#6b6860', color4: '#232326', bubbles: 0.15, aggregate: 0.75, formwork: 0, grain_mm: 9, roughness: 0.92 } );
const PLANKS = { family: 'wood', intent: 'weathered pine planks of a garden shed', cut: 'plain', early_color: '#8a7350', late_color: '#5d4a33', ring_mm: 3, figure: 0.4, pores: 0.3, roughness: 0.8 };
const plastic = ( color, intent, roughness = 0.45 ) => ( { family: 'plastic', intent, color, roughness, orange_peel: 0.25, scratches: 0.35, scuffs: 0.3, dust: 0.35 } );

// Per kind: the matter, how paint behaves on it, metres per texel wanted,
// the largest side of its paint layer in texels (1024 when not given), and
// the radius its edges are rounded to (geo/roundedAtlasBox.js): a car is all curves.
export const KINDS = {
	house: { spec: PLASTER, profile: 'concrete', texel: 0.012, cap: 768, round: 0.03 },
	garage: { spec: PLASTER, profile: 'concrete', texel: 0.008, round: 0.03 },
	gardenWall: { spec: BRICK, profile: 'concrete', texel: 0.008, round: 0.02 },
	stoneWall: { spec: BRICK, profile: 'concrete', texel: 0.03, cap: 512, round: 0.03 },
	slab: { spec: CONCRETE, profile: 'concrete', texel: 0.006, round: 0.015 },
	roadPatch: { spec: ASPHALT, profile: 'concrete', texel: 0.008, round: 0.01 },
	bin: { spec: plastic( '#2f6b3a', 'green wheeled household bin' ), profile: 'plastic', texel: 0.004, round: 0.04 },
	car: { spec: { ...plastic( '#14284a', 'spotless dark blue car paint, clear coated', 0.14 ), dust: 0, scuffs: 0, scratches: 0.05, orange_peel: 0.1 }, profile: 'plastic', texel: 0.005, round: 0.07 },
	carCabin: { spec: { ...plastic( '#0c0f14', 'dark tinted car glass', 0.06 ), dust: 0, scuffs: 0, scratches: 0.05, orange_peel: 0 }, profile: 'plastic', texel: 0.005, round: 0.05 },
	shed: { spec: PLANKS, profile: 'plywood', texel: 0.008, round: 0.02 },
	crate: { spec: PLANKS, profile: 'plywood', texel: 0.004, round: 0.015 },
};

/** The dress of the street's ground, for createGround( { site } ). */
export function villageGround() {

	return {
		matter: ASPHALT, profile: 'concrete', dense: [ DITCH.x - 1.0, PIPE.pit.x + PIPE.pit.half + 0.5 ],
		// Paved: the road and the pavement, with a ragged edge on the verge.
		mask: ( p ) => smoothstep( ROAD.x - ROAD.half - 0.1, ROAD.x - ROAD.half + 0.02, p.x.add( valueNoise( p.mul( 2.3 ) ).sub( 0.5 ).mul( 0.12 ) ) ).mul( smoothstep( PAVEMENT.to + 0.06, PAVEMENT.to, p.x ) ),
		finish( m, p ) {

			// The pavement is paler than the road. The ditch is dark and wet at the bottom.
			const walk = smoothstep( PAVEMENT.from - 0.02, PAVEMENT.from + 0.02, p.x ).mul( smoothstep( PAVEMENT.to + 0.06, PAVEMENT.to, p.x ) );
			const ditch = smoothstep( DITCH.floor + DITCH.bank, DITCH.floor, abs( p.x.sub( DITCH.x ) ) );
			m.colorNode = mix( m.colorNode, m.colorNode.mul( 2.1 ).add( vec3( 0.05, 0.048, 0.044 ) ), walk );
			m.colorNode = mix( m.colorNode, vec3( 0.045, 0.034, 0.022 ).mul( valueNoise( p.mul( 6 ) ).mul( 0.5 ).add( 0.75 ) ), ditch.mul( 0.9 ) );
			m.roughnessNode = mix( m.roughnessNode, float( 0.25 ), ditch.mul( smoothstep( 0.45, 0.6, valueNoise( p.mul( 0.9 ) ) ) ) );

		},
	};

}

export function createVillageProps( { scene, painter, colliders, paintables = {} } ) {

	const flat = ( color, roughness = 0.8, metalness = 0 ) => new THREE.MeshStandardNodeMaterial( { color, roughness, metalness } );
	const tiles = flat( 0x7a3b2a, 0.85 ), glass = flat( 0x0c1218, 0.08, 0.2 ), frame = flat( 0xe8e4da, 0.6 ), door = flat( 0x2e4a3a, 0.5 ), rubber = flat( 0x0d0d0e, 0.9 ), steel = flat( 0x9aa0a6, 0.35, 0.9 );
	const group = new THREE.Group();
	group.name = 'village';
	let seed = 21;
	const part = ( parent, geo, material, x, y, z ) => { const m = new THREE.Mesh( geo, material ); m.position.set( x, y, z ); m.castShadow = m.receiveShadow = true; parent.add( m ); return m; };

	const wood = flat( 0x8a6a3c, 0.8 );
	function ladder( c ) {

		const [ w, h ] = c.size, g = new THREE.Group();
		g.position.set( c.center.x, c.center.y, c.center.z );
		for ( const sx of [ - 1, 1 ] ) part( g, roundedBox( 0.045, h, 0.07 ), wood, sx * w / 2, 0, 0 );
		for ( let y = - h / 2 + 0.28; y < h / 2 - 0.1; y += 0.28 ) part( g, new THREE.CylinderGeometry( 0.017, 0.017, w, 8 ), wood, 0, y, 0 ).rotation.z = Math.PI / 2;
		g.name = c.id;
		group.add( g );

	}

	// A hedge: a dark core a little smaller than the collider, and leaves all over it.
	// Inside, the body must find branches and leaves, or the street shows through.
	const leafMat = new THREE.MeshStandardNodeMaterial( { roughness: 0.75, side: THREE.DoubleSide } );
	// Cause: a quad or twig a few cm from the eye fills the screen as a flat plane.
	// So every hedge fragment closer than 0.4 m is dithered away, fully gone under 0.25 m.
	const fadeKeep = () => {

		const near = smoothstep( 0.25, 0.4, positionWorld.distance( cameraPosition ) );
		return step( fract( sin( dot( screenCoordinate.xy, vec2( 12.9898, 78.233 ) ) ).mul( 43758.5453 ) ).mul( 0.999 ), near );

	};
	// A pointed ellipse along the quad's long side, with a faint midrib and a light-to-dark gradient across.
	const leafShape = () => {

		const x = uv().x.sub( 0.5 ).mul( 2 ), y = uv().y.sub( 0.5 ).mul( 2 );
		const edge = pow( float( 1 ).sub( abs( x ) ).max( 0 ), 0.65 ).mul( 0.95 );
		return { mask: step( abs( y ), edge ), shade: float( 0.9 ).add( y.mul( 0.18 ) ).mul( float( 1 ).sub( step( abs( y ), 0.07 ).mul( 0.25 ) ) ) };

	};
	const hedgeLeaf = ( mat, color ) => {

		const { mask, shade } = leafShape();
		mat.colorNode = color.mul( shade );
		mat.opacityNode = mask.mul( fadeKeep() );
		mat.alphaTest = 0.5;
		return mat;

	};
	hedgeLeaf( leafMat, mix( vec3( 0.03, 0.09, 0.02 ), vec3( 0.1, 0.24, 0.05 ), valueNoise( positionWorld.xz.mul( 9 ).add( positionWorld.y.mul( 7 ) ) ) ) );
	// DoubleSide: seen from inside, the core is a dark wall, so the outside never shows through.
	const coreMat = flat( 0x0b1a08, 1 );
	coreMat.side = THREE.DoubleSide;
	const twigMat = flat( 0x2a2119, 0.9 );
	twigMat.opacityNode = fadeKeep();
	twigMat.alphaTest = 0.5;

	// Branches of one hedge as a single geometry: stems rise from the ground and fork.
	// Each segment is a tapered 4-sided prism, 8 triangles. Positions are local to the hedge.
	function branches( c, rnd, budget ) {

		const [ w, h, d ] = c.size, lim = new THREE.Vector3( w / 2 - 0.05, h / 2 - 0.08, d / 2 - 0.05 );
		const pos = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3(), u = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3( 0, 1, 0 );
		let made = 0;
		function seg( p0, p1, r0, r1 ) {

			n.subVectors( p1, p0 ).normalize();
			u.crossVectors( n, Math.abs( n.y ) > 0.9 ? t.set( 1, 0, 0 ) : up ).normalize();
			t.crossVectors( n, u );
			const base = pos.length / 3;
			for ( const [ p, r ] of [ [ p0, r0 ], [ p1, r1 ] ] ) for ( let k = 0; k < 4; k ++ ) {

				const ang = k * Math.PI / 2, cs = Math.cos( ang ) * r, sn = Math.sin( ang ) * r;
				pos.push( p.x + u.x * cs + t.x * sn, p.y + u.y * cs + t.y * sn, p.z + u.z * cs + t.z * sn );

			}

			for ( let k = 0; k < 4; k ++ ) { const k2 = ( k + 1 ) % 4; idx.push( base + k, base + k2, base + 4 + k, base + k2, base + 4 + k2, base + 4 + k ); }
			made ++;

		}

		function grow( p, dir, r, len, left ) {

			for ( let i = 0; i < left && made < budget; i ++ ) {

				dir.add( a.set( rnd() - 0.5, ( rnd() - 0.5 ) * 0.4, rnd() - 0.5 ).multiplyScalar( 0.7 ) ).normalize();
				b.copy( p ).addScaledVector( dir, len * ( 0.7 + rnd() * 0.6 ) );
				b.set( Math.max( - lim.x, Math.min( lim.x, b.x ) ), Math.min( lim.y, b.y ), Math.max( - lim.z, Math.min( lim.z, b.z ) ) );
				// Thinner toward the top of the hedge.
				const top = 1 - 0.5 * ( b.y + h / 2 ) / h, r1 = r * 0.78 * top;
				seg( p, b, r, r1 );
				p = b.clone();
				r = r1;
				// A fork leans away from the stem and is shorter.
				if ( left - i > 2 && rnd() < 0.45 ) grow( p.clone(), dir.clone().add( new THREE.Vector3( rnd() - 0.5, 0.1, rnd() - 0.5 ).multiplyScalar( 1.4 ) ).normalize(), r * 0.8, len * 0.8, left - i - 2 );

			}

		}

		while ( made < budget ) grow( new THREE.Vector3( ( rnd() - 0.5 ) * 2 * lim.x, - h / 2 + 0.02, ( rnd() - 0.5 ) * 2 * lim.z ), new THREE.Vector3( ( rnd() - 0.5 ) * 0.4, 1, ( rnd() - 0.5 ) * 0.4 ).normalize(), 0.010 + rnd() * 0.008, 0.2, 7 );
		const geo = new THREE.BufferGeometry();
		geo.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		geo.setIndex( idx );
		geo.computeVertexNormals();
		return geo;

	}

	function hedge( c ) {

		const [ w, h, d ] = c.size, vol = w * h * d, count = Math.round( 900 * ( w * h + d * h + w * d ) ), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3();
		part( group, roundedBox( w - 0.16, h - 0.1, d - 0.16 ), coreMat, c.center.x, c.center.y - 0.05, c.center.z ).castShadow = true;
		const leaves = new THREE.InstancedMesh( new THREE.PlaneGeometry( 0.07, 0.045 ), leafMat, count );
		let r = 7 + c.center.x * 13;
		const rnd = () => ( ( r = ( r * 16807 + 11 ) % 2147483647 ) / 2147483647 + 1 ) % 1;
		for ( let i = 0; i < count; i ++ ) {

			// On the skin of the box, a little in or out, turned any way.
			v.set( rnd() - 0.5, rnd() - 0.5, rnd() - 0.5 );
			const k = Math.floor( rnd() * 3 );
			v.setComponent( k, v.getComponent( k ) < 0 && k !== 1 ? - 0.5 : 0.5 ).multiply( one.set( w, h, d ) ).multiplyScalar( 0.94 + rnd() * 0.1 );
			m.compose( v, q.setFromEuler( e.set( rnd() * 6.3, rnd() * 6.3, rnd() * 6.3 ) ), one.setScalar( 0.7 + rnd() * 0.9 ) );
			leaves.setMatrixAt( i, m );

		}

		leaves.position.set( c.center.x, c.center.y, c.center.z );
		leaves.castShadow = leaves.receiveShadow = true;
		leaves.name = c.id;
		group.add( leaves );

		// Branches: one merged mesh, about 220 segments per m3, 8 triangles each.
		const wood = new THREE.Mesh( branches( c, rnd, Math.round( 220 * vol ) ), twigMat );
		wood.position.copy( leaves.position );
		wood.receiveShadow = true;
		group.add( wood );

		// Inner leaves: 1300 bigger quads per m3 through the volume, darker the deeper they sit.
		// The depth is the distance to the nearest face of the hedge, read from the world position.
		const inner = Math.round( 1300 * vol ), half = vec3( w / 2, h / 2, d / 2 );
		const innerMat = new THREE.MeshStandardNodeMaterial( { roughness: 0.8, side: THREE.DoubleSide } );
		const edge = half.sub( abs( positionWorld.sub( vec3( c.center.x, c.center.y, c.center.z ) ) ) );
		const depth = min( min( edge.x, edge.y ), edge.z );
		// In shade: much darker than the skin, with noise here and a tint per leaf (setColorAt below).
		hedgeLeaf( innerMat, mix( vec3( 0.004, 0.01, 0.004 ), vec3( 0.03, 0.07, 0.018 ), smoothstep( 0.0, 0.35, depth ) ).mul( valueNoise( positionWorld.xz.mul( 13 ).add( positionWorld.y.mul( 9 ) ) ).mul( 0.6 ).add( 0.7 ) ) );
		const tint = new THREE.Color();
		const fill = new THREE.InstancedMesh( new THREE.PlaneGeometry( 0.14, 0.09 ), innerMat, inner );
		for ( let i = 0; i < inner; i ++ ) {

			v.set( ( rnd() - 0.5 ) * ( w - 0.1 ), ( rnd() - 0.5 ) * ( h - 0.12 ), ( rnd() - 0.5 ) * ( d - 0.1 ) );
			m.compose( v, q.setFromEuler( e.set( rnd() * 6.3, rnd() * 6.3, rnd() * 6.3 ) ), one.setScalar( 0.7 + rnd() * 0.8 ) );
			fill.setMatrixAt( i, m );
			const val = 0.55 + rnd() * 0.9;
			fill.setColorAt( i, tint.setRGB( val * ( 0.85 + rnd() * 0.4 ), val, val * ( 0.7 + rnd() * 0.5 ) ) );

		}

		fill.position.copy( leaves.position );
		fill.castShadow = fill.receiveShadow = false;
		group.add( fill );

	}

	// The pipe under the road, seen from inside, and its mouth in the ditch.
	{
		// As wide as the trench between its walls. Its top meets the underside
		// of the covers, where the head stops; its bottom sinks under the floor.
		const len = PIPE.to - PIPE_MOUTH, tubeMat = flat( 0x77756e, 0.9 ), mid = - PIPE.cover - PIPE.half;
		tubeMat.side = THREE.BackSide;
		const tube = part( group, new THREE.CylinderGeometry( PIPE.half, PIPE.half, len, 24, 1, true ), tubeMat, PIPE_MOUTH + len / 2, mid, PIPE.z );
		tube.rotation.z = Math.PI / 2;
		tube.castShadow = false;
		// A concrete headwall at each end, from under the floor up to the
		// ground, with the round mouth in it. It hides the trench and the
		// underside of the covers. Its front face is the end of the tube.
		// Its lower edge follows `bottom( dz )`, so it never sticks out of the slopes beside it.
		const wallMat = flat( 0x5f5d58, 0.95 ), T = 0.12;
		const headwall = ( x, half, top, bottom ) => {

			const shape = new THREE.Shape();
			shape.moveTo( - half, bottom( - half ) );
			for ( let i = 1; i <= 40; i ++ ) { const dz = - half + 2 * half * i / 40; shape.lineTo( dz, bottom( dz ) ); }
			shape.lineTo( half, top ); shape.lineTo( - half, top ); shape.closePath();
			const hole = new THREE.Path();
			hole.absarc( 0, mid, PIPE.half, 0, Math.PI * 2, true );
			shape.holes.push( hole );
			// The shape's x runs along the street (z), its depth along x.
			const m = part( group, new THREE.ExtrudeGeometry( shape, { depth: T, bevelEnabled: false, curveSegments: 24 } ), wallMat, x, 0, PIPE.z );
			m.rotation.y = Math.PI / 2;
			m.name = 'pipeHeadwall';

		};

		// In the ditch: as wide as the road's cover, a centimetre proud of its face.
		headwall( PIPE_MOUTH - 0.01, 0.75, 0, () => - PIPE.depth - 0.1 );
		// In the pit: across its steep west side, up to the lawn, its foot in the pit's slopes.
		headwall( PIPE.to - T / 2, PIPE.pit.half + 0.5, PAVEMENT.rise + 0.02, ( dz ) => groundHeight( PIPE.to + 0.02, PIPE.z + dz ) - 0.15 );
	}

	addDitchWorks( { group, colliders } );

	for ( const c of colliders ) {

		if ( c.kind === 'ladder' ) { ladder( c ); continue; }
		if ( c.kind === 'hedge' ) { hedge( c ); continue; }
		const K = KINDS[ c.kind ];
		if ( ! K ) continue;
		const [ w, h, d ] = c.size, box = createRoundedAtlasBox( w, h, d, { radius: K.round } );
		const size = atlasSize( box.metres, K.texel, K.cap ?? 1024 );
		const layer = painter.createLayer( { name: c.id, geometry: box.geometry, ...size } );
		const coords = () => uv( 1 );
		const ix = createMaterial( { ...K.spec, seed: seed ++ }, { coords: coords() } );
		if ( c.kind !== 'car' && c.kind !== 'carCabin' ) wearOutdoors( ix.material, aboveGround( h / 2 ), { seed } );
		applyPaint( ix, layer, { coords: coords(), profile: K.profile, mud: true } );
		const mesh = part( group, box.geometry, ix.material, c.center.x, c.center.y, c.center.z );
		mesh.rotation.y = c.yaw;
		mesh.name = c.id;
		// A wall that can be vaulted wears a stone coping; a crate, battens.
		if ( c.vaultable ) copeWall( mesh, c );
		if ( c.kind === 'crate' ) trimCover( mesh, { ...c, vaultable: false, look: 'crate' } );
		paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: c.surface } );

		// Decor on the box, in its own frame. The street is at -X for the mayor's side, +X for the neighbour's.
		const side = c.center.x > ROAD.x ? - 1 : 1;
		if ( c.kind === 'house' ) {

			// A pitched roof with eaves, its ridge along the street.
			const rise = 1.6, over = 0.35, shape = new THREE.Shape( [ new THREE.Vector2( - w / 2 - over, 0 ), new THREE.Vector2( w / 2 + over, 0 ), new THREE.Vector2( 0, rise ) ] );
			const roof = part( mesh, new THREE.ExtrudeGeometry( shape, { depth: d + 2 * over, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 } ), tiles, 0, h / 2, - d / 2 - over );
			roof.name = 'roof';
			for ( const [ z, y, ww, hh, mat ] of [ [ - d * 0.28, 0.3, 1.0, 1.2, glass ], [ d * 0.28, 0.3, 1.0, 1.2, glass ], [ - d * 0.28, 2.6 - h / 2 + 0.6, 0.9, 1.1, glass ], [ d * 0.28, 2.6 - h / 2 + 0.6, 0.9, 1.1, glass ], [ 0, - h / 2 + 1.05, 0.95, 2.05, door ] ] ) {

				part( mesh, roundedBox( 0.06, hh + 0.12, ww + 0.12 ), frame, side * ( w / 2 + 0.005 ), y, z );
				part( mesh, roundedBox( 0.08, hh, ww ), mat, side * ( w / 2 + 0.01 ), y, z );

			}

		} else if ( c.kind === 'garage' ) {

			part( mesh, roundedBox( 0.06, h * 0.82, d * 0.6 ), steel, side * ( w / 2 + 0.01 ), - h * 0.09, 0 );
			part( mesh, roundedBox( w + 0.16, 0.08, d + 0.16 ), flat( 0x55534e, 0.9 ), 0, h / 2 + 0.03, 0 ).name = 'roofEdge';

		} else if ( c.kind === 'bin' ) {

			part( mesh, roundedBox( w + 0.05, 0.05, d + 0.07 ), flat( 0x24552e, 0.5 ), 0, h / 2 + 0.02, 0 );
			for ( const sx of [ - 1, 1 ] ) part( mesh, new THREE.CylinderGeometry( 0.1, 0.1, 0.05, 14 ), rubber, sx * ( w / 2 - 0.02 ), - h / 2 + 0.1, d / 2 - 0.05 ).rotation.z = Math.PI / 2;

		} else if ( c.kind === 'car' ) {

			for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) {

				part( mesh, new THREE.CylinderGeometry( 0.42, 0.42, 0.26, 22 ), rubber, sx * ( w / 2 - 0.1 ), - h / 2 - 0.06, sz * d * 0.31 ).rotation.z = Math.PI / 2;
				part( mesh, new THREE.CylinderGeometry( 0.2, 0.2, 0.27, 14 ), steel, sx * ( w / 2 - 0.1 ), - h / 2 - 0.06, sz * d * 0.31 ).rotation.z = Math.PI / 2;

			}

			for ( const sx of [ - 1, 1 ] ) for ( const [ sz, col ] of [ [ - 1, 0xf2f0e4 ], [ 1, 0x8e1410 ] ] ) part( mesh, roundedBox( 0.34, 0.12, 0.03 ), flat( col, 0.2 ), sx * ( w / 2 - 0.3 ), 0.08, sz * ( d / 2 + 0.005 ) );

		}

	}

	scene.add( group );
	scene.updateMatrixWorld( true );
	return { group, paintables };

}
