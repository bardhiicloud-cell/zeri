import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BookOpenCheck, Compass, Search, ShieldCheck } from 'lucide-react';
import { usePageMeta } from '../../lib/usePageMeta';
import { useHeritage } from '../../lib/heritage/api';
import { contentStats, entriesOf, searchEntries, timelineOf } from '../../lib/heritage/content';
import { EVIDENCE, EVIDENCE_STATUSES, KOSOVA_SECTIONS, UCK_SECTIONS, formatHeritageDate, pick } from '../../lib/heritage/types';
import { PlateArt } from '../../components/heritage/HeritageArt';
import { Photo } from '../../components/heritage/Photo';
import { photoCreditText } from '../../lib/heritage/photoCredits';
import { entryPhotoFor, sectionPhotoFor } from '../../lib/heritage/sectionPhotos';
import { EvidenceBadge, entryPath, sectionPath, useHeritageLang, Crumbs } from '../../components/heritage/Atoms';
import { EntryCard } from '../../components/heritage/Blocks';
import { TourismSection, WhyVisitSection } from '../../components/heritage/Memorial';
import { KosovoEraExplorer, KosovoHistoryQuiz } from '../../components/heritage/HeritageInteractive';
import AdBanner from '../../components/AdBanner';

/**
 * /kosova — the front door of the identity & history experience.
 *
 * Reading order: a cinematic opening, a strip of dated facts, the ten chapters as numbered
 * plates, the KLA archive as its own major feature, a slice of the state-building chronicle,
 * and finally the part that earns trust: what each evidence status means and how much of the
 * text a second person has actually verified.
 */
export default function KosovaHubPage() {
  const { lang, t } = useHeritageLang();
  const { content, settings } = useHeritage();
  const [query, setQuery] = useState('');

  usePageMeta(
    lang === 'sq' ? 'Kosova — një popull, një histori, një e ardhme' : 'Kosovo — one people, one history, one future',
    t('heroIntro'),
  );

  const stats = useMemo(() => contentStats(content), [content]);
  const results = useMemo(() => (query.trim().length > 1 ? searchEntries(content, query, lang) : []), [content, query, lang]);
  const milestones = useMemo(() => timelineOf(content, 'kosova', 'pavaresia').slice(0, 7), [content]);
  const uckHighlights = useMemo(() => entriesOf(content, 'uck').filter((e) => e.featured).slice(0, 3), [content]);

  const facts: Array<{ k: string; v: string; l: string; src: string }> = [
    { k: '17.II.2008', v: lang === 'sq' ? 'Pavarësia' : 'Independence', l: lang === 'sq' ? 'Deklarata e Pavarësisë' : 'Declaration of Independence', src: 'declaration' },
    { k: '120', v: lang === 'sq' ? 'ulëse' : 'seats', l: lang === 'sq' ? 'në Kuvend; 20 të rezervuara për komunitetet' : 'in the Assembly; 20 reserved for communities', src: 'constitution' },
    { k: '2', v: lang === 'sq' ? 'gjuhë zyrtare' : 'official languages', l: lang === 'sq' ? 'shqipe dhe serbe' : 'Albanian and Serbian', src: 'constitution' },
    { k: '€', v: lang === 'sq' ? 'monedha' : 'currency', l: 'euro', src: 'worldbank-kosovo' },
    { k: '+383', v: lang === 'sq' ? 'kodi telefonik' : 'dialling code', l: lang === 'sq' ? 'i Kosovës' : 'of Kosovo', src: 'mfa' },
  ];

  return (
    <div data-no-translate className="hx hx-page hx-state rounded-3xl overflow-x-clip">
      <div className="mx-auto max-w-[1280px] space-y-14 px-4 pb-20 pt-4 sm:px-6 lg:px-8 lg:pt-6">
        <Crumbs items={[{ to: '/', label: t('home') }, { label: t('kosovo') }]} />

        {/* ── Hero ───────────────────────────────────────────────────────── */}
        <section aria-labelledby="hx-h1" className="hx-state-hero hx-grain relative isolate overflow-hidden rounded-[28px] shadow-[0_30px_80px_-44px_rgba(7,13,32,.95)]">
          <div className="absolute inset-0 -z-10" aria-hidden="true">
            {settings.heroImageUrl
              ? <img src={settings.heroImageUrl} alt="" className="h-full w-full object-cover opacity-35" decoding="async" />
              /* No photo set in the CMS: the Bjeshkët e Nemuna, a free-licence photograph credited below. */
              : <Photo name="bjeshket" alt="" bare noCredit className="!absolute inset-0 !bg-transparent opacity-40" />}
          </div>
          <div className="relative grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.35fr_1fr] lg:p-14">
            <div className="flex flex-col gap-5 pr-16 sm:pr-20 lg:pr-0">
              <p className="hx-eyebrow hx-rise" style={{ ['--i' as string]: 0, color: '#e8c36e' }}>{t('kicker')}</p>
              <div className="hx-rise" style={{ ['--i' as string]: 1 }}>
                <h1 id="hx-h1" className="hx-serif text-[clamp(3rem,9vw,6.2rem)] font-black leading-[0.9] tracking-tight text-white">{t('heroTitle')}</h1>
                <div className="hx-gold-rule mt-4 w-28" aria-hidden="true" />
                <p className="hx-serif mt-4 text-lg font-bold italic text-[#f0cf7e] sm:text-2xl">{lang === 'sq' ? 'Historia · Kultura · Turizmi' : 'History · Culture · Tourism'}</p>
              </div>
              <p className="hx-rise max-w-xl text-[15px] leading-relaxed text-slate-200" style={{ ['--i' as string]: 2 }}>{t('heroIntro')}</p>
              <div className="hx-rise flex flex-wrap gap-3" style={{ ['--i' as string]: 3 }}>
                <a href="#hx-chapters" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#e8c36e] px-5 text-sm font-black text-[#0b1531] transition hover:bg-[#f2d68c]">
                  <Compass className="h-4 w-4" aria-hidden="true" />{t('explore')}
                </a>
                <a href="#hx-turizem" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#e8c36e]/60 bg-[#e8c36e]/10 px-5 text-sm font-black text-[#f0cf7e] transition hover:bg-[#e8c36e]/20">
                  {lang === 'sq' ? 'Turizmi' : 'Tourism'}
                </a>
                <Link to="/historia-e-uck" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/30 bg-white/5 px-5 text-sm font-bold text-white transition hover:bg-white/15">
                  {t('openArchive')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              {settings.heroImageUrl
                ? settings.heroCredit && <p className="text-xs text-white/60">© {settings.heroCredit}</p>
                : photoCreditText('bjeshket') && <p className="text-xs text-white/60">© {photoCreditText('bjeshket')}</p>}
            </div>
            <div className="hx-rise relative hidden items-center justify-center lg:flex" style={{ ['--i' as string]: 2 }}>
              <span className="hidden" aria-hidden="true" />
              <div className="relative rounded-[32px] border border-white/15 bg-white/[0.06] p-6 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)] backdrop-blur-md">
                <img
                  src="/heritage/stema-kosoves.png"
                  alt={lang === 'sq' ? 'Stema e Republikës së Kosovës' : 'Coat of arms of the Republic of Kosovo'}
                  width={220}
                  height={244}
                  className="h-auto w-48 max-w-none self-center object-contain drop-shadow-[0_14px_30px_rgba(0,0,0,.45)] xl:w-56"
                />
              </div>
            </div>
            <img
              src="/heritage/stema-kosoves.png"
              alt=""
              width={56}
              height={62}
              className="absolute right-5 top-5 h-14 w-auto self-start object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,.4)] lg:hidden"
            />
          </div>
        </section>

        {/* ── At a glance ─────────────────────────────────────────────────── */}
        <section aria-labelledby="hx-glance">
          <h2 id="hx-glance" className="hx-eyebrow mb-4">{t('facts')}</h2>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border hx-rule bg-[var(--hx-rule)] sm:grid-cols-3 lg:grid-cols-5">
            {facts.map((f) => (
              <div key={f.k + f.v} className="bg-[var(--hx-card)] p-4 sm:p-5 last:col-span-2 sm:last:col-span-2 lg:last:col-span-1">
                <dt className="hx-year text-2xl sm:text-3xl">{f.k}</dt>
                <dd className="mt-1 text-sm font-bold" style={{ color: 'var(--hx-ink)' }}>{f.v}</dd>
                <dd className="hx-ink-3 text-xs">{f.l}</dd>
                <dd className="mt-1 text-xs uppercase tracking-wider hx-ink-3">{content.sources.get(f.src)?.publisher.split(' (')[0]}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ── Interactive 5-Era Explorer & Verified History Challenge ──────── */}
        <KosovoEraExplorer lang={lang} />
        <KosovoHistoryQuiz lang={lang} />

        {/* ── Why visit, then the places ──────────────────────────────────── */}
        <WhyVisitSection lang={lang} />
        <TourismSection lang={lang} />

        {/* ── Search ──────────────────────────────────────────────────────── */}
        <section aria-labelledby="hx-search" className="space-y-3">
          <h2 id="hx-search" className="sr-only">{t('search')}</h2>
          <div className="relative mx-auto max-w-2xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 opacity-50" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('searchPh')} aria-label={t('search')}
              className="hx-card min-h-14 w-full pl-12 pr-4 text-base" style={{ color: 'var(--hx-ink)' }} />
          </div>
          {query.trim().length > 1 && (
            <div className="mx-auto max-w-2xl" role="status">
              {results.length === 0 ? <p className="hx-ink-3 text-sm">{t('noResults')}</p> : (
                <ul className="hx-card divide-y hx-rule">
                  {results.slice(0, 8).map((e) => (
                    <li key={e.id}>
                      <Link to={entryPath(e)} className="flex items-start gap-3 p-4 hover:bg-[color-mix(in_srgb,var(--hx-brass-2)_8%,transparent)]">
                        <div className="min-w-0 flex-1">
                          <p className="hx-serif font-black leading-snug" style={{ color: 'var(--hx-ink)' }}>{pick(e.title, lang)}</p>
                          <p className="hx-ink-3 line-clamp-1 text-xs">{pick(e.summary, lang)}</p>
                        </div>
                        <EvidenceBadge status={e.evidence} lang={lang} className="hidden sm:inline-flex" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* ── Ten chapters ────────────────────────────────────────────────── */}
        <section id="hx-chapters" aria-labelledby="hx-ten" className="scroll-mt-24 space-y-6">
          <header className="max-w-3xl space-y-2">
            <p className="hx-eyebrow">{t('chapters')}</p>
            <h2 id="hx-ten" className="hx-serif text-4xl font-black leading-tight sm:text-5xl" style={{ color: 'var(--hx-ink)' }}>{t('ten')}</h2>
            <p className="hx-ink-2 text-base leading-relaxed">{t('tenLead')}</p>
          </header>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {KOSOVA_SECTIONS.map((s, i) => {
              const n = entriesOf(content, 'kosova', s.id).length;
              const curated = sectionPhotoFor('kosova', s.id);
              const creditText = curated ? photoCreditText(curated.photo) : undefined;
              const isWide = i === 0 || i === KOSOVA_SECTIONS.length - 1;
              return (
                <li key={s.id} className={isWide ? 'lg:col-span-2' : ''}>
                  <Link to={sectionPath('kosova', s.id)} className="hx-plate group flex h-full flex-col">
                    <div className="relative h-40 overflow-hidden sm:h-48">
                      <PlateArt hue={s.hue} seed={i + 1} className="absolute inset-0 h-full w-full" />
                      {curated && (
                        <Photo
                          name={curated.photo}
                          alt={curated.caption[lang]}
                          bare
                          noCredit
                          position={curated.position ?? 'center'}
                          className="!absolute inset-0 transition duration-700 group-hover:scale-105"
                        />
                      )}
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{ background: 'linear-gradient(155deg, rgba(7,15,42,0.28) 0%, rgba(7,15,42,0.58) 55%, rgba(7,15,42,0.82) 100%)' }}
                        aria-hidden="true"
                      />
                      {creditText && (
                        <span className="absolute bottom-2.5 left-3.5 max-w-[65%] truncate rounded bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur-sm">
                          © {creditText}
                        </span>
                      )}
                      <span className="hx-plate-numeral absolute bottom-2 right-4 text-7xl drop-shadow-[0_6px_18px_rgba(0,0,0,0.55)] sm:text-8xl" aria-hidden="true">{s.numeral}</span>
                    </div>
                    <div className="flex flex-1 flex-col gap-2 p-5">
                      <h3 className="hx-serif text-xl font-black leading-snug" style={{ color: 'var(--hx-ink)' }}>{s.title[lang]}</h3>
                      <p className="hx-ink-2 flex-1 text-sm leading-relaxed">{s.lead[lang]}</p>
                      <p className="hx-brass flex items-center justify-between pt-1 text-xs font-black">
                        <span>{n} {n === 1 ? t('entry') : t('entries')}</span>
                        <span className="inline-flex items-center gap-1">{t('read')}<ArrowUpRight className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" /></span>
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <AdBanner position="top" slotIndex={0} slotLabel="Pozicioni 1 · Kapitujt e Kosovës" className="max-w-none" />

        {/* ── The KLA archive: a major feature of its own ─────────────────── */}
        <section aria-labelledby="hx-uck" className="hx-uck-hero hx-grain relative isolate overflow-hidden rounded-[28px]">
          <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.15fr_1fr] lg:p-14">
            <div className="space-y-4">
              <p className="hx-eyebrow" style={{ color: '#ff8a98' }}>{t('uckKicker')} · ARK-1998/99</p>
              <h2 id="hx-uck" className="hx-serif text-4xl font-black leading-[0.95] text-white sm:text-6xl">{t('uckTitle')}</h2>
              <p className="max-w-xl text-[15px] leading-relaxed text-slate-200">{t('uckLead')}</p>
              <p className="max-w-xl rounded-xl border border-white/15 bg-white/5 p-3 text-xs leading-relaxed text-slate-300">
                <strong className="text-white">{t('method')}.</strong> {t('methodBody')}
              </p>
              <Link to="/historia-e-uck" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#c8102e] px-5 text-sm font-black text-white transition hover:bg-[#e0132f]">
                {t('uckBandCta')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <ol className="grid grid-cols-2 gap-2 self-end text-sm">
              {UCK_SECTIONS.map((s) => (
                <li key={s.id}>
                  <Link to={sectionPath('uck', s.id)} className="flex min-h-14 items-center gap-3 rounded-xl border border-white/15 bg-white/5 p-3 text-white backdrop-blur transition hover:border-[#ff4d63] hover:bg-white/10">
                    <span className="hx-serif w-7 shrink-0 text-lg font-black text-[#ff4d63]">{s.numeral}</span>
                    <span className="text-xs font-bold leading-tight">{s.title[lang]}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
          {uckHighlights.length > 0 && (
            <ul className="grid gap-px border-t border-white/10 bg-white/10 sm:grid-cols-3">
              {uckHighlights.map((e) => (
                <li key={e.id} className="bg-[rgba(10,4,5,.9)] p-4 sm:p-5">
                  <Link to={entryPath(e)} className="group block space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#ff8a98]">{formatHeritageDate(e.date, lang)}</p>
                    <p className="hx-serif text-base font-black leading-snug text-white group-hover:underline">{pick(e.title, lang)}</p>
                    <EvidenceBadge status={e.evidence} lang={lang} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ── State-building slice ────────────────────────────────────────── */}
        {milestones.length > 0 && (
          <section aria-labelledby="hx-state" className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
            <header className="space-y-3 lg:sticky lg:top-24 lg:self-start">
              <p className="hx-eyebrow">{KOSOVA_SECTIONS[3].numeral} · {KOSOVA_SECTIONS[3].title[lang]}</p>
              <h2 id="hx-state" className="hx-serif text-3xl font-black leading-tight sm:text-4xl" style={{ color: 'var(--hx-ink)' }}>
                {lang === 'sq' ? 'Ndërtimi i shtetit, hap pas hapi' : 'Building the state, step by step'}
              </h2>
              <p className="hx-ink-2 text-sm leading-relaxed">{KOSOVA_SECTIONS[3].lead[lang]}</p>
              <Link to={sectionPath('kosova', 'pavaresia')} className="hx-brass inline-flex items-center gap-1 text-sm font-black underline-offset-4 hover:underline">
                {t('timeline')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </header>
            <ol className="hx-chron space-y-1">
              {milestones.map((e) => (
                <li key={e.id} className="hx-chron-item pb-4">
                  <span className="hx-chron-dot" aria-hidden="true" />
                  <Link to={entryPath(e)} className="hx-card block p-4 transition hover:border-[var(--hx-brass-2)]">
                    <p className="hx-year text-sm">{formatHeritageDate(e.date, lang)}</p>
                    <p className="hx-serif mt-0.5 text-lg font-black leading-snug" style={{ color: 'var(--hx-ink)' }}>{pick(e.title, lang)}</p>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}

        <AdBanner position="inline" slotIndex={1} slotLabel="Pozicioni 2 · Turizmi & Kultura" className="max-w-none" />

        {/* ── Featured ────────────────────────────────────────────────────── */}
        <section aria-label={lang === 'sq' ? 'Të zgjedhura' : 'Featured'} className="grid gap-4 md:grid-cols-3">
          {entriesOf(content, 'kosova').filter((e) => e.featured).slice(0, 3).map((e) => (
            <EntryCard key={e.id} entry={e} lang={lang} photo={entryPhotoFor(e)} />
          ))}
        </section>

        {/* ── Trust ───────────────────────────────────────────────────────── */}
        <section aria-labelledby="hx-trust" className="hx-card space-y-6 p-6 sm:p-10">
          <header className="flex flex-wrap items-start gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ background: 'color-mix(in srgb, var(--hx-brass-2) 18%, transparent)', color: 'var(--hx-brass)' }}><ShieldCheck className="h-6 w-6" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="hx-trust" className="hx-serif text-2xl font-black sm:text-3xl" style={{ color: 'var(--hx-ink)' }}>{t('trustTitle')}</h2>
              <p className="hx-ink-2 mt-1 max-w-2xl text-sm leading-relaxed">
                {lang === 'sq'
                  ? 'Çdo artikull dhe shifër historike lidhet me burime parësore, mban status të qartë prove dhe i nënshtrohet rishikimit redaksional me dy redaktorë dhe korrigjimeve publike.'
                  : 'Every historical entry and figure links to primary sources, carries an explicit evidence status, and follows two-editor review standards with transparent public corrections.'}
              </p>
            </div>
          </header>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              [String(stats.total), lang === 'sq' ? 'artikuj të dokumentuar' : 'documented entries'],
              [String(stats.sources), lang === 'sq' ? 'burime parësore institucionale' : 'primary institutional sources'],
              [String(EVIDENCE_STATUSES.length), lang === 'sq' ? 'statuse prove të dalluara' : 'distinct evidence statuses'],
              stats.verified > 0
                ? [String(stats.verified), t('verifiedCount')]
                : ['SQ · EN', lang === 'sq' ? 'arkiv dygjuhësh i hapur' : 'open bilingual archive'],
            ].map(([v, l]) => (
              <div key={l} className="rounded-2xl border hx-rule p-4" style={{ background: 'color-mix(in srgb, var(--hx-paper) 45%, var(--hx-card))' }}>
                <dt className="hx-year text-3xl sm:text-4xl">{v}</dt>
                <dd className="hx-ink-3 mt-1 text-xs font-semibold leading-snug">{l}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h3 className="hx-eyebrow mb-3 flex items-center gap-2"><BookOpenCheck className="h-4 w-4" aria-hidden="true" />{t('evidenceScale')}</h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {EVIDENCE_STATUSES.map((s) => (
                <li key={s} className="space-y-1.5">
                  <EvidenceBadge status={s} lang={lang} />
                  <p className="hx-ink-3 text-xs leading-relaxed">{EVIDENCE[s].meaning[lang]}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <AdBanner position="banner" slotIndex={2} slotLabel="Pozicioni 3 · Fund Kosova" className="mt-6 max-w-none" />
      </div>
    </div>
  );
}
