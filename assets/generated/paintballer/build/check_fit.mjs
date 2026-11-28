// Reads the rigged GLB, mirrors the good half, fits it on the game's
// skeleton and prints what the fit did. Free, no three.js renderer.
// Run from the project root: node assets/generated/paintballer/build/check_fit.mjs
import { readFileSync } from 'node:fs';
import { BONES, EYE } from '../../../../src/game/mannequinGeometry.js';
import { mirrorHalf, fitSkin, metresPerUV } from '../../../../src/game/skinFit.js';

const buf = readFileSync( new URL( '../meshy/01_rig/rigged_character_glb_url__Character_output.glb', import.meta.url ) );
const jsonLen = buf.readUInt32LE( 12 ), gltf = JSON.parse( buf.subarray( 20, 20 + jsonLen ).toString() ), bin = buf.subarray( 20 + jsonLen + 8 );
const TYPES = { 5126: [ Float32Array, 4 ], 5123: [ Uint16Array, 2 ], 5125: [ Uint32Array, 4 ], 5121: [ Uint8Array, 1 ] }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor( i ) {

	const a = gltf.accessors[ i ], v = gltf.bufferViews[ a.bufferView ], [ T, bytes ] = TYPES[ a.componentType ], k = SIZE[ a.type ];
	const start = ( v.byteOffset || 0 ) + ( a.byteOffset || 0 ), stride = v.byteStride || bytes * k, out = new T( a.count * k );
	const dv = new DataView( bin.buffer, bin.byteOffset + start );
	for ( let n = 0; n < a.count; n ++ ) for ( let c = 0; c < k; c ++ ) { const o = n * stride + c * bytes; out[ n * k + c ] = T === Float32Array ? dv.getFloat32( o, true ) : T === Uint16Array ? dv.getUint16( o, true ) : T === Uint32Array ? dv.getUint32( o, true ) : dv.getUint8( o ); }
	return out;

}

const skin = gltf.skins[ 0 ], prim = gltf.meshes[ 0 ].primitives[ 0 ], inv = accessor( skin.inverseBindMatrices );
const parentOf = {}; gltf.nodes.forEach( ( n, i ) => ( n.children || [] ).forEach( ( c ) => ( parentOf[ c ] = i ) ) );
// Rest position of a joint in the mesh's own space: the translation of the inverse of its inverse bind matrix.
// The matrix is column-major and carries a scale, so the 3x3 part is inverted in full.
function restOf( m ) {

	const a = m[ 0 ], b = m[ 4 ], c = m[ 8 ], d = m[ 1 ], e = m[ 5 ], f = m[ 9 ], g = m[ 2 ], h = m[ 6 ], i = m[ 10 ], t = [ m[ 12 ], m[ 13 ], m[ 14 ] ];
	const det = a * ( e * i - f * h ) - b * ( d * i - f * g ) + c * ( d * h - e * g );
	const inv = [ ( e * i - f * h ) / det, ( c * h - b * i ) / det, ( b * f - c * e ) / det, ( f * g - d * i ) / det, ( a * i - c * g ) / det, ( c * d - a * f ) / det, ( d * h - e * g ) / det, ( b * g - a * h ) / det, ( a * e - b * d ) / det ];
	return [ - ( inv[ 0 ] * t[ 0 ] + inv[ 1 ] * t[ 1 ] + inv[ 2 ] * t[ 2 ] ), - ( inv[ 3 ] * t[ 0 ] + inv[ 4 ] * t[ 1 ] + inv[ 5 ] * t[ 2 ] ), - ( inv[ 6 ] * t[ 0 ] + inv[ 7 ] * t[ 1 ] + inv[ 8 ] * t[ 2 ] ) ];

}

const joints = skin.joints.map( ( node, k ) => { const p = parentOf[ node ]; return { name: gltf.nodes[ node ].name, parent: skin.joints.includes( p ) ? gltf.nodes[ p ].name : null, pos: restOf( inv.subarray( k * 16, k * 16 + 16 ) ) }; } );
console.log( 'joints in mesh space:', joints.filter( ( j ) => /Hips|neck|LeftArm|LeftHand|LeftFoot/.test( j.name ) ).map( ( j ) => `${ j.name } ${ j.pos.map( ( v ) => v.toFixed( 2 ) ).join( ' ' ) }` ).join( ' | ' ) );
const src = { positions: accessor( prim.attributes.POSITION ), normals: accessor( prim.attributes.NORMAL ), uvs: accessor( prim.attributes.TEXCOORD_0 ), index: accessor( prim.indices ), skinIndex: accessor( prim.attributes.JOINTS_0 ), skinWeight: accessor( prim.attributes.WEIGHTS_0 ), joints };
console.log( 'source: verts', src.positions.length / 3, 'tris', src.index.length / 3, 'joints', joints.length );
const m = mirrorHalf( { ...src, keep: 'Left' } );
console.log( 'mirrored: verts', m.positions.length / 3, 'tris', m.index.length / 3 );
const f = fitSkin( { ...m, bones: BONES.map( ( [ name, , p ] ) => ( { name, rest: p.toArray() } ) ), eye: EYE.toArray() } );
const box = ( a ) => { const lo = [ 9, 9, 9 ], hi = [ - 9, - 9, - 9 ]; for ( let i = 0; i < a.length; i += 3 ) for ( let c = 0; c < 3; c ++ ) { lo[ c ] = Math.min( lo[ c ], a[ i + c ] ); hi[ c ] = Math.max( hi[ c ], a[ i + c ] ); } return lo.map( ( v, c ) => `${ v.toFixed( 2 ) }..${ hi[ c ].toFixed( 2 ) }` ).join( '  ' ); };
console.log( 'scale', f.scale.toFixed( 3 ) );
console.log( 'modelled box (x y z)', box( f.positions ) );
console.log( 'rest box     (x y z)', box( f.baked ) );
console.log( 'limb stretch', Object.entries( f.limbRatio ).map( ( [ k, v ] ) => `${ k } ${ v.toFixed( 2 ) }` ).join( ', ' ) );
console.log( 'worst pin residual', Math.max( ...Object.values( f.residual ) ).toExponential( 1 ) );
console.log( 'metres per UV (paint atlas is two halves wide)', metresPerUV( f.positions, m.paintUvs, m.index ).toFixed( 2 ) );
