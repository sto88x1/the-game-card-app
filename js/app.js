/**
 * Application controller for "The Game" browser app.
 * Connects the pure rules engine, AI partner, responsive UI, input, and local stats.
 */

import {
  canEndTurn,
  createGame,
  endTurn,
  getMinRequiredForTurn,
  getRemainingCount,
  getValidPilesForCard,
  isBackwardsTrick,
  playCard,
  TOTAL_CARDS,
} from './engine.js';
import { chooseAITurnMoves } from './ai.js';
import { audioManager } from './audio.js';
import { attachInputController } from './input.js';
import {
  exportRecordsJson,
  getAggregateStats,
  getLeaderboardEntries,
  getSummaryForConfig,
  importRecordsJson,
  recordGameRun,
  resetLeaderboard,
} from './records.js';
import {
  animateCardFlight,
  renderHand,
  renderPilesBoard,
  showToast,
  updateDrawPileVisual,
} from './ui.js';
import { vfxManager } from './vfx.js';

const ui = {
  // HUD
  btnMenu: document.getElementById('btn-menu'),
  btnRules: document.getElementById('btn-rules'),
  btnRecords: document.getElementById('btn-records'),
  btnSetupRecords: document.getElementById('btn-setup-records'),
  btnAudio: document.getElementById('btn-audio'),
  audioPopover: document.getElementById('audio-popover'),
  audioMusicSource: document.getElementById('audio-music-source'),
  musicVolPct: document.getElementById('music-vol-pct'),
  sfxVolPct: document.getElementById('sfx-vol-pct'),
  toggleMusic: document.getElementById('toggle-music'),
  sliderMusic: document.getElementById('slider-music'),
  toggleSfx: document.getElementById('toggle-sfx'),
  sliderSfx: document.getElementById('slider-sfx'),
  btnAddTrack: document.getElementById('btn-add-track'),
  inputLocalTrack: document.getElementById('input-local-track'),
  musicTrackList: document.getElementById('music-track-list'),
  btnHideHand: document.getElementById('btn-hide-hand'),
  hudModeBadge: document.getElementById('hud-mode-badge'),
  hudDeckCount: document.getElementById('hud-deck-count'),
  hudPlayedCount: document.getElementById('hud-played-count'),
  // Board & Hand
  tableEl: document.getElementById('game-table'),
  boardEl: document.getElementById('piles-board'),
  handEl: document.getElementById('hand-cards'),
  aiHandBanner: document.getElementById('ai-hand-banner'),
  aiBannerTitle: document.getElementById('ai-banner-title'),
  aiBannerSub: document.getElementById('ai-banner-sub'),
  aiMiniBacks: document.getElementById('ai-mini-backs'),
  // Turn bar
  turnPlayerName: document.getElementById('turn-player-name'),
  turnProgressPill: document.getElementById('turn-progress-pill'),
  turnHintText: document.getElementById('turn-hint-text'),
  btnEndTurn: document.getElementById('btn-end-turn'),
  btnEndSub: document.getElementById('btn-end-sub'),
  // Setup modal
  overlaySetup: document.getElementById('overlay-setup'),
  setup2pOptions: document.getElementById('setup-2p-options'),
  labelP2Name: document.getElementById('label-p2-name'),
  inputP1Name: document.getElementById('input-p1-name'),
  inputP2Name: document.getElementById('input-p2-name'),
  starterP1: document.getElementById('starter-p1'),
  starterP2: document.getElementById('starter-p2'),
  toggleMin3: document.getElementById('toggle-min3'),
  toggleReducedHand: document.getElementById('toggle-reduced-hand'),
  bestScoreValue: document.getElementById('best-score-value'),
  bestScoreMeta: document.getElementById('best-score-meta'),
  btnStartGame: document.getElementById('btn-start-game'),
  btnSetupRules: document.getElementById('btn-setup-rules'),
  // Handoff curtain
  overlayHandoff: document.getElementById('overlay-handoff'),
  handoffSummary: document.getElementById('handoff-summary'),
  handoffTitle: document.getElementById('handoff-title'),
  handoffDeckInfo: document.getElementById('handoff-deck-info'),
  btnRevealHand: document.getElementById('btn-reveal-hand'),
  // Rules modal
  overlayRules: document.getElementById('overlay-rules'),
  btnCloseRules: document.getElementById('btn-close-rules'),
  btnRulesOk: document.getElementById('btn-rules-ok'),
  // Records modal
  overlayRecords: document.getElementById('overlay-records'),
  btnCloseRecords: document.getElementById('btn-close-records'),
  recordsFilters: document.getElementById('records-filters'),
  recStatGames: document.getElementById('rec-stat-games'),
  recStatWins: document.getElementById('rec-stat-wins'),
  recStatBest: document.getElementById('rec-stat-best'),
  recStatCombo: document.getElementById('rec-stat-combo'),
  recordsList: document.getElementById('records-list'),
  btnExportRecords: document.getElementById('btn-export-records'),
  btnImportRecords: document.getElementById('btn-import-records'),
  inputImportRecords: document.getElementById('input-import-records'),
  btnResetRecords: document.getElementById('btn-reset-records'),
  // Result modal
  overlayResult: document.getElementById('overlay-result'),
  resultBadge: document.getElementById('result-badge'),
  resultTitle: document.getElementById('result-title'),
  resultDesc: document.getElementById('result-desc'),
  resultRemaining: document.getElementById('result-remaining'),
  resultPlayed: document.getElementById('result-played'),
  resultTurns: document.getElementById('result-turns'),
  resultNewBest: document.getElementById('result-new-best'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnChangeMode: document.getElementById('btn-change-mode'),
};

const setupConfig = {
  mode: 'solo', // 'solo' | 'pass-and-play' | 'ai-coop'
  minCardsPerTurn: 2,
  reducedHand: false,
  startingPlayerIndex: 0,
};

let state = null;
let selectedCard = null;
let hoveredPileId = null;
let lastPlayedPileId = null;
let isAnimating = false;
let isAITurnRunning = false;
let isHandHidden = false;
let aiRunToken = 0;
let bestTrickComboThisGame = 0;
let activeRecordFilter = 'all';
let resetConfirmTimer = null;
let lastSfxPreviewAt = 0;

function vibrate(ms) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    // Ignore vibration errors
  }
}

function recordResultStats(gameState) {
  const outcome = recordGameRun(gameState, { bestTrickCombo: bestTrickComboThisGame });
  return outcome.isNewBest;
}

function refreshSetupBestScore() {
  const entry = getSummaryForConfig(setupConfig);
  if (!entry || entry.bestRemaining === null) {
    ui.bestScoreValue.textContent = '—';
    ui.bestScoreMeta.textContent = 'No games yet';
  } else {
    ui.bestScoreValue.textContent =
      entry.bestRemaining === 0 ? '0 (Victory!)' : `${entry.bestRemaining} left`;
    ui.bestScoreMeta.textContent = `${entry.games} played · ${entry.wins} won`;
  }
}

function formatRecordDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function modeShortLabel(mode) {
  return mode === 'solo' ? '1P Solo' : mode === 'ai-coop' ? 'AI Partner' : '2P Local';
}

function renderRecordsModal() {
  ui.recordsFilters.querySelectorAll('[data-record-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.recordFilter === activeRecordFilter);
  });

  const stats = getAggregateStats(activeRecordFilter);
  ui.recStatGames.textContent = String(stats.games);
  ui.recStatWins.textContent = stats.games > 0 ? `${stats.wins} (${stats.winRate}%)` : '0';
  ui.recStatBest.textContent =
    stats.bestRemaining === null
      ? '—'
      : stats.bestRemaining === 0
      ? '0 🏆'
      : `${stats.bestRemaining}`;
  ui.recStatCombo.textContent = stats.bestCombo > 0 ? `×${stats.bestCombo}` : '—';

  const entries = getLeaderboardEntries(activeRecordFilter, 30);
  if (entries.length === 0) {
    ui.recordsList.innerHTML =
      '<div class="records-empty"><strong>No recorded games yet</strong><span>Finish a game to claim the #1 spot on this leaderboard.</span></div>';
    return;
  }

  ui.recordsList.innerHTML = '';
  entries.forEach((entry, idx) => {
    const row = document.createElement('div');
    row.className = `record-row tier-${entry.rating}`;
    const rankNum = idx + 1;
    const rankBadge = rankNum === 1 ? '🥇' : rankNum === 2 ? '🥈' : rankNum === 3 ? '🥉' : `#${rankNum}`;
    const names = entry.playerNames.join(' & ');
    const expertTags = [];
    if (entry.minCardsPerTurn === 3) expertTags.push('Min 3');
    if (entry.reducedHand) expertTags.push('-1 Hand');
    const expertHtml = expertTags.length
      ? `<span class="rec-tag rec-tag-exp">${expertTags.join(' ')}</span>`
      : '';
    const comboHtml =
      entry.bestTrickCombo >= 2 ? `<span class="rec-tag rec-tag-combo">×${entry.bestTrickCombo} combo</span>` : '';

    row.innerHTML = `
      <div class="rec-rank ${rankNum <= 3 ? `top-${rankNum}` : ''}">${rankBadge}</div>
      <div class="rec-main">
        <div class="rec-top-line">
          <strong class="rec-names"></strong>
          <span class="rec-date">${formatRecordDate(entry.dateIso)}</span>
        </div>
        <div class="rec-tags">
          <span class="rec-tag">${modeShortLabel(entry.mode)}</span>
          ${expertHtml}
          <span class="rec-tag rec-tag-dim">${entry.turns} turns</span>
          ${comboHtml}
        </div>
      </div>
      <div class="rec-score tier-${entry.rating}">
        <strong>${entry.remaining}</strong>
        <span>${entry.remaining === 0 ? 'WIN' : 'left'}</span>
      </div>
    `;
    row.querySelector('.rec-names').textContent = names;
    ui.recordsList.appendChild(row);
  });
}

function openRecordsModal() {
  toggleAudioPopover(false);
  clearResetConfirm();
  renderRecordsModal();
  ui.overlayRecords.classList.remove('hidden');
}

function clearResetConfirm() {
  if (resetConfirmTimer) {
    clearTimeout(resetConfirmTimer);
    resetConfirmTimer = null;
  }
  ui.btnResetRecords.textContent = 'Reset Leaderboard';
  ui.btnResetRecords.classList.remove('is-confirming');
}

function refreshStarterLabels() {
  const p1 = ui.inputP1Name.value.trim() || (setupConfig.mode === 'ai-coop' ? 'You' : 'Player 1');
  const p2 =
    setupConfig.mode === 'ai-coop'
      ? 'Partner AI'
      : ui.inputP2Name.value.trim() || 'Player 2';
  ui.starterP1.textContent = p1;
  ui.starterP2.textContent = p2;
}

function syncSetupUI() {
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === setupConfig.mode);
  });

  const is2P = setupConfig.mode !== 'solo';
  ui.setup2pOptions.classList.toggle('hidden', !is2P);

  if (setupConfig.mode === 'ai-coop') {
    ui.inputP1Name.value = ui.inputP1Name.value === 'Player 1' ? 'You' : ui.inputP1Name.value;
    ui.labelP2Name.classList.add('hidden');
  } else {
    if (setupConfig.mode === 'pass-and-play' && ui.inputP1Name.value === 'You') {
      ui.inputP1Name.value = 'Player 1';
    }
    ui.labelP2Name.classList.remove('hidden');
  }

  ui.starterP1.classList.toggle('active', setupConfig.startingPlayerIndex === 0);
  ui.starterP2.classList.toggle('active', setupConfig.startingPlayerIndex === 1);

  ui.toggleMin3.setAttribute('aria-pressed', String(setupConfig.minCardsPerTurn === 3));
  ui.toggleMin3.classList.toggle('active', setupConfig.minCardsPerTurn === 3);
  ui.toggleReducedHand.setAttribute('aria-pressed', String(setupConfig.reducedHand));
  ui.toggleReducedHand.classList.toggle('active', setupConfig.reducedHand);

  refreshStarterLabels();
  refreshSetupBestScore();
}

function canHumanInteract() {
  if (!state || state.status !== 'playing') return false;
  if (isAnimating || isAITurnRunning || isHandHidden) return false;
  if (!ui.overlaySetup.classList.contains('hidden')) return false;
  if (!ui.overlayRules.classList.contains('hidden')) return false;
  if (!ui.overlayRecords.classList.contains('hidden')) return false;
  if (!ui.overlayResult.classList.contains('hidden')) return false;
  if (!ui.overlayHandoff.classList.contains('hidden')) return false;
  const active = state.players[state.currentPlayerIndex];
  return Boolean(active && !active.isAI);
}

function getModeBadgeText(cfg) {
  const modeLabel =
    cfg.mode === 'solo' ? 'Solo' : cfg.mode === 'ai-coop' ? 'AI Co-op' : '2P Local';
  const expertParts = [];
  if (cfg.minCardsPerTurn === 3) expertParts.push('Min 3');
  if (cfg.reducedHand) expertParts.push('-1 Hand');
  return expertParts.length ? `${modeLabel} · ${expertParts.join(' ')}` : modeLabel;
}

function render() {
  if (!state) return;

  const active = state.players[state.currentPlayerIndex];
  const minReq = getMinRequiredForTurn(state);
  const deckCount = state.drawPile.length;
  const remaining = getRemainingCount(state);
  const laid = TOTAL_CARDS - remaining;

  // HUD
  ui.hudModeBadge.textContent = getModeBadgeText(state.config);
  ui.hudModeBadge.classList.remove('hidden');
  ui.hudDeckCount.textContent = String(deckCount);
  ui.hudPlayedCount.textContent = String(laid);
  ui.btnHideHand.classList.toggle(
    'hidden',
    state.config.mode !== 'pass-and-play' || state.status !== 'playing'
  );
  updateDrawPileVisual(deckCount);

  // Determine valid & trick highlights for selected card
  const validPileIds =
    selectedCard !== null && !active.isAI && !isHandHidden
      ? getValidPilesForCard(state, selectedCard)
      : [];
  const trickPileIds = validPileIds.filter((pid) =>
    isBackwardsTrick(selectedCard, state.piles[pid])
  );

  renderPilesBoard(ui.boardEl, state, {
    selectedCard: active.isAI || isHandHidden ? null : selectedCard,
    validPileIds,
    trickPileIds,
    hoveredPileId,
    lastPlayedPileId,
  });

  // Turn bar
  ui.turnPlayerName.textContent = active.name;
  ui.turnProgressPill.textContent =
    deckCount === 0
      ? `${state.cardsPlayedThisTurn} / 1 min`
      : `${state.cardsPlayedThisTurn} / ${minReq}`;

  const endAllowed = !active.isAI && !isHandHidden && !isAnimating && canEndTurn(state);
  ui.btnEndTurn.disabled = !endAllowed;
  ui.btnEndTurn.classList.toggle('is-ready', endAllowed);

  const cardsStillNeeded = Math.max(0, minReq - state.cardsPlayedThisTurn);

  if (state.status !== 'playing') {
    ui.turnHintText.textContent = state.result ? state.result.label : 'Game over';
    ui.btnEndSub.textContent = 'Finished';
  } else if (active.isAI) {
    ui.turnHintText.textContent =
      state.cardsPlayedThisTurn === 0
        ? 'Partner AI is planning its turn…'
        : `Laid ${state.cardsPlayedThisTurn} card${state.cardsPlayedThisTurn === 1 ? '' : 's'}…`;
    ui.btnEndSub.textContent = 'AI Turn';
  } else if (active.hand.length === 0) {
    ui.turnHintText.textContent = 'Hand empty — tap End Turn to continue';
    ui.btnEndSub.textContent = deckCount > 0 ? `Draw ${Math.min(state.config.handLimit, deckCount)}` : 'Pass turn';
  } else if (cardsStillNeeded > 0) {
    ui.turnHintText.textContent =
      deckCount === 0
        ? 'Deck empty — play at least 1 card'
        : `Play ${cardsStillNeeded} more card${cardsStillNeeded === 1 ? '' : 's'}`;
    ui.btnEndSub.textContent = `Play ${cardsStillNeeded} more`;
  } else {
    const drawQty = Math.min(state.config.handLimit - active.hand.length, deckCount);
    ui.turnHintText.textContent = 'Play more or end your turn';
    ui.btnEndSub.textContent = drawQty > 0 ? `Draw ${drawQty}` : 'Next turn';
  }

  // Hand area vs AI partner banner
  if (active.isAI) {
    ui.handEl.classList.add('hidden');
    ui.aiHandBanner.classList.remove('hidden');
    ui.aiBannerTitle.textContent = `${active.name} is playing…`;
    ui.aiBannerSub.textContent = `${active.hand.length} card${active.hand.length === 1 ? '' : 's'} in hand`;
    ui.aiMiniBacks.innerHTML = Array.from({ length: active.hand.length })
      .map(() => '<span class="ai-mini-back"></span>')
      .join('');
  } else {
    ui.aiHandBanner.classList.add('hidden');
    ui.handEl.classList.remove('hidden');

    const unplayableCards = new Set();
    const trickCards = new Set();
    for (const card of active.hand) {
      const vp = getValidPilesForCard(state, card);
      if (vp.length === 0) {
        unplayableCards.add(card);
      } else if (vp.some((pid) => isBackwardsTrick(card, state.piles[pid]))) {
        trickCards.add(card);
      }
    }

    renderHand(ui.handEl, isHandHidden ? [] : active.hand, {
      selectedCard,
      unplayableCards,
      trickCards,
      disabled: !canHumanInteract(),
    });
  }
}

function renderMusicTrackList(audioState) {
  if (!ui.musicTrackList) return;
  ui.musicTrackList.innerHTML = '';
  for (const track of audioState.tracks) {
    const isActive = track.id === audioState.selectedTrackId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `track-item${isActive ? ' is-active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    btn.dataset.trackId = track.id;

    const statusIcon = isActive && audioState.musicEnabled ? '♪' : '○';
    btn.innerHTML = `
      <span class="track-indicator" aria-hidden="true">${statusIcon}</span>
      <span class="track-copy">
        <strong class="track-title"></strong>
        <small class="track-sub"></small>
      </span>
      <span class="track-badge">${track.badge}</span>
    `;
    btn.querySelector('.track-title').textContent = track.title;
    btn.querySelector('.track-sub').textContent = track.subtitle;
    btn.addEventListener('click', () => {
      audioManager.selectTrack(track.id);
      showToast(`Now playing: ${track.title}`, 'info', 1600);
    });
    ui.musicTrackList.appendChild(btn);
  }
}

function syncAudioUI() {
  const a = audioManager.getState();
  const bothMuted = !a.musicEnabled && !a.sfxEnabled;
  ui.btnAudio.classList.toggle('is-muted', bothMuted);
  ui.btnAudio.querySelector('.icon-sound-on').classList.toggle('hidden', bothMuted);
  ui.btnAudio.querySelector('.icon-sound-off').classList.toggle('hidden', !bothMuted);

  ui.audioMusicSource.textContent = a.musicSource;

  const musicPct = Math.round(a.musicVolume * 100);
  const sfxPct = Math.round(a.sfxVolume * 100);
  ui.musicVolPct.textContent = a.musicEnabled ? `${musicPct}%` : 'Muted';
  ui.sfxVolPct.textContent = a.sfxEnabled ? `${sfxPct}%` : 'Muted';

  ui.toggleMusic.textContent = a.musicEnabled ? 'ON' : 'OFF';
  ui.toggleMusic.classList.toggle('active', a.musicEnabled);
  ui.toggleMusic.setAttribute('aria-pressed', String(a.musicEnabled));
  if (document.activeElement !== ui.sliderMusic) {
    ui.sliderMusic.value = String(musicPct);
  }

  ui.toggleSfx.textContent = a.sfxEnabled ? 'ON' : 'OFF';
  ui.toggleSfx.classList.toggle('active', a.sfxEnabled);
  ui.toggleSfx.setAttribute('aria-pressed', String(a.sfxEnabled));
  if (document.activeElement !== ui.sliderSfx) {
    ui.sliderSfx.value = String(sfxPct);
  }

  renderMusicTrackList(a);
}

function toggleAudioPopover(forceOpen) {
  const shouldOpen =
    typeof forceOpen === 'boolean' ? forceOpen : ui.audioPopover.classList.contains('hidden');
  ui.audioPopover.classList.toggle('hidden', !shouldOpen);
  ui.btnAudio.setAttribute('aria-expanded', String(shouldOpen));
}

function showResultModal() {
  if (!state || !state.result) return;
  const isNewBest = recordResultStats(state);
  const res = state.result;

  ui.resultBadge.textContent =
    res.rating === 'victory'
      ? 'VICTORY'
      : res.rating === 'excellent'
      ? 'EXCELLENT'
      : res.rating === 'good'
      ? 'STRONG EFFORT'
      : 'GAME OVER';
  ui.resultBadge.className = `result-badge tier-${res.rating}`;

  ui.resultTitle.textContent = res.label;
  ui.resultDesc.textContent = res.description;
  ui.resultRemaining.textContent = String(res.remaining);
  ui.resultPlayed.textContent = `${res.played}/${TOTAL_CARDS}`;
  ui.resultTurns.textContent = String(state.turnNumber);
  ui.resultNewBest.classList.toggle('hidden', !isNewBest);

  ui.overlayResult.classList.remove('hidden');

  if (res.rating === 'victory') {
    audioManager.playVictory();
    vfxManager.triggerVictory();
  } else if (res.rating === 'excellent') {
    audioManager.playDefeat(true);
    vfxManager.triggerExcellent();
  } else {
    audioManager.playDefeat(false);
  }
}

function showHandoffCurtain(nextPlayer, summary = null, skipped = false) {
  isHandHidden = true;
  selectedCard = null;
  hoveredPileId = null;

  if (summary) {
    const trickNote =
      summary.tricksUsed > 0
        ? ` (including ${summary.tricksUsed} ±10 trick${summary.tricksUsed === 1 ? '' : 's'}!)`
        : '';
    const drawNote =
      summary.cardsDrawn > 0 ? ` and drew ${summary.cardsDrawn}` : '';
    ui.handoffSummary.textContent = skipped
      ? `${summary.playerName} laid ${summary.cardsLaid} card${summary.cardsLaid === 1 ? '' : 's'}${trickNote} — partner has no cards left.`
      : `${summary.playerName} laid ${summary.cardsLaid} card${summary.cardsLaid === 1 ? '' : 's'}${drawNote}${trickNote}.`;
  } else {
    ui.handoffSummary.textContent = 'Cards are dealt and ready.';
  }

  ui.handoffTitle.textContent = `Pass to ${nextPlayer.name}`;
  const deckMsg =
    state.drawPile.length === 0
      ? 'Draw pile empty (min 1 card/turn)'
      : `${state.drawPile.length} cards left in deck`;
  ui.handoffDeckInfo.textContent = `${deckMsg} · Remember: don't reveal exact numbers!`;
  ui.btnRevealHand.textContent = `Reveal ${nextPlayer.name}'s Hand`;

  ui.overlayHandoff.classList.remove('hidden');
  render();
}

function hideHandoffCurtain() {
  audioManager.unlock();
  audioManager.playHandoff();
  isHandHidden = false;
  ui.overlayHandoff.classList.add('hidden');
  render();
}

function handleSelectCard(card, opts = {}) {
  if (!state || state.status !== 'playing') return;
  if (card === null) {
    selectedCard = null;
    hoveredPileId = null;
    render();
    return;
  }

  if (opts.toggle && selectedCard === card) {
    selectedCard = null;
  } else {
    selectedCard = card;
    audioManager.playSelect();
    const valid = getValidPilesForCard(state, card);
    if (valid.length === 0) {
      showToast(`No valid pile for ${card} right now`, 'warn', 1500);
    }
  }
  render();
}

async function handlePlayCard(cardArg, pileId, originRect = null) {
  if (!canHumanInteract()) return;

  const card = cardArg !== null ? cardArg : selectedCard;
  if (card === null) return;

  const valid = getValidPilesForCard(state, card);
  if (!valid.includes(pileId)) {
    audioManager.playInvalid();
    const pileEl = ui.boardEl.querySelector(`.pile-drop-zone[data-pile-id="${pileId}"]`);
    if (pileEl) {
      pileEl.classList.remove('is-invalid-shake');
      void pileEl.offsetWidth;
      pileEl.classList.add('is-invalid-shake');
    }
    showToast(`Can't play ${card} on that pile`, 'warn', 1400);
    return;
  }

  const prevPileDepth = state.piles[pileId].cards.length;
  const pileDir = state.piles[pileId].dir;

  // Capture source rect for flight animation before removing card from DOM
  const handCardEl = ui.handEl.querySelector(`.hand-card[data-card="${card}"]`);
  const fromRect = originRect || (handCardEl ? handCardEl.getBoundingClientRect() : null);
  const pileEl = ui.boardEl.querySelector(`.pile-drop-zone[data-pile-id="${pileId}"]`);
  const toRect = pileEl ? pileEl.getBoundingClientRect() : null;

  selectedCard = null;
  hoveredPileId = null;
  isAnimating = true;

  const outcome = playCard(state, card, pileId);
  if (!outcome.ok) {
    isAnimating = false;
    return;
  }

  if (handCardEl && !originRect) {
    handCardEl.style.visibility = 'hidden';
  }

  await animateCardFlight(card, fromRect, toRect, {
    backwards: outcome.backwards,
    duration: 210,
  });

  lastPlayedPileId = pileId;
  isAnimating = false;

  if (outcome.backwards) {
    const dirSign = pileDir === 'asc' ? '-10' : '+10';
    const combo = state.turnHistory.filter((m) => m.backwards).length;
    if (combo > bestTrickComboThisGame) bestTrickComboThisGame = combo;
    audioManager.playBackwardsTrick(combo);
    vfxManager.triggerBackwardsTrick(pileId, dirSign, combo);
    showToast(combo >= 2 ? `×${combo} Backwards Trick Combo!` : `${dirSign} Backwards Trick!`, 'trick', 2000);
    vibrate(combo >= 2 ? [30, 35, 35] : 30);
  } else if (outcome.jump === 1 && prevPileDepth > 0) {
    const diffText = pileDir === 'asc' ? '+1' : '-1';
    audioManager.playTightJump(pileDir);
    vfxManager.triggerTightJump(pileId, diffText);
    vibrate(18);
  } else {
    audioManager.playCardPlace(pileDir, outcome.jump);
    vfxManager.triggerCardImpact(pileId);
    vibrate(10);
  }

  render();

  window.setTimeout(() => {
    if (lastPlayedPileId === pileId) {
      lastPlayedPileId = null;
      const el = ui.boardEl.querySelector(`.pile-drop-zone[data-pile-id="${pileId}"]`);
      if (el) el.classList.remove('is-just-played');
    }
  }, 420);

  if (state.status !== 'playing') {
    window.setTimeout(() => showResultModal(), 360);
    return;
  }

  if (outcome.autoEndRecommended) {
    showToast('Hand empty — ending turn automatically', 'info', 1600);
    window.setTimeout(() => handleEndTurn(), 520);
  }
}

async function runAITurn() {
  const token = ++aiRunToken;
  isAITurnRunning = true;
  render();

  await sleep(600);
  if (token !== aiRunToken || !state || state.status !== 'playing') {
    isAITurnRunning = false;
    return;
  }

  const aiPlayer = state.players[state.currentPlayerIndex];
  const moves = chooseAITurnMoves(state);
  const deckEl = document.getElementById('ai-hand-banner');

  for (const move of moves) {
    if (token !== aiRunToken || !state || state.status !== 'playing') break;

    const fromRect = deckEl ? deckEl.getBoundingClientRect() : null;
    const fakeOrigin = fromRect
      ? {
          left: fromRect.left + fromRect.width / 2 - 36,
          top: fromRect.top + fromRect.height / 2 - 54,
          width: 72,
          height: 108,
        }
      : null;
    const pileEl = ui.boardEl.querySelector(`.pile-drop-zone[data-pile-id="${move.pileId}"]`);
    const toRect = pileEl ? pileEl.getBoundingClientRect() : null;

    const prevPileDepth = state.piles[move.pileId].cards.length;
    const pileDir = state.piles[move.pileId].dir;

    const res = playCard(state, move.card, move.pileId);
    if (!res.ok) break;

    await animateCardFlight(move.card, fakeOrigin, toRect, {
      backwards: res.backwards,
      duration: 320,
    });

    if (token !== aiRunToken) break;
    lastPlayedPileId = move.pileId;

    if (res.backwards) {
      const sign = pileDir === 'asc' ? '-10' : '+10';
      const combo = state.turnHistory.filter((m) => m.backwards).length;
      if (combo > bestTrickComboThisGame) bestTrickComboThisGame = combo;
      audioManager.playBackwardsTrick(combo);
      vfxManager.triggerBackwardsTrick(move.pileId, sign, combo);
      showToast(`${aiPlayer.name} used ${sign} trick!`, 'trick', 2000);
    } else if (res.jump === 1 && prevPileDepth > 0) {
      audioManager.playTightJump(pileDir);
      vfxManager.triggerTightJump(move.pileId, pileDir === 'asc' ? '+1' : '-1');
    } else {
      audioManager.playCardPlace(pileDir, res.jump);
      vfxManager.triggerCardImpact(move.pileId);
    }

    render();

    if (state.status !== 'playing') {
      isAITurnRunning = false;
      window.setTimeout(() => showResultModal(), 450);
      return;
    }

    await sleep(420);
  }

  if (token !== aiRunToken || !state || state.status !== 'playing') {
    isAITurnRunning = false;
    return;
  }

  if (canEndTurn(state)) {
    const hadDeck = state.drawPile.length > 0;
    const endRes = endTurn(state);
    isAITurnRunning = false;
    lastPlayedPileId = null;

    if (endRes.drawnCount > 0) {
      audioManager.playDraw(endRes.drawnCount);
    }
    if (hadDeck && state.drawPile.length === 0) {
      audioManager.playDeckEmpty();
      vfxManager.triggerDeckEmpty();
    }

    if (endRes.summary) {
      const tNote =
        endRes.summary.tricksUsed > 0
          ? ` (${endRes.summary.tricksUsed} trick${endRes.summary.tricksUsed === 1 ? '' : 's'}!)`
          : '';
      showToast(
        `${aiPlayer.name} laid ${endRes.summary.cardsLaid} & drew ${endRes.summary.cardsDrawn}${tNote}`,
        'info',
        2600
      );
    }

    render();

    if (state.status !== 'playing') {
      window.setTimeout(() => showResultModal(), 400);
      return;
    }

    if (endRes.skippedPartner) {
      showToast(`${state.players[0].name} has no cards left — ${aiPlayer.name} continues!`, 'info', 2200);
      runAITurn();
    }
  } else {
    isAITurnRunning = false;
    render();
  }
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function handleEndTurn() {
  if (!state || state.status !== 'playing' || !canEndTurn(state)) return;
  if (isAnimating || isAITurnRunning) return;

  const hadDeck = state.drawPile.length > 0;
  const endRes = endTurn(state);
  if (!endRes.ok) return;

  const deckJustEmptied = hadDeck && state.drawPile.length === 0;
  if (endRes.drawnCount > 0) {
    audioManager.playDraw(endRes.drawnCount);
  }
  if (deckJustEmptied) {
    audioManager.playDeckEmpty();
    vfxManager.triggerDeckEmpty();
  }

  selectedCard = null;
  hoveredPileId = null;

  if (state.status !== 'playing') {
    render();
    window.setTimeout(() => showResultModal(), 320);
    return;
  }

  const nextPlayer = state.players[state.currentPlayerIndex];

  if (state.config.mode === 'pass-and-play' && !endRes.skippedPartner) {
    showHandoffCurtain(nextPlayer, endRes.summary, false);
    return;
  }

  if (endRes.skippedPartner && state.players.length > 1) {
    showToast(`Partner finished — ${nextPlayer.name} keeps playing!`, 'info', 2200);
  } else if (deckJustEmptied) {
    showToast('Draw pile is now empty — min 1 card/turn!', 'trick', 2600);
  } else if (endRes.drawnCount > 0 && state.config.mode === 'solo') {
    showToast(`Drew ${endRes.drawnCount} card${endRes.drawnCount === 1 ? '' : 's'}`, 'info', 1300);
  }

  render();

  if (nextPlayer.isAI) {
    runAITurn();
  }
}

function startNewGame() {
  audioManager.unlock();
  audioManager.playShuffle();

  aiRunToken += 1;
  isAITurnRunning = false;
  isAnimating = false;
  isHandHidden = false;
  selectedCard = null;
  hoveredPileId = null;
  lastPlayedPileId = null;
  bestTrickComboThisGame = 0;

  const p1 = ui.inputP1Name.value.trim() || (setupConfig.mode === 'ai-coop' ? 'You' : 'Player 1');
  const p2 =
    setupConfig.mode === 'ai-coop'
      ? 'Partner AI'
      : ui.inputP2Name.value.trim() || 'Player 2';

  state = createGame({
    mode: setupConfig.mode,
    playerNames: setupConfig.mode === 'solo' ? [p1] : [p1, p2],
    minCardsPerTurn: setupConfig.minCardsPerTurn,
    reducedHand: setupConfig.reducedHand,
    startingPlayerIndex: setupConfig.startingPlayerIndex,
  });

  // Reset board markup cleanly
  ui.boardEl.innerHTML = '';
  ui.overlaySetup.classList.add('hidden');
  ui.overlayResult.classList.add('hidden');
  ui.overlayHandoff.classList.add('hidden');
  ui.overlayRules.classList.add('hidden');

  const starter = state.players[state.currentPlayerIndex];

  if (state.config.mode === 'pass-and-play') {
    showHandoffCurtain(starter, null, false);
    return;
  }

  render();

  if (starter.isAI) {
    runAITurn();
  }
}

// Setup screen listeners
document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setupConfig.mode = btn.dataset.mode;
    syncSetupUI();
  });
});

ui.inputP1Name.addEventListener('input', refreshStarterLabels);
ui.inputP2Name.addEventListener('input', refreshStarterLabels);

ui.starterP1.addEventListener('click', () => {
  setupConfig.startingPlayerIndex = 0;
  syncSetupUI();
});
ui.starterP2.addEventListener('click', () => {
  setupConfig.startingPlayerIndex = 1;
  syncSetupUI();
});

ui.toggleMin3.addEventListener('click', () => {
  setupConfig.minCardsPerTurn = setupConfig.minCardsPerTurn === 3 ? 2 : 3;
  syncSetupUI();
});

ui.toggleReducedHand.addEventListener('click', () => {
  setupConfig.reducedHand = !setupConfig.reducedHand;
  syncSetupUI();
});

ui.btnStartGame.addEventListener('click', startNewGame);
ui.btnSetupRules.addEventListener('click', () => ui.overlayRules.classList.remove('hidden'));

// In-game buttons
ui.btnMenu.addEventListener('click', () => {
  syncSetupUI();
  ui.overlaySetup.classList.remove('hidden');
});

ui.btnRules.addEventListener('click', () => {
  toggleAudioPopover(false);
  ui.overlayRules.classList.remove('hidden');
});
ui.btnCloseRules.addEventListener('click', () => ui.overlayRules.classList.add('hidden'));
ui.btnRulesOk.addEventListener('click', () => ui.overlayRules.classList.add('hidden'));

// Audio & Music Library popover controls
ui.btnAudio.addEventListener('click', (ev) => {
  ev.stopPropagation();
  audioManager.unlock();
  toggleAudioPopover();
});
ui.audioPopover.addEventListener('click', (ev) => ev.stopPropagation());
ui.toggleMusic.addEventListener('click', () => {
  audioManager.unlock();
  audioManager.setMusicEnabled(!audioManager.getState().musicEnabled);
});
ui.sliderMusic.addEventListener('input', (ev) => {
  const vol = Number(ev.target.value) / 100;
  audioManager.setMusicVolume(vol);
  audioManager.unlock();
});
ui.toggleSfx.addEventListener('click', () => {
  audioManager.unlock();
  const next = !audioManager.getState().sfxEnabled;
  audioManager.setSfxEnabled(next);
  if (next) audioManager.playSelect();
});
ui.sliderSfx.addEventListener('input', (ev) => {
  const vol = Number(ev.target.value) / 100;
  audioManager.setSfxVolume(vol);
  audioManager.unlock();
  const now = performance.now();
  if (now - lastSfxPreviewAt > 140) {
    lastSfxPreviewAt = now;
    audioManager.playSelect();
  }
});
ui.sliderSfx.addEventListener('change', () => {
  if (audioManager.getState().sfxEnabled) {
    audioManager.playSelect();
  }
});
ui.btnAddTrack.addEventListener('click', () => {
  ui.inputLocalTrack.click();
});
ui.inputLocalTrack.addEventListener('change', () => {
  const file = ui.inputLocalTrack.files && ui.inputLocalTrack.files[0];
  if (file) {
    const added = audioManager.addCustomTrack(file);
    if (added) showToast(`Added track: ${added.title}`, 'info', 2000);
  }
  ui.inputLocalTrack.value = '';
});
document.addEventListener('click', () => {
  if (!ui.audioPopover.classList.contains('hidden')) {
    toggleAudioPopover(false);
  }
});

// Records & Leaderboard modal controls
ui.btnRecords.addEventListener('click', openRecordsModal);
ui.btnSetupRecords.addEventListener('click', openRecordsModal);
ui.btnCloseRecords.addEventListener('click', () => {
  clearResetConfirm();
  ui.overlayRecords.classList.add('hidden');
});
ui.overlayRecords.addEventListener('click', (ev) => {
  if (ev.target === ui.overlayRecords) {
    clearResetConfirm();
    ui.overlayRecords.classList.add('hidden');
  }
});
ui.recordsFilters.querySelectorAll('[data-record-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeRecordFilter = btn.dataset.recordFilter;
    renderRecordsModal();
  });
});
ui.btnExportRecords.addEventListener('click', () => {
  const json = exportRecordsJson();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `the-game-leaderboard-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Leaderboard backup downloaded', 'info', 1800);
});
ui.btnImportRecords.addEventListener('click', () => {
  ui.inputImportRecords.click();
});
ui.inputImportRecords.addEventListener('change', async () => {
  const file = ui.inputImportRecords.files && ui.inputImportRecords.files[0];
  ui.inputImportRecords.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const restored = importRecordsJson(text);
    renderRecordsModal();
    refreshSetupBestScore();
    showToast(`Restored ${restored.entries.length} record${restored.entries.length === 1 ? '' : 's'}`, 'info', 2200);
  } catch (err) {
    showToast(err.message || 'Could not restore backup', 'warn', 2400);
  }
});
ui.btnResetRecords.addEventListener('click', () => {
  if (!ui.btnResetRecords.classList.contains('is-confirming')) {
    ui.btnResetRecords.textContent = 'Confirm Reset?';
    ui.btnResetRecords.classList.add('is-confirming');
    resetConfirmTimer = window.setTimeout(clearResetConfirm, 4000);
    return;
  }
  clearResetConfirm();
  resetLeaderboard();
  renderRecordsModal();
  refreshSetupBestScore();
  showToast('Leaderboard reset', 'info', 1800);
});

// Unlock audio on first user gesture anywhere
const firstGestureUnlock = () => audioManager.unlock();
window.addEventListener('pointerdown', firstGestureUnlock, { once: true, passive: true });
window.addEventListener('keydown', firstGestureUnlock, { once: true, passive: true });

ui.btnHideHand.addEventListener('click', () => {
  if (!state || state.config.mode !== 'pass-and-play' || state.status !== 'playing') return;
  showHandoffCurtain(state.players[state.currentPlayerIndex], null, false);
});

ui.btnRevealHand.addEventListener('click', hideHandoffCurtain);
ui.btnEndTurn.addEventListener('click', handleEndTurn);

ui.btnPlayAgain.addEventListener('click', startNewGame);
ui.btnChangeMode.addEventListener('click', () => {
  ui.overlayResult.classList.add('hidden');
  syncSetupUI();
  ui.overlaySetup.classList.remove('hidden');
});

// Close rules overlay when clicking backdrop
ui.overlayRules.addEventListener('click', (ev) => {
  if (ev.target === ui.overlayRules) ui.overlayRules.classList.add('hidden');
});

// Keyboard shortcuts for desktop players
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (!ui.audioPopover.classList.contains('hidden')) {
      toggleAudioPopover(false);
    } else if (!ui.overlayRecords.classList.contains('hidden')) {
      clearResetConfirm();
      ui.overlayRecords.classList.add('hidden');
    } else if (!ui.overlayRules.classList.contains('hidden')) {
      ui.overlayRules.classList.add('hidden');
    } else if (selectedCard !== null) {
      selectedCard = null;
      render();
    }
    return;
  }

  if (!canHumanInteract()) return;

  if (ev.key >= '1' && ev.key <= '8') {
    const idx = Number(ev.key) - 1;
    const hand = state.players[state.currentPlayerIndex].hand;
    if (idx < hand.length) {
      handleSelectCard(hand[idx], { toggle: true });
    }
    return;
  }

  const pileKeyMap = { q: 0, w: 1, e: 2, r: 3 };
  const lower = ev.key.toLowerCase();
  if (lower in pileKeyMap && selectedCard !== null) {
    handlePlayCard(selectedCard, pileKeyMap[lower], null);
    return;
  }

  if ((ev.key === 'Enter' || ev.key === ' ') && canEndTurn(state)) {
    ev.preventDefault();
    handleEndTurn();
  }
});

// Attach unified pointer input (tap & drag)
attachInputController({
  handEl: ui.handEl,
  boardEl: ui.boardEl,
  tableEl: ui.tableEl,
  canInteract: canHumanInteract,
  getValidPiles: (card) => (state ? getValidPilesForCard(state, card) : []),
  onSelectCard: handleSelectCard,
  onPlayCard: handlePlayCard,
  onHoverPileChange: (pileId) => {
    hoveredPileId = pileId;
    render();
  },
});

// Initialize VFX, audio UI, and setup view
vfxManager.init();
audioManager.subscribe(syncAudioUI);
syncAudioUI();
syncSetupUI();
