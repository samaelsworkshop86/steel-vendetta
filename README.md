# steel-vendetta

STEEL VENDETTA - original vehicular combat game for mobile. Babylon.js, phone-first. Two signed-off vehicles, one engine, GitHub is home.

Live test build: https://samaelsworkshop86.github.io/steel-vendetta/game/

## Project status

Engine test build. Two vehicles fight in Arena 1: the Desert Pickup (player / AI) and the Muscle Car (AI opponent). The build runs in the browser with no install. Round 19 added the typed pickup system described below. This is still a test build, not a finished game: there is no menu, campaign, progression, or multiplayer yet.

## Engine

- Babylon.js (`@babylonjs/core`) — 3D rendering, scene, camera, and lighting.
- The game is a static web build served by GitHub Pages from this repository.
- HUD, touch controls, minimap, and FPS counter are part of the test build.

## Directory map

```
game/                 Playable test build (engine, HUD, and game logic)
  index.html          Entry point for the live build
  lib/                Shared game libraries, including pickups/halo.js
  src/                Game source (vehicles, weapons, AI, HUD)
maps/
  arena-1/           Arena 1 map data and assets
pickups/
  src/pickups/        Typed pickup system (Round 19)
    types.ts          Pickup type definitions and ammo grants
    index.ts          Pickup registry / shared behaviour
    health.ts         Health pickup (+600 health)
    inventory.ts      Pickup inventory, consumption, and respawn
    manager.ts        Pickup spawning and lifecycle
    respawn.ts        Respawn timing (25 seconds)
    halo.ts           Shared pulsing halo
    effects.ts        Pickup / weapon effects
vehicles/             Vehicle definitions and assets (Desert Pickup, Muscle Car)
docs/                 Design and review notes
```

Note: the playable engine lives under `game/` in this repository; `maps/` and `vehicles/` are the top-level content folders.

## How to run the test build

1. Open the live build: https://samaelsworkshop86.github.io/steel-vendetta/game/
2. Wait for the arena to load. The battle starts in AI-vs-AI mode.
3. Tap **TAKE OVER** to drive, or tap **RELEASE** to hand control back to the AI.
4. Tap **RESTART** to start a new battle.
5. To run locally, serve the repository root (or the `game/` folder) with any static file server and open `game/index.html` in a browser.

## Controls

- Auto-acceleration: the vehicle drives forward automatically; there is no throttle button.
- LEFT / RIGHT: bottom-left steering buttons.
- MAIN GUN: big bottom-right button.
- REVERSE: bottom-right, below SECONDARY; hold it to reverse.
- SECONDARY: bottom-right, above REVERSE.
- SPECIAL: bottom-right, above SECONDARY — the three weapon buttons arc up the right edge in the order REVERSE → SECONDARY → SPECIAL.
- Health: top-left (vehicle name and health bar, out of 2000).
- Minimap: top-right (vehicles and pickups as coloured dots).
- FPS: top-center.
- TAKE OVER / RELEASE and RESTART: top-left, under the health bar.

## Pickups (Round 19)

All pickups share one pulsing halo (`game/lib/pickups/halo.js` / `pickups/src/pickups/halo.ts`), so the halo colour is the same family across types and the pickup's own shape and colour identify its type. The HUD shows the collected type as a label (for example, "SECONDARY 2 NAPALM ×2") with the remaining shot count. Collecting a pickup consumes it; it respawns after about 25 seconds (`RESPAWN_TIME = 25`, in `pickups/src/pickups/respawn.ts`). AI vehicles also collect and use pickups.

| Type | Visual identity | Effect | Shots granted | Respawn |
| --- | --- | --- | --- | --- |
| Standard missile | Grey/silver missile, red/white, "STANDARD MISSILE" label | Fires a standard missile from the vehicle | 5 | ~25 s |
| Homing missile | Yellow missile with fins, "HOMING MISSILE" label | Fires a missile that tracks the target | 3 | ~25 s |
| Power missile | Dark missile with a purple glow, "POWER MISSILE" label | Fires a high-damage power missile | 2 | ~25 s |
| Mine | Grey spiked mine, "MINE" label | Drops / deploys a mine | 2 | ~25 s |
| Napalm | Orange/red canister, "NAPALM" label | Fires a napalm round; splash and ground burn on impact | 2 | ~25 s |
| Health | Green cross / green halo (#39FF4A), "HEALTH" label | Restores health immediately on pickup | 1 use (+600 health) | ~25 s |

Pickup types and ammo grants are defined in `pickups/src/pickups/types.ts` (`STANDARD_MISSILE_AMMO = 5`, `HOMING_MISSILE_AMMO = 3`, `POWER_MISSILE_AMMO = 2`, `MINE_AMMO = 2`, `NAPALM_AMMO = 2`, `HEALTH_HEAL_AMOUNT = 300` in the Studio pickup sources; the playable engine heals +600 with MAX_HP 2000 (Aaron, Jan 2 2027)). Do not change these locked values without a new round sign-off.

## Current scope and known limitations

- Scope: one arena (Arena 1), two vehicles, AI-vs-AI and player takeover, main gun plus secondary/special weapons, and the six-type pickup system.
- The desktop-browser test on Dec 28, 2026 showed FPS varying from 21 to 51 in this browser (mostly 26–45), dipping below 30 at times; the 30 FPS mobile target has not yet been verified on a phone.
- Battles are short: a vehicle can be destroyed in under a minute, and the camera can be blocked by arena containers.
- In the Dec 28 desktop-browser session, main-gun fire and napalm firing (SECONDARY count 2 → 1) were directly observed. Homing, power-missile, mine, and health effects were confirmed in the pickup code and by HUD labels, but were not individually seen firing in that live session.
- A 25-second respawn was confirmed in code (`respawn.ts`); it was not timed end-to-end in the live session.
- No gameplay code or locked values were changed in this documentation update.

## Acceptance status (Dec 28, 2026)

See Issue #1, "[ORIN] Round 19 pickup system — integration and mobile acceptance checklist", for the full checklist and the [JOHNNY FIVE] verification comment.

- Desktop / browser verified (Dec 28, 2026): live build loads and plays; six pickup types are present in the arena with distinct looks and HUD labels; pickups appear on the minimap; main gun fires; napalm fires and its shot count decreases; vehicles collect pickups; AI drives and fights.
- Still pending: Aaron's phone test — mobile acceptance (30 FPS on his phone, touch controls, and pickup readability on a small screen) is Aaron's test and is not claimed here.
- Not yet verified live in this session: individually firing homing, power missile, and mine; a health pickup heal in the live build; and a timed ~25-second respawn.
