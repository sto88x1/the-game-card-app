import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RECORDS_STORAGE_KEY,
  LEGACY_STATS_KEY,
  MAX_LEADERBOARD_ENTRIES,
  loadRecords,
  recordGameRun,
  getSummaryForConfig,
  getAggregateStats,
  getLeaderboardEntries,
  resetLeaderboard,
  exportRecordsJson,
  importRecordsJson,
} from '../js/records.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function makeFakeState({ mode = 'solo', min = 2, reduced = false, remaining = 10, turns = 12, names = ['Player 1'] }) {
  const rating = remaining === 0 ? 'victory' : remaining < 10 ? 'excellent' : remaining < 20 ? 'good' : 'defeat';
  return {
    config: { mode, minCardsPerTurn: min, reducedHand: reduced },
    players: names.map((name) => ({ name })),
    turnNumber: turns,
    result: { remaining, played: 98 - remaining, rating },
  };
}

test('Records sorting order (remaining ASC, turns ASC, dateIso DESC) and mode filters', () => {
  const store = createMemoryStorage();
  recordGameRun(makeFakeState({ mode: 'solo', remaining: 12, turns: 15 }), { dateIso: '2026-12-01T10:00:00Z', bestTrickCombo: 1 }, store);
  recordGameRun(makeFakeState({ mode: 'solo', remaining: 4, turns: 19 }), { dateIso: '2026-12-02T10:00:00Z', bestTrickCombo: 2 }, store);
  recordGameRun(makeFakeState({ mode: 'solo', remaining: 4, turns: 14 }), { dateIso: '2026-12-03T10:00:00Z', bestTrickCombo: 3 }, store);
  recordGameRun(makeFakeState({ mode: 'ai-coop', remaining: 0, turns: 16, names: ['You', 'Partner AI'] }), { dateIso: '2026-12-04T10:00:00Z', bestTrickCombo: 2 }, store);

  const all = getLeaderboardEntries('all', 10, store);
  assert.equal(all.length, 4);
  assert.equal(all[0].remaining, 0);
  assert.equal(all[0].mode, 'ai-coop');
  assert.equal(all[1].remaining, 4);
  assert.equal(all[1].turns, 14);
  assert.equal(all[2].remaining, 4);
  assert.equal(all[2].turns, 19);
  assert.equal(all[3].remaining, 12);

  const solo = getLeaderboardEntries('solo', 10, store);
  assert.equal(solo.length, 3);
  assert.equal(solo[0].bestTrickCombo, 3);

  const aggAll = getAggregateStats('all', store);
  assert.equal(aggAll.games, 4);
  assert.equal(aggAll.wins, 1);
  assert.equal(aggAll.excellent, 2);
  assert.equal(aggAll.bestRemaining, 0);
  assert.equal(aggAll.bestCombo, 3);
  assert.equal(aggAll.winRate, 25);

  const soloSummary = getSummaryForConfig({ mode: 'solo', minCardsPerTurn: 2, reducedHand: false }, store);
  assert.equal(soloSummary.bestRemaining, 4);
  assert.equal(soloSummary.games, 3);
  assert.equal(soloSummary.wins, 0);
});

test('Top-50 cap keeps best runs', () => {
  const store = createMemoryStorage();
  for (let i = 0; i < MAX_LEADERBOARD_ENTRIES + 12; i += 1) {
    recordGameRun(
      makeFakeState({ mode: 'solo', remaining: i % 40, turns: 10 + (i % 8) }),
      { dateIso: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T12:00:00Z` },
      store
    );
  }
  const entries = getLeaderboardEntries('all', 100, store);
  assert.equal(entries.length, MAX_LEADERBOARD_ENTRIES);
  assert.equal(entries[0].remaining, 0);
});

test('Legacy v1 stats migration works cleanly', () => {
  const legacy = { solo_m2_r0: { bestRemaining: 7, games: 5, wins: 0 } };
  const store = createMemoryStorage({ [LEGACY_STATS_KEY]: JSON.stringify(legacy) });
  const loaded = loadRecords(store);
  assert.equal(loaded.version, 2);
  assert.equal(loaded.summaryByKey.solo_m2_r0.bestRemaining, 7);
  assert.equal(loaded.summaryByKey.solo_m2_r0.games, 5);
  assert.ok(store.getItem(RECORDS_STORAGE_KEY));
});

test('resetLeaderboard wipes current and legacy keys', () => {
  const store = createMemoryStorage({ [LEGACY_STATS_KEY]: JSON.stringify({ solo_m2_r0: { bestRemaining: 3, games: 2, wins: 0 } }) });
  recordGameRun(makeFakeState({ mode: 'solo', remaining: 5 }), {}, store);
  assert.equal(getLeaderboardEntries('all', 10, store).length, 1);

  resetLeaderboard(store);
  assert.equal(store.getItem(LEGACY_STATS_KEY), null);
  assert.equal(getLeaderboardEntries('all', 10, store).length, 0);
  assert.equal(getAggregateStats('all', store).games, 0);
  assert.equal(getAggregateStats('all', store).bestRemaining, null);
});

test('exportRecordsJson / importRecordsJson round-trip and malformed input rejection', () => {
  const storeA = createMemoryStorage();
  recordGameRun(makeFakeState({ mode: 'pass-and-play', remaining: 2, names: ['Alice', 'Bob'] }), { bestTrickCombo: 4 }, storeA);
  const json = exportRecordsJson(storeA);

  const storeB = createMemoryStorage();
  const restored = importRecordsJson(json, storeB);
  assert.equal(restored.entries.length, 1);
  assert.deepEqual(restored.entries[0].playerNames, ['Alice', 'Bob']);
  assert.equal(restored.entries[0].bestTrickCombo, 4);
  assert.equal(getAggregateStats('pass-and-play', storeB).bestRemaining, 2);

  assert.throws(() => importRecordsJson('not-json', storeB));
  assert.throws(() => importRecordsJson('{"hello":"world"}', storeB));
});
