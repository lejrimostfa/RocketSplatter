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
	// The shoppers keep out of the way: a scene about something else has them crouch where they stand, and stay.
	H.noCrowd = () => g.bus.on( 'matchClock', () => { for ( const a of g.crowd?.agents ?? [] ) { a.state = 'hide'; a.refuge = a.node; a.route = null; a.heardAt = Infinity; } } );

};

const SCENES = {

	// Nothing but a round that starts and ten seconds of it: what the game builds in play by itself, to compare.
	idle: { url: '?supermarket', async run( page ) { return page.evaluate( () => { window.game.start(); window.game.advance( 10 ); return { err: window.errorCount }; } ); } },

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

	// Goods knocked off a shelf: they take the ball's paint, are heard, stop a ball once on the floor, and a body kicks them along.
	goods: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game, P = g.products;
			H.watch( 'goodsFell', 'propBroken' ); H.noCrowd();
			g.bus.on( 'paintballImpact', ( e ) => { if ( e.playerId === 'goods' ) H.log.push( { n: 'ballOnPack', pack: e.segment, outcome: e.outcome } ); } );
			g.start(); g.advance( 3.2 );
			const c = g.colliders.filter( ( k ) => k.block === 'shelf' && k.half.z > 2 )[ 3 ], face = c.center.x + c.half.x;
			H.place( g.you, face + 1.7, c.center.z, Math.PI / 2 );
			// Three balls on the face, at three heights.
			const spots = [ [ 0.9, - 0.5 ], [ 1.3, 0.1 ], [ 0.6, 0.6 ] ].map( ( [ y, z ] ) => ( { x: face, y, z: c.center.z + z } ) );
			let i = 0, shots = 0;
			g.bus.on( 'shotFired', ( e ) => { if ( e.shooterId === 'you' ) shots ++; } );
			H.script( () => spots[ Math.min( i, 2 ) ], () => shots <= i && i < 3 );
			for ( ; i < 3; i ++ ) { H.until( () => shots > i, 2 ); g.advance( 0.5 ); }
			g.advance( 2.5 );
			window.S = { c, face };
			const fallen = P.fallen.length, painted = P.packs.filter( ( k ) => k.paint > 0 ).length;
			// First person, looking at the packs on the floor.
			H.script( () => ( { x: face + 0.5, y: 0.1, z: c.center.z } ) ); g.advance( 0.5 );
			return { fallen, painted, tints: [ ...new Set( P.packs.filter( ( k ) => k.paint ).map( ( k ) => '#' + k.tint.toString( 16 ) ) ) ], clatters: H.log.filter( ( e ) => e.n === 'goodsFell' ).length, firstClatter: H.log.find( ( e ) => e.n === 'goodsFell' ) };

		} );
		await shot( '67-goods-fallen-painted.jpg' );
		const b = await page.evaluate( () => {

			const g = window.game, P = g.products, { c, face } = window.S;
			// A ball on a pack that lies on the floor.
			const k = P.fallen.reduce( ( a, q ) => ( Math.abs( q.x - face - 0.8 ) < Math.abs( a.x - face - 0.8 ) ? q : a ) ), was = { x: k.x, z: k.z };
			const n0 = H.log.filter( ( e ) => e.n === 'ballOnPack' ).length;
			H.script( () => ( { x: k.x, y: k.y, z: k.z } ), () => H.log.filter( ( e ) => e.n === 'ballOnPack' ).length === n0 );
			const t = H.until( () => H.log.filter( ( e ) => e.n === 'ballOnPack' ).length > n0, 3 );
			const struck = P.packs[ H.log.findLast( ( e ) => e.n === 'ballOnPack' )?.pack ];
			g.advance( 2 );
			const ball = { firedFor: t, struck: struck?.id ?? null, paint: struck?.paint, moved: struck ? + Math.hypot( struck.x - was.x, struck.z - was.z ).toFixed( 2 ) : null };
			// Then the body walks through what lies there.
			const before = P.fallen.map( ( q ) => [ q, q.x, q.z ] );
			const y = g.you.mover.state.pos, near = P.fallen.reduce( ( a, q ) => ( Math.hypot( q.x - y.x, q.z - y.z ) < Math.hypot( a.x - y.x, a.z - y.z ) ? q : a ) ), goal = { x: near.x, y: 1.5, z: near.z };
			H.script( () => ( Math.hypot( goal.x - y.x, goal.z - y.z ) > 0.3 ? goal : { x: face - 0.2, y: 1.5, z: goal.z } ), () => false, () => ( { moveZ: y.x > face + 0.6 ? 1 : 0 } ) );
			g.advance( 1.6 );
			H.script( () => ( { x: face, y: 1.2, z: c.center.z } ) );
			g.advance( 2 );
			const kicked = before.filter( ( [ q, x, z ] ) => Math.hypot( q.x - x, q.z - z ) > 0.05 ).length;
			H.cam( [ face + 1.5, 1.5, c.center.z + 2.6 ], [ face + 0.6, 0.3, c.center.z ] );
			g.advance( 1 / 60 );
			return { ball, kicked, of: before.length, shapes: P.fallen.length, clatters: H.log.filter( ( e ) => e.n === 'goodsFell' ).length, err: window.errorCount };

		} );
		await shot( '68-goods-kicked-outside-view.jpg' );
		return { ...a, ...b };

	} },

	// The guard saw the shooter climb to the duct: he waits at the ladder's foot. Then a bot crawls past the first
	// grille by its ledge (seen from the aisle, up through the hole) and drops from the middle one.
	ductWatch: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game, m = g.staff.members[ 0 ], s = m.player.mover.state.pos;
			H.watch( 'staffNoticed', 'playerJailed' ); H.noCrowd();
			g.start(); g.advance( 3.2 );
			// The corridor, by the west ladder: he fires in front of the guard, who comes for him.
			m.player.mover.teleport( { x: - 18, y: 0, z: 9 }, 0 ); m.brain.state.yaw = 0;
			H.place( g.you, - 18, 4, 0 );
			let shots = 0;
			g.bus.on( 'shotFired', () => shots ++ );
			H.script( () => ( { x: - 18, y: 1.4, z: - 6 } ), () => shots < 2 );
			const seen = H.until( () => m.brain.state.mode === 'alert', 8 );
			g.script( null );
			g.you.mover.teleport( { x: - 19, y: 2.2, z: - 1.2 }, 0 ); // up the ladder, on the landing
			g.advance( 0.2 );
			const exit = m.wait?.exit ?? null;
			const walk = H.until( () => m.wait && Math.hypot( s.x - m.wait.exit.x, s.z - m.wait.exit.z ) < 1.3, 30 );
			g.advance( 6 );
			H.cam( [ - 17.2, 1.7, 5.2 ], [ - 19, 1.6, - 0.6 ] );
			g.advance( 1 / 60 );
			return { seenAfter: seen, exit, walkedFor: walk, waiting: !! m.wait, mode: m.brain.state.mode, guardAt: [ + s.x.toFixed( 1 ), + s.z.toFixed( 1 ) ], jailed: g.rules.isJailed( 'you' ), events: H.log.filter( ( e ) => e.type === 'waiting' || e.type === 'sawChild' ) };

		} );
		await shot( '69-guard-waits-at-duct-ladder.jpg' );
		const b = await page.evaluate( async () => {

			const g = window.game, { linkInput } = await import( '/src/ai/botRoutes.js' ), { HIDDEN } = await import( '/src/levels/supermarket/site.js' );
			const drops = HIDDEN.filter( ( r ) => r.act === 'prone' && r.oneWay && r.b.y === undefined ).map( ( r ) => r.b ), first = drops[ 0 ], mid = drops.find( ( d ) => Math.abs( d.x ) < 1 );
			const b = g.bots[ 0 ], p = b.player, s = p.mover.state, goal = { x: mid.x, z: - 3.2 }, acts = [];
			// The bot is sent to the middle aisle by the hidden routes, as a sneaking bot is (ai/hiddenRoutes.js).
			H.place( p, - 19, 1.5, 0 );
			let last = null;
			b.brain.think = () => {

				const to = g.world.nav.route( s.pos, goal, p.id, { sneak: true } );
				if ( to.act && to !== last ) acts.push( to.act );
				last = to;
				const dx = to.x - s.pos.x, dz = to.z - s.pos.z, yaw = Math.atan2( - dx, - dz );
				const input = to.act ? linkInput( s, to ) : { moveX: 0, moveZ: Math.hypot( dx, dz ) > 0.5 ? 1 : 0, yaw, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
				b.brain.state.yaw = input.yaw;
				return { input, fire: null, sight: false };

			};
			g.you.mover.teleport( { x: 12, y: 0, z: 14 }, 0 );
			const t1 = H.until( () => s.pos.y > 2 && s.pos.x > first.x - 0.3, 40 );
			const over = { x: + s.pos.x.toFixed( 2 ), y: + s.pos.y.toFixed( 2 ), offMiddle: + ( s.pos.z + 1.7 ).toFixed( 2 ) };
			// From the first aisle's floor, up through the hole: the bot is on the ledge, north of the hole.
			H.cam( [ first.x - 0.1, 0.5, - 1.0 ], [ first.x - 0.1, 2.5, - 1.9 ] );
			g.advance( 1 / 60 );
			window.S = { s, mid, t1, over, acts, first };
			return over;

		} );
		await shot( '70-bot-on-the-ledge-past-first-grille.jpg' );
		const c = await page.evaluate( () => {

			const g = window.game, { s, mid, t1, acts, first } = window.S;
			const passed = H.until( () => s.pos.x > first.x + 1.2 || s.pos.y < 1, 10 ), stillUp = s.pos.y > 2;
			const t2 = H.until( () => s.pos.y < 0.3 && s.pos.x > first.x + 3, 40 );
			return { acts, toFirstGrille: t1, passedFirstGrilleUp: stillUp, toTheDrop: + ( passed + t2 ).toFixed( 1 ), cameDownAt: [ + s.pos.x.toFixed( 1 ), + s.pos.z.toFixed( 1 ) ], middleGrille: mid.x, err: window.errorCount };

		} );
		return { guard: a, botOverFirstGrille: b, bot: c };

	} },

	// A ball on a shopper: its splat stays on him where it broke, he cries out, and the shoppers who take fright scream.
	crowdPaint: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game;
			H.watch( 'civilianHit', 'civilianScreamed' );
			const stats0 = g.painter.stats();
			g.start(); g.advance( 3.2 );
			// A shopper with a clear line 4 m long to where the body is put.
			const y = g.you, clear = ( a, x, z ) => ! g.world.segmentCast( { x, y: 1.3, z }, { x: a.x, y: 1.3, z: a.z }, { ignorePlayerId: 'you' } )?.colliderId && g.world.supportAt( x, z ).y < 0.1;
			let who = null, at = null;
			for ( const a of g.crowd.agents ) for ( const [ dx, dz ] of [ [ 0, 4 ], [ 0, - 4 ], [ 4, 0 ], [ - 4, 0 ] ] ) if ( ! who && a.state === 'wander' && Math.abs( a.z ) < 18 && clear( a, a.x + dx, a.z + dz ) ) { who = a; at = [ a.x + dx, a.z + dz ]; }
			H.place( y, at[ 0 ], at[ 1 ], 0 );
			H.script( () => ( { x: who.x, y: 1.15, z: who.z } ), () => ! H.log.some( ( e ) => e.n === 'civilianHit' ) );
			const t = H.until( () => H.log.some( ( e ) => e.n === 'civilianHit' ), 5 );
			const hit = H.log.find( ( e ) => e.n === 'civilianHit' ), struck = g.crowd.agents.find( ( k ) => k.id === hit?.civilianId ) ?? who;
			g.advance( 0.35 );
			const layer = g.painter.layers.find( ( l ) => l.name === 'civilian_' + struck.id );
			// In front of him as he runs off, then behind: the splat is on the side that faced the ball.
			window.S = { struck, view: ( k ) => { const fx = - Math.sin( struck.yaw ) * k, fz = - Math.cos( struck.yaw ) * k; H.cam( [ struck.x + fx * 1.6 + fz * 0.3, 1.3, struck.z + fz * 1.6 - fx * 0.3 ], [ struck.x, 1.05, struck.z ] ); g.advance( 1 / 60 ); } };
			window.S.view( 1 );
			return { firedFor: t, struck: struck.id, aimedAt: who.id, score: g.rules.scores().you, layer: layer ? { name: layer.name, size: layer.width + 'x' + layer.height, stamps: layer.stamps, MB: + ( layer.bytes / 1e6 ).toFixed( 2 ) } : null,
				civilianLayers: g.painter.layers.filter( ( l ) => l.name.startsWith( 'civilian_' ) ).length, civilianMB: + ( g.painter.layers.filter( ( l ) => l.name.startsWith( 'civilian_' ) ).reduce( ( n, l ) => n + l.bytes, 0 ) / 1e6 ).toFixed( 1 ), allLayers: stats0.layers, allMB: + ( stats0.bytes / 1e6 ).toFixed( 0 ) };

		} );
		await shot( '71-splat-on-a-shopper.jpg' );
		const b = await page.evaluate( () => {

			const g = window.game;
			g.advance( 6 );
			const cries = H.log.filter( ( e ) => e.n === 'civilianScreamed' );
			return { cries: cries.length, hitCries: cries.filter( ( e ) => e.kind === 'hit' ).length, frightened: g.crowd.frightened, firstCries: cries.slice( 0, 4 ).map( ( e ) => `${ e.t } ${ e.kind } ${ e.civilianId } pitch ${ e.pitch }` ), err: window.errorCount };

		} );
		return { ...a, ...b };

	} },

	// The shelves are open racks: one sees the next aisle through them, a ball flies through an emptied row, and packs
	// struck from the front cross the shelf and fall in the next aisle.
	rack: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game, P = g.products;
			H.noCrowd();
			g.start(); g.advance( 3.2 );
			const c = g.colliders.filter( ( k ) => k.block === 'shelf' && k.half.z > 2 )[ 3 ], face = c.center.x + c.half.x;
			window.S = { c, face };
			H.place( g.you, face + 1.7, c.center.z, Math.PI / 2 );
			// A rival stands in the next aisle, behind the shelf: seen through it or not.
			H.place( g.bots[ 0 ].player, c.center.x - c.half.x - 1.1, c.center.z, - Math.PI / 2 );
			H.script( () => ( { x: face, y: 1.25, z: c.center.z } ) );
			g.advance( 0.6 );
			return { layers: g.painter.stats().layers, MB: Math.round( g.painter.stats().bytes / 1048576 ) };

		} );
		await shot( '72-rack-seen-through.jpg' );
		const b = await page.evaluate( () => {

			const g = window.game, P = g.products, { c, face } = window.S;
			let shots = 0, onShelf = 0, beyond = 0;
			g.bus.on( 'shotFired', ( e ) => { if ( e.shooterId === 'you' ) shots ++; } );
			g.bus.on( 'paintballImpact', ( e ) => { if ( e.shooterId !== 'you' ) return; if ( e.colliderId === c.id ) onShelf ++; else if ( e.point.x < c.center.x - c.half.x ) beyond ++; } );
			// Twelve balls at one spot of the third row: the first knock the packs off, the next fly through.
			H.script( () => ( { x: face, y: 1.12, z: c.center.z + 0.1 } ), () => shots < 12 );
			H.until( () => shots >= 12, 6 );
			g.advance( 3 );
			const fallen = P.packs.filter( ( k ) => k.shelf === c.id && k.state !== 'shelf' );
			H.script( () => ( { x: face, y: 1.0, z: c.center.z + 0.1 } ) );
			g.advance( 0.3 );
			return { shots, brokeOnTheShelf: onShelf, brokeBeyondIt: beyond, fallen: fallen.length, inTheNextAisle: fallen.filter( ( k ) => k.x < c.center.x - c.half.x ).length, onMySide: fallen.filter( ( k ) => k.x > c.center.x + c.half.x ).length, err: window.errorCount };

		} );
		await shot( '73-rack-shot-through.jpg' );
		return { ...a, ...b };

	} },

	// The guard runs after the shooter, tires and drags. No picture: speeds and times from the real game.
	staffRun: { url: '?supermarket', async run( page ) {

		return page.evaluate( () => {

			const g = window.game, m = g.staff.members[ 0 ], s = m.player.mover.state;
			H.watch( 'staffNoticed', 'playerJailed' ); H.noCrowd();
			g.start(); g.advance( 3.2 );
			m.runner.params.runChance = 1; // this time he runs: the chance is tested apart
			m.player.mover.teleport( { x: - 12, y: 0, z: 10 }, - Math.PI / 2 ); m.brain.state.yaw = - Math.PI / 2;
			let shots = 0;
			g.bus.on( 'shotFired', () => shots ++ );
			// The player keeps 11 m ahead of him along the front aisle, and fired twice.
			const paces = [];
			H.place( g.you, - 1, 10, Math.PI / 2 );
			H.script( () => ( { x: - 30, y: 1.4, z: 30 } ), () => shots < 2 );
			let last = s.pos.x;
			for ( let t = 0; t < 16; t += 0.5 ) { g.you.mover.teleport( { x: Math.min( 13.5, s.pos.x + 11 ), y: 0, z: 10 }, Math.PI / 2 ); g.advance( 0.5 ); paces.push( `${ t + 0.5 }s ${ m.pace } ${ ( ( s.pos.x - last ) / 0.5 ).toFixed( 1 ) } m/s breath ${ m.runner.breath.toFixed( 2 ) }` ); last = s.pos.x; }
			return { paces, winded: H.log.filter( ( e ) => e.type === 'winded' ).map( ( e ) => e.t ), err: window.errorCount };

		} );

	} },

	// The training course's new stands, in the real game: the gun over the trench hits a standing body, cutouts rise by
	// surprise, and a real ball lobbed over the wall fells the board behind it.
	training: { url: '?training', async run( page, shot ) {

		const goTo = ( id ) => page.evaluate( async ( id ) => {

			const g = window.game, { COURSE } = await import( '/src/levels/training/site.js' ), st = COURSE.stands, k = st.findIndex( ( s ) => s.id === id );
			if ( ! window.S ) { window.S = {}; H.watch( 'standChanged', 'standFailed', 'standCleared', 'standHint', 'shooterFired', 'cutoutRose', 'cutoutLowered', 'targetDown', 'courseFinished' ); g.start(); g.advance( 3.2 ); }
			// Stand by stand: the gate is opened by the skip, and the body is put past it.
			for ( let guard = 0; g.course.index < k && guard < 40; guard ++ ) { const n = st[ g.course.index + 1 ]; g.course.skip(); H.place( g.you, n.x0 + 0.8, 0, - Math.PI / 2 ); g.advance( 0.2 ); }
			H.log.length = 0;
			return { index: g.course.index, x0: st[ k ].x0, title: st[ k ].title, line: st[ k ].line ?? null };

		}, id );
		const out = {};
		// The trench: a body that walks it standing is shot; the picture shows the gun at the far wall.
		const t = await goTo( 'trench' );
		out.trench = await page.evaluate( ( t ) => {

			const g = window.game, y = g.you.mover.state.pos;
			g.script( () => { g.you.aim.yaw = - Math.PI / 2; g.you.aim.pitch = 0; return { move: H.still( { yaw: - Math.PI / 2, moveZ: 0.5 } ), edges: { fire: false, aim: false }, done: false }; } );
			const fired = H.until( () => H.log.some( ( e ) => e.n === 'shooterFired' ), 8 );
			const shot = H.log.find( ( e ) => e.n === 'shooterFired' );
			g.advance( 0.05 );
			H.cam( [ t.x0 + 6, 1.7, 2.6 ], [ t.x0 + 14.7, 1.5, - 2.2 ] );
			g.advance( 1 / 60 );
			return { firstShotAfter: fired, hit: shot?.hit, failed: H.log.filter( ( e ) => e.n === 'standFailed' ).map( ( e ) => e.text ), bodyAt: + ( y.x - t.x0 ).toFixed( 1 ) };

		}, t );
		await shot( '74-training-trench-gun.jpg' );
		const p = await goTo( 'pop' );
		out.pop = await page.evaluate( ( p ) => {

			const g = window.game;
			g.script( () => { g.you.aim.yaw = - Math.PI / 2; g.you.aim.pitch = 0; return { move: H.still( { yaw: - Math.PI / 2 } ), edges: { fire: false, aim: false }, done: false }; } );
			H.place( g.you, p.x0 + ( p.line ?? 5 ) - 1, 0, - Math.PI / 2 );
			g.spectate( null ); // through the player's own eyes
			// Until an armed one is up with an unarmed one beside it. They stay up 3.5 s.
			H.until( () => H.log.filter( ( e ) => e.n === 'cutoutRose' && ! e.armed ).length >= 1 && H.log.filter( ( e ) => e.n === 'cutoutRose' ).length >= 2, 14 );
			g.advance( 1.0 );
			const rose = H.log.filter( ( e ) => e.n === 'cutoutRose' ).map( ( e ) => `${ e.t } ${ e.armed ? 'armed' : 'unarmed' }` );
			return { rose, events: H.log.filter( ( e ) => e.n === 'standFailed' ).map( ( e ) => e.text ) };

		}, p );
		await shot( '75-training-cutouts-rise.jpg' );
		const l = await goTo( 'lob' );
		out.lob = await page.evaluate( ( l ) => {

			const g = window.game;
			H.place( g.you, l.x0 + ( l.line ?? 4 ) - 0.5, 0, - Math.PI / 2 );
			// Real balls, a little higher each time, at the board 70 m on: which pitch drops one on it.
			const board = { x: l.x0 + 74, z: - 1.5 }, e = g.you.eye, tries = [];
			let shots = 0, pitch = 0.1;
			g.bus.on( 'shotFired', ( s ) => { if ( s.shooterId === 'you' ) { shots ++; tries.push( + pitch.toFixed( 3 ) ); pitch += 0.01; } } );
			g.script( () => { const yaw = Math.atan2( - ( board.x - e.x ), - ( board.z - e.z ) ); g.you.aim.yaw = yaw; g.you.aim.pitch = pitch; return { move: H.still( { yaw, pitch } ), edges: { fire: shots < 40 && ! H.log.some( ( k ) => k.n === 'targetDown' ), aim: true }, done: false }; } );
			const took = H.until( () => H.log.some( ( k ) => k.n === 'targetDown' ) || shots >= 40, 40 );
			g.advance( 3 );
			H.cam( [ l.x0 + 2, 2.4, 3.2 ], [ l.x0 + 44, 2.5, 0 ] );
			g.advance( 1 / 60 );
			return { shots, took, down: H.log.some( ( k ) => k.n === 'targetDown' ), cleared: H.log.some( ( k ) => k.n === 'standCleared' && ! k.skipped ), pitchesTried: [ tries[ 0 ], tries.at( - 1 ) ], hints: [ ...new Set( H.log.filter( ( k ) => k.n === 'standHint' ).map( ( k ) => k.text ) ) ] };

		}, l );
		await shot( '76-training-lob-wall.jpg' );
		out.err = await page.evaluate( () => window.errorCount );
		return out;

	} },

	// Outdoors: the cars, the truck and the containers as models, the facade and the fence dressed, and a ball's splat on a car.
	yard: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game;
			H.noCrowd();
			g.start(); g.advance( 3.2 );
			const car = g.colliders.find( ( c ) => c.block === 'car' && Math.abs( c.center.x + 0.1 ) < 4 && c.center.z < 30 ) ?? g.colliders.find( ( c ) => c.block === 'car' );
			window.S = { car };
			// Three balls on a car's side, from 4 m.
			let hits = 0, shots = 0;
			g.bus.on( 'paintballImpact', ( e ) => { if ( e.shooterId === 'you' && e.colliderId === car.id ) hits ++; } );
			g.bus.on( 'shotFired', ( e ) => { if ( e.shooterId === 'you' ) shots ++; } );
			// From between the two rows, on its nose and bonnet.
			const s = car.center.z < 30 ? 1 : - 1;
			H.place( g.you, car.center.x + 0.4, car.center.z + s * 5, s > 0 ? 0 : Math.PI );
			H.script( () => ( { x: car.center.x - 0.5 + 0.5 * ( shots % 3 ), y: 0.85 + 0.1 * ( shots % 3 ), z: car.center.z + s * 2.0 } ), () => shots < 3 );
			H.until( () => shots >= 3, 4 ); g.advance( 1.2 );
			const P = g.props.paintables[ car.id ];
			H.cam( [ car.center.x - 3.6, 1.6, car.center.z + s * 5.2 ], [ car.center.x, 0.9, car.center.z ] );
			g.advance( 1 / 60 );
			return { car: car.id, shots, onTheCar: hits, stamps: P?.layer.stamps, layer: P ? P.layer.width + 'x' + P.layer.height : null, models: g.scene.getObjectByName( 'blockModels' )?.children.length, paintMB: Math.round( g.painter.stats().bytes / 1048576 ), layers: g.painter.stats().layers };

		} );
		await shot( '77-car-park-models.jpg' );
		const view = ( pos, at ) => page.evaluate( ( [ pos, at ] ) => { H.cam( pos, at ); window.game.advance( 1 / 60 ); }, [ pos, at ] );
		await view( [ 17, 2.2, - 25.5 ], [ 7, 1.8, - 32.5 ] ); await shot( '78-yard-truck.jpg' );
		await view( [ - 2.5, 2.0, - 26 ], [ - 8, 1.3, - 30 ] ); await shot( '79-yard-containers-back-wall.jpg' );
		await view( [ 9, 2.2, 33 ], [ - 1, 2.6, 22 ] ); await shot( '80-facade-front.jpg' );
		// A car from the front, low: its bonnet and nose, where faces wound the wrong way once left a hole.
		const c = await page.evaluate( () => window.S.car.center );
		await view( [ c.x + 1.3, 1.25, c.z + ( c.z < 30 ? 4.3 : - 4.3 ) ], [ c.x, 0.9, c.z ] ); await shot( '85-car-from-the-front.jpg' );
		return { ...a, err: await page.evaluate( () => window.errorCount ) };

	} },

	// A shelf pushed over: the player runs into it, the row goes like dominoes, the staff stand it up and restock it.
	domino: { url: '?supermarket', async run( page, shot ) {

		const a = await page.evaluate( () => {

			const g = window.game, T = g.topple.topples;
			H.watch( 'shelfToppled', 'shelfLanded', 'shelfRaised', 'shelfRestocked', 'staffNoticed', 'playerJailed' );
			g.start(); g.advance( 3.2 );
			const r = T.get( 'shelfS3' ), slant = - Math.PI / 2 - 1.05;
			window.S = { r };
			// He sprints down the aisle at a slant and meets the run's west face.
			H.place( g.you, r.x - 2.4, r.z - 3.4, slant );
			g.script( () => { g.you.aim.yaw = slant; g.you.aim.pitch = 0; return { move: H.still( { yaw: slant, moveZ: 1, sprint: true } ), edges: { fire: false, aim: false }, done: false }; } );
			const t = H.until( () => H.log.some( ( e ) => e.n === 'shelfToppled' ), 4 );
			g.script( () => ( { move: H.still(), edges: { fire: false, aim: false }, done: false } ) );
			g.advance( 0.75 );
			H.cam( [ r.x + 4.2, 3.3, 10.6 ], [ r.x + 3.4, 0.8, 4 ] ); // from the tills' side, over the row
			g.advance( 1 / 60 );
			return { ranFor: t, first: H.log.find( ( e ) => e.n === 'shelfToppled' ), angles: T.runs.filter( ( k ) => k.state !== 'up' ).map( ( k ) => `${ k.id } ${ k.state } ${ k.angle.toFixed( 2 ) }` ) };

		} );
		await shot( '81-shelves-falling.jpg' );
		const b = await page.evaluate( () => {

			const g = window.game, T = g.topple.topples;
			g.advance( 5 );
			return { toppled: H.log.filter( ( e ) => e.n === 'shelfToppled' ).map( ( e ) => e.runId ), landed: H.log.filter( ( e ) => e.n === 'shelfLanded' ).length, under: H.log.filter( ( e ) => e.n === 'shelfLanded' ).flatMap( ( e ) => e.under ), you: [ + g.you.mover.state.pos.x.toFixed( 1 ), + g.you.mover.state.pos.y.toFixed( 1 ) ], packsOff: g.products.packs.filter( ( k ) => k.state !== 'shelf' ).length, shoppersInTheAisles: g.crowd.agents.filter( ( k ) => k.state !== 'out' && T.blocked( k.x, k.z ) ).length };

		} );
		await shot( '82-shelves-down.jpg' );
		const c = await page.evaluate( () => {

			const g = window.game, T = g.topple.topples, J = g.topple.jobs, { r } = window.S;
			// The player leaves by the front door: the staff calm down and come to work.
			g.you.mover.teleport( { x: 0, y: 0, z: 34 }, 0 );
			const busyAfter = H.until( () => g.staff.members.some( ( m ) => m.busy ), 90, 1 / 30 );
			const m = g.staff.members.find( ( k ) => k.busy ), at = m?.player.mover.state.pos;
			g.advance( 1.2, 1 / 30 );
			if ( at ) { H.cam( [ at.x + 2.6, 2.3, at.z - Math.cos( m.busy?.yaw ?? 0 ) * - 2.2 ], [ at.x, 1.0, at.z ] ); g.advance( 1 / 60 ); }
			window.S.m = m;
			return { busyAfter, worker: m?.id ?? null, at: at ? [ + at.x.toFixed( 1 ), + at.z.toFixed( 1 ) ] : null, jobs: [ ...J.jobs.keys() ], modes: g.staff.members.map( ( k ) => `${ k.id }:${ k.brain.state.mode }${ k.job ? ' job ' + k.job.run : '' }` ) };

		} );
		await shot( '83-staff-raises-a-shelf.jpg' );
		const d = await page.evaluate( () => {

			const g = window.game, T = g.topple.topples;
			const firstUp = H.until( () => H.log.some( ( e ) => e.n === 'shelfRaised' ), 60, 1 / 30 );
			const off0 = g.products.packs.filter( ( k ) => k.state !== 'shelf' ).length;
			g.advance( 20, 1 / 30 );
			const off1 = g.products.packs.filter( ( k ) => k.state !== 'shelf' ).length, up = T.runs.find( ( k ) => k.id === H.log.find( ( e ) => e.n === 'shelfRaised' )?.runId );
			if ( up ) { H.cam( [ up.x + 3.2, 2.2, up.z > 0 ? - 2.8 : - 14.5 ], [ up.x, 1.1, up.z ] ); g.advance( 1 / 60 ); }
			return { firstRaisedAfter: firstUp, raised: H.log.filter( ( e ) => e.n === 'shelfRaised' ).map( ( e ) => e.runId ), packsBackIn20s: off0 - off1, stillOff: off1, err: window.errorCount };

		} );
		await shot( '84-staff-restocks.jpg' );
		return { ...a, ...b, staff: c, ...d };

	} },

};

const S = SCENES[ scene ];
if ( ! S ) { console.error( 'Scenes: ' + Object.keys( SCENES ).join( ', ' ) ); process.exit( 1 ); }
const browser = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required' ] } );
const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
page.on( 'pageerror', ( e ) => console.error( 'PAGE ERROR', e.message ) );
// Render pipelines the GPU is asked for after the load: each is a freeze in play (tools/perf/turnPipelines.mjs).
await page.addInitScript( () => { window.__built = []; for ( const k of [ 'createRenderPipeline', 'createRenderPipelineAsync' ] ) { const o = GPUDevice.prototype[ k ]; GPUDevice.prototype[ k ] = function ( d ) { if ( window.game?.ready ) window.__built.push( ( d.label || '?' ).replace( 'renderPipeline_', '' ) ); return o.call( this, d ); }; } } );
await page.goto( `http://localhost:${ port }/${ S.url }` );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 300000 } );
await page.evaluate( '( ' + HELPERS.toString() + ' )(); H.steady();' );
const shot = async ( name ) => { await page.evaluate( () => new Promise( ( r ) => requestAnimationFrame( () => requestAnimationFrame( r ) ) ) ); await page.screenshot( { path: `${ out }/${ name }`, type: 'jpeg', quality: 88 } ); return name; };
const result = await S.run( page, shot );
console.log( JSON.stringify( { scene, ...result, pipelinesBuiltInPlay: await page.evaluate( () => window.__built ) }, null, 1 ) );
await browser.close();
