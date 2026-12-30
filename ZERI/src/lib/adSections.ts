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

/**
 * Exact live ad positions available on each monetizable page/section.
 * Every position listed here corresponds to a real <AdBanner /> or CornerSponsorWidget
 * rendered on that page so admins only choose positions that actually appear live.
 */
export const SECTION_AD_POSITIONS: Record<string, readonly string[]> = {
  all: ['top', 'inline', 'feed', 'sidebar', 'vertical', 'article', 'banner', 'corner'],
  ballina: ['top', 'inline', 'banner', 'corner'],
  pulsi: ['banner', 'corner'],
  lajme: ['top', 'sidebar', 'feed', 'article', 'banner', 'corner'],
  lajmero: ['top', 'banner', 'corner'],
  raportimet: ['feed', 'sidebar', 'vertical', 'banner', 'corner'],
  harta: ['top', 'banner', 'corner'],
  komunat: ['top', 'inline', 'banner', 'corner'],
  statistikat: ['top', 'inline', 'banner', 'corner'],
  shendetesia: ['top', 'inline', 'banner', 'corner'],
  sondazhet: ['top', 'inline', 'banner', 'corner'],
  donacione: ['top', 'inline', 'banner', 'corner'],
  sherbimet: ['top', 'inline', 'banner', 'corner'],
  projektet: ['banner', 'corner'],
  idea: ['banner', 'corner'],
  numrat: ['top', 'inline', 'banner', 'corner'],
  trackid: ['banner', 'corner'],
  kosova: ['banner', 'corner'],
  transparenca: ['top', 'banner', 'corner'],
};

export interface AdSectionPreviewMeta {
  path: string;
  pageTitle: string;
  pageSubtitle: string;
  layout: 'standard' | 'registry' | 'news' | 'map' | 'health';
}

export const AD_SECTION_PREVIEW_META: Record<string, AdSectionPreviewMeta> = {
  all: { path: '/', pageTitle: 'Gjithë Platforma (Global)', pageSubtitle: 'Shfaqet në çdo faqe që ka këtë hapësirë', layout: 'standard' },
  ballina: { path: '/', pageTitle: 'Ballina · Zëri i Qytetarëve', pageSubtitle: 'Pulsi ditor, 38 komunat dhe raportimet kryesore', layout: 'standard' },
  pulsi: { path: '/pulsi', pageTitle: 'Pulsi Qytetar Live', pageSubtitle: 'Rrjedha e drejtpërdrejtë e aktiviteteve qytetare', layout: 'standard' },
  lajme: { path: '/lajme', pageTitle: 'Lajme & Redaksia', pageSubtitle: 'Artikujt e verifikuar dhe raportimet nga terreni', layout: 'news' },
  lajmero: { path: '/lajmero', pageTitle: 'Lajmëro Një Lajm', pageSubtitle: 'Dërgo lajm ose njoftim nga lagjja jote', layout: 'standard' },
  raportimet: { path: '/regjistri', pageTitle: 'Regjistri i Raporteve', pageSubtitle: 'Të gjitha raportimet publike me filtra komunalë', layout: 'registry' },
  harta: { path: '/harta', pageTitle: 'Harta Interaktive e Kosovës', pageSubtitle: 'Pikat e problemeve në kohë reale në 38 komuna', layout: 'map' },
  komunat: { path: '/komunat', pageTitle: '38 Komunat e Kosovës', pageSubtitle: 'Pasqyra e komunave dhe performanca lokale', layout: 'standard' },
  statistikat: { path: '/statistikat', pageTitle: 'Statistikat & Analiza', pageSubtitle: 'Të dhëna transparente dhe krahasime komunale', layout: 'standard' },
  shendetesia: { path: '/shendetesia', pageTitle: 'Regjistri Shëndetësor', pageSubtitle: 'Rastet mjekësore, spitalet dhe ndihma shëndetësore', layout: 'health' },
  sondazhet: { path: '/sondazhet', pageTitle: 'Sondazhet Publike', pageSubtitle: 'Votimi qytetar për çështjet kryesore lokale', layout: 'standard' },
  donacione: { path: '/donacion', pageTitle: 'Ndihma & Donacione', pageSubtitle: 'Fushata humanitare të verifikuara · 0% komision', layout: 'standard' },
  sherbimet: { path: '/sherbimet', pageTitle: 'Shërbimet Qytetare', pageSubtitle: 'Udhëzues dhe shërbime publike për qytetarët', layout: 'standard' },
  projektet: { path: '/projektet', pageTitle: 'Projektet Qytetare', pageSubtitle: 'Iniciativa të përbashkëta për përmirësimin e qytetit', layout: 'standard' },
  idea: { path: '/idea', pageTitle: 'Banka e Ideve', pageSubtitle: 'Propozime dhe ide të qytetarëve për komunitetin', layout: 'standard' },
  numrat: { path: '/kontakt-numrat', pageTitle: 'Numrat & Institucionet', pageSubtitle: 'Kontaktet emergjente dhe institucionet publike', layout: 'standard' },
  trackid: { path: '/raportet-e-mia', pageTitle: 'Raportet e Mia & Track ID', pageSubtitle: 'Gjurmimi i drejtpërdrejtë i statusit të raportimit', layout: 'standard' },
  kosova: { path: '/kosova', pageTitle: 'Kosova — Turizmi & Trashëgimia', pageSubtitle: 'Historia, monumentet dhe guidat kulturore', layout: 'standard' },
  transparenca: { path: '/transparenca', pageTitle: 'Qendra e Transparencës', pageSubtitle: 'Raporte mujore dhe auditim publik i platformës', layout: 'standard' },
};

/** Returns the exact list of ad positions supported on a given section/page. */
export function getAllowedPositionsForSection(section?: string): string[] {
  const normalized = !section || section === 'global' ? 'all' : section.toLowerCase() === 'news' ? 'lajme' : section;
  return [...(SECTION_AD_POSITIONS[normalized] ?? SECTION_AD_POSITIONS.all)];
}

/** Returns preview metadata for a section/page. */
export function getAdSectionPreviewMeta(section?: string): AdSectionPreviewMeta {
  const normalized = !section || section === 'global' ? 'all' : section.toLowerCase() === 'news' ? 'lajme' : section;
  return AD_SECTION_PREVIEW_META[normalized] ?? AD_SECTION_PREVIEW_META.ballina;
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
