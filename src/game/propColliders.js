// One entry of a cover layout (field.js LAYOUT, temple.js TEMPLE_LAYOUT) to
// its collider (sim/contracts.js). `kind` tells props.js what to draw:
// 'bunker' (an inflatable cylinder), 'wall' (a low wall, or a crate with
// look: 'crate'), 'panel' (a tall thin board) or 'target' (a board of the
// range). `y` is the ground level under the entry.
// Event bus: none.

export function propCollider( o, y ) {

	// `home` is where the board stands. range.js moves `center` with the board, and parks it out of reach while the board is down.
	if ( o.kind === 'target' ) return { id: o.id, kind: o.kind, label: o.label, type: 'box', center: { x: o.x, y: y + o.lift + o.h / 2, z: o.z }, half: { x: o.w / 2, y: o.h / 2, z: o.d / 2 }, yaw: o.yaw, surface: 'plastic', vaultable: false, size: [ o.w, o.h, o.d ], lift: o.lift, rail: o.rail ?? 0, speed: o.speed ?? 0, stay: !! o.stay, home: { x: o.x, y: y + o.lift + o.h / 2, z: o.z, ground: y } };
	if ( o.kind === 'bunker' ) return { id: o.id, kind: o.kind, type: 'cyl', center: { x: o.x, y: y - 0.03, z: o.z }, radius: o.radius, height: o.height, surface: 'vinyl', soft: true, color: o.color };
	return { id: o.id, kind: o.kind, type: 'box', center: { x: o.x, y: y + o.h / 2 - 0.02, z: o.z }, half: { x: o.w / 2, y: o.h / 2, z: o.d / 2 }, yaw: o.yaw, surface: 'plywood', vaultable: !! o.vaultable, look: o.look, size: [ o.w, o.h, o.d ] };

}
