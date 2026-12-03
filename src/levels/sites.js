// The sites of the block levels, by name, for game/field.js. Each is plain
// data with no three.js (levels/<name>/site.js).
// Event bus: none.

import { SITE as supermarket } from './supermarket/site.js';
import { SITE as training } from './training/site.js';

export const LEVEL_SITES = { supermarket, training };
