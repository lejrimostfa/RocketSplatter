// Persistent paint and mud, kept in each surface's own texture space.
//
// A PaintLayer is two render targets for one mesh (or one skinned garment):
//   color  RGBA8    rgb = pigment of the latest deposit
//   state  RGBA16F  r = time of the latest wet deposit, g = mud,
//                   b = ground pressed down, a = coverage
// The display shader (applyPaint.js) samples them with the mesh UVs. UVs
// travel with the surface, so marks stay put when the mesh moves, bends or
// is skinned, and nothing is spawned per impact: a thousand hits cost the
// same memory and the same frame time as one.
//
// The Painter owns the stamp, a queue with a budget per frame, and the
// drips. Impacts are drawn before drips when the budget is short.
//
// Event bus: the Painter does not listen by itself. The game wires
// paintballImpact, footstep and slide events to stamp() (game/marks.js).
// It emits nothing; stats() is polled by the HUD.

import * as THREE from 'three/webgpu';
import { createStamp, JITTER_COUNT, MAX_DROPS, SCRATCH, dotSpec, mulberry } from './stamp.js';

const DRIP_SLOW = 0.55; // 1/s, how fast a running drip loses its speed on a common face

// The round clock starts here, so 0 in the state texture means "never
// painted" and is always older than any drying time (half floats keep
// 0.25 s steps up to 512 s, 0.5 s up to 1024 s).
export const CLOCK_START = 128;

export const PAINT_BUDGET = {
	stampsPerFrame: 6, // each stamp is two small passes
	maxQueue: 96, // older drip steps are dropped first
	maxDrips: 24,
	dripStep: 0.004, // metres between two stamps of a running drip
	mipEvery: 3, // frames a layer waits between two mip rebuilds
	mix: 1, // 1: a splat mixes with the paint under it as pigments do (stamp.js kmMix); 0: it covers it
};

export class PaintLayer {

	// geometry  the mesh's REST geometry, with a non-overlapping `uv`
	// texelM    metres covered by one texel (the larger axis)
	constructor( { name, geometry, width = 1024, height = 1024, texelM, bandTexels = 4 } ) {

		this.name = name;
		this.width = width;
		this.height = height;
		this.texelM = texelM;
		this.band = texelM * bandTexels;
		const common = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
		this.color = new THREE.RenderTarget( width, height, { ...common, type: THREE.UnsignedByteType } );
		this.state = new THREE.RenderTarget( width, height, { ...common, type: THREE.HalfFloatType } );
		for ( const rt of [ this.color, this.state ] ) {

			rt.texture.colorSpace = THREE.NoColorSpace;
			rt.texture.anisotropy = 4;
			rt.texture.wrapS = rt.texture.wrapT = THREE.ClampToEdgeWrapping;
			rt.texture.name = `${ name }_${ rt === this.color ? 'color' : 'state' }`;
			rt.texture.mipmapsAutoUpdate = false; // the Painter rebuilds them, see update()

		}

		this.geometry = geometry;
		this.queue = [];
		this.stamps = 0;
		this.mipsDirty = 0;
		this.mipFrame = - 100;

	}

	// Bytes on the GPU, mip chain included.
	get bytes() {

		return Math.round( this.width * this.height * ( 4 + 8 ) * 4 / 3 );

	}

	dispose() {

		this.color.dispose();
		this.state.dispose();

	}

}

export class Painter {

	constructor( renderer, budget = {} ) {

		this.renderer = renderer;
		this.budget = { ...PAINT_BUDGET, ...budget };
		this.stamp = createStamp();
		this.scene = new THREE.Scene();
		this.camera = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
		this.layers = [];
		this.drips = [];
		this.time = CLOCK_START;
		this.meshes = new Map(); // geometry -> { color, state } instanced meshes
		this.dropped = 0;
		this.total = 0;
		this.frame = 0;

	}

	createLayer( opts ) {

		const layer = new PaintLayer( opts );
		this.layers.push( layer );
		this.clear( layer );
		return layer;

	}

	removeLayer( layer ) {

		this.layers = this.layers.filter( ( l ) => l !== layer );
		layer.dispose();

	}

	clear( layer ) {

		const r = this.renderer;
		const prev = r.getRenderTarget();
		const color = r.getClearColor( new THREE.Color() ), alpha = r.getClearAlpha();
		r.setClearColor( 0x000000, 0 );
		for ( const rt of [ layer.color, layer.state ] ) {

			r.setRenderTarget( rt );
			r.clear();

		}

		r.setClearColor( color, alpha );
		r.setRenderTarget( prev );
		layer.queue.length = 0;
		layer.stamps = 0;
		layer.mipsDirty = 3;

	}

	// Wipes every mark and drip: a new round.
	reset() {

		for ( const l of this.layers ) this.clear( l );
		this.drips.length = 0;
		this.time = CLOCK_START;
		this.total = 0;
		this.dropped = 0;

	}

	// spec: from splatSpec() or dotSpec(). priority 0 = gameplay evidence
	// (impacts, prints), 1 = cosmetic (drip steps).
	enqueue( layer, spec, priority = 0 ) {

		spec.priority = priority;
		// spec.age (s): paint that broke that long ago, so it shows dry. 0.25 s is
		// the oldest time the state keeps apart from 'never painted' (0).
		spec.time = spec.age > 0 ? Math.max( 0.25, this.time - spec.age ) : this.time;
		const q = layer.queue;
		if ( q.length >= this.budget.maxQueue ) {

			const i = q.findIndex( ( s ) => s.priority > 0 );
			if ( i < 0 && priority > 0 ) { this.dropped ++; return; }
			q.splice( i < 0 ? 0 : i, 1 );
			this.dropped ++;

		}

		q.push( spec );

	}

	// A drip starts under a fresh splat and runs down the surface.
	// down: unit vector, gravity projected on the surface, rest space.
	// run: how many times further it goes than on a common face (its slowing is divided by it: glass).
	addDrip( layer, { point, normal, down, radius, length, color, seed = 1, run = 1 } ) {

		if ( this.drips.length >= this.budget.maxDrips ) this.drips.shift();
		const rnd = mulberry( seed );
		this.drips.push( {
			layer, point: point.clone(), normal: normal.clone(), down: down.clone(), radius, left: length,
			speed: 0.05 + 0.08 * rnd(), slow: DRIP_SLOW / run, wait: 0.15 + 0.5 * rnd(), since: 0, color, seed, sway: rnd() * 6.28,
		} );

	}

	update( dt ) {

		this.time += dt;
		this.frame ++;
		this.#runDrips( dt );
		this.#flush();
		// Mips are rebuilt by hand, one layer per frame at most: rebuilding the
		// chains after each stamp cost more than the stamps, and all of them
		// in one frame made a visible spike.
		for ( const l of this.layers ) {

			if ( l.mipsDirty === 0 || this.frame - l.mipFrame < this.budget.mipEvery ) continue;
			// Colour and state together: the display reads both through the
			// same mips (applyPaint.js). Rebuilt on different frames, a far
			// pixel saw the new colour over the old coverage, or the reverse,
			// and with the camera's subpixel jitter fresh paint flickered until
			// the second one caught up (it never did while shots kept coming).
			// Safari threw from inside three's mip passes (createView) and stopped the start. A layer whose
			// chain cannot be rebuilt keeps its old mips: far paint shows late, the game goes on. Said once.
			try {

				if ( l.mipsDirty & 1 ) this.renderer.backend.generateMipmaps( l.color.texture );
				if ( l.mipsDirty & 2 ) this.renderer.backend.generateMipmaps( l.state.texture );

			} catch ( e ) {

				if ( ! l.mipsFailed ) console.error( `Paint layer ${ l.name } ${ l.width }x${ l.height }: mips not rebuilt. ${ e.name }: ${ e.message }` );
				l.mipsFailed = true;

			}

			l.mipsDirty = 0;
			l.mipFrame = this.frame;
			break;

		}

	}

	#runDrips( dt ) {

		const step = this.budget.dripStep;
		for ( let i = this.drips.length - 1; i >= 0; i -- ) {

			const d = this.drips[ i ];
			if ( d.wait > 0 ) { d.wait -= dt; continue; }
			// A drip slows as it thins and stops when it has spent its paint.
			const move = Math.min( d.speed * dt, d.left );
			d.speed *= Math.exp( - dt * d.slow );
			d.left -= move;
			d.since += move;
			d.point.addScaledVector( d.down, move );
			if ( d.since >= step ) {

				d.since = 0;
				d.sway += 0.35;
				const side = new THREE.Vector3().crossVectors( d.normal, d.down ).multiplyScalar( Math.sin( d.sway ) * 0.0006 );
				d.point.add( side );
				const r = d.radius * ( 0.55 + 0.45 * Math.min( 1, d.left / 0.03 ) );
				this.enqueue( d.layer, dotSpec( { point: d.point, normal: d.normal, radius: r, color: d.color, along: d.down, seed: d.seed } ), 1 );

			}

			if ( d.left <= 1e-4 || d.speed < 0.003 ) this.drips.splice( i, 1 );

		}

	}

	#meshesFor( geometry ) {

		let m = this.meshes.get( geometry );
		if ( ! m ) {

			m = {
				color: new THREE.InstancedMesh( geometry, this.stamp.colorMaterial, JITTER_COUNT ),
				state: new THREE.InstancedMesh( geometry, this.stamp.stateMaterial, JITTER_COUNT ),
				wash: new THREE.InstancedMesh( geometry, this.stamp.washMaterial, JITTER_COUNT ),
			};
			for ( const k of [ 'color', 'state', 'wash' ] ) m[ k ].frustumCulled = false;
			this.meshes.set( geometry, m );

		}

		return m;

	}

	#flush() {

		let left = this.budget.stampsPerFrame;
		const r = this.renderer;
		const u = this.stamp.uniforms;
		let prev = null, auto = true, touched = false;
		for ( const layer of this.layers ) {

			if ( left <= 0 ) break;
			const q = layer.queue;
			if ( q.length === 0 ) continue;
			if ( ! touched ) { prev = r.getRenderTarget(); auto = r.autoClear; r.autoClear = false; touched = true; }
			// Gameplay marks first.
			q.sort( ( a, b ) => a.priority - b.priority );
			const n = Math.min( left, q.length );
			const meshes = this.#meshesFor( layer.geometry );
			u.band.value = layer.band;
			u.texel.value.set( 2 / layer.width, 2 / layer.height );
			for ( let i = 0; i < n; i ++ ) {

				const s = q[ i ];
				u.point.value.copy( s.point ); u.n.value.copy( s.n ); u.e.value.copy( s.e ); u.f.value.copy( s.f );
				u.radius.value = s.radius; u.stretch.value = s.stretch; u.depth.value = s.depth;
				u.reach.value = s.reach + layer.band * 1.5;
				u.lobes.value.fromArray( s.lobes ); u.spike.value = s.spike; u.seed.value = s.seed;
				if ( s.color ) u.color.value.copy( s.color );
				u.time.value = s.time; u.paint.value = s.paint; u.mud.value = s.mud; u.press.value = s.press ?? 0;
				for ( let k = 0; k < MAX_DROPS; k ++ ) {

					const dp = s.drops?.[ k ];
					u.drops.array[ k ].set( dp ? dp[ 0 ] : 0, dp ? dp[ 1 ] : 0, dp ? dp[ 2 ] : 0, 0 );

				}

				// A wash only lowers what is there. Anything else deposits.
				if ( s.wash ) this.#draw( meshes.wash, layer.state );
				else {

					if ( s.paint > 0 ) {

						// A splat mixes with the paint under it: it reads a copy of the
						// layer taken now (stamp.js under). Drip steps only cover.
						const mixes = s.priority === 0 && this.budget.mix > 0 && layer.width <= SCRATCH && layer.height <= SCRATCH;
						u.blend.value = mixes ? this.budget.mix : 0;
						if ( mixes ) { r.copyTextureToTexture( layer.color.texture, this.stamp.scratch.texture ); u.underScale.value.set( layer.width / SCRATCH, layer.height / SCRATCH ); }
						this.#draw( meshes.color, layer.color );

					}
					this.#draw( meshes.state, layer.state );

				}

				layer.stamps ++;
				this.total ++;

			}

			q.splice( 0, n );
			left -= n;
			layer.mipsDirty = 3;

		}

		if ( touched ) { r.setRenderTarget( prev ); r.autoClear = auto; }

	}

	#draw( mesh, target ) {

		this.scene.add( mesh );
		this.renderer.setRenderTarget( target );
		this.renderer.render( this.scene, this.camera );
		this.scene.remove( mesh );

	}

	stats() {

		let bytes = 0, queued = 0;
		for ( const l of this.layers ) { bytes += l.bytes; queued += l.queue.length; }
		return { layers: this.layers.length, bytes, queued, drips: this.drips.length, stamps: this.total, dropped: this.dropped };

	}

}
