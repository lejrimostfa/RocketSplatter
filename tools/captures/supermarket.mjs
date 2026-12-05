// Proof shots of the supermarket's life, taken in headless Chrome from the real game, with what was measured.
//   node tools/captures/supermarket.mjs <scene> [port] [outDir]
//   CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" (the default)
// Scenes: staffHit, guardHands, goods, ductWatch, crowdPaint. Each prints JSON and writes jpg files to
// docs/captures. The dev server must run (npx vite --port 5324).
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const [ scene, port = '5324', out = 'docs/captures' ] = process.argv.slice( 2 );
const exe = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Helpers that run in the page. H.fire( target ): the player fires real balls at a point until `until()` or `max` s.
const HELPERS = () => {

	const g = window.game, H = window.H = {};
	H.log = [];
	H.watch = ( ...names ) => { for ( const n of names ) g.bus.on( n, ( e ) => H.log.push( { n, t: + g.time.toFixed( 2 ), ...JSON.parse( JSON.stringify( e, ( k, v ) => ( typeof v === 'number' ? + v.toFixed( 2 ) : v ) ) ) } ) ); };
	H.place = ( p, x, z, yaw = 0 ) => { p.mover.teleport( { x, y: 0, z }, yaw ); p.aim.yaw = yaw; p.aim.pitch = 0; p.bodyYaw = yaw; if ( p === g.you ) { g.input.state.yaw = yaw; g.input.state.pitch = 0; } };
	H.aimAt = ( to ) => { const e = g.you.eye, dx = to.x - e.x, dy = to.y - e.y, dz = to.z - e.z; return { yaw: Math.atan2( - dx, - dz ), pitch: Math.atan2( dy, Math.hypot( dx, dz ) ) }; };
	H.still = ( o = {} ) => ( { moveX: 0, moveZ: 0, yaw: g.you.aim.yaw, pitch: g.you.aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, ...o } );
	// Scripted input: the body stands and looks at `target()`; fires while `fire()`.
	H.script = ( target, fire = () => false, more = () => ( {} ) ) => g.script( () => { const a = H.aimAt( target() ); g.you.aim.yaw = a.yaw; g.you.aim.pitch = a.pitch; return { move: H.still( { yaw: a.yaw, pitch: a.pitch, ...more() } ), edges: { fire: fire(), aim: false }, done: false }; } );
	H.until = ( cond, max = 10, dt = 1 / 60 ) => { let t = 0; while ( t < max && ! cond() ) { g.advance( dt, dt ); t += dt; } return + t.toFixed( 2 ); };
	H.cam = ( pos, target ) => g.spectate( pos, target );
	H.steady = () => { g.post.settings.autoExposure = false; };

};

const SCENES = {

	// A ball on the security guard: he is stopped, the shooter scores, the others come.
	staffHit: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game, m = g.staff.members[ 0 ], s = m.player.mover.state.pos;
			H.watch( 'staffHit', 'scoreUpdated', 'staffNoticed', 'playerJailed', 'hitAdjudicated' );
			g.start(); g.advance( 3.2 );
			H.place( g.you, s.x + 5, s.z, Math.PI / 2 );
			H.script( () => ( { x: s.x, y: s.y + 1.25, z: s.z } ), () => m.stunned === 0 && ! H.log.some( ( e ) => e.n === 'staffHit' ) );
			const t = H.until( () => H.log.some( ( e ) => e.n === 'staffHit' ), 6 );
			g.advance( 0.25 );
			H.cam( [ s.x + 2.2, 1.5, s.z + 2.6 ], [ s.x, 1.1, s.z ] );
			g.advance( 1 / 60 );
			return { firedFor: t, stunned: + m.stunned.toFixed( 2 ), pitch: + ( m.look?.root.rotation.x ?? 0 ).toFixed( 2 ), scores: g.rules.scores(), modes: g.staff.members.map( ( k ) => k.id + ':' + k.brain.state.mode ) };

		} );
		await shot( '65-staff-hit-stopped.jpg' );
		const b = await page.evaluate( () => {

			const g = window.game, m = g.staff.members[ 0 ], s = m.player.mover.state.pos, at = { x: s.x, z: s.z };
			g.advance( 2.5 );
			const still = Math.hypot( s.x - at.x, s.z - at.z );
			const t = H.until( () => g.rules.isJailed( 'you' ), 12 );
			return { movedWhileStopped: + still.toFixed( 3 ), caughtAfter: t, jailed: g.rules.isJailed( 'you' ), log: H.log.filter( ( e ) => e.n !== 'hitAdjudicated' && ( e.n !== 'staffNoticed' || e.type !== 'said' && e.type !== 'heard' ) ).slice( 0, 14 ), err: window.errorCount };

		} );
		return { ...a, ...b };

	} },

	// The training course's guard is a mannequin: his hands, before (the marker's hold) and after (empty).
	guardHands: { url: '?training', async run( page, shot ) {

		const set = ( unarmed ) => page.evaluate( ( unarmed ) => {

			const g = window.game, m = g.staff.members[ 0 ], s = m.player.mover.state.pos, man = m.player.mannequin;
			man.pose0 ??= man.pose; man.caps0 ??= man.hitCapsules;
			man.pose = ( st, dt, o ) => man.pose0( st, dt, { ...o, unarmed } );
			if ( ! g.started0 ) { g.started0 = true; g.start(); g.advance( 3.2 ); }
			g.advance( 0.5 );
			const yaw = m.player.aim.yaw, f = { x: - Math.sin( yaw ), z: - Math.cos( yaw ) };
			H.cam( [ s.x + f.x * 2.4 + f.z * 0.9, 1.25, s.z + f.z * 2.4 - f.x * 0.9 ], [ s.x, 1.0, s.z ] );
			g.advance( 1 / 60 );
			const hand = man.bones.handR.getWorldPosition( g.camera.position.clone() );
			return { unarmed, handHeight: + ( hand.y - s.y ).toFixed( 2 ), markerCapsule: man.hitCapsules().some( ( c ) => c.part === 'marker' ), err: window.errorCount };

		}, unarmed );
		const before = await set( false );
		await shot( '66-guard-hands-before.jpg' );
		const after = await set( true );
		await shot( '66-guard-hands-after.jpg' );
		return { before, after };

	} },

};

const S = SCENES[ scene ];
if ( ! S ) { console.error( 'Scenes: ' + Object.keys( SCENES ).join( ', ' ) ); process.exit( 1 ); }
const browser = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required' ] } );
const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
page.on( 'pageerror', ( e ) => console.error( 'PAGE ERROR', e.message ) );
await page.goto( `http://localhost:${ port }/${ S.url }` );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 300000 } );
await page.evaluate( '( ' + HELPERS.toString() + ' )(); H.steady();' );
const shot = async ( name ) => { await page.evaluate( () => new Promise( ( r ) => requestAnimationFrame( () => requestAnimationFrame( r ) ) ) ); await page.screenshot( { path: `${ out }/${ name }`, type: 'jpeg', quality: 88 } ); return name; };
console.log( JSON.stringify( { scene, ...( await S.run( page, shot ) ) }, null, 1 ) );
await browser.close();
