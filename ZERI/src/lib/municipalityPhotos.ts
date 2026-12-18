const photoUrls = import.meta.glob('../assets/municipalities/*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

const SLUGS: Record<string, string> = {
  'Deçan': 'decan', 'Dragash': 'dragash', 'Drenas': 'drenas', 'Ferizaj': 'ferizaj',
  'Fushë Kosovë': 'fushe-kosove', 'Gjakovë': 'gjakove', 'Gjilan': 'gjilan', 'Graçanicë': 'gracanice',
  'Hani i Elezit': 'hani-i-elezit', 'Istog': 'istog', 'Junik': 'junik', 'Kaçanik': 'kacanik',
  'Kamenicë': 'kamenice', 'Klinë': 'kline', 'Kllokot': 'kllokot', 'Leposaviq': 'leposaviq',
  'Lipjan': 'lipjan', 'Malishevë': 'malisheve', 'Mamushë': 'mamushe', 'Mitrovicë': 'mitrovice',
  'Mitrovica e Veriut': 'mitrovica-veriut', 'Novobërdë': 'novoberde', 'Obiliq': 'obiliq',
  'Partesh': 'partesh', 'Pejë': 'peje', 'Podujevë': 'podujeve', 'Prishtinë': 'prishtine',
  'Prizren': 'prizren', 'Rahovec': 'rahovec', 'Ranillug': 'ranillug', 'Shtërpcë': 'shterpce',
  'Shtime': 'shtime', 'Skenderaj': 'skenderaj', 'Suharekë': 'suhareke', 'Viti': 'viti',
  'Vushtrri': 'vushtrri', 'Zubin Potok': 'zubin-potok', 'Zveçan': 'zvecan',
};

export type MunicipalityPhotoMode = 'day' | 'night';

const NORMALIZED_SLUGS: Record<string, string> = Object.fromEntries(
  Object.entries(SLUGS).map(([key, slug]) => [
    key
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim(),
    slug,
  ]),
);

/**
 * Smart focal points so city skylines, bridges, and urban centres stay framed
 * cleanly in wide hero banners and 16:10 municipality cards (never cropping out
 * the buildings in favour of empty sky).
 */
const NIGHT_SKYLINE_FOCUS: Record<string, string> = {
  prishtine: 'object-[50%_72%]',
  peje: 'object-[50%_58%]',
  prizren: 'object-[50%_60%]',
  gjakove: 'object-[50%_62%]',
  mitrovice: 'object-[50%_62%]',
  'mitrovica-veriut': 'object-[50%_60%]',
  ferizaj: 'object-[50%_64%]',
  gjilan: 'object-[50%_62%]',
  decan: 'object-[50%_58%]',
};

export function getMunicipalitySlug(name: string): string | undefined {
  if (!name) return undefined;
  if (SLUGS[name]) return SLUGS[name];
  const normalized = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return NORMALIZED_SLUGS[normalized];
}

export function getMunicipalityPhoto(name: string, mode: MunicipalityPhotoMode): string | undefined {
  const slug = getMunicipalitySlug(name);
  return slug ? photoUrls[`../assets/municipalities/${slug}-${mode}.webp`] : undefined;
}

export function getMunicipalityPhotoPosition(name: string, mode: MunicipalityPhotoMode): string {
  const slug = getMunicipalitySlug(name);
  if (mode === 'night' && slug && NIGHT_SKYLINE_FOCUS[slug]) {
    return NIGHT_SKYLINE_FOCUS[slug];
  }
  return mode === 'night' ? 'object-[50%_60%]' : 'object-[50%_54%]';
}

export function getMunicipalityPhotoGrade(mode: MunicipalityPhotoMode): string {
  return mode === 'night'
    ? 'brightness-[1.06] contrast-[1.06] saturate-[1.12]'
    : 'contrast-[1.04] saturate-[1.08]';
}
