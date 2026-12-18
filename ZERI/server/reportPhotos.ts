import { randomBytes } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { createIpRateLimiter } from './security';

/**
 * Report photos kept in Firestore, for a project without Firebase Storage.
 *
 * Firebase Storage needs the paid Blaze plan for a new bucket. Until one exists the
 * photo of a report is stored here instead: the browser sends a small JPEG/PNG/WebP
 * (at most MAX_PHOTO_BYTES, shrunk on the phone first), the server keeps it in
 * `reportPhotos/{id}` and the report's `media` entry points at GET /api/v1/report-photos/:id.
 * Firestore rules deny every direct client access to the collection; only this server reads it.
 */
export const MAX_PHOTO_BYTES = 800 * 1024;

const SIGNATURES: Array<{ mime: string; matches: (b: Buffer) => boolean }> = [
  { mime: 'image/jpeg', matches: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', matches: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/webp', matches: (b) => b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];

/** The type is read from the bytes, never taken from what the client says it sent. */
export function sniffImageMime(bytes: Buffer): string | null {
  return SIGNATURES.find((s) => s.matches(bytes))?.mime ?? null;
}

/**
 * Strips EXIF / GPS / XMP / IPTC / comment metadata segments from JPEG buffers
 * and eXIf / text chunks from PNG buffers without requiring native binaries,
 * protecting citizen & whistleblower privacy on every uploaded photo.
 */
export function stripImageMetadata(bytes: Buffer, mime: string): Buffer {
  if (mime === 'image/jpeg') {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
    const parts: Buffer[] = [bytes.subarray(0, 2)];
    let offset = 2;
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        parts.push(bytes.subarray(offset));
        break;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;
      const marker = bytes[offset];
      offset += 1;
      // Start of Scan (SOS) or End of Image (EOI): copy remaining compressed image data as-is
      if (marker === 0xda || marker === 0xd9) {
        parts.push(Buffer.from([0xff, marker]), bytes.subarray(offset));
        break;
      }
      // Standalone markers without length
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        parts.push(Buffer.from([0xff, marker]));
        continue;
      }
      if (offset + 2 > bytes.length) break;
      const segLen = bytes.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > bytes.length) {
        parts.push(Buffer.from([0xff, marker]), bytes.subarray(offset));
        break;
      }
      // Drop APP1..APP15 (EXIF/GPS/XMP/IPTC) and COM (0xFE) segments; keep JFIF APP0 (0xE0)
      const isSensitiveMeta = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
      if (!isSensitiveMeta) {
        parts.push(Buffer.from([0xff, marker]), bytes.subarray(offset, offset + segLen));
      }
      offset += segLen;
    }
    return Buffer.concat(parts);
  }

  if (mime === 'image/png') {
    if (bytes.length < 8) return bytes;
    const parts: Buffer[] = [bytes.subarray(0, 8)];
    let offset = 8;
    const DROP_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
    while (offset + 12 <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      const total = 12 + length;
      if (offset + total > bytes.length) {
        parts.push(bytes.subarray(offset));
        break;
      }
      const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
      if (!DROP_CHUNKS.has(type)) {
        parts.push(bytes.subarray(offset, offset + total));
      }
      offset += total;
    }
    return Buffer.concat(parts);
  }

  return bytes;
}

export interface ReportPhotoDeps {
  requireAuth: RequestHandler;
  db: () => Firestore;
  /** Test seam. */
  limiter?: RequestHandler;
}

export function registerReportPhotoRoutes(app: Express, deps: ReportPhotoDeps): void {
  const limiter = deps.limiter ?? createIpRateLimiter({
    windowMs: 10 * 60_000, max: 60, floodFactor: 3, banMs: 15 * 60_000,
    message: 'Shumë foto u dërguan. Provoni përsëri pas pak.', code: 'PHOTO_RATE_LIMIT',
  });

  app.post('/api/v1/report-photos', limiter, deps.requireAuth, async (req: Request, res: Response) => {
    const uid = String((req.user as { uid?: string } | undefined)?.uid ?? '');
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    const body = (req.body ?? {}) as { data?: unknown; reportId?: unknown };
    if (typeof body.data !== 'string' || !body.data) return res.status(400).json({ error: 'Fotoja mungon.' });
    const bytes = Buffer.from(body.data.replace(/^data:[^,]*,/, ''), 'base64');
    if (bytes.length === 0) return res.status(400).json({ error: 'Fotoja është bosh.' });
    if (bytes.length > MAX_PHOTO_BYTES) return res.status(413).json({ error: 'Fotoja është shumë e madhe.' });
    const mime = sniffImageMime(bytes);
    if (!mime) return res.status(400).json({ error: 'Lejohen vetëm foto JPEG, PNG ose WebP.' });
    const sanitizedBytes = stripImageMetadata(bytes, mime);

    const id = randomBytes(12).toString('hex');
    try {
      await deps.db().collection('reportPhotos').doc(id).create({
        authorId: uid,
        reportId: typeof body.reportId === 'string' ? body.reportId.slice(0, 64) : '',
        mimeType: mime,
        sizeBytes: sanitizedBytes.length,
        bytes: sanitizedBytes,
        exifStripped: true,
        createdAt: FieldValue.serverTimestamp(),
      });
      return res.status(201).json({ id, mimeType: mime, sizeBytes: sanitizedBytes.length });
    } catch (error) {
      console.error('[PHOTOS] store failed:', error instanceof Error ? error.message : error);
      return res.status(500).json({ error: 'Fotoja nuk u ruajt. Provoni përsëri.' });
    }
  });

  /** Public, like a Storage download URL: the id is an unguessable 96-bit token. */
  app.get('/api/v1/report-photos/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!/^[0-9a-f]{24}$/.test(id)) return res.status(404).end();
    try {
      const snap = await deps.db().collection('reportPhotos').doc(id).get();
      const data = snap.data() as { bytes?: Buffer | Uint8Array; mimeType?: string } | undefined;
      if (!snap.exists || !data?.bytes) return res.status(404).end();
      res.setHeader('Content-Type', data.mimeType || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      // The site and this server are different origins; helmet's default would block the <img>.
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.end(Buffer.from(data.bytes));
    } catch (error) {
      console.error('[PHOTOS] read failed:', error instanceof Error ? error.message : error);
      return res.status(500).end();
    }
  });
}
