// How a bot takes a hidden route (ai/hiddenRoutes.js): a traverse to the
// keys of one frame. First it lines up: it walks onto the link's start and
// turns along it. Then, by act:
//   prone   lies down, and crawls to the end once it lies. Over a duct's
//           grille it falls, and that is the end.
//   vault   sprints at the sill and presses the vault key near it
//   ladder  walks into the ladder, holds forward to the top, walks to the end
// The view stays along the link the whole way: a prone body turns slowly and
// a ladder is climbed facing it. followLink() writes its progress on the
// traverse (run), so the bot's brain and the flight from the staff
// (levels/staff.js) share it. No bus.

import { toBodyFrame } from './botMove.js';

const yawOf = ( dx, dz ) => Math.atan2( - dx, - dz ); // yaw 0 looks down -Z
const turn = ( a, b ) => Math.abs( Math.atan2( Math.sin( a - b ), Math.cos( a - b ) ) );
const TOL = { prone: 0.2, vault: 0.3, ladder: 0.1 }; // how near the start, m

/**
 * @param {{ pos, posture, mode, yaw }} self  the mover's state
 * @param {object} L  the traverse
 * @returns {{ dir:{x:number,z:number}|null, scale:number, sprint:boolean, vault:boolean, prone:boolean, yaw:number, pitch:number }}
 */
export function followLink( self, L ) {

	const r = L.run, pos = self.pos, lying = self.posture === 'prone';
	const lx = L.x - L.from.x, lz = L.z - L.from.z, len = Math.hypot( lx, lz ) || 1, ux = lx / len, uz = lz / len;
	const out = { dir: null, scale: 0, sprint: false, slide: false, vault: false, prone: false, yaw: yawOf( ux, uz ), pitch: 0 };
	if ( ! r.go ) {

		const dx = L.from.x - pos.x, dz = L.from.z - pos.z, d = Math.hypot( dx, dz );
		if ( L.act === 'prone' && lying ) r.go = true; // already lying: the next stretch of a crawl
		else if ( d > TOL[ L.act ] ) {

			out.dir = { x: dx / d, z: dz / d };
			out.scale = Math.min( 1, Math.max( 0.2, d / 0.9 ) );
			if ( d > 0.6 ) out.yaw = yawOf( dx, dz );
			return out;

		} else if ( turn( self.yaw, out.yaw ) > 0.12 ) return out;
		else r.go = true;

	}

	const ex = L.x - pos.x, ez = L.z - pos.z, e = Math.hypot( ex, ez ) || 1, toEnd = { x: ex / e, z: ez / e };
	const along = ( pos.x - L.from.x ) * ux + ( pos.z - L.from.z ) * uz;
	if ( L.act === 'prone' ) {

		out.prone = true;
		if ( lying ) { out.dir = toEnd; out.scale = 1; }

	} else if ( L.act === 'vault' ) {

		// The sill is half way. The key is pressed again every quarter second until the body is over.
		const before = along < len / 2 + 0.3;
		out.dir = before ? { x: ux, z: uz } : toEnd;
		out.scale = 1; out.sprint = before;
		r.n = ( r.n ?? 0 ) + 1;
		out.vault = before && along > len / 2 - 1.3 && r.n % 15 === 0;

	} else {

		// Up: forward, the view a little above level. On the top, to the end.
		const up = pos.y > L.y - 0.3 && self.mode !== 'ladder';
		out.dir = up ? toEnd : { x: ux, z: uz };
		out.scale = up ? 0.6 : 1; out.pitch = up ? 0 : 0.2;

	}

	return out;

}

/** The MoveInput of a body on a traverse, looking along it. */
export function linkInput( self, L ) {

	const m = followLink( self, L ), body = toBodyFrame( m.dir, m.yaw, m.scale );
	return { moveX: body.moveX, moveZ: body.moveZ, yaw: m.yaw, pitch: m.pitch, sprint: m.sprint, crouch: false, prone: m.prone, lean: 0, slide: false, vault: m.vault };

}
