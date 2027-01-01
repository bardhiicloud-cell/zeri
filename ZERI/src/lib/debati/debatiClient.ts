/**
 * DEBATI QYTETAR — Typed Frontend Client & Unified Zëri Identity Adapter
 *
 * Calls the authoritative Express API (`/api/v1/debati/*` & `/api/v1/forum/*`)
 * whenever reachable, and gracefully falls back to live Firestore queries when
 * running Vite standalone (`localhost:3002`) without the Express API daemon.
 */
import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { authHeaders } from '../apiAuth';
import { auth, db, uploadFileToStorage } from '../firebase';
import type { User } from '../../types';

/* ───────────────────────── Domain Types ───────────────────────── */

export type DebatiAdminRole =
  | 'super_admin'
  | 'admin'
  | 'moderator'
  | 'group_moderator'
  | 'ads_manager'
  | 'analytics_viewer'
  | 'support_agent';

export interface DebatiFeatureFlags {
  stories: boolean;
  liveStreaming: boolean;
  groupCreation: boolean;
  privateMessaging: boolean;
  polls: boolean;
  advertising: boolean;
  events: boolean;
  publicProfiles: boolean;
  videoUploads: boolean;
  maintenanceMode: boolean;
}

export const DEFAULT_CLIENT_FLAGS: DebatiFeatureFlags = {
  stories: true,
  liveStreaming: false,
  groupCreation: true,
  privateMessaging: true,
  polls: true,
  advertising: true,
  events: true,
  publicProfiles: true,
  videoUploads: true,
  maintenanceMode: false,
};

export interface DebatiIdentity {
  uid: string;
  name: string;
  username: string;
  avatar: string;
  bio: string;
  municipality: string;
  isVerified: boolean;
  zeriRole: string;
  points: number;
  badges: string[];
}

export interface DebatiBootstrap {
  flags: DebatiFeatureFlags;
  authenticated: boolean;
  identity: DebatiIdentity | null;
  adminRole: DebatiAdminRole | null;
  permissions: string[];
  bookmarks: string[];
  joinedGroupIds: string[];
}

export interface DebatiPollOption {
  id: string;
  text: string;
  votes: string[];
}

export interface DebatiPoll {
  question: string;
  options: DebatiPollOption[];
  totalVotes: number;
}

export interface DebatiComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorVerified?: boolean;
  content: string;
  createdAt: string;
  likes?: string[];
  replies?: DebatiComment[];
}

export interface DebatiPost {
  id: string;
  createdAtMs: number;
  rankScore?: number;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  authorVerified: boolean;
  content: string;
  postType: string;
  category: string;
  municipality: string;
  visibility: string;
  groupId: string | null;
  groupName: string | null;
  imageUrl: string | null;
  mediaUrls: string[];
  videoUrl: string | null;
  linkUrl: string | null;
  youtubeUrl?: string | null;
  audioCredit?: string | null;
  audioUrl?: string | null;
  audioArtwork?: string | null;
  audioStartSec?: number;
  copyrightDeclared?: boolean;
  poll: DebatiPoll | null;
  quoteSnapshot: { id: string; authorName: string; content: string } | null;
  hashtags: string[];
  likes: string[];
  reposts: string[];
  comments: DebatiComment[];
  reactions: Record<string, string[]>;
  viewCount: number;
  editedAt?: boolean;
  version?: number;
  revisionCount?: number;
  pollLocked?: boolean;
}

export interface DebatiDraft {
  id: string;
  content: string;
  postType: string;
  category: string;
  municipality: string;
  visibility: 'public' | 'followers' | 'group';
  groupId: string | null;
  mediaUrls: string[];
  poll: { question?: string; options?: string[] } | null;
  updatedAtIso: string;
  updatedAtMs: number;
}

export interface DebatiScheduledPost {
  id: string;
  content: string;
  imageUrls: string[];
  visibility: string;
  publishAtMs: number;
}

export interface DebatiGroup {
  id: string;
  name: string;
  description: string;
  category: string;
  municipality: string;
  privacy: 'public' | 'private' | 'invite_only';
  rules: string[];
  avatarUrl: string;
  coverUrl: string;
  parentGroupId: string | null;
  parentName: string | null;
  ancestors: string[];
  depth: number;
  ownerId: string;
  ownerName: string;
  membersCount: number;
  postsCount: number;
  isRestricted?: boolean;
  pinnedNotice?: string;
  createdAt: string;
}

export interface DebatiGroupAuditLog {
  id: string;
  groupId: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetId: string;
  detail?: Record<string, unknown>;
  createdAt: string;
  createdAtMs: number;
}

export interface DebatiGroupInvite {
  code: string;
  groupId: string;
  groupName: string;
  maxUses: number;
  uses: number;
  expiresAtMs: number;
  expiresAtIso: string;
}

export interface DebatiGroupChatMsg {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderVerified: boolean;
  text: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  createdAt: string;
  createdAtMs: number;
}

export interface DebatiArgument {
  id: string;
  stance: 'supporting' | 'opposing';
  claim: string;
  sourceUrl: string | null;
  evidenceNote: string | null;
  authorId: string;
  authorName: string;
  authorVerified: boolean;
  votes: string[];
  createdAt: string;
}

export interface DebatiCivicDebate {
  id: string;
  question: string;
  context: string;
  category: string;
  municipality: string;
  authorId: string;
  authorName: string;
  authorVerified: boolean;
  status: 'open' | 'closed';
  summary: string | null;
  proCount: number;
  conCount: number;
  followers: string[];
  arguments: DebatiArgument[];
  methodologyNote: string;
  createdAt: string;
}

export interface DebatiEvent {
  id: string;
  title: string;
  description: string;
  eventDate: string;
  location: string;
  mode: 'physical' | 'online';
  municipality: string;
  coverUrl: string;
  groupId: string | null;
  organizerId: string;
  organizerName: string;
  organizerVerified: boolean;
  goingIds: string[];
  interestedIds: string[];
  createdAt: string;
}

export interface DebatiCampaign {
  id: string;
  label?: string;
  ownerId?: string;
  ownerName?: string;
  businessName: string;
  headline: string;
  description: string;
  destinationUrl: string;
  mediaUrl: string;
  format: string;
  objective?: string;
  municipality: string;
  budgetEur?: number;
  spentEur?: number;
  startDate?: string;
  endDate?: string;
  status?: string;
  impressions?: number;
  uniqueReach?: number;
  clicks?: number;
  createdAt?: string;
}

export interface DebatiPerson {
  id: string;
  name: string;
  avatar: string;
  followers: number;
  followingIds: string[];
  isVerified?: boolean;
}

export const DEBATI_CATEGORIES = [
  'Politikë',
  'Ekonomi',
  'Energji',
  'Arsim',
  'Shëndetësi',
  'Infrastrukturë',
  'Mjedis',
  'Teknologji',
  'Kulturë',
  'Sport',
  'Komunitete Lokale',
] as const;

export const DEBATI_REACTIONS: Array<{ id: string; emoji: string; label: string }> = [
  { id: 'love', emoji: '❤️', label: 'Zemër' },
  { id: 'support', emoji: '🤝', label: 'Mbështes' },
  { id: 'laugh', emoji: '😄', label: 'Buzëqeshje' },
  { id: 'wow', emoji: '😮', label: 'Habitem' },
  { id: 'sad', emoji: '😢', label: 'Prekëse' },
  { id: 'angry', emoji: '😡', label: 'Revoltë' },
];

export const AD_FORMAT_LABELS: Record<string, string> = {
  sponsored_post: 'Postim i sponsorizuar në rrjedhë',
  sponsored_story: 'Story e sponsorizuar (24h)',
  sponsored_video: 'Video e sponsorizuar',
  sponsored_group: 'Promovim grupi / komuniteti',
  business_promo: 'Promovim biznesi lokal',
  sponsored_recommendation: 'Rekomandim në shtyllën anësore',
  banner: 'Banderolë vendase (Native Banner)',
};

/* ───────────────────────── Core HTTP Helper ───────────────────────── */

export function projectStoreUserToDebatiIdentity(user: User | null): DebatiIdentity | null {
  if (!user || user.role === 'guest') return null;
  const staffVerified = ['superadmin', 'admin', 'municipality', 'agent', 'approver', 'newsadmin', 'adsadmin'].includes(user.role);
  const username =
    user.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 18) || `qytetar_${user.id.slice(0, 6).toLowerCase()}`;
  return {
    uid: user.id,
    name: user.name || 'Qytetar',
    username,
    avatar: user.avatar || '',
    bio: (user as unknown as { bio?: string }).bio || '',
    municipality: user.municipality || 'Kosovë',
    isVerified: Boolean(user.isVerified || staffVerified),
    zeriRole: user.role,
    points: user.points || 0,
    badges: Array.isArray(user.badges) ? user.badges : [],
  };
}

interface ApiResult<T> {
  ok: boolean;
  data?: T;
  unavailable?: boolean;
  error?: string;
  status: number;
}

async function apiJson<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: await authHeaders({
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(extraHeaders ?? {}),
      }),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, unavailable: true, error: 'Serveri API lokal nuk është aktiv.', status: res.status };
    }
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        unavailable: res.status >= 500 || res.status === 0,
        error: typeof payload?.error === 'string' ? payload.error : 'Veprimi dështoi.',
        status: res.status,
      };
    }
    return { ok: true, data: payload as T, status: res.status };
  } catch {
    return { ok: false, unavailable: true, error: 'Lidhja me serverin u ndërpre.', status: 0 };
  }
}

/* ───────────────────────── Bootstrap & Identity ───────────────────────── */

export async function fetchDebatiBootstrap(currentUser: User | null): Promise<DebatiBootstrap> {
  const localIdentity = projectStoreUserToDebatiIdentity(currentUser);
  const localAdminRole: DebatiAdminRole | null =
    currentUser?.role === 'superadmin'
      ? 'super_admin'
      : currentUser?.role === 'admin' || (currentUser?.role as string) === 'debatwp'
        ? 'admin'
        : null;

  const res = await apiJson<DebatiBootstrap>('/api/v1/debati/bootstrap');
  if (res.ok && res.data) {
    // If client is signed in via Firebase SDK but local dev server lacks Admin SDK credentials
    // (causing server optionalUid() to return null), preserve the authoritative signed-in user!
    if (!res.data.authenticated && localIdentity) {
      return {
        ...res.data,
        authenticated: true,
        identity: localIdentity,
        adminRole: res.data.adminRole ?? localAdminRole,
        permissions:
          res.data.permissions.length > 0
            ? res.data.permissions
            : localAdminRole
              ? ['overview', 'users', 'moderation', 'groups', 'ads', 'media', 'notifications', 'analytics', 'audit', 'settings', 'roles']
              : [],
      };
    }
    return res.data;
  }

  let localBookmarks: string[];
  try {
    localBookmarks = JSON.parse(localStorage.getItem(`debati_bm_${localIdentity?.uid ?? 'anon'}`) || '[]');
  } catch {
    localBookmarks = [];
  }
  return {
    flags: DEFAULT_CLIENT_FLAGS,
    authenticated: Boolean(localIdentity),
    identity: localIdentity,
    adminRole: localAdminRole,
    permissions: localAdminRole ? ['overview', 'users', 'moderation', 'groups', 'ads', 'media', 'notifications', 'analytics', 'audit', 'settings', 'roles'] : [],
    bookmarks: localBookmarks,
    joinedGroupIds: [],
  };
}

/* ───────────────────────── Feed & Post Actions ───────────────────────── */

export async function fetchDebatiFeed(params: {
  filter?: string;
  groupId?: string | null;
  authorId?: string | null;
  municipality?: string;
  category?: string;
}): Promise<DebatiPost[]> {
  const qs = new URLSearchParams();
  if (params.filter) qs.set('filter', params.filter);
  if (params.groupId) qs.set('groupId', params.groupId);
  if (params.authorId) qs.set('authorId', params.authorId);
  if (params.municipality) qs.set('municipality', params.municipality);
  if (params.category) qs.set('category', params.category);

  const res = await apiJson<{ posts: DebatiPost[] }>(`/api/v1/debati/feed?${qs.toString()}`);
  if (res.ok && res.data) return res.data.posts;

  // Resilient direct Firestore read for public posts (no composite index required)
  try {
    const q = query(
      collection(db, 'forumPosts'),
      where('visibility', '==', 'public'),
      limit(50),
    );
    const snap = await getDocs(q);
    const list = snap.docs
      .filter((d) => !d.data().deletedAt && !d.data().isHidden)
      .map((d) => {
        const data = d.data();
        const createdAtMs = typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : Date.now();
        return {
          id: d.id,
          createdAtMs,
          authorId: String(data.authorId ?? ''),
          authorName: String(data.authorName ?? 'Qytetar'),
          authorUsername: String(data.authorUsername ?? 'qytetar'),
          authorAvatar: String(data.authorAvatar ?? ''),
          authorVerified: Boolean(data.authorVerified),
          content: String(data.content ?? ''),
          postType: String(data.postType ?? 'text'),
          category: String(data.category ?? 'Komunitete Lokale'),
          municipality: String(data.municipality ?? 'Kosovë'),
          visibility: String(data.visibility ?? 'public'),
          groupId: data.groupId ? String(data.groupId) : null,
          groupName: data.groupName ? String(data.groupName) : null,
          imageUrl: data.imageUrl ? String(data.imageUrl) : null,
          mediaUrls: Array.isArray(data.mediaUrls) ? data.mediaUrls : data.imageUrl ? [String(data.imageUrl)] : [],
          videoUrl: data.videoUrl ? String(data.videoUrl) : null,
          linkUrl: data.linkUrl ? String(data.linkUrl) : null,
          youtubeUrl: data.youtubeUrl ? String(data.youtubeUrl) : null,
          audioCredit: data.audioCredit ? String(data.audioCredit) : null,
          audioUrl: data.audioUrl ? String(data.audioUrl) : null,
          audioArtwork: data.audioArtwork ? String(data.audioArtwork) : null,
          audioStartSec: typeof data.audioStartSec === 'number' ? data.audioStartSec : 0,
          copyrightDeclared: data.copyrightDeclared === true,
          poll: data.poll ?? null,
          quoteSnapshot: data.quoteSnapshot ?? null,
          hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
          likes: Array.isArray(data.likes) ? data.likes : [],
          reposts: Array.isArray(data.reposts) ? data.reposts : [],
          comments: Array.isArray(data.comments) ? data.comments : [],
          reactions: data.reactions && typeof data.reactions === 'object' ? data.reactions : {},
          viewCount: typeof data.viewCount === 'number' ? data.viewCount : 0,
        };
      });
    const filtered = params.groupId ? list.filter((p) => p.groupId === params.groupId) : list;
    filtered.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return filtered;
  } catch {
    return [];
  }
}

export async function createDebatiPost(input: {
  content: string;
  postType: string;
  category: string;
  municipality: string;
  visibility: 'public' | 'followers' | 'group';
  groupId?: string | null;
  mediaFiles?: File[];
  videoFile?: File | null;
  linkUrl?: string;
  youtubeUrl?: string;
  audioCredit?: string;
  audioUrl?: string;
  audioArtwork?: string;
  audioStartSec?: number;
  copyrightDeclared?: boolean;
  pollOptions?: string[];
  pollQuestion?: string;
  quotePostId?: string | null;
  idempotencyKey?: string;
  currentUser: User | null;
}): Promise<{ id: string }> {
  const mediaUrls: string[] = [];
  if (input.mediaFiles && input.mediaFiles.length > 0) {
    for (const file of input.mediaFiles.slice(0, 6)) {
      const url = await uploadFileToStorage(file, 'reports');
      mediaUrls.push(url);
    }
  }
  let videoUrl: string | null = null;
  if (input.videoFile) {
    videoUrl = await uploadFileToStorage(input.videoFile, 'reports');
  }

  const poll =
    input.pollOptions && input.pollOptions.filter((o) => o.trim()).length >= 2
      ? {
          question: (input.pollQuestion || input.content).trim(),
          options: input.pollOptions.map((o) => o.trim()).filter(Boolean),
        }
      : undefined;

  const idemKey =
    input.idempotencyKey ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `post_${crypto.randomUUID().replace(/-/g, '')}`
      : `post_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  const res = await apiJson<{ ok: boolean; id: string }>(
    '/api/v1/debati/posts',
    'POST',
    {
      content: input.content,
      postType: input.postType,
      category: input.category,
      municipality: input.municipality,
      visibility: input.visibility,
      groupId: input.groupId ?? null,
      mediaUrls,
      videoUrl,
      linkUrl: input.linkUrl || null,
      youtubeUrl: input.youtubeUrl || null,
      audioCredit: input.audioCredit || null,
      audioUrl: input.audioUrl || null,
      audioArtwork: input.audioArtwork || null,
      audioStartSec: input.audioStartSec ?? 0,
      copyrightDeclared: input.copyrightDeclared === true,
      poll,
      quotePostId: input.quotePostId ?? null,
    },
    { 'Idempotency-Key': idemKey },
  );

  if (res.ok && res.data) return { id: res.data.id };
  if (!res.unavailable) throw new Error(res.error || 'Veprimi dështoi.');

  // Fallback direct Firestore write satisfying `match /forumPosts/{postId}` rules
  const fbUser = auth.currentUser;
  const uid = fbUser && !fbUser.isAnonymous ? fbUser.uid : null;
  const identity =
    projectStoreUserToDebatiIdentity(input.currentUser) ??
    (uid
      ? {
          uid,
          name: fbUser?.displayName || fbUser?.email?.split('@')[0] || 'Qytetar',
          username:
            (fbUser?.displayName || fbUser?.email?.split('@')[0] || 'qytetar')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '')
              .slice(0, 18) || `qytetar_${uid.slice(0, 6).toLowerCase()}`,
          avatar: fbUser?.photoURL || '',
          bio: '',
          municipality: input.municipality || 'Kosovë',
          isVerified: false,
          zeriRole: 'citizen',
          points: 0,
          badges: [],
        }
      : null);
  if (!uid || !identity) throw new Error('Kyçuni në llogarinë tuaj Zëri për të publikuar.');

  const docRef = await addDoc(collection(db, 'forumPosts'), {
    authorId: uid,
    authorName: identity.name,
    authorUsername: identity.username,
    authorAvatar: identity.avatar,
    authorVerified: identity.isVerified,
    content: input.content.trim().slice(0, 5000),
    postType: input.postType,
    category: input.category,
    municipality: input.municipality,
    visibility: input.visibility === 'followers' ? 'followers' : 'public',
    groupId: input.groupId ?? null,
    imageUrl: mediaUrls[0] ?? null,
    mediaUrls,
    videoUrl,
    linkUrl: input.linkUrl || null,
    youtubeUrl: input.youtubeUrl || null,
    audioCredit: input.audioCredit || null,
    audioUrl: input.audioUrl || null,
    audioArtwork: input.audioArtwork || null,
    audioStartSec: input.audioStartSec ?? 0,
    copyrightDeclared: input.copyrightDeclared === true,
    poll: poll
      ? {
          question: poll.question,
          options: poll.options.map((text, i) => ({ id: `opt_${i + 1}`, text, votes: [] })),
          totalVotes: 0,
        }
      : null,
    likes: [],
    reposts: [],
    comments: [],
    reactions: {},
    isHidden: false,
    isAd: false,
    createdAt: serverTimestamp(),
  });
  return { id: docRef.id };
}

export async function togglePostLike(postId: string): Promise<{ liked: boolean }> {
  const res = await apiJson<{ ok: boolean; liked: boolean }>(`/api/v1/debati/posts/${encodeURIComponent(postId)}/toggle-like`, 'POST');
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return { liked: res.data.liked };
}

export async function togglePostRepost(postId: string): Promise<{ reposted: boolean }> {
  const res = await apiJson<{ ok: boolean; reposted: boolean }>(`/api/v1/debati/posts/${encodeURIComponent(postId)}/toggle-repost`, 'POST');
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return { reposted: res.data.reposted };
}

export async function togglePostBookmark(postId: string, save: boolean, uid?: string): Promise<boolean> {
  const res = await apiJson<{ ok: boolean; saved: boolean }>(
    `/api/v1/debati/bookmarks/${encodeURIComponent(postId)}`,
    save ? 'PUT' : 'DELETE',
  );
  if (res.ok && res.data) return res.data.saved;
  try {
    const key = `debati_bm_${uid ?? 'anon'}`;
    const prev: string[] = JSON.parse(localStorage.getItem(key) || '[]');
    const next = save ? Array.from(new Set([...prev, postId])) : prev.filter((id) => id !== postId);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return save;
}

export async function recordPostView(postId: string): Promise<void> {
  await apiJson(`/api/v1/forum/posts/${encodeURIComponent(postId)}/view`, 'POST').catch(() => {});
}

/* ───────────────────────── People & Social Graph ───────────────────────── */

export async function fetchDebatiPeople(searchQuery = ''): Promise<{ people: DebatiPerson[]; followers: number; following: number }> {
  const qs = searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : '';
  const [peopleRes, verifiedRes] = await Promise.all([
    apiJson<{ people: DebatiPerson[]; me: { followers: number; following: number } }>(`/api/v1/forum/people${qs}`),
    apiJson<{ ids: string[] }>('/api/v1/forum/verified-ids'),
  ]);
  const verifiedSet = new Set(verifiedRes.ok && verifiedRes.data && Array.isArray(verifiedRes.data.ids) ? verifiedRes.data.ids : []);
  if (peopleRes.ok && peopleRes.data) {
    return {
      people: peopleRes.data.people.map((p) => ({ ...p, isVerified: verifiedSet.has(p.id) })),
      followers: peopleRes.data.me?.followers ?? 0,
      following: peopleRes.data.me?.following ?? 0,
    };
  }
  return { people: [], followers: 0, following: 0 };
}

export async function setFollowUser(targetUid: string, follow: boolean): Promise<boolean> {
  const res = await apiJson<{ following: boolean }>(
    `/api/v1/forum/follow/${encodeURIComponent(targetUid)}`,
    follow ? 'PUT' : 'DELETE',
  );
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.following;
}

/* ───────────────────────── Nested Groups & Group Chat ───────────────────────── */

export async function fetchDebatiGroups(): Promise<{
  groups: DebatiGroup[];
  myMemberships: Record<string, { role: string; status: string }>;
}> {
  const res = await apiJson<{ groups: DebatiGroup[]; myMemberships: Record<string, { role: string; status: string }> }>('/api/v1/debati/groups');
  if (res.ok && res.data) return res.data;
  try {
    const snap = await getDocs(query(collection(db, 'debati_groups'), where('privacy', '==', 'public'), limit(100)));
    return {
      groups: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DebatiGroup, 'id'>) })),
      myMemberships: {},
    };
  } catch {
    return { groups: [], myMemberships: {} };
  }
}

export async function createDebatiGroup(input: {
  name: string;
  description: string;
  category: string;
  municipality: string;
  privacy: 'public' | 'private' | 'invite_only';
  rules: string[];
  parentGroupId: string | null;
  avatarFile?: File | null;
  coverFile?: File | null;
}): Promise<DebatiGroup> {
  let avatarUrl = '';
  let coverUrl = '';
  if (input.avatarFile) avatarUrl = await uploadFileToStorage(input.avatarFile, 'avatars');
  if (input.coverFile) coverUrl = await uploadFileToStorage(input.coverFile, 'reports');

  const res = await apiJson<{ ok: boolean; group: DebatiGroup }>('/api/v1/debati/groups', 'POST', {
    ...input,
    avatarUrl,
    coverUrl,
  });
  if (res.ok && res.data) return res.data.group;
  if (!res.unavailable) throw new Error(res.error || 'Veprimi dështoi.');

  // Local dev fallback when Express Admin SDK is offline (503)
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.isAnonymous) throw new Error('Kyçuni me llogarinë tuaj Zëri për të krijuar grup.');
  const nowIso = new Date().toISOString();
  const groupData: Omit<DebatiGroup, 'id'> = {
    name: input.name.trim(),
    description: input.description.trim(),
    category: input.category,
    municipality: input.municipality,
    privacy: input.privacy,
    rules: input.rules,
    avatarUrl,
    coverUrl,
    parentGroupId: input.parentGroupId,
    parentName: null,
    ancestors: input.parentGroupId ? [input.parentGroupId] : [],
    depth: input.parentGroupId ? 1 : 0,
    ownerId: fbUser.uid,
    ownerName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Qytetar',
    membersCount: 1,
    postsCount: 0,
    createdAt: nowIso,
  };
  const docRef = await addDoc(collection(db, 'debati_groups'), groupData);
  return { id: docRef.id, ...groupData };
}

export async function joinDebatiGroup(groupId: string): Promise<string> {
  const res = await apiJson<{ ok: boolean; status: string }>(`/api/v1/debati/groups/${encodeURIComponent(groupId)}/join`, 'POST');
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.status;
}

export async function leaveDebatiGroup(groupId: string): Promise<void> {
  const res = await apiJson(`/api/v1/debati/groups/${encodeURIComponent(groupId)}/leave`, 'POST');
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function fetchGroupMembers(groupId: string): Promise<Array<{ userId: string; userName: string; userAvatar: string; userVerified?: boolean; role: string; status: string }>> {
  const res = await apiJson<{ members: Array<{ userId: string; userName: string; userAvatar: string; userVerified?: boolean; role: string; status: string }> }>(
    `/api/v1/debati/groups/${encodeURIComponent(groupId)}/members`,
  );
  return res.ok && res.data ? res.data.members : [];
}

export async function manageGroupMember(groupId: string, targetUid: string, action: 'approve' | 'set_role' | 'remove', role?: string): Promise<void> {
  const res = await apiJson(
    `/api/v1/debati/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(targetUid)}`,
    'PATCH',
    { action, role },
  );
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function fetchGroupChat(groupId: string): Promise<DebatiGroupChatMsg[]> {
  const res = await apiJson<{ messages: DebatiGroupChatMsg[] }>(`/api/v1/debati/groups/${encodeURIComponent(groupId)}/chat`);
  return res.ok && res.data ? res.data.messages : [];
}

export async function sendGroupChatMessage(groupId: string, text: string, file?: File | null): Promise<DebatiGroupChatMsg> {
  let attachmentUrl: string | null = null;
  let attachmentName: string | null = null;
  if (file) {
    attachmentUrl = await uploadFileToStorage(file, 'reports');
    attachmentName = file.name;
  }
  const res = await apiJson<{ message: DebatiGroupChatMsg }>(`/api/v1/debati/groups/${encodeURIComponent(groupId)}/chat`, 'POST', {
    text,
    attachmentUrl,
    attachmentName,
  });
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.message;
}

/* ───────────────────────── Structured Civic Debates & Events ───────────────────────── */

export async function fetchCivicDebates(): Promise<DebatiCivicDebate[]> {
  const res = await apiJson<{ debates: DebatiCivicDebate[] }>('/api/v1/debati/debates');
  if (res.ok && res.data) return res.data.debates;
  try {
    const snap = await getDocs(query(collection(db, 'debati_debates'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DebatiCivicDebate, 'id'>) }));
  } catch {
    return [];
  }
}

export async function createCivicDebate(input: { question: string; context: string; category: string; municipality: string }): Promise<DebatiCivicDebate> {
  const res = await apiJson<{ debate: DebatiCivicDebate }>('/api/v1/debati/debates', 'POST', input);
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.debate;
}

export async function addDebateArgument(
  debateId: string,
  input: { stance: 'supporting' | 'opposing'; claim: string; sourceUrl?: string; evidenceNote?: string },
): Promise<DebatiArgument> {
  const res = await apiJson<{ argument: DebatiArgument }>(`/api/v1/debati/debates/${encodeURIComponent(debateId)}/arguments`, 'POST', input);
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.argument;
}

export async function voteDebateArgument(debateId: string, argumentId: string): Promise<void> {
  const res = await apiJson(`/api/v1/debati/debates/${encodeURIComponent(debateId)}/vote`, 'POST', { argumentId });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function closeCivicDebate(debateId: string, summary: string): Promise<void> {
  const res = await apiJson(`/api/v1/debati/debates/${encodeURIComponent(debateId)}/close`, 'POST', { summary });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function fetchDebatiEvents(): Promise<DebatiEvent[]> {
  const res = await apiJson<{ events: DebatiEvent[] }>('/api/v1/debati/events');
  if (res.ok && res.data) return res.data.events;
  try {
    const snap = await getDocs(query(collection(db, 'debati_events'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DebatiEvent, 'id'>) }));
  } catch {
    return [];
  }
}

export async function createDebatiEvent(input: {
  title: string;
  description: string;
  eventDate: string;
  location: string;
  mode: 'physical' | 'online';
  municipality: string;
  groupId?: string | null;
  coverFile?: File | null;
}): Promise<DebatiEvent> {
  let coverUrl = '';
  if (input.coverFile) coverUrl = await uploadFileToStorage(input.coverFile, 'reports');
  const res = await apiJson<{ event: DebatiEvent }>('/api/v1/debati/events', 'POST', { ...input, coverUrl });
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.event;
}

export async function rsvpDebatiEvent(eventId: string, status: 'going' | 'interested' | 'declined'): Promise<void> {
  const res = await apiJson(`/api/v1/debati/events/${encodeURIComponent(eventId)}/rsvp`, 'POST', { status });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

/* ───────────────────────── Ads, Search, Profile & Appeals ───────────────────────── */

export async function fetchActiveDebatiAds(municipality?: string): Promise<DebatiCampaign[]> {
  const qs = municipality ? `?municipality=${encodeURIComponent(municipality)}` : '';
  const res = await apiJson<{ campaigns: DebatiCampaign[] }>(`/api/v1/debati/ads/active${qs}`);
  return res.ok && res.data ? res.data.campaigns : [];
}

export async function fetchMyDebatiCampaigns(): Promise<DebatiCampaign[]> {
  const res = await apiJson<{ campaigns: DebatiCampaign[] }>('/api/v1/debati/ads/mine');
  return res.ok && res.data ? res.data.campaigns : [];
}

export async function submitDebatiCampaign(input: {
  businessName: string;
  headline: string;
  description: string;
  destinationUrl: string;
  format: string;
  objective: string;
  municipality: string;
  budgetEur: number;
  startDate: string;
  endDate: string;
  mediaFile?: File | null;
}): Promise<DebatiCampaign> {
  let mediaUrl = '';
  if (input.mediaFile) mediaUrl = await uploadFileToStorage(input.mediaFile, 'reports');
  const res = await apiJson<{ campaign: DebatiCampaign }>('/api/v1/debati/ads/campaigns', 'POST', { ...input, mediaUrl });
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.campaign;
}

export async function toggleMyCampaignState(campaignId: string, action: 'pause' | 'resume'): Promise<string> {
  const res = await apiJson<{ status: string }>(`/api/v1/debati/ads/campaigns/${encodeURIComponent(campaignId)}`, 'PATCH', { action });
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.status;
}

export async function trackDebatiAdEvent(campaignId: string, event: 'impression' | 'click'): Promise<void> {
  await apiJson(`/api/v1/debati/ads/campaigns/${encodeURIComponent(campaignId)}/track`, 'POST', { event }).catch(() => {});
}

export async function searchDebatiAll(q: string): Promise<{
  posts: DebatiPost[];
  groups: DebatiGroup[];
  debates: DebatiCivicDebate[];
  events: DebatiEvent[];
}> {
  const res = await apiJson<{
    posts: DebatiPost[];
    groups: DebatiGroup[];
    debates: DebatiCivicDebate[];
    events: DebatiEvent[];
  }>(`/api/v1/debati/search?q=${encodeURIComponent(q)}`);
  return res.ok && res.data ? res.data : { posts: [], groups: [], debates: [], events: [] };
}

export async function updateDebatiSocialProfile(input: {
  isPrivate: boolean;
  allowMentions: boolean;
  storyVisibility: 'public' | 'followers';
  coverFile?: File | null;
  coverUrl?: string;
}): Promise<void> {
  let coverUrl = input.coverUrl;
  if (input.coverFile) coverUrl = await uploadFileToStorage(input.coverFile, 'avatars');
  const res = await apiJson('/api/v1/debati/profile', 'PATCH', {
    isPrivate: input.isPrivate,
    allowMentions: input.allowMentions,
    storyVisibility: input.storyVisibility,
    ...(coverUrl !== undefined ? { coverUrl } : {}),
  });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function submitModerationAppeal(targetId: string, reason: string): Promise<void> {
  const res = await apiJson('/api/v1/debati/appeals', 'POST', { targetId, reason });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

/* ───────────────────────── Admin Debati Control Center API ───────────────────────── */

export interface DebatiAdminOverview {
  flags: DebatiFeatureFlags;
  metrics: {
    registeredUsers: number;
    posts: number;
    comments: number;
    stories: number;
    groups: number;
    nestedGroups: number;
    debates: number;
    events: number;
    pendingReports: number;
    pendingCampaigns: number;
    approvedAdBudgetEur: number;
    pendingAppeals: number;
  };
  campaigns: DebatiCampaign[];
  appeals: Array<{ id: string; userId: string; userName: string; targetId: string; reason: string; status: string; createdAt: string }>;
  reports: Array<{ id: string; kind?: string; targetId?: string; reason?: string; details?: string; status?: string; createdAt?: unknown }>;
}

export async function fetchDebatiAdminOverview(): Promise<DebatiAdminOverview> {
  const res = await apiJson<DebatiAdminOverview>('/api/v1/debati/admin/overview');
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data;
}

export async function fetchDebatiAdminUsers(q = ''): Promise<Array<DebatiIdentity & { isBanned: boolean; debatiRestricted: boolean; debatiRole: string | null }>> {
  const res = await apiJson<{ users: Array<DebatiIdentity & { isBanned: boolean; debatiRestricted: boolean; debatiRole: string | null }> }>(
    `/api/v1/debati/admin/users?q=${encodeURIComponent(q)}`,
  );
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.users;
}

export async function adminUserAction(targetUid: string, action: 'restrict' | 'ban' | 'restore', reason: string): Promise<void> {
  const res = await apiJson(`/api/v1/debati/admin/users/${encodeURIComponent(targetUid)}/action`, 'POST', { action, reason });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminModerationAction(kind: 'post' | 'story' | 'report', targetId: string, action: 'hide' | 'restore' | 'resolve'): Promise<void> {
  const res = await apiJson(`/api/v1/debati/admin/moderation/${kind}/${encodeURIComponent(targetId)}`, 'POST', { action });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminDecideCampaign(id: string, decision: 'approve' | 'reject' | 'suspend'): Promise<void> {
  const res = await apiJson(`/api/v1/debati/admin/campaigns/${encodeURIComponent(id)}/decision`, 'POST', { decision });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminResolveAppeal(id: string, status: 'approved' | 'rejected', note: string): Promise<void> {
  const res = await apiJson(`/api/v1/debati/admin/appeals/${encodeURIComponent(id)}/resolve`, 'POST', { status, note });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminRestrictGroup(groupId: string, restricted: boolean): Promise<void> {
  const res = await apiJson(`/api/v1/debati/admin/groups/${encodeURIComponent(groupId)}/restrict`, 'POST', { restricted });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminUpdateFlags(patch: Partial<DebatiFeatureFlags>): Promise<DebatiFeatureFlags> {
  const res = await apiJson<{ flags: DebatiFeatureFlags }>('/api/v1/debati/admin/settings', 'PATCH', patch);
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi dështoi.');
  return res.data.flags;
}

export async function adminFetchRoles(): Promise<Array<{ uid: string; role: string; name?: string; updatedAt?: string }>> {
  const res = await apiJson<{ roles: Array<{ uid: string; role: string; name?: string; updatedAt?: string }> }>('/api/v1/debati/admin/roles');
  return res.ok && res.data ? res.data.roles : [];
}

export async function adminAssignRole(uid: string, role: string): Promise<void> {
  const res = await apiJson('/api/v1/debati/admin/roles', 'POST', { uid, role });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminSendBroadcast(title: string, message: string, municipality = 'all'): Promise<void> {
  const res = await apiJson('/api/v1/debati/admin/broadcast', 'POST', { title, message, municipality });
  if (!res.ok) throw new Error(res.error || 'Veprimi dështoi.');
}

export async function adminFetchAuditLogs(): Promise<Array<{ id: string; actorUid: string; actorName: string; action: string; targetId: string; createdAt: string }>> {
  const res = await apiJson<{ logs: Array<{ id: string; actorUid: string; actorName: string; action: string; targetId: string; createdAt: string }> }>('/api/v1/debati/admin/audit-logs');
  return res.ok && res.data ? res.data.logs : [];
}

/* ───────────────────────── P1: Drafts & Scheduled Posts ───────────────────────── */

export async function listDebatiDrafts(): Promise<DebatiDraft[]> {
  const res = await apiJson<{ drafts: DebatiDraft[] }>('/api/v1/debati/drafts');
  return res.ok && res.data ? res.data.drafts : [];
}

export async function saveDebatiDraft(input: {
  id?: string | null;
  content: string;
  postType: string;
  category: string;
  municipality: string;
  visibility: 'public' | 'followers' | 'group';
  groupId?: string | null;
  mediaUrls?: string[];
  poll?: { question?: string; options?: string[] } | null;
}): Promise<DebatiDraft> {
  const res = await apiJson<{ ok: boolean; draft: DebatiDraft }>('/api/v1/debati/drafts', 'POST', input);
  if (!res.ok || !res.data?.draft) throw new Error(res.error || 'Drafti nuk u ruajt.');
  return res.data.draft;
}

export async function deleteDebatiDraft(draftId: string): Promise<void> {
  const res = await apiJson(`/api/v1/debati/drafts/${encodeURIComponent(draftId)}`, 'DELETE');
  if (!res.ok) throw new Error(res.error || 'Drafti nuk u fshi.');
}

export async function listScheduledDebatiPosts(): Promise<DebatiScheduledPost[]> {
  const res = await apiJson<{ items: DebatiScheduledPost[] }>('/api/v1/forum/scheduled');
  return res.ok && res.data ? res.data.items : [];
}

export async function scheduleDebatiPost(input: {
  content: string;
  category?: string;
  neighborhood?: string;
  imageUrls?: string[];
  followersOnly?: boolean;
  publishAtMs: number;
}): Promise<{ id: string; publishAtMs: number }> {
  const res = await apiJson<{ id: string; publishAtMs: number }>('/api/v1/forum/scheduled', 'POST', input);
  if (!res.ok || !res.data) throw new Error(res.error || 'Planifikimi i postimit dështoi.');
  return res.data;
}

export async function cancelScheduledDebatiPost(id: string): Promise<void> {
  const res = await apiJson(`/api/v1/forum/scheduled/${encodeURIComponent(id)}`, 'DELETE');
  if (!res.ok) throw new Error(res.error || 'Anulimi i postimit të planifikuar dështoi.');
}

/* ───────────────────────── P4: Group Governance, Expiry Invites & Audit Log ───────────────────────── */

export async function updateDebatiGroupSettings(
  groupId: string,
  patch: { description?: string; pinnedNotice?: string; rules?: string[]; privacy?: 'public' | 'private' | 'invite_only' },
): Promise<DebatiGroup> {
  const res = await apiJson<{ ok: boolean; group: DebatiGroup }>(`/api/v1/debati/groups/${encodeURIComponent(groupId)}`, 'PATCH', patch);
  if (!res.ok || !res.data?.group) throw new Error(res.error || 'Cilësimet e grupit nuk u ruajtën.');
  return res.data.group;
}

export async function fetchGroupAuditLogs(groupId: string): Promise<DebatiGroupAuditLog[]> {
  const res = await apiJson<{ logs: DebatiGroupAuditLog[] }>(`/api/v1/debati/groups/${encodeURIComponent(groupId)}/audit-logs`);
  return res.ok && res.data ? res.data.logs : [];
}

export async function createGroupInvite(
  groupId: string,
  opts: { expiresInHours?: number; maxUses?: number } = {},
): Promise<DebatiGroupInvite> {
  const res = await apiJson<{ ok: boolean; invite: DebatiGroupInvite }>(
    `/api/v1/debati/groups/${encodeURIComponent(groupId)}/invites`,
    'POST',
    opts,
  );
  if (!res.ok || !res.data?.invite) throw new Error(res.error || 'Lidhja e ftesës nuk u krijua.');
  return res.data.invite;
}

export async function redeemGroupInvite(code: string): Promise<{ groupId: string; status: string }> {
  const res = await apiJson<{ ok: boolean; groupId: string; status: string }>(
    `/api/v1/debati/groups/invites/${encodeURIComponent(code)}/redeem`,
    'POST',
    {},
  );
  if (!res.ok || !res.data) throw new Error(res.error || 'Ftesa nuk u pranua.');
  return { groupId: res.data.groupId, status: res.data.status };
}

/* ───────────────────────── P5: Admin Control Center (24 Modules, Bulk, SLA, Hash-Chain Audit) ───────────────────────── */

export interface DebatiAdminSla {
  slaHoursTarget: number;
  compliancePct: number;
  openReports: number;
  resolvedReports: number;
  overdueReports: number;
  openAppeals: number;
  overdueAppeals: number;
  pendingAds: number;
  computedAt: string;
}

export interface DebatiAuditChainVerification {
  valid: boolean;
  total: number;
  brokenAtSeq: number | null;
  latestHash: string;
}

export interface DebatiContentPolicy {
  id: string;
  version: number;
  title: string;
  body: string;
  publishedBy: string;
  publishedByName: string;
  publishedAt: string;
}

export async function adminFetchSla(): Promise<DebatiAdminSla> {
  const res = await apiJson<DebatiAdminSla>('/api/v1/debati/admin/sla');
  if (!res.ok || !res.data) throw new Error(res.error || 'Metrikat SLA nuk u ngarkuan.');
  return res.data;
}

export async function adminVerifyAuditChain(): Promise<DebatiAuditChainVerification> {
  const res = await apiJson<DebatiAuditChainVerification>('/api/v1/debati/admin/audit-logs/verify');
  if (!res.ok || !res.data) throw new Error(res.error || 'Verifikimi i zinxhirit audit dështoi.');
  return res.data;
}

export async function adminBulkModeration(
  action: 'resolve_reports' | 'hide_posts' | 'restore_posts' | 'hide_stories' | 'quarantine_reels',
  ids: string[],
): Promise<{ processed: number; failed: string[] }> {
  const res = await apiJson<{ ok: boolean; processed: number; failed: string[] }>(
    '/api/v1/debati/admin/moderation/bulk',
    'POST',
    { action, ids },
  );
  if (!res.ok || !res.data) throw new Error(res.error || 'Veprimi masiv dështoi.');
  return { processed: res.data.processed, failed: res.data.failed };
}

export async function adminVerifyIdentity(targetUid: string, verified: boolean, reason = ''): Promise<void> {
  const res = await apiJson(`/api/v1/debati/admin/users/${encodeURIComponent(targetUid)}/verify`, 'POST', { verified, reason });
  if (!res.ok) throw new Error(res.error || 'Statusi i verifikimit nuk u përditësua.');
}

export async function adminFetchPolicies(): Promise<DebatiContentPolicy[]> {
  const res = await apiJson<{ policies: DebatiContentPolicy[] }>('/api/v1/debati/admin/policies');
  return res.ok && res.data ? res.data.policies : [];
}

export async function adminPublishPolicy(title: string, body: string): Promise<DebatiContentPolicy> {
  const res = await apiJson<{ ok: boolean; policy: DebatiContentPolicy }>('/api/v1/debati/admin/policies', 'POST', { title, body });
  if (!res.ok || !res.data?.policy) throw new Error(res.error || 'Politika nuk u publikua.');
  return res.data.policy;
}

export async function adminExportCitizenData(targetUid: string): Promise<Record<string, unknown>> {
  const res = await apiJson<Record<string, unknown>>(`/api/v1/debati/admin/privacy/export/${encodeURIComponent(targetUid)}`, 'POST', {});
  if (!res.ok || !res.data) throw new Error(res.error || 'Eksporti i të dhënave dështoi.');
  return res.data;
}
