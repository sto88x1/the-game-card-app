/**
 * Cooperative AI Partner for "The Game".
 * Fair play guarantee: ONLY inspects public piles, draw pile count, config,
 * and its own hand. Never reads any human player's hand or draw pile order.
 */

import { canPlayCard, getMinRequiredForTurn, getPileTop, isBackwardsTrick } from './engine.js';

function clonePiles(piles) {
  return piles.map((p) => ({
    id: p.id,
    dir: p.dir,
    start: p.start,
    target: p.target,
    cards: p.cards.length > 0 ? [p.cards[p.cards.length - 1]] : [],
  }));
}

/**
 * Scores a single move on a pile state. Higher is better.
 */
function scoreMove(card, pile, remainingDeckCount) {
  if (isBackwardsTrick(card, pile)) {
    return 100;
  }

  const top = getPileTop(pile);
  const jump = Math.abs(card - top);

  // Small jumps are strongly rewarded; large jumps penalized heavily
  let score = -jump * 2.2;
  if (jump === 1) score += 8;
  else if (jump <= 3) score += 4;
  else if (jump > 10) score -= (jump - 10) * 1.4;
  else if (jump > 20) score -= (jump - 20) * 2.0;

  // Late-game flexibility bonus: avoid jumping way past the midpoint on fresh piles
  if (remainingDeckCount > 20 && pile.cards.length === 0 && jump > 15) {
    score -= 10;
  }

  return score;
}

/**
 * Evaluates a resulting board state after a sequence of moves to keep piles healthy.
 */
function scoreBoard(piles, hand, totalMoveScore) {
  const ascTops = piles.filter((p) => p.dir === 'asc').map(getPileTop);
  const descTops = piles.filter((p) => p.dir === 'desc').map(getPileTop);

  // Remaining headroom across all 4 piles
  const ascRoom = (100 - ascTops[0]) + (100 - ascTops[1]);
  const descRoom = (descTops[0] - 1) + (descTops[1] - 1);
  const roomBonus = (ascRoom + descRoom) * 0.25;

  // Bonus if remaining hand still contains a potential -10 / +10 trick
  let trickPotential = 0;
  for (const card of hand) {
    for (const pile of piles) {
      if (isBackwardsTrick(card, pile)) {
        trickPotential += 12;
      } else if (pile.dir === 'asc' && card > getPileTop(pile) && hand.includes(card - 10)) {
        trickPotential += 5;
      } else if (pile.dir === 'desc' && card < getPileTop(pile) && hand.includes(card + 10)) {
        trickPotential += 5;
      }
    }
  }

  return totalMoveScore + roomBonus + trickPotential;
}

/**
 * Beam search for the best mandatory sequence of length `targetLen`.
 */
function findBestMandatorySequence(startPiles, startHand, targetLen, remainingDeckCount) {
  const BEAM_WIDTH = 40;
  let frontier = [
    {
      piles: clonePiles(startPiles),
      hand: [...startHand],
      moves: [],
      moveScore: 0,
      evalScore: 0,
    },
  ];

  let bestComplete = null;

  for (let depth = 1; depth <= targetLen; depth += 1) {
    const nextFrontier = [];

    for (const node of frontier) {
      for (let hi = 0; hi < node.hand.length; hi += 1) {
        const card = node.hand[hi];
        for (let pi = 0; pi < node.piles.length; pi += 1) {
          const pile = node.piles[pi];
          if (!canPlayCard(card, pile)) continue;

          const mScore = scoreMove(card, pile, remainingDeckCount);
          const nextPiles = clonePiles(node.piles);
          nextPiles[pi].cards = [card];
          const nextHand = [...node.hand];
          nextHand.splice(hi, 1);
          const nextMoves = [...node.moves, { card, pileId: pile.id }];
          const totalMoveScore = node.moveScore + mScore;
          const evalScore = scoreBoard(nextPiles, nextHand, totalMoveScore);

          nextFrontier.push({
            piles: nextPiles,
            hand: nextHand,
            moves: nextMoves,
            moveScore: totalMoveScore,
            evalScore,
          });
        }
      }
    }

    if (nextFrontier.length === 0) {
      // Cannot reach full targetLen (partial/stuck turn)
      break;
    }

    nextFrontier.sort((a, b) => b.evalScore - a.evalScore);
    frontier = nextFrontier.slice(0, BEAM_WIDTH);
    bestComplete = frontier[0];
  }

  return bestComplete;
}

/**
 * Returns an ordered array of `{ card, pileId }` moves for the AI partner's turn.
 */
export function chooseAITurnMoves(state) {
  const aiPlayer = state.players[state.currentPlayerIndex];
  if (!aiPlayer || aiPlayer.hand.length === 0) return [];

  const minReq = Math.min(getMinRequiredForTurn(state), aiPlayer.hand.length);
  const deckCount = state.drawPile.length;

  const base = findBestMandatorySequence(state.piles, aiPlayer.hand, minReq, deckCount);
  if (!base) return [];

  const moves = [...base.moves];
  const simPiles = clonePiles(base.piles);
  const remHand = [...base.hand];

  // If we could not meet the minimum, return whatever moves were found
  if (moves.length < minReq) {
    return moves;
  }

  // Greedily play extra great cards (any backwards trick, or very small jump)
  const extraJumpLimit = deckCount === 0 ? 5 : 3;

  while (remHand.length > 0) {
    let bestExtra = null;

    for (let hi = 0; hi < remHand.length; hi += 1) {
      const card = remHand[hi];
      for (let pi = 0; pi < simPiles.length; pi += 1) {
        const pile = simPiles[pi];
        if (!canPlayCard(card, pile)) continue;

        const backwards = isBackwardsTrick(card, pile);
        const jump = Math.abs(card - getPileTop(pile));

        // Check if playing this card unlocks an immediate backwards trick from hand
        const unlocksTrick =
          (pile.dir === 'asc' && remHand.includes(card - 10)) ||
          (pile.dir === 'desc' && remHand.includes(card + 10));

        if (!backwards && jump > extraJumpLimit && !unlocksTrick) {
          continue;
        }

        const value = backwards ? 200 : unlocksTrick ? 60 - jump : 20 - jump * 3;
        if (!bestExtra || value > bestExtra.value) {
          bestExtra = { hi, pi, card, pileId: pile.id, value };
        }
      }
    }

    if (!bestExtra) break;

    moves.push({ card: bestExtra.card, pileId: bestExtra.pileId });
    simPiles[bestExtra.pi].cards = [bestExtra.card];
    remHand.splice(bestExtra.hi, 1);
  }

  return moves;
}
