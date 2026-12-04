import { beforeEach, describe, expect, it } from 'vitest';
import type { Express, Request, RequestHandler, Response } from 'express';
import { registerPublicSubmissionRoutes, validateAdInquiry } from '../../server/publicSubmissions';
import {
  clearLeaderboardCache,
  formatPublicLeaderName,
  registerPublicLeaderboardRoute,
} from '../../server/publicLeaderboard';
import { clearAntiSpamStore } from '../../server/antiSpam';

function createHarness() {
  const posts = new Map<string, RequestHandler>();
  const gets = new Map<string, RequestHandler>();
  const app = {
    post: (path: string, ...handlers: RequestHandler[]) => {
      posts.set(path, handlers[handlers.length - 1]);
    },
    get: (path: string, ...handlers: RequestHandler[]) => {
      gets.set(path, handlers[handlers.length - 1]);
    },
  } as unknown as Express;

  async function invoke(method: 'GET' | 'POST', path: string, body: Record<string, unknown> = {}, ip = '10.20.30.40') {
    const handler = (method === 'POST' ? posts : gets).get(path);
    if (!handler) throw new Error(`Missing ${method} ${path}`);
    let statusCode = 200;
    let payload: unknown;
    const req = { body, ip, headers: {}, socket: { remoteAddress: ip } } as unknown as Request;
    const res = {
      setHeader: () => res,
      status: (c: number) => {
        statusCode = c;
        return res;
      },
      json: (d: unknown) => {
        payload = d;
        return res;
      },
    } as unknown as Response;
    await handler(req, res, () => undefined);
    return { status: statusCode, body: payload as Record<string, unknown> };
  }

  return { app, invoke };
}

describe('POST /api/v1/public/ad-inquiries & validateAdInquiry', () => {
  beforeEach(() => {
    clearAntiSpamStore();
  });

  it('validates ad inquiries and blocks invalid emails or dangerous/shortener URLs', () => {
    const ok = validateAdInquiry({
      businessName: 'Kafeneja Prishtina',
      phone: '+383 44 123 456',
      email: 'info@kafeneja.ks',
      packageId: '2_weeks',
      destinationUrl: 'https://kafeneja.ks',
      notes: 'Dëshirojmë reklamim në Ballinë.',
    });
    expect(ok.ok).toBe(true);

    expect(validateAdInquiry({ phone: '123' }).ok).toBe(false);
    expect(validateAdInquiry({ businessName: 'Shop', phone: '+38344111222', email: 'bad' }).ok).toBe(false);
    expect(validateAdInquiry({ businessName: 'Shop', phone: '+38344111222', destinationUrl: 'https://bit.ly/x' }).ok).toBe(false);
  });

  it('supports public business inquiries without login while enforcing honeypot, bot speed, and validation', async () => {
    const writes: Array<{ col: string; data: Record<string, unknown> }> = [];
    const fakeDb = {
      collection: (col: string) => ({
        doc: (id?: string) => ({
          id: id ?? `${col}-1`,
          set: async (data: Record<string, unknown>) => {
            writes.push({ col, data });
          },
        }),
      }),
    };

    const { app, invoke } = createHarness();
    const passLimiter: RequestHandler = (_req, _res, next) => next();
    registerPublicSubmissionRoutes(app, { db: () => fakeDb as never, limiter: passLimiter });

    expect((await invoke('POST', '/api/v1/public/ad-inquiries', { website: 'bot.spam' })).status).toBe(202);
    expect((await invoke('POST', '/api/v1/public/ad-inquiries', { formLoadedAt: Date.now() })).status).toBe(400);
    expect((await invoke('POST', '/api/v1/public/ad-inquiries', { phone: '12' })).status).toBe(400);

    const ok = await invoke('POST', '/api/v1/public/ad-inquiries', {
      businessName: 'Auto Servis Peja',
      phone: '+383 49 555 777',
      email: 'servis@peja.net',
      targetMunicipality: 'Pejë',
      packageId: '1_month',
      packageName: '1 Muaj',
      notes: 'Kërkojmë paketën 1 mujore për Pejë.',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.ok).toBe(true);
    expect(writes).toHaveLength(1);
    expect(writes[0].col).toBe('adRequests');
    expect(writes[0].data.userId).toBeNull();
    expect(writes[0].data.businessName).toBe('Auto Servis Peja');

    // AI heuristic rejection (excessive links) & position fallback
    expect((await invoke('POST', '/api/v1/public/ad-inquiries', {
      name: 'Blerim',
      phone: '+383 44 123 456',
      notes: 'https://a.com https://b.com https://c.com',
    })).status).toBe(400);

    // Authenticated user + position without postId + DB error 503
    const withUid = createHarness();
    registerPublicSubmissionRoutes(withUid.app, {
      db: () => fakeDb as never,
      optionalUid: async () => 'uid-123',
      limiter: passLimiter,
    });
    const okPos = await withUid.invoke('POST', '/api/v1/public/ad-inquiries', {
      name: 'Arta',
      phone: '+383 44 888 999',
      position: 'sidebar',
      packageId: 'unknown',
    });
    expect(okPos.status).toBe(201);

    const brokenDb = createHarness();
    registerPublicSubmissionRoutes(brokenDb.app, {
      db: () => ({
        collection: () => ({
          doc: () => ({
            set: async () => {
              throw new Error('db down');
            },
          }),
        }),
      }) as never,
      limiter: passLimiter,
    });
    expect((await brokenDb.invoke('POST', '/api/v1/public/ad-inquiries', {
      name: 'Arta',
      phone: '+383 44 888 999',
    })).status).toBe(503);
  });
});

describe('GET /api/v1/public/leaderboard', () => {
  beforeEach(() => {
    clearLeaderboardCache();
  });

  it('never leaks emails or empty strings in public display names', () => {
    expect(formatPublicLeaderName('Arben Krasniqi')).toBe('Arben Krasniqi');
    expect(formatPublicLeaderName('arben@example.org')).toBe('Qytetar Aktiv');
    expect(formatPublicLeaderName('')).toBe('Qytetar Aktiv');
    expect(formatPublicLeaderName(null)).toBe('Qytetar Aktiv');
  });

  it('filters banned, guest, and zero-point users, caches results, and degrades safely on DB error', async () => {
    let queryCount = 0;
    const docs = [
      { id: 'u1', data: () => ({ name: 'Blerta Gashi', points: 420, municipality: 'Prishtinë', role: 'citizen' }) },
      { id: 'u2', data: () => ({ name: 'Banned User', points: 999, isBanned: true, role: 'citizen' }) },
      { id: 'u3', data: () => ({ name: 'Guest', points: 500, role: 'guest' }) },
      { id: 'u4', data: () => ({ name: 'secret@mail.com', points: 180, role: 'citizen' }) },
      { id: 'u5', data: () => ({ name: 'Zero', points: 0, role: 'citizen' }) },
    ];
    const fakeDb = {
      collection: () => ({
        orderBy: () => ({
          limit: () => ({
            get: async () => {
              queryCount += 1;
              return { docs };
            },
          }),
        }),
      }),
    };

    const { app, invoke } = createHarness();
    registerPublicLeaderboardRoute(app, { db: () => fakeDb as never, cacheTtlMs: 60_000 });

    const first = await invoke('GET', '/api/v1/public/leaderboard');
    expect(first.status).toBe(200);
    expect(first.body.leaders).toEqual([
      { id: 'u1', name: 'Blerta Gashi', points: 420, municipality: 'Prishtinë' },
      { id: 'u4', name: 'Qytetar Aktiv', points: 180 },
    ]);
    expect(queryCount).toBe(1);

    // Second call hits in-memory cache
    const second = await invoke('GET', '/api/v1/public/leaderboard');
    expect(second.status).toBe(200);
    expect(queryCount).toBe(1);

    // Error resilience
    clearLeaderboardCache();
    const broken = createHarness();
    registerPublicLeaderboardRoute(broken.app, {
      db: () => {
        throw new Error('offline');
      },
    });
    const fallback = await broken.invoke('GET', '/api/v1/public/leaderboard');
    expect(fallback.status).toBe(200);
    expect(fallback.body.leaders).toEqual([]);
  });
});
