// Marrow Road — player-facing copy.
// Tone: warm, cheeky garden-fair folk. Plain short English.
// Card ≤ 90 chars, tip ≤ 70 chars (the CONTENT check in design/contract.md).

export const COPY = {
  title: 'Marrow Road',
  tagline: 'Garden folk hold the road. The pests hold a grudge.',
  play: 'Play',
  howToPlay: 'How to Play',
  back: 'Back',
  resume: 'Resume',
  restart: 'Restart',
  menu: 'Menu',

  howTo: [
    'Click an empty plot to build a tower.',
    'Click a tower to upgrade or sell it; at level 3 pick a specialisation to reach level 4.',
    'Drag a scarecrow\'s flag to move its guards along the road.',
    'Press 1 or 2 for an ability, then click the road to cast it.',
    'Press N or the wave button to call a wave early for bonus coins.',
    'Press F to toggle 2x speed, Space to pause, M to mute.',
    'No mouse? Tab or the arrow keys pick a plot, Enter opens it and buys, Esc backs out.'
  ],

  // the same lines for touch screens: no keys, no hover; a ring item takes one tap to look and a second to buy
  howToTouch: [
    'Tap an empty plot, then tap a tower in the ring twice: once to see it, once to build.',
    'Tap a tower to upgrade or sell it; at level 3 pick a specialisation to reach level 4.',
    'Drag a scarecrow\'s flag to move its guards along the road.',
    'Tap an ability, then tap the road to cast it. Cancel puts it away.',
    'Tap the wave button, bottom right, to call a wave early for bonus coins.',
    'Top right: 2x speed and pause. Bottom right: sound on or off.'
  ],

  towers: {
    scarecrow: {
      name: 'Scarecrow Post',
      role: 'Blocker',
      blurb: 'Three straw guards hold the road so the shooters get free shots.'
    },
    pea: {
      name: 'Pea Slingers',
      role: 'Rapid single target',
      blurb: 'Flicks peas at a steady clip. Hits ground pests and flyers alike.'
    },
    lantern: {
      name: 'Moth Lantern',
      role: 'Magic, ignores armour',
      blurb: 'Pale violet light burns through shells. Snails hate the glow.'
    },
    mortar: {
      name: 'Pumpkin Mortar',
      role: 'Splash, ground only',
      blurb: 'Lobs pumpkins that burst wide. Flushes moles and thins crowds.'
    }
  },

  specs: {
    veterans: { name: 'Hay Veterans', blurb: 'Tougher guards that hit harder and come back faster.' },
    crowkeeper: { name: 'Crow Keeper', blurb: 'Adds a crow that pecks ground pests and flyers.' },
    volley: { name: 'Rapid Volley', blurb: 'A steady hail of peas, three times the old pace.' },
    sniper: { name: 'Long Shot', blurb: 'One huge pea, aimed at the toughest pest in reach.' },
    chain: { name: 'Arc Lantern', blurb: 'Light leaps to three more nearby pests.' },
    glow: { name: 'Dim Glow', blurb: 'The lantern dims; everything near it wades through honeyed light.' },
    cluster: { name: 'Seed Cluster', blurb: 'Each shell bursts into a ring of seeds.' },
    sticky: { name: 'Syrup Patch', blurb: 'Leaves sticky syrup that slows and burns whoever walks it.' }
  },

  enemies: {
    beetle: {
      name: 'Beetle',
      card: 'Plods straight up the road and chews whatever stands in its way.',
      tip: 'Any tower will do. Pea Slingers are the cheapest answer.'
    },
    aphid: {
      name: 'Aphid Swarm',
      card: 'A tiny green swarm of five. Nibbles fast, dies fast.',
      tip: 'Pea Slingers or a Moth Lantern clears the swarm fast.'
    },
    snail: {
      name: 'Armoured Snail',
      card: 'A slow tank in a spiral shell. Physical shots barely scratch it.',
      tip: 'Moth Lantern magic ignores its shell.'
    },
    gnat: {
      name: 'Gnat',
      card: 'A restless flyer that zips over guards and plots.',
      tip: 'Pea Slingers or Moth Lantern; guards cannot reach it.'
    },
    mole: {
      name: 'Mole',
      card: 'Moves as a dirt mound under the road. Untouchable until forced up.',
      tip: 'Pumpkin Mortar or Downpour splash makes it surface.'
    },
    husk: {
      name: 'Husk Beetle',
      card: 'A cracked tan shell. Break it fast and a smaller beetle crawls out.',
      tip: 'Hit it hard and fast; every shell has a smaller beetle inside.'
    },
    caterpillar: {
      name: 'Great Caterpillar',
      card: 'The great boss. A long green body that sheds husk beetles as it is hurt.',
      tip: 'Long Shot and Pumpkin Mortar; segments become husk beetles.'
    }
  },

  abilities: {
    downpour: {
      name: 'Downpour',
      blurb: 'Call rain onto the road. Damages and slows everything, and flushes moles up.'
    },
    hands: {
      name: 'Helping Hands',
      blurb: 'Two temporary guards pop in to hold a stretch of road.'
    }
  },

  hud: {
    lives: 'Lives',
    coins: 'Coins',
    wave: 'Wave',
    nextWave: 'Next wave',
    callEarly: 'Call early (+{bonus})',
    speed: '2x',
    pause: 'Pause',
    mute: 'Mute'
  },

  results: {
    win3: 'A flawless harvest. The fair never even wobbled.',
    win2: 'The fair stands. A few plots need replanting, but the road held.',
    win1: 'Barely held. The last lantern is still warm — well fought.',
    loss: 'The pests reached the fair. The road needs new defenders.'
  },

  tips: [
    'Scarecrows stop pests; everything else shoots best while they do.',
    'Snails shrug off peas. Magic and splash do not care about shells.',
    'Moles only surface for splash damage — Downpour counts.',
    'Husk beetles crack into smaller ones. Finish the little ones quickly.',
    'Drag a scarecrow\'s flag to put guards where the bend gets busy.',
    'Calling a wave early pays bonus coins, if your lanes can take it.',
    'Selling returns part of what you spent. Rebuild a weak plot.',
    'Level 4 is a choice, not a purchase: pick a specialisation.',
    'Pause before you spend. A plan reads better than a panic.',
    'The fair gate is the last line. Every leak costs lives.'
  ]
};
