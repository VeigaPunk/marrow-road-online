# Marrow Road — style

**Style** [locked]: minimal cartoon vector. Thick dark outlines, flat warm colours, squash-and-stretch. Polished portal-era tower defence, around 2011.

## Medium
Flat Canvas 2D vector shapes only. Every sprite = filled shape + 3 px outline in `ink` (2 px for small pests and UI icons). One soft flat shadow ellipse under every standing thing (`shadow`). No gradients except the sky-less ground vignette and a single highlight crescent on round bodies. No textures, no images.

## Palette
| Role | Hex |
| --- | --- |
| ink (outlines, text) | `#2b1d14` |
| shadow | `#2b1d1433` |
| grass base / light / dark tufts | `#8fbf5a` / `#a6d16b` / `#6e9e43` |
| road dirt / road edge / ruts | `#d9a866` / `#b8834a` / `#c99556` |
| plot soil / plot rim | `#7a4f2c` / `#a06a3c` |
| UI parchment / parchment dark | `#f6e7c1` / `#e2c98f` |
| UI wood (bars, buttons) | `#8a5a33` |
| accent good (affordable, valid, heal) | `#5fae3e` |
| accent bad (unaffordable, invalid, lives) | `#d0453a` |
| coin gold | `#f2c230` |
| physical shots (pea) | `#6fbf3a` round pea, green |
| magic shots (lantern) | `#b98cff` violet glow diamond |
| splash shots (mortar) | `#f08a24` orange pumpkin ball, lobbed arc |
| rain (Downpour) | `#5aa9e6` |

## Role contrast
Ground (grass, road) is the lowest-contrast layer; plots are mid; towers, pests and guards are the brightest and carry the thick outline. Signals (range rings, health bars, badges, previews) use parchment + accent colours and always sit above sprites.

## Characters
- Garden folk: round turnip-, onion- and pumpkin-headed figures; scarecrow guards with straw hats and sticks.
- Pests: beetles (glossy brown-red shells), aphid swarms (tiny pale green dots), armoured snail (spiral shell, grey-blue plate badge), gnats (small dark flyers with wing blur, sky-blue wing badge), mole (dirt mound while burrowed, pink nose when surfaced), husk beetle (cracked tan husk with seam lines; each layer smaller), caterpillar boss (long chain of green segments with a big friendly-menacing face).
- Badges: shield = armoured, wing = flying, mound = burrowed.

## Motion
Squash on spawn/land/hit (scale y 0.8 → 1.0 over 120 ms), stretch on fire recoil, bob on walk (2 px sine). Menus ease out-back in 160 ms and ease-in out 120 ms. Restrained through wave 9: small white hit flashes, no shake. From wave 10: pops, chain counter, shake only at chain ≥ 10 and boss.

## Type
System UI sans at heavy weight for HUD numbers; parchment panels with ink outline. Copy is plain, short English.
