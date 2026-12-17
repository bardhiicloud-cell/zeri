import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Trophy, Vote, ShieldCheck, Clock } from 'lucide-react';
import toast from 'react-hot-toast';
import { useStore } from '../../lib/store';
import type { Report, Poll } from '../../types';
import { isSpecificScope, scopeKey } from '../../lib/municipalityScope';
import {
  useCivicPulse,
  triggerHaptic,
  computeMunicipalityLeague,
} from '../../lib/civicPulse';
import { statusLabel } from '../../lib/reportStatus';
import { getMunicipalityPhoto } from '../../lib/municipalityPhotos';
import { MunicipalityShield } from '../MunicipalityShield';
import { CivicEndorseSeal, CivicRankCrest, PulseRadarMark } from '../CivicIcons';
import { cn } from '../../lib/utils';

interface Props {
  reports: Report[];
  polls: Poll[];
}

const PRIORITY_THRESHOLD = 10;

export function CivicPulseStrip({ reports, polls }: Props) {
  const navigate = useNavigate();
  const allReports = useStore((s) => s.reports || []);
  const currentUser = useStore((s) => s.currentUser);
  const upvoteReport = useStore((s) => s.upvoteReport);
  const userMunicipality = useStore((s) => s.userMunicipality);

  const scoped = isSpecificScope(userMunicipality);
  const activeCity = scoped ? scopeKey(userMunicipality) : '';

  const {
    storage,
    totalXp,
    rankInfo,
    missions,
    completedMissionsCount,
    act,
  } = useCivicPulse(currentUser?.points ?? 0, scoped);

  const league = React.useMemo(() => computeMunicipalityLeague(allReports), [allReports]);
  const myStanding = React.useMemo(
    () => (activeCity ? league.find((s) => s.municipality === activeCity) : league[0]),
    [league, activeCity],
  );

  const pulseCards = React.useMemo(() => {
    const topReports = [...reports]
      .sort((a, b) => {
        const aUrg = a.urgency === 'Kritike' ? 2 : a.urgency === 'E lartë' ? 1 : 0;
        const bUrg = b.urgency === 'Kritike' ? 2 : b.urgency === 'E lartë' ? 1 : 0;
        if (bUrg !== aUrg) return bUrg - aUrg;
        return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
      })
      .slice(0, 7);

    const activePoll = polls.find((p) => new Date(p.expiresAt).getTime() > Date.now());
    return { topReports, activePoll };
  }, [reports, polls]);

  const handleQuickEndorse = (e: React.MouseEvent, report: Report) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHaptic('success');
    const alreadyBoosted = storage.boostedIds.includes(report.id);
    if (!alreadyBoosted && currentUser && currentUser.role !== 'guest') {
      upvoteReport(report.id);
    }
    const res = act('boost', report.id);
    if (res.xpEarned > 0) {
      toast.success(
        res.missionBonusEarned > 0
          ? `Konfirmuar. +${res.xpEarned + res.missionBonusEarned} pikë qytetare (3/3 objektiva ditore).`
          : `Çështja u konfirmua. +${res.xpEarned} pikë qytetare.`,
      );
    } else {
      toast('Kjo çështje është konfirmuar nga ju sot.');
    }
  };

  return (
    <section
      aria-label="Pulsi Qytetar dhe Indeksi i Komunave"
      className="relative overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900"
    >
      {/* Top Institutional Band: Citizen Credential + Municipality Live Standing */}
      <div className="border-b border-slate-100 bg-gradient-to-r from-[#0b1f3a] via-[#102a4e] to-[#0f2544] px-4 py-4 text-white sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-[#f0c75e]">
              <CivicRankCrest rankId={rankInfo.current.id} className="h-7 w-7" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-300">
                  <PulseRadarMark className="h-3.5 w-3.5" live />
                  Pulsi Qytetar Live
                </span>
                <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                  {totalXp} pikë
                </span>
                {storage.streakDays > 0 && (
                  <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-200">
                    {storage.streakDays} ditë radhazi
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 truncate text-base font-black tracking-tight text-white sm:text-lg">
                {rankInfo.current.title}
              </h2>
              {rankInfo.next ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 w-28 overflow-hidden rounded-full bg-white/15 sm:w-36">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-[#f0c75e] transition-[width] duration-300"
                      style={{ width: `${Math.max(8, rankInfo.progressPct)}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-300">
                    Edhe {rankInfo.xpToNext} pikë për {rankInfo.next.title}
                  </span>
                </div>
              ) : (
                <p className="mt-0.5 text-[11px] font-semibold text-emerald-300">
                  Grada më e lartë qytetare e Republikës së Kosovës
                </p>
              )}
            </div>
          </div>

          {/* Right: Active Municipality Live Rank + Launch Button */}
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            {myStanding && (
              <Link
                to="/pulsi?tab=komunat"
                className="flex min-h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-left transition hover:bg-white/15"
              >
                <MunicipalityShield name={myStanding.municipality} size="sm" />
                <div className="leading-tight">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    {activeCity ? 'Komuna juaj' : 'Kryeson sot'}
                  </span>
                  <span className="block text-xs font-black text-white">
                    #{myStanding.rank} {myStanding.municipality} · {myStanding.resolutionRate}%
                  </span>
                </div>
              </Link>
            )}

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('zeri:open-leaderboard'))}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-bold text-slate-100 transition hover:bg-white/15"
            >
              <Trophy className="h-3.5 w-3.5 text-[#f0c75e]" aria-hidden="true" />
              <span>Renditja</span>
            </button>

            <Link
              to="/pulsi"
              onClick={() => triggerHaptic('light')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-black text-[#0b1f3a] shadow-sm transition hover:bg-blue-50 active:scale-[0.98]"
            >
              <span>Hap Radarin</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {/* Body: Daily Civic Checklist + Live Field Dispatches */}
      <div className="space-y-4 p-4 sm:p-5">
        {/* 3 Daily Civic Objectives */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {missions.map((m, idx) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                if (m.id === 'explore_3') navigate('/pulsi');
                else if (m.id === 'boost_1') navigate('/pulsi');
                else navigate('/sondazhet');
              }}
              className={cn(
                'flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.99]',
                m.done
                  ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-950/25'
                  : 'border-slate-200/80 bg-slate-50/70 hover:border-blue-300 dark:border-white/10 dark:bg-slate-800/50',
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {m.done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white font-mono text-[10px] font-black text-slate-600 dark:border-white/15 dark:bg-slate-900 dark:text-slate-300">
                    0{idx + 1}
                  </span>
                )}
                <span className={cn(
                  'truncate text-xs font-bold',
                  m.done ? 'text-emerald-900 dark:text-emerald-200' : 'text-slate-800 dark:text-slate-200',
                )}>
                  {m.title}
                </span>
              </div>
              <span className={cn(
                'shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums',
                m.done
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
              )}>
                {m.progress}/{m.target}
              </span>
            </button>
          ))}
        </div>

        {/* Live Field Dispatches Carousel */}
        <div>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span className="text-xs font-black uppercase tracking-[0.12em] text-slate-700 dark:text-slate-300">
                {activeCity ? `Dëshmi Live · Komuna e ${activeCity}` : 'Dëshmi Live nga 38 Komunat'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-[11px] font-semibold text-slate-500 sm:inline dark:text-slate-400">
                Objektiva ditore: {completedMissionsCount}/3
              </span>
              <Link
                to="/pulsi"
                className="inline-flex items-center gap-1 text-xs font-black text-blue-700 hover:underline dark:text-cyan-400"
              >
                Shiko të gjitha
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="hide-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1">
            {pulseCards.activePoll && (
              <Link
                to="/sondazhet"
                className="group relative flex w-[238px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border border-blue-900/20 bg-[#0b1f3a] p-3.5 text-white shadow-sm transition active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-200">
                    <Vote className="h-3 w-3" aria-hidden="true" />
                    Sondazh Zyrtar
                  </span>
                  <MunicipalityShield name={pulseCards.activePoll.municipality || 'Gjithë Kosova'} size="xs" />
                </div>
                <div className="my-3">
                  <p className="line-clamp-3 text-sm font-black leading-snug text-white">
                    {pulseCards.activePoll.question}
                  </p>
                  <p className="mt-1.5 text-[11px] font-semibold text-slate-300">
                    {pulseCards.activePoll.totalVotes || 0} vota të verifikuara
                  </p>
                </div>
                <span className="inline-flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs font-black text-[#0b1f3a]">
                  <span>Voto tani</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            )}

            {pulseCards.topReports.map((report) => {
              const muni = report.location?.municipality || 'Prishtinë';
              const photo = report.images?.[0] || getMunicipalityPhoto(muni, 'day');
              const boosted = storage.boostedIds.includes(report.id);
              const count = (report.upvotes || 0) + (boosted ? 1 : 0);
              const progressPct = Math.min(100, Math.round((count / PRIORITY_THRESHOLD) * 100));
              const remaining = Math.max(0, PRIORITY_THRESHOLD - count);

              return (
                <article
                  key={report.id}
                  onClick={() => navigate(`/pulsi?report=${encodeURIComponent(report.id)}`)}
                  className="group relative flex w-[238px] shrink-0 cursor-pointer snap-start flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-950 text-white shadow-sm transition hover:border-blue-400/60 active:scale-[0.98] dark:border-white/10"
                >
                  {photo && (
                    <img
                      src={photo}
                      alt={report.title}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover opacity-50 transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-slate-950/30"
                  />

                  {/* Top Row: Real Official Coat of Arms + Urgency/Status */}
                  <div className="relative z-10 flex items-center justify-between gap-1.5 p-3">
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-slate-950/75 px-2 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
                      <MunicipalityShield name={muni} size="xs" />
                      <span className="truncate">{muni}</span>
                    </span>
                    <span className={cn(
                      'shrink-0 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider',
                      report.urgency === 'Kritike'
                        ? 'bg-rose-600 text-white'
                        : report.status === 'Resolved' || report.status === 'Closed'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-blue-700 text-white',
                    )}>
                      {report.urgency === 'Kritike' ? 'Kritike' : statusLabel(report.status)}
                    </span>
                  </div>

                  {/* Bottom Content: Title + Priority Meter + Endorse Button */}
                  <div className="relative z-10 mt-10 space-y-2.5 p-3 pt-0">
                    <div>
                      <p className="font-mono text-[10px] font-bold text-slate-300">
                        {report.trackingId || 'RAPORT PUBLIK'}
                      </p>
                      <h3 className="mt-0.5 line-clamp-2 text-[13px] font-black leading-snug text-white">
                        {report.title}
                      </h3>
                    </div>

                    {/* Priority Threshold Progress */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          {remaining === 0 ? (
                            <>
                              <ShieldCheck className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                              Prioritet Komunal
                            </>
                          ) : (
                            <>
                              <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                              Edhe {remaining} konfirmime
                            </>
                          )}
                        </span>
                        <span className="font-mono tabular-nums">{count}/{PRIORITY_THRESHOLD}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                        <div
                          className={cn(
                            'h-full rounded-full transition-[width] duration-300',
                            remaining === 0 ? 'bg-emerald-400' : 'bg-[#f0c75e]',
                          )}
                          style={{ width: `${Math.max(10, progressPct)}%` }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleQuickEndorse(e, report)}
                      className={cn(
                        'inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-black transition active:scale-95',
                        boosted
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-[#0b1f3a] hover:bg-blue-50',
                      )}
                    >
                      <CivicEndorseSeal className="h-4 w-4" active={boosted} />
                      <span>{boosted ? 'Konfirmuar' : 'Konfirmo & Mbështet'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
