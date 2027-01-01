import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clapperboard,
  Copy,
  FileWarning,
  MessageCircle,
  MessageSquarePlus,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { storeSharePayloadRef } from '../lib/storyLayers';

export interface UniversalSharePayload {
  title: string;
  text?: string;
  url: string;
  sourceType?: 'post' | 'reel' | 'report' | 'debate' | 'article';
  sourceId?: string;
  authorName?: string;
  mediaUrl?: string;
}

interface Props {
  open: boolean;
  payload: UniversalSharePayload | null;
  onClose: () => void;
}

/**
 * Native-feeling Universal Share Sheet across Zëri & Debati Qytetar.
 * Lets citizens route any Reel, Post, or Report to:
 * Debati Post · Reel 9:16 · Story 24h · Raporto Problem · Mesazh · Copy Link · System Share.
 */
export function UniversalShareSheet({ open, payload, onClose }: Props) {
  const navigate = useNavigate();

  if (!open || !payload) return null;

  const query = `title=${encodeURIComponent(payload.title)}&text=${encodeURIComponent(payload.text || '')}&url=${encodeURIComponent(payload.url)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payload.url);
      toast.success('Lidhja u kopjua.');
      onClose();
    } catch {
      toast.error('Kopjimi nuk u realizua.');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: payload.title, text: payload.text, url: payload.url });
        onClose();
        return;
      } catch {
        // user dismissed
      }
    }
    await handleCopy();
  };

  const routeWithShareRef = (target: 'post' | 'reel' | 'story' | 'message' | 'raporto', destination: string) => {
    const refId = storeSharePayloadRef({
      target,
      title: payload.title,
      text: payload.text || '',
      url: payload.url,
      sourceType: payload.sourceType,
      sourceId: payload.sourceId,
      authorName: payload.authorName,
      mediaUrl: payload.mediaUrl,
    });
    onClose();
    const sep = destination.includes('?') ? '&' : '?';
    navigate(`${destination}${sep}shareRef=${encodeURIComponent(refId)}`);
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Shpërnda në Zëri & Debati"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">Shpërnda</h3>
            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">{payload.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Mbyll"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/share-target?${query}`);
            }}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-blue-400 hover:bg-blue-50 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-blue-950/30"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-xs">
              <MessageSquarePlus className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Postim Debati</span>
          </button>

          <button
            type="button"
            onClick={() => routeWithShareRef('reel', '/debati/reels?create=1')}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-slate-900 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-950">
              <Clapperboard className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Reel 9:16</span>
          </button>

          <button
            type="button"
            onClick={() => routeWithShareRef('story', '/debati?create=story')}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Story 24h</span>
          </button>

          <button
            type="button"
            onClick={() => routeWithShareRef('message', '/debati/messages')}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
              <MessageCircle className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Mesazh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/raporto?title=${encodeURIComponent(payload.title)}`);
            }}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-rose-400 hover:bg-rose-50 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-xs">
              <FileWarning className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Raporto</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 text-center transition hover:border-slate-400 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-white">
              <Copy className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Kopjo Lidhjen</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleNativeShare()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-xs font-black text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
        >
          <Share2 className="h-4 w-4" />
          Shpërnda jashtë (WhatsApp, Messenger, Sistem)
        </button>
      </div>
    </div>
  );
}
