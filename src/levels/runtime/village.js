// SPLAT!'s runtime (levels/registry.js): the street's props, soap on the
// ground, the outing and the adults who keep the street (game/splat.js).
// Hooks: see levels/registry.js.
// Bus: none of its own. splat.js and prank.js talk on the bus.

import { createPlayer } from '../../game/players.js';
import { mulberry32 } from '../../sim/rng.js';
import { SOAP_COLOR, createSplat } from '../../game/splat.js';
import { loadVillager } from '../../game/villager.js';
import { FOLK_IDS, folkUrl } from '../../game/villageFolk.js';
import { createVillageProps, villageGround } from '../../game/villageProps.js';

export function createRuntime() {

	let splat = null;
	return {

		// Soap makes a patch of ground slippery for a while (prank.js).
		ground( g, x, z ) { if ( splat?.prank.slickAt( x, z ) ) g.surface = 'soap'; return g; },

		// The street's own ground: asphalt, pavement, the ditch (ground.js).
		picture() { return { groundSite: villageGround() }; },

		props( { scene, painter, colliders, props } ) {

			createVillageProps( { scene, painter, colliders, paintables: props.paintables } );

		},

		// The outing, the mayor and the cop. They are full-size bodies with no marker, outside the match's rules.
		// They are drawn as villagers (villager.js); a failed load leaves one the paintball body.
		// The other people of the street (villageFolk.js) load beside them; one that fails is left out.
		async players( { bus, world, you, scene, painter, marks, body, skin } ) {

			const load = ( url, who ) => loadVillager( url ).catch( ( e ) => { console.warn( `${ who } not loaded.`, e ); return null; } );
			const [ villager, cop, ...rest ] = await Promise.all( [ load( undefined, 'The mayor' ), load( folkUrl( 'policeman' ), 'The cop' ), ...FOLK_IDS.map( ( id ) => load( folkUrl( id ), id ) ) ] );
			const folk = Object.fromEntries( FOLK_IDS.map( ( id, i ) => [ id, rest[ i ] ] ).filter( ( [ , g ] ) => g ) );
			splat = createSplat( { bus, world, child: you, rng: mulberry32( 77 ), villager, cop, folk, scene, painter, makeAdult: ( o ) => { const a = createPlayer( { ...o, team: 'away', local: false, scene, painter, bus, world, seed: 12, body, skin } ); marks.addPlayer( a.id, a ); return a; } } );
			// Paint on the mayor lands on the villager body he is drawn as, not on the hidden mannequin.
			for ( const a of splat.adults ) if ( a.look?.paint ) marks.addPlayer( a.player.id, { mannequin: a.look.paint, layer: a.look.layer, mover: a.player.mover } );
			return { splat };

		},

		// The child's ball is paint or soap. Soap is white.
		ball( p, you ) { return p === you && splat?.prank.state.ball === 'soap' ? { kind: 'soap', color: SOAP_COLOR } : null; },
		edges( edges ) { if ( edges.ball ) splat?.prank.swapBall(); },
		newRound() { splat?.start(); },
		// The adults perceive, think and move after the child has.
		update( dt, live ) { splat?.update( dt, live ); },

	};

}
