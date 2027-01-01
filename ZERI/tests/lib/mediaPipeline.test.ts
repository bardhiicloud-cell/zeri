import { describe, expect, it } from 'vitest';
import { isDuplicateMedia, mediaFingerprint } from '../../src/lib/mediaPipeline';

describe('mediaPipeline', () => {
  const a = { name: 'IMG_2026.JPG', size: 120400, lastModified: 1700000000, type: 'image/jpeg' };
  const b = { name: 'img_2026.jpg', size: 120400, lastModified: 1700000000, type: 'image/jpeg' };
  const c = { name: 'IMG_2027.JPG', size: 120400, lastModified: 1700000000, type: 'image/jpeg' };

  it('produces case-insensitive fingerprints and detects exact duplicate files', () => {
    expect(mediaFingerprint(a)).toBe(mediaFingerprint(b));
    expect(isDuplicateMedia(b, [a])).toBe(true);
    expect(isDuplicateMedia(c, [a])).toBe(false);
  });
});
