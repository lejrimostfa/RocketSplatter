// A photographed sky: the picture behind the scene and the light it gives.
// The files come from tools/bakeSky.py (a Poly Haven HDRI, CC0):
//   <name>_sky.jpg   what is seen
//   <name>_env.jpg   what lights the scene, the sun disc removed: the
//                    daylight's own sun does that part, with shadows
//   <name>.json      where the sun is in the picture
// Both hold radiance in a plain JPG, v = c / ( c + 1 ). It is decoded here.
// The picture is turned about the vertical so its sun sits where the
// daylight's sun is (sky.js sets `turn`).
// Event bus: none.

import * as THREE from 'three/webgpu';
import { texture, equirectUV, uniform, vec3, sin, cos } from 'three/tsl';

export async function loadPhotoSky( name, base = `${ import.meta.env.BASE_URL }sky/` ) {

	const res = await fetch( `${ base }${ name }.json` );
	if ( ! res.ok ) throw new Error( `sky ${ name }: ${ res.status }` );
	const meta = await res.json();
	const loader = new THREE.TextureLoader();
	const load = async ( file ) => {

		const t = await loader.loadAsync( base + file );
		t.colorSpace = THREE.SRGBColorSpace;
		t.wrapS = THREE.RepeatWrapping;
		// No mipmaps: the picture is about one texel per pixel, and the jump of
		// the coordinate at the seam would pick the smallest level there.
		t.generateMipmaps = false;
		t.minFilter = THREE.LinearFilter;
		return t;

	};

	const [ sky, env ] = await Promise.all( [ load( meta.sky ), load( meta.environment ) ] );
	const turn = uniform( 0 );
	const limit = meta.sunCap / ( meta.sunCap + 1 );
	const radiance = ( tex ) => ( dir ) => {

		const d = vec3( dir.x.mul( cos( turn ) ).sub( dir.z.mul( sin( turn ) ) ), dir.y, dir.x.mul( sin( turn ) ).add( dir.z.mul( cos( turn ) ) ) ).normalize();
		const v = texture( tex, equirectUV( d ) ).rgb.min( limit );
		return v.div( v.oneMinus() );

	};

	return {
		meta, turn, skyNode: radiance( sky ), envNode: radiance( env ),
		// Azimuth is the daylight's: degrees, 0 toward +z, as in sky.js.
		setAzimuth( azimuth ) { turn.value = meta.sunPhi - ( Math.PI / 2 - THREE.MathUtils.degToRad( azimuth ) ); },
		dispose() { sky.dispose(); env.dispose(); },
	};

}
