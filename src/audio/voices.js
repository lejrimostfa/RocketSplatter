// Registry of synthesis recipes by name. The names are the `recipe` fields of
// the descriptors that mix.js builds; engine.js looks them up here.

import * as weapon from './voicesWeapon.js';
import * as impact from './voicesImpact.js';
import * as move from './voicesMove.js';

export const RECIPES = {
	marker: weapon.marker,
	whizz: weapon.whizz,
	dryFire: weapon.dryFire,
	rattle: weapon.rattle,
	whistle: weapon.whistle,
	beeps: weapon.beeps,
	horn: weapon.horn,
	impactBunker: impact.impactBunker,
	impactPlywood: impact.impactPlywood,
	impactConcrete: impact.impactConcrete,
	impactGrass: impact.impactGrass,
	impactDirt: impact.impactDirt,
	impactTurf: impact.impactTurf,
	impactMud: impact.impactMud,
	impactFabric: impact.impactFabric,
	impactPlastic: impact.impactPlastic,
	impactNet: impact.impactNet,
	splat: impact.splat,
	skip: impact.skip,
	bodyHit: impact.bodyHit,
	step: move.step,
	thump: move.thump,
	gear: move.gear,
	slap: move.slap,
	scrape: move.scrape,
};
