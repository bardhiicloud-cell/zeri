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
  });
});
