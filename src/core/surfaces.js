// One table for every substrate. Movement, ballistics, paint, footprints and
// audio all read it, so a surface behaves the same in every system.
// The numbers are starting points for calibration, not measurements.
//
//   grip        friction for walking and braking (higher = sharper stops)
//   slideMu     kinetic friction of a body sliding on it
//   breakSpeed  normal impact speed (m/s) at which half the paintballs break
//   breakSpread width of that transition (m/s)
//   restitution share of the normal speed a bouncing ball keeps
//   absorb      0 paint sits on top (vinyl), 1 soaks in (fabric)
//   drip        how far wet paint runs down a vertical face (0..1)
//   dripRun     optional: the runs are this many times longer (glass)
//   soft        how deep a foot or a hip sinks (metres, 0 = rigid)
//   mudSource   how much mud a sole picks up there (0..1)
//   mudHold     how well a carried mud print shows on it (0..1)
//   sound       key of the impact and footstep voices (audio/mixCore.js SOUND_KEYS)
//   tangentKeep optional: share of the tangential speed a bouncing ball keeps,
//               in place of impact.js IMPACT_DEFAULTS.tangentKeep

export const SURFACES = {
	grass: { grip: 0.75, slideMu: 0.32, breakSpeed: 55, breakSpread: 12, restitution: 0.25, absorb: 0.7, drip: 0, soft: 0.012, mudSource: 0.15, mudHold: 0.5, sound: 'grass' },
	wetGrass: { grip: 0.55, slideMu: 0.18, breakSpeed: 60, breakSpread: 12, restitution: 0.2, absorb: 0.6, drip: 0, soft: 0.018, mudSource: 0.3, mudHold: 0.4, sound: 'grass' },
	mud: { grip: 0.56, slideMu: 0.24, breakSpeed: 75, breakSpread: 10, restitution: 0.05, absorb: 0.5, drip: 0, soft: 0.05, mudSource: 1, mudHold: 0, sound: 'mud' },
	soil: { grip: 0.8, slideMu: 0.5, breakSpeed: 50, breakSpread: 12, restitution: 0.2, absorb: 0.8, drip: 0, soft: 0.006, mudSource: 0.1, mudHold: 0.6, sound: 'dirt' },
	turf: { grip: 0.85, slideMu: 0.28, breakSpeed: 48, breakSpread: 10, restitution: 0.3, absorb: 0.5, drip: 0, soft: 0, mudSource: 0, mudHold: 0.8, sound: 'turf' },
	concrete: { grip: 0.9, slideMu: 0.6, breakSpeed: 22, breakSpread: 6, restitution: 0.35, absorb: 0.3, drip: 0.3, soft: 0, mudSource: 0, mudHold: 1, sound: 'concrete' },
	plywood: { grip: 0.8, slideMu: 0.45, breakSpeed: 24, breakSpread: 6, restitution: 0.35, absorb: 0.45, drip: 0.45, soft: 0, mudSource: 0, mudHold: 0.9, sound: 'plywood' },
	vinyl: { grip: 0.6, slideMu: 0.3, breakSpeed: 42, breakSpread: 10, restitution: 0.45, absorb: 0.05, drip: 0.9, soft: 0, mudSource: 0, mudHold: 0.8, sound: 'bunker' },
	fabric: { grip: 0.7, slideMu: 0.4, breakSpeed: 38, breakSpread: 9, restitution: 0.2, absorb: 0.95, drip: 0.1, soft: 0, mudSource: 0, mudHold: 0.9, sound: 'fabric' },
	plastic: { grip: 0.6, slideMu: 0.3, breakSpeed: 28, breakSpread: 7, restitution: 0.4, absorb: 0.02, drip: 0.7, soft: 0, mudSource: 0, mudHold: 0.7, sound: 'plastic' },
	visor: { grip: 0.5, slideMu: 0.25, breakSpeed: 28, breakSpread: 7, restitution: 0.4, absorb: 0, drip: 0.8, soft: 0, mudSource: 0, mudHold: 0.6, sound: 'visor' },
	// Soapy ground (SPLAT!): a patch a soapy ball left. Hard to start, to turn and to stop on.
	soap: { grip: 0.16, slideMu: 0.05, breakSpeed: 30, breakSpread: 8, restitution: 0.3, absorb: 0.1, drip: 0.5, soft: 0, mudSource: 0, mudHold: 0.1, sound: 'concrete' },
	// Elements mode: the patch a frost ball leaves. Very slippery.
	ice: { grip: 0.1, slideMu: 0.03, breakSpeed: 30, breakSpread: 8, restitution: 0.3, absorb: 0, drip: 0.3, soft: 0, mudSource: 0, mudHold: 0.1, sound: 'concrete' },
	// Elements mode: the patch a magma ball leaves. Scorched crust, it burns who stands on it.
	magma: { grip: 0.6, slideMu: 0.35, breakSpeed: 40, breakSpread: 10, restitution: 0.1, absorb: 0.2, drip: 0, soft: 0, mudSource: 0, mudHold: 0.2, sound: 'mud' },
	// Elements mode: the patch a bounce ball leaves. Springy rubber, it throws who steps on it.
	bouncePad: { grip: 0.7, slideMu: 0.4, breakSpeed: 45, breakSpread: 10, restitution: 0.6, absorb: 0.05, drip: 0.2, soft: 0, mudSource: 0, mudHold: 0.5, sound: 'bunker' },
	// The temple (temple.js). Polished marble, basalt and sandstone: hard, a little slippery, a ball breaks on it
	// at a lower speed than on concrete, the paint sits on top and runs on a wall.
	stone: { grip: 0.72, slideMu: 0.4, breakSpeed: 20, breakSpread: 5, restitution: 0.4, absorb: 0.1, drip: 0.55, soft: 0, mudSource: 0, mudHold: 1, sound: 'concrete' },
	// Glass (the temple's aquarium). Smooth and hard: the paint sits on top and runs far and long down it.
	glass: { grip: 0.5, slideMu: 0.25, breakSpeed: 18, breakSpread: 5, restitution: 0.45, absorb: 0, drip: 1, dripRun: 3.5, soft: 0, mudSource: 0, mudHold: 0.4, sound: 'visor' },
	// Shallow water over stone (the pool, the gallery's basin). A ball never breaks in it and stops dead: it sinks.
	// Wading is slow to start and to stop, and a slide dies in it. No print, and it washes the sole.
	water: { grip: 0.5, slideMu: 0.9, breakSpeed: 1e6, breakSpread: 1, restitution: 0, tangentKeep: 0, absorb: 1, drip: 0, soft: 0, mudSource: 0, mudHold: 0, sound: 'mud' },
	// The trunk of a fir: rough bark, softer than plywood, the paint soaks in a little.
	bark: { grip: 0.8, slideMu: 0.5, breakSpeed: 30, breakSpread: 8, restitution: 0.25, absorb: 0.6, drip: 0.3, soft: 0, mudSource: 0, mudHold: 0.8, sound: 'plywood' },
	net: { grip: 0.5, slideMu: 0.4, breakSpeed: 70, breakSpread: 15, restitution: 0.05, absorb: 0.9, drip: 0, soft: 0, mudSource: 0, mudHold: 0.3, sound: 'net' },
};

export const surfaceOf = ( name ) => SURFACES[ name ] ?? SURFACES.soil;
