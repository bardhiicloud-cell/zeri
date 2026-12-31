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
  background: c('biblioteka', 'Biblioteka Kombëtare e Kosovës dhe rezistenca akademike e viteve ’90', 'National Library of Kosovo and 1990s civic resistance'),
  emergence: c('prekaz', 'Kompleksi Memorial në Prekaz', 'Memorial Complex in Prekaz'),
  timeline: c('koshare', 'Vendi i Betejës së Kosharës', 'The Košare Battlefield'),
  events: c('prekaz', 'Kompleksi Memorial në Prekaz', 'Memorial Complex in Prekaz'),
  intervention: c('prishtina', 'Monumenti NEWBORN, Prishtinë', 'NEWBORN Monument, Pristina'),
  justice: c('muzeu-kombetar', 'Muzeu Kombëtar i Kosovës, Prishtinë', 'National Museum of Kosovo, Pristina'),
  documents: c('kullat', 'Kulla-bibliotekë dhe trashëgimia dokumentare e Kosovës', 'Stone Kulla library and documentary heritage of Kosovo'),
};

/** Curated local photographs matched to individual heritage entries by slug. */
export const ENTRY_PHOTOS: Readonly<Record<string, CuratedPhoto>> = {
  // I. Kosova na bashkon
  mikpritja: c('kullat', 'Kulla tradicionale e Dukagjinit', 'Traditional stone Kulla of Dukagjin'),
  'kosova-i-takon-cdokujt': c('prizren', 'Ura e Gurit në Prizren — bashkëjetesë shekullore', 'The Stone Bridge in Prizren — centuries of coexistence'),
  'komunitetet-e-kosoves': c('qyteti-prizren', 'Prizreni historik — mozaik kulturor dhe gjuhësor', 'Historic Prizren — cultural and linguistic mosaic'),
  'solidariteti-1999': c('bjeshket', 'Bjeshkët e Kosovës — rrugët e qëndresës dhe solidaritetit', 'Mountains of Kosovo — paths of resilience and solidarity'),
  'dergo-nje-histori': c('kulla-sahatit', 'Kulla e Sahatit në Prishtinë — kujtesa qytetare ndër breza', 'Pristina Clock Tower — civic memory across generations'),

  // II. Historia e Kosovës
  dardania: c('muzeu-kombetar', 'Muzeu Kombëtar i Kosovës — trashëgimia arkeologjike dardane', 'National Museum of Kosovo — Dardanian archaeological heritage'),
  'vazhdimesia-ilire': c('novoberde', 'Kalaja e Novobërdës — shtresëzime antike dhe mesjetare', 'Novo Brdo Fortress — ancient and medieval layers'),
  ulpiana: c('ulpiana', 'Parku Arkeologjik Ulpiana (Justiniana Secunda)', 'Ulpiana Archaeological Park (Justiniana Secunda)'),
  'mesjeta-manastiret': c('unesco', 'Manastiri i Deçanit — Monumentet Mesjetare në Kosovë (UNESCO)', 'Dečani Monastery — Medieval Monuments in Kosovo (UNESCO)'),
  'beteja-1389': c('novoberde', 'Kalaja mesjetare e Novobërdës, Kosovë', 'Medieval Fortress of Novo Brdo, Kosovo'),
  osmanet: c('xhamia-hadumit', 'Xhamia e Hadumit, Gjakovë (shek. XVI)', 'Hadum Mosque, Gjakova (16th century)'),
  'lidhja-e-prizrenit': c('prizren', 'Ura e Gurit dhe qendra historike e Prizrenit (1878)', 'The Stone Bridge and historic centre of Prizren (1878)'),
  'luftrat-ballkanike': c('kalaja-kacanikut', 'Kalaja dhe Gryka e Kaçanikut — pikë historike e qëndresës', 'Kaçanik Fortress and Gorge — historic stronghold'),
  'lufta-e-dyte-bujan': c('gjeravica', 'Malësia e Gjakovës dhe Bjeshkët e Deçanit', 'Highlands of Gjakova and Deçan Mountains'),
  'autonomia-1974': c('biblioteka', 'Biblioteka Kombëtare e Kosovës — arkitekturë dhe arsim universitar', 'National Library of Kosovo — architecture and higher education'),
  'demonstratat-1981': c('biblioteka', 'Kampusi universitar i Prishtinës', 'University of Pristina campus'),
  'humbja-e-autonomise-1989': c('qyteti-mitrovica', 'Mitrovica — qyteti i minatorëve të Trepçës', 'Mitrovica — city of the Trepça miners'),
  'rezistenca-paqesore': c('kullat', 'Shtëpitë-shkolla dhe kullat e solidaritetit në vitet ’90', 'Home-schools and stone Kullas of 1990s solidarity'),
  'ibrahim-rugova': c('qyteti-prishtina', 'Prishtina — qendra e lëvizjes paqësore për pavarësi', 'Pristina — centre of the peaceful independence movement'),
  'adem-demaci': c('muzeu-kombetar', 'Prishtina historike — kujtesa e rezistencës për liri', 'Historic Pristina — memory of the struggle for freedom'),
  'unmik-2001-2004': c('qyteti-prishtina', 'Prishtina gjatë rindërtimit të institucioneve', 'Pristina during institutional reconstruction'),

  // III. UÇK-ja dhe lufta e Kosovës
  'lufta-permbledhje': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  'si-te-lexohet-lufta': c('koshare', 'Memoriali në Koshare — kujtesë e dokumentuar', 'Memorial in Koshare — documented remembrance'),

  // IV. Pavarësia e Kosovës
  'rruga-drejt-2008': c('kalaja-prizrenit', 'Kalaja mbi Prizren — horizonti historik i shtetndërtimit', 'Fortress above Prizren — historic horizon of state-building'),
  'deklarata-17-shkurt': c('prishtina', 'Monumenti NEWBORN i shpalljes së Pavarësisë, Prishtinë', 'NEWBORN Independence Monument, Pristina'),
  nenshkruesit: c('muzeu-kombetar', 'Muzeu Kombëtar i Kosovës — ku ruhet origjinali i Deklaratës', 'National Museum of Kosovo — home to the original Declaration'),
  'kushtetuta-2008': c('qyteti-prishtina', 'Prishtina — kryeqyteti kushtetues i Republikës së Kosovës', 'Pristina — constitutional capital of the Republic of Kosovo'),
  'imf-wb-2009': c('qyteti-prishtina', 'Qendra institucionale dhe financiare e Prishtinës', 'Institutional and financial centre of Pristina'),
  'gjnd-2010': c('prishtina', 'Monumenti NEWBORN — konfirmimi ndërkombëtar i pavarësisë', 'NEWBORN Monument — international confirmation of independence'),
  'ico-2012': c('qyteti-prishtina', 'Prishtina sovrane pas përfundimit të mbikëqyrjes ndërkombëtare', 'Sovereign Pristina following the end of supervised independence'),
  'dialogu-2013': c('qyteti-mitrovica', 'Ura mbi lumin Ibër në Mitrovicë', 'Bridge over the Ibar river in Mitrovica'),
  'saa-2016': c('qyteti-prishtina', 'Prishtina në rrugën e integrimit evropian', 'Pristina on the path of European integration'),
  'aplikimi-be-2022': c('prishtina', 'Prishtina dhe brezi evropian i Kosovës', 'Pristina and Kosovo’s European generation'),
  'vizat-2024': c('qyteti-peja', 'Qytetet e Kosovës të lidhura me hapësirën Schengen (2024)', 'Cities of Kosovo connected with the Schengen area (2024)'),

  // V. FSK-ja dhe siguria
  'fsk-historiku': c('kalaja-kacanikut', 'Gryka dhe Kalaja e Kaçanikut — trashëgimi mbrojtëse', 'Kaçanik Gorge and Fortress — defensive heritage'),
  'fsk-misioni': c('sharri', 'Malet e Sharrit — mbrojtja e territorit dhe qytetarëve', 'The Sharr Mountains — safeguarding territory and citizens'),
  'fsk-sherbimi-publik': c('rugova', 'Gryka e Rugovës — operacionet e kërkim-shpëtimit malor', 'Rugova Gorge — mountain search-and-rescue terrain'),
  'fsk-informacion': c('qyteti-prishtina', 'Institucionet shtetërore në Prishtinë', 'State institutions in Pristina'),

  // VI. Kultura, gjuha dhe traditat
  'gjuha-shqipe': c('biblioteka', 'Biblioteka Kombëtare e Kosovës, Prishtinë', 'National Library of Kosovo, Pristina'),
  letersia: c('biblioteka', 'Biblioteka Kombëtare e Kosovës', 'National Library of Kosovo'),
  'muzika-folklori': c('kullat', 'Oda dhe kulla shqiptare — vatra e rapsodisë dhe folklorit', 'Albanian Oda and stone Kulla — hearth of folk music'),
  'veshja-popullore': c('gjakova', 'Çarshia e Madhe e zejtarëve, Gjakovë', 'The Great Bazaar of craftsmen, Gjakova'),
  kuzhina: c('gjakova', 'Çarshia e Vjetër e Gjakovës — tradita kulinare dhe mikpritja', 'Old Bazaar of Gjakova — culinary tradition and hospitality'),
  besimet: c('katedralja', 'Katedralja «Shën Nënë Tereza», Prishtinë', 'Cathedral of Saint Mother Teresa, Pristina'),
  festivalet: c('kalaja-prizrenit', 'Kalaja e Prizrenit — skena e Dokufest-it', 'Prizren Fortress — home of Dokufest'),

  // VII. Kosova sot
  'sot-popullsia': c('qyteti-prishtina', 'Prishtina moderne — popullsia më e re në Evropë', 'Modern Pristina — Europe’s youngest population'),
  'sot-ekonomia': c('qyteti-ferizaj', 'Ferizaj — nyje dinamike tregtare dhe industriale', 'Ferizaj — dynamic trade and industrial hub'),
  'sot-arsimi': c('biblioteka', 'Biblioteka Kombëtare dhe kampusi i Universitetit të Prishtinës', 'National Library and University of Pristina campus'),
  'sot-teknologjia': c('prishtina', 'Monumenti NEWBORN dhe brezi digjital në Prishtinë', 'NEWBORN Monument and Kosovo’s digital generation'),
  'sot-shendetesia': c('germia', 'Parku i Gërmisë — hapësirë e gjelbër dhe shëndet publik në Prishtinë', 'Gërmia Park — green space and public health in Pristina'),
  'sot-sfidat': c('gazivoda', 'Liqeni i Ujmanit — burim strategjik ujor dhe energjetik i Kosovës', 'Lake Ujman (Gazivoda) — strategic water and energy resource'),
  'sot-pjesemarrja': c('kulla-sahatit', 'Qendra qytetare e Prishtinës — pjesëmarrja publike', 'Civic heart of Pristina — public participation'),

  // VIII. Rinia dhe diaspora
  'diaspora-historia': c('qyteti-prizren', 'Prizreni — vend takimi i diasporës çdo verë', 'Prizren — summer gathering place of the diaspora'),
  'profil-majlinda-kelmendi': c('qyteti-peja', 'Peja — qyteti i kampiones olimpike Majlinda Kelmendi', 'Peja — hometown of Olympic champion Majlinda Kelmendi'),
  'profil-dua-lipa': c('germia', 'Parku i Gërmisë në Prishtinë — vendlindja e festivalit Sunny Hill', 'Gërmia Park in Pristina — birthplace of Sunny Hill Festival'),
  'profile-te-verteta': c('qyteti-gjakova', 'Gjakova në mbrëmje — rrënjët dhe krijimtaria qytetare', 'Gjakova at night — civic roots and creativity'),

  // IX. Kosova për vizitorët (11 entries)
  prishtina: c('qyteti-prishtina', 'Prishtina — kryeqyteti i Kosovës', 'Pristina — the capital of Kosovo'),
  prizreni: c('qyteti-prizren', 'Prizreni historik dhe Shadërvani', 'Historic Prizren and Shadërvan'),
  peja: c('qyteti-peja', 'Qendra e Pejës në rrëzë të Bjeshkëve', 'Central Peja at the foot of the mountains'),
  gjakova: c('qyteti-gjakova', 'Gjakova dhe Çarshia e Madhe', 'Gjakova and the Great Bazaar'),
  mitrovica: c('qyteti-mitrovica', 'Ura mbi lumin Ibër, Mitrovicë', 'Bridge over the Ibar river, Mitrovica'),
  gjilani: c('qyteti-gjilani', 'Qyteti i Gjilanit, Anamoravë', 'The city of Gjilan, Anamorava'),
  ferizaji: c('qyteti-ferizaj', 'Qendra e Ferizajt', 'Central Ferizaj'),
  rugova: c('rugova', 'Gryka e Rugovës dhe Bjeshkët e Nemuna', 'Rugova Gorge and the Accursed Mountains'),
  'sharri-brezovica': c('sharri', 'Malet e Sharrit dhe Brezovica', 'The Sharr Mountains and Brezovica'),
  natyra: c('mirusha', 'Ujëvarat e Mirushës dhe Shpella e Gadimes', 'Mirusha Waterfalls and Gadime Cave'),
  praktike: c('badovc', 'Liqeni i Badovcit afër Prishtinës — udhëtim nëpër Kosovë', 'Lake Badovc near Pristina — travelling across Kosovo'),

  // X. Kosova në botë
  njohjet: c('prishtina', 'Monumenti NEWBORN, Prishtinë', 'NEWBORN Monument, Pristina'),
  anetaresimet: c('qyteti-prishtina', 'Kryeqyteti i Kosovës në organizatat ndërkombëtare', 'Kosovo’s capital in international organizations'),
  'sporti-bota': c('bjeshket', 'Bjeshkët e Pejës — djepi i xhudos kampione olimpike', 'Mountains of Peja — cradle of Olympic champion judo'),
  'kfor-eulex': c('kalaja-prizrenit', 'Prizreni dhe trashëgimia e ruajtur në bashkëpunim ndërkombëtar', 'Prizren and heritage safeguarded through international partnership'),

  // /historia-e-uck non-graphic memorial & institutional entries
  'bg-autonomia-1989': c('qyteti-mitrovica', 'Mitrovica — greva historike e minatorëve të vitit 1989', 'Mitrovica — historic 1989 miners’ strike'),
  'bg-rezistenca-paqesore': c('biblioteka', 'Rezistenca qytetare dhe arsimore në Prishtinë', 'Civic and educational resistance in Pristina'),
  'bg-shqiperia-1997': c('bjeshket', 'Bjeshkët kufitare Kosovë–Shqipëri (Bjeshkët e Nemuna)', 'Kosovo–Albania border mountains (Accursed Mountains)'),
  'uck-fillimet': c('prekaz', 'Prekazi në Drenicë — djepi i qëndresës së armatosur', 'Prekaz in Drenica — cradle of armed resistance'),
  'uck-pamja-e-pare-1997': c('kullat', 'Kullat e Dukagjinit dhe Drenicës (nëntor 1997)', 'Stone Kullas of Dukagjin and Drenica (November 1997)'),
  'uck-struktura': c('koshare', 'Brezi malor i zonave operative të UÇK-së', 'Mountain ridge of KLA operational zones'),
  'uck-statusi-nderkombetar': c('prekaz', 'Kompleksi Memorial në Prekaz', 'Memorial Complex in Prekaz'),
  't-1998-03-prekaz': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  'ev-prekazi-memorial': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  't-1999-04-koshare': c('koshare', 'Kompleksi Memorial dhe kufiri në Koshare', 'Koshare Memorial Complex and border ridge'),
  't-1999-06-kfor': c('prishtina', 'Qershor 1999 — liria dhe rikthimi në Prishtinë', 'June 1999 — freedom and return to Pristina'),
  'int-rambuje': c('muzeu-kombetar', 'Arkivi historik në Muzeun Kombëtar të Kosovës', 'Historical archive at the National Museum of Kosovo'),
  'int-allied-force': c('bjeshket', 'Qielli mbi Kosovë — pranverë 1999', 'Skies above Kosovo — spring 1999'),
  'int-1244': c('prishtina', 'Prishtina pas qershorit 1999', 'Pristina after June 1999'),
  'jus-icty': c('muzeu-kombetar', 'Muzeu Kombëtar i Kosovës — kujtesa dhe dokumentimi', 'National Museum of Kosovo — memory and documentation'),
  'jus-ksc': c('qyteti-prishtina', 'Institucionet e Republikës së Kosovës, Prishtinë', 'Institutions of the Republic of Kosovo, Pristina'),
  'jus-marty': c('biblioteka', 'Arkivat publike dhe raportet ndërkombëtare', 'Public archives and international reports'),
  'jus-eulex': c('qyteti-prishtina', 'Sistemi i drejtësisë në Prishtinë', 'Justice system institutions in Pristina'),
  'jus-trashegimia': c('prekaz', 'Kompleksi Memorial «Adem Jashari», Prekaz', 'Adem Jashari Memorial Complex, Prekaz'),
  'doc-regjistri': c('biblioteka', 'Biblioteka Kombëtare e Kosovës — burimet primare', 'National Library of Kosovo — primary sources'),
  'doc-arkivat': c('muzeu-kombetar', 'Muzeu Kombëtar dhe Arkivi Shtetëror i Kosovës', 'National Museum and State Archives of Kosovo'),
  'doc-standardet': c('kullat', 'Trashëgimia dokumentare e verifikuar', 'Verified documentary heritage'),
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
