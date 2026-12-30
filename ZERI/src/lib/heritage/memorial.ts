/**
 * Dëshmorët, familjet legjendare, "luftë çlirimtare, jo terrorizëm" dhe turizmi.
 *
 * Every date here was checked against the source linked on the entry (October 2026).
 * A date that could not be confirmed is left out rather than guessed: a missing birth
 * date shows as "—". The list is the beginning of a register, not the whole of it —
 * thousands of UÇK fighters fell — and new names belong here only with a source.
 */

export interface L { sq: string; en: string }

export interface Martyr {
  id: string;
  name: string;
  /** Nom de guerre, when the person is known by one. */
  alias?: string;
  /** ISO date, or a year (YYYY). Omitted when no source gives it. */
  born?: string;
  bornPlace?: string;
  died: string;
  diedPlace: string;
  role: L;
  /** Their last recorded words, only where a source gives them. */
  lastWords?: L;
  /** Grouping on the page. */
  era: 'pararendes' | 'uck';
  source: string;
}

export const MARTYRS: readonly Martyr[] = [
  { id: 'adem-jashari', name: 'Adem Jashari', born: '1955-11-28', bornPlace: 'Prekaz, Skënderaj', died: '1998-03-07', diedPlace: 'Prekaz', era: 'uck',
    role: { sq: 'Komandanti Legjendar i UÇK-së. Ra duke mbrojtur shtëpinë dhe familjen në Betejën e Prekazit.', en: 'Legendary Commander of the KLA. Fell defending his home and family in the Battle of Prekaz.' },
    source: 'https://en.wikipedia.org/wiki/Adem_Jashari' },
  { id: 'hamez-jashari', name: 'Hamëz Jashari', born: '1950-02-19', died: '1998-03-07', diedPlace: 'Prekaz', era: 'uck',
    role: { sq: 'Vëllai i madh i Ademit; ra në të njëjtën betejë. E bija, Besarta, mbijetoi.', en: 'Adem’s elder brother; fell in the same battle. His daughter Besarta survived.' },
    source: 'https://en.wikipedia.org/wiki/Ham%C3%ABz_Jashari' },
  { id: 'zahir-pajaziti', name: 'Zahir Pajaziti', born: '1962-11-01', bornPlace: 'Turuçicë, Podujevë', died: '1997-01-31', diedPlace: 'Pestovë, Vushtrri', era: 'uck',
    role: { sq: 'Komandant i UÇK-së në Llap. Ra në pritë të policisë serbe bashkë me Hakif Zejnullahun dhe Edmond Hoxhën.', en: 'KLA commander in Llap. Killed in a Serbian police ambush with Hakif Zejnullahu and Edmond Hoxha.' },
    source: 'https://en.wikipedia.org/wiki/Zahir_Pajaziti' },
  { id: 'hakif-zejnullahu', name: 'Hakif Zejnullahu', born: '1962-06-22', bornPlace: 'Lladoc, Podujevë', died: '1997-01-31', diedPlace: 'Pestovë, Vushtrri', era: 'uck',
    role: { sq: 'Luftëtar i UÇK-së; ra në pritën e Pestovës.', en: 'KLA fighter; fell in the Pestovë ambush.' },
    source: 'https://en.wikipedia.org/wiki/Hakif_Zejnullahu' },
  { id: 'edmond-hoxha', name: 'Edmond Hoxha', died: '1997-01-31', diedPlace: 'Pestovë, Vushtrri', era: 'uck',
    role: { sq: 'Luftëtar i UÇK-së; ra në pritën e Pestovës.', en: 'KLA fighter; fell in the Pestovë ambush.' },
    source: 'https://en.wikipedia.org/wiki/Pestov%C3%AB_ambush' },
  { id: 'luan-haradinaj', name: 'Luan Haradinaj', born: '1973-11-17', bornPlace: 'Gllogjan, Deçan', died: '1997-05-06', diedPlace: 'Qafë Prush', era: 'uck',
    role: { sq: 'Luftëtar i UÇK-së; ra në kufi gjatë një përpjekjeje me forcat serbe.', en: 'KLA fighter; fell on the border in a clash with Serbian forces.' },
    source: 'https://en.wikipedia.org/wiki/Luan_Haradinaj' },
  { id: 'adrian-krasniqi', name: 'Adrian Krasniqi', died: '1997-10-16', diedPlace: 'Kliçinë, Pejë', era: 'uck',
    role: { sq: 'Ra në aksionin e UÇK-së ndaj stacionit të policisë serbe në Kliçinë.', en: 'Fell in the KLA action against the Serbian police station in Kliçinë.' },
    source: 'https://en.wikipedia.org/wiki/Muj%C3%AB_Krasniqi' },
  { id: 'bahri-fazliu', name: 'Bahri Fazliu', born: '1971', bornPlace: 'Llaushë, Podujevë', died: '1998-05-07', diedPlace: 'Bjeshka e Bogiçes', era: 'uck',
    role: { sq: 'Luftëtar i UÇK-së; ra në përpjekje me ushtrinë jugosllave. Vëllai i Fahri Fazliut.', en: 'KLA fighter; fell fighting the Yugoslav army. Brother of Fahri Fazliu.' },
    source: 'https://en.wikipedia.org/wiki/Bahri_Fazliu' },
  { id: 'agim-celaj', name: 'Agim Çelaj', born: '1961-06-12', bornPlace: 'Strellc, Pejë', died: '1998-07-19', diedPlace: 'Rahovec', era: 'uck',
    role: { sq: 'Komandant i UÇK-së; ra në luftimet për Rahovecin.', en: 'KLA commander; fell in the fighting for Rahovec.' },
    source: 'https://en.wikipedia.org/wiki/Agim_%C3%87elaj' },
  { id: 'bekim-berisha', name: 'Bekim Berisha', alias: 'Abeja', born: '1966-06-15', bornPlace: 'Graboc, Pejë', died: '1998-08-10', diedPlace: 'Junik', era: 'uck',
    role: { sq: 'Gjeneral i UÇK-së; kishte luftuar më parë në Kroaci dhe Bosnjë.', en: 'KLA general; had earlier fought in Croatia and Bosnia.' },
    source: 'https://en.wikipedia.org/wiki/Bekim_Berisha' },
  { id: 'ismet-jashari', name: 'Ismet Jashari', alias: 'Komandant Kumanova', born: '1967-04-16', bornPlace: 'Orizare, Likovë', died: '1998-08-25', diedPlace: 'Kleçkë', era: 'uck',
    role: { sq: 'Komandant i UÇK-së për zonën e Llapushës.', en: 'KLA commander of the Llapusha zone.' },
    source: 'https://en.wikipedia.org/wiki/Ismet_Jashari' },
  { id: 'ahmet-krasniqi', name: 'Ahmet Krasniqi', died: '1998-09-21', diedPlace: 'Tiranë', era: 'uck',
    role: { sq: 'Komandant i Forcave të Armatosura të Republikës së Kosovës (FARK). U vra nga persona të maskuar.', en: 'Commander of the Armed Forces of the Republic of Kosova (FARK). Killed by masked gunmen.' },
    source: 'https://en.wikipedia.org/wiki/Armed_Forces_of_the_Republic_of_Kosova' },
  { id: 'fehmi-lladrovci', name: 'Fehmi Lladrovci', born: '1956-05-15', bornPlace: 'Shkabë, Drenas', died: '1998-09-22', diedPlace: 'Shkabë, Drenas', era: 'uck',
    role: { sq: 'Komandant i UÇK-së në Drenicë. Ra në betejë krah për krah me bashkëshorten.', en: 'KLA commander in Drenica. Fell in battle side by side with his wife.' },
    source: 'https://en.wikipedia.org/wiki/Fehmi_Lladrovci' },
  { id: 'xheve-lladrovci', name: 'Xhevë Krasniqi-Lladrovci', died: '1998-09-22', diedPlace: 'Drenas', era: 'uck',
    role: { sq: 'Luftëtare e UÇK-së; ra në të njëjtën betejë me Fehmiun.', en: 'KLA fighter; fell in the same battle as Fehmi.' },
    source: 'https://en.wikipedia.org/wiki/Fehmi_Lladrovci' },
  { id: 'muje-krasniqi', name: 'Mujë Krasniqi', alias: 'Kapuçi', born: '1967-06-06', bornPlace: 'Çabiq, Klinë', died: '1998-12-14', diedPlace: 'afër Gorozhupit', era: 'uck',
    role: { sq: 'Themelues dhe komandant i hershëm i UÇK-së; lidhte Drenicën, Dukagjinin dhe Pashtrikun.', en: 'Founder and early KLA commander; linked Drenica, Dukagjin and Pashtrik.' },
    source: 'https://en.wikipedia.org/wiki/Muj%C3%AB_Krasniqi' },
  { id: 'agim-ramadani', name: 'Agim Ramadani', born: '1963-05-03', bornPlace: 'Zhegër, Gjilan', died: '1999-04-11', diedPlace: 'Koshare', era: 'uck',
    role: { sq: 'Komandant i UÇK-së në Betejën e Kosharës.', en: 'KLA commander in the Battle of Košare.' },
    source: 'https://en.wikipedia.org/wiki/Agim_Ramadani' },
  { id: 'shkelzen-haradinaj', name: 'Shkëlzen Haradinaj', born: '1970-03-25', bornPlace: 'Gllogjan, Deçan', died: '1999-04-16', diedPlace: 'Maznik, Deçan', era: 'uck',
    role: { sq: 'Luftëtar i UÇK-së; u plagos për vdekje duke mbrojtur civilët e strehuar në pyje.', en: 'KLA fighter; fatally wounded protecting civilians sheltering in the forests.' },
    source: 'https://en.wikipedia.org/wiki/Shk%C3%ABlzen_Haradinaj' },
  { id: 'sali-cekaj', name: 'Sali Çekaj', born: '1956-06-22', bornPlace: 'Broliq, Deçan', died: '1999-04-19', diedPlace: 'Koshare', era: 'uck',
    role: { sq: 'Jurist dhe komandant i FARK-ut dhe i UÇK-së; ra në Betejën e Kosharës.', en: 'Lawyer and FARK/KLA commander; fell in the Battle of Košare.' },
    source: 'https://en.wikipedia.org/wiki/Sali_%C3%87ekaj' },
  { id: 'ilaz-kodra', name: 'Ilaz Kodra', born: '1966-05-03', bornPlace: 'Prekaz i Epërm, Skënderaj', died: '1999-04-30', diedPlace: 'Shtuticë, Drenas', era: 'uck',
    role: { sq: 'Themelues i UÇK-së; komandant i Brigadës 114 "Fehmi Lladrovci".', en: 'KLA founder; commander of the 114th "Fehmi Lladrovci" Brigade.' },
    source: 'https://en.wikipedia.org/wiki/Ilaz_Kodra' },
  { id: 'agim-shala', name: 'Agim Shala', born: '1975-09-18', bornPlace: 'Jeshkovë, Prizren', died: '1998-09-03', diedPlace: 'Vërrin', era: 'uck',
    role: { sq: 'Komandant i UÇK-së në rajonin e Prizrenit; ra në betejën e Vërrinit.', en: 'KLA commander in the Prizren region; fell in the Battle of Vërrin.' },
    source: 'https://en.wikipedia.org/wiki/Agim_Shala' },
  { id: 'abedin-rexha', name: 'Abedin Rexha', alias: 'Sandokani', born: '1969-07-08', bornPlace: 'Vojnik, Skënderaj', died: '1998-10-08', diedPlace: 'Klladërnicë, Skënderaj', era: 'uck',
    role: { sq: 'Komandant i Brigadës 112 «Arben Haliti» të UÇK-së.', en: 'Commander of the KLA’s 112th Brigade “Arben Haliti”.' },
    source: 'https://en.wikipedia.org/wiki/Abedin_Rexha' },
  { id: 'besnik-lajci', name: 'Besnik Lajçi', born: '1971', bornPlace: 'Pejë', died: '1999-04-19', diedPlace: 'Hajlë, Rugovë', era: 'uck',
    role: { sq: 'Një nga gjeneralët e Brigadës 163 «Rugova» të UÇK-së.', en: 'One of the generals of the KLA’s 163rd “Rugova” Brigade.' },
    source: 'https://en.wikipedia.org/wiki/Besnik_Laj%C3%A7i' },
  { id: 'albesian-mataj', name: 'Albesian Mataj', born: '1982-08-03', died: '1999-02-28', diedPlace: 'Gjakovë', era: 'uck',
    role: { sq: 'Një nga luftëtarët më të rinj të UÇK-së që ranë në detyrë; 16 vjeç.', en: 'One of the youngest KLA fighters to fall on duty; aged 16.' },
    source: 'https://en.wikipedia.org/wiki/Albesian_Mataj' },
  { id: 'bashkim-suka', name: 'Bashkim Suka', born: '1979-02-02', died: '1999-03-11', diedPlace: 'Jeshkovë, Prizren', era: 'uck',
    role: { sq: 'Komandant i Njësisë Speciale të Brigadës 125 të UÇK-së.', en: 'Commander of the Special Unit of the KLA’s 125th Brigade.' },
    source: 'https://en.wikipedia.org/wiki/Bashkim_Suka' },
  { id: 'indrit-cara', name: 'Indrit Cara', alias: 'Ushtar Kavaja', born: '1971-07-11', bornPlace: 'Kavajë, Shqipëri', died: '1999-03-31', diedPlace: 'Gallushë', era: 'uck',
    role: { sq: 'Vullnetar nga Shqipëria, ushtar i UÇK-së; njihet si «Ushtar Kavaja».', en: 'A volunteer from Albania and KLA soldier, known as “Ushtar Kavaja”.' },
    source: 'https://en.wikipedia.org/wiki/Indrit_Cara' },
  { id: 'malush-ahmeti', name: 'Malush Ahmeti', born: '1951-11-16', bornPlace: 'Rezallë, Skënderaj', died: '1999-05-15', diedPlace: 'Rezallë, Skënderaj', era: 'uck',
    role: { sq: 'Komandant i UÇK-së dhe një nga shokët më të ngushtë të Adem Jasharit.', en: 'KLA commander and one of Adem Jashari’s closest comrades.' },
    source: 'https://en.wikipedia.org/wiki/Malush_Ahmeti' },
  { id: 'rasim-kicina', name: 'Rasim Kiçina', born: '1972-08-25', bornPlace: 'Banjicë, Drenicë', died: '1999-05-30', diedPlace: 'afër Arllatit, Drenicë', era: 'uck',
    role: { sq: 'Komandant i UÇK-së dhe anëtar i hershëm i Shtabit të Përgjithshëm.', en: 'KLA commander and early member of the General Staff.' },
    source: 'https://en.wikipedia.org/wiki/Rasim_Ki%C3%A7ina' },

  // Pararendësit: the people whose fall the UÇK generation grew up with.
  { id: 'nebih-meha', name: 'Nebih Meha', born: '1910', died: '1981-05-13', diedPlace: 'Prekaz i Epërm', era: 'pararendes',
    role: { sq: 'Ra bashkë me të birin, Tahirin, në rrethimin e shtëpisë së tyre.', en: 'Fell with his son Tahir when their home was besieged.' },
    source: 'https://en.wikipedia.org/wiki/Tahir_Meha' },
  { id: 'tahir-meha', name: 'Tahir Meha', born: '1943-10-10', bornPlace: 'Prekaz i Epërm', died: '1981-05-13', diedPlace: 'Prekaz i Epërm', era: 'pararendes',
    role: { sq: 'Rezistoi deri në fund në shtëpinë e rrethuar në Prekaz, 17 vjet para Jasharëve.', en: 'Resisted to the end in his besieged home in Prekaz, 17 years before the Jasharis.' },
    source: 'https://en.wikipedia.org/wiki/Tahir_Meha' },
  { id: 'jusuf-gervalla', name: 'Jusuf Gërvalla', born: '1943-10-01', bornPlace: 'Dubovik, Deçan', died: '1982-01-17', diedPlace: 'Untergruppenbach, Gjermani', era: 'pararendes',
    role: { sq: 'Poet, gazetar dhe veprimtar; u vra në mërgim bashkë me vëllain Bardhosh dhe Kadri Zekën.', en: 'Poet, journalist and activist; assassinated in exile with his brother Bardhosh and Kadri Zeka.' },
    source: 'https://en.wikipedia.org/wiki/Jusuf_G%C3%ABrvalla' },
  { id: 'bardhosh-gervalla', name: 'Bardhosh Gërvalla', died: '1982-01-17', diedPlace: 'Untergruppenbach, Gjermani', era: 'pararendes',
    role: { sq: 'Veprimtar; u vra bashkë me vëllain Jusuf.', en: 'Activist; assassinated with his brother Jusuf.' },
    source: 'https://en.wikipedia.org/wiki/Jusuf_G%C3%ABrvalla' },
  { id: 'kadri-zeka', name: 'Kadri Zeka', died: '1982-01-17', diedPlace: 'Untergruppenbach, Gjermani', era: 'pararendes',
    role: { sq: 'Veprimtar i lëvizjes kombëtare; u vra bashkë me vëllezërit Gërvalla.', en: 'National-movement activist; assassinated with the Gërvalla brothers.' },
    source: 'https://en.wikipedia.org/wiki/Jusuf_G%C3%ABrvalla' },
  { id: 'fahri-fazliu', name: 'Fahri Fazliu', died: '1989-11-02', diedPlace: 'Bregu i Diellit, Prishtinë', era: 'pararendes',
    role: { sq: 'Ra 26 vjeç bashkë me Afrim Zhitinë, pas më shumë se gjashtë orë qëndrese.', en: 'Fell aged 26 with Afrim Zhitia after more than six hours of resistance.' },
    source: 'https://kryeministri.rks-gov.net/en/?p=187268' },
  { id: 'afrim-zhitia', name: 'Afrim Zhitia', died: '1989-11-02', diedPlace: 'Bregu i Diellit, Prishtinë', era: 'pararendes',
    role: { sq: 'Ra 24 vjeç bashkë me Fahri Fazliun në bazën e tyre ilegale.', en: 'Fell aged 24 with Fahri Fazliu at their underground base.' },
    source: 'https://kryeministri.rks-gov.net/en/?p=187268' },
];

export interface FamilyDossier {
  era: L;
  sacrifice: L;
  chronicle: L;
  liberationRole: L;
  legacy: L;
  keyDates: ReadonlyArray<{ date: string; event: L }>;
}

export interface Family {
  id: string;
  name: string;
  place: string;
  body: L;
  members: string[];
  source: string;
  dossier: FamilyDossier;
}

export const LEGENDARY_FAMILIES: readonly Family[] = [
  {
    id: 'jashari',
    name: 'Familja Jashari',
    place: 'Prekaz, Skënderaj',
    body: {
      sq: 'Më 5–7 mars 1998 forcat serbe rrethuan kompleksin e familjes. Ademi, Hamëzi dhe të afërmit e tyre nuk u dorëzuan. Ranë 59 dëshmorë e martirë — burra, gra, fëmijë e pleq. Prekazi u bë zemra e pavdekshme e Luftës Çlirimtare të Kosovës.',
      en: 'On 5–7 March 1998 Serbian forces besieged the family compound. Adem, Hamëz and their relatives refused to surrender. 59 family members and relatives fell — men, women, children and elders. Prekaz became the immortal heart of Kosovo’s Liberation War.',
    },
    members: ['adem-jashari', 'hamez-jashari'],
    source: 'https://en.wikipedia.org/wiki/Attack_on_Prekaz',
    dossier: {
      era: { sq: 'Epopeja e UÇK-së · 5–7 Mars 1998', en: 'KLA Epic · 5–7 March 1998' },
      sacrifice: { sq: '59 anëtarë e të afërm të rënë për liri (20 fëmijë, 18 gra, 21 burra)', en: '59 family members & relatives fallen for freedom' },
      chronicle: {
        sq: 'Që nga fillimi i viteve ’90, Kulla e Shaban Jasharit në Prekaz ishte shndërruar në kështjellën kryesore të lirisë shqiptare. Pas sulmeve të dështuara të 30 dhjetorit 1991 dhe 22 janarit 1998, më 5 mars 1998 forcat ushtarake e policore serbe me tanke e artileri të rëndë rrethuan lagjen Jashari. Për tre ditë e dy netë me radhë, Komandanti Legjendar Adem Jashari, Hamëz Jashari, baca Shaban dhe gjithë familja luftuan me këngë e armë në dorë pa pranuar asnjë sekondë dorëzimin. Mbijetoi vetëm 11-vjeçarja Besarta, e bija e Hamëzit, për të dëshmuar heroizmin para botës.',
        en: 'From the early 1990s, Shaban Jashari’s tower in Prekaz stood as the core fortress of Albanian resistance. After failed raids in December 1991 and January 1998, on 5 March 1998 Serbian military and police forces surrounded the compound with tanks and heavy artillery. For three days, Legendary Commander Adem Jashari, Hamëz Jashari, Shaban Jashari and the entire family fought without surrender. Only 11-year-old Besarta survived to bear witness to the world.',
      },
      liberationRole: {
        sq: 'Epopeja e Prekazit shënoi kthesën vendimtare të historisë moderne shqiptare: brenda javësh, mijëra vullnetarë nga e gjithë Kosova dhe Diaspora u rreshtuan në radhët e Ushtrisë Çlirimtare të Kosovës (UÇK), duke e shndërruar luftën çlirimtare në lëvizje të pandalshme kombëtare që solli lirinë e qershorit 1999.',
        en: 'The Epic of Prekaz marked the decisive turning point of modern Albanian history: within weeks, thousands of volunteers from Kosovo and the Diaspora joined the KLA, transforming the liberation struggle into an unstoppable national movement that brought freedom in June 1999.',
      },
      legacy: {
        sq: 'Kompleksi Memorial "Adem Jashari" në Prekaz është altari më i shenjtë i shtetësisë së Kosovës. Çdo 5, 6 dhe 7 mars, gjithë kombi përulet para sakrificës që i dha kuptim fjalës liri.',
        en: 'The "Adem Jashari" Memorial Complex in Prekaz is the most sacred shrine of Kosovo’s statehood, honored every 5–7 March.',
      },
      keyDates: [
        { date: '30.12.1991', event: { sq: 'Rrethimi i parë i Kullës së Jasharëve — sulmi zmbrapset me sukses.', en: 'First siege of the Jashari compound — repelled.' } },
        { date: '22.01.1998', event: { sq: 'Sulmi i dytë i forcave speciale serbe — familja Jashari i detyron të tërhiqen.', en: 'Second raid by Serbian special forces — driven back.' } },
        { date: '05–07.03.1998', event: { sq: 'Epopeja e UÇK-së: 3 ditë rezistencë heroike dhe rënia e pavdekshme e 59 anëtarëve.', en: 'The KLA Epic: 3 days of heroic resistance and the sacrifice of 59 members.' } },
      ],
    },
  },
  {
    id: 'lladrovci',
    name: 'Familja Lladrovci',
    place: 'Shkabë (Gllanasellë), Drenas',
    body: {
      sq: 'Fehmiu dhe Xheva, burrë e grua, luftuan dhe ranë së bashku më 22 shtator 1998 — simbol i pathyeshëm i barazisë dhe sakrificës për lirinë e Kosovës.',
      en: 'Fehmi and Xheva, husband and wife, fought and fell together on 22 September 1998 — an unbroken symbol of equality and sacrifice for Kosovo’s freedom.',
    },
    members: ['fehmi-lladrovci', 'xheve-lladrovci'],
    source: 'https://en.wikipedia.org/wiki/Fehmi_Lladrovci',
    dossier: {
      era: { sq: 'Komandantët e Drenicës · 1998', en: 'Commanders of Drenica · 1998' },
      sacrifice: { sq: 'Fehmi Lladrovci (Komandant i Brigadës 114) & Xhevë Krasniqi-Lladrovci', en: 'Fehmi Lladrovci & Xhevë Krasniqi-Lladrovci' },
      chronicle: {
        sq: 'Fehmi Lladrovci, i burgosur politik dhe oficer i sprovuar, së bashku me bashkëshorten e tij Xhevë Krasniqi-Lladrovci, i kushtuan tërë jetën çlirimit të Kosovës. Me shpërthimin e luftës frontale në Drenicë, ata u vunë në ballë të Brigadës 114 të UÇK-së. Më 22 shtator 1998, gjatë ofensivës së madhe serbe në Qyqavicë, Fehmiu dhe Xheva qëndruan në vijën e parë duke mbrojtur popullatën civile derisa ranë heroikisht krah për krah.',
        en: 'Fehmi Lladrovci and his wife Xhevë Krasniqi-Lladrovci dedicated their entire lives to Kosovo’s liberation, leading the KLA’s 114th Brigade in Drenica. On 22 September 1998, during a major Serbian offensive in Qyqavica, they held the front line protecting civilians until falling side by side.',
      },
      liberationRole: {
        sq: 'Intervista e famshme e Fehmi Lladrovcit për BBC-në ("Liria është më e shtrenjtë se jeta") dhe figura e Xhevës si luftëtare e komandante u bënë frymëzim për mijëra gra e burra që iu bashkuan UÇK-së.',
        en: 'Fehmi Lladrovci’s iconic BBC interview ("Freedom is dearer than life") and Xheva’s leadership inspired thousands of men and women to join the KLA.',
      },
      legacy: {
        sq: 'Shtatoret e tyre në sheshin e Drenasit qëndrojnë krah për krah si dëshmi e përjetshme se liria e Kosovës u fitua nga bijtë dhe bijat e saj më të mirë.',
        en: 'Their statues stand side by side in Drenas square as an eternal testament to Kosovo’s liberation.',
      },
      keyDates: [
        { date: '1985–1991', event: { sq: 'Burgosja politike dhe veprimtaria ilegale për çlirim.', en: 'Political imprisonment and underground liberation work.' } },
        { date: '22.09.1998', event: { sq: 'Rënia heroike e Fehmiut dhe Xhevës në betejën e Qyqavicës.', en: 'Heroic fall of Fehmi and Xheva in the Battle of Qyqavica.' } },
      ],
    },
  },
  {
    id: 'haradinaj',
    name: 'Familja Haradinaj',
    place: 'Gllogjan, Deçan',
    body: {
      sq: 'Dy vëllezër ranë në altarin e lirisë — Luani (maj 1997) dhe Shkëlzeni (prill 1999) — ndërsa Gllogjani u bë epiqendra e Zonës Operative të Dukagjinit.',
      en: 'Two brothers fell on the altar of freedom — Luan (May 1997) and Shkëlzen (April 1999) — while Gllogjan became the epicenter of the Dukagjin Operational Zone.',
    },
    members: ['luan-haradinaj', 'shkelzen-haradinaj'],
    source: 'https://en.wikipedia.org/wiki/Shk%C3%ABlzen_Haradinaj',
    dossier: {
      era: { sq: 'Zona Operative e Dukagjinit · 1997–1999', en: 'Dukagjin Operational Zone · 1997–1999' },
      sacrifice: { sq: 'Luan Haradinaj (1997), Shkëlzen Haradinaj (1999) & Enver Haradinaj', en: 'Luan Haradinaj, Shkëlzen Haradinaj & Enver Haradinaj' },
      chronicle: {
        sq: 'Familja Haradinaj nga Gllogjani u vu e tëra në shërbim të Ushtrisë Çlirimtare të Kosovës që në ditët e para të armatosjes. Luan Haradinaj ra më 6 maj 1997 në kufirin shqiptaro-shqiptar teksa sillte armatim për UÇK-në. Më 24 mars 1998, në Betejën e Gllogjanit (Epopeja e Dukagjinit), kulla e familjes u kthye në bastion të pathyeshëm. Më 16 prill 1999, gjenerali Shkëlzen Haradinaj ra heroikisht në malet e Maznikut duke mbrojtur mijëra civilë të zhvendosur.',
        en: 'The Haradinaj family of Gllogjan committed fully to the KLA from its earliest days. Luan Haradinaj fell on 6 May 1997 bringing arms across the border. On 24 March 1998, the Battle of Gllogjan ignited the Dukagjin front. On 16 April 1999, Shkëlzen Haradinaj fell in the Maznik mountains shielding thousands of displaced civilians.',
      },
      liberationRole: {
        sq: 'Qëndresa e 24 marsit 1998 në Gllogjan hapi frontin e dytë të madh të UÇK-së pas Drenicës, duke organizuar mbrojtjen e mbarë Rrafshit të Dukagjinit deri në çlirimin e vendit.',
        en: 'The 24 March 1998 Battle of Gllogjan opened the KLA’s second major front after Drenica, defending the entire Dukagjin plain until liberation.',
      },
      legacy: {
        sq: '24 marsi shënohet çdo vit si Epopeja e Dukagjinit, ndërsa emrat e Luanit dhe Shkëlzenit simbolizojnë trimërinë dhe mbrojtjen e popullatës civile.',
        en: '24 March is commemorated yearly as the Epic of Dukagjin, honoring Luan and Shkëlzen’s bravery.',
      },
      keyDates: [
        { date: '06.05.1997', event: { sq: 'Rënia e Luan Haradinajt në Qafëmullar në mision furnizimi të UÇK-së.', en: 'Fall of Luan Haradinaj on a KLA supply mission.' } },
        { date: '24.03.1998', event: { sq: 'Epopeja e Dukagjinit — beteja frontale në Gllogjan.', en: 'Epic of Dukagjin — frontal battle in Gllogjan.' } },
        { date: '16.04.1999', event: { sq: 'Rënia e Shkëlzen Haradinajt duke mbrojtur civilët në Maznik.', en: 'Fall of Shkëlzen Haradinaj defending civilians in Maznik.' } },
      ],
    },
  },
  {
    id: 'meha',
    name: 'Familja Meha',
    place: 'Prekaz i Epërm, Skënderaj',
    body: {
      sq: 'Më 13 maj 1981 Tahiri dhe babai i tij Nebihu qëndruan deri në fishekun e fundit në kullën e rrethuar — shkëndija që frymëzoi themeluesit e UÇK-së.',
      en: 'On 13 May 1981 Tahir and his father Nebih held out to the last bullet in their besieged tower — the spark that inspired the KLA’s founders.',
    },
    members: ['nebih-meha', 'tahir-meha'],
    source: 'https://en.wikipedia.org/wiki/Tahir_Meha',
    dossier: {
      era: { sq: 'Pararendësit e Armatosur · 13 Maj 1981', en: 'Armed Forerunners · 13 May 1981' },
      sacrifice: { sq: 'Nebih Meha & Tahir Meha (babë e bir)', en: 'Nebih Meha & Tahir Meha (father and son)' },
      chronicle: {
        sq: 'Në kulmin e shtypjes pas demonstratave të pranverës së vitit 1981, njësitë speciale jugosllave me blindë rrethuan kullën e Nebih dhe Tahir Mehës në Prekaz. Për orë të tëra, babë e bir refuzuan nënshtrimin dhe luftuan me një vendosmëri që tronditi mbarë regjimin jugosllav.',
        en: 'At the height of repression following the 1981 protests, Yugoslav armored special units surrounded Nebih and Tahir Meha’s tower in Prekaz. For hours, father and son refused subjugation and fought with a resolve that shook the regime.',
      },
      liberationRole: {
        sq: 'Qëndresa e Tahir dhe Nebih Mehës dëshmoi se shqiptarët nuk dorëzohen para dhunës — ajo u bë frymëzim i drejtpërdrejtë për Adem Jasharin dhe brezin që formoi UÇK-në.',
        en: 'Their stand proved Albanians would not bow to violence, directly inspiring Adem Jashari and the generation that founded the KLA.',
      },
      legacy: {
        sq: 'Emri i Tahir e Nebih Mehës jeton në këngë, rrugë e shkolla si rrënja e parë e rezistencës së armatosur moderne në Drenicë.',
        en: 'Their names live on across schools, streets, and memory as the root of modern armed resistance in Drenica.',
      },
      keyDates: [
        { date: '13.05.1981', event: { sq: 'Beteja e Kullës së Mehajve në Prekaz — rënia e Nebihut dhe Tahirit.', en: 'Battle of the Meha Tower in Prekaz.' } },
      ],
    },
  },
  {
    id: 'gervalla',
    name: 'Familja Gërvalla',
    place: 'Dubovik, Deçan',
    body: {
      sq: 'Vëllezërit Jusuf dhe Bardhosh Gërvalla, bashkë me Kadri Zekën, u vranë në mërgim më 17 janar 1982. Ata hodhën themelet politike dhe ideore të UÇK-së.',
      en: 'Brothers Jusuf and Bardhosh Gërvalla, alongside Kadri Zeka, were assassinated in exile on 17 January 1982. They laid the political and ideological foundations of the KLA.',
    },
    members: ['jusuf-gervalla', 'bardhosh-gervalla', 'kadri-zeka'],
    source: 'https://en.wikipedia.org/wiki/Jusuf_G%C3%ABrvalla',
    dossier: {
      era: { sq: 'Themelet Ideore të Lirisë · 1982', en: 'Ideological Foundations of Freedom · 1982' },
      sacrifice: { sq: 'Jusuf Gërvalla, Bardhosh Gërvalla & Kadri Zeka', en: 'Jusuf Gërvalla, Bardhosh Gërvalla & Kadri Zeka' },
      chronicle: {
        sq: 'Poet, gazetar, muzikant dhe veprimtar i palodhur, Jusuf Gërvalla së bashku me vëllanë Bardhoshin dhe bashkëveprimtarin Kadri Zeka bashkuan lëvizjen kombëtare shqiptare në mërgim në Lëvizjen Popullore të Kosovës (LPK). Më 17 janar 1982, agjentët e shërbimit sekret jugosllav (UDB) i vranë në pritë në Untergruppenbach të Gjermanisë, pikërisht natën kur kishin arritur bashkimin e organizatave çlirimtare.',
        en: 'Poet, journalist, and activist Jusuf Gërvalla, with his brother Bardhosh and Kadri Zeka, united the Albanian national movement in exile. On 17 January 1982, Yugoslav secret service agents assassinated them in Germany on the very night they unified the liberation organizations.',
      },
      liberationRole: {
        sq: 'Nga bashkimi që organizuan Jusufi, Bardhoshi dhe Kadriu lindi LPK-ja — struktura politike që një dekadë më vonë themeloi dhe mbështeti Ushtrinë Çlirimtare të Kosovës (UÇK).',
        en: 'The movement they united became the LPK — the political structure that a decade later founded and sustained the Kosovo Liberation Army.',
      },
      legacy: {
        sq: 'Kulla e Gërvallajve në Dubovik dhe vargjet e Jusufit mbeten simbol i intelektualit që vuri penën dhe jetën në shërbim të lirisë.',
        en: 'The Gërvalla Tower in Dubovik and Jusuf’s writings remain symbols of intellectuals who gave everything for freedom.',
      },
      keyDates: [
        { date: '17.01.1982', event: { sq: 'Atentati në Untergruppenbach (Gjermani) — rënia e Jusufit, Bardhoshit dhe Kadri Zekës.', en: 'Assassination in Untergruppenbach, Germany.' } },
      ],
    },
  },
  {
    id: 'fazliu',
    name: 'Familja Fazliu',
    place: 'Llaushë, Podujevë',
    body: {
      sq: 'Fahriu ra në Prishtinë më 1989; nëntë vjet më vonë, në maj 1998, ra edhe vëllai i tij Bahriu — dy breza të një familjeje të pandarë nga ideali i lirisë.',
      en: 'Fahri fell in Pristina in 1989; nine years later, in May 1998, his brother Bahri also fell — one family inseparable from the ideal of freedom.',
    },
    members: ['fahri-fazliu', 'bahri-fazliu'],
    source: 'https://en.wikipedia.org/wiki/Bahri_Fazliu',
    dossier: {
      era: { sq: 'Qëndresa e Llapit · 1989–1998', en: 'Resistance of Llap · 1989–1998' },
      sacrifice: { sq: 'Fahri Fazliu (1989) & Bahri Fazliu — Gzimi (1998)', en: 'Fahri Fazliu (1989) & Bahri Fazliu (1998)' },
      chronicle: {
        sq: 'Më 2 nëntor 1989, Fahri Fazliu dhe Afrim Zhitia luftuan me orë të tëra në Bregun e Diellit në Prishtinë kundër forcave policore serbe, duke u bërë dëshmorët e parë të rezistencës së armatosur urbane. Nëntë vjet më vonë, më 7 maj 1998, vëllai i tij Bahri Fazliu ("Gzimi"), kryeredaktor i gazetës çlirimtare "Çlirimi" dhe luftëtar i UÇK-së, ra në Bogiqe në trekëndëshin kufitar Kosovë–Shqipëri–Mal i Zi.',
        en: 'On 2 November 1989, Fahri Fazliu and Afrim Zhitia fought Serbian police for hours in Pristina’s Bregu i Diellit. Nine years later, on 7 May 1998, his brother Bahri Fazliu, editor of the underground newspaper "Çlirimi" and KLA fighter, fell at Bogiqe.',
      },
      liberationRole: {
        sq: 'Vëllezërit Fazliu lidhën rezistencën ilegale të viteve ’80 me luftën e hapur të UÇK-së, duke kombinuar fjalën e lirë të shtypit ilegal me pushkën e çlirimit.',
        en: 'The Fazliu brothers bridged the 1980s underground resistance with the open KLA war, uniting the free press with armed liberation.',
      },
      legacy: {
        sq: 'Të dy vëllezërit janë shpallur "Heronj të Kosovës" dhe prehen së bashku si shembull i besnikërisë ndaj atdheut.',
        en: 'Both brothers were declared "Heroes of Kosovo" and rest together as emblems of devotion.',
      },
      keyDates: [
        { date: '02.11.1989', event: { sq: 'Rënia heroike e Fahri Fazliut dhe Afrim Zhitisë në Prishtinë.', en: 'Heroic fall of Fahri Fazliu and Afrim Zhitia in Pristina.' } },
        { date: '07.05.1998', event: { sq: 'Rënia e Bahri Fazliut në Bogiqe.', en: 'Fall of Bahri Fazliu at Bogiqe.' } },
      ],
    },
  },
  {
    id: 'pajaziti',
    name: 'Familja Pajaziti',
    place: 'Orllan, Podujevë',
    body: {
      sq: 'Familja e Zahir Pajazitit, komandantit të parë të rënë të UÇK-së. Shtëpia e tyre në Orllan ishte bazë logjistike dhe strehë e bërthamave të para çlirimtare.',
      en: 'The family of Zahir Pajaziti, the first fallen commander of the KLA. Their home in Orllan was a logistics base and shelter for the earliest liberation units.',
    },
    members: ['zahir-pajaziti'],
    source: 'https://en.wikipedia.org/wiki/Zahir_Pajaziti',
    dossier: {
      era: { sq: 'Themeluesit e UÇK-së · 31 Janar 1997', en: 'Founders of the KLA · 31 January 1997' },
      sacrifice: { sq: 'Zahir Pajaziti — Hero i Kosovës (bashkë me Hakif Zejnullahun & Edmond Hoxhën)', en: 'Zahir Pajaziti — Hero of Kosovo' },
      chronicle: {
        sq: 'Shtëpia e familjes Pajaziti në Orllan të Llapit u bë një nga pikat e para të organizimit ushtarak të Ushtrisë Çlirimtare të Kosovës. Zahir Pajaziti, një nga komandantët më strategjikë të bërthamave të para, koordinoi aksionet e para kundër aparatit represiv serb. Më 31 janar 1997, në Pestovë të Vushtrrisë, ai ra në pritë bashkë me Hakif Zejnullahun dhe Edmond Hoxhën.',
        en: 'The Pajaziti home in Orllan was among the very first military hubs of the KLA. Commander Zahir Pajaziti coordinated early operations against the repressive Serbian apparatus before falling in an ambush in Pestovë on 31 January 1997 alongside Hakif Zejnullahu and Edmond Hoxha.',
      },
      liberationRole: {
        sq: 'Rënia e Zahir Pajazitit, Hakif Zejnullahut dhe Edmond Hoxhës më 31 janar 1997 i tregoi mbarë Kosovës se Ushtria Çlirimtare e Kosovës tashmë ekzistonte dhe vepronte në terren.',
        en: 'Their fall on 31 January 1997 signaled across Kosovo that the KLA was already organized and active on the ground.',
      },
      legacy: {
        sq: 'Sheshi qendror i Prishtinës mban emrin dhe shtatoren e Zahir Pajazitit — zemra e kryeqytetit të lirë.',
        en: 'Pristina’s central square bears Zahir Pajaziti’s name and monument — the heart of the free capital.',
      },
      keyDates: [
        { date: '31.01.1997', event: { sq: 'Rënia e Zahir Pajazitit, Hakif Zejnullahut dhe Edmond Hoxhës në Pestovë.', en: 'Fall of Zahir Pajaziti, Hakif Zejnullahu and Edmond Hoxha in Pestovë.' } },
      ],
    },
  },
  {
    id: 'ramadani',
    name: 'Familja Ramadani',
    place: 'Zhegër, Gjilan',
    body: {
      sq: 'Familja e Agim Ramadanit «Katana», strategut dhe piktorit që theu kufirin shqiptaro-shqiptar në Kosharë — një nga fitoret më të lavdishme të UÇK-së.',
      en: 'The family of Agim Ramadani “Katana”, the strategist and artist who broke the Albanian-Albanian border at Koshare — one of the KLA’s greatest victories.',
    },
    members: ['agim-ramadani'],
    source: 'https://en.wikipedia.org/wiki/Agim_Ramadani',
    dossier: {
      era: { sq: 'Beteja e Koshares · Prill 1999', en: 'Battle of Koshare · April 1999' },
      sacrifice: { sq: 'Agim Ramadani «Katana» — Hero i Kosovës', en: 'Agim Ramadani “Katana” — Hero of Kosovo' },
      chronicle: {
        sq: 'Oficer me arsimim të lartë ushtarak, poet dhe piktor i talentuar, Agim Ramadani la jetën e qetë në Zvicër me familjen për t’iu bashkuar luftës çlirimtare. Si kryeshef i shtabit të Brigadës 138, ai hartoi planin ushtarak të Operacionit "Shigjeta" dhe më 9 prill 1999 udhëhoqi thyerjen historike të kufirit të vendosur padrejtësisht më 1913. Ra heroikisht më 11 prill 1999 në Rrasë të Koshares.',
        en: 'A trained military officer, poet, and painter, Agim Ramadani left a peaceful life in Switzerland to join the liberation war. Leading the 138th Brigade’s planning, he spearheaded the historic 9 April 1999 breakthrough of the border at Koshare before falling heroically on 11 April 1999.',
      },
      liberationRole: {
        sq: 'Thyerja e kufirit në Kosharë u dha zemër qindra mijëra shqiptarëve dhe hapi korridorin strategjik të furnizimit për UÇK-në në fazën finale të çlirimit.',
        en: 'Breaking the border at Koshare uplifted hundreds of thousands of Albanians and opened a decisive supply corridor in the war’s final phase.',
      },
      legacy: {
        sq: 'Brigada 138 mori emrin e tij, ndërsa Kompleksi Memorial i Koshares është simbol i bashkimit dhe fitores ushtarake të UÇK-së.',
        en: 'The 138th Brigade took his name, and the Koshare Memorial stands as a symbol of unity and victory.',
      },
      keyDates: [
        { date: '09.04.1999', event: { sq: 'Thyerja historike e kufirit shqiptaro-shqiptar në Kosharë.', en: 'Historic breaking of the border at Koshare.' } },
        { date: '11.04.1999', event: { sq: 'Rënia heroike e Agim Ramadanit «Katana» në Rrasë të Koshares.', en: 'Heroic fall of Agim Ramadani “Katana”.' } },
      ],
    },
  },
  {
    id: 'krasniqi',
    name: 'Familja Krasniqi',
    place: 'Çabiq, Klinë',
    body: {
      sq: 'Familja e Mujë Krasniqit «Kapuçi», komandantit të Brigadës 113. Bashkë me vëllanë Alinë dhe bashkëluftëtarët, e kthyen Drenicën dhe Pashtrikun në mburojë lirie.',
      en: 'The family of Mujë Krasniqi “Kapuçi”, commander of the 113th Brigade. With his brother Ali and comrades, they made Drenica and Pashtrik a shield of freedom.',
    },
    members: ['muje-krasniqi'],
    source: 'https://en.wikipedia.org/wiki/Muj%C3%AB_Krasniqi',
    dossier: {
      era: { sq: 'Brigada 113 & Pashtriku · 1998', en: '113th Brigade & Pashtrik · 1998' },
      sacrifice: { sq: 'Mujë Krasniqi «Kapuçi» & 41 bashkëluftëtarë në Pashtrik', en: 'Mujë Krasniqi “Kapuçi” & 41 comrades at Pashtrik' },
      chronicle: {
        sq: 'Mujë Krasniqi «Kapuçi» ishte një nga tre luftëtarët që më 28 nëntor 1997 dolën publikisht me uniformën e UÇK-së në Llaushë, duke njoftuar botën për Ushtrinë Çlirimtare të Kosovës. Si komandant i Brigadës 113, ai u plagos disa herë në beteja dhe u kthye sërish në front. Më 14 dhjetor 1998, në acar të egër dimri në Pashtrik, ai ra heroikisht bashkë me 41 bashkëluftëtarë duke sjellë armatim për Drenicën.',
        en: 'Mujë Krasniqi “Kapuçi” was one of the three fighters who appeared publicly in KLA uniform on 28 November 1997 in Llaushë. As commander of the 113th Brigade, he returned to the front despite wounds, falling heroically on 14 December 1998 at Pashtrik alongside 41 comrades.',
      },
      liberationRole: {
        sq: 'Dalja e parë publike e UÇK-së në Llaushë dhe udhëheqja e Brigadës 113 e kthyen Mujë Krasniqin në ikonë të disiplinës, guximit dhe sakrificës ushtarake.',
        en: 'The KLA’s first public appearance in Llaushë and his command of the 113th Brigade made Mujë Krasniqi an icon of courage.',
      },
      legacy: {
        sq: '14 dhjetori kujtohet çdo vit në mbarë Kosovën si dita e 42 dëshmorëve të Pashtrikut, me Komandant Kapuçin në ballë.',
        en: '14 December is commemorated across Kosovo honoring the 42 martyrs of Pashtrik led by Commander Kapuçi.',
      },
      keyDates: [
        { date: '28.11.1997', event: { sq: 'Dalja e parë publike e UÇK-së në Llaushë (me Rexhep Selimin dhe Daut Haradinajn).', en: 'First public appearance of the KLA in Llaushë.' } },
        { date: '14.12.1998', event: { sq: 'Rënia heroike e Mujë Krasniqit dhe 41 bashkëluftëtarëve në Pashtrik.', en: 'Heroic fall of Mujë Krasniqi and 41 comrades at Pashtrik.' } },
      ],
    },
  },
];

/** The case that the UÇK fought a war of liberation — each point a fact with its source. */
export interface Point { title: L; body: L; source: string; sourceLabel: string }

export const LIBERATION_POINTS: readonly Point[] = [
  { title: { sq: 'Pas një dekade rezistence paqësore', en: 'After a decade of peaceful resistance' },
    body: { sq: 'Pasi autonomia e Kosovës u shfuqizua më 1989, shqiptarët zgjodhën rezistencën paqësore: institucione paralele, shkolla në shtëpi, zgjedhje të lira. Dhuna e shtetit vetëm u shtua. UÇK-ja doli nga ky realitet — për të mbrojtur familjet, tokën dhe të drejtën për të jetuar të lirë.', en: 'After Kosovo’s autonomy was abolished in 1989, Albanians chose peaceful resistance: parallel institutions, home schooling, free elections. State violence only grew. The KLA came out of that reality — to protect families, land and the right to live free.' },
    source: 'https://en.wikipedia.org/wiki/Kosovo_Liberation_Army', sourceLabel: 'Kosovo Liberation Army' },
  { title: { sq: 'Etiketa "terroriste" u tërhoq nga vetë diplomacia', en: 'Diplomacy itself dropped the "terrorist" label' },
    body: { sq: 'Në shkurt 1998 i dërguari amerikan Robert Gelbard e quajti UÇK-në grup terrorist. Brenda pak muajve, diplomatët amerikanë dhe evropianë po takonin komandantët e UÇK-së dhe e trajtonin si palë në bisedime.', en: 'In February 1998 the US envoy Robert Gelbard called the KLA a terrorist group. Within months American and European diplomats were meeting KLA commanders and treating the KLA as a party to talks.' },
    source: 'https://en.wikipedia.org/wiki/Robert_S._Gelbard', sourceLabel: 'Robert S. Gelbard' },
  { title: { sq: 'Palë në Rambuje', en: 'A party at Rambouillet' },
    body: { sq: 'Në bisedimet e Rambujesë (shkurt–mars 1999) delegacioni i Kosovës, me përfaqësues të UÇK-së, nënshkroi marrëveshjen e paqes më 18 mars 1999. Delegacioni jugosllav refuzoi.', en: 'At the Rambouillet talks (February–March 1999) the Kosovo delegation, including KLA representatives, signed the peace accord on 18 March 1999. The Yugoslav delegation refused.' },
    source: 'https://en.wikipedia.org/wiki/Rambouillet_Agreement', sourceLabel: 'Rambouillet Agreement' },
  { title: { sq: 'Gjykata ndërkombëtare: konflikt i armatosur, jo "aksion antiterror"', en: 'An international court: armed conflict, not "counter-terrorism"' },
    body: { sq: 'Tribunali i Hagës (ICTY), në çështjen Limaj e të tjerë (30 nëntor 2005), e trajtoi luftën në Kosovë si konflikt të armatosur ndërmjet forcave serbe dhe UÇK-së si forcë e organizuar — pra sipas ligjeve të luftës. Limaj dhe Musliu u shpallën të pafajshëm.', en: 'The Hague Tribunal (ICTY), in Limaj et al. (30 November 2005), treated the war in Kosovo as an armed conflict between Serbian forces and the KLA as an organised force — under the laws of war. Limaj and Musliu were acquitted.' },
    source: 'https://www.icty.org/en/case/limaj', sourceLabel: 'ICTY — Limaj et al.' },
  { title: { sq: 'Çarmatosje e nënshkruar me NATO-n', en: 'Demilitarisation signed with NATO' },
    body: { sq: 'Më 21 qershor 1999 UÇK-ja nënshkroi me KFOR-in marrëveshjen e çarmatosjes dhe transformimit. Më 21 shtator 1999 NATO konfirmoi se UÇK-ja i kishte përmbushur detyrimet; ajo u shndërrua në Trupat Mbrojtëse të Kosovës.', en: 'On 21 June 1999 the KLA signed the demilitarisation and transformation undertaking with KFOR. On 21 September 1999 NATO confirmed it had complied; it became the Kosovo Protection Corps.' },
    source: 'https://www.nato.int/docu/pr/1999/p99-125e.htm', sourceLabel: 'NATO, 21.09.1999' },
  { title: { sq: 'Përgjegjësia është individuale', en: 'Responsibility is individual' },
    body: { sq: 'Gjykatat ndërkombëtare kanë gjykuar raste individuale, siç bëhet pas çdo lufte dhe për çdo palë. Asnjë gjykatë ndërkombëtare nuk e ka cilësuar UÇK-në organizatë terroriste. Lufta e saj ishte për çlirim.', en: 'International courts have tried individual cases, as after every war and for every side. No international court has classed the KLA as a terrorist organisation. Its war was one of liberation.' },
    source: 'https://www.icty.org/en/case/limaj', sourceLabel: 'ICTY' },
];

/* ── Turizmi ─────────────────────────────────────────────────────────────── */

export type PlaceKind = 'natyre' | 'histori' | 'kujtese';

export interface Place { id: string; name: string; municipality: string; kind: PlaceKind; icon: string; hue: number; body: L; tip?: L }

export const PLACE_KINDS: Record<PlaceKind, L> = {
  natyre: { sq: 'Natyrë', en: 'Nature' },
  histori: { sq: 'Histori & kulturë', en: 'History & culture' },
  kujtese: { sq: 'Kujtesë', en: 'Remembrance' },
};

export const PLACES: readonly Place[] = [
  { id: 'prizren', name: 'Prizreni historik', municipality: 'Prizren', kind: 'histori', icon: 'Landmark', hue: 28,
    body: { sq: 'Ura e Gurit, Shadërvani, Kalaja mbi qytet dhe Kompleksi i Lidhjes Shqiptare të Prizrenit (1878). Qyteti më i ruajtur osman i Kosovës.', en: 'The Stone Bridge, Shadërvan square, the fortress above town and the League of Prizren complex (1878). Kosovo’s best-preserved Ottoman town.' },
    tip: { sq: 'Dokufest në gusht', en: 'Dokufest in August' } },
  { id: 'rugova', name: 'Gryka e Rugovës', municipality: 'Pejë', kind: 'natyre', icon: 'Mountain', hue: 150,
    body: { sq: 'Kanion i thellë me shkëmbinj vertikalë, via ferrata, zip-line dhe shtigje drejt Bjeshkëve të Nemuna.', en: 'A deep gorge with sheer cliffs, via ferrata, zip-line and trails into the Accursed Mountains.' },
    tip: { sq: 'Maj–tetor', en: 'May–October' } },
  { id: 'bjeshket', name: 'Bjeshkët e Nemuna', municipality: 'Pejë · Deçan · Junik', kind: 'natyre', icon: 'TreePine', hue: 120,
    body: { sq: 'Park kombëtar me liqene akullnajore dhe majën Gjeravica, më e larta në Kosovë.', en: 'A national park with glacial lakes and Gjeravica, Kosovo’s highest peak.' } },
  { id: 'mirusha', name: 'Ujëvarat e Mirushës', municipality: 'Malishevë · Klinë', kind: 'natyre', icon: 'Waves', hue: 190,
    body: { sq: 'Një varg ujëvarash dhe liqenesh të vegjël në kanionin e lumit Mirusha.', en: 'A chain of waterfalls and small lakes in the Mirusha river canyon.' },
    tip: { sq: 'Verë', en: 'Summer' } },
  { id: 'radavc', name: 'Burimi i Drinit të Bardhë & Shpella e Radavcit', municipality: 'Pejë', kind: 'natyre', icon: 'Droplets', hue: 200,
    body: { sq: 'Burimi i lumit del nga shkëmbi me një ujëvarë; pranë tij shpella me stalaktite.', en: 'The river springs from the rock as a waterfall; beside it a cave of stalactites.' } },
  { id: 'sharri', name: 'Malet e Sharrit & Brezovica', municipality: 'Shtërpcë · Prizren', kind: 'natyre', icon: 'Snowflake', hue: 210,
    body: { sq: 'Park kombëtar dhe qendra kryesore e skijimit në Kosovë; shtigje alpine në verë.', en: 'A national park and Kosovo’s main ski centre; alpine trails in summer.' },
    tip: { sq: 'Ski: dhjetor–mars', en: 'Ski: December–March' } },
  { id: 'gadime', name: 'Shpella e Gadimes', municipality: 'Lipjan', kind: 'natyre', icon: 'Gem', hue: 260,
    body: { sq: 'Shpellë mermeri me formacione kristalore të rralla, e hapur për vizitorë.', en: 'A marble cave with rare crystal formations, open to visitors.' } },
  { id: 'germia', name: 'Parku i Gërmisë', municipality: 'Prishtinë', kind: 'natyre', icon: 'Trees', hue: 135,
    body: { sq: 'Pyll i madh në skaj të kryeqytetit: shtigje, liqen dhe pishinë verore.', en: 'A large forest on the edge of the capital: trails, a lake and a summer pool.' } },
  { id: 'batllava', name: 'Liqeni i Batllavës', municipality: 'Podujevë', kind: 'natyre', icon: 'Sailboat', hue: 185,
    body: { sq: 'Liqen artificial mes kodrave, vend i preferuar për fundjavë.', en: 'A reservoir among the hills, a favourite weekend spot.' } },
  { id: 'ulpiana', name: 'Ulpiana', municipality: 'Graçanicë', kind: 'histori', icon: 'Columns3', hue: 35,
    body: { sq: 'Qytet antik dardan e romak, me gërmime arkeologjike të hapura.', en: 'An ancient Dardanian and Roman city with open excavations.' } },
  { id: 'novoberde', name: 'Kalaja e Novobërdës (Artana)', municipality: 'Novobërdë', kind: 'histori', icon: 'Castle', hue: 20,
    body: { sq: 'Fortesë mesjetare mbi qytetin e dikurshëm minerar, një nga më të rëndësishmit e Ballkanit.', en: 'A medieval fortress above a once-great mining town of the Balkans.' } },
  { id: 'gjakova', name: 'Çarshia e Madhe e Gjakovës', municipality: 'Gjakovë', kind: 'histori', icon: 'Store', hue: 40,
    body: { sq: 'Pazari i vjetër me zejtarë, xhaminë e Hadumit dhe Urën e Terzive afër qytetit.', en: 'The old bazaar of craftsmen, the Hadum mosque and the Tailors’ Bridge nearby.' } },
  { id: 'kullat', name: 'Kullat e Dukagjinit', municipality: 'Junik · Deçan', kind: 'histori', icon: 'House', hue: 30,
    body: { sq: 'Kullat prej guri të arkitekturës tradicionale shqiptare, disa të restauruara për vizitorë.', en: 'Stone tower-houses of traditional Albanian architecture, some restored for visitors.' } },
  { id: 'unesco', name: 'Monumentet mesjetare (UNESCO)', municipality: 'Deçan · Pejë · Prizren', kind: 'histori', icon: 'Church', hue: 300,
    body: { sq: 'Manastiri i Deçanit, Patrikana e Pejës dhe kisha të tjera mesjetare — trashëgimi botërore në Kosovë.', en: 'Dečani Monastery, the Patriarchate of Peć and other medieval churches — world heritage in Kosovo.' } },
  { id: 'prishtina', name: 'Prishtina e re', municipality: 'Prishtinë', kind: 'histori', icon: 'Building2', hue: 225,
    body: { sq: 'Monumenti NEWBORN, Biblioteka Kombëtare, Sheshi Skënderbeu dhe kafenetë e Bulevardit Nënë Tereza.', en: 'The NEWBORN monument, the National Library, Skanderbeg Square and the cafés of Mother Teresa Boulevard.' } },
  { id: 'prekaz', name: 'Kompleksi Memorial "Adem Jashari"', municipality: 'Skënderaj', kind: 'kujtese', icon: 'Flame', hue: 0,
    body: { sq: 'Shtëpitë e shkatërruara të familjes Jashari dhe varrezat e tyre — vendi më i vizituar i kujtesës kombëtare.', en: 'The ruined homes of the Jashari family and their graves — the most visited place of national remembrance.' },
    tip: { sq: '5–7 mars: Epopeja e UÇK-së', en: '5–7 March: KLA Epic' } },
  { id: 'koshare', name: 'Kosharja', municipality: 'Gjakovë', kind: 'kujtese', icon: 'Flag', hue: 350,
    body: { sq: 'Vendi i Betejës së Kosharës në kufi me Shqipërinë, ku ranë Agim Ramadani, Sali Çekaj e shumë të tjerë.', en: 'The Košare battlefield on the Albanian border, where Agim Ramadani, Sali Çekaj and many others fell.' } },
  { id: 'arinjte', name: 'Strehimorja e Ariut', municipality: 'Prishtinë (Mramor)', kind: 'natyre', icon: 'PawPrint', hue: 95,
    body: { sq: 'Arinj të shpëtuar nga robëria jetojnë të lirë pranë liqeneve të Mramorit.', en: 'Bears rescued from captivity live freely by the Mramor lakes.' } },
  { id: 'gazivoda', name: 'Liqeni i Gazivodës', municipality: 'Zubin Potok', kind: 'natyre', icon: 'Waves', hue: 200,
    body: { sq: 'Liqen artificial në lumin Ibër, ndër më të mëdhenjtë në Kosovë, mes kodrave të gjelbra të veriut; ujë i pastër, pamje të gjera dhe qetësi larg qyteteve.', en: 'An artificial lake on the Ibar river, one of the largest in Kosovo, set among the green hills of the north: clear water, wide views and calm away from the cities.' } },
  { id: 'badovc', name: 'Liqeni i Badovcit', municipality: 'Prishtinë', kind: 'natyre', icon: 'Waves', hue: 195,
    body: { sq: 'Rezervuar në lumin e Prishtinës që furnizon kryeqytetin me ujë, i rrethuar nga kodra pyjore; vend i qetë për shëtitje, vetëm disa kilometra nga qendra.', en: 'A reservoir that supplies the capital with water, ringed by wooded hills; a quiet place for a walk only a few kilometres from the centre.' } },
  { id: 'gjeravica', name: 'Gjeravica dhe liqenet e Deçanit', municipality: 'Deçan · Pejë', kind: 'natyre', icon: 'Mountain', hue: 160,
    body: { sq: 'Maja më e lartë e Kosovës (2 656 m) në Bjeshkët e Nemuna, me liqene akullnajore e përrenj që zbresin nga shpatet. Për ecje malore në verë, me udhërrëfyes.', en: 'The highest peak in Kosovo (2,656 m) in the Accursed Mountains, with glacial lakes and streams running off its slopes. For summer hikes, ideally with a guide.' } },
  { id: 'kalaja-prizrenit', name: 'Kalaja e Prizrenit', municipality: 'Prizren', kind: 'histori', icon: 'Castle', hue: 35,
    body: { sq: 'Kalaja ngrihet mbi qytetin e vjetër dhe ka pamjen më të mirë mbi Prizrenin, Lumbardhin dhe Malet e Sharrit.', en: 'The fortress rises above the old town and gives the best view over Prizren, the Lumbardh and the Sharr Mountains.' } },
  { id: 'xhamia-hadumit', name: 'Xhamia e Hadumit', municipality: 'Gjakovë', kind: 'histori', icon: 'Landmark', hue: 40,
    body: { sq: 'Ndër monumentet më të vjetra të Gjakovës, e ndërtuar në fund të shekullit XVI, me kupolë dhe kolonadë gurësh; qëndron pranë Çarshisë së Madhe.', en: 'One of Gjakova’s oldest monuments, built in the late sixteenth century, with a dome and a stone colonnade; it stands beside the Great Bazaar.' } },
  { id: 'muzeu-kombetar', name: 'Muzeu i Kosovës', municipality: 'Prishtinë', kind: 'histori', icon: 'Building2', hue: 38,
    body: { sq: 'Ndërtesë historike në qendër të Prishtinës me koleksione arkeologjike e etnologjike; një vend i mirë për të parë mijëvjeçarët e Kosovës në një vizitë.', en: 'A historic building in central Pristina with archaeological and ethnological collections; a good place to see Kosovo’s millennia in one visit.' } },
  { id: 'kulla-sahatit', name: 'Kulla e Sahatit', municipality: 'Prishtinë', kind: 'histori', icon: 'Landmark', hue: 25,
    body: { sq: 'Kulla me tulla të kuqe me sahat, simbol i qendrës së vjetër të Prishtinës; në qendër të Prishtinës, mes rrugëve të shtruara për këmbësorë.', en: 'The red-brick clock tower, a symbol of Pristina’s old centre; it stands in the centre of Pristina among pedestrian streets.' } },
  { id: 'katedralja', name: 'Katedralja «Shën Nënë Tereza»', municipality: 'Prishtinë', kind: 'histori', icon: 'Church', hue: 215,
    body: { sq: 'Katedralja katolike e Prishtinës, e shenjtëruar më 2010, në bulevardin që mban emrin e Nënë Terezës; kambanorja e saj shihet nga gjithë qyteti.', en: 'Pristina’s Catholic cathedral, consecrated in 2010, on the boulevard named for Mother Teresa; its bell tower can be seen from across the city.' } },
  { id: 'biblioteka', name: 'Biblioteka Kombëtare e Kosovës', municipality: 'Prishtinë', kind: 'histori', icon: 'Building2', hue: 20,
    body: { sq: 'Ndërtesa me kupola dhe rrjetë metalike në fasadë, e njohur në botë për arkitekturën e saj, hapur më 1982; simbol arkitekturor i Prishtinës.', en: 'The domed building with a metal-mesh façade, known worldwide for its architecture, opened in 1982; an architectural symbol of Pristina.' } },
  { id: 'kalaja-kacanikut', name: 'Kalaja e Kaçanikut', municipality: 'Kaçanik', kind: 'histori', icon: 'Castle', hue: 30,
    body: { sq: 'Rrënojat e kalasë së vjetër në Kaçanik, mbi rrugën që hyn në Kosovë nga jugu; vend i shkurtër për ndalesë gjatë rrugës për në Shkup.', en: 'The ruins of the old fortress at Kaçanik, above the road that enters Kosovo from the south; a short stop on the way to Skopje.' } },
];

/** "1955-11-28" → "28.11.1955"; "1971" stays; empty → "—". */
export function formatMemorialDate(value?: string): string {
  if (!value) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : value;
}

/** Age at death when both dates are full dates; null otherwise. */
export function ageAtDeath(born?: string, died?: string): number | null {
  const b = born && /^\d{4}-\d{2}-\d{2}$/.test(born) ? new Date(born) : null;
  const d = died && /^\d{4}-\d{2}-\d{2}$/.test(died) ? new Date(died) : null;
  if (!b || !d) return null;
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) age -= 1;
  return age;
}
