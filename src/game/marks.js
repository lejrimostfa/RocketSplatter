// Turns what happened into what stays. Listens to the bus and stamps the
// paint layers: nothing else in the game writes persistent state.
//
//   paintballImpact  break  -> a splat on the cover, the ground or a player.
//                             A soapy ball (kind 'soap') washes a patch instead.
//                    bounce -> nothing stays, soft cover is poked
//   footstep         a sole print pressed into soft ground; mud picked up in
//                    the lane is carried and left, weaker each step, on
//                    cleaner ground
//   slideMoved       a furrow in the ground, grass laid down, and mud on the
//                    parts of the uniform that touched it
//   playerContact    a muddy body leaning on cover leaves a weaker mark
//   roundReset       everything is wiped
//
// Budget: a footstep is one stamp, a slide segment one or two, an impact
// one plus its drips. The Painter draws gameplay marks before drips.

import * as THREE from 'three/webgpu';
import { SURFACES } from '../core/surfaces.js';
import { splatSpec, dotSpec, washSpec } from '../paint/stamp.js';
import { PRESS_DEPTH } from './ground.js';

const UP = new THREE.Vector3( 0, 1, 0 );
// How big a splat is drawn. 1 is the size of a real break: a core of 14 to
// 20 cm with its lobes. Above 1 it is larger than life, for readability at
// range. `size` scales every splat. The rest is the share of each surface:
// the ground takes the widest mark, a body the tightest.
export const WASH = 0.38; // m, radius of the patch a soapy ball cleans
export const SPLASH = { size: 1.8, body: 1.25, ground: 1.7, cover: 1.3 };
const SLIDE_ANCHORS = { tactical: [ 'hipL', 'thighBackL', 'seat', 'shinL', 'thighBackR', 'elbowL' ], knee: [ 'kneeL', 'kneeR', 'shinL', 'shinR' ] };

export function createMarks( { bus, painter, paintables, groundLayer } ) {

	const settings = { size: SPLASH.size };
	const players = new Map(); // id -> { mannequin, layer, mover, carry }
	const v = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
	let seed = 1;
	const stats = { splats: 0, prints: 0, furrows: 0, transfers: 0, washes: 0 };

	function addPlayer( id, { mannequin, layer, mover } ) {

		players.set( id, { mannequin, layer, mover, carry: { sole: 0, body: 0, lastContact: - 10, slideStep: 0 } } );

	}

	const flat = ( p ) => new THREE.Vector3( p.x, 0, p.z );

	// An impact into the layers. age (s): how long ago it broke, 0 for now.
	// Old paint (fieldHistory.js) is stamped dry and runs no drips. e.scale
	// (optional) scales the splat drawn.
	function stampImpact( e, age = 0 ) {

		d.set( e.velocity.x, e.velocity.y, e.velocity.z ).normalize();
		v.set( e.point.x, e.point.y, e.point.z );
		const target = e.colliderId ? paintables[ e.colliderId ] : null;
		if ( e.outcome !== 'break' ) {

			if ( target?.deformer ) target.deformer.poke( target.mesh.worldToLocal( v.clone() ), target.toLocalDir( d ), Math.min( 1, e.speed / 90 ) );
			return;

		}

		// A soapy ball deposits nothing: it washes a patch (SPLAT!).
		if ( e.kind === 'soap' ) {

			stats.washes ++;
			if ( e.playerId ) {

				const P = players.get( e.playerId ), rest = P?.mannequin.restFromWorld( e.bodyPart, v, d );
				if ( rest ) painter.enqueue( P.layer, washSpec( { point: rest.point, normal: rest.normal, radius: WASH * 0.6, seed: e.seed } ) );

			} else if ( e.colliderId === 'ground' ) painter.enqueue( groundLayer, washSpec( { point: flat( e.point ), normal: UP, radius: WASH, seed: e.seed } ) );
			else if ( target ) {

				const hit = target.castWorld( a.copy( v ).addScaledVector( d, - 0.6 ), b.copy( v ).addScaledVector( d, 0.6 ) );
				const rest = hit ? hit.rest : { point: target.mesh.worldToLocal( v.clone() ), normal: target.toLocalDir( new THREE.Vector3( e.normal.x, e.normal.y, e.normal.z ) ) };
				painter.enqueue( target.layer, washSpec( { point: rest.point, normal: rest.normal, radius: WASH, seed: e.seed } ) );

			}

			return;

		}

		const color = new THREE.Color( e.color );
		if ( ! age ) stats.splats ++;
		if ( e.playerId ) {

			const P = players.get( e.playerId );
			const rest = P?.mannequin.restFromWorld( e.bodyPart, v, d );
			if ( rest ) painter.enqueue( P.layer, splatSpec( { point: rest.point, normal: rest.normal, dir: rest.dir, speed: e.speed, seed: e.seed, color, profile: SURFACES.fabric, scale: SPLASH.body * settings.size } ) );
			return;

		}

		if ( e.colliderId === 'ground' ) {

			painter.enqueue( groundLayer, Object.assign( splatSpec( { point: flat( e.point ), normal: UP, dir: d, speed: e.speed, seed: e.seed, color, profile: SURFACES[ e.surface ] ?? SURFACES.soil, scale: SPLASH.ground * settings.size * ( e.scale ?? 1 ) } ), { age } ) );
			return;

		}

		if ( ! target ) return;
		// The simulation hit a primitive. The exact point on the drawn,
		// possibly bent mesh comes from a short cast along the path.
		const hit = target.castWorld( a.copy( v ).addScaledVector( d, - 0.6 ), b.copy( v ).addScaledVector( d, 0.6 ) );
		const rest = hit ? hit.rest : { point: target.mesh.worldToLocal( v.clone() ), normal: target.toLocalDir( new THREE.Vector3( e.normal.x, e.normal.y, e.normal.z ) ) };
		target.splat( { rest, dirWorld: d, speed: e.speed, color, seed: e.seed, scale: SPLASH.cover * settings.size * ( e.scale ?? 1 ), age } );

	}

	const offs = [
		bus.on( 'paintballImpact', ( e ) => stampImpact( e ) ),

		bus.on( 'footstep', ( e ) => {

			const P = players.get( e.playerId ), S = SURFACES[ e.surface ] ?? SURFACES.soil;
			if ( ! P || e.kind === 'crawl' || e.inverted ) return; // inverted: the feet are on the ceiling (movement.js invert)
			const c = P.carry;
			const heavy = e.kind === 'sprint' || e.kind === 'land' ? 1.3 : 1;
			const press = S.soft > 0 ? Math.min( 1, S.soft / PRESS_DEPTH * heavy ) : 0;
			// Carried mud shows on ground that is not mud itself.
			const mud = S.mudSource < 0.5 ? c.sole * S.mudHold : 0;
			if ( press > 0.02 || mud > 0.06 ) {

				const along = new THREE.Vector3( - Math.sin( e.yaw ), 0, - Math.cos( e.yaw ) );
				painter.enqueue( groundLayer, dotSpec( { point: flat( e.point ), normal: UP, radius: 0.05, stretch: 2.6, along, press, mud: mud > 0.06 ? mud : 0, wobble: 0.25, seed: seed ++ } ) );
				stats.prints ++;

			}

			c.sole = Math.max( c.sole * 0.86, S.mudSource );

		} ),

		bus.on( 'slideMoved', ( e ) => {

			if ( e.inverted ) return;
			const P = players.get( e.playerId ), S = SURFACES[ e.surface ] ?? SURFACES.soil;
			if ( ! P ) return;
			a.set( e.from.x, 0, e.from.z ); b.set( e.to.x, 0, e.to.z );
			const along = b.clone().sub( a ), len = along.length();
			if ( len < 1e-4 ) return;
			along.divideScalar( len );
			const mid = a.clone().add( b ).multiplyScalar( 0.5 );
			const press = Math.min( 1, Math.max( S.soft * 1.7 / PRESS_DEPTH, S.soft > 0 ? 0.26 : 0 ) );
			if ( press > 0 ) {

				const side = new THREE.Vector3( - along.z, 0, along.x );
				// A hip slide ploughs one wide furrow, a knee slide two narrow ones.
				const tracks = e.kind === 'tactical' ? [ [ 0, 0.17 ] ] : [ [ - 0.12, 0.07 ], [ 0.12, 0.07 ] ];
				for ( const [ off, r ] of tracks ) painter.enqueue( groundLayer, dotSpec( { point: mid.clone().addScaledVector( side, off ), normal: UP, radius: r, stretch: ( len / 2 + r ) / r, along, press, wobble: 0.15, seed: seed ++ } ) );
				stats.furrows ++;

			}

			// The ground rubs off on the uniform, part by part.
			const c = P.carry;
			if ( S.mudSource > 0.25 ) {

				c.body = Math.min( 1, c.body + S.mudSource * 0.2 );
				const names = SLIDE_ANCHORS[ e.kind === 'tactical' ? 'tactical' : 'knee' ];
				const at = P.mannequin.anchors[ names[ c.slideStep ++ % names.length ] ];
				if ( at ) {

					painter.enqueue( P.layer, dotSpec( { point: at.point, normal: at.normal, radius: 0.085, mud: S.mudSource, wobble: 0.8, stretch: 1.4, seed: seed ++ } ) );
					stats.transfers ++;

				}

			}

		} ),

		bus.on( 'playerContact', ( e ) => {

			const P = players.get( e.playerId ), target = paintables[ e.colliderId ];
			if ( ! P || ! target || e.pressure < 0.2 ) return;
			const c = P.carry;
			if ( c.body < 0.12 || painter.time - c.lastContact < 0.4 ) return;
			c.lastContact = painter.time;
			// The shoulder or the hip, not the feet.
			const s = P.mover.state;
			v.set( e.point.x, s.pos.y + s.eyeHeight * 0.72, e.point.z );
			d.set( e.normal.x, 0, e.normal.z ).normalize();
			const hit = target.castWorld( a.copy( v ).addScaledVector( d, 0.5 ), b.copy( v ).addScaledVector( d, - 0.5 ) );
			if ( ! hit ) return;
			painter.enqueue( target.layer, dotSpec( { point: hit.rest.point, normal: hit.rest.normal, radius: 0.1, mud: 0.7 * c.body, wobble: 0.9, stretch: 1.3, seed: seed ++ } ) );
			c.body *= 0.88;
			stats.transfers ++;

		} ),

		bus.on( 'roundReset', () => {

			painter.reset();
			for ( const P of players.values() ) Object.assign( P.carry, { sole: 0, body: 0, lastContact: - 10, slideStep: 0 } );
			Object.assign( stats, { splats: 0, prints: 0, furrows: 0, transfers: 0 } );

		} ),
	];

	return { addPlayer, stampImpact, players, stats, settings, dispose: () => offs.forEach( ( off ) => off() ) };

}
