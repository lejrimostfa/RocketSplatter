// The pictures on the training course's cardboard cutouts: a figure drawn
// on a canvas, on both faces of the board. Three figures, told apart by
// shape and not by colour alone:
//   foe    dark, a mask over the eyes, a marker held out in both hands
//   adult  pale, both hands open and raised, a bag at the feet
//   child  small, a balloon on a string
// The board itself is a block (levels/blocks.js): the pictures are children
// of its mesh, so they go down with it. Event bus: none.

import * as THREE from 'three/webgpu';

const CARD = '#b89b6a';
const TALL = { foe: 172, adult: 176, child: 156 }; // how high each drawing stands, in its own units

// Head, body and legs of a figure, in a box 100 wide and `h` high, feet at the bottom.
function figure( g, h, color, s = 1 ) {

	g.fillStyle = color;
	g.beginPath(); g.arc( 50, h - 150 * s, 13 * s, 0, Math.PI * 2 ); g.fill(); // head
	g.fillRect( 50 - 17 * s, h - 134 * s, 34 * s, 62 * s ); // body
	g.fillRect( 50 - 17 * s, h - 74 * s, 14 * s, 70 * s ); g.fillRect( 50 + 3 * s, h - 74 * s, 14 * s, 70 * s ); // legs

}

const arm = ( g, x0, y0, x1, y1, w ) => { g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo( x0, y0 ); g.lineTo( x1, y1 ); g.stroke(); };

const DRAW = {
	foe( g, h ) {

		figure( g, h, '#1c1c1f' );
		g.strokeStyle = '#1c1c1f';
		arm( g, 35, h - 126, 50, h - 100, 9 ); arm( g, 65, h - 126, 52, h - 100, 9 );
		// The marker, held out: its barrel, its hopper on top.
		g.fillStyle = '#c0392b'; g.fillRect( 22, h - 108, 46, 9 ); g.fillRect( 50, h - 122, 12, 14 );
		// The mask: a red band across the eyes.
		g.fillRect( 37, h - 156, 26, 8 );

	},
	adult( g, h ) {

		figure( g, h, '#e9e4d8' );
		g.strokeStyle = '#e9e4d8';
		arm( g, 34, h - 128, 18, h - 160, 9 ); arm( g, 66, h - 128, 82, h - 160, 9 ); // hands up, open
		g.fillStyle = '#e9e4d8'; g.beginPath(); g.arc( 18, h - 164, 6, 0, Math.PI * 2 ); g.arc( 82, h - 164, 6, 0, Math.PI * 2 ); g.fill();
		g.fillStyle = '#3d7fb8'; g.fillRect( 74, h - 30, 20, 26 ); // a bag at the feet

	},
	child( g, h ) {

		figure( g, h, '#f1d04b', 0.62 );
		g.strokeStyle = '#f1d04b'; arm( g, 61, h - 76, 76, h - 96, 6 );
		g.strokeStyle = '#3a3a3a'; arm( g, 76, h - 96, 80, h - 122, 1.5 ); // the string
		g.fillStyle = '#e2574c'; g.beginPath(); g.ellipse( 80, h - 136, 12, 15, 0, 0, Math.PI * 2 ); g.fill(); // the balloon

	},
};

/** The picture of `who` for a board `w` by `h` metres, as a texture. */
export function cutoutTexture( who, w, h ) {

	const c = document.createElement( 'canvas' ), k = 4;
	c.width = 100 * k; c.height = Math.round( 100 * k * h / w );
	const g = c.getContext( '2d' ), H = c.height / k;
	g.scale( k, k );
	g.fillStyle = CARD; g.fillRect( 0, 0, 100, H );
	g.strokeStyle = '#8a7148'; g.lineWidth = 2; g.strokeRect( 2, 2, 96, H - 4 );
	// The figure fills the board: scaled about the middle of its feet.
	const f = Math.min( ( H - 12 ) / TALL[ who ], 1.4 );
	g.translate( 50, H - 4 ); g.scale( f, f ); g.translate( - 50, - H );
	DRAW[ who ]( g, H );
	const t = new THREE.CanvasTexture( c );
	t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

/**
 * Puts the pictures on the boards. cutouts: [ { id, who } ]; meshOf( id ): the board's mesh;
 * colliders: for each board's size. The lane runs along X: the faces looked at are the two across it.
 */
export function dressCutouts( { cutouts, colliders, meshOf } ) {

	const byId = new Map( colliders.map( ( c ) => [ c.id, c ] ) ), made = new Map();
	for ( const { id, who } of cutouts ) {

		const [ t, h, w ] = byId.get( id ).size, key = `${ who }`;
		if ( ! made.has( key ) ) made.set( key, new THREE.MeshStandardNodeMaterial( { map: cutoutTexture( who, w, h ), roughness: 0.9, metalness: 0 } ) );
		for ( const s of [ - 1, 1 ] ) {

			const p = new THREE.Mesh( new THREE.PlaneGeometry( w, h ), made.get( key ) );
			p.position.x = s * ( t / 2 + 0.004 ); p.rotation.y = s * Math.PI / 2;
			p.name = `${ id }_picture`;
			meshOf( id ).add( p );

		}

	}

}
