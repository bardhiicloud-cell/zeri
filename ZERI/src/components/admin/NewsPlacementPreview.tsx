import { useMemo, useState } from 'react';
import { Monitor, Smartphone, LayoutGrid, BookOpen, Globe, MapPin, Clock3 } from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { cn } from '../../lib/utils';
import { HEADLINE_SLOTS, LATEST_SLOTS, RAIL_SLOTS, TICKER_SLOTS, layoutNews, placeCandidate, type NewsSlotPosition } from '../../lib/newsPlacement';

export interface PreviewArticle {
  id: string;
  title: string;
  category: string;
  published: boolean;
  position?: NewsSlotPosition;
  createdAt?: string;
}

interface Props {
  /** Every article the editor can see; unpublished ones are ignored. */
  items: readonly PreviewArticle[];
  editingId: string | null;
  draft: {
    title: string;
    category: string;
    position: NewsSlotPosition;
    imageUrl: string;
    inlineImageUrl?: string;
    videoUrl?: string;
    summary?: string;
    content?: string;
    municipality?: string;
    readTime?: string;
    isTicker?: boolean;
  };
  /** Whether the article is (or will be, on saving) public. */
  willBePublic: boolean;
}

const CANDIDATE = '__candidate__';

/**
 * 4-Mode Redaksia Live Website Preview Studio:
 *  1) Ballina Live      — miniature /lajme broadsheet showing exact slot & visual look
 *  2) Artikulli         — opened article reading view with cover, body, inline photo & video
 *  3) Telefon           — authentic mobile citizen preview
 *  4) Harta             — exact algorithmic slot map & which article gets pushed down
 */
export default function NewsPlacementPreview({ items, editingId, draft, willBePublic }: Props) {
  const [mode, setMode] = useState<'desktop' | 'article' | 'mobile' | 'map'>('desktop');

  const { layout, placement, pushedOut } = useMemo(() => {
    const others = items
      .filter(item => item.published && item.id !== editingId)
      .map(item => ({ ...item, when: Date.parse(item.createdAt ?? '') || 0 }));
    const editing = editingId ? items.find(item => item.id === editingId) : undefined;
    const candidate = {
      id: CANDIDATE,
      title: draft.title.trim() || dt('Titulli i lajmit'),
      category: draft.category,
      published: true,
      position: draft.position,
      when: editing ? Date.parse(editing.createdAt ?? '') || 0 : Date.now(),
    };
    const list = willBePublic ? [...others, candidate].sort((a, b) => b.when - a.when) : others.sort((a, b) => b.when - a.when);
    const before = layoutNews(others.sort((a, b) => b.when - a.when));
    const after = layoutNews(list);
    return {
      layout: after,
      placement: placeCandidate(others, candidate, willBePublic),
      pushedOut: willBePublic && after.lead?.id === CANDIDATE && before.lead ? before.lead : undefined,
    };
  }, [items, editingId, draft.title, draft.category, draft.position, willBePublic]);

  const Slot = ({ item, className, children }: { item: { id: string; title: string }; className?: string; children?: React.ReactNode }) => {
    const mine = item.id === CANDIDATE;
    return (
      <div className={cn(
        'min-w-0 rounded-md border px-2 py-1.5 text-[11px] leading-snug',
        mine
          ? 'border-blue-600 bg-blue-600 font-black text-white shadow-md shadow-blue-600/20 ring-2 ring-blue-300 dark:ring-blue-500/40'
          : 'border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-slate-900 dark:text-slate-400',
        className,
      )}>
        {children}
        <span className="line-clamp-2 block">{mine ? `★ ${item.title}` : item.title}</span>
      </div>
    );
  };

  const where: string[] = [];
  if (placement.lead) where.push(dt('Lajmi kryesor në ballinë'));
  if (placement.latest) where.push(`${dt('Kolona majtas')} #${placement.latest}`);
  if (placement.rail) where.push(`${dt('Kolona djathtas')} #${placement.rail}`);
  if (placement.ticker) where.push(`${dt('Shiriti "Të fundit"')} #${placement.ticker}`);
  if (placement.headline) where.push(`${dt('Titujt e ditës')} ${String(placement.headline).padStart(2, '0')}`);
  if (placement.archivePage) where.push(`${dt('Arkivi')} · ${dt('faqja')} ${placement.archivePage}`);

  const previewTitle = draft.title.trim() || dt('Titulli i lajmit');
  const previewSummary = draft.summary?.trim() || 'Përmbledhja e lajmit që shohin qytetarët në ballinën e /lajme.';
  const previewMuni = draft.municipality || 'Gjithë Kosova';
  const previewReadTime = draft.readTime || '2 min lexim';

  const getYoutubeEmbed = (url?: string) => {
    if (!url) return null;
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      if (host === 'youtu.be') {
        const id = parsed.pathname.slice(1).split('/')[0];
        return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
      }
      if (host === 'youtube.com' || host === 'm.youtube.com') {
        const id = parsed.searchParams.get('v') || parsed.pathname.match(/^\/(?:embed|shorts|v)\/([^/?#]+)/)?.[1];
        return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
      }
    } catch {
      return null;
    }
    return null;
  };

  const ytEmbed = getYoutubeEmbed(draft.videoUrl);

  return (
    <section aria-label={dt('Parapamja e vendosjes')} className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/10 dark:bg-slate-900/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
              Parapamje Live · Redaksia
            </h4>
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Shihni saktësisht ku dhe si do të shfaqet në /lajme
          </p>
        </div>

        {/* 4-Mode Live Studio Switcher */}
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-slate-950">
          {([
            ['desktop', 'Ballina', Monitor],
            ['article', 'Artikulli', BookOpen],
            ['mobile', 'Telefon', Smartphone],
            ['map', 'Harta', LayoutGrid],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold transition',
                mode === id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
              )}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {!willBePublic && (
        <p className="mb-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {dt('Ky lajm është draft dhe nuk shfaqet në faqen publike. Vendet më poshtë janë ato që do të zinte pasi të publikohet.')}
        </p>
      )}

      {/* Exact Live Destination Pill */}
      <div className="mb-3 rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2 text-[11px] dark:border-blue-900/50 dark:bg-blue-950/30">
        <p className="font-bold text-blue-900 dark:text-blue-200" data-testid="placement-summary">
          {where.length ? `${dt('Do të shfaqet në')}: ${where.join(' · ')}` : dt('Vendi i zgjedhur nuk e vendos në asnjë nga vendet e faqes kryesore; do të gjendet në arkiv.')}
        </p>
        {pushedOut && (
          <p className="mt-1 text-blue-800/80 dark:text-blue-300/80">
            {dt('Zëvendëson si lajm kryesor')}: <strong>{pushedOut.title}</strong>
          </p>
        )}
      </div>

      {/* MODE 1: BALLINA DESKTOP LIVE */}
      {mode === 'desktop' && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md dark:border-white/15 dark:bg-slate-950">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-100/90 px-3 py-1.5 text-[10px] font-mono text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">
            <span className="flex items-center gap-1">
              <Globe className="h-3 w-3 text-emerald-500" />
              zeriqytetarve.com/lajme
            </span>
            <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-black text-white">BALLINA LIVE</span>
          </div>

          {draft.isTicker && (
            <div className="flex items-center gap-2 bg-rose-600 px-3 py-1.5 text-[10px] font-black text-white">
              <span className="rounded bg-white/20 px-1.5 py-0.5 uppercase">Shirit Njoftimi</span>
              <span className="truncate">{previewTitle}</span>
            </div>
          )}

          <div className="grid grid-cols-12 gap-2.5 p-3">
            {/* Left column (Feed / Të veçuara) */}
            <div className="col-span-3 space-y-2">
              <div className="border-b border-slate-200 pb-1 text-[9px] font-black uppercase tracking-wider text-slate-500 dark:border-white/10">
                Të veçuara
              </div>
              {draft.position === 'feed' ? (
                <div className="rounded-lg border-2 border-blue-600 bg-blue-50/40 p-1.5 ring-2 ring-blue-500/20 dark:bg-blue-950/30">
                  {draft.imageUrl ? (
                    <img src={draft.imageUrl} alt="" className="mb-1.5 aspect-[4/3] w-full rounded object-cover" />
                  ) : (
                    <div className="mb-1.5 flex aspect-[4/3] items-center justify-center rounded bg-slate-200 text-[8px] font-bold text-slate-500 dark:bg-slate-800">4:3</div>
                  )}
                  <span className="block text-[8px] font-black text-emerald-700 dark:text-emerald-400">{draft.category}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[10px] font-black leading-tight text-slate-900 dark:text-white">{previewTitle}</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-2 w-4/5 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-2 w-3/5 rounded bg-slate-200/70 dark:bg-slate-700/60" />
                </div>
              )}
            </div>

            {/* Center Lead Column (Featured) */}
            <div className="col-span-6 space-y-1.5">
              <div className="border-b border-slate-200 pb-1 text-[9px] font-black uppercase tracking-wider text-slate-500 dark:border-white/10">
                Lajmi Kryesor (16:9)
              </div>
              {draft.position === 'featured' ? (
                <div className="relative overflow-hidden rounded-xl border-2 border-blue-600 bg-slate-900 ring-2 ring-blue-500/25">
                  <div className="relative aspect-[16/10] w-full">
                    {draft.imageUrl ? (
                      <img src={draft.imageUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-[#071426] via-[#0b1f3a] to-[#163a70]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                    <span className="absolute left-2 top-2 rounded-full bg-rose-600 px-2 py-0.5 text-[8px] font-black text-white">
                      {draft.category}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 p-2.5 text-white">
                      <h5 className="line-clamp-2 font-serif text-xs font-black leading-snug">{previewTitle}</h5>
                      <p className="mt-0.5 line-clamp-1 text-[9px] text-white/80">{previewSummary}</p>
                      <span className="mt-1 block text-[8px] font-bold text-white/70">{previewMuni} · {previewReadTime}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex aspect-[16/10] flex-col justify-end rounded-xl bg-slate-100 p-2.5 dark:bg-slate-800/70">
                  <div className="h-2.5 w-3/4 rounded bg-slate-300 dark:bg-slate-700" />
                  <div className="mt-1 h-2 w-1/2 rounded bg-slate-200 dark:bg-slate-700/60" />
                </div>
              )}
            </div>

            {/* Right Rail (Sidebar / Në fokus) */}
            <div className="col-span-3 space-y-2">
              <div className="border-b border-slate-200 pb-1 text-[9px] font-black uppercase tracking-wider text-slate-500 dark:border-white/10">
                Në fokus
              </div>
              {draft.position === 'sidebar' ? (
                <div className="rounded-lg border-2 border-blue-600 bg-blue-50/40 p-1.5 ring-2 ring-blue-500/20 dark:bg-blue-950/30">
                  {draft.imageUrl ? (
                    <img src={draft.imageUrl} alt="" className="mb-1.5 aspect-[4/3] w-full rounded object-cover" />
                  ) : (
                    <div className="mb-1.5 flex aspect-[4/3] items-center justify-center rounded bg-slate-200 text-[8px] font-bold text-slate-500 dark:bg-slate-800">4:3</div>
                  )}
                  <span className="block text-[8px] font-black text-rose-600">{draft.category}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[10px] font-black leading-tight text-slate-900 dark:text-white">{previewTitle}</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                  <div className="h-2 w-4/5 rounded bg-slate-200 dark:bg-slate-700" />
                  <div className="h-2 w-3/5 rounded bg-slate-200/70 dark:bg-slate-700/60" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: OPENED ARTICLE READING VIEW */}
      {mode === 'article' && (
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md dark:border-white/15 dark:bg-slate-950">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900">
            {draft.imageUrl ? (
              <img src={draft.imageUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#061226] via-[#0b2b57] to-[#14408a]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/55 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-4 text-white">
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                <span className="rounded bg-rose-600 px-2 py-0.5 uppercase">{draft.category}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 backdrop-blur">
                  <MapPin className="h-2.5 w-2.5" /> {previewMuni}
                </span>
                <span className="inline-flex items-center gap-1 text-white/80">
                  <Clock3 className="h-2.5 w-2.5" /> {previewReadTime}
                </span>
              </div>
              <h5 className="font-serif text-base font-black leading-snug">{previewTitle}</h5>
            </div>
          </div>
          <div className="max-h-72 space-y-3 overflow-y-auto p-4">
            <p className="border-l-2 border-blue-600 pl-3 font-serif text-xs font-semibold leading-relaxed text-slate-700 dark:text-slate-200">
              {previewSummary}
            </p>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {draft.content?.trim() || 'Teksti i plotë i artikullit do të shfaqet këtu me tipografi editoriale të pastër…'}
            </div>
            {draft.inlineImageUrl && (
              <img src={draft.inlineImageUrl} alt="" className="aspect-video w-full rounded-xl object-cover" />
            )}
            {draft.videoUrl && (
              <div className="overflow-hidden rounded-xl bg-slate-900">
                {ytEmbed ? (
                  <iframe src={ytEmbed} title="Video e lajmit" className="aspect-video w-full" allowFullScreen />
                ) : (
                  <video src={draft.videoUrl} controls className="aspect-video w-full" />
                )}
              </div>
            )}
          </div>
        </article>
      )}

      {/* MODE 3: MOBILE PREVIEW */}
      {mode === 'mobile' && (
        <div className="mx-auto max-w-[290px] overflow-hidden rounded-[28px] border-4 border-slate-900 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-950">
          <div className="flex items-center justify-between bg-slate-900 px-4 py-1.5 text-[9.5px] font-bold text-white">
            <span>Zëri · /lajme</span>
            <span>Mobile HD</span>
          </div>
          {draft.isTicker && (
            <div className="truncate bg-rose-600 px-3 py-1 text-[9px] font-black text-white">
              ● {previewTitle}
            </div>
          )}
          {draft.imageUrl ? (
            <img src={draft.imageUrl} alt="" className="aspect-[16/10] w-full object-cover" />
          ) : (
            <div className="flex aspect-[16/10] w-full items-center justify-center bg-gradient-to-br from-[#071426] to-[#122e56] text-[10px] font-bold text-white/70">
              Kopertina 16:10
            </div>
          )}
          <div className="space-y-1.5 p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-black">
              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">{draft.category}</span>
              <span className="text-slate-400">· {previewMuni}</span>
            </div>
            <h5 className="font-serif text-sm font-black leading-snug text-slate-950 dark:text-white">{previewTitle}</h5>
            <p className="line-clamp-3 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">{previewSummary}</p>
            <div className="pt-1 text-[10px] font-semibold text-slate-400">Sot · {previewReadTime}</div>
          </div>
        </div>
      )}

      {/* MODE 4: EXACT ALGORITHMIC SLOT MAP */}
      {mode === 'map' && (
        <div className="space-y-2 rounded-xl border border-slate-300 bg-white p-2.5 dark:border-white/10 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 overflow-hidden">
            <span className="shrink-0 rounded bg-rose-600 px-1.5 py-1 text-[11px] font-black uppercase text-white">{dt('Të fundit')}</span>
            <div className="flex min-w-0 flex-1 gap-1.5">
              {layout.ticker.slice(0, 3).map(item => <Slot key={item.id} item={item} className="flex-1" />)}
              {layout.ticker.length > 3 && <span className="self-center text-[11px] text-slate-400">+{Math.min(layout.ticker.length, TICKER_SLOTS) - 3}</span>}
            </div>
          </div>

          <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-2">
            <div className="space-y-1.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">{dt('Majtas')} · {LATEST_SLOTS}</p>
              {layout.latest.map(item => <Slot key={item.id} item={item} />)}
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">{dt('Kryesori')}</p>
              {layout.lead ? (
                <Slot item={layout.lead} className="py-5 text-xs">
                  {layout.lead.id === CANDIDATE && draft.imageUrl && <img src={draft.imageUrl} alt="" className="mb-1.5 aspect-video w-full rounded object-cover" />}
                </Slot>
              ) : <div className="rounded-md border border-dashed border-slate-300 p-4 text-center text-[11px] text-slate-400">{dt('Bosh')}</div>}
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">{dt('Djathtas')} · {RAIL_SLOTS}</p>
              {layout.rail.map(item => <Slot key={item.id} item={item} />)}
            </div>
          </div>

          <div>
            <p className="mb-1 text-[11px] font-black uppercase tracking-wider text-slate-400">{dt('Titujt e ditës')} · {HEADLINE_SLOTS}</p>
            <ol className="grid grid-cols-3 gap-1.5">
              {layout.headlines.map((item, index) => (
                <li key={item.id} className="min-w-0">
                  <Slot item={item}>
                    <span className="mr-1 font-serif text-xs font-black opacity-60">{String(index + 1).padStart(2, '0')}</span>
                  </Slot>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
