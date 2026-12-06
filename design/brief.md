# Marrow Road: user brief

Verbatim passages from the user's idea sketch. This is the source of intent; do not edit it.

### Lead pick: Marrow Road, a tower defense

Tower defense is your favourite genre and it is also the best match for the tooling, because wave balance can be proven by simulation before you ever play. This design combines the two things that made the genre's best browser games work:

- **The chain.** Enemies that break open into smaller enemies, so one good shot sets off a cascade, with a pop sound that climbs in pitch as the chain grows.
- **The battlefield.** Fixed build plots, soldiers who physically block the road, and four clear tower roles: blockers, ranged, magic and artillery. Each tower branches into one of two specialisations, and you have two abilities you cast yourself.

The benchmark is the polished, controlled style: a readable battlefield where every placement is a deliberate decision. The chain is held back as late-game spice, so the first two thirds play calm and tactical and only the final waves turn chaotic. The setting is original: garden folk defending their harvest fair from a march of pests. Paste this into Claude Code once the tools are connected.

```text
Use openmotion-game to create an original single-player tower defense called "Marrow Road".
Style: minimal. Cartoon vector look with thick dark outlines, flat warm colours, squash-and-stretch.
First build is pure code: procedural Canvas art and Web Audio only, no generated assets.

Priority: polish and readability over spectacle. The game should feel hand-finished and controlled.
Every placement is a deliberate decision, and the player can always tell what is happening and why.
Chaos is a reward saved for the last waves, not the baseline.

Feel target: a polished portal-era tower defense from around 2011. Fixed 960x540 stage scaled crisply,
fixed 60 Hz step, title screen with Play and How to Play, a 1 to 3 star result screen, best score saved locally.

Setting: vegetable-garden folk defend the harvest fair at the end of a winding dirt road from a march of garden pests.

Map: one hand-laid winding road, 12 fixed build plots beside it, 20 lives, 15 waves. A "call next wave early" button pays bonus coins. 1x and 2x speed, pause.

Towers (build only on plots, 3 levels each, then choose 1 of 2 specialisations at level 4, sell for 60%):
- Scarecrow Post: spawns 3 scarecrow guards at a rally flag the player can move. Guards stand on the road, block enemies and fight them. They respawn after a delay.
- Pea Slingers: fast single-target shots, long range, can hit flyers. Paths: rapid volley, or long-range sniper.
- Moth Lantern: slow magic bolts that ignore armour, can hit flyers. Paths: chaining bolt that jumps 3 targets, or a slowing glow.
- Pumpkin Mortar: slow lobbed splash, ground only, big radius. Paths: cluster seeds, or a lingering sticky patch.

Enemies, introduced one type at a time with a short card the first time each appears:
- Waves 1 to 4: beetles and aphid swarms. Wave 3 adds the armoured snail (resists physical, weak to magic).
- Wave 5 adds gnats (flying, ignore guards). Wave 7 adds moles (burrow under guards, surface when hit by splash).
- Wave 10 adds the husk beetle: cracking a husk releases the next smaller beetle at the same spot, 3 layers deep.
- Waves 11 to 14 mix husk beetles in growing numbers. Wave 15 boss: a giant caterpillar whose segments break off as husk beetles.

Pacing: at most 20 enemies on screen through wave 9, rising to about 60 by wave 15. Each wave has a clear shape and a breather before the next.

Player abilities on cooldown, cast anywhere on the road: Downpour (area damage and slow) and Helping Hands (two temporary guards).

Polish checklist, all required:
- Range ring and stats on hover before building; a radial build and upgrade menu on each plot with costs, greyed out when unaffordable.
- Next-wave preview showing enemy icons and counts; a marker on the road where the wave enters.
- Health bars on enemies and guards; armour and flying shown by a small badge; damage type readable from projectile shape and colour.
- Build, upgrade and sell each have a short eased animation and a distinct sound. Menus ease in and out. Sprites sort by vertical position so nothing overlaps wrongly.
- Restrained feedback through wave 9: small hit flashes, no screen shake. Coins fly to the purse.
- From wave 10: kills within 0.4 s form a chain, each pop rising one step in pitch, with a chain counter. Screen shake only at chains of 10 or more and on the boss.
- Synthesized sound mixed quietly, a short looping tune that adds a layer from wave 10, and a mute button.

Put all rules in deterministic logic.js. Hard invariants: enemies never leave the road; a blocked enemy stops and fights; coins never go negative; a cracked husk always spawns its inner beetle at the same road position; the on-screen enemy caps above hold.
Simulate three routes: a reference build order wins with at least 1 life, a weak build (ranged towers only) loses between waves 8 and 13, an idle player loses by wave 3.
Expose config levers: enemy health scale, coin income scale, tower cost scale, wave count, guard respawn time, husk beetle first wave.
Validate, simulate, playtest with a script that hovers a plot, builds, upgrades, moves a rally flag, casts both abilities and toggles 2x speed, capture a cover, then give me the play link.
```

I left a movable hero unit out of the first build to keep it small. It is a natural second pass, along with a second map and generated key art.

## What carries the feel of that era (applies to every game)

The mechanics are easy to copy. The feel comes from details worth putting in the brief every time:

- A small fixed stage, such as 640 by 480 or 550 by 400, scaled up crisply instead of a fluid full-window layout.
- A fixed 60 Hz timestep, input handled on the same frame, and a restart that takes well under a second.
- A title screen with Play and Instructions, a short preloader bar, and a medal or rank screen at the end.
- Flat vector shapes with thick outlines, or low-resolution pixel art with nearest-neighbour scaling. Ask for the `pixel` or `minimal` style when creating the game.
- Synthesized bleeps, noise bursts and a short looping tune. This is what the Web Audio fallback does by default, so the zero-key path is the authentic one here.
- An upgrade shop between rounds and a local high-score table saved in the browser.
