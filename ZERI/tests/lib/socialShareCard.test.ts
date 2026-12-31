import { describe, expect, it } from 'vitest';
import { buildStoryCardMeta, wrapStoryText } from '../../src/lib/socialShareCard';
import type { Report } from '../../src/types';

describe('socialShareCard 9:16 civic viral generator helpers', () => {
  it('wraps long Albanian headlines cleanly within maxLines and maxChars', () => {
    const lines = wrapStoryText(
      'Ndriçimi publik në rrugën kryesore të lagjes Dardania mungon prej dy javësh dhe rrezikon këmbësorët',
      26,
      3,
    );
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines[0].length).toBeLessThanOrEqual(26);
    expect(lines[lines.length - 1].endsWith('…')).toBe(true);
  });

  it('builds authoritative Track ID, urgency color, and municipality badge', () => {
    const sample = {
      id: 'rep123456',
      trackingId: 'ZQ-20261231-PR99',
      title: 'Gropë e madhe në asfalt',
      description: 'Test',
      category: 'Rrugë dhe Infrastrukturë',
      urgency: 'Kritike',
      status: 'Approved',
      upvotes: 42,
      authorId: 'u1',
      authorName: 'Qytetar',
      createdAt: new Date().toISOString(),
      images: [],
      comments: [],
      location: { lat: 42.66, lng: 21.16, municipality: 'Prishtinë', address: 'Dardania' },
    } as unknown as Report;

    const meta = buildStoryCardMeta(sample);
    expect(meta.trackingCode).toBe('ZQ-20261231-PR99');
    expect(meta.municipalityLabel).toBe('Komuna e Prishtinë');
    expect(meta.urgencyColor).toBe('#e11d48');
    expect(meta.endorsementsText).toContain('42 qytetarë');
  });
});
