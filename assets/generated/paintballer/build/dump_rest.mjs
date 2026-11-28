// Writes the game's rest skeleton (bone, parent, rest position in metres,
// -Z forward, +Y up) to rest.json, for the Blender fit script.
// Run from the project root: node assets/generated/paintballer/build/dump_rest.mjs
import { writeFileSync } from 'node:fs';
import { BONES, EYE } from '../../../../src/game/mannequinGeometry.js';
const out = { eye: EYE.toArray(), bones: BONES.map( ( [ name, parent, p ] ) => ( { name, parent, rest: p.toArray() } ) ) };
writeFileSync( new URL( './rest.json', import.meta.url ), JSON.stringify( out, null, 1 ) );
console.log( out.bones.map( ( b ) => `${ b.name } ${ b.rest.map( ( v ) => v.toFixed( 3 ) ).join( ' ' ) }` ).join( '\n' ) );
