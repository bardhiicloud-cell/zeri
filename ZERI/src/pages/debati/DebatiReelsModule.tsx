import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Disc3,
  Eye,
  Flag,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { UniversalShareSheet, type UniversalSharePayload } from '../../components/UniversalShareSheet';
import toast from 'react-hot-toast';
import { authHeaders } from '../../lib/apiAuth';
import { db } from '../../lib/firebase';
import { consumeSharePayloadRef } from '../../lib/storyLayers';
import {
  fetchReelsPage,
  normalizeReelMime,
  publishReel,
  readVideoDuration,
  REEL_REPORT_REASONS,
  REELS_COLLECTION,
  renderCoverImageBlob,
  replacePublishedReelCover,
  reportReel,
  setReelLiked,
  toggleLike,
  validateReelFile,
  type Reel,
  type ReelReportReason,
  type ReelsCursor,
} from '../../lib/reels';
import { setFollowUser, type DebatiIdentity } from '../../lib/debati/debatiClient';
import { computeAffinityBoost } from '../../lib/civicAffinity';
import { DebatiAvatar, formatRelativeSq } from './DebatiBadge';
import {
  AudioAndMusicPicker,
  extractDefaultVideoCover,
  PHOTO_FILTERS,
  VideoCoverScrubber,
  type SelectedMusicTrack,
} from './DebatiMediaStudio';

interface Props {
  identity: DebatiIdentity | null;
  videosEnabled: boolean;
  onOpenProfile?: (uid: string) => void;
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

type ReelFeedTab = 'for_you' | 'latest' | 'trending';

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

function formatMediaTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const QUICK_COMMENT_EMOJIS = ['❤️', '🔥', '👏', '😂', '😮', '🙌'] as const;

export function DebatiReelsModule({ identity, videosEnabled, onOpenProfile, onRequireAuth }: Props) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [feedTab, setFeedTab] = useState<ReelFeedTab>('for_you');
  const [activeIndex, setActiveIndex] = useState(0);
  const [cursor, setCursor] = useState<ReelsCursor>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [holdingFast, setHoldingFast] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSecState, setDurationSecState] = useState(0);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [followedAuthors, setFollowedAuthors] = useState<Record<string, boolean>>({});
  const [savedReelIds, setSavedReelIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`debati_saved_reels_${identity?.uid ?? 'guest'}`) || '[]');
    } catch {
      return [];
    }
  });
  const [doubleTapHeart, setDoubleTapHeart] = useState(false);

  // Live Comments Drawer & TikTok Sound Drawer
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [soundDrawerOpen, setSoundDrawerOpen] = useState(false);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Reel Studio 9:16 3-Step Full-Screen Modal (Capture -> Edit -> Publish)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [studioStep, setStudioStep] = useState<'capture' | 'edit' | 'publish'>('capture');
  const [editTool, setEditTool] = useState<'none' | 'music' | 'filters' | 'text' | 'trim'>('none');
  const [showCoverEditor, setShowCoverEditor] = useState(false);
  const [sharePayload, setSharePayload] = useState<UniversalSharePayload | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [customCoverFile, setCustomCoverFile] = useState<File | null>(null);
  const [coverZoom, setCoverZoom] = useState(1);
  const [coverOffsetY, setCoverOffsetY] = useState(0);
  const [replaceCoverReel, setReplaceCoverReel] = useState<Reel | null>(null);
  const [replaceCoverFile, setReplaceCoverFile] = useState<File | null>(null);
  const [replaceCoverZoom, setReplaceCoverZoom] = useState(1);
  const [replaceCoverOffsetY, setReplaceCoverOffsetY] = useState(0);
  const [savingCover, setSavingCover] = useState(false);
  const [caption, setCaption] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [selectedMusic, setSelectedMusic] = useState<SelectedMusicTrack | null>(null);
  const [keepOriginalAudio, setKeepOriginalAudio] = useState(false);
  const [selectedFilterId, setSelectedFilterId] = useState<string>('none');
  const [studioOverlayText, setStudioOverlayText] = useState('');
  const [studioOverlayColor, setStudioOverlayColor] = useState('#ffffff');
  const [studioOverlayPos, setStudioOverlayPos] = useState<'top' | 'center' | 'bottom'>('center');
  const [studioSpeed, setStudioSpeed] = useState<0.5 | 1 | 1.5 | 2>(1);
  const [studioDuration, setStudioDuration] = useState(0);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(0);
  const [aiGeneratedLabel, setAiGeneratedLabel] = useState(false);
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(true);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const snapContainerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);

  // Live Camera Hold-to-Record (Instagram Reels Camera)
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('environment');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [maxRecordLen, setMaxRecordLen] = useState<15 | 30 | 60>(60);
  const [teleprompterOpen, setTeleprompterOpen] = useState(false);
  const [teleprompterText, setTeleprompterText] = useState('');
  const [touchUpActive, setTouchUpActive] = useState(false);
  const [reelAudience, setReelAudience] = useState<'public' | 'followers'>('public');
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartedAtRef = useRef<number>(0);
  const lastRecordedDurationRef = useRef<number>(0);
  const shutterDownAtRef = useRef<number>(0);
  const handsFreeRecordRef = useRef<boolean>(false);
  const stopOnReleaseRef = useRef<boolean>(false);

  const pickReelVideoFile = useCallback((picked: File | null) => {
    if (!picked) return;
    const cleanMime = normalizeReelMime(picked.type) || 'video/mp4';
    const normalizedFile =
      picked.type === cleanMime
        ? picked
        : new File([picked], picked.name, { type: cleanMime, lastModified: picked.lastModified });
    const fileErr = validateReelFile(normalizedFile);
    if (fileErr) {
      toast.error(fileErr);
      return;
    }
    lastRecordedDurationRef.current = 0;
    setCoverBlob(null);
    setVideoFile(normalizedFile);
  }, []);

  const stopLiveCamera = useCallback(() => {
    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
    }
    mediaRecorderRef.current = null;
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    setIsRecording(false);
    setCameraActive(false);
    setRecordSeconds(0);
  }, []);

  const startLiveCamera = useCallback(async (facing: 'user' | 'environment' = cameraFacing) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Kamera live nuk mbështetet në këtë shfletues — zgjidhni video nga galeria.');
      return;
    }
    try {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 1280 } },
        audio: true,
      });
      cameraStreamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          void cameraVideoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      toast.error('Nuk u dha leja për kamerën/mikrofonin. Mund të ngarkoni video nga galeria.');
    }
  }, [cameraFacing]);

  const startHoldRecording = () => {
    const stream = cameraStreamRef.current;
    if (!stream || isRecording) return;
    try {
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const cleanMime = normalizeReelMime(recorder.mimeType) || 'video/webm';
        const blob = new Blob(recordedChunksRef.current, { type: cleanMime });
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartedAtRef.current) / 1000));
        if (blob.size > 0) {
          lastRecordedDurationRef.current = Math.min(90, elapsedSec);
          const captured = new File([blob], `reel-${Date.now()}.webm`, { type: cleanMime });
          setCoverBlob(null);
          setVideoFile(captured);
          toast.success(`Videoja (${lastRecordedDurationRef.current}s) u regjistrua! Shtoni muzikë, filtër ose kopertinë.`);
        }
        handsFreeRecordRef.current = false;
        stopOnReleaseRef.current = false;
        stopLiveCamera();
      };
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();
      recorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);
      const limitSec = maxRecordLen;
      recordIntervalRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          if (s + 1 >= limitSec) {
            try { mediaRecorderRef.current?.stop(); } catch { /* ignore */ }
            return limitSec;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      toast.error('Regjistrimi live dështoi në këtë pajisje.');
    }
  };

  const stopHoldRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
    }
  };

  const handleShutterPointerDown = () => {
    if (isRecording) {
      stopOnReleaseRef.current = true;
      return;
    }
    shutterDownAtRef.current = Date.now();
    handsFreeRecordRef.current = false;
    stopOnReleaseRef.current = false;
    startHoldRecording();
  };

  const handleShutterPointerUp = () => {
    if (!isRecording) return;
    if (stopOnReleaseRef.current) {
      stopHoldRecording();
      return;
    }
    const heldMs = Date.now() - shutterDownAtRef.current;
    if (heldMs < 350) {
      // Quick tap -> continue recording hands-free until second tap or timer limit
      handsFreeRecordRef.current = true;
      return;
    }
    stopHoldRecording();
  };

  const handleShutterPointerLeave = () => {
    if (isRecording && !handsFreeRecordRef.current && Date.now() - shutterDownAtRef.current >= 350) {
      stopHoldRecording();
    }
  };

  useEffect(() => {
    if (!uploadOpen) stopLiveCamera();
  }, [uploadOpen, stopLiveCamera]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shareRefParam = params.get('shareRef');
    if (params.get('create') === '1' && videosEnabled) {
      params.delete('create');
      if (shareRefParam) params.delete('shareRef');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
      if (identity) {
        const shared = consumeSharePayloadRef(shareRefParam);
        if (shared) {
          const credit = shared.authorName ? ` (nga ${shared.authorName})` : '';
          setCaption(`${shared.title}${credit} ${shared.url}`.trim().slice(0, 300));
        }
        setUploadOpen(true);
      } else {
        onRequireAuth();
      }
    }
  }, [identity, videosEnabled, onRequireAuth]);

  useEffect(() => {
    const onOpenEvt = (ev: Event) => {
      const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
      if (kind !== 'reel' || !videosEnabled) return;
      if (identity) setUploadOpen(true);
      else onRequireAuth();
    };
    window.addEventListener('debati:open-composer', onOpenEvt);
    return () => window.removeEventListener('debati:open-composer', onOpenEvt);
  }, [identity, videosEnabled, onRequireAuth]);

  // Report Reel Modal
  const [reportTarget, setReportTarget] = useState<Reel | null>(null);
  const [reportReason, setReportReason] = useState<ReelReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const studioVideoRef = useRef<HTMLVideoElement | null>(null);
  const studioAudioRef = useRef<HTMLAudioElement | null>(null);
  const viewedRef = useRef<Set<string>>(new Set());
  const touchStartYRef = useRef<number | null>(null);
  const wheelLockRef = useRef<number>(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const deepLinkAppliedRef = useRef<boolean>(false);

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

  // Rank/sort Reels according to the active TikTok tab
  const orderedReels = useMemo(() => {
    const list = [...reels];
    if (feedTab === 'trending') {
      list.sort((a, b) => (b.likedBy.length * 3 + b.viewCount) - (a.likedBy.length * 3 + a.viewCount));
    } else if (feedTab === 'for_you') {
      list.sort((a, b) => {
        const affA = computeAffinityBoost(`${a.caption || ''} ${a.authorName || ''} ${a.audioTitle || ''}`);
        const affB = computeAffinityBoost(`${b.caption || ''} ${b.authorName || ''} ${b.audioTitle || ''}`);
        const scoreA = a.likedBy.length * 4 + a.viewCount + affA * 6 + (a.createdAtMs ?? 0) / 1e11;
        const scoreB = b.likedBy.length * 4 + b.viewCount + affB * 6 + (b.createdAtMs ?? 0) / 1e11;
        return scoreB - scoreA;
      });
    }
    return list;
  }, [reels, feedTab]);

  const activeReel = orderedReels[activeIndex] ?? orderedReels[0] ?? null;
  const nextReel = orderedReels[activeIndex + 1] ?? null;

  // Deep-link ?r=<reelId> resolution on initial load
  useEffect(() => {
    if (deepLinkAppliedRef.current || orderedReels.length === 0) return;
    const targetId = new URLSearchParams(window.location.search).get('r');
    if (targetId) {
      const idx = orderedReels.findIndex((r) => r.id === targetId);
      if (idx >= 0) setActiveIndex(idx);
    }
    deepLinkAppliedRef.current = true;
  }, [orderedReels]);

  // Reset per-Reel UI states when switching Reels
  useEffect(() => {
    setCaptionExpanded(false);
    setCurrentTimeSec(0);
    setDurationSecState(activeReel?.durationSec ?? 0);
  }, [activeReel?.id, activeReel?.durationSec]);

  const scrollToReelIndex = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(orderedReels.length - 1, idx));
    const el = slideRefs.current[clamped];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setActiveIndex(clamped);
    setPaused(false);
    setProgressPct(0);
  }, [orderedReels.length]);

  const goNextReel = useCallback(() => {
    if (activeIndex < orderedReels.length - 1) {
      scrollToReelIndex(activeIndex + 1);
    } else if (!done) {
      void loadReels(false);
    }
  }, [activeIndex, orderedReels.length, done, loadReels, scrollToReelIndex]);

  const goPrevReel = useCallback(() => {
    if (activeIndex > 0) {
      scrollToReelIndex(activeIndex - 1);
    }
  }, [activeIndex, scrollToReelIndex]);

  // Deep link support (?r=<reelId>) on initial load
  const deepLinkedRef = useRef(false);
  useEffect(() => {
    if (deepLinkedRef.current || orderedReels.length === 0) return;
    try {
      const targetId = new URLSearchParams(window.location.search).get('r');
      if (!targetId) return;
      const idx = orderedReels.findIndex((r) => r.id === targetId);
      if (idx >= 0) {
        deepLinkedRef.current = true;
        scrollToReelIndex(idx);
      }
    } catch {
      // ignore
    }
  }, [orderedReels, scrollToReelIndex]);

  // 60fps native CSS snap-scroll observer (Instagram / TikTok smooth vertical paging)
  useEffect(() => {
    const root = snapContainerRef.current;
    if (!root || orderedReels.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            const idx = Number((entry.target as HTMLElement).dataset.reelIndex);
            if (Number.isFinite(idx)) {
              setActiveIndex((prev) => {
                if (prev !== idx) {
                  setPaused(false);
                  setProgressPct(0);
                }
                return idx;
              });
              if (idx >= orderedReels.length - 2 && !done) {
                void loadReels(false);
              }
            }
          }
        }
      },
      { root, threshold: 0.65 },
    );
    slideRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [orderedReels.length, done, loadReels]);

  const startHoldFast = useCallback(() => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      suppressClickRef.current = true;
      setHoldingFast(true);
      if (videoRef.current) videoRef.current.playbackRate = 2;
      if (bgAudioRef.current) bgAudioRef.current.playbackRate = 2;
    }, 320);
  }, []);

  const endHoldFast = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdingFast) {
      setHoldingFast(false);
      if (videoRef.current) videoRef.current.playbackRate = playbackRate;
      if (bgAudioRef.current) bgAudioRef.current.playbackRate = playbackRate;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 120);
    }
  }, [holdingFast, playbackRate]);

  // Sync background music track with the active Reel's video playback
  useEffect(() => {
    const audioEl = bgAudioRef.current;
    if (!audioEl) return;
    if (!activeReel?.audioUrl || uploadOpen) {
      audioEl.pause();
      return;
    }
    audioEl.volume = Math.max(0.05, Math.min(1, (activeReel.audioVolume ?? 85) / 100));
    audioEl.muted = muted;
    audioEl.playbackRate = playbackRate;
    if (paused) {
      audioEl.pause();
    } else {
      if (Math.abs(audioEl.currentTime - (activeReel.audioStartSec ?? 0)) > 28) {
        audioEl.currentTime = activeReel.audioStartSec ?? 0;
      }
      void audioEl.play().catch(() => {});
    }
  }, [activeReel, paused, muted, playbackRate, uploadOpen]);

  // Reset music start offset whenever switching to a new Reel
  useEffect(() => {
    const audioEl = bgAudioRef.current;
    if (!audioEl || !activeReel?.audioUrl) return;
    const startSec = activeReel.audioStartSec ?? 0;
    try {
      audioEl.currentTime = startSec;
    } catch {
      // wait for loadedmetadata
    }
    if (!paused && !uploadOpen) {
      void audioEl.play().catch(() => {});
    }
  }, [activeReel?.id, activeReel?.audioUrl, activeReel?.audioStartSec, paused, uploadOpen]);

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

  const togglePlayPause = useCallback(() => {
    if (suppressClickRef.current) return;
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  }, []);

  // Keyboard TikTok shortcuts: ArrowDown / ArrowUp / Space / M
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (uploadOpen || reportTarget || commentsOpen || soundDrawerOpen) return;
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNextReel();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrevReel();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((m) => !m);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [uploadOpen, reportTarget, commentsOpen, soundDrawerOpen, goNextReel, goPrevReel, togglePlayPause]);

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

  const handleFollowAuthor = async (authorId: string, authorName: string) => {
    if (!identity) return onRequireAuth();
    if (authorId === identity.uid) return;
    const currently = Boolean(followedAuthors[authorId]);
    setFollowedAuthors((prev) => ({ ...prev, [authorId]: !currently }));
    try {
      await setFollowUser(authorId, !currently);
      toast.success(!currently ? `Tani po ndiqni ${authorName}.` : `Ndalët ndjekjen e ${authorName}.`);
    } catch {
      setFollowedAuthors((prev) => ({ ...prev, [authorId]: currently }));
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
      let durationSec = await readVideoDuration(videoFile);
      if (!Number.isFinite(durationSec) || durationSec <= 0) {
        durationSec = studioDuration > 0 ? studioDuration : lastRecordedDurationRef.current;
      }
      const finalCover = coverBlob ?? (await extractDefaultVideoCover(videoFile));
      const activeFilterCss = PHOTO_FILTERS.find((f) => f.id === selectedFilterId)?.css || '';
      const mergedCaption =
        caption.trim() || (studioOverlayText.trim() ? studioOverlayText.trim() : '');
      await publishReel({
        file: videoFile,
        caption: mergedCaption,
        durationSec,
        cover: finalCover,
        audioTitle: audioTitle.trim() || `Tingull origjinal — ${identity.name}`,
        audioUrl: selectedMusic?.previewUrl || null,
        audioArtwork: selectedMusic?.artwork || null,
        audioStartSec: selectedMusic?.startSec ?? 0,
        audioVolume: selectedMusic?.volume ?? 85,
        filterCss: activeFilterCss || null,
        author: { id: identity.uid, name: identity.name, avatar: identity.avatar },
        onProgress: (f) => setUploadProgress(Math.round(f * 100)),
      });
      toast.success('Reel-i u publikua me sukses!');
      setUploadOpen(false);
      setVideoFile(null);
      setCoverBlob(null);
      setCaption('');
      setStudioOverlayText('');
      setAudioTitle('');
      setSelectedMusic(null);
      setSelectedFilterId('none');
      setCopyrightConfirmed(true);
      try {
        localStorage.removeItem('debati_reel_draft_v1');
      } catch {
        // ignore
      }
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

  const reuseSoundFromReel = (reel: Reel) => {
    if (!identity) return onRequireAuth();
    const title = reel.audioTitle || `Tingull origjinal — ${reel.authorName}`;
    setAudioTitle(title);
    if (reel.audioUrl) {
      setSelectedMusic({
        id: `reuse_${reel.id}`,
        title,
        artist: reel.authorName,
        artwork: reel.audioArtwork || undefined,
        previewUrl: reel.audioUrl,
        startSec: reel.audioStartSec ?? 0,
        durationSec: 30,
        volume: reel.audioVolume ?? 85,
      });
    } else {
      setSelectedMusic(null);
    }
    setSoundDrawerOpen(false);
    setUploadOpen(true);
    toast.success('Kënga u ngarkua në Reel Studio — zgjidhni videon tuaj!');
  };

  // Automatically advance to Step 2 (Editor) once a video is picked or recorded
  useEffect(() => {
    if (videoFile) {
      setStudioStep((prev) => (prev === 'capture' ? 'edit' : prev));
    } else {
      setStudioStep('capture');
      setEditTool('none');
      setShowCoverEditor(false);
    }
  }, [videoFile]);

  const studioFilterCss = PHOTO_FILTERS.find((f) => f.id === selectedFilterId)?.css || '';

  return (
    <div className="space-y-4">
      {/* Hidden synced music player for the active TikTok Reel */}
      {activeReel?.audioUrl && (
        <audio
          key={`audio_${activeReel.id}`}
          ref={bgAudioRef}
          src={activeReel.audioUrl}
          loop
          muted={muted}
          onLoadedMetadata={(e) => {
            if (activeReel.audioStartSec) e.currentTarget.currentTime = activeReel.audioStartSec;
            if (!paused && !uploadOpen) void e.currentTarget.play().catch(() => {});
          }}
        />
      )}

      {/* Full-Bleed Instagram-Style Vertical Reels Cinema Stage (No Clunky White Header Box) */}
      {loading && reels.length === 0 ? (
        <div className="mx-auto h-[calc(100dvh-132px)] min-h-[560px] max-h-[780px] w-full max-w-[410px] animate-pulse rounded-[28px] bg-slate-900" />
      ) : !activeReel ? (
        <div className="mx-auto flex h-[calc(100dvh-132px)] min-h-[540px] max-h-[760px] w-full max-w-[410px] flex-col items-center justify-center rounded-[28px] border border-slate-800 bg-gradient-to-b from-slate-950 via-[#081529] to-black p-8 text-center text-white shadow-2xl">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400 ring-1 ring-blue-500/30">
            <Clapperboard className="h-8 w-8" />
          </div>
          <h3 className="mt-5 text-lg font-black tracking-tight">Reels · Debati Qytetar</h3>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-300">
            Publiko videon e parë vertikale 9:16, zgjidh muzikën direkt me emër kënge, vendos filtër dhe ndaje me të gjithë Kosovën.
          </p>
          {videosEnabled && (
            <button
              type="button"
              onClick={() => {
                if (!identity) return onRequireAuth();
                setUploadOpen(true);
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-3 text-xs font-bold text-white shadow-lg shadow-blue-600/30 transition hover:bg-blue-500"
            >
              <Upload className="h-4 w-4" /> Krijo Reel-in e Parë
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-4 lg:flex-row lg:items-stretch">
          {/* 9:16 Full-Bleed Instagram/TikTok Smooth Snap-Scroll Cinema Frame */}
          <div className="relative flex items-center gap-3">
            <div
              onDoubleClick={handleDoubleTap}
              className="relative h-[calc(100dvh-136px)] min-h-[540px] max-h-[780px] w-[390px] max-w-[95vw] overflow-hidden rounded-[30px] border border-slate-800 bg-black shadow-2xl select-none sm:h-[690px]"
            >
              {/* 60fps Vertical CSS Snap-Scroll Track */}
              <div
                ref={snapContainerRef}
                className="h-full w-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {orderedReels.map((reel, idx) => {
                  const isCurrent = idx === activeIndex;
                  const isNear = Math.abs(idx - activeIndex) <= 2;
                  return (
                    <div
                      key={reel.id}
                      data-reel-index={idx}
                      ref={(el) => {
                        slideRefs.current[idx] = el;
                      }}
                      className="relative h-full w-full shrink-0 snap-start snap-always bg-black"
                    >
                      {isNear ? (
                        <video
                          ref={isCurrent ? videoRef : undefined}
                          src={reel.mediaUrl}
                          poster={reel.coverUrl || undefined}
                          autoPlay={isCurrent && !paused}
                          preload={isCurrent || idx === activeIndex + 1 ? 'auto' : 'metadata'}
                          playsInline
                          loop
                          muted={!isCurrent || muted || Boolean(reel.audioUrl)}
                          onClick={isCurrent ? togglePlayPause : undefined}
                          onPointerDown={isCurrent ? startHoldFast : undefined}
                          onPointerUp={isCurrent ? endHoldFast : undefined}
                          onPointerCancel={isCurrent ? endHoldFast : undefined}
                          onPointerLeave={isCurrent ? endHoldFast : undefined}
                          onLoadedMetadata={(e) => {
                            if (isCurrent && Number.isFinite(e.currentTarget.duration)) {
                              setDurationSecState(e.currentTarget.duration);
                            }
                          }}
                          onTimeUpdate={(e) => {
                            if (!isCurrent) return;
                            const v = e.currentTarget;
                            setCurrentTimeSec(v.currentTime);
                            if (v.duration > 0) setProgressPct((v.currentTime / v.duration) * 100);
                          }}
                          className={`h-full w-full cursor-pointer object-cover ${reel.filterCss || ''}`}
                        />
                      ) : (
                        <div className="h-full w-full bg-slate-950" />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* TikTok Hold-to-2x Speed Floating Indicator */}
              {holdingFast && (
                <div className="pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-[11px] font-black tracking-wide text-white backdrop-blur-md">
                  2x Shpejtësi &raquo;
                </div>
              )}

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

              {/* Double-Tap Heart Animation */}
              {doubleTapHeart && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <Heart className="h-24 w-24 animate-ping fill-rose-500 text-rose-500" />
                </div>
              )}

              {/* Top TikTok Feed Tabs + Controls */}
              <div className="absolute inset-x-0 top-0 flex flex-col gap-2 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-4 pb-6 pt-3.5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-full bg-black/40 p-1 backdrop-blur-md">
                    {([
                      ['for_you', 'Për Ty'],
                      ['latest', 'Të Rejat'],
                      ['trending', 'Popullore'],
                    ] as const).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setFeedTab(id);
                          setActiveIndex(0);
                          setPaused(false);
                        }}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                          feedTab === id ? 'bg-white text-slate-950' : 'text-white/80 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {videosEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!identity) return onRequireAuth();
                          setUploadOpen(true);
                        }}
                        aria-label="Krijo Reel"
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-blue-600/90 px-2.5 text-[11px] font-extrabold text-white backdrop-blur-xs hover:bg-blue-500"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Krijo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={cyclePlaybackRate}
                      title="Shpejtësia e luajtjes"
                      className="rounded-full bg-black/45 px-2 py-1 text-[10.5px] font-bold text-white backdrop-blur-xs hover:bg-black/70"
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
                <div className="flex items-center justify-between text-[10.5px] font-semibold text-white/75">
                  <span>Reel {activeIndex + 1} / {orderedReels.length}</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3 w-3" /> {activeReel.viewCount} shikime
                  </span>
                </div>
              </div>

              {/* Floating Right-Side TikTok Action Rail */}
              <div className="absolute bottom-16 right-3 flex flex-col items-center gap-4 text-white">
                {/* Author Avatar + Quick Follow (+) */}
                <div className="relative mb-1">
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(activeReel.authorId)}
                    aria-label={`Shiko profilin e ${activeReel.authorName}`}
                    className="rounded-full transition hover:scale-105"
                  >
                    <DebatiAvatar name={activeReel.authorName} src={activeReel.authorAvatar} size="md" />
                  </button>
                  {identity?.uid !== activeReel.authorId && (
                    <button
                      type="button"
                      onClick={() => void handleFollowAuthor(activeReel.authorId, activeReel.authorName)}
                      title={followedAuthors[activeReel.authorId] ? 'Po ndiqni' : 'Ndiq krijuesin'}
                      className={`absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full text-white shadow-md transition ${
                        followedAuthors[activeReel.authorId] ? 'bg-emerald-500' : 'bg-rose-500 hover:bg-rose-600'
                      }`}
                    >
                      {followedAuthors[activeReel.authorId] ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    </button>
                  )}
                </div>

                {/* Like */}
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

                {/* Comments */}
                <button
                  type="button"
                  onClick={() => {
                    setSoundDrawerOpen(false);
                    setCommentsOpen((v) => !v);
                  }}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/65">
                    <MessageCircle className="h-5 w-5" />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">
                    {commentsOpen ? comments.length : 'Komente'}
                  </span>
                </button>

                {/* Bookmark */}
                <button
                  type="button"
                  onClick={() => toggleSaveReel(activeReel.id)}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md transition ${
                      savedReelIds.includes(activeReel.id)
                        ? 'bg-amber-500 text-white'
                        : 'bg-black/45 text-white hover:bg-black/65'
                    }`}
                  >
                    <Bookmark className={`h-5 w-5 ${savedReelIds.includes(activeReel.id) ? 'fill-current' : ''}`} />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">
                    {savedReelIds.includes(activeReel.id) ? 'Ruajtur' : 'Ruaj'}
                  </span>
                </button>

                {/* Share -> Universal Share Sheet */}
                <button
                  type="button"
                  onClick={() =>
                    setSharePayload({
                      title: activeReel.caption || `Reel nga ${activeReel.authorName}`,
                      text: activeReel.caption || undefined,
                      url: `${window.location.origin}/debati/reels?r=${activeReel.id}`,
                    })
                  }
                  className="flex flex-col items-center gap-1"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/65">
                    <Share2 className="h-5 w-5" />
                  </span>
                  <span className="text-[11px] font-bold drop-shadow-xs">Ndaj</span>
                </button>

                {/* Delete or Report */}
                {identity?.uid === activeReel.authorId ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteReel(activeReel.id)}
                    title="Fshi Reel-in"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-rose-300 backdrop-blur-md hover:bg-rose-600 hover:text-white"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReportTarget(activeReel)}
                    title="Raporto ose shkelje Copyright"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-rose-600"
                  >
                    <Flag className="h-4 w-4" />
                  </button>
                )}

                {/* Spinning Vinyl Music Disc ("Përdor tingullin") */}
                <button
                  type="button"
                  onClick={() => {
                    setCommentsOpen(false);
                    setSoundDrawerOpen((v) => !v);
                  }}
                  title="Përdor këtë tingull për Reel-in tënd"
                  className="group relative mt-1 flex flex-col items-center gap-1"
                >
                  <span className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-[5px] border-zinc-900 bg-gradient-to-tr from-zinc-950 via-blue-700 to-cyan-400 shadow-[0_0_20px_rgba(37,99,235,0.45)] ring-2 ring-white/25 transition-transform group-hover:scale-105">
                    {activeReel.audioArtwork || activeReel.authorAvatar ? (
                      <img
                        src={activeReel.audioArtwork || activeReel.authorAvatar}
                        alt=""
                        className={`h-full w-full object-cover ${paused ? '' : 'animate-spin'}`}
                        style={{ animationDuration: '4.5s' }}
                      />
                    ) : (
                      <Disc3 className={`h-6 w-6 text-white ${paused ? '' : 'animate-spin'}`} style={{ animationDuration: '4.5s' }} />
                    )}
                    <span className="pointer-events-none absolute h-3 w-3 rounded-full border border-white/60 bg-zinc-950" />
                  </span>
                  {!paused && (
                    <span className="pointer-events-none absolute -left-2 -top-2 animate-bounce text-xs font-black text-sky-300 drop-shadow" aria-hidden="true">
                      ♪
                    </span>
                  )}
                  <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-black text-sky-300 backdrop-blur">
                    Tingulli
                  </span>
                </button>
              </div>

              {/* Bottom Overlay: Author, Expandable Caption with #Hashtags & TikTok Equalizer Music Pill */}
              <div className="absolute inset-x-0 bottom-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4 pr-16 text-white">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProfile?.(activeReel.authorId)}
                    className="text-[13px] font-black tracking-tight hover:underline"
                  >
                    @{activeReel.authorName.toLowerCase().replace(/\s+/g, '')}
                  </button>
                  <span className="text-[10.5px] text-white/65">· {formatRelativeSq(activeReel.createdAtMs ?? undefined)}</span>
                  {identity?.uid !== activeReel.authorId && (
                    <button
                      type="button"
                      onClick={() => void handleFollowAuthor(activeReel.authorId, activeReel.authorName)}
                      className={`ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                        followedAuthors[activeReel.authorId]
                          ? 'bg-white/20 text-white'
                          : 'border border-white/60 text-white hover:bg-white hover:text-slate-950'
                      }`}
                    >
                      {followedAuthors[activeReel.authorId] ? 'Po ndiqni' : <><UserPlus className="h-2.5 w-2.5" /> Ndiq</>}
                    </button>
                  )}
                </div>
                {activeReel.caption && (
                  <button
                    type="button"
                    onClick={() => setCaptionExpanded((v) => !v)}
                    className="mt-1.5 block w-full text-left text-xs leading-relaxed text-white/95"
                  >
                    <span className={captionExpanded ? '' : 'line-clamp-2'}>
                      {activeReel.caption.split(/(#[\p{L}\p{N}_]+)/gu).map((part, idx) =>
                        part.startsWith('#') ? (
                          <span key={idx} className="font-bold text-sky-300">{part}</span>
                        ) : (
                          <React.Fragment key={idx}>{part}</React.Fragment>
                        ),
                      )}
                    </span>
                    {activeReel.caption.length > 85 && (
                      <span className="ml-1 text-[10.5px] font-bold text-white/70">
                        {captionExpanded ? 'më pak' : 'më shumë'}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCommentsOpen(false);
                    setSoundDrawerOpen(true);
                  }}
                  title="Shiko këngën ose përdore në Reel-in tënd"
                  className="mt-2.5 inline-flex max-w-full items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs transition hover:bg-white/25"
                >
                  {/* Animated 3-bar TikTok audio equalizer */}
                  <span className="flex h-3 items-end gap-[2px] shrink-0" aria-hidden="true">
                    <span className={`w-[2.5px] rounded-full bg-sky-300 ${paused ? 'h-1' : 'h-2.5 animate-pulse'}`} />
                    <span className={`w-[2.5px] rounded-full bg-white ${paused ? 'h-1.5' : 'h-3 animate-bounce'}`} style={{ animationDuration: '0.7s' }} />
                    <span className={`w-[2.5px] rounded-full bg-sky-300 ${paused ? 'h-1' : 'h-2 animate-pulse'}`} style={{ animationDelay: '0.2s' }} />
                  </span>
                  <span className="truncate">{activeReel.audioTitle || `Tingull origjinal — ${activeReel.authorName}`}</span>
                  <span className="shrink-0 rounded-full bg-blue-600/95 px-1.5 py-0.5 text-[9px] font-black">Përdor</span>
                </button>
              </div>

              {/* TikTok Bottom Thin Interactive Progress Scrubber + Live Time */}
              <div
                onClick={(e) => {
                  const v = videoRef.current;
                  if (!v || !v.duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  v.currentTime = ratio * v.duration;
                  setCurrentTimeSec(v.currentTime);
                  setProgressPct(ratio * 100);
                }}
                className="group absolute inset-x-0 bottom-0 flex h-4 cursor-pointer items-end"
              >
                <span className="pointer-events-none absolute bottom-3.5 right-3 rounded bg-black/55 px-1.5 py-0.5 text-[9.5px] font-bold text-white/85 opacity-0 transition-opacity group-hover:opacity-100">
                  {formatMediaTime(currentTimeSec)} / {formatMediaTime(durationSecState)}
                </span>
                <div className="h-1 w-full bg-white/25 transition-all group-hover:h-2">
                  <div
                    className="relative h-full bg-white transition-[width] duration-100"
                    style={{ width: `${progressPct}%` }}
                  >
                    <span className="absolute -right-1.5 -top-1 h-3 w-3 rounded-full bg-white opacity-0 shadow-md transition-opacity group-hover:opacity-100" />
                  </div>
                </div>
              </div>
            </div>

            {/* Vertical Prev / Next Desktop Stepper */}
            <div className="hidden flex-col gap-2 sm:flex">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={goPrevReel}
                aria-label="Reel i mëparshëm"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ChevronUp className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={goNextReel}
                disabled={activeIndex >= orderedReels.length - 1 && done}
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
              {identity && activeReel.authorId === identity.uid && (
                <button
                  type="button"
                  onClick={() => {
                    setReplaceCoverReel(activeReel);
                    setReplaceCoverFile(null);
                    setReplaceCoverZoom(1);
                    setReplaceCoverOffsetY(0);
                  }}
                  title="Zëvendëso kopertinën e Reel-it"
                  aria-label="Zëvendëso kopertinën e Reel-it"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-blue-700 shadow-2xs hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Slide-Side (Desktop) / Frosted Bottom-Sheet (Mobile) Real-Time Comments Panel */}
          {commentsOpen && (
            <div className="fixed inset-x-0 bottom-0 z-40 flex h-[74dvh] w-full flex-col rounded-t-[28px] border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-xl lg:static lg:z-auto lg:h-[680px] lg:max-w-[360px] lg:rounded-[30px] lg:bg-white dark:border-slate-800 dark:bg-slate-900/95 lg:dark:bg-slate-900">
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300 lg:hidden dark:bg-slate-700" />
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
              <div className="border-t border-slate-100 px-3 pt-2 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between gap-1">
                  {QUICK_COMMENT_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setCommentText((prev) => `${prev}${prev ? ' ' : ''}${em}`.slice(0, 300))}
                      className="flex-1 rounded-lg py-1 text-base transition hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <form onSubmit={handleAddReelComment} className="flex gap-2 pb-3">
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
            </div>
          )}

          {/* Slide-Side (Desktop) / Frosted Bottom-Sheet (Mobile) TikTok Sound Drawer */}
          {soundDrawerOpen && (
            <div className="fixed inset-x-0 bottom-0 z-40 flex h-[74dvh] w-full flex-col rounded-t-[28px] border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-xl lg:static lg:z-auto lg:h-[680px] lg:max-w-[360px] lg:rounded-[30px] lg:bg-white dark:border-slate-800 dark:bg-slate-900/95 lg:dark:bg-slate-900">
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300 lg:hidden dark:bg-slate-700" />
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Music2 className="h-4 w-4 text-blue-600" /> Tingulli i Reel-it
                </h3>
                <button type="button" onClick={() => setSoundDrawerOpen(false)}>
                  <X className="h-4 w-4 text-slate-400" />
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
                <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-950/70">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 text-white">
                    {activeReel.audioArtwork ? (
                      <img src={activeReel.audioArtwork} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Disc3 className="h-7 w-7" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-slate-900 dark:text-white">
                      {activeReel.audioTitle || `Tingull origjinal — ${activeReel.authorName}`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Përdorur nga {activeReel.authorName} · {activeReel.audioUrl ? 'Muzikë me parapamje live' : 'Tingull origjinal'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => reuseSoundFromReel(activeReel)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" /> Përdor këtë tingull në Reel-in tënd
                </button>

                <div>
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Reels të tjera në komunitet
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {orderedReels.slice(0, 6).map((r, idx) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setActiveIndex(idx);
                          setSoundDrawerOpen(false);
                          setPaused(false);
                        }}
                        className="group relative aspect-[9/14] overflow-hidden rounded-xl bg-slate-900 text-left"
                      >
                        {r.coverUrl ? (
                          <img src={r.coverUrl} alt="" className="h-full w-full object-cover transition group-hover:scale-105" />
                        ) : (
                          <video src={r.mediaUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 text-[10px] font-bold text-white">
                          <div className="truncate">{r.authorName}</div>
                          <div className="text-[9px] text-white/75">{r.likedBy.length} pëlqime</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Reel Studio Upload Modal — Full TikTok 9:16 Creator Studio (Search Music by Name, Live Sync, Filters) */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          {selectedMusic?.previewUrl && (
            <audio
              ref={studioAudioRef}
              src={selectedMusic.previewUrl}
              loop
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = selectedMusic.startSec || 0;
                e.currentTarget.volume = Math.max(0.05, Math.min(1, selectedMusic.volume / 100));
              }}
            />
          )}
          <form
            onSubmit={handlePublishReel}
            className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-black text-white shadow-2xl sm:h-[min(92dvh,760px)] sm:w-[420px] sm:rounded-[32px] sm:border sm:border-white/15"
          >
            {/* STEP 1 — CAPTURE / PICK VIDEO (Full-Screen 9:16 Dark Studio, Zero Form Clutter) */}
            {studioStep === 'capture' && (
              <div className="relative flex h-full w-full flex-col bg-black">
                {cameraActive ? (
                  <>
                    <video
                      ref={cameraVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`absolute inset-0 h-full w-full object-cover ${studioFilterCss} ${touchUpActive ? 'brightness-105 contrast-95 saturate-110' : ''}`}
                    />
                    <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent px-4 py-4">
                      <button
                        type="button"
                        onClick={() => {
                          stopLiveCamera();
                          setUploadOpen(false);
                        }}
                        aria-label="Mbyll"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 backdrop-blur hover:bg-black/75"
                      >
                        <X className="h-5 w-5" />
                      </button>
                      <span className="rounded-full bg-black/60 px-3 py-1 font-mono text-xs font-black backdrop-blur">
                        {isRecording ? `● ${formatMediaTime(recordSeconds)} / ${formatMediaTime(maxRecordLen)}` : `Reel · ${maxRecordLen}s`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = cameraFacing === 'user' ? 'environment' : 'user';
                          setCameraFacing(next);
                          void startLiveCamera(next);
                        }}
                        aria-label="Kthe kamerën"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 backdrop-blur hover:bg-black/75"
                      >
                        <RefreshCw className="h-5 w-5" />
                      </button>
                    </div>

                    {/* Right Camera Tool Rail */}
                    <div className="absolute right-3 top-20 z-20 flex flex-col items-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => setMaxRecordLen((prev) => (prev === 15 ? 30 : prev === 30 ? 60 : 15))}
                        className="flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-black backdrop-blur"
                      >
                        <span>Kohëzgjatja</span>
                        <span className="flex h-5 w-5 items-center justify-center rounded-full border border-white/80 text-[10px]">{maxRecordLen}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeleprompterOpen((v) => !v)}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-black backdrop-blur ${teleprompterOpen ? 'bg-blue-600' : 'bg-black/55'}`}
                      >
                        Teleprompter
                      </button>
                      <button
                        type="button"
                        onClick={() => setTouchUpActive((v) => !v)}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-black backdrop-blur ${touchUpActive ? 'bg-fuchsia-600' : 'bg-black/55'}`}
                      >
                        Touch Up
                      </button>
                    </div>

                    {teleprompterOpen && (
                      <div className="absolute inset-x-4 top-36 z-20 rounded-2xl bg-black/65 p-3 backdrop-blur">
                        <textarea
                          value={teleprompterText}
                          onChange={(e) => setTeleprompterText(e.target.value)}
                          rows={3}
                          placeholder="Shkruani tekstin për lexim gjatë regjistrimit..."
                          className="w-full resize-none bg-transparent text-center text-xs font-bold text-white placeholder:text-white/50 outline-none"
                        />
                      </div>
                    )}

                    {/* Bottom Camera Shutter + Gallery Picker */}
                    <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/40 to-transparent px-6 pb-7 pt-10">
                      <label className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-2xl border border-white/30 bg-white/15 backdrop-blur hover:bg-white/25">
                        <Upload className="h-5 w-5" />
                        <input
                          type="file"
                          accept="video/mp4,video/webm"
                          className="hidden"
                          onChange={(e) => {
                            stopLiveCamera();
                            pickReelVideoFile(e.target.files?.[0] ?? null);
                          }}
                        />
                      </label>

                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          onPointerDown={handleShutterPointerDown}
                          onPointerUp={handleShutterPointerUp}
                          onPointerLeave={handleShutterPointerLeave}
                          aria-label="Kliko ose mbaje shtypur për të regjistruar Reel"
                          className={`flex h-20 w-20 items-center justify-center rounded-full border-4 transition ${
                            isRecording
                              ? 'scale-110 border-rose-500 bg-rose-600/90 shadow-lg shadow-rose-500/50'
                              : 'border-white bg-white/90 hover:scale-105'
                          }`}
                        >
                          <span className={isRecording ? 'h-6 w-6 rounded-md bg-white' : 'h-14 w-14 rounded-full bg-rose-500'} />
                        </button>
                        <span className="text-[10.5px] font-bold text-white/85">
                          {isRecording ? 'Kliko ose lësho për të ndalur' : 'Kliko ose mbaje shtypur'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={stopLiveCamera}
                        className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-black/50 text-[11px] font-bold text-white/80 backdrop-blur"
                      >
                        Mbyll
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col justify-between p-5">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          studioAudioRef.current?.pause();
                          setUploadOpen(false);
                        }}
                        aria-label="Mbyll"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
                      >
                        <X className="h-5 w-5" />
                      </button>
                      <span className="text-sm font-black tracking-tight">Krijo Reel 9:16</span>
                      <span className="w-10" />
                    </div>

                    <div className="flex flex-col items-center justify-center gap-5 px-4 text-center">
                      <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-tr from-blue-600 to-indigo-500 shadow-xl shadow-blue-600/30">
                        <Clapperboard className="h-10 w-10 text-white" />
                      </div>
                      <div>
                        <h3 className="text-xl font-black tracking-tight">Zgjidh ose Regjistro Video</h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-white/65">
                          Hap kamerën live me Teleprompter &amp; filtra, ose ngarko video nga galeria e pajisjes për ta edituar me muzikë, tekst dhe kopertinë.
                        </p>
                      </div>

                      <div className="flex w-full flex-col gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => void startLiveCamera()}
                          className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-600 py-3.5 text-sm font-black text-white shadow-lg shadow-blue-600/30 transition hover:bg-blue-500"
                        >
                          <Camera className="h-5 w-5" />
                          <span>Regjistro me Kamerë Live</span>
                        </button>
                        <label className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-white/20 bg-white/10 py-3.5 text-sm font-black text-white transition hover:bg-white/20">
                          <Upload className="h-5 w-5 text-sky-400" />
                          <span>Zgjidh nga Galeria / Skedarët</span>
                          <input
                            type="file"
                            accept="video/mp4,video/webm"
                            className="hidden"
                            onChange={(e) => pickReelVideoFile(e.target.files?.[0] ?? null)}
                          />
                        </label>
                      </div>
                    </div>

                    <p className="text-center text-[11px] text-white/55">
                      Hapi 1/3 · MP4 ose WebM · Deri 30 MB · Maks. 90 sekonda
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2 — FULL-SCREEN 9:16 INSTAGRAM / TIKTOK EDITOR */}
            {studioStep === 'edit' && previewUrl && (
              <div className="relative flex h-full w-full flex-col bg-black">
                <video
                  ref={studioVideoRef}
                  src={previewUrl}
                  autoPlay
                  playsInline
                  loop
                  muted={Boolean(selectedMusic?.previewUrl) && !keepOriginalAudio}
                  onLoadedMetadata={(e) => {
                    const dur = Number.isFinite(e.currentTarget.duration) ? Math.floor(e.currentTarget.duration) : 0;
                    setStudioDuration(dur);
                    setTrimStartSec(0);
                    setTrimEndSec(dur);
                  }}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    if (trimEndSec > trimStartSec && v.currentTime >= trimEndSec) {
                      v.currentTime = trimStartSec;
                    }
                  }}
                  onPlay={(e) => {
                    e.currentTarget.playbackRate = studioSpeed;
                    if (e.currentTarget.currentTime < trimStartSec) {
                      e.currentTarget.currentTime = trimStartSec;
                    }
                    const a = studioAudioRef.current;
                    if (a && selectedMusic?.previewUrl) {
                      a.currentTime = selectedMusic.startSec || 0;
                      a.volume = Math.max(0.05, Math.min(1, selectedMusic.volume / 100));
                      void a.play().catch(() => {});
                    }
                  }}
                  onPause={() => studioAudioRef.current?.pause()}
                  className={`absolute inset-0 h-full w-full object-cover ${studioFilterCss}`}
                />

                {studioOverlayText.trim() && (
                  <div
                    className={`pointer-events-none absolute inset-x-6 z-10 text-center ${
                      studioOverlayPos === 'top'
                        ? 'top-20'
                        : studioOverlayPos === 'bottom'
                          ? 'bottom-32'
                          : 'top-1/2 -translate-y-1/2'
                    }`}
                  >
                    <span
                      className="inline-block rounded-2xl bg-black/50 px-3.5 py-2 text-base font-black tracking-tight shadow-lg backdrop-blur-xs"
                      style={{ color: studioOverlayColor }}
                    >
                      {studioOverlayText}
                    </span>
                  </div>
                )}

                {/* Top Floating Editor Bar: Back | Audio Pill | Next */}
                <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 to-transparent px-3.5 py-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      studioAudioRef.current?.pause();
                      setVideoFile(null);
                      setStudioStep('capture');
                    }}
                    aria-label="Ndrysho videon"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/50 backdrop-blur hover:bg-black/75"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditTool((t) => (t === 'music' ? 'none' : 'music'))}
                    className="flex min-w-0 max-w-[54%] items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-bold backdrop-blur hover:bg-black/80"
                  >
                    <Music2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <span className="truncate">{audioTitle || 'Shto muzikë'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditTool('none');
                      setStudioStep('publish');
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-600 px-4 py-2 text-xs font-black text-white shadow-lg shadow-blue-600/30 hover:bg-blue-500"
                  >
                    <span>Vazhdo</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Right Floating Vertical Instagram/TikTok Editor Rail */}
                <div className="absolute right-3 top-20 z-20 flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEditTool((t) => (t === 'text' ? 'none' : 'text'))}
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur ${editTool === 'text' ? 'bg-white text-black' : 'bg-black/55 text-white'}`}>
                      <Type className="h-5 w-5" />
                    </span>
                    <span className="text-[10px] font-bold drop-shadow">Tekst</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditTool((t) => (t === 'music' ? 'none' : 'music'))}
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur ${editTool === 'music' ? 'bg-white text-black' : 'bg-black/55 text-white'}`}>
                      <Music2 className="h-5 w-5" />
                    </span>
                    <span className="text-[10px] font-bold drop-shadow">Muzikë</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditTool((t) => (t === 'filters' ? 'none' : 'filters'))}
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur ${editTool === 'filters' ? 'bg-white text-black' : 'bg-black/55 text-white'}`}>
                      <Sparkles className="h-5 w-5" />
                    </span>
                    <span className="text-[10px] font-bold drop-shadow">Filtra</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditTool((t) => (t === 'trim' ? 'none' : 'trim'))}
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur ${editTool === 'trim' ? 'bg-white text-black' : 'bg-black/55 text-white'}`}>
                      <Scissors className="h-5 w-5" />
                    </span>
                    <span className="text-[10px] font-bold drop-shadow">Prit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = studioSpeed === 1 ? 1.5 : studioSpeed === 1.5 ? 2 : studioSpeed === 2 ? 0.5 : 1;
                      setStudioSpeed(next);
                      if (studioVideoRef.current) studioVideoRef.current.playbackRate = next;
                    }}
                    className="flex flex-col items-center gap-0.5"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-xs font-black backdrop-blur">
                      {studioSpeed}x
                    </span>
                    <span className="text-[10px] font-bold drop-shadow">Shpejtësi</span>
                  </button>

                  {selectedMusic?.previewUrl && (
                    <button
                      type="button"
                      onClick={() => setKeepOriginalAudio((v) => !v)}
                      className="flex flex-col items-center gap-0.5"
                    >
                      <span className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur ${keepOriginalAudio ? 'bg-emerald-600' : 'bg-black/55'}`}>
                        {keepOriginalAudio ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
                      </span>
                      <span className="text-[10px] font-bold drop-shadow">Origjinal</span>
                    </button>
                  )}
                </div>

                {/* Collapsible Bottom Tool Sheet (Only Shown When Tool Selected) */}
                {editTool !== 'none' && (
                  <div className="absolute inset-x-0 bottom-0 z-30 max-h-[55%] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-zinc-950/95 p-4 text-xs backdrop-blur-xl">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-white/90">
                        {editTool === 'music' ? 'Muzika & Tingujt' : editTool === 'filters' ? 'Filtrat e Videos' : editTool === 'text' ? 'Teksti mbi Video' : 'Prit Videon (Timeline)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditTool('none')}
                        className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-black text-white"
                      >
                        Gati
                      </button>
                    </div>

                    {editTool === 'filters' && (
                      <div className="flex flex-wrap gap-1.5">
                        {PHOTO_FILTERS.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setSelectedFilterId(f.id)}
                            className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                              selectedFilterId === f.id ? 'bg-blue-600 text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {editTool === 'text' && (
                      <div className="space-y-3">
                        <input
                          type="text"
                          value={studioOverlayText}
                          onChange={(e) => setStudioOverlayText(e.target.value.slice(0, 70))}
                          placeholder="Shkruaj tekstin mbi video..."
                          className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-sm font-bold text-white placeholder:text-white/45 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {['#ffffff', '#fbbf24', '#38bdf8', '#fb7185', '#34d399'].map((clr) => (
                              <button
                                key={clr}
                                type="button"
                                aria-label={`Ngjyra ${clr}`}
                                onClick={() => setStudioOverlayColor(clr)}
                                className={`h-6 w-6 rounded-full border-2 ${studioOverlayColor === clr ? 'scale-115 border-white' : 'border-white/30'}`}
                                style={{ backgroundColor: clr }}
                              />
                            ))}
                          </div>
                          <div className="flex gap-1">
                            {([['top', 'Lart'], ['center', 'Qendër'], ['bottom', 'Poshtë']] as const).map(([pos, lbl]) => (
                              <button
                                key={pos}
                                type="button"
                                onClick={() => setStudioOverlayPos(pos)}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${studioOverlayPos === pos ? 'bg-blue-600 text-white' : 'bg-white/10 text-white/80'}`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {editTool === 'trim' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>Kufijtë e videos</span>
                          <span className="font-mono text-sky-400">
                            {formatMediaTime(trimStartSec)} – {formatMediaTime(trimEndSec || studioDuration)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="text-[11px] text-white/70">
                            Fillimi ({trimStartSec}s)
                            <input
                              type="range"
                              min={0}
                              max={Math.max(0, (trimEndSec || studioDuration) - 1)}
                              value={trimStartSec}
                              onChange={(e) => {
                                const next = Number(e.target.value);
                                setTrimStartSec(next);
                                if (studioVideoRef.current) studioVideoRef.current.currentTime = next;
                              }}
                              className="mt-1 w-full accent-blue-500"
                            />
                          </label>
                          <label className="text-[11px] text-white/70">
                            Fundi ({trimEndSec || studioDuration}s)
                            <input
                              type="range"
                              min={Math.min(studioDuration, trimStartSec + 1)}
                              max={Math.max(1, studioDuration)}
                              value={trimEndSec || studioDuration}
                              onChange={(e) => setTrimEndSec(Number(e.target.value))}
                              className="mt-1 w-full accent-blue-500"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {editTool === 'music' && (
                      <div className="rounded-2xl bg-white p-2 text-slate-900 dark:bg-slate-900 dark:text-white">
                        <AudioAndMusicPicker
                          audioCredit={audioTitle}
                          onAudioCreditChange={setAudioTitle}
                          onMusicTrackSelected={(track) => {
                            setSelectedMusic(track);
                            if (studioAudioRef.current && track?.previewUrl) {
                              studioAudioRef.current.currentTime = track.startSec || 0;
                              studioAudioRef.current.volume = Math.max(0.05, Math.min(1, track.volume / 100));
                            }
                          }}
                          showYoutubeTab={false}
                          communitySounds={reels.slice(0, 6).map((r) => ({
                            id: `reel_${r.id}`,
                            title: r.audioTitle || `Tingull origjinal — ${r.authorName}`,
                            artist: `@${r.authorName.toLowerCase().replace(/\s+/g, '')}`,
                            previewUrl: r.audioUrl || undefined,
                          }))}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 3 — CLEAN INSTAGRAM "REEL I RI" PUBLISH SHEET */}
            {studioStep === 'publish' && (
              <div className="flex h-full flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-white">
                <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setStudioStep('edit')}
                    aria-label="Kthehu te editori"
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <span className="text-sm font-black">Reel i ri</span>
                  <button
                    type="button"
                    onClick={() => {
                      studioAudioRef.current?.pause();
                      stopLiveCamera();
                      setUploadOpen(false);
                    }}
                    aria-label="Mbyll"
                    className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-5 w-5 text-slate-500" />
                  </button>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
                  {/* Centered 9:16 Cover Thumbnail with "Ndrysho kopertinën" */}
                  <div className="flex flex-col items-center">
                    <div className="relative aspect-[9/14] w-32 overflow-hidden rounded-2xl border border-slate-200 bg-black shadow-md dark:border-slate-800">
                      {coverPreviewUrl ? (
                        <img src={coverPreviewUrl} alt="Kopertina e zgjedhur" className="h-full w-full object-cover" />
                      ) : previewUrl ? (
                        <video src={previewUrl} muted playsInline className={`h-full w-full object-cover ${studioFilterCss}`} />
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setShowCoverEditor((v) => !v)}
                        className="absolute inset-x-2 bottom-2 rounded-lg bg-black/75 py-1.5 text-center text-[10.5px] font-black text-white backdrop-blur hover:bg-black"
                      >
                        Ndrysho kopertinën
                      </button>
                    </div>
                  </div>

                  {showCoverEditor && (
                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/70">
                      <VideoCoverScrubber
                        videoFile={videoFile}
                        onCoverChange={(blob) => {
                          setCoverBlob(blob);
                          setCustomCoverFile(null);
                          if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
                          setCoverPreviewUrl(blob ? URL.createObjectURL(blob) : null);
                        }}
                      />
                      <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-600 dark:bg-white dark:text-slate-950">
                          <ImageIcon className="h-3.5 w-3.5" />
                          Ngarko Kopertinë nga Galeria
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              setCustomCoverFile(f);
                              setCoverZoom(1);
                              setCoverOffsetY(0);
                              void renderCoverImageBlob(f, { zoom: 1, offsetY: 0 }).then((b) => {
                                setCoverBlob(b);
                                if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
                                setCoverPreviewUrl(URL.createObjectURL(b));
                              });
                            }}
                          />
                        </label>
                        {customCoverFile && (
                          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              Zmadhimi ({coverZoom.toFixed(1)}x)
                              <input
                                type="range"
                                min={1}
                                max={2.2}
                                step={0.1}
                                value={coverZoom}
                                onChange={(e) => {
                                  const z = Number(e.target.value);
                                  setCoverZoom(z);
                                  void renderCoverImageBlob(customCoverFile, { zoom: z, offsetY: coverOffsetY }).then((b) => {
                                    setCoverBlob(b);
                                    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
                                    setCoverPreviewUrl(URL.createObjectURL(b));
                                  });
                                }}
                                className="mt-1 w-full accent-blue-600"
                              />
                            </label>
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              Pozicioni Y ({coverOffsetY}%)
                              <input
                                type="range"
                                min={-40}
                                max={40}
                                step={2}
                                value={coverOffsetY}
                                onChange={(e) => {
                                  const oy = Number(e.target.value);
                                  setCoverOffsetY(oy);
                                  void renderCoverImageBlob(customCoverFile, { zoom: coverZoom, offsetY: oy }).then((b) => {
                                    setCoverBlob(b);
                                    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
                                    setCoverPreviewUrl(URL.createObjectURL(b));
                                  });
                                }}
                                className="mt-1 w-full accent-blue-600"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Caption + Quick #Hashtags */}
                  <div>
                    <textarea
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      maxLength={300}
                      rows={3}
                      placeholder="Shkruaj një përshkrim..."
                      className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-sm outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {['#Prishtina', '#Kosova', '#DebatiQytetar', '#LagjjaIme'].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setCaption((prev) => (prev.includes(tag) ? prev : `${prev.trim()} ${tag}`.trim().slice(0, 300)))}
                          className="rounded-xl bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Clean Instagram-Style Option Rows */}
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between px-3.5 py-3">
                      <span className="font-bold text-slate-800 dark:text-slate-200">Audienca</span>
                      <button
                        type="button"
                        onClick={() => setReelAudience((a) => (a === 'public' ? 'followers' : 'public'))}
                        className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {reelAudience === 'public' ? 'Publike' : 'Ndjekësit'}
                      </button>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-3">
                      <span>
                        <span className="block font-bold text-slate-800 dark:text-slate-200">Etiketa AI (Add AI Label)</span>
                        <span className="text-[10.5px] text-slate-500">E detyrueshme për video të gjeneruara me AI</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={aiGeneratedLabel}
                        onChange={(e) => setAiGeneratedLabel(e.target.checked)}
                        className="h-4 w-4 accent-blue-600"
                      />
                    </label>

                    <label className="flex cursor-pointer items-start gap-2.5 px-3.5 py-3">
                      <input
                        type="checkbox"
                        checked={copyrightConfirmed}
                        onChange={(e) => setCopyrightConfirmed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-blue-600"
                      />
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-blue-600" />
                        <strong className="text-slate-900 dark:text-white">Deklaratë Copyright:</strong> Konfirmoj të drejtat e videos dhe audios.
                      </span>
                    </label>
                  </div>

                  {publishing && (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  )}
                </div>

                {/* Sticky Bottom Action Bar: Save Draft | Publish */}
                <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200/80 p-3.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.setItem('debati_reel_draft_v1', JSON.stringify({ caption, audioTitle, aiGeneratedLabel, reelAudience, savedAt: Date.now() }));
                        toast.success('Drafti i Reel-it u ruajt.');
                      } catch {
                        toast.error('Nuk u ruajt dot drafti.');
                      }
                    }}
                    className="rounded-2xl bg-slate-100 py-3 text-xs font-black text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-white"
                  >
                    Ruaj draft
                  </button>
                  <button
                    type="submit"
                    disabled={publishing}
                    className="rounded-2xl bg-blue-600 py-3 text-xs font-black text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                  >
                    {publishing ? `${uploadProgress}%...` : 'Publiko'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* P3: Post-Publish Cover Replacement Modal (Author Only) */}
      {replaceCoverReel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => !savingCover && setReplaceCoverReel(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Zëvendëso Kopertinën e Reel-it</h3>
              <button
                type="button"
                disabled={savingCover}
                onClick={() => setReplaceCoverReel(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col items-center gap-3">
              <div className="relative aspect-[9/16] w-36 overflow-hidden rounded-2xl border border-slate-200 bg-black dark:border-slate-800">
                {replaceCoverFile ? (
                  <img
                    src={URL.createObjectURL(replaceCoverFile)}
                    alt="Kopertina e re"
                    className="h-full w-full object-cover"
                    style={{ transform: `scale(${replaceCoverZoom}) translateY(${replaceCoverOffsetY / 4}%)` }}
                  />
                ) : replaceCoverReel.coverUrl ? (
                  <img src={replaceCoverReel.coverUrl} alt="Kopertina aktuale" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-[11px] text-white/60">Pa kopertinë</div>
                )}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600 dark:bg-white dark:text-slate-950">
                <ImageIcon className="h-3.5 w-3.5" />
                Zgjidh Foto të Re (9:16)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setReplaceCoverFile(f);
                  }}
                />
              </label>
              {replaceCoverFile && (
                <div className="grid w-full grid-cols-2 gap-3 text-xs">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    Zmadhimi ({replaceCoverZoom.toFixed(1)}x)
                    <input
                      type="range"
                      min={1}
                      max={2.2}
                      step={0.1}
                      value={replaceCoverZoom}
                      onChange={(e) => setReplaceCoverZoom(Number(e.target.value))}
                      className="mt-1 w-full accent-blue-600"
                    />
                  </label>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    Pozicioni Y ({replaceCoverOffsetY}%)
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={2}
                      value={replaceCoverOffsetY}
                      onChange={(e) => setReplaceCoverOffsetY(Number(e.target.value))}
                      className="mt-1 w-full accent-blue-600"
                    />
                  </label>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingCover}
                onClick={() => setReplaceCoverReel(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Anulo
              </button>
              <button
                type="button"
                disabled={!replaceCoverFile || savingCover}
                onClick={async () => {
                  if (!replaceCoverFile || !replaceCoverReel) return;
                  setSavingCover(true);
                  try {
                    const blob = await renderCoverImageBlob(replaceCoverFile, {
                      zoom: replaceCoverZoom,
                      offsetY: replaceCoverOffsetY,
                    });
                    const updated = await replacePublishedReelCover(replaceCoverReel.id, blob);
                    setReels((prev) =>
                      prev.map((r) => (r.id === replaceCoverReel.id ? { ...r, coverUrl: updated.coverUrl } : r)),
                    );
                    toast.success('Kopertina e Reel-it u përditësua.');
                    setReplaceCoverReel(null);
                  } catch (err) {
                    toast.error((err as Error)?.message || 'Kopertina nuk u përditësua.');
                  } finally {
                    setSavingCover(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingCover ? 'Duke ruajtur...' : 'Ruaj Kopertinën'}
              </button>
            </div>
          </div>
        </div>
      )}

      <UniversalShareSheet
        open={Boolean(sharePayload)}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
      />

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
