# The Game — Browser Card Game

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
- **Background Music & Sound Effects (`js/audio.js`)**:
  - **Dark Tabletop Ambient Soundtrack**: Procedural D-minor Web Audio synthesizer (warm filtered pads, upright bass pulse, sparse felt-piano motif, brushed percussion) with smooth fades and ducking — **\$0 runtime cost**.
  - **Lyria MP3 Drop-In**: Place a Lyria track at `assets/bgm-lyria.mp3` and set `LYRIA_TRACK_URL = 'assets/bgm-lyria.mp3'` in `js/audio.js` to switch the music bus to Lyria 4.
  - **Tactile Gameplay SFX**: Card flick, tabletop slap, shuffle riffle, draw swoosh, invalid double-tap, `±1` precision chime, escalating `±10` backwards-trick combo chords, empty-deck gong, handoff chime, and victory/defeat cues.
  - Independent **Music** & **Sound Effects** toggles and volume sliders persisted in `localStorage`.
- **Special-Move Visual Effects (`js/vfx.js`)**:
  - HiDPI `<canvas>` particle system (runs `requestAnimationFrame` only while particles are active) + DOM overlays respecting `prefers-reduced-motion`.
  - Subtle landing sparks, golden `TIGHT ±1` shimmer rings, molten ember bursts + shockwave rings + table micro-shake on `±10` backwards tricks (escalating to `×2` / `×3 TRICK COMBO!`), dramatic `FINAL STRETCH` empty-deck banner, and celebratory victory fountain.
- **Responsive Multi-Device Design**:
  - **Mobile Portrait**: 2×2 paired row/pile grid + fanned touch-friendly hand
  - **Mobile Landscape**: 4 side-by-side row/pile pairs + compact hand dock
  - **Tablet & Desktop**: Horizontal 4-column tabletop with stacked draw pile on the left + hover states & keyboard shortcuts (`1–8` select card, `Q/W/E/R` place on piles, `Enter` end turn, `Esc` deselect)
- **Dual Input**: Unified Pointer Events supporting **tap-to-select & tap-to-place** as well as **smooth drag-and-drop** (with thumb lift offset on touchscreens).
- **Local Best Scores**: Saves best remaining card count, games played, and wins per mode/difficulty in `localStorage`.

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
│   ├── engine.js       # Pure rules engine, shuffle, trick & end-game logic
│   ├── ai.js           # Cooperative beam-search AI partner
│   ├── audio.js        # Procedural ambient BGM (+ Lyria drop-in) & Web Audio SFX
│   ├── vfx.js          # HiDPI Canvas particles, shockwaves, combos & screen shake
│   ├── ui.js           # Card/pile DOM builders, animations & toasts
│   ├── input.js        # Unified Pointer Events (tap + drag-and-drop)
│   └── app.js          # Game loop, setup, handoff curtain, audio UI & stats
├── assets/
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
    └── engine.test.mjs # Unit tests for rules, edge cases, and AI partner
```
