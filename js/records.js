/**
 * Persistent records & leaderboard store for "The Game".
 * Automatically migrates legacy `the-game-stats-v1` summaries on first load.
 * Pure JS module accepting an optional Storage implementation for unit tests.
 */

import { TOTAL_CARDS } from './engine.js';

export const RECORDS_STORAGE_KEY = 'the-game-records-v2';
export const LEGACY_STATS_KEY = 'the-game-stats-v1';
export const MAX_LEADERBOARD_ENTRIES = 50;

const VALID_MODES = new Set(['solo', 'pass-and-play', 'ai-coop']);
const VALID_RATINGS = new Set(['victory', 'excellent', 'good', 'defeat']);

export function getStatsKey(cfg) {
  return `${cfg.mode}_m${cfg.minCardsPerTurn}_r${cfg.reducedHand ? 1 : 0}`;
}

function defaultStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function createEmptyRecords() {
  return {
    version: 2,
    summaryByKey: {},
    entries: [],
  };
}

function compareEntries(a, b) {
  if (a.remaining !== b.remaining) return a.remaining - b.remaining;
  if (a.turns !== b.turns) return a.turns - b.turns;
  return String(b.dateIso).localeCompare(String(a.dateIso));
}

function sanitizeSummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const games = Math.max(0, Math.floor(Number(raw.games) || 0));
  const wins = Math.max(0, Math.min(games, Math.floor(Number(raw.wins) || 0)));
  const excellent = Math.max(0, Math.min(games, Math.floor(Number(raw.excellent) || 0)));
  let bestRemaining = raw.bestRemaining;
  if (bestRemaining === null || bestRemaining === undefined || !Number.isFinite(Number(bestRemaining))) {
    bestRemaining = null;
  } else {
    bestRemaining = Math.max(0, Math.min(TOTAL_CARDS, Math.floor(Number(bestRemaining))));
  }
  return { bestRemaining, games, wins, excellent };
}

function sanitizeEntry(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const mode = VALID_MODES.has(raw.mode) ? raw.mode : 'solo';
  const remaining = Number(raw.remaining);
  if (!Number.isFinite(remaining)) return null;
  const clampedRemaining = Math.max(0, Math.min(TOTAL_CARDS, Math.floor(remaining)));
  const played = TOTAL_CARDS - clampedRemaining;
  const turns = Math.max(1, Math.floor(Number(raw.turns) || 1));
  const minCardsPerTurn = Number(raw.minCardsPerTurn) === 3 ? 3 : 2;
  const reducedHand = Boolean(raw.reducedHand);
  const bestTrickCombo = Math.max(0, Math.floor(Number(raw.bestTrickCombo) || 0));
  const playerNames = Array.isArray(raw.playerNames)
    ? raw.playerNames.map((n) => String(n || '').trim().slice(0, 16)).filter(Boolean).slice(0, 2)
    : [];
  const defaultNames = mode === 'solo' ? ['Player 1'] : mode === 'ai-coop' ? ['You', 'Partner AI'] : ['Player 1', 'Player 2'];

  let rating = VALID_RATINGS.has(raw.rating) ? raw.rating : null;
  if (!rating) {
    rating = clampedRemaining === 0 ? 'victory' : clampedRemaining < 10 ? 'excellent' : clampedRemaining < 20 ? 'good' : 'defeat';
  }

  let dateIso = typeof raw.dateIso === 'string' && !Number.isNaN(Date.parse(raw.dateIso))
    ? raw.dateIso
    : new Date().toISOString();

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : `rec_${Date.now()}_${fallbackIdx}`,
    dateIso,
    mode,
    playerNames: playerNames.length > 0 ? playerNames : defaultNames,
    minCardsPerTurn,
    reducedHand,
    remaining: clampedRemaining,
    played,
    turns,
    rating,
    bestTrickCombo,
  };
}

function sanitizeRecordsObject(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid records format');
  }
  const summaryByKey = {};
  if (raw.summaryByKey && typeof raw.summaryByKey === 'object') {
    for (const [k, v] of Object.entries(raw.summaryByKey)) {
      if (typeof k !== 'string' || !k) continue;
      const clean = sanitizeSummary(v);
      if (clean) summaryByKey[k] = clean;
    }
  }

  const entries = [];
  if (Array.isArray(raw.entries)) {
    raw.entries.forEach((item, idx) => {
      const clean = sanitizeEntry(item, idx);
      if (clean) entries.push(clean);
    });
  }
  entries.sort(compareEntries);
  if (entries.length > MAX_LEADERBOARD_ENTRIES) {
    entries.length = MAX_LEADERBOARD_ENTRIES;
  }

  return {
    version: 2,
    summaryByKey,
    entries,
  };
}

function migrateLegacyStats(storage) {
  try {
    const legacyRaw = storage.getItem(LEGACY_STATS_KEY);
    if (!legacyRaw) return null;
    const legacy = JSON.parse(legacyRaw);
    if (!legacy || typeof legacy !== 'object') return null;

    const migrated = createEmptyRecords();
    for (const [key, val] of Object.entries(legacy)) {
      const clean = sanitizeSummary(val);
      if (clean) migrated.summaryByKey[key] = clean;
    }
    return migrated;
  } catch {
    return null;
  }
}

export function loadRecords(storage = defaultStorage()) {
  if (!storage) return createEmptyRecords();
  try {
    const raw = storage.getItem(RECORDS_STORAGE_KEY);
    if (raw) {
      return sanitizeRecordsObject(JSON.parse(raw));
    }
    const migrated = migrateLegacyStats(storage);
    if (migrated) {
      saveRecords(migrated, storage);
      return migrated;
    }
  } catch {
    // Fall back to empty records on corrupt storage
  }
  return createEmptyRecords();
}

export function saveRecords(data, storage = defaultStorage()) {
  if (!storage) return;
  try {
    storage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota/storage errors
  }
}

export function recordGameRun(gameState, extra = {}, storage = defaultStorage()) {
  const data = loadRecords(storage);
  const cfg = gameState.config;
  const res = gameState.result;
  const key = getStatsKey(cfg);

  const existing = data.summaryByKey[key] || { bestRemaining: null, games: 0, wins: 0, excellent: 0 };
  const isNewBest = existing.bestRemaining === null || res.remaining < existing.bestRemaining;
  if (isNewBest) existing.bestRemaining = res.remaining;
  existing.games += 1;
  if (res.remaining === 0) existing.wins += 1;
  if (res.remaining > 0 && res.remaining < 10) existing.excellent += 1;
  data.summaryByKey[key] = existing;

  const entry = sanitizeEntry({
    id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    dateIso: extra.dateIso || new Date().toISOString(),
    mode: cfg.mode,
    playerNames: gameState.players.map((p) => p.name),
    minCardsPerTurn: cfg.minCardsPerTurn,
    reducedHand: cfg.reducedHand,
    remaining: res.remaining,
    played: res.played,
    turns: gameState.turnNumber,
    rating: res.rating,
    bestTrickCombo: extra.bestTrickCombo || 0,
  });

  data.entries.push(entry);
  data.entries.sort(compareEntries);
  if (data.entries.length > MAX_LEADERBOARD_ENTRIES) {
    data.entries.length = MAX_LEADERBOARD_ENTRIES;
  }

  saveRecords(data, storage);

  const modeEntries = data.entries.filter((e) => e.mode === entry.mode);
  const rank = modeEntries.findIndex((e) => e.id === entry.id) + 1;

  return {
    isNewBest,
    rank: rank > 0 ? rank : null,
    entry,
  };
}

export function getSummaryForConfig(cfg, storage = defaultStorage()) {
  const data = loadRecords(storage);
  const entry = data.summaryByKey[getStatsKey(cfg)];
  return entry || { bestRemaining: null, games: 0, wins: 0, excellent: 0 };
}

export function getAggregateStats(modeFilter = 'all', storage = defaultStorage()) {
  const data = loadRecords(storage);
  let games = 0;
  let wins = 0;
  let excellent = 0;
  let bestRemaining = null;

  for (const [key, summary] of Object.entries(data.summaryByKey)) {
    if (modeFilter !== 'all' && !key.startsWith(`${modeFilter}_`)) continue;
    games += summary.games;
    wins += summary.wins;
    excellent += summary.excellent || 0;
    if (summary.bestRemaining !== null && (bestRemaining === null || summary.bestRemaining < bestRemaining)) {
      bestRemaining = summary.bestRemaining;
    }
  }

  const filteredEntries = modeFilter === 'all'
    ? data.entries
    : data.entries.filter((e) => e.mode === modeFilter);

  const bestCombo = filteredEntries.reduce((m, e) => Math.max(m, e.bestTrickCombo || 0), 0);
  const totalCardsLaid = filteredEntries.reduce((s, e) => s + e.played, 0);

  return {
    games,
    wins,
    excellent,
    bestRemaining,
    winRate: games > 0 ? Math.round((wins / games) * 100) : 0,
    bestCombo,
    totalCardsLaid,
  };
}

export function getLeaderboardEntries(modeFilter = 'all', limit = 20, storage = defaultStorage()) {
  const data = loadRecords(storage);
  const list = modeFilter === 'all'
    ? data.entries
    : data.entries.filter((e) => e.mode === modeFilter);
  return list.slice(0, limit);
}

export function resetLeaderboard(storage = defaultStorage()) {
  const empty = createEmptyRecords();
  if (storage) {
    try {
      storage.removeItem(RECORDS_STORAGE_KEY);
      storage.removeItem(LEGACY_STATS_KEY);
    } catch {
      // Ignore storage errors
    }
    saveRecords(empty, storage);
  }
  return empty;
}

export function exportRecordsJson(storage = defaultStorage()) {
  const data = loadRecords(storage);
  return JSON.stringify(
    {
      app: 'the-game-card-app',
      exportedAt: new Date().toISOString(),
      ...data,
    },
    null,
    2
  );
}

export function importRecordsJson(jsonText, storage = defaultStorage()) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || (!('entries' in parsed) && !('summaryByKey' in parsed))) {
    throw new Error('JSON file does not match The Game leaderboard backup format.');
  }

  const sanitized = sanitizeRecordsObject(parsed);
  saveRecords(sanitized, storage);
  return sanitized;
}
