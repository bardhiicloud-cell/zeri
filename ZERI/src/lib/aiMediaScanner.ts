import { authHeaders } from './apiAuth';
import { fetchWithTimeout, isJsonResponse } from './timeouts';
import {
  evaluateFileMetadataHeuristics,
  type CaptureSource,
  type MediaVerificationFlow,
  type MediaVerificationResult,
  type ScannedMediaType,
} from '../../server/mediaHeuristics';
import type {
  ContentVerificationResult,
  VerificationFlow,
} from '../../server/aiContentVerifier';

export type {
  CaptureSource,
  ContentVerificationResult,
  MediaVerificationFlow,
  MediaVerificationResult,
  ScannedMediaType,
  VerificationFlow,
};

export interface ImageVisualMetrics {
  width: number;
  height: number;
  lumaStdDev: number;
  flatBlockRatio: number;
}

export interface VisualMetricsDecision {
  rejected: boolean;
  rejectionCode: 'NONE' | 'IRRELEVANT_OR_FAKE' | 'STOCK_OR_SCREENSHOT';
  reasonSq: string;
}

/**
 * Samples RGBA pixel data to measure luminance variance and flat-color UI block density.
 * Real camera photos have sensor noise & gradients; blank images have near-zero variance,
 * and PNG screenshots of websites/apps/maps have high flat-color block density.
 */
export function computeImageVisualMetrics(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { lumaStdDev: number; flatBlockRatio: number } {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return { lumaStdDev: 0, flatBlockRatio: 0 };
  }

  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 4096)));
  let count = 0;
  let sum = 0;
  let sumSq = 0;
  let pairCount = 0;
  let flatCount = 0;

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      count += 1;
      sum += luma;
      sumSq += luma * luma;

      if (x + step < width) {
        const rIdx = (y * width + (x + step)) * 4;
        const diff =
          Math.abs(r - data[rIdx]) +
          Math.abs(g - data[rIdx + 1]) +
          Math.abs(b - data[rIdx + 2]);
        pairCount += 1;
        if (diff <= 3) flatCount += 1;
      }

      if (y + step < height) {
        const dIdx = ((y + step) * width + x) * 4;
        const diff =
          Math.abs(r - data[dIdx]) +
          Math.abs(g - data[dIdx + 1]) +
          Math.abs(b - data[dIdx + 2]);
        pairCount += 1;
        if (diff <= 3) flatCount += 1;
      }
    }
  }

  const mean = count > 0 ? sum / count : 0;
  const variance = count > 0 ? Math.max(0, sumSq / count - mean * mean) : 0;
  const lumaStdDev = Math.sqrt(variance);
  const flatBlockRatio = pairCount > 0 ? flatCount / pairCount : 0;
  return { lumaStdDev, flatBlockRatio };
}

/**
 * Pure client-side visual pixel forensics check run before uploading to the server.
 * Protects civic report & donation flows from tiny icons, blank frames, and renamed PNG UI screenshots.
 */
export function analyzeImageVisualMetrics(
  metrics: ImageVisualMetrics,
  opts: { flow: MediaVerificationFlow; mimeType: string; captureSource?: CaptureSource },
): VisualMetricsDecision {
  const { flow, mimeType, captureSource = 'gallery' } = opts;
  if (flow !== 'report' && flow !== 'donation') {
    return { rejected: false, rejectionCode: 'NONE', reasonSq: '' };
  }

  if (metrics.width < 160 || metrics.height < 160) {
    return {
      rejected: true,
      rejectionCode: 'IRRELEVANT_OR_FAKE',
      reasonSq:
        'Fotoja ka rezolucion shumë të ulët (ikonë ose miniaturë). Ju lutemi ngarkoni një foto reale dhe të qartë nga terreni.',
    };
  }

  if (metrics.lumaStdDev < 6) {
    return {
      rejected: true,
      rejectionCode: 'IRRELEVANT_OR_FAKE',
      reasonSq:
        'Imazhi duket bosh ose me ngjyrë të vetme. Ju lutemi ngarkoni një fotografi autentike të problemit.',
    };
  }

  if (
    captureSource !== 'camera' &&
    mimeType.toLowerCase() === 'image/png' &&
    metrics.flatBlockRatio > 0.72
  ) {
    return {
      rejected: true,
      rejectionCode: 'STOCK_OR_SCREENSHOT',
      reasonSq:
        'Ky skedar PNG ka karakteristika të pamjes së ekranit (screenshot / ndërfaqe digjitale). Ju lutemi ngarkoni fotografi reale të shkrepur në terren në Kosovë.',
    };
  }

  return { rejected: false, rejectionCode: 'NONE', reasonSq: '' };
}

/**
 * Converts an image File into a compressed JPEG base64 payload (max 1024px) for fast Gemini Vision inspection.
 */
export async function imageFileToFrame(file: File): Promise<{
  data: string;
  mimeType: string;
  width: number;
  height: number;
  lumaStdDev?: number;
  flatBlockRatio?: number;
}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width || 800;
        const origH = img.naturalHeight || img.height || 600;
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(origW, origH));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(origW * scale));
        canvas.height = Math.max(1, Math.round(origH * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let lumaStdDev: number | undefined;
        let flatBlockRatio: number | undefined;
        try {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const visual = computeImageVisualMetrics(imgData.data, canvas.width, canvas.height);
          lumaStdDev = visual.lumaStdDev;
          flatBlockRatio = visual.flatBlockRatio;
        } catch {
          /* canvas taint or unsupported environment: skip pixel forensics */
        }
        const dataUrl = canvas.toDataURL('image/jpeg', 0.76);
        URL.revokeObjectURL(url);
        const base64 = dataUrl.replace(/^data:[^,]+,/, '');
        resolve({ data: base64, mimeType: 'image/jpeg', width: origW, height: origH, lumaStdDev, flatBlockRatio });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Imazhi nuk u lexua dot.'));
    };
    img.src = url;
  });
}

/**
 * Extracts up to `count` representative keyframes from a video File so Gemini Vision can inspect video content.
 */
export async function extractVideoFrames(
  file: File,
  count = 2,
): Promise<Array<{ data: string; mimeType: string }>> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const frames: Array<{ data: string; mimeType: string }> = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        video.removeAttribute('src');
        video.load();
      } catch { /* ignore */ }
      URL.revokeObjectURL(url);
      resolve(frames);
    };

    const timeout = window.setTimeout(finish, 8000);

    video.onloadedmetadata = async () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2;
      const timestamps = count === 1
        ? [Math.min(0.5, duration * 0.3)]
        : [Math.min(0.4, duration * 0.15), Math.min(duration - 0.1, duration * 0.65)];

      for (const t of timestamps) {
        if (settled) break;
        await new Promise<void>((resSeek) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            try {
              const vw = video.videoWidth || 640;
              const vh = video.videoHeight || 360;
              const scale = Math.min(1, 800 / Math.max(vw, vh));
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(vw * scale));
              canvas.height = Math.max(1, Math.round(vh * scale));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
                frames.push({ data: dataUrl.replace(/^data:[^,]+,/, ''), mimeType: 'image/jpeg' });
              }
            } catch { /* ignore frame error */ }
            resSeek();
          };
          video.addEventListener('seeked', onSeeked);
          try {
            video.currentTime = Math.max(0, t);
          } catch {
            video.removeEventListener('seeked', onSeeked);
            resSeek();
          }
        });
      }
      window.clearTimeout(timeout);
      finish();
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish();
    };

    video.src = url;
  });
}

/**
 * Scans a citizen-uploaded photo, video, or document with Gemini AI to verify:
 *  - Not AI-generated / synthetic (auto-deleted if AI)
 *  - Authentic to Kosovo vs downloaded from China/USA/foreign stock sites (camera vs gallery aware)
 *  - Compliant with Kosovo laws (Law 06/L-082 privacy & safety)
 */
export async function scanMediaWithGemini(options: {
  file: File;
  mediaType: ScannedMediaType;
  captureSource: CaptureSource;
  flow?: MediaVerificationFlow;
  originalFileName?: string;
  originalLastModified?: number;
  originalMimeType?: string;
  context?: {
    title?: string;
    description?: string;
    municipality?: string;
    lat?: number;
    lng?: number;
  };
}): Promise<MediaVerificationResult> {
  const {
    file,
    mediaType,
    captureSource,
    flow = 'report',
    originalFileName,
    originalLastModified,
    originalMimeType,
    context,
  } = options;
  const effectiveName = originalFileName || file.name;
  const effectiveLastModified = originalLastModified ?? file.lastModified;
  const effectiveMimeType = originalMimeType || file.type;

  // 1. Instant local metadata & filename heuristics check
  const heuristics = evaluateFileMetadataHeuristics(
    {
      name: effectiveName,
      sizeBytes: file.size,
      lastModified: effectiveLastModified,
      mimeType: effectiveMimeType,
    },
    captureSource,
    Date.now(),
    flow,
  );

  if (heuristics.immediateReject) {
    return {
      approved: false,
      shouldDelete: true,
      verdict: 'rejected',
      rejectionCode: heuristics.rejectionCode,
      isAiGenerated: heuristics.rejectionCode === 'AI_GENERATED',
      isForeignOrStock: heuristics.rejectionCode === 'FOREIGN_LOCATION' || heuristics.rejectionCode === 'STOCK_OR_SCREENSHOT',
      isLegallyCompliant: true,
      isRelevantCivicIssue: false,
      authenticityScore: 0,
      captureSource,
      detectedCountryOrContext: 'Bllokuar nga filtri forenzik',
      reasonSq: heuristics.reasonSq,
      forensicsSummary: heuristics.reasonSq,
    };
  }

  // 2. Prepare visual frames for Gemini Vision (for images & videos)
  let frames: Array<{ data: string; mimeType: string }> = [];
  let width: number | undefined;
  let height: number | undefined;

  try {
    if (mediaType === 'image' || file.type.startsWith('image/')) {
      const f = await imageFileToFrame(file);
      if (typeof f.lumaStdDev === 'number' && typeof f.flatBlockRatio === 'number') {
        const visualDecision = analyzeImageVisualMetrics(
          {
            width: f.width,
            height: f.height,
            lumaStdDev: f.lumaStdDev,
            flatBlockRatio: f.flatBlockRatio,
          },
          { flow, mimeType: effectiveMimeType, captureSource },
        );
        if (visualDecision.rejected) {
          return {
            approved: false,
            shouldDelete: true,
            verdict: 'rejected',
            rejectionCode: visualDecision.rejectionCode,
            isAiGenerated: false,
            isForeignOrStock: visualDecision.rejectionCode === 'STOCK_OR_SCREENSHOT',
            isLegallyCompliant: true,
            isRelevantCivicIssue: false,
            authenticityScore: 0,
            captureSource,
            detectedCountryOrContext: 'Bllokuar nga filtri vizual forenzik',
            reasonSq: visualDecision.reasonSq,
            forensicsSummary: visualDecision.reasonSq,
          };
        }
      }
      frames = [{ data: f.data, mimeType: f.mimeType }];
      width = f.width;
      height = f.height;
    } else if (mediaType === 'video' || file.type.startsWith('video/')) {
      frames = await extractVideoFrames(file, 2);
    }
  } catch {
    /* non-visual document or unreadable frame */
  }

  // Non-image documents (e.g., PDF/DOCX) without visual frames pass after metadata/legal filename check
  if (frames.length === 0) {
    return {
      approved: true,
      shouldDelete: false,
      verdict: 'approved',
      rejectionCode: 'NONE',
      isAiGenerated: false,
      isForeignOrStock: false,
      isLegallyCompliant: true,
      isRelevantCivicIssue: true,
      authenticityScore: 88,
      captureSource,
      detectedCountryOrContext: 'Kosovë (Dokument)',
      reasonSq: 'Skedari u kontrollua dhe përputhet me rregullat e platformës.',
      forensicsSummary: 'Skedar dokumentar/audio i kontrolluar.',
    };
  }

  // 3. Call Gemini Vision Backend Scanner
  try {
    const headers = await authHeaders({ 'Content-Type': 'application/json' });
    const response = await fetchWithTimeout(
      '/api/v1/ai/verify-media',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          frames,
          mediaType,
          captureSource,
          flow,
          fileMeta: {
            name: effectiveName,
            sizeBytes: file.size,
            lastModified: effectiveLastModified,
            width,
            height,
            mimeType: effectiveMimeType,
          },
          context: context ?? {},
        }),
      },
      18000,
    );

    if (isJsonResponse(response)) {
      const data = (await response.json().catch(() => null)) as MediaVerificationResult | null;
      if (data && typeof data.approved === 'boolean') {
        return data;
      }
    }
  } catch {
    /* server offline or timed out: fall back to local heuristics */
  }

  return {
    approved: true,
    shouldDelete: false,
    verdict: 'approved',
    rejectionCode: 'NONE',
    isAiGenerated: false,
    isForeignOrStock: false,
    isLegallyCompliant: true,
    isRelevantCivicIssue: true,
    authenticityScore: 82,
    captureSource,
    detectedCountryOrContext: 'Kosovë',
    reasonSq: 'Dëshmia kaloi kontrollin e sigurisë.',
    forensicsSummary: 'Kontroll bazik i kryer.',
    degraded: true,
  };
}

export interface TrackIdScanResponse {
  ok: boolean;
  trackingId?: string;
  allFound?: string[];
  documentType?: string;
  reasonSq?: string;
  error?: string;
  code?: string;
}

/**
 * Scans a photo, screenshot, or document image with Gemini AI to extract a Track ID
 * (`ZQ-...`, `LJ-...`, `DN-...`, `HC-...`) and verify legal compliance.
 */
export async function scanImageForTrackId(file: File): Promise<TrackIdScanResponse> {
  // First check filename heuristics for illegal/AI files
  const heuristics = evaluateFileMetadataHeuristics(
    { name: file.name, sizeBytes: file.size, lastModified: file.lastModified, mimeType: file.type },
    'gallery',
  );
  if (heuristics.immediateReject && heuristics.rejectionCode === 'ILLEGAL_CONTENT') {
    return { ok: false, error: heuristics.reasonSq, code: heuristics.rejectionCode };
  }

  // Instant local filename Track ID extraction (works even offline or without Gemini API key)
  const fileNameMatch = file.name.toUpperCase().match(/\b(?:ZQ|LJ|DN|HC|SH|ID|PP|FB)-[A-Z0-9]{4,14}(?:-[A-Z0-9]{2,12})?\b/);
  if (fileNameMatch) {
    return {
      ok: true,
      trackingId: fileNameMatch[0],
      allFound: [fileNameMatch[0]],
      documentType: 'Dokument / Foto',
      reasonSq: `Track ID (${fileNameMatch[0]}) u lexua menjëherë nga skedari.`,
    };
  }

  try {
    const frame = await imageFileToFrame(file);
    const headers = await authHeaders({ 'Content-Type': 'application/json' });
    const response = await fetchWithTimeout(
      '/api/v1/ai/scan-trackid',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: frame.data,
          mimeType: frame.mimeType,
          fileName: file.name,
        }),
      },
      18000,
    );

    if (!isJsonResponse(response)) {
      return {
        ok: false,
        error: 'Shërbimi i skanimit me Gemini AI nuk është aktiv për momentin. Shkruani Track ID-në manualisht.',
      };
    }

    const body = (await response.json().catch(() => ({}))) as TrackIdScanResponse;
    if (!response.ok || !body.ok || !body.trackingId) {
      return {
        ok: false,
        error: body.error || 'Nuk u gjet asnjë Track ID i vlefshëm në këtë foto.',
        code: body.code,
      };
    }
    return body;
  } catch (err: unknown) {
    return {
      ok: false,
      error: (err as Error)?.message || 'Fotoja nuk u lexua dot. Provoni një foto më të qartë ose shkruani kodin manualisht.',
    };
  }
}

/**
 * Runs a real-time pre-submit AI content, anti-spam & fact check via `/api/v1/ai/verify-submission`.
 * Gracefully falls back with `approved: true, degraded: true` if the server is offline or times out
 * so real citizens are never blocked by a transient network outage.
 */
export async function verifySubmissionWithAI(input: {
  flow: VerificationFlow;
  title?: string;
  body?: string;
  extraFields?: Record<string, unknown>;
  municipality?: string;
}): Promise<ContentVerificationResult> {
  try {
    const headers = await authHeaders({ 'Content-Type': 'application/json' });
    const response = await fetchWithTimeout(
      '/api/v1/ai/verify-submission',
      {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      },
      10_000,
    );

    if (isJsonResponse(response)) {
      const data = (await response.json().catch(() => null)) as ContentVerificationResult | null;
      if (data && typeof data.approved === 'boolean' && typeof data.verdict === 'string') {
        return data;
      }
    }
  } catch {
    /* network timeout or server unreachable — graceful degradation */
  }

  return {
    approved: true,
    score: 75,
    verdict: 'approved',
    flags: ['client_offline_fallback'],
    reasonSq: 'Kontrolli automatik u krye në modalitetin bazik.',
    degraded: true,
    needsManualReview: true,
  };
}
