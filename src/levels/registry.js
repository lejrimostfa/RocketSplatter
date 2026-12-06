// Every playable level, as data. main.js builds whichever is chosen from
// its entry here, so a level adds an entry and a runtime file, not branches
// in main.js. No three.js: boot.js, the loading screen and the tests read it.
//
// An entry:
//   id          the address and the mode name (?match, ?village...)
//   site        the ground, cover and spawns it plays on (game/field.js useSite)
//   layout      the cover, when not the site's own (game/field.js buildColliders: 'range')
//   building    the loading step while its place is built
//   beyond      which ground beyond the place prepare.js keeps: 'field', 'village' or null
//   outdoor     grass, air life, puddle ripples, firs and their trunks, cover wear
//   nets        the safety nets round the field
//   rivals      how many bots join the local player
//   allies      how many bots play on his side (the elements mode)
//   stature     'child' for the SPLAT! child, else full size
//   history     old dry paint on the cover at the start (fieldHistory.js)
//   teams       'ffa': every player for himself, else home against away
//   rules       the rules' config (sim/rules.js): scoring 'points' for the living levels
//   pods        pods in each pack (Infinity on the range), default ammo.js's
//   ballLook    'bodycam' or 'temple' (ballSize.js)
//   paints      the colours in the hoppers, when not the ten of teams.js (the elements mode: the plain ball's)
//   extraSteps  loading steps after the shader compile (bootProgress.js)
//   keys        extra lines for the pause menu
//   runtime     () => import() of its runtime hooks (levels/runtime/*.js), or none
//
// A runtime module exports createRuntime() -> hooks. main.js calls each hook
// it has, in this order. All are optional.
//   ground( g, x, z )         changes a ground sample (SPLAT!'s soap)
//   picture( ctx )            before the ground is built. May return { post, groundLayer,
//                             paintables, groundSite, expose }
//   props( ctx )              after the cover is drawn: the level's own props
//   spawns                    { home, away } in place of the site's (the elements mode: three a team)
//   players( ctx )            after the bodies are built. May return objects for window.game
//   bots( bots )              the bots and their brains, once made (the elements mode: a point to go for)
//   spawn( p )                where a body comes back in points mode: { x, z, yaw }, or nothing for the farthest spawn
//   life( life )              the level's staff and crowd (levels/life.js), once made
//   bodies( players )         after markers and hoppers are on the bodies
//   ball( p, you )            { kind, color } of a shot, or null for paint of the hopper's colour
//   edges( edges )            the local player's key presses of the frame
//   newRound()                a round starts
//   beforeFrame( camera, dt ) first thing in a frame
//   move( p, input )          a body's input of the frame, changed or not (the elements mode: frozen)
//   holdFire( p )             true: this body may not fire now
//   update( dt, live, t )     after the shots, before the balls fly. t: the clock of the shots
//   lateUpdate( dt )          after the props move
//   view( camera, dt )        after the camera is placed: a level may turn it
//   paused( camera )          each display frame while paused or stepped
//   warm( camera, ctx )       behind the curtain, after the shader compile
// Event bus: none.

export const LEVELS = [
	{ id: 'match', site: 'field', building: 'Building the field', beyond: 'field', outdoor: true, nets: true, rivals: 2, history: true },
	{ id: 'range', site: 'field', layout: 'range', building: 'Building the field', beyond: 'field', outdoor: true, nets: true, rivals: 0, pods: Infinity, runtime: () => import( './runtime/range.js' ) },
	{ id: 'village', site: 'village', building: 'Building the street', beyond: 'village', outdoor: true, nets: false, rivals: 0, stature: 'child', keys: [ [ 'B', 'paint or soap' ] ], runtime: () => import( './runtime/village.js' ) },
	{ id: 'temple', site: 'temple', building: 'Building the temple', beyond: null, outdoor: false, nets: false, rivals: 2, ballLook: 'temple', extraSteps: [ 'Lighting the temple' ], runtime: () => import( './runtime/temple.js' ) },
	{ id: 'supermarket', site: 'supermarket', building: 'Building the supermarket', beyond: null, outdoor: false, nets: false, rivals: 5, teams: 'ffa', rules: { scoring: 'points', roundTime: 300 }, extraSteps: [ 'Warming the shop' ], runtime: () => import( './runtime/supermarket.js' ) },
	{ id: 'elements', site: 'temple', building: 'Building the temple', beyond: null, outdoor: false, nets: false, allies: 2, rivals: 3, ballLook: 'temple', extraSteps: [ 'Lighting the temple' ], paints: [ 0xff3fa4 ], pods: 0, rules: { scoring: 'points', damage: 'paint', roundTime: 300 }, runtime: () => import( './runtime/elements.js' ) },
	// The training course: one stand per thing a player can do (levels/training/stands.js). A new feature adds a stand.
	{ id: 'training', site: 'training', building: 'Building the course', beyond: null, outdoor: false, nets: false, rivals: 0, pods: Infinity, extraSteps: [ 'Warming the course' ], keys: [ [ 'K', 'skip this stand' ] ], runtime: () => import( './runtime/training.js' ) },
];

const DEFAULTS = { outdoor: true, nets: false, rivals: 0, stature: 'adult', history: false, ballLook: 'bodycam', extraSteps: [], keys: [] };

/** Level ids in title order (keys 1, 2, 3...). */
export const MODES = LEVELS.map( ( l ) => l.id );

/** The entry for `id`, with defaults filled. An unknown id gives the match. */
export function levelFor( id ) {

	const l = LEVELS.find( ( e ) => e.id === id ) ?? LEVELS[ 0 ];
	return { ...DEFAULTS, ...l };

}
