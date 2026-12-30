# The Game — Browser Card Game

**Play Live:** https://sto88x1.github.io/the-game-card-app/

A responsive HTML5/CSS3/ES-Module browser app replicating the cooperative card game **The Game** (*Steffen Benndorf / NSV*), designed for **mobile phones, tablets, and laptops** with full **touch and mouse** support.

## Features

- **1-Player Solo**: Deal 8 cards and try to lay all 98 cards (`2–99`).
- **2-Player Local Pass & Play**: Single-device cooperative play with a **privacy handoff curtain** between turns (never reveals exact card numbers!) plus a quick **Hide Hand** button.
- **2-Player Co-op with AI Partner**: Team up with a fair-play cooperative AI partner that only sees the public piles, deck count, and its own hand.
- **Official "For Experts" Difficulty Options**:
  - **Min 3 Cards / Turn** (while the draw pile is non-empty)
  - **Reduced Hand (-1)** (`7` cards in 1P, `6` cards in 2P)
- **Full Official Rules**:
  - Two ascending rows (`1 → 99`) and two descending rows (`100 → 2`)
  - Exact **`±10` Backwards Trick** (chaining allowed within the same turn!)
  - Automatic drop to minimum **1 card/turn** once the draw pile is empty
  - In 2P mode, once the draw pile is empty, a player with an empty hand is skipped so their partner keeps playing
  - Official end-of-game scoring tiers (`0` Victory, `1–9` Excellent, `10–19` Strong Effort, `20+` Defeat)
- **Hybrid Nano Banana + SVG Card Artwork**:
  - High-detail dark-grunge skull illustrations (`card-num-art.jpg`, `card-row-art.jpg`, `card-back-art.jpg`, `table-surface.jpg`) layered underneath crisp transparent gothic SVG frames (`card-*-frame.svg`), glowing crimson directional arrows, and high-contrast `Anton` numerals.
- **Background Music Library & Sound Effects (`js/music-library.js`, `js/audio.js`)**:
  - **Lyria 4 Soundtracks** (built-in, served locally with **\$0 ongoing runtime cost**):
    - **Midnight Lounge Bar** (`assets/music/lounge-bar.mp3`, default) — smoky late-night jazz Rhodes, brushed snare, walking upright bass, vibraphone & muted sax atmosphere.
    - **Dark Tabletop** (`assets/music/dark-tabletop.mp3`) — moody cello pizzicato, muted felt piano, deep upright bass & dark analog pads.
  - **Nocturne Synth** — procedural D-minor Web Audio ambient soundtrack fallback.
  - **Extensible Music Library Menu**: Switch tracks live inside the Audio menu, add local audio files (`+ Add File`), or register new permanent tracks by dropping an `.mp3`/`.wav` into `assets/music/` and appending an entry to `MUSIC_TRACKS` in `js/music-library.js`.
  - **Tactile Gameplay SFX**: Deliberate card-dealing & drawing cadence, card flick, direction/jump-scaled placement, invalid double-tap, `±1` precision chime, escalating `±10` backwards-trick combo chords, empty-deck gong, handoff chime, and victory/defeat cues.
  - Independent **Music** & **Sound Effects** toggles and instant-response volume sliders persisted in `localStorage`.
- **Special-Move Visual Effects (`js/vfx.js`)**:
  - HiDPI `<canvas>` particle system (runs `requestAnimationFrame` only while particles are active) + DOM overlays respecting `prefers-reduced-motion`.
  - Subtle landing sparks, golden `TIGHT ±1` shimmer rings, molten ember bursts + shockwave rings + table micro-shake on `±10` backwards tricks (escalating to `×2` / `×3 TRICK COMBO!`), dramatic `FINAL STRETCH` empty-deck banner, and celebratory victory fountain.
- **Responsive Multi-Device Design**:
  - **Mobile Portrait**: 2×2 paired row/pile grid + fanned touch-friendly hand
  - **Mobile Landscape**: 4 side-by-side row/pile pairs + compact hand dock
  - **Tablet & Desktop**: Horizontal 4-column tabletop with stacked draw pile on the left + hover states & keyboard shortcuts (`1–8` select card, `Q/W/E/R` place on piles, `Enter` end turn, `Esc` deselect)
- **Dual Input**: Unified Pointer Events supporting **tap-to-select & tap-to-place** as well as **smooth drag-and-drop** (with thumb lift offset on touchscreens).
- **Records & Leaderboard (`js/records.js`)**: Tracks top 50 ranked runs (`remaining ASC`, `turns ASC`, newest first) with mode filters (`All`, `1P Solo`, `2P Local`, `AI Partner`), aggregate stats (Games, Victories, Best Score, Best Combo), automatic migration from legacy v1 stats, **JSON Backup & Restore**, and a 2-step **Reset Leaderboard** button.

## Run Locally

Because this app uses native ES modules (`<script type="module">`), serve the folder over HTTP:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Run Unit Tests

Requires Node.js 18+ (uses built-in `node:test`):

```bash
node --test tests/engine.test.mjs
```

## Project Structure

```text
├── index.html          # App shell, HUD, Audio popover, table, hand dock & modals
├── css/
│   └── styles.css      # Responsive layouts, hybrid card stacks, audio & VFX styles
├── js/
│   ├── engine.js        # Pure rules engine, shuffle, trick & end-game logic
│   ├── ai.js            # Cooperative beam-search AI partner
│   ├── music-library.js # Extensible background track registry (add new tracks here)
│   ├── audio.js         # Lyria 4 MP3 + procedural ambient player & Web Audio SFX
│   ├── records.js       # Top-50 leaderboard, stats, backup/restore & reset
│   ├── vfx.js           # HiDPI Canvas particles, shockwaves, combos & screen shake
│   ├── ui.js            # Card/pile DOM builders, animations & toasts
│   ├── input.js         # Unified Pointer Events (tap + drag-and-drop)
│   └── app.js           # Game loop, setup, handoff curtain, audio/records UI
├── assets/
│   ├── music/
│   │   ├── lounge-bar.mp3     # Lyria 4 Midnight Lounge Bar soundtrack
│   │   └── dark-tabletop.mp3  # Lyria 4 Dark Tabletop soundtrack
│   ├── card-num-art.jpg    # Burnt-orange grunge skull number card illustration
│   ├── card-num-frame.svg  # Transparent gothic frame & center scrim overlay
│   ├── card-row-art.jpg    # Crimson smoke row anchor card illustration
│   ├── card-row-frame.svg  # Transparent crimson bevel & top/bottom scrim overlay
│   ├── card-back-art.jpg   # Bone-white ash skull card back illustration
│   ├── card-back-frame.svg # Transparent double metallic border overlay
│   ├── table-surface.jpg   # Dark weathered obsidian-leather tabletop mat
│   ├── grunge-noise.png    # Seamless matte grain overlay texture
│   └── favicon.svg         # App icon
└── tests/
    ├── engine.test.mjs  # Unit tests for rules, edge cases, and AI partner
    └── records.test.mjs # Unit tests for leaderboard, migration & backup/restore
```
