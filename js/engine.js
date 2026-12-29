/**
 * Core rules engine for "The Game" (Steffen Benndorf / NSV).
 * Pure ES module with zero external runtime dependencies.
 */

export const MIN_CARD = 2;
export const MAX_CARD = 99;
export const TOTAL_CARDS = MAX_CARD - MIN_CARD + 1; // 98

/**
 * Returns the standard (or Expert reduced) hand size for a player count.
 * Rules PDF:
 * - 1-player: 8 cards (Expert reduced: 7)
 * - 2-player: 7 cards (Expert reduced: 6)
 * - 3-5 player: 6 cards (Expert reduced: 5)
 */
export function getHandLimit(playerCount, reducedHand = false) {
  const base = playerCount === 1 ? 8 : playerCount === 2 ? 7 : 6;
  return reducedHand ? base - 1 : base;
}

/**
 * Creates a sorted ascending copy of a number array.
 */
export function sortHand(hand) {
  return [...hand].sort((a, b) => a - b);
}

/**
 * Fisher-Yates shuffle using provided RNG (returns a new array).
 */
export function shuffle(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Returns the current top visible number on a pile (or its row card anchor if empty).
 */
export function getPileTop(pile) {
  return pile.cards.length > 0 ? pile.cards[pile.cards.length - 1] : pile.start;
}

/**
 * Checks whether playing `card` on `pile` triggers the exact +/- 10 backwards trick.
 * Note: Cannot trigger on an empty pile (1 - 10 = -9, 100 + 10 = 110).
 */
export function isBackwardsTrick(card, pile) {
  if (pile.cards.length === 0) return false;
  const top = getPileTop(pile);
  return pile.dir === 'asc' ? card === top - 10 : card === top + 10;
}

/**
 * Checks whether `card` can legally be played on `pile`.
 */
export function canPlayCard(card, pile) {
  const top = getPileTop(pile);
  if (pile.dir === 'asc') {
    return card > top || (pile.cards.length > 0 && card === top - 10);
  }
  return card < top || (pile.cards.length > 0 && card === top + 10);
}

/**
 * Minimum cards required on the current turn.
 * Official rule: 2 (or 3 in Expert mode) while draw pile has cards; 1 once empty.
 */
export function getMinRequiredForTurn(state) {
  return state.drawPile.length > 0 ? state.config.minCardsPerTurn : 1;
}

/**
 * Returns pile IDs where `card` can legally be placed.
 */
export function getValidPilesForCard(state, card) {
  return state.piles.filter((pile) => canPlayCard(card, pile)).map((pile) => pile.id);
}

/**
 * Returns true if the given player has at least one legal move on any pile.
 */
export function hasAnyValidMove(state, playerIndex = state.currentPlayerIndex) {
  const player = state.players[playerIndex];
  if (!player) return false;
  return player.hand.some((card) => state.piles.some((pile) => canPlayCard(card, pile)));
}

/**
 * Returns remaining cards count (draw pile + all players' hands).
 */
export function getRemainingCount(state) {
  const handCards = state.players.reduce((sum, p) => sum + p.hand.length, 0);
  return state.drawPile.length + handCards;
}

/**
 * Computes the official end-of-game rating from the current state.
 */
export function computeResult(state) {
  const remaining = getRemainingCount(state);
  const played = TOTAL_CARDS - remaining;

  if (remaining === 0) {
    return {
      remaining,
      played,
      rating: 'victory',
      label: 'You Beat The Game!',
      description: 'All 98 cards laid! Ready to try an Expert mode?',
    };
  }
  if (remaining < 10) {
    return {
      remaining,
      played,
      rating: 'excellent',
      label: 'Excellent Result!',
      description: 'Less than 10 cards left — outstanding card play!',
    };
  }
  if (remaining < 20) {
    return {
      remaining,
      played,
      rating: 'good',
      label: 'Strong Effort',
      description: 'So close to single digits. Tighten those jumps!',
    };
  }
  return {
    remaining,
    played,
    rating: 'defeat',
    label: 'The Game Wins',
    description: 'Plan backwards tricks and save low-jump plays for tight spots.',
  };
}

/**
 * Creates a brand-new game state.
 */
export function createGame(options = {}) {
  const mode = options.mode || 'solo'; // 'solo' | 'pass-and-play' | 'ai-coop'
  const minCardsPerTurn = options.minCardsPerTurn === 3 ? 3 : 2;
  const reducedHand = Boolean(options.reducedHand);
  const rng = options.rng || Math.random;

  let players;
  if (mode === 'solo') {
    const p1Name = (options.playerNames && options.playerNames[0]) || 'Player 1';
    players = [{ id: 0, name: p1Name, isAI: false, hand: [] }];
  } else if (mode === 'ai-coop') {
    const p1Name = (options.playerNames && options.playerNames[0]) || 'You';
    const aiName = (options.playerNames && options.playerNames[1]) || 'Partner AI';
    players = [
      { id: 0, name: p1Name, isAI: false, hand: [] },
      { id: 1, name: aiName, isAI: true, hand: [] },
    ];
  } else {
    const p1Name = (options.playerNames && options.playerNames[0]) || 'Player 1';
    const p2Name = (options.playerNames && options.playerNames[1]) || 'Player 2';
    players = [
      { id: 0, name: p1Name, isAI: false, hand: [] },
      { id: 1, name: p2Name, isAI: false, hand: [] },
    ];
  }

  const handLimit = getHandLimit(players.length, reducedHand);
  const startingPlayerIndex =
    players.length > 1 && options.startingPlayerIndex === 1 ? 1 : 0;

  const fullDeck = [];
  for (let n = MIN_CARD; n <= MAX_CARD; n += 1) {
    fullDeck.push(n);
  }
  const drawPile = shuffle(fullDeck, rng);

  // Deal starting hands
  for (const player of players) {
    const dealt = drawPile.splice(0, handLimit);
    player.hand = sortHand(dealt);
  }

  const piles = [
    { id: 0, dir: 'asc', start: 1, target: 99, cards: [] },
    { id: 1, dir: 'asc', start: 1, target: 99, cards: [] },
    { id: 2, dir: 'desc', start: 100, target: 2, cards: [] },
    { id: 3, dir: 'desc', start: 100, target: 2, cards: [] },
  ];

  const state = {
    config: {
      mode,
      minCardsPerTurn,
      reducedHand,
      handLimit,
      playerCount: players.length,
    },
    piles,
    drawPile,
    players,
    currentPlayerIndex: startingPlayerIndex,
    cardsPlayedThisTurn: 0,
    turnNumber: 1,
    totalCardsPlayed: 0,
    turnHistory: [],
    lastTurnSummary: null,
    status: 'playing', // 'playing' | 'won' | 'lost'
    result: null,
  };

  // Edge-case safeguard if dealt hand somehow has no legal moves (virtually impossible)
  if (!hasAnyValidMove(state, startingPlayerIndex)) {
    state.status = 'lost';
    state.result = computeResult(state);
  }

  return state;
}

/**
 * Returns true if the active player is allowed to end their current turn.
 */
export function canEndTurn(state) {
  if (state.status !== 'playing') return false;
  const active = state.players[state.currentPlayerIndex];
  if (!active) return false;
  if (active.hand.length === 0) return state.cardsPlayedThisTurn > 0;
  return state.cardsPlayedThisTurn >= getMinRequiredForTurn(state);
}

/**
 * Plays `card` from the active player's hand onto `pileId`.
 * Mutates `state` in place and returns an outcome object.
 */
export function playCard(state, card, pileId) {
  if (state.status !== 'playing') {
    return { ok: false, reason: 'game_over' };
  }

  const playerIndex = state.currentPlayerIndex;
  const player = state.players[playerIndex];
  const pile = state.piles.find((p) => p.id === pileId);
  if (!player || !pile) {
    return { ok: false, reason: 'invalid_target' };
  }

  const cardIdx = player.hand.indexOf(card);
  if (cardIdx === -1) {
    return { ok: false, reason: 'card_not_in_hand' };
  }

  if (!canPlayCard(card, pile)) {
    return { ok: false, reason: 'illegal_move' };
  }

  const prevTop = getPileTop(pile);
  const backwards = isBackwardsTrick(card, pile);
  const jump = Math.abs(card - prevTop);

  player.hand.splice(cardIdx, 1);
  pile.cards.push(card);
  state.cardsPlayedThisTurn += 1;
  state.totalCardsPlayed += 1;

  const moveRecord = {
    card,
    pileId,
    prevTop,
    backwards,
    jump,
    playerIndex,
  };
  state.turnHistory.push(moveRecord);

  // Check immediate victory: draw pile empty and all hands empty
  if (
    state.drawPile.length === 0 &&
    state.players.every((p) => p.hand.length === 0)
  ) {
    state.status = 'won';
    state.result = computeResult(state);
    return {
      ok: true,
      backwards,
      jump,
      prevTop,
      autoEndRecommended: false,
      status: state.status,
    };
  }

  // Check immediate defeat: player still owes minimum cards and has no legal moves
  const minReq = getMinRequiredForTurn(state);
  const stillNeedsCards =
    state.cardsPlayedThisTurn < minReq && player.hand.length > 0;
  if (stillNeedsCards && !hasAnyValidMove(state, playerIndex)) {
    state.status = 'lost';
    state.result = computeResult(state);
    return {
      ok: true,
      backwards,
      jump,
      prevTop,
      autoEndRecommended: false,
      status: state.status,
    };
  }

  return {
    ok: true,
    backwards,
    jump,
    prevTop,
    autoEndRecommended: player.hand.length === 0 && state.status === 'playing',
    status: state.status,
  };
}

/**
 * Ends the active player's turn, refills their hand from the draw pile,
 * advances to the next player with cards, and checks if the new player is stuck.
 */
export function endTurn(state) {
  if (!canEndTurn(state)) {
    return { ok: false, reason: 'minimum_not_met' };
  }

  const prevIndex = state.currentPlayerIndex;
  const prevPlayer = state.players[prevIndex];
  const cardsLaid = state.cardsPlayedThisTurn;
  const tricksUsed = state.turnHistory.filter((m) => m.backwards).length;

  // Draw cards back up to hand limit
  const needed = Math.max(0, state.config.handLimit - prevPlayer.hand.length);
  const drawCount = Math.min(needed, state.drawPile.length);
  const drawnCards = state.drawPile.splice(0, drawCount);
  prevPlayer.hand = sortHand([...prevPlayer.hand, ...drawnCards]);

  state.lastTurnSummary = {
    playerIndex: prevIndex,
    playerName: prevPlayer.name,
    cardsLaid,
    cardsDrawn: drawCount,
    tricksUsed,
    moves: [...state.turnHistory],
  };

  state.cardsPlayedThisTurn = 0;
  state.turnHistory = [];
  state.turnNumber += 1;

  // If everything is gone (defensive check)
  if (
    state.drawPile.length === 0 &&
    state.players.every((p) => p.hand.length === 0)
  ) {
    state.status = 'won';
    state.result = computeResult(state);
    return { ok: true, drawnCount: drawCount, status: state.status, nextPlayerIndex: prevIndex };
  }

  // Advance to next player who still has cards
  let nextIndex = prevIndex;
  for (let step = 1; step <= state.players.length; step += 1) {
    const candidate = (prevIndex + step) % state.players.length;
    if (state.players[candidate].hand.length > 0) {
      nextIndex = candidate;
      break;
    }
  }
  state.currentPlayerIndex = nextIndex;

  // Check if next player can meet their turn start (must have at least 1 valid move)
  if (!hasAnyValidMove(state, nextIndex)) {
    state.status = 'lost';
    state.result = computeResult(state);
  }

  return {
    ok: true,
    drawnCount: drawCount,
    status: state.status,
    nextPlayerIndex: state.currentPlayerIndex,
    skippedPartner: state.players.length > 1 && nextIndex === prevIndex,
    summary: state.lastTurnSummary,
  };
}

/**
 * Formats a card number with the authentic NSV trailing dot on orientation-ambiguous
 * numbers containing only 6, 8, 9 (matches the physical deck inspiration images).
 */
export function formatCardNumber(n) {
  const s = String(n);
  if (n === 6 || n === 9 || n === 66 || n === 68 || n === 69 || n === 86 || n === 89 || n === 96 || n === 98 || n === 99) {
    return `${s}.`;
  }
  return s;
}
