import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Eye,
  Flag,
  Heart,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { db } from '../../lib/firebase';
import {
  fetchReelsPage,
  publishReel,
  readVideoDuration,
  REEL_REPORT_REASONS,
  REELS_COLLECTION,
  reportReel,
  setReelLiked,
  toggleLike,
  type Reel,
  type ReelReportReason,
  type ReelsCursor,
} from '../../lib/reels';
import type { DebatiIdentity } from '../../lib/debati/debatiClient';
import { DebatiAvatar, formatRelativeSq } from './DebatiBadge';
import { AudioAndMusicPicker, VideoCoverScrubber } from './DebatiMediaStudio';

interface Props {
  identity: DebatiIdentity | null;
  videosEnabled: boolean;
  onRequireAuth: () => void;
}

interface ReelComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAtMs: number;
}

export function extractYouTubeVideoId(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v') ?? '';
        return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      const m = /^\/(shorts|embed)\/([a-zA-Z0-9_-]{11})/.exec(u.pathname);
      return m ? m[2] : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function DebatiReelsModule({ identity, videosEnabled, onRequireAuth }: Props) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [cursor, setCursor] = useState<ReelsCursor>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [savedReelIds, setSavedReelIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`debati_saved_reels_${identity?.uid ?? 'guest'}`) || '[]');
    } catch {
      return [];
    }
  });
  const [doubleTapHeart, setDoubleTapHeart] = useState(false);

  // Live Comments Drawer for current Reel
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Uploader Studio Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [caption, setCaption] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [publishing, setPublishing] = useState(false);

  // Report Reel Modal
  const [reportTarget, setReportTarget] = useState<Reel | null>(null);
  const [reportReason, setReportReason] = useState<ReelReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewedRef = useRef<Set<string>>(new Set());

  const loadReels = useCallback(
    async (reset = false) => {
      setLoading(true);
      try {
        const page = await fetchReelsPage(reset ? null : cursor);
        setReels((prev) => (reset ? page.reels : [...prev, ...page.reels]));
        setCursor(page.cursor);
        setDone(page.done);
        if (reset) setActiveIndex(0);
      } finally {
        setLoading(false);
      }
    },
    [cursor],
  );

  useEffect(() => {
    void loadReels(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Object URL cleanup for uploader preview
  useEffect(() => {
    if (!videoFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const activeReel = reels[activeIndex] ?? null;

  // Record 1 deduplicated view when viewing a Reel
  useEffect(() => {
    if (!identity || !activeReel) return;
    if (!viewedRef.current.has(activeReel.id)) {
      viewedRef.current.add(activeReel.id);
      void authHeaders({ 'Content-Type': 'application/json' }).then((headers) =>
        fetch(`/api/v1/forum/reels/${encodeURIComponent(activeReel.id)}/view`, {
          method: 'POST',
          headers,
        }).catch(() => {}),
      );
    }
  }, [activeReel, identity]);

  // Subscribe to real-time comments for active Reel
  useEffect(() => {
    if (!activeReel || !commentsOpen) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, REELS_COLLECTION, activeReel.id, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              authorId: String(data.authorId ?? ''),
              authorName: String(data.authorName ?? 'Qytetar'),
              authorAvatar: data.authorAvatar ? String(data.authorAvatar) : undefined,
              text: String(data.text ?? ''),
              createdAtMs: typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : Date.now(),
            };
          }),
        );
      },
      () => {},
    );
    return () => unsub();
  }, [activeReel, commentsOpen]);

  // Keyboard Up/Down navigation like TikTok desktop
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (uploadOpen || reportTarget || commentsOpen) return;
      if (e.key === 'ArrowDown' && activeIndex < reels.length - 1) {
        e.preventDefault();
        setActiveIndex((i) => i + 1);
        setPaused(false);
      } else if (e.key === 'ArrowUp' && activeIndex > 0) {
        e.preventDefault();
        setActiveIndex((i) => i - 1);
        setPaused(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, reels.length, uploadOpen, reportTarget, commentsOpen]);

  const cyclePlaybackRate = () => {
    const next: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const toggleSaveReel = (reelId: string) => {
    const next = savedReelIds.includes(reelId)
      ? savedReelIds.filter((id) => id !== reelId)
      : [...savedReelIds, reelId];
    setSavedReelIds(next);
    try {
      localStorage.setItem(`debati_saved_reels_${identity?.uid ?? 'guest'}`, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
    toast.success(next.includes(reelId) ? 'Reel u ruajt në koleksionin tuaj.' : 'Reel u hoq nga të ruajturat.');
  };

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  };

  const handleLikeReel = async (reel: Reel) => {
    if (!identity) return onRequireAuth();
    const currentlyLiked = reel.likedBy.includes(identity.uid);
    setReels((prev) =>
      prev.map((r) => (r.id === reel.id ? { ...r, likedBy: toggleLike(r.likedBy, identity.uid) } : r)),
    );
    try {
      await setReelLiked(reel.id, !currentlyLiked);
    } catch (err) {
      toast.error((err as Error)?.message || 'Pëlqimi dështoi.');
    }
  };

  const handleDoubleTap = () => {
    if (!activeReel) return;
    setDoubleTapHeart(true);
    setTimeout(() => setDoubleTapHeart(false), 650);
    if (identity && !activeReel.likedBy.includes(identity.uid)) {
      void handleLikeReel(activeReel);
    }
  };

  const handleAddReelComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    if (!activeReel || !commentText.trim()) return;
    setSendingComment(true);
    try {
      await addDoc(collection(db, REELS_COLLECTION, activeReel.id, 'comments'), {
        authorId: identity.uid,
        authorName: identity.name.slice(0, 120),
        authorAvatar: identity.avatar || '',
        text: commentText.trim().slice(0, 300),
        createdAt: serverTimestamp(),
      });
      setCommentText('');
    } catch (err) {
      toast.error((err as Error)?.message || 'Komenti nuk u dërgua.');
    } finally {
      setSendingComment(false);
    }
  };

  const handlePublishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    if (!videoFile) {
      toast.error('Zgjidhni një video MP4 ose WebM (maksimumi 30 MB, 90 sekonda).');
      return;
    }
    if (!copyrightConfirmed) {
      toast.error('Konfirmoni të drejtat e autorit / licencën e audios para publikimit.');
      return;
    }
    setPublishing(true);
    setUploadProgress(0);
    try {
      const durationSec = await readVideoDuration(videoFile);
      await publishReel({
        file: videoFile,
        caption,
        durationSec,
        cover: coverBlob,
        audioTitle: audioTitle.trim() || 'Audio origjinale e autorit',
        author: { id: identity.uid, name: identity.name, avatar: identity.avatar },
        onProgress: (f) => setUploadProgress(Math.round(f * 100)),
      });
      toast.success('Reel-i u publikua!');
      setUploadOpen(false);
      setVideoFile(null);
      setCoverBlob(null);
      setCaption('');
      setAudioTitle('');
      setCopyrightConfirmed(false);
      await loadReels(true);
    } catch (err) {
      toast.error((err as Error)?.message || 'Publikimi i Reel-it dështoi.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteReel = async (reelId: string) => {
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/v1/forum/reels/${encodeURIComponent(reelId)}`, { method: 'DELETE', headers });
      if (!res.ok) throw new Error('Fshirja dështoi.');
      setReels((prev) => prev.filter((r) => r.id !== reelId));
      setActiveIndex((i) => Math.max(0, i - 1));
      toast.success('Reel-i u fshi përgjithmonë.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Fshirja dështoi.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0b1f3a] text-white dark:bg-blue-600">
            <Clapperboard className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
              Reels · Debati Qytetar
            </h2>
            <p className="text-xs text-slate-500">
              Video vertikale 9:16 deri 90 sekonda · Kredi muzikore & mbrojtje Copyright
            </p>
          </div>
        </div>

        {videosEnabled && (
          <button
            type="button"
            onClick={() => {
              if (!identity) return onRequireAuth();
              setUploadOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Krijo Reel
          </button>
        )}
      </div>

      {/* Cinema Vertical Player Stage */}
      {loading && reels.length === 0 ? (
        <div className="mx-auto h-[620px] max-w-[400px] animate-pulse rounded-3xl bg-slate-200 dark:bg-slate-800" />
      ) : !activeReel ? (
        <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Clapperboard className="h-7 w-7" />
          </div>
          <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
            Skena e Reels është gati për videon e parë
          </h3>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
            Ngarkoni video vertikale MP4/WebM nga terreni, iniciativa lokale ose mesazhe qytetare me kredi të qartë audio/muzike.
          </p>
          {videosEnabled && (
            <button
              type="button"
              onClick={() => {
                if (!identity) return onRequireAuth();
                setUploadOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Upload className="h-4 w-4" /> Ngarko Reel-in e Parë
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-4 lg:flex-row lg:items-stretch">
          {/* 9:16 Full-Bleed Theater Frame */}
          <div className="relative flex items-center gap-3">
            <div
              onDoubleClick={handleDoubleTap}
              className="relative h-[640px] w-[360px] max-w-[92vw] overflow-hidden rounded-3xl border border-slate-800 bg-black shadow-xl"
            >
              <video
                key={activeReel.id}
                ref={videoRef}
                src={activeReel.mediaUrl}
                poster={activeReel.coverUrl || undefined}
                autoPlay
                playsInline
                loop
                muted={muted}
                onClick={togglePlayPause}
                className="h-full w-full cursor-pointer object-cover"
              />

              {/* Center Play/Pause Indicator */}
              {paused && (
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label="Luaj"
                  className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs"
                >
                  <Play className="ml-1 h-8 w-8 fill-white" />
                </button>
              )}

              {/* Double-Tap Heart Feedback */}
              {doubleTapHeart && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <Heart className="h-20 w-20 animate-ping fill-rose-500 text-rose-500" />
                </div>
              )}

              {/* Top Bar: Counter + Mute */}
              <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/75 via-black/30 to-transparent p-4 text-white">
                <span className="rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs">
                  Reel {activeIndex + 1} / {reels.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs">
                    <Eye className="h-3.5 w-3.5" /> {activeReel.viewCount}
                  </span>
                  <button
                    type="button"
                    onClick={cyclePlaybackRate}
                    title="Shpejtësia e luajtjes"
                    className="rounded-full bg-black/45 px-2 py-1 text-[11px] font-bold text-white backdrop-blur-xs hover:bg-black/70"
                  >
                    {playbackRate}x
                  </button>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    aria-label={muted ? 'Aktivizo zërin' : 'Hiq zërin'}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xs hover:bg-black/70"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Floating Right-Side TikTok/IG Action Rail */}
              <div className="absolute bottom-20 right-3 flex flex-col items-center gap-4 text-white">
                <button
                  type="button"
                  onClick={() => void handleLikeReel(activeReel)}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md transition ${
                      identity && activeReel.likedBy.includes(identity.uid)
                        ? 'bg-rose-600 text-white'
                        : 'bg-black/45 text-white hover:bg-black/65'
                    }`}
                  >
                    <Heart
                      className={`h-5 w-5 ${
                        identity && activeReel.likedBy.includes(identity.uid) ? 'fill-current' : ''
                      }`}
                    />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">{activeReel.likedBy.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommentsOpen((v) => !v)}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/65">
                    <MessageCircle className="h-5 w-5" />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">Komente</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleSaveReel(activeReel.id)}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md transition ${
                      savedReelIds.includes(activeReel.id)
                        ? 'bg-blue-600 text-white'
                        : 'bg-black/45 text-white hover:bg-black/65'
                    }`}
                  >
                    <Bookmark className={`h-5 w-5 ${savedReelIds.includes(activeReel.id) ? 'fill-current' : ''}`} />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">
                    {savedReelIds.includes(activeReel.id) ? 'Ruajtur' : 'Ruaj'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(`${window.location.origin}/debati/reels?r=${activeReel.id}`);
                    toast.success('Lidhja e Reel-it u kopjua.');
                  }}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/65">
                    <Share2 className="h-5 w-5" />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">Ndaj</span>
                </button>

                {identity?.uid === activeReel.authorId ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteReel(activeReel.id)}
                    title="Fshi Reel-in"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-rose-300 backdrop-blur-md hover:bg-rose-600 hover:text-white"
                  >
                    <Trash2 className="h-4.5 w-4.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReportTarget(activeReel)}
                    title="Raporto ose shkelje Copyright"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-rose-600"
                  >
                    <Flag className="h-4.5 w-4.5" />
                  </button>
                )}
              </div>

              {/* Bottom Overlay: Author, Caption & Audio Attribution */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4 pr-16 text-white">
                <div className="flex items-center gap-2.5">
                  <DebatiAvatar name={activeReel.authorName} src={activeReel.authorAvatar} size="sm" />
                  <div>
                    <div className="text-xs font-bold">{activeReel.authorName}</div>
                    <div className="text-[10px] text-white/70">
                      {formatRelativeSq(activeReel.createdAtMs ?? undefined)}
                    </div>
                  </div>
                </div>
                {activeReel.caption && (
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-white/95">{activeReel.caption}</p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!identity) return onRequireAuth();
                    setAudioTitle(activeReel.audioTitle || `Tingull origjinal — ${activeReel.authorName}`);
                    setUploadOpen(true);
                    toast.success('Tingulli u ngarkua në Reel Studio — tani zgjidhni videon tuaj!');
                  }}
                  title="Përdor këtë tingull në Reel-in tënd"
                  className="mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                >
                  <Music2 className="h-3.5 w-3.5 shrink-0 animate-spin" style={{ animationDuration: '5s' }} />
                  <span className="truncate">{activeReel.audioTitle || `Tingull origjinal — ${activeReel.authorName}`}</span>
                  <span className="shrink-0 rounded-full bg-blue-600/90 px-1.5 py-0.5 text-[9px] font-black">Përdor</span>
                </button>
              </div>
            </div>

            {/* Vertical Prev / Next Stepper */}
            <div className="hidden flex-col gap-2 sm:flex">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => {
                  setActiveIndex((i) => Math.max(0, i - 1));
                  setPaused(false);
                }}
                aria-label="Reel i mëparshëm"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ChevronUp className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeIndex < reels.length - 1) {
                    setActiveIndex((i) => i + 1);
                    setPaused(false);
                  } else if (!done) {
                    void loadReels(false);
                  }
                }}
                disabled={activeIndex >= reels.length - 1 && done}
                aria-label="Reel tjetër"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ChevronDown className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={paused ? 'Luaj' : 'Pauzë'}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Slide-Side Real-Time Comments Panel */}
          {commentsOpen && (
            <div className="flex h-[640px] w-full max-w-[360px] flex-col rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Komentet ({comments.length})
                </h3>
                <button type="button" onClick={() => setCommentsOpen(false)}>
                  <X className="h-4 w-4 text-slate-400" />
                </button>
              </div>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 text-xs">
                {comments.length === 0 ? (
                  <p className="py-10 text-center text-slate-400">Shkruani komentin e parë për këtë Reel.</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="flex items-start gap-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
                      <DebatiAvatar name={c.authorName} src={c.authorAvatar} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900 dark:text-white">{c.authorName}</span>
                          <span className="text-[10px] text-slate-400">{formatRelativeSq(c.createdAtMs)}</span>
                        </div>
                        <p className="mt-0.5 text-slate-700 dark:text-slate-300">{c.text}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleAddReelComment} className="flex gap-2 border-t border-slate-100 p-3 dark:border-slate-800">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Shto koment..."
                  maxLength={300}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={sendingComment}
                  className="rounded-xl bg-blue-600 px-3 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Reel Studio Upload Modal — Full Instagram/TikTok 9:16 Creator Studio */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handlePublishReel}
            className="grid max-h-[92vh] w-full max-w-4xl gap-5 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 text-xs shadow-2xl md:grid-cols-12 dark:border-slate-800 dark:bg-slate-900"
          >
            {/* Left Live 9:16 Phone Preview */}
            <div className="flex flex-col items-center justify-center rounded-2xl bg-slate-950 p-3 md:col-span-5">
              <div className="relative aspect-[9/16] max-h-[470px] w-full overflow-hidden rounded-[26px] border-4 border-slate-800 bg-black shadow-2xl">
                {previewUrl ? (
                  <>
                    <video
                      src={previewUrl}
                      controls
                      playsInline
                      loop
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-12 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-3.5 text-white">
                      <div className="text-[11px] font-black">{identity?.name || 'Krijues'}</div>
                      {caption && <p className="mt-0.5 line-clamp-2 text-[10.5px] text-white/90">{caption}</p>}
                      <div className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold backdrop-blur">
                        <Music2 className="h-3 w-3 shrink-0 animate-spin" style={{ animationDuration: '5s' }} />
                        <span className="truncate">{audioTitle || 'Tingull Origjinal'}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center p-5 text-center text-slate-400 transition hover:text-white">
                    <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400">
                      <Upload className="h-7 w-7" />
                    </span>
                    <span className="mt-3 text-sm font-black text-white">Ngarko Video 9:16</span>
                    <span className="mt-1 text-[11px] text-slate-400">MP4 / WebM · Deri 30 MB · Maks. 90 sekonda</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm"
                      className="hidden"
                      onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )}
              </div>
              {previewUrl && (
                <label className="mt-2.5 cursor-pointer text-[11px] font-bold text-blue-400 hover:underline">
                  Ndërro videon
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              )}
            </div>

            {/* Right Metadata, TikTok Music Search & Copyright Form */}
            <div className="flex flex-col justify-between space-y-3 md:col-span-7">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">Reel Studio 9:16</h3>
                    <p className="text-[11px] text-slate-500">Kërko muzikë me emër, rregullo kopertinën dhe publiko në sekonda</p>
                  </div>
                  <button type="button" onClick={() => setUploadOpen(false)} className="rounded-xl p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
                    <X className="h-5 w-5 text-slate-400" />
                  </button>
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-200">Përshkrimi &amp; #Hashtags</label>
                  <textarea
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    maxLength={300}
                    rows={2}
                    placeholder="Shkruani përshkrimin e videos dhe #etiketat..."
                    className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <VideoCoverScrubber
                  videoFile={videoFile}
                  onCoverChange={(blob) => setCoverBlob(blob)}
                />

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-200">
                    Muzika &amp; Tingujt (Kërko me Emër · Zero URL)
                  </label>
                  <div className="mt-1.5">
                    <AudioAndMusicPicker
                      audioCredit={audioTitle}
                      onAudioCreditChange={setAudioTitle}
                      showYoutubeTab={false}
                      communitySounds={reels.slice(0, 6).map((r) => ({
                        id: `reel_${r.id}`,
                        title: r.audioTitle || `Tingull origjinal — ${r.authorName}`,
                        artist: `@${r.authorName.toLowerCase().replace(/\s+/g, '')}`,
                      }))}
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-slate-700 dark:bg-slate-950/60">
                  <input
                    type="checkbox"
                    checked={copyrightConfirmed}
                    onChange={(e) => setCopyrightConfirmed(e.target.checked)}
                    className="mt-0.5 accent-blue-600"
                  />
                  <span>
                    <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-blue-600" />
                    <strong>Deklaratë Copyright:</strong> Konfirmoj se kam të drejtat ligjore ose licencën për videon dhe audion e përdorur.
                  </span>
                </label>

                {publishing && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button type="button" onClick={() => setUploadOpen(false)} className="rounded-xl px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                  Anulo
                </button>
                <button
                  type="submit"
                  disabled={publishing}
                  className="rounded-xl bg-blue-600 px-5 py-2 font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                >
                  {publishing ? `Duke ngarkuar ${uploadProgress}%...` : 'Publiko Reel-in'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Report Reel Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Raporto Reel / Copyright</h3>
              <button type="button" onClick={() => setReportTarget(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ReelReportReason)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                {REEL_REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                placeholder="Përshkruani arsyen ose pretendimin DMCA..."
                className="w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setReportTarget(null)} className="px-3 py-1.5">
                Anulo
              </button>
              <button
                type="button"
                onClick={async () => {
                  const status = await reportReel(reportTarget.id, reportReason, reportDetails);
                  setReportTarget(null);
                  setReportDetails('');
                  toast.success(
                    status === 'duplicate'
                      ? 'E keni raportuar tashmë këtë Reel.'
                      : 'Raportimi u dërgua te moderimi i Debatit.',
                  );
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white"
              >
                Dërgo Raportimin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
