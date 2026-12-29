import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createGame,
  canPlayCard,
  isBackwardsTrick,
  getPileTop,
  getMinRequiredForTurn,
  hasAnyValidMove,
  canEndTurn,
  playCard,
  endTurn,
  computeResult,
  formatCardNumber,
  TOTAL_CARDS,
} from '../js/engine.js';
import { chooseAITurnMoves } from '../js/ai.js';

function makeSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('Deck integrity and initial hand sizes across modes and expert rules', () => {
  const soloStd = createGame({ mode: 'solo', rng: makeSeededRng(1) });
  assert.equal(soloStd.players.length, 1);
  assert.equal(soloStd.players[0].hand.length, 8);
  assert.equal(soloStd.drawPile.length, 90);
  const allSolo = [...soloStd.players[0].hand, ...soloStd.drawPile].sort((a, b) => a - b);
  assert.equal(allSolo.length, TOTAL_CARDS);
  assert.equal(allSolo[0], 2);
  assert.equal(allSolo[allSolo.length - 1], 99);
  assert.equal(new Set(allSolo).size, TOTAL_CARDS);

  const soloExp = createGame({ mode: 'solo', reducedHand: true, minCardsPerTurn: 3, rng: makeSeededRng(2) });
  assert.equal(soloExp.players[0].hand.length, 7);
  assert.equal(soloExp.drawPile.length, 91);
  assert.equal(getMinRequiredForTurn(soloExp), 3);

  const twoStd = createGame({ mode: 'pass-and-play', rng: makeSeededRng(3) });
  assert.equal(twoStd.players.length, 2);
  assert.equal(twoStd.players[0].hand.length, 7);
  assert.equal(twoStd.players[1].hand.length, 7);
  assert.equal(twoStd.drawPile.length, 84);
  const allTwo = [...twoStd.players[0].hand, ...twoStd.players[1].hand, ...twoStd.drawPile];
  assert.equal(new Set(allTwo).size, TOTAL_CARDS);

  const twoExp = createGame({ mode: 'ai-coop', reducedHand: true, minCardsPerTurn: 3, rng: makeSeededRng(4) });
  assert.equal(twoExp.players[0].hand.length, 6);
  assert.equal(twoExp.players[1].hand.length, 6);
  assert.equal(twoExp.drawPile.length, 86);
  assert.equal(twoExp.players[1].isAI, true);
});

test('Ascending/descending rules and backwards trick validation including edges', () => {
  const ascEmpty = { id: 0, dir: 'asc', start: 1, target: 99, cards: [] };
  const descEmpty = { id: 2, dir: 'desc', start: 100, target: 2, cards: [] };

  assert.equal(canPlayCard(2, ascEmpty), true);
  assert.equal(isBackwardsTrick(2, ascEmpty), false);
  assert.equal(canPlayCard(99, descEmpty), true);
  assert.equal(isBackwardsTrick(99, descEmpty), false);

  const asc47 = { id: 0, dir: 'asc', start: 1, target: 99, cards: [47] };
  assert.equal(canPlayCard(48, asc47), true);
  assert.equal(isBackwardsTrick(48, asc47), false);
  assert.equal(canPlayCard(37, asc47), true);
  assert.equal(isBackwardsTrick(37, asc47), true);
  assert.equal(canPlayCard(38, asc47), false);
  assert.equal(canPlayCard(36, asc47), false);

  // Edge case: 2 on ascending 12
  const asc12 = { id: 0, dir: 'asc', start: 1, target: 99, cards: [12] };
  assert.equal(canPlayCard(2, asc12), true);
  assert.equal(isBackwardsTrick(2, asc12), true);

  // Descending backwards trick: 75 on 65
  const desc65 = { id: 2, dir: 'desc', start: 100, target: 2, cards: [65] };
  assert.equal(canPlayCard(64, desc65), true);
  assert.equal(canPlayCard(75, desc65), true);
  assert.equal(isBackwardsTrick(75, desc65), true);
  assert.equal(canPlayCard(74, desc65), false);
  assert.equal(canPlayCard(76, desc65), false);

  // Edge case: 99 on descending 89
  const desc89 = { id: 2, dir: 'desc', start: 100, target: 2, cards: [89] };
  assert.equal(canPlayCard(99, desc89), true);
  assert.equal(isBackwardsTrick(99, desc89), true);
});

test('Chaining multiple backwards tricks and normal plays in a single turn', () => {
  const state = createGame({ mode: 'solo', rng: makeSeededRng(10) });
  state.piles[0].cards = [47];
  state.piles[2].cards = [65];
  state.players[0].hand = [27, 37, 50, 75, 85, 88, 90, 95];

  let r = playCard(state, 37, 0);
  assert.equal(r.ok, true);
  assert.equal(r.backwards, true);

  r = playCard(state, 27, 0);
  assert.equal(r.ok, true);
  assert.equal(r.backwards, true);

  r = playCard(state, 75, 2);
  assert.equal(r.ok, true);
  assert.equal(r.backwards, true);

  r = playCard(state, 85, 2);
  assert.equal(r.ok, true);
  assert.equal(r.backwards, true);

  assert.equal(getPileTop(state.piles[0]), 27);
  assert.equal(getPileTop(state.piles[2]), 85);
  assert.equal(state.cardsPlayedThisTurn, 4);
  assert.equal(canEndTurn(state), true);

  const endRes = endTurn(state);
  assert.equal(endRes.ok, true);
  assert.equal(endRes.drawnCount, 4);
  assert.equal(state.players[0].hand.length, 8);
});

test('Minimum cards per turn drops to 1 when draw pile is empty (including Expert mode)', () => {
  const state = createGame({ mode: 'solo', minCardsPerTurn: 3, rng: makeSeededRng(7) });
  state.drawPile = [55];
  state.piles[0].cards = [10];
  state.piles[1].cards = [10];
  state.piles[2].cards = [90];
  state.piles[3].cards = [90];
  state.players[0].hand = [20, 21, 22, 23, 24, 25, 26, 27];

  assert.equal(getMinRequiredForTurn(state), 3);
  playCard(state, 20, 0);
  playCard(state, 21, 0);
  assert.equal(canEndTurn(state), false);
  playCard(state, 22, 0);
  assert.equal(canEndTurn(state), true);

  const end1 = endTurn(state);
  assert.equal(end1.drawnCount, 1);
  assert.equal(state.drawPile.length, 0);
  assert.equal(getMinRequiredForTurn(state), 1);

  playCard(state, 23, 0);
  assert.equal(canEndTurn(state), true);
});

test('2-player skips empty-handed partner once draw pile is empty and detects victory', () => {
  const state = createGame({ mode: 'pass-and-play', rng: makeSeededRng(11) });
  state.drawPile = [];
  state.piles[0].cards = [40];
  state.piles[1].cards = [40];
  state.piles[2].cards = [80];
  state.piles[3].cards = [80];
  state.players[0].hand = [41];
  state.players[1].hand = [42, 79];
  state.totalCardsPlayed = TOTAL_CARDS - 3;

  const p1Move = playCard(state, 41, 0);
  assert.equal(p1Move.ok, true);
  assert.equal(p1Move.autoEndRecommended, true);
  assert.equal(state.status, 'playing');

  const end1 = endTurn(state);
  assert.equal(end1.nextPlayerIndex, 1);

  // Player 2 plays 42 on pile 0, ends turn, partner has 0 cards so Player 2 goes again!
  playCard(state, 42, 0);
  const end2 = endTurn(state);
  assert.equal(end2.nextPlayerIndex, 1);
  assert.equal(end2.skippedPartner, true);

  // Player 2 lays final card -> immediate victory
  const winMove = playCard(state, 79, 2);
  assert.equal(winMove.ok, true);
  assert.equal(state.status, 'won');
  assert.equal(state.result.remaining, 0);
  assert.equal(state.result.rating, 'victory');
});

test('Defeat detection mid-turn when fewer than minRequired cards played vs no defeat when met', () => {
  // Case A: Mid-turn defeat (played 1 of 2, no valid 2nd move)
  const stuckState = createGame({ mode: 'solo', rng: makeSeededRng(12) });
  stuckState.piles[0].cards = [90];
  stuckState.piles[1].cards = [90];
  stuckState.piles[2].cards = [10];
  stuckState.piles[3].cards = [10];
  stuckState.players[0].hand = [50, 91]; // Only 91 is legal on pile 0; after that, 50 cannot go anywhere!

  const r1 = playCard(stuckState, 91, 0);
  assert.equal(r1.ok, true);
  assert.equal(stuckState.status, 'lost');
  assert.equal(stuckState.result.rating, 'defeat');

  // Case B: Met minimum (2 of 2) with no more moves -> STILL playing so player can end turn & draw!
  const okState = createGame({ mode: 'solo', rng: makeSeededRng(13) });
  okState.piles[0].cards = [90];
  okState.piles[1].cards = [90];
  okState.piles[2].cards = [10];
  okState.piles[3].cards = [10];
  okState.players[0].hand = [50, 91, 92];

  playCard(okState, 91, 0);
  assert.equal(okState.status, 'playing');
  playCard(okState, 92, 0);
  assert.equal(okState.status, 'playing');
  assert.equal(hasAnyValidMove(okState), false);
  assert.equal(canEndTurn(okState), true);
});

test('Official score rating tiers', () => {
  const s = createGame({ mode: 'solo', rng: makeSeededRng(20) });
  s.drawPile = [];
  s.players[0].hand = [];
  assert.equal(computeResult(s).rating, 'victory');

  s.players[0].hand = [2, 3, 4, 5, 6, 7, 8, 9, 10]; // 9
  assert.equal(computeResult(s).rating, 'excellent');

  s.players[0].hand = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]; // 10
  assert.equal(computeResult(s).rating, 'good');

  s.players[0].hand = Array.from({ length: 20 }, (_, i) => i + 2); // 20
  assert.equal(computeResult(s).rating, 'defeat');
});

test('AI partner prefers backwards tricks and plays full legal seeded games', () => {
  // Backwards trick preference
  const trickState = createGame({ mode: 'ai-coop', rng: makeSeededRng(99) });
  trickState.currentPlayerIndex = 1;
  trickState.piles[0].cards = [47];
  trickState.piles[1].cards = [20];
  trickState.piles[2].cards = [80];
  trickState.piles[3].cards = [90];
  trickState.players[1].hand = [37, 48, 55, 60, 70, 72, 75];
  const trickMoves = chooseAITurnMoves(trickState);
  assert.equal(trickMoves.some((m) => m.card === 37 && m.pileId === 0), true);

  // Full seeded game simulations
  for (let seed = 1; seed <= 10; seed += 1) {
    const game = createGame({
      mode: 'ai-coop',
      minCardsPerTurn: seed % 3 === 0 ? 3 : 2,
      rng: makeSeededRng(seed * 777),
    });

    let safety = 0;
    while (game.status === 'playing' && safety < 120) {
      safety += 1;
      const moves = chooseAITurnMoves(game);
      if (moves.length === 0) break;
      for (const m of moves) {
        if (game.status !== 'playing') break;
        const res = playCard(game, m.card, m.pileId);
        assert.equal(res.ok, true, `AI produced illegal move ${JSON.stringify(m)} on seed ${seed}`);
      }
      if (game.status === 'playing' && canEndTurn(game)) {
        endTurn(game);
      }
    }
    assert.ok(game.status === 'won' || game.status === 'lost', `Game did not terminate on seed ${seed}`);
  }
});

test('NSV trailing dot formatting for ambiguous numerals', () => {
  assert.equal(formatCardNumber(6), '6.');
  assert.equal(formatCardNumber(9), '9.');
  assert.equal(formatCardNumber(96), '96.');
  assert.equal(formatCardNumber(37), '37');
  assert.equal(formatCardNumber(80), '80');
  assert.equal(formatCardNumber(60), '60');
});
