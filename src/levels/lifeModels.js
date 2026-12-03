// Loads the Meshy bodies a living level's people are drawn as
// (public/characters, game/villager.js loadVillager): those its zones name.
//   zones.staff[ i ].model   the person a staff member is drawn as
//   zones.crowd.models       the people its crowd is made of
// One that fails to load is left out: that staff member keeps the paintball
// body, and a crowd with no body at all is drawn as blocks. Event bus: none.

import { loadVillager } from '../game/villager.js';

const url = ( id ) => `${ import.meta.env?.BASE_URL ?? '/' }characters/${ id }.glb`;

/** @returns {Promise<Record<string, { scene, animations }>>} id -> the loaded GLB */
export async function loadLifeModels( zones ) {

	const ids = [ ...new Set( [ ...( zones.staff ?? [] ).map( ( c ) => c.model ), ...( zones.crowd?.models ?? [] ) ].filter( Boolean ) ) ];
	const got = await Promise.all( ids.map( ( id ) => loadVillager( url( id ) ).catch( ( e ) => { console.warn( `${ id } not loaded.`, e ); return null; } ) ) );
	return Object.fromEntries( ids.map( ( id, i ) => [ id, got[ i ] ] ).filter( ( [ , g ] ) => g ) );

}
