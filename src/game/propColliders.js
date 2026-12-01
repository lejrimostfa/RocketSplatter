// One entry of a cover layout (field.js LAYOUT, temple.js TEMPLE_LAYOUT) to
// its collider (sim/contracts.js). `kind` tells props.js what to draw:
// 'bunker' (an inflatable cylinder), 'wall' (a low wall, or a crate with
// look: 'crate'), 'panel' (a tall thin board) or 'target' (a board of the
// range). `y` is the ground level under the entry.
// treeColliders() turns the firs around the field (trees.js placeFirs) into
// trunks: a body, a camera and a ball stop on them. They are no cover.
// Event bus: none.

// A fir's trunk at scale 1 (public/trees/firs.glb): about 0.26 m wide a metre
// up, the bark a little more, and the crown tops at 13 to 19 m. The firs
// stand 0.15 m into the ground (trees.js), the collider goes deeper still.
export const TRUNK = { radius: 0.3, height: 14, base: - 1 };

/** @param {{ x:number, z:number, scale:number }[]} spots */
export function treeColliders( spots = [] ) {

	return spots.map( ( t, i ) => ( {
		id: `tree${ i }`, kind: 'tree', type: 'cyl', center: { x: t.x, y: TRUNK.base, z: t.z },
		radius: TRUNK.radius * t.scale, height: TRUNK.height * t.scale - TRUNK.base, surface: 'bark', cover: false, botVault: false,
	} ) );

}

export function propCollider( o, y ) {

	// `home` is where the board stands. range.js moves `center` with the board, and parks it out of reach while the board is down.
	if ( o.kind === 'target' ) return { id: o.id, kind: o.kind, label: o.label, type: 'box', center: { x: o.x, y: y + o.lift + o.h / 2, z: o.z }, half: { x: o.w / 2, y: o.h / 2, z: o.d / 2 }, yaw: o.yaw, surface: 'plastic', vaultable: false, size: [ o.w, o.h, o.d ], lift: o.lift, rail: o.rail ?? 0, speed: o.speed ?? 0, stay: !! o.stay, home: { x: o.x, y: y + o.lift + o.h / 2, z: o.z, ground: y } };
	if ( o.kind === 'bunker' ) return { id: o.id, kind: o.kind, type: 'cyl', center: { x: o.x, y: y - 0.03, z: o.z }, radius: o.radius, height: o.height, surface: 'vinyl', soft: true, color: o.color };
	return { id: o.id, kind: o.kind, type: 'box', center: { x: o.x, y: y + o.h / 2 - 0.02, z: o.z }, half: { x: o.w / 2, y: o.h / 2, z: o.d / 2 }, yaw: o.yaw, surface: 'plywood', vaultable: !! o.vaultable, look: o.look, size: [ o.w, o.h, o.d ] };

}
