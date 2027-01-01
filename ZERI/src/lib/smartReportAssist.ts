import {
  MUNICIPAL_DIRECTORATES,
  SECTOR_CATALOG,
  nearestMunicipality,
  sectorByName,
  suggestSectors,
  type SectorEntry,
} from './sectorCatalog';
import { REPORT_TOPICS, type ReportTopicId } from './reportTopics';
import type { UrgentLevel } from '../types';

export interface SmartReportSuggestion {
  title?: string;
  description?: string;
  topicId?: ReportTopicId;
  category?: string;
  municipality?: string;
  urgency?: UrgentLevel;
  source: 'gemini' | 'smart_local';
  summarySq: string;
}

const fold = (value: string): string =>
  value
    .toLocaleLowerCase('sq-AL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ë/g, 'e')
    .replace(/ç/g, 'c');

const VALID_TOPIC_IDS = new Set<string>(REPORT_TOPICS.map((t) => t.id));

/**
 * Resolves a raw AI-suggested category or topic into an exact canonical `SECTOR_CATALOG` entry
 * and `ReportTopicId` so form state and validation never end up with mismatched legacy strings.
 */
export function resolveCanonicalSector(input: {
  suggestedCategory?: string;
  suggestedTopicId?: string;
  text?: string;
  municipality?: string;
}): { entry?: SectorEntry; topicId?: ReportTopicId } {
  // 1. Exact canonical catalog match
  const exact = sectorByName(input.suggestedCategory);
  if (exact) {
    const topicId =
      input.suggestedTopicId && VALID_TOPIC_IDS.has(input.suggestedTopicId)
        ? (input.suggestedTopicId as ReportTopicId)
        : exact.topics[0];
    return { entry: exact, topicId };
  }

  // 2. Fuzzy / prefix match against SECTOR_CATALOG (handles legacy short names returned by AI)
  if (input.suggestedCategory?.trim()) {
    const needle = fold(input.suggestedCategory);
    const matched = SECTOR_CATALOG.find((entry) => {
      const nameFold = fold(entry.name);
      const instFold = fold(entry.institution);
      const officeFold = fold(entry.office);
      return (
        nameFold.includes(needle) ||
        needle.includes(instFold) ||
        (officeFold.length >= 6 && needle.includes(officeFold))
      );
    });
    if (matched) {
      const topicId =
        input.suggestedTopicId && VALID_TOPIC_IDS.has(input.suggestedTopicId)
          ? (input.suggestedTopicId as ReportTopicId)
          : matched.topics[0];
      return { entry: matched, topicId };
    }
  }

  // 3. Valid topicId match
  if (input.suggestedTopicId && VALID_TOPIC_IDS.has(input.suggestedTopicId)) {
    const tid = input.suggestedTopicId as ReportTopicId;
    const best = suggestSectors({
      topicId: tid,
      municipality: input.municipality,
      text: input.text,
    })[0];
    return { entry: best?.entry, topicId: tid };
  }

  // 4. Keyword match from combined text (title, description, filename)
  const text = (input.text ?? '').trim();
  if (text.length >= 3) {
    const foldedText = fold(text);
    const matchedTopic = REPORT_TOPICS.find((topic) =>
      topic.keywords.some((kw) => foldedText.includes(fold(kw))),
    );
    const best = suggestSectors({
      topicId: matchedTopic?.id,
      municipality: input.municipality,
      text,
    })[0];
    if (best) {
      return {
        entry: best.entry,
        topicId: matchedTopic?.id ?? best.entry.topics[0],
      };
    }
  }

  return {};
}

/**
 * Infers a civic urgency level from Albanian/English keywords when AI did not provide one.
 */
export function inferUrgencyFromText(text: string): UrgentLevel {
  const f = fold(text);
  if (
    /\b(zjarr|shembje|kabllo|rryme e zhveshur|aksident|helmi|gaz|rrezik jete|vdekje|dhune|arm[eë]|vershim|permbytje|pusete e hapur)\b/.test(
      f,
    )
  ) {
    return 'Kritike';
  }
  if (
    /\b(rrezik|grop[eë] e madhe|bllokim|kanalizim|rrjedhje|pa uje|pa rryme|qen endacak|sulm|shkolle|cerdhe|spital|qkmf)\b/.test(
      f,
    )
  ) {
    return 'E lartë';
  }
  if (/\b(sugjerim|estetik|lyerje|ul[eë]se|bank[eë]|gjelberim)\b/.test(f)) {
    return 'E ulët';
  }
  return 'Mesatare';
}

/**
 * Combines live Gemini Vision output (when available) with deterministic local civic intelligence
 * so the citizen ALWAYS receives accurate canonical routing, municipality detection, urgency,
 * and clean Albanian title/description assistance — even when offline or without an API key.
 */
export function buildSmartReportAssist(input: {
  geminiResult?: {
    degraded?: boolean;
    suggestedTitle?: string;
    suggestedDescription?: string;
    suggestedCategory?: string;
    suggestedTopicId?: string;
    suggestedUrgency?: UrgentLevel;
    reasonSq?: string;
  } | null;
  title: string;
  description: string;
  category: string;
  topicCategory: string;
  municipality: string;
  address: string;
  coordinates?: [number, number];
  fileName?: string;
}): SmartReportSuggestion {
  const g = input.geminiResult;
  const isLiveGemini = Boolean(
    g &&
      !g.degraded &&
      (g.suggestedTitle || g.suggestedDescription || g.suggestedCategory || g.suggestedTopicId),
  );

  let detectedMunicipality = input.municipality;
  if (!detectedMunicipality && input.coordinates) {
    const near = nearestMunicipality(input.coordinates[0], input.coordinates[1]);
    if (near && near.km <= 30) {
      detectedMunicipality = near.name;
    }
  }

  const combinedText = [
    input.title,
    input.description,
    g?.suggestedTitle,
    g?.suggestedDescription,
    input.address,
    input.fileName?.replace(/[_-]+/g, ' '),
  ]
    .filter(Boolean)
    .join(' ');

  const resolved = resolveCanonicalSector({
    suggestedCategory: g?.suggestedCategory || input.category,
    suggestedTopicId: g?.suggestedTopicId || input.topicCategory,
    text: combinedText,
    municipality: detectedMunicipality,
  });

  // Fallback to default Infrastructure directorate if user uploaded a photo with zero text yet
  const fallbackPreset = MUNICIPAL_DIRECTORATES[0];
  const finalEntry = resolved.entry ?? sectorByName(fallbackPreset.sectorName);
  const finalTopicId: ReportTopicId =
    resolved.topicId ?? finalEntry?.topics[0] ?? fallbackPreset.topicId;

  const presetForEntry = MUNICIPAL_DIRECTORATES.find(
    (d) => d.sectorName === finalEntry?.name || d.topicId === finalTopicId,
  );

  const suggestedTitle =
    (isLiveGemini && g?.suggestedTitle) ||
    input.title.trim() ||
    (presetForEntry
      ? detectedMunicipality
        ? `${presetForEntry.sampleTitle} (${detectedMunicipality})`
        : presetForEntry.sampleTitle
      : 'Problem publik që kërkon ndërhyrje komunale');

  const placePhrase = input.address.trim()
    ? `në lokacionin ${input.address.trim()}`
    : detectedMunicipality
      ? `në Komunën e ${detectedMunicipality}`
      : 'në këtë lokacion';

  const suggestedDescription =
    (isLiveGemini && g?.suggestedDescription) ||
    input.description.trim() ||
    `Është evidentuar një problem i fushës "${finalEntry?.office ?? 'Shërbime Publike'}" ${placePhrase}, i dokumentuar me dëshmi vizuale. Kërkohet verifikim në terren dhe ndërhyrje brenda afatit ligjor (${finalEntry?.responseHours ?? 72} orë).`;

  const suggestedUrgency: UrgentLevel =
    (isLiveGemini && g?.suggestedUrgency) || inferUrgencyFromText(combinedText);

  return {
    title: suggestedTitle,
    description: suggestedDescription,
    topicId: finalTopicId,
    category: finalEntry?.name,
    municipality: detectedMunicipality || undefined,
    urgency: suggestedUrgency,
    source: isLiveGemini ? 'gemini' : 'smart_local',
    summarySq: isLiveGemini
      ? g?.reasonSq || 'Dëshmia u analizua dhe fushat u plotësuan me Gemini AI.'
      : `U identifikua drejtoria përgjegjëse (${finalEntry?.office ?? 'Komuna'}) dhe u përgatit drafti i raportimit.`,
  };
}
