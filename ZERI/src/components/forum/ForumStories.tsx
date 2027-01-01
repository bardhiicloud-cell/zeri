import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Camera,
  Check,
  Eye,
  Frame,
  Globe,
  Hash,
  Lock,
  MapPin,
  Music2,
  Pause,
  Play,
  Redo2,
  Send,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  ImagePlus,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Type,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { auth, db, MAX_UPLOAD_BYTES, uploadFileToStorage } from '../../lib/firebase';
import type { User } from '../../types';
import { fetchStoryViewersApi, recordStoryViewApi, replyToStoryApi, type StoryViewer } from '../../lib/storyApi';
import {
  clampToSafeArea,
  consumeSharePayloadRef,
  createLayerHistory,
  createStoryLayer,
  pushLayerState,
  redoLayerState,
  serializeStoryLayers,
  STORY_SAFE_AREA,
  undoLayerState,
  type StoryLayer,
  type StoryLayerHistory,
} from '../../lib/storyLayers';


import { dt } from '@/src/lib/dt';
type StoryEffect = 'natural' | 'vivid' | 'warm' | 'cool' | 'fade' | 'drama' | 'mono' | 'noir';

interface ForumStory {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  textOverlay: string;
  effect: StoryEffect;
  /** Stored as 0-100 percentages so any screen size shows the same position. */
  overlayX?: number;
  overlayY?: number;
  overlayColor?: string;
  overlaySize?: number;
  layers?: StoryLayer[];
  audioTitle?: string;
  audioUrl?: string;
  audioArtwork?: string;
  audioStartSec?: number;
  visibility?: 'public' | 'followers';
  createdAt?: Timestamp;
  expiresAt: Timestamp;
  /** Set by staff moderation; a hidden story is pulled from the public strip. */
  isHidden?: boolean;
}

interface StoryMusicItem {
  id: string;
  title: string;
  artist: string;
  artwork?: string;
  previewUrl: string;
}

const STORY_QUICK_CHIPS = ['Dua Lipa', 'Era Istrefi', 'Tayna', 'Noizy', 'Dafina Zeqiri', 'MC Kresha'] as const;
const STORY_QUICK_EMOJIS = ['❤️', '🔥', '👏', '😂', '😮', '🙌'] as const;
const STORY_VIDEO_MAX_BYTES = 30 * 1024 * 1024;
const TEXT_STORY_GRADIENTS: ReadonlyArray<{ id: string; label: string; stops: [string, string, string] }> = [
  { id: 'zeri', label: 'Zëri Blu', stops: ['#0f172a', '#1d4ed8', '#0284c7'] },
  { id: 'sunset', label: 'Perëndim', stops: ['#7c2d12', '#e11d48', '#f59e0b'] },
  { id: 'emerald', label: 'Smerald', stops: ['#064e3b', '#059669', '#0d9488'] },
  { id: 'royal', label: 'Vjollcë', stops: ['#312e81', '#7c3aed', '#db2777'] },
  { id: 'noir', label: 'Natë', stops: ['#09090b', '#18181b', '#27272a'] },
];

function generateGradientStoryFile(gradientIndex: number): Promise<File> {
  const preset = TEXT_STORY_GRADIENTS[gradientIndex % TEXT_STORY_GRADIENTS.length] ?? TEXT_STORY_GRADIENTS[0];
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, preset.stops[0]);
      grad.addColorStop(0.52, preset.stops[1]);
      grad.addColorStop(1, preset.stops[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    canvas.toBlob(
      (blob) => {
        const safeBlob = blob ?? new Blob([''], { type: 'image/jpeg' });
        resolve(new File([safeBlob], `text-story-${preset.id}-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9,
    );
  });
}

interface ForumStoriesProps {
  currentUser: User | null;
  followedUserIds: string[];
  onRequireAuth: () => void;
  isActive: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const OVERLAY_COLORS = ['#ffffff', '#000000', '#fbbf24', '#f43f5e', '#22d3ee', '#a78bfa', '#34d399'];
const OVERLAY_SIZES = [14, 18, 24, 32];
const EFFECTS: { id: StoryEffect; label: string; className: string }[] = [
  { id: 'natural', label: 'Natyrale', className: '' },
  { id: 'vivid', label: 'Gjallëruese', className: 'saturate-150 contrast-110' },
  { id: 'warm', label: 'E ngrohtë', className: 'sepia-[.28] saturate-125' },
  { id: 'cool', label: 'E ftohtë', className: 'hue-rotate-[-14deg] saturate-110 brightness-105' },
  { id: 'fade', label: 'E zbehtë', className: 'contrast-75 brightness-110 saturate-75' },
  { id: 'drama', label: 'Dramatike', className: 'contrast-125 saturate-110 brightness-90' },
  { id: 'mono', label: 'Bardh e zi', className: 'grayscale' },
  { id: 'noir', label: 'Noir', className: 'grayscale contrast-125 brightness-90' },
];

const effectClass = (effect: string) =>
  EFFECTS.find((item) => item.id === effect)?.className ?? '';

const toMillis = (value: Timestamp | undefined) =>
  value && typeof value.toMillis === 'function' ? value.toMillis() : 0;

export function ForumStories({ currentUser, followedUserIds, onRequireAuth, isActive }: ForumStoriesProps) {
  const [stories, setStories] = useState<ForumStory[]>([]);
  const [now, setNow] = useState(Date.now());
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textOverlay, setTextOverlay] = useState('');
  const [effect, setEffect] = useState<StoryEffect>('natural');
  /** Position and style of the text overlay, stored as percentages of the frame. */
  const [overlayPos, setOverlayPos] = useState({ x: 50, y: 85 });
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [overlaySize, setOverlaySize] = useState(18);
  const [isDraggingOverlay, setIsDraggingOverlay] = useState(false);
  const [isDropping, setIsDropping] = useState(false);
  const [editingText, setEditingText] = useState(false);
  const [tool, setTool] = useState<'filters' | 'text' | 'music' | 'stickers'>('filters');
  const [layerHistory, setLayerHistory] = useState<StoryLayerHistory>(() => createLayerHistory([]));
  const [showSafeArea, setShowSafeArea] = useState(false);
  const [stickerText, setStickerText] = useState('');
  const [pollOptA, setPollOptA] = useState('Po');
  const [pollOptB, setPollOptB] = useState('Jo');
  const [isTextStoryMode, setIsTextStoryMode] = useState(false);
  const [textGradientIdx, setTextGradientIdx] = useState(0);
  const [storyVisibility, setStoryVisibility] = useState<'public' | 'followers'>('public');
  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<StoryMusicItem[]>([]);
  const [searchingMusic, setSearchingMusic] = useState(false);
  const [selectedStoryMusic, setSelectedStoryMusic] = useState<StoryMusicItem | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [activeStoryGroup, setActiveStoryGroup] = useState<ForumStory[] | null>(null);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [seenStoryIds, setSeenStoryIds] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('debati_seen_stories_v1') || '[]');
      return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });
  const [storyPaused, setStoryPaused] = useState(false);
  const [storyMuted, setStoryMuted] = useState(false);
  const [storyProgress, setStoryProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const storyAudioRef = useRef<HTMLAudioElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [viewers, setViewers] = useState<{ count: number; list: StoryViewer[] } | null>(null);
  const [showViewers, setShowViewers] = useState(false);
  const previewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : ''),
    [selectedFile],
  );

  useEffect(() => {
    const storiesQuery = query(
      collection(db, 'forumStories'),
      // `isHidden == false` is what the rules need to allow this list at all.
      where('isHidden', '==', false),
      where('expiresAt', '>', Timestamp.fromMillis(Date.now())),
      orderBy('expiresAt', 'desc'),
      limit(100),
    );
    return onSnapshot(
      storiesQuery,
      (snapshot) => {
        setStories(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as ForumStory));
      },
      (error) => {
        console.error('Debat Story nuk u ngarkuan:', error);
        toast.error('Story-t nuk u ngarkuan. Ju lutemi rifreskoni faqen.');
      },
    );
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const openComposer = () => {
      if (!currentUser || currentUser.role === 'guest') {
        onRequireAuth();
        return;
      }
      setIsComposerOpen(true);
    };
    window.addEventListener('zeri:open-forum-story', openComposer);
    return () => window.removeEventListener('zeri:open-forum-story', openComposer);
  }, [currentUser, onRequireAuth]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // Search songs by name (zero manual URLs) when Music drawer is open in Story Composer
  const searchStorySongs = async (qRaw: string) => {
    const q = qRaw.trim() || 'Dua Lipa';
    setSearchingMusic(true);
    try {
      const res = await fetch(`/api/v1/debati/music/search?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = (await res.json()) as { tracks?: Array<Record<string, unknown>> };
        setMusicResults(
          (data.tracks ?? [])
            .filter((t) => typeof t.previewUrl === 'string' && t.previewUrl)
            .slice(0, 8)
            .map((t) => ({
              id: String(t.id ?? Math.random()),
              title: String(t.title ?? 'Këngë'),
              artist: String(t.artist ?? 'Artist'),
              artwork: typeof t.artwork === 'string' ? t.artwork : undefined,
              previewUrl: String(t.previewUrl),
            })),
        );
      }
    } catch {
      setMusicResults([]);
    } finally {
      setSearchingMusic(false);
    }
  };

  useEffect(() => {
    if (!isComposerOpen || tool !== 'music') return;
    const handle = window.setTimeout(() => {
      void searchStorySongs(musicQuery);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [isComposerOpen, tool, musicQuery]);

  // Smooth 60ms animated progress timer for active image Stories
  useEffect(() => {
    if (!activeStoryGroup) return;
    const story = activeStoryGroup[activeStoryIndex];
    if (!story || story.mediaType === 'video') return;
    if (storyPaused || Boolean(replyText) || showViewers) return;
    const tick = window.setInterval(() => {
      setStoryProgress((prev) => {
        if (prev >= 100) {
          if (activeStoryIndex < activeStoryGroup.length - 1) {
            setActiveStoryIndex((idx) => idx + 1);
          } else {
            setActiveStoryGroup(null);
          }
          return 0;
        }
        return prev + 1;
      });
    }, 60);
    return () => window.clearInterval(tick);
  }, [activeStoryGroup, activeStoryIndex, storyPaused, replyText, showViewers]);

  // Reset progress & sync story background music on slide change
  useEffect(() => {
    setStoryProgress(0);
    setStoryPaused(false);
  }, [activeStoryGroup, activeStoryIndex]);

  // Keyboard navigation in Story Viewer (ArrowLeft, ArrowRight, Space, Escape)
  useEffect(() => {
    if (!activeStoryGroup) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') {
        if (e.key === 'Escape') setActiveStoryGroup(null);
        return;
      }
      if (e.key === 'Escape') setActiveStoryGroup(null);
      else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (activeStoryIndex < activeStoryGroup.length - 1) setActiveStoryIndex((i) => i + 1);
        else setActiveStoryGroup(null);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (activeStoryIndex > 0) setActiveStoryIndex((i) => i - 1);
        else setActiveStoryGroup(null);
      } else if (e.key === ' ') {
        e.preventDefault();
        setStoryPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeStoryGroup, activeStoryIndex]);

  const currentStory = activeStoryGroup?.[activeStoryIndex] ?? null;
  const viewerUid = auth.currentUser?.uid ?? currentUser?.id ?? '';
  const isOwnActiveStory = !!currentStory && currentStory.authorId === viewerUid;
  useEffect(() => {
    setReplyText('');
    setShowViewers(false);
    setViewers(null);
    if (!currentStory || !currentUser || currentUser.role === 'guest') return;
    if (isOwnActiveStory) {
      let cancelled = false;
      fetchStoryViewersApi(currentStory.id).then((r) => { if (!cancelled) setViewers({ count: r.count, list: r.viewers }); }).catch(() => undefined);
      return () => { cancelled = true; };
    }
    // Best effort: a failed view mark must never get in the way of watching.
    void recordStoryViewApi(currentStory.id).catch(() => undefined);
  }, [currentStory?.id, isOwnActiveStory, currentUser?.id]);

  const sendReply = async (customMessage?: string) => {
    const textToSend = (customMessage ?? replyText).trim();
    if (!currentStory || isReplying || !textToSend) return;
    setIsReplying(true);
    try {
      await replyToStoryApi(currentStory.id, textToSend);
      if (!customMessage) setReplyText('');
      toast.success(customMessage ? `Reaguat me ${customMessage}` : dt('Përgjigjja u dërgua.'));
    } catch (error) {
      toast.error((error as Error)?.message || dt('Përgjigjja nuk u dërgua.'));
    } finally {
      setIsReplying(false);
    }
  };

  const visibleStories = useMemo(
    () => stories.filter((story) => !story.isHidden && toMillis(story.expiresAt) > now),
    [stories, now],
  );

  const storyGroups = useMemo(() => {
    const followed = new Set(followedUserIds);
    const byAuthor = new Map<string, ForumStory[]>();
    for (const story of visibleStories) {
      const isOwnStory = story.authorId === currentUser?.id || story.authorId === auth.currentUser?.uid;
      const isFollowersOnly = story.visibility === 'followers';
      if (!isOwnStory && isFollowersOnly && !followed.has(story.authorId)) continue;
      const group = byAuthor.get(story.authorId) ?? [];
      group.push(story);
      byAuthor.set(story.authorId, group);
    }
    const groupsList = [...byAuthor.values()].map((group) =>
      group.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt)),
    );
    // Sort: Followed authors first, then newest public community authors
    groupsList.sort((a, b) => {
      const aFollowed = followed.has(a[0]?.authorId ?? '') ? 1 : 0;
      const bFollowed = followed.has(b[0]?.authorId ?? '') ? 1 : 0;
      if (aFollowed !== bFollowed) return bFollowed - aFollowed;
      return toMillis(b[b.length - 1]?.createdAt) - toMillis(a[a.length - 1]?.createdAt);
    });
    return groupsList;
  }, [visibleStories, followedUserIds, currentUser?.id]);

  const ownStories = storyGroups.find((group) =>
    group[0]?.authorId === currentUser?.id || group[0]?.authorId === auth.currentUser?.uid
  );
  const followedGroups = storyGroups.filter((group) => group !== ownStories);

  const openStory = (group: ForumStory[]) => {
    setActiveStoryGroup(group);
    setActiveStoryIndex(0);
  };

  const goToStory = (direction: -1 | 1) => {
    if (!activeStoryGroup) return;
    const nextIndex = activeStoryIndex + direction;
    if (nextIndex < 0) {
      setActiveStoryGroup(null);
    } else if (nextIndex >= activeStoryGroup.length) {
      setActiveStoryGroup(null);
    } else {
      setActiveStoryIndex(nextIndex);
    }
  };

  /** Validates at pick time, normalizing codec parameters and allowing up to 30 MB for videos. */
  const pickFile = (file: File | null) => {
    if (!file) return;
    const cleanMime = (file.type || '').split(';')[0].trim().toLowerCase();
    const isImg = /^image\/(jpeg|png|webp|gif)$/.test(cleanMime);
    const isVid = /^video\/(mp4|webm|quicktime)$/.test(cleanMime);
    if (!isImg && !isVid) {
      toast.error('Formati nuk mbështetet. Zgjidhni foto (JPG, PNG, WebP, GIF) ose video (MP4, WebM, MOV).');
      return;
    }
    const maxAllowed = isVid ? STORY_VIDEO_MAX_BYTES : MAX_UPLOAD_BYTES.reports;
    if (file.size > maxAllowed) {
      toast.error(isVid ? 'Videoja për Story duhet të jetë më e vogël se 30 MB.' : 'Fotografia duhet të jetë më e vogël se 10 MB.');
      return;
    }
    const normalized =
      file.type === cleanMime
        ? file
        : new File([file], file.name, { type: cleanMime, lastModified: file.lastModified });
    setIsTextStoryMode(false);
    setSelectedFile(normalized);
    setTool('filters');
  };

  const startTextStory = async (nextGradientIdx = 0) => {
    const bgFile = await generateGradientStoryFile(nextGradientIdx);
    setIsTextStoryMode(true);
    setTextGradientIdx(nextGradientIdx);
    setSelectedFile(bgFile);
    setEffect('natural');
    setOverlayPos({ x: 50, y: 50 });
    setOverlaySize(24);
    setOverlayColor('#ffffff');
    setTool('text');
    setEditingText(true);
  };

  const canCreateStory = () => {
    const fb = auth.currentUser;
    if (fb && !fb.isAnonymous) return true;
    return Boolean(currentUser && currentUser.role !== 'guest');
  };

  useEffect(() => {
    if (!isActive) return;
    const params = new URLSearchParams(window.location.search);
    const shareRefParam = params.get('shareRef');
    if (params.get('create') === 'story') {
      params.delete('create');
      if (shareRefParam) params.delete('shareRef');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
      if (canCreateStory()) {
        setIsComposerOpen(true);
        const shared = consumeSharePayloadRef(shareRefParam);
        if (shared) {
          void generateGradientStoryFile(0).then((file) => {
            setSelectedFile(file);
            setIsTextStoryMode(true);
            setTextGradientIdx(0);
            const shareCard = createStoryLayer({
              kind: 'share_card',
              text: shared.title || shared.text || 'Përmbajtje nga Zëri',
              x: 50,
              y: 48,
              shareMeta: {
                sourceType: shared.sourceType,
                sourceId: shared.sourceId,
                authorName: shared.authorName,
                url: shared.url,
              },
            });
            setLayerHistory(createLayerHistory([shareCard]));
            setTool('stickers');
          });
        }
      } else {
        onRequireAuth();
      }
    }
    const onOpenEvt = (ev: Event) => {
      const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
      if (kind !== 'story') return;
      if (canCreateStory()) setIsComposerOpen(true);
      else onRequireAuth();
    };
    window.addEventListener('debati:open-composer', onOpenEvt);
    return () => window.removeEventListener('debati:open-composer', onOpenEvt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, currentUser?.id, currentUser?.role]);

  const resetComposer = () => {
    setEditingText(false);
    setIsTextStoryMode(false);
    setTool('filters');
    setIsComposerOpen(false);
    setSelectedFile(null);
    setTextOverlay('');
    setEffect('natural');
    setOverlayPos({ x: 50, y: 85 });
    setOverlayColor('#ffffff');
    setOverlaySize(18);
    setSelectedStoryMusic(null);
    setMusicQuery('');
    setStoryVisibility('public');
    setLayerHistory(createLayerHistory([]));
    setShowSafeArea(false);
    setStickerText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const publishStory = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.isAnonymous || (currentUser && currentUser.role === 'guest')) {
      onRequireAuth();
      return;
    }
    if (!selectedFile) {
      toast.error('Zgjidhni një fotografi, video ose shkruani Story me tekst.');
      return;
    }
    if (isTextStoryMode && !textOverlay.trim() && layerHistory.present.length === 0) {
      toast.error('Shkruani tekstin e Story-t ose shtoni një shtresë para publikimit.');
      setEditingText(true);
      return;
    }
    const isVid = selectedFile.type.startsWith('video/');
    if (selectedFile.size > (isVid ? STORY_VIDEO_MAX_BYTES : MAX_UPLOAD_BYTES.reports)) {
      toast.error(isVid ? 'Videoja duhet të jetë nën 30 MB.' : 'Fotografia duhet të jetë nën 10 MB.');
      return;
    }

    setIsPublishing(true);
    try {
      const mediaUrl = await uploadFileToStorage(selectedFile, 'reports', {
        scope: `story-${fbUser.uid}`,
      });
      const resolvedName = (currentUser?.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Qytetar').slice(0, 120);
      const resolvedAvatar = currentUser?.avatar || fbUser.photoURL || '';
      await addDoc(collection(db, 'forumStories'), {
        authorId: fbUser.uid,
        authorName: resolvedName,
        authorAvatar: resolvedAvatar,
        mediaUrl,
        mediaType: isVid ? 'video' : 'image',
        textOverlay: textOverlay.trim().slice(0, 180),
        effect,
        overlayX: Math.round(overlayPos.x),
        overlayY: Math.round(overlayPos.y),
        overlayColor,
        overlaySize,
        ...(layerHistory.present.length > 0 ? { layers: serializeStoryLayers(layerHistory.present) } : {}),
        visibility: storyVisibility,
        ...(selectedStoryMusic
          ? {
              audioTitle: `${selectedStoryMusic.title} — ${selectedStoryMusic.artist}`.slice(0, 80),
              audioUrl: selectedStoryMusic.previewUrl.slice(0, 600),
              audioArtwork: (selectedStoryMusic.artwork || '').slice(0, 600),
              audioStartSec: 0,
            }
          : {}),
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + DAY_MS),
        // Required by the rules: visibility is a stored flag so that hiding a story
        // is enforced server-side, not only filtered here.
        isHidden: false,
      });
      toast.success('Debat Story u publikua dhe do të jetë aktiv për 24 orë.');
      resetComposer();
    } catch (error) {
      console.error('Story nuk u publikua:', error);
      toast.error((error as Error)?.message || 'Story nuk u publikua. Kontrolloni lidhjen dhe provoni përsëri.');
    } finally {
      setIsPublishing(false);
    }
  };

  const renderStoryBubble = (group: ForumStory[], own = false) => {
    const story = group[0];
    if (!story) return null;
    const hasUnseen = group.some((s) => !seenStoryIds.includes(s.id));
    return (
      <button
        key={story.authorId}
        type="button"
        onClick={() => {
          const nextSeen = Array.from(new Set([...seenStoryIds, ...group.map((s) => s.id)])).slice(-200);
          setSeenStoryIds(nextSeen);
          try {
            localStorage.setItem('debati_seen_stories_v1', JSON.stringify(nextSeen));
          } catch {
            // ignore
          }
          openStory(group);
        }}
        aria-label={`Shiko Debat Story të ${story.authorName}`}
        className="group flex w-[4.5rem] shrink-0 flex-col items-center gap-1.5 text-center"
      >
        <span
          className={`rounded-full p-[2px] transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none ${
            hasUnseen
              ? 'bg-gradient-to-tr from-blue-600 via-indigo-500 to-sky-400'
              : 'bg-slate-300 dark:bg-zinc-700'
          }`}
        >
          <img loading="lazy" decoding="async"
            src={story.authorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(story.authorName)}`}
            alt=""
            className="h-12 w-12 rounded-full border-2 border-white object-cover dark:border-zinc-900"
          />
        </span>
        <span className={`w-full truncate text-[11px] ${hasUnseen ? 'font-bold text-slate-800 dark:text-slate-100' : 'font-medium text-slate-500 dark:text-slate-400'}`}>
          {own ? 'Story im' : story.authorName}
        </span>
      </button>
    );
  };

  const activeStory = activeStoryGroup?.[activeStoryIndex];

  return (
    <>
      <section
        aria-label="Debat Story"
        className={`${isActive ? '' : 'hidden'} rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900`}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Debat Story</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{dt('Ide, foto dhe video nga komuniteti • 24 orë')}</p>
          </div>
          <CirclePlay className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
          {/* Single unified "Shto / Story im" bubble — never duplicated */}
          <div className="relative flex w-[4.5rem] shrink-0 flex-col items-center gap-1.5 text-center">
            <button
              type="button"
              onClick={() => {
                if (ownStories) {
                  openStory(ownStories);
                  return;
                }
                if (!canCreateStory()) {
                  onRequireAuth();
                  return;
                }
                setIsComposerOpen(true);
              }}
              aria-label={ownStories ? 'Shiko Story-n tënd' : 'Krijo Debat Story'}
              className="group relative flex h-[3.25rem] w-[3.25rem] items-center justify-center rounded-full"
            >
              {ownStories ? (
                <span className="h-full w-full rounded-full bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 p-[2px] transition-transform group-hover:scale-105">
                  <img
                    loading="lazy"
                    decoding="async"
                    src={ownStories[0].authorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser?.name || 'Q')}`}
                    alt=""
                    className="h-full w-full rounded-full border-2 border-white object-cover dark:border-zinc-900"
                  />
                </span>
              ) : (
                <span className="flex h-full w-full items-center justify-center rounded-full border-2 border-dashed border-blue-400 bg-blue-50 text-blue-700 transition group-hover:bg-blue-100 dark:border-blue-500/60 dark:bg-blue-950/40 dark:text-blue-300">
                  <ImagePlus className="h-5 w-5" aria-hidden="true" />
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!canCreateStory()) {
                  onRequireAuth();
                  return;
                }
                setIsComposerOpen(true);
              }}
              title="Shto Story të re"
              aria-label="Shto Story të re"
              className="absolute right-1.5 top-8 flex !h-5 !w-5 !min-h-0 !min-w-0 items-center justify-center rounded-full border-2 border-white bg-blue-600 p-0 text-white shadow-xs hover:bg-blue-700 dark:border-zinc-900"
            >
              <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
            </button>
            <span className="w-full truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {ownStories ? `Story im (${ownStories.length})` : 'Story im'}
            </span>
          </div>
          {followedGroups.map((group) => renderStoryBubble(group))}
        </div>
      </section>

      {isComposerOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/90 p-0 md:backdrop-blur-md sm:p-5" onClick={resetComposer}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4"
            capture="environment"
            className="hidden"
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="forum-story-title"
            className="relative flex h-full w-full flex-col overflow-hidden bg-zinc-950 text-white shadow-2xl sm:h-auto sm:max-h-[94dvh] sm:w-auto sm:rounded-3xl sm:border sm:border-white/10"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="forum-story-title" className="sr-only">Krijo Debat Story</h2>

            {!selectedFile ? (
              /* Step 1 — Instagram-style "Shto në Story" picker with quick mode cards + Camera + Gallery */
              <div className="flex h-full flex-col sm:w-[min(92vw,30rem)]">
                <header className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
                  <button type="button" onClick={resetComposer} aria-label={dt('Mbyll')} className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white">
                    <X className="h-5 w-5" />
                  </button>
                  <span className="text-base font-black tracking-tight">{dt('Shto në Story')}</span>
                  <button
                    type="button"
                    onClick={() => setStoryVisibility((v) => (v === 'public' ? 'followers' : 'public'))}
                    title={storyVisibility === 'public' ? 'Publike' : 'Vetëm ndjekësit'}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/90 hover:bg-white/20"
                  >
                    {storyVisibility === 'public' ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    <span>{storyVisibility === 'public' ? dt('Publike') : dt('Ndjekësit')}</span>
                  </button>
                </header>

                {/* 3 Quick Mode Cards matching Instagram Story Picker (Text Story Aa, Effects, Live Camera) */}
                <div className="grid grid-cols-3 gap-2.5 px-4 pt-4">
                  <button
                    type="button"
                    onClick={() => void startTextStory(0)}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/10 px-2 py-3.5 text-center transition hover:bg-white/15"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-blue-500 to-indigo-500 text-white">
                      <Type className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold text-white">{dt('Tekst (Aa)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEffect('vivid');
                      setTool('filters');
                      fileInputRef.current?.click();
                    }}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/10 px-2 py-3.5 text-center transition hover:bg-white/15"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-fuchsia-500 to-amber-500 text-white">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold text-white">{dt('Efekte')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white/10 px-2 py-3.5 text-center transition hover:bg-white/15"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-emerald-500 to-cyan-500 text-white">
                      <Camera className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold text-white">{dt('Kamera')}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between px-4 pt-4 pb-2">
                  <span className="text-xs font-black text-white/90">{dt('Të fundit · Galeria')}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/20"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {dt('Zgjidh')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(event) => { event.preventDefault(); setIsDropping(true); }}
                  onDragLeave={() => setIsDropping(false)}
                  onDrop={(event) => { event.preventDefault(); setIsDropping(false); pickFile(event.dataTransfer.files?.[0] ?? null); }}
                  className={`mx-4 mb-4 flex min-h-[18rem] flex-1 flex-col items-center justify-center gap-3.5 rounded-3xl border-2 border-dashed p-6 text-center transition-colors sm:aspect-[9/12] sm:flex-none ${isDropping ? 'border-blue-400 bg-blue-500/10' : 'border-white/15 bg-white/5 hover:border-white/30 hover:bg-white/10'}`}
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 shadow-lg shadow-blue-600/30">
                    <ImagePlus className="h-8 w-8 text-white" aria-hidden="true" />
                  </span>
                  <span className="text-lg font-black">{dt('Zgjidh foto ose video')}</span>
                  <span className="max-w-[16rem] text-xs text-white/60">{dt('Tërhiqe këtu ose kliko për ta zgjedhur. Pastaj shton muzikë, tekst dhe efekte live.')}</span>
                  <span className="text-[11px] text-white/40">{dt('JPG, PNG, WebP, GIF, MP4 ose WebM • deri në 10 MB • aktive 24 orë')}</span>
                </button>
              </div>
            ) : (
              /* Step 2 — full-bleed 9:16 editor with the tools floating on the canvas. */
              <div
                ref={overlayRef}
                className="relative h-full w-full select-none overflow-hidden bg-black sm:h-[min(88dvh,50rem)] sm:w-[calc(min(88dvh,50rem)*9/16)]"
                style={{ aspectRatio: '9 / 16' }}
              >
                {selectedFile.type.startsWith('video/') ? (
                  <video src={previewUrl} className={`absolute inset-0 h-full w-full object-cover ${effectClass(effect)}`} autoPlay loop muted playsInline />
                ) : (
                  <img loading="lazy" decoding="async" src={previewUrl} alt="Parapamje e story-t" className={`absolute inset-0 h-full w-full object-cover ${effectClass(effect)}`} draggable={false} />
                )}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/60 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/80 to-transparent" />

                {selectedStoryMusic?.previewUrl && (
                  <audio src={selectedStoryMusic.previewUrl} autoPlay loop />
                )}

                {/* Top bar: Back on left, Floating Audio Pill in center */}
                <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 p-3">
                  <button type="button" onClick={() => { setSelectedFile(null); setEditingText(false); }} aria-label={dt('Ndrysho median')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/45 backdrop-blur hover:bg-black/65">
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTool('music'); setEditingText(false); }}
                    className="flex min-w-0 max-w-[60%] items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur hover:bg-black/75"
                  >
                    <Music2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <span className="truncate">
                      {selectedStoryMusic ? `${selectedStoryMusic.title} · ${selectedStoryMusic.artist}` : dt('Shto muzikë')}
                    </span>
                  </button>
                  <button type="button" onClick={resetComposer} aria-label={dt('Mbyll')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/45 backdrop-blur hover:bg-black/65">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Right vertical Instagram-style floating tool rail */}
                {!editingText && (
                  <div className="absolute right-3 top-16 z-20 flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => { setTool('text'); setEditingText(true); }}
                      aria-label={dt('Shto tekst')}
                      title={dt('Tekst (Aa)')}
                      className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur transition ${tool === 'text' ? 'bg-white text-black' : 'bg-black/50 text-white hover:bg-black/70'}`}
                    >
                      <Type className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setTool('music'); setEditingText(false); }}
                      aria-label={dt('Shto muzikë')}
                      title={dt('Muzikë')}
                      className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur transition ${tool === 'music' ? 'bg-white text-black' : 'bg-black/50 text-white hover:bg-black/70'}`}
                    >
                      <Music2 className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setTool('stickers'); setEditingText(false); }}
                      aria-label="Shto sticker ose sondazh"
                      title="Stickers & Sondazh"
                      className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur transition ${tool === 'stickers' ? 'bg-white text-black' : 'bg-black/50 text-white hover:bg-black/70'}`}
                    >
                      <Sticker className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSafeArea((v) => !v)}
                      aria-label="Zona e sigurt 9:16"
                      title="Zona e sigurt (Safe Area)"
                      className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur transition ${showSafeArea ? 'bg-sky-500 text-white' : 'bg-black/50 text-white hover:bg-black/70'}`}
                    >
                      <Frame className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={layerHistory.past.length === 0}
                      onClick={() => setLayerHistory((h) => undoLayerState(h))}
                      aria-label="Zhbëj (Undo)"
                      title="Zhbëj (Undo)"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70 disabled:opacity-35"
                    >
                      <Undo2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={layerHistory.future.length === 0}
                      onClick={() => setLayerHistory((h) => redoLayerState(h))}
                      aria-label="Ribëj (Redo)"
                      title="Ribëj (Redo)"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70 disabled:opacity-35"
                    >
                      <Redo2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setTool('filters'); setEditingText(false); }}
                      aria-label={dt('Efektet')}
                      title={dt('Efekte & Filtra')}
                      className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur transition ${tool === 'filters' ? 'bg-white text-black' : 'bg-black/50 text-white hover:bg-black/70'}`}
                    >
                      <Sparkles className="h-5 w-5" />
                    </button>
                    {isTextStoryMode && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = (textGradientIdx + 1) % TEXT_STORY_GRADIENTS.length;
                          void generateGradientStoryFile(next).then((f) => {
                            setTextGradientIdx(next);
                            setSelectedFile(f);
                          });
                        }}
                        title="Ndrysho sfondin gradient"
                        aria-label="Ndrysho sfondin gradient"
                        className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white/70 bg-gradient-to-tr from-blue-600 via-fuchsia-500 to-amber-400 text-[10px] font-black text-white shadow"
                      >
                        BG
                      </button>
                    )}
                  </div>
                )}

                {/* Instagram Floating Music Sticker on Canvas */}
                {selectedStoryMusic && !editingText && (
                  <div className="absolute left-1/2 top-16 z-20 flex max-w-[82%] -translate-x-1/2 items-center gap-2 rounded-2xl bg-black/65 px-3 py-1.5 text-white shadow-lg backdrop-blur-md">
                    {selectedStoryMusic.artwork ? (
                      <img src={selectedStoryMusic.artwork} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <Music2 className="h-4 w-4 shrink-0 text-sky-400" />
                    )}
                    <div className="min-w-0 text-left">
                      <div className="truncate text-xs font-black">{selectedStoryMusic.title}</div>
                      <div className="truncate text-[10px] text-white/75">{selectedStoryMusic.artist}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStoryMusic(null)}
                      aria-label="Hiq këngën"
                      className="ml-1 rounded-full p-1 text-white/70 hover:bg-white/15 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Safe-Area 9:16 visual guide */}
                {showSafeArea && !editingText && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-10 rounded-2xl border-2 border-dashed border-sky-400/80"
                    style={{
                      left: `${STORY_SAFE_AREA.minX}%`,
                      right: `${100 - STORY_SAFE_AREA.maxX}%`,
                      top: `${STORY_SAFE_AREA.minY}%`,
                      bottom: `${100 - STORY_SAFE_AREA.maxY}%`,
                    }}
                  />
                )}

                {/* Serialized P2 Story Layers (draggable + clamped to safe area) */}
                {!editingText &&
                  layerHistory.present.map((layer) => (
                    <div
                      key={layer.id}
                      onPointerDown={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        const container = overlayRef.current;
                        if (!container) return;
                        const rect = container.getBoundingClientRect();
                        let latest = { x: layer.x, y: layer.y };
                        const move = (e: PointerEvent) => {
                          latest = clampToSafeArea(
                            ((e.clientX - rect.left) / rect.width) * 100,
                            ((e.clientY - rect.top) / rect.height) * 100,
                          );
                          setLayerHistory((h) => ({
                            ...h,
                            present: h.present.map((item) => (item.id === layer.id ? { ...item, ...latest } : item)),
                          }));
                        };
                        const up = () => {
                          window.removeEventListener('pointermove', move);
                          window.removeEventListener('pointerup', up);
                        };
                        window.addEventListener('pointermove', move);
                        window.addEventListener('pointerup', up);
                      }}
                      style={{ left: `${layer.x}%`, top: `${layer.y}%`, zIndex: 12 + layer.zIndex }}
                      className="absolute max-w-[82%] -translate-x-1/2 -translate-y-1/2 cursor-grab select-none active:cursor-grabbing"
                    >
                      <div className="relative rounded-2xl border border-white/25 bg-black/70 px-3.5 py-2 text-center text-white shadow-xl backdrop-blur-md">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => setLayerHistory((h) => pushLayerState(h, h.present.filter((item) => item.id !== layer.id)))}
                          aria-label="Hiq shtresën"
                          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        {layer.kind === 'location' && (
                          <span className="inline-flex items-center gap-1 text-xs font-black">
                            <MapPin className="h-3.5 w-3.5 text-rose-400" /> {layer.text}
                          </span>
                        )}
                        {layer.kind === 'hashtag' && (
                          <span className="inline-flex items-center gap-1 text-xs font-black text-sky-300">
                            <Hash className="h-3.5 w-3.5" /> {layer.text.replace(/^#/, '')}
                          </span>
                        )}
                        {layer.kind === 'civic_badge' && (
                          <span className="text-xs font-black text-amber-300">★ {layer.text}</span>
                        )}
                        {layer.kind === 'poll' && (
                          <div className="min-w-[170px] space-y-1.5 text-left">
                            <div className="text-xs font-black text-white">{layer.text}</div>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(layer.pollOptions ?? ['Po', 'Jo']).map((opt, oi) => (
                                <span key={oi} className="rounded-lg bg-white/15 px-2 py-1 text-center text-[11px] font-bold">
                                  {opt}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {layer.kind === 'share_card' && (
                          <div className="min-w-[190px] space-y-1 text-left">
                            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                              Shpërndarë nga Zëri{layer.shareMeta?.authorName ? ` · ${layer.shareMeta.authorName}` : ''}
                            </div>
                            <div className="line-clamp-2 text-xs font-bold text-white">{layer.text}</div>
                          </div>
                        )}
                        {layer.kind === 'text' && <span className="text-sm font-black">{layer.text}</span>}
                      </div>
                    </div>
                  ))}

                {/* Text on the canvas: drag to move, tap to edit. */}
                {textOverlay && !editingText && (
                  <span
                    role="slider"
                    tabIndex={0}
                    aria-label="Pozicioni i tekstit — tërhiqe për ta zhvendosur, kliko për ta ndryshuar"
                    aria-valuetext={`x ${Math.round(overlayPos.x)}%, y ${Math.round(overlayPos.y)}%`}
                    onKeyDown={(event) => { if (event.key === 'Enter') setEditingText(true); }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      const container = overlayRef.current;
                      if (!container) return;
                      const rect = container.getBoundingClientRect();
                      const startX = event.clientX;
                      const startY = event.clientY;
                      let moved = false;
                      setIsDraggingOverlay(true);
                      const move = (e: PointerEvent) => {
                        if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 4) moved = true;
                        setOverlayPos({
                          x: Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
                          y: Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)),
                        });
                      };
                      const up = () => {
                        setIsDraggingOverlay(false);
                        window.removeEventListener('pointermove', move);
                        window.removeEventListener('pointerup', up);
                        if (!moved) { setTool('text'); setEditingText(true); }
                      };
                      window.addEventListener('pointermove', move);
                      window.addEventListener('pointerup', up);
                    }}
                    className={`absolute z-10 max-w-[85%] -translate-x-1/2 -translate-y-1/2 whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-center font-black drop-shadow-md ${isDraggingOverlay ? 'cursor-grabbing ring-2 ring-white/70' : 'cursor-grab'}`}
                    style={{
                      left: `${overlayPos.x}%`,
                      top: `${overlayPos.y}%`,
                      color: overlayColor,
                      fontSize: `${overlaySize}px`,
                      textShadow: '0 1px 4px rgba(0,0,0,0.55)',
                      background: overlayColor === '#ffffff' || overlayColor === '#000000' ? 'rgba(0,0,0,0.35)' : 'transparent',
                    }}
                  >
                    {textOverlay}
                  </span>
                )}

                {/* Text editing mode — scrim, live input, colour dots and size. */}
                {editingText && (
                  <div className="absolute inset-0 z-30 flex flex-col bg-black/65 md:backdrop-blur-sm">
                    <div className="flex items-center justify-between p-3">
                      <span className="text-xs font-bold text-white/60">{textOverlay.length}/180</span>
                      <button type="button" onClick={() => setEditingText(false)} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-black text-black">
                        <Check className="h-4 w-4" /> {dt('Gati')}
                      </button>
                    </div>
                    <div className="flex flex-1 items-center justify-center px-6">
                      <textarea
                        autoFocus
                        value={textOverlay}
                        onChange={(event) => setTextOverlay(event.target.value.slice(0, 180))}
                        maxLength={180}
                        rows={4}
                        placeholder={dt('Shkruaj diçka…')}
                        aria-label="Teksti mbi media"
                        className="w-full resize-none bg-transparent text-center font-black outline-none placeholder:text-white/40"
                        style={{ color: overlayColor, fontSize: `${overlaySize}px`, textShadow: '0 1px 4px rgba(0,0,0,0.55)' }}
                      />
                    </div>
                    <div className="space-y-3 p-4">
                      <div className="flex items-center justify-center gap-2.5" role="group" aria-label="Ngjyra e tekstit">
                        {OVERLAY_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            aria-label={`Ngjyra ${color}`}
                            aria-pressed={overlayColor === color}
                            onClick={() => setOverlayColor(color)}
                            className={`h-8 w-8 rounded-full border-2 transition ${overlayColor === color ? 'scale-125 border-white' : 'border-white/40'}`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-center gap-2" role="group" aria-label={dt('Madhësia e tekstit')}>
                        {OVERLAY_SIZES.map((size) => (
                          <button
                            key={size}
                            type="button"
                            aria-pressed={overlaySize === size}
                            onClick={() => setOverlaySize(size)}
                            className={`h-9 w-12 rounded-full text-xs font-black transition ${overlaySize === size ? 'bg-white text-black' : 'bg-white/15 text-white hover:bg-white/25'}`}
                          >
                            {size === 14 ? 'S' : size === 18 ? 'M' : size === 24 ? 'L' : 'XL'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Bottom: filter strip + publish */}
                {!editingText && (
                  <div className="absolute inset-x-0 bottom-0 z-20 space-y-3 p-3">
                    {tool === 'filters' && (
                      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Efektet e medias">
                        {EFFECTS.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={effect === item.id}
                            onClick={() => setEffect(item.id)}
                            className="flex w-16 shrink-0 flex-col items-center gap-1"
                          >
                            <span className={`relative block h-20 w-16 overflow-hidden rounded-xl border-2 transition ${effect === item.id ? 'border-white' : 'border-transparent opacity-80'}`}>
                              {selectedFile.type.startsWith('video/') ? (
                                <video src={previewUrl} muted preload="metadata" className={`h-full w-full object-cover ${item.className}`} />
                              ) : (
                                <img loading="lazy" decoding="async" src={previewUrl} alt="" draggable={false} className={`h-full w-full object-cover ${item.className}`} />
                              )}
                            </span>
                            <span className={`text-[10px] font-bold ${effect === item.id ? 'text-white' : 'text-white/60'}`}>{item.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {tool === 'stickers' && (
                      <div className="space-y-2.5 rounded-2xl bg-black/80 p-3 text-white backdrop-blur-xl">
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={stickerText}
                            onChange={(e) => setStickerText(e.target.value.slice(0, 120))}
                            placeholder="Komuna, #etiketa ose pyetja e sondazhit..."
                            className="h-9 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 text-xs text-white placeholder:text-white/50 outline-none focus:border-blue-400"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const val = stickerText.trim() || 'Prishtinë';
                              setLayerHistory((h) => pushLayerState(h, [...h.present, createStoryLayer({ kind: 'location', text: val, existingCount: h.present.length })]));
                              setStickerText('');
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/40"
                          >
                            <MapPin className="h-3 w-3" /> + Lokacion
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const val = stickerText.trim() || 'DebatiQytetar';
                              setLayerHistory((h) => pushLayerState(h, [...h.present, createStoryLayer({ kind: 'hashtag', text: val, existingCount: h.present.length })]));
                              setStickerText('');
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-sky-500/25 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/40"
                          >
                            <Hash className="h-3 w-3" /> + Hashtag
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const val = stickerText.trim() || 'Iniciativë Qytetare';
                              setLayerHistory((h) => pushLayerState(h, [...h.present, createStoryLayer({ kind: 'civic_badge', text: val, existingCount: h.present.length })]));
                              setStickerText('');
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-500/25 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/40"
                          >
                            ★ + Etiketë Qytetare
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const val = stickerText.trim() || 'A e mbështetni këtë ide?';
                              setLayerHistory((h) => pushLayerState(h, [...h.present, createStoryLayer({ kind: 'poll', text: val, pollOptions: [pollOptA, pollOptB], existingCount: h.present.length })]));
                              setStickerText('');
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/25 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/40"
                          >
                            + Sondazh ({pollOptA}/{pollOptB})
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={pollOptA}
                            onChange={(e) => setPollOptA(e.target.value.slice(0, 30))}
                            placeholder="Opsioni 1"
                            className="h-7 rounded-lg border border-white/15 bg-white/10 px-2 text-[11px] text-white outline-none"
                          />
                          <input
                            type="text"
                            value={pollOptB}
                            onChange={(e) => setPollOptB(e.target.value.slice(0, 30))}
                            placeholder="Opsioni 2"
                            className="h-7 rounded-lg border border-white/15 bg-white/10 px-2 text-[11px] text-white outline-none"
                          />
                        </div>
                      </div>
                    )}
                    {tool === 'music' && (
                      <div className="rounded-2xl bg-black/80 p-3 backdrop-blur-xl">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
                          <input
                            type="search"
                            value={musicQuery}
                            onChange={(e) => setMusicQuery(e.target.value)}
                            placeholder="Kërko këngën ose artistin me emër..."
                            className="h-9 w-full rounded-xl border border-white/20 bg-white/10 pl-8 pr-3 text-xs text-white placeholder:text-white/50 outline-none focus:border-blue-400"
                          />
                        </div>
                        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                          {STORY_QUICK_CHIPS.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setMusicQuery(chip)}
                              className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-white hover:bg-blue-600"
                            >
                              ♪ {chip}
                            </button>
                          ))}
                        </div>
                        <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                          {searchingMusic ? (
                            <p className="py-3 text-center text-xs text-white/60">Duke kërkuar këngë…</p>
                          ) : (
                            musicResults.map((track) => {
                              const picked = selectedStoryMusic?.id === track.id;
                              return (
                                <button
                                  key={track.id}
                                  type="button"
                                  onClick={() => setSelectedStoryMusic(track)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition ${
                                    picked ? 'bg-blue-600 text-white' : 'hover:bg-white/10'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    {track.artwork ? (
                                      <img src={track.artwork} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                                    ) : (
                                      <Music2 className="h-4 w-4 shrink-0" />
                                    )}
                                    <span className="min-w-0">
                                      <span className="block truncate font-bold">{track.title}</span>
                                      <span className="block truncate text-[10.5px] text-white/70">{track.artist}</span>
                                    </span>
                                  </span>
                                  <span className="shrink-0 rounded-lg bg-white/20 px-2 py-0.5 text-[10px] font-black">
                                    {picked ? 'Zgjedhur ✓' : 'Zgjidh'}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                    {tool === 'text' && !textOverlay && (
                      <button type="button" onClick={() => setEditingText(true)} className="mx-auto flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-bold backdrop-blur hover:bg-white/25">
                        <Type className="h-4 w-4" /> {dt('Prek për të shtuar tekst')}
                      </button>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setStoryVisibility((v) => (v === 'public' ? 'followers' : 'public'))}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur hover:bg-white/25"
                      >
                        {storyVisibility === 'public' ? (
                          <>
                            <Globe className="h-3.5 w-3.5 text-sky-300" /> Publike · 24h
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5 text-amber-300" /> Vetëm Ndjekësit · 24h
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void publishStory()}
                        disabled={isPublishing}
                        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-black text-white shadow-lg transition hover:bg-blue-500 disabled:opacity-60"
                      >
                        {isPublishing ? <span className="animate-spin">◌</span> : <Send className="h-4 w-4" />}
                        {dt('Shpërndaje')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {activeStory && activeStoryGroup && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/95 p-0 sm:p-5" onClick={() => setActiveStoryGroup(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`Debat Story nga ${activeStory.authorName}`}
            className="relative flex h-full w-full max-w-md items-center justify-center overflow-hidden bg-black sm:h-[min(90dvh,52rem)] sm:rounded-3xl"
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button, input, textarea')) return;
              setStoryPaused(true);
            }}
            onPointerUp={() => setStoryPaused(false)}
            onPointerCancel={() => setStoryPaused(false)}
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null) return;
              const dx = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
              touchStartXRef.current = null;
              if (dx < -50) goToStory(1);
              else if (dx > 50) goToStory(-1);
            }}
          >
            {activeStory.audioUrl && (
              <audio
                key={`story_audio_${activeStory.id}`}
                ref={storyAudioRef}
                src={activeStory.audioUrl}
                autoPlay={!storyPaused}
                loop
                muted={storyMuted}
              />
            )}
            <div className="absolute inset-x-3 top-3 z-20 flex gap-1">
              {activeStoryGroup.map((story, index) => (
                <span key={story.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
                  <span
                    className="block h-full rounded-full bg-white transition-[width] duration-75"
                    style={{
                      width:
                        index < activeStoryIndex
                          ? '100%'
                          : index === activeStoryIndex
                            ? `${story.mediaType === 'video' ? 100 : storyProgress}%`
                            : '0%',
                    }}
                  />
                </span>
              ))}
            </div>
            <div className="absolute inset-x-3 top-7 z-20 flex items-center gap-2 text-white">
              <img loading="lazy" decoding="async" src={activeStory.authorAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(activeStory.authorName)}`} alt="" className="h-9 w-9 rounded-full border border-white/40 object-cover" />
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{activeStory.authorName}</span>
                {activeStory.audioTitle && (
                  <span className="inline-flex max-w-full items-center gap-1 truncate text-[11px] text-sky-300">
                    <Music2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">{activeStory.audioTitle}</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStoryPaused((p) => {
                    const next = !p;
                    if (storyAudioRef.current) {
                      if (next) storyAudioRef.current.pause();
                      else void storyAudioRef.current.play().catch(() => {});
                    }
                    return next;
                  });
                }}
                aria-label={storyPaused ? 'Vazhdo' : 'Pauzë'}
                className="rounded-full bg-black/35 p-2 text-white hover:bg-black/55"
              >
                {storyPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              {(activeStory.audioUrl || activeStory.mediaType === 'video') && (
                <button
                  type="button"
                  onClick={() => setStoryMuted((m) => !m)}
                  aria-label={storyMuted ? 'Aktivizo zërin' : 'Hiq zërin'}
                  className="rounded-full bg-black/35 p-2 text-white hover:bg-black/55"
                >
                  {storyMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              )}
              <button type="button" onClick={() => setActiveStoryGroup(null)} aria-label="Mbyll story-n" className="rounded-full bg-black/35 p-2 text-white hover:bg-black/55">
                <X className="h-5 w-5" />
              </button>
            </div>
            {activeStory.mediaType === 'video' ? (
              <video
                key={activeStory.id}
                src={activeStory.mediaUrl}
                autoPlay
                controls
                playsInline
                muted={storyMuted || Boolean(activeStory.audioUrl)}
                onEnded={() => goToStory(1)}
                className={`h-full w-full object-contain ${effectClass(activeStory.effect)}`}
              />
            ) : (
              <img loading="lazy" decoding="async" src={activeStory.mediaUrl} alt="" className={`h-full w-full object-contain ${effectClass(activeStory.effect)}`} />
            )}
            {Array.isArray(activeStory.layers) &&
              activeStory.layers.map((layer) => (
                <div
                  key={layer.id}
                  style={{ left: `${layer.x}%`, top: `${layer.y}%`, zIndex: 15 + (layer.zIndex ?? 0) }}
                  className="absolute max-w-[82%] -translate-x-1/2 -translate-y-1/2"
                >
                  <div className="rounded-2xl border border-white/25 bg-black/70 px-3.5 py-2 text-center text-white shadow-xl backdrop-blur-md">
                    {layer.kind === 'location' && (
                      <span className="inline-flex items-center gap-1 text-xs font-black">
                        <MapPin className="h-3.5 w-3.5 text-rose-400" /> {layer.text}
                      </span>
                    )}
                    {layer.kind === 'hashtag' && (
                      <span className="inline-flex items-center gap-1 text-xs font-black text-sky-300">
                        <Hash className="h-3.5 w-3.5" /> {layer.text.replace(/^#/, '')}
                      </span>
                    )}
                    {layer.kind === 'civic_badge' && (
                      <span className="text-xs font-black text-amber-300">★ {layer.text}</span>
                    )}
                    {layer.kind === 'poll' && (
                      <div className="min-w-[175px] space-y-1.5 text-left">
                        <div className="text-xs font-black text-white">{layer.text}</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(layer.pollOptions ?? ['Po', 'Jo']).map((opt, oi) => (
                            <button
                              key={oi}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void replyToStoryApi(activeStory.id, `📊 Votova "${opt}" në sondazhin: ${layer.text}`)
                                  .then(() => toast.success(`Vota "${opt}" u dërgua te autori.`))
                                  .catch(() => toast.error('Kyçuni për të votuar.'));
                              }}
                              className="rounded-lg bg-white/20 px-2 py-1 text-center text-[11px] font-bold hover:bg-blue-600"
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {layer.kind === 'share_card' && (
                      <a
                        href={layer.shareMeta?.url || '/debati'}
                        onClick={(e) => e.stopPropagation()}
                        className="block min-w-[190px] space-y-1 text-left hover:opacity-90"
                      >
                        <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                          Shpërndarë nga Zëri{layer.shareMeta?.authorName ? ` · ${layer.shareMeta.authorName}` : ''}
                        </div>
                        <div className="line-clamp-2 text-xs font-bold text-white">{layer.text}</div>
                      </a>
                    )}
                    {layer.kind === 'text' && <span className="text-sm font-black">{layer.text}</span>}
                  </div>
                </div>
              ))}
            {activeStory.textOverlay && (
              <p
                className="pointer-events-none absolute max-w-[85%] -translate-x-1/2 -translate-y-1/2 rounded-xl px-4 py-3 text-center font-black drop-shadow-lg"
                style={{
                  left: `${activeStory.overlayX ?? 50}%`,
                  top: `${activeStory.overlayY ?? 92}%`,
                  color: activeStory.overlayColor || '#ffffff',
                  fontSize: `${activeStory.overlaySize ?? 20}px`,
                  textShadow: '0 1px 4px rgba(0,0,0,0.55)',
                  background: !activeStory.overlayColor || activeStory.overlayColor === '#ffffff' ? 'rgba(0,0,0,0.45)' : 'transparent',
                }}
              >
                {activeStory.textOverlay}
              </p>
            )}
            {currentUser && currentUser.role !== 'guest' && (
              <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
                {isOwnActiveStory ? (
                  <>
                    {showViewers && (
                      <ul className="mb-2 max-h-48 space-y-1 overflow-y-auto rounded-2xl bg-black/70 p-2 text-white" aria-label={dt('Shikuesit')}>
                        {viewers?.list.length === 0 && <li className="p-2 text-xs text-white/70">{dt('Askush nuk e ka parë ende.')}</li>}
                        {viewers?.list.map((v) => (
                          <li key={v.id} className="flex items-center gap-2 p-1 text-sm">
                            <img loading="lazy" decoding="async" src={v.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(v.name)}`} alt="" className="h-7 w-7 rounded-full object-cover" />
                            <span className="truncate">{v.name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <button type="button" onClick={() => setShowViewers((v) => !v)} aria-expanded={showViewers}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-bold text-white">
                      <Eye className="h-4 w-4" aria-hidden="true" /> {viewers ? viewers.count : '…'} {dt('shikues')}
                    </button>
                  </>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-around px-2">
                      {STORY_QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          disabled={isReplying}
                          onClick={() => void sendReply(em)}
                          aria-label={`Reago me ${em}`}
                          className="rounded-full bg-black/35 px-2.5 py-1 text-lg transition hover:scale-125 hover:bg-black/60"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                    <form onSubmit={(e) => { e.preventDefault(); void sendReply(); }} className="flex items-center gap-2">
                      <input value={replyText} onChange={(e) => setReplyText(e.target.value.slice(0, 500))} placeholder={dt('Përgjigju…')} aria-label={dt('Përgjigju story-t')}
                        className="min-h-11 flex-1 rounded-full border border-white/40 bg-black/40 px-4 text-base text-white placeholder:text-white/60 outline-none focus:border-white" />
                      <button type="submit" disabled={isReplying || !replyText.trim()} aria-label={dt('Dërgo')}
                        className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600 text-white disabled:opacity-50"><Send className="h-4 w-4" aria-hidden="true" /></button>
                    </form>
                  </div>
                )}
              </div>
            )}
            <button type="button" onClick={() => goToStory(-1)} aria-label="Story e mëparshme" className="absolute inset-y-16 left-0 z-10 flex w-1/4 items-center justify-start pl-2 text-white/70 hover:text-white">
              <ChevronLeft className="h-7 w-7" />
            </button>
            <button type="button" onClick={() => goToStory(1)} aria-label="Story tjetër" className="absolute inset-y-16 right-0 z-10 flex w-1/4 items-center justify-end pr-2 text-white/70 hover:text-white">
              <ChevronRight className="h-7 w-7" />
            </button>
          </section>
        </div>
      )}
    </>
  );
}
