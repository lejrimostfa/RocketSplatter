// The territory map of the elements mode, top left of the screen: the
// temple from above, north up. Each stretch of floor takes the colour of the
// team that holds the point nearest by foot (territoryCells.js), so the map
// shows at a glance who holds what. On it: the points with their letter, the
// ring that fills while one is taken, the two bases, you as an arrow and your
// team as dots. Rivals are not shown. Above it: both scores and the clock
// (the two .head rows), which the camera's data hides while it shows them itself (camOsd.js).
// Under it: the last point taken.
// It replaces the points board of hud.js, which it hides.
// Bus: listens to territoryScore, matchClock, pointCaptured, pointChanged,
// roundReset. Emits nothing.
// createTerritoryMap( { bus, points, bases, localTeam } ) -> { update( list, bodies ), dispose() }
//   bases: [ { team, x, z } ]. list: sim/capture.js list(). bodies: [ { x, z, yaw, team, local, alive } ].

import { territoryCells } from './territoryCells.js';
import { TEAM_COLOR } from './templePoints.js';

const SCALE = 2.6, PAD = 6; // px per metre, px round the plan
const css = ( hex, a = 1 ) => `rgba(${ hex >> 16 & 255 },${ hex >> 8 & 255 },${ hex & 255 },${ a })`;
const clock = ( t ) => `${ Math.floor( t / 60 ) }:${ String( Math.floor( t % 60 ) ).padStart( 2, '0' ) }`;

export function createTerritoryMap( { bus, points, bases, localTeam = 'home' } ) {

	const sites = [ ...points.map( ( p ) => ( { x: p.x, z: p.z } ) ), ...bases ];
	const { cells, bounds, step } = territoryCells( sites );
	const W = Math.ceil( ( bounds.maxX - bounds.minX ) * SCALE ) + 2 * PAD, H = Math.ceil( ( bounds.maxZ - bounds.minZ ) * SCALE ) + 2 * PAD;
	const px = ( x ) => PAD + ( x - bounds.minX ) * SCALE, pz = ( z ) => PAD + ( z - bounds.minZ ) * SCALE; // north (-Z) up
	const rival = localTeam === 'home' ? 'away' : 'home';

	const root = document.createElement( 'div' );
	root.id = 'territoryMap';
	root.style.cssText = 'position:fixed;left:2.5%;top:6%;pointer-events:none;padding:8px 10px;border-radius:6px;background:rgba(0,0,0,.45);color:#f2ede2;font:13px/1.3 system-ui,sans-serif;text-shadow:0 1px 3px #000';
	root.innerHTML = `
		<div class="head" style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-weight:700">
			<span class="mine" style="font-size:20px;color:${ css( TEAM_COLOR[ localTeam ] ) }">0</span>
			<span class="clock" style="font-size:15px"></span>
			<span class="theirs" style="font-size:20px;color:${ css( TEAM_COLOR[ rival ] ) }">0</span>
		</div>
		<div class="head" style="display:flex;justify-content:space-between;font-size:10px;opacity:.8;letter-spacing:.05em"><span>YOUR TEAM</span><span>RIVALS</span></div>
		<canvas width="${ W * 2 }" height="${ H * 2 }" style="display:block;width:${ W }px;height:${ H }px;margin-top:4px"></canvas>
		<div class="news" style="height:16px;font-size:12px;text-align:center"></div>`;
	document.body.appendChild( root );
	const q = ( c ) => root.querySelector( c ), g = q( 'canvas' ).getContext( '2d' );
	g.scale( 2, 2 );
	// The floor, painted again only when a point changes hands.
	const floor = document.createElement( 'canvas' );
	floor.width = W * 2; floor.height = H * 2;
	const f = floor.getContext( '2d' );
	f.scale( 2, 2 );
	let owners = '';
	function paintFloor( list ) {

		const key = list.map( ( p ) => p.owner ?? '-' ).join();
		if ( key === owners ) return;
		owners = key;
		f.clearRect( 0, 0, W, H );
		const s = step * SCALE + 0.6; // a hair over, so no seam shows
		for ( const c of cells ) {

			const team = c.site < list.length ? list[ c.site ].owner : bases[ c.site - list.length ].team;
			f.fillStyle = team ? css( TEAM_COLOR[ team ], 0.62 ) : 'rgba(216,210,192,.4)';
			f.fillRect( px( c.x - step / 2 ), pz( c.z - step / 2 ), s, s );

		}

	}

	let newsUntil = 0, shown = 0;
	const hideBoard = () => { const b = document.querySelector( '#hud .board' ); if ( b ) b.style.visibility = 'hidden'; };
	const offs = [
		bus.on( 'territoryScore', ( e ) => { q( '.mine' ).textContent = e.scores[ localTeam ] ?? 0; q( '.theirs' ).textContent = e.scores[ rival ] ?? 0; hideBoard(); } ),
		bus.on( 'matchClock', ( e ) => { q( '.clock' ).textContent = clock( e.left ); hideBoard(); } ),
		bus.on( 'pointCaptured', ( e ) => {

			const p = points.find( ( o ) => o.id === e.pointId ), news = q( '.news' );
			news.textContent = `${ e.team === localTeam ? 'Your team took' : 'The rivals took' } ${ p?.id } ${ p?.name ?? '' }`;
			news.style.color = css( TEAM_COLOR[ e.team ] );
			newsUntil = performance.now() + 4000;

		} ),
		bus.on( 'roundReset', () => { q( '.news' ).textContent = ''; q( '.mine' ).textContent = q( '.theirs' ).textContent = '0'; } ),
	];

	return {
		root,
		/** Ten times a second is enough: main calls it every frame, it skips most. */
		update( list, bodies ) {

			const now = performance.now();
			if ( now - shown < 90 ) return;
			shown = now;
			if ( newsUntil && now > newsUntil ) { q( '.news' ).textContent = ''; newsUntil = 0; }
			paintFloor( list );
			g.clearRect( 0, 0, W, H );
			g.drawImage( floor, 0, 0, W, H );
			for ( const b of bases ) { g.fillStyle = css( TEAM_COLOR[ b.team ] ); g.strokeStyle = '#000'; g.lineWidth = 1; g.fillRect( px( b.x ) - 4, pz( b.z ) - 4, 8, 8 ); g.strokeRect( px( b.x ) - 4, pz( b.z ) - 4, 8, 8 ); }
			g.font = '700 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
			for ( const p of list ) {

				const x = px( p.pos.x ), y = pz( p.pos.z );
				g.beginPath(); g.arc( x, y, 7.5, 0, 2 * Math.PI );
				g.fillStyle = p.owner ? css( TEAM_COLOR[ p.owner ] ) : 'rgba(30,28,24,.9)'; g.fill();
				g.lineWidth = 1.5; g.strokeStyle = p.contested && Math.floor( now / 250 ) % 2 ? '#fff' : 'rgba(0,0,0,.8)'; g.stroke();
				if ( p.taker && p.progress > 0 ) { g.beginPath(); g.arc( x, y, 10, - Math.PI / 2, - Math.PI / 2 + 2 * Math.PI * p.progress ); g.lineWidth = 3; g.strokeStyle = css( TEAM_COLOR[ p.taker ] ); g.stroke(); }
				g.fillStyle = '#fff'; g.fillText( p.id, x, y + 0.5 );

			}

			for ( const b of bodies ) {

				if ( ! b.alive || b.team !== localTeam ) continue;
				const x = px( b.x ), y = pz( b.z );
				if ( ! b.local ) { g.beginPath(); g.arc( x, y, 3, 0, 2 * Math.PI ); g.fillStyle = '#eafff0'; g.fill(); g.lineWidth = 1; g.strokeStyle = '#000'; g.stroke(); continue; }
				// You: an arrow along the view. Yaw 0 looks along -Z, up on the map.
				g.save(); g.translate( x, y ); g.rotate( - b.yaw );
				g.beginPath(); g.moveTo( 0, - 7 ); g.lineTo( 4.5, 5 ); g.lineTo( 0, 2.5 ); g.lineTo( - 4.5, 5 ); g.closePath();
				g.fillStyle = '#ffe36a'; g.fill(); g.lineWidth = 1; g.strokeStyle = '#000'; g.stroke();
				g.restore();

			}

		},
		dispose() { for ( const off of offs ) if ( typeof off === 'function' ) off(); root.remove(); },
	};

}
