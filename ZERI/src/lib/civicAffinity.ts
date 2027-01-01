import { normalizeSearch } from './adminNav';

const STORAGE_KEY = 'zeri_affinity_v1';
const MAX_TERMS = 40;
const STOP_WORDS = new Set([
  'dhe', 'ose', 'nga', 'per', 'për', 'nje', 'një', 'tek', 'në', 'ne', 'me', 'pa',
  'te', 'të', 'se', 'së', 'eshte', 'është', 'jan', 'janë', 'ka', 'kan', 'nuk', 'por',
]);

type AffinityMap = Record<string, { score: number; updatedAt: number }>;
const memoryStore = new Map<string, { score: number; updatedAt: number }>();

function tokenize(text: string): string[] {
  return normalizeSearch(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function readMap(): AffinityMap {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as AffinityMap;
    }
  } catch {
    /* fallback to memory */
  }
  return Object.fromEntries(memoryStore.entries());
}

function writeMap(map: AffinityMap): void {
  const entries = Object.entries(map)
    .sort((a, b) => b[1].score - a[1].score || b[1].updatedAt - a[1].updatedAt)
    .slice(0, MAX_TERMS);
  memoryStore.clear();
  for (const [k, v] of entries) memoryStore.set(k, v);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {
    /* ignore storage quota */
  }
}

/**
 * Records a search query, municipality focus, or engaged post/reel topic
 * locally so "Për Ty" feeds and Reels rank what the citizen searches for most.
 */
export function recordAffinitySignal(text: string, weight = 2, now = Date.now()): void {
  const terms = tokenize(text);
  if (terms.length === 0) return;
  const map = readMap();
  for (const term of terms) {
    const prev = map[term];
    const ageDays = prev ? Math.max(0, (now - prev.updatedAt) / 86_400_000) : 0;
    const decayed = prev ? prev.score * Math.pow(0.92, ageDays) : 0;
    map[term] = {
      score: Math.min(100, Number((decayed + weight).toFixed(2))),
      updatedAt: now,
    };
  }
  writeMap(map);
}

/** Computes a personalized relevance boost (0..30) for any post, reel, or report text. */
export function computeAffinityBoost(itemText: string, now = Date.now()): number {
  const terms = tokenize(itemText);
  if (terms.length === 0) return 0;
  const map = readMap();
  let total = 0;
  const seen = new Set<string>();
  for (const term of terms) {
    if (seen.has(term)) continue;
    seen.add(term);
    const hit = map[term];
    if (!hit) continue;
    const ageDays = Math.max(0, (now - hit.updatedAt) / 86_400_000);
    total += hit.score * Math.pow(0.92, ageDays);
  }
  return Math.min(30, Number(total.toFixed(2)));
}

export function clearAffinitySignals(): void {
  memoryStore.clear();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    /* ignore */
  }
}
