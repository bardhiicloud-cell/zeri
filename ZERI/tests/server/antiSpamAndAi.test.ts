import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const generateContentMock = vi.fn();

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = {
        generateContent: (...args: unknown[]) => generateContentMock(...args),
      };
    },
  };
});

import {
  checkDuplicateAndBurst,
  checkExternalUrlSafety,
  clearAntiSpamStore,
  evaluateTextSpamHeuristics,
  hashIpForRateLimit,
  isBlockedDomainHost,
  isHoneypotTripped,
  isTooFastSubmission,
} from '../../server/antiSpam';
import {
  VERIFICATION_FLOWS,
  verifySubmissionContent,
} from '../../server/aiContentVerifier';

describe('server/antiSpam', () => {
  beforeEach(() => {
    clearAntiSpamStore();
  });

  it('detects honeypot fields cleanly', () => {
    expect(isHoneypotTripped(null)).toBe(false);
    expect(isHoneypotTripped({})).toBe(false);
    expect(isHoneypotTripped({ website: '   ' })).toBe(false);
    expect(isHoneypotTripped({ website: 'https://bot.test' })).toBe(true);
    expect(isHoneypotTripped({ _hp: 'filled' })).toBe(true);
  });

  it('checks optional formLoadedAt bot-speed timing without breaking legacy callers', () => {
    const now = 1_750_000_000_000;
    expect(isTooFastSubmission(null, 1000, now)).toBe(false);
    expect(isTooFastSubmission({}, 1000, now)).toBe(false);
    expect(isTooFastSubmission({ formLoadedAt: '' }, 1000, now)).toBe(false);
    expect(isTooFastSubmission({ formLoadedAt: 'invalid' }, 1000, now)).toBe(false);
    expect(isTooFastSubmission({ formLoadedAt: now - 300 }, 1000, now)).toBe(true);
    expect(isTooFastSubmission({ formLoadedAt: now - 5_000 }, 1000, now)).toBe(false);
  });

  it('blocks dangerous schemes, shorteners, and dummy domains while allowing legitimate URLs', () => {
    expect(isBlockedDomainHost('example.com')).toBe(true);
    expect(isBlockedDomainHost('sub.example.com')).toBe(true);
    expect(isBlockedDomainHost('www.bit.ly')).toBe(true);
    expect(isBlockedDomainHost('gofundme.com')).toBe(false);

    expect(checkExternalUrlSafety('').blocked).toBe(false);
    expect(checkExternalUrlSafety('https://www.gofundme.com/f/ndihme-kosova').blocked).toBe(false);
    expect(checkExternalUrlSafety('javascript:alert(1)').code).toBe('DANGEROUS_URL');
    expect(checkExternalUrlSafety('ftp://files.example.org/a').code).toBe('INVALID_URL_PROTOCOL');
    expect(checkExternalUrlSafety('https://bit.ly/abc123').code).toBe('BLOCKED_URL_DOMAIN');
    expect(checkExternalUrlSafety('https://example.com/donate').code).toBe('BLOCKED_URL_DOMAIN');
    expect(checkExternalUrlSafety('not a valid url').code).toBe('INVALID_URL');
  });

  it('evaluates text spam heuristics across profanity, gibberish, excessive URLs, and clean civic copy', () => {
    expect(evaluateTextSpamHeuristics('Rruga në lagjen Bregu i Diellit ka gropa të mëdha dhe pa ndriçim publik.').blocked).toBe(false);
    expect(evaluateTextSpamHeuristics('Pajtohem', { allowShort: true }).blocked).toBe(false);
    expect(evaluateTextSpamHeuristics('aaaaaaaaaa spam text').blocked).toBe(true);
    expect(evaluateTextSpamHeuristics('Shiko https://a.com https://b.com https://c.com tani').blocked).toBe(true);
    expect(evaluateTextSpamHeuristics('Kliko javascript:alert(1)').blocked).toBe(true);
    expect(evaluateTextSpamHeuristics('Ndihmë urgjente për familjen', { donationUrl: 'https://tinyurl.com/fake' }).blocked).toBe(true);
    expect(evaluateTextSpamHeuristics('Ndihmë urgjente për familjen', { donationUrl: 'https://gofundme.com/f/real-case' }).blocked).toBe(false);
  });

  it('enforces duplicate (409) and burst (429) windows per scope and identity', () => {
    const first = checkDuplicateAndBurst({
      scope: 'report',
      identityKey: '10.0.0.1',
      text: 'Gropë e thellë në rrugën B në Prishtinë',
      duplicateWindowMs: 60_000,
      maxBurst: 2,
      burstWindowMs: 60_000,
    });
    expect(first.ok).toBe(true);

    const dup = checkDuplicateAndBurst({
      scope: 'report',
      identityKey: '10.0.0.1',
      text: '  gropë e thellë në rrugën B në Prishtinë  ',
      duplicateWindowMs: 60_000,
      maxBurst: 2,
      burstWindowMs: 60_000,
    });
    expect(dup).toMatchObject({ ok: false, status: 409, code: 'DUPLICATE_SUBMISSION' });

    const second = checkDuplicateAndBurst({
      scope: 'report',
      identityKey: '10.0.0.1',
      text: 'Ndriçimi publik nuk punon në qendër të Prizrenit',
      duplicateWindowMs: 60_000,
      maxBurst: 2,
      burstWindowMs: 60_000,
    });
    expect(second.ok).toBe(true);

    const burst = checkDuplicateAndBurst({
      scope: 'report',
      identityKey: '10.0.0.1',
      text: 'Mbeturinat nuk janë mbledhur në Pejë sot',
      duplicateWindowMs: 60_000,
      maxBurst: 2,
      burstWindowMs: 60_000,
    });
    expect(burst).toMatchObject({ ok: false, status: 429, code: 'BURST_RATE_LIMIT' });
  });

  it('hashes IPs deterministically with salt without exposing raw IP', () => {
    const h1 = hashIpForRateLimit('192.168.1.50', 'poll-1');
    const h2 = hashIpForRateLimit('192.168.1.50', 'poll-1');
    const h3 = hashIpForRateLimit('192.168.1.51', 'poll-1');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain('192.168');
  });
});

describe('server/aiContentVerifier', () => {
  const prevKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  });

  it('blocks heuristic spam across flows even without GEMINI_API_KEY', async () => {
    const res = await verifySubmissionContent({
      flow: 'donation',
      title: 'Ndihmë për trajtim',
      body: 'Ju lutem klikoni https://a.com https://b.com https://c.com',
      extraFields: { donationUrl: 'https://example.com/fake' },
    });
    expect(res.approved).toBe(false);
    expect(res.verdict).toBe('rejected');
  });

  it('gracefully degrades to approved heuristic pass for every flow when GEMINI_API_KEY is absent', async () => {
    for (const flow of VERIFICATION_FLOWS) {
      const res = await verifySubmissionContent({
        flow,
        title: 'Kërkesë reale qytetare në Prishtinë',
        body: 'Përshkrim i qartë dhe koherent për nevojën e komunitetit në lagjen tonë në Kosovë.',
        municipality: 'Prishtinë',
        extraFields: {
          category: 'infrastrukture',
          diagnosis: 'Kujdes kardiologjik',
          needs: ['Barna', 'Kontroll'],
          medicineName: 'Insulina Glargine',
          dose: '100 IU',
          institution: 'QKUK Prishtinë',
          options: ['Po', 'Jo'],
          donationUrl: 'https://gofundme.com/f/ndihme-kosove',
        },
      });
      expect(res.approved).toBe(true);
      expect(res.degraded).toBe(true);
    }
  });

  it('parses Gemini approved, flagged, rejected verdicts and falls back safely on empty/error responses', async () => {
    process.env.GEMINI_API_KEY = 'test-live-key';

    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify({
        verdict: 'approved',
        score: 94,
        flags: ['verified'],
        reasonSq: 'Raportim i qartë dhe i vlefshëm.',
        factCheckNoteSq: 'Kontekst komunal i verifikuar.',
      }),
    });
    const ok = await verifySubmissionContent({ flow: 'report', title: 'Rruga e dëmtuar', body: 'Rruga ka gropa të rrezikshme në lagje.' });
    expect(ok).toMatchObject({ approved: true, verdict: 'approved', score: 94, factCheckNoteSq: 'Kontekst komunal i verifikuar.' });

    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify({ verdict: 'flagged', score: 52, flags: ['needs_check'], reasonSq: 'Kërkon rishikim nga stafi.' }),
    });
    const flagged = await verifySubmissionContent({ flow: 'donation', title: 'Kërkesë ndihme', body: 'Nevojitet ndihmë për familjen.' });
    expect(flagged).toMatchObject({ approved: true, verdict: 'flagged', needsManualReview: true });

    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify({ verdict: 'rejected', score: 8, flags: ['scam'], reasonSq: '' }),
    });
    const rej = await verifySubmissionContent({ flow: 'donation', title: 'Investim i garantuar', body: 'Fito para të shpejta menjëherë.' });
    expect(rej).toMatchObject({ approved: false, verdict: 'rejected', score: 8 });

    generateContentMock.mockResolvedValueOnce({ text: '' });
    const emptyFb = await verifySubmissionContent({ flow: 'idea', title: 'Ide e mirë', body: 'Të ndërtohet shteg biçikletash në qytet.' });
    expect(emptyFb).toMatchObject({ approved: true, degraded: true });

    generateContentMock.mockRejectedValueOnce(new Error('quota'));
    const errFb = await verifySubmissionContent({ flow: 'contact', title: 'Pyetje', body: 'Kur hapet regjistrimi i ri për vullnetarë?' });
    expect(errFb).toMatchObject({ approved: true, degraded: true });
  });
});
