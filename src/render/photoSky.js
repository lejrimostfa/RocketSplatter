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
import { texture, equirectUV, uniform, vec3, sin, cos, float, mix, smoothstep, dot } from 'three/tsl';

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

	// The drift of the clouds (clouds.js): two copies of the picture, each
	// turned a little more over its cycle, cross-faded. Not near the sun,
	// not near the horizon: those stay where they are.
	const flow = { a: uniform( 0 ), b: uniform( 0 ), w: uniform( 0.5 ), sun: uniform( new THREE.Vector3( 0, 1, 0 ) ) };
	const turned = ( dir, angle ) => vec3( dir.x.mul( cos( angle ) ).sub( dir.z.mul( sin( angle ) ) ), dir.y, dir.x.mul( sin( angle ) ).add( dir.z.mul( cos( angle ) ) ) ).normalize();
	const drifting = ( dir ) => {

		const d = dir.normalize();
		const free = smoothstep( 0.08, 0.25, d.y ).mul( smoothstep( 0.985, 0.94, dot( d, flow.sun ) ) );
		const sample = ( angle ) => {

			const v = texture( sky, equirectUV( turned( d, turn.add( angle.mul( free ) ) ) ) ).rgb.min( limit );
			return v.div( v.oneMinus() );

		};

		return mix( sample( flow.a ), sample( flow.b ), flow.w );

	};

	return {
		meta, turn, skyNode: drifting, envNode: radiance( env ),
		/** time s, amp rad, cycle s. */
		setDrift( time, amp, cycle, heading, sunDir ) {

			const pa = ( time / cycle ) % 1, pb = ( pa + 0.5 ) % 1;
			flow.a.value = ( pa - 0.5 ) * amp; flow.b.value = ( pb - 0.5 ) * amp;
			// Each copy weighs most at the middle of its cycle, nothing at its jump.
			flow.w.value = 1 - Math.abs( 2 * pb - 1 );
			if ( sunDir ) flow.sun.value.copy( sunDir );

		},
		// Azimuth is the daylight's: degrees, 0 toward +z, as in sky.js.
		setAzimuth( azimuth ) { turn.value = meta.sunPhi - ( Math.PI / 2 - THREE.MathUtils.degToRad( azimuth ) ); },
		dispose() { sky.dispose(); env.dispose(); },
	};

}
