import React, { useState } from 'react';
import { ChevronDown, Scale, ShieldCheck } from 'lucide-react';
import { cn } from '../lib/utils';

interface CitizenRightsStripProps {
  /** Compact 1-row expandable bar (default) so it never clutters the UI. */
  context?: 'home' | 'report' | 'registry' | 'mine';
  className?: string;
}

const KOSOVO_CIVIC_LAWS = [
  {
    code: 'Kushtetuta e RKS · Neni 41 & 45',
    title: 'E drejta për qasje në dokumente publike & pjesëmarrje',
    detail:
      'Çdo qytetar i Republikës së Kosovës ka të drejtë kushtetuese të informohet dhe të kërkojë llogaridhënie nga organet publike.',
  },
  {
    code: 'Ligji Nr. 06/L-081',
    title: 'Detyrimi ligjor për përgjigje brenda 7 ditësh',
    detail:
      'Ligji për Qasjen në Dokumente Publike obligon institucionet publike dhe 38 komunat t’u përgjigjen kërkesave zyrtare brenda 7 ditësh pune.',
  },
  {
    code: 'Ligji Nr. 06/L-085',
    title: 'Mbrojtja e plotë e Sinjalizuesve (Whistleblowers)',
    detail:
      'Qytetarët që raportojnë korrupsion, keqpërdorim apo shkelje ligjore mbrohen me ligj nga çdo hakmarrje; platforma fshin automatikisht EXIF/GPS.',
  },
  {
    code: 'Ligji Nr. 03/L-040',
    title: 'Vetëqeverisja Lokale & Shërbimet Komunale',
    detail:
      'Komunat janë përgjegjëse ligjërisht për rrugët lokale, ndriçimin, mbeturinat, ujësjellësin dhe mirëmbajtjen e hapësirave publike.',
  },
] as const;

const CONTEXT_HEADLINE: Record<NonNullable<CitizenRightsStripProps['context']>, string> = {
  home: 'E drejta juaj ligjore në Kosovë: të raportoni lirshëm, të mbroheni si sinjalizues dhe të merrni përgjigje zyrtare.',
  report: 'Raportimi juaj mbrohet nga Ligji për Mbrojtjen e Sinjalizuesve (06/L-085) dhe Ligji për Qasjen në Dokumente Publike (06/L-081).',
  registry: 'Çdo rast publik bazohet në të drejtën kushtetuese (Neni 41) për transparencë dhe obligimin 7-ditor të institucioneve për përgjigje.',
  mine: 'Dosja juaj personale shërben si dëshmi e gjurmueshme sipas Ligjit Nr. 06/L-081 dhe Ligjit Nr. 03/L-040 për Vetëqeverisjen Lokale.',
};

export function CitizenRightsStrip({ context = 'home', className }: CitizenRightsStripProps) {
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-label="Baza ligjore dhe të drejtat e qytetarit në Republikën e Kosovës"
      className={cn(
        'overflow-hidden rounded-2xl border border-slate-200/80 bg-white/85 shadow-[0_2px_12px_-6px_rgba(15,23,42,0.06)] backdrop-blur-md transition-colors dark:border-white/10 dark:bg-slate-900/75',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50/90 dark:hover:bg-white/[0.03]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-700 dark:text-cyan-400">
                Baza Ligjore · Republika e Kosovës
              </span>
              <span className="hidden text-[10px] font-bold text-slate-400 sm:inline">·</span>
              <span className="hidden text-[10px] font-bold text-slate-500 sm:inline dark:text-slate-400">
                Kushtetuta · 06/L-081 · 06/L-085 · 03/L-040
              </span>
            </div>
            <p className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
              {CONTEXT_HEADLINE[context]}
            </p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
          <span>{open ? 'Mbyll' : 'Shiko ligjet'}</span>
          <ChevronDown
            className={cn('h-3.5 w-3.5 transition-transform duration-200', open && 'rotate-180')}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3.5 dark:border-white/10 dark:bg-slate-950/35">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {KOSOVO_CIVIC_LAWS.map((law) => (
              <article
                key={law.code}
                className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-white/10 dark:bg-slate-900"
              >
                <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-black text-blue-800 dark:bg-blue-500/15 dark:text-cyan-300">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  {law.code}
                </span>
                <h3 className="mt-1.5 text-xs font-extrabold leading-snug text-slate-900 dark:text-white">
                  {law.title}
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {law.detail}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
