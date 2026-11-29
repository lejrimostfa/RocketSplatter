// Test helper for the layer tests: a walkable box from its vertical span.
// Not a test file (no .test.js suffix).

/** A walkable box. `bottom` and `height` give its vertical span, the rest overrides. */
export const boxAt = ( id, { x = 0, z = 0, bottom = 0, height = 1, hx = 1, hz = 1, yaw = 0, ...rest } = {} ) => ( {
	id, type: 'box', center: { x, y: bottom + height / 2, z }, half: { x: hx, y: height / 2, z: hz }, yaw, surface: 'plywood', walkable: true, ...rest,
} );
