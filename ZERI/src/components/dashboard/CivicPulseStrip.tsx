import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Flame, Sparkles, Trophy, CheckCircle2, ArrowRight, MapPin, Vote, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { useStore } from '../../lib/store';
import type { Report, Poll } from '../../types';
import { isSpecificScope, scopeKey } from '../../lib/municipalityScope';
import { useCivicPulse, triggerHaptic } from '../../lib/civicPulse';
import { statusLabel } from '../../lib/reportStatus';
import { cn } from '../../lib/utils';

interface Props {
  reports: Report[];
  polls: Poll[];
}

export function CivicPulseStrip({ reports, polls }: Props) {
  const navigate = useNavigate();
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

  // Build up to 8 high-signal live pulse cards (urgent/recent/resolved reports + active poll)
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

  const handleQuickBoost = (e: React.MouseEvent, report: Report) => {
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
          ? `🔥 Mbështetur! +${res.xpEarned + res.missionBonusEarned} Pikë (Misioni 3/3 u plotësua!)`
          : `🔥 E mbështetët këtë çështje! +${res.xpEarned} Pikë Qytetare`,
      );
    } else {
      toast('Kjo çështje është mbështetur tashmë sot.', { icon: '⚡' });
    }
  };

  return (
    <section
      aria-label="Pulsi Qytetar dhe Pasaporta"
      className="relative overflow-hidden rounded-[26px] border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-slate-900"
    >
      {/* Top Row: Citizen Passport + Daily Streak + Launch Fullscreen Pulse */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-xl shadow-md',
              rankInfo.current.accent,
            )}
            aria-hidden="true"
          >
            {rankInfo.current.badgeEmoji}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                {rankInfo.current.title}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-black text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                <Flame className="h-3 w-3 text-orange-500" aria-hidden="true" />
                {storage.streakDays > 0 ? `${storage.streakDays} ditë seri` : 'Nise serinë sot'}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-black tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {totalXp} XP
              </span>
            </div>

            {/* Smooth XP Progress Bar */}
            <div className="mt-1.5 flex items-center gap-2.5">
              <div className="h-2 flex-1 max-w-xs overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 transition-all duration-500"
                  style={{ width: `${Math.max(8, rankInfo.progressPct)}%` }}
                />
              </div>
              <span className="truncate text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {rankInfo.next
                  ? `+${rankInfo.xpToNext} XP deri te ${rankInfo.next.title}`
                  : 'Grada maksimale u arrit!'}
              </span>
            </div>
          </div>
        </div>

        {/* Action Cluster */}
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              window.dispatchEvent(new Event('zeri:open-leaderboard'));
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3.5 py-2 text-xs font-black text-amber-800 transition hover:bg-amber-100 active:scale-95 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Liderët</span>
          </button>

          <Link
            to="/pulsi"
            onClick={() => triggerHaptic('light')}
            className="inline-flex min-h-10 flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-rose-600 to-indigo-600 px-4 py-2 text-xs font-black text-white shadow-md transition hover:brightness-110 active:scale-[0.98]"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hap Pulsin Live ({completedMissionsCount}/3 Misione)</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Daily Micro-Missions Strip */}
      <div className="mt-3.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
        {missions.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              triggerHaptic('light');
              navigate('/pulsi');
            }}
            className={cn(
              'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition active:scale-[0.99]',
              m.done
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-slate-200/70 bg-slate-50/80 text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-200',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {m.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-orange-500" aria-hidden="true" />
              )}
              <span className={cn('truncate font-bold', m.done && 'line-through opacity-80')}>{m.title}</span>
            </span>
            <span className="shrink-0 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-black tabular-nums text-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {m.progress}/{m.target}
            </span>
          </button>
        ))}
      </div>

      {/* Horizontal 60fps Snap-Scroll Live Civic Stories */}
      {(pulseCards.topReports.length > 0 || pulseCards.activePoll) && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" aria-hidden="true" />
              Rrjedha e gjallë {activeCity ? `· ${activeCity}` : '· Gjithë Kosova'}
            </span>
            <Link to="/pulsi" className="text-xs font-bold text-blue-600 hover:underline dark:text-cyan-400">
              Shfleto në ekran të plotë →
            </Link>
          </div>

          <div className="hide-scrollbar -mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-1">
            {pulseCards.activePoll && (
              <Link
                to="/sondazhet"
                onClick={() => {
                  triggerHaptic('light');
                  act('poll', pulseCards.activePoll!.id);
                }}
                className="snap-start flex w-[235px] shrink-0 flex-col justify-between rounded-2xl border border-indigo-300/60 bg-gradient-to-br from-indigo-600 via-blue-700 to-slate-900 p-3.5 text-white shadow-sm transition active:scale-[0.98]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider">
                    <Vote className="h-3 w-3" /> Sondazh Live
                  </span>
                  <span className="text-[10px] font-black text-amber-300">+8 XP</span>
                </div>
                <p className="mt-2.5 line-clamp-2 text-xs font-extrabold leading-snug">
                  {pulseCards.activePoll.question}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-black text-cyan-200">
                  Jep votën tënde <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            )}

            {pulseCards.topReports.map((rep) => {
              const boosted = storage.boostedIds.includes(rep.id);
              const isCritical = rep.urgency === 'Kritike' || rep.urgency === 'E lartë';
              const isResolved = rep.status === 'Resolved' || rep.status === 'Closed';
              return (
                <div
                  key={rep.id}
                  onClick={() => {
                    triggerHaptic('light');
                    navigate(`/pulsi?card=${encodeURIComponent(rep.id)}`);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') navigate(`/pulsi?card=${encodeURIComponent(rep.id)}`);
                  }}
                  className="snap-start group relative flex w-[235px] shrink-0 cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5 transition hover:border-blue-300 active:scale-[0.98] dark:border-white/10 dark:bg-slate-800/80"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider',
                        isResolved
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : isCritical
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
                      )}
                    >
                      {isResolved ? '✓ E zgjidhur' : isCritical ? `⚡ ${rep.urgency}` : statusLabel(rep.status)}
                    </span>
                    <span className="flex items-center gap-0.5 truncate text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3 w-3 shrink-0 text-rose-500" />
                      {rep.location?.municipality || 'Kosovë'}
                    </span>
                  </div>

                  <p className="mt-2 line-clamp-2 text-xs font-extrabold leading-snug text-slate-900 dark:text-white">
                    {rep.title}
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      data-tap-compact
                      onClick={(e) => handleQuickBoost(e, rep)}
                      className={cn(
                        'inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-black transition active:scale-95',
                        boosted
                          ? 'bg-orange-500 text-white shadow-xs'
                          : 'border border-orange-300/80 bg-white text-orange-700 hover:bg-orange-50 dark:border-orange-500/30 dark:bg-slate-900 dark:text-orange-300',
                      )}
                    >
                      <Flame className="h-3 w-3" />
                      <span>{(rep.upvotes || 0) + (boosted ? 1 : 0)}</span>
                      <span>{boosted ? 'Mbështetur' : 'Mbështet'}</span>
                    </button>

                    <span className="text-[10px] font-bold text-blue-600 dark:text-cyan-400">
                      Shiko →
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
