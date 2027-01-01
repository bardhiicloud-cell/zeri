import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Lightbulb, Send, Loader2, Plus, ThumbsUp, ArrowRight, Search, Share2, MessageSquare } from 'lucide-react';
import toast from 'react-hot-toast';
import { postPublic } from '../lib/publicSubmit';
import { verifySubmissionWithAI } from '../lib/aiMediaScanner';
import { triggerHaptic, useCivicPulse } from '../lib/civicPulse';
import { useStore } from '../lib/store';
import { isSpecificScope } from '../lib/municipalityScope';
import { normalizeSearch } from '../lib/adminNav';
import AdBanner from '../components/AdBanner';
import { AuraPage, AuraHero, AuraOrbit } from '../components/aura/Aura';
import { cn } from '../lib/utils';
import { dt } from '@/src/lib/dt';
import SubmissionOverlay from '../components/SubmissionOverlay';

const ideaCategories = [
  'Shërbime për qytetarë',
  'Harta dhe transparencë',
  'Komuna dhe institucione',
  'Pjesëmarrje qytetare',
  'Teknologji dhe AI',
  'Tjetër',
];

interface FeaturedIdea {
  id: string;
  title: string;
  category: string;
  summary: string;
  impact: string;
  baseVotes: number;
  stage: 'Në shqyrtim' | 'Në planifikim' | 'Prioritet qytetar' | 'E sapo propozuar';
  isUserSubmitted?: boolean;
  createdAt?: number;
}

const FEATURED_IDEAS: readonly FeaturedIdea[] = [
  {
    id: 'idea-keds-kru-alerts',
    title: 'Njoftime Live për Rrymën (KEDS) dhe Ujin (KRU) sipas Lagjes',
    category: 'Shërbime për qytetarë',
    summary: 'Zgjidh lagjen dhe merr njoftim të menjëhershëm kur ka ndërprerje të planifikuar ose defekt në rrjet.',
    impact: 'Redukton pasigurinë ditore për familjet dhe bizneset lokale.',
    baseVotes: 184,
    stage: 'Prioritet qytetar',
  },
  {
    id: 'idea-urban-bus-gps',
    title: 'Gjurmimi Live i Autobusëve Urbanë dhe Orari Digjital',
    category: 'Harta dhe transparencë',
    summary: 'Shfaqja e linjave urbane dhe minutave të mbërritjes në stacionet kryesore të qyteteve.',
    impact: 'Kursen kohë çdo ditë për nxënës, studentë dhe punëtorë.',
    baseVotes: 152,
    stage: 'Në planifikim',
  },
  {
    id: 'idea-qkmf-appointments',
    title: 'Termine Online në QKMF pa Pritje në Radhë',
    category: 'Komuna dhe institucione',
    summary: 'Rezervim i shpejtë 30-sekondësh për vizita te mjeku familjar dhe analiza në çdo komunë.',
    impact: 'Mbron të moshuarit dhe prindërit nga pritjet e gjata.',
    baseVotes: 219,
    stage: 'Prioritet qytetar',
  },
  {
    id: 'idea-neighborhood-budget',
    title: 'Buxhetimi me Pjesëmarrje — Qytetarët Votojnë Projektin e Lagjes',
    category: 'Pjesëmarrje qytetare',
    summary: 'Çdo lagje zgjedh me votë transparente projektin publik të vitit: park, ndriçim, trotuar ose fushë.',
    impact: 'Rrit transparencën te shpenzimi i taksave komunale.',
    baseVotes: 138,
    stage: 'Në shqyrtim',
  },
];

const IDEA_VOTES_STORAGE = 'zeri_idea_votes_v1';
const USER_IDEAS_STORAGE = 'zeri_my_ideas_v1';

export default function IdeaPage() {
  const currentUser = useStore((s) => s.currentUser);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const { act: pulseAct } = useCivicPulse(currentUser?.points ?? 0, isSpecificScope(userMunicipality));

  const [view, setView] = useState<'browse' | 'propose'>('browse');
  const [supportedIds, setSupportedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(IDEA_VOTES_STORAGE);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [userIdeas, setUserIdeas] = useState<FeaturedIdea[]>(() => {
    try {
      const raw = window.localStorage.getItem(USER_IDEAS_STORAGE);
      return raw ? (JSON.parse(raw) as FeaturedIdea[]) : [];
    } catch {
      return [];
    }
  });
  const [ideaFilter, setIdeaFilter] = useState<string>('Të gjitha');
  const [ideaSort, setIdeaSort] = useState<'votes' | 'newest'>('votes');
  const [ideaSearch, setIdeaSearch] = useState<string>('');
  const [searchParams] = useSearchParams();
  const highlightedIdeaId = searchParams.get('idea') || '';
  const [sentReference, setSentReference] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedIdeaId) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`idea-${highlightedIdeaId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [highlightedIdeaId]);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(ideaCategories[0]);
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [scope, setScope] = useState('Të gjitha komunat');
  const [website, setWebsite] = useState('');
  const formLoadedAtRef = useRef<number>(Date.now());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const visibleIdeas = useMemo(() => {
    const merged: FeaturedIdea[] = [...userIdeas, ...FEATURED_IDEAS];
    const byCat = ideaFilter === 'Të gjitha' ? merged : merged.filter((item) => item.category === ideaFilter);
    const q = normalizeSearch(ideaSearch);
    const filtered = !q
      ? byCat
      : byCat.filter(
          (item) =>
            normalizeSearch(item.title).includes(q) ||
            normalizeSearch(item.summary).includes(q) ||
            normalizeSearch(item.category).includes(q),
        );
    return [...filtered].sort((a, b) => {
      if (ideaSort === 'newest') return (b.createdAt ?? 0) - (a.createdAt ?? 0);
      const votesA = a.baseVotes + (supportedIds.includes(a.id) ? 1 : 0);
      const votesB = b.baseVotes + (supportedIds.includes(b.id) ? 1 : 0);
      return votesB - votesA;
    });
  }, [ideaFilter, ideaSearch, ideaSort, supportedIds, userIdeas]);

  const toggleSupportIdea = (idea: FeaturedIdea) => {
    triggerHaptic('success');
    const already = supportedIds.includes(idea.id);
    const next = already ? supportedIds.filter((id) => id !== idea.id) : [...supportedIds, idea.id];
    setSupportedIds(next);
    try {
      window.localStorage.setItem(IDEA_VOTES_STORAGE, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    if (!already) {
      pulseAct('boost', idea.id);
      toast.success('Mbështetja juaj u regjistrua!');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (title.trim().length < 5 || problem.trim().length < 20 || solution.trim().length < 20) {
      toast.error('Plotësoni titullin (min 5 shkronja), problemin dhe zgjidhjen (min 20 shkronja).');
      return;
    }

    setIsSubmitting(true);
    try {
      const aiCheck = await verifySubmissionWithAI({
        flow: 'idea',
        title: title.trim(),
        body: `${problem.trim()}\n${solution.trim()}`,
        municipality: scope,
        extraFields: { category },
      });
      if (!aiCheck.approved) {
        toast.error(aiCheck.reasonSq || 'Ideja u refuzua nga kontrolli anti-spam.', { duration: 7000 });
        return;
      }

      const result = await postPublic('/api/v1/public/ideas', {
        title,
        category,
        problem,
        solution,
        impact: solution.trim().slice(0, 140),
        audience: 'Të gjithë qytetarët',
        scope,
        website,
        formLoadedAt: formLoadedAtRef.current,
      });
      if (!result.ok) {
        toast.error(result.error || 'Ideja nuk u dërgua. Provoni përsëri.');
        return;
      }
      const newLocalIdea: FeaturedIdea = {
        id: result.reference || `idea-user-${Date.now()}`,
        title: title.trim(),
        category,
        summary: solution.trim(),
        impact: problem.trim().slice(0, 120),
        baseVotes: 1,
        stage: 'E sapo propozuar',
        isUserSubmitted: true,
        createdAt: Date.now(),
      };
      setUserIdeas((prev) => {
        const next = [newLocalIdea, ...prev].slice(0, 12);
        try {
          window.localStorage.setItem(USER_IDEAS_STORAGE, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
      setSentReference(result.reference);
      toast.success('Ideja juaj u publikua te Banka e Ideve!');
      setTitle('');
      setProblem('');
      setSolution('');
      setWebsite('');
      setView('browse');
      formLoadedAtRef.current = Date.now();
    } catch {
      toast.error('Ideja nuk u dërgua. Provoni përsëri.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <SubmissionOverlay busy={isSubmitting} kind="idea" />
      <AuraPage>
        <AuraHero
          visual={<AuraOrbit core={Lightbulb} />}
          tone="blue"
          eyebrow="Banka e Ideve Qytetare"
          icon={Lightbulb}
          title="Propozo ide konkrete për komunën tënde"
          subtitle="Mbështet me 1 klik idetë më të mira të qytetarëve ose propozo një zgjidhje të re në 30 sekonda."
          actions={
            <button
              type="button"
              onClick={() => setView(view === 'browse' ? 'propose' : 'browse')}
              className="au-btn au-btn-light"
            >
              {view === 'browse' ? (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Propozo një ide</span>
                </>
              ) : (
                <>
                  <span>Shiko të gjitha idetë</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          }
        />

        {sentReference && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200">
            <span className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              Ideja u ruajt me sukses · Kodi: <span className="font-mono font-black">{sentReference}</span>
            </span>
          </div>
        )}

        {/* Clean 2-Tab Switcher: Idetë vs Propozo */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'browse'}
              onClick={() => setView('browse')}
              className={cn(
                'min-h-9 rounded-lg px-4 text-xs font-extrabold transition',
                view === 'browse'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300',
              )}
            >
              Idetë ({visibleIdeas.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'propose'}
              onClick={() => setView('propose')}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-black transition',
                view === 'propose'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300',
              )}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Propozo Ide</span>
            </button>
          </div>

          {view === 'browse' && (
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold dark:bg-slate-800/80">
              {([
                ['votes', 'Më të mbështeturat'],
                ['newest', 'Më të rejat'],
              ] as const).map(([id, labelText]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setIdeaSort(id)}
                  className={cn(
                    'min-h-8 rounded-lg px-3 transition',
                    ideaSort === id
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300',
                  )}
                >
                  {labelText}
                </button>
              ))}
            </div>
          )}
        </div>

        {view === 'browse' ? (
          <section className="space-y-3.5">
            {/* Search + Full Category Filter Strip */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={ideaSearch}
                onChange={(e) => setIdeaSearch(e.target.value)}
                placeholder="Kërko ide qytetare (p.sh. autobusët, QKMF, AI, buxheti)..."
                aria-label="Kërko ide qytetare"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-xs font-medium text-slate-900 outline-none transition focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {['Të gjitha', ...ideaCategories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setIdeaFilter(cat)}
                  className={cn(
                    'min-h-8 shrink-0 rounded-full px-3 text-xs font-bold transition',
                    ideaFilter === cat
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300',
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Clean Apple-Minimalist Idea Grid with Rank + Goal Progress */}
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {visibleIdeas.map((idea, idx) => {
                const supported = supportedIds.includes(idea.id);
                const votes = idea.baseVotes + (supported ? 1 : 0);
                const progress = Math.min(100, Math.round((votes / 250) * 100));
                const isHighlighted = highlightedIdeaId === idea.id;
                return (
                  <article
                    id={`idea-${idea.id}`}
                    key={idea.id}
                    className={cn(
                      'flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:bg-slate-900',
                      isHighlighted
                        ? 'border-blue-500 ring-2 ring-blue-500/30'
                        : 'border-slate-200/85 dark:border-white/10',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-black text-white dark:bg-white dark:text-slate-950">
                            #{idx + 1}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">{idea.category}</span>
                        </div>
                        <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10.5px] font-extrabold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                          {idea.stage}
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-base font-black leading-snug text-slate-900 dark:text-white">
                        {idea.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {idea.summary}
                      </p>
                      {idea.impact && (
                        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                          Ndikimi: {idea.impact}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3 dark:border-white/10">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        <span>{votes} / 250 mbështetje drejt prioritetit zyrtar</span>
                        <span className="font-mono text-blue-600 dark:text-blue-400">{progress}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                        <div className="h-full rounded-full bg-blue-600 transition-[width] duration-300" style={{ width: `${progress}%` }} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => toggleSupportIdea(idea)}
                          className={cn(
                            'inline-flex min-h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition active:scale-95',
                            supported
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-white hover:bg-blue-700 dark:bg-white dark:text-slate-950',
                          )}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{supported ? `Mbështetur · ${votes}` : `Mbështet · ${votes}`}</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/debati?discuss=${encodeURIComponent(idea.title)}&link=${encodeURIComponent(`${window.location.origin}/ide?idea=${idea.id}`)}`}
                            title="Diskuto këtë ide në Debati Qytetar"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-700 transition hover:border-blue-400 hover:text-blue-700 dark:border-white/10 dark:text-slate-200"
                          >
                            <MessageSquare className="h-3 w-3" aria-hidden="true" />
                            <span>Debato</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              const url = `${window.location.origin}/ide?idea=${encodeURIComponent(idea.id)}`;
                              if (navigator.share) {
                                void navigator.share({ title: idea.title, text: idea.summary, url }).catch(() => {});
                              } else {
                                void navigator.clipboard?.writeText(url);
                                toast.success('Lidhja e idesë u kopjua!');
                              }
                            }}
                            title="Shpërndaje idenë"
                            aria-label="Shpërndaje idenë"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:border-blue-400 hover:text-blue-700 dark:border-white/10 dark:text-slate-300"
                          >
                            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCategory(idea.category);
                              setTitle(`Zgjerim: ${idea.title.slice(0, 65)}`);
                              setView('propose');
                            }}
                            className="text-xs font-bold text-blue-700 hover:underline dark:text-cyan-400"
                          >
                            Zgjero →
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <form
              id="idea-form"
              onSubmit={handleSubmit}
              aria-busy={isSubmitting}
              className="space-y-4 rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900"
            >
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="idea-website">Website</label>
                <input id="idea-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>

              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Studio e Ideve Qytetare
                </p>
                <h2 className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">Propozo një ide konkrete</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Zgjidh një shabllon të shpejtë ose shkruaj idenë tënde — publikohet menjëherë me kod gjurmimi ID-.
                </p>
              </div>

              {/* 1-Tap Quick Idea Starters */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Park & Gjelbërim', t: 'Krijimi i një parku lagjeje me ndriçim dhe ulëse', c: 'Pjesëmarrje qytetare' },
                  { label: 'Transport Urban', t: 'Linjë e re e autobusit urban me orar digjital', c: 'Harta dhe transparencë' },
                  { label: 'Shërbim Digjital', t: 'Aplikim online 1-klik për dokumente komunale', c: 'Komuna dhe institucione' },
                  { label: 'Siguri Rrugore', t: 'Kalime të ndriçuara për këmbësorë pranë shkollave', c: 'Shërbime për qytetarë' },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setTitle(tpl.t);
                      setCategory(tpl.c);
                    }}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="idea-title" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {dt('Titulli i idesë')}
                </label>
                <input
                  id="idea-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  placeholder="P.sh. Ndriçim solar inteligjent në parqet e lagjes"
                  className="au-input"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="idea-category" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    {dt('Fusha e idesë')}
                  </label>
                  <select id="idea-category" value={category} onChange={(e) => setCategory(e.target.value)} className="au-input">
                    {ideaCategories.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="idea-scope" className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Ku zbatohet?
                  </label>
                  <select id="idea-scope" value={scope} onChange={(e) => setScope(e.target.value)} className="au-input">
                    <option value="Të gjitha komunat">Të gjitha komunat</option>
                    <option value="Komuna ime">Komuna ime</option>
                    <option value="Një lagje ose fshat">Një lagje ose fshat</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="idea-problem" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Problemi (çfarë nuk funksionon sot?)
                  </label>
                  <span className="text-[10.5px] font-semibold text-slate-400">{problem.trim().length}/20 min</span>
                </div>
                <textarea
                  id="idea-problem"
                  value={problem}
                  onChange={(e) => setProblem(e.target.value)}
                  rows={3}
                  maxLength={1200}
                  placeholder="Përshkruani shkurt problemin që hasin qytetarët..."
                  className="au-input"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="idea-solution" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Zgjidhja që propozoni
                  </label>
                  <span className="text-[10.5px] font-semibold text-slate-400">{solution.trim().length}/20 min</span>
                </div>
                <textarea
                  id="idea-solution"
                  value={solution}
                  onChange={(e) => setSolution(e.target.value)}
                  rows={3}
                  maxLength={1600}
                  placeholder="Si duhet të zgjidhet në praktikë dhe çfarë përfiton qyteti?"
                  className="au-input"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                <span>{isSubmitting ? 'Duke dërguar...' : 'Publiko Idenë Tani'}</span>
              </button>
            </form>

            {/* Live Preview Card */}
            <aside className="space-y-3 self-start rounded-[24px] border border-slate-200/85 bg-slate-50/70 p-5 dark:border-white/10 dark:bg-slate-900/70">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Parapamje Live
              </p>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="text-slate-500">{category}</span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                    E sapo propozuar
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-black text-slate-900 dark:text-white">
                  {title.trim() || 'Titulli i idesë suaj do të shfaqet këtu'}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {solution.trim() || 'Përshkrimi i zgjidhjes që po propozoni për komunitetin.'}
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] font-bold text-slate-500 dark:border-white/10">
                  <span>{scope}</span>
                  <span className="text-blue-600">+1 mbështetje fillestare</span>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Idetë që arrijnë <strong>250 mbështetje</strong> marrin statusin <strong>Prioritet Qytetar</strong> dhe i dërgohen drejtorisë komunale përkatëse.
              </p>
            </aside>
          </div>
        )}

        <AdBanner position="banner" slotIndex={2} slotLabel="Idetë · Fund" className="max-w-none" />
      </AuraPage>
    </>
  );
}
