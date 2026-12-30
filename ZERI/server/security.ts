import type { Request, Response, NextFunction } from 'express';
import type { RequestHandler } from 'express';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Resolve the client IP.
 *
 * Express already does this correctly once `app.set('trust proxy', 1)` is set:
 * it takes the entry the single trusted proxy appended (the one *before* the
 * proxy's own address), which a client cannot forge. Reading the FIRST
 * `X-Forwarded-For` entry by hand, as this function used to, does the opposite:
 * that is the part the caller writes, so sending `X-Forwarded-For: <random>` gave
 * every request a fresh rate-limit bucket and the limiter never limited anything.
 */
/**
 * Normalizes client IPs so:
 *  - IPv4-mapped IPv6 (`::ffff:1.2.3.4`) collapses to `1.2.3.4`;
 *  - global IPv6 addresses collapse to their `/64` prefix (first 4 hextets) so an
 *    attacker cannot bypass per-IP rate limits by rotating through 2^64 host IDs.
 */
export function normalizeIpForRateLimit(rawIp: string): string {
  const ip = (rawIp || '127.0.0.1').trim().toLowerCase();
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  if (!ip.includes(':') || ip === '::1') return ip;
  const [left, right = ''] = ip.split('::');
  const leftParts = left ? left.split(':').filter(Boolean) : [];
  const rightParts = right ? right.split(':').filter(Boolean) : [];
  const missing = Math.max(0, 8 - (leftParts.length + rightParts.length));
  const full = [...leftParts, ...Array(missing).fill('0'), ...rightParts].slice(0, 8);
  return `${full.slice(0, 4).map((h) => h.padStart(4, '0')).join(':')}::/64`;
}

export function getClientIp(req: Request): string {
  return normalizeIpForRateLimit(req.ip || req.socket?.remoteAddress || '127.0.0.1');
}

/** A windowed counter keyed by IP, with an escalating temporary ban on abuse. */
export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** After this multiple of `max` within one window the IP is banned outright. */
  floodFactor?: number;
  banMs?: number;
  message: string;
  code: string;
}

export function createIpRateLimiter({
  windowMs,
  max,
  floodFactor = 2,
  banMs = 120_000,
  message,
  code,
}: RateLimitOptions): RequestHandler {
  interface Record_ {
    count: number;
    resetAt: number;
    bannedUntil: number;
  }

  const buckets = new Map<string, Record_>();

  // Periodic sweep so a long-running worker cannot accumulate one entry per
  // attacker IP for the lifetime of the process.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of buckets) {
      if (record.resetAt <= now && record.bannedUntil <= now) {
        buckets.delete(ip);
      }
    }
  }, Math.min(windowMs, 60_000));
  // Never keep the event loop alive just for the sweep.
  if (typeof sweeper.unref === 'function') sweeper.unref();

  const middleware: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const now = Date.now();

    let record = buckets.get(ip);
    if (!record || (record.resetAt <= now && record.bannedUntil <= now)) {
      if (buckets.size >= 10_000 && !buckets.has(ip)) {
        const oldestIp = buckets.keys().next().value;
        if (oldestIp !== undefined) buckets.delete(oldestIp);
      }
      record = { count: 0, resetAt: now + windowMs, bannedUntil: 0 };
      buckets.set(ip, record);
    }

    const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - record.count)));
    res.setHeader('X-RateLimit-Reset', String(retryAfter));

    if (record.bannedUntil > now) {
      const banSeconds = Math.ceil((record.bannedUntil - now) / 1000);
      res.setHeader('Retry-After', String(banSeconds));
      return res.status(429).json({
        error: message,
        code,
        retryAfter: banSeconds,
        status: 'IP_BLOCKED',
      });
    }

    record.count += 1;

    if (record.count > max) {
      if (record.count > max * floodFactor) {
        record.bannedUntil = now + banMs;
        buckets.set(ip, record);
        if (isProduction) {
          console.error(`[SECURITY] IP banuara ${ip} pas ${record.count} kërkesash në ${windowMs}ms`);
        }
        const banSeconds = Math.ceil(banMs / 1000);
        res.setHeader('Retry-After', String(banSeconds));
        return res.status(429).json({
          error: 'Sistemi detektoi trafik agresiv. IP-ja u bllokua përkohësisht.',
          code: 'FLOOD_MITIGATION',
          retryAfter: banSeconds,
          status: 'IP_BLOCKED',
        });
      }

      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: message,
        code,
        retryAfter: retryAfter,
        status: 'RATE_LIMITED',
      });
    }

    return next();
  };

  return middleware;
}

/**
 * The AI widget is the most expensive surface in the app: one chat turn costs
 * more than a thousand cached page views, and it is directly reachable from the
 * browser. Five requests per minute per IP is the documented limit.
 */
export const aiRateLimiter: RequestHandler = createIpRateLimiter({
  windowMs: 60_000,
  max: 5,
  floodFactor: 2,
  banMs: 300_000,
  message: 'Keni tejkaluar limitin prej 5 kërkesash në minutë për shërbimet e inteligjencës artificiale.',
  code: 'AI_RATE_LIMIT',
});

/** Generous ceiling for the rest of the public API (anonymous traffic). */
const anonymousApiLimiter: RequestHandler = createIpRateLimiter({
  windowMs: 60_000,
  max: 120,
  floodFactor: 3,
  banMs: 120_000,
  message: 'Keni tejkaluar limitin e kërkesave për këtë shërbim.',
  code: 'API_RATE_LIMIT',
});

/**
 * Signed-in traffic gets its own, larger bucket.
 *
 * Staff in one municipal office or ministry usually share one public IP, and the
 * admin panel makes many requests (paginated lists, counters, decisions, review
 * mode). At 120 per minute for the whole IP, a team working together was throttled
 * and then blocked as a whole office. Requests that carry a bearer token are
 * counted separately, at 900 per minute per IP.
 *
 * The limiter runs before the token is verified, so a forged header only buys the
 * larger bucket: every protected route still verifies the token, and flooding
 * with forged tokens still ends in the same temporary ban at three times the
 * ceiling. Anonymous traffic keeps the strict 120.
 */
const authenticatedApiLimiter: RequestHandler = createIpRateLimiter({
  windowMs: 60_000,
  max: 900,
  floodFactor: 3,
  banMs: 120_000,
  message: 'Keni tejkaluar limitin e kërkesave për këtë shërbim.',
  code: 'API_RATE_LIMIT',
});

/**
 * Public endpoints never require or verify an Authorization token, so attaching a
 * forged Bearer header must NEVER unlock the 900/min staff office bucket on them.
 */
const PUBLIC_UNAUTHENTICATED_PREFIXES = [
  '/public/',
  '/v1/public/',
  '/translate',
  '/v1/track',
  '/v1/ads/',
  '/health',
  '/v1/ai/',
];

export function isPublicUnauthenticatedApiPath(req: Request): boolean {
  const rawPath = (req.path || req.url || '').split('?')[0];
  return PUBLIC_UNAUTHENTICATED_PREFIXES.some(
    (prefix) => rawPath === prefix || rawPath.startsWith(prefix) || rawPath.startsWith(`/api${prefix}`),
  );
}

/**
 * True only for structurally valid 3-segment base64url JWTs (`header.payload.sig`),
 * rejecting trivial forged `Bearer xxxxxxxxxxxxxxxxxxxx` strings immediately.
 */
export function hasBearerToken(req: Request): boolean {
  const header = req.headers.authorization;
  return (
    typeof header === 'string' &&
    /^Bearer\s+[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,}$/.test(header.trim())
  );
}

export const apiRateLimiter: RequestHandler = (req, res, next) =>
  (!isPublicUnauthenticatedApiPath(req) && hasBearerToken(req)
    ? authenticatedApiLimiter
    : anonymousApiLimiter)(req, res, next);

/** Login and registration: strict, because these are the brute-force targets. */
export const authRateLimiter: RequestHandler = createIpRateLimiter({
  windowMs: 15 * 60_000,
  max: 10,
  floodFactor: 1.5,
  banMs: 30 * 60_000,
  message: 'Shumë tentativa të dështuara. Provoni përsëri më vonë.',
  code: 'AUTH_RATE_LIMIT',
});

/** Rate-limit configuration exposed for the readiness probe. */
export const RATE_LIMIT_POLICY = {
  ai: { windowMs: 60_000, max: 5 },
  api: { windowMs: 60_000, max: 120 },
  apiAuthenticated: { windowMs: 60_000, max: 900 },
  auth: { windowMs: 15 * 60_000, max: 10 },
} as const;

/**
 * Origins allowed to call the API.
 *
 * `origin: true` in development keeps the Vite dev server working. In production
 * the list is explicit and a request from anywhere else gets no CORS headers at
 * all, so the browser blocks it before it ever reaches a route handler.
 */
export function resolveAllowedOrigins(): string[] {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (configured.length > 0) return configured;

  if (process.env.APP_URL) return [process.env.APP_URL];

  if (isProduction) {
    // Fail closed: an unset ALLOWED_ORIGINS in production must not silently
    // become "allow everything".
    return [];
  }

  //
  // The default development ports must stay in step with `vite.config.ts` and
  // `resolvePort()` in server.ts. A mismatch here is not a loud failure: CORS
  // simply returns no headers, the browser drops the response, and the app
  // renders a blank page with a 500 in the network tab — which reads as "the
  // build is broken" rather than "the port moved".
  return [
    'http://localhost:3001', 'http://127.0.0.1:3001',
    'http://localhost:3000', 'http://127.0.0.1:3000',
  ];
}

/**
 * Is this `Origin` the host the request was actually addressed to?
 *
 * Compares host and port only, and ignores the scheme, because a deployment
 * behind a TLS-terminating proxy legitimately sends `Origin: https://host` to a
 * service listening on plain HTTP. The port is what matters here: a request
 * carrying the port this process is bound to cannot have come from anywhere but
 * this document.
 *
 * Returns false for anything unparseable, so a malformed header falls through
 * to the allow-list instead of being trusted.
 */
export function isSameOrigin(origin: string, hostHeader?: string): boolean {
  const host = hostHeader ?? process.env.HOST_HEADER;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  // Without a Host header to compare against, fall back to the listen address.
  const expectedHost = host ?? `localhost:${process.env.PORT || '3001'}`;
  const [expectedHostname, expectedPort] = expectedHost.split(':');
  const originPort = originUrl.port || (originUrl.protocol === 'https:' ? '443' : '80');
  const targetPort = expectedPort || '80';

  return originUrl.hostname === expectedHostname && originPort === targetPort;
}

export const SECURITY_CONFIG = {
  isProduction,
  allowedOrigins: resolveAllowedOrigins(),
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Public AI Endpoint Abuse Protection (App Check + Concurrency-Safe Daily Quota)
// ─────────────────────────────────────────────────────────────────────────────

export interface AppCheckVerifierOptions {
  verifyToken?: ((token: string) => Promise<{ appId: string }>) | null;
  enforce?: boolean | (() => boolean);
}

const APPCHECK_TOKEN_FORMAT = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/;

export function createPublicAiAppCheckMiddleware(options: AppCheckVerifierOptions = {}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const enforce =
      typeof options.enforce === 'function'
        ? options.enforce()
        : (options.enforce ?? process.env.FIREBASE_APPCHECK_ENFORCE === 'true');

    const rawHeader = req.headers['x-firebase-appcheck'];
    const token = typeof rawHeader === 'string' ? rawHeader.trim() : '';

    if (!token) {
      if (enforce) {
        console.warn(`[SECURITY][APPCHECK] Missing X-Firebase-AppCheck rejected on ${req.path} (ip=${getClientIp(req)})`);
        return res.status(401).json({
          ok: false,
          error: 'Kërkesa u refuzua: Mungon verifikimi i sigurisë App Check.',
          code: 'APPCHECK_REQUIRED',
        });
      }
      return next();
    }

    if (token.length > 4096 || !APPCHECK_TOKEN_FORMAT.test(token)) {
      console.warn(`[SECURITY][APPCHECK] Malformed X-Firebase-AppCheck rejected on ${req.path} (ip=${getClientIp(req)})`);
      return res.status(401).json({
        ok: false,
        error: 'Verifikimi i sigurisë App Check nuk është i vlefshëm.',
        code: 'APPCHECK_INVALID',
      });
    }

    if (!options.verifyToken) {
      if (enforce) {
        console.error(`[SECURITY][APPCHECK] Enforcement active on ${req.path} without Admin App Check credentials; failing closed.`);
        return res.status(503).json({
          ok: false,
          error: 'Shërbimi i verifikimit të sigurisë nuk është i gatshëm për momentin.',
          code: 'APPCHECK_UNAVAILABLE',
        });
      }
      return next();
    }

    try {
      const verified = await options.verifyToken(token);
      if (!verified?.appId) {
        throw new Error('Missing appId in verified App Check claim');
      }
      return next();
    } catch (err) {
      console.warn(
        `[SECURITY][APPCHECK] Invalid X-Firebase-AppCheck rejected on ${req.path} (ip=${getClientIp(req)}, reason=${(err as Error)?.message || 'verify_failed'})`,
      );
      return res.status(401).json({
        ok: false,
        error: 'Verifikimi i sigurisë App Check nuk është i vlefshëm.',
        code: 'APPCHECK_INVALID',
      });
    }
  };
}

export interface PublicAiQuotaOptions {
  maxDailyCalls?: number;
  maxConcurrent?: number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
  now?: () => number;
}

export type PublicAiQuotaRejectionCode =
  | 'AI_DAILY_QUOTA_EXCEEDED'
  | 'AI_CONCURRENCY_LIMIT'
  | 'AI_CIRCUIT_OPEN';

export type PublicAiQuotaAcquireResult =
  | {
      allowed: true;
      dayKey: string;
      usedToday: number;
      remainingToday: number;
      release: (succeeded?: boolean) => void;
    }
  | {
      allowed: false;
      status: 429 | 503;
      code: PublicAiQuotaRejectionCode;
      retryAfterSeconds: number;
      errorSq: string;
    };

export function isPublicAiQuotaDenied(
  result: PublicAiQuotaAcquireResult,
): result is Extract<PublicAiQuotaAcquireResult, { allowed: false }> {
  return result.allowed === false;
}

export interface PublicAiQuotaGuard {
  acquire: (endpoint: string) => Promise<PublicAiQuotaAcquireResult>;
  snapshot: () => {
    dayKey: string;
    usedToday: number;
    maxDailyCalls: number;
    inFlight: number;
    maxConcurrent: number;
    consecutiveFailures: number;
    circuitOpenUntil: number;
  };
}

function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function secondsUntilNextUtcMidnight(ms: number): number {
  const d = new Date(ms);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(1, Math.ceil((nextMidnight - ms) / 1000));
}

export function createPublicAiQuotaGuard(options: PublicAiQuotaOptions = {}): PublicAiQuotaGuard {
  const resolvePositiveInt = (val: number | undefined, envRaw: string | undefined, fallback: number): number => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.floor(val);
    const parsed = Number(envRaw);
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed);
    return fallback;
  };

  const maxDailyCalls = resolvePositiveInt(options.maxDailyCalls, process.env.AI_PUBLIC_DAILY_QUOTA, 1500);
  const maxConcurrent = resolvePositiveInt(options.maxConcurrent, process.env.AI_PUBLIC_MAX_CONCURRENT, 10);
  const circuitFailureThreshold = resolvePositiveInt(options.circuitFailureThreshold, process.env.AI_PUBLIC_CIRCUIT_THRESHOLD, 5);
  const circuitCooldownMs = resolvePositiveInt(options.circuitCooldownMs, process.env.AI_PUBLIC_CIRCUIT_COOLDOWN_MS, 60_000);
  const clock = options.now ?? (() => Date.now());

  let currentDay = utcDayKey(clock());
  let usedToday = 0;
  let inFlight = 0;
  let consecutiveFailures = 0;
  let circuitOpenUntil = 0;
  let loggedQuotaDay = '';
  let mutex: Promise<void> = Promise.resolve();

  const syncDay = (nowMs: number) => {
    const today = utcDayKey(nowMs);
    if (today !== currentDay) {
      currentDay = today;
      usedToday = 0;
      consecutiveFailures = 0;
      circuitOpenUntil = 0;
    }
  };

  const acquire = (endpoint: string): Promise<PublicAiQuotaAcquireResult> => {
    const run = async (): Promise<PublicAiQuotaAcquireResult> => {
      const nowMs = clock();
      syncDay(nowMs);

      if (circuitOpenUntil > nowMs) {
        const retryAfterSeconds = Math.max(1, Math.ceil((circuitOpenUntil - nowMs) / 1000));
        return {
          allowed: false,
          status: 503,
          code: 'AI_CIRCUIT_OPEN',
          retryAfterSeconds,
          errorSq: 'Shërbimi i verifikimit me AI po rikuperohet përkohësisht. Provoni përsëri pas pak.',
        };
      }

      if (inFlight >= maxConcurrent) {
        console.warn(`[SECURITY][AI_QUOTA] Concurrency cap (${maxConcurrent}) reached on ${endpoint}`);
        return {
          allowed: false,
          status: 429,
          code: 'AI_CONCURRENCY_LIMIT',
          retryAfterSeconds: 5,
          errorSq: 'Shumë verifikime AI po përpunohen njëkohësisht. Provoni përsëri pas pak sekondash.',
        };
      }

      if (usedToday >= maxDailyCalls) {
        if (loggedQuotaDay !== currentDay) {
          loggedQuotaDay = currentDay;
          console.warn(`[SECURITY][AI_QUOTA] Daily public Gemini quota (${maxDailyCalls}) exhausted for UTC day ${currentDay} on ${endpoint}`);
        }
        return {
          allowed: false,
          status: 429,
          code: 'AI_DAILY_QUOTA_EXCEEDED',
          retryAfterSeconds: secondsUntilNextUtcMidnight(nowMs),
          errorSq: 'Kuota ditore e skanimit me AI është plotësuar për sot. Provoni përsëri më vonë.',
        };
      }

      usedToday += 1;
      inFlight += 1;
      const reservedDay = currentDay;
      const currentUsed = usedToday;
      let released = false;

      return {
        allowed: true,
        dayKey: reservedDay,
        usedToday: currentUsed,
        remainingToday: Math.max(0, maxDailyCalls - currentUsed),
        release: (succeeded = true) => {
          if (released) return;
          released = true;
          inFlight = Math.max(0, inFlight - 1);
          const endMs = clock();
          syncDay(endMs);
          if (succeeded) {
            consecutiveFailures = 0;
          } else {
            consecutiveFailures += 1;
            if (consecutiveFailures >= circuitFailureThreshold) {
              circuitOpenUntil = endMs + circuitCooldownMs;
              consecutiveFailures = 0;
              console.error(
                `[SECURITY][AI_QUOTA] Circuit breaker opened for ${Math.round(circuitCooldownMs / 1000)}s after repeated upstream AI failures on ${endpoint}`,
              );
            }
          }
        },
      };
    };

    const next = mutex.then(run, run);
    mutex = next.then(() => undefined, () => undefined);
    return next;
  };

  return {
    acquire,
    snapshot: () => {
      syncDay(clock());
      return {
        dayKey: currentDay,
        usedToday,
        maxDailyCalls,
        inFlight,
        maxConcurrent,
        consecutiveFailures,
        circuitOpenUntil,
      };
    },
  };
}

export const publicAiQuotaGuard: PublicAiQuotaGuard = createPublicAiQuotaGuard();
