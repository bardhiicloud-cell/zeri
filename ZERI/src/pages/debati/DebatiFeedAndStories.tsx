import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart2,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  FileText,
  Flag,
  Globe,
  Heart,
  HelpCircle,
  History,
  Image as ImageIcon,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat2,
  Send,
  Share2,
  ShieldCheck,
  Smile,
  Tag,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { User } from '../../types';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import {
  addCommentApi,
  deleteCommentApi,
  deletePostApi,
  editPostApi,
  getPostRevisionsApi,
  PostApiError,
  setReactionApi,
  votePollApi,
  type PostRevisionItem,
} from '../../lib/forumPostsApi';
import { REPORT_TARGET_REASONS, reportTargetApi } from '../../lib/forumReportsApi';
import { ForumStories } from '../../components/forum/ForumStories';
import {
  cancelScheduledDebatiPost,
  createDebatiPost,
  DEBATI_CATEGORIES,
  DEBATI_REACTIONS,
  deleteDebatiDraft,
  fetchDebatiFeed,
  listDebatiDrafts,
  listScheduledDebatiPosts,
  recordPostView,
  saveDebatiDraft,
  scheduleDebatiPost,
  togglePostBookmark,
  togglePostLike,
  togglePostRepost,
  trackDebatiAdEvent,
  type DebatiCampaign,
  type DebatiDraft,
  type DebatiGroup,
  type DebatiIdentity,
  type DebatiPost,
  type DebatiScheduledPost,
} from '../../lib/debati/debatiClient';
import { DebatiAvatar, DebatiVerifiedTick, formatRelativeSq, SponsoredTag } from './DebatiBadge';
import { UniversalShareSheet, type UniversalSharePayload } from '../../components/UniversalShareSheet';
import {
  AudioAndMusicPicker,
  bakePhotoWithFilterAndRatio,
  PHOTO_FILTERS,
  PHOTO_RATIOS,
  PhotoQuickToolbar,
  type SelectedMusicTrack,
} from './DebatiMediaStudio';
import { extractYouTubeVideoId } from './DebatiReelsModule';

interface Props {
  currentUser: User | null;
  identity: DebatiIdentity | null;
  followedUserIds: string[];
  bookmarks: string[];
  groups: DebatiGroup[];
  activeAds: DebatiCampaign[];
  storiesEnabled: boolean;
  pollsEnabled: boolean;
  videosEnabled: boolean;
  savedOnlyMode?: boolean;
  onBookmarksChange: (next: string[]) => void;
  onOpenProfile: (uid: string) => void;
  onOpenGroup: (groupId: string) => void;
  onRequireAuth: () => void;
}

const FEED_TABS = [
  { id: 'for_you', label: 'Për Ty' },
  { id: 'following', label: 'Duke Ndjekur' },
  { id: 'latest', label: 'Më të Rejat' },
  { id: 'popular', label: 'Popullore' },
  { id: 'groups', label: 'Grupet' },
  { id: 'local', label: 'Komuna Ime' },
] as const;

export function DebatiFeedAndStories({
  currentUser,
  identity,
  followedUserIds,
  bookmarks,
  groups,
  activeAds,
  storiesEnabled,
  pollsEnabled,
  videosEnabled,
  savedOnlyMode = false,
  onBookmarksChange,
  onOpenProfile,
  onOpenGroup,
  onRequireAuth,
}: Props) {
  const [activeFilter, setActiveFilter] = useState<string>(savedOnlyMode ? 'saved' : 'for_you');
  const [posts, setPosts] = useState<DebatiPost[]>([]);
  const [loading, setLoading] = useState(true);

  // Composer state
  const [content, setContent] = useState(() => {
    try {
      return localStorage.getItem('debati_post_draft_v1') || '';
    } catch {
      return '';
    }
  });
  const [postType, setPostType] = useState<'text' | 'photo' | 'video' | 'link' | 'poll' | 'question' | 'discussion'>('text');
  const [category, setCategory] = useState<string>('Komunitete Lokale');
  const [municipality, setMunicipality] = useState<string>(identity?.municipality || 'Gjithë Kosova');
  const [locationAttached, setLocationAttached] = useState(false);
  const [showLocationPanel, setShowLocationPanel] = useState(false);
  const [showAudienceMenu, setShowAudienceMenu] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'followers' | 'group'>('public');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  const [photoFilter, setPhotoFilter] = useState<string>('none');
  const [photoRatio, setPhotoRatio] = useState<string>('auto');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [showYoutubeMusic, setShowYoutubeMusic] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [audioCredit, setAudioCredit] = useState('');
  const [selectedPostMusic, setSelectedPostMusic] = useState<SelectedMusicTrack | null>(null);
  const [playingPostAudioId, setPlayingPostAudioId] = useState<string | null>(null);
  const feedAudioRef = useRef<HTMLAudioElement | null>(null);
  const [copyrightDeclared, setCopyrightDeclared] = useState(true);
  const [showPollBuilder, setShowPollBuilder] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [quotePost, setQuotePost] = useState<DebatiPost | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [carouselIndexMap, setCarouselIndexMap] = useState<Record<string, number>>({});
  const [doubleTapPostId, setDoubleTapPostId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ urls: string[]; index: number } | null>(null);
  const [sharePayload, setSharePayload] = useState<UniversalSharePayload | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      else if (e.key === 'ArrowRight') setLightbox((lb) => (lb ? { ...lb, index: (lb.index + 1) % lb.urls.length } : null));
      else if (e.key === 'ArrowLeft') setLightbox((lb) => (lb ? { ...lb, index: (lb.index - 1 + lb.urls.length) % lb.urls.length } : null));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  useEffect(() => {
    const urls = mediaFiles.map((f) => URL.createObjectURL(f));
    setMediaPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [mediaFiles]);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  // Post interactions
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ postId: string; commentId: string; authorName: string } | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [reportModalPost, setReportModalPost] = useState<DebatiPost | null>(null);
  const [reportReason, setReportReason] = useState<string>('spam');
  const [reportDetails, setReportDetails] = useState('');

  // P1: Server-persisted Drafts, Scheduled Posts, and Revision History
  const [drafts, setDrafts] = useState<DebatiDraft[]>([]);
  const [scheduledPosts, setScheduledPosts] = useState<DebatiScheduledPost[]>([]);
  const [showDraftsPanel, setShowDraftsPanel] = useState(false);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [revisionModal, setRevisionModal] = useState<{
    postId: string;
    version: number;
    revisions: PostRevisionItem[];
    loading: boolean;
  } | null>(null);

  const imgInputRef = useRef<HTMLInputElement>(null);
  const vidInputRef = useRef<HTMLInputElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  // Persist post draft automatically so accidental navigation never loses typed thoughts
  useEffect(() => {
    try {
      if (content.trim()) {
        localStorage.setItem('debati_post_draft_v1', content);
      } else {
        localStorage.removeItem('debati_post_draft_v1');
      }
    } catch {
      // ignore storage quota errors
    }
  }, [content]);

  const focusPostComposer = useCallback(() => {
    window.setTimeout(() => {
      composerTextareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      composerTextareaRef.current?.focus();
    }, 60);
  }, []);

  useEffect(() => {
    setActiveFilter(savedOnlyMode ? 'saved' : 'for_you');
  }, [savedOnlyMode]);

  // Pre-fill composer from /lajme "Diskuto në Debati Qytetar" deep-link (?discuss=...&link=...&muni=...)
  // and auto-open shared post threads (?post=<postId>)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const discuss = params.get('discuss');
      const link = params.get('link');
      const muni = params.get('muni');
      const postId = params.get('post');
      const createKind = params.get('create');
      if (discuss) {
        setContent((prev) => prev || `Diskutim mbi lajmin: "${discuss}"\nÇfarë mendoni?`);
        if (link) setLinkUrl(link);
        if (muni && muni !== 'Gjithë Kosova') {
          setMunicipality(muni);
          setLocationAttached(true);
        }
        focusPostComposer();
      }
      if (createKind === 'post') {
        params.delete('create');
        const qs = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
        if (!identity) onRequireAuth();
        else focusPostComposer();
      }
      if (postId) {
        setOpenCommentsId(postId);
      }
    } catch {
      // ignore malformed URL params
    }
  }, [focusPostComposer, identity, onRequireAuth]);

  useEffect(() => {
    const onOpenEvt = (ev: Event) => {
      const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
      if (kind !== 'post') return;
      if (!identity) onRequireAuth();
      else focusPostComposer();
    };
    window.addEventListener('debati:open-composer', onOpenEvt);
    return () => window.removeEventListener('debati:open-composer', onOpenEvt);
  }, [focusPostComposer, identity, onRequireAuth]);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchDebatiFeed({ filter: activeFilter });
      setPosts(
        activeFilter === 'saved'
          ? list.filter((p) => bookmarks.includes(p.id))
          : list,
      );
    } finally {
      setLoading(false);
    }
  }, [activeFilter, bookmarks]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const loadDraftsAndScheduled = useCallback(async () => {
    if (!identity || savedOnlyMode) return;
    const [dList, sList] = await Promise.all([listDebatiDrafts(), listScheduledDebatiPosts()]);
    setDrafts(dList);
    setScheduledPosts(sList);
  }, [identity, savedOnlyMode]);

  useEffect(() => {
    void loadDraftsAndScheduled();
  }, [loadDraftsAndScheduled]);

  // Deduplicated view impressions
  useEffect(() => {
    if (!identity) return;
    posts.slice(0, 12).forEach((p) => {
      if (!viewedIdsRef.current.has(p.id)) {
        viewedIdsRef.current.add(p.id);
        void recordPostView(p.id);
      }
    });
  }, [posts, identity]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) {
      onRequireAuth();
      return;
    }
    if (!content.trim() && mediaFiles.length === 0 && !videoFile && !youtubeUrl.trim() && !showPollBuilder) {
      toast.error('Shkruani mendimin tuaj ose shtoni foto, video, YouTube apo sondazh.');
      return;
    }
    if (youtubeUrl.trim() && !extractYouTubeVideoId(youtubeUrl.trim())) {
      toast.error('Lidhja e YouTube nuk është e vlefshme (përdorni youtube.com ose youtu.be).');
      return;
    }
    if ((videoFile || audioCredit.trim()) && !copyrightDeclared) {
      toast.error('Konfirmoni deklaratën e të drejtave të autorit për videon/muzikën.');
      return;
    }
    setPublishing(true);
    try {
      const computedType = showPollBuilder
        ? 'poll'
        : videoFile
          ? 'video'
          : mediaFiles.length > 1
            ? 'multi_photo'
            : mediaFiles.length === 1
              ? 'photo'
              : linkUrl
                ? 'link'
                : quotePost
                  ? 'quote'
                  : postType;

      const processedPhotos =
        mediaFiles.length > 0
          ? await Promise.all(mediaFiles.map((f) => bakePhotoWithFilterAndRatio(f, photoFilter, photoRatio)))
          : [];

      await createDebatiPost({
        content,
        postType: computedType,
        category,
        municipality,
        visibility: selectedGroupId ? 'group' : visibility,
        groupId: selectedGroupId || null,
        mediaFiles: processedPhotos,
        videoFile,
        linkUrl: linkUrl.trim() || undefined,
        youtubeUrl: youtubeUrl.trim() || undefined,
        audioCredit: audioCredit.trim() || undefined,
        audioUrl: selectedPostMusic?.previewUrl || undefined,
        audioArtwork: selectedPostMusic?.artwork || undefined,
        audioStartSec: selectedPostMusic?.startSec ?? 0,
        copyrightDeclared,
        pollOptions: showPollBuilder ? pollOptions : undefined,
        pollQuestion: showPollBuilder ? pollQuestion : undefined,
        quotePostId: quotePost?.id ?? null,
        currentUser,
      });
      if (activeDraftId) {
        await deleteDebatiDraft(activeDraftId).catch(() => undefined);
        setActiveDraftId(null);
        void loadDraftsAndScheduled();
      }
      setContent('');
      try {
        localStorage.removeItem('debati_post_draft_v1');
      } catch {
        // ignore
      }
      setMediaFiles([]);
      setPhotoFilter('none');
      setPhotoRatio('auto');
      setVideoFile(null);
      setLinkUrl('');
      setShowYoutubeMusic(false);
      setYoutubeUrl('');
      setAudioCredit('');
      setSelectedPostMusic(null);
      setShowPollBuilder(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setQuotePost(null);
      toast.success('Postimi u publikua në Debatin Qytetar.');
      await loadFeed();
    } catch (err) {
      toast.error((err as Error)?.message || 'Publikimi dështoi.');
    } finally {
      setPublishing(false);
    }
  };

  const handleLike = async (post: DebatiPost) => {
    if (!identity) return onRequireAuth();
    const had = post.likes.includes(identity.uid);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likes: had ? p.likes.filter((u) => u !== identity.uid) : [...p.likes, identity.uid] }
          : p,
      ),
    );
    try {
      await togglePostLike(post.id);
    } catch (err) {
      toast.error((err as Error)?.message || 'Veprimi dështoi.');
      void loadFeed();
    }
  };

  const handleRepost = async (post: DebatiPost) => {
    if (!identity) return onRequireAuth();
    const had = post.reposts.includes(identity.uid);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, reposts: had ? p.reposts.filter((u) => u !== identity.uid) : [...p.reposts, identity.uid] }
          : p,
      ),
    );
    try {
      await togglePostRepost(post.id);
      toast.success(had ? 'Ripostimi u hoq.' : 'U ripostua në profilin tuaj.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Ripostimi dështoi.');
    }
  };

  const handleReaction = async (post: DebatiPost, reactionType: string) => {
    if (!identity) return onRequireAuth();
    setReactionPickerFor(null);
    try {
      const out = await setReactionApi(post.id, reactionType);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, reactions: out.reactions } : p)));
    } catch (err) {
      toast.error((err as Error)?.message || 'Reagimi dështoi.');
    }
  };

  const handleBookmark = async (postId: string) => {
    if (!identity) return onRequireAuth();
    const exists = bookmarks.includes(postId);
    const next = exists ? bookmarks.filter((id) => id !== postId) : [...bookmarks, postId];
    onBookmarksChange(next);
    await togglePostBookmark(postId, !exists, identity.uid);
    toast.success(exists ? 'U hoq nga të ruajturat.' : 'Postimi u ruajt.');
  };

  const handleVotePoll = async (postId: string, optionId: string) => {
    if (!identity) return onRequireAuth();
    try {
      const out = await votePollApi(postId, optionId);
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, poll: out.poll } : p)));
    } catch (err) {
      toast.error((err as Error)?.message || 'Votimi dështoi.');
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!identity) return onRequireAuth();
    if (!commentText.trim()) return;
    try {
      const parentId = replyTarget?.postId === postId ? replyTarget.commentId : undefined;
      await addCommentApi(postId, commentText.trim(), { parentId });
      setCommentText('');
      setReplyTarget(null);
      await loadFeed();
      toast.success('Komenti u publikua.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Komenti nuk u dërgua.');
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    try {
      await deleteCommentApi(postId, commentId);
      await loadFeed();
      toast.success('Komenti u fshi.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Fshirja dështoi.');
    }
  };

  const handleSaveDraft = async () => {
    if (!identity) return onRequireAuth();
    if (!content.trim() && !showPollBuilder) {
      toast.error('Shkruani përmbajtjen për ta ruajtur si draft.');
      return;
    }
    setSavingDraft(true);
    try {
      const saved = await saveDebatiDraft({
        id: activeDraftId,
        content: content.trim(),
        postType: showPollBuilder ? 'poll' : postType,
        category,
        municipality,
        visibility: selectedGroupId ? 'group' : visibility,
        groupId: selectedGroupId || null,
        poll: showPollBuilder ? { question: pollQuestion.trim(), options: pollOptions.map((o) => o.trim()).filter(Boolean) } : null,
      });
      setActiveDraftId(saved.id);
      await loadDraftsAndScheduled();
      toast.success('Drafti u ruajt në llogarinë tuaj.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Drafti nuk u ruajt.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSchedulePublish = async () => {
    if (!identity) return onRequireAuth();
    if (!content.trim()) {
      toast.error('Shkruani tekstin e postimit për ta planifikuar.');
      return;
    }
    const publishAtMs = Date.parse(scheduleDateTime);
    if (!Number.isFinite(publishAtMs) || publishAtMs < Date.now() + 5 * 60_000) {
      toast.error('Zgjidhni një kohë të paktën 5 minuta përpara.');
      return;
    }
    setPublishing(true);
    try {
      await scheduleDebatiPost({
        content: content.trim(),
        category,
        neighborhood: municipality !== 'Gjithë Kosova' ? municipality : '',
        followersOnly: visibility === 'followers',
        publishAtMs,
      });
      setContent('');
      setScheduleDateTime('');
      setShowSchedulePicker(false);
      await loadDraftsAndScheduled();
      toast.success('Postimi u planifikua me sukses.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Planifikimi dështoi.');
    } finally {
      setPublishing(false);
    }
  };

  const handleOpenRevisions = async (post: DebatiPost) => {
    if (!identity) return onRequireAuth();
    setRevisionModal({ postId: post.id, version: post.version ?? 1, revisions: [], loading: true });
    try {
      const res = await getPostRevisionsApi(post.id);
      setRevisionModal({ postId: post.id, version: res.version, revisions: res.revisions, loading: false });
    } catch (err) {
      setRevisionModal(null);
      toast.error((err as Error)?.message || 'Historiku i ndryshimeve nuk u ngarkua.');
    }
  };

  const handleSaveEdit = async (postId: string) => {
    if (!editingText.trim()) return;
    const currentPost = posts.find((p) => p.id === postId);
    try {
      const out = await editPostApi(postId, editingText.trim(), {
        expectedVersion: currentPost?.version,
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, content: out.content, editedAt: true, version: out.version, revisionCount: out.revisionCount }
            : p,
        ),
      );
      setEditingPostId(null);
      toast.success(`Postimi u përditësua (v${out.version}).`);
    } catch (err) {
      if (err instanceof PostApiError && err.status === 412) {
        toast.error(err.message);
        setEditingPostId(null);
        void loadFeed();
        return;
      }
      toast.error((err as Error)?.message || 'Ndryshimi dështoi.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deletePostApi(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast.success('Postimi u fshi (mund të rikthehet brenda 30 ditëve).');
    } catch (err) {
      toast.error((err as Error)?.message || 'Fshirja dështoi.');
    }
  };

  const handleSubmitReport = async () => {
    if (!reportModalPost || !identity) return;
    try {
      await reportTargetApi({
        kind: 'comment',
        targetId: reportModalPost.id,
        postId: reportModalPost.id,
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportModalPost(null);
      setReportDetails('');
      toast.success('Raportimi u dërgua te ekipi i moderimit të Debatit.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Raportimi dështoi.');
    }
  };

  const feedAds = activeAds.filter((a) => ['sponsored_post', 'sponsored_video', 'business_promo'].includes(a.format));

  return (
    <div className="space-y-4">
      {/* 24h Stories Carousel & Fullscreen Viewer */}
      {!savedOnlyMode && storiesEnabled && (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <ForumStories
            currentUser={currentUser}
            followedUserIds={followedUserIds}
            onRequireAuth={onRequireAuth}
            isActive={true}
          />
        </div>
      )}

      {/* Multi-Format Post Composer — Clean X / Threads Editorial Surface */}
      {!savedOnlyMode && (
        <form
          onSubmit={handlePublish}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex gap-3">
            <DebatiAvatar
              name={identity?.name || 'Qytetar'}
              src={identity?.avatar}
            />
            <div className="min-w-0 flex-1 space-y-3">
              {quotePost && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs dark:border-blue-500/30 dark:bg-blue-500/10">
                  <div>
                    <span className="font-semibold text-blue-700 dark:text-blue-300">
                      Duke cituar @{quotePost.authorUsername}:
                    </span>{' '}
                    <span className="text-slate-600 dark:text-slate-300">{quotePost.content.slice(0, 110)}</span>
                  </div>
                  <button type="button" onClick={() => setQuotePost(null)} className="text-slate-400 hover:text-slate-700">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <textarea
                ref={composerTextareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={2}
                placeholder={
                  postType === 'question'
                    ? 'Shtroni një pyetje për qytetarët dhe ekspertët...'
                    : 'Çfarë po ndodh në qytetin tënd? Ndaj mendim, foto, video ose sondazh...'
                }
                className="w-full resize-none border-0 bg-transparent px-1 py-1.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
              />

              {/* Live Visual Photo Previews + Filter & Ratio Editor */}
              {mediaPreviews.length > 0 && (
                <div className="space-y-2">
                  <PhotoQuickToolbar
                    filterId={photoFilter}
                    ratioId={photoRatio}
                    onFilterChange={setPhotoFilter}
                    onRatioChange={setPhotoRatio}
                  />
                  <div className={`grid gap-2 ${mediaPreviews.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {mediaPreviews.map((url, idx) => {
                      const fCls = PHOTO_FILTERS.find((f) => f.id === photoFilter)?.css ?? '';
                      const rCls = PHOTO_RATIOS.find((r) => r.id === photoRatio)?.cls ?? 'max-h-72 object-cover';
                      return (
                        <div key={url} className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
                          <img src={url} alt="Parapamje" className={`w-full ${rCls} ${fCls}`} />
                          <button
                            type="button"
                            onClick={() => setMediaFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Live Visual Video Preview */}
              {videoPreviewUrl && (
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-black dark:border-slate-800">
                  <video src={videoPreviewUrl} controls className="max-h-64 w-full" />
                  <button
                    type="button"
                    onClick={() => setVideoFile(null)}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {showYoutubeMusic && (mediaFiles.length > 0 || Boolean(videoFile)) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
                      <Music2 className="h-4 w-4 text-blue-600" /> Muzikë &amp; Tinguj në Sfond
                    </span>
                    <button type="button" onClick={() => setShowYoutubeMusic(false)} className="text-slate-400 hover:text-slate-600">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <AudioAndMusicPicker
                    audioCredit={audioCredit}
                    onAudioCreditChange={setAudioCredit}
                    onMusicTrackSelected={setSelectedPostMusic}
                    showYoutubeTab={false}
                  />
                  <label className="flex items-center gap-2 px-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={copyrightDeclared}
                      onChange={(e) => setCopyrightDeclared(e.target.checked)}
                      className="accent-blue-600"
                    />
                    <span>Konfirmoj respektimin e të drejtave të autorit për audion/videon.</span>
                  </label>
                </div>
              )}

              {showPollBuilder && pollsEnabled && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Ndërtuesi i Sondazhit</span>
                    <button
                      type="button"
                      onClick={() => setShowPollBuilder(false)}
                      className="text-xs text-slate-400 hover:text-slate-600"
                    >
                      Hiq
                    </button>
                  </div>
                  <input
                    type="text"
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="Pyetja e sondazhit (opsionale nëse e shkruat sipër)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  {pollOptions.map((opt, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setPollOptions((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                      }
                      placeholder={`Opsioni ${idx + 1}`}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  ))}
                  {pollOptions.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Shto opsion
                    </button>
                  )}
                </div>
              )}

              {/* Clean X / Threads Audience Pill + Optional Attached Location/Topic Chips */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowAudienceMenu((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-blue-50/80 px-3 py-1 text-[11.5px] font-bold text-blue-700 transition hover:bg-blue-100 dark:bg-blue-500/15 dark:text-sky-300 dark:hover:bg-blue-500/25"
                  >
                    {visibility === 'public' && !selectedGroupId && <Globe className="h-3.5 w-3.5" />}
                    {visibility === 'followers' && !selectedGroupId && <Users className="h-3.5 w-3.5" />}
                    {selectedGroupId && <Lock className="h-3.5 w-3.5" />}
                    <span>
                      {selectedGroupId
                        ? `Grup: ${groups.find((g) => g.id === selectedGroupId)?.name || 'Komunitet'}`
                        : visibility === 'followers'
                          ? 'Vetëm ndjekësit'
                          : 'Publike · Të gjithë'}
                    </span>
                    <ChevronDown className="h-3 w-3 opacity-75" />
                  </button>

                  {showAudienceMenu && (
                    <div className="absolute left-0 top-full z-30 mt-1.5 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                      <div className="px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        Kush mund ta shohë postimin?
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroupId('');
                          setVisibility('public');
                          setShowAudienceMenu(false);
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-2">
                          <Globe className="h-4 w-4 text-blue-600" />
                          <span>
                            <span className="block font-bold text-slate-900 dark:text-white">Publike</span>
                            <span className="block text-[10px] text-slate-500">Çdokush në Debatin Qytetar</span>
                          </span>
                        </span>
                        {visibility === 'public' && !selectedGroupId && <Check className="h-4 w-4 text-blue-600" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroupId('');
                          setVisibility('followers');
                          setShowAudienceMenu(false);
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-emerald-600" />
                          <span>
                            <span className="block font-bold text-slate-900 dark:text-white">Vetëm Ndjekësit</span>
                            <span className="block text-[10px] text-slate-500">Vetëm personat që të ndjekin</span>
                          </span>
                        </span>
                        {visibility === 'followers' && !selectedGroupId && <Check className="h-4 w-4 text-blue-600" />}
                      </button>

                      {groups.length > 0 && (
                        <>
                          <div className="mt-1 border-t border-slate-100 px-2.5 pb-1 pt-2 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:border-slate-800">
                            Ose publiko në Grup
                          </div>
                          <div className="max-h-36 overflow-y-auto">
                            {groups.map((g) => (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => {
                                  setSelectedGroupId(g.id);
                                  setVisibility('group');
                                  setShowAudienceMenu(false);
                                }}
                                className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <span className="truncate">{g.name}</span>
                                {selectedGroupId === g.id && <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" />}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {locationAttached && municipality !== 'Gjithë Kosova' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <MapPin className="h-3 w-3 text-rose-500" />
                    <span>{municipality}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setLocationAttached(false);
                        setMunicipality('Gjithë Kosova');
                      }}
                      className="ml-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {category !== 'Komunitete Lokale' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Tag className="h-3 w-3 text-blue-500" />
                    <span>{category}</span>
                    <button
                      type="button"
                      onClick={() => setCategory('Komunitete Lokale')}
                      className="ml-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>

              {/* Optional Collapsible Location & Topic Panel (Only Shown When Tapped) */}
              {showLocationPanel && (
                <div className="grid gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs sm:grid-cols-2 dark:border-slate-700 dark:bg-slate-950/60">
                  <div>
                    <label className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      Shto Lokacion (Opsionale)
                    </label>
                    <select
                      value={municipality}
                      onChange={(e) => {
                        setMunicipality(e.target.value);
                        setLocationAttached(e.target.value !== 'Gjithë Kosova');
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="Gjithë Kosova">Pa lokacion specifik</option>
                      {KOSOVO_MUNICIPALITIES.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      Tema e Postimit (Opsionale)
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {DEBATI_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1">
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []);
                      const valid = picked.filter((f) => {
                        const mime = (f.type || '').split(';')[0].trim().toLowerCase();
                        if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) {
                          toast.error(`Formati i "${f.name}" nuk mbështetet (përdorni JPG, PNG, WebP ose GIF).`);
                          return false;
                        }
                        if (f.size > 10 * 1024 * 1024) {
                          toast.error(`"${f.name}" tejkalon kufirin 10 MB.`);
                          return false;
                        }
                        return true;
                      });
                      setMediaFiles((prev) => [...prev, ...valid].slice(0, 6));
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ImageIcon className="h-4 w-4 text-blue-600" /> Foto
                  </button>

                  {videosEnabled && (
                    <>
                      <input
                        ref={vidInputRef}
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          if (f) {
                            const mime = (f.type || '').split(';')[0].trim().toLowerCase();
                            if (!/^video\/(mp4|webm|quicktime)$/.test(mime)) {
                              toast.error('Formati i videos nuk mbështetet (përdorni MP4, WebM ose MOV).');
                              e.target.value = '';
                              return;
                            }
                            if (f.size > 50 * 1024 * 1024) {
                              toast.error('Videoja tejkalon kufirin prej 50 MB.');
                              e.target.value = '';
                              return;
                            }
                          }
                          setVideoFile(f);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => vidInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Video className="h-4 w-4 text-indigo-600" /> Video
                      </button>
                    </>
                  )}

                  {pollsEnabled && (
                    <button
                      type="button"
                      onClick={() => setShowPollBuilder((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        showPollBuilder
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <BarChart2 className="h-4 w-4 text-emerald-600" /> Sondazh
                    </button>
                  )}

                  {(mediaFiles.length > 0 || Boolean(videoFile)) && (
                    <button
                      type="button"
                      onClick={() => setShowYoutubeMusic((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        showYoutubeMusic
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Music2 className="h-4 w-4 text-blue-600" /> Shto Muzikë
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowLocationPanel((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      showLocationPanel || locationAttached
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MapPin className="h-4 w-4 text-rose-500" /> Lokacion
                  </button>

                  <button
                    type="button"
                    onClick={() => setPostType((t) => (t === 'question' ? 'text' : 'question'))}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      postType === 'question'
                        ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <HelpCircle className="h-4 w-4 text-amber-600" /> Pyetje
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSchedulePicker((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      showSchedulePicker
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Clock className="h-4 w-4 text-indigo-600" /> Planifiko
                  </button>

                  {(drafts.length > 0 || scheduledPosts.length > 0) && (
                    <button
                      type="button"
                      onClick={() => setShowDraftsPanel((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                        showDraftsPanel
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" /> Drafte ({drafts.length + scheduledPosts.length})
                    </button>
                  )}
                </div>

                {/* X-style Live Character Progress Ring + Draft + Publish */}
                <div className="flex items-center gap-2">
                  {content.length > 0 && (
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <svg className="h-5 w-5 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
                        <circle
                          cx="12"
                          cy="12"
                          r="9"
                          fill="none"
                          stroke={content.length > 1800 ? '#f43f5e' : content.length > 1400 ? '#f59e0b' : '#2563eb'}
                          strokeWidth="2.5"
                          strokeDasharray={56.5}
                          strokeDashoffset={Math.max(0, 56.5 - (Math.min(content.length, 2000) / 2000) * 56.5)}
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>{2000 - content.length}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    disabled={savingDraft || publishing}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {savingDraft ? 'Duke ruajtur...' : 'Ruaj Draft'}
                  </button>
                  <button
                    type="submit"
                    disabled={publishing}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {publishing ? 'Duke publikuar...' : 'Publiko'}
                  </button>
                </div>
              </div>

              {/* P1: Schedule Picker Panel */}
              {showSchedulePicker && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  <div className="flex flex-wrap items-center gap-2">
                    <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Data & ora e publikimit:</span>
                    <input
                      type="datetime-local"
                      value={scheduleDateTime}
                      onChange={(e) => setScheduleDateTime(e.target.value)}
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSchedulePublish()}
                    disabled={publishing || !scheduleDateTime}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Clock className="h-3.5 w-3.5" /> Planifiko Postimin
                  </button>
                </div>
              )}

              {/* P1: Server-Persisted Drafts & Scheduled Queue Drawer */}
              {showDraftsPanel && (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                  {drafts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Draftet e Ruajtura ({drafts.length})
                      </div>
                      {drafts.map((d) => (
                        <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              setContent(d.content);
                              setCategory(d.category || 'Komunitete Lokale');
                              setMunicipality(d.municipality || 'Gjithë Kosova');
                              setVisibility(d.visibility || 'public');
                              setSelectedGroupId(d.groupId || '');
                              setActiveDraftId(d.id);
                              setShowDraftsPanel(false);
                              toast.success('Drafti u ngarkua në editor.');
                            }}
                            className="min-w-0 flex-1 truncate text-left font-medium text-slate-800 hover:text-blue-600 dark:text-slate-200"
                          >
                            {d.content || '(Draft me sondazh/media)'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteDebatiDraft(d.id);
                              if (activeDraftId === d.id) setActiveDraftId(null);
                              await loadDraftsAndScheduled();
                              toast.success('Drafti u fshi.');
                            }}
                            className="text-slate-400 hover:text-rose-600"
                            title="Fshi draftin"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {scheduledPosts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                        Të Planifikuara ({scheduledPosts.length})
                      </div>
                      {scheduledPosts.map((sp) => (
                        <div key={sp.id} className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200/70 bg-white px-2.5 py-2 dark:border-indigo-500/20 dark:bg-slate-900">
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium text-slate-800 dark:text-slate-200">{sp.content}</div>
                            <div className="text-[10.5px] text-indigo-600 dark:text-indigo-300">
                              Publikohet: {new Date(sp.publishAtMs).toLocaleString('sq-AL')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await cancelScheduledDebatiPost(sp.id);
                              await loadDraftsAndScheduled();
                              toast.success('Postimi i planifikuar u anulua.');
                            }}
                            className="text-slate-400 hover:text-rose-600"
                            title="Anulo planifikimin"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* X / Threads Style Underline Feed Filter Bar */}
      {!savedOnlyMode ? (
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-slate-200/90 bg-white px-2 pt-1 rounded-t-2xl dark:border-slate-800 dark:bg-slate-900">
          {FEED_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`relative shrink-0 px-4 py-3 text-[13px] font-semibold transition ${
                activeFilter === tab.id
                  ? 'text-slate-950 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
              {activeFilter === tab.id && (
                <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-blue-600" />
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Postimet e Ruajtura</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Koleksioni juaj privat i diskutimeve, sondazheve dhe analizave në Debatin Qytetar.
          </p>
        </div>
      )}

      {/* Live Trending Hashtags Strip (Computed strictly from real active posts) */}
      {!savedOnlyMode && (() => {
        const counts = new Map<string, number>();
        posts.forEach((p) => {
          const inlineTags = (p.content || '').match(/#[\p{L}\p{N}_]{2,30}/gu) || [];
          const allTags = new Set([
            ...(p.hashtags || []),
            ...inlineTags.map((t) => t.slice(1).toLowerCase()),
          ]);
          allTags.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
        });
        const topTags = Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6);
        if (topTags.length === 0) return null;
        return (
          <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
            <span className="shrink-0 text-[11px] font-bold text-slate-400">Aktuale:</span>
            {topTags.map(([tag, count]) => (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveHashtag(activeHashtag === tag ? null : tag)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                  activeHashtag === tag
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                #{tag} <span className="opacity-60">({count})</span>
              </button>
            ))}
          </div>
        );
      })()}

      {/* Active Hashtag Chip */}
      {activeHashtag && (
        <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300">
          <span>Duke filtruar sipas #{activeHashtag}</span>
          <button type="button" onClick={() => setActiveHashtag(null)} className="hover:underline">
            Hiq filtrin ×
          </button>
        </div>
      )}

      {/* Feed Stream */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-44 animate-pulse rounded-2xl border border-slate-200/70 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : (activeHashtag ? posts.filter((p) => p.hashtags?.includes(activeHashtag)) : posts).length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <MessageCircle className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-[15px] font-bold text-slate-900 dark:text-white">
            {savedOnlyMode ? 'Ende nuk keni ruajtur asnjë postim' : 'Bëhuni zëri i parë në këtë rrjedhë'}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Ndani një foto ose video me muzikë në sfond, apo hapni një sondazh qytetar.
          </p>
          {!savedOnlyMode && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-white dark:text-slate-900"
              >
                <ImageIcon className="h-3.5 w-3.5" /> Publiko Foto
              </button>
              {videosEnabled && (
                <button
                  type="button"
                  onClick={() => vidInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Video className="h-3.5 w-3.5 text-indigo-600" /> Publiko Video
                </button>
              )}
              {pollsEnabled && (
                <button
                  type="button"
                  onClick={() => setShowPollBuilder(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <BarChart2 className="h-3.5 w-3.5 text-emerald-600" /> Hap Sondazh
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {(activeHashtag ? posts.filter((p) => p.hashtags?.includes(activeHashtag)) : posts).map((post, idx) => {
            const isLiked = Boolean(identity && post.likes.includes(identity.uid));
            const isReposted = Boolean(identity && post.reposts.includes(identity.uid));
            const isBookmarked = bookmarks.includes(post.id);
            const isMine = identity?.uid === post.authorId;
            const totalReactions = Object.values(post.reactions ?? {}).reduce(
              (acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0),
              0,
            );
            const injectedAd = idx === 2 && feedAds.length > 0 ? feedAds[0] : null;

            return (
              <React.Fragment key={post.id}>
                <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition [content-visibility:auto] hover:border-slate-300/90 dark:border-slate-800 dark:bg-slate-900">
                  {/* Post Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => onOpenProfile(post.authorId)}>
                        <DebatiAvatar name={post.authorName} src={post.authorAvatar} />
                      </button>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenProfile(post.authorId)}
                            className="text-sm font-bold text-slate-900 hover:underline dark:text-white"
                          >
                            {post.authorName}
                          </button>
                          {post.authorVerified && <DebatiVerifiedTick size={15} />}
                          <span className="text-xs text-slate-400">@{post.authorUsername}</span>
                          <span className="text-xs text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-xs text-slate-500">{formatRelativeSq(post.createdAtMs)}</span>
                          {(post.editedAt || (post.revisionCount ?? 0) > 0) && (
                            <button
                              type="button"
                              onClick={() => void handleOpenRevisions(post)}
                              title="Shiko historikun e ndryshimeve"
                              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              <History className="h-3 w-3" />
                              <span>i redaktuar{post.version && post.version > 1 ? ` · v${post.version}` : ''}</span>
                            </button>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium dark:bg-slate-800">
                            {post.category}
                          </span>
                          <span>· {post.municipality}</span>
                          {post.groupId && post.groupName && (
                            <button
                              type="button"
                              onClick={() => onOpenGroup(post.groupId!)}
                              className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700 hover:underline dark:bg-blue-500/15 dark:text-blue-300"
                            >
                              <Users className="h-3 w-3" /> {post.groupName}
                            </button>
                          )}
                          {post.visibility === 'followers' ? (
                            <Lock className="h-3 w-3 text-slate-400" />
                          ) : (
                            <Globe className="h-3 w-3 text-slate-400" />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {isMine ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPostId(post.id);
                              setEditingText(post.content);
                            }}
                            title="Redakto"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(post.id)}
                            title="Fshi"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReportModalPost(post)}
                          title="Raporto përmbajtjen"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                        >
                          <Flag className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Question Badge */}
                  {post.postType === 'question' && (
                    <div className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                      <HelpCircle className="h-3.5 w-3.5" /> Pyetje për Komunitetin
                    </div>
                  )}

                  {/* Post Content or Inline Editor */}
                  {editingPostId === post.id ? (
                    <div className="mt-3 space-y-2">
                      <textarea
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        rows={3}
                        className="w-full rounded-xl border border-blue-400 bg-slate-50 p-2.5 text-sm dark:bg-slate-950"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingPostId(null)}
                          className="rounded-lg px-3 py-1 text-xs font-medium text-slate-600"
                        >
                          Anulo
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(post.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white"
                        >
                          <Check className="h-3.5 w-3.5" /> Ruaj
                        </button>
                      </div>
                    </div>
                  ) : (
                    post.content && (
                      <div className="mt-3 space-y-2">
                        <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
                          {post.content.split(/(#[\p{L}\p{N}_]{2,30}|@[a-zA-Z0-9_.]{2,30})/gu).map((part, i) => {
                            if (part.startsWith('#')) {
                              const cleanTag = part.slice(1).toLowerCase();
                              return (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() => setActiveHashtag(cleanTag)}
                                  className="font-semibold text-blue-600 hover:underline dark:text-sky-400"
                                >
                                  {part}
                                </button>
                              );
                            }
                            if (part.startsWith('@')) {
                              return (
                                <span
                                  key={i}
                                  className="font-semibold text-blue-700 dark:text-sky-300"
                                >
                                  {part}
                                </span>
                              );
                            }
                            return <React.Fragment key={i}>{part}</React.Fragment>;
                          })}
                        </p>
                        {post.hashtags && post.hashtags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {post.hashtags.map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => setActiveHashtag(tag)}
                                className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-sky-300"
                              >
                                #{tag}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  )}

                  {/* Quoted Post Snapshot */}
                  {post.quoteSnapshot && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        {post.quoteSnapshot.authorName}
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-400">{post.quoteSnapshot.content}</p>
                    </div>
                  )}

                  {/* Instagram-Style Multi-Photo Carousel + Double-Tap Heart */}
                  {post.mediaUrls && post.mediaUrls.length > 0 && (() => {
                    const total = post.mediaUrls.length;
                    const idx = Math.min(total - 1, carouselIndexMap[post.id] ?? 0);
                    return (
                      <div
                        className="relative mt-3 overflow-hidden rounded-2xl border border-slate-200/70 bg-black dark:border-slate-800 select-none"
                        onDoubleClick={() => {
                          setDoubleTapPostId(post.id);
                          window.setTimeout(() => setDoubleTapPostId((prev) => (prev === post.id ? null : prev)), 700);
                          if (!isLiked) void handleLike(post);
                        }}
                      >
                        <img
                          key={`${post.id}-img-${idx}`}
                          src={post.mediaUrls[idx]}
                          alt="Media e postimit"
                          loading="lazy"
                          onClick={() => setLightbox({ urls: post.mediaUrls, index: idx })}
                          className="max-h-[460px] w-full cursor-zoom-in object-cover"
                        />

                        {doubleTapPostId === post.id && (
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <Heart className="h-24 w-24 animate-ping fill-rose-500 text-rose-500 drop-shadow-xl" />
                          </div>
                        )}

                        {total > 1 && (
                          <>
                            <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-black text-white backdrop-blur-xs">
                              {idx + 1} / {total}
                            </span>
                            {idx > 0 && (
                              <button
                                type="button"
                                aria-label="Fotoja e mëparshme"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCarouselIndexMap((m) => ({ ...m, [post.id]: Math.max(0, idx - 1) }));
                                }}
                                className="absolute left-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs hover:bg-black/80"
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                            )}
                            {idx < total - 1 && (
                              <button
                                type="button"
                                aria-label="Fotoja tjetër"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCarouselIndexMap((m) => ({ ...m, [post.id]: Math.min(total - 1, idx + 1) }));
                                }}
                                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs hover:bg-black/80"
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            )}
                            <div className="absolute inset-x-0 bottom-2.5 flex items-center justify-center gap-1.5">
                              {post.mediaUrls.map((_, dotIdx) => (
                                <button
                                  key={`${post.id}-dot-${dotIdx}`}
                                  type="button"
                                  aria-label={`Shko te fotoja ${dotIdx + 1}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCarouselIndexMap((m) => ({ ...m, [post.id]: dotIdx }));
                                  }}
                                  className={`h-1.5 rounded-full transition-all ${
                                    dotIdx === idx ? 'w-4 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80'
                                  }`}
                                />
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {/* Video Player */}
                  {post.videoUrl && (
                    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                      <video src={post.videoUrl} controls preload="metadata" className="max-h-96 w-full bg-black" />
                    </div>
                  )}

                  {/* Official Privacy-Enhanced YouTube Player */}
                  {post.youtubeUrl && extractYouTubeVideoId(post.youtubeUrl) && (
                    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-black dark:border-slate-800">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${extractYouTubeVideoId(post.youtubeUrl)}`}
                        title="Video nga YouTube"
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="aspect-video w-full"
                      />
                    </div>
                  )}

                  {/* Interactive TikTok / Instagram Background Music Pill */}
                  {post.audioCredit && (
                    <div className="mt-2.5 flex items-center gap-2">
                      {post.audioUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (playingPostAudioId === post.id) {
                              feedAudioRef.current?.pause();
                              setPlayingPostAudioId(null);
                              return;
                            }
                            feedAudioRef.current?.pause();
                            const audio = new Audio(post.audioUrl!);
                            audio.currentTime = post.audioStartSec || 0;
                            audio.onended = () => setPlayingPostAudioId(null);
                            feedAudioRef.current = audio;
                            setPlayingPostAudioId(post.id);
                            void audio.play().catch(() => setPlayingPostAudioId(null));
                          }}
                          className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                            playingPostAudioId === post.id
                              ? 'border-blue-500 bg-blue-600 text-white shadow-xs'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {post.audioArtwork ? (
                            <img src={post.audioArtwork} alt="" className="h-4 w-4 shrink-0 rounded-full object-cover" />
                          ) : (
                            <Music2 className="h-3.5 w-3.5 shrink-0 text-current" />
                          )}
                          {playingPostAudioId === post.id ? (
                            <Pause className="h-3 w-3 shrink-0" />
                          ) : (
                            <Play className="h-3 w-3 shrink-0" />
                          )}
                          <span className="truncate">{post.audioCredit}</span>
                          {post.copyrightDeclared && (
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          )}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          <Music2 className="h-3.5 w-3.5 text-blue-600" />
                          <span>{post.audioCredit}</span>
                          {post.copyrightDeclared && (
                            <span title="Të drejtat e autorit të deklaruara">
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* External Link Card */}
                  {post.linkUrl && (
                    <a
                      href={post.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-blue-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-sky-400"
                    >
                      <Link2 className="h-4 w-4 shrink-0" />
                      <span className="truncate">{post.linkUrl}</span>
                    </a>
                  )}

                  {/* Interactive Poll */}
                  {post.poll && (
                    <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex items-center justify-between gap-2">
                        {post.poll.question && (
                          <div className="text-xs font-bold text-slate-900 dark:text-white">{post.poll.question}</div>
                        )}
                        {(post.pollLocked || (post.poll.totalVotes ?? 0) > 0) && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Lock className="h-2.5 w-2.5" /> Opsionet e kyçura
                          </span>
                        )}
                      </div>
                      {post.poll.options.map((opt) => {
                        const total = post.poll?.totalVotes || 0;
                        const pct = total > 0 ? Math.round((opt.votes.length / total) * 100) : 0;
                        const votedThis = Boolean(identity && opt.votes.includes(identity.uid));
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void handleVotePoll(post.id, opt.id)}
                            className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition ${
                              votedThis
                                ? 'border-blue-500 bg-blue-50/70 font-semibold dark:bg-blue-500/15'
                                : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900'
                            }`}
                          >
                            <div
                              className="absolute inset-y-0 left-0 bg-blue-500/15 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between">
                              <span>{opt.text}</span>
                              <span className="font-semibold text-slate-600 dark:text-slate-300">{pct}%</span>
                            </div>
                          </button>
                        );
                      })}
                      <div className="text-[11px] text-slate-500">
                        {post.poll.totalVotes} vota · Opinion komunitar vullnetar
                      </div>
                    </div>
                  )}

                  {/* Reaction Summary */}
                  {totalReactions > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      {DEBATI_REACTIONS.map((r) => {
                        const count = post.reactions?.[r.id]?.length ?? 0;
                        if (!count) return null;
                        return (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800"
                          >
                            {r.emoji} {count}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Engagement Bar */}
                  <div className="relative mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleLike(post)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
                          isLiked
                            ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
                        <span>{post.likes.length}</span>
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setReactionPickerFor((cur) => (cur === post.id ? null : post.id))}
                          title="Reago"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Smile className="h-4 w-4" />
                        </button>
                        {reactionPickerFor === post.id && (
                          <div className="absolute bottom-9 left-0 z-20 flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                            {DEBATI_REACTIONS.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => void handleReaction(post, r.id)}
                                title={r.label}
                                className="text-base transition hover:scale-125"
                              >
                                {r.emoji}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setOpenCommentsId((cur) => (cur === post.id ? null : post.id))}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span>{post.comments.length}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleRepost(post)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium ${
                          isReposted
                            ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Repeat2 className="h-4 w-4" />
                        <span>{post.reposts.length}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setQuotePost(post);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="hidden rounded-lg px-2 py-1.5 font-medium hover:bg-slate-100 sm:inline-flex dark:hover:bg-slate-800"
                      >
                        Cito
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400">
                        <Eye className="h-3.5 w-3.5" /> {post.viewCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleBookmark(post.id)}
                        title="Ruaj postimin"
                        className={`rounded-lg p-1.5 ${
                          isBookmarked ? 'text-blue-600 dark:text-sky-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Bookmark className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSharePayload({
                            title: post.content?.slice(0, 80) || `Postim nga ${post.authorName}`,
                            text: post.content?.slice(0, 200),
                            url: `${window.location.origin}/debati?post=${post.id}`,
                          })
                        }
                        title="Shpërndaj"
                        className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Share2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Nested Comment Thread */}
                  {openCommentsId === post.id && (
                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                      {replyTarget?.postId === post.id && (
                        <div className="flex items-center justify-between rounded-lg bg-blue-50 px-2.5 py-1 text-xs text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                          <span>Duke iu përgjigjur {replyTarget.authorName}</span>
                          <button type="button" onClick={() => setReplyTarget(null)}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAddComment(post.id);
                            }
                          }}
                          placeholder="Shkruani një koment qytetar..."
                          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddComment(post.id)}
                          className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Dërgo
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {post.comments.map((c) => (
                          <div key={c.id} className="rounded-xl bg-slate-50/80 p-2.5 text-xs dark:bg-slate-950/60">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                                <span>{c.authorName}</span>
                                <span className="text-[11px] font-normal text-slate-400">
                                  {formatRelativeSq(c.createdAt)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReplyTarget({ postId: post.id, commentId: c.id, authorName: c.authorName })
                                  }
                                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                                >
                                  Përgjigju
                                </button>
                                {identity?.uid === c.authorId && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteComment(post.id, c.id)}
                                    className="text-[11px] text-rose-500 hover:underline"
                                  >
                                    Fshi
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="mt-1 text-slate-700 dark:text-slate-300">{c.content}</p>

                            {/* Nested Replies */}
                            {Array.isArray(c.replies) && c.replies.length > 0 && (
                              <div className="mt-2 space-y-1.5 border-l-2 border-blue-200 pl-3 dark:border-slate-700">
                                {c.replies.map((r) => (
                                  <div key={r.id} className="rounded-lg bg-white p-2 dark:bg-slate-900">
                                    <div className="flex items-center justify-between">
                                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                                        {r.authorName}
                                      </span>
                                      {identity?.uid === r.authorId && (
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteComment(post.id, r.id)}
                                          className="text-[11px] text-rose-500 hover:underline"
                                        >
                                          Fshi
                                        </button>
                                      )}
                                    </div>
                                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{r.content}</p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>

                {/* Native Sponsored Feed Card (Only when approved campaign exists) */}
                {injectedAd && (
                  <div
                    onMouseEnter={() => void trackDebatiAdEvent(injectedAd.id, 'impression')}
                    className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-white to-amber-50/30 p-4 shadow-2xs dark:border-amber-500/20 dark:from-slate-900 dark:to-amber-950/10"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {injectedAd.businessName}
                      </span>
                      <SponsoredTag />
                    </div>
                    <h4 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">{injectedAd.headline}</h4>
                    {injectedAd.description && (
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{injectedAd.description}</p>
                    )}
                    {injectedAd.mediaUrl && (
                      <img
                        src={injectedAd.mediaUrl}
                        alt={injectedAd.headline}
                        loading="lazy"
                        className="mt-3 max-h-72 w-full rounded-xl object-cover"
                      />
                    )}
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">{injectedAd.municipality}</span>
                      <a
                        href={injectedAd.destinationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => void trackDebatiAdEvent(injectedAd.id, 'click')}
                        className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-white dark:text-slate-900"
                      >
                        Vizito Oferten →
                      </a>
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Content Report Modal */}
      {reportModalPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Raporto përmbajtjen</h3>
              <button type="button" onClick={() => setReportModalPost(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Raportimi shqyrtohet nga moderatorët e Debatit Qytetar.
            </p>
            <div className="mt-3 space-y-2">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {REPORT_TARGET_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                placeholder="Shpjegim shtesë (opsionale)..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModalPost(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-600"
              >
                Anulo
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitReport()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Dërgo Raportimin
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Fullscreen Photo Gallery Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Galeria e fotografive"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/95 p-4 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Mbyll galerinë"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          {lightbox.urls.length > 1 && (
            <>
              <span className="absolute left-4 top-4 rounded-full bg-white/15 px-3 py-1 text-xs font-black text-white">
                {lightbox.index + 1} / {lightbox.urls.length}
              </span>
              <button
                type="button"
                aria-label="Fotoja e mëparshme"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((lb) => (lb ? { ...lb, index: (lb.index - 1 + lb.urls.length) % lb.urls.length } : null));
                }}
                className="absolute left-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label="Fotoja tjetër"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((lb) => (lb ? { ...lb, index: (lb.index + 1) % lb.urls.length } : null));
                }}
                className="absolute right-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}
          <img
            src={lightbox.urls[lightbox.index]}
            alt="Pamje e plotë"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* P1: Transparent Revision History Modal */}
      {revisionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setRevisionModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Historiku i Ndryshimeve (v{revisionModal.version})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRevisionModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-80 space-y-2.5 overflow-y-auto text-xs">
              {revisionModal.loading ? (
                <p className="py-6 text-center text-slate-500">Duke ngarkuar historikun...</p>
              ) : revisionModal.revisions.length === 0 ? (
                <p className="py-6 text-center text-slate-500">Nuk ka versione të mëparshme të regjistruara.</p>
              ) : (
                revisionModal.revisions.map((rev) => (
                  <div
                    key={`${rev.version}-${rev.editedAtIso}`}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>Versioni v{rev.version}</span>
                      <span>{new Date(rev.editedAtIso).toLocaleString('sq-AL')}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-slate-800 dark:text-slate-200">{rev.content}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <UniversalShareSheet
        open={Boolean(sharePayload)}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
      />
    </div>
  );
}
