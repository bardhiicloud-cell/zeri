import { useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock, Printer } from 'lucide-react';
import { usePageMeta } from '../../lib/usePageMeta';
import { useHeritage } from '../../lib/heritage/api';
import { entriesOf, entryById, sourcesFor } from '../../lib/heritage/content';
import { KIND_LABELS, ERA_LABELS, findSection, formatHeritageDate, pick, type HeritageArea } from '../../lib/heritage/types';
import { PHOTO_CREDITS } from '../../lib/heritage/photoCredits';
import { entryPhotoFor } from '../../lib/heritage/sectionPhotos';
import {
  ClaimsView, Crumbs, EntryMeta, EvidenceBadge, LangFallback, MediaFigure, Prose, SensitiveGate, SourceCitations, VerificationNote,
  entryPath, sectionPath, useHeritageLang, useJsonLd,
} from '../../components/heritage/Atoms';
import { EntryCard } from '../../components/heritage/Blocks';
import { Photo } from '../../components/heritage/Photo';
import AdBanner from '../../components/AdBanner';
import NotFoundPage from '../NotFoundPage';

/** /kosova/:section/:id and /historia-e-uck/:section/:id — one entry as a reading page. */
export default function HeritageEntryPage() {
  const { section: sectionId = '', id = '' } = useParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const area: HeritageArea = pathname.includes('/historia-e-uck') ? 'uck' : 'kosova';
  const { lang, t } = useHeritageLang();
  const { content, loading } = useHeritage();

  const entry = entryById(content, id);
  const section = findSection(area, sectionId);
  const valid = !!entry && !!section && entry.area === area && entry.section === sectionId;

  usePageMeta(entry ? pick(entry.title, lang) : t('kosovo'), entry ? pick(entry.summary, lang) : undefined);

  const jsonLd = useMemo(() => {
    if (!valid || !entry) return null;
    const url = typeof window !== 'undefined' ? window.location.href : '';
    return {
      '@context': 'https://schema.org',
      '@type': entry.kind === 'event' ? 'Event' : 'Article',
      [entry.kind === 'event' ? 'name' : 'headline']: pick(entry.title, lang),
      description: pick(entry.summary, lang),
      inLanguage: lang,
      mainEntityOfPage: url,
      ...(entry.date ? { [entry.kind === 'event' ? 'startDate' : 'datePublished']: entry.date.from } : {}),
      ...(entry.updatedAt ? { dateModified: entry.updatedAt } : {}),
      publisher: { '@type': 'Organization', name: 'Zëri i Qytetarëve' },
      citation: sourcesFor(content, entry).filter((s) => s.url).map((s) => s.url),
    };
  }, [valid, entry, lang, content]);
  useJsonLd(jsonLd);

  const chapterEntries = useMemo(() => entriesOf(content, area, sectionId), [content, area, sectionId]);
  const currentIndex = useMemo(() => chapterEntries.findIndex((e) => e.id === id), [chapterEntries, id]);
  const prevEntry = currentIndex > 0 ? chapterEntries[currentIndex - 1] : undefined;
  const nextEntry = currentIndex >= 0 && currentIndex < chapterEntries.length - 1 ? chapterEntries[currentIndex + 1] : undefined;
  const related = useMemo(() => chapterEntries.filter((e) => e.id !== id).slice(0, 3), [chapterEntries, id]);

  const readMinutes = useMemo(() => {
    if (!entry) return 1;
    const text = `${pick(entry.title, lang)} ${pick(entry.summary, lang)} ${pick(entry.body, lang)}`;
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 190));
  }, [entry, lang]);

  if (!valid || !entry || !section) {
    if (loading) {
      return (
        <div className={`hx ${area === 'uck' ? 'hx-uck' : ''} min-h-[60vh] px-4 py-12`}>
          <div className="mx-auto max-w-3xl space-y-4">
            <div className="hx-card h-8 w-40 animate-pulse" />
            <div className="hx-card h-14 w-3/4 animate-pulse" />
            <div className="hx-card h-64 w-full animate-pulse" />
          </div>
        </div>
      );
    }
    return <NotFoundPage />;
  }

  const base = area === 'uck' ? '/historia-e-uck' : '/kosova';
  const heroPhoto = entryPhotoFor(entry);
  const heroCredit = heroPhoto ? PHOTO_CREDITS[heroPhoto.photo] : undefined;

  const body = (
    <>
      {heroPhoto && (
        <figure className="hx-card overflow-hidden">
          <div className="relative aspect-[16/9] w-full overflow-hidden">
            <Photo
              name={heroPhoto.photo}
              alt={heroPhoto.caption[lang]}
              bare
              noCredit
              position={heroPhoto.position ?? 'center'}
              sizes="(max-width: 820px) 100vw, 820px"
              className="!absolute inset-0"
            />
          </div>
          <figcaption className="hx-ink-3 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs hx-rule">
            <span className="font-semibold" style={{ color: 'var(--hx-ink-2)' }}>{heroPhoto.caption[lang]}</span>
            {heroCredit && (
              <a href={heroCredit.source} target="_blank" rel="noopener noreferrer" className="hover:underline">
                © {heroCredit.author} · {heroCredit.license}
              </a>
            )}
          </figcaption>
        </figure>
      )}
      <LangFallback entry={entry} lang={lang} />
      <Prose text={pick(entry.body, lang)} dropcap />
      {entry.media.map((m) => <MediaFigure key={m.id} media={m} lang={lang} />)}
      <ClaimsView entry={entry} content={content} lang={lang} />
    </>
  );

  return (
    <div data-no-translate className={`hx hx-page ${area === 'uck' ? 'hx-uck' : 'hx-state'} rounded-3xl overflow-x-clip`}>
      <article className="mx-auto max-w-[820px] space-y-8 px-4 pb-20 pt-4 sm:px-6 lg:pt-6">
        <Crumbs items={[
          { to: '/', label: t('home') },
          { to: base, label: area === 'uck' ? t('uckTitle') : t('kosovo') },
          { to: sectionPath(area, section.id), label: section.title[lang] },
          { label: pick(entry.title, lang) },
        ]} />

        <header className="space-y-4">
          <p className="hx-eyebrow">{section.numeral} · {KIND_LABELS[entry.kind][lang]}{entry.era ? ` · ${ERA_LABELS[entry.era][lang]}` : ''}</p>
          <h1 className="hx-serif text-4xl font-black leading-[1.02] sm:text-5xl" style={{ color: 'var(--hx-ink)' }}>{pick(entry.title, lang)}</h1>
          <p className="hx-serif text-xl italic leading-snug" style={{ color: 'var(--hx-ink-2)' }}>{pick(entry.summary, lang)}</p>
          <div className="flex flex-wrap items-center gap-3 border-y py-3 hx-rule">
            <EvidenceBadge status={entry.evidence} lang={lang} />
            <EntryMeta entry={entry} lang={lang} />
            <span className="hx-ink-3 inline-flex items-center gap-1 text-xs font-semibold">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />~{readMinutes} {t('minutes')}
            </span>
            <button type="button" onClick={() => window.print()} className="hx-ink-3 ml-auto inline-flex items-center gap-1.5 text-xs font-bold hover:underline"><Printer className="h-4 w-4" aria-hidden="true" />{t('printPage')}</button>
          </div>
        </header>

        {area === 'kosova' && (
          <AdBanner position="top" slotIndex={0} slotLabel="Pozicioni 1 · Krye Artikulli" className="max-w-none" />
        )}

        {entry.sensitive === 'none'
          ? body
          : <SensitiveGate id={`entry-${entry.id}`} kind={entry.sensitive} lang={lang} onLeave={() => navigate(sectionPath(area, section.id))}>{body}</SensitiveGate>}

        {entry.corrections.length > 0 && (
          <section aria-labelledby="hx-corr" className="hx-card p-5">
            <h2 id="hx-corr" className="hx-eyebrow mb-2">{t('corrections')}</h2>
            <ul className="space-y-1.5 text-sm">{entry.corrections.map((c, i) => <li key={i}><strong>{c.at}</strong> — {pick(c.text, lang)}</li>)}</ul>
          </section>
        )}

        {area === 'kosova' && (
          <AdBanner position="article" slotIndex={1} slotLabel="Pozicioni 2 · Pas Leximit" className="max-w-none" />
        )}

        <section aria-labelledby="hx-src" className="hx-card space-y-4 p-5 sm:p-7">
          <h2 id="hx-src" className="hx-eyebrow">{t('sources')}</h2>
          <SourceCitations sources={sourcesFor(content, entry)} lang={lang} />
          <VerificationNote entry={entry} lang={lang} />
          <p className="hx-ink-3 text-xs">{t('version')} {entry.version}{entry.updatedAt ? ` · ${t('updated')} ${formatHeritageDate({ from: entry.updatedAt.slice(0, 10), precision: 'day' }, lang)}` : ''}</p>
        </section>

        {(prevEntry || nextEntry) && (
          <nav aria-label={lang === 'sq' ? 'Shënimet fqinje' : 'Adjacent entries'} className="grid gap-3 border-t pt-6 hx-rule sm:grid-cols-2">
            {prevEntry ? (
              <Link to={entryPath(prevEntry)} className="hx-card group flex items-center gap-3 p-4 transition hover:border-[var(--hx-brass-2)]">
                <ArrowLeft className="h-5 w-5 shrink-0 transition group-hover:-translate-x-0.5" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="hx-eyebrow block">{lang === 'sq' ? 'Shënimi i mëparshëm' : 'Previous entry'}</span>
                  <span className="hx-serif block truncate font-black" style={{ color: 'var(--hx-ink)' }}>{pick(prevEntry.title, lang)}</span>
                </span>
              </Link>
            ) : <span />}
            {nextEntry && (
              <Link to={entryPath(nextEntry)} className="hx-card group flex items-center justify-end gap-3 p-4 text-right transition hover:border-[var(--hx-brass-2)]">
                <span className="min-w-0">
                  <span className="hx-eyebrow block">{lang === 'sq' ? 'Shënimi tjetër' : 'Next entry'}</span>
                  <span className="hx-serif block truncate font-black" style={{ color: 'var(--hx-ink)' }}>{pick(nextEntry.title, lang)}</span>
                </span>
                <ArrowRight className="h-5 w-5 shrink-0 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            )}
          </nav>
        )}

        {related.length > 0 && (
          <section aria-labelledby="hx-rel" className="space-y-4">
            <h2 id="hx-rel" className="hx-eyebrow">{t('related')}</h2>
            <div className="grid gap-4 md:grid-cols-3">{related.map((e) => <EntryCard key={e.id} entry={e} lang={lang} photo={entryPhotoFor(e)} />)}</div>
          </section>
        )}

        {area === 'kosova' && (
          <AdBanner position="banner" slotIndex={2} slotLabel="Pozicioni 3 · Fund Artikulli" className="max-w-none" />
        )}
      </article>
    </div>
  );
}
