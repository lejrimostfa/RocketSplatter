// One outing of SPLAT!: a target, a deadline, and what the street knows.
// The target of this first outing, in two parts:
//   out     cover a share of the mayor's car with paint (coverage.js)
//           before the clock runs out
//   escape  the car is done, the clock stops: stay a minute without being
//           found. Seen ("!") or caught by an adult, the minute starts over.
// It names an outcome, not a way.
//
// This file keeps the logical side of the street, small enough for an
// inhabitant to reason on (ai/warden.js):
//   sounds    what was just heard, each with the distance it carries
//   evidence  what stays: paint marks, muddy footprints, wet soap patches
//   slicks    soapy ground, slippery for a while
// The detailed splat is drawn elsewhere (marks.js). An inhabitant never
// reads the picture, only this list.
// No three.js: plain state, unit tested.
// Event bus: listens to shotFired, paintballImpact, footstep, rustle,
// vaultStarted and ladderGrabbed of the child. Emits
//   prankStarted   { time, target }
//   prankClock     { left }                 once a second
//   carCovered     { cover, goal }          the painted share changed by a whole percent
//   escapeStarted  { time }                 the car is done: the minute to hide starts
//   escapeClock    { left }                 once a second while escaping
//   childFound     { adultId, time }        found while escaping: the minute starts over
//   ballChanged    { playerId, kind }       'paint' or 'soap'
//   childCaught    { count, lost }          lost: seconds taken off the clock (none while escaping)
//   prankEnded     { result, seen, caught, left }   result: 'escaped' or 'timeout'
// splat.js calls update( dt, childPos ), reads frame() for the adults, and
// calls seen() and caught() with what the adults report.

export const PRANK_DEFAULTS = {
	time: 300, // s to paint the car
	targets: [ 'car', 'carCabin' ], // colliders that count as the mayor's car
	coverGoal: 0.2, // share of the car's surface to paint
	escapeTime: 60, // s to stay unfound once the car is done
	home: { x: - 1, z: 12.4, radius: 1.6 }, // where the outing starts, and where a caught child is taken
	caughtCost: 25, // s lost when an adult takes the child home
	evidenceMax: 48, // marks remembered. The oldest go first.
	printMud: 0.25, // how muddy a sole must be to leave a print that shows
	mudKeep: 0.82, // share of the mud a sole keeps at each step on clean ground
	washRadius: 0.5, // m around a soapy impact where marks are cleaned
	slickRadius: 0.9, // m of slippery ground a soapy ball leaves
	slickTime: 45, // s it stays slippery
	// How far each sound carries in the open, metres.
	// Metres each sound carries. Crouched and prone steps make none: that is how a child sneaks.
	// The trigger's crack carries 7 m, a ball breaking 4 m.
	loud: { shot: 7, impact: 4, impactSoft: 4, sprint: 4, walk: 2, crouch: 0, crawl: 0, land: 4, ladder: 2, rustle: 2, vault: 3 },
};
const HARD = new Set( [ 'concrete', 'plastic', 'plywood', 'visor' ] );

/** coverage: coverage.js over the target's boxes. Without it, one mark on the car is enough. */
export function createPrank( { bus, childId, params = {}, coverage = null } ) {

	const P = { ...PRANK_DEFAULTS, ...params, loud: { ...PRANK_DEFAULTS.loud, ...params.loud } };
	const s = { phase: 'idle', left: P.time, marks: 0, cover: 0, escapeLeft: P.escapeTime, found: 0, seen: false, caught: 0, ball: 'paint', mud: 0, t: 0 };
	const evidence = [], slicks = [];
	let sounds = [], nextId = 1, lastTick = - 1;
	const emit = ( type, payload ) => bus?.emit( type, payload );
	const mine = ( id ) => id === childId && ( s.phase === 'out' || s.phase === 'escape' );
	const hear = ( kind, point, loudness ) => loudness > 0 && sounds.push( { kind, point: { x: point.x, y: point.y, z: point.z }, loudness } );

	function leave( kind, point, colliderId = null ) {

		evidence.push( { id: nextId ++, kind, point: { x: point.x, y: point.y, z: point.z }, t: s.t, colliderId } );
		while ( evidence.length > P.evidenceMax ) evidence.shift();

	}

	const onTarget = () => evidence.filter( ( e ) => e.kind === 'paint' && P.targets.includes( e.colliderId ) ).length;
	let lastPct = 0;
	function recount() {

		s.marks = onTarget();
		s.cover = coverage ? coverage.fraction : s.marks > 0 ? 1 : 0;
		const pct = Math.floor( s.cover * 100 );
		if ( pct !== lastPct ) { lastPct = pct; emit( 'carCovered', { cover: s.cover, goal: P.coverGoal } ); }
		if ( s.phase === 'out' && s.cover >= P.coverGoal ) {

			s.phase = 'escape'; s.escapeLeft = P.escapeTime; lastTick = - 1;
			emit( 'escapeStarted', { time: P.escapeTime } );

		}

	}

	function onImpact( e ) {

		if ( ! mine( e.shooterId ) ) return;
		hear( 'impact', e.point, e.outcome === 'break' && ! HARD.has( e.surface ) ? P.loud.impactSoft : P.loud.impact );
		if ( e.outcome !== 'break' ) return;
		if ( e.kind === 'soap' ) {

			// Soap takes the marks off, and leaves a wet patch that is a mark of its own.
			if ( P.targets.includes( e.colliderId ) ) coverage?.wash( e.point, P.washRadius );
			for ( let i = evidence.length - 1; i >= 0; i -- ) if ( evidence[ i ].kind !== 'wet' && Math.hypot( evidence[ i ].point.x - e.point.x, evidence[ i ].point.y - e.point.y, evidence[ i ].point.z - e.point.z ) < P.washRadius ) evidence.splice( i, 1 );
			leave( 'wet', e.point, e.colliderId );
			if ( e.colliderId === 'ground' ) slicks.push( { x: e.point.x, z: e.point.z, radius: P.slickRadius, until: s.t + P.slickTime } );

		} else if ( ! e.playerId ) {

			leave( 'paint', e.point, e.colliderId );
			if ( P.targets.includes( e.colliderId ) ) coverage?.paint( e.point );

		}
		recount();

	}

	function onStep( e ) {

		if ( ! mine( e.playerId ) ) return;
		hear( e.kind, e.point, P.loud[ e.kind ] ?? P.loud.walk );
		// A sole is muddy after the ditch, and less at every step on clean ground.
		if ( e.surface === 'mud' ) s.mud = 1; else if ( e.kind !== 'ladder' ) {

			if ( s.mud > P.printMud ) leave( 'footprint', e.point, null );
			s.mud *= P.mudKeep;

		}

	}

	const offs = [
		bus.on( 'paintballImpact', onImpact ),
		bus.on( 'footstep', onStep ),
		bus.on( 'shotFired', ( e ) => { if ( mine( e.shooterId ) ) hear( 'shot', e.origin, P.loud.shot ); } ),
		bus.on( 'rustle', ( e ) => { if ( mine( e.playerId ) ) hear( 'rustle', e.point, P.loud.rustle ); } ),
		bus.on( 'vaultStarted', ( e ) => { if ( mine( e.playerId ) ) hear( 'vault', e.from, P.loud.vault ); } ),
		bus.on( 'ladderGrabbed', ( e ) => { if ( mine( e.playerId ) && e.point ) hear( 'ladder', e.point, P.loud.ladder ); } ),
	];

	function end( result ) {

		s.phase = result === 'escaped' ? 'won' : 'lost';
		emit( 'prankEnded', { result, seen: s.seen, caught: s.caught, left: Math.max( 0, s.left ) } );

	}

	return {
		params: P, state: s, evidence, slicks,
		/** A new outing: a full clock, a clean street as far as anyone knows. */
		start() {

			Object.assign( s, { phase: 'out', left: P.time, marks: 0, cover: 0, escapeLeft: P.escapeTime, found: 0, seen: false, caught: 0, mud: 0, t: 0 } );
			evidence.length = 0; slicks.length = 0; sounds = []; lastTick = - 1; lastPct = 0;
			coverage?.reset();
			emit( 'prankStarted', { time: P.time, target: P.targets[ 0 ] } );

		},
		/** The other kind of ball. Returns the new one. */
		swapBall() {

			s.ball = s.ball === 'paint' ? 'soap' : 'paint';
			emit( 'ballChanged', { playerId: childId, kind: s.ball } );
			return s.ball;

		},
		/** An adult has recognised the child. While escaping, the minute starts over. */
		seen( adultId = null ) {

			if ( s.phase === 'out' ) s.seen = true;
			if ( s.phase !== 'escape' ) return;
			s.seen = true; s.found ++; s.escapeLeft = P.escapeTime; lastTick = - 1;
			emit( 'childFound', { adultId, time: P.escapeTime } );

		},
		/** An adult has the child by the collar. splat.js takes the child home. Painting, time is lost. Escaping, the minute starts over. */
		caught( adultId = null ) {

			if ( s.phase !== 'out' && s.phase !== 'escape' ) return;
			s.caught ++; s.seen = true;
			const lost = s.phase === 'out' ? P.caughtCost : 0;
			s.left -= lost;
			emit( 'childCaught', { count: s.caught, lost } );
			if ( s.phase === 'escape' ) { s.found ++; s.escapeLeft = P.escapeTime; lastTick = - 1; emit( 'childFound', { adultId, time: P.escapeTime } ); }

		},
		/** True where soap makes the ground slippery. */
		slickAt( x, z ) {

			for ( const k of slicks ) if ( ( x - k.x ) ** 2 + ( z - k.z ) ** 2 < k.radius * k.radius ) return true;
			return false;

		},
		/** What the street offers an inhabitant this frame. The sounds are handed over once. */
		frame() {

			const out = { sounds, evidence };
			sounds = [];
			return out;

		},
		update( dt ) {

			if ( s.phase !== 'out' && s.phase !== 'escape' ) { sounds = []; return; }
			s.t += dt;
			for ( let i = slicks.length - 1; i >= 0; i -- ) if ( slicks[ i ].until < s.t ) slicks.splice( i, 1 );
			if ( s.phase === 'escape' ) {

				// The outing clock has stopped: only the minute to hide runs.
				s.escapeLeft -= dt;
				const sec = Math.ceil( s.escapeLeft );
				if ( sec !== lastTick ) { lastTick = sec; emit( 'escapeClock', { left: Math.max( 0, sec ) } ); }
				if ( s.escapeLeft <= 0 ) end( 'escaped' );
				return;

			}

			s.left -= dt;
			const sec = Math.ceil( s.left );
			if ( sec !== lastTick ) { lastTick = sec; emit( 'prankClock', { left: Math.max( 0, sec ) } ); }
			if ( s.left <= 0 ) end( 'timeout' );

		},
		dispose() { offs.forEach( ( off ) => off() ); },
	};

}
