// Finds faces of different objects (or instances) that lie within 2 mm of one plane, face the same way and
// overlap: the places where the depth test flickers. Every visible opaque mesh of the level, skinned ones aside.
//   node tools/checks/coplanar.mjs "http://localhost:5324/?supermarket" [out name]
// Prints each pair of owners (an instanced mesh's owner carries the instance's linear colour), the count of
// triangle pairs, an upper bound of the area in m2, and a vertex with the normal. Faces down at y 0 lie on the
// floor and are never seen; two instances of one mesh in one colour shade alike and do not flicker.
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const [ url = 'http://localhost:5324/?supermarket' ] = process.argv.slice( 2 );
const browser = await chromium.launch( { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
const page = await browser.newPage( { viewport: { width: 800, height: 450 } } );
await page.goto( url );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 300000 } );
const res = await page.evaluate( async () => {
	const g = window.game;
	g.start(); g.advance( 0.5 );
	const TOL = 0.002, M = new g.camera.matrixWorld.constructor(), IM = new g.camera.matrixWorld.constructor(), v = new g.camera.position.constructor();
	const visible = ( o ) => { for ( let q = o; q; q = q.parent ) if ( ! q.visible ) return false; return true; };
	const label = ( o ) => { const p = []; for ( let q = o; q && q !== g.scene && p.length < 3; q = q.parent ) p.push( q.name || q.type ); return p.join( '<' ); };
	const tris = [], owners = [];
	g.scene.updateMatrixWorld( true );
	g.scene.traverse( ( o ) => {
		if ( ! o.isMesh || o.isSkinnedMesh || ! visible( o ) || ! o.geometry?.attributes?.position ) return;
		if ( ! ( o.layers.mask & g.camera.layers.mask ) ) return;
		const mats = [].concat( o.material );
		if ( mats.every( ( m ) => m.transparent || m.polygonOffset || m.depthTest === false || m.depthWrite === false || ! m.visible ) ) return;
		const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
		if ( n > 600000 ) return;
		const count = o.isInstancedMesh ? o.count : 1;
		for ( let k = 0; k < count; k ++ ) {
			M.copy( o.matrixWorld ); if ( o.isInstancedMesh ) { o.getMatrixAt( k, IM ); M.multiply( IM ); }
			if ( Math.abs( M.elements[ 0 ] ) + Math.abs( M.elements[ 5 ] ) + Math.abs( M.elements[ 10 ] ) < 1e-6 && Math.abs( M.elements[ 1 ] ) + Math.abs( M.elements[ 4 ] ) < 1e-6 ) continue; // a hidden instance (scale 0)
			let col = ''; if ( o.instanceColor ) col = '#' + [ 0, 1, 2 ].map( ( i ) => Math.round( o.instanceColor.array[ 3 * k + i ] * 255 ).toString( 16 ).padStart( 2, '0' ) ).join( '' );
			const own = owners.length; owners.push( { l: label( o ) + ( o.isInstancedMesh ? '#' : '' ) + col + ' ' + ( mats[ 0 ].name || mats[ 0 ].type ), id: o.id, k } );
			const P = [];
			for ( let i = 0; i < pos.count; i ++ ) { v.fromBufferAttribute( pos, i ).applyMatrix4( M ); P.push( v.x, v.y, v.z ); }
			for ( let t = 0; t < n; t += 3 ) {
				const a = idx ? idx.getX( t ) : t, b = idx ? idx.getX( t + 1 ) : t + 1, c = idx ? idx.getX( t + 2 ) : t + 2;
				const ax = P[ 3 * a ], ay = P[ 3 * a + 1 ], az = P[ 3 * a + 2 ], ux = P[ 3 * b ] - ax, uy = P[ 3 * b + 1 ] - ay, uz = P[ 3 * b + 2 ] - az, wx = P[ 3 * c ] - ax, wy = P[ 3 * c + 1 ] - ay, wz = P[ 3 * c + 2 ] - az;
				let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const L = Math.hypot( nx, ny, nz ); if ( L < 1e-8 ) continue; // area under 0.5e-8 m2
				nx /= L; ny /= L; nz /= L;
				tris.push( { own, nx, ny, nz, d: nx * ax + ny * ay + nz * az, p: [ ax, ay, az, P[ 3 * b ], P[ 3 * b + 1 ], P[ 3 * b + 2 ], P[ 3 * c ], P[ 3 * c + 1 ], P[ 3 * c + 2 ] ] } );
			}
		}
	} );
	// Buckets by normal (0.02) and plane distance (TOL), 2D cells of 0.5 m inside.
	const key = ( t, dd ) => [ Math.round( t.nx * 50 ), Math.round( t.ny * 50 ), Math.round( t.nz * 50 ), Math.round( t.d / TOL ) + dd ].join( ',' );
	const buckets = new Map();
	for ( const t of tris ) { const k = key( t, 0 ); if ( ! buckets.has( k ) ) buckets.set( k, [] ); buckets.get( k ).push( t ); }
	// Area of the overlap of two triangles in their common plane (convex clip).
	const axes = ( t ) => { const ax = Math.abs( t.nx ), ay = Math.abs( t.ny ), az = Math.abs( t.nz ); return ax >= ay && ax >= az ? [ 1, 2 ] : ay >= az ? [ 0, 2 ] : [ 0, 1 ]; };
	const area = ( poly ) => { let s = 0; for ( let i = 0; i < poly.length; i ++ ) { const [ x1, y1 ] = poly[ i ], [ x2, y2 ] = poly[ ( i + 1 ) % poly.length ]; s += x1 * y2 - x2 * y1; } return s / 2; };
	const clip = ( subj, clipP ) => { let out = subj; const s = Math.sign( area( clipP ) ) || 1; for ( let i = 0; i < clipP.length && out.length; i ++ ) { const A = clipP[ i ], B = clipP[ ( i + 1 ) % clipP.length ], inside = ( p ) => s * ( ( B[ 0 ] - A[ 0 ] ) * ( p[ 1 ] - A[ 1 ] ) - ( B[ 1 ] - A[ 1 ] ) * ( p[ 0 ] - A[ 0 ] ) ) > - 1e-9; const inp = out; out = []; for ( let j = 0; j < inp.length; j ++ ) { const P = inp[ j ], Q = inp[ ( j + 1 ) % inp.length ], pi = inside( P ), qi = inside( Q ); if ( pi ) out.push( P ); if ( pi !== qi ) { const dx = Q[ 0 ] - P[ 0 ], dy = Q[ 1 ] - P[ 1 ], ex = B[ 0 ] - A[ 0 ], ey = B[ 1 ] - A[ 1 ], den = ex * dy - ey * dx; if ( Math.abs( den ) < 1e-14 ) continue; const tt = ( ( A[ 0 ] - P[ 0 ] ) * ey - ( A[ 1 ] - P[ 1 ] ) * ex ) / ( - den ); out.push( [ P[ 0 ] + dx * tt, P[ 1 ] + dy * tt ] ); } } } return out; };
	const pairs = new Map();
	for ( const [ k, list ] of buckets ) {
		const parts = k.split( ',' ).map( Number ), more = [];
		for ( const dd of [ 1 ] ) { const k2 = parts.slice( 0, 3 ).concat( parts[ 3 ] + dd ).join( ',' ); if ( buckets.has( k2 ) ) more.push( ...buckets.get( k2 ) ); }
		const all = list.concat( more ); if ( new Set( all.map( ( t ) => t.own ) ).size < 2 ) continue;
		const [ i0, i1 ] = axes( all[ 0 ] ), cells = new Map();
		const proj = ( t ) => [ [ t.p[ i0 ], t.p[ i1 ] ], [ t.p[ 3 + i0 ], t.p[ 3 + i1 ] ], [ t.p[ 6 + i0 ], t.p[ 6 + i1 ] ] ];
		for ( const t of all ) { const q = proj( t ); t.q = q; const x0 = Math.floor( Math.min( q[ 0 ][ 0 ], q[ 1 ][ 0 ], q[ 2 ][ 0 ] ) / 0.5 ), x1 = Math.floor( Math.max( q[ 0 ][ 0 ], q[ 1 ][ 0 ], q[ 2 ][ 0 ] ) / 0.5 ), y0 = Math.floor( Math.min( q[ 0 ][ 1 ], q[ 1 ][ 1 ], q[ 2 ][ 1 ] ) / 0.5 ), y1 = Math.floor( Math.max( q[ 0 ][ 1 ], q[ 1 ][ 1 ], q[ 2 ][ 1 ] ) / 0.5 ); if ( ( x1 - x0 + 1 ) * ( y1 - y0 + 1 ) > 4000 ) { t.big = true; continue; } for ( let x = x0; x <= x1; x ++ ) for ( let y = y0; y <= y1; y ++ ) { const c = x + ',' + y; if ( ! cells.has( c ) ) cells.set( c, [] ); cells.get( c ).push( t ); } }
		const bigs = all.filter( ( t ) => t.big );
		const test = ( a, b ) => { if ( a.own === b.own ) return; if ( a.nx * b.nx + a.ny * b.ny + a.nz * b.nz < 0.999 || Math.abs( a.d - b.d ) > TOL ) return; const A = Math.abs( area( clip( a.q, b.q ) ) ); if ( A < 1e-4 ) return; const oa = owners[ a.own ].l, ob = owners[ b.own ].l, pk = oa < ob ? oa + ' | ' + ob : ob + ' | ' + oa; const e = pairs.get( pk ) || { n: 0, area: 0, at: null, gap: 0 }; e.n ++; e.area += A; e.gap = Math.max( e.gap, Math.abs( a.d - b.d ) ); if ( ! e.at ) e.at = [ a.p[ 0 ], a.p[ 1 ], a.p[ 2 ] ].map( ( x ) => + x.toFixed( 2 ) ).concat( [ a.nx, a.ny, a.nz ].map( ( x ) => + x.toFixed( 2 ) ) ); pairs.set( pk, e ); };
		for ( const [ , c ] of cells ) for ( let i = 0; i < c.length; i ++ ) for ( let j = i + 1; j < c.length; j ++ ) test( c[ i ], c[ j ] );
		for ( const a of bigs ) for ( const b of all ) if ( a !== b ) test( a, b );
	}
	// Overlaps were counted once per shared cell: report pair kinds, areas are upper bounds.
	return { tris: tris.length, owners: owners.length, pairs: [ ...pairs ].sort( ( a, b ) => b[ 1 ].area - a[ 1 ].area ).map( ( [ k, e ] ) => ( { k, n: e.n, area: + e.area.toFixed( 3 ), at: e.at } ) ) };
} );
console.log( 'tris', res.tris, 'owners', res.owners, 'pairs', res.pairs.length );
for ( const p of res.pairs.slice( 0, 60 ) ) console.log( p.n, p.area, p.k, JSON.stringify( p.at ) );
await browser.close();
