import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/firebase', () => ({
  auth: { currentUser: null, authStateReady: () => Promise.resolve() },
}));

import { postPublic } from '../../src/lib/publicSubmit';
import { scanMediaWithGemini, verifySubmissionWithAI } from '../../src/lib/aiMediaScanner';

describe('src/lib/publicSubmit & verifySubmissionWithAI', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it('returns parsed success payload on 201 JSON response', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          id: 'doc-1',
          trackingId: 'HC-12345678',
          aiVerification: { score: 92, verdict: 'approved', degraded: false },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const res = await postPublic('/api/v1/public/health-cases', { diagnosis: 'Astma' });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(201);
    expect(res.trackingId).toBe('HC-12345678');
    expect(res.aiVerification?.score).toBe(92);
  });

  it('returns structured field errors on 400 and safe network error on fetch throw', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: 'Kontrolloni fushat', fields: { title: 'Shumë i shkurtër' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const bad = await postPublic('/api/v1/public/ideas', { title: 'a' });
    expect(bad.ok).toBe(false);
    expect(bad.status).toBe(400);
    expect(bad.fields.title).toBe('Shumë i shkurtër');

    globalThis.fetch = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;

    const net = await postPublic('/api/v1/public/ideas', { title: 'test' });
    expect(net.ok).toBe(false);
    expect(net.status).toBe(0);
    expect(net.error).toBeTruthy();
  });

  it('returns AI verifier verdict when API replies and gracefully degrades when offline', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          approved: false,
          score: 12,
          verdict: 'rejected',
          flags: ['spam_url'],
          reasonSq: 'Përmbajtja u refuzua si spam.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const rejected = await verifySubmissionWithAI({
      flow: 'donation',
      title: 'Test',
      body: 'Body text',
    });
    expect(rejected.approved).toBe(false);
    expect(rejected.verdict).toBe('rejected');

    globalThis.fetch = vi.fn(async () => {
      throw new Error('timeout');
    }) as unknown as typeof fetch;

    const fallback = await verifySubmissionWithAI({
      flow: 'report',
      title: 'Gropë në rrugë',
      body: 'Rruga kryesore ka nevojë për asfaltim.',
    });
    expect(fallback.approved).toBe(true);
    expect(fallback.degraded).toBe(true);
  });

  it('rejects AI/stock filenames immediately in scanMediaWithGemini and allows audio/document heuristics', async () => {
    const aiFile = new File(['abc'], 'midjourney_house.jpg', { type: 'image/jpeg' });
    const rejected = await scanMediaWithGemini({ file: aiFile, captureSource: 'gallery', mediaType: 'image', flow: 'donation' });
    expect(rejected.approved).toBe(false);
    expect(rejected.rejectionCode).toBe('AI_GENERATED');

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          approved: true,
          shouldDelete: false,
          verdict: 'approved',
          rejectionCode: 'NONE',
          isAiGenerated: false,
          isForeignOrStock: false,
          isLegallyCompliant: true,
          isRelevantCivicIssue: true,
          authenticityScore: 95,
          captureSource: 'camera',
          detectedCountryOrContext: 'Kosovë',
          reasonSq: 'OK',
          forensicsSummary: 'OK',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const audioFile = new File(['abc'], 'voice_note.webm', { type: 'audio/webm' });
    const audioOk = await scanMediaWithGemini({ file: audioFile, captureSource: 'camera', mediaType: 'audio', flow: 'report' });
    expect(audioOk.approved).toBe(true);

    const pdfFile = new File(['%PDF-1.4'], 'raport_mjekesor.pdf', { type: 'application/pdf' });
    const pdfOk = await scanMediaWithGemini({ file: pdfFile, captureSource: 'gallery', mediaType: 'document', flow: 'health_doc' });
    expect(pdfOk.approved).toBe(true);
  });
});
