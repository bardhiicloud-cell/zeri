import express from 'express';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { MAX_PHOTO_BYTES, registerReportPhotoRoutes, sniffImageMime, stripImageMetadata } from '../../server/reportPhotos';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);

function fakeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  return {
    docs,
    db: (() => ({
      collection: () => ({
        doc: (id: string) => ({
          create: async (data: Record<string, unknown>) => { docs.set(id, data); },
          get: async () => ({ exists: docs.has(id), data: () => docs.get(id) }),
        }),
      }),
    })) as never,
  };
}

async function serve() {
  const { db, docs } = fakeDb();
  const app = express();
  app.use(express.json({ limit: '12mb' }));
  registerReportPhotoRoutes(app, {
    db,
    limiter: (_req, _res, next) => next(),
    requireAuth: (req, _res, next) => { (req as never as { user: unknown }).user = { uid: 'u1' }; next(); },
  });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, docs, close: () => server.close() };
}

describe('sniffImageMime', () => {
  it('reads the type from the bytes', () => {
    expect(sniffImageMime(JPEG)).toBe('image/jpeg');
    expect(sniffImageMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageMime(Buffer.from('GIF89a......'))).toBeNull();
  });

  it('strips EXIF/GPS APP1 segments from JPEG and eXIf/tEXt chunks from PNG', () => {
    const exifPayload = Buffer.from('Exif\0\0GPS_SECRET_HOME_COORDS');
    const app1Len = Buffer.alloc(2);
    app1Len.writeUInt16BE(exifPayload.length + 2, 0);
    const jpegWithExif = Buffer.concat([
      Buffer.from([0xff, 0xd8]),
      Buffer.from([0xff, 0xe1]),
      app1Len,
      exifPayload,
      Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0xff, 0xd9]),
    ]);
    const cleanedJpeg = stripImageMetadata(jpegWithExif, 'image/jpeg');
    expect(cleanedJpeg.toString('latin1')).not.toContain('GPS_SECRET_HOME_COORDS');
    expect(cleanedJpeg[0]).toBe(0xff);
    expect(cleanedJpeg[1]).toBe(0xd8);

    const textData = Buffer.from('Author\0Whistleblower');
    const textLen = Buffer.alloc(4);
    textLen.writeUInt32BE(textData.length, 0);
    const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
    const pngWithText = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      textLen,
      Buffer.from('tEXt'),
      textData,
      Buffer.from([0, 0, 0, 0]),
      iend,
    ]);
    const cleanedPng = stripImageMetadata(pngWithText, 'image/png');
    expect(cleanedPng.toString('latin1')).not.toContain('Whistleblower');
    expect(cleanedPng.toString('latin1')).toContain('IEND');
  });
});

describe('report photo routes', () => {
  it('stores a photo and serves it back with a cross-origin header', async () => {
    const { base, close } = await serve();
    try {
      const created = await fetch(`${base}/api/v1/report-photos`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: `data:image/jpeg;base64,${JPEG.toString('base64')}`, reportId: 'r1' }),
      });
      expect(created.status).toBe(201);
      const { id } = await created.json() as { id: string };
      const got = await fetch(`${base}/api/v1/report-photos/${id}`);
      expect(got.status).toBe(200);
      expect(got.headers.get('content-type')).toBe('image/jpeg');
      expect(got.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(Buffer.from(await got.arrayBuffer()).equals(JPEG)).toBe(true);
    } finally { close(); }
  });

  it('refuses non-images, oversize files and malformed ids', async () => {
    const { base, close } = await serve();
    try {
      const post = (data: unknown) => fetch(`${base}/api/v1/report-photos`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }),
      });
      expect((await post('')).status).toBe(400);
      expect((await post('data:image/jpeg;base64,')).status).toBe(400);
      expect((await post(Buffer.from('<svg/>').toString('base64'))).status).toBe(400);
      expect((await post(Buffer.alloc(MAX_PHOTO_BYTES + 1, 0xff).toString('base64'))).status).toBe(413);
      expect((await fetch(`${base}/api/v1/report-photos/../x`)).status).toBe(404);
      expect((await fetch(`${base}/api/v1/report-photos/${'a'.repeat(24)}`)).status).toBe(404);

      // WebP & PNG MIME sniffing + passthrough metadata stripping
      const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from([1, 2, 3])]);
      expect(sniffImageMime(webp)).toBe('image/webp');
      expect(stripImageMetadata(webp, 'image/webp')).toBe(webp);
      expect(stripImageMetadata(Buffer.from([1, 2]), 'image/jpeg')).toHaveLength(2);
      expect(stripImageMetadata(Buffer.from([1, 2]), 'image/png')).toHaveLength(2);
      // JPEG with APP0 (kept) + standalone RST0 (0xD0)
      const app0 = Buffer.from([0xff, 0xd8, 0xff, 0xd0, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xd9]);
      expect(stripImageMetadata(app0, 'image/jpeg').length).toBe(app0.length);
    } finally { close(); }
  });
});
