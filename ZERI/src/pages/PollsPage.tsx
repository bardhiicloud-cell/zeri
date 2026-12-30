import { dt } from '@/src/lib/dt';
import { AuraOrbit, AuraHero, AuraStats } from '../components/aura/Aura';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store';
import { auth } from '../lib/firebase';
import { isGuestFirebaseUser } from '../lib/guestSession';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import { verifySubmissionWithAI } from '../lib/aiMediaScanner';
import { submitPollProposal } from '../lib/directSubmissions';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Vote,
  CheckCircle2,
  BarChart3,
  Clock,
  Lock,
  ShieldCheck,
  TrendingUp,
  Users,
  Share2,
  ChevronDown,
  Trophy,
  Plus,
  X,
  Trash2,
  Send,
  Loader2,
  LogIn,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import toast from 'react-hot-toast';
import AdBanner from '../components/AdBanner.tsx';
import { shareNatively } from '../lib/share';
import { filterByScope, isSpecificScope, scopeKey } from '../lib/municipalityScope';
import {
  CIVIC_FLASH_POLLS,
  computeFlashOptionShare,
  useCivicFlashVotes,
} from '../lib/civicFlashPolls';
import { triggerHaptic, useCivicPulse } from '../lib/civicPulse';
import { MunicipalityShield } from '../components/MunicipalityShield';

const PROPOSAL_CATEGORIES = [
  'Opinion Publik',
  'Infrastrukturë',
  'Shëndetësi',
  'Arsim',
  'Mjedis',
  'Transport & Trafik',
  'Buxhet & Shërbime',
  'Tjetër',
];

export default function PollsPage() {
  const polls = useStore((state) => state.polls);
  const votePoll = useStore((state) => state.votePoll);
  const currentUser = useStore((state) => state.currentUser);
  const userMunicipality = useStore((state) => state.userMunicipality);
  const [searchParams] = useSearchParams();
  const sharedPollId = searchParams.get('poll')?.trim() || '';

  const [filter, setFilter] = useState<'all' | 'active' | 'ended'>('active');
  const [highlightedPollId, setHighlightedPollId] = useState<string>(sharedPollId);
  const [votedPolls, setVotedPolls] = useState<string[]>([]);
  const [votedOptions, setVotedOptions] = useState<Record<string, string>>({});
  const [expandedResults, setExpandedResults] = useState<string[]>([]);
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [showAuthNotice, setShowAuthNotice] = useState(false);
  const [flashCategory, setFlashCategory] = useState<string>('Të gjitha');
  const [flashViewMode, setFlashViewMode] = useState<'focus' | 'grid'>('focus');
  const [focusPollIdx, setFocusPollIdx] = useState<number>(0);

  const {
    votes: flashVotes,
    votedCount: flashVotedCount,
    totalFlashPolls,
    castFlashVote,
  } = useCivicFlashVotes();
  const { act: pulseAct } = useCivicPulse(currentUser?.points ?? 0, isSpecificScope(userMunicipality));
  const activeCity = isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '';

  const flashCategories = useMemo(
    () => ['Të gjitha', ...Array.from(new Set(CIVIC_FLASH_POLLS.map((p) => p.category)))],
    [],
  );

  const visibleFlashPolls = useMemo(
    () =>
      flashCategory === 'Të gjitha'
        ? CIVIC_FLASH_POLLS
        : CIVIC_FLASH_POLLS.filter((p) => p.category === flashCategory),
    [flashCategory],
  );

  // "Propozo një Sondazh" modal state
  const [isProposeOpen, setIsProposeOpen] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [proposalError, setProposalError] = useState('');
  const [proposalFields, setProposalFields] = useState<Record<string, string>>({});
  const proposalLoadedAtRef = useRef<number>(Date.now());
  const [proposal, setProposal] = useState({
    question: '',
    description: '',
    municipality: isSpecificScope(userMunicipality) ? userMunicipality : 'Nacionale',
    category: PROPOSAL_CATEGORIES[0],
    options: ['', ''],
    website: '', // hidden honeypot
  });

  const isRegisteredVoter = Boolean(
    currentUser &&
      currentUser.role !== 'guest' &&
      (!auth.currentUser || !isGuestFirebaseUser(auth.currentUser)),
  );

  const openProposeModal = () => {
    proposalLoadedAtRef.current = Date.now();
    setProposalError('');
    setProposalFields({});
    setIsProposeOpen(true);
  };

  const voteStorageScope = currentUser?.id ? `:${currentUser.id}` : '';

  useEffect(() => {
    try {
      const savedPolls = localStorage.getItem(`voted_polls${voteStorageScope}`) ?? (voteStorageScope ? null : localStorage.getItem('voted_polls'));
      const savedOptions = localStorage.getItem(`voted_poll_options${voteStorageScope}`) ?? (voteStorageScope ? null : localStorage.getItem('voted_poll_options'));
      setVotedPolls(savedPolls ? JSON.parse(savedPolls) : []);
      setVotedOptions(savedOptions ? JSON.parse(savedOptions) : {});
    } catch {
      setVotedPolls([]);
      setVotedOptions({});
    }
  }, [voteStorageScope]);

  // Deep-link support: `?poll=<id>` ensures the shared poll is visible, scrolled into view, and highlighted.
  useEffect(() => {
    if (!sharedPollId) return;
    setHighlightedPollId(sharedPollId);
    const target = polls.find((p) => p.id === sharedPollId);
    if (target) {
      const isExpired = new Date(target.expiresAt) < new Date();
      if (isExpired && filter === 'active') {
        setFilter('all');
      }
      const timer = window.setTimeout(() => {
        const el = document.getElementById(`poll-${sharedPollId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [sharedPollId, polls, filter]);

  useEffect(() => {
    if (!isProposeOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsProposeOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isProposeOpen]);

  const persistVote = (pollId: string, optionId: string) => {
    const newVoted = votedPolls.includes(pollId) ? votedPolls : [...votedPolls, pollId];
    const newOptions = { ...votedOptions, [pollId]: optionId };
    setVotedPolls(newVoted);
    setVotedOptions(newOptions);
    try {
      localStorage.setItem(`voted_polls${voteStorageScope}`, JSON.stringify(newVoted));
      localStorage.setItem(`voted_poll_options${voteStorageScope}`, JSON.stringify(newOptions));
    } catch {
      toast.error('Vota u regjistrua, por pajisja nuk ruajti zgjedhjen lokalisht.');
    }
  };

  const handleVote = async (pollId: string, optionId: string) => {
    if (votingPollId === pollId) return;
    if (!isRegisteredVoter) {
      setShowAuthNotice(true);
      toast.error(
        'Për të votuar në sondazhe kërkohet llogari e regjistruar (jo mysafir), për të parandaluar votat e dyfishta.',
        { duration: 6000 },
      );
      return;
    }
    if (votedPolls.includes(pollId)) {
      toast.error(dt('Keni votuar tashmë'));
      return;
    }
    setVotingPollId(pollId);
    try {
      const result = await votePoll(pollId, optionId);
      if (result.status !== 'voted') {
        if (result.status === 'already_voted') {
          toast.error(dt('Keni votuar tashmë'));
          persistVote(pollId, result.votedOptionId || optionId);
        } else if (result.status === 'expired') {
          toast.error(dt('Ky sondazh ka përfunduar.'));
        } else if (result.status === 'unauthorized') {
          setShowAuthNotice(true);
          toast.error('Identifikohu me një llogari të regjistruar për të votuar.');
        } else {
          toast.error(result.message || dt('Vota nuk u regjistrua. Provoni përsëri.'));
        }
        return;
      }
      toast.success(dt('Vota juaj u regjistrua. Faleminderit për kontributin!'));
      persistVote(pollId, optionId);
      setExpandedResults((current) => (current.includes(pollId) ? current : [...current, pollId]));
    } finally {
      setVotingPollId(null);
    }
  };

  const toggleResults = (pollId: string) => {
    setExpandedResults((current) =>
      current.includes(pollId) ? current.filter((id) => id !== pollId) : [...current, pollId],
    );
  };

  const handleProposalOptionChange = (index: number, value: string) => {
    setProposal((prev) => {
      const next = [...prev.options];
      next[index] = value;
      return { ...prev, options: next };
    });
  };

  const addProposalOption = () => {
    setProposal((prev) =>
      prev.options.length < 5 ? { ...prev, options: [...prev.options, ''] } : prev,
    );
  };

  const removeProposalOption = (index: number) => {
    setProposal((prev) =>
      prev.options.length > 2
        ? { ...prev, options: prev.options.filter((_, idx) => idx !== index) }
        : prev,
    );
  };

  const handleProposalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (proposing) return;
    setProposalError('');
    setProposalFields({});

    const cleanedOptions = proposal.options.map((o) => o.trim()).filter(Boolean);
    if (proposal.question.trim().length < 12) {
      setProposalError('Pyetja e sondazhit duhet të ketë të paktën 12 shkronja.');
      return;
    }
    if (cleanedOptions.length < 2) {
      setProposalError('Shkruani të paktën 2 opsione votimi.');
      return;
    }

    setProposing(true);
    try {
      const aiCheck = await verifySubmissionWithAI({
        flow: 'poll_proposal',
        title: proposal.question.trim(),
        body: proposal.description.trim(),
        municipality: proposal.municipality,
        extraFields: {
          category: proposal.category,
          options: cleanedOptions,
        },
      });
      if (!aiCheck.approved) {
        const msg = aiCheck.reasonSq || 'Propozimi u refuzua nga kontrolli AI kundër spam-it.';
        setProposalError(msg);
        toast.error(msg, { duration: 6000 });
        return;
      }

      const result = await submitPollProposal({
        question: proposal.question.trim(),
        description: proposal.description.trim(),
        municipality: proposal.municipality,
        category: proposal.category,
        options: cleanedOptions,
        website: proposal.website,
        formLoadedAt: proposalLoadedAtRef.current,
      });

      if (!result.ok) {
        setProposalFields(result.fields);
        setProposalError(result.error || 'Propozimi nuk u dërgua. Provoni përsëri.');
        toast.error(result.error || 'Propozimi nuk u dërgua.');
        return;
      }

      toast.success(
        result.reference && result.reference !== 'OK'
          ? `Propozimi u dërgua për shqyrtim nga administratori (${result.reference}).`
          : 'Propozimi i sondazhit u dërgua për shqyrtim nga administratori.',
        { duration: 7000 },
      );
      setIsProposeOpen(false);
      setProposal({
        question: '',
        description: '',
        municipality: isSpecificScope(userMunicipality) ? userMunicipality : 'Nacionale',
        category: PROPOSAL_CATEGORIES[0],
        options: ['', ''],
        website: '',
      });
    } finally {
      setProposing(false);
    }
  };

  const filteredPolls = useMemo(() => {
    const scoped = isSpecificScope(userMunicipality)
      ? filterByScope(polls, userMunicipality)
      : polls;
    return scoped.filter((p) => {
      if (sharedPollId && p.id === sharedPollId) return true;
      const isExpired = new Date(p.expiresAt) < new Date();
      if (filter === 'active') return !isExpired;
      if (filter === 'ended') return isExpired;
      return true;
    });
  }, [polls, filter, userMunicipality, sharedPollId]);

  const leadingPriorities = useMemo(() => {
    const totals = new Map<string, { label: string; votes: number }>();
    polls.forEach((poll) => {
      const label = poll.category?.trim();
      if (!label) return;
      const current = totals.get(label) ?? { label, votes: 0 };
      current.votes += poll.totalVotes || 0;
      totals.set(label, current);
    });

    const ranked = [...totals.values()].sort((a, b) => b.votes - a.votes).slice(0, 3);
    const grandTotal = ranked.reduce((sum, item) => sum + item.votes, 0);
    if (grandTotal === 0) return [];

    return ranked.map((item) => ({
      label: item.label,
      value: `${Math.round((item.votes / grandTotal) * 100)}%`,
    }));
  }, [polls]);

  const handleSharePoll = async (question: string, description?: string, pollId?: string) => {
    const result = await shareNatively({
      url: pollId
        ? `${window.location.origin}/sondazhet?poll=${encodeURIComponent(pollId)}`
        : `${window.location.origin}/sondazhet`,
      title: question,
      text: description || dt('Merr pjesë në sondazhin publik në platformë.'),
    });
    if (result === 'copied') toast.success(dt('Linku i sondazhit u kopjua me sukses!'));
  };

  return (
    <div className="page-shell min-h-screen bg-(--color-page) dark:bg-(--color-brand-dark) transition-colors pb-24 font-sans text-[var(--color-text)] dark:text-slate-100">
      <div className="mx-auto mb-5 max-w-6xl px-3 pt-3 sm:px-6 lg:px-8">
        <AuraHero
          visual={<AuraOrbit core={Vote} />}
          tone="blue"
          live
          eyebrow={dt(`Votim publik`)}
          icon={Vote}
          title={dt(`Sondazhet & Pjesëmarrja Qytetare`)}
          subtitle="Voto me 1 klik në temat kryesore publike dhe shiko rezultatet në kohë reale."
          actions={
            <>
              <button
                type="button"
                onClick={openProposeModal}
                className="au-btn au-btn-light"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Propozo një Sondazh
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mbrojtur me anti-spam
              </span>
            </>
          }
          aside={
            <AuraStats
              items={[
                { value: (polls.reduce((acc, p) => acc + (p.totalVotes || 0), 0) + flashVotedCount).toLocaleString(), label: dt('Vota gjithsej') },
                { value: polls.filter((p) => new Date(p.expiresAt) >= new Date()).length + CIVIC_FLASH_POLLS.length, label: dt('Aktive') },
              ]}
            />
          }
        />
      <AdBanner position="top" slotIndex={0} slotLabel="Pozicioni 1 · Sondazhet Krye" className="my-4 max-w-none" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Account verification notice for guests / unauthenticated visitors */}
        {(!isRegisteredVoter || showAuthNotice) && !isRegisteredVoter && (
          <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 p-4 text-sm text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-950/30 dark:text-indigo-100 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  Votimi i verifikuar kundër manipulimit (1 llogari = 1 votë)
                </p>
                <p className="mt-0.5 text-xs text-indigo-900/80 dark:text-indigo-200/80">
                  Mund t’i shihni sondazhet dhe të propozoni tema lirisht, ndërsa për të votuar nevojitet një llogari e regjistruar (llogaritë mysafir nuk lejohen për të parandaluar votimin e dyfishtë).
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 transition"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Kyçu
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-200 transition"
              >
                Krijo llogari
              </Link>
            </div>
          </div>
        )}

        {/* BAROMETRI INTERAKTIV I MENDIMIT QYTETAR — FOKUS 1-NGA-1 & RRJETË */}
        <section
          aria-label="Barometri Interaktiv i Mendimit Qytetar"
          className="mb-10 overflow-hidden rounded-[28px] border border-slate-200/85 bg-white/95 p-5 shadow-[0_12px_40px_-18px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-6 dark:border-white/10 dark:bg-slate-900/90"
        >
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 md:flex-row md:items-center md:justify-between dark:border-white/10">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Barometri i Ditës · Votim 1-Klik
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                  <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                  {activeCity ? `Komuna e ${activeCity}` : 'Gjithë Kosova'}
                </span>
              </div>
              <h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                Barometri i Mendimit Publik — Shpreh qëndrimin tënd
              </h2>
              <p className="text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">
                Shqyrto pyetjet kryesore publike një nga një ose në pasqyrë të plotë dhe shiko konsensusin qytetar në kohë reale.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              {/* View mode switcher: Fokus 1-nga-1 vs Të gjitha */}
              <div
                role="group"
                aria-label="Mënyra e shfaqjes së barometrit"
                className="inline-flex rounded-2xl border border-slate-200/85 bg-slate-100/90 p-1 dark:border-white/10 dark:bg-slate-800/80"
              >
                <button
                  type="button"
                  onClick={() => setFlashViewMode('focus')}
                  className={cn(
                    'min-h-9 rounded-xl px-3.5 text-xs font-extrabold transition-all',
                    flashViewMode === 'focus'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  Fokus 1-nga-1
                </button>
                <button
                  type="button"
                  onClick={() => setFlashViewMode('grid')}
                  className={cn(
                    'min-h-9 rounded-xl px-3.5 text-xs font-extrabold transition-all',
                    flashViewMode === 'grid'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  Të gjitha ({visibleFlashPolls.length})
                </button>
              </div>

              {/* Progress Bar */}
              <div className="min-w-[205px] rounded-2xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-600 dark:text-slate-300">Pjesëmarrja juaj</span>
                  <span className="font-mono font-black tabular-nums text-blue-700 dark:text-cyan-300">
                    {flashVotedCount}/{totalFlashPolls}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                  <motion.div
                    initial={false}
                    animate={{ width: `${Math.round((flashVotedCount / Math.max(1, totalFlashPolls)) * 100)}%` }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className={cn(
                      'h-full rounded-full',
                      flashVotedCount >= totalFlashPolls
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-blue-600 to-cyan-500',
                    )}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Smooth Category Pills */}
          <div className="hide-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1">
            {flashCategories.map((cat) => {
              const active = flashCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setFlashCategory(cat);
                    setFocusPollIdx(0);
                  }}
                  className={cn(
                    'min-h-8 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-all active:scale-95',
                    active
                      ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-950'
                      : 'border border-slate-200/90 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* MODE A: FOKUS 1-NGA-1 INTERACTIVE DECK */}
          {flashViewMode === 'focus' && visibleFlashPolls.length > 0 && (() => {
            const safeIdx = Math.min(focusPollIdx, visibleFlashPolls.length - 1);
            const activeFp = visibleFlashPolls[safeIdx];
            const chosenId = flashVotes[activeFp.id];
            return (
              <div className="mt-5 rounded-[24px] border border-blue-200/75 bg-gradient-to-br from-slate-50/90 via-white to-blue-50/35 p-5 sm:p-6 dark:border-blue-500/25 dark:from-slate-900 dark:via-slate-900/95 dark:to-blue-950/20">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-900 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-white dark:bg-white dark:text-slate-950">
                      Pyetja {safeIdx + 1} / {visibleFlashPolls.length}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200">
                      {activeFp.category}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-blue-700 dark:text-cyan-300">
                    {chosenId ? '✓ Qëndrimi juaj u regjistrua' : activeFp.kicker}
                  </span>
                </div>

                <h3 className="mt-3.5 text-lg font-black leading-snug tracking-tight text-slate-950 sm:text-xl dark:text-white">
                  {activeFp.question}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                  {activeFp.context}
                </p>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {activeFp.options.map((opt) => {
                    const isPicked = chosenId === opt.id;
                    const share = computeFlashOptionShare(activeFp, opt.id, chosenId);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const firstVote = !chosenId;
                          triggerHaptic('success');
                          castFlashVote(activeFp.id, opt.id);
                          if (firstVote) {
                            pulseAct('poll', activeFp.id);
                            toast.success('Qëndrimi juaj u regjistrua në Barometrin Qytetar!');
                          }
                        }}
                        className={cn(
                          'relative min-h-12 w-full overflow-hidden rounded-2xl border px-4 py-3 text-left transition-all duration-200 active:scale-[0.99]',
                          isPicked
                            ? 'border-blue-600 bg-white shadow-sm ring-2 ring-blue-500/15 dark:border-cyan-400 dark:bg-slate-900'
                            : 'border-slate-200/90 bg-white hover:border-blue-300 dark:border-white/10 dark:bg-slate-900/80 dark:hover:border-white/25',
                        )}
                      >
                        {chosenId && (
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${share}%` }}
                            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                            className={cn(
                              'absolute inset-y-0 left-0',
                              isPicked
                                ? 'bg-blue-500/15 dark:bg-cyan-400/20'
                                : 'bg-slate-200/55 dark:bg-white/[0.06]',
                            )}
                          />
                        )}
                        <div className="relative flex items-center justify-between gap-2 text-xs font-bold text-slate-800 sm:text-sm dark:text-slate-100">
                          <span className="flex items-center gap-2">
                            {isPicked ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                            ) : (
                              <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-600" />
                            )}
                            <span>{opt.label}</span>
                          </span>
                          {chosenId ? (
                            <span className="shrink-0 font-mono text-sm font-black tabular-nums text-slate-950 dark:text-white">
                              {share}%
                            </span>
                          ) : (
                            <span className="shrink-0 text-[11px] font-bold text-blue-600 dark:text-cyan-300">Voto</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Deck controls */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4 dark:border-white/10">
                  <div className="flex items-center gap-1.5">
                    {visibleFlashPolls.map((item, i) => {
                      const answered = Boolean(flashVotes[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setFocusPollIdx(i)}
                          aria-label={`Pyetja ${i + 1}`}
                          className={cn(
                            'flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-[11px] font-black transition-all',
                            i === safeIdx
                              ? 'bg-blue-600 text-white shadow-xs'
                              : answered
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-slate-200/80 text-slate-600 hover:bg-slate-300 dark:bg-white/10 dark:text-slate-300',
                          )}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSharePoll(activeFp.question, activeFp.context)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:border-blue-300 hover:text-blue-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Shpërndaj</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFocusPollIdx((safeIdx + 1) % visibleFlashPolls.length)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-extrabold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                    >
                      <span>Pyetja tjetër →</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* MODE B: TË GJITHA (GRID) */}
          {flashViewMode === 'grid' && (
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {visibleFlashPolls.map((fp) => {
                const chosenId = flashVotes[fp.id];
                return (
                  <article
                    key={fp.id}
                    className={cn(
                      'flex flex-col justify-between rounded-[22px] border p-4 transition-all duration-300 sm:p-5',
                      chosenId
                        ? 'border-blue-200/90 bg-blue-50/25 dark:border-blue-500/30 dark:bg-blue-950/15'
                        : 'border-slate-200/80 bg-slate-50/45 hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.05]',
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 shadow-2xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-white/10">
                          {fp.category}
                        </span>
                        <span className="text-[11px] font-semibold text-blue-700 dark:text-cyan-300">
                          {chosenId ? '✓ Votuar' : fp.kicker}
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-base font-black leading-snug tracking-tight text-slate-900 dark:text-white">
                        {fp.question}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {fp.context}
                      </p>

                      <div className="mt-3.5 space-y-2">
                        {fp.options.map((opt) => {
                          const isPicked = chosenId === opt.id;
                          const share = computeFlashOptionShare(fp, opt.id, chosenId);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                const firstVote = !chosenId;
                                triggerHaptic('success');
                                castFlashVote(fp.id, opt.id);
                                if (firstVote) {
                                  pulseAct('poll', fp.id);
                                  toast.success('Qëndrimi juaj u regjistrua në Barometrin Qytetar!');
                                }
                              }}
                              className={cn(
                                'relative w-full overflow-hidden rounded-2xl border px-3.5 py-2.5 text-left transition-all duration-200 active:scale-[0.985]',
                                isPicked
                                  ? 'border-blue-600 bg-white shadow-xs dark:border-cyan-400 dark:bg-slate-900'
                                  : 'border-slate-200/85 bg-white/90 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900/70 dark:hover:border-white/25',
                              )}
                            >
                              {chosenId && (
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${share}%` }}
                                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                                  className={cn(
                                    'absolute inset-y-0 left-0',
                                    isPicked
                                      ? 'bg-blue-500/15 dark:bg-cyan-400/20'
                                      : 'bg-slate-200/55 dark:bg-white/[0.06]',
                                  )}
                                />
                              )}
                              <div className="relative flex items-center justify-between gap-2 text-xs font-bold text-slate-800 sm:text-[13px] dark:text-slate-100">
                                <span className="flex items-center gap-1.5">
                                  {isPicked && (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                                  )}
                                  <span>{opt.label}</span>
                                </span>
                                {chosenId ? (
                                  <span className="shrink-0 font-mono text-xs font-black tabular-nums text-slate-900 dark:text-white">
                                    {share}%
                                  </span>
                                ) : (
                                  <span className="shrink-0 text-[10px] font-semibold text-slate-400">Zgjidh</span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between border-t border-slate-200/60 pt-2.5 text-[11px] font-medium text-slate-500 dark:border-white/10 dark:text-slate-400">
                      <span>{chosenId ? 'Konsensusi live · Mund ta ndryshoni' : '1 klik pa regjistrim'}</span>
                      <button
                        type="button"
                        onClick={() => void handleSharePoll(fp.question, fp.context)}
                        className="inline-flex min-h-7 items-center gap-1 font-bold text-slate-600 transition hover:text-blue-700 dark:text-slate-300 dark:hover:text-cyan-300"
                      >
                        <Share2 className="h-3 w-3" aria-hidden="true" />
                        <span>Shpërndaj</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {filteredPolls.length > 0 && (
          <AdBanner position="inline" slotIndex={1} slotLabel="Sondazhet · Mes" className="mb-8 max-w-none" />
        )}

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-8">
          <div className="flex bg-slate-200/50 dark:bg-slate-800/50 p-1.5 rounded-[var(--radius-card)] w-full sm:w-auto overflow-x-auto custom-scrollbar">
            {(['active', 'all', 'ended'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={cn(
                  'flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-bold text-xs transition uppercase tracking-widest whitespace-nowrap',
                  filter === f
                    ? f === 'active'
                      ? 'bg-rose-600 text-white shadow-sm dark:shadow-none'
                      : 'bg-slate-900 dark:bg-slate-700 text-white shadow-sm dark:shadow-none'
                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800',
                )}
              >
                {dt(f === 'active' ? 'Aktive' : f === 'all' ? 'Të Gjitha' : 'Të Mbyllura')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={openProposeModal}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:bg-rose-600 dark:bg-white dark:text-slate-900 dark:hover:bg-rose-500 dark:hover:text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Propozo një Sondazh
          </button>
        </div>

        {/* Polls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          <AnimatePresence mode="popLayout">
            {filteredPolls.map((poll) => {
              const hasVoted = votedPolls.includes(poll.id);
              const chosenOptionId = votedOptions[poll.id];
              const isExpired = new Date(poll.expiresAt) < new Date();
              const isClosed = isExpired;
              const isRevealed = hasVoted || isClosed || expandedResults.includes(poll.id);
              const canReveal = isClosed || poll.totalVotes > 0;
              const isHighlighted = highlightedPollId === poll.id;

              const totalVotes = poll.totalVotes || 0;
              const winningVotes = poll.options.reduce(
                (max, o) => Math.max(max, o.votes || 0),
                0,
              );

              return (
                <motion.div
                  id={`poll-${poll.id}`}
                  key={poll.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className={cn(
                    'bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] border rounded-[26px] overflow-hidden flex flex-col hover:shadow-[0_24px_52px_-28px_rgba(15,23,42,0.28)] dark:hover:shadow-none transition-all duration-500 group scroll-mt-24',
                    isHighlighted
                      ? 'border-rose-500 ring-2 ring-rose-500/30 shadow-lg'
                      : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20',
                  )}
                >
                  <div
                    className={cn(
                      'h-1.5 w-full transition-colors',
                      isClosed
                        ? 'bg-slate-300 dark:bg-slate-700'
                        : 'bg-gradient-to-r from-rose-500 via-orange-400 to-cyan-500',
                    )}
                  />

                  <div className="p-5 md:p-6 flex-1 flex flex-col">
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-black text-rose-600 uppercase tracking-widest bg-rose-50 dark:bg-rose-500/10 px-2.5 py-1 rounded-full border border-rose-100 dark:border-rose-500/20">
                        {poll.category || 'Opinion Publik'}
                      </span>
                      <div className="flex items-center gap-2">
                        {isClosed ? (
                          <span className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 dark:bg-slate-800 text-[var(--color-text-muted)] dark:text-slate-300 text-xs font-bold uppercase rounded-full border border-slate-200 dark:border-white/10">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {dt(`Përfunduar`)}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-bold uppercase rounded-full border border-emerald-200 dark:border-emerald-500/20">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            {dt(`Aktiv`)}
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-xl font-black text-[var(--color-text)] dark:text-white tracking-tight leading-[1.2] title-serif group-hover:text-rose-600 transition-colors">
                      {poll.question}
                    </h3>
                    <p className="text-sm text-[var(--color-text-muted)] dark:text-slate-300 mt-2 leading-relaxed">
                      {poll.description}
                    </p>

                    <div className="space-y-3 mt-6 flex-1">
                      {poll.options.map((option, idx) => {
                        const votes = option.votes || 0;
                        const percent =
                          totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                        const isMyChoice = chosenOptionId === option.id;
                        const isWinner = votes > 0 && votes === winningVotes;

                        return (
                          <div key={option.id} className="relative">
                            {isRevealed ? (
                              <div
                                aria-label={`${option.text}: ${percent}%${isMyChoice ? ' — vota juaj' : ''}`}
                                className={cn(
                                  'relative flex w-full items-center justify-between overflow-hidden rounded-[var(--radius-card)] border p-4',
                                  isMyChoice
                                    ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/20 dark:bg-blue-950/30'
                                    : 'border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-slate-800/80',
                                )}
                              >
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${percent}%` }}
                                  transition={{
                                    duration: 1,
                                    ease: [0.16, 1, 0.3, 1],
                                    delay: idx * 0.1,
                                  }}
                                  className={cn(
                                    'absolute inset-y-0 left-0 rounded-r-xl',
                                    isMyChoice
                                      ? 'bg-blue-100 dark:bg-blue-500/25'
                                      : isWinner
                                        ? 'bg-rose-100/70 dark:bg-rose-500/15'
                                        : 'bg-slate-200/50 dark:bg-slate-700/40',
                                  )}
                                />
                                <div className="relative z-10 flex min-w-0 items-center gap-2">
                                  <span
                                    className={cn(
                                      'truncate text-[13px]',
                                      isMyChoice
                                        ? 'font-black text-blue-900 dark:text-blue-100'
                                        : 'font-bold text-slate-800 dark:text-slate-100',
                                    )}
                                  >
                                    {option.text}
                                  </span>
                                  {isMyChoice && (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-black uppercase tracking-wider text-white">
                                      <CheckCircle2 className="h-3 w-3" /> {dt('Vota juaj')}
                                    </span>
                                  )}
                                  {!isMyChoice && isWinner && (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-black uppercase tracking-wider text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                      <Trophy className="h-3 w-3" /> {dt('Kryesues')}
                                    </span>
                                  )}
                                </div>
                                <div className="relative z-10 flex shrink-0 items-center gap-3">
                                  <span className="text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                                    {votes} {dt('vota')}
                                  </span>
                                  <span
                                    className={cn(
                                      'w-10 text-right text-sm font-black',
                                      isMyChoice
                                        ? 'text-blue-700 dark:text-blue-200'
                                        : 'text-slate-900 dark:text-white',
                                    )}
                                  >
                                    {percent}%
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleVote(poll.id, option.id)}
                                className="flex w-full cursor-pointer items-center justify-between rounded-[var(--radius-card)] border-2 border-slate-200 bg-[var(--color-surface)] p-4 text-left transition hover:border-rose-300 hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:border-white/10 dark:bg-[var(--color-surface-dark)] dark:hover:border-rose-500 dark:hover:shadow-none group/opt"
                              >
                                <span className="text-[13px] font-bold text-slate-700 transition-colors group-hover/opt:text-slate-900 dark:text-slate-300 dark:group-hover/opt:text-white">
                                  {option.text}
                                </span>
                                <div className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-slate-300 bg-white shadow-sm transition group-hover/opt:border-rose-500 dark:border-white/20 dark:bg-slate-800 dark:shadow-none">
                                  <div className="h-2 w-2 scale-0 rounded-full bg-rose-500 transition group-hover/opt:scale-100" />
                                </div>
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {!isRevealed && canReveal && (
                        <button
                          type="button"
                          onClick={() => toggleResults(poll.id)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                          {dt('Shiko rezultatet pa votuar')}
                        </button>
                      )}

                      {isRevealed && !hasVoted && !isClosed && (
                        <button
                          type="button"
                          onClick={() => toggleResults(poll.id)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <ChevronDown className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
                          {dt('Kthehu te votimi')}
                        </button>
                      )}

                      {!isClosed && !hasVoted && !canReveal && !isRevealed && (
                        <p className="flex items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          {dt('Rezultatet hapen pasi të votoni.')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-6 md:px-8 py-5 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 mt-auto">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                        <Users className="w-3.5 h-3.5" />
                        {totalVotes} {dt('pjesëmarrës')}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                        <Clock className="w-3.5 h-3.5" />
                        {dt('Deri:')}{' '}
                        {new Date(poll.expiresAt).toLocaleDateString('sq-AL', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                      {chosenOptionId && (
                        <span className="flex min-w-0 items-center gap-1.5 text-xs font-black uppercase tracking-widest text-blue-700 dark:text-blue-300">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {dt('Votuat:')}{' '}
                            {poll.options.find((o) => o.id === chosenOptionId)?.text ?? ''}
                          </span>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={dt('Shpërndaj sondazhin në të gjitha platformat')}
                      onClick={() => handleSharePoll(poll.question, poll.description, poll.id)}
                      className="shrink-0 rounded-full border border-slate-200 bg-white p-2 text-slate-500 shadow-sm transition-colors hover:text-rose-600 active:scale-95 dark:border-white/10 dark:bg-slate-700 dark:text-slate-300 dark:hover:text-rose-400 dark:shadow-none"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {filteredPolls.length === 0 && (
            <div className="col-span-full bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] border border-slate-200 dark:border-white/10 rounded-[var(--radius-card)] p-12 sm:p-16 text-center flex flex-col items-center justify-center">
              <div className="w-20 h-20 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-full flex items-center justify-center mb-6">
                <Vote className="w-10 h-10 text-slate-400" />
              </div>
              <h3 className="text-xl font-bold text-[var(--color-text)] dark:text-white title-serif mb-2">
                {dt(`Nuk u gjet asnjë sondazh`)}
              </h3>
              <p className="text-[var(--color-text-muted)] text-sm max-w-md">
                {polls.length === 0
                  ? 'Ende nuk ka sondazhe aktive të publikuara. Keni një çështje me rëndësi publike për komunën ose Kosovën? Propozojeni tani për votim publik.'
                  : dt(`Provoni të ndryshoni filtrin ose kthehuni më vonë për të votuar në vendimet e reja.`)}
              </p>
              <button
                type="button"
                onClick={openProposeModal}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-rose-700"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Propozo një Sondazh
              </button>
            </div>
          )}
        </div>

        {/* Footer ad slot */}
        <div className="mt-10">
          <AdBanner position="banner" slotIndex={2} slotLabel="Sondazhet · Fund" className="max-w-none" />
        </div>
      </div>

      {/* Propozo një Sondazh Modal */}
      <AnimatePresence>
        {isProposeOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4 md:backdrop-blur-sm"
            onClick={() => setIsProposeOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Propozo një Sondazh"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-sky-300">
                    <Vote className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      Propozo një Sondazh
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Kontrollohet me Gemini AI dhe shqyrtohet nga administratori para publikimit.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={dt('Mbyll')}
                  onClick={() => setIsProposeOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form
                onSubmit={handleProposalSubmit}
                className="flex-1 space-y-4 overflow-y-auto px-6 py-5"
              >
                {/* Hidden Anti-Spam Honeypot */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="poll-prop-website">Website</label>
                  <input
                    id="poll-prop-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={proposal.website}
                    onChange={(e) => setProposal({ ...proposal, website: e.target.value })}
                  />
                </div>

                {proposalError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{proposalError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="poll-prop-question"
                    className="mb-1.5 block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Pyetja e sondazhit *
                  </label>
                  <input
                    id="poll-prop-question"
                    required
                    maxLength={240}
                    value={proposal.question}
                    onChange={(e) => setProposal({ ...proposal, question: e.target.value })}
                    placeholder="p.sh. A duhet të zgjerohen shtigjet e biçikletave në qendër?"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-rose-500 focus:bg-white dark:border-white/10 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
                  />
                  {proposalFields.question && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">{proposalFields.question}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="poll-prop-muni"
                      className="mb-1.5 block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    >
                      Komuna / Shtrirja
                    </label>
                    <select
                      id="poll-prop-muni"
                      value={proposal.municipality}
                      onChange={(e) => setProposal({ ...proposal, municipality: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-rose-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="Nacionale">Nacionale (Gjithë Kosova)</option>
                      {KOSOVO_MUNICIPALITIES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="poll-prop-cat"
                      className="mb-1.5 block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    >
                      Kategoria
                    </label>
                    <select
                      id="poll-prop-cat"
                      value={proposal.category}
                      onChange={(e) => setProposal({ ...proposal, category: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-rose-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                    >
                      {PROPOSAL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="poll-prop-desc"
                    className="mb-1.5 block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Konteksti i shkurtër (opsional)
                  </label>
                  <textarea
                    id="poll-prop-desc"
                    rows={2}
                    maxLength={600}
                    value={proposal.description}
                    onChange={(e) => setProposal({ ...proposal, description: e.target.value })}
                    placeholder="Pse është e rëndësishme kjo pyetje për qytetarët?"
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-rose-500 focus:bg-white dark:border-white/10 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Opsionet e votimit (2–5) *
                    </label>
                    {proposal.options.length < 5 && (
                      <button
                        type="button"
                        onClick={addProposalOption}
                        className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline dark:text-rose-400"
                      >
                        <Plus className="h-3.5 w-3.5" /> Shto opsion
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {proposal.options.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          required
                          maxLength={120}
                          value={opt}
                          onChange={(e) => handleProposalOptionChange(idx, e.target.value)}
                          placeholder={`Opsioni ${idx + 1}`}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-rose-500 focus:bg-white dark:border-white/10 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
                        />
                        {proposal.options.length > 2 && (
                          <button
                            type="button"
                            aria-label="Hiq opsionin"
                            onClick={() => removeProposalOption(idx)}
                            className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {proposalFields.options && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">{proposalFields.options}</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setIsProposeOpen(false)}
                    className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                  >
                    {dt('Anulo')}
                  </button>
                  <button
                    type="submit"
                    disabled={proposing}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:bg-rose-700 disabled:opacity-50"
                  >
                    {proposing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    {proposing ? 'Po dërgohet...' : 'Dërgo propozimin'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
