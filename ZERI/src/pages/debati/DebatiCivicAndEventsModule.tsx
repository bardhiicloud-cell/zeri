import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Plus,
  Scale,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Video,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import {
  addDebateArgument,
  closeCivicDebate,
  createCivicDebate,
  createDebatiEvent,
  DEBATI_CATEGORIES,
  fetchCivicDebates,
  fetchDebatiEvents,
  rsvpDebatiEvent,
  voteDebateArgument,
  type DebatiCivicDebate,
  type DebatiEvent,
  type DebatiIdentity,
} from '../../lib/debati/debatiClient';
import { DebatiVerifiedTick, formatRelativeSq } from './DebatiBadge';

interface Props {
  mode: 'debates' | 'events';
  identity: DebatiIdentity | null;
  eventsEnabled: boolean;
  onRequireAuth: () => void;
}

export function DebatiCivicAndEventsModule({
  mode,
  identity,
  eventsEnabled,
  onRequireAuth,
}: Props) {
  const [debates, setDebates] = useState<DebatiCivicDebate[]>([]);
  const [events, setEvents] = useState<DebatiEvent[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('Të gjitha');
  const [selectedDebate, setSelectedDebate] = useState<DebatiCivicDebate | null>(null);

  // Create Debate modal
  const [debateModalOpen, setDebateModalOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [context, setContext] = useState('');
  const [debateCat, setDebateCat] = useState<string>('Politikë');
  const [debateMuni, setDebateMuni] = useState<string>('Gjithë Kosova');

  // Add Argument form
  const [stance, setStance] = useState<'supporting' | 'opposing'>('supporting');
  const [claim, setClaim] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [closeSummary, setCloseSummary] = useState('');

  // Create Event modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evLoc, setEvLoc] = useState('');
  const [evMode, setEvMode] = useState<'physical' | 'online'>('physical');
  const [evMuni, setEvMuni] = useState<string>(identity?.municipality || 'Prishtinë');
  const [evCover, setEvCover] = useState<File | null>(null);

  const loadData = useCallback(async () => {
    if (mode === 'debates') {
      const list = await fetchCivicDebates();
      setDebates(list);
      if (selectedDebate) {
        const refreshed = list.find((d) => d.id === selectedDebate.id);
        if (refreshed) setSelectedDebate(refreshed);
      }
    } else {
      setEvents(await fetchDebatiEvents());
    }
  }, [mode, selectedDebate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('create') === '1') {
      params.delete('create');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
      if (!identity) {
        onRequireAuth();
      } else if (mode === 'debates') {
        setDebateModalOpen(true);
      } else if (eventsEnabled) {
        setEventModalOpen(true);
      }
    }
    const onOpenEvt = (ev: Event) => {
      const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
      if (kind === 'debate' && mode === 'debates') {
        if (!identity) onRequireAuth();
        else setDebateModalOpen(true);
      } else if (kind === 'event' && mode === 'events' && eventsEnabled) {
        if (!identity) onRequireAuth();
        else setEventModalOpen(true);
      }
    };
    window.addEventListener('debati:open-composer', onOpenEvt);
    return () => window.removeEventListener('debati:open-composer', onOpenEvt);
  }, [mode, identity, eventsEnabled, onRequireAuth]);

  const handleCreateDebate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    try {
      const created = await createCivicDebate({
        question: question.trim(),
        context: context.trim(),
        category: debateCat,
        municipality: debateMuni,
      });
      setDebateModalOpen(false);
      setQuestion('');
      setContext('');
      toast.success('Debati publik i strukturuar u hap.');
      await loadData();
      setSelectedDebate(created);
    } catch (err) {
      toast.error((err as Error)?.message || 'Debati nuk u krijua.');
    }
  };

  const handleAddArgument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity || !selectedDebate) return onRequireAuth();
    try {
      await addDebateArgument(selectedDebate.id, {
        stance,
        claim: claim.trim(),
        sourceUrl: sourceUrl.trim() || undefined,
        evidenceNote: evidenceNote.trim() || undefined,
      });
      setClaim('');
      setSourceUrl('');
      setEvidenceNote('');
      toast.success('Argumenti me burim u shtua në debat.');
      await loadData();
    } catch (err) {
      toast.error((err as Error)?.message || 'Shtimi i argumentit dështoi.');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    try {
      await createDebatiEvent({
        title: evTitle.trim(),
        description: evDesc.trim(),
        eventDate: evDate,
        location: evLoc.trim() || (evMode === 'online' ? 'Lidhje Online' : evMuni),
        mode: evMode,
        municipality: evMuni,
        coverFile: evCover,
      });
      setEventModalOpen(false);
      setEvTitle('');
      setEvDesc('');
      setEvDate('');
      setEvLoc('');
      setEvCover(null);
      toast.success('Ngjarja komunitare u publikua.');
      await loadData();
    } catch (err) {
      toast.error((err as Error)?.message || 'Krijimi i ngjarjes dështoi.');
    }
  };

  if (mode === 'events') {
    if (!eventsEnabled) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Moduli i ngjarjeve është çaktivizuar përkohësisht.
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Ngjarjet & Aktivitetet Qytetare</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Dëgjime buxhetore, aksione pastrimi, takime lagjesh dhe diskutime online në gjithë Kosovën.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!identity) return onRequireAuth();
              setEventModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Krijo Ngjarje
          </button>
        </div>

        {events.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <Calendar className="mx-auto h-9 w-9 text-blue-600/70" />
            <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Ende nuk ka ngjarje të planifikuara</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
              Organizoni dëgjimin buxhetor, aksionin vullnetar ose takimin e parë të lagjes në komunën tuaj.
            </p>
            <button
              type="button"
              onClick={() => {
                if (!identity) return onRequireAuth();
                setEventModalOpen(true);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" /> Krijo Ngjarjen e Parë
            </button>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            {events.map((ev) => {
              const isGoing = Boolean(identity && ev.goingIds?.includes(identity.uid));
              const isInterested = Boolean(identity && ev.interestedIds?.includes(identity.uid));
              return (
                <div
                  key={ev.id}
                  className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                >
                  {ev.coverUrl && <img src={ev.coverUrl} alt={ev.title} className="h-36 w-full object-cover" />}
                  <div className="p-4">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-blue-600 dark:text-sky-400">
                      <span>{ev.eventDate}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {ev.mode === 'online' ? <><Video className="h-3 w-3" /> Online</> : <><MapPin className="h-3 w-3" /> Fizike</>}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">{ev.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{ev.description}</p>
                    <div className="mt-2 text-[11px] text-slate-500">
                      {ev.location} · {ev.municipality} · Organizuar nga {ev.organizerName}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <span className="text-[11px] text-slate-500">
                        {ev.goingIds?.length || 0} pjesëmarrës · {ev.interestedIds?.length || 0} të interesuar
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!identity) return onRequireAuth();
                            await rsvpDebatiEvent(ev.id, isGoing ? 'declined' : 'going');
                            await loadData();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            isGoing ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          {isGoing ? 'Marr pjesë ✓' : 'Po marr pjesë'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!identity) return onRequireAuth();
                            await rsvpDebatiEvent(ev.id, 'interested');
                            await loadData();
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            isInterested
                              ? 'border-blue-500 text-blue-600'
                              : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          Interesohem
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {eventModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleCreateEvent}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Krijo Ngjarje Komunitare</h3>
                <button type="button" onClick={() => setEventModalOpen(false)}>
                  <X className="h-5 w-5 text-slate-400" />
                </button>
              </div>
              <div className="mt-3 space-y-2.5 text-xs">
                <input
                  type="text"
                  required
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Titulli i ngjarjes..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
                <textarea
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  rows={3}
                  placeholder="Përshkrimi dhe agjenda..."
                  className="w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="datetime-local"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <select
                    value={evMode}
                    onChange={(e) => setEvMode(e.target.value as 'physical' | 'online')}
                    className="rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="physical">Fizike (Në terren)</option>
                    <option value="online">Online</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={evMuni}
                    onChange={(e) => setEvMuni(e.target.value)}
                    className="rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    {KOSOVO_MUNICIPALITIES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={evLoc}
                    onChange={(e) => setEvLoc(e.target.value)}
                    placeholder="Salla / Sheshi / Linku"
                    className="rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <input type="file" accept="image/*" onChange={(e) => setEvCover(e.target.files?.[0] ?? null)} />
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setEventModalOpen(false)} className="px-3 py-1.5 text-xs">
                  Anulo
                </button>
                <button type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                  Publiko Ngjarjen
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* ── STRUCTURED CIVIC DEBATES VIEW ── */
  const filteredDebates =
    categoryFilter === 'Të gjitha' ? debates : debates.filter((d) => d.category === categoryFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-sky-400">
              <Scale className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">Debatet PRO / KUNDËR</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Përballje argumentesh të strukturuara me vota live nga qytetarët e 38 komunave.
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!identity) return onRequireAuth();
            setDebateModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Hap Debat të Ri
        </button>
      </div>

      {/* Category Filter — Clean Wrapped Pills (Zero Scrollbar) */}
      <div className="flex flex-wrap gap-1.5">
        {['Të gjitha', ...DEBATI_CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              categoryFilter === cat
                ? 'bg-blue-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {selectedDebate ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedDebate(null)}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            ← Kthehu te lista e debateve
          </button>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                {selectedDebate.category} · {selectedDebate.municipality}
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    selectedDebate.status === 'open'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800'
                  }`}
                >
                  {selectedDebate.status === 'open' ? 'Debat i Hapur' : 'I Mbyllur'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const proCount = selectedDebate.arguments.filter((a) => a.stance === 'supporting').length;
                    const conCount = selectedDebate.arguments.filter((a) => a.stance === 'opposing').length;
                    const summaryText = `Debat Qytetar (${selectedDebate.municipality}): "${selectedDebate.question}" — ${proCount} argumente PRO · ${conCount} KUNDËR. Lexo & voto: ${window.location.origin}/debati/debates?debate=${selectedDebate.id}`;
                    void navigator.clipboard?.writeText(summaryText);
                    toast.success('Përmbledhja dhe lidhja e debatit u kopjuan.');
                  }}
                  title="Ndaj përmbledhjen e debatit"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Share2 className="h-3.5 w-3.5" /> Ndaj
                </button>
              </div>
            </div>

            <h3 className="mt-2.5 text-lg font-bold text-slate-900 dark:text-white">{selectedDebate.question}</h3>
            {selectedDebate.context && (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{selectedDebate.context}</p>
            )}

            {selectedDebate.summary && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Përmbledhja Përfundimtare
                </div>
                <p className="mt-1 text-slate-700 dark:text-slate-200">{selectedDebate.summary}</p>
              </div>
            )}

            {/* Add Argument Form */}
            {selectedDebate.status === 'open' && (
              <form onSubmit={handleAddArgument} className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-950/60">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStance('supporting')}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold ${
                      stance === 'supporting' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" /> Argument Mbështetës (PRO)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStance('opposing')}
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold ${
                      stance === 'opposing' ? 'bg-rose-600 text-white' : 'bg-white text-slate-600 dark:bg-slate-900'
                    }`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" /> Argument Kundërshtues (KUNDËR)
                  </button>
                </div>
                <textarea
                  required
                  value={claim}
                  onChange={(e) => setClaim(e.target.value)}
                  rows={2}
                  placeholder=" paraqitni argumentin tuaj të qartë..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="Lidhja e burimit (https://...)"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    value={evidenceNote}
                    onChange={(e) => setEvidenceNote(e.target.value)}
                    placeholder="Dëshmia / Referenca ligjore ose buxhetore"
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="rounded-xl bg-blue-600 px-4 py-1.5 font-semibold text-white">
                    Publiko Argumentin
                  </button>
                </div>
              </form>
            )}

            {/* Two-Column PRO vs CON Matrix */}
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {(['supporting', 'opposing'] as const).map((side) => {
                const list = (selectedDebate.arguments ?? []).filter((a) => a.stance === side);
                return (
                  <div key={side} className="space-y-2.5">
                    <div
                      className={`rounded-xl px-3 py-2 text-xs font-bold ${
                        side === 'supporting'
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300'
                      }`}
                    >
                      {side === 'supporting' ? `PRO · Mbështetëse (${list.length})` : `KUNDËR · Kundërshtuese (${list.length})`}
                    </div>
                    {list.map((arg) => (
                      <div key={arg.id} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1 font-bold text-slate-800 dark:text-white">
                            {arg.authorName}
                            {arg.authorVerified && <DebatiVerifiedTick size={13} />}
                          </span>
                          <span className="text-[10px] text-slate-400">{formatRelativeSq(arg.createdAt)}</span>
                        </div>
                        <p className="mt-1.5 text-slate-700 dark:text-slate-200">{arg.claim}</p>
                        {arg.evidenceNote && (
                          <p className="mt-1 text-[11px] italic text-slate-500">Dëshmi: {arg.evidenceNote}</p>
                        )}
                        {arg.sourceUrl && (
                          <a
                            href={arg.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" /> Burimi i bashkëngjitur
                          </a>
                        )}
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!identity) return onRequireAuth();
                              await voteDebateArgument(selectedDebate.id, arg.id);
                              await loadData();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <ThumbsUp className="h-3 w-3" /> Voto Argumentin ({arg.votes?.length || 0})
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>

            {/* Author Close & Summary */}
            {selectedDebate.status === 'open' && identity?.uid === selectedDebate.authorId && (
              <div className="mt-5 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-200">Mbyll debatin me përmbledhje publike</div>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={closeSummary}
                    onChange={(e) => setCloseSummary(e.target.value)}
                    placeholder="Përmbledhja përfundimtare e argumenteve..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await closeCivicDebate(selectedDebate.id, closeSummary);
                      toast.success('Debati u mbyll dhe përmbledhja u publikua.');
                      await loadData();
                    }}
                    className="rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white dark:bg-white dark:text-slate-900"
                  >
                    Mbyll Debatin
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDebates.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <Scale className="mx-auto h-9 w-9 text-blue-600/70" />
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Nisni debatin e parë të strukturuar</h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Shtroni një çështje me interes publik ose zgjidhni një nga temat e gatshme për të hapur votimin PRO / KUNDËR.
              </p>
              <div className="mx-auto mt-4 grid max-w-lg gap-2 text-left">
                {[
                  { q: 'A duhet të jetë transporti publik urban falas për studentët dhe pensionistët?', cat: 'Infrastrukturë' },
                  { q: 'Si duhet të ndahet buxheti i investimeve kapitale ndërmjet qendrës dhe fshatrave?', cat: 'Ekonomi' },
                  { q: 'A duhet kufizuar qarkullimi i veturave në qendrat e qyteteve gjatë fundjavës?', cat: 'Mjedis' },
                ].map((tpl) => (
                  <button
                    key={tpl.q}
                    type="button"
                    onClick={() => {
                      if (!identity) return onRequireAuth();
                      setQuestion(tpl.q);
                      setDebateCat(tpl.cat);
                      setDebateModalOpen(true);
                    }}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200"
                  >
                    <span className="line-clamp-1">{tpl.q}</span>
                    <span className="shrink-0 text-[11px] font-bold text-blue-600 dark:text-sky-400">Hap →</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!identity) return onRequireAuth();
                  setDebateModalOpen(true);
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" /> Hap Debat me Temën Tënde
              </button>
            </div>
          ) : (
            filteredDebates.map((d) => (
              <div
                key={d.id}
                onClick={() => setSelectedDebate(d)}
                className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-blue-600">{d.category} · {d.municipality}</span>
                  <span className="text-slate-400">{d.status === 'open' ? 'I hapur' : 'I mbyllur'}</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{d.question}</h3>
                {d.context && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{d.context}</p>}
                <div className="mt-3 flex items-center gap-3 text-xs font-semibold">
                  <span className="text-emerald-600">PRO: {d.proCount || 0}</span>
                  <span className="text-rose-600">KUNDËR: {d.conCount || 0}</span>
                  <span className="text-[11px] font-normal text-slate-400">· Nga {d.authorName}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Create Debate Modal */}
      {debateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateDebate}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Hap Debat Publik</h3>
              <button type="button" onClick={() => setDebateModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-xs">
              <input
                type="text"
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Pyetja qendrore e debatit (p.sh. A duhet...)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                value={context}
                onChange={(e) => setContext(e.target.value)}
                rows={3}
                placeholder="Konteksti dhe faktet hyrëse..."
                className="w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={debateCat}
                  onChange={(e) => setDebateCat(e.target.value)}
                  className="rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {DEBATI_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={debateMuni}
                  onChange={(e) => setDebateMuni(e.target.value)}
                  className="rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="Gjithë Kosova">Gjithë Kosova</option>
                  {KOSOVO_MUNICIPALITIES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDebateModalOpen(false)} className="px-3 py-1.5 text-xs">
                Anulo
              </button>
              <button type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                Publiko Debatin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
