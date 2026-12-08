# Living levels: plan

Status: 2026-12-02. Steps 0 to 5 done: the level registry, the block kit, the nav grid, the supermarket blockout (`?supermarket`, key 5), its points mode with respawn and cell, its staff who catch shooters, its shoppers who panic, and goods that fall off the shelves. Step 6 (the user's play test) is next.

## Goal

Six new levels for RocketSplatter. Each one is a populated place that reacts to the fight.

- Players and bots shoot each other, each for himself.
- Props break and spill under fire.
- Civilians panic and take refuge nearby: behind a shelf, a counter or a car, never off the level.
- Staff chase the shooters. A caught shooter goes to a cell for a few seconds. In the cell he cannot score.

Levels, in build order:

| # | Level | Cover | Civilians | Staff | Cell | Twist |
|---|---|---|---|---|---|---|
| 1 | Supermarket | aisles of shelves, tills, pallets | shoppers | shop staff | stock room | products burst and fall |
| 2 | High school | corridors, lockers, desks | students | teachers | detention room | doors, two floors |
| 3 | LA street | parked cars, stalls, bus stop | pedestrians | police | police van | long sight lines, traffic later |
| 4 | Football pitch, live match | dugouts, ad boards, goals | 22 players and the ball | stewards | changing room | the match goes on around the fight |
| 5 | Private yacht | decks, loungers, bar | guests | crew | the brig | three decks, fall in the water |
| 6 | Mountain village | houses, fountain, wood piles | villagers | gendarmes | town hall cellar | slopes, reuses SPLAT! pieces |

The supermarket comes first because it needs every system: breakable props, crowd, staff, cell. The others then add one twist each.

## What we already have

| Need | Existing code | Gap |
|---|---|---|
| A site as data (ground, colliders, spawns) | `field.js` `useSite`, `village.js`, `temple.js` | the site is chosen by an `if` chain in `field.js` and about 30 `mode ===` branches in `main.js` |
| Cover drawn and painted | `propColliders.js`, `props.js`, `geo/roundedAtlasBox.js` | only bunker, wall, panel, target kinds |
| Bots that fight | `ai/bot.js` and its modules | no idea of staff or cells |
| Bots that route round walls | `ai/waypoints.js` (temple) | the graph is written by hand |
| A guard who sees, chases and catches | `ai/warden.js` (mayor, cop) | one target only, the child |
| A catch and its penalty | `splat.js` (taken home, pods confiscated) | built for one child, SPLAT! only |
| Hearing shots | `ai/hearing.js`, `ai/soundLog.js` | bots only |
| Hits and eliminations | `sim/rules.js` | one hit and out, by round. No score, no respawn, no cell |
| Paint on anything | `paint/`, `painter` | about 4 to 16 MB per paintable: hundreds of shelves cannot each have their own layer |

So most of the hard parts exist. The work is plumbing, plus four new systems.

## Design

### 1. Levels as data, one folder each

```
src/levels/
  registry.js           id -> level definition
  kit.js                block kinds: shelf, counter, car, locker, desk, wall, door...
  build.js              level definition -> colliders, props, nav, zones
  navGrid.js            waypoint graph made from the blocks (no hand work)
  supermarket/level.js
  school/level.js
  ...
```

A level definition is plain data, no three.js, so the simulation and the tests read it:

```js
export default {
  id: 'supermarket', name: 'Supermarket',
  bounds: { halfX: 18, halfZ: 24 }, ground: { y: 0, surface: 'tile' },
  blocks: [ aisle( 'A1', { x: -10, z: 0, length: 16, facing: 'x' } ), till( 'T1', ... ), ... ],
  zones: {
    spawns: [ ... ], cell: { box: ..., door: ..., seconds: 8 },
    exits: [ ... ], civilianSpawns: [ ... ], staffPosts: [ ... ],
  },
  civilians: { count: 30, kind: 'shopper' },
  staff: { count: 4, kind: 'clerk', routes: 'auto' },
  look: 'indoorNeon',
};
```

Blocks are simple boxes and cylinders with a kind. The kit turns a kind into colliders and drawn pieces. Every box goes through `createRoundedAtlasBox` (the Infinitex edge rule, `tests/geo/edges.test.js`).

The waypoint graph is made from the blocks: a grid of standable points, linked where `waypoints.walkable` passes, then thinned. So a new level needs no hand-written nav.

### 2. One code path for every level in `main.js`

`main.js` (586 lines) branches on `mode` for the village and the temple. Six more levels cannot go there. Step 0 moves the site choice to the registry. The field, the range, the village and the temple become entries too, so nothing is special-cased. `main.js` asks the level for its hooks: `build`, `update( dt )`, `dispose`. This is a refactor with a ripple effect on every mode. So it comes first, alone, with the four existing modes checked before and after.

### 3. Score mode with respawn and a cell

`rules.js` stays the authority. A new ruleset config, `scoring: 'points'`:

- a timed match, 5 minutes;
- a valid hit gives the shooter 1 point, the victim respawns after 3 s;
- a jailed player cannot score: his hits do not count, and he cannot leave the cell until the timer ends;
- a player in the cell cannot be hit.

New bus events: `scoreUpdated { playerId, score }`, `playerJailed { playerId, byId, seconds }`, `playerReleased { playerId }`, `playerRespawned { playerId, point }`.

### 4. Staff: the warden with several targets

`warden.js` follows one child. Staff follow any shooter. The change is in what it is fed:

- each frame it gets the list of combatants (players and bots), not one child;
- the gauge fills only for a combatant seen firing, or holding a marker within 4 m;
- alert chases the one with the fullest gauge; catch emits `playerCaught`, the level sends him to the cell (`playerJailed`).

Staff are full player bodies, like the cop: 3 to 5 per level. Bots learn one thing: a staff member in alert near them makes them flee and break line, like a rival with a firing solution.

### 5. Civilians: a cheap crowd

A full player body costs a mannequin, IK and a paint layer. Thirty of them would not hold the frame. So civilians are a separate, light system:

- `crowd.js`, pure: agents with position, speed and a state: `wander`, `panic`, `flee`, `hide`, `calm`. Steering on the level's nav graph, separation from each other, avoidance of players.
- Panic spreads from heard shots and impacts (same ranges as `hearing.js`) and from seeing a panicked neighbour.
- `flee` runs to the nearest exit away from the noise, `hide` crouches behind the nearest tall block. After 20 s of quiet they calm down and walk again.
- Drawn as instanced block figures (body, head, a colour per role): one draw call for the whole crowd. Real characters can replace them later, level by level.
- A hit civilian gets a paint mark on a shared small atlas, cries, and runs. It costs the shooter a point and fills every staff gauge for him. (To confirm, see open questions.)

### 6. Breakable props: products that burst and fall

Shelves are static colliders. The products on them are not colliders: they are instanced small boxes and cylinders drawn on the shelf boards.

- a ball impact on a shelf finds the products within 30 cm;
- those become debris: a simple ballistic body with spin, a bounce on the floor, then rest (`debris.js`, pure, unit tested);
- a burst product leaves a splat of its own colour on the floor (the ground paint layer already does this);
- a level holds at most about 300 loose debris. The oldest freeze in place.

Bus: `propBroken { colliderId, point, kind, count }`. Civilians hear it as an impact.

The same system serves every level: bottles at the yacht bar, books in the school, fruit on the LA stalls.

### 7. Paint budget

One paint layer per object does not scale to a shop. So:

- repeated modules (a shelf unit, a locker) share one atlas per module type, and each instance paints its own region of it, at a coarser texel (8 to 10 mm);
- floors and big walls keep their own layers;
- the level states its budget, and `build.js` checks it against 128 MB.

### 8. Look of the blockout

Block levels first, no art. The blocks take flat colours per kind (shelves grey, products bright, staff in uniform colour), lit by the game's own light and the bodycam post. Indoor levels need an indoor light preset: ceiling panels, no sky. Art passes come later, level by level, once the play is right.

## Build order

| Step | Content | Done when |
|---|---|---|
| 0 | Level registry, `main.js` and `field.js` on one code path | done 2026-12-02: the four modes give the same colliders, paint layers, bot paths and events after 6 s as before; tests pass |
| 1 | Kit, builder, nav grid, supermarket blockout | done 2026-12-02: in 40 s headless, two bots walk from the back down the aisles, round the shelves, and eliminate a player standing in the entrance |
| 2 | Score mode, respawn, cell | done 2026-12-02: in 60 s headless a rival scored 2, both victims came back; a player sent to the cell stood in it, could not fire, came out by its door after 5 s |
| 3 | Staff on the warden, catch to cell | done 2026-12-02: in 90 s headless the staff caught bots and sent them to the cell, a chased bot ran; a player firing in front of the guard was caught in 3 s |
| 4 | Crowd | done 2026-12-02: 30 shoppers wander; 3.5 s after shots into a shelf 17 flee and 10 hide; in 15 s most are out; a shopper hit costs a point and sets the three staff on the shooter |
| 5 | Breakable products | done 2026-12-02: a ball on a shelf knocks off the packs within 24 cm on its side; they fly out, bounce, lie flat in the aisle; about a third leave a splat of their colour |
| 6 | Play test by the user, tuning | numbers from a real session |
| 7 | School, LA street, pitch, yacht, village | one level per step, each with its twist |

Steps 0 to 5 are the shared systems. Once they exist, a new level is mostly one data file plus its twist.

### Step 1 as built

- `src/levels/kit.js`: block kinds (wall, glass front, pillar, shelf, till, freezer, pallet, deli) and `blockCollider`. Colliders have kind `block` and keep the kit kind as `block`.
- `src/levels/navGrid.js`: the waypoint graph from the blocks. A grid through a point the level gives, at half the aisle pitch, so every aisle has nodes. About 380 nodes in the supermarket: graph and 50 routes in under 0.7 s.
- `src/levels/blocks.js`: one rounded box and one paint layer per block. Shelves show rows of products in the shader.
- `src/levels/supermarket/site.js`: 32 x 44 m, seven aisles, freezers, tills, deli. `src/levels/runtime/supermarket.js`: the tiled floor and the blocks.
- Paint: 38 layers, 386 MB (the temple: 80 layers, 444 MB).
- Not done yet: no roof and no indoor light (the sun comes in over the walls), the photographed sky shows grass below the horizon from above, no shoppers or staff.

### Step 2 as built

- `src/sim/rulesPoints.js`, called by `rules.js` when `scoring: 'points'`: a point per valid hit, the victim back after 3 s, the cell (8 s by default). A jailed player cannot be hit and his hits do not count (`victimJailed`, `shooterJailed`). The match ends on time with the best score. Unit tested (`tests/sim/rulesPoints.test.js`).
- Bus: `scoreUpdated`, `playerRespawned`, `playerJailed`, `playerReleased`, and once a second `respawnClock`, `cellClock`, `matchClock`.
- `main.js`: `side` is who fights whom (`teams: 'ffa'` in the registry), `team` only dresses the body. A respawn takes the spawn farthest from the others. The cell is a zone of the site (`zones.cell`: places inside and a door); a jailed player is put inside, cannot fire, and the bots ignore him.
- Nobody sends players to the cell yet: the staff do in step 3. `game.jail( id, seconds )` does it by hand.
- The HUD: scores and the time left at the top right, a banner with the countdown when out or in the cell.

### Step 3 as built

- `src/levels/staff.js`, generic: a level lists its crew in its site (`zones.staff`: id, name, round). Each is a full body (team `staff`: orange top, dark trousers, no marker) with the SPLAT! sentry's brain (`ai/warden.js`) on the level's nav graph, and the "?" or "!" over the head.
- The warden follows one target, so the staff module picks it each frame: whoever fired in the last 8 s, or fired this round and stands within 3 m. A player who never fired is left alone, so nobody is caught fresh from a spawn. A staff member keeps his target while he is suspicious, checking, alert or searching.
- He hears every shot (22 m) and every breaking ball (9 m). A ball on him sets him on its shooter at once. A catch is `rules.jail( id, 8, staffId )`.
- A bot chased by an alert staff member within 10 m sprints to the spot farthest from him, round the shelves, and holds its fire.
- The supermarket has three: the security guard (front), the floor manager (cross aisle, east lane, back), the clerk (back aisle, behind the freezers).
- Done 2026-12-05: the staff's hands are empty (`mannequin.js`, pose option `unarmed`: the arms hang and swing, the marker is no hit capsule). They are targets: a ball that breaks on one stops him for 3 s (`stunTime`), he sees and catches nobody, the others come (`alarm`). Since 2026-12-06 he is worth no point (`hitPoints: 0`): the user found the staff paid better than the rivals. Bus: `staffHit`. `stunTime: 0` (the training course) makes them no targets.

### Step 4 as built

- `src/levels/crowd.js`, pure: civilians walk node to node on the nav graph, so never through a block. A shot within 20 m, a ball breaking within 6 m, or a frightened neighbour within 4 m (after 0.3 to 1 s) panics them. About two in three run to a refuge within 18 m of walking, away from the noise and not taken by another (since 2026-12-05: nobody leaves the level); the others go down one distance map to every node beside a tall block, and crouch there. After 20 s of quiet they all stand up and walk again. Pushes keep them apart, with a step to the right so two who meet head on pass. 0.01 ms per update for 30.
- `src/levels/crowdView.js`: block people, a rounded body and a head, two instanced meshes. A hit tints the shirt toward the paint.
- `src/levels/life.js`: staff and crowd from the site's zones, one call from `main.js`. Each civilian is one hit capsule in the world. A ball that breaks on one: `civilianHit`, a point off (`rules.penalize`), and every staff member searches for the shooter (`staff.alarm`).
- The supermarket: 30 shoppers, the front door and an emergency exit at the back, east.
- Done 2026-12-05: each civilian has a paint layer of 256 texels a side at 8 mm (1 MB, 26 MB for thirty) on his model's rest surface, taken once per model (`villagerPaint.js` `captureRest`, `crowdBodies.js`). They are made at the load: the first hit builds no shader. A civilian hit cries out; one who takes fright screams, half of those who could, never two within 0.35 s (`life.js`, bus `civilianScreamed`, `audio/voicesMove.js` `scream`).

### Step 5 as built

Since 2026-12-05 a shelf is an open rack (`levels/rack.js`): no box is drawn, a ball passes between its boards and its packs, and a pack struck from the front crosses to the next aisle. What follows describes the goods themselves, which did not change.

- `src/levels/products.js`, pure: 4859 packs on the 14 shelves, seeded widths, heights and colours, standing 1 cm proud of each long face. `burst()` knocks off the packs within 24 cm of a ball that broke on a shelf, on its side only, pushed out of the face with spin. `step()` flies, bounces and lays them flat on the floor; at most 300 move at once. A new round puts them all back.
- `src/levels/productsView.js`: one instanced box per pack, one draw call, a paler label band. Only the packs that fell are moved each frame.
- The shelves' shader now draws only the dark back and the boards (`levels/blocks.js`).
- A spill is a splat stamped straight into the floor's paint layer (`marks.stampImpact`), not a bus event, so it scores nothing and frightens nobody. The ball itself already frightens the shoppers.
- The supermarket's runtime wires it: no change to `main.js`. Bus: `propBroken { colliderId, point, kind: 'products', count }`.
- Done 2026-12-05 (`productsFloor.js`): a pack on the floor has a hit capsule in the world (the newest 400), so a ball breaks on it, paints it and knocks it along. A body that walks into the packs kicks them along: players, bots, staff, shoppers. It is not stopped by them: they are 10 to 30 cm, and the nav is not rebuilt for them. The packs a ball knocks off take its colour as an instance tint. Packs that strike the floor emit `goodsFell`, and the audio plays a clatter there.

### Shelves that go over (user, 2026-12-05)

- `levels/topple.js`, pure: the 14 runs, each of three pieces. `push( run, dir, by )` sends one over about the foot of its far face, flat in 1.15 s. A run is 2.2 m high and an aisle 2.5 m wide: past 1.15 rad it knocks the next run of its row (a reach of 0.35 m makes up the 0.3 m its fall does not cover), which falls the same way. Down, a run is one slab 2.2 x 0.9 x 8 m, vaultable and walkable; its colliders are changed in place and come back as they were when it is raised.
- Since 2026-12-06 (the user's idea): the runs stand closer, 2 m apart on a 2.9 m pitch, eight a row (16 runs). A run pushed over comes to rest on the next one, 65 degrees from upright, and knocks nothing over. Under it the room is 0.54 to 0.92 m along the face it rests on: too low to crouch, so the aisle is crawled. Its colliders are two boxes: the run where nothing passes, and the rest above the crawl. A body under it when it lands is put down flat in that room (`mover.lieDown`). If the run it rests on goes over, it goes on to the floor. The last run of a row has nothing to rest on and falls flat as before. The nav grid is 1.45 m across (half the pitch) and 1.7 m along, the rows the doors stand on (`navGrid.js` takes `step: { x, z }`). The training stand `push` has one run now, which falls flat.
- `levels/toppleWire.js`: who pushes (the player by a run at it or a lean, a bot onto a rival in the next aisle), the goods thrown (`products.spill`), the parts drawn turning (`dress.js` `pose`), the bodies put on top at the landing, the bus (`shelfToppled`, `shelfLanded`, `shelfRaised`, `shelfRestocked`).
- `levels/toppleJobs.js`: the staff. The nearest member on his round takes a run that lies, stands at its end in the cross aisle, lifts it in 2.5 s, then restores one pack every 0.3 s (`products.restore`), two members at most per run. His brain is held in its check while calm, and still sees and hears.
- The shoppers: `crowd.js` `setBlocked` keeps them off the nodes where a run lies.
- The training course's stand `push` uses the same wire, for its own two runs only.
- The runs are 0.9 m deep since 2026-12-05 (they were 1.2 m: too wide, said the user), as a real two-sided gondola. The aisles went from 2.2 to 2.5 m. Half as deep (0.6 m) would need the rows brought closer for the dominoes to hold: not chosen.
- Not done: no nav change for the bots and the staff, no point for a rival under a run, no lifting clip.

### The people as people (user, 2026-12-03)

- The supermarket's people are drawn with the Meshy bodies made for the village (`public/characters`). No new asset.
- Staff (`site.js` `model`): the security guard is `policeman`, the floor manager `mayor`, the clerk `clerk`. Each is a `createVillagerBody` over his hidden mannequin, as the village's mayor: the mannequin still gives the hit capsules, paint lands on the person (`staff.js` `makeLook`, `main.js`).
- Shoppers (`site.js` `crowd.models`): seven bodies for the 30 (`shopper`, `socialite`, `oldman`, `neighbour`, `jogger`, `kid`, `postman`), drawn by `crowdBodies.js`. Walk and Run follow the real speed. At a pause the shopper picks, the lady phones. A hit tints the body. With no model loaded the block people of `crowdView.js` come back.
- `levels/lifeModels.js` loads what the zones name. A level without `model` or `models` loads nothing and looks as before (the training course's guards).
- Cost, headless at 1280 x 720: 16.9 to 18.6 ms a frame, 197 to 219 draw calls, 0.96 to 1.23 M triangles.
- A hiding shopper crouches: each of the seven bodies has a `Crouch` clip, the library's `Crouch_Idle_Loop` (UAL1) retargeted on its Meshy rig by `assets/generated/npc_export.py` (free; run with `NPC_ASSETS` set to the checkout's `assets/generated`). Squeeze check, share of crushed edges: 0.6 to 1.7 % in the crouch against 0.1 to 0.2 % in the walk, looked at in the game on each body. A body without the clip is still lowered by scale.

### The blocks dressed in code (user, 2026-12-03)

- No new asset and no change to a collider: the blocks still stop bodies and balls and take the paint. The dress is drawn on top.
- `levels/dress.js` (called by `blocks.js`, so every block level has it): a ladder is two rails and rungs, a wheel is a tyre and a hub, a shelf has a board and a price rail under each row, a till has a belt, a screen and a card reader, a freezer and the deli have a rim and a plinth, a pallet shows its wooden pallet and two straps, a car has bumpers and mirrors. One instanced box and one instanced cylinder: two draw calls.
- `blocks.js` look `car`: windows between pillars, a windscreen at each end, head and tail lights, painted on the block. Kit kinds with `bare` (ladder, wheel) get no box.
- `productsView.js`: cartons, cans and bottles, one shape per row of a shelf side, each with a label. On its shelf a pack is drawn 7 cm proud of its place in the data, on the board. Three draw calls.
- Cost, headless at 1280 x 720: 18.6 to 17.6 ms a frame (within the noise), 219 to 217 draw calls, 1.23 to 1.58 M triangles.
- Done 2026-12-05: the cars, the truck, the containers, the facade and the fence are meshes built by code in Blender (`assets/generated/supermarket_yard/build/build.py`, `levels/models.js`). The block keeps the collider; the model is drawn and takes the paint.

### Shoppers keep off the blocks

A shopper walks node to node, in a straight line. Others push him, and he takes a node as reached from 0.35 m short of it. Both put him off his link, and the straight way to his next node could then cross a block: one went through the glass front beside the entrance. Now, off his link, the way is tested with the nav's `walkable`, from the ground's height (under the air duct the test started on the duct's top). Where a block stands in it he walks back to the nearest node he can reach and stands on it. A node with no link is nobody's place. Bots and staff were measured too: their movers collide, and none came within 0.22 m of a block in four minutes of play. A bot seen through a wall is on a hidden route: a window's sill, a shelf's crawl bay.

## Routes: several ways from A to B (user, 2026-12-02)

Every level must offer several ways between two points, of different kinds. Built so far (2026-12-02): the roof with its light, and the crawl bays. The rest is the design.

Built:
- The roof (`kit.js` `roof`, `at`: a block's underside above the floor): four slabs at 3.5 m, three skylights 1.6 m wide over the 2nd, 4th and 6th aisles. No paint layer, no cover for the bots. Under it: a glowing strip over each other aisle and one ambient fill (`runtime/supermarket.js`). No real light per strip.
- Crawl bays (`kit.js` `shelfRun`): each of the 14 runs of shelves is two shelves and a `shelfTop`, a walkable layer that leaves 0.54 m free (the runs are 2.2 m tall, above a standing eye, with five shelves). A prone body crosses the run there; a crouched one, the staff and the shoppers do not. A sneaking bot crawls through. They alternate north and south of the runs' middle. One in two is full: packs stand on the floor in both mouths, and a crawling body pushes them out of its way (`products.shove`). The HUD's own hint ("Hold C: lie down to crawl under") shows in front of one.
- The staff cannot see or catch a player lying in a bay: the top of the bay hides him.
- Walls with openings (`kit.js` `wallAlong`): a door is a gap under a lintel, a window adds a sill 1 m high that a body vaults with Space, both ways. The plain nav refuses a window, so the staff and the shoppers never go through one. A sneaking bot vaults it (Routes, hidden links).
- Two ways round the shop, behind its side walls. The level is now 40 x 44 m. West: the staff corridor, three doors and a window. East: the front office, the toilets with five stalls, and the storage, in a row with a door from one to the next, three doors and a window to the shop. Doors stand on rows of the nav grid: routes, staff rounds and shoppers go through them (462 nodes, graph built in 0.8 s).
- The outside, inside a fence 48 x 76 m. South, the car park: 23 cars in two rows, each 0.5 m off the ground on four wheels, so a prone body passes under (`kit.js` `car`). The entrance is a door in the glass front. North, the delivery yard: a truck a crouched body passes under, two containers, pallets, and two back doors (the staff corridor's, the storage's). An alley on each side joins the car park to the yard, with a window on each (the corridor's, the toilets'). Asphalt outdoors, tiles indoors.
- Nav for the bigger level (`navGrid.js`): outdoors one grid point in two, with longer links; a node in each outer door, which stands between two rows. 603 nodes. The all-pairs table of `ai/waypoints.js` is now flat typed arrays with the same sums.
- Paint: 145 layers, 435 MB, after lowering the resolution of cars, fence and small pieces (583 MB before).
- The air duct (`kit.js` `duct`, `landing`): a trunk over the cross aisle, 34 m, from the staff corridor to the toilets, through both side walls (a `vent` opening, or a door with a higher top). Its floor is at 2.2 m, level with the tops of the shelves, with 0.55 m free inside: prone only. A landing 2.5 m long at each end, with a ladder: one in the corridor, one in a stall of the toilets. Guards keep a body from sliding off a landing. Three grilles are holes in the floor, over the 1st, 4th and 7th aisles: a body crawling over one drops into the aisle. One way: nobody climbs back through a grille.
- The roof is now at 4.2 m: a body steps off a ladder standing, so a landing at 2.2 m needs 1.8 m over it.
- Verticality, built 2026-12-08. The roof is walkable (`roof` is `walkable` and `offNav`, so the bots' nav never starts a march up there). A ladder against the back wall in the yard at x 8.4, its head on a steel step over the facade's coping. A hatch in the roof over the 5th aisle opens on a shaft down to the duct (`duct()` `shafts`): 1.2 m along the duct, 2 m of room, a ladder from its floor to 0.9 m over the roof, the lid lying open beside the hole. The skylights are panes (`skylight`, 2 m each): walkable, seen through, broken by a ball or a landing (`levels/skylights.js`). Vents in the duct's floor over the 2nd, 6th and 8th aisles, and under the shaft (`ductVent`, `duct()` `vents`): a frame and flat bars along the duct 20 cm apart. A prone body looks and fires down through one; about six balls in seven go between the bars. One way down from the roof by glass, two ways between the roof and the duct.
- `navGrid.js`: grid nodes carry their ground height. Without it a march started from the highest layer at that point, the top of the duct, and the links under the duct were lost.
- Fixed on the way: once it was quiet, a shopper still running frightened those who had calmed down, and the panic started again with no noise. Fear now spreads only while the noise is recent.

### The rule

Three families of route. Every pair of key points (spawns, the cell's door, the tills, the back) has at least one of each.

| Family | Examples | Speed | Seen by | Staff follow? |
|---|---|---|---|---|
| Open | aisles, staff corridors, behind the tills | fast | everyone | yes |
| Flank | outside by the car park and the depot, the toilets, windows | medium, longer | few | yes, on foot only |
| Hidden | air ducts, through a shelf, under cars | slow (prone or crouched) | nobody | no |

So the hidden routes are the answer to the staff: they never crawl, never climb. A shooter with the guard after him dives under a shelf or up a ladder. That gives the cell mechanic a counter play.

### What the engine already does

- Layers: a body walks on a `walkable` top and passes under one, with the headroom deciding crouch or prone (`sim/moveSupport.js`). The village pipe and its culvert are this.
- Ladders (`ladder` colliders, `sim/moveLadder.js`).
- A car raised off the ground that a prone body passes under (the mayor's 4x4).
- Vault over anything under 1.25 m.
- The goods of step 5 fall when told to (`products.burst`).

### New kit pieces

| Piece | Made of | Posture | Notes |
|---|---|---|---|
| `duct` | a walkable floor slab at 2.6 m, two side walls, a top, 0.55 m free inside | prone | hangs under the roof, so the roof comes with it |
| `ductLadder` | a ladder to a duct's open end | climb | in the stock room, the toilets, the depot |
| `grille` | a hole in a duct's floor | drop | over an aisle: drop behind a rival. One way |
| `crawlBay` | a shelf whose lowest bay is a tunnel, 0.5 m high | prone | empty, or full: crawling in pushes the packs out the other side (`products.burst` along the body) |
| `window` | a wall with an opening, sill at 1.0 m | vault | shop to car park, toilets to outside |
| `door` | a gap in a wall, always open at first | walk | corridors, toilets, depot |
| `car` | a raised box, 0.45 m free under it | prone under, vault over the bonnet | rows of them in the car park |
| `tillGap` | the space between a till and its neighbour | crouch | already there: tills are 0.9 m, a crouched body is hidden behind |

### The supermarket, extended

Bounds grew from 32 x 44 m to 48 x 76 m.

- South: the car park, three rows of cars. Under the cars, between them, or along the wall.
- North: the depot, with pallets and a loading door into the back corridor.
- West: a staff corridor along the whole shop (built). Later a door to the depot.
- East: office, toilets, storage (built). Later: a stall with a ladder to the duct, a window on the outside.
- Ducts: one trunk above the cross aisle, three grilles, entries in the corridor and the toilets (built). Later: branches along aisles, an entry from the storage.
- Shelves: one crawl bay per run, not facing each other, so a crossing zigzags.
- A roof, with skylights and ceiling lights: the ducts need it, and it fixes the open sky.

### Who uses what

- The player: everything.
- Bots: open and flank routes at first (they never go prone or climb today). Later: crawl bays and ladders, as a route cost in the nav.
- Staff: on foot only, never outside the shop and its corridor. They wait at a duct's exits when they saw the shooter go in (later).
- Shoppers: the shop floor, and the car park when the refuge nearest is behind a car. They stay in sight until calm.

### Nav

- The grid stays for the ground floor, over the larger bounds. About 1100 nodes at the current step is too many for the all-pairs table (`ai/waypoints.js`): use a 2 x coarser grid outdoors, or plan with A* on demand.
- Ducts and crawl bays are hand-flagged links with a posture (`prone`, `climb`, `drop`), added to the graph when bots learn them.
- Done 2026-12-03 (`ai/hiddenRoutes.js`, `ai/botRoutes.js`, `supermarket/site.js` `HIDDEN`). A hidden route is a link with an act: `prone` (crawl, and fall where the end is lower), `vault` (a window's sill), `ladder`. The supermarket has 42: the 14 crawl bays, the 4 windows, under each of the 22 cars, and the duct from each ladder to the first grille on its way. The plain routes do not change: the staff and the shoppers never take a hidden link. A bot takes them when it sneaks: one run in two (`botParams.js` `sneakChance`), and always while the staff chase it. The hidden links count shorter than they are (bay 0.6, window 0.5, duct 0.35, car 1), so a sneaking bot takes one that is near its way and does not walk across the shop for one. A crawl begun is always finished, whatever the bot wants next. Headless, 150 s of match: six crawls through shelves by the two bots, nobody stuck, 0 errors. A bot crawls at 0.8 m/s, so a crawling bot is an easy target for whoever sees it.
- Done 2026-12-05. A grille's hole took the whole width of the duct, so nobody crawled past one, the player neither. Each hole now leaves a ledge 0.47 m wide on its north side (`kit.js` `duct`, `ledge`): a body that hugs that side passes, one in the middle or on the south side, where the ladders bring it up, still falls. Three more hidden stretches from each ladder take a bot over to the ledge, along it and on to the middle grille. The staff: one who is after a player gone into a hide (`zones.hides`: the duct, its landings, and its five ways out) walks to a way out and waits there, looking round, 40 s at most (`staffWait.js`). Nearest first from where the player went in, one member each. He catches a player who drops in front of him.
- A test per level: from each key point to each other, count routes that share no link. Fail under three, or if a family is missing.

### Cost and order

1. Roof and indoor light: done.
2. Crawl bays and the push through full shelves: done.
3. Windows, doors, the corridor and the toilets: done. No window gives outside yet: there is no outside.
4. The outside: done. The ground's paint layer now covers 48 x 76 m at 4 to 5 cm a texel.
5. Ducts, ladders, grilles: done.
6. Bots on hidden routes: done. Staff waiting at exits: done 2026-12-05.

## Risks

- **Step 0 touches every mode.** Mitigation: capture each mode before (screenshot, event counts), compare after.
- **Frame time indoors.** Many blocks, a crowd, debris, and the bodycam post. Mitigation: instancing everywhere, a measured budget per step (`?stats`).
- **Shader compile time.** New materials add to the load. Mitigation: the blockout uses few materials, warmed behind the title as today.
- **Crowd through walls.** Agents steer on the graph. Mitigation: a cheap check against colliders per agent, unit tested.
- **Bots and staff together** may make the bots too weak or too passive. Mitigation: tuning after the user's play test.

## Decisions (user, 2026-12-02)

1. Scoring: points with respawn. A timed match, 1 point per valid hit, respawn after 3 s, no points while in the cell.
2. A hit on a civilian: the shooter loses 1 point and every staff member spots him at once.
3. Free for all: every player and bot is on his own team.
4. Step 0 is done in the main session (Opus), in a sibling worktree, each current mode checked before and after.

Still open: multiplayer is not started. These levels are planned for one human and bots. Real multiplayer later uses the same rules, which already run from the bus alone.

## Training course (`?training`, key 7)

Added 2026-12-03. A straight lane 8 m wide and 162 m long, cut in stands. Each stand teaches one thing and ends at a wall with a red gate. The gate opens when the stand is done. A stand done wrong sends the player back to its start. K skips a stand, N starts the course again.

The rule of the level: **a new feature of the game adds a stand.** A stand is one entry in `src/levels/training/stands.js`: a title, the text of the panel, its blocks (kit pieces), its rule, and its demo steps.

| File | What it holds |
|---|---|
| `levels/training/stands.js` | the stands as data, and `layoutCourse()` that lays them end to end |
| `levels/training/course.js` | the rules: current stand, done, failed, skip, reset. No three.js. Emits `standChanged`, `standCleared`, `standFailed`, `targetDown`, `courseFinished` |
| `levels/training/demo.js` | plays the course from the stands' demo steps |
| `levels/training/site.js` | the site: flat concrete, strips of another ground (turf under the slide) |
| `levels/runtime/training.js` | draws the blocks, sinks a gate or a board the course moved |
| `game/hud.js` | the panel, top left, from the course's events |

The course is also a test. `tests/levels/training.test.js` walks a real mover through every stand from the demo steps, and checks that a body walking straight on is stopped at every obstacle. So a change that breaks a move, or that lets an obstacle be walked through, fails a test.

Stands built (15, the yard added below), in order: run (30 m in 6.5 s), crouch (a low roof), crawl (under a car), through a shelf (a full crawl bay, the goods are pushed out), slide (under a bar, on turf), vault and climb (a window, a platform), ladder and duct (up, crawl, drop through a grille), trench (eyes under the banks), shoot (five boards), who to shoot, the ball drops (boards at 14, 30 and 46 m), lean out (only a ball fired while leaning counts), reload and wipe (R and V, both once), past the guard.

Who to shoot (asked by the user, 2026-12-03): seven cardboard cutouts with a picture drawn by the game (`levels/training/cutouts.js`, a canvas, no paid image). Four are armed and masked: targets. Two adults with raised open hands and a child with a balloon must be spared: a ball on one starts the stand again. The figures differ by shape, not by colour alone. Later, if wanted: real bodies in place of the cardboard, cutouts that rise by surprise, generated pictures (paid, to ask first).

Past the guard: a real staff body with the sentry's brain (`ai/warden.js`), from the site's zones, on a round of two stops where he looks toward the player for 3 s. `zones.staffParams.watchAll` makes him watch anybody, shot fired or not (`levels/staff.js`). Two crates 1.5 m high hide a crouched body. When his gauge is full (`staffNoticed` `sawChild`) the stand starts again and he goes back to his round. The demo waits for him: a demo step may carry `when( guard )`.

Added the same day, after the user's first play:

- **Firing line.** The four shooting stands have a yellow line across the lane (`line`, metres from the stand's start; `site.js` `LINES` paints it). A board only counts for a ball fired from behind it. A ball fired past it gives a hint and nothing else.
- **Through the yard** (stand 15). A wall with three ways in: a door the guard looks at from inside, a window to vault, a hole 0.6 m high to crawl through. Inside, a hut. The guard walks round it in four stops: he looks at the door for 3 s, then at the way out for 2 s. A crate behind the window and one behind the hole hide a crouched body. A screen before the door hides the start line. The demo goes by the hole, waits lying behind the crate, and runs along the wall when he leaves the far side of the hut. The notice of a guard only counts for the current stand's own guard (`staffId`).
- **Slide under a low passage** (`sim/moveSlide.js`). A slide goes flat under a block or a layer hung lower than it is, and ends lying down if it stops there. So a run and the slide key pass under a shelf's open bay.
- **No standing up under a hung block** (`sim/moveSupport.js` `hungOver`). The run key stood a crouched body up inside the low roof, and the push out threw it back to the entrance.
- **Paint on the floor.** The ground's paint layer was 1024 x 2048 whatever the ground's shape. On the lane a texel was 37 cm by 5 mm, so a splash came out stretched. `game/ground.js` now shares about two million texels by the ground's shape: 8192 x 256 here, 4.6 cm a texel.

Rules a stand can use (`course.js`): the line (default), `time`, `slide`, `head`, `targets` (with `lean`), `notes`, `guard`. A hint that restarts nothing is `standHint`. A new hook, `life( life )`, hands a runtime the level's staff.

Headless, in the real game: the demo does the 15 stands in 2 min 37 s, with real shots from behind the lines, a real reload and the two real guards, 0 errors, no stand done twice.

Found on the way: a slide on concrete carries under 2 m in play, so the slide stand has a strip of turf. A ladder needs a wall behind it (`sim/moveLadderFrame.js`).

Built 2026-12-05: a gun over the trench (a rule of the course: a body with its eyes over 1.3 m at a shot starts again), the stand Surprise (cutouts that rise on a seeded timer or when the body comes near, an armed one sometimes with an innocent one beside it), the stand Lob over a wall (a board 70 m on that only counts for a ball coming down), and a medal for the total time (gold 200 s, silver 260, bronze 340, none with a skipped stand). 17 stands.
