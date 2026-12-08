// State machine of a bot: advance, hold, peek, suppressed, search, and the
// ways out (botEvade.js, hideUnder.js): flee to cover farther back, dodge a
// ball, hide under a car. It reads the per frame knowledge (closest visible
// target, most recent memory) and picks cover through cover.js. A peek may be
// an ambush: longer, the marker up on the sight, waiting at the cover's edge
// for the enemy to show. No bus: bot.js drives it from think().

import { chooseCover, spotBlocks } from './cover.js';
import { hdist } from './geom.js';
import { choosePeekSide } from './botTactics.js';
import { createEscapes } from './botEscapes.js';

/**
 * @param {{ P:any, world:any, id:string, state:any, memory:Map<string,any>, random:()=>number }} o
 */
export function createModeMachine( { P, world, id, state, memory, random } ) {

	const rand = ( a, b ) => a + ( b - a ) * random();
	/** Per frame knowledge, written by bot.js before update(). */
	const k = { known: null, target: null };

	const threat = () => ( k.known ? k.known.pos : state.assumed );
	const threatPoint = () => ( k.known ? k.known.aimPoint : { x: state.assumed.x, y: state.assumed.y + 1.3, z: state.assumed.z } );
	const pickSpot = ( self, mode ) => {

		const s = chooseCover( { world, selfPos: self.pos, threat: threat(), threatPoint: threatPoint(), params: P, ignorePlayerId: id, mode } );
		return s && s.blocks ? s : null;

	};

	function setMode( mode, until ) {

		state.mode = mode;
		state.until = until;
		state.peekSide = 0;
		state.ambushing = false;
		if ( mode === 'peek' ) {

			const span = P.burstMax - P.burstMin;
			state.burstLeft = P.burstMin + Math.min( span, Math.floor( random() * ( span + 1 ) ) );
			state.peekSide = choosePeekSide( { world, id, spot: state.spot, threatPoint: threatPoint(), params: P, rng: random } );

		} else if ( mode === 'advance' ) {

			// Where the level has hidden routes, some runs take them. No draw elsewhere: the other levels play as before.
			if ( world.nav?.hidden ) state.sneak = random() < P.sneakChance;
			state.legSlide = random() < P.slideChance;
			state.slideUsed = false;

		} else if ( mode === 'suppressed' ) {

			state.burstLeft = 0;
			state.pressure = 0;

		}

	}

	const holdFor = ( t, mul = 1 ) => t + rand( P.holdMin, P.holdMax ) * ( k.known ? 0.6 : 1 ) * mul;

	function afterHold( t, self ) {

		const { known } = k;
		if ( known && ! known.visible && t - known.seenT >= P.searchAfter && state.emptyPeeks >= 1 ) return setMode( 'search', t + 10 );
		// Only heard it: go and look, it is not a target yet.
		if ( known && known.heard && ! known.visible && hdist( self.pos, known.pos ) > 4 && random() < P.hearInvestigate ) return setMode( 'search', t + 10 );
		if ( random() < ( known ? P.aggression : 0.7 ) ) {

			const sp = pickSpot( self, 'advance' );
			if ( sp ) {

				state.spot = sp;
				return setMode( 'advance', t + 8 );

			}

			if ( ! known ) return setMode( 'search', t + 6 );

		}

		// An ambush: the peek lasts, the marker up, until the enemy shows or the time is out.
		const ambush = !! known && P.ambush > 0 && random() < P.ambush;
		setMode( 'peek', t + rand( P.peekMin, P.peekMax ) * ( ambush ? 2.5 : 1 ) );
		state.ambushing = ambush;

	}

	function updateAdvance( t, self ) {

		if ( ! state.spot ) state.spot = pickSpot( self, 'advance' ) || pickSpot( self, 'nearest' );
		if ( ! state.spot ) {

			// No cover anywhere: fight from where we stand.
			if ( k.target ) setMode( 'peek', t + rand( P.peekMin, P.peekMax ) );
			else setMode( 'hold', holdFor( t ) );
			return;

		}

		const d = hdist( self.pos, state.spot );
		const stalled = d < 1.2 && ( self.speed || 0 ) < 0.5 && state.slideUsed;
		if ( d < P.arriveRadius || stalled || t >= state.until ) setMode( 'hold', holdFor( t ) );

	}

	function updateHold( t, self ) {

		const { target } = k;
		if ( target && t >= state.repickAt ) {

			// Seen from behind the cover: it no longer covers. Move to a better spot.
			state.repickAt = t + 1.5;
			if ( ! state.spot || ! spotBlocks( world, state.spot, target.aimPoint, P.crouchEyeHeight, id ) ) {

				const sp = pickSpot( self, 'nearest' );
				if ( sp && ( ! state.spot || hdist( sp, state.spot ) > 0.5 ) ) {

					state.spot = sp;
					return setMode( 'advance', t + 8 );

				}

			}

		}

		if ( t >= state.until ) afterHold( t, self );

	}

	function updateSearch( t, self ) {

		const goal = k.known ? k.known.pos : state.assumed;
		if ( k.target || ( hdist( self.pos, goal ) >= 1.5 && t < state.until ) ) return;
		if ( k.known ) memory.delete( k.known.id );
		k.known = null;
		state.spot = null;
		state.emptyPeeks = 0;
		setMode( 'advance', t + 8 );

	}

	const esc = createEscapes( { P, world, state, random, setMode, holdFor, pickSpot, threat } );

	function update( t, self ) {

		switch ( state.mode ) {

			case 'flee':
				if ( ! state.spot || hdist( self.pos, state.spot ) < P.arriveRadius || t >= state.until ) setMode( 'hold', holdFor( t, P.fleeHold ) );
				break;
			case 'dodge':
				if ( t >= state.until ) esc.afterDodge( t );
				break;

			case 'suppressed':
				if ( t >= state.until ) setMode( 'hold', t + rand( 0.3, 0.8 ) );
				break;
			case 'advance':
				updateAdvance( t, self );
				break;
			case 'hold':
				updateHold( t, self );
				break;
			case 'peek':
				if ( k.target ) state.emptyPeeks = 0;
				if ( state.burstLeft <= 0 || t >= state.until ) {

					if ( state.burstLeft > 0 && ! k.target ) state.emptyPeeks ++;
					setMode( 'hold', holdFor( t ) );

				}

				break;
			case 'search':
				updateSearch( t, self );
				break;

		}

	}

	/** Where to walk this frame, or null. */
	function goal( self ) {

		if ( state.mode === 'search' ) return k.target ? null : ( k.known ? k.known.pos : state.assumed );
		if ( state.mode === 'dodge' || state.mode === 'hide' ) return null; // bot.js moves the body
		if ( state.mode === 'suppressed' && state.spot && hdist( self.pos, state.spot ) > 3 ) return null;
		return state.spot;

	}

	return { k, setMode, update, goal, threat, threatPoint, flee: esc.flee, dodge: esc.dodge, endHide: esc.endHide };

}
