import { describe, expect, it } from 'vitest';
import {
  KOSOVA_SECTION_PHOTOS,
  UCK_SECTION_PHOTOS,
  entryPhotoFor,
  sectionPhotoFor,
} from '../../src/lib/heritage/sectionPhotos';
import { PHOTO_CREDITS } from '../../src/lib/heritage/photoCredits';
import { MARTYR_PROFILES } from '../../src/lib/heritage/martyrProfiles';
import { MARTYRS } from '../../src/lib/heritage/memorial';
import { SEED_ENTRIES } from '../../src/lib/heritage/seed';
import { ENTRY_PHOTOS } from '../../src/lib/heritage/sectionPhotos';

describe('src/lib/heritage/sectionPhotos & credits integrity', () => {
  it('maps curated photos for all 10 Kosova chapters and keeps sensitive UÇK chapters image-free', () => {
    expect(Object.keys(KOSOVA_SECTION_PHOTOS)).toHaveLength(10);
    expect(sectionPhotoFor('kosova', 'vizitore')?.photo).toBe('rugova');
    expect(sectionPhotoFor('uck', 'emergence')?.photo).toBe('prekaz');
    expect(sectionPhotoFor('uck', 'sexual-violence')).toBeUndefined();
    expect(sectionPhotoFor('uck', 'civilians')).toBeUndefined();
    expect(sectionPhotoFor('uck', 'missing')).toBeUndefined();

    for (const item of [...Object.values(KOSOVA_SECTION_PHOTOS), ...Object.values(UCK_SECTION_PHOTOS), ...Object.values(ENTRY_PHOTOS)]) {
      expect(PHOTO_CREDITS[item.photo]).toBeDefined();
    }

    const kosovaEntries = SEED_ENTRIES.filter((e) => e.area === 'kosova');
    for (const entry of kosovaEntries) {
      expect(entryPhotoFor(entry), `Missing photo for /kosova entry: ${entry.id}`).toBeDefined();
    }
  });

  it('never attaches photography to sensitive heritage entries', () => {
    expect(entryPhotoFor({ id: 'prishtina', section: 'vizitore', sensitive: undefined })?.photo).toBe('qyteti-prishtina');
    expect(entryPhotoFor({ id: 't-1998-03-prekaz', section: 'timeline', sensitive: undefined })?.photo).toBe('prekaz');
    expect(entryPhotoFor({ id: 'prishtina', section: 'sexual-violence', sensitive: undefined })).toBeUndefined();
    expect(entryPhotoFor({ id: 'prishtina', section: 'civilians', sensitive: undefined })).toBeUndefined();
    expect(entryPhotoFor({ id: 'prishtina', section: 'missing', sensitive: undefined })).toBeUndefined();
    expect(entryPhotoFor({ id: 'prishtina', section: 'vizitore', sensitive: 'sexual-violence' })).toBeUndefined();
  });

  it('has complete bilingual profiles for all 34 martyrs', () => {
    for (const martyr of MARTYRS) {
      const profile = MARTYR_PROFILES[martyr.id];
      expect(profile).toBeDefined();
      expect(profile.bio.sq.length).toBeGreaterThan(20);
      expect(profile.bio.en.length).toBeGreaterThan(20);
    }
  });
});
