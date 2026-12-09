import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/firebase', () => ({
  auth: { currentUser: null, authStateReady: () => Promise.resolve() },
}));

import { postPublic } from '../../src/lib/publicSubmit';
import {
  analyzeImageVisualMetrics,
  computeImageVisualMetrics,
  scanMediaWithGemini,
  verifySubmissionWithAI,
} from '../../src/lib/aiMediaScanner';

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

  it('computes visual pixel metrics accurately for solid, UI-flat, and textured images', () => {
    expect(computeImageVisualMetrics(new Uint8ClampedArray(0), 0, 0)).toEqual({
      lumaStdDev: 0,
      flatBlockRatio: 0,
    });

    const w = 32;
    const h = 32;
    // Solid flat gray image -> 0 lumaStdDev, 1.0 flatBlockRatio
    const solid = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      solid[i * 4] = 120;
      solid[i * 4 + 1] = 120;
      solid[i * 4 + 2] = 120;
      solid[i * 4 + 3] = 255;
    }
    const solidMetrics = computeImageVisualMetrics(solid, w, h);
    expect(solidMetrics.lumaStdDev).toBeLessThan(0.1);
    expect(solidMetrics.flatBlockRatio).toBe(1);

    // High-contrast noisy photo-like pattern -> high lumaStdDev, low flatBlockRatio
    const photo = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = (y * w + x) * 4;
        const val = ((x * 37 + y * 73) * 19) % 256;
        photo[idx] = val;
        photo[idx + 1] = (val + 50) % 256;
        photo[idx + 2] = (val + 110) % 256;
        photo[idx + 3] = 255;
      }
    }
    const photoMetrics = computeImageVisualMetrics(photo, w, h);
    expect(photoMetrics.lumaStdDev).toBeGreaterThan(30);
    expect(photoMetrics.flatBlockRatio).toBeLessThan(0.1);
  });

  it('enforces client-side visual forensics on report/donation while sparing documents and real photos', () => {
    // Tiny thumbnail rejected
    const tiny = analyzeImageVisualMetrics(
      { width: 64, height: 64, lumaStdDev: 40, flatBlockRatio: 0.1 },
      { flow: 'report', mimeType: 'image/jpeg' },
    );
    expect(tiny.rejected).toBe(true);
    expect(tiny.rejectionCode).toBe('IRRELEVANT_OR_FAKE');

    // Blank solid image rejected
    const blank = analyzeImageVisualMetrics(
      { width: 800, height: 600, lumaStdDev: 2.1, flatBlockRatio: 0.99 },
      { flow: 'donation', mimeType: 'image/jpeg' },
    );
    expect(blank.rejected).toBe(true);
    expect(blank.rejectionCode).toBe('IRRELEVANT_OR_FAKE');

    // Renamed PNG UI screenshot rejected on gallery report
    const screenshot = analyzeImageVisualMetrics(
      { width: 1280, height: 720, lumaStdDev: 42, flatBlockRatio: 0.86 },
      { flow: 'report', mimeType: 'image/png', captureSource: 'gallery' },
    );
    expect(screenshot.rejected).toBe(true);
    expect(screenshot.rejectionCode).toBe('STOCK_OR_SCREENSHOT');

    // Real camera photo accepted even if PNG
    const cameraCapture = analyzeImageVisualMetrics(
      { width: 1280, height: 720, lumaStdDev: 42, flatBlockRatio: 0.86 },
      { flow: 'report', mimeType: 'image/png', captureSource: 'camera' },
    );
    expect(cameraCapture.rejected).toBe(false);

    // Real gallery JPEG photo accepted
    const realPhoto = analyzeImageVisualMetrics(
      { width: 1600, height: 1200, lumaStdDev: 48, flatBlockRatio: 0.18 },
      { flow: 'report', mimeType: 'image/jpeg', captureSource: 'gallery' },
    );
    expect(realPhoto.rejected).toBe(false);

    // Non-report/donation flows (health_doc, news_tip, forum) are spared
    const healthDoc = analyzeImageVisualMetrics(
      { width: 100, height: 100, lumaStdDev: 1, flatBlockRatio: 0.95 },
      { flow: 'health_doc', mimeType: 'image/png' },
    );
    expect(healthDoc.rejected).toBe(false);
  });
});
