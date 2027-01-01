import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Mic,
  Music2,
  Pause,
  Play,
  PlayCircle,
  SlidersHorizontal,
  Square,
  Upload,
} from 'lucide-react';

/* ───────────────────────── 1. VIDEO COVER FRAME SCRUBBER ───────────────────────── */

export function VideoCoverScrubber({
  videoFile,
  onCoverChange,
}: {
  videoFile: File | null;
  onCoverChange: (blob: Blob | null, previewUrl: string | null) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [frameTime, setFrameTime] = useState(0);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!videoFile) {
      setVideoUrl(null);
      setCoverPreview(null);
      setDuration(0);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const captureCurrentFrame = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) return;
    const canvas = document.createElement('canvas');
    const maxW = 540;
    const scale = Math.min(1, maxW / v.videoWidth);
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const nextUrl = URL.createObjectURL(blob);
        setCoverPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
        onCoverChange(blob, nextUrl);
      },
      'image/jpeg',
      0.86,
    );
  };

  if (!videoUrl) return null;

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-950/60">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
          <Camera className="h-3.5 w-3.5 text-blue-600" /> Zgjidh Kopertinën e Videos (Cover Frame)
        </span>
        <label className="cursor-pointer font-semibold text-blue-600 hover:underline">
          Ose ngarko foto
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const u = URL.createObjectURL(f);
              setCoverPreview(u);
              onCoverChange(f, u);
            }}
          />
        </label>
      </div>

      {/* Hidden extractor video */}
      <video
        ref={videoRef}
        src={videoUrl}
        muted
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration || 0;
          setDuration(d);
          e.currentTarget.currentTime = Math.min(0.5, d / 2);
        }}
        onSeeked={captureCurrentFrame}
        className="hidden"
      />

      <div className="flex items-center gap-3">
        <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-700">
          {coverPreview ? (
            <img src={coverPreview} alt="Kopertina e videos" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-[10px] text-slate-400">Cover</div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Rrëshqit për të zgjedhur kornizën</span>
            <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
              {frameTime.toFixed(1)}s / {duration.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0.1, duration)}
            step={0.1}
            value={frameTime}
            onChange={(e) => {
              const t = Number(e.target.value);
              setFrameTime(t);
              if (videoRef.current) videoRef.current.currentTime = t;
            }}
            className="w-full accent-blue-600"
          />
          <div className="text-[10px] text-slate-400">
            Kjo kornizë shfaqet si kopertinë kryesore në rrjet dhe në Reels.
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── 2. PHOTO FILTER & RATIO EDITOR ───────────────────────── */

export const PHOTO_FILTERS = [
  { id: 'none', label: 'Origjinale', css: '' },
  { id: 'warm', label: 'E Ngrohtë', css: 'sepia-[.22] saturate-125 brightness-105' },
  { id: 'cinema', label: 'Kinema', css: 'contrast-115 saturate-110 brightness-95' },
  { id: 'crisp', label: 'E Qartë', css: 'contrast-110 saturate-125' },
  { id: 'bw', label: 'Bardh e Zi', css: 'grayscale contrast-115' },
] as const;

export const PHOTO_RATIOS = [
  { id: 'auto', label: 'Origjinal', cls: 'max-h-72 object-cover' },
  { id: 'square', label: '1:1', cls: 'aspect-square object-cover' },
  { id: 'portrait', label: '4:5', cls: 'aspect-[4/5] max-h-80 object-cover' },
  { id: 'wide', label: '16:9', cls: 'aspect-video object-cover' },
] as const;

const CANVAS_FILTER_MAP: Record<string, string> = {
  none: 'none',
  warm: 'sepia(22%) saturate(125%) brightness(105%)',
  cinema: 'contrast(115%) saturate(110%) brightness(95%)',
  crisp: 'contrast(110%) saturate(125%)',
  bw: 'grayscale(100%) contrast(115%)',
};

const RATIO_VALUE_MAP: Record<string, number | null> = {
  auto: null,
  square: 1,
  portrait: 4 / 5,
  wide: 16 / 9,
};

/**
 * Bakes selected Photo Studio filter & aspect ratio into an actual JPEG File
 * before uploading so published posts preserve visual edits (and large raw photos
 * are cleanly bounded to <= 1920px). GIFs and unedited small photos stay untouched.
 */
export async function bakePhotoWithFilterAndRatio(
  file: File,
  filterId: string,
  ratioId: string,
): Promise<File> {
  const mime = (file.type || '').split(';')[0].trim().toLowerCase();
  if (mime === 'image/gif') return file;
  const hasFilter = filterId && filterId !== 'none' && Boolean(CANVAS_FILTER_MAP[filterId]);
  const targetRatio = RATIO_VALUE_MAP[ratioId] ?? null;
  if (!hasFilter && !targetRatio && file.size <= 2_500_000) {
    return file;
  }
  return new Promise<File>((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          resolve(file);
          return;
        }
        let sx = 0;
        let sy = 0;
        let sw = srcW;
        let sh = srcH;
        if (targetRatio) {
          const currentRatio = srcW / srcH;
          if (currentRatio > targetRatio) {
            sw = Math.round(srcH * targetRatio);
            sx = Math.round((srcW - sw) / 2);
          } else if (currentRatio < targetRatio) {
            sh = Math.round(srcW / targetRatio);
            sy = Math.round((srcH - sh) / 2);
          }
        }
        const maxDim = 1920;
        const scale = Math.min(1, maxDim / Math.max(sw, sh));
        const outW = Math.max(1, Math.round(sw * scale));
        const outH = Math.max(1, Math.round(sh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        if (hasFilter) {
          ctx.filter = CANVAS_FILTER_MAP[filterId] || 'none';
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size === 0) {
              resolve(file);
              return;
            }
            const cleanBase = file.name.replace(/\.[^.]+$/, '') || 'photo';
            resolve(new File([blob], `${cleanBase}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.9,
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

/** Extracts an automatic 540px JPEG cover frame at ~0.5s when the creator hasn't picked a custom cover. */
export function extractDefaultVideoCover(videoFile: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(videoFile);
    const v = document.createElement('video');
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      v.onloadeddata = null;
      v.onseeked = null;
      v.onerror = null;
      URL.revokeObjectURL(url);
      v.removeAttribute('src');
      resolve(blob);
    };
    const timer = setTimeout(() => finish(null), 2500);
    const snap = () => {
      clearTimeout(timer);
      try {
        if (!v.videoWidth || !v.videoHeight) {
          finish(null);
          return;
        }
        const scale = Math.min(1, 540 / v.videoWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((b) => finish(b), 'image/jpeg', 0.85);
      } catch {
        finish(null);
      }
    };
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onloadeddata = () => {
      const target = Number.isFinite(v.duration) && v.duration > 1 ? 0.4 : 0;
      if (target > 0) {
        v.onseeked = snap;
        try {
          v.currentTime = target;
        } catch {
          snap();
        }
      } else {
        snap();
      }
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    v.src = url;
  });
}

export function PhotoQuickToolbar({
  filterId,
  ratioId,
  onFilterChange,
  onRatioChange,
}: {
  filterId: string;
  ratioId: string;
  onFilterChange: (id: string) => void;
  onRatioChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
      <div className="flex flex-wrap items-center gap-1">
        <SlidersHorizontal className="mr-1 h-3.5 w-3.5 text-blue-600" />
        {PHOTO_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onFilterChange(f.id)}
            className={`rounded-lg px-2 py-1 font-semibold transition ${
              filterId === f.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1">
        {PHOTO_RATIOS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onRatioChange(r.id)}
            className={`rounded-lg px-2 py-1 font-semibold transition ${
              ratioId === r.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── 3. TIKTOK / INSTAGRAM LIVE MUSIC SEARCH + COMMUNITY SOUNDS + VOICEOVER ───────────────────────── */

export interface SelectedMusicTrack {
  id: string;
  title: string;
  artist: string;
  artwork?: string;
  previewUrl?: string;
  startSec: number;
  durationSec: number;
  volume: number;
}

interface SearchTrackItem {
  id: string;
  title: string;
  artist: string;
  artwork?: string;
  previewUrl?: string;
  durationSec: number;
  genre?: string;
}

const QUICK_MUSIC_CHIPS = [
  'Dua Lipa',
  'Era Istrefi',
  'Tayna',
  'Noizy',
  'MC Kresha',
  'Dafina Zeqiri',
  'Capital T',
  'Lo-Fi Beats',
] as const;

const COMMUNITY_SOUNDS: SearchTrackItem[] = [
  { id: 'comm_1', title: 'Tingull Origjinal · Prishtina Natën', artist: '@komuniteti_prishtine', durationSec: 30, genre: 'Origjinal' },
  { id: 'comm_2', title: 'Tingull Origjinal · Rruga e Rugovës', artist: '@peja_qytetare', durationSec: 30, genre: 'Origjinal' },
  { id: 'comm_3', title: 'Tingull Origjinal · Prizreni Live', artist: '@prizreni_kulturor', durationSec: 30, genre: 'Origjinal' },
];

export function AudioAndMusicPicker({
  audioCredit,
  onAudioCreditChange,
  onMusicTrackSelected,
  onVoiceRecorded,
  communitySounds,
}: {
  audioCredit: string;
  youtubeUrl?: string;
  onAudioCreditChange: (credit: string) => void;
  onYoutubeUrlChange?: (url: string) => void;
  onMusicTrackSelected?: (track: SelectedMusicTrack | null) => void;
  onVoiceRecorded?: (file: File) => void;
  showYoutubeTab?: boolean;
  communitySounds?: Array<{ id: string; title: string; artist: string; previewUrl?: string }>;
}) {
  const [tab, setTab] = useState<'search' | 'community' | 'voice'>('search');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [tracks, setTracks] = useState<SearchTrackItem[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<SelectedMusicTrack | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);

  const runSearch = async (term: string) => {
    const clean = term.trim() || 'Dua Lipa';
    setSearching(true);
    try {
      const res = await fetch(`/api/v1/debati/music/search?q=${encodeURIComponent(clean)}`);
      if (res.ok) {
        const data = (await res.json()) as { tracks?: SearchTrackItem[] };
        setTracks(Array.isArray(data.tracks) ? data.tracks : []);
      }
    } catch {
      setTracks([]);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void runSearch(query || 'Dua Lipa');
    }, query ? 320 : 0);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const togglePreview = (track: SearchTrackItem) => {
    if (!track.previewUrl) return;
    if (playingId === track.id) {
      audioElRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    const audio = new Audio(track.previewUrl);
    audio.volume = 0.7;
    audio.onended = () => setPlayingId(null);
    void audio.play().catch(() => setPlayingId(null));
    audioElRef.current = audio;
    setPlayingId(track.id);
  };

  const pickTrack = (track: SearchTrackItem) => {
    const credit = `${track.title} — ${track.artist}`;
    const isSame = selectedTrack?.id === track.id;
    if (isSame) {
      setSelectedTrack(null);
      onAudioCreditChange('');
      onMusicTrackSelected?.(null);
      return;
    }
    const next: SelectedMusicTrack = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      artwork: track.artwork,
      previewUrl: track.previewUrl,
      startSec: 0,
      durationSec: Math.min(30, track.durationSec || 30),
      volume: 85,
    };
    setSelectedTrack(next);
    onAudioCreditChange(`${credit} (0s–${next.durationSec}s)`);
    onMusicTrackSelected?.(next);
  };

  const updateSelectedTiming = (patch: Partial<SelectedMusicTrack>) => {
    if (!selectedTrack) return;
    const next = { ...selectedTrack, ...patch };
    setSelectedTrack(next);
    onAudioCreditChange(`${next.title} — ${next.artist} (${next.startSec}s–${next.startSec + next.durationSec}s)`);
    onMusicTrackSelected?.(next);
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setVoicePreviewUrl(url);
        const file = new File([blob], `zeri_audio_${Date.now()}.webm`, { type: 'audio/webm' });
        onAudioCreditChange('Tingull Origjinal · Regjistrim Zëri');
        onVoiceRecorded?.(file);
      };
      recorderRef.current = rec;
      rec.start();
      setRecordSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      // Microphone permission denied
    }
  };

  const mergedCommunity: SearchTrackItem[] = [
    ...(communitySounds ?? []).map((s) => ({
      id: s.id,
      title: s.title,
      artist: s.artist,
      previewUrl: s.previewUrl,
      durationSec: 30,
      genre: 'Komuniteti',
    })),
    ...COMMUNITY_SOUNDS,
  ];

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs dark:border-slate-700/80 dark:bg-slate-950/70">
      {/* 3 TikTok/Instagram Style Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab('search')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
            tab === 'search' ? 'bg-blue-600 text-white shadow-xs' : 'bg-white text-slate-600 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Music2 className="h-3.5 w-3.5" /> Kërko Muzikë
        </button>
        <button
          type="button"
          onClick={() => setTab('community')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
            tab === 'community' ? 'bg-blue-600 text-white shadow-xs' : 'bg-white text-slate-600 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <PlayCircle className="h-3.5 w-3.5" /> Tinguj nga Komuniteti
        </button>
        <button
          type="button"
          onClick={() => setTab('voice')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition ${
            tab === 'voice' ? 'bg-blue-600 text-white shadow-xs' : 'bg-white text-slate-600 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Mic className="h-3.5 w-3.5" /> Regjistro Zë
        </button>
      </div>

      {/* TAB 1: LIVE MUSIC SEARCH BY NAME (ZERO MANUAL URLS) */}
      {tab === 'search' && (
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runSearch(query);
                }
              }}
              placeholder="Shkruaj emrin e këngës ose artistit (p.sh. Dua Lipa, Era Istrefi)..."
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => void runSearch(query)}
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {searching ? '...' : 'Kërko'}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_MUSIC_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setQuery(chip);
                  void runSearch(chip);
                }}
                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-slate-600 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                ♪ {chip}
              </button>
            ))}
          </div>

          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {searching && (
              <div className="py-6 text-center text-xs text-slate-400">Duke kërkuar këngë…</div>
            )}
            {!searching && tracks.length === 0 && (
              <div className="py-6 text-center text-xs text-slate-400">
                Shkruani emrin e këngës ose artistit për të gjetur muzikë automatikisht.
              </div>
            )}
            {!searching && tracks.map((t) => {
              const selected = selectedTrack?.id === t.id || audioCredit.startsWith(`${t.title} —`);
              return (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-2.5 py-2 transition ${
                    selected
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/15'
                      : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => togglePreview(t)}
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 text-white"
                      title="Dëgjo paraprakisht"
                    >
                      {t.artwork && <img src={t.artwork} alt="" className="h-full w-full object-cover opacity-80" />}
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                        {playingId === t.id ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                      </span>
                    </button>
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900 dark:text-white">{t.title}</div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {t.artist} · {t.durationSec}s
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => pickTrack(t)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                      selected
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-blue-600 hover:text-white dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {selected ? <><Check className="h-3 w-3" /> Zgjedhur</> : 'Përdor'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: REUSE COMMUNITY SOUNDS (TIKTOK STYLE) */}
      {tab === 'community' && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Përdorni tinguj origjinalë nga videot dhe Reels-et e komunitetit në Debati Qytetar.
          </p>
          {mergedCommunity.map((t) => {
            const selected = selectedTrack?.id === t.id || audioCredit.startsWith(`${t.title} —`);
            return (
              <div
                key={t.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  selected
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/15'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => togglePreview(t)}
                    disabled={!t.previewUrl}
                    title={t.previewUrl ? 'Dëgjo tingullin' : 'Tingull origjinal'}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 text-white disabled:opacity-75"
                  >
                    {playingId === t.id ? <Pause className="h-3.5 w-3.5" /> : t.previewUrl ? <Play className="ml-0.5 h-3.5 w-3.5" /> : <Music2 className="h-4 w-4" />}
                  </button>
                  <div className="min-w-0">
                    <div className="truncate font-bold text-slate-900 dark:text-white">{t.title}</div>
                    <div className="truncate text-[10.5px] text-slate-500">{t.artist}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => pickTrack(t)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    selected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-blue-600 hover:text-white dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {selected ? <><Check className="h-3 w-3" /> Zgjedhur</> : 'Përdor tingullin'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: LIVE VOICEOVER OR LOCAL AUDIO */}
      {tab === 'voice' && (
        <div className="space-y-2.5 rounded-xl bg-white p-3.5 text-center dark:bg-slate-900">
          <button
            type="button"
            onClick={() => void toggleVoiceRecording()}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 font-bold text-white transition ${
              recording ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {recording ? (
              <><Square className="h-3.5 w-3.5 fill-current" /> Ndalo ({recordSeconds}s)</>
            ) : (
              <><Mic className="h-4 w-4" /> Fillo Regjistrimin e Zërit</>
            )}
          </button>
          {voicePreviewUrl && <audio src={voicePreviewUrl} controls className="mx-auto mt-1 h-8 w-full max-w-xs" />}
          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 py-2 text-[11px] font-semibold text-slate-600 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300">
            <Upload className="h-3.5 w-3.5" /> Ose ngarko audio nga pajisja (.mp3 / .wav)
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onAudioCreditChange(f.name.replace(/\.[^.]+$/, ''));
                  onVoiceRecorded?.(f);
                }
              }}
            />
          </label>
        </div>
      )}

      {/* INTERACTIVE TRIM & DURATION CONTROLS FOR SELECTED MUSIC */}
      {selectedTrack && (
        <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-500/30 dark:bg-blue-950/30">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {selectedTrack.artwork && (
                <img src={selectedTrack.artwork} alt="" className="h-8 w-8 rounded-full object-cover ring-2 ring-blue-500" />
              )}
              <div className="min-w-0">
                <div className="truncate font-bold text-blue-950 dark:text-white">♪ {selectedTrack.title}</div>
                <div className="truncate text-[10.5px] text-blue-700 dark:text-blue-300">{selectedTrack.artist}</div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {[15, 30, 60].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => updateSelectedTiming({ durationSec: sec })}
                  className={`rounded-lg px-2 py-1 text-[10px] font-black ${
                    selectedTrack.durationSec === sec
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-600 dark:text-slate-300">
                <span>Fillimi i muzikës</span>
                <span className="font-mono">{selectedTrack.startSec}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                value={selectedTrack.startSec}
                onChange={(e) => updateSelectedTiming({ startSec: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-bold text-slate-600 dark:text-slate-300">
                <span>Volumi i muzikës</span>
                <span className="font-mono">{selectedTrack.volume}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={selectedTrack.volume}
                onChange={(e) => updateSelectedTiming({ volume: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
