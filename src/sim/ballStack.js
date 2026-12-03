// The balls a player carries in the elements mode: a stack of reservoirs.
// The last one taken is fired first. When it is empty, the one under it comes back.
// A new stack holds one start reservoir of plain paint.
// Pure simulation: no three.js, no DOM. Event bus: none. The caller pushes on
// reservoirTaken and calls take() on each shot.

export const STACK_DEFAULTS = { start: { kind: 'paint', balls: 30 }, max: 6 };

export function createBallStack( params ) {

	const P = { ...STACK_DEFAULTS, ...params };
	let items = []; // bottom first, the top is the last

	function reset() {

		items = P.start ? [ { kind: P.start.kind, balls: P.start.balls } ] : [];

	}

	reset();

	return {

		push( { kind, balls } ) {

			const top = items[ items.length - 1 ];
			if ( top && top.kind === kind ) {

				top.balls += balls;
				return;

			}
			items.push( { kind, balls } );
			while ( items.length > P.max ) items.shift();

		},

		next() {

			const top = items[ items.length - 1 ];
			return top ? top.kind : null;

		},

		take() {

			const top = items[ items.length - 1 ];
			if ( ! top ) return null;
			const kind = top.kind;
			top.balls -= 1;
			if ( top.balls <= 0 ) items.pop();
			return kind;

		},

		total: () => items.reduce( ( n, r ) => n + r.balls, 0 ),
		list: () => items.map( ( r ) => ( { kind: r.kind, balls: r.balls } ) ).reverse(),
		reset,

	};

}
