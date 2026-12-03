import { describe, expect, it } from 'vitest';
import type { Express, Request, RequestHandler, Response } from 'express';
import {
  validateDonationApplication,
  validateHealthCase,
  validateMedicineShortage,
  validatePollProposal,
} from '../../server/submissionValidation';
import {
  clearBannerAdDedupStore,
  recordBannerAdEvent,
  registerAdRoutes,
} from '../../server/adTracking';
import { castVote, isAnonymousOrGuestUser, VoteError } from '../../server/polls';
import { registerHealthSubmissionRoutes } from '../../server/healthSubmissions';
import { registerAiContentVerifierRoutes } from '../../server/aiContentVerifier';
import { registerPublicSubmissionRoutes } from '../../server/publicSubmissions';
import { clearAntiSpamStore } from '../../server/antiSpam';

describe('server/submissionValidation (donations, polls, health, shortages)', () => {
  it('validates enriched donation applications and blocks placeholder/shortener URLs', () => {
    const ok = validateDonationApplication({
      title: 'Ndihmë për trajtim mjekësor në Prishtinë',
      description: 'Familja ka nevojë urgjente për mbështetje për trajtimin pas operacionit në QKUK.',
      category: 'semundje',
      mediaUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      donationUrl: 'https://www.gofundme.com/f/trajtim-prishtine',
      municipality: 'Prishtinë',
      urgency: 'urgjente',
      targetAmountEur: 4500,
      applicantName: 'Agron Gashi',
      applicantPhone: '+383 44 123 456',
      applicantEmail: 'agron@kosova.net',
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.municipality).toBe('Prishtinë');
      expect(ok.value.urgency).toBe('urgjente');
      expect(ok.value.targetAmountEur).toBe(4500);
      expect(ok.value.applicantEmail).toBe('agron@kosova.net');
    }

    const badUrl = validateDonationApplication({
      title: 'Ndihmë për familjen në nevojë',
      description: 'Përshkrim i mjaftueshëm për verifikimin e aplikimit të donacionit.',
      category: 'shtepi',
      donationUrl: 'https://example.com/donate-charity',
    });
    expect(badUrl.ok).toBe(false);

    const shortener = validateDonationApplication({
      title: 'Ndihmë për familjen në nevojë',
      description: 'Përshkrim i mjaftueshëm për verifikimin e aplikimit të donacionit.',
      category: 'shtepi',
      donationUrl: 'https://bit.ly/fake',
    });
    expect(shortener.ok).toBe(false);

    const badEmail = validateDonationApplication({
      title: 'Ndihmë për familjen në nevojë',
      description: 'Përshkrim i mjaftueshëm për verifikimin e aplikimit të donacionit.',
      category: 'shtepi',
      applicantEmail: 'not-an-email',
    });
    expect(badEmail.ok).toBe(false);
  });

  it('validates citizen poll proposals', () => {
    const ok = validatePollProposal({
      question: 'A duhet të shtohen linjat e autobusëve urbanë në mbrëmje?',
      description: 'Për të lehtësuar lëvizjen e studentëve dhe punëtorëve.',
      municipality: 'Prishtinë',
      category: 'Transporti',
      options: ['Po, deri në ora 24:00', 'Po, vetëm në fundjavë', 'Jo, orari aktual mjafton'],
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.options).toHaveLength(3);
    }

    expect(validatePollProposal({ question: 'Shkurt?', options: ['Po'] }).ok).toBe(false);
    expect(validatePollProposal({ question: 'A duhet të rregullohet parku i qytetit?', options: ['Po'] }).ok).toBe(false);
  });

  it('validates health cases and medicine shortages', () => {
    const okCase = validateHealthCase({
      category: 'Kardiologji',
      diagnosis: 'Aritmi kronike',
      municipality: 'Prizren',
      description: 'Nevojitet kontroll specialistik dhe terapi mujore për pacientin.',
      urgency: 'E lartë',
      age: 58,
      gender: 'M',
      needs: ['Barna', 'Kontroll'],
      isAnonymous: true,
      consentToProcessing: true,
    });
    expect(okCase.ok).toBe(true);

    expect(validateHealthCase({ diagnosis: '', consentToProcessing: false }).ok).toBe(false);

    const okShortage = validateMedicineShortage({
      medicineName: 'Insulina Glargine',
      dose: '100 IU/ml',
      form: 'Injektim',
      municipality: 'Prishtinë',
      institution: 'QKMF Qendra',
      quantityStatus: 'Ka mungesë totale',
      comment: 'Mungon prej dy javësh në barnatoren e QKMF-së.',
    });
    expect(okShortage.ok).toBe(true);

    expect(validateMedicineShortage({ medicineName: 'x', municipality: '', institution: '' }).ok).toBe(false);
  });
});

describe('server/adTracking banner events & server/polls guest guard', () => {
  it('deduplicates banner ad views/clicks and ignores uncountable bots', async () => {
    clearBannerAdDedupStore();
    let updates = 0;
    const markers = new Set<string>();
    const fakeDb = {
      collection: () => ({
        doc: (adId: string) => ({
          id: adId,
          collection: () => ({
            doc: (markerId: string) => ({ id: markerId, isMarker: true }),
          }),
        }),
      }),
      runTransaction: async (fn: (tx: unknown) => Promise<boolean>) => {
        const tx = {
          get: async (ref: { id: string; isMarker?: boolean }) =>
            ref.isMarker ? { exists: markers.has(ref.id) } : { exists: true },
          create: (ref: { id: string }) => {
            markers.add(ref.id);
          },
          update: () => {
            updates += 1;
          },
        };
        return fn(tx);
      },
    };

    const now = Date.UTC(2026, 11, 3, 12);
    const bot = await recordBannerAdEvent(fakeDb as never, 'ad-123', 'view', { key: 'k1', countable: false }, now);
    expect(bot.counted).toBe(false);
    expect(updates).toBe(0);

    const badId = await recordBannerAdEvent(fakeDb as never, 'bad/id', 'view', { key: 'k1', countable: true }, now);
    expect(badId.counted).toBe(false);

    const first = await recordBannerAdEvent(fakeDb as never, 'ad-123', 'view', { key: 'k1', countable: true }, now);
    expect(first.counted).toBe(true);
    expect(updates).toBe(1);

    const second = await recordBannerAdEvent(fakeDb as never, 'ad-123', 'view', { key: 'k1', countable: true }, now);
    expect(second.counted).toBe(false);
    expect(updates).toBe(1);

    const click = await recordBannerAdEvent(fakeDb as never, 'ad-123', 'click', { key: 'k1', countable: true }, now);
    expect(click.counted).toBe(true);
    expect(updates).toBe(2);
  });

  it('identifies anonymous and guest users cleanly', () => {
    expect(isAnonymousOrGuestUser(undefined)).toBe(true);
    expect(isAnonymousOrGuestUser({ role: 'guest' })).toBe(true);
    expect(isAnonymousOrGuestUser({ claims: { guest: true } })).toBe(true);
    expect(isAnonymousOrGuestUser({ claims: { firebase: { sign_in_provider: 'anonymous' } } })).toBe(true);
    expect(isAnonymousOrGuestUser({ role: 'citizen', claims: { firebase: { sign_in_provider: 'password' } } })).toBe(false);
  });
});

function createRouteHarness() {
  const routes = new Map<string, RequestHandler>();
  const app = {
    post: (path: string, ...handlers: RequestHandler[]) => {
      routes.set(path, handlers[handlers.length - 1]);
    },
  } as unknown as Express;

  async function invoke(path: string, body: Record<string, unknown>, ip = '10.1.2.3') {
    const handler = routes.get(path);
    if (!handler) throw new Error(`Missing route ${path}`);
    let statusCode = 200;
    let payload: unknown;
    const req = { body, ip, headers: {}, socket: { remoteAddress: ip } } as unknown as Request;
    const res = {
      setHeader: () => res,
      status: (code: number) => {
        statusCode = code;
        return res;
      },
      json: (data: unknown) => {
        payload = data;
        return res;
      },
    } as unknown as Response;
    await handler(req, res, () => undefined);
    return { status: statusCode, body: payload as Record<string, unknown> };
  }

  return { app, invoke };
}

describe('server/healthSubmissions & server/aiContentVerifier routes', () => {
  it('handles honeypot, bot speed, validation, and happy path on health & shortage endpoints', async () => {
    clearAntiSpamStore();
    const saved: Array<{ col: string; data: Record<string, unknown> }> = [];
    const fakeDb = {
      collection: (col: string) => ({
        doc: (id?: string) => ({
          id: id ?? `${col}-1`,
          create: async (data: Record<string, unknown>) => {
            saved.push({ col, data });
          },
          set: async (data: Record<string, unknown>) => {
            saved.push({ col, data });
          },
        }),
      }),
    };

    const { app, invoke } = createRouteHarness();
    const passLimiter: RequestHandler = (_req, _res, next) => next();
    registerHealthSubmissionRoutes(app, {
      db: () => fakeDb as never,
      optionalUid: async () => 'u-health-1',
      caseLimiter: passLimiter,
      shortageLimiter: passLimiter,
      enforceDuplicateCheck: true,
    });
    registerAiContentVerifierRoutes(app, { limiter: passLimiter });

    // Honeypot silent 202
    expect((await invoke('/api/v1/public/health-cases', { website: 'spam.bot' })).status).toBe(202);
    expect((await invoke('/api/v1/public/medicine-shortages', { _hp: 'spam' })).status).toBe(202);

    // Too fast bot submission
    expect((await invoke('/api/v1/public/health-cases', { formLoadedAt: Date.now() })).status).toBe(400);
    expect((await invoke('/api/v1/public/medicine-shortages', { formLoadedAt: Date.now() })).status).toBe(400);

    // Validation errors
    expect((await invoke('/api/v1/public/health-cases', { diagnosis: '' })).status).toBe(400);
    expect((await invoke('/api/v1/public/medicine-shortages', { medicineName: '' })).status).toBe(400);

    // Happy path health case + duplicate check
    const casePayload = {
      category: 'Kardiologji',
      diagnosis: 'Aritmi kronike kardiake',
      municipality: 'Prishtinë',
      description: 'Pacienti ka nevojë urgjente për konsultim kardiologjik dhe barna mujore.',
      urgency: 'E lartë',
      age: 54,
      gender: 'M',
      needs: ['Barna', 'Kontroll'],
      isAnonymous: true,
      consentToProcessing: true,
    };
    const hcOk = await invoke('/api/v1/public/health-cases', casePayload);
    expect(hcOk.status).toBe(201);
    expect(hcOk.body.ok).toBe(true);
    expect(String(hcOk.body.trackingId)).toMatch(/^HC-/);

    const hcDup = await invoke('/api/v1/public/health-cases', casePayload);
    expect(hcDup.status).toBe(409);

    // Happy path medicine shortage + duplicate check
    const shortagePayload = {
      medicineName: 'Insulina Glargine',
      dose: '100 IU/ml',
      form: 'Injektim',
      municipality: 'Prishtinë',
      institution: 'QKUK Prishtinë',
      quantityStatus: 'Ka mungesë totale',
      comment: 'Mungon prej 2 javësh në barnatoren qendrore.',
    };
    const shOk = await invoke('/api/v1/public/medicine-shortages', shortagePayload);
    expect(shOk.status).toBe(201);
    expect(shOk.body.ok).toBe(true);
    expect(String(shOk.body.reference ?? shOk.body.trackingId)).toMatch(/^SH-/);

    const shDup = await invoke('/api/v1/public/medicine-shortages', shortagePayload);
    expect(shDup.status).toBe(409);

    // AI Content Verifier route
    expect((await invoke('/api/v1/ai/verify-submission', { flow: 'unknown_flow' })).status).toBe(400);
    const verifyOk = await invoke('/api/v1/ai/verify-submission', {
      flow: 'report',
      title: 'Ndriçimi publik në rrugën B',
      body: 'Prej tri netësh ndriçimi publik nuk funksionon në këtë segment.',
      municipality: 'Prishtinë',
    });
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.approved).toBe(true);
  });

  it('registers ad tracking view/click endpoints and enforces poll castVote anti-spam guards', async () => {
    clearBannerAdDedupStore();
    const postRoutes = new Map<string, RequestHandler>();
    const fakeApp = {
      get: () => undefined,
      post: (path: string, ...handlers: RequestHandler[]) => {
        postRoutes.set(path, handlers[handlers.length - 1]);
      },
    } as unknown as Express;

    let adUpdates = 0;
    const markers = new Set<string>();
    const fakeAdDb = {
      collection: () => ({
        doc: (id: string) => ({
          id,
          collection: () => ({
            doc: (mId: string) => ({ id: mId, isMarker: true }),
          }),
        }),
      }),
      runTransaction: async (fn: (tx: unknown) => Promise<boolean>) => {
        const tx = {
          get: async (ref: { id: string; isMarker?: boolean }) =>
            ref.isMarker ? { exists: markers.has(ref.id) } : { exists: true },
          create: (ref: { id: string }) => {
            markers.add(ref.id);
          },
          update: () => {
            adUpdates += 1;
          },
        };
        return fn(tx);
      },
    };

    const passLimiter: RequestHandler = (_req, _res, next) => next();
    registerAdRoutes(fakeApp, { db: () => fakeAdDb as never, trackingLimiter: passLimiter });

    let viewStatus = 0;
    const viewHandler = postRoutes.get('/api/v1/ads/:adId/view')!;
    const req = {
      params: { adId: 'ad-99' },
      headers: { 'user-agent': 'Mozilla/5.0 Chrome/125' },
      ip: '10.9.9.9',
      socket: { remoteAddress: '10.9.9.9' },
    } as unknown as Request;
    const res = {
      setHeader: () => res,
      status: (c: number) => {
        viewStatus = c;
        return res;
      },
      end: () => res,
    } as unknown as Response;
    await viewHandler(req, res, () => undefined);
    expect(viewStatus).toBe(204);
    expect(adUpdates).toBe(1);

    // castVote: banned user -> 403, valid user -> counts, IP cap -> 429
    const makePollDb = (userData: Record<string, unknown> | null, ipCount = 0) => ({
      collection: (name: string) => ({
        doc: (id: string) => ({
          id,
          col: name,
          collection: (sub: string) => ({
            doc: (sid: string) => ({ id: sid, col: `${name}/${sub}` }),
          }),
        }),
      }),
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          get: async (ref: { col: string }) => {
            if (ref.col === 'users') return userData ? { exists: true, data: () => userData } : { exists: false };
            if (ref.col === 'polls') {
              return {
                exists: true,
                data: () => ({
                  status: 'active',
                  totalVotes: 1,
                  options: [{ id: 'o1', text: 'Po', votes: 1 }, { id: 'o2', text: 'Jo', votes: 0 }],
                }),
              };
            }
            if (ref.col === 'polls/votes') return { exists: false };
            if (ref.col === 'polls/voteIps') return ipCount > 0 ? { exists: true, data: () => ({ count: ipCount }) } : { exists: false };
            return { exists: false };
          },
          set: () => undefined,
          create: () => undefined,
          update: () => undefined,
        };
        return fn(tx);
      },
    });

    await expect(castVote(makePollDb({ isBanned: true }) as never, 'p1', 'u1', 'o1')).rejects.toBeInstanceOf(VoteError);
    await expect(castVote(makePollDb({ isBanned: false }, 5) as never, 'p1', 'u1', 'o1', Date.now(), { ipHash: 'h1', maxPerIp: 5 })).rejects.toMatchObject({ statusCode: 429 });
    const voted = await castVote(makePollDb({ isBanned: false }, 1) as never, 'p1', 'u1', 'o2', Date.now(), { ipHash: 'h1', maxPerIp: 5 });
    expect(voted.totalVotes).toBe(2);
    expect(voted.votedOptionId).toBe('o2');
  });

  it('handles poll proposals and donation private isolation in registerPublicSubmissionRoutes', async () => {
    clearAntiSpamStore();
    const writes: Array<{ col: string; data: Record<string, unknown> }> = [];
    const fakeDb = {
      collection: (col: string) => ({
        doc: (id?: string) => ({
          id: id ?? `${col}-1`,
          create: async (data: Record<string, unknown>) => {
            writes.push({ col, data });
          },
          set: async (data: Record<string, unknown>) => {
            writes.push({ col, data });
          },
        }),
      }),
    };

    const { app, invoke } = createRouteHarness();
    const passLimiter: RequestHandler = (_req, _res, next) => next();
    registerPublicSubmissionRoutes(app, {
      db: () => fakeDb as never,
      optionalUid: async () => 'u-pub-1',
      limiter: passLimiter,
    });

    const donRes = await invoke('/api/v1/public/donation-applications', {
      title: 'Ndihmë për strehim në Pejë',
      description: 'Familja ka nevojë urgjente për rregullimin e kulmit para dimrit.',
      category: 'shtepi',
      mediaUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      municipality: 'Pejë',
      urgency: 'urgjente',
      targetAmountEur: 3000,
      applicantName: 'Blerim Krasniqi',
      applicantPhone: '+38344123456',
      applicantEmail: 'blerim@kosova.net',
    });
    expect(donRes.status).toBe(201);
    expect(writes.some((w) => w.col === 'donationPrivate' && w.data.applicantName === 'Blerim Krasniqi')).toBe(true);
    const pubDon = writes.find((w) => w.col === 'donationCauses');
    expect(pubDon?.data.applicantPhone).toBeUndefined();

    expect((await invoke('/api/v1/public/poll-proposals', { website: 'bot' })).status).toBe(202);
    expect((await invoke('/api/v1/public/poll-proposals', { question: 'shkurt' })).status).toBe(400);
    const pollRes = await invoke('/api/v1/public/poll-proposals', {
      question: 'A duhet të zgjerohen hapësirat e gjelbra në qendër?',
      description: 'Propozim për shtimin e pemëve dhe parqeve në komunë.',
      municipality: 'Prishtinë',
      category: 'Mjedisi',
      options: ['Po, urgjentisht', 'Po, gradualisht', 'Jo'],
    });
    expect(pollRes.status).toBe(201);
    expect(writes.some((w) => w.col === 'pollProposals')).toBe(true);
  });
});
