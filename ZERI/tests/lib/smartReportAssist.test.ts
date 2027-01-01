import { describe, expect, it } from 'vitest';
import {
  buildSmartReportAssist,
  inferUrgencyFromText,
  resolveCanonicalSector,
} from '../../src/lib/smartReportAssist';
import { sectorByName } from '../../src/lib/sectorCatalog';

describe('smartReportAssist', () => {
  it('maps legacy short Gemini category names to exact canonical SECTOR_CATALOG entries and topicId', () => {
    const res = resolveCanonicalSector({
      suggestedCategory: 'Komuna - Drejtoria e Infrastrukturës',
      municipality: 'Pejë',
    });
    expect(res.entry).toBeDefined();
    expect(sectorByName(res.entry!.name)).toBeDefined();
    expect(res.topicId).toBe('rruge');
  });

  it('infers canonical directorate and topic from Albanian citizen text when Gemini is degraded', () => {
    const assist = buildSmartReportAssist({
      geminiResult: { degraded: true },
      title: 'Mbeturina dhe deponi ilegale mbrapa shkollës',
      description: 'Ka dy javë që nuk pastrohen kontejnerët e mbeturinave.',
      category: '',
      topicCategory: '',
      municipality: '',
      address: 'Rr. Agim Ramadani',
      coordinates: [42.6629, 21.1655],
    });
    expect(assist.source).toBe('smart_local');
    expect(assist.municipality).toBe('Prishtinë');
    expect(assist.topicId).toBe('mbeturina');
    expect(sectorByName(assist.category)).toBeDefined();
    expect(assist.title).toContain('Mbeturina');
  });

  it('uses live Gemini suggestions and normalizes the returned category cleanly', () => {
    const assist = buildSmartReportAssist({
      geminiResult: {
        degraded: false,
        suggestedTitle: 'Gropë e thellë në rrugën kryesore',
        suggestedDescription: 'Asfalti është dëmtuar rëndë dhe rrezikon veturat.',
        suggestedCategory: 'Komuna - Drejtoria e Infrastrukturës',
        suggestedUrgency: 'E lartë',
        reasonSq: 'Foto autentike nga terreni.',
      },
      title: '',
      description: '',
      category: '',
      topicCategory: '',
      municipality: 'Gjilan',
      address: '',
    });
    expect(assist.source).toBe('gemini');
    expect(assist.title).toBe('Gropë e thellë në rrugën kryesore');
    expect(assist.urgency).toBe('E lartë');
    expect(assist.topicId).toBe('rruge');
    expect(sectorByName(assist.category)).toBeDefined();
  });

  it('detects critical and high urgency keywords accurately', () => {
    expect(inferUrgencyFromText('Kabllo elektrike e zhveshur dhe rrezik jete')).toBe('Kritike');
    expect(inferUrgencyFromText('Gropë e madhe para shkollës fillore')).toBe('E lartë');
    expect(inferUrgencyFromText('Nevojitet lyerje e ulëseve në park')).toBe('E ulët');
    expect(inferUrgencyFromText('Raportim i zakonshëm pa fjalë kyçe')).toBe('Mesatare');
  });

  it('resolves exact catalog name, valid topicId-only, office match, and blank fallback paths', () => {
    const firstValid = resolveCanonicalSector({ suggestedTopicId: 'rruge', municipality: 'Prizren' });
    expect(firstValid.topicId).toBe('rruge');
    expect(firstValid.entry).toBeDefined();

    const exact = resolveCanonicalSector({
      suggestedCategory: firstValid.entry!.name,
      suggestedTopicId: 'rruge',
    });
    expect(exact.entry?.name).toBe(firstValid.entry!.name);
    expect(exact.topicId).toBe('rruge');

    const exactDefaultTopic = resolveCanonicalSector({
      suggestedCategory: firstValid.entry!.name,
      suggestedTopicId: 'invalid_topic',
    });
    expect(exactDefaultTopic.topicId).toBe(firstValid.entry!.topics[0]);

    const empty = resolveCanonicalSector({ text: 'ab' });
    expect(empty.entry).toBeUndefined();

    // Photo-only report with no text, no municipality, and out-of-range coordinates
    const photoOnly = buildSmartReportAssist({
      geminiResult: null,
      title: '',
      description: '',
      category: '',
      topicCategory: '',
      municipality: '',
      address: '',
      coordinates: [0, 0],
      fileName: 'IMG_001.jpg',
    });
    expect(photoOnly.source).toBe('smart_local');
    expect(photoOnly.municipality).toBeUndefined();
    expect(photoOnly.description).toContain('në këtë lokacion');

    // Municipality without street address
    const muniOnly = buildSmartReportAssist({
      geminiResult: null,
      title: '',
      description: '',
      category: '',
      topicCategory: 'mbeturina',
      municipality: 'Pejë',
      address: '',
    });
    expect(muniOnly.description).toContain('Komunën e Pejë');
  });
});
