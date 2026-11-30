// Prints where things stand on the field, to choose the lookdev frames.
// node tools/lookdev/probe.mjs [mode]
import { openGame } from './session.mjs';

const mode = process.argv[ 2 ] ?? 'match';
const { page, close } = await openGame( mode );
console.log( JSON.stringify( await page.evaluate( () => {

	const g = window.game, r = ( v ) => [ + v.x.toFixed( 2 ), + v.y.toFixed( 2 ), + v.z.toFixed( 2 ) ];
	const boxes = [];
	g.scene.traverse( ( o ) => { if ( o.isMesh && o.name ) boxes.push( o.name ); } );
	return {
		you: { pos: r( g.you.mover.state.pos ), yaw: g.you.aim.yaw },
		players: g.players.map( ( p ) => ( { id: p.id, team: p.team, pos: r( p.mover.state.pos ) } ) ),
		props: ( g.props.list ?? g.props.items ?? [] ).slice( 0, 40 ).map( ( p ) => ( { kind: p.kind ?? p.type, pos: p.pos ?? p.position } ) ),
		propKeys: Object.keys( g.props ),
		sun: g.daylight.state ?? Object.keys( g.daylight ),
		names: [ ...new Set( boxes ) ].slice( 0, 60 ),
	};

} ), null, 1 ) );
await close();
