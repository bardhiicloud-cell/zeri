/**
 * Click and impression tracking for sponsored posts and banner ads.
 *
 * 1. Sponsored forum posts (`GET /api/v1/ads/r/:postId`):
 *    Reads the destination from the stored post (never from the request), counts one
 *    click per visitor per day (`forumPosts/{id}/adClickers`), ignores crawlers, and
 *    redirects only to safe `https` destinations.
 *
 * 2. Banner ads (`POST /api/v1/ads/:adId/view` and `POST /api/v1/ads/:adId/click`):
 *    Public, bot-filtered, IP+UA+day SHA-256 deduplicated (bounded in-memory + Firestore
 *    marker) so visitor impressions & clicks increment `ads/{adId}.views` and
 *    `ads/{adId}.clicks` via Firebase Admin SDK without hitting client Firestore
 *    PERMISSION_DENIED. Always returns `204` cleanly even when `adId` does not exist.
 */
import { createHash } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { adStatus } from '../src/lib/adCampaign';
import { createIpRateLimiter, getClientIp } from './security';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|curl|wget|python-requests|headless/i;

export function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 2000) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export const isLikelyBot = (userAgent: string | undefined): boolean => !userAgent || BOT.test(userAgent);

export const dayStamp = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function visitorKey(ip: string, userAgent: string, ms: number): string {
  return createHash('sha256').update(`${ip}|${userAgent}|${dayStamp(ms)}`).digest('hex').slice(0, 32);
}

export interface ClickResult {
  url: string | null;
  counted: boolean;
}

export async function recordAdClick(
  fs: Firestore, postId: string, input: { key: string; countable: boolean }, now: number = Date.now(),
): Promise<ClickResult> {
  if (!postId || postId.includes('/') || postId.length > 128) return { url: null, counted: false };
  const ref = fs.collection('forumPosts').doc(postId);
  return fs.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as Record<string, any> | undefined;
    if (!snap.exists || !data || data.isAd !== true || data.isHidden === true || data.deletedAt) return { url: null, counted: false };
    // An ended, not yet started or capped campaign serves nothing (src/lib/adCampaign.ts).
    if (adStatus(data, now) !== 'live') return { url: null, counted: false };
    const url = safeHttpsUrl(data.adLink);
    if (!url) return { url, counted: false };
    if (!input.countable) return { url, counted: false };

    const markerRef = ref.collection('adClickers').doc(`${dayStamp(now)}_${input.key}`);
    const marker = await tx.get(markerRef);
    if (marker.exists) return { url, counted: false };
    tx.create(markerRef, { at: FieldValue.serverTimestamp() });
    tx.update(ref, { adClicks: (Number(data.adClicks) || 0) + 1 });
    return { url, counted: true };
  });
}

/* -------------------------------------------------------------------------- */
/* Banner Ad Impressions & Clicks (`ads/{adId}`)                              */
/* -------------------------------------------------------------------------- */

const MAX_BANNER_DEDUP_ENTRIES = 20_000;
const bannerEventSeen = new Map<string, number>(); // key -> expiresAtMs

function markBannerEventSeen(key: string, nowMs: number): void {
  while (bannerEventSeen.size >= MAX_BANNER_DEDUP_ENTRIES) {
    const oldest = bannerEventSeen.keys().next().value;
    if (oldest === undefined) break;
    bannerEventSeen.delete(oldest);
  }
  bannerEventSeen.set(key, nowMs + 24 * 60 * 60_000);
}

export function clearBannerAdDedupStore(): void {
  bannerEventSeen.clear();
}

export async function recordBannerAdEvent(
  fs: Firestore,
  adId: string,
  kind: 'view' | 'click',
  input: { key: string; countable: boolean },
  now: number = Date.now(),
): Promise<{ counted: boolean }> {
  if (!adId || adId.includes('/') || adId.length > 128) return { counted: false };
  if (!input.countable) return { counted: false };

  const day = dayStamp(now);
  const memKey = `${kind}|${adId}|${day}|${input.key}`;
  const seenUntil = bannerEventSeen.get(memKey);
  if (seenUntil !== undefined) {
    if (seenUntil > now) return { counted: false };
    bannerEventSeen.delete(memKey);
  }

  const adRef = fs.collection('ads').doc(adId);
  const markerRef = adRef.collection('eventDedup').doc(`${kind}_${day}_${input.key}`);

  try {
    const counted = await fs.runTransaction(async (tx) => {
      const [adSnap, markerSnap] = await Promise.all([tx.get(adRef), tx.get(markerRef)]);
      if (!adSnap.exists) return false;
      if (markerSnap.exists) return false;

      const field = kind === 'view' ? 'views' : 'clicks';
      tx.create(markerRef, { kind, at: FieldValue.serverTimestamp() });
      tx.update(adRef, { [field]: FieldValue.increment(1) });
      return true;
    });
    markBannerEventSeen(memKey, now);
    return { counted };
  } catch (error: unknown) {
    const code = (error as { code?: unknown })?.code;
    if (code === 6 || code === 'already-exists' || /ALREADY_EXISTS/i.test(String((error as Error)?.message))) {
      markBannerEventSeen(memKey, now);
      return { counted: false };
    }
    throw error;
  }
}

export interface AdRouteDeps {
  db: () => Firestore;
  trackingLimiter?: RequestHandler;
}

export function registerAdRoutes(app: Express, deps: AdRouteDeps): void {
  const trackingLimiter = deps.trackingLimiter ?? createIpRateLimiter({
    windowMs: 60_000,
    max: 120,
    floodFactor: 3,
    banMs: 5 * 60_000,
    message: 'Shumë kërkesa për gjurmimin e reklamave.',
    code: 'AD_TRACK_RATE_LIMIT',
  });

  app.get('/api/v1/ads/r/:postId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const ua = String(req.headers['user-agent'] ?? '');
      const result = await recordAdClick(deps.db(), req.params.postId, {
        key: visitorKey(getClientIp(req), ua, Date.now()),
        countable: !isLikelyBot(ua),
      });
      if (!result.url) return res.status(404).type('text/plain').send('Reklama nuk është më e disponueshme.');
      return res.redirect(302, result.url);
    } catch (error) {
      console.error('[ADS] click failed:', (error as Error)?.message);
      return res.status(500).type('text/plain').send('Lidhja nuk u hap. Provoni përsëri.');
    }
  });

  const handleBannerEvent = (kind: 'view' | 'click'): RequestHandler => async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const adId = String(req.params.adId ?? '').trim();
    if (!adId || adId.includes('/') || adId.length > 128) {
      return res.status(204).end();
    }
    try {
      const ua = String(req.headers['user-agent'] ?? '');
      await recordBannerAdEvent(deps.db(), adId, kind, {
        key: visitorKey(getClientIp(req), ua, Date.now()),
        countable: !isLikelyBot(ua),
      });
    } catch (error) {
      console.warn(`[ADS] banner ${kind} failed:`, (error as Error)?.message);
    }
    return res.status(204).end();
  };

  app.post('/api/v1/ads/:adId/view', trackingLimiter, handleBannerEvent('view'));
  app.post('/api/v1/ads/:adId/click', trackingLimiter, handleBannerEvent('click'));
}
