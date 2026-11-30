// Infinitex is consumed from the sibling checkout (../infinitex), unmodified.
// INFINITEX=../infinitex-rooms points it at another checkout (a branch not merged yet).
// `dedupe` makes its sources use this project's copy of three: two copies of
// three break node materials.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const root = ( process.env.INFINITEX ?? '../infinitex' ).replace( /\/$/, '' );
const infinitex = fileURLToPath( new URL( `${ root }/src`, import.meta.url ) );
// The temple (game/templeView.js) is built by the infinitex demo's own code.
const demo = fileURLToPath( new URL( `${ root }/demo`, import.meta.url ) );

export default defineConfig( {
	resolve: {
		alias: [
			{ find: /^infinitex\/camera$/, replacement: `${ infinitex }/camera/index.js` },
			{ find: /^infinitex\/kit$/, replacement: `${ infinitex }/kit.js` },
			{ find: /^infinitex\/perf$/, replacement: `${ infinitex }/perf/index.js` },
			{ find: /^infinitex\/src\/(.*)$/, replacement: `${ infinitex }/$1` },
			{ find: /^infinitex\/demo\/(.*)$/, replacement: `${ demo }/$1` },
			{ find: /^infinitex$/, replacement: `${ infinitex }/index.js` },
		],
		dedupe: [ 'three', 'three-mesh-bvh' ],
	},
	server: { fs: { allow: [ '..' ] } },
	build: {
		target: 'esnext',
		rollupOptions: { input: { index: 'index.html', proof: 'proof.html' } },
	},
	test: { include: [ 'tests/**/*.test.js' ], environment: 'node' },
} );
