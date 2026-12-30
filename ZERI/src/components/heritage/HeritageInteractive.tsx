import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Flame, RotateCcw, ShieldCheck } from 'lucide-react';
import { Photo } from './Photo';
import { photoCreditText } from '../../lib/heritage/photoCredits';
import type { HeritageLang } from '../../lib/heritage/types';
import { cn } from '../../lib/utils';

/* ── 1. KOSOVA: 5 EPOKAT INTERAKTIVE (REAL PHOTOGRAPHY, ZERO AI GIMMICKS) ── */

interface KosovoEra {
  id: string;
  year: string;
  title: { sq: string; en: string };
  subtitle: { sq: string; en: string };
  summary: { sq: string; en: string };
  highlight: { sq: string; en: string };
  photo: string;
  to: string;
}

const KOSOVO_ERAS: readonly KosovoEra[] = [
  {
    id: 'dardania',
    year: 'Shek. IV p.e.s. – VI',
    title: { sq: 'Dardania Antike', en: 'Ancient Dardania' },
    subtitle: { sq: 'Ulpiana dhe rrënjët iliro-dardane', en: 'Ulpiana and Illyrian-Dardanian roots' },
    summary: {
      sq: 'Mbretëria e Dardanisë dhe qyteti antik i Ulpianës (Justiniana Secunda) dëshmojnë vazhdimësinë mijëravjeçare urbane, gjuhësore dhe kulturore në zemër të Ballkanit.',
      en: 'The Kingdom of Dardania and the ancient city of Ulpiana (Justiniana Secunda) testify to millennia of urban, linguistic and cultural continuity in the heart of the Balkans.',
    },
    highlight: { sq: 'Parku Arkeologjik Ulpiana · Trashëgimi antike', en: 'Ulpiana Archaeological Park · Ancient heritage' },
    photo: 'ulpiana',
    to: '/kosova/historia',
  },
  {
    id: 'prizren',
    year: '10 Qershor 1878',
    title: { sq: 'Lidhja e Prizrenit', en: 'League of Prizren' },
    subtitle: { sq: 'Rilindja dhe bashkimi kombëtar', en: 'National Awakening and unity' },
    summary: {
      sq: 'Në Prizren u mblodhën përfaqësues nga të gjitha trevat shqiptare për të mbrojtur tërësinë tokësore, gjuhën shqipe dhe të drejtën për vetëqeverisje.',
      en: 'Delegates from across all Albanian lands gathered in Prizren to defend territorial integrity, the Albanian language and the right to self-governance.',
    },
    highlight: { sq: 'Kompleksi i Lidhjes · Prizren', en: 'League Complex · Prizren' },
    photo: 'prizren',
    to: '/kosova/historia',
  },
  {
    id: 'clirimi',
    year: '1998 – 1999',
    title: { sq: 'Lufta e UÇK-së & Çlirimi', en: 'KLA Liberation War' },
    subtitle: { sq: 'Sakrifikimi i brezave për liri', en: 'Sacrifice of generations for freedom' },
    summary: {
      sq: 'Qëndresa heroike e familjes Jashari në Prekaz, thyerja e kufirit në Koshare dhe mbështetja e aleatëve perëndimorë sollën çlirimin e Kosovës më 12 Qershor 1999.',
      en: 'The heroic stand of the Jashari family in Prekaz, the breakthrough at Koshare and Western allied support brought the liberation of Kosovo on 12 June 1999.',
    },
    highlight: { sq: '12 Qershor 1999 · Dita e Çlirimit', en: '12 June 1999 · Liberation Day' },
    photo: 'prekaz',
    to: '/historia-e-uck',
  },
  {
    id: 'pavaresia',
    year: '17 Shkurt 2008',
    title: { sq: 'Shpallja e Pavarësisë', en: 'Declaration of Independence' },
    subtitle: { sq: 'Republika e Kosovës — shtet sovran', en: 'Republic of Kosovo — sovereign state' },
    summary: {
      sq: 'Kuvendi i Kosovës shpalli Kosovën shtet të pavarur, sovran dhe demokratik, i njohur nga mbi 100 shtete dhe i konfirmuar nga Gjykata Ndërkombëtare e Drejtësisë (2010).',
      en: 'The Assembly declared Kosovo an independent, sovereign and democratic state, recognised by over 100 nations and affirmed by the International Court of Justice (2010).',
    },
    highlight: { sq: 'Vendimi i GJND-së · 22 Korrik 2010', en: 'ICJ Advisory Opinion · 22 July 2010' },
    photo: 'prishtina',
    to: '/kosova/pavaresia',
  },
  {
    id: 'sot',
    year: 'Sot · 38 Komuna',
    title: { sq: 'Kosova Moderne', en: 'Modern Kosovo' },
    subtitle: { sq: 'Rinia më e re në Evropë, kulturë & inovacion', en: 'Europe’s youngest population, culture & innovation' },
    summary: {
      sq: 'Me natyrën madhështore të Rugovës e Sharrit, festivalet ndërkombëtare si Dokufest dhe brezin e ri të teknologjisë, Kosova ndërton çdo ditë të ardhmen evropiane.',
      en: 'With the peaks of Rugova and Sharr, international festivals like Dokufest and a new tech generation, Kosovo builds its European future every day.',
    },
    highlight: { sq: '38 Komuna · Kulturë, Natyrë & Teknologji', en: '38 Municipalities · Culture, Nature & Tech' },
    photo: 'rugova',
    to: '/kosova/sot',
  },
];

export function KosovoEraExplorer({ lang }: { lang: HeritageLang }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const era = KOSOVO_ERAS[activeIdx];
  const credit = photoCreditText(era.photo);

  return (
    <section
      aria-labelledby="hx-eras-h"
      className="overflow-hidden rounded-[26px] border hx-rule shadow-sm"
      style={{ background: 'var(--hx-card)' }}
    >
      <div className="border-b hx-rule px-5 py-4 sm:px-7 sm:py-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="hx-eyebrow">
              {lang === 'sq' ? 'Udha e Historisë · 5 Epoka Kyçe' : 'Path of History · 5 Key Eras'}
            </p>
            <h2 id="hx-eras-h" className="hx-serif mt-1 text-2xl font-black sm:text-3xl" style={{ color: 'var(--hx-ink)' }}>
              {lang === 'sq' ? 'Nga Dardania Antike te Kosova e Pavarur' : 'From Ancient Dardania to Independent Kosovo'}
            </h2>
          </div>
          <span className="hx-year text-sm font-black">{era.year}</span>
        </div>

        {/* Era Selector Rail */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label={lang === 'sq' ? 'Epokat e Kosovës' : 'Eras of Kosovo'}>
          {KOSOVO_ERAS.map((item, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveIdx(idx)}
                className={cn(
                  'min-h-10 shrink-0 rounded-xl border px-3.5 py-2 text-left transition',
                  active
                    ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white shadow-xs dark:border-[#e8c36e] dark:bg-[#e8c36e] dark:text-[#0b1531]'
                    : 'hx-rule hover:border-[#b8892c]',
                )}
                style={!active ? { background: 'var(--hx-paper)', color: 'var(--hx-ink)' } : undefined}
              >
                <span className="block font-mono text-[10px] font-bold opacity-80">{item.year}</span>
                <span className="block text-xs font-black">{item.title[lang]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Era Spotlight */}
      <div className="grid items-stretch lg:grid-cols-[1.1fr_1fr]">
        <div className="relative min-h-[240px] overflow-hidden bg-slate-900 sm:min-h-[300px]">
          <Photo
            key={era.photo}
            name={era.photo}
            alt={era.title[lang]}
            bare
            noCredit
            className="!absolute inset-0 transition-transform duration-700"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent"
          />
          <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-end justify-between gap-2">
            <span className="rounded-full border border-white/20 bg-slate-950/60 px-3 py-1 text-xs font-bold text-white backdrop-blur-md">
              {era.highlight[lang]}
            </span>
            {credit && (
              <span className="rounded bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white/75 backdrop-blur-sm">
                © {credit}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-5 p-5 sm:p-7">
          <div className="space-y-2.5">
            <p className="text-xs font-black uppercase tracking-wider" style={{ color: 'var(--hx-brass)' }}>
              {era.subtitle[lang]}
            </p>
            <h3 className="hx-serif text-2xl font-black leading-tight sm:text-3xl" style={{ color: 'var(--hx-ink)' }}>
              {era.title[lang]}
            </h3>
            <p className="hx-ink-2 text-sm leading-relaxed sm:text-[15px]">
              {era.summary[lang]}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t hx-rule pt-4">
            <div className="flex items-center gap-1.5">
              {KOSOVO_ERAS.map((e, i) => (
                <button
                  key={e.id}
                  type="button"
                  aria-label={e.title[lang]}
                  onClick={() => setActiveIdx(i)}
                  className="flex min-h-6 items-center px-0.5"
                >
                  <span
                    className={cn(
                      'block h-2 rounded-full transition-all',
                      i === activeIdx ? 'w-7 bg-[#0b1f3a] dark:bg-[#e8c36e]' : 'w-2 bg-slate-300 dark:bg-slate-600',
                    )}
                  />
                </button>
              ))}
            </div>
            <Link
              to={era.to}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#0b1f3a] px-4 text-xs font-black text-white transition hover:bg-blue-900 dark:bg-[#e8c36e] dark:text-[#0b1531]"
            >
              <span>{lang === 'sq' ? 'Lexo kapitullin e plotë' : 'Read full chapter'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── 2. SA E NJEH KOSOVËN? — VERIFIED HISTORICAL QUIZ ───────────────────── */

interface QuizItem {
  id: string;
  q: { sq: string; en: string };
  options: Array<{ id: string; sq: string; en: string }>;
  correct: string;
  fact: { sq: string; en: string };
}

const KOSOVO_QUIZ: readonly QuizItem[] = [
  {
    id: 'q-declaration',
    q: {
      sq: 'Cila datë shënon shpalljen e Pavarësisë së Republikës së Kosovës?',
      en: 'Which date marks the Declaration of Independence of the Republic of Kosovo?',
    },
    options: [
      { id: 'a', sq: '12 Qershor 1999', en: '12 June 1999' },
      { id: 'b', sq: '17 Shkurt 2008', en: '17 February 2008' },
      { id: 'c', sq: '22 Korrik 2010', en: '22 July 2010' },
    ],
    correct: 'b',
    fact: {
      sq: 'Më 17 Shkurt 2008, Kuvendi i Kosovës shpalli Kosovën shtet të pavarur dhe sovran. 12 Qershori 1999 është Dita e Çlirimit, ndërsa 22 Korriku 2010 është vendimi i GJND-së.',
      en: 'On 17 February 2008, the Assembly declared Kosovo an independent and sovereign state. 12 June 1999 is Liberation Day and 22 July 2010 is the ICJ Advisory Opinion.',
    },
  },
  {
    id: 'q-ulpiana',
    q: {
      sq: 'Si njihej qyteti i lashtë dardan pranë Prishtinës, i rindërtuar nga Perandori Justinian?',
      en: 'What was the ancient Dardanian city near Pristina, rebuilt by Emperor Justinian?',
    },
    options: [
      { id: 'a', sq: 'Ulpiana (Justiniana Secunda)', en: 'Ulpiana (Justiniana Secunda)' },
      { id: 'b', sq: 'Butrinti', en: 'Butrint' },
      { id: 'c', sq: 'Apolonia', en: 'Apollonia' },
    ],
    correct: 'a',
    fact: {
      sq: 'Ulpiana ishte një nga qendrat më të rëndësishme urbane të Dardanisë antike dhe sot është Park Arkeologjik i mbrojtur.',
      en: 'Ulpiana was one of the most important urban centres of ancient Dardania and is today a protected Archaeological Park.',
    },
  },
  {
    id: 'q-league',
    q: {
      sq: 'Në cilin qytet u themelua Lidhja Shqiptare më 10 Qershor 1878?',
      en: 'In which city was the Albanian League founded on 10 June 1878?',
    },
    options: [
      { id: 'a', sq: 'Pejë', en: 'Peja' },
      { id: 'b', sq: 'Gjakovë', en: 'Gjakova' },
      { id: 'c', sq: 'Prizren', en: 'Prizren' },
    ],
    correct: 'c',
    fact: {
      sq: 'Lidhja Shqiptare e Prizrenit (1878–1881) shënoi organizimin e parë politik gjithëkombëtar të Rilindjes.',
      en: 'The League of Prizren (1878–1881) marked the first nationwide political organisation of the Albanian National Awakening.',
    },
  },
  {
    id: 'q-gorge',
    q: {
      sq: 'Cila grykë e famshme malore shtrihet në veriperëndim të Pejës, në Bjeshkët e Nemuna?',
      en: 'Which famous mountain canyon lies northwest of Peja in the Accursed Mountains?',
    },
    options: [
      { id: 'a', sq: 'Gryka e Rugovës', en: 'Rugova Gorge' },
      { id: 'b', sq: 'Gryka e Kaçanikut', en: 'Kaçanik Gorge' },
      { id: 'c', sq: 'Lumi i Drinit të Zi', en: 'Black Drin River' },
    ],
    correct: 'a',
    fact: {
      sq: 'Gryka e Rugovës është një nga kanionet më të thella në Evropë (deri në 1,000 metra thellësi) dhe pjesë e Parkut Kombëtar Bjeshkët e Nemuna.',
      en: 'Rugova Gorge is one of the deepest canyons in Europe (up to 1,000 metres deep) and part of Bjeshkët e Nemuna National Park.',
    },
  },
  {
    id: 'q-icj',
    q: {
      sq: 'Çfarë vendosi Gjykata Ndërkombëtare e Drejtësisë (GJND) më 22 Korrik 2010 për Pavarësinë e Kosovës?',
      en: 'What did the International Court of Justice (ICJ) rule on 22 July 2010 regarding Kosovo’s independence?',
    },
    options: [
      { id: 'a', sq: 'Nuk ka shkelur të drejtën ndërkombëtare', en: 'Did not violate international law' },
      { id: 'b', sq: 'E la çështjen pa vendim', en: 'Left the matter undecided' },
      { id: 'c', sq: 'Kërkoi referendum të dytë', en: 'Requested a second referendum' },
    ],
    correct: 'a',
    fact: {
      sq: 'Me 10 vota pro dhe 4 kundër, GJND-ja konfirmoi se Deklarata e Pavarësisë e 17 Shkurtit 2008 nuk ka shkelur të drejtën ndërkombëtare.',
      en: 'By 10 votes to 4, the ICJ confirmed that the 17 February 2008 Declaration of Independence did not violate international law.',
    },
  },
];

export function KosovoHistoryQuiz({ lang }: { lang: HeritageLang }) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const item = KOSOVO_QUIZ[idx];
  const picked = answers[item.id];
  const score = KOSOVO_QUIZ.filter((q) => answers[q.id] === q.correct).length;
  const completed = Object.keys(answers).length === KOSOVO_QUIZ.length;

  return (
    <section
      aria-labelledby="hx-quiz-h"
      className="hx-card overflow-hidden p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b hx-rule pb-4">
        <div>
          <p className="hx-eyebrow">
            {lang === 'sq' ? 'Sfida Historike · 5 Pyetje të Verifikuara' : 'Historical Challenge · 5 Verified Questions'}
          </p>
          <h2 id="hx-quiz-h" className="hx-serif mt-1 text-xl font-black sm:text-2xl" style={{ color: 'var(--hx-ink)' }}>
            {lang === 'sq' ? 'Sa mirë e njeh historinë e Kosovës?' : 'How well do you know Kosovo’s history?'}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border hx-rule px-3 py-1 font-mono text-xs font-black" style={{ color: 'var(--hx-ink)' }}>
            {score}/{KOSOVO_QUIZ.length} {lang === 'sq' ? 'të sakta' : 'correct'}
          </span>
          {Object.keys(answers).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setAnswers({});
                setIdx(0);
              }}
              aria-label={lang === 'sq' ? 'Fillo nga e para' : 'Restart'}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border hx-rule px-2.5 text-xs font-bold hx-ink-2 hover:opacity-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === 'sq' ? 'Rifillo' : 'Reset'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div className="flex items-center justify-between text-xs font-bold hx-ink-3">
          <span>
            {lang === 'sq' ? `Pyetja ${idx + 1} nga ${KOSOVO_QUIZ.length}` : `Question ${idx + 1} of ${KOSOVO_QUIZ.length}`}
          </span>
          {completed && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === 'sq' ? 'Sfida u përfundua!' : 'Challenge completed!'}
            </span>
          )}
        </div>

        <h3 className="hx-serif text-lg font-black leading-snug sm:text-xl" style={{ color: 'var(--hx-ink)' }}>
          {item.q[lang]}
        </h3>

        <div className="grid gap-2.5 sm:grid-cols-3">
          {item.options.map((opt) => {
            const isChosen = picked === opt.id;
            const isCorrect = opt.id === item.correct;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={Boolean(picked)}
                onClick={() => setAnswers((prev) => ({ ...prev, [item.id]: opt.id }))}
                className={cn(
                  'min-h-12 rounded-2xl border px-4 py-3 text-left text-sm font-bold transition',
                  !picked && 'hx-rule hover:border-[#b8892c]',
                  picked && isCorrect && 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200',
                  picked && isChosen && !isCorrect && 'border-rose-500 bg-rose-50 text-rose-950 dark:bg-rose-950/40 dark:text-rose-200',
                  picked && !isChosen && !isCorrect && 'hx-rule opacity-55',
                )}
                style={!picked ? { background: 'var(--hx-paper)', color: 'var(--hx-ink)' } : undefined}
              >
                {opt[lang]}
              </button>
            );
          })}
        </div>

        {picked && (
          <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-500/30 dark:bg-emerald-950/25">
            <p className="text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-100">
              <strong className="font-black">
                {picked === item.correct
                  ? (lang === 'sq' ? 'Saktë! ' : 'Correct! ')
                  : (lang === 'sq' ? 'Fakt historik: ' : 'Historical fact: ')}
              </strong>
              {item.fact[lang]}
            </p>
            {idx < KOSOVO_QUIZ.length - 1 && (
              <button
                type="button"
                onClick={() => setIdx((i) => i + 1)}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0b1f3a] px-4 text-xs font-black text-white transition hover:bg-blue-900 dark:bg-[#e8c36e] dark:text-[#0b1531]"
              >
                <span>{lang === 'sq' ? 'Pyetja tjetër' : 'Next question'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* ── 3. UÇK: QIRIU DIGJITAL I NDERIMIT & BETEJAT KYÇE 1998–1999 ─────────── */

const UCK_CANDLE_STORAGE = 'zeri_uck_remembrance_v1';

interface UckMilestone {
  id: string;
  date: string;
  place: string;
  title: { sq: string; en: string };
  summary: { sq: string; en: string };
  photo: string;
  to: string;
}

const UCK_MILESTONES: readonly UckMilestone[] = [
  {
    id: 'prekaz-1998',
    date: '5–7 Mars 1998',
    place: 'Prekaz, Drenicë',
    title: { sq: 'Epopeja e UÇK-së — Qëndresa e Familjes Jashari', en: 'The KLA Epic — Stand of the Jashari Family' },
    summary: {
      sq: 'Komandanti Legjendar Adem Jashari dhe 58 anëtarë të familjes së tij e fqinjë dhanë jetën në mbrojtje të pragut të shtëpisë, duke zgjuar ndërgjegjen kombëtare dhe ndërkombëtare.',
      en: 'Legendary Commander Adem Jashari and 58 family members and neighbours gave their lives defending their home, awakening national and international conscience.',
    },
    photo: 'prekaz',
    to: '/historia-e-uck/emergence',
  },
  {
    id: 'koshare-1999',
    date: '9 Prill 1999',
    place: 'Koshare, Alpet Shqiptare',
    title: { sq: 'Beteja e Kosharës — Thyerja e Kufirit', en: 'Battle of Koshare — Breaking the Border' },
    summary: {
      sq: 'Brigada 138 «Agim Ramadani» theu kufirin e dhunshëm mes Kosovës dhe Shqipërisë, duke shënuar njërën nga fitoret më të lavdishme ushtarake e morale të UÇK-së.',
      en: 'The 138th Brigade "Agim Ramadani" broke the imposed border between Kosovo and Albania, marking one of the KLA’s most decisive military and moral victories.',
    },
    photo: 'koshare',
    to: '/historia-e-uck/timeline',
  },
  {
    id: 'pashtrik-1999',
    date: 'Maj – Qershor 1999',
    place: 'Malet e Pashtrikut',
    title: { sq: 'Operacioni Shigjeta — Fronti i Pashtrikut', en: 'Operation Arrow — Mount Pashtrik Front' },
    summary: {
      sq: 'Luftëtarët e UÇK-së hapën korridorin strategjik drejt Rrafshit të Dukagjinit dhe Prizrenit, duke detyruar forcat pushtuese drejt tërheqjes përfundimtare.',
      en: 'KLA fighters opened the strategic corridor toward Dukagjin and Prizren, accelerating the final withdrawal of occupying forces.',
    },
    photo: 'sharri',
    to: '/historia-e-uck/events',
  },
  {
    id: 'clirimi-1999',
    date: '12 Qershor 1999',
    place: 'Gjithë Kosova',
    title: { sq: 'Çlirimi i Kosovës', en: 'Liberation of Kosovo' },
    summary: {
      sq: 'Pas sakrificës së mijëra dëshmorëve të UÇK-së dhe ndërhyrjes humanitare të NATO-s, forcat serbe u tërhoqën dhe mbi 800,000 refugjatë u kthyen në vatrat e tyre.',
      en: 'Following the sacrifice of thousands of KLA martyrs and NATO’s humanitarian intervention, Serbian forces withdrew and over 800,000 refugees returned home.',
    },
    photo: 'prishtina',
    to: '/historia-e-uck/intervention',
  },
];

export function UckRemembranceBand({ lang }: { lang: HeritageLang }) {
  const [lit, setLit] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(UCK_CANDLE_STORAGE) === '1';
    } catch {
      return false;
    }
  });
  const [activeIdx, setActiveIdx] = useState(0);
  const milestone = UCK_MILESTONES[activeIdx];

  const handleLightCandle = () => {
    setLit(true);
    try {
      window.localStorage.setItem(UCK_CANDLE_STORAGE, '1');
    } catch {
      /* ignore private mode */
    }
  };

  return (
    <div className="space-y-6">
      {/* Solemn Digital Candle of Remembrance */}
      <section
        aria-label={lang === 'sq' ? 'Qiriu i Nderimit për Dëshmorët' : 'Candle of Remembrance'}
        className="relative overflow-hidden rounded-[24px] border border-[#c8102e]/30 bg-gradient-to-r from-[#17060a] via-[#260910] to-[#120508] p-5 text-white shadow-lg sm:p-6"
      >
        <div
          aria-hidden="true"
          className={cn(
            'hidden',
            lit ? 'bg-amber-400/30 opacity-100' : 'bg-[#c8102e]/20 opacity-70',
          )}
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span
              className={cn(
                'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-all duration-500',
                lit
                  ? 'border-amber-300/60 bg-amber-400/20 text-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
                  : 'border-white/15 bg-white/10 text-[#ff8a98]',
              )}
            >
              <Flame className={cn('h-6 w-6', lit && 'animate-pulse')} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#ff8a98]">
                {lang === 'sq' ? 'Kujtesa e Gjallë · Nderim i Përjetshëm' : 'Living Memory · Eternal Honour'}
              </p>
              <h2 className="hx-serif mt-1 text-lg font-black text-white sm:text-xl">
                {lit
                  ? (lang === 'sq' ? 'Qiriu juaj i nderimit është ndezur. Lavdi dëshmorëve!' : 'Your candle of honour is lit. Glory to the martyrs!')
                  : (lang === 'sq' ? 'Ndez një qiri nderimi për dëshmorët e lirisë' : 'Light a candle of remembrance for the martyrs of freedom')}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-rose-100/85">
                {lang === 'sq'
                  ? 'Një gjest i qetë respekti dhe mirënjohjeje për të gjithë luftëtarët e UÇK-së dhe familjet që dhanë gjithçka për lirinë e Kosovës.'
                  : 'A quiet gesture of respect and gratitude for all KLA fighters and families who gave everything for Kosovo’s freedom.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLightCandle}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-xs font-black transition active:scale-[0.98]',
              lit
                ? 'border border-amber-300/50 bg-amber-400/15 text-amber-200'
                : 'bg-[#c8102e] text-white shadow-md hover:bg-[#e0132f]',
            )}
          >
            {lit ? <ShieldCheck className="h-4 w-4" aria-hidden="true" /> : <Flame className="h-4 w-4" aria-hidden="true" />}
            <span>
              {lit
                ? (lang === 'sq' ? 'Nderimi u shënua' : 'Honour recorded')
                : (lang === 'sq' ? 'Ndez Qirin e Nderimit' : 'Light Remembrance Candle')}
            </span>
          </button>
        </div>
      </section>

      {/* Interactive Key Battles & Dates of Freedom (1998-1999) */}
      <section
        aria-labelledby="hx-uck-dates-h"
        className="overflow-hidden rounded-[26px] border hx-rule shadow-sm"
        style={{ background: 'var(--hx-card)' }}
      >
        <div className="border-b hx-rule px-5 py-4 sm:px-7">
          <p className="hx-eyebrow" style={{ color: '#c8102e' }}>
            {lang === 'sq' ? 'Datat e Lirisë · 1998–1999' : 'Dates of Freedom · 1998–1999'}
          </p>
          <h2 id="hx-uck-dates-h" className="hx-serif mt-1 text-2xl font-black" style={{ color: 'var(--hx-ink)' }}>
            {lang === 'sq' ? 'Betejat dhe Kthesat Vendimtare të UÇK-së' : 'Decisive Battles and Turning Points of the KLA'}
          </h2>
          <div className="mt-3.5 flex items-center gap-1.5 overflow-x-auto pb-1" role="tablist">
            {UCK_MILESTONES.map((m, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    'min-h-10 shrink-0 rounded-xl border px-3.5 py-2 text-left transition',
                    active
                      ? 'border-[#c8102e] bg-[#c8102e] text-white shadow-xs'
                      : 'hx-rule hover:border-[#c8102e]/60',
                  )}
                  style={!active ? { background: 'var(--hx-paper)', color: 'var(--hx-ink)' } : undefined}
                >
                  <span className="block font-mono text-[10px] font-bold opacity-85">{m.date}</span>
                  <span className="block text-xs font-black">{m.place}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid items-stretch lg:grid-cols-[1.05fr_1fr]">
          <div className="relative min-h-[220px] overflow-hidden bg-slate-950 sm:min-h-[270px]">
            <Photo
              key={milestone.photo}
              name={milestone.photo}
              alt={milestone.title[lang]}
              bare
              noCredit
              className="!absolute inset-0"
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
            <span className="absolute bottom-3 left-4 rounded-full border border-white/20 bg-black/60 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur-md">
              {milestone.date} · {milestone.place}
            </span>
          </div>

          <div className="flex flex-col justify-between gap-4 p-5 sm:p-7">
            <div className="space-y-2">
              <h3 className="hx-serif text-xl font-black leading-snug sm:text-2xl" style={{ color: 'var(--hx-ink)' }}>
                {milestone.title[lang]}
              </h3>
              <p className="hx-ink-2 text-sm leading-relaxed sm:text-[15px]">
                {milestone.summary[lang]}
              </p>
            </div>
            <div className="border-t hx-rule pt-4">
              <Link
                to={milestone.to}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#c8102e] px-4 text-xs font-black text-white transition hover:bg-[#e0132f]"
              >
                <span>{lang === 'sq' ? 'Shiko dosjen historike' : 'View historical dossier'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
