// Prints the shape of the modelled left hand: its axes and extents, to
// decide how to curl it and how to roll it onto the grips.
import { readFileSync } from 'node:fs';
const buf = readFileSync( new URL( '../meshy/01_rig/rigged_character_glb_url__Character_output.glb', import.meta.url ) );
const jsonLen = buf.readUInt32LE( 12 ), gltf = JSON.parse( buf.subarray( 20, 20 + jsonLen ).toString() ), bin = buf.subarray( 20 + jsonLen + 8 );
const TYPES = { 5126: [ Float32Array, 4 ], 5123: [ Uint16Array, 2 ], 5125: [ Uint32Array, 4 ], 5121: [ Uint8Array, 1 ] }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor( i ) { const a = gltf.accessors[ i ], v = gltf.bufferViews[ a.bufferView ], [ T, bytes ] = TYPES[ a.componentType ], k = SIZE[ a.type ]; const start = ( v.byteOffset || 0 ) + ( a.byteOffset || 0 ), stride = v.byteStride || bytes * k, out = new T( a.count * k ); const dv = new DataView( bin.buffer, bin.byteOffset + start ); for ( let n = 0; n < a.count; n ++ ) for ( let c = 0; c < k; c ++ ) { const o = n * stride + c * bytes; out[ n * k + c ] = T === Float32Array ? dv.getFloat32( o, true ) : T === Uint16Array ? dv.getUint16( o, true ) : T === Uint32Array ? dv.getUint32( o, true ) : dv.getUint8( o ); } return out; }
function restOf( m ) { const a = m[ 0 ], b = m[ 4 ], c = m[ 8 ], d = m[ 1 ], e = m[ 5 ], f = m[ 9 ], g = m[ 2 ], h = m[ 6 ], i = m[ 10 ], t = [ m[ 12 ], m[ 13 ], m[ 14 ] ]; const det = a * ( e * i - f * h ) - b * ( d * i - f * g ) + c * ( d * h - e * g ); const inv = [ ( e * i - f * h ) / det, ( c * h - b * i ) / det, ( b * f - c * e ) / det, ( f * g - d * i ) / det, ( a * i - c * g ) / det, ( c * d - a * f ) / det, ( d * h - e * g ) / det, ( b * g - a * h ) / det, ( a * e - b * d ) / det ]; return [ - ( inv[ 0 ] * t[ 0 ] + inv[ 1 ] * t[ 1 ] + inv[ 2 ] * t[ 2 ] ), - ( inv[ 3 ] * t[ 0 ] + inv[ 4 ] * t[ 1 ] + inv[ 5 ] * t[ 2 ] ), - ( inv[ 6 ] * t[ 0 ] + inv[ 7 ] * t[ 1 ] + inv[ 8 ] * t[ 2 ] ) ]; }
const skin = gltf.skins[ 0 ], prim = gltf.meshes[ 0 ].primitives[ 0 ], inv = accessor( skin.inverseBindMatrices );
const J = Object.fromEntries( skin.joints.map( ( n, k ) => [ gltf.nodes[ n ].name, restOf( inv.subarray( k * 16, k * 16 + 16 ) ) ] ) ), names = skin.joints.map( ( n ) => gltf.nodes[ n ].name );
const P = accessor( prim.attributes.POSITION ), SI = accessor( prim.attributes.JOINTS_0 ), SW = accessor( prim.attributes.WEIGHTS_0 );
const h = names.indexOf( 'LeftHand' ), pts = [];
for ( let v = 0; v < P.length / 3; v ++ ) { let w = 0; for ( let k = 0; k < 4; k ++ ) if ( SI[ v * 4 + k ] === h ) w += SW[ v * 4 + k ]; if ( w > 0.5 ) pts.push( [ P[ v * 3 ] - J.LeftHand[ 0 ], P[ v * 3 + 1 ] - J.LeftHand[ 1 ], P[ v * 3 + 2 ] - J.LeftHand[ 2 ] ] ); }
const sub = ( a, b ) => a.map( ( v, i ) => v - b[ i ] ), dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ], unit = ( a ) => { const l = Math.hypot( ...a ); return a.map( ( v ) => v / l ); }, cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const d = unit( sub( J.LeftHand, J.LeftForeArm ) );
console.log( 'hand vertices', pts.length, '| forearm to hand (x right-of-source, y up, z front)', d.map( ( v ) => v.toFixed( 2 ) ).join( ' ' ) );
const along = pts.map( ( p ) => dot( p, d ) ); console.log( 'along the arm: from', Math.min( ...along ).toFixed( 3 ), 'to', Math.max( ...along ).toFixed( 3 ) );
// Covariance of the part across the arm, and its two axes by power iteration.
const mean = [ 0, 1, 2 ].map( ( c ) => pts.reduce( ( s, p ) => s + p[ c ], 0 ) / pts.length );
const q = pts.map( ( p ) => { const r = sub( p, mean ), a = dot( r, d ); return [ r[ 0 ] - a * d[ 0 ], r[ 1 ] - a * d[ 1 ], r[ 2 ] - a * d[ 2 ] ]; } );
const C = [ 0, 1, 2 ].map( ( i ) => [ 0, 1, 2 ].map( ( j ) => q.reduce( ( s, p ) => s + p[ i ] * p[ j ], 0 ) / q.length ) );
let e = unit( cross( d, [ 0, 1, 0.3 ] ) ); for ( let i = 0; i < 60; i ++ ) e = unit( C.map( ( r ) => dot( r, e ) ) );
const n = unit( cross( d, e ) ), ext = ( ax ) => { const v = pts.map( ( p ) => dot( p, ax ) ); return [ Math.min( ...v ).toFixed( 3 ), Math.max( ...v ).toFixed( 3 ) ]; };
console.log( 'wide axis (across the palm)', e.map( ( v ) => v.toFixed( 2 ) ).join( ' ' ), 'extent', ext( e ).join( '..' ) );
console.log( 'thin axis (through the palm)', n.map( ( v ) => v.toFixed( 2 ) ).join( ' ' ), 'extent', ext( n ).join( '..' ) );
console.log( 'joints: hand', J.LeftHand.map( ( v ) => v.toFixed( 3 ) ).join( ' ' ), 'forearm', J.LeftForeArm.map( ( v ) => v.toFixed( 3 ) ).join( ' ' ), 'hips x', J.Hips[ 0 ].toFixed( 3 ) );
// Where the bulk of the far half sits across the palm: the thumb sticks out on one side near the wrist.
const near = pts.filter( ( p ) => dot( p, d ) < 0.07 ), sideMean = near.reduce( ( s, p ) => s + dot( sub( p, mean ), e ), 0 ) / near.length;
console.log( 'near the wrist, mean offset along the wide axis', sideMean.toFixed( 3 ), '(the thumb side)' );
