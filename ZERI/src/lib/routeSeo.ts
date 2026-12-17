/**
 * Single source of truth for the SEO of all public, crawlable routes.
 *
 * Every title is unique and kept <= 60 characters (including " — Zëri Qytetarëve")
 * so search snippets and SEO audits never truncate or flag duplicates.
 */

export const SITE_URL = 'https://zeriqytetarve.com';
export const SITE_BRAND = 'Zëri Qytetarëve';

/** Homepage title (51 chars, strictly within 30..60 char SEO sweet spot). */
export const HOME_TITLE = 'Raportime Qytetare & Transparencë — Zëri Qytetarëve';
export const HOME_DESCRIPTION =
  'Raportoni çështjet në 38 komunat e Kosovës, ndiqni zgjidhjen me Track ID, votoni në sondazhe dhe lexoni lajme të verifikuara.';

export interface PublicRouteSeo {
  /** Router path, no language prefix, no trailing slash. */
  path: string;
  /** Short page name; documentTitleFor() appends " — Zëri Qytetarëve" (total <= 60 chars). */
  title: string;
  description: string;
  /** Visible H1 heading of the static summary. */
  h1: string;
  /** Direct answer-first summary describing what the page offers and for whom. */
  intro: string;
  /** Optional parent breadcrumb for nested chapters. */
  parent?: { path: string; label: string };
  /** Whether to include in sitemap.xml (aliases like /idea stay false to avoid duplicate canonicals). */
  inSitemap?: boolean;
}

export const PUBLIC_ROUTES: readonly PublicRouteSeo[] = [
  {
    path: '/pulsi',
    title: 'Pulsi Qytetar Live & 38 Komunat',
    description: 'Radari në kohë reale i raportimeve qytetare, pasaporta e angazhimit dhe renditja e 38 komunave të Kosovës.',
    h1: 'Pulsi Qytetar Live dhe Indeksi i 38 Komunave',
    intro: 'Pulsi Qytetar Live shfaq në kohë reale dëshmitë e verifikuara nga terreni, shkallën e zgjidhjes së problemeve dhe renditjen transparente të të 38 komunave të Republikës së Kosovës.',
  },
  {
    path: '/raporto',
    title: 'Raporto një Problem Komunal',
    description: 'Raportoni rrugë të dëmtuara, mbeturina, ndriçim ose ujë në komunën tuaj me foto dhe merrni kod gjurmimi Track ID.',
    h1: 'Raporto një problem në komunën tënde',
    intro: 'Qytetarët e Kosovës mund të raportojnë çdo problem publik në më pak se një minutë duke bashkangjitur fotografi, vendndodhjen në hartë dhe përshkrimin e rastit, pa pasur nevojë për llogari.',
  },
  {
    path: '/raportet-e-mia',
    title: 'Raportet e Mia & Ecuria Live',
    description: 'Shikoni të gjitha raportimet, sinjalizimet dhe kërkesat e dërguara nga pajisja ose llogaria juaj në katër faza të qarta.',
    h1: 'Raportet e mia dhe gjurmimi i dërgesave',
    intro: 'Kjo faqe ruan automatikisht çdo kod gjurmimi (ZQ, LJ, HC dhe DN) të dërguar nga pajisja ose llogaria juaj dhe tregon fazën aktuale të shqyrtimit dhe përgjigjen e institucionit.',
  },
  {
    path: '/trackid',
    title: 'Gjej Raportin me Kod Track ID',
    description: 'Kontrolloni statusin zyrtar, afatin ligjor dhe përgjigjen e komunës për çdo raportim përmes kodit Track ID.',
    h1: 'Gjurmimi i raportimit me Track ID',
    intro: 'Vendosni kodin unik Track ID ose skanoni fotografinë e dëshmisë për të parë menjëherë fazën e trajtimit, afatin e përgjigjes dhe dokumentimin e zgjidhjes.',
  },
  {
    path: '/lajme',
    title: 'Lajme të Verifikuara nga Kosova',
    description: 'Gazetari në interes publik, antikorrupsion, fakte me burime dhe njoftime zyrtare nga 38 komunat e Kosovës.',
    h1: 'Lajme të verifikuara dhe llogaridhënie publike',
    intro: 'Redaksia e Zërit të Qytetarëve publikon artikuj të verifikuar mbi shpenzimet publike, shërbimet komunale, infrastrukturën dhe luftimin e dezinformimit në Kosovë.',
  },
  {
    path: '/lajmero',
    title: 'Lajmëro Redaksinë Anonimisht',
    description: 'Dërgoni informacione, dokumente ose video të interesit publik te redaksia me mbrojtje të plotë të burimit.',
    h1: 'Sporteli i Redaksisë për Sinjalizim Publik',
    intro: 'Sinjalizoni raste të korrupsionit, keqpërdorimit të parasë publike ose propagandës në mënyrë 100% anonime, me fshirje automatike të metadatave dhe kod ndjekjeje LJ-ID.',
  },
  {
    path: '/harta',
    title: 'Harta Interaktive e Raporteve',
    description: 'Eksploroni hartën gjeografike të problemeve të raportuara dhe të zgjidhura në çdo lagje dhe komunë të Kosovës.',
    h1: 'Harta interaktive e raportimeve në Kosovë',
    intro: 'Harta gjeografike vizualizon çdo çështje të verifikuar qytetare sipas komunës, lagjes, kategorisë dhe shkallës së urgjencës në të gjithë territorin e Kosovës.',
  },
  {
    path: '/detailed-registry',
    title: 'Regjistri Publik i Raporteve',
    description: 'Kërkoni dhe filtroni bazën e hapur të raportimeve qytetare sipas komunës, kategorisë, urgjencës dhe statusit.',
    h1: 'Regjistri publik i raporteve qytetare',
    intro: 'Regjistri publik ofron qasje të plotë dhe transparente në të gjitha raportimet e miratuara, duke mundësuar filtrimin sipas 38 komunave, datës dhe përgjigjeve zyrtare.',
  },
  {
    path: '/transparenca',
    title: 'Qendra e Transparencës Publike',
    description: 'Të dhëna të hapura, përqindja e zgjidhjes dhe koha mesatare e reagimit institucional me eksport CSV dhe PDF.',
    h1: 'Qendra e Transparencës dhe Të Dhënave të Hapura',
    intro: 'Çdo tregues në Qendrën e Transparencës llogaritet mbi bazën reale të raportimeve, pa ekspozuar të dhëna personale, dhe mund të shkarkohet lirisht në format CSV ose PDF.',
  },
  {
    path: '/statistikat',
    title: 'Statistikat & Analitika Komunale',
    description: 'Analiza krahasuese, trendet mujore dhe performanca institucionale e komunave të Republikës së Kosovës.',
    h1: 'Statistikat dhe observatori i performancës komunale',
    intro: 'Observatori statistikor krahason vëllimin e raportimeve, kategoritë më problematike dhe efikasitetin e zgjidhjes ndërmjet komunave dhe drejtorive publike.',
  },
  {
    path: '/komunat',
    title: '38 Komunat e Republikës së Kosovës',
    description: 'Profili, raportimet aktive, stemat zyrtare dhe shërbimet publike për secilën nga 38 komunat e Kosovës.',
    h1: 'Drejtoria e 38 Komunave të Kosovës',
    intro: 'Zgjidhni komunën tuaj nga lista zyrtare e 38 komunave të Republikës së Kosovës për të ndjekur çështjet lokale, kontaktet dhe shkallën e përgjigjes institucionale.',
  },
  {
    path: '/sondazhet',
    title: 'Sondazhet & Votimi Qytetar',
    description: 'Shprehni mendimin tuaj me votë për prioritetet e komunës dhe çështjet e interesit publik në Kosovë.',
    h1: 'Sondazhet publike dhe vendimmarrja qytetare',
    intro: 'Sondazhet publike u japin qytetarëve mundësi të drejtpërdrejtë të votojnë mbi investimet, shërbimet komunale dhe politikat lokale me rezultate transparente në kohë reale.',
  },
  {
    path: '/Idea',
    title: 'Banka e Ideve Qytetare',
    description: 'Propozoni zgjidhje dhe ide zhvillimore për lagjen dhe komunën tuaj dhe mbështetni propozimet më të mira.',
    h1: 'Idetë dhe propozimet qytetare për komunat',
    intro: 'Banka e ideve mbledh propozime konkrete nga banorët për parqe, mobilitet, arsim, kulturë dhe digjitalizim, duke renditur nismat me më shumë mbështetje komunitare.',
  },
  {
    path: '/idea',
    title: 'Propozime & Ide për Komunën',
    description: 'Ndani idenë tuaj për përmirësimin e hapësirave publike dhe votoni nismat e komunitetit në Kosovë.',
    h1: 'Propozoni një ide për përmirësimin e komunës',
    intro: 'Paraqisni propozimin tuaj zhvillimor për komunën dhe ndiqni mbështetjen e bashkëqytetarëve drejt realizimit institucional.',
    inSitemap: false,
  },
  {
    path: '/projektet',
    title: 'Projektet Publike & Investimet',
    description: 'Ndiqni projektet kapitale, buxhetet, afatet dhe realizimin e punimeve publike në komunat e Kosovës.',
    h1: 'Projektet qytetare dhe investimet komunale',
    intro: 'Pasqyrë e strukturuar e projekteve publike dhe nismave komunitare me informacione mbi financimin, fazën e punimeve dhe ndikimin tek qytetarët.',
  },
  {
    path: '/sherbimet',
    title: 'Udhëzues i Shërbimeve Publike',
    description: 'Procedurat, dokumentet e nevojshme dhe udhëzimet praktike për shërbimet administrative dhe komunale në Kosovë.',
    h1: 'Shërbimet publike dhe udhëzuesit administrativë',
    intro: 'Gjeni udhëzime të qarta hap pas hapi për dokumentet e gjendjes civile, urbanizmit, tatimit në pronë, shërbimeve online në e-Kosova dhe ndërmarrjeve publike.',
  },
  {
    path: '/shendetesia',
    title: 'Regjistri Shëndetësor Publik',
    description: 'Raportoni mungesa të barnave esenciale, pritje ose nevoja urgjente në institucionet shëndetësore të Kosovës.',
    h1: 'Regjistri shëndetësor dhe solidariteti mjekësor',
    intro: 'Ky regjistër dokumenton sfidat në shëndetësinë publike dhe rastet mjekësore të verifikuara, me mbrojtje strikte të privatësisë së pacientëve sipas ligjit.',
  },
  {
    path: '/donacion',
    title: 'Ndihma Humanitare & Donacione',
    description: 'Kauza sociale dhe humanitare të verifikuara me kujdes për familjet në nevojë në mbarë Kosovën.',
    h1: 'Ndihma humanitare dhe kauzat e verifikuara',
    intro: 'Çdo thirrje për ndihmë sociale ose mjekësore kalon nëpër verifikim dokumentar para publikimit, në mënyrë që solidariteti i qytetarëve të shkojë drejtpërdrejt te familjet në nevojë.',
  },
  {
    path: '/kontakt-numrat',
    title: 'Numrat e Urgjencës & Komunave',
    description: 'Lista e verifikuar e numrave të urgjencës (112, 192, 193, 194), KEDS, KRU dhe 38 komunave të Kosovës.',
    h1: 'Numrat e urgjencës dhe kontaktet e institucioneve',
    intro: 'Lista e plotë dhe e kërkueshme e numrave telefonikë për policinë, zjarrfikësit, ndihmën e shpejtë, ujësjellësin, energjinë dhe sportelet e të 38 komunave.',
  },
  {
    path: '/partneret',
    title: 'Partneritet & Reklamim Komunal',
    description: 'Paketat e reklamimit me izolim në 38 komuna, specifikimet teknike Retina dhe bashkëpunimi institucional.',
    h1: 'Partnerët zyrtarë dhe hapësirat e reklamimit',
    intro: 'Bizneset, institucionet dhe organizatat mund të rezervojnë hapësira promovuese të izoluara sipas komunës me transparencë të plotë dhe konfirmim brenda 24 orëve.',
  },
  {
    path: '/zeri-qytetar',
    title: 'Misioni i Zërit të Qytetarëve',
    description: 'Tri shtyllat tona: raportimi komunal me Track ID, demokracia pjesëmarrëse dhe gazetaria kundër korrupsionit.',
    h1: 'Çka bën Zëri i Qytetarëve për Kosovën',
    intro: 'Një platformë e vetme qytetare që bashkon raportimin e problemeve të përditshme, votimin publik dhe gazetarinë e bazuar në fakte të verifikueshme.',
  },
  {
    path: '/ndihma',
    title: 'Qendra e Ndihmës & Pyetjet (FAQ)',
    description: 'Përgjigje të shpejta mbi raportimin anonim, përdorimin e kodit Track ID, mbrojtjen e të dhënave dhe verifikimin.',
    h1: 'Qendra e ndihmës dhe pyetjet e shpeshta',
    intro: 'Udhëzues praktik me pyetje dhe përgjigje të drejtpërdrejta për çdo funksion të platformës Zëri Qytetarëve.',
  },
  {
    path: '/kontakt',
    title: 'Kontaktoni Ekipin Zyrtar',
    description: 'Dërgoni pyetje, kërkesa institucionale, korrigjime faktike ose propozime bashkëpunimi te Zëri Qytetarëve.',
    h1: 'Kontaktoni ekipin e Zërit të Qytetarëve',
    intro: 'Na shkruani drejtpërdrejt për çështje teknike, bashkëpunim me komuna, media ose organizata të shoqërisë civile në Kosovë.',
  },
  {
    path: '/rreth-projektit',
    title: 'Rreth Projektit & Standardeve',
    description: 'Historia, parimet e pavarësisë editoriale dhe arkitektura e transparencës së platformës Zëri Qytetarëve.',
    h1: 'Rreth projektit Zëri Qytetarëve',
    intro: 'Zëri Qytetarëve u ndërtua për të forcuar llogaridhënien publike, transparencën komunale dhe pjesëmarrjen demokratike në të 38 komunat e Republikës së Kosovës.',
  },
  {
    path: '/privatesia',
    title: 'Politika e Privatësisë & GDPR',
    description: 'Mbrojtja e të dhënave personale sipas Ligjit Nr. 06/L-082 të Republikës së Kosovës dhe standardeve të GDPR.',
    h1: 'Politika e privatësisë dhe mbrojtja e të dhënave',
    intro: 'Ne mbledhim vetëm minimumin e të dhënave të domosdoshme për trajtimin e raportimeve, fshijmë metadatat identifikuese dhe garantojmë raportimin anonim.',
  },
  {
    path: '/kushtet-e-perdorimit',
    title: 'Kushtet Zyrtare të Përdorimit',
    description: 'Rregullat e publikimit të dëshmive, ndalimi i gjuhës së urrejtjes dhe përgjegjësitë ligjore në platformë.',
    h1: 'Kushtet e përdorimit të platformës',
    intro: 'Këto kushte përcaktojnë standardet e vërtetësisë së raportimeve, moderimin kundër shpifjes dhe të drejtat e përdoruesve në platformën Zëri Qytetarëve.',
  },
  {
    path: '/kosova',
    title: 'Kosova: Historia, Kultura & Turizmi',
    description: 'Enciklopedi e verifikuar në 10 kapituj mbi historinë, shtetndërtimin, trashëgiminë kulturore dhe turizmin e Kosovës.',
    h1: 'Kosova — një popull, një histori, një e ardhme',
    intro: 'Portal dokumentar dhe turistik me 10 kapituj të pajisur me burime parësore institucionale mbi Dardaninë, Pavarësinë e 17 Shkurtit 2008, kulturën dhe bukuritë natyrore të Kosovës.',
  },
  {
    path: '/kosova/bashkon',
    title: 'Çfarë na Bashkon në Kosovë',
    description: 'Identiteti kushtetues, bashkëjetesa, gjuha, tradita e mikpritjes dhe vlerat që bashkojnë qytetarët e Kosovës.',
    h1: 'Kapitulli I — Çfarë na bashkon në Republikën e Kosovës',
    intro: 'Shqyrtim i dokumentuar i vlerave qytetare, harmonisë ndërfetare, rendit kushtetues dhe trashëgimisë së përbashkët kulturore të Kosovës.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/historia',
    title: 'Historia e Kosovës ndër Shekuj',
    description: 'Nga antikiteti dardan, mesjeta dhe Rilindja Kombëtare deri te lëvizja paqësore dhe shtetësia moderne e Kosovës.',
    h1: 'Kapitulli II — Kronologjia dhe historia e Kosovës',
    intro: 'Kronikë historike e mbështetur në burime arkivore dhe akademike mbi vazhdimësinë historike të Kosovës nga antikiteti deri në fund të shekullit XX.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/lufta',
    title: 'Lufta e Kosovës (1998–1999)',
    description: 'Rezistenca çlirimtare, mbrojtja e popullsisë civile dhe ndërhyrja humanitare e NATO-s në vitet 1998–1999.',
    h1: 'Kapitulli III — Lufta për liri në Kosovë (1998–1999)',
    intro: 'Përmbledhje e verifikuar e ngjarjeve kryesore të luftës së viteve 1998–1999, krimeve të dokumentuara dhe çlirimit të Kosovës në qershor 1999.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/pavaresia',
    title: 'Pavarësia & Shtetndërtimi (2008)',
    description: 'Deklarata e Pavarësisë më 17 Shkurt 2008, Kushtetuta, mendimi i GJND-së dhe institucionet demokratike.',
    h1: 'Kapitulli IV — Shpallja e Pavarësisë dhe ndërtimi i shtetit',
    intro: 'Dokumentimi hap pas hapi i shpalljes së Pavarësisë së Republikës së Kosovës më 17 Shkurt 2008, miratimit të Kushtetutës dhe vendimit të Gjykatës Ndërkombëtare të Drejtësisë.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/siguria',
    title: 'Siguria, FSK & Sundimi i Ligjit',
    description: 'Forca e Sigurisë së Kosovës, Policia e Kosovës, partneriteti me KFOR-in dhe arkitektura e sigurisë.',
    h1: 'Kapitulli V — Institucionet e sigurisë dhe mbrojtjes',
    intro: 'Zhvillimi i Forcës së Sigurisë së Kosovës (FSK), Policisë së Kosovës dhe bashkëpunimit euroatlantik për paqe dhe stabilitet rajonal.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/kultura',
    title: 'Kultura, Arti & Sporti i Kosovës',
    description: 'Monumentet e trashëgimisë, kinematografia, muzika botërore dhe medaljet olimpike të Republikës së Kosovës.',
    h1: 'Kapitulli VI — Trashëgimia kulturore, arti dhe sporti',
    intro: 'Nga monumentet historike të Prizrenit, Pejës dhe Prishtinës deri te sukseset olimpike në xhudo dhe skena ndërkombëtare e artit bashkëkohor.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/sot',
    title: 'Kosova Sot: Ekonomia & Rinia',
    description: 'Demografia më e re në Evropë, sektori i teknologjisë informative, infrastruktura dhe jeta bashkëkohore.',
    h1: 'Kapitulli VII — Jeta shoqërore dhe ekonomia e Kosovës sot',
    intro: 'Pasqyrë me fakte zyrtare mbi ekonominë me monedhë euro, transformimin digjital, eksportin e shërbimeve teknologjike dhe rininë e Kosovës.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/diaspora',
    title: 'Mërgata Shqiptare e Kosovës',
    description: 'Roli historik, ekonomik, kulturor dhe shkencor i diasporës së Kosovës në Evropë, SHBA dhe botë.',
    h1: 'Kapitulli VIII — Mërgata si shtyllë e Kosovës',
    intro: 'Kontributi vendimtar i mërgatës së Kosovës në mbijetesën e arsimit, çlirimin e vendit, investimet zhvillimore dhe diplomacinë publike.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/vizitore',
    title: 'Turizmi & Çfarë të Vizitoni',
    description: 'Udhëzues turistik për Bjeshkët e Nemuna, malet e Sharrit, Prizrenin historik, Grykën e Rugovës dhe gastronominë.',
    h1: 'Kapitulli IX — Turizmi dhe destinacionet në Kosovë',
    intro: 'Udhëzues praktik për vizitorët: parqet kombëtare Bjeshkët e Nemuna dhe Sharri, qytetet historike, shtigjet malore Via Dinarica dhe mikpritja tradicionale.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/kosova/bota',
    title: 'Kosova në Botë & Integrimi',
    description: 'Njohjet ndërkombëtare, liberalizimi i vizave, rruga drejt Bashkimit Evropian dhe organizatat botërore.',
    h1: 'Kapitulli X — Marrëdhëniet ndërkombëtare dhe integrimi',
    intro: 'Pozicioni ndërkombëtar i Republikës së Kosovës, anëtarësimi në organizata shumëpalëshe dhe procesi i integrimit euroatlantik.',
    parent: { path: '/kosova', label: 'Kosova' },
  },
  {
    path: '/historia-e-uck',
    title: 'Historia e UÇK-së — Arkiv Dokumentar',
    description: 'Arkiv historik i verifikuar mbi Ushtrinë Çlirimtare të Kosovës, dëshmorët, familjet emblematike dhe dokumentet.',
    h1: 'Arkivi dokumentar i Ushtrisë Çlirimtare të Kosovës',
    intro: 'Arkiv pa reklama i ndërtuar mbi burime parësore, raporte ndërkombëtare dhe dokumente gjyqësore mbi luftën çlirimtare të Kosovës (1998–1999).',
  },
  {
    path: '/historia-e-uck/background',
    title: 'Konteksti Historik para vitit 1998',
    description: 'Heqja e autonomisë më 1989, aparteidit institucional, dëbimi nga shkollat dhe rezistenca në Kosovë.',
    h1: 'UÇK I — Konteksti historik dhe shtypja para vitit 1998',
    intro: 'Dokumentimi i suprimimit të autonomisë kushtetuese, përjashtimit masiv nga puna e arsimi dhe shkeljeve sistematike të të drejtave të njeriut në vitet 1989–1997.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/emergence',
    title: 'Lindja & Dalja Publike e UÇK-së',
    description: 'Formimi i celulave të para, dalja publike më 28 Nëntor 1997 në Llaushë dhe organizimi i zonave operative.',
    h1: 'UÇK II — Themelimi dhe dalja publike e UÇK-së',
    intro: 'Historia e dokumentuar e organizimit të mbrojtjes së armatosur, daljes publike në nëntor 1997 dhe shtrirjes në shtatë zonat operative të Kosovës.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/timeline',
    title: 'Kronologjia e Luftës (1997–1999)',
    description: 'Renditje kronologjike e datave, betejave, konferencave diplomatike dhe çlirimit të qershorit 1999.',
    h1: 'UÇK III — Kronologjia e plotë e luftës çlirimtare',
    intro: 'vijë kohore e saktë me data dhe referenca arkivore që mbulon çdo fazë vendimtare nga viti 1997 deri në hyrjen e forcave të NATO-s më 12 Qershor 1999.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/events',
    title: 'Epopeja e Prekazit & Betejat',
    description: 'Qëndresa e familjes Jashari në Prekaz (5–7 Mars 1998), Beteja e Koshares dhe ngjarjet kthesë të luftës.',
    h1: 'UÇK IV — Betejat kryesore dhe qëndresa heroike',
    intro: 'Dosje dokumentare mbi Epopenë e Prekazit, betejat e Dukagjinit, Drenicës, Llapit, Pashtrikut dhe thyerjen e kufirit në Koshare.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/civilians',
    title: 'Viktimat Civile & Dëbimi Masiv',
    description: 'Dokumentimi i masakrave ndaj civilëve, Reçakut dhe dëbimit të mbi 800,000 shqiptarëve të Kosovës.',
    h1: 'UÇK V — Mbrojtja dhe vuajtja e popullsisë civile',
    intro: 'Të dhëna të verifikuara nga organizatat ndërkombëtare për të drejtat e njeriut mbi krimet kundër civilëve dhe spastrimin etnik gjatë viteve 1998–1999.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/sexual-violence',
    title: 'Dhuna Seksuale gjatë Luftës',
    description: 'Njohja ligjore, kujtesa me dinjitet dhe mbështetja institucionale për të mbijetuarit e dhunës së luftës.',
    h1: 'UÇK VI — Dokumentimi me dinjitet i dhunës së luftës',
    intro: 'Trajtim etik dhe faktik i përdorimit të dhunës seksuale si mjet lufte në Kosovë dhe mekanizmat shtetërorë për njohjen e statusit të të mbijetuarve.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/missing',
    title: 'Personat e Pagjetur të Luftës',
    description: 'E drejta e familjeve për të ditur fatin e mbi 1,600 personave ende të zhdukur me dhunë nga lufta në Kosovë.',
    h1: 'UÇK VII — Dosja humanitare e personave të pagjetur',
    intro: 'Pasqyrë e bazuar në regjistrat e Komitetit Ndërkombëtar të Kryqit të Kuq dhe komisioneve shtetërore mbi personat e zhdukur me dhunë.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/intervention',
    title: 'Rambuje, NATO & Çlirimi (1999)',
    description: 'Konferenca e Rambujesë, fushata ajrore 78-ditore e NATO-s, Marrëveshja e Kumanovës dhe Rezoluta 1244.',
    h1: 'UÇK VIII — Diplomacia dhe ndërhyrja e NATO-s',
    intro: 'Analizë dokumentare e përpjekjeve diplomatike, operacionit Allied Force të NATO-s (24 Mars – 10 Qershor 1999) dhe vendosjes së paqes.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/justice',
    title: 'Drejtësia Ndërkombëtare & Aktgjykimet',
    description: 'Aktgjykimet e Tribunalit të Hagës (ICTY) dhe proceset gjyqësore për krimet e luftës në Kosovë.',
    h1: 'UÇK IX — Drejtësia ndërkombëtare dhe faktet gjyqësore',
    intro: 'Përmbledhje e aktgjykimeve përfundimtare ndërkombëtare që vërtetuan zinxhirin komandues të krimeve shtetërore në Kosovë gjatë vitit 1999.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
  {
    path: '/historia-e-uck/documents',
    title: 'Biblioteka e Burimeve & Dokumenteve',
    description: 'Indeksi i burimeve parësore, rezolutave të OKB-së, raporteve të OSBE-së dhe literaturës arkivore.',
    h1: 'UÇK X — Burimet parësore dhe dokumentet arkivore',
    intro: 'Katalog i hapur referencash për studiuesit, gazetarët dhe qytetarët me lidhje drejt dokumenteve origjinale ndërkombëtare dhe vendore.',
    parent: { path: '/historia-e-uck', label: 'Historia e UÇK-së' },
  },
] as const;

const BY_PATH = new Map(PUBLIC_ROUTES.map((r) => [r.path, r]));
const BY_LOWER_PATH = new Map(PUBLIC_ROUTES.map((r) => [r.path.toLowerCase(), r]));

export function findPublicRoute(pagePath: string): PublicRouteSeo | undefined {
  return BY_PATH.get(pagePath) ?? BY_LOWER_PATH.get(pagePath.toLowerCase());
}

export function documentTitleFor(route: PublicRouteSeo): string {
  const full = `${route.title} — ${SITE_BRAND}`;
  return full.length <= 60 ? full : route.title;
}
