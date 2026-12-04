import type { Express, Request, Response } from 'express';
import type { Firestore } from 'firebase-admin/firestore';

export interface PublicLeader {
  id: string;
  name: string;
  points: number;
  municipality?: string;
}

export interface PublicLeaderboardDeps {
  db: () => Firestore;
  cacheTtlMs?: number;
}

const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
let cachedAt = 0;
let cachedLeaders: PublicLeader[] | null = null;

export function clearLeaderboardCache(): void {
  cachedAt = 0;
  cachedLeaders = null;
}

/**
 * Formats a citizen's public display name for the leaderboard without ever
 * leaking email addresses or blank identifiers.
 */
export function formatPublicLeaderName(rawName: unknown): string {
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name || name.includes('@') || name.length < 2) {
    return 'Qytetar Aktiv';
  }
  return name.slice(0, 60);
}

/**
 * Public anonymized civic leaderboard (`GET /api/v1/public/leaderboard`).
 *
 * Replaces direct client queries against `users` (which Firestore rules properly
 * deny to non-staff visitors) and returns ONLY non-PII display names, points,
 * and optional municipality, cached in memory for 5 minutes.
 */
export function registerPublicLeaderboardRoute(app: Express, deps: PublicLeaderboardDeps): void {
  const ttlMs = deps.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;

  app.get('/api/v1/public/leaderboard', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=120');
    const now = Date.now();
    if (cachedLeaders && now - cachedAt < ttlMs) {
      return res.status(200).json({ ok: true, leaders: cachedLeaders });
    }

    try {
      const snap = await deps.db().collection('users').orderBy('points', 'desc').limit(25).get();
      const leaders: PublicLeader[] = [];
      for (const docSnap of snap.docs) {
        const data = (docSnap.data() ?? {}) as Record<string, unknown>;
        if (data.isBanned === true || data.role === 'guest') continue;
        const points = Number(data.points ?? 0);
        if (!Number.isFinite(points) || points <= 0) continue;
        const municipality = typeof data.municipality === 'string' && data.municipality.trim()
          ? data.municipality.trim().slice(0, 80)
          : undefined;
        leaders.push({
          id: docSnap.id,
          name: formatPublicLeaderName(data.name),
          points: Math.round(points),
          ...(municipality ? { municipality } : {}),
        });
        if (leaders.length >= 10) break;
      }

      cachedLeaders = leaders;
      cachedAt = now;
      return res.status(200).json({ ok: true, leaders });
    } catch (error: unknown) {
      console.warn('[LEADERBOARD] public query failed:', (error as Error)?.message || error);
      return res.status(200).json({ ok: true, leaders: [] });
    }
  });
}
