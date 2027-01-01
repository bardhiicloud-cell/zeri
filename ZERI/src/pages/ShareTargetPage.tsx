import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Clapperboard, FileText, Film, Home, MessageCircle, Share2 } from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { useStore } from '../lib/store';

/**
 * Universal Share-to-Zëri Target (/share-target).
 * Opens when a user shares a link, text, or media to Zëri i Qytetarëve from their phone
 * or triggers the in-app "Shpërnda në Zëri" sheet, letting them pick the exact destination:
 * Raporto Problem, Reel 9:16, Postim, Story 24h, or Mesazh në Debat.
 */
export default function ShareTargetPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const currentUser = useStore((s) => s.currentUser);

  const sharedTitle = (searchParams.get('title') || '').trim();
  const sharedText = (searchParams.get('text') || '').trim();
  const sharedUrl = (searchParams.get('url') || '').trim();
  const combined = [sharedTitle, sharedText, sharedUrl].filter(Boolean).join(' · ').slice(0, 140);

  const destinations = [
    {
      id: 'raporto',
      label: 'Raporto Problem',
      hint: 'Dërgo direkt te komuna me Track ID',
      icon: FileText,
      tone: 'from-[#0b1f3a] to-blue-700',
      to: combined ? `/raporto?title=${encodeURIComponent(combined)}` : '/raporto',
    },
    {
      id: 'reel',
      label: 'Reel 9:16',
      hint: 'Video vertikale me muzikë & filtra',
      icon: Clapperboard,
      tone: 'from-slate-900 to-indigo-700',
      to: '/debati/reels?create=1',
    },
    {
      id: 'post',
      label: 'Postim',
      hint: 'Publiko në rrjedhën e Debatit',
      icon: Home,
      tone: 'from-blue-600 to-cyan-600',
      to: '/debati',
    },
    {
      id: 'story',
      label: 'Story 24h',
      hint: 'Moment ditor në ballinën e Debatit',
      icon: Film,
      tone: 'from-fuchsia-600 to-rose-600',
      to: '/debati',
    },
    {
      id: 'message',
      label: 'Mesazh',
      hint: 'Dërgo privatisht në Debat Chat',
      icon: MessageCircle,
      tone: 'from-emerald-600 to-teal-600',
      to: '/debati/messages',
    },
  ] as const;

  return (
    <main className="mx-auto flex min-h-[80dvh] max-w-3xl flex-col items-center justify-center px-4 py-10">
      <div className="w-full rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-white/10 dark:bg-slate-900 sm:p-8">
        <div className="text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <Share2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-3 text-xs font-bold text-slate-500 dark:text-slate-400">
            {currentUser?.name ? `${dt('Shpërndarje si')} ${currentUser.name}` : dt('Shpërnda në Zëri i Qytetarëve')}
          </p>
          <h1 className="mt-1 font-serif text-xl font-black text-slate-900 dark:text-white sm:text-2xl">
            {dt('Ku dëshironi ta publikoni ose dërgoni?')}
          </h1>
          {combined && (
            <p className="mx-auto mt-2 max-w-lg truncate rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200">
              “{combined}”
            </p>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {destinations.map((dest) => {
            const Icon = dest.icon;
            return (
              <button
                key={dest.id}
                type="button"
                onClick={() => navigate(dest.to)}
                className="group flex flex-col items-center rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-blue-500 hover:bg-blue-50/40 dark:border-white/10 dark:bg-slate-950/50 dark:hover:border-blue-400"
              >
                <div
                  className={`flex aspect-[9/14] w-full items-center justify-center rounded-xl bg-gradient-to-br ${dest.tone} text-white shadow-sm transition group-hover:scale-[1.02]`}
                >
                  <Icon className="h-7 w-7" aria-hidden="true" />
                </div>
                <span className="mt-2.5 w-full rounded-full bg-blue-600 px-2.5 py-1.5 text-[11px] font-black text-white shadow-2xs group-hover:bg-blue-700">
                  {dt(dest.label)}
                </span>
                <span className="mt-1.5 line-clamp-2 text-[10.5px] leading-tight text-slate-500 dark:text-slate-400">
                  {dt(dest.hint)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
