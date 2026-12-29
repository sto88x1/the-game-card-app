/**
 * Unified Pointer Events controller (touch + mouse) for "The Game".
 * Supports BOTH:
 *   1. Tap-to-select + tap-to-place
 *   2. Drag-and-drop with thumb offset on touch devices and live pile hit-testing
 */

import { createCardElement } from './ui.js';

const DRAG_THRESHOLD_PX = 10;
const TOUCH_LIFT_PX = 48;

export function attachInputController({
  handEl,
  boardEl,
  tableEl,
  canInteract,
  getValidPiles,
  onSelectCard,
  onPlayCard,
  onHoverPileChange,
}) {
  const fxLayer = document.getElementById('fx-layer');

  let activePointer = null;
  let dragState = null;

  function findPileAtPoint(x, y) {
    const zones = boardEl.querySelectorAll('.pile-drop-zone');
    for (const zone of zones) {
      const r = zone.getBoundingClientRect();
      // Slightly generous hit padding for mobile fingers
      const pad = 10;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
        return Number(zone.dataset.pileId);
      }
    }
    return null;
  }

  function clearDrag() {
    if (dragState) {
      if (dragState.ghost) dragState.ghost.remove();
      if (dragState.sourceEl) dragState.sourceEl.classList.remove('is-dragging-source');
      dragState = null;
    }
    activePointer = null;
    onHoverPileChange(null);
  }

  function startDrag(info, clientX, clientY) {
    const rect = info.sourceEl.getBoundingClientRect();
    const ghost = createCardElement(info.card, 'drag-ghost');
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    ghost.style.left = '0px';
    ghost.style.top = '0px';
    fxLayer.appendChild(ghost);

    info.sourceEl.classList.add('is-dragging-source');
    const liftY = info.pointerType === 'touch' ? TOUCH_LIFT_PX : 0;

    dragState = {
      card: info.card,
      sourceEl: info.sourceEl,
      sourceRect: rect,
      ghost,
      liftY,
      hoveredPileId: null,
      validPiles: getValidPiles(info.card),
    };

    onSelectCard(info.card, { fromDrag: true });
    updateDragPosition(clientX, clientY);
  }

  function updateDragPosition(clientX, clientY) {
    if (!dragState) return;
    const x = clientX - dragState.sourceRect.width / 2;
    const y = clientY - dragState.sourceRect.height / 2 - dragState.liftY;
    dragState.ghost.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.06) rotate(-2deg)`;

    const hitId = findPileAtPoint(clientX, clientY - dragState.liftY * 0.65);
    const validHit = hitId !== null && dragState.validPiles.includes(hitId) ? hitId : null;
    if (validHit !== dragState.hoveredPileId) {
      dragState.hoveredPileId = validHit;
      onHoverPileChange(validHit);
    }
  }

  handEl.addEventListener('pointerdown', (ev) => {
    if (!canInteract()) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;

    const cardEl = ev.target.closest('.hand-card');
    if (!cardEl || cardEl.disabled) return;

    const card = Number(cardEl.dataset.card);
    activePointer = {
      id: ev.pointerId,
      pointerType: ev.pointerType,
      card,
      sourceEl: cardEl,
      startX: ev.clientX,
      startY: ev.clientY,
      moved: false,
    };

    try {
      cardEl.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
  });

  window.addEventListener('pointermove', (ev) => {
    if (!activePointer || ev.pointerId !== activePointer.id) return;

    const dx = ev.clientX - activePointer.startX;
    const dy = ev.clientY - activePointer.startY;
    if (!dragState && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      activePointer.moved = true;
      startDrag(activePointer, ev.clientX, ev.clientY);
    } else if (dragState) {
      updateDragPosition(ev.clientX, ev.clientY);
    }
  });

  function finishPointer(ev, cancelled = false) {
    if (!activePointer || ev.pointerId !== activePointer.id) return;
    const info = activePointer;
    const activeDrag = dragState;

    if (activeDrag) {
      const targetPile = !cancelled ? activeDrag.hoveredPileId : null;
      const ghostRect = activeDrag.ghost.getBoundingClientRect();
      clearDrag();

      if (targetPile !== null) {
        onPlayCard(info.card, targetPile, ghostRect);
      } else {
        // Animate gently back to hand slot
        const returnGhost = createCardElement(info.card, 'flying-card');
        returnGhost.style.left = `${ghostRect.left}px`;
        returnGhost.style.top = `${ghostRect.top}px`;
        returnGhost.style.width = `${ghostRect.width}px`;
        returnGhost.style.height = `${ghostRect.height}px`;
        fxLayer.appendChild(returnGhost);
        const dest = activeDrag.sourceRect;
        returnGhost
          .animate(
            [
              { transform: 'translate(0,0) scale(1)', opacity: 1 },
              {
                transform: `translate(${dest.left - ghostRect.left}px, ${dest.top - ghostRect.top}px) scale(${dest.width / ghostRect.width})`,
                opacity: 0.9,
              },
            ],
            { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          )
          .finished.catch(() => {})
          .finally(() => returnGhost.remove());
      }
      return;
    }

    // Short tap -> toggle selection
    activePointer = null;
    if (!cancelled && canInteract()) {
      onSelectCard(info.card, { toggle: true });
    }
  }

  window.addEventListener('pointerup', (ev) => finishPointer(ev, false));
  window.addEventListener('pointercancel', (ev) => finishPointer(ev, true));

  // Tap on pile to play currently selected card
  boardEl.addEventListener('click', (ev) => {
    if (!canInteract()) return;
    const zone = ev.target.closest('.pile-drop-zone');
    if (!zone) return;
    const pileId = Number(zone.dataset.pileId);
    onPlayCard(null, pileId, null);
  });

  // Tap empty table background to deselect
  tableEl.addEventListener('click', (ev) => {
    if (!canInteract()) return;
    if (ev.target.closest('.pile-drop-zone') || ev.target.closest('.hand-card')) return;
    onSelectCard(null);
  });

  return {
    destroy() {
      clearDrag();
    },
  };
}
