/**
 * Pure DOM builders for "The Game" cards, row anchors, and piles.
 */

import { formatCardNumber, getPileTop } from './engine.js';

/**
 * Hand-drawn style glowing crimson jagged arrow SVG matching the card aesthetic.
 */
function buildArrowSvg(dir) {
  const rotate = dir === 'desc' ? ' transform="rotate(180 28 38)"' : '';
  return `
    <svg class="row-arrow-svg" viewBox="0 0 56 76" aria-hidden="true">
      <g${rotate}>
        <path
          d="M28 6 L47 36 L34 36 L35 67 L21 69 L22 36 L9 36 Z"
          fill="#2d0404"
          stroke="#ef2f24"
          stroke-width="3.6"
          stroke-linejoin="round"
        />
        <path
          d="M28 13 L28 62 M16 32 L40 32"
          stroke="#ef2f24"
          stroke-width="2.6"
          stroke-linecap="round"
        />
      </g>
    </svg>
  `;
}

/**
 * Builds the inner markup of a number card (2–99).
 */
export function buildNumberCardInner(value) {
  const display = formatCardNumber(value);
  return `
    <span class="card-corner tl">${display}</span>
    <span class="card-corner tr">${display}</span>
    <span class="card-center-num">${display}</span>
    <span class="card-corner bl">${display}</span>
    <span class="card-corner br">${display}</span>
  `;
}

/**
 * Creates a standalone floating DOM element for a number card (used in drag ghosts & fly animations).
 */
export function createCardElement(value, extraClass = '') {
  const el = document.createElement('div');
  el.className = `playing-card num-card ${extraClass}`.trim();
  el.dataset.card = String(value);
  el.innerHTML = buildNumberCardInner(value);
  return el;
}

/**
 * Renders the 4 foundation row cards + drop-zone pile stacks.
 */
export function renderPilesBoard(boardEl, state, options = {}) {
  const { selectedCard = null, validPileIds = [], trickPileIds = [], hoveredPileId = null, lastPlayedPileId = null } = options;

  // Build once if empty, otherwise update in place to keep animations crisp
  if (boardEl.children.length !== 4) {
    boardEl.innerHTML = '';
    for (const pile of state.piles) {
      const slot = document.createElement('div');
      slot.className = `pile-column dir-${pile.dir}`;
      slot.dataset.pileId = String(pile.id);

      const rowCard = document.createElement('div');
      rowCard.className = `playing-card row-card dir-${pile.dir}`;
      if (pile.dir === 'asc') {
        rowCard.innerHTML = `
          <span class="row-small top">99</span>
          ${buildArrowSvg('asc')}
          <span class="row-big bottom">1</span>
        `;
      } else {
        rowCard.innerHTML = `
          <span class="row-big top">100</span>
          ${buildArrowSvg('desc')}
          <span class="row-small bottom">2</span>
        `;
      }

      const dropZone = document.createElement('button');
      dropZone.type = 'button';
      dropZone.className = 'pile-drop-zone';
      dropZone.dataset.pileId = String(pile.id);
      dropZone.setAttribute(
        'aria-label',
        `Pile ${pile.id + 1}, ${pile.dir === 'asc' ? 'ascending' : 'descending'}`
      );

      dropZone.innerHTML = `
        <span class="pile-stack-layers" aria-hidden="true"></span>
        <span class="pile-card-slot"></span>
        <span class="pile-meta-badge"></span>
        <span class="pile-trick-badge" aria-hidden="true"></span>
        <span class="pile-key-hint" aria-hidden="true">${['Q', 'W', 'E', 'R'][pile.id]}</span>
      `;

      slot.appendChild(rowCard);
      slot.appendChild(dropZone);
      boardEl.appendChild(slot);
    }
  }

  for (const pile of state.piles) {
    const colEl = boardEl.querySelector(`.pile-column[data-pile-id="${pile.id}"]`);
    const dropEl = colEl.querySelector('.pile-drop-zone');
    const layersEl = dropEl.querySelector('.pile-stack-layers');
    const cardSlot = dropEl.querySelector('.pile-card-slot');
    const metaBadge = dropEl.querySelector('.pile-meta-badge');
    const trickBadge = dropEl.querySelector('.pile-trick-badge');

    const top = getPileTop(pile);
    const depth = pile.cards.length;
    const isValid = validPileIds.includes(pile.id);
    const isTrick = trickPileIds.includes(pile.id);
    const isHovered = hoveredPileId === pile.id;

    dropEl.classList.toggle('has-cards', depth > 0);
    dropEl.classList.toggle('is-valid', isValid);
    dropEl.classList.toggle('is-trick', isTrick);
    dropEl.classList.toggle('is-hovered', isHovered);
    dropEl.classList.toggle('is-just-played', lastPlayedPileId === pile.id);

    dropEl.setAttribute(
      'aria-label',
      `Pile ${pile.id + 1} (${pile.dir === 'asc' ? 'ascending' : 'descending'}), top card ${top}${
        isTrick ? ', backwards trick available' : isValid ? ', valid move' : ''
      }`
    );

    // Subtle stacked edge layers underneath top card
    const layerCount = Math.min(3, Math.max(0, depth - 1));
    let layerHtml = '';
    for (let i = layerCount; i >= 1; i -= 1) {
      layerHtml += `<span class="stack-edge edge-${i}"></span>`;
    }
    layersEl.innerHTML = layerHtml;

    if (depth === 0) {
      cardSlot.className = 'pile-card-slot empty-slot';
      cardSlot.innerHTML = `
        <span class="empty-dir-symbol">${pile.dir === 'asc' ? '▲' : '▼'}</span>
        <span class="empty-rule-text">${pile.dir === 'asc' ? '2 – 99' : '99 – 2'}</span>
      `;
      metaBadge.textContent = '';
      metaBadge.classList.remove('visible');
    } else {
      cardSlot.className = 'pile-card-slot playing-card num-card top-card';
      cardSlot.innerHTML = buildNumberCardInner(top);
      metaBadge.textContent = `×${depth}`;
      metaBadge.classList.add('visible');
    }

    if (selectedCard !== null && isValid) {
      const diff = selectedCard - top;
      const diffText = diff > 0 ? `+${diff}` : `${diff}`;
      trickBadge.textContent = isTrick ? `${diffText} TRICK!` : diffText;
      trickBadge.className = `pile-trick-badge visible ${isTrick ? 'trick' : 'normal'}`;
    } else {
      trickBadge.textContent = '';
      trickBadge.className = 'pile-trick-badge';
    }
  }
}

/**
 * Renders the active player's fanned hand into `handEl`.
 */
export function renderHand(handEl, cards, options = {}) {
  const { selectedCard = null, unplayableCards = new Set(), trickCards = new Set(), disabled = false } = options;

  handEl.innerHTML = '';
  const count = cards.length;
  handEl.style.setProperty('--hand-count', String(Math.max(1, count)));
  handEl.classList.toggle('is-dense', count >= 6);
  handEl.classList.toggle('is-very-dense', count >= 7);

  const mid = (count - 1) / 2;

  cards.forEach((card, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'playing-card num-card hand-card';
    btn.dataset.card = String(card);
    btn.dataset.index = String(idx);
    btn.style.zIndex = String(idx + 1);

    const offset = idx - mid;
    btn.style.setProperty('--fan-angle', `${offset * (count > 5 ? 1.8 : 1.4)}deg`);
    btn.style.setProperty('--fan-lift', `${Math.abs(offset) * (count > 5 ? 2.2 : 1.4)}px`);

    if (card === selectedCard) {
      btn.classList.add('is-selected');
      btn.style.zIndex = '40';
    }
    if (trickCards.has(card)) {
      btn.classList.add('has-trick');
    }
    if (unplayableCards.has(card)) {
      btn.classList.add('is-unplayable');
    }
    if (disabled) {
      btn.disabled = true;
    }

    btn.setAttribute(
      'aria-label',
      `Card ${card}${trickCards.has(card) ? ', backwards trick available' : unplayableCards.has(card) ? ', cannot play right now' : ''}`
    );
    btn.innerHTML = `
      ${buildNumberCardInner(card)}
      ${trickCards.has(card) ? '<span class="card-trick-dot" title="±10 trick available">±10</span>' : ''}
      <span class="card-key-hint" aria-hidden="true">${idx + 1}</span>
    `;

    handEl.appendChild(btn);
  });
}

/**
 * Updates the stacked draw pile visual on the desktop left column.
 */
export function updateDrawPileVisual(deckCount) {
  const badge = document.getElementById('deck-pile-badge');
  const stack = document.getElementById('draw-pile-visual');
  const emptySlot = document.getElementById('deck-empty-slot');
  const face = stack.querySelector('.card-back-face');
  const layers = stack.querySelector('.deck-layers');
  const caption = document.getElementById('deck-column-caption');

  badge.textContent = String(deckCount);

  if (deckCount === 0) {
    face.classList.add('hidden');
    layers.classList.add('hidden');
    emptySlot.classList.remove('hidden');
    caption.textContent = 'Deck Empty';
  } else {
    face.classList.remove('hidden');
    layers.classList.remove('hidden');
    emptySlot.classList.add('hidden');
    caption.textContent = deckCount === 1 ? '1 Card Left' : 'Draw Pile';

    const depth = deckCount > 55 ? 4 : deckCount > 30 ? 3 : deckCount > 10 ? 2 : 1;
    let html = '';
    for (let i = depth; i >= 1; i -= 1) {
      html += `<span class="deck-layer dl-${i}"></span>`;
    }
    layers.innerHTML = html;
  }
}

/**
 * Spawns a brief floating card flight animation from `fromRect` to `toRect`.
 */
export function animateCardFlight(value, fromRect, toRect, options = {}) {
  const { backwards = false, duration = 260 } = options;
  const fxLayer = document.getElementById('fx-layer');
  if (!fxLayer || !fromRect || !toRect) return Promise.resolve();

  const ghost = createCardElement(value, `flying-card ${backwards ? 'trick-flight' : ''}`);
  ghost.style.left = `${fromRect.left}px`;
  ghost.style.top = `${fromRect.top}px`;
  ghost.style.width = `${fromRect.width}px`;
  ghost.style.height = `${fromRect.height}px`;
  fxLayer.appendChild(ghost);

  const scaleX = toRect.width / fromRect.width;
  const scaleY = toRect.height / fromRect.height;
  const dx = toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2);
  const dy = toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2);

  const anim = ghost.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY}) rotate(${backwards ? -6 : 0}deg)`, opacity: 1 },
    ],
    {
      duration,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );

  return anim.finished
    .catch(() => {})
    .finally(() => {
      ghost.remove();
    });
}

/**
 * Spawns a floating toast notification or backwards-trick callout.
 */
export function showToast(message, type = 'info', duration = 2200) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('is-visible');
  });

  window.setTimeout(() => {
    toast.classList.remove('is-visible');
    window.setTimeout(() => toast.remove(), 260);
  }, duration);
}

/**
 * Spawns a dramatic ±10 callout right above the target pile.
 */
export function spawnTrickCallout(pileId, text) {
  const fxLayer = document.getElementById('fx-layer');
  const pileEl = document.querySelector(`.pile-drop-zone[data-pile-id="${pileId}"]`);
  if (!fxLayer || !pileEl) return;

  const rect = pileEl.getBoundingClientRect();
  const callout = document.createElement('div');
  callout.className = 'trick-callout';
  callout.textContent = text;
  callout.style.left = `${rect.left + rect.width / 2}px`;
  callout.style.top = `${rect.top + rect.height * 0.28}px`;
  fxLayer.appendChild(callout);

  window.setTimeout(() => callout.remove(), 950);
}
