// Widths of the body at a few heights, at three stages: the mesh as Meshy
// made it, the mirrored mesh in the game's frame, and the same skinned to
// the game's rest pose. To see where shoulders and waist change.
// Run from the project root: node assets/generated/paintballer/build/widths.mjs
import { readFileSync } from 'node:fs';
import { BONES, EYE, ARMS } from '../../../../src/game/mannequinGeometry.js';
import { mirrorHalf, fitSkin, centreJoints } from '../../../../src/game/skinFit.js';
const buf = readFileSync( new URL( '../meshy/01_rig/rigged_character_glb_url__Character_output.glb', import.meta.url ) );
const jsonLen = buf.readUInt32LE( 12 ), gltf = JSON.parse( buf.subarray( 20, 20 + jsonLen ).toString() ), bin = buf.subarray( 20 + jsonLen + 8 );
const TYPES = { 5126: [ Float32Array, 4 ], 5123: [ Uint16Array, 2 ], 5125: [ Uint32Array, 4 ], 5121: [ Uint8Array, 1 ] }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor( i ) { const a = gltf.accessors[ i ], v = gltf.bufferViews[ a.bufferView ], [ T, bytes ] = TYPES[ a.componentType ], k = SIZE[ a.type ]; const start = ( v.byteOffset || 0 ) + ( a.byteOffset || 0 ), stride = v.byteStride || bytes * k, out = new T( a.count * k ); const dv = new DataView( bin.buffer, bin.byteOffset + start ); for ( let n = 0; n < a.count; n ++ ) for ( let c = 0; c < k; c ++ ) { const o = n * stride + c * bytes; out[ n * k + c ] = T === Float32Array ? dv.getFloat32( o, true ) : T === Uint16Array ? dv.getUint16( o, true ) : T === Uint32Array ? dv.getUint32( o, true ) : dv.getUint8( o ); } return out; }
function restOf( m ) { const a = m[ 0 ], b = m[ 4 ], c = m[ 8 ], d = m[ 1 ], e = m[ 5 ], f = m[ 9 ], g = m[ 2 ], h = m[ 6 ], i = m[ 10 ], t = [ m[ 12 ], m[ 13 ], m[ 14 ] ]; const det = a * ( e * i - f * h ) - b * ( d * i - f * g ) + c * ( d * h - e * g ); const inv = [ ( e * i - f * h ) / det, ( c * h - b * i ) / det, ( b * f - c * e ) / det, ( f * g - d * i ) / det, ( a * i - c * g ) / det, ( c * d - a * f ) / det, ( d * h - e * g ) / det, ( b * g - a * h ) / det, ( a * e - b * d ) / det ]; return [ - ( inv[ 0 ] * t[ 0 ] + inv[ 1 ] * t[ 1 ] + inv[ 2 ] * t[ 2 ] ), - ( inv[ 3 ] * t[ 0 ] + inv[ 4 ] * t[ 1 ] + inv[ 5 ] * t[ 2 ] ), - ( inv[ 6 ] * t[ 0 ] + inv[ 7 ] * t[ 1 ] + inv[ 8 ] * t[ 2 ] ) ]; }
const skin = gltf.skins[ 0 ], prim = gltf.meshes[ 0 ].primitives[ 0 ], inv = accessor( skin.inverseBindMatrices );
const parentOf = {}; gltf.nodes.forEach( ( n, i ) => ( n.children || [] ).forEach( ( c ) => ( parentOf[ c ] = i ) ) );
const joints = skin.joints.map( ( node, k ) => { const p = parentOf[ node ]; return { name: gltf.nodes[ node ].name, parent: skin.joints.includes( p ) ? gltf.nodes[ p ].name : null, pos: restOf( inv.subarray( k * 16, k * 16 + 16 ) ) }; } );
const names = joints.map( ( j ) => j.name ), J = Object.fromEntries( joints.map( ( j ) => [ j.name, j.pos ] ) );
const src = { positions: accessor( prim.attributes.POSITION ), normals: accessor( prim.attributes.NORMAL ), uvs: accessor( prim.attributes.TEXCOORD_0 ), index: accessor( prim.indices ), skinIndex: accessor( prim.attributes.JOINTS_0 ), skinWeight: accessor( prim.attributes.WEIGHTS_0 ), joints };
// Trunk only: vertices that belong mostly to the hips, the spine and the collar bones.
const TRUNK = new Set( [ 'Hips', 'Spine02', 'Spine01', 'Spine', 'LeftShoulder', 'RightShoulder', 'neck' ].map( ( n ) => names.indexOf( n ) ) );
const trunkShare = ( si, sw, v ) => { let w = 0; for ( let k = 0; k < 4; k ++ ) if ( TRUNK.has( si[ v * 4 + k ] ) ) w += sw[ v * 4 + k ]; return w; };
function slices( label, P, si, sw, heights, all = false ) {

	const row = heights.map( ( [ name, y, tol ] ) => { let lo = 9, hi = - 9; for ( let v = 0; v < P.length / 3; v ++ ) { if ( Math.abs( P[ v * 3 + 1 ] - y ) > tol ) continue; if ( ! all && trunkShare( si, sw, v ) < 0.6 ) continue; lo = Math.min( lo, P[ v * 3 ] ); hi = Math.max( hi, P[ v * 3 ] ); } return `${ name } ${ ( ( hi - lo ) * 100 ).toFixed( 0 ) } cm (x ${ lo.toFixed( 3 ) }..${ hi.toFixed( 3 ) }, centre ${ ( ( lo + hi ) / 2 ).toFixed( 3 ) })`; } );
	console.log( label + '\n  ' + row.join( '\n  ' ) );

}

console.log( 'source joints: Hips x', J.Hips[ 0 ].toFixed( 3 ), ' Spine x', J.Spine[ 0 ].toFixed( 3 ), ' LeftArm x', J.LeftArm[ 0 ].toFixed( 3 ), ' RightArm x', J.RightArm[ 0 ].toFixed( 3 ), ' LeftUpLeg x', J.LeftUpLeg[ 0 ].toFixed( 3 ), ' RightUpLeg x', J.RightUpLeg[ 0 ].toFixed( 3 ) );
const H = ( y ) => y; // source heights, metres (the mesh is 1.78 m tall)
slices( 'Meshy mesh, trunk only (source frame, left is +x)', src.positions, src.skinIndex, src.skinWeight, [ [ 'hips  y 0.95', 0.95, 0.02 ], [ 'waist y 1.08', 1.08, 0.02 ], [ 'chest y 1.25', 1.25, 0.02 ], [ 'shoulders y 1.38', 1.38, 0.02 ] ] );
slices( 'Meshy mesh, everything', src.positions, src.skinIndex, src.skinWeight, [ [ 'head y 1.62', 1.62, 0.02 ], [ 'legs y 0.5', 0.5, 0.02 ] ], true );
const m = mirrorHalf( { ...src, keep: 'Left' } );
const f = fitSkin( { ...m, bones: BONES.map( ( [ name, , p ] ) => ( { name, rest: p.toArray() } ) ), eye: EYE.toArray() } );
const s = f.scale, sole = Math.min( ...Array.from( { length: src.positions.length / 3 }, ( _, i ) => src.positions[ i * 3 + 1 ] ) );
const up = ( y ) => ( y - sole ) * s;
slices( `mirrored, in the game's frame (scale ${ s.toFixed( 3 ) })`, f.positions, m.skinIndex, m.skinWeight, [ [ 'hips ', up( 0.95 ), 0.02 ], [ 'waist', up( 1.08 ), 0.02 ], [ 'chest', up( 1.25 ), 0.02 ], [ 'shoulders', up( 1.38 ), 0.02 ] ] );
slices( 'skinned to the game\'s rest pose', f.baked, m.skinIndex, m.skinWeight, [ [ 'hips  y 1.02', 1.02, 0.02 ], [ 'waist y 1.15', 1.15, 0.02 ], [ 'chest y 1.32', 1.32, 0.02 ], [ 'shoulders y 1.45', 1.45, 0.02 ] ] );
console.log( 'game skeleton: shoulder joints', ( ARMS.R.s.x * 200 ).toFixed( 0 ), 'cm apart, hip joints 20 cm apart' );
console.log( 'fitted joints (game frame):', [ 'Hips', 'Spine02', 'Spine01', 'Spine', 'LeftShoulder', 'LeftArm', 'LeftUpLeg' ].map( ( n ) => `${ n } ${ f.joints[ n ].map( ( v ) => v.toFixed( 2 ) ).join( ' ' ) }` ).join( ' | ' ) );

// Depth: where the trunk and the left arm sit front to back (source frame, +z is the front).
const of = ( n ) => names.indexOf( n );
function depth( label, test, y, tol = 0.02 ) { let lo = 9, hi = - 9, xl = 9, xh = - 9; for ( let v = 0; v < src.positions.length / 3; v ++ ) { if ( Math.abs( src.positions[ v * 3 + 1 ] - y ) > tol || ! test( v ) ) continue; lo = Math.min( lo, src.positions[ v * 3 + 2 ] ); hi = Math.max( hi, src.positions[ v * 3 + 2 ] ); xl = Math.min( xl, src.positions[ v * 3 ] ); xh = Math.max( xh, src.positions[ v * 3 ] ); } console.log( `  ${ label } at y ${ y }: z ${ lo.toFixed( 3 ) }..${ hi.toFixed( 3 ) } (middle ${ ( ( lo + hi ) / 2 ).toFixed( 3 ) }), x ${ xl.toFixed( 3 ) }..${ xh.toFixed( 3 ) }` ); }
const share = ( v, set ) => { let w = 0; for ( let k = 0; k < 4; k ++ ) if ( set.has( src.skinIndex[ v * 4 + k ] ) ) w += src.skinWeight[ v * 4 + k ]; return w; };
const ARM = new Set( [ of( 'LeftArm' ) ] ), FORE = new Set( [ of( 'LeftForeArm' ) ] ), LEG = new Set( [ of( 'LeftUpLeg' ) ] );
console.log( 'depth of the Meshy mesh (joints: Spine z ' + J.Spine[ 2 ].toFixed( 3 ) + ', Hips z ' + J.Hips[ 2 ].toFixed( 3 ) + ', LeftArm z ' + J.LeftArm[ 2 ].toFixed( 3 ) + ' y ' + J.LeftArm[ 1 ].toFixed( 3 ) + ', LeftForeArm z ' + J.LeftForeArm[ 2 ].toFixed( 3 ) + ' y ' + J.LeftForeArm[ 1 ].toFixed( 3 ) + ', LeftUpLeg z ' + J.LeftUpLeg[ 2 ].toFixed( 3 ) + ')' );
depth( 'trunk', ( v ) => share( v, TRUNK ) > 0.6, 1.30 ); depth( 'trunk', ( v ) => share( v, TRUNK ) > 0.6, 1.05 );
depth( 'left upper arm', ( v ) => share( v, ARM ) > 0.6, 1.28 ); depth( 'left upper arm', ( v ) => share( v, ARM ) > 0.6, 1.2 ); depth( 'left forearm', ( v ) => share( v, FORE ) > 0.6, 1.05 );
depth( 'left thigh', ( v ) => share( v, LEG ) > 0.6, 0.7 );

// The joints once put back in the middle of their limb, front to back.
const fixed = centreJoints( src, joints );
console.log( 'joints, z before -> after: ' + fixed.filter( ( j, i ) => j.pos[ 2 ] !== joints[ i ].pos[ 2 ] ).map( ( j, i ) => `${ j.name } ${ joints.find( ( k ) => k.name === j.name ).pos[ 2 ].toFixed( 3 ) } -> ${ j.pos[ 2 ].toFixed( 3 ) }` ).join( ', ' ) );
const m2 = mirrorHalf( { ...src, joints: fixed, keep: 'Left' } ), f2 = fitSkin( { ...m2, bones: BONES.map( ( [ name, , p ] ) => ( { name, rest: p.toArray() } ) ), eye: EYE.toArray() } );
const zr = ( P, test ) => { let lo = 9, hi = - 9; for ( let v = 0; v < P.length / 3; v ++ ) if ( test( v ) ) { lo = Math.min( lo, P[ v * 3 + 2 ] ); hi = Math.max( hi, P[ v * 3 + 2 ] ); } return `${ lo.toFixed( 2 ) }..${ hi.toFixed( 2 ) }`; };
const tr = ( M ) => ( v ) => { let w = 0; for ( let k = 0; k < 4; k ++ ) if ( TRUNK.has( M.skinIndex[ v * 4 + k ] ) ) w += M.skinWeight[ v * 4 + k ]; return w > 0.6; };
console.log( 'trunk depth in the rest pose (game frame, -z is the front): before ' + zr( f.baked, tr( m ) ) + ', after ' + zr( f2.baked, tr( m2 ) ) + '. The skeleton is at z = 0.' );
console.log( 'limb stretch after: ' + Object.entries( f2.limbRatio ).filter( ( [ k ] ) => ! k.startsWith( 'Right' ) ).map( ( [ k, v ] ) => `${ k } ${ v.toFixed( 2 ) }` ).join( ', ' ) );
