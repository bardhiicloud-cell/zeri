import { isLocalePrefix } from './knownRoutes';

export interface AdSectionOption {
  readonly value: string;
  readonly label: string;
}

/**
 * Single source of truth for monetizable ad sections across the ZERI platform.
 * Shared by AdBanner, AdminAds, and AdSettingsTab so routing, campaign creation,
 * editing, and filtering always agree on section identifiers.
 */
export const AD_SECTIONS: readonly AdSectionOption[] = [
  { value: 'all', label: 'Të gjitha faqet (Globale)' },
  { value: 'ballina', label: 'Ballina' },
  { value: 'pulsi', label: 'Pulsi Qytetar Live' },
  { value: 'lajme', label: 'Lajme' },
  { value: 'lajmero', label: 'Lajmëro (Raportimi i Lajmit)' },
  { value: 'raportimet', label: 'Regjistri i Raporteve' },
  { value: 'harta', label: 'Harta' },
  { value: 'komunat', label: 'Komunat' },
  { value: 'statistikat', label: 'Statistikat' },
  { value: 'shendetesia', label: 'Regjistri Shëndetësor' },
  { value: 'sondazhet', label: 'Sondazhet Publike' },
  { value: 'donacione', label: 'Ndihma & Donacione' },
  { value: 'sherbimet', label: 'Shërbimet' },
  { value: 'projektet', label: 'Projektet Qytetare' },
  { value: 'idea', label: 'Idetë Qytetare' },
  { value: 'numrat', label: 'Numrat & Institucionet' },
  { value: 'trackid', label: 'Gjej me Track ID / Raportet e mia' },
  { value: 'kosova', label: 'Kosova — Turizmi & Trashëgimia' },
  { value: 'transparenca', label: 'Qendra e Transparencës' },
] as const;

/**
 * Memorial and legal pages that are explicitly ad-free.
 * AdBanner unconditionally returns null on these sections.
 */
export const AD_FREE_SECTIONS: ReadonlySet<string> = new Set([
  'historia-e-uck',
  'kushtet',
  'privatesia',
]);

/**
 * Strips a leading supported locale prefix (e.g. `/en/lajme` -> `/lajme`, `/de` -> `/`).
 * Unprefixed Albanian paths are returned normalized without trailing slashes.
 */
export function stripLocalePrefix(pathname: string): string {
  if (!pathname) return '/';
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const match = /^\/([a-z]{2,3})(?=\/|$)/i.exec(normalized);
  let result = normalized;
  if (match && isLocalePrefix(match[1].toLowerCase())) {
    result = normalized.slice(match[0].length) || '/';
  }
  if (result.length > 1 && result.endsWith('/')) {
    result = result.replace(/\/+$/, '') || '/';
  }
  return result;
}

/**
 * Resolves any public route (with or without a locale prefix) to its canonical ad section key.
 */
export function getAdSectionFromPath(path: string): string {
  const clean = stripLocalePrefix(path);
  const firstSegment = clean.split('/').filter(Boolean)[0]?.toLowerCase() ?? '';

  if (firstSegment === '' || firstSegment === 'ballina') return 'ballina';
  if (firstSegment === 'pulsi') return 'pulsi';
  if (firstSegment === 'historia-e-uck') return 'historia-e-uck';
  if (firstSegment === 'kontakt-numrat') return 'numrat';
  if (firstSegment === 'kontakt' || firstSegment === 'kontakte') return 'kontakt';
  if (firstSegment === 'lajmero') return 'lajmero';
  if (firstSegment === 'lajme' || firstSegment === 'lajmet') return 'lajme';
  if (firstSegment === 'raportet-e-mia' || firstSegment === 'trackid') return 'trackid';
  if (firstSegment === 'raporto') return 'raporto';
  if (firstSegment === 'detailed-registry' || firstSegment === 'regjistri' || firstSegment === 'registry') return 'raportimet';
  if (firstSegment === 'harta') return 'harta';
  if (firstSegment === 'komunat') return 'komunat';
  if (firstSegment === 'statistikat') return 'statistikat';
  if (firstSegment === 'transparenca') return 'transparenca';
  if (firstSegment === 'shendetesia' || firstSegment === 'semundjet') return 'shendetesia';
  if (firstSegment === 'sondazhe' || firstSegment === 'sondazhet') return 'sondazhet';
  if (firstSegment === 'donacion' || firstSegment === 'donacione') return 'donacione';
  if (firstSegment === 'sherbimet') return 'sherbimet';
  if (firstSegment === 'projektet') return 'projektet';
  if (firstSegment === 'idea') return 'idea';
  if (firstSegment === 'kosova') return 'kosova';
  if (firstSegment === 'partneret') return 'partneret';
  if (firstSegment === 'zeri-qytetar') return 'zeri-qytetar';
  if (firstSegment === 'asistenti-ai') return 'asistenti-ai';
  if (firstSegment === 'chat') return 'bisedo';
  if (firstSegment === 'forum') return 'forum';
  if (firstSegment === 'ndihma') return 'ndihma';
  if (firstSegment === 'rreth-projektit' || firstSegment === 'rreth-nesh') return 'rreth-projektit';
  if (firstSegment === 'kushtet-e-perdorimit' || firstSegment === 'terms') return 'kushtet';
  if (firstSegment === 'privatesia' || firstSegment.startsWith('politika')) return 'privatesia';

  return 'ballina';
}

/** Returns the human-readable Albanian label for a stored ad section key. */
export function getAdSectionLabel(section?: string): string {
  if (!section || section === 'all' || section === 'global') {
    return AD_SECTIONS[0].label;
  }
  const normalized = section.toLowerCase() === 'news' ? 'lajme' : section;
  const found = AD_SECTIONS.find((option) => option.value === normalized);
  return found ? found.label : section;
}
