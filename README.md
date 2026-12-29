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
- **Responsive Multi-Device Design**:
  - **Mobile Portrait**: 2×2 paired row/pile grid + fanned touch-friendly hand
  - **Tablet & Desktop**: Horizontal 4-column tabletop with stacked draw pile on the left + hover states & keyboard shortcuts (`1–8` select card, `Q/W/E/R` place on piles, `Enter` end turn, `Esc` deselect)
- **Dual Input**: Unified Pointer Events supporting **tap-to-select & tap-to-place** as well as **smooth drag-and-drop** (with thumb lift offset on touchscreens).
- **Custom Original Artwork**: Handcrafted dark-grunge SVG skull card art, crimson directional row cards, matte card back, and seamless grain texture.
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
├── index.html          # App shell, HUD, table, hand dock, and modals
├── css/
│   └── styles.css      # Responsive mobile/tablet/desktop dark-grunge theme
├── js/
│   ├── engine.js       # Pure rules engine, shuffle, trick & end-game logic
│   ├── ai.js           # Cooperative beam-search AI partner
│   ├── ui.js           # Card/pile DOM builders, animations & toasts
│   ├── input.js        # Unified Pointer Events (tap + drag-and-drop)
│   └── app.js          # Game loop, setup, handoff curtain, keyboard & stats
├── assets/
│   ├── card-num-bg.svg # Burnt-orange grunge skull number card background
│   ├── card-row-bg.svg # Crimson smoke row anchor card background
│   ├── card-back.svg   # Ghostly ash-skull card back
│   ├── table-bg.svg    # Weathered dark slate tabletop background
│   ├── grunge-noise.png# Seamless matte grain overlay texture
│   └── favicon.svg     # App icon
└── tests/
    └── engine.test.mjs # Unit tests for rules, edge cases, and AI partner
```
