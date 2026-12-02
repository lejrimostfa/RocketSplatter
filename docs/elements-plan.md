# Elements mode: plan

Status: 2026-12-02. Step 1 done: `?elements` (key 6), in the temple.

## Goal

A creative deathmatch. Balls are limited, found in chests or taken from fallen players. Each colour of ball carries an element with its own effect on a body and on the floor. Teams fight to hold spawn points until the clock reaches zero. A map shows the territory live. The level has several floors.

## Rules decided

- No health bar. A player is out when 20 % of his body is painted. The HUD draws his body, front and back, with the painted cells.
- One ball paints about 5 % of the body. A hit on paint already there still counts 2 %. A mask hit counts 12 %.
- A dead player comes back at a spawn point.
- A marker fires plain pink paint. Special balls are rare: two of each per life for now, armed with 1, 2, 3 (the same key again goes back to paint). The HUD shows the colour of the next shot by the aim dot, and the stock.
- Water washes the shins and puts a fire out.

## Elements

| Ball | On a body | On the floor | Mix |
|---|---|---|---|
| Frost (1) | frozen 2 s, then slowed 3 s. A hit on ice counts double | ice, slippery, 25 s | on magma: steam, both gone |
| Magma (2) | burns 5 s, the stain grows | a pool that paints the legs, 20 s | on ice: steam, both gone |
| Bounce (3) | thrown along the ball's way, further when frozen | a pad that throws a body 2.8 m up, 25 s | |

Planned next: glue (yellow: no jump, a wall becomes climbable), ink (black: marked on the map, silent puddle), soap (washes, exists in SPLAT!).

## Steps

1. Done. Three elements, the painted body, the floor patches, the HUD, in the temple. Code: `sim/elements.js`, `sim/bodyPaint.js`, `sim/rulesPaint.js`, `sim/groundEffects.js`, `game/elementGround.js`, `game/elementBursts.js`, `game/elementHud.js`, `game/bodyChart.js`, `levels/runtime/elements.js`.
2. Limited balls: a stock per colour, chests, loot on fallen players, a weak plain ball that refills.
3. Spawn points to capture (stand 5 s on one, alone), one point per held spawn and per second, a base per team that cannot be taken, the live map. Two teams of three.
4. A level with several floors, and bots that route between floors.

## Not done yet in step 1

- Plain paint is not limited: the usual hopper and pods. Special balls only come back at a respawn.
- One player against two rivals, not three against three.
- The rivals do not avoid magma or ice. They change ball at random.
- Frost on water gives ice to slip on, not a raised bridge.
- Balls do not bounce off a bounce pad.
