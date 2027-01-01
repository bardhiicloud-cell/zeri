/**
 * DEBATI QYTETAR — Backend Social Network Engine
 *
 * Integrated with Zëri i Qytetarëve's authoritative user identity (`users/{uid}`)
 * while keeping Debati's social graph, nested groups, structured civic debates,
 * events, native advertising, feature flags, and separate Admin Debati RBAC
 * cleanly isolated and server-enforced.
 */
import crypto from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { evaluateTextSpamHeuristics } from './antiSpam';
import { createRateLimiter } from './directMessages';

/* ───────────────────────── Types & Constants ───────────────────────── */

export const DEBATI_ADMIN_ROLES = [
  'super_admin',
  'admin',
  'moderator',
  'group_moderator',
  'ads_manager',
  'analytics_viewer',
  'support_agent',
] as const;

export type DebatiAdminRole = (typeof DEBATI_ADMIN_ROLES)[number];

export type DebatiPermission =
  | 'overview'
  | 'users'
  | 'moderation'
  | 'groups'
  | 'ads'
  | 'media'
  | 'notifications'
  | 'analytics'
  | 'audit'
  | 'settings'
  | 'roles';

export const DEBATI_ROLE_PERMISSIONS: Record<DebatiAdminRole, readonly DebatiPermission[]> = {
  super_admin: ['overview', 'users', 'moderation', 'groups', 'ads', 'media', 'notifications', 'analytics', 'audit', 'settings', 'roles'],
  admin: ['overview', 'users', 'moderation', 'groups', 'ads', 'media', 'notifications', 'analytics', 'audit', 'settings'],
  moderator: ['overview', 'moderation', 'media', 'users'],
  group_moderator: ['overview', 'groups', 'moderation'],
  ads_manager: ['overview', 'ads', 'analytics'],
  analytics_viewer: ['overview', 'analytics'],
  support_agent: ['overview', 'users', 'moderation', 'notifications'],
};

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

export const DEFAULT_DEBATI_FLAGS: DebatiFeatureFlags = {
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

export const AD_FORMATS = [
  'sponsored_post',
  'sponsored_story',
  'sponsored_video',
  'sponsored_group',
  'business_promo',
  'sponsored_recommendation',
  'banner',
] as const;

export type AdFormat = (typeof AD_FORMATS)[number];

export const MAX_GROUP_NESTING_DEPTH = 4; // 0 = root (e.g. KOSOVA), 1 = PEJA, 2 = QENDRA, 3 = sub-unit, 4 = leaf

/* ───────────────────────── Pure Helpers (Unit-Tested) ───────────────────────── */

export const isSafeDocId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');

const clip = (v: unknown, max: number): string => String(v ?? '').trim().slice(0, max);

const isHttpsOrLocalUrl = (v: unknown): boolean => {
  if (typeof v !== 'string' || !v.trim() || v.length > 2048) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname));
  } catch {
    return false;
  }
};

export function toUsername(name: string, uid: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 18);
  return base || `qytetar_${uid.slice(0, 6).toLowerCase()}`;
}

/**
 * Authoritative Identity Projection:
 * Reads ONLY public-safe identity + authoritative verification status from Zëri's `users/{uid}` doc.
 * Never exposes `email`, `phone`, `internalNote`, or `dateOfBirth`.
 */
export interface PublicZeriIdentity {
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

export function projectAuthoritativeIdentity(uid: string, userDoc: Record<string, unknown> | undefined): PublicZeriIdentity {
  const d = userDoc ?? {};
  const name = clip(d.name, 120) || 'Qytetar';
  const zeriRole = String(d.role ?? 'citizen');
  const staffVerified = ['superadmin', 'admin', 'municipality', 'agent', 'approver', 'newsadmin', 'adsadmin'].includes(zeriRole);
  const untilMs = typeof (d.verifiedUntil as { toMillis?: () => number } | undefined)?.toMillis === 'function'
    ? (d.verifiedUntil as { toMillis: () => number }).toMillis()
    : null;
  const activePaidOrAdminTick = d.isVerified === true && (untilMs === null || untilMs > Date.now());
  const points = typeof d.points === 'number' && Number.isFinite(d.points) ? d.points : 0;

  return {
    uid,
    name,
    username: clip(d.username, 30) || toUsername(name, uid),
    avatar: isHttpsOrLocalUrl(d.avatar) ? String(d.avatar) : '',
    bio: clip(d.bio, 240),
    municipality: clip(d.municipality, 60) || 'Kosovë',
    isVerified: Boolean(activePaidOrAdminTick || staffVerified),
    zeriRole,
    points,
    badges: Array.isArray(d.badges) ? d.badges.map((b) => clip(b, 60)).filter(Boolean).slice(0, 10) : [],
  };
}

/**
 * Resolves a caller's Debati Admin role WITHOUT granting Debati admins access to Zëri `/admin`.
 * - Zëri `superadmin` -> `super_admin`
 * - Zëri `admin` or `debatwp` -> `admin`
 * - Explicit `debati_roles/{uid}` document -> assigned `DebatiAdminRole`
 * - Everyone else -> `null`
 */
export function resolveDebatiAdminRole(
  zeriClaimsOrRole: { zeriRole?: string; claims?: Record<string, unknown> },
  explicitDebatiRole?: string | null,
): DebatiAdminRole | null {
  const claims = zeriClaimsOrRole.claims ?? {};
  const role = zeriClaimsOrRole.zeriRole ?? '';
  if (claims.superadmin === true || role === 'superadmin') return 'super_admin';
  if (claims.admin === true || role === 'admin' || claims.debatwp === true || role === 'debatwp') return 'admin';
  if (explicitDebatiRole && (DEBATI_ADMIN_ROLES as readonly string[]).includes(explicitDebatiRole)) {
    return explicitDebatiRole as DebatiAdminRole;
  }
  return null;
}

export function hasDebatiPermission(
  role: DebatiAdminRole | null,
  permission: DebatiPermission,
  customPermissions?: readonly string[] | null,
): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  if (Array.isArray(customPermissions) && customPermissions.length > 0) {
    return customPermissions.includes(permission);
  }
  return DEBATI_ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Validates nested group creation / reparenting:
 * Prevents self-parenting, circular ancestry cycles, and excessive nesting depth.
 */
export function validateGroupHierarchy(input: {
  groupId?: string;
  parentId: string | null;
  parentAncestors?: readonly string[];
  maxDepth?: number;
}): { ok: true; ancestors: string[]; depth: number } | { ok: false; error: string } {
  const maxDepth = input.maxDepth ?? MAX_GROUP_NESTING_DEPTH;
  if (!input.parentId) {
    return { ok: true, ancestors: [], depth: 0 };
  }
  if (input.groupId && input.parentId === input.groupId) {
    return { ok: false, error: 'Një grup nuk mund të jetë nën-grup i vetvetes.' };
  }
  const parentAncestors = [...(input.parentAncestors ?? [])];
  if (input.groupId && parentAncestors.includes(input.groupId)) {
    return { ok: false, error: 'Cikël i palejuar në hierarkinë e grupeve.' };
  }
  const ancestors = [...parentAncestors, input.parentId];
  if (ancestors.length > maxDepth) {
    return { ok: false, error: `Thellësia maksimale e nën-grupeve është ${maxDepth + 1} nivele.` };
  }
  return { ok: true, ancestors, depth: ancestors.length };
}

/**
 * Multi-signal Social Feed Ranking (never popularity alone):
 * Combines recency decay, relationship affinity (following / same municipality / joined group),
 * content richness (debate, poll, media), and bounded engagement quality.
 */
export function scoreFeedPost(post: {
  createdAtMs: number;
  authorId: string;
  municipality?: string;
  groupId?: string | null;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  hasMedia?: boolean;
  hasPoll?: boolean;
}, viewer: {
  uid: string;
  municipality?: string;
  followingIds: ReadonlySet<string>;
  joinedGroupIds: ReadonlySet<string>;
}, nowMs: number = Date.now()): number {
  const ageHours = Math.max(0, (nowMs - post.createdAtMs) / 3_600_000);
  const recencyScore = 100 / Math.pow(ageHours + 2, 1.25); // Fresh posts always compete fairly
  const relationshipBoost =
    (viewer.followingIds.has(post.authorId) ? 28 : 0) +
    (post.groupId && viewer.joinedGroupIds.has(post.groupId) ? 24 : 0) +
    (viewer.municipality && post.municipality && viewer.municipality === post.municipality ? 14 : 0) +
    (post.authorId === viewer.uid ? 10 : 0);
  const qualityBoost = (post.hasPoll ? 6 : 0) + (post.hasMedia ? 5 : 0);
  // Logarithmic engagement cap so viral posts never drown out new civic voices
  const engagementScore = Math.min(
    35,
    Math.log2(1 + post.likesCount + post.commentsCount * 2 + post.repostsCount * 1.5) * 6,
  );
  return Number((recencyScore + relationshipBoost + qualityBoost + engagementScore).toFixed(3));
}

/**
 * Privacy-Safe Debati Ads Auction & Relevance Ranking Algorithm:
 * Ranks active approved campaigns using ONLY geographic relevance, objective/category fit,
 * real observed CTR quality (with fair cold-start exploration), remaining budget pacing,
 * and frequency capping — never sensitive personal attributes.
 */
export function rankDebatiAd(
  campaign: {
    id: string;
    municipality?: string;
    objective?: string;
    impressions?: number;
    clicks?: number;
    budgetEur?: number;
    spentEur?: number;
  },
  viewer: {
    municipality?: string;
    category?: string;
    seenIds?: ReadonlySet<string>;
  },
): number {
  const campMuni = (campaign.municipality || 'Gjithë Kosova').trim();
  const viewerMuni = (viewer.municipality || '').trim();
  const geoScore =
    viewerMuni && campMuni === viewerMuni
      ? 40
      : campMuni === 'Gjithë Kosova'
        ? 15
        : 0;

  const categoryScore =
    viewer.category &&
    campaign.objective &&
    campaign.objective.toLowerCase().includes(viewer.category.toLowerCase())
      ? 20
      : 0;

  const imps = Math.max(0, Number(campaign.impressions) || 0);
  const clicks = Math.max(0, Number(campaign.clicks) || 0);
  const qualityScore = imps >= 20 ? Math.min(20, (clicks / imps) * 200) : 8;

  const budget = Math.max(1, Number(campaign.budgetEur) || 50);
  const spent = Math.max(0, Number(campaign.spentEur) || 0);
  const pacingRatio = Math.max(0, Math.min(1, (budget - spent) / budget));
  const pacingScore = pacingRatio * 15;

  const frequencyPenalty = viewer.seenIds?.has(campaign.id) ? -50 : 0;

  return Number((geoScore + categoryScore + qualityScore + pacingScore + frequencyPenalty).toFixed(3));
}

/* ───────────────────────── Route Dependencies ───────────────────────── */

export interface DebatiPlatformDeps {
  db: () => Firestore;
  requireAuth: RequestHandler;
  optionalUid: (req: Request) => Promise<string | null>;
  audit?: (action: string, req: Request, detail?: Record<string, unknown>) => void;
}

/* ───────────────────────── Route Registration ───────────────────────── */

export interface AuditChainEntry {
  seq?: number;
  prevHash?: string;
  entryHash?: string;
  actorUid: string;
  action: string;
  targetId: string;
  createdAt: string;
  detail?: Record<string, unknown>;
}

export function computeAuditEntryHash(entry: AuditChainEntry): string {
  const payload = [
    String(entry.seq ?? 0),
    String(entry.prevHash ?? 'GENESIS'),
    String(entry.actorUid ?? ''),
    String(entry.action ?? ''),
    String(entry.targetId ?? ''),
    String(entry.createdAt ?? ''),
    JSON.stringify(entry.detail ?? {}),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function verifyAuditHashChain(entries: AuditChainEntry[]): {
  valid: boolean;
  total: number;
  brokenAtSeq: number | null;
  latestHash: string;
} {
  const sorted = [...entries].sort((a, b) => Number(a.seq ?? 0) - Number(b.seq ?? 0));
  let expectedPrev = 'GENESIS';
  for (const e of sorted) {
    if (!e.entryHash) continue;
    const expectedHash = computeAuditEntryHash({ ...e, prevHash: e.prevHash ?? expectedPrev });
    if (e.prevHash !== expectedPrev || e.entryHash !== expectedHash) {
      return { valid: false, total: sorted.length, brokenAtSeq: Number(e.seq ?? 0), latestHash: expectedPrev };
    }
    expectedPrev = e.entryHash;
  }
  return { valid: true, total: sorted.length, brokenAtSeq: null, latestHash: expectedPrev };
}

export function registerDebatiPlatformRoutes(app: Express, deps: DebatiPlatformDeps): void {
  const allowWrite = createRateLimiter(25, 60_000);
  const writeLimiter: RequestHandler = (req, res, next) => {
    const key = req.user?.uid || req.ip || 'anon';
    if (!allowWrite(key)) {
      res.status(429).json({ error: 'Shumë veprime njëkohësisht. Prisni pak.' });
      return;
    }
    next();
  };

  async function loadFlags(): Promise<DebatiFeatureFlags> {
    try {
      const snap = await deps.db().collection('debati_settings').doc('config').get();
      if (!snap.exists) return { ...DEFAULT_DEBATI_FLAGS };
      const d = snap.data() ?? {};
      return {
        stories: d.stories !== false,
        liveStreaming: d.liveStreaming === true,
        groupCreation: d.groupCreation !== false,
        privateMessaging: d.privateMessaging !== false,
        polls: d.polls !== false,
        advertising: d.advertising !== false,
        events: d.events !== false,
        publicProfiles: d.publicProfiles !== false,
        videoUploads: d.videoUploads !== false,
        maintenanceMode: d.maintenanceMode === true,
      };
    } catch {
      return { ...DEFAULT_DEBATI_FLAGS };
    }
  }

  async function callerIdentityAndRole(req: Request): Promise<{
    uid: string;
    isGuest: boolean;
    isBanned: boolean;
    identity: PublicZeriIdentity;
    debatiRole: DebatiAdminRole | null;
    customPermissions: string[];
  } | null> {
    const uid = req.user?.uid;
    if (!uid) return null;
    const claims = (req.user ?? {}) as Record<string, unknown>;
    const [userSnap, roleSnap] = await Promise.all([
      deps.db().collection('users').doc(uid).get(),
      deps.db().collection('debati_roles').doc(uid).get(),
    ]);
    const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : {};
    const isGuest =
      claims.guest === true ||
      (claims.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider === 'anonymous' ||
      userData.role === 'guest';
    const isBanned = userData.isBanned === true;
    const identity = projectAuthoritativeIdentity(uid, userData);
    const roleData = roleSnap.exists ? (roleSnap.data() as { role?: string; permissions?: string[] }) : undefined;
    const debatiRole = resolveDebatiAdminRole({ zeriRole: identity.zeriRole, claims }, roleData?.role ?? null);
    const customPermissions = Array.isArray(roleData?.permissions) ? roleData!.permissions : [];
    return { uid, isGuest, isBanned, identity, debatiRole, customPermissions };
  }

  let auditSeqMemory = 0;
  let auditPrevHashMemory = 'GENESIS';

  async function logDebatiAudit(actorUid: string, actorName: string, action: string, targetId: string, detail?: Record<string, unknown>) {
    const metaRef = deps.db().collection('debati_audit_meta').doc('head');
    try {
      const metaSnap = await metaRef.get();
      if (metaSnap.exists) {
        const d = metaSnap.data() ?? {};
        auditSeqMemory = Math.max(auditSeqMemory, Number(d.seq) || 0);
        if (typeof d.latestHash === 'string' && d.latestHash.length > 0) {
          auditPrevHashMemory = d.latestHash;
        }
      }
    } catch {
      // Fall back to process-local chain head if meta read fails transiently
    }
    const seq = auditSeqMemory + 1;
    const prevHash = auditPrevHashMemory;
    const createdAt = new Date().toISOString();
    const safeDetail = detail ?? {};
    const entryHash = computeAuditEntryHash({
      seq,
      prevHash,
      actorUid,
      action,
      targetId,
      createdAt,
      detail: safeDetail,
    });
    auditSeqMemory = seq;
    auditPrevHashMemory = entryHash;

    await deps.db().collection('debati_audit_logs').add({
      seq,
      prevHash,
      entryHash,
      actorUid,
      actorName,
      action,
      targetId,
      detail: safeDetail,
      createdAt,
      at: FieldValue.serverTimestamp(),
    });
    await metaRef.set({ seq, latestHash: entryHash, updatedAt: createdAt }, { merge: true }).catch(() => {});
  }

  function requireDebatiPermission(permission: DebatiPermission) {
    return async (req: Request, res: Response, next: () => void) => {
      try {
        const ctx = await callerIdentityAndRole(req);
        if (!ctx || ctx.isGuest || ctx.isBanned) {
          return res.status(403).json({ error: 'Qasja e ndaluar në Admin Debati.' });
        }
        if (!hasDebatiPermission(ctx.debatiRole, permission, ctx.customPermissions)) {
          return res.status(403).json({ error: 'Nuk keni leje për këtë modul të Admin Debati.' });
        }
        (req as Request & { debatiCtx?: typeof ctx }).debatiCtx = ctx;
        next();
      } catch (err) {
        console.error('[DEBATI_ADMIN] auth check failed:', (err as Error)?.message);
        return res.status(500).json({ error: 'Verifikimi i lejeve dështoi.' });
      }
    };
  }

  /* ── 1. BOOTSTRAP & UNIFIED IDENTITY ── */
  app.get('/api/v1/debati/bootstrap', async (req: Request, res: Response) => {
    try {
      const [flags, uid] = await Promise.all([loadFlags(), deps.optionalUid(req)]);
      if (!uid) {
        return res.json({ flags, authenticated: false, identity: null, adminRole: null, permissions: [], bookmarks: [], joinedGroupIds: [] });
      }
      const [userSnap, roleSnap, bmSnap, memSnap] = await Promise.all([
        deps.db().collection('users').doc(uid).get(),
        deps.db().collection('debati_roles').doc(uid).get(),
        deps.db().collection('debati_bookmarks').where('userId', '==', uid).limit(200).get(),
        deps.db().collection('debati_group_members').where('userId', '==', uid).where('status', '==', 'active').limit(200).get(),
      ]);
      const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : {};
      const identity = projectAuthoritativeIdentity(uid, userData);
      const roleData = roleSnap.exists ? (roleSnap.data() as { role?: string; permissions?: string[] }) : undefined;
      const adminRole = resolveDebatiAdminRole({ zeriRole: identity.zeriRole }, roleData?.role ?? null);
      const permissions = adminRole
        ? (Array.isArray(roleData?.permissions) && roleData!.permissions.length > 0
            ? roleData!.permissions
            : [...DEBATI_ROLE_PERMISSIONS[adminRole]])
        : [];
      return res.json({
        flags,
        authenticated: userData.role !== 'guest',
        identity,
        adminRole,
        permissions,
        bookmarks: bmSnap.docs.map((d) => String(d.data().postId ?? '')).filter(Boolean),
        joinedGroupIds: memSnap.docs.map((d) => String(d.data().groupId ?? '')).filter(Boolean),
      });
    } catch (err) {
      console.error('[DEBATI] bootstrap failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Ngarkimi i Debatit dështoi.' });
    }
  });

  /* ── 2. PUBLIC CITIZEN SOCIAL PROFILE (Authoritative Zëri Identity) ── */
  app.get('/api/v1/debati/profile/:targetUid', async (req: Request, res: Response) => {
    const targetUid = req.params.targetUid;
    if (!isSafeDocId(targetUid)) return res.status(400).json({ error: 'Profil i pavlefshëm.' });
    try {
      const flags = await loadFlags();
      if (!flags.publicProfiles) return res.status(403).json({ error: 'Profilet publike janë çaktivizuar përkohësisht.' });

      const callerUid = await deps.optionalUid(req);
      const [userSnap, socialSnap, postsSnap, groupsSnap] = await Promise.all([
        deps.db().collection('users').doc(targetUid).get(),
        deps.db().collection('debati_profiles').doc(targetUid).get(),
        deps.db().collection('forumPosts').where('authorId', '==', targetUid).where('visibility', '==', 'public').limit(30).get(),
        deps.db().collection('debati_group_members').where('userId', '==', targetUid).where('status', '==', 'active').limit(30).get(),
      ]);
      if (!userSnap.exists) return res.status(404).json({ error: 'Qytetari nuk u gjet.' });

      const userData = userSnap.data() as Record<string, unknown>;
      const identity = projectAuthoritativeIdentity(targetUid, userData);
      const social = socialSnap.exists ? (socialSnap.data() as Record<string, unknown>) : {};
      const isPrivate = social.isPrivate === true;
      const followingIds = Array.isArray(userData.followingIds) ? (userData.followingIds as string[]) : [];

      return res.json({
        identity,
        coverUrl: isHttpsOrLocalUrl(social.coverUrl) ? String(social.coverUrl) : '',
        isPrivate,
        followingCount: followingIds.length,
        joinedGroupsCount: groupsSnap.size,
        postsCount: postsSnap.size,
        isSelf: callerUid === targetUid,
      });
    } catch (err) {
      console.error('[DEBATI] profile failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Profili nuk u ngarkua.' });
    }
  });

  app.patch('/api/v1/debati/profile', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni me një llogari qytetari.' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updates: Record<string, unknown> = {
      isPrivate: body.isPrivate === true,
      allowMentions: body.allowMentions !== false,
      storyVisibility: ['public', 'followers'].includes(String(body.storyVisibility)) ? body.storyVisibility : 'public',
      updatedAt: new Date().toISOString(),
    };
    if (body.coverUrl !== undefined) {
      updates.coverUrl = isHttpsOrLocalUrl(body.coverUrl) ? String(body.coverUrl) : '';
    }
    await deps.db().collection('debati_profiles').doc(ctx.uid).set(updates, { merge: true });
    return res.json({ ok: true, profile: updates });
  });

  /* ── 3. CREATE POST (All 10 Post Types + Poll + Media + Group + Quote) ── */
  app.post('/api/v1/debati/posts', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    try {
      const [flags, ctx] = await Promise.all([loadFlags(), callerIdentityAndRole(req)]);
      if (flags.maintenanceMode && !ctx?.debatiRole) {
        return res.status(503).json({ error: 'Debati është në mirëmbajtje të përkohshme.' });
      }
      if (!ctx || ctx.isGuest || ctx.isBanned) {
        return res.status(403).json({ error: 'Kyçuni në llogarinë tuaj Zëri për të publikuar në Debat.' });
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawIdemKey = String(req.headers['idempotency-key'] ?? body.idempotencyKey ?? '').trim();
      const safeIdemKey = rawIdemKey && /^[A-Za-z0-9_-]{8,96}$/.test(rawIdemKey) ? rawIdemKey : null;
      const idemDocId = safeIdemKey ? `${ctx.uid}_${safeIdemKey}` : null;
      if (idemDocId) {
        const existingIdem = await deps.db().collection('debati_idempotency').doc(idemDocId).get();
        if (existingIdem.exists) {
          const prev = existingIdem.data() as { postId?: string; createdAtMs?: number } | undefined;
          if (prev?.postId && Date.now() - (prev.createdAtMs ?? 0) < 86_400_000) {
            return res.status(200).json({ ok: true, id: prev.postId, idempotentReplay: true });
          }
        }
      }

      const content = clip(body.content, 5000);
      const postType = clip(body.postType, 30) || 'text';
      const category = clip(body.category, 60) || 'Komunitete Lokale';
      const municipality = clip(body.municipality, 60) || ctx.identity.municipality;
      const visibility = ['public', 'followers', 'group'].includes(String(body.visibility))
        ? String(body.visibility)
        : 'public';
      const groupId = isSafeDocId(body.groupId) ? String(body.groupId) : null;
      const mediaUrls = Array.isArray(body.mediaUrls)
        ? body.mediaUrls.filter(isHttpsOrLocalUrl).map(String).slice(0, 6)
        : [];
      const videoUrl = isHttpsOrLocalUrl(body.videoUrl) ? String(body.videoUrl) : null;
      const linkUrl = isHttpsOrLocalUrl(body.linkUrl) ? String(body.linkUrl) : null;
      const youtubeUrl = isHttpsOrLocalUrl(body.youtubeUrl) ? String(body.youtubeUrl) : null;
      const audioCredit = clip(body.audioCredit, 120) || null;
      const audioUrl = isHttpsOrLocalUrl(body.audioUrl) ? String(body.audioUrl).slice(0, 600) : null;
      const audioArtwork = isHttpsOrLocalUrl(body.audioArtwork) ? String(body.audioArtwork).slice(0, 600) : null;
      const audioStartSec =
        typeof body.audioStartSec === 'number' && Number.isFinite(body.audioStartSec)
          ? Math.max(0, Math.min(60, Math.round(body.audioStartSec)))
          : 0;
      const copyrightDeclared = body.copyrightDeclared === true;
      const quotePostId = isSafeDocId(body.quotePostId) ? String(body.quotePostId) : null;

      if (videoUrl && !flags.videoUploads) {
        return res.status(403).json({ error: 'Ngarkimi i videove është çaktivizuar aktualisht.' });
      }
      if (!content && mediaUrls.length === 0 && !videoUrl && !youtubeUrl && !body.poll) {
        return res.status(400).json({ error: 'Shkruani përmbajtjen ose bashkëngjitni foto/video/sondazh.' });
      }
      if (content) {
        const spam = evaluateTextSpamHeuristics(content, { allowShort: true });
        if (spam.blocked) {
          return res.status(400).json({ error: spam.reasonSq || 'Përmbajtja u bllokua nga filtri anti-spam.' });
        }
      }

      // If posting inside a group, confirm active membership
      let groupName: string | null = null;
      if (groupId) {
        const [gSnap, mSnap] = await Promise.all([
          deps.db().collection('debati_groups').doc(groupId).get(),
          deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`).get(),
        ]);
        if (!gSnap.exists) return res.status(404).json({ error: 'Grupi nuk ekziston.' });
        const gData = gSnap.data() ?? {};
        if (gData.privacy !== 'public' && (!mSnap.exists || mSnap.data()?.status !== 'active')) {
          return res.status(403).json({ error: 'Duhet të jeni anëtar i grupit për të postuar këtu.' });
        }
        groupName = clip(gData.name, 120);
      }

      // Optional Poll validation
      let poll: { question: string; options: Array<{ id: string; text: string; votes: string[] }>; totalVotes: number } | null = null;
      if (body.poll && typeof body.poll === 'object') {
        if (!flags.polls) return res.status(403).json({ error: 'Sondazhet janë çaktivizuar aktualisht.' });
        const rawPoll = body.poll as { question?: unknown; options?: unknown[] };
        const q = clip(rawPoll.question, 240) || clip(content, 240);
        const opts = Array.isArray(rawPoll.options)
          ? rawPoll.options.map((o) => clip(o, 120)).filter(Boolean).slice(0, 6)
          : [];
        if (opts.length >= 2) {
          poll = {
            question: q,
            options: opts.map((text, idx) => ({ id: `opt_${idx + 1}`, text, votes: [] })),
            totalVotes: 0,
          };
        }
      }

      let quoteSnapshot: Record<string, unknown> | null = null;
      if (quotePostId) {
        const qSnap = await deps.db().collection('forumPosts').doc(quotePostId).get();
        if (qSnap.exists && !qSnap.data()?.deletedAt) {
          const qd = qSnap.data()!;
          quoteSnapshot = {
            id: qSnap.id,
            authorName: clip(qd.authorName, 120),
            content: clip(qd.content, 280),
          };
        }
      }

      const hashtags = Array.from(new Set((content.match(/#[\p{L}\p{N}_]{2,32}/gu) ?? []).map((h) => h.slice(1).toLowerCase()))).slice(0, 10);

      const postDoc = {
        authorId: ctx.uid,
        authorName: ctx.identity.name,
        authorUsername: ctx.identity.username,
        authorAvatar: ctx.identity.avatar,
        authorVerified: ctx.identity.isVerified,
        content,
        postType,
        category,
        municipality,
        visibility: groupId && visibility === 'group' ? 'public' : visibility,
        groupOnly: visibility === 'group',
        groupId,
        groupName,
        imageUrl: mediaUrls[0] ?? null,
        mediaUrls,
        videoUrl,
        linkUrl,
        youtubeUrl,
        audioCredit,
        audioUrl,
        audioArtwork,
        audioStartSec,
        copyrightDeclared,
        poll,
        quotePostId,
        quoteSnapshot,
        hashtags,
        likes: [],
        reposts: [],
        comments: [],
        reactions: {},
        viewCount: 0,
        version: 1,
        revisionHistory: [],
        isHidden: false,
        isAd: false,
        createdAt: FieldValue.serverTimestamp(),
        createdAtIso: new Date().toISOString(),
      };

      const created = await deps.db().collection('forumPosts').add(postDoc);
      if (idemDocId) {
        await deps.db().collection('debati_idempotency').doc(idemDocId).set({
          uid: ctx.uid,
          postId: created.id,
          createdAtMs: Date.now(),
        }).catch(() => {});
      }
      if (groupId) {
        await deps.db().collection('debati_groups').doc(groupId).update({
          postsCount: FieldValue.increment(1),
          lastActivityAt: new Date().toISOString(),
        }).catch(() => {});
      }

      return res.status(201).json({ ok: true, id: created.id, version: 1 });
    } catch (err) {
      console.error('[DEBATI] create post failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Postimi nuk u publikua. Provoni përsëri.' });
    }
  });

  /* ── 3A. SERVER-PERSISTED POST DRAFTS (Max 20 per citizen, owner-only) ── */
  app.get('/api/v1/debati/drafts', deps.requireAuth, async (req: Request, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const snap = await deps.db().collection('debati_drafts').where('authorId', '==', uid).limit(20).get();
      const drafts = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .sort((a, b) => Number((b as Record<string, unknown>).updatedAtMs ?? 0) - Number((a as Record<string, unknown>).updatedAtMs ?? 0));
      return res.json({ drafts });
    } catch (err) {
      console.error('[DEBATI] list drafts failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Draftet nuk u ngarkuan.' });
    }
  });

  app.post('/api/v1/debati/drafts', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    try {
      const ctx = await callerIdentityAndRole(req);
      if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të ruajtur drafte.' });
      const body = (req.body ?? {}) as Record<string, unknown>;
      const content = clip(body.content, 5000);
      const mediaUrls = Array.isArray(body.mediaUrls) ? body.mediaUrls.filter(isHttpsOrLocalUrl).map(String).slice(0, 6) : [];
      if (!content && mediaUrls.length === 0 && !body.poll) {
        return res.status(400).json({ error: 'Drafti nuk mund të jetë bosh.' });
      }
      const existingId = isSafeDocId(body.id) ? String(body.id) : null;
      const draftData = {
        authorId: ctx.uid,
        content,
        postType: clip(body.postType, 30) || 'text',
        category: clip(body.category, 60) || 'Komunitete Lokale',
        municipality: clip(body.municipality, 60) || ctx.identity.municipality,
        visibility: ['public', 'followers', 'group'].includes(String(body.visibility)) ? String(body.visibility) : 'public',
        groupId: isSafeDocId(body.groupId) ? String(body.groupId) : null,
        mediaUrls,
        poll: body.poll && typeof body.poll === 'object' ? body.poll : null,
        updatedAtIso: new Date().toISOString(),
        updatedAtMs: Date.now(),
      };
      if (existingId) {
        const ref = deps.db().collection('debati_drafts').doc(existingId);
        const snap = await ref.get();
        if (!snap.exists || snap.data()?.authorId !== ctx.uid) {
          return res.status(404).json({ error: 'Drafti nuk u gjet.' });
        }
        await ref.set(draftData, { merge: true });
        return res.json({ ok: true, id: existingId, draft: { id: existingId, ...draftData } });
      }
      const currentSnap = await deps.db().collection('debati_drafts').where('authorId', '==', ctx.uid).limit(20).get();
      if (currentSnap.docs.length >= 20) {
        return res.status(409).json({ error: 'Keni arritur kufirin prej 20 draftesh. Fshini një draft ekzistues.' });
      }
      const added = await deps.db().collection('debati_drafts').add({ ...draftData, createdAtMs: Date.now() });
      return res.status(201).json({ ok: true, id: added.id, draft: { id: added.id, ...draftData } });
    } catch (err) {
      console.error('[DEBATI] save draft failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Drafti nuk u ruajt.' });
    }
  });

  app.delete('/api/v1/debati/drafts/:draftId', deps.requireAuth, async (req: Request, res: Response) => {
    const uid = req.user?.uid;
    const draftId = req.params.draftId;
    if (!uid || !isSafeDocId(draftId)) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });
    const ref = deps.db().collection('debati_drafts').doc(draftId);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.authorId !== uid) return res.status(404).json({ error: 'Drafti nuk u gjet.' });
    await ref.delete();
    return res.json({ ok: true });
  });

  /* ── 3B. RANKED SOCIAL FEED & LIKE / REPOST TRANSACTIONS ── */
  app.get('/api/v1/debati/feed', async (req: Request, res: Response) => {
    try {
      const uid = await deps.optionalUid(req);
      const filter = clip(req.query.filter, 30) || 'for_you';
      const groupIdFilter = isSafeDocId(req.query.groupId) ? String(req.query.groupId) : null;
      const authorIdFilter = isSafeDocId(req.query.authorId) ? String(req.query.authorId) : null;
      const categoryFilter = clip(req.query.category, 60);
      const muniFilter = clip(req.query.municipality, 60);
      const pageLimit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 60);

      let viewerMuni = 'Kosovë';
      let followingIds = new Set<string>();
      let joinedGroupIds = new Set<string>();
      let bookmarkedIds = new Set<string>();

      if (uid) {
        const [uSnap, memSnap, bmSnap] = await Promise.all([
          deps.db().collection('users').doc(uid).get(),
          deps.db().collection('debati_group_members').where('userId', '==', uid).where('status', '==', 'active').limit(200).get(),
          deps.db().collection('debati_bookmarks').where('userId', '==', uid).limit(200).get(),
        ]);
        const ud = uSnap.data() ?? {};
        viewerMuni = clip(ud.municipality, 60) || 'Kosovë';
        if (Array.isArray(ud.followingIds)) followingIds = new Set(ud.followingIds.map(String));
        joinedGroupIds = new Set(memSnap.docs.map((d) => String(d.data().groupId ?? '')).filter(Boolean));
        bookmarkedIds = new Set(bmSnap.docs.map((d) => String(d.data().postId ?? '')).filter(Boolean));
      }

      const snap = await deps.db().collection('forumPosts').limit(200).get();
      const rawDocs = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const ts = data.createdAt as { toMillis?: () => number } | undefined;
        const createdAtMs =
          typeof ts?.toMillis === 'function'
            ? ts.toMillis()
            : data.createdAtIso
              ? Date.parse(String(data.createdAtIso)) || Date.now()
              : Date.now();
        return { id: d.id, createdAtMs, data };
      });

      const visible = rawDocs.filter(({ id, data }) => {
        if (data.deletedAt || data.isHidden === true) return false;
        const vis = String(data.visibility ?? 'public');
        const authorId = String(data.authorId ?? '');
        const postGroupId = data.groupId ? String(data.groupId) : null;
        if (vis === 'followers' && authorId !== uid && !followingIds.has(authorId)) return false;
        if (data.groupOnly === true && postGroupId && !joinedGroupIds.has(postGroupId) && authorId !== uid) return false;
        if (groupIdFilter && postGroupId !== groupIdFilter) return false;
        if (authorIdFilter && authorId !== authorIdFilter) return false;
        if (categoryFilter && String(data.category ?? '') !== categoryFilter) return false;
        if (muniFilter && muniFilter !== 'Gjithë Kosova' && String(data.municipality ?? '') !== muniFilter) return false;
        if (filter === 'following' && authorId !== uid && !followingIds.has(authorId)) return false;
        if (filter === 'groups' && !postGroupId) return false;
        if (filter === 'local' && viewerMuni && String(data.municipality ?? '') !== viewerMuni) return false;
        if (filter === 'saved' && !bookmarkedIds.has(id)) return false;
        return true;
      });

      // Resolve authoritative verification flags from Zëri `users/{uid}` so verified ticks are never stale
      const authorIds = Array.from(new Set(visible.map((p) => String(p.data.authorId ?? '')).filter(isSafeDocId))).slice(0, 80);
      const authorVerifiedMap = new Map<string, { isVerified: boolean; name: string; avatar: string; username: string }>();
      await Promise.all(
        authorIds.map(async (aid) => {
          const us = await deps.db().collection('users').doc(aid).get();
          if (us.exists) {
            const proj = projectAuthoritativeIdentity(aid, us.data() as Record<string, unknown>);
            authorVerifiedMap.set(aid, {
              isVerified: proj.isVerified,
              name: proj.name,
              avatar: proj.avatar,
              username: proj.username,
            });
          }
        }),
      );

      const enriched = visible.map(({ id, createdAtMs, data }) => {
        const likes = Array.isArray(data.likes) ? (data.likes as string[]) : [];
        const reposts = Array.isArray(data.reposts) ? (data.reposts as string[]) : [];
        const comments = Array.isArray(data.comments) ? (data.comments as unknown[]) : [];
        const authorId = String(data.authorId ?? '');
        const authInfo = authorVerifiedMap.get(authorId);
        const rankScore = scoreFeedPost(
          {
            createdAtMs,
            authorId,
            municipality: String(data.municipality ?? ''),
            groupId: data.groupId ? String(data.groupId) : null,
            likesCount: likes.length,
            commentsCount: comments.length,
            repostsCount: reposts.length,
            hasMedia: Boolean(data.imageUrl || data.videoUrl || (Array.isArray(data.mediaUrls) && data.mediaUrls.length > 0)),
            hasPoll: Boolean(data.poll),
          },
          { uid: uid ?? '', municipality: viewerMuni, followingIds, joinedGroupIds },
        );
        return {
          id,
          createdAtMs,
          rankScore,
          authorId,
          authorName: authInfo?.name || clip(data.authorName, 120) || 'Qytetar',
          authorUsername: authInfo?.username || clip(data.authorUsername, 30) || toUsername(String(data.authorName ?? ''), authorId),
          authorAvatar: authInfo?.avatar || (isHttpsOrLocalUrl(data.authorAvatar) ? String(data.authorAvatar) : ''),
          authorVerified: authInfo ? authInfo.isVerified : Boolean(data.authorVerified),
          content: String(data.content ?? ''),
          postType: String(data.postType ?? 'text'),
          category: String(data.category ?? 'Komunitete Lokale'),
          municipality: String(data.municipality ?? 'Kosovë'),
          visibility: String(data.visibility ?? 'public'),
          groupId: data.groupId ? String(data.groupId) : null,
          groupName: data.groupName ? String(data.groupName) : null,
          imageUrl: data.imageUrl ? String(data.imageUrl) : null,
          mediaUrls: Array.isArray(data.mediaUrls) ? (data.mediaUrls as string[]) : data.imageUrl ? [String(data.imageUrl)] : [],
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
          hashtags: Array.isArray(data.hashtags) ? (data.hashtags as string[]) : [],
          likes,
          reposts,
          comments,
          reactions: (data.reactions && typeof data.reactions === 'object') ? data.reactions : {},
          viewCount: typeof data.viewCount === 'number' ? data.viewCount : 0,
          editedAt: data.editedAt ? true : false,
          version: Number.isInteger(data.version) && Number(data.version) >= 1 ? Number(data.version) : 1,
          revisionCount: Array.isArray(data.revisionHistory) ? data.revisionHistory.length : 0,
          pollLocked: Boolean(
            data.poll &&
            typeof data.poll === 'object' &&
            (Number((data.poll as { totalVotes?: unknown }).totalVotes) > 0 ||
              (Array.isArray((data.poll as { options?: Array<{ votes?: unknown[] }> }).options) &&
                (data.poll as { options: Array<{ votes?: unknown[] }> }).options.some((o) => Array.isArray(o?.votes) && o.votes.length > 0))),
          ),
        };
      });

      if (filter === 'latest') {
        enriched.sort((a, b) => b.createdAtMs - a.createdAtMs);
      } else if (filter === 'popular') {
        enriched.sort((a, b) => (b.likes.length * 2 + b.comments.length * 3 + b.reposts.length * 2) - (a.likes.length * 2 + a.comments.length * 3 + a.reposts.length * 2));
      } else {
        enriched.sort((a, b) => b.rankScore - a.rankScore || b.createdAtMs - a.createdAtMs);
      }

      return res.json({ posts: enriched.slice(0, pageLimit) });
    } catch (err) {
      console.error('[DEBATI] feed failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Rrjedha nuk u ngarkua.' });
    }
  });

  app.post('/api/v1/debati/posts/:postId/toggle-like', deps.requireAuth, async (req: Request, res: Response) => {
    const postId = req.params.postId;
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned || !isSafeDocId(postId)) {
      return res.status(403).json({ error: 'Kyçuni për të pëlqyer postimin.' });
    }
    const postRef = deps.db().collection('forumPosts').doc(postId);
    let liked = false;
    let missing = false;
    let authorId = '';
    await deps.db().runTransaction(async (tx) => {
      const snap = await tx.get(postRef);
      if (!snap.exists || snap.data()?.deletedAt) {
        missing = true;
        return;
      }
      authorId = String(snap.data()?.authorId ?? '');
      const cur = Array.isArray(snap.data()?.likes) ? (snap.data()!.likes as string[]) : [];
      liked = !cur.includes(ctx.uid);
      const next = liked ? [...cur, ctx.uid] : cur.filter((u) => u !== ctx.uid);
      tx.update(postRef, { likes: next });
    });
    if (missing) return res.status(404).json({ error: 'Postimi nuk u gjet.' });
    if (liked && authorId && authorId !== ctx.uid) {
      await deps.db().collection('notifications').doc(`debati_like_${postId}_${ctx.uid}`).set({
        title: `${ctx.identity.name} pëlqeu postimin tuaj`,
        message: 'Një reagim i ri në Debatin Qytetar.',
        channel: 'forum',
        category: 'forum_like',
        audience: 'user',
        userId: authorId,
        actorId: ctx.uid,
        actorName: ctx.identity.name,
        postId,
        link: '/debati',
        state: 'published',
        isRead: false,
        createdAt: new Date().toISOString(),
      }, { merge: true }).catch(() => {});
    }
    return res.json({ ok: true, liked });
  });

  app.post('/api/v1/debati/posts/:postId/toggle-repost', deps.requireAuth, async (req: Request, res: Response) => {
    const postId = req.params.postId;
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned || !isSafeDocId(postId)) {
      return res.status(403).json({ error: 'Kyçuni për të ripostuar.' });
    }
    const postRef = deps.db().collection('forumPosts').doc(postId);
    let reposted = false;
    let missing = false;
    await deps.db().runTransaction(async (tx) => {
      const snap = await tx.get(postRef);
      if (!snap.exists || snap.data()?.deletedAt) {
        missing = true;
        return;
      }
      const cur = Array.isArray(snap.data()?.reposts) ? (snap.data()!.reposts as string[]) : [];
      reposted = !cur.includes(ctx.uid);
      const next = reposted ? [...cur, ctx.uid] : cur.filter((u) => u !== ctx.uid);
      tx.update(postRef, { reposts: next });
    });
    if (missing) return res.status(404).json({ error: 'Postimi nuk u gjet.' });
    return res.json({ ok: true, reposted });
  });

  /* ── 4. BOOKMARKS (Saved Content) ── */
  app.put('/api/v1/debati/bookmarks/:postId', deps.requireAuth, async (req: Request, res: Response) => {
    const uid = req.user?.uid;
    const postId = req.params.postId;
    if (!uid || !isSafeDocId(postId)) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });
    await deps.db().collection('debati_bookmarks').doc(`${uid}_${postId}`).set({
      userId: uid,
      postId,
      createdAt: new Date().toISOString(),
    });
    return res.json({ ok: true, saved: true });
  });

  app.delete('/api/v1/debati/bookmarks/:postId', deps.requireAuth, async (req: Request, res: Response) => {
    const uid = req.user?.uid;
    const postId = req.params.postId;
    if (!uid || !isSafeDocId(postId)) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });
    await deps.db().collection('debati_bookmarks').doc(`${uid}_${postId}`).delete().catch(() => {});
    return res.json({ ok: true, saved: false });
  });

  /* ── 5. NESTED GROUPS ENGINE ── */
  app.get('/api/v1/debati/groups', async (req: Request, res: Response) => {
    try {
      const uid = await deps.optionalUid(req);
      const snap = await deps.db().collection('debati_groups').limit(250).get();
      const groups = snap.docs
        .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((g) => g.isRestricted !== true);

      const myMemberships: Record<string, { role: string; status: string }> = {};
      if (uid) {
        const mSnap = await deps.db().collection('debati_group_members').where('userId', '==', uid).limit(250).get();
        mSnap.docs.forEach((d) => {
          const md = d.data();
          myMemberships[String(md.groupId)] = { role: String(md.role ?? 'member'), status: String(md.status ?? 'active') };
        });
      }
      return res.json({ groups, myMemberships });
    } catch (err) {
      console.error('[DEBATI] list groups failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Grupet nuk u ngarkuan.' });
    }
  });

  app.post('/api/v1/debati/groups', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    try {
      const [flags, ctx] = await Promise.all([loadFlags(), callerIdentityAndRole(req)]);
      if (!flags.groupCreation) return res.status(403).json({ error: 'Krijimi i grupeve është çaktivizuar përkohësisht.' });
      if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të krijuar një grup.' });

      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = clip(body.name, 90);
      const description = clip(body.description, 800);
      const category = clip(body.category, 60) || 'Komunitete Lokale';
      const municipality = clip(body.municipality, 60) || 'Gjithë Kosova';
      const privacy = ['public', 'private', 'invite_only'].includes(String(body.privacy))
        ? String(body.privacy)
        : 'public';
      const rules = Array.isArray(body.rules) ? body.rules.map((r) => clip(r, 200)).filter(Boolean).slice(0, 10) : [];
      const avatarUrl = isHttpsOrLocalUrl(body.avatarUrl) ? String(body.avatarUrl) : '';
      const coverUrl = isHttpsOrLocalUrl(body.coverUrl) ? String(body.coverUrl) : '';
      const parentGroupId = isSafeDocId(body.parentGroupId) ? String(body.parentGroupId) : null;

      if (name.length < 3) return res.status(400).json({ error: 'Emri i grupit duhet të ketë të paktën 3 shkronja.' });

      let parentAncestors: string[] = [];
      let parentName: string | null = null;
      if (parentGroupId) {
        const parentSnap = await deps.db().collection('debati_groups').doc(parentGroupId).get();
        if (!parentSnap.exists) return res.status(404).json({ error: 'Grupi prind nuk ekziston.' });
        const pd = parentSnap.data() ?? {};
        parentAncestors = Array.isArray(pd.ancestors) ? (pd.ancestors as string[]) : [];
        parentName = clip(pd.name, 90);
      }

      const hierarchy = validateGroupHierarchy({ parentId: parentGroupId, parentAncestors });
      if (hierarchy.ok === false) return res.status(400).json({ error: hierarchy.error });

      const groupRef = deps.db().collection('debati_groups').doc();
      const nowIso = new Date().toISOString();
      const groupDoc = {
        name,
        description,
        category,
        municipality,
        privacy,
        rules,
        avatarUrl,
        coverUrl,
        parentGroupId,
        parentName,
        ancestors: hierarchy.ancestors,
        depth: hierarchy.depth,
        ownerId: ctx.uid,
        ownerName: ctx.identity.name,
        membersCount: 1,
        postsCount: 0,
        isRestricted: false,
        createdAt: nowIso,
        lastActivityAt: nowIso,
      };

      await Promise.all([
        groupRef.set(groupDoc),
        deps.db().collection('debati_group_members').doc(`${groupRef.id}_${ctx.uid}`).set({
          groupId: groupRef.id,
          userId: ctx.uid,
          userName: ctx.identity.name,
          userAvatar: ctx.identity.avatar,
          userVerified: ctx.identity.isVerified,
          role: 'owner',
          status: 'active',
          joinedAt: nowIso,
        }),
      ]);

      return res.status(201).json({ ok: true, id: groupRef.id, group: { id: groupRef.id, ...groupDoc } });
    } catch (err) {
      console.error('[DEBATI] create group failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Grupi nuk u krijua.' });
    }
  });

  app.post('/api/v1/debati/groups/:groupId/join', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    if (!isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për t’u bashkuar në grup.' });

    const gRef = deps.db().collection('debati_groups').doc(groupId);
    const mRef = deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`);
    const [gSnap, mSnap] = await Promise.all([gRef.get(), mRef.get()]);
    if (!gSnap.exists) return res.status(404).json({ error: 'Grupi nuk ekziston.' });
    if (mSnap.exists && mSnap.data()?.status === 'active') {
      return res.json({ ok: true, status: 'active' });
    }

    const privacy = String(gSnap.data()?.privacy ?? 'public');
    if (privacy === 'invite_only' && (!mSnap.exists || mSnap.data()?.status !== 'invited')) {
      return res.status(403).json({ error: 'Ky grup pranon anëtarë vetëm me ftesë.' });
    }
    const nextStatus = privacy === 'private' ? 'pending' : 'active';
    await mRef.set({
      groupId,
      userId: ctx.uid,
      userName: ctx.identity.name,
      userAvatar: ctx.identity.avatar,
      userVerified: ctx.identity.isVerified,
      role: 'member',
      status: nextStatus,
      joinedAt: new Date().toISOString(),
    });
    if (nextStatus === 'active') {
      await gRef.update({ membersCount: FieldValue.increment(1) }).catch(() => {});
    }
    return res.json({ ok: true, status: nextStatus });
  });

  app.post('/api/v1/debati/groups/:groupId/leave', deps.requireAuth, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    const uid = req.user?.uid;
    if (!uid || !isSafeDocId(groupId)) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });
    const mRef = deps.db().collection('debati_group_members').doc(`${groupId}_${uid}`);
    const mSnap = await mRef.get();
    if (!mSnap.exists) return res.json({ ok: true });
    if (mSnap.data()?.role === 'owner') {
      return res.status(400).json({ error: 'Themeluesi i grupit duhet të caktojë një pronar të ri para largimit.' });
    }
    const wasActive = mSnap.data()?.status === 'active';
    await mRef.delete();
    if (wasActive) {
      await deps.db().collection('debati_groups').doc(groupId).update({ membersCount: FieldValue.increment(-1) }).catch(() => {});
    }
    return res.json({ ok: true });
  });

  app.get('/api/v1/debati/groups/:groupId/members', deps.requireAuth, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    if (!isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const snap = await deps.db().collection('debati_group_members').where('groupId', '==', groupId).limit(200).get();
    return res.json({ members: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  });

  app.patch('/api/v1/debati/groups/:groupId/members/:targetUid', deps.requireAuth, async (req: Request, res: Response) => {
    const { groupId, targetUid } = req.params;
    if (!isSafeDocId(groupId) || !isSafeDocId(targetUid)) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest) return res.status(403).json({ error: 'Qasja e ndaluar.' });

    const callerMember = await deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`).get();
    const callerGroupRole = String(callerMember.data()?.role ?? '');
    const isGroupAdmin = ['owner', 'admin', 'moderator'].includes(callerGroupRole) || hasDebatiPermission(ctx.debatiRole, 'groups');
    if (!isGroupAdmin) return res.status(403).json({ error: 'Vetëm administratorët e grupit mund të menaxhojnë anëtarët.' });

    const action = String((req.body ?? {}).action ?? '');
    const targetRef = deps.db().collection('debati_group_members').doc(`${groupId}_${targetUid}`);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) return res.status(404).json({ error: 'Anëtari nuk u gjet.' });

    if (action === 'approve' && targetSnap.data()?.status === 'pending') {
      await Promise.all([
        targetRef.update({ status: 'active', approvedAt: new Date().toISOString() }),
        deps.db().collection('debati_groups').doc(groupId).update({ membersCount: FieldValue.increment(1) }),
        logGroupAudit(groupId, ctx.uid, ctx.identity.name, 'member_approve', targetUid),
      ]);
      return res.json({ ok: true });
    }
    if (action === 'set_role') {
      const newRole = String((req.body ?? {}).role ?? 'member');
      if (!['admin', 'moderator', 'member'].includes(newRole)) return res.status(400).json({ error: 'Rol i pavlefshëm.' });
      await Promise.all([
        targetRef.update({ role: newRole }),
        logGroupAudit(groupId, ctx.uid, ctx.identity.name, 'member_role', targetUid, { role: newRole }),
      ]);
      return res.json({ ok: true });
    }
    if (action === 'remove') {
      const wasActive = targetSnap.data()?.status === 'active';
      await targetRef.delete();
      if (wasActive) {
        await deps.db().collection('debati_groups').doc(groupId).update({ membersCount: FieldValue.increment(-1) }).catch(() => {});
      }
      await logGroupAudit(groupId, ctx.uid, ctx.identity.name, 'member_remove', targetUid);
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Veprim i panjohur.' });
  });

  async function logGroupAudit(
    groupId: string,
    actorUid: string,
    actorName: string,
    action: string,
    targetId: string,
    detail?: Record<string, unknown>,
  ) {
    await deps.db().collection('debati_groups').doc(groupId).collection('audit_logs').add({
      groupId,
      actorUid,
      actorName,
      action,
      targetId,
      detail: detail ?? {},
      createdAt: new Date().toISOString(),
      createdAtMs: Date.now(),
    }).catch(() => {});
  }

  /* ── 5B. P4: GROUP GOVERNANCE (SETTINGS, RULES, PINNED NOTICE, EXPIRY INVITES & LOCAL AUDIT LOG) ── */
  app.patch('/api/v1/debati/groups/:groupId', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    if (!isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Qasja e ndaluar.' });

    const [gSnap, callerMember] = await Promise.all([
      deps.db().collection('debati_groups').doc(groupId).get(),
      deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`).get(),
    ]);
    if (!gSnap.exists) return res.status(404).json({ error: 'Grupi nuk ekziston.' });
    const callerRole = String(callerMember.data()?.role ?? '');
    if (!['owner', 'admin'].includes(callerRole) && !hasDebatiPermission(ctx.debatiRole, 'groups')) {
      return res.status(403).json({ error: 'Vetëm themeluesi ose administratorët e grupit mund të ndryshojnë cilësimet.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (typeof body.description === 'string') patch.description = clip(body.description, 800);
    if (typeof body.pinnedNotice === 'string') patch.pinnedNotice = clip(body.pinnedNotice, 500);
    if (Array.isArray(body.rules)) patch.rules = body.rules.map((r) => clip(r, 200)).filter(Boolean).slice(0, 10);
    if (['public', 'private', 'invite_only'].includes(String(body.privacy))) patch.privacy = String(body.privacy);

    await deps.db().collection('debati_groups').doc(groupId).update(patch);
    await logGroupAudit(groupId, ctx.uid, ctx.identity.name, 'update_settings', groupId, { fields: Object.keys(patch) });
    return res.json({ ok: true, group: { id: groupId, ...gSnap.data(), ...patch } });
  });

  app.get('/api/v1/debati/groups/:groupId/audit-logs', deps.requireAuth, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    if (!isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest) return res.status(403).json({ error: 'Qasja e ndaluar.' });

    const callerMember = await deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`).get();
    const callerRole = String(callerMember.data()?.role ?? '');
    if (!['owner', 'admin', 'moderator'].includes(callerRole) && !hasDebatiPermission(ctx.debatiRole, 'groups')) {
      return res.status(403).json({ error: 'Vetëm drejtuesit e grupit shohin regjistrin e auditimit.' });
    }
    const snap = await deps.db().collection('debati_groups').doc(groupId).collection('audit_logs').limit(100).get();
    const logs = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
      .sort((a, b) => Number((b as Record<string, unknown>).createdAtMs ?? 0) - Number((a as Record<string, unknown>).createdAtMs ?? 0));
    return res.json({ logs });
  });

  app.post('/api/v1/debati/groups/:groupId/invites', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    if (!isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Qasja e ndaluar.' });

    const [gSnap, callerMember] = await Promise.all([
      deps.db().collection('debati_groups').doc(groupId).get(),
      deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`).get(),
    ]);
    if (!gSnap.exists) return res.status(404).json({ error: 'Grupi nuk ekziston.' });
    const callerRole = String(callerMember.data()?.role ?? '');
    if (!['owner', 'admin', 'moderator'].includes(callerRole) && !hasDebatiPermission(ctx.debatiRole, 'groups')) {
      return res.status(403).json({ error: 'Vetëm administratorët ose moderatorët mund të krijojnë ftesa.' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const expiresInHours = Math.min(168, Math.max(1, Number(body.expiresInHours) || 24));
    const maxUses = Math.min(500, Math.max(1, Number(body.maxUses) || 25));
    const code = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const nowMs = Date.now();
    const expiresAtMs = nowMs + expiresInHours * 3_600_000;
    const inviteDoc = {
      code,
      groupId,
      groupName: clip(gSnap.data()?.name, 90),
      createdBy: ctx.uid,
      createdByName: ctx.identity.name,
      maxUses,
      uses: 0,
      expiresAtMs,
      expiresAtIso: new Date(expiresAtMs).toISOString(),
      createdAtIso: new Date(nowMs).toISOString(),
    };
    await deps.db().collection('debati_group_invites').doc(code).set(inviteDoc);
    await logGroupAudit(groupId, ctx.uid, ctx.identity.name, 'invite_create', code, { expiresInHours, maxUses });
    return res.status(201).json({ ok: true, invite: inviteDoc });
  });

  app.post('/api/v1/debati/groups/invites/:code/redeem', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const code = String(req.params.code ?? '').trim();
    if (!/^inv_[a-z0-9_]{6,40}$/i.test(code)) return res.status(400).json({ error: 'Kodi i ftesës nuk është i vlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të pranuar ftesën.' });

    const invRef = deps.db().collection('debati_group_invites').doc(code);
    const invSnap = await invRef.get();
    if (!invSnap.exists) return res.status(404).json({ error: 'Ftesa nuk u gjet.' });
    const inv = invSnap.data() as { groupId?: string; expiresAtMs?: number; maxUses?: number; uses?: number };
    const groupId = String(inv.groupId ?? '');
    if (!isSafeDocId(groupId)) return res.status(404).json({ error: 'Grupi nuk u gjet.' });
    if (Date.now() > Number(inv.expiresAtMs ?? 0)) return res.status(410).json({ error: 'Kjo ftesë ka skaduar.' });
    if (Number(inv.uses ?? 0) >= Number(inv.maxUses ?? 1)) return res.status(409).json({ error: 'Kjo ftesë ka arritur kufirin e përdorimeve.' });

    const mRef = deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`);
    const existing = await mRef.get();
    if (existing.exists && existing.data()?.status === 'active') {
      return res.json({ ok: true, groupId, status: 'active', alreadyMember: true });
    }
    await Promise.all([
      mRef.set({
        groupId,
        userId: ctx.uid,
        userName: ctx.identity.name,
        userAvatar: ctx.identity.avatar,
        userVerified: ctx.identity.isVerified,
        role: 'member',
        status: 'active',
        joinedViaInvite: code,
        joinedAt: new Date().toISOString(),
      }),
      deps.db().collection('debati_groups').doc(groupId).update({ membersCount: FieldValue.increment(1) }).catch(() => {}),
      invRef.update({ uses: FieldValue.increment(1) }),
      logGroupAudit(groupId, ctx.uid, ctx.identity.name, 'invite_redeem', code),
    ]);
    return res.json({ ok: true, groupId, status: 'active' });
  });

  /* ── 6. GROUP REAL-TIME CHAT & SHARED FILES ── */
  app.get('/api/v1/debati/groups/:groupId/chat', deps.requireAuth, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    const uid = req.user?.uid;
    if (!uid || !isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const [gSnap, mSnap] = await Promise.all([
      deps.db().collection('debati_groups').doc(groupId).get(),
      deps.db().collection('debati_group_members').doc(`${groupId}_${uid}`).get(),
    ]);
    if (!gSnap.exists) return res.status(404).json({ error: 'Grupi nuk ekziston.' });
    if (gSnap.data()?.privacy !== 'public' && (!mSnap.exists || mSnap.data()?.status !== 'active')) {
      return res.status(403).json({ error: 'Biseda e grupit është vetëm për anëtarët.' });
    }
    const msgs = await deps.db().collection('debati_groups').doc(groupId).collection('chat').orderBy('createdAtMs', 'desc').limit(80).get();
    return res.json({ messages: msgs.docs.map((d) => ({ id: d.id, ...d.data() })).reverse() });
  });

  app.post('/api/v1/debati/groups/:groupId/chat', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const groupId = req.params.groupId;
    if (!isSafeDocId(groupId)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të shkruar në bisedën e grupit.' });

    const mSnap = await deps.db().collection('debati_group_members').doc(`${groupId}_${ctx.uid}`).get();
    if (!mSnap.exists || mSnap.data()?.status !== 'active') {
      return res.status(403).json({ error: 'Bashkohuni në grup për të dërguar mesazhe.' });
    }
    const text = clip((req.body ?? {}).text, 1500);
    const attachmentUrl = isHttpsOrLocalUrl((req.body ?? {}).attachmentUrl) ? String((req.body ?? {}).attachmentUrl) : null;
    const attachmentName = clip((req.body ?? {}).attachmentName, 120) || null;
    if (!text && !attachmentUrl) return res.status(400).json({ error: 'Shkruani një mesazh ose bashkëngjitni skedar.' });

    const msgDoc = {
      senderId: ctx.uid,
      senderName: ctx.identity.name,
      senderAvatar: ctx.identity.avatar,
      senderVerified: ctx.identity.isVerified,
      text,
      attachmentUrl,
      attachmentName,
      createdAt: new Date().toISOString(),
      createdAtMs: Date.now(),
    };
    const added = await deps.db().collection('debati_groups').doc(groupId).collection('chat').add(msgDoc);
    return res.status(201).json({ ok: true, id: added.id, message: { id: added.id, ...msgDoc } });
  });

  /* ── 7. STRUCTURED CIVIC DEBATES ENGINE ── */
  app.get('/api/v1/debati/debates', async (_req: Request, res: Response) => {
    try {
      const snap = await deps.db().collection('debati_debates').orderBy('createdAtMs', 'desc').limit(80).get();
      return res.json({ debates: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch {
      return res.json({ debates: [] });
    }
  });

  app.post('/api/v1/debati/debates', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të hapur një debat publik.' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const question = clip(body.question, 260);
    const context = clip(body.context, 1800);
    const category = (DEBATI_CATEGORIES as readonly string[]).includes(String(body.category))
      ? String(body.category)
      : 'Politikë';
    const municipality = clip(body.municipality, 60) || 'Gjithë Kosova';
    if (question.length < 10) return res.status(400).json({ error: 'Pyetja e debatit duhet të ketë të paktën 10 shkronja.' });

    const docData = {
      question,
      context,
      category,
      municipality,
      authorId: ctx.uid,
      authorName: ctx.identity.name,
      authorVerified: ctx.identity.isVerified,
      status: 'open',
      summary: null,
      proCount: 0,
      conCount: 0,
      followers: [ctx.uid],
      arguments: [],
      methodologyNote: 'Rezultatet pasqyrojnë opinionin e pjesëmarrësve vullnetarë në platformë dhe nuk përbëjnë mostër shkencore reprezentative.',
      createdAt: new Date().toISOString(),
      createdAtMs: Date.now(),
    };
    const created = await deps.db().collection('debati_debates').add(docData);
    return res.status(201).json({ ok: true, id: created.id, debate: { id: created.id, ...docData } });
  });

  app.post('/api/v1/debati/debates/:debateId/arguments', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const debateId = req.params.debateId;
    if (!isSafeDocId(debateId)) return res.status(400).json({ error: 'Debat i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të shtuar argument.' });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const stance = body.stance === 'opposing' ? 'opposing' : 'supporting';
    const claim = clip(body.claim, 1500);
    const sourceUrl = isHttpsOrLocalUrl(body.sourceUrl) ? String(body.sourceUrl) : null;
    const evidenceNote = clip(body.evidenceNote, 400) || null;
    if (claim.length < 10) return res.status(400).json({ error: 'Argumenti duhet të ketë të paktën 10 shkronja.' });

    const ref = deps.db().collection('debati_debates').doc(debateId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Debati nuk u gjet.' });
    if (snap.data()?.status === 'closed') return res.status(409).json({ error: 'Ky debat është mbyllur.' });

    const arg = {
      id: `arg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      stance,
      claim,
      sourceUrl,
      evidenceNote,
      authorId: ctx.uid,
      authorName: ctx.identity.name,
      authorVerified: ctx.identity.isVerified,
      votes: [ctx.uid],
      replies: [],
      createdAt: new Date().toISOString(),
    };

    await ref.update({
      arguments: FieldValue.arrayUnion(arg),
      [stance === 'supporting' ? 'proCount' : 'conCount']: FieldValue.increment(1),
    });
    return res.status(201).json({ ok: true, argument: arg });
  });

  app.post('/api/v1/debati/debates/:debateId/vote', deps.requireAuth, async (req: Request, res: Response) => {
    const debateId = req.params.debateId;
    const argumentId = String((req.body ?? {}).argumentId ?? '');
    const uid = req.user?.uid;
    if (!uid || !isSafeDocId(debateId) || !argumentId) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });

    const ref = deps.db().collection('debati_debates').doc(debateId);
    await deps.db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const args = Array.isArray(snap.data()?.arguments) ? [...(snap.data()!.arguments as Array<Record<string, unknown>>)] : [];
      const updated = args.map((a) => {
        if (a.id !== argumentId) return a;
        const votes = Array.isArray(a.votes) ? (a.votes as string[]) : [];
        const nextVotes = votes.includes(uid) ? votes.filter((v) => v !== uid) : [...votes, uid];
        return { ...a, votes: nextVotes };
      });
      tx.update(ref, { arguments: updated });
    });
    return res.json({ ok: true });
  });

  app.post('/api/v1/debati/debates/:debateId/close', deps.requireAuth, async (req: Request, res: Response) => {
    const debateId = req.params.debateId;
    if (!isSafeDocId(debateId)) return res.status(400).json({ error: 'Debat i pavlefshëm.' });
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest) return res.status(403).json({ error: 'Qasja e ndaluar.' });
    const ref = deps.db().collection('debati_debates').doc(debateId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Debati nuk u gjet.' });
    if (snap.data()?.authorId !== ctx.uid && !hasDebatiPermission(ctx.debatiRole, 'moderation')) {
      return res.status(403).json({ error: 'Vetëm autori ose moderatori mund ta mbyllë debatin.' });
    }
    const summary = clip((req.body ?? {}).summary, 1500) || 'Debati përfundoi. Përmbledhja u arkivua për publikun.';
    await ref.update({ status: 'closed', summary, closedAt: new Date().toISOString() });
    return res.json({ ok: true });
  });

  /* ── 8. COMMUNITY EVENTS ENGINE ── */
  app.get('/api/v1/debati/events', async (_req: Request, res: Response) => {
    try {
      const snap = await deps.db().collection('debati_events').orderBy('eventDate', 'asc').limit(80).get();
      return res.json({ events: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
    } catch {
      return res.json({ events: [] });
    }
  });

  app.post('/api/v1/debati/events', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const [flags, ctx] = await Promise.all([loadFlags(), callerIdentityAndRole(req)]);
    if (!flags.events) return res.status(403).json({ error: 'Moduli i ngjarjeve është çaktivizuar aktualisht.' });
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni për të krijuar një ngjarje.' });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = clip(body.title, 140);
    const description = clip(body.description, 1500);
    const eventDate = clip(body.eventDate, 40);
    const location = clip(body.location, 160) || 'Online';
    const mode = body.mode === 'online' ? 'online' : 'physical';
    const municipality = clip(body.municipality, 60) || ctx.identity.municipality;
    const coverUrl = isHttpsOrLocalUrl(body.coverUrl) ? String(body.coverUrl) : '';
    const groupId = isSafeDocId(body.groupId) ? String(body.groupId) : null;

    if (title.length < 4 || !eventDate) return res.status(400).json({ error: 'Shënoni titullin dhe datën e ngjarjes.' });

    const evDoc = {
      title,
      description,
      eventDate,
      location,
      mode,
      municipality,
      coverUrl,
      groupId,
      organizerId: ctx.uid,
      organizerName: ctx.identity.name,
      organizerVerified: ctx.identity.isVerified,
      goingIds: [ctx.uid],
      interestedIds: [],
      createdAt: new Date().toISOString(),
    };
    const created = await deps.db().collection('debati_events').add(evDoc);
    return res.status(201).json({ ok: true, id: created.id, event: { id: created.id, ...evDoc } });
  });

  app.post('/api/v1/debati/events/:eventId/rsvp', deps.requireAuth, async (req: Request, res: Response) => {
    const eventId = req.params.eventId;
    const uid = req.user?.uid;
    const status = String((req.body ?? {}).status ?? 'going');
    if (!uid || !isSafeDocId(eventId)) return res.status(400).json({ error: 'Kërkesë e pavlefshme.' });

    const ref = deps.db().collection('debati_events').doc(eventId);
    await deps.db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const d = snap.data() ?? {};
      const going = (Array.isArray(d.goingIds) ? (d.goingIds as string[]) : []).filter((id) => id !== uid);
      const interested = (Array.isArray(d.interestedIds) ? (d.interestedIds as string[]) : []).filter((id) => id !== uid);
      if (status === 'going') going.push(uid);
      else if (status === 'interested') interested.push(uid);
      tx.update(ref, { goingIds: going, interestedIds: interested });
    });
    return res.json({ ok: true });
  });

  /* ── 9. DEBATI ADS & ADVERTISER SELF-SERVE CAMPAIGNS ── */
  app.get('/api/v1/debati/ads/active', async (req: Request, res: Response) => {
    try {
      const flags = await loadFlags();
      if (!flags.advertising) return res.json({ campaigns: [] });
      const muni = clip(req.query.municipality, 60);
      const category = clip(req.query.category, 60);
      const seenRaw = clip(req.query.seen, 400);
      const seenIds = new Set(seenRaw ? seenRaw.split(',').map((s) => s.trim()).filter(Boolean) : []);
      const nowIso = new Date().toISOString().slice(0, 10);
      const snap = await deps.db().collection('debati_campaigns').where('status', '==', 'active').limit(30).get();
      const campaigns = snap.docs
        .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((c) => {
          if (c.endDate && String(c.endDate) < nowIso) return false;
          if (muni && c.municipality && c.municipality !== 'Gjithë Kosova' && c.municipality !== muni) return false;
          if (Number(c.budgetEur) > 0 && Number(c.spentEur || 0) >= Number(c.budgetEur)) return false;
          return true;
        })
        .sort(
          (a, b) =>
            rankDebatiAd(
              {
                id: String(b.id),
                municipality: typeof b.municipality === 'string' ? b.municipality : undefined,
                objective: typeof b.objective === 'string' ? b.objective : undefined,
                impressions: Number(b.impressions) || 0,
                clicks: Number(b.clicks) || 0,
                budgetEur: Number(b.budgetEur) || 50,
                spentEur: Number(b.spentEur) || 0,
              },
              { municipality: muni, category, seenIds },
            ) -
            rankDebatiAd(
              {
                id: String(a.id),
                municipality: typeof a.municipality === 'string' ? a.municipality : undefined,
                objective: typeof a.objective === 'string' ? a.objective : undefined,
                impressions: Number(a.impressions) || 0,
                clicks: Number(a.clicks) || 0,
                budgetEur: Number(a.budgetEur) || 50,
                spentEur: Number(a.spentEur) || 0,
              },
              { municipality: muni, category, seenIds },
            ),
        )
        // Never leak advertiser private billing or budget internals publicly
        .map((c) => ({
          id: c.id,
          label: 'Sponsorizuar · Reklamë',
          format: c.format,
          businessName: c.businessName,
          headline: c.headline,
          description: c.description,
          mediaUrl: c.mediaUrl,
          destinationUrl: c.destinationUrl,
          municipality: c.municipality,
        }));
      return res.json({ campaigns });
    } catch {
      return res.json({ campaigns: [] });
    }
  });

  app.get('/api/v1/debati/ads/mine', deps.requireAuth, async (req: Request, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    const snap = await deps.db().collection('debati_campaigns').where('ownerId', '==', uid).limit(50).get();
    return res.json({ campaigns: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  });

  app.post('/api/v1/debati/ads/campaigns', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const [flags, ctx] = await Promise.all([loadFlags(), callerIdentityAndRole(req)]);
    if (!flags.advertising) return res.status(403).json({ error: 'Sistemi i reklamave është çaktivizuar aktualisht.' });
    if (!ctx || ctx.isGuest || ctx.isBanned) return res.status(403).json({ error: 'Kyçuni me llogari të verifikuar për të krijuar fushatë.' });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const businessName = clip(body.businessName, 120) || ctx.identity.name;
    const headline = clip(body.headline, 140);
    const description = clip(body.description, 600);
    const destinationUrl = isHttpsOrLocalUrl(body.destinationUrl) ? String(body.destinationUrl) : '';
    const mediaUrl = isHttpsOrLocalUrl(body.mediaUrl) ? String(body.mediaUrl) : '';
    const format: AdFormat = (AD_FORMATS as readonly string[]).includes(String(body.format))
      ? (body.format as AdFormat)
      : 'sponsored_post';
    const objective = clip(body.objective, 60) || 'Vizita në faqe';
    const municipality = clip(body.municipality, 60) || 'Gjithë Kosova';
    const budgetEur = Math.max(10, Math.min(50000, Number(body.budgetEur) || 50));
    const startDate = clip(body.startDate, 20) || new Date().toISOString().slice(0, 10);
    const endDate = clip(body.endDate, 20) || '';

    if (headline.length < 4 || !destinationUrl) {
      return res.status(400).json({ error: 'Shënoni titullin e reklamës dhe lidhjen e destinacionit (https://...).' });
    }

    const campDoc = {
      ownerId: ctx.uid,
      ownerName: ctx.identity.name,
      businessName,
      headline,
      description,
      destinationUrl,
      mediaUrl,
      format,
      objective,
      municipality, // Geographic targeting only — zero sensitive personal data targeting!
      budgetEur,
      spentEur: 0,
      startDate,
      endDate,
      status: 'pending_approval',
      impressions: 0,
      uniqueReach: 0,
      clicks: 0,
      videoViews: 0,
      createdAt: new Date().toISOString(),
    };
    const created = await deps.db().collection('debati_campaigns').add(campDoc);
    return res.status(201).json({ ok: true, id: created.id, campaign: { id: created.id, ...campDoc } });
  });

  app.patch('/api/v1/debati/ads/campaigns/:id', deps.requireAuth, async (req: Request, res: Response) => {
    const id = req.params.id;
    const uid = req.user?.uid;
    if (!uid || !isSafeDocId(id)) return res.status(400).json({ error: 'Fushatë e pavlefshme.' });
    const ref = deps.db().collection('debati_campaigns').doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.ownerId !== uid) return res.status(403).json({ error: 'Nuk keni qasje në këtë fushatë.' });

    const cur = String(snap.data()?.status ?? '');
    const action = String((req.body ?? {}).action ?? '');
    if (action === 'pause' && cur === 'active') {
      await ref.update({ status: 'paused', updatedAt: new Date().toISOString() });
      return res.json({ ok: true, status: 'paused' });
    }
    if (action === 'resume' && cur === 'paused') {
      await ref.update({ status: 'active', updatedAt: new Date().toISOString() });
      return res.json({ ok: true, status: 'active' });
    }
    return res.status(400).json({ error: ' Ndryshimi i gjendjes nuk lejohet para miratimit nga Admin Debati.' });
  });

  app.post('/api/v1/debati/ads/campaigns/:id/track', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isSafeDocId(id)) return res.status(400).json({ error: 'ID e pavlefshme.' });
    const event = String((req.body ?? {}).event ?? 'impression');
    const uid = await deps.optionalUid(req);
    const ref = deps.db().collection('debati_campaigns').doc(id);

    if (event === 'click') {
      await ref.update({ clicks: FieldValue.increment(1) }).catch(() => {});
      return res.json({ ok: true });
    }
    // Deduplicate unique reach when signed in; never fabricate stats
    const updates: Record<string, unknown> = { impressions: FieldValue.increment(1) };
    if (uid) {
      const reachRef = ref.collection('reach').doc(uid);
      const rSnap = await reachRef.get();
      if (!rSnap.exists) {
        await reachRef.set({ at: Date.now() }).catch(() => {});
        updates.uniqueReach = FieldValue.increment(1);
      }
    }
    await ref.update(updates).catch(() => {});
    return res.json({ ok: true });
  });

  /* ── 10. GLOBAL SEARCH (Users, Posts, Groups, Debates, Events, Hashtags) ── */
  app.get('/api/v1/debati/search', async (req: Request, res: Response) => {
    const q = clip(req.query.q, 80).toLowerCase();
    if (q.length < 2) return res.json({ posts: [], groups: [], debates: [], events: [] });
    try {
      const [postsSnap, groupsSnap, debatesSnap, eventsSnap] = await Promise.all([
        deps.db().collection('forumPosts').where('visibility', '==', 'public').limit(120).get(),
        deps.db().collection('debati_groups').where('privacy', '==', 'public').limit(100).get(),
        deps.db().collection('debati_debates').limit(60).get(),
        deps.db().collection('debati_events').limit(60).get(),
      ]);

      const posts = postsSnap.docs
        .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((p) => !p.deletedAt && !p.isHidden && `${p.content ?? ''} ${p.authorName ?? ''}`.toLowerCase().includes(q))
        .slice(0, 25);

      const groups = groupsSnap.docs
        .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((g) => `${g.name ?? ''} ${g.description ?? ''} ${g.municipality ?? ''}`.toLowerCase().includes(q))
        .slice(0, 20);

      const debates = debatesSnap.docs
        .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((d) => `${d.question ?? ''} ${d.context ?? ''}`.toLowerCase().includes(q))
        .slice(0, 15);

      const events = eventsSnap.docs
        .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
        .filter((e) => `${e.title ?? ''} ${e.location ?? ''}`.toLowerCase().includes(q))
        .slice(0, 15);

      return res.json({ posts, groups, debates, events });
    } catch (err) {
      console.error('[DEBATI] search failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Kërkimi dështoi.' });
    }
  });

  /* ── 11. CITIZEN MODERATION APPEALS ── */
  app.post('/api/v1/debati/appeals', deps.requireAuth, writeLimiter, async (req: Request, res: Response) => {
    const ctx = await callerIdentityAndRole(req);
    if (!ctx || ctx.isGuest) return res.status(403).json({ error: 'Kyçuni për të paraqitur ankesë.' });
    const reason = clip((req.body ?? {}).reason, 1200);
    const targetId = clip((req.body ?? {}).targetId, 120);
    if (reason.length < 10) return res.status(400).json({ error: 'Shpjegoni arsyen e ankesës (min 10 shkronja).' });
    const added = await deps.db().collection('debati_appeals').add({
      userId: ctx.uid,
      userName: ctx.identity.name,
      targetId,
      reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json({ ok: true, id: added.id });
  });

  /* ── 12. SEPARATE ADMIN DEBATI CONTROL CENTER ENDPOINTS ── */
  app.get('/api/v1/debati/admin/overview', deps.requireAuth, requireDebatiPermission('overview'), async (_req: Request, res: Response) => {
    try {
      // O(1) Firestore server-side aggregation so CEO metrics stay accurate at 100M+ documents
      const safeCount = async (colName: string, fallback: number): Promise<number> => {
        try {
          const col = deps.db().collection(colName) as unknown as {
            count?: () => { get: () => Promise<{ data: () => { count: number } }> };
          };
          if (typeof col.count === 'function') {
            const agg = await col.count().get();
            return Number(agg.data().count) || fallback;
          }
        } catch {
          // In-memory test runner fallback
        }
        return fallback;
      };

      const [flags, usersSnap, postsSnap, storiesSnap, groupsSnap, debatesSnap, eventsSnap, reportsSnap, adsSnap, appealsSnap] =
        await Promise.all([
          loadFlags(),
          deps.db().collection('users').limit(200).get(),
          deps.db().collection('forumPosts').limit(200).get(),
          deps.db().collection('forumStories').limit(100).get(),
          deps.db().collection('debati_groups').limit(200).get(),
          deps.db().collection('debati_debates').limit(100).get(),
          deps.db().collection('debati_events').limit(100).get(),
          deps.db().collection('forumReports').limit(200).get(),
          deps.db().collection('debati_campaigns').limit(200).get(),
          deps.db().collection('debati_appeals').limit(100).get(),
        ]);

      const activePosts = postsSnap.docs.filter((d) => !d.data().deletedAt && !d.data().isHidden);
      const [registeredUsers, totalPostsCount, totalStoriesCount, totalGroupsCount, totalDebatesCount, totalEventsCount] =
        await Promise.all([
          safeCount('users', usersSnap.docs.filter((d) => d.data().role !== 'guest').length),
          safeCount('forumPosts', activePosts.length),
          safeCount('forumStories', storiesSnap.size),
          safeCount('debati_groups', groupsSnap.size),
          safeCount('debati_debates', debatesSnap.size),
          safeCount('debati_events', eventsSnap.size),
        ]);

      let totalComments = 0;
      activePosts.forEach((d) => {
        const c = d.data().comments;
        if (Array.isArray(c)) totalComments += c.length;
      });
      const campaigns = adsSnap.docs.map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
      const approvedAdBudget = campaigns
        .filter((c) => c.status === 'active' || c.status === 'completed')
        .reduce((sum, c) => sum + (Number(c.budgetEur) || 0), 0);

      return res.json({
        flags,
        metrics: {
          registeredUsers,
          posts: totalPostsCount,
          comments: totalComments,
          stories: totalStoriesCount,
          groups: totalGroupsCount,
          nestedGroups: groupsSnap.docs.filter((d) => Number(d.data().depth) > 0).length,
          debates: totalDebatesCount,
          events: totalEventsCount,
          pendingReports: reportsSnap.docs.filter((d) => d.data().status !== 'resolved').length,
          pendingCampaigns: campaigns.filter((c) => c.status === 'pending_approval').length,
          approvedAdBudgetEur: approvedAdBudget,
          pendingAppeals: appealsSnap.docs.filter((d) => (d.data() as Record<string, unknown>).status === 'pending').length,
        },
        campaigns,
        appeals: appealsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        reports: reportsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).slice(0, 60),
      });
    } catch (err) {
      console.error('[DEBATI_ADMIN] overview failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Pasqyra e Admin Debati nuk u ngarkua.' });
    }
  });

  app.post('/api/v1/debati/admin/campaigns/:id/decision', deps.requireAuth, requireDebatiPermission('ads'), async (req: Request, res: Response) => {
    const id = req.params.id;
    const decision = String((req.body ?? {}).decision ?? '');
    if (!isSafeDocId(id) || !['approve', 'reject', 'suspend'].includes(decision)) {
      return res.status(400).json({ error: 'Vendim i pavlefshëm.' });
    }
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const nextStatus = decision === 'approve' ? 'active' : decision === 'suspend' ? 'suspended' : 'rejected';
    await deps.db().collection('debati_campaigns').doc(id).update({
      status: nextStatus,
      reviewedBy: ctx.uid,
      reviewedAt: new Date().toISOString(),
    });
    await logDebatiAudit(ctx.uid, ctx.identity.name, `CAMPAIGN_${decision.toUpperCase()}`, id, { nextStatus });
    return res.json({ ok: true, status: nextStatus });
  });

  app.get('/api/v1/debati/admin/roles', deps.requireAuth, requireDebatiPermission('roles'), async (_req: Request, res: Response) => {
    const snap = await deps.db().collection('debati_roles').limit(150).get();
    return res.json({ roles: snap.docs.map((d) => ({ uid: d.id, ...d.data() })) });
  });

  app.post('/api/v1/debati/admin/roles', deps.requireAuth, requireDebatiPermission('roles'), async (req: Request, res: Response) => {
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const targetUid = clip((req.body ?? {}).uid, 128);
    const role = String((req.body ?? {}).role ?? '');
    if (!isSafeDocId(targetUid)) return res.status(400).json({ error: 'UID i pavlefshëm.' });

    if (role === 'none') {
      await deps.db().collection('debati_roles').doc(targetUid).delete().catch(() => {});
      await logDebatiAudit(ctx.uid, ctx.identity.name, 'REVOKE_DEBATI_ROLE', targetUid);
      return res.json({ ok: true });
    }
    if (!(DEBATI_ADMIN_ROLES as readonly string[]).includes(role)) {
      return res.status(400).json({ error: 'Rol i pavlefshëm i Admin Debati.' });
    }
    const userSnap = await deps.db().collection('users').doc(targetUid).get();
    const targetName = userSnap.exists ? clip(userSnap.data()?.name, 120) : targetUid;
    await deps.db().collection('debati_roles').doc(targetUid).set({
      role,
      name: targetName,
      assignedBy: ctx.uid,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    await logDebatiAudit(ctx.uid, ctx.identity.name, 'ASSIGN_DEBATI_ROLE', targetUid, { role });
    return res.json({ ok: true });
  });

  app.patch('/api/v1/debati/admin/settings', deps.requireAuth, requireDebatiPermission('settings'), async (req: Request, res: Response) => {
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const current = await loadFlags();
    const body = (req.body ?? {}) as Partial<DebatiFeatureFlags>;
    const updated: DebatiFeatureFlags = {
      stories: typeof body.stories === 'boolean' ? body.stories : current.stories,
      liveStreaming: typeof body.liveStreaming === 'boolean' ? body.liveStreaming : current.liveStreaming,
      groupCreation: typeof body.groupCreation === 'boolean' ? body.groupCreation : current.groupCreation,
      privateMessaging: typeof body.privateMessaging === 'boolean' ? body.privateMessaging : current.privateMessaging,
      polls: typeof body.polls === 'boolean' ? body.polls : current.polls,
      advertising: typeof body.advertising === 'boolean' ? body.advertising : current.advertising,
      events: typeof body.events === 'boolean' ? body.events : current.events,
      publicProfiles: typeof body.publicProfiles === 'boolean' ? body.publicProfiles : current.publicProfiles,
      videoUploads: typeof body.videoUploads === 'boolean' ? body.videoUploads : current.videoUploads,
      maintenanceMode: typeof body.maintenanceMode === 'boolean' ? body.maintenanceMode : current.maintenanceMode,
    };
    await deps.db().collection('debati_settings').doc('config').set({
      ...updated,
      updatedBy: ctx.uid,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    await logDebatiAudit(ctx.uid, ctx.identity.name, 'UPDATE_DEBATI_SETTINGS', 'config', updated as unknown as Record<string, unknown>);
    return res.json({ ok: true, flags: updated });
  });

  app.post('/api/v1/debati/admin/appeals/:id/resolve', deps.requireAuth, requireDebatiPermission('moderation'), async (req: Request, res: Response) => {
    const id = req.params.id;
    const status = String((req.body ?? {}).status ?? 'resolved');
    const note = clip((req.body ?? {}).note, 500);
    if (!isSafeDocId(id) || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Vendim i pavlefshëm.' });
    }
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    await deps.db().collection('debati_appeals').doc(id).update({
      status,
      moderatorNote: note,
      resolvedBy: ctx.uid,
      resolvedAt: new Date().toISOString(),
    });
    await logDebatiAudit(ctx.uid, ctx.identity.name, `APPEAL_${status.toUpperCase()}`, id, { note });
    return res.json({ ok: true });
  });

  app.post('/api/v1/debati/admin/groups/:id/restrict', deps.requireAuth, requireDebatiPermission('groups'), async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isSafeDocId(id)) return res.status(400).json({ error: 'Grup i pavlefshëm.' });
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const restricted = Boolean((req.body ?? {}).restricted);
    await deps.db().collection('debati_groups').doc(id).update({ isRestricted: restricted });
    await logDebatiAudit(ctx.uid, ctx.identity.name, restricted ? 'RESTRICT_GROUP' : 'UNRESTRICT_GROUP', id);
    return res.json({ ok: true, isRestricted: restricted });
  });

  app.post('/api/v1/debati/admin/broadcast', deps.requireAuth, requireDebatiPermission('notifications'), async (req: Request, res: Response) => {
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const title = clip((req.body ?? {}).title, 120);
    const message = clip((req.body ?? {}).message, 600);
    const municipality = clip((req.body ?? {}).municipality, 60) || 'all';
    if (title.length < 3 || message.length < 5) {
      return res.status(400).json({ error: 'Shënoni titullin dhe përmbajtjen e njoftimit.' });
    }
    const created = await deps.db().collection('notifications').add({
      title,
      message,
      channel: 'general',
      category: 'public',
      priority: 'normal',
      audience: municipality === 'all' ? 'all' : 'municipality',
      municipality: municipality === 'all' ? null : municipality,
      link: '/debati',
      sender: 'Debati Qytetar',
      createdBy: ctx.uid,
      createdAt: new Date().toISOString(),
      isRead: false,
      state: 'published',
    });
    await logDebatiAudit(ctx.uid, ctx.identity.name, 'DEBATI_BROADCAST', created.id, { title, municipality });
    return res.status(201).json({ ok: true, id: created.id });
  });

  app.get('/api/v1/debati/admin/audit-logs', deps.requireAuth, requireDebatiPermission('audit'), async (_req: Request, res: Response) => {
    const snap = await deps.db().collection('debati_audit_logs').orderBy('createdAt', 'desc').limit(150).get();
    return res.json({ logs: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  });

  app.get('/api/v1/debati/admin/audit-logs/verify', deps.requireAuth, requireDebatiPermission('audit'), async (_req: Request, res: Response) => {
    const snap = await deps.db().collection('debati_audit_logs').limit(500).get();
    const entries = snap.docs
      .map((d) => d.data() as AuditChainEntry)
      .filter((e) => typeof e.entryHash === 'string' && e.entryHash.length > 0);
    const result = verifyAuditHashChain(entries);
    return res.json(result);
  });

  app.get('/api/v1/debati/admin/sla', deps.requireAuth, requireDebatiPermission('overview'), async (_req: Request, res: Response) => {
    const [reportsSnap, appealsSnap, campaignsSnap] = await Promise.all([
      deps.db().collection('forumReports').limit(300).get(),
      deps.db().collection('debati_appeals').limit(200).get(),
      deps.db().collection('debati_campaigns').limit(200).get(),
    ]);
    const now = Date.now();
    const SLA_MS = 24 * 60 * 60 * 1000;
    const parseMs = (v: unknown): number => {
      if (typeof v === 'string') {
        const ms = Date.parse(v);
        return Number.isFinite(ms) ? ms : now;
      }
      if (v && typeof (v as { toMillis?: () => number }).toMillis === 'function') {
        return (v as { toMillis: () => number }).toMillis();
      }
      return now;
    };

    const reports = reportsSnap.docs.map((d) => d.data() as Record<string, unknown>);
    const openReports = reports.filter((r) => r.status !== 'resolved');
    const overdueReports = openReports.filter((r) => now - parseMs(r.createdAt) > SLA_MS);
    const resolvedReports = reports.filter((r) => r.status === 'resolved');
    const appeals = appealsSnap.docs.map((d) => d.data() as Record<string, unknown>);
    const openAppeals = appeals.filter((a) => a.status === 'pending');
    const overdueAppeals = openAppeals.filter((a) => now - parseMs(a.createdAt) > SLA_MS);
    const pendingAds = campaignsSnap.docs.filter((d) => d.data().status === 'pending_approval').length;

    const totalTracked = Math.max(1, reports.length + appeals.length);
    const overdueTotal = overdueReports.length + overdueAppeals.length;
    const compliancePct = Number((((totalTracked - overdueTotal) / totalTracked) * 100).toFixed(1));

    return res.json({
      slaHoursTarget: 24,
      compliancePct,
      openReports: openReports.length,
      resolvedReports: resolvedReports.length,
      overdueReports: overdueReports.length,
      openAppeals: openAppeals.length,
      overdueAppeals: overdueAppeals.length,
      pendingAds,
      computedAt: new Date().toISOString(),
    });
  });

  app.post('/api/v1/debati/admin/moderation/bulk', deps.requireAuth, requireDebatiPermission('moderation'), async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const ids = Array.isArray(body.ids)
      ? Array.from(new Set(body.ids.map((x) => String(x)).filter((id) => isSafeDocId(id)))).slice(0, 50)
      : [];
    const allowed = ['resolve_reports', 'hide_posts', 'restore_posts', 'hide_stories', 'quarantine_reels'];
    if (!allowed.includes(action) || ids.length === 0) {
      return res.status(400).json({ error: 'Zgjidhni veprimin masiv dhe të paktën një element të vlefshëm.' });
    }
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const nowIso = new Date().toISOString();
    let processed = 0;
    const failed: string[] = [];

    for (const id of ids) {
      try {
        const colName =
          action === 'resolve_reports'
            ? 'forumReports'
            : action === 'hide_posts' || action === 'restore_posts'
              ? 'forumPosts'
              : action === 'hide_stories'
                ? 'forumStories'
                : 'forumReels';
        const ref = deps.db().collection(colName).doc(id);
        const snap = await ref.get();
        if (!snap.exists) {
          failed.push(id);
          continue;
        }
        if (action === 'resolve_reports') {
          await ref.update({ status: 'resolved', resolvedBy: ctx.uid, resolvedAt: nowIso });
        } else if (action === 'hide_posts' || action === 'restore_posts') {
          await ref.update({ isHidden: action === 'hide_posts', moderatedBy: ctx.uid, moderatedAt: nowIso });
        } else if (action === 'hide_stories') {
          await ref.update({ isHidden: true, hiddenBy: ctx.uid, hiddenAt: nowIso });
        } else {
          await ref.update({ isHidden: true, quarantinedBy: ctx.uid, quarantinedAt: nowIso });
        }
        processed += 1;
      } catch {
        failed.push(id);
      }
    }
    await logDebatiAudit(ctx.uid, ctx.identity.name, `BULK_${action.toUpperCase()}`, `batch_${ids.length}`, { processed, failedCount: failed.length });
    return res.json({ ok: true, action, processed, failed });
  });

  app.post('/api/v1/debati/admin/users/:targetUid/verify', deps.requireAuth, requireDebatiPermission('users'), async (req: Request, res: Response) => {
    const targetUid = req.params.targetUid;
    if (!isSafeDocId(targetUid)) return res.status(400).json({ error: 'UID i pavlefshëm.' });
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const verified = Boolean((req.body ?? {}).verified);
    const reason = clip((req.body ?? {}).reason, 300) || (verified ? 'Verifikim zyrtar nga Admin Debati' : 'Revokim verifikimi');
    const ref = deps.db().collection('users').doc(targetUid);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Përdoruesi nuk u gjet.' });
    await ref.update({ isVerified: verified, verifiedUpdatedBy: ctx.uid, verifiedUpdatedAt: new Date().toISOString() });
    await logDebatiAudit(ctx.uid, ctx.identity.name, verified ? 'IDENTITY_VERIFIED' : 'IDENTITY_REVOKED', targetUid, { reason });
    return res.json({ ok: true, isVerified: verified });
  });

  app.get('/api/v1/debati/admin/policies', deps.requireAuth, requireDebatiPermission('settings'), async (_req: Request, res: Response) => {
    const snap = await deps.db().collection('debati_policies').orderBy('version', 'desc').limit(30).get().catch(() => null);
    const policies = snap ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
    return res.json({ policies });
  });

  app.post('/api/v1/debati/admin/policies', deps.requireAuth, requireDebatiPermission('settings'), async (req: Request, res: Response) => {
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const title = clip((req.body ?? {}).title, 140);
    const bodyText = clip((req.body ?? {}).body, 6000);
    if (title.length < 4 || bodyText.length < 15) {
      return res.status(400).json({ error: 'Titulli dhe përmbajtja e politikës janë të detyrueshme.' });
    }
    const existing = await deps.db().collection('debati_policies').limit(50).get();
    const nextVersion = existing.docs.reduce((mx, d) => Math.max(mx, Number(d.data().version) || 0), 0) + 1;
    const docData = {
      version: nextVersion,
      title,
      body: bodyText,
      publishedBy: ctx.uid,
      publishedByName: ctx.identity.name,
      publishedAt: new Date().toISOString(),
    };
    const created = await deps.db().collection('debati_policies').add(docData);
    await logDebatiAudit(ctx.uid, ctx.identity.name, 'POLICY_VERSIONED', created.id, { version: nextVersion, title });
    return res.status(201).json({ ok: true, policy: { id: created.id, ...docData } });
  });

  app.post('/api/v1/debati/admin/privacy/export/:targetUid', deps.requireAuth, requireDebatiPermission('users'), async (req: Request, res: Response) => {
    const targetUid = req.params.targetUid;
    if (!isSafeDocId(targetUid)) return res.status(400).json({ error: 'UID i pavlefshëm.' });
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const userSnap = await deps.db().collection('users').doc(targetUid).get();
    if (!userSnap.exists) return res.status(404).json({ error: 'Përdoruesi nuk u gjet.' });
    const [postsSnap, memSnap, bmSnap, appealsSnap] = await Promise.all([
      deps.db().collection('forumPosts').where('authorId', '==', targetUid).limit(100).get(),
      deps.db().collection('debati_group_members').where('userId', '==', targetUid).limit(100).get(),
      deps.db().collection('debati_bookmarks').where('userId', '==', targetUid).limit(100).get(),
      deps.db().collection('debati_appeals').where('userId', '==', targetUid).limit(50).get(),
    ]);
    await logDebatiAudit(ctx.uid, ctx.identity.name, 'PRIVACY_EXPORT', targetUid, {
      posts: postsSnap.size,
      groups: memSnap.size,
    });
    return res.json({
      exportedAt: new Date().toISOString(),
      identity: projectAuthoritativeIdentity(targetUid, userSnap.data() as Record<string, unknown>),
      counts: {
        posts: postsSnap.size,
        groupMemberships: memSnap.size,
        bookmarks: bmSnap.size,
        appeals: appealsSnap.size,
      },
      posts: postsSnap.docs.map((d) => ({ id: d.id, content: d.data().content, createdAt: d.data().createdAt })),
      groupMemberships: memSnap.docs.map((d) => ({ groupId: d.data().groupId, role: d.data().role, status: d.data().status })),
    });
  });

  app.get('/api/v1/debati/admin/users', deps.requireAuth, requireDebatiPermission('users'), async (req: Request, res: Response) => {
    const q = clip(req.query.q, 80).toLowerCase();
    const [usersSnap, rolesSnap] = await Promise.all([
      deps.db().collection('users').limit(300).get(),
      deps.db().collection('debati_roles').limit(200).get(),
    ]);
    const roleMap = new Map<string, string>();
    rolesSnap.docs.forEach((d) => roleMap.set(d.id, String(d.data().role ?? '')));

    const users = usersSnap.docs
      .filter((d) => d.data().role !== 'guest')
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const identity = projectAuthoritativeIdentity(d.id, data);
        return {
          ...identity,
          isBanned: data.isBanned === true,
          debatiRestricted: data.debatiRestricted === true,
          debatiRole: roleMap.get(d.id) ?? null,
        };
      })
      .filter((u) => !q || `${u.name} ${u.username} ${u.municipality}`.toLowerCase().includes(q))
      .slice(0, 120);
    return res.json({ users });
  });

  app.post('/api/v1/debati/admin/users/:targetUid/action', deps.requireAuth, requireDebatiPermission('users'), async (req: Request, res: Response) => {
    const targetUid = req.params.targetUid;
    const action = String((req.body ?? {}).action ?? '');
    const reason = clip((req.body ?? {}).reason, 300) || 'Vendim moderimi në Debatin Qytetar';
    if (!isSafeDocId(targetUid) || !['restrict', 'ban', 'restore'].includes(action)) {
      return res.status(400).json({ error: 'Veprim i pavlefshëm.' });
    }
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const targetRef = deps.db().collection('users').doc(targetUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) return res.status(404).json({ error: 'Përdoruesi nuk u gjet.' });
    if (['superadmin', 'admin'].includes(String(targetSnap.data()?.role ?? ''))) {
      return res.status(403).json({ error: 'Llogaritë administrative kryesore nuk mund të kufizohen nga ky modul.' });
    }

    if (action === 'restrict') {
      await targetRef.update({ debatiRestricted: true, debatiRestrictionReason: reason });
    } else if (action === 'ban') {
      await targetRef.update({ isBanned: true, banReason: reason, bannedAt: new Date().toISOString() });
    } else {
      await targetRef.update({ isBanned: false, debatiRestricted: false });
    }
    await logDebatiAudit(ctx.uid, ctx.identity.name, `USER_${action.toUpperCase()}`, targetUid, { reason });
    return res.json({ ok: true, action });
  });

  app.post('/api/v1/debati/admin/moderation/:kind/:targetId', deps.requireAuth, requireDebatiPermission('moderation'), async (req: Request, res: Response) => {
    const { kind, targetId } = req.params;
    const action = String((req.body ?? {}).action ?? '');
    if (!isSafeDocId(targetId)) return res.status(400).json({ error: 'ID e pavlefshme.' });
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;

    if (kind === 'post' && ['hide', 'restore'].includes(action)) {
      await deps.db().collection('forumPosts').doc(targetId).update({
        isHidden: action === 'hide',
        moderatedBy: ctx.uid,
        moderatedAt: new Date().toISOString(),
      });
      await logDebatiAudit(ctx.uid, ctx.identity.name, `POST_${action.toUpperCase()}`, targetId);
      return res.json({ ok: true });
    }
    if (kind === 'story' && ['hide', 'restore'].includes(action)) {
      await deps.db().collection('forumStories').doc(targetId).update({
        isHidden: action === 'hide',
        hiddenBy: ctx.uid,
        hiddenAt: new Date().toISOString(),
      });
      await logDebatiAudit(ctx.uid, ctx.identity.name, `STORY_${action.toUpperCase()}`, targetId);
      return res.json({ ok: true });
    }
    if (kind === 'report' && action === 'resolve') {
      await deps.db().collection('forumReports').doc(targetId).update({
        status: 'resolved',
        resolvedBy: ctx.uid,
        resolvedAt: new Date().toISOString(),
      });
      await logDebatiAudit(ctx.uid, ctx.identity.name, 'RESOLVE_REPORT', targetId);
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'Veprim moderimi i panjohur.' });
  });

  /* ── 12b. PHASE P6: DR READINESS, HEALTH PROBE & VERIFIABLE SNAPSHOTS ── */
  app.get('/api/v1/debati/health/dr', async (_req: Request, res: Response) => {
    const t0 = Date.now();
    const firestoreReady = await deps
      .db()
      .collection('debati_settings')
      .doc('config')
      .get()
      .then(() => true)
      .catch(() => false);
    const mem = process.memoryUsage();
    return res.json({
      status: firestoreReady ? 'ok' : 'degraded',
      firestoreReady,
      latencyMs: Date.now() - t0,
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      rpoMinutes: 15,
      rtoMinutes: 30,
      wcagTarget: 'WCAG 2.2 AA',
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/v1/debati/admin/dr/snapshot', deps.requireAuth, requireDebatiPermission('audit'), async (req: Request, res: Response) => {
    const ctx = (req as Request & { debatiCtx?: { uid: string; identity: PublicZeriIdentity } }).debatiCtx!;
    const [postsSnap, groupsSnap, auditMetaSnap] = await Promise.all([
      deps.db().collection('forumPosts').limit(200).get(),
      deps.db().collection('debati_groups').limit(200).get(),
      deps.db().collection('debati_audit_meta').doc('head').get(),
    ]);
    const headData = auditMetaSnap.exists ? (auditMetaSnap.data() ?? {}) : {};
    const snapshot = {
      createdBy: ctx.uid,
      createdByName: ctx.identity.name,
      createdAt: new Date().toISOString(),
      rpoMinutes: 15,
      rtoMinutes: 30,
      sampledCounts: {
        posts: postsSnap.size,
        groups: groupsSnap.size,
      },
      auditChainSeq: Number(headData.seq) || 0,
      auditChainHeadHash: String(headData.latestHash ?? 'GENESIS'),
    };
    const created = await deps.db().collection('debati_dr_snapshots').add(snapshot);
    await logDebatiAudit(ctx.uid, ctx.identity.name, 'DR_SNAPSHOT_CREATED', created.id, {
      auditChainSeq: snapshot.auditChainSeq,
    });
    return res.status(201).json({ ok: true, id: created.id, snapshot });
  });

  /* ── 12. TIKTOK / INSTAGRAM-STYLE LIVE MUSIC SEARCH (ZERO MANUAL URLS) ── */
  app.get('/api/v1/debati/music/search', async (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim().slice(0, 80) || 'Dua Lipa';
    try {
      const upstream = await fetch(
        `https://itunes.apple.com/search?media=music&entity=song&limit=12&term=${encodeURIComponent(q)}`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (!upstream.ok) {
        return res.json({ tracks: [] });
      }
      const data = (await upstream.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          artworkUrl100?: string;
          previewUrl?: string;
          trackTimeMillis?: number;
          primaryGenreName?: string;
        }>;
      };
      const tracks = (data.results ?? [])
        .filter((r) => r.trackId && r.trackName && r.previewUrl)
        .map((r) => ({
          id: `itunes_${r.trackId}`,
          title: String(r.trackName),
          artist: String(r.artistName ?? 'Artist'),
          artwork: String(r.artworkUrl100 ?? ''),
          previewUrl: String(r.previewUrl),
          durationSec: Math.max(15, Math.min(60, Math.round((r.trackTimeMillis ?? 30000) / 1000))),
          genre: String(r.primaryGenreName ?? 'Muzikë'),
        }));
      return res.json({ tracks });
    } catch {
      return res.json({ tracks: [] });
    }
  });
}
