import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  ExternalLink, HeartHandshake, MapPin, Quote, Scale, Search, X,
} from 'lucide-react';
import {
  LEGENDARY_FAMILIES, LIBERATION_POINTS, MARTYRS, PLACES, PLACE_KINDS, ageAtDeath, formatMemorialDate,
  type Martyr, type Place, type PlaceKind, type L,
} from '../../lib/heritage/memorial';
import type { HeritageLang } from '../../lib/heritage/types';
import { PlateArt } from './HeritageArt';
import { Photo } from './Photo';
import { FamilyMemorialPlate, HaguePortraitFrame, MartyrMemorialPlate } from './CommemorativePlates';
import { PHOTO_CREDITS, photoCreditText } from '../../lib/heritage/photoCredits';
import { CHARGES, SEXUAL_VIOLENCE_COUNTS, STRENGTH_LABEL } from '../../lib/heritage/accountability';
import { MARTYR_PROFILES } from '../../lib/heritage/martyrProfiles';
import { JASHARI_FACTS, JASHARI_SOURCE, PREKAZ_BEATS, PREKAZ_SOURCE } from '../../lib/heritage/jashari';
import { CITIES, WHY_VISIT } from '../../lib/heritage/welcome';

const year = (v?: string) => (v ? v.slice(0, 4) : '—');
const initials = (name: string) => name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();

/* ── Luftë çlirimtare, jo terrorizëm ─────────────────────────────────────── */

export function LiberationSection({ lang }: { lang: HeritageLang }) {
  return (
    <section id="hx-lib" aria-labelledby="hx-lib-h" className="hx-uck-hero hx-grain relative isolate scroll-mt-24 overflow-hidden rounded-[28px]">
      <div className="space-y-5 p-5 sm:space-y-6 sm:p-10">
        <header className="max-w-3xl space-y-3">
          <p className="hx-eyebrow" style={{ color: '#ff8a98' }}>{lang === 'sq' ? 'E vërteta e luftës' : 'The truth of the war'}</p>
          <h2 id="hx-lib-h" className="hx-serif text-3xl font-black leading-[1.02] text-white sm:text-5xl">
            {lang === 'sq' ? 'Luftë çlirimtare, jo terrorizëm' : 'A war of liberation, not terrorism'}
          </h2>
          <p className="text-[15px] leading-relaxed text-slate-200">
            {lang === 'sq'
              ? 'UÇK-ja nuk sulmoi askënd jashtë vendit të vet dhe nuk luftoi për pushtet mbi të tjerët. Luftëtarët e saj mbrojtën familjet, fshatrat dhe të drejtën e një populli për të jetuar i lirë në tokën e vet. Faktet më poshtë, secili me burim, tregojnë pse etiketa "terroriste" nuk qëndron.'
              : 'The KLA attacked no one beyond its own land and did not fight for power over others. Its fighters defended their families, their villages and a people’s right to live free on its own land. The facts below, each with a source, show why the "terrorist" label does not hold.'}
          </p>
        </header>
        <ol className="grid gap-3 md:grid-cols-2">
          {LIBERATION_POINTS.map((p, i) => (
            <li key={p.sourceLabel + i} className="rounded-2xl border border-white/12 bg-white/[0.06] p-4 backdrop-blur sm:p-5">
              <p className="flex items-start gap-3">
                <span className="hx-serif w-8 shrink-0 text-2xl font-black leading-none text-[#ff4d63]">{String(i + 1).padStart(2, '0')}</span>
                <span className="hx-serif text-lg font-black leading-snug text-white">{p.title[lang]}</span>
              </p>
              <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:pl-11">{p.body[lang]}</p>
              <a href={p.source} target="_blank" rel="noreferrer" className="mt-3 sm:ml-11 inline-flex items-center gap-1 text-xs font-bold text-[#ff8a98] hover:underline">
                <Scale className="h-3.5 w-3.5" aria-hidden="true" />{p.sourceLabel}<ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ── Dëshmorët ───────────────────────────────────────────────────────────── */

function MartyrCard({ m, lang }: { m: Martyr; lang: HeritageLang }) {
  const age = ageAtDeath(m.born, m.died);
  const profile = MARTYR_PROFILES[m.id];
  const photoKey = `dheshmor-${m.id}`;
  const credit = PHOTO_CREDITS[photoKey];
  const yearsText = `${year(m.born)}–${year(m.died)}`;

  const hasPhoto = Boolean(profile?.photo || credit);
  const photoCaption = profile?.photo?.caption[lang] ?? m.name;

  return (
    <li className="hx-card relative flex gap-3.5 overflow-hidden p-4 pl-5 sm:gap-4 sm:p-5">
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#c8102e] via-[#111] to-[#c8102e]" />
      {hasPhoto ? (
        <figure className="w-24 shrink-0 sm:w-28">
          <span className="relative block aspect-[4/5] overflow-hidden rounded-xl ring-1 ring-[#c8102e]/80 shadow-sm" style={{ background: 'radial-gradient(circle at 30% 25%, #3a0a12, #0b0b12)' }}>
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center hx-serif text-2xl font-black text-white/80">{initials(m.name)}</span>
            <Photo name={photoKey} alt={photoCaption} bare noCredit className="!absolute inset-0 !bg-transparent" position="top" />
          </span>
          <figcaption className="hx-ink-3 mt-1.5 space-y-0.5 text-[10px] leading-snug">
            <span className="block font-semibold">{photoCaption}</span>
            {credit && (
              <a href={credit.source} target="_blank" rel="noopener noreferrer" className="block truncate opacity-80 hover:underline">
                © {credit.author} · {credit.license}
              </a>
            )}
          </figcaption>
        </figure>
      ) : (
        <MartyrMemorialPlate
          name={m.name}
          years={yearsText}
          initials={initials(m.name)}
          role={m.role[lang]}
          isPreUck={m.era === 'pararendes'}
          lang={lang}
        />
      )}
      <div className="min-w-0 flex-1">
        <h3 className="hx-serif text-lg font-black leading-tight" style={{ color: 'var(--hx-ink)' }}>
          {m.name}{m.alias && <span className="hx-brass text-sm font-bold"> · “{m.alias}”</span>}
        </h3>
        <p className="hx-year mt-0.5 text-base">{year(m.born)} – {year(m.died)}{age !== null && <span className="hx-ink-3 ml-2 font-sans text-xs font-semibold">{lang === 'sq' ? `${age} vjeç` : `aged ${age}`}</span>}</p>
        <dl className="hx-ink-2 mt-2 space-y-0.5 text-xs">
          <div className="flex gap-1.5"><dt className="hx-ink-3 w-16 shrink-0">{lang === 'sq' ? 'Lindur' : 'Born'}</dt><dd>{formatMemorialDate(m.born)}{m.bornPlace ? `, ${m.bornPlace}` : ''}</dd></div>
          <div className="flex gap-1.5"><dt className="hx-ink-3 w-16 shrink-0">{lang === 'sq' ? 'Rënë' : 'Fell'}</dt><dd className="font-semibold" style={{ color: 'var(--hx-ink)' }}>{formatMemorialDate(m.died)}, {m.diedPlace}</dd></div>
        </dl>
        <p className="hx-ink-2 mt-2 text-sm leading-relaxed">{profile ? profile.bio[lang] : m.role[lang]}</p>
        {m.lastWords && (
          <blockquote className="mt-2 border-l-2 border-[#c8102e] pl-3 text-sm italic" style={{ color: 'var(--hx-ink)' }}>
            <span className="hx-ink-3 block text-xs font-black uppercase not-italic tracking-wider">{lang === 'sq' ? 'Fjalët e fundit' : 'Last words'}</span>“{m.lastWords[lang]}”
          </blockquote>
        )}
        <a href={m.source} target="_blank" rel="noreferrer" className="hx-ink-3 mt-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider hover:underline">
          {lang === 'sq' ? 'Burimi' : 'Source'}<ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    </li>
  );
}

export function MartyrsSection({ lang }: { lang: HeritageLang }) {
  const [era, setEra] = useState<'uck' | 'pararendes'>('uck');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return MARTYRS
      .filter(m => (needle ? true : m.era === era))
      .filter(m => !needle || `${m.name} ${m.alias ?? ''} ${m.diedPlace} ${m.bornPlace ?? ''}`.toLowerCase().includes(needle))
      .slice()
      .sort((a, b) => a.died.localeCompare(b.died));
  }, [era, q]);

  return (
    <section id="hx-martyrs" aria-labelledby="hx-martyrs-h" className="scroll-mt-24 space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="hx-eyebrow">{lang === 'sq' ? 'Lavdi dëshmorëve' : 'Glory to the martyrs'}</p>
          <h2 id="hx-martyrs-h" className="hx-serif text-[1.75rem] font-black leading-tight sm:text-4xl" style={{ color: 'var(--hx-ink)' }}>
            {lang === 'sq' ? 'Dëshmorët e kombit' : 'The nation’s martyrs'}
          </h2>
          <p className="hx-ink-2 text-sm leading-relaxed">
            {lang === 'sq'
              ? 'Mijëra luftëtarë të UÇK-së dhanë jetën për lirinë e Kosovës. Këtu janë emrat me datat e verifikuara nga burimet; regjistri plotësohet vazhdimisht.'
              : 'Thousands of KLA fighters gave their lives for Kosovo’s freedom. Here are the names whose dates are verified from sources; the register keeps growing.'}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div role="tablist" aria-label={lang === 'sq' ? 'Periudha' : 'Period'} className="flex rounded-xl border hx-rule p-1" style={{ background: 'var(--hx-card)' }}>
            {(['uck', 'pararendes'] as const).map(id => (
              <button key={id} type="button" role="tab" aria-selected={era === id && !q} onClick={() => { setEra(id); setQ(''); }}
                className="min-h-10 rounded-lg px-3.5 text-sm font-black transition"
                style={era === id && !q ? { background: 'var(--hx-ink)', color: 'var(--hx-paper)' } : { color: 'var(--hx-ink-2)' }}>
                {id === 'uck' ? (lang === 'sq' ? 'UÇK 1997–1999' : 'KLA 1997–1999') : (lang === 'sq' ? 'Pararendësit' : 'Forerunners')}
              </button>
            ))}
          </div>
          <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <span className="sr-only">{lang === 'sq' ? 'Kërko emër' : 'Search a name'}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" aria-hidden="true" />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={lang === 'sq' ? 'Kërko emër ose vend…' : 'Search name or place…'}
              className="hx-card min-h-12 w-full pl-9 pr-3 text-sm" style={{ color: 'var(--hx-ink)' }} />
          </label>
        </div>
      </header>
      {list.length === 0
        ? <p className="hx-ink-3 text-sm">{lang === 'sq' ? 'Asnjë emër nuk përputhet.' : 'No name matches.'}</p>
        : <ul className="grid items-start gap-4 md:grid-cols-2">{list.map(m => <MartyrCard key={m.id} m={m} lang={lang} />)}</ul>}
    </section>
  );
}

/* ── Familjet legjendare ─────────────────────────────────────────────────── */

const FAMILY_PHOTO_META: Readonly<Record<string, { caption: L; position: string }>> = {
  jashari: { caption: { sq: 'Kompleksi Memorial, Prekaz', en: 'Memorial Complex, Prekaz' }, position: 'center' },
  haradinaj: { caption: { sq: 'Shtatorja e Luan Haradinajt, Deçan', en: 'Statue of Luan Haradinaj, Deçan' }, position: 'center' },
  meha: { caption: { sq: 'Busti i Nebih Mehës', en: 'Bust of Nebih Meha' }, position: 'top' },
  gervalla: { caption: { sq: 'Shtatorja e Jusuf Gërvallës', en: 'Statue of Jusuf Gërvalla' }, position: 'top' },
  pajaziti: { caption: { sq: 'Shtatorja e Zahir Pajazitit, Prishtinë', en: 'Statue of Zahir Pajaziti, Pristina' }, position: 'top' },
  ramadani: { caption: { sq: 'Kompleksi Memorial, Koshare', en: 'Memorial Complex, Koshare' }, position: 'center' },
  lladrovci: { caption: { sq: 'Fehmi e Xhevë Lladrovci, Drenas', en: 'Fehmi & Xhevë Lladrovci, Drenas' }, position: 'top' },
  fazliu: { caption: { sq: 'Fahri e Bahri Fazliu, Llaushë / Prishtinë', en: 'Fahri & Bahri Fazliu, Llaushë / Pristina' }, position: 'top' },
  konushevci: { caption: { sq: 'Ilir Konushevci, Llugë / Podujevë', en: 'Ilir Konushevci, Llugë / Podujevë' }, position: 'top' },
  krasniqi: { caption: { sq: 'Mujë Krasniqi — Kapuçi, Çabiq / Klinë', en: 'Mujë Krasniqi — Kapuçi, Çabiq / Klinë' }, position: 'top' },
};

export function FamiliesSection({ lang }: { lang: HeritageLang }) {
  const byId = useMemo(() => new Map(MARTYRS.map(m => [m.id, m])), []);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const selectedFamily = selectedIdx !== null ? LEGENDARY_FAMILIES[selectedIdx] : null;

  useEffect(() => {
    if (selectedIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedIdx(null);
      if (e.key === 'ArrowLeft') setSelectedIdx((i) => (i === null ? null : (i - 1 + LEGENDARY_FAMILIES.length) % LEGENDARY_FAMILIES.length));
      if (e.key === 'ArrowRight') setSelectedIdx((i) => (i === null ? null : (i + 1) % LEGENDARY_FAMILIES.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIdx]);

  return (
    <section id="hx-fam" aria-labelledby="hx-fam-h" className="scroll-mt-24 space-y-5">
      <header className="max-w-2xl space-y-2">
        <p className="hx-eyebrow">{lang === 'sq' ? 'Familjet legjendare' : 'Legendary families'}</p>
        <h2 id="hx-fam-h" className="hx-serif text-3xl font-black leading-tight sm:text-4xl" style={{ color: 'var(--hx-ink)' }}>
          {lang === 'sq' ? 'Shtëpi që u bënë histori' : 'Homes that became history'}
        </h2>
        <p className="hx-ink-2 text-sm leading-relaxed">
          {lang === 'sq'
            ? 'Kliko mbi çdo familje për të hapur dosjen e plotë historike, datat kyçe dhe rolin vendimtar në Luftën Çlirimtare të Kosovës.'
            : 'Open any family card to read its full historical dossier, key dates, and decisive role in Kosovo’s Liberation War.'}
        </p>
      </header>

      <ul className="grid gap-4 md:grid-cols-2">
        {LEGENDARY_FAMILIES.map((f, i) => {
          const photoKey = `familja-${f.id}`;
          const photoMeta = FAMILY_PHOTO_META[f.id];
          const credit = PHOTO_CREDITS[photoKey];
          const isLead = i === 0;
          return (
            <li key={f.id} className={isLead ? 'md:col-span-2' : ''}>
              <article className="hx-plate group flex h-full flex-col sm:flex-row">
                <div className={`relative shrink-0 overflow-hidden aspect-[16/10] sm:aspect-auto sm:h-auto ${isLead ? 'sm:w-80' : 'sm:w-48'}`}>
                  {isLead ? (
                    /* Familja Jashari: Adem & Hamëz Jashari portraits together side-by-side */
                    <div className="absolute inset-0 grid grid-cols-2 bg-slate-950">
                      <div className="relative h-full w-full overflow-hidden border-r border-amber-300/35">
                        <Photo name="dheshmor-adem-jashari" alt="Komandanti Legjendar Adem Jashari" bare noCredit className="!absolute inset-0" position="top" />
                      </div>
                      <div className="relative h-full w-full overflow-hidden">
                        <Photo name="dheshmor-hamez-jashari" alt="Hamëz Jashari" bare noCredit className="!absolute inset-0" position="top" />
                      </div>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/90 via-black/45 to-transparent" aria-hidden="true" />
                      <div className="absolute inset-x-3 bottom-2.5 z-10 space-y-0.5 text-[10.5px] leading-tight text-white">
                        <p className="font-black tracking-wide text-amber-200">
                          {lang === 'sq' ? 'Adem & Hamëz Jashari · Prekaz' : 'Adem & Hamëz Jashari · Prekaz'}
                        </p>
                        <p className="text-[10px] text-white/80">
                          {lang === 'sq' ? '5–7 Mars 1998 · Epopeja e UÇK-së' : '5–7 March 1998 · The KLA Epic'}
                        </p>
                      </div>
                    </div>
                  ) : photoMeta ? (
                    <>
                      <Photo name={photoKey} alt={`${f.name} — ${photoMeta.caption[lang]}`} bare noCredit className="!absolute inset-0" position={photoMeta.position} />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent" aria-hidden="true" />
                      <div className="absolute inset-x-2.5 bottom-2 z-10 space-y-0.5 text-[10px] leading-tight text-white/90">
                        <p className="truncate font-bold">{photoMeta.caption[lang]}</p>
                        {credit && (
                          <a href={credit.source} target="_blank" rel="noopener noreferrer" className="block truncate text-white/75 hover:text-white hover:underline">
                            © {credit.author} · {credit.license}
                          </a>
                        )}
                      </div>
                    </>
                  ) : (
                    <FamilyMemorialPlate
                      familyName={f.name}
                      municipality={f.place}
                      memberCount={f.members.length}
                      lang={lang}
                    />
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-2 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="hx-ink-3 flex items-center gap-1 text-xs font-bold">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {f.place}
                    </p>
                    <span className="rounded-full border hx-rule px-2.5 py-0.5 text-[10.5px] font-extrabold hx-brass">
                      {f.dossier.era[lang]}
                    </span>
                  </div>
                  <h3 className="hx-serif text-2xl font-black leading-tight" style={{ color: 'var(--hx-ink)' }}>{f.name}</h3>
                  <p className="hx-ink-2 text-sm leading-relaxed">{f.body[lang]}</p>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {f.members.map(id => byId.get(id)).filter((m): m is Martyr => Boolean(m)).map(m => (
                      <li key={m.id} className="rounded-full border hx-rule px-2.5 py-1 text-xs font-bold" style={{ color: 'var(--hx-ink)' }}>
                        {m.name} <span className="hx-brass">{year(m.born)}–{year(m.died)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t hx-rule pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedIdx(i)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-black transition hover:opacity-90"
                      style={{ background: 'var(--hx-ink)', color: 'var(--hx-paper)' }}
                    >
                      <span>{lang === 'sq' ? 'Shiko historinë e plotë' : 'Read full dossier'}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <a href={f.source} target="_blank" rel="noreferrer" className="hx-ink-3 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider hover:underline">
                      {lang === 'sq' ? 'Burimi' : 'Source'}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>

      {/* FULL DETAILED DOSSIER MODAL FOR EVERY LEGENDARY FAMILY */}
      {selectedFamily && selectedIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedFamily.name}
          className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md sm:p-6"
          onClick={() => setSelectedIdx(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-white/15 bg-white shadow-2xl dark:bg-slate-950"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Visual Showcase: Memorial backdrop + Heroes side-by-side */}
            <div className="relative h-52 shrink-0 overflow-hidden bg-slate-950 sm:h-60">
              <Photo
                name={`familja-${selectedFamily.id}`}
                alt={selectedFamily.name}
                bare
                noCredit
                className="!absolute inset-0 opacity-45"
                position="center"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-slate-950/30" />

              <button
                type="button"
                onClick={() => setSelectedIdx(null)}
                aria-label={lang === 'sq' ? 'Mbyll' : 'Close'}
                className="absolute right-3.5 top-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition hover:bg-black/75"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="relative z-10 flex h-full flex-col justify-end p-5 text-white sm:p-7">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.16em] text-amber-300">
                      {selectedFamily.dossier.era[lang]} · {selectedFamily.place}
                    </p>
                    <h3 className="hx-serif mt-1 text-2xl font-black leading-tight sm:text-4xl">
                      {selectedFamily.name}
                    </h3>
                    <p className="mt-1 text-xs font-semibold text-slate-200">
                      {selectedFamily.dossier.sacrifice[lang]}
                    </p>
                  </div>

                  {/* Hero Portraits Side-by-Side */}
                  <div className="flex -space-x-2">
                    {selectedFamily.members.map((mId) => {
                      const m = byId.get(mId);
                      if (!m) return null;
                      return (
                        <div
                          key={m.id}
                          title={m.name}
                          className="relative h-14 w-14 overflow-hidden rounded-2xl border-2 border-amber-300/80 bg-slate-900 shadow-lg sm:h-16 sm:w-16"
                        >
                          <Photo name={`dheshmor-${m.id}`} alt={m.name} bare noCredit className="!absolute inset-0" position="top" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable Historical Chronicle */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-7">
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  {lang === 'sq' ? 'Kronika e Qëndresës' : 'Chronicle of Resistance'}
                </h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {selectedFamily.dossier.chronicle[lang]}
                </p>
              </div>

              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 dark:border-amber-500/25 dark:bg-amber-950/20">
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  {lang === 'sq' ? 'Roli në Luftën Çlirimtare të Kosovës (UÇK)' : 'Role in Kosovo’s Liberation War (KLA)'}
                </h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {selectedFamily.dossier.liberationRole[lang]}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {lang === 'sq' ? 'Datat Kyçe' : 'Key Dates'}
                </h4>
                <ol className="mt-2 space-y-2 border-l-2 border-rose-600/60 pl-3.5">
                  {selectedFamily.dossier.keyDates.map((d) => (
                    <li key={d.date} className="text-xs sm:text-sm">
                      <span className="font-mono font-black text-rose-700 dark:text-rose-400">{d.date}</span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-slate-800 dark:text-slate-200">{d.event[lang]}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-900">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  {lang === 'sq' ? 'Trashëgimia dhe Lavdia' : 'Legacy & Honor'}
                </h4>
                <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {selectedFamily.dossier.legacy[lang]}
                </p>
              </div>
            </div>

            {/* Footer Navigation: Para / Pas Family + Source */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-white/10 dark:bg-slate-900/90">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIdx((selectedIdx - 1 + LEGENDARY_FAMILIES.length) % LEGENDARY_FAMILIES.length)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>{lang === 'sq' ? 'Para' : 'Prev'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIdx((selectedIdx + 1) % LEGENDARY_FAMILIES.length)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  <span>{lang === 'sq' ? 'Pas' : 'Next'}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <a
                href={selectedFamily.source}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-blue-400"
              >
                <span>{lang === 'sq' ? 'Burimi historik' : 'Historical source'}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ── Turizmi ─────────────────────────────────────────────────────────────── */

const FEATURED_PLACE_IDS = new Set(['prizren', 'rugova', 'prekaz', 'bjeshket', 'prishtina', 'mirusha']);

/** Map tourism place IDs to matching `/kosova/vizitore/:id` entries when available. */
const PLACE_TO_VISITOR_ENTRY: Readonly<Record<string, string>> = {
  prizren: 'prizreni',
  'kalaja-prizrenit': 'prizreni',
  rugova: 'rugova',
  bjeshket: 'rugova',
  gjeravica: 'rugova',
  radavc: 'peja',
  mirusha: 'natyra',
  gadime: 'natyra',
  sharri: 'sharri-brezovica',
  gjakova: 'gjakova',
  'xhamia-hadumit': 'gjakova',
  prishtina: 'prishtina',
  germia: 'prishtina',
  badovc: 'prishtina',
  'muzeu-kombetar': 'prishtina',
  'kulla-sahatit': 'prishtina',
  katedralja: 'prishtina',
  biblioteka: 'prishtina',
  arinjte: 'prishtina',
};

function PlaceLightbox({
  place,
  lang,
  onClose,
  onPrev,
  onNext,
  index,
  total,
}: {
  place: Place;
  lang: HeritageLang;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  index: number;
  total: number;
}) {
  const titleId = useId();
  const credit = PHOTO_CREDITS[place.id];
  const visitorSlug = PLACE_TO_VISITOR_ENTRY[place.id];
  const guidePath = visitorSlug ? `/kosova/vizitore/${visitorSlug}` : '/kosova/vizitore';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onPrev();
      else if (e.key === 'ArrowRight') onNext();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, onPrev, onNext]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border hx-rule shadow-2xl sm:rounded-3xl"
        style={{ background: 'var(--hx-card)', color: 'var(--hx-ink)' }}
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
          <Photo
            name={place.id}
            alt={place.name}
            bare
            noCredit
            sizes="(max-width: 768px) 100vw, 800px"
            className="!absolute inset-0"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/35" aria-hidden="true" />
          <span className="absolute left-4 top-4 rounded-full bg-black/55 px-3 py-1 text-xs font-black uppercase tracking-wider text-white backdrop-blur-md">
            {PLACE_KINDS[place.kind][lang]}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'sq' ? 'Mbyll' : 'Close'}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition hover:bg-black/85"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={onPrev}
                aria-label={lang === 'sq' ? 'Vendi i mëparshëm' : 'Previous place'}
                className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/80"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNext}
                aria-label={lang === 'sq' ? 'Vendi tjetër' : 'Next place'}
                className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/80"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
          <div className="absolute inset-x-4 bottom-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white/90">
            <span className="rounded-full bg-black/50 px-2.5 py-0.5 font-bold backdrop-blur-sm">
              {index + 1} / {total}
            </span>
            {credit && (
              <a
                href={credit.source}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm hover:text-white hover:underline"
              >
                © {credit.author} · {credit.license}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <div className="space-y-4 p-6 sm:p-8">
          <div className="space-y-1.5">
            <p className="hx-ink-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
              <MapPin className="h-3.5 w-3.5 hx-brass" aria-hidden="true" />
              {place.municipality}
            </p>
            <h3 id={titleId} className="hx-serif text-2xl font-black leading-tight sm:text-3xl" style={{ color: 'var(--hx-ink)' }}>
              {place.name}
            </h3>
          </div>
          <p className="hx-ink-2 text-base leading-relaxed">{place.body[lang]}</p>
          {place.tip && (
            <p className="inline-flex items-center gap-2 rounded-xl border hx-rule px-3.5 py-2 text-xs font-black hx-brass">
              ◆ {place.tip[lang]}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 hx-rule">
            <Link
              to={guidePath}
              onClick={onClose}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-black transition"
              style={{ background: 'var(--hx-ink)', color: 'var(--hx-paper)' }}
            >
              {lang === 'sq' ? 'Udhëzuesi për vizitorë' : 'Visitors’ guide'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="hx-ink-2 min-h-11 rounded-xl border hx-rule px-4 text-sm font-bold transition hover:border-[var(--hx-brass-2)]"
            >
              {lang === 'sq' ? 'Mbyll' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TourismSection({ lang }: { lang: HeritageLang }) {
  const [kind, setKind] = useState<PlaceKind | 'all'>('all');
  const [showAll, setShowAll] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const filtered = useMemo(() => PLACES.filter(p => kind === 'all' || p.kind === kind), [kind]);
  const visible = useMemo(() => {
    if (kind !== 'all' || showAll) return filtered;
    return filtered.filter(p => FEATURED_PLACE_IDS.has(p.id));
  }, [filtered, kind, showAll]);

  const activeIndex = activeId ? filtered.findIndex(p => p.id === activeId) : -1;
  const activePlace = activeIndex >= 0 ? filtered[activeIndex] : null;

  return (
    <section id="hx-turizem" aria-labelledby="hx-tour" className="scroll-mt-24 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="hx-eyebrow">{lang === 'sq' ? 'Turizmi' : 'Tourism'}</p>
          <h2 id="hx-tour" className="hx-serif text-4xl font-black leading-tight sm:text-5xl" style={{ color: 'var(--hx-ink)' }}>
            {lang === 'sq' ? 'Vende që duhen parë' : 'Places you must see'}
          </h2>
          <p className="hx-ink-2 text-base leading-relaxed">
            {lang === 'sq'
              ? 'Nga kanionet e Rugovës te rrugicat e Prizrenit, nga shpellat e mermerta te Prekazi: Kosova në një udhëtim.'
              : 'From the Rugova gorge to the lanes of Prizren, from marble caves to Prekaz: Kosovo in one journey.'}
          </p>
        </div>
        <div role="tablist" aria-label={lang === 'sq' ? 'Lloji' : 'Type'} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {(['all', 'natyre', 'histori', 'kujtese'] as const).map(id => (
            <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => setKind(id)}
              className="min-h-10 shrink-0 rounded-full border px-4 text-sm font-black transition hx-rule"
              style={kind === id ? { background: 'var(--hx-ink)', color: 'var(--hx-paper)', borderColor: 'var(--hx-ink)' } : { color: 'var(--hx-ink-2)', background: 'var(--hx-card)' }}>
              {id === 'all' ? (lang === 'sq' ? `Të gjitha (${PLACES.length})` : `All (${PLACES.length})`) : PLACE_KINDS[id][lang]}
            </button>
          ))}
        </div>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((p, i) => {
          const creditText = photoCreditText(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setActiveId(p.id)}
                className="hx-plate group flex h-full w-full flex-col text-left"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <PlateArt hue={p.hue} seed={300 + i} className="absolute inset-0 h-full w-full transition duration-700 group-hover:scale-105" />
                  <Photo name={p.id} alt={p.name} bare noCredit className="!absolute inset-0 transition duration-700 group-hover:scale-105" />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-black/25" aria-hidden="true" />
                  <span className="absolute left-3.5 top-3.5 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-white backdrop-blur-md">
                    {PLACE_KINDS[p.kind][lang]}
                  </span>
                  {creditText && (
                    <span className="absolute bottom-2 right-2.5 max-w-[72%] truncate rounded bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white/85 backdrop-blur-sm">
                      © {creditText}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-5">
                  <p className="hx-ink-3 flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{p.municipality}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 opacity-45 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden="true" />
                  </p>
                  <h3 className="hx-serif text-xl font-black leading-snug" style={{ color: 'var(--hx-ink)' }}>{p.name}</h3>
                  <p className="hx-ink-2 flex-1 text-sm leading-relaxed">{p.body[lang]}</p>
                  {p.tip && <p className="hx-brass pt-1 text-xs font-black">◆ {p.tip[lang]}</p>}
                </div>
              </button>
            </li>
          );
        })}
      </ul>

      {kind === 'all' && PLACES.length > FEATURED_PLACE_IDS.size && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setShowAll(prev => !prev)}
            className="hx-card inline-flex min-h-12 items-center gap-2 px-6 text-sm font-black transition hover:border-[var(--hx-brass-2)]"
            style={{ color: 'var(--hx-ink)' }}
          >
            {showAll ? (
              <>
                {lang === 'sq' ? 'Shfaq më pak' : 'Show fewer'}
                <ChevronUp className="h-4 w-4 hx-brass" aria-hidden="true" />
              </>
            ) : (
              <>
                {lang === 'sq' ? `Shfaq të gjitha (${PLACES.length})` : `Show all (${PLACES.length})`}
                <ChevronDown className="h-4 w-4 hx-brass" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      )}

      {activePlace && (
        <PlaceLightbox
          place={activePlace}
          lang={lang}
          index={activeIndex}
          total={filtered.length}
          onClose={() => setActiveId(null)}
          onPrev={() => setActiveId(filtered[(activeIndex - 1 + filtered.length) % filtered.length].id)}
          onNext={() => setActiveId(filtered[(activeIndex + 1) % filtered.length].id)}
        />
      )}
    </section>
  );
}


/* ── Jasharët: Adem Jashari dhe Epopeja e Prekazit ──────────────────────── */

export function JashariSection({ lang }: { lang: HeritageLang }) {
  const sq = lang === 'sq';
  const bustCredit = PHOTO_CREDITS['adem-jashari'];
  return (
    <section id="hx-jashari" aria-labelledby="hx-jashari-h" className="hx-uck-hero hx-grain relative isolate scroll-mt-24 overflow-hidden rounded-[28px]">
      <div className="grid gap-6 p-5 sm:gap-8 sm:p-10 lg:grid-cols-[320px_minmax(0,1fr)] lg:p-12">
        <div className="space-y-4">
          <figure className="mx-auto w-full max-w-[280px] space-y-2 lg:max-w-none">
            <Photo
              name="adem-jashari"
              alt={sq ? 'Busti i Adem Jasharit në Tiranë' : 'Bust of Adem Jashari in Tirana'}
              position="top"
              noCredit
              className="aspect-[4/5] w-full rounded-2xl ring-1 ring-white/20"
            />
            <figcaption className="text-center text-[11px] leading-snug text-slate-300/85 lg:text-left">
              {sq ? 'Busti i Adem Jasharit në Tiranë' : 'Bust of Adem Jashari in Tirana'}
              {bustCredit && (
                <>
                  {' · '}
                  <a href={bustCredit.source} target="_blank" rel="noopener noreferrer" className="text-[#ff8a98] hover:underline">
                    © {bustCredit.author} ({bustCredit.license})
                  </a>
                </>
              )}
            </figcaption>
          </figure>
          <dl className="grid grid-cols-2 gap-2">
            {JASHARI_FACTS.map(f => (
              <div key={f.k} className="rounded-xl border border-white/12 bg-white/[0.06] p-3">
                <dt className="hx-serif text-lg font-black text-[#ff4d63]">{f.k}</dt>
                <dd className="text-xs leading-snug text-slate-300">{f.v[lang]}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="space-y-6">
          <header className="space-y-2">
            <p className="hx-eyebrow" style={{ color: '#ff8a98' }}>{sq ? 'Komandanti Legjendar' : 'The Legendary Commander'}</p>
            <h2 id="hx-jashari-h" className="hx-serif text-3xl font-black leading-[1.02] sm:text-5xl">Adem Jashari <span className="text-[#ff4d63]">·</span> {sq ? 'Epopeja e Prekazit' : 'The Prekaz Epic'}</h2>
            <p className="max-w-2xl text-[15px] leading-relaxed text-slate-300">
              {sq
                ? 'Ademi nuk iku. Mbrojti shtëpinë, familjen dhe tokën e tij kundër një ushtrie me tanke, deri në frymën e fundit. Ai dhe familja e tij u bënë themeli mbi të cilin u ngrit lufta çlirimtare e një populli.'
                : 'Adem did not run. He defended his home, his family and his land against an army with tanks, to his last breath. He and his family became the foundation on which a people’s war of liberation was built.'}
            </p>
          </header>
          <ol className="space-y-3">
            {PREKAZ_BEATS.map(b => (
              <li key={b.date + b.title.sq} className="grid gap-1 rounded-2xl border border-white/12 bg-white/[0.05] p-4 sm:grid-cols-[110px_1fr] sm:gap-4">
                <p className="hx-serif text-lg font-black text-[#ff4d63]">{b.date}</p>
                <div>
                  <p className="font-black">{b.title[lang]}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-300">{b.body[lang]}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="flex flex-wrap gap-4 text-xs font-bold">
            {[[JASHARI_SOURCE, 'Adem Jashari'], [PREKAZ_SOURCE, 'Attack on Prekaz']].map(([href, label]) => (
              <a key={href} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#ff8a98] hover:underline">{sq ? 'Burimi' : 'Source'}: {label}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
            ))}
          </p>
        </div>
      </div>
    </section>
  );
}

/* ── Përgjegjësia: Serbia, dhe shifrat e dhunës seksuale ────────────────── */

const TONE: Record<string, string> = { finding: 'var(--hx-ok)', estimate: 'var(--hx-warn)', record: 'var(--hx-blue)' };

export function AccountabilitySection({ lang }: { lang: HeritageLang }) {
  const sq = lang === 'sq';
  const cols = [
    { side: 'intl' as const, title: sq ? 'Ndërkombëtarisht' : 'Internationally', lead: sq ? 'Gjykata, organizata dhe parlamente' : 'Courts, organisations and parliaments' },
    { side: 'kosova' as const, title: sq ? 'Nga Kosova' : 'From Kosovo', lead: sq ? 'Gjykatat, prokuroria dhe ligjet e vendit' : 'The country’s courts, prosecutors and laws' },
  ];
  return (
    <section id="hx-serbia" aria-labelledby="hx-serbia-h" className="scroll-mt-24 space-y-6">
      <header className="max-w-3xl space-y-2">
        <p className="hx-eyebrow">{sq ? 'Drejtësi për viktimat' : 'Justice for the victims'}</p>
        <h2 id="hx-serbia-h" className="hx-serif text-3xl font-black leading-tight sm:text-5xl" style={{ color: 'var(--hx-ink)' }}>
          {sq ? 'Akuzat ndaj Serbisë së Millosheviqit' : 'The case against Milošević’s Serbia'}
        </h2>
        <p className="hx-ink-2 text-[15px] leading-relaxed">
          {sq
            ? 'Fushata e vitit 1998–1999 ishte e organizuar nga shteti: dëbime masive, vrasje civilësh, djegie shtëpish dhe dhunë seksuale si armë. Kjo nuk është mendim — janë konstatime gjyqësore, shifra të dokumentuara dhe akte zyrtare. Çdo rresht ka burim dhe tregon sa e fortë është prova.'
            : 'The 1998–1999 campaign was organised by the state: mass expulsions, killings of civilians, house burnings and sexual violence as a weapon. This is not opinion — these are court findings, documented figures and official acts. Every line has a source and shows how strong the proof is.'}
        </p>
      </header>

      <div className="hx-card overflow-hidden">
        <div className="flex items-center gap-2 border-b px-5 py-3 hx-rule" style={{ background: 'color-mix(in srgb, var(--hx-brass) 7%, var(--hx-card))' }}>
          <HeartHandshake className="h-4 w-4 hx-brass" aria-hidden="true" />
          <h3 className="hx-eyebrow !tracking-[0.16em]">{sq ? 'Sa gra e burra u dhunuan? Shifrat e dokumentuara' : 'How many were raped? The documented figures'}</h3>
        </div>
        <ul className="grid divide-y hx-rule md:grid-cols-3 md:divide-x md:divide-y-0">
          {SEXUAL_VIOLENCE_COUNTS.map(c => (
            <li key={c.value} className="space-y-2 p-5">
              <p className="hx-serif text-3xl font-black leading-none hx-brass sm:text-4xl">{c.value}</p>
              <p className="text-sm font-semibold leading-snug" style={{ color: 'var(--hx-ink)' }}>{c.label[lang]}</p>
              <p className="text-xs font-black uppercase tracking-wider" style={{ color: TONE[c.strength] }}>{STRENGTH_LABEL[c.strength][lang]}</p>
              {c.caveat && <p className="hx-ink-3 text-xs leading-relaxed">{c.caveat[lang]}</p>}
              <a href={c.source} target="_blank" rel="noreferrer" className="hx-ink-3 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider hover:underline">{c.sourceLabel}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
            </li>
          ))}
        </ul>
        <p className="hx-ink-3 border-t px-5 py-3 text-xs leading-relaxed hx-rule">
          {sq
            ? 'Shifra e saktë nuk ekziston: shumica e të mbijetuarave heshtën nga frika dhe stigma. Ky arkiv nuk publikon emra, foto apo detaje të akteve dhe nderon çdo të mbijetuar. Mbështetja është në fund të kapitullit përkatës.'
            : 'No exact figure exists: most survivors stayed silent out of fear and stigma. This archive publishes no names, photos or details of the acts and honours every survivor. Support information is at the end of the relevant chapter.'}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {cols.map(col => (
          <div key={col.side} className="space-y-3">
            <div>
              <h3 className="hx-serif text-2xl font-black" style={{ color: 'var(--hx-ink)' }}>{col.title}</h3>
              <p className="hx-ink-3 text-xs font-semibold">{col.lead}</p>
            </div>
            <ul className="space-y-3">
              {CHARGES.filter(c => c.side === col.side).map(c => (
                <li key={c.id} className="hx-card relative overflow-hidden p-5">
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ background: TONE[c.strength] }} />
                  <p className="text-xs font-black uppercase tracking-wider" style={{ color: TONE[c.strength] }}>{STRENGTH_LABEL[c.strength][lang]}</p>
                  <h4 className="hx-serif mt-1 text-lg font-black leading-snug" style={{ color: 'var(--hx-ink)' }}>{c.title[lang]}</h4>
                  <p className="hx-ink-2 mt-1.5 text-sm leading-relaxed">{c.body[lang]}</p>
                  <a href={c.source} target="_blank" rel="noreferrer" className="hx-ink-3 mt-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider hover:underline">{c.sourceLabel}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="flex items-start gap-2 text-xs hx-ink-3"><Quote className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{sq ? 'Konstatimet gjyqësore vlejnë për personat e dënuar; aktakuzat dhe vlerësimet janë shënuar si të tilla. Krimet dokumentohen kushdo qoftë autori.' : 'Court findings apply to the persons convicted; indictments and estimates are labelled as such. Crimes are documented whoever committed them.'}</p>
    </section>
  );
}

/* ── Pse ta vizitosh Kosovën ────────────────────────────────────────────── */

const CITY_ENTRY_SLUG: Readonly<Record<string, string>> = {
  prishtina: 'prishtina',
  prizren: 'prizreni',
  peja: 'peja',
  gjakova: 'gjakova',
  gjilani: 'gjilani',
  mitrovica: 'mitrovica',
  ferizaj: 'ferizaji',
};

export function WhyVisitSection({ lang }: { lang: HeritageLang }) {
  const sq = lang === 'sq';
  return (
    <section aria-labelledby="hx-why" className="space-y-8">
      <header className="max-w-3xl space-y-2">
        <p className="hx-eyebrow">{sq ? 'Mikpritja, traditat, njerëzit' : 'Hospitality, traditions, people'}</p>
        <h2 id="hx-why" className="hx-serif text-3xl font-black leading-tight sm:text-5xl" style={{ color: 'var(--hx-ink)' }}>{sq ? 'Pse ta vizitosh Kosovën' : 'Why visit Kosovo'}</h2>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {WHY_VISIT.map((w, i) => (
          <li key={w.id} className="hx-card p-5">
            <p className="hx-year text-4xl leading-none">{String(i + 1).padStart(2, '0')}</p>
            <h3 className="hx-serif mt-3 text-lg font-black leading-snug" style={{ color: 'var(--hx-ink)' }}>{w.title[lang]}</h3>
            <p className="hx-ink-2 mt-1.5 text-sm leading-relaxed">{w.body[lang]}</p>
          </li>
        ))}
      </ul>
      <div>
        <h3 className="hx-eyebrow mb-3">{sq ? 'Shtatë qytete' : 'Seven cities'}</h3>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CITIES.map((c, i) => {
            const slug = CITY_ENTRY_SLUG[c.id] ?? c.id;
            const photoKey = `qyteti-${c.id}`;
            const creditText = photoCreditText(photoKey);
            return (
              <li key={c.id} className={i === 0 ? 'sm:col-span-2' : ''}>
                <Link to={`/kosova/vizitore/${slug}`} className="hx-plate group flex h-full flex-col">
                  <div className={`relative overflow-hidden ${i === 0 ? 'aspect-[16/10] sm:aspect-[21/10]' : 'aspect-[16/10]'}`}>
                    <PlateArt hue={i * 45 + 200} seed={500 + i} className="absolute inset-0 h-full w-full" />
                    <Photo name={photoKey} alt={c.name} bare noCredit className="!absolute inset-0 transition duration-700 group-hover:scale-105" />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" aria-hidden="true" />
                    <p className="hx-serif absolute bottom-3 left-4 text-2xl font-black text-white">{c.name}</p>
                    {creditText && (
                      <span className="absolute bottom-2.5 right-3 max-w-[55%] truncate rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold text-white/80 backdrop-blur-sm">
                        © {creditText}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="hx-brass text-xs font-black uppercase tracking-wider">{c.tag[lang]}</p>
                      <ArrowUpRight className="h-4 w-4 shrink-0 opacity-45 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden="true" />
                    </div>
                    <p className="hx-ink-2 mt-1 text-sm leading-relaxed">{c.body[lang]}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}


/* ── Mbrojtja e Luftës së Pastër: Çlirimtarët në Hagë ───────────────────── */

export interface HagueLeader {
  id: string;
  name: string;
  role: L;
  standing: L;
  quote: L;
  photoKey: string;
  caseUrl: string;
}

const KSC_CASE_URL = 'https://www.scp-ks.org/en/cases/specialist-prosecutor-v-hashim-thaci-et-al';

export const HAGUE_LEADERS: readonly HagueLeader[] = [
  {
    id: 'hashim-thaci',
    name: 'Hashim Thaçi',
    role: {
      sq: 'Drejtor Politik i UÇK-së · Kryeministër i Shpalljes së Pavarësisë · President i Republikës së Kosovës',
      en: 'Political Director of the KLA · Prime Minister of the Independence Declaration · President of the Republic of Kosovo',
    },
    standing: {
      sq: 'Udhëhoqi delegacionin e Kosovës në Rambuje dhe shpalli Pavarësinë më 17 Shkurt 2008. Përballet me drejtësinë ndërkombëtare me kokën lart, duke mbrojtur legjitimitetin historik dhe dinjitetin e luftës çlirimtare.',
      en: 'Led the Kosovo delegation at Rambouillet and declared Independence on 17 February 2008. Stands tall in international proceedings defending the historical legitimacy and dignity of the liberation struggle.',
    },
    quote: {
      sq: '«Lufta e UÇK-së ishte e drejtë, e pastër dhe e pashmangshme përballë gjenocidit të Millosheviqit. Asnjë pretendim nuk mund ta rishkruajë historinë tonë të lirisë.»',
      en: '“The KLA war was just, pure and inevitable in the face of Milošević’s genocide. No allegation can rewrite our history of freedom.”',
    },
    photoKey: 'haga-hashim-thaci',
    caseUrl: KSC_CASE_URL,
  },
  {
    id: 'kadri-veseli',
    name: 'Kadri Veseli',
    role: {
      sq: 'Bashkëthemelues i UÇK-së · Drejtues i Shërbimit Informativ të Kosovës (SHIK) · Kryetar i Kuvendit të Kosovës',
      en: 'Co-founder of the KLA · Head of the Kosovo Intelligence Service (SHIK) · Speaker of the Assembly of Kosovo',
    },
    standing: {
      sq: 'Ndër organizatorët e parë të celulave të armatosura të lirisë pranë Adem Jasharit e Zahir Pajazitit. Ka mbrojtur me përkushtim të palëkundur pastërtinë e rezistencës çlirimtare.',
      en: 'Among the earliest organizers of armed liberation units alongside Adem Jashari and Zahir Pajaziti. Has staunchly defended the purity of the liberation resistance.',
    },
    quote: {
      sq: '«Ne nuk patëm armë moderne, por patëm të drejtën e Zotit dhe të popullit për të jetuar të lirë në shtëpitë tona.»',
      en: '“We lacked modern weapons, but we possessed the sacred right of our people to live free in our ancestral homes.”',
    },
    photoKey: 'haga-kadri-veseli',
    caseUrl: KSC_CASE_URL,
  },
  {
    id: 'jakup-krasniqi',
    name: 'Jakup Krasniqi',
    role: {
      sq: 'Zëdhënës i Shtabit të Përgjithshëm të UÇK-së · Kryetar i Kuvendit të Kosovës · President në Detyrë',
      en: 'Spokesperson of the KLA General Staff · Speaker of the Assembly of Kosovo · Acting President',
    },
    standing: {
      sq: 'Zëri i së vërtetës së Kosovës para botës gjatë ditëve më të rënda të luftës. Intelektual dhe simbol i vendosmërisë qytetare e politike kundër shtypjes brutale.',
      en: 'The voice of Kosovo’s truth before the world during the darkest hours of war. An intellectual and symbol of civic and political resolve against brutal oppression.',
    },
    quote: {
      sq: '«UÇK-ja lindi nga dhembja dhe padrejtësia shekullore. Ne nuk ishim agresorët; ne ishim populli që po mbrohej nga zhdukja.»',
      en: '“The KLA was born of century-long suffering and injustice. We were never aggressors; we were a people defending ourselves from annihilation.”',
    },
    photoKey: 'haga-jakup-krasniqi',
    caseUrl: KSC_CASE_URL,
  },
  {
    id: 'rexhep-selimi',
    name: 'Rexhep Selimi',
    role: {
      sq: 'Anëtar i Shtabit të Përgjithshëm të UÇK-së · Komandant «Dhjetëshi» · Deputet i Kuvendit',
      en: 'Member of the KLA General Staff · Commander “Number Ten” · Member of Parliament',
    },
    standing: {
      sq: 'Një nga tre luftëtarët që dolën publikisht për herë të parë me uniformën dhe emblemën e UÇK-së në Llaushë më 28 Nëntor 1997. Simbol i trimërisë së paepur në fushëbetejë.',
      en: 'One of the three fighters who first appeared publicly in KLA uniform and insignia in Llaushë on 28 November 1997. A symbol of unflinching battlefield courage.',
    },
    quote: {
      sq: '«UÇK-ja është emblema më e pastër e kombit tonë. Ajo i takon popullit të Kosovës dhe askush nuk mund t’ia zbehë dritën.»',
      en: '“The KLA is the purest badge of our nation. It belongs to the people of Kosovo and no one can dim its light.”',
    },
    photoKey: 'haga-rexhep-selimi',
    caseUrl: KSC_CASE_URL,
  },
];

export function HagueLeadersSection({ lang }: { lang: HeritageLang }) {
  const sq = lang === 'sq';
  return (
    <section id="hx-hague" aria-labelledby="hx-hague-h" className="hx-uck-hero hx-grain relative isolate scroll-mt-24 overflow-hidden rounded-[28px] p-6 sm:p-10">
      <header className="max-w-3xl space-y-3">
        <p className="hx-eyebrow" style={{ color: '#ff8a98' }}>{sq ? 'Mbrojtja e Luftës Çlirimtare' : 'Defence of the Liberation War'}</p>
        <h2 id="hx-hague-h" className="hx-serif text-3xl font-black leading-[1.02] text-white sm:text-5xl">
          {sq ? 'Udhëheqësit e UÇK-së dhe e Vërteta Historike' : 'KLA Leaders and the Historical Truth'}
        </h2>
        <p className="text-[15px] leading-relaxed text-slate-200">
          {sq
            ? 'Lufta e Ushtrisë Çlirimtare të Kosovës ishte kryengritje e pastër popullore për liri, dinjitet dhe mbijetesë ndaj aparatit gjenocidal të Millosheviqit. Përballja e drejtuesve të UÇK-së me proceset gjyqësore në Dhomat e Specializuara në Hagë dëshmon gatishmërinë e Kosovës për drejtësi, teksa populli i Kosovës qëndron i palëkundur në mbrojtje të pastërtisë së luftës çlirimtare dhe pafajësisë së heronjve të saj.'
            : 'The war of the Kosovo Liberation Army was a pure popular uprising for freedom, dignity and survival against Milošević’s genocidal state machine. The appearance of KLA leaders before the Specialist Chambers in The Hague proves Kosovo’s commitment to international scrutiny, while the people of Kosovo stand unwavering in defending the purity of their liberation struggle and the innocence of its heroes.'}
        </p>
      </header>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {HAGUE_LEADERS.map((leader) => (
          <article key={leader.id} className="flex flex-col rounded-2xl border border-white/15 bg-white/[0.07] p-5 backdrop-blur transition hover:border-[#ff4d63]/60 sm:p-6">
            <div className="flex items-start gap-4">
              <HaguePortraitFrame leader={leader} lang={lang} />
              <div className="min-w-0 flex-1">
                <h3 className="hx-serif text-xl font-black leading-tight text-white">{leader.name}</h3>
                <p className="mt-1 text-xs font-bold leading-snug text-[#ff8a98]">{leader.role[lang]}</p>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-300 sm:text-sm">{leader.standing[lang]}</p>
              </div>
            </div>
            <blockquote className="mt-4 border-l-2 border-[#ff4d63] pl-3 text-xs italic leading-relaxed text-slate-100 sm:text-sm">
              {leader.quote[lang]}
            </blockquote>
            <div className="mt-auto pt-3">
              <a
                href={leader.caseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#ff8a98] hover:underline"
              >
                <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                {sq ? 'Dosja zyrtare — Dhomat e Specializuara (KSC-BC-2020-06)' : 'Official docket — Kosovo Specialist Chambers (KSC-BC-2020-06)'}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </article>
        ))}
      </div>

      <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/12 pt-4 text-xs text-slate-300">
        <p className="max-w-2xl leading-relaxed">
          {sq
            ? 'Shënim metodologjik: Procesi në Dhomat e Specializuara (KSC-BC-2020-06) është i hapur; deri në vendim të formës së prerë vlen prezumimi i pafajësisë.'
            : 'Methodological note: Proceedings before the Kosovo Specialist Chambers (KSC-BC-2020-06) remain subject to final judicial determination; the presumption of innocence applies.'}
        </p>
        <a
          href={KSC_CASE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 font-bold text-white transition hover:border-[#ff4d63] hover:text-[#ff8a98]"
        >
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          scp-ks.org
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </footer>
    </section>
  );
}
