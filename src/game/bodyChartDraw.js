// Draws the body of game/bodyChart.js on a 2D canvas: the circle and the square, the outer
// line of the figure, and the painted cells inside it. Used by the elements HUD
// (elementHud.js) and by the camera's data (camOsd.js). Event bus: none.

import { chartCells, chartOutline, FRAME } from './bodyChart.js';

const hex = ( n ) => '#' + ( n & 0xffffff ).toString( 16 ).padStart( 6, '0' );

// g: a 2D context already scaled so that the drawing is W by H. parts: as in bodyChanged, or null.
export function drawBodyChart( g, W, H, parts, { line = 'rgba(244,232,200,.95)', frame = 'rgba(230,230,230,.3)' } = {} ) {

	const trace = ( points ) => { g.moveTo( points[ 0 ][ 0 ] * W, points[ 0 ][ 1 ] * H ); for ( let i = 1; i < points.length; i ++ ) g.lineTo( points[ i ][ 0 ] * W, points[ i ][ 1 ] * H ); g.closePath(); };
	g.clearRect( 0, 0, W, H );
	// The circle and the square, faint.
	const { circle, square } = FRAME;
	g.strokeStyle = frame; g.lineWidth = 1;
	g.strokeRect( square.x * W, square.y * H, square.w * W, square.h * H );
	g.beginPath(); g.arc( circle.x * W, circle.y * H, circle.r * W, 0, 2 * Math.PI ); g.stroke();
	// The body is the union of its parts. Stroked thick then emptied: only the outer line is left.
	const body = () => { g.beginPath(); for ( const o of chartOutline() ) trace( o.points ); };
	g.strokeStyle = line; g.lineWidth = 3; g.lineJoin = 'round';
	body(); g.stroke();
	g.globalCompositeOperation = 'destination-out'; g.fill(); g.globalCompositeOperation = 'source-over';
	// The paint, kept inside the line.
	if ( parts ) {

		g.save(); body(); g.clip();
		for ( const c of chartCells( parts ) ) { g.fillStyle = g.strokeStyle = hex( c.color ); g.lineWidth = 0.6; g.beginPath(); trace( c.points ); g.fill(); g.stroke(); }
		g.restore();

	}

}
