import type { HeritageArea, HeritageEntry, L10n } from './types';

export interface CuratedPhoto {
  /** Filename key under /public/heritage/photos/<photo>.webp (and key in PHOTO_CREDITS). */
  photo: string;
  caption: L10n;
  position?: string;
}

const c = (photo: string, sq: string, en: string, position?: string): CuratedPhoto => ({
  photo,
  caption: { sq, en },
  ...(position ? { position } : {}),
});

/** Curated local Kosovo photographs for all 10 /kosova chapters. */
export const KOSOVA_SECTION_PHOTOS: Readonly<Record<string, CuratedPhoto>> = {
  bashkon: c('gjakova', 'Çarshia e Madhe, Gjakovë', 'The Great Bazaar, Gjakova'),
  historia: c('ulpiana', 'Parku Arkeologjik Ulpiana', 'Ulpiana Archaeological Park'),
  lufta: c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  pavaresia: c('prishtina', 'Monumenti NEWBORN, Prishtinë', 'NEWBORN Monument, Pristina'),
  siguria: c('sharri', 'Malet e Sharrit, Kosovë', 'The Sharr Mountains, Kosovo'),
  kultura: c('biblioteka', 'Biblioteka Kombëtare e Kosovës, Prishtinë', 'National Library of Kosovo, Pristina'),
  sot: c('qyteti-prishtina', 'Prishtina në mbrëmje', 'Pristina at night'),
  diaspora: c('qyteti-prizren', 'Prizreni historik dhe Xhamia e Sinan Pashës', 'Historic Prizren and Sinan Pasha Mosque'),
  vizitore: c('rugova', 'Gryka e Rugovës, Pejë', 'Rugova Gorge, Peja'),
  bota: c('unesco', 'Manastiri i Deçanit — trashëgimi botërore UNESCO', 'Dečani Monastery — UNESCO World Heritage'),
};

/**
 * Curated local photographs for non-sensitive chapters of /historia-e-uck.
 * Sensitive chapters (`sexual-violence`, `civilians`, `missing`) are deliberately left image-free.
 */
export const UCK_SECTION_PHOTOS: Readonly<Record<string, CuratedPhoto>> = {
  emergence: c('prekaz', 'Kompleksi Memorial në Prekaz', 'Memorial Complex in Prekaz'),
  timeline: c('koshare', 'Vendi i Betejës së Kosharës', 'The Košare Battlefield'),
  events: c('prekaz', 'Kompleksi Memorial në Prekaz', 'Memorial Complex in Prekaz'),
  intervention: c('prishtina', 'Monumenti NEWBORN, Prishtinë', 'NEWBORN Monument, Pristina'),
};

/** Curated local photographs matched to individual heritage entries by slug. */
export const ENTRY_PHOTOS: Readonly<Record<string, CuratedPhoto>> = {
  // IX. Kosova për vizitorët (10 sites)
  prishtina: c('qyteti-prishtina', 'Prishtina — kryeqyteti i Kosovës', 'Pristina — the capital of Kosovo'),
  prizreni: c('qyteti-prizren', 'Prizreni historik dhe Shadërvani', 'Historic Prizren and Shadërvan'),
  peja: c('qyteti-peja', 'Qendra e Pejës në rrëzë të Bjeshkëve', 'Central Peja at the foot of the mountains'),
  gjakova: c('qyteti-gjakova', 'Gjakova dhe Çarshia e Madhe', 'Gjakova and the Great Bazaar'),
  mitrovica: c('qyteti-mitrovica', 'Ura mbi lumin Ibër, Mitrovicë', 'Bridge over the Ibar river, Mitrovica'),
  gjilani: c('qyteti-gjilani', 'Qyteti i Gjilanit, Anamoravë', 'The city of Gjilan, Anamorava'),
  ferizaji: c('qyteti-ferizaj', 'Qendra e Ferizajt', 'Central Ferizaj'),
  rugova: c('rugova', 'Gryka e Rugovës dhe Bjeshkët e Nemuna', 'Rugova Gorge and the Accursed Mountains'),
  'sharri-brezovica': c('sharri', 'Malet e Sharrit dhe Brezovica', 'The Sharr Mountains and Brezovica'),
  natyra: c('mirusha', 'Ujëvarat e Mirushës', 'Mirusha Waterfalls'),

  // Other /kosova entries with directly matching verified photography
  mikpritja: c('kullat', 'Kulla tradicionale e Dukagjinit', 'Traditional stone Kulla of Dukagjin'),
  ulpiana: c('ulpiana', 'Parku Arkeologjik Ulpiana (Justiniana Secunda)', 'Ulpiana Archaeological Park (Justiniana Secunda)'),
  'mesjeta-manastiret': c('unesco', 'Manastiri i Deçanit — Monumentet Mesjetare në Kosovë (UNESCO)', 'Dečani Monastery — Medieval Monuments in Kosovo (UNESCO)'),
  osmanet: c('xhamia-hadumit', 'Xhamia e Hadumit, Gjakovë (shek. XVI)', 'Hadum Mosque, Gjakova (16th century)'),
  'lidhja-e-prizrenit': c('prizren', 'Ura e Gurit dhe qendra historike e Prizrenit', 'The Stone Bridge and historic centre of Prizren'),
  'lufta-permbledhje': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  'deklarata-17-shkurt': c('prishtina', 'Monumenti NEWBORN i shpalljes së Pavarësisë, Prishtinë', 'NEWBORN Independence Monument, Pristina'),
  'kushtetuta-2008': c('qyteti-prishtina', 'Prishtina — kryeqyteti i Republikës së Kosovës', 'Pristina — capital of the Republic of Kosovo'),
  'gjuha-shqipe': c('biblioteka', 'Biblioteka Kombëtare e Kosovës, Prishtinë', 'National Library of Kosovo, Pristina'),
  letersia: c('biblioteka', 'Biblioteka Kombëtare e Kosovës', 'National Library of Kosovo'),
  'veshja-popullore': c('gjakova', 'Çarshia e Madhe e zejtarëve, Gjakovë', 'The Great Bazaar of craftsmen, Gjakova'),
  besimet: c('katedralja', 'Katedralja «Shën Nënë Tereza», Prishtinë', 'Cathedral of Saint Mother Teresa, Pristina'),
  festivalet: c('kalaja-prizrenit', 'Kalaja e Prizrenit — skena e Dokufest-it', 'Prizren Fortress — home of Dokufest'),
  'sot-popullsia': c('qyteti-prishtina', 'Prishtina moderne', 'Modern Pristina'),
  'sot-teknologjia': c('prishtina', 'Monumenti NEWBORN dhe brezi i ri në Prishtinë', 'NEWBORN Monument and Kosovo’s young generation'),
  'diaspora-historia': c('qyteti-prizren', 'Prizreni — vend takimi i diasporës çdo verë', 'Prizren — summer gathering place of the diaspora'),
  njohjet: c('prishtina', 'Monumenti NEWBORN, Prishtinë', 'NEWBORN Monument, Pristina'),

  // /historia-e-uck memorial site entries (non-graphic / place-focused)
  't-1998-03-prekaz': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  'ev-prekazi-memorial': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  't-1999-04-koshare': c('koshare', 'Kompleksi Memorial dhe kufiri në Koshare', 'Koshare Memorial Complex and border ridge'),
};

export function sectionPhotoFor(area: HeritageArea, sectionId: string): CuratedPhoto | undefined {
  return area === 'kosova' ? KOSOVA_SECTION_PHOTOS[sectionId] : UCK_SECTION_PHOTOS[sectionId];
}

export function entryPhotoFor(entry: Pick<HeritageEntry, 'id' | 'section' | 'sensitive'>): CuratedPhoto | undefined {
  // Never attach photography to sexual-violence or sensitive civilian/missing records
  if (entry.sensitive === 'sexual-violence') return undefined;
  if (entry.section === 'sexual-violence' || entry.section === 'civilians' || entry.section === 'missing') return undefined;
  return ENTRY_PHOTOS[entry.id];
}
