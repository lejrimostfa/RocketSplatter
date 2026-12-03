# Elements mode: plan

Status: 2026-12-03. Steps 1 to 3 done: `?elements` (key 6), in the temple.

## Goal

A creative deathmatch. Balls are limited, found in chests or taken from fallen players. Each colour of ball carries an element with its own effect on a body and on the floor. Teams fight to hold spawn points until the clock reaches zero. A map shows the territory live. The level has several floors.

## Rules decided

- No health bar. A player is out when 20 % of his body is painted. The HUD draws his body with the painted cells: one figure in outline, arms out, in a circle and a square. It shows for 3 s after each hit, not all the time.
- One ball paints about 5 % of the body. A hit on paint already there still counts 2 %. A mask hit counts 12 %.
- A dead player comes back at a spawn point.
- Balls are limited and nobody reloads. Reservoirs glow at eleven spots of the temple (`game/templeSpots.js`), one of them up the gallery's ramp. A body that walks over one takes it. Seven in ten hold 30 balls of plain pink paint, the others 5 frost, magma or bounce balls or 3 gravity balls. A taken spot fills again after 15 s, with a new draw (`sim/reservoirs.js`).
- Reservoirs stack on the body, six at most (`sim/ballStack.js`): the last one taken is fired first, the one under it comes back when it is empty. Two of the same kind in a row merge. A body comes in with 30 plain balls.
- No key chooses a ball. The HUD shows, bottom centre, how many balls are left of the colour being fired, in that colour, then the reservoirs waiting. The balls in the hopper take that colour and the hopper glows with it, on rivals too.
- A rival with nothing left walks to the nearest reservoir.
- A body that is out lets go of his reservoirs. They lie in a ring where he fell, smaller than the others, for 30 s, and do not come back.
- Water washes the shins and puts a fire out.
- Two teams of three: you and two allies in green, three rivals in red. Home starts in the baths, the rivals in the gallery (`game/templePoints.js`).
- Five points, A to E: one in each hall, three along the corridor. A body alone on a point for 5 s takes it for his team. Two teams on it: nothing moves. The holder alone on it clears a rival's progress (`sim/capture.js`).
- Score: one point per held point and per second, five for a rival put out. The team with the most at the end of the five minutes wins.
- A base cannot be taken. A body that was out comes back at the point of his team nearest to where he fell, or at his base, with no rival within 10 m.
- The map, top left, shows the temple from above. The floor takes the colour of the team that holds the nearest point by foot. It shows the points, you and your allies, not the rivals (`game/territoryMap.js`, `game/territoryCells.js`).
- A bot that sees nobody walks to a point his team does not hold. A team splits over two points (`levels/runtime/elementsCapture.js`).

## Elements

| Ball | On a body | On the floor | Mix |
|---|---|---|---|
| Frost (1) | frozen 2 s, then slowed 3 s. A hit on ice counts double | ice, slippery, 25 s | on magma: steam, both gone |
| Magma (2) | burns 5 s, the stain grows | a pool that paints the legs, 20 s | on ice: steam, both gone |
| Bounce (3) | thrown along the ball's way, further when frozen | a pad that throws a body 2.8 m up, 25 s | |
| Gravity (4) | gravity inverted 6 s: he falls to the ceiling and walks there head down. A second gravity ball turns him back at once | a column 20 s: gravity is inverted inside it, and a body that walks out of it falls back | |

Gravity inverted is real in the simulation: the mover steps in a mirrored world (`sim/mirrorWorld.js`, `movement.js` invert) where the ceiling is the floor. The temple's halls are 22 to 44 m high, so there the ceiling is a level 8 m up. The corridor and the vestibule use their own.

Planned next: glue (yellow: no jump, a wall becomes climbable), ink (black: marked on the map, silent puddle), soap (washes, exists in SPLAT!).

## Steps

1. Done. Three elements, the painted body, the floor patches, the HUD, in the temple. Code: `sim/elements.js`, `sim/bodyPaint.js`, `sim/rulesPaint.js`, `sim/groundEffects.js`, `game/elementGround.js`, `game/elementBursts.js`, `game/elementHud.js`, `game/bodyChart.js`, `levels/runtime/elements.js`.
2. Done: limited balls from reservoirs in the level, and a fallen player drops his.
3. Done: five points to capture, the score, the bases, the live map, two teams of three. Code: `sim/capture.js`, `game/templePoints.js`, `game/captureView.js`, `game/territoryMap.js`, `game/territoryCells.js`, `levels/runtime/elementsCapture.js`.
4. A level with several floors, and bots that route between floors.

## Not done yet in step 1

- Rivals do not go for a reservoir before they are empty, and do not choose a colour.
- The rivals do not avoid magma or ice. They change ball at random.
- Frost on water gives ice to slip on, not a raised bridge.
- Balls do not bounce off a bounce pad.
- The 8 m level a body stands on in the halls is not drawn. A rival on the ceiling was not checked by eye from the floor.
- The rivals do not know they are head down: they walk and aim as on the floor.
