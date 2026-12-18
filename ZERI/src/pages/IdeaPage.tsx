import { BackLink } from '../components/BackLink';
import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, CheckCircle2, Flame, Lightbulb, Send, Loader2, Sparkles, Target, Users, MapPinned } from 'lucide-react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { postPublic } from '../lib/publicSubmit';
import { verifySubmissionWithAI } from '../lib/aiMediaScanner';
import { triggerHaptic, useCivicPulse } from '../lib/civicPulse';
import { useStore } from '../lib/store';
import { isSpecificScope } from '../lib/municipalityScope';
import AdBanner from '../components/AdBanner';
import { AuraPage, AuraHero, AuraNote, AuraOrbit } from '../components/aura/Aura';
import { cn } from '../lib/utils';

import { dt } from '@/src/lib/dt';
import SubmissionOverlay from '../components/SubmissionOverlay';
const ideaCategories = [
  'Shërbime për qytetarë',
  'Raportime dhe Track-ID',
  'Harta dhe transparencë',
  'Komuna dhe institucione',
  'Pjesëmarrje qytetare',
  'Teknologji dhe inteligjencë artificiale',
  'Tjetër'
];

interface FeaturedIdea {
  id: string;
  title: string;
  category: string;
  summary: string;
  impact: string;
  baseVotes: number;
  stage: 'Në shqyrtim' | 'Në planifikim' | 'Prioritet qytetar';
}

const FEATURED_IDEAS: readonly FeaturedIdea[] = [
  {
    id: 'idea-keds-kru-alerts',
    title: 'Njoftime Live për Ndërprerjet e Rrymës (KEDS) dhe Ujit (KRU) sipas Lagjes',
    category: 'Shërbime për qytetarë',
    summary: 'Qytetari zgjedh lagjen e tij dhe merr njoftim të menjëhershëm kur ka ndërprerje të planifikuar apo defekt në rrjet.',
    impact: 'Redukton pasigurinë ditore për mijëra familje dhe biznese lokale.',
    baseVotes: 184,
    stage: 'Prioritet qytetar',
  },
  {
    id: 'idea-urban-bus-gps',
    title: 'Gjurmimi Live në Hartë i Autobusëve Urbanë dhe Orari Digjital',
    category: 'Harta dhe transparencë',
    summary: 'Shfaqja e linjave urbane dhe kohës së mbërritjes në stacionet kryesore të qyteteve të Kosovës.',
    impact: 'Kursen kohë çdo ditë për nxënës, studentë dhe punëtorë.',
    baseVotes: 152,
    stage: 'Në planifikim',
  },
  {
    id: 'idea-qkmf-appointments',
    title: 'Termine Online në QKMF pa Pritje të Gjata në Radhë',
    category: 'Komuna dhe institucione',
    summary: 'Rezervim i thjeshtë 30-sekondësh për vizita te mjeku familjar dhe analiza laboratorike në çdo komunë.',
    impact: 'Mbron të moshuarit dhe prindërit me fëmijë nga pritjet e panevojshme.',
    baseVotes: 219,
    stage: 'Prioritet qytetar',
  },
  {
    id: 'idea-neighborhood-budget',
    title: 'Buxhetimi me Pjesëmarrje — Qytetarët Votojnë Projektin e Lagjes',
    category: 'Pjesëmarrje qytetare',
    summary: 'Çdo lagje zgjedh me votë transparente projektin publik të vitit: park, ndriçim LED, trotuar ose kënd sportiv.',
    impact: 'Rrit besimin te shpenzimi i taksave komunale.',
    baseVotes: 138,
    stage: 'Në shqyrtim',
  },
];

const IDEA_VOTES_STORAGE = 'zeri_idea_votes_v1';

const field = 'w-full min-h-12 rounded-2xl border border-slate-200 bg-white/80 px-4 py-3 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:ring-4 focus:ring-amber-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:bg-slate-800';
const label = 'mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300';

export default function IdeaPage() {
  const navigate = useNavigate();
  const currentUser = useStore((s) => s.currentUser);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const { act: pulseAct } = useCivicPulse(currentUser?.points ?? 0, isSpecificScope(userMunicipality));

  const [supportedIds, setSupportedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(IDEA_VOTES_STORAGE);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [ideaFilter, setIdeaFilter] = useState<string>('Të gjitha');
  const [sentReference, setSentReference] = useState<string | null>(null);

  const visibleIdeas = useMemo(
    () =>
      ideaFilter === 'Të gjitha'
        ? FEATURED_IDEAS
        : FEATURED_IDEAS.filter((item) => item.category === ideaFilter),
    [ideaFilter],
  );

  const toggleSupportIdea = (idea: FeaturedIdea) => {
    triggerHaptic('success');
    const already = supportedIds.includes(idea.id);
    const next = already
      ? supportedIds.filter((id) => id !== idea.id)
      : [...supportedIds, idea.id];
    setSupportedIds(next);
    try {
      window.localStorage.setItem(IDEA_VOTES_STORAGE, JSON.stringify(next));
    } catch {
      // ignore private mode
    }
    if (!already) {
      const res = pulseAct('boost', idea.id);
      toast.success(`Ideja u mbështet! +${Math.max(5, res.xpEarned + res.missionBonusEarned)} pikë qytetare.`);
    }
  };
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(ideaCategories[0]);
  const [problem, setProblem] = useState('');
  const [solution, setSolution] = useState('');
  const [impact, setImpact] = useState('');
  const [audience, setAudience] = useState('Të gjithë qytetarët');
  const [scope, setScope] = useState('Të gjitha komunat');
  const [website, setWebsite] = useState('');
  const formLoadedAtRef = useRef<number>(Date.now());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const checks = [title.trim().length >= 5, problem.trim().length >= 20, solution.trim().length >= 20, impact.trim().length >= 10];
  const ideaMaturity = checks.filter(Boolean).length * 25;
  const R = 34;
  const C = 2 * Math.PI * R;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (!checks[0] || !checks[1] || !checks[2]) {
      toast.error('Plotësoni titullin dhe shpjegimet me më shumë detaje.');
      return;
    }

    setIsSubmitting(true);
    try {
      const aiCheck = await verifySubmissionWithAI({
        flow: 'idea',
        title: title.trim(),
        body: `${problem.trim()}\n${solution.trim()}`,
        municipality: scope,
        extraFields: { category, impact: impact.trim(), audience },
      });
      if (!aiCheck.approved) {
        toast.error(aiCheck.reasonSq || 'Ideja u refuzua nga kontrolli AI kundër spam-it.', { duration: 7000 });
        return;
      }

      const result = await postPublic('/api/v1/public/ideas', {
        title,
        category,
        problem,
        solution,
        impact,
        audience,
        scope,
        website,
        formLoadedAt: formLoadedAtRef.current,
      });
      if (!result.ok) {
        toast.error(result.error || 'Ideja nuk u dërgua. Ju lutemi provoni përsëri.');
        return;
      }
      setSentReference(result.reference);
      toast.success('Ideja juaj u ruajt. Faleminderit!');
      setTitle('');
      setProblem('');
      setSolution('');
      setImpact('');
      setWebsite('');
      setAudience('Të gjithë qytetarët');
      setScope('Të gjitha komunat');
      formLoadedAtRef.current = Date.now();
    } catch (error) {
      console.error('Gabim gjatë ruajtjes së idesë:', error);
      toast.error('Ideja nuk u dërgua. Teksti juaj është ruajtur në faqe; provoni përsëri.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const steps = [
    { t: 'Vëzhgo', d: 'Nis nga një nevojë reale.', icon: Target },
    { t: 'Krijo', d: 'Propozo një zgjidhje të thjeshtë.', icon: Lightbulb },
    { t: 'Ndiko', d: 'Trego çfarë ndryshon.', icon: Users },
    { t: 'Dërgo', d: 'Ekipi i platformës e lexon.', icon: MapPinned },
  ];

  return (
    <>
      <SubmissionOverlay busy={isSubmitting} kind="idea" />
    <AuraPage>
      <BackLink to="/" label="Platforma" className="-mb-3 self-start" />

      <AuraHero
        visual={<AuraOrbit core={Lightbulb} />}
        tone="amber"
        eyebrow={dt('Laboratori qytetar')}
        icon={Lightbulb}
        title={dt('Idetë që e bëjnë Kosovën më të dëgjueshme.')}
        subtitle={dt('Laboratori i Ideve është hapësira ku qytetarët propozojnë funksione, shërbime dhe mënyra të reja për ta bërë Zërin Qytetarëve më të dobishëm për çdo komunë.')}
        actions={<a href="#idea-form" className="au-btn au-btn-light">{dt('Propozo një ide')} <ArrowDown className="h-4 w-4" aria-hidden="true" /></a>}
      />
      <AdBanner position="top" slotIndex={0} slotLabel="Pozicioni 1 · Idetë Krye" className="my-4 max-w-none" />

      <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" aria-label={dt('Si funksionon')}>
        {steps.map((s, i) => (
          <motion.li
            key={s.t}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="au-tile flex items-center gap-3 p-3.5 transition-transform duration-200 hover:-translate-y-0.5"
          >
            <span className="au-ico"><s.icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide au-sub">0{i + 1}</p><p className="text-[14px] font-semibold leading-tight">{dt(s.t)}</p><p className="au-sub hidden text-[12px] leading-snug sm:block">{dt(s.d)}</p></div>
          </motion.li>
        ))}
      </ol>

      {/* ANIMATED FEATURED IDEAS SHOWCASE (APPLE CLEAN) */}
      <section
        aria-label="Idetë Më të Mbështetura Qytetare"
        className="rounded-[26px] border border-slate-200/85 bg-white/95 p-5 shadow-[0_12px_36px_-18px_rgba(15,23,42,0.12)] sm:p-6 dark:border-white/10 dark:bg-slate-900/90"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Banka e Ideve · Mbështet me 1 Klik
            </span>
            <h2 className="mt-1.5 text-lg font-black tracking-tight text-slate-900 sm:text-xl dark:text-white">
              Idetë superiore nga qytetarët e Kosovës
            </h2>
          </div>
          <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
            {['Të gjitha', 'Shërbime për qytetarë', 'Harta dhe transparencë', 'Komuna dhe institucione', 'Pjesëmarrje qytetare'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setIdeaFilter(cat)}
                className={cn(
                  'shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition active:scale-95',
                  ideaFilter === cat
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleIdeas.map((idea, idx) => {
            const supported = supportedIds.includes(idea.id);
            const votes = idea.baseVotes + (supported ? 1 : 0);
            const progress = Math.min(100, Math.round((votes / 250) * 100));
            return (
              <motion.article
                key={idea.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                className="group flex flex-col justify-between rounded-[22px] border border-slate-200/80 bg-slate-50/55 p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-amber-300/80 hover:bg-white hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-white/10">
                      {idea.category}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {idea.stage}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-base font-black leading-snug tracking-tight text-slate-900 dark:text-white">
                    {idea.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {idea.summary}
                  </p>
                  <p className="mt-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    Ndikimi: {idea.impact}
                  </p>
                </div>

                <div className="mt-4 space-y-2.5 border-t border-slate-200/70 pt-3 dark:border-white/10">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-[width] duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSupportIdea(idea)}
                      className={cn(
                        'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-black transition active:scale-95',
                        supported
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-900 text-white hover:bg-amber-600 dark:bg-white dark:text-slate-950',
                      )}
                    >
                      <Flame className={cn('h-3.5 w-3.5', supported ? 'text-white' : 'text-amber-400')} aria-hidden="true" />
                      <span>{supported ? `Mbështetur (${votes})` : `Mbështet Idenë (${votes})`}</span>
                    </button>
                    <a
                      href="#idea-form"
                      onClick={() => {
                        setCategory(idea.category);
                        setTitle(`Zgjerim: ${idea.title.slice(0, 70)}`);
                      }}
                      className="text-[11px] font-bold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      Zgjero këtë ide →
                    </a>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[16rem_1fr] lg:gap-6">
        <aside className="space-y-3">
          <h2 className="text-[20px] font-semibold">{dt('Si ta shkruani')}</h2>
          <ol className="space-y-2.5 text-[13px]">
            <li><strong className="block text-[14px]">{dt('1. Problemi:')}</strong><span className="au-sub">{dt('Çfarë nuk funksionon sot dhe kë prek?')}</span></li>
            <li><strong className="block text-[14px]">{dt('2. Zgjidhja:')}</strong><span className="au-sub">{dt('Çfarë do të ndërtonit ose ndryshonit?')}</span></li>
            <li><strong className="block text-[14px]">3. Ndikimi:</strong><span className="au-sub">{dt('Si do ta përmirësonte jetën e qytetarëve?')}</span></li>
          </ol>
          <AuraNote>{dt('Idetë shqyrtohen nga ekipi i platformës dhe mund të përdoren për planifikimin e moduleve të reja të Zërit Qytetarëve.')}</AuraNote>
          <AdBanner position="vertical" slotIndex={1} slotLabel="Idetë · Vertikale" />
        </aside>

        <form id="idea-form" onSubmit={handleSubmit} aria-busy={isSubmitting} className="au-tile scroll-mt-24 space-y-4 p-4 sm:p-6">
          {/* Hidden Anti-Spam Honeypot */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="idea-website">Website</label>
            <input
              id="idea-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>
          {sentReference && (
            <div role="status" className="flex items-start gap-3 rounded-xl bg-emerald-500/10 p-3.5 text-[13px] text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">{dt('Ideja u ruajt. Referenca')}: <span className="font-mono">{sentReference}</span></p>
                <p className="mt-1 text-[12px] leading-relaxed opacity-90">{dt('Kjo nuk është raport zyrtar dhe nuk ka afat përgjigjeje. Ekipi i platformës i lexon idetë; nuk garantohet që ideja do të zbatohet. Për një problem në qytet përdorni “Raporto problem”.')}</p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-4">
            <svg viewBox="0 0 84 84" className="h-14 w-14 shrink-0 -rotate-90" role="img" aria-label={`${ideaMaturity}%`}>
              <circle cx="42" cy="42" r={R} fill="none" strokeWidth="9" className="stroke-black/10 dark:stroke-white/15" />
              <circle cx="42" cy="42" r={R} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C - (C * ideaMaturity) / 100} className="stroke-[var(--au-accent)] transition-[stroke-dashoffset] duration-500" />
            </svg>
            <div>
              <h2 className="text-[18px] font-semibold leading-tight">{dt('Ndërtoni idenë tuaj')}</h2>
              <p className="au-sub text-[13px]">{ideaMaturity}% · {dt('Sa më i qartë shpjegimi, aq më e lehtë është ta vlerësojmë.')}</p>
            </div>
          </div>

          <div><label htmlFor="idea-title" className="au-label">{dt('Titulli i idesë')}</label><input id="idea-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder={dt('P.sh. Njoftime automatike për ndryshimin e statusit')} className="au-input" /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><label htmlFor="idea-category" className="au-label">{dt('Fusha e idesë')}</label><select id="idea-category" value={category} onChange={e => setCategory(e.target.value)} className="au-input">{ideaCategories.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
            <div><label htmlFor="idea-audience" className="au-label">{dt('Kush përfiton?')}</label><select id="idea-audience" value={audience} onChange={e => setAudience(e.target.value)} className="au-input"><option value="Të gjithë qytetarët">{dt('Të gjithë qytetarët')}</option><option value="Të rinjtë">{dt('Të rinjtë')}</option><option value="Familjet">Familjet</option><option value="Bizneset lokale">{dt('Bizneset lokale')}</option><option value="Personat me aftësi të kufizuara">{dt('Personat me aftësi të kufizuara')}</option></select></div>
            <div><label htmlFor="idea-scope" className="au-label">Ku zbatohet?</label><select id="idea-scope" value={scope} onChange={e => setScope(e.target.value)} className="au-input"><option value="Të gjitha komunat">{dt('Të gjitha komunat')}</option><option value="Komuna ime">{dt('Komuna ime')}</option><option value="Një lagje ose fshat">{dt('Një lagje ose fshat')}</option><option value="Nivel qendror">Nivel qendror</option></select></div>
          </div>
          <div><label htmlFor="idea-problem" className="au-label">{dt('Problemi që duhet zgjidhur')}</label><textarea id="idea-problem" value={problem} onChange={e => setProblem(e.target.value)} rows={3} maxLength={1200} placeholder={dt('Përshkruani situatën dhe qytetarët që preken...')} className="au-input" /></div>
          <div><label htmlFor="idea-solution" className="au-label">{dt('Zgjidhja që propozoni')}</label><textarea id="idea-solution" value={solution} onChange={e => setSolution(e.target.value)} rows={3} maxLength={1600} placeholder={dt('Shpjegoni si do të funksiononte ideja në praktikë...')} className="au-input" /></div>
          <div><label htmlFor="idea-impact" className="au-label">{dt('Ndikimi i pritshëm')} <span className="font-normal">(opsionale)</span></label><textarea id="idea-impact" value={impact} onChange={e => setImpact(e.target.value)} rows={2} maxLength={1000} placeholder={dt('Kë do të ndihmonte dhe si do ta matnim suksesin?')} className="au-input" /></div>
          <button type="submit" disabled={isSubmitting} className="au-btn au-btn-primary w-full !h-11">
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            {isSubmitting ? 'Duke dërguar...' : 'Dërgo idenë për shqyrtim'}
          </button>
          <p className="au-sub text-center text-[12px]">{dt('Idetë trajtohen me respekt dhe përdoren për përmirësimin e platformës.')}</p>
        </form>
      </section>

      <div className="mt-8">
        <AdBanner position="banner" slotIndex={2} slotLabel="Idetë · Fund" className="max-w-none" />
      </div>
    </AuraPage>
    </>
  );
}
