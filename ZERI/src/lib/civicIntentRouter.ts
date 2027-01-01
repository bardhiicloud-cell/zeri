import { KOSOVO_MUNICIPALITIES } from './constants';
import { normalizeSearch } from './adminNav';
import { inferUrgencyFromText, resolveCanonicalSector } from './smartReportAssist';

export type CivicIntentKind =
  | 'track'
  | 'emergency'
  | 'health'
  | 'donation'
  | 'report'
  | 'municipality'
  | 'destination'
  | 'search';

export interface CivicIntentAction {
  kind: CivicIntentKind;
  badge: string;
  title: string;
  subtitle: string;
  to: string;
  municipality?: string;
  secondary?: {
    label: string;
    to: string;
  };
}

const TRACK_ID_PATTERN = /\b((?:ZQ|LJ|DN|HC|RK)-[A-Z0-9-]{4,})\b/i;

const EMERGENCY_TERMS = ['112', '192', '193', '194', 'polici', 'zjarr', 'ambulanc', 'emergjenc', 'keds', 'rrym', 'kru', 'ujesjelles'];
const HEALTH_TERMS = ['insulin', 'barna', 'ilaq', 'qkmf', 'spital', 'mjek', 'shendet', 'operim', 'terapi', 'klinik', 'barnator'];
const DONATION_TERMS = ['donacion', 'humanitar', 'ndihm per familj', 'ndihme familj', 'ushqim per familj', 'bamiresi'];
const REPORT_TERMS = [
  'grop', 'rrug', 'asfalt', 'trotuar', 'ndricim', 'llamb', 'shtyll', 'mbeturin', 'berllog', 'kontejner',
  'kanalizim', 'puse', 'semafor', 'parkim', 'qen endacak', 'zhurm', 'ndertim pa leje', 'uj', 'raporto',
  'problem', 'prishur', 'demtuar', 'bllokuar', 'ndotur',
];

function detectMunicipalityInText(normalized: string): string | undefined {
  if (!normalized) return undefined;
  let best: { name: string; len: number } | undefined;
  for (const muni of KOSOVO_MUNICIPALITIES) {
    const key = normalizeSearch(muni);
    if (!key) continue;
    // Match canonical ("prishtine") or definite Albanian stem ("prishtina", "peja", "gjakova")
    const stem = key.endsWith('e') && key.length >= 4 ? key.slice(0, -1) : key;
    if (normalized.includes(key) || (stem.length >= 3 && normalized.includes(stem))) {
      if (!best || key.length > best.len) {
        best = { name: muni, len: key.length };
      }
    }
  }
  return best?.name;
}

function buildReportUrl(params: {
  municipality?: string;
  category?: string;
  urgency?: string;
  title?: string;
}): string {
  const qs = new URLSearchParams();
  if (params.municipality) qs.set('municipality', params.municipality);
  if (params.category) qs.set('category', params.category);
  if (params.urgency) qs.set('urgency', params.urgency);
  if (params.title) qs.set('title', params.title.slice(0, 120));
  const query = qs.toString();
  return query ? `/raporto?${query}` : '/raporto';
}

/**
 * Zëri 1-Klik Intent Router:
 * Turns natural Albanian/English citizen input into a direct 1-click action
 * (Track ID lookup, pre-filled /raporto, Health Registry, Emergency Contacts,
 * Donations, Municipality Registry, or platform modules) with zero API latency.
 */
export function resolveCivicIntent(rawInput: string): CivicIntentAction | null {
  const trimmed = rawInput.trim();
  if (trimmed.length < 2) return null;

  // 1. Track ID (ZQ-..., LJ-..., DN-..., HC-..., RK-...)
  const trackMatch = trimmed.match(TRACK_ID_PATTERN);
  if (trackMatch) {
    const code = trackMatch[1].toUpperCase();
    return {
      kind: 'track',
      badge: 'Gjurmim 1-Klik',
      title: `Gjurmo kodin ${code}`,
      subtitle: 'Hap statusin zyrtar dhe hapat e trajtimit të këtij raportimi.',
      to: `/trackid?id=${encodeURIComponent(code)}`,
    };
  }

  const norm = normalizeSearch(trimmed);
  const municipality = detectMunicipalityInText(norm);

  // 2. Health / Medicine Shortage
  if (HEALTH_TERMS.some((term) => norm.includes(term))) {
    return {
      kind: 'health',
      badge: 'Shëndetësia',
      title: municipality
        ? `Regjistri Shëndetësor · ${municipality}`
        : 'Hap Regjistrin Shëndetësor & Barnat',
      subtitle: 'Raporto mungesë barnash ose kërko mbështetje mjekësore të verifikuar.',
      to: municipality ? `/shendetesia?municipality=${encodeURIComponent(municipality)}` : '/shendetesia',
      municipality,
      secondary: {
        label: 'Numrat e Emergjencës',
        to: municipality ? `/numrat-institucionet?komuna=${encodeURIComponent(municipality)}` : '/numrat-institucionet',
      },
    };
  }

  // 3. Emergency / Utilities
  if (EMERGENCY_TERMS.some((term) => norm.includes(term))) {
    const sector = resolveCanonicalSector({ text: trimmed, municipality });
    const categoryName = sector.entry?.name || 'Drejtoria e Shërbimeve Publike dhe Emergjencave';
    const urgency = inferUrgencyFromText(trimmed);
    return {
      kind: 'emergency',
      badge: 'Emergjencë & Shërbime',
      title: municipality
        ? `Numrat Zyrtarë & Emergjenca · ${municipality}`
        : 'Numrat e Emergjencës (112) & Institucionet',
      subtitle: 'Thirrje direkte ose raportim i menjëhershëm te institucioni përgjegjës.',
      to: municipality ? `/numrat-institucionet?komuna=${encodeURIComponent(municipality)}` : '/numrat-institucionet',
      municipality,
      secondary: {
        label: 'Raporto me 1 klik',
        to: buildReportUrl({ municipality, category: categoryName, urgency, title: trimmed }),
      },
    };
  }

  // 4. Donations & Humanitarian Aid
  if (DONATION_TERMS.some((term) => norm.includes(term))) {
    return {
      kind: 'donation',
      badge: 'Ndihmë & Donacione',
      title: 'Hap Rastet e Verifikuara të Donacioneve',
      subtitle: 'Mbështet familjet në nevojë ose paraqit një rast për verifikim.',
      to: '/donacione',
      municipality,
    };
  }

  // 5. Civic Problem Report (keywords or descriptive sentence with municipality)
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const hasReportKeyword = REPORT_TERMS.some((term) => norm.includes(term));
  if (hasReportKeyword || (municipality && wordCount >= 4)) {
    const sector = resolveCanonicalSector({ text: trimmed, municipality });
    const categoryName = sector.entry?.name || 'Drejtoria e Shërbimeve Publike dhe Emergjencave';
    const urgency = inferUrgencyFromText(trimmed);
    return {
      kind: 'report',
      badge: 'Raporto 1-Klik',
      title: municipality
        ? `Raporto në ${municipality} · ${categoryName}`
        : `Raporto problem · ${categoryName}`,
      subtitle: `Plotëson automatikisht komunën, sektorin dhe urgjencën (${urgency}).`,
      to: buildReportUrl({ municipality, category: categoryName, urgency, title: trimmed }),
      municipality,
      secondary: {
        label: 'Shiko raportet ekzistuese',
        to: `/detailed-registry?q=${encodeURIComponent(trimmed)}`,
      },
    };
  }

  // 6. Platform Destinations
  if (norm.includes('sondazh') || norm.includes('voto')) {
    return {
      kind: 'destination',
      badge: 'Pjesëmarrje',
      title: 'Hap Sondazhet & Votimet Qytetare',
      subtitle: 'Voto në çështjet aktive të komunës dhe të Kosovës.',
      to: '/sondazhet',
    };
  }
  if (norm.includes('ide') || norm.includes('propozo')) {
    return {
      kind: 'destination',
      badge: 'Banka e Ideve',
      title: 'Hap Bankën e Ideve Qytetare',
      subtitle: 'Propozo ose mbështet projekte për lagjen dhe qytetin tënd.',
      to: '/idea',
    };
  }
  if (norm.includes('hart') || norm.includes('map')) {
    return {
      kind: 'destination',
      badge: 'Harta Live',
      title: municipality ? `Hap Hartën Live · ${municipality}` : 'Hap Hartën Interaktive të Kosovës',
      subtitle: 'Shiko pikat e raportuara dhe zonat kritike në kohë reale.',
      to: municipality ? `/harta?municipality=${encodeURIComponent(municipality)}` : '/harta',
      municipality,
    };
  }
  if (norm.includes('lajm') || norm.includes('njoftim')) {
    return {
      kind: 'destination',
      badge: 'Lajme',
      title: 'Hap Lajmet & Njoftimet Zyrtare',
      subtitle: 'Lexo lajmet e verifikuara dhe njoftimet komunale.',
      to: '/lajme',
    };
  }
  if (norm.includes('debat')) {
    return {
      kind: 'destination',
      badge: 'Debati Qytetar',
      title: 'Hyr në Debatin Qytetar',
      subtitle: 'Diskutime, grupe komunale, Reels dhe argumente PRO/KUNDËR.',
      to: '/debati',
    };
  }

  // 7. Pure Municipality lookup (e.g. "Peje", "Prizren", "Gjakove")
  if (municipality && wordCount <= 3) {
    return {
      kind: 'municipality',
      badge: 'Komunë · 38',
      title: `Shiko raportimet në ${municipality}`,
      subtitle: 'Filtro regjistrin publik për këtë komunë ose hap raportim të ri.',
      to: `/detailed-registry?municipality=${encodeURIComponent(municipality)}`,
      municipality,
      secondary: {
        label: `Raporto në ${municipality}`,
        to: buildReportUrl({ municipality }),
      },
    };
  }

  // 8. General Registry Search fallback
  return {
    kind: 'search',
    badge: 'Kërkim',
    title: `Kërko “${trimmed}” në Regjistrin Publik`,
    subtitle: 'Shfaq të gjitha raportimet që përputhen me këtë fjalë kyçe.',
    to: `/detailed-registry?q=${encodeURIComponent(trimmed)}`,
    secondary: {
      label: 'Raporto si problem të ri',
      to: buildReportUrl({ title: trimmed }),
    },
  };
}
