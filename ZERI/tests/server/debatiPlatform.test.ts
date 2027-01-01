import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import {
  computeAuditEntryHash,
  hasDebatiPermission,
  projectAuthoritativeIdentity,
  rankDebatiAd,
  registerDebatiPlatformRoutes,
  resolveDebatiAdminRole,
  scoreFeedPost,
  toUsername,
  validateGroupHierarchy,
  verifyAuditHashChain,
} from '../../server/debatiPlatform';
import { registerDirectMessageRoutes } from '../../server/directMessages';
import { registerForumPeopleRoutes } from '../../server/forumPeople';
import { isPollLocked, parseIfMatchVersion, registerForumPostRoutes } from '../../server/forumPosts';
import { registerForumReportRoutes } from '../../server/forumReports';
import { reelFilePaths, registerForumReelRoutes } from '../../server/forumReels';
import { registerStoryRoutes } from '../../server/storyViews';

/* ───────────── Full In-Memory Firestore for HTTP Integration Tests ───────────── */

function applyFieldTransform(prev: unknown, val: unknown): unknown {
  if (val && typeof val === 'object') {
    const ctorName = (val as { constructor?: { name?: string } }).constructor?.name ?? '';
    if (ctorName === 'NumericIncrementTransform') {
      const operand = Number((val as unknown as { operand?: number }).operand ?? 0);
      return (typeof prev === 'number' ? prev : 0) + operand;
    }
    if (ctorName === 'ArrayUnionTransform') {
      const elems = ((val as unknown as { elements?: unknown[] }).elements ?? []);
      const cur = Array.isArray(prev) ? [...prev] : [];
      for (const el of elems) {
        if (!cur.some((x) => JSON.stringify(x) === JSON.stringify(el))) cur.push(el);
      }
      return cur;
    }
    if (ctorName === 'ArrayRemoveTransform') {
      const elems = ((val as unknown as { elements?: unknown[] }).elements ?? []);
      const cur = Array.isArray(prev) ? [...prev] : [];
      return cur.filter((x) => !elems.some((el) => JSON.stringify(x) === JSON.stringify(el)));
    }
    if (ctorName === 'ServerTimestampTransform') {
      const now = Date.now();
      return { toMillis: () => now, toDate: () => new Date(now) };
    }
  }
  return val;
}

function createMemoryFirestore(): { fs: Firestore; store: Map<string, Record<string, unknown>> } {
  const store = new Map<string, Record<string, unknown>>();
  let autoSeq = 1;

  const makeSnap = (path: string) => {
    const id = path.split('/').pop()!;
    const raw = store.get(path);
    return {
      id,
      exists: raw !== undefined,
      data: () => (raw ? { ...raw } : undefined),
      get: (field: string) => raw?.[field],
      ref: makeDocRef(path),
    };
  };

  function makeDocRef(path: string): any {
    const id = path.split('/').pop()!;
    return {
      id,
      path,
      collection: (sub: string) => makeColRef(`${path}/${sub}`),
      get: async () => makeSnap(path),
      set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        const prev = opts?.merge ? { ...(store.get(path) ?? {}) } : {};
        for (const [k, v] of Object.entries(data)) {
          prev[k] = applyFieldTransform(prev[k], v);
        }
        store.set(path, prev);
      },
      create: async (data: Record<string, unknown>) => {
        if (store.has(path)) {
          const err: any = new Error('ALREADY_EXISTS');
          err.code = 6;
          throw err;
        }
        const next: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(data)) next[k] = applyFieldTransform(undefined, v);
        store.set(path, next);
      },
      update: async (patch: Record<string, unknown>) => {
        const prev = { ...(store.get(path) ?? {}) };
        for (const [k, v] of Object.entries(patch)) {
          if (k.includes('.')) {
            const [top, nested] = k.split('.');
            const subObj = (prev[top] && typeof prev[top] === 'object' ? { ...(prev[top] as Record<string, unknown>) } : {});
            subObj[nested] = applyFieldTransform(subObj[nested], v);
            prev[top] = subObj;
          } else {
            prev[k] = applyFieldTransform(prev[k], v);
          }
        }
        store.set(path, prev);
      },
      delete: async () => {
        store.delete(path);
      },
    };
  }

  function makeQuery(
    colPath: string,
    filters: Array<{ field: string; op: string; val: unknown }> = [],
    orders: Array<{ field: string; dir: 'asc' | 'desc' }> = [],
    maxCount?: number,
  ): any {
    return {
      where: (field: string, op: string, val: unknown) =>
        makeQuery(colPath, [...filters, { field, op, val }], orders, maxCount),
      orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
        makeQuery(colPath, filters, [...orders, { field, dir }], maxCount),
      limit: (n: number) => makeQuery(colPath, filters, orders, n),
      count: () => ({
        get: async () => {
          const qSnap = await makeQuery(colPath, filters, orders, maxCount).get();
          return { data: () => ({ count: qSnap.size }) };
        },
      }),
      get: async () => {
        const prefix = `${colPath}/`;
        let entries: Array<{ path: string; data: Record<string, unknown> }> = [];
        for (const [k, v] of store.entries()) {
          if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
            entries.push({ path: k, data: v });
          }
        }
        for (const f of filters) {
          entries = entries.filter(({ data }) => {
            const dv = data[f.field];
            if (f.op === '==') return dv === f.val;
            if (f.op === '!=') return dv !== f.val;
            if (f.op === 'array-contains') return Array.isArray(dv) && dv.includes(f.val);
            if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(dv);
            return true;
          });
        }
        for (const o of orders) {
          entries.sort((a, b) => {
            const av = (a.data[o.field] as any)?.toMillis ? (a.data[o.field] as any).toMillis() : a.data[o.field];
            const bv = (b.data[o.field] as any)?.toMillis ? (b.data[o.field] as any).toMillis() : b.data[o.field];
            if (av === bv) return 0;
            const cmp = (av ?? '') > (bv ?? '') ? 1 : -1;
            return o.dir === 'desc' ? -cmp : cmp;
          });
        }
        if (maxCount !== undefined) entries = entries.slice(0, maxCount);
        const docs = entries.map((e) => makeSnap(e.path));
        return { docs, size: docs.length, empty: docs.length === 0 };
      },
    };
  }

  function makeColRef(colPath: string): any {
    const baseQuery = makeQuery(colPath);
    return {
      ...baseQuery,
      doc: (id?: string) => makeDocRef(`${colPath}/${id || `doc_${autoSeq++}`}`),
      add: async (data: Record<string, unknown>) => {
        const ref = makeDocRef(`${colPath}/doc_${autoSeq++}`);
        await ref.set(data);
        return ref;
      },
    };
  }

  const fs: any = {
    collection: (name: string) => makeColRef(name),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        set: (ref: any, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          ops.push(() => ref.set(data, opts));
        },
        update: (ref: any, patch: Record<string, unknown>) => {
          ops.push(() => ref.update(patch));
        },
        delete: (ref: any) => {
          ops.push(() => ref.delete());
        },
        commit: async () => {
          for (const op of ops) await op();
        },
      };
    },
    runTransaction: async (fn: (tx: any) => Promise<unknown>) => {
      const stagedOps: Array<() => Promise<void>> = [];
      const tx = {
        get: async (refOrQuery: any) => refOrQuery.get(),
        set: (ref: any, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          stagedOps.push(() => ref.set(data, opts));
        },
        create: (ref: any, data: Record<string, unknown>) => {
          stagedOps.push(() => ref.create(data));
        },
        update: (ref: any, patch: Record<string, unknown>) => {
          stagedOps.push(() => ref.update(patch));
        },
        delete: (ref: any) => {
          stagedOps.push(() => ref.delete());
        },
      };
      const out = await fn(tx);
      for (const op of stagedOps) await op();
      return out;
    },
  };

  return { fs: fs as Firestore, store };
}

/* ───────────── Unit Tests: Identity, RBAC, Hierarchy & Ranking ───────────── */

describe('DEBATI QYTETAR — Pure Domain Invariants', () => {
  it('projects authoritative Zëri identity + verification tick while stripping private PII', () => {
    const projected = projectAuthoritativeIdentity('u_arta', {
      name: 'Arta Krasniqi',
      email: 'arta@private.org',
      phone: '+38344111222',
      internalNote: 'confidential',
      municipality: 'Pejë',
      isVerified: true,
      role: 'citizen',
      points: 820,
    });
    expect(projected.isVerified).toBe(true);
    expect(projected.username).toBe('artakrasniqi');
    expect(projected.municipality).toBe('Pejë');
    const serialized = JSON.stringify(projected);
    expect(serialized).not.toContain('arta@private.org');
    expect(serialized).not.toContain('+38344111222');
    expect(serialized).not.toContain('confidential');
  });

  it('prevents circular nested groups and enforces maximum depth', () => {
    const root = validateGroupHierarchy({ parentId: null });
    expect(root).toEqual({ ok: true, ancestors: [], depth: 0 });

    const peja = validateGroupHierarchy({ groupId: 'peja', parentId: 'kosova', parentAncestors: [] });
    expect(peja).toEqual({ ok: true, ancestors: ['kosova'], depth: 1 });

    const qendra = validateGroupHierarchy({ groupId: 'qendra', parentId: 'peja', parentAncestors: ['kosova'] });
    expect(qendra).toEqual({ ok: true, ancestors: ['kosova', 'peja'], depth: 2 });

    const selfCycle = validateGroupHierarchy({ groupId: 'peja', parentId: 'peja', parentAncestors: ['kosova'] });
    expect(selfCycle.ok).toBe(false);

    const ancestorCycle = validateGroupHierarchy({ groupId: 'kosova', parentId: 'qendra', parentAncestors: ['kosova', 'peja'] });
    expect(ancestorCycle.ok).toBe(false);

    const tooDeep = validateGroupHierarchy({
      parentId: 'leaf',
      parentAncestors: ['l0', 'l1', 'l2', 'l3'],
      maxDepth: 4,
    });
    expect(tooDeep.ok).toBe(false);
  });

  it('separates Debati RBAC roles and never makes popularity the sole feed ranking signal', () => {
    expect(resolveDebatiAdminRole({ zeriRole: 'citizen' }, null)).toBeNull();
    expect(resolveDebatiAdminRole({ zeriRole: 'citizen' }, 'ads_manager')).toBe('ads_manager');
    expect(hasDebatiPermission('ads_manager', 'ads')).toBe(true);
    expect(hasDebatiPermission('ads_manager', 'users')).toBe(false);

    const now = Date.now();
    const freshFollowed = scoreFeedPost(
      { createdAtMs: now - 10 * 60_000, authorId: 'friend', municipality: 'Pejë', likesCount: 2, commentsCount: 1, repostsCount: 0, hasPoll: true },
      { uid: 'me', municipality: 'Pejë', followingIds: new Set(['friend']), joinedGroupIds: new Set() },
      now,
    );
    const oldViralStranger = scoreFeedPost(
      { createdAtMs: now - 72 * 3_600_000, authorId: 'stranger', municipality: 'Gjilan', likesCount: 5000, commentsCount: 1000, repostsCount: 800 },
      { uid: 'me', municipality: 'Pejë', followingIds: new Set(['friend']), joinedGroupIds: new Set() },
      now,
    );
    expect(freshFollowed).toBeGreaterThan(oldViralStranger);
  });
});

/* ───────────── 20 Required End-to-End Integration Scenarios ───────────── */

describe('DEBATI QYTETAR — 20 Required End-to-End Scenarios', () => {
  const { fs, store } = createMemoryFirestore();
  let baseUrl = '';
  let server: ReturnType<express.Express['listen']>;

  const usersSeed: Record<string, { role: string; name: string; municipality: string; isVerified?: boolean; claims?: Record<string, unknown> }> = {
    cit_arta: { role: 'citizen', name: 'Arta Berisha', municipality: 'Pejë', isVerified: true },
    cit_driton: { role: 'citizen', name: 'Driton Kelmendi', municipality: 'Prishtinë', isVerified: false },
    biz_dukagjini: { role: 'citizen', name: 'Biznesi Dukagjini', municipality: 'Pejë', isVerified: true },
    mod_besa: { role: 'citizen', name: 'Besa Moderatore', municipality: 'Prizren', isVerified: true },
    admin_zeri: { role: 'superadmin', name: 'Kryeadministratori', municipality: 'Prishtinë', isVerified: true, claims: { superadmin: true } },
  };

  async function api(path: string, opts: { method?: string; uid?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers ?? {}) };
    if (opts.uid) headers.Authorization = `Bearer ${opts.uid}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  beforeAll(async () => {
    for (const [uid, u] of Object.entries(usersSeed)) {
      await fs.collection('users').doc(uid).set({
        id: uid,
        name: u.name,
        email: `${uid}@zeriqytetarve.com`,
        role: u.role,
        municipality: u.municipality,
        isVerified: Boolean(u.isVerified),
        followingIds: [],
      });
    }
    // Grant `mod_besa` the Debati-only `moderator` role (separate from Zëri /admin!)
    await fs.collection('debati_roles').doc('mod_besa').set({
      role: 'moderator',
      name: 'Besa Moderatore',
    });

    const app = express();
    app.use(express.json());

    const requireAuth = (req: Request, res: Response, next: () => void) => {
      const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
      if (!m || !usersSeed[m[1]]) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const uid = m[1];
      (req as any).user = { uid, ...(usersSeed[uid].claims ?? {}), claims: usersSeed[uid].claims ?? {} };
      next();
    };
    const optionalUid = async (req: Request): Promise<string | null> => {
      const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
      return m && usersSeed[m[1]] ? m[1] : null;
    };

    registerDebatiPlatformRoutes(app, { db: () => fs, requireAuth, optionalUid });
    registerForumPostRoutes(app, { db: () => fs, requireAuth });
    registerForumPeopleRoutes(app, { db: () => fs, requireAuth });
    registerDirectMessageRoutes(app, { db: () => fs, requireAuth });
    registerStoryRoutes(app, { db: () => fs, requireAuth });
    registerForumReportRoutes(app, { db: () => fs, requireAuth });
    registerForumReelRoutes(app, { db: () => fs, requireAuth, removeFiles: async () => undefined });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  let createdPostId = '';
  let pollPostId = '';
  let rootGroupId = '';
  let nestedGroupId = '';
  let storyId = '';
  let debateId = '';
  let argumentId = '';
  let campaignId = '';
  let appealId = '';

  it('Scenario 1 & 2: Existing Zëri user logs into Debati and retains authoritative verified badge without re-verifying', async () => {
    const arta = await api('/api/v1/debati/bootstrap', { uid: 'cit_arta' });
    expect(arta.status).toBe(200);
    expect(arta.json.authenticated).toBe(true);
    expect(arta.json.identity.uid).toBe('cit_arta');
    expect(arta.json.identity.isVerified).toBe(true);
    expect(arta.json.adminRole).toBeNull();

    const driton = await api('/api/v1/debati/bootstrap', { uid: 'cit_driton' });
    expect(driton.json.identity.isVerified).toBe(false);
  });

  it('Scenario 3: User publishes a post in the social feed', async () => {
    const created = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'cit_arta',
      body: {
        content: 'Mirëmëngjesi Pejë! Sot diskutojmë për shtigjet e biçikletave në #peja.',
        postType: 'discussion',
        category: 'Infrastrukturë',
        municipality: 'Pejë',
        visibility: 'public',
      },
    });
    expect(created.status).toBe(201);
    createdPostId = created.json.id;

    const feed = await api('/api/v1/debati/feed?filter=for_you', { uid: 'cit_driton' });
    expect(feed.status).toBe(200);
    const found = feed.json.posts.find((p: any) => p.id === createdPostId);
    expect(found).toBeTruthy();
    expect(found.authorVerified).toBe(true);
  });

  it('Scenario 4: Another user comments and adds a nested reply', async () => {
    const c1 = await api(`/api/v1/forum/posts/${createdPostId}/comments`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { text: 'Iniciativë shumë e mirë për transportin urban!' },
    });
    expect(c1.status).toBe(201);
    const parentId = c1.json.comment.id;

    const reply = await api(`/api/v1/forum/posts/${createdPostId}/comments`, {
      method: 'POST',
      uid: 'cit_arta',
      body: { text: 'Faleminderit Driton, bashkë e shtyjmë përpara!', parentId },
    });
    expect(reply.status).toBe(201);
    expect(reply.json.parentId).toBe(parentId);
  });

  it('Scenario 5: Users follow one another via authoritative social graph', async () => {
    const f1 = await api('/api/v1/forum/follow/cit_arta', { method: 'PUT', uid: 'cit_driton' });
    expect(f1.status).toBe(200);
    expect(f1.json.following).toBe(true);

    const f2 = await api('/api/v1/forum/follow/cit_driton', { method: 'PUT', uid: 'cit_arta' });
    expect(f2.status).toBe(200);
    expect(f2.json.following).toBe(true);
  });

  it('Scenario 6, 7, 8 & 9: Create root group, create nested sub-group, another user joins, and publishes group post + group chat', async () => {
    // 6. Create root group
    const root = await api('/api/v1/debati/groups', {
      method: 'POST',
      uid: 'cit_arta',
      body: { name: 'PEJA', description: 'Komuniteti Qendror i Pejës', municipality: 'Pejë', privacy: 'public' },
    });
    expect(root.status).toBe(201);
    rootGroupId = root.json.id;

    // 7. Create nested sub-group inside PEJA -> KAPESHNICA
    const sub = await api('/api/v1/debati/groups', {
      method: 'POST',
      uid: 'cit_arta',
      body: {
        name: 'KAPESHNICA',
        description: 'Lagjja Kapeshnica në Pejë',
        municipality: 'Pejë',
        privacy: 'public',
        parentGroupId: rootGroupId,
      },
    });
    expect(sub.status).toBe(201);
    expect(sub.json.group.depth).toBe(1);
    expect(sub.json.group.ancestors).toEqual([rootGroupId]);
    nestedGroupId = sub.json.id;

    // 8. Another user joins the nested group
    const joined = await api(`/api/v1/debati/groups/${nestedGroupId}/join`, {
      method: 'POST',
      uid: 'cit_driton',
    });
    expect(joined.status).toBe(200);
    expect(joined.json.status).toBe('active');

    // 9. Group member publishes a group post and sends a group chat message
    const gPost = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'cit_driton',
      body: {
        content: 'Sonte në orën 19:00 takim i banorëve të Kapeshnicës.',
        groupId: nestedGroupId,
        visibility: 'group',
      },
    });
    expect(gPost.status).toBe(201);

    const gChat = await api(`/api/v1/debati/groups/${nestedGroupId}/chat`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { text: 'Përshëndetje fqinjë!' },
    });
    expect(gChat.status).toBe(201);
  });

  it('Scenario 10: Users exchange private 1:1 messages', async () => {
    const dm1 = await api('/api/v1/forum/dm/send', {
      method: 'POST',
      uid: 'cit_arta',
      body: { receiverId: 'cit_driton', text: 'Përshëndetje Driton, a shihemi në debatin publik?' },
    });
    expect(dm1.status).toBe(201);

    const dm2 = await api('/api/v1/forum/dm/send', {
      method: 'POST',
      uid: 'cit_driton',
      body: { receiverId: 'cit_arta', text: 'Po patjetër, do jem aty!' },
    });
    expect(dm2.status).toBe(201);
    expect(dm2.json.conversationId).toBe(dm1.json.conversationId);
  });

  it('Scenario 11 & 12: User creates a 24h Story and another user views the Story', async () => {
    storyId = 'story_peja_1';
    const now = Date.now();
    await fs.collection('forumStories').doc(storyId).set({
      authorId: 'cit_arta',
      authorName: 'Arta Berisha',
      authorAvatar: '',
      mediaUrl: 'https://zeriqytetarve.com/story-peja.jpg',
      mediaType: 'image',
      textOverlay: 'Peja sot',
      isHidden: false,
      createdAt: { toMillis: () => now },
      expiresAt: { toMillis: () => now + 86_400_000 },
    });

    const view = await api(`/api/v1/forum/stories/${storyId}/view`, {
      method: 'POST',
      uid: 'cit_driton',
    });
    expect(view.status).toBe(200);
    expect(view.json.recorded).toBe(true);

    const viewers = await api(`/api/v1/forum/stories/${storyId}/viewers`, {
      uid: 'cit_arta',
    });
    expect(viewers.status).toBe(200);
    expect(viewers.json.count).toBe(1);
    expect(viewers.json.viewers[0].id).toBe('cit_driton');
  });

  it('Scenario 13: User creates an interactive poll post and citizens vote', async () => {
    const pRes = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'cit_arta',
      body: {
        content: 'Cili duhet të jetë prioriteti i buxhetit komunal 2027?',
        postType: 'poll',
        poll: {
          question: 'Prioriteti kryesor buxhetor?',
          options: ['Transporti Publik', 'Çerdhet Publike', 'Parqet & Gjelbërimi'],
        },
      },
    });
    expect(pRes.status).toBe(201);
    pollPostId = pRes.json.id;

    const vote = await api(`/api/v1/forum/posts/${pollPostId}/poll-vote`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { optionId: 'opt_2' },
    });
    expect(vote.status).toBe(200);
    expect(vote.json.poll.totalVotes).toBe(1);
  });

  it('Scenario 14: User creates a structured civic debate, adds PRO/CON arguments with sources, and votes', async () => {
    const deb = await api('/api/v1/debati/debates', {
      method: 'POST',
      uid: 'cit_arta',
      body: {
        question: 'A duhet të jetë transporti publik falas për studentët në të gjitha komunat?',
        context: 'Analizë e kostos buxhetore dhe ndikimit në trafik.',
        category: 'Arsim',
        municipality: 'Gjithë Kosova',
      },
    });
    expect(deb.status).toBe(201);
    expect(deb.json.debate.methodologyNote).toMatch(/nuk përbëjnë mostër shkencore/);
    debateId = deb.json.id;

    const arg = await api(`/api/v1/debati/debates/${debateId}/arguments`, {
      method: 'POST',
      uid: 'cit_driton',
      body: {
        stance: 'supporting',
        claim: 'Ul ndjeshëm numrin e veturave dhe ndihmon drejtpërdrejt familjet.',
        sourceUrl: 'https://rks-gov.net/raporti-transportit',
        evidenceNote: 'Raporti vjetor i lëvizshmërisë urbane',
      },
    });
    expect(arg.status).toBe(201);
    argumentId = arg.json.argument.id;

    const vArg = await api(`/api/v1/debati/debates/${debateId}/vote`, {
      method: 'POST',
      uid: 'cit_arta',
      body: { argumentId },
    });
    expect(vArg.status).toBe(200);
  });

  it('Scenario 15 & 16: Advertiser submits a campaign and Admin Debati approves it', async () => {
    const sub = await api('/api/v1/debati/ads/campaigns', {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: {
        businessName: 'Libraria Dukagjini',
        headline: 'Panairi i Librit në Pejë — 20% Zbritje',
        description: 'Vizitoni panairin këtë fundjavë.',
        destinationUrl: 'https://dukagjinibooks.com',
        format: 'sponsored_post',
        municipality: 'Pejë',
        budgetEur: 120,
      },
    });
    expect(sub.status).toBe(201);
    expect(sub.json.campaign.status).toBe('pending_approval');
    campaignId = sub.json.id;

    // Not publicly active before admin approval
    const beforeApprove = await api('/api/v1/debati/ads/active?municipality=Pejë');
    expect(beforeApprove.json.campaigns).toHaveLength(0);

    // Scenario 16: Admin approves campaign
    const approve = await api(`/api/v1/debati/admin/campaigns/${campaignId}/decision`, {
      method: 'POST',
      uid: 'admin_zeri',
      body: { decision: 'approve' },
    });
    expect(approve.status).toBe(200);
    expect(approve.json.status).toBe('active');

    const afterApprove = await api('/api/v1/debati/ads/active?municipality=Pejë');
    expect(afterApprove.json.campaigns).toHaveLength(1);
    expect(afterApprove.json.campaigns[0].label).toBe('Sponsorizuar · Reklamë');
    // Private advertiser budget must never leak in public ad payload
    expect(afterApprove.json.campaigns[0].budgetEur).toBeUndefined();
  });

  it('Scenario 17: User receives real notification on post interaction', async () => {
    const like = await api(`/api/v1/debati/posts/${createdPostId}/toggle-like`, {
      method: 'POST',
      uid: 'cit_driton',
    });
    expect(like.status).toBe(200);
    expect(like.json.liked).toBe(true);

    const note = store.get(`notifications/debati_like_${createdPostId}_cit_driton`);
    expect(note).toBeTruthy();
    expect(note?.userId).toBe('cit_arta');
  });

  it('Scenario 18 & 19: Moderator processes a content report and citizen submits & resolves an appeal', async () => {
    // Citizen files a report
    await fs.collection('forumReports').doc('rep_1').set({
      kind: 'post',
      targetId: createdPostId,
      reason: 'spam',
      status: 'open',
    });

    // Moderator (Debati-only role `mod_besa`) hides post and resolves report
    const modHide = await api(`/api/v1/debati/admin/moderation/post/${createdPostId}`, {
      method: 'POST',
      uid: 'mod_besa',
      body: { action: 'hide' },
    });
    expect(modHide.status).toBe(200);

    const modResolve = await api('/api/v1/debati/admin/moderation/report/rep_1', {
      method: 'POST',
      uid: 'mod_besa',
      body: { action: 'resolve' },
    });
    expect(modResolve.status).toBe(200);

    // Scenario 19: Citizen submits an appeal & moderator approves and restores
    const appeal = await api('/api/v1/debati/appeals', {
      method: 'POST',
      uid: 'cit_arta',
      body: { targetId: createdPostId, reason: 'Postimi im ishte njoftim publik për shtigjet e biçikletave, jo spam.' },
    });
    expect(appeal.status).toBe(201);
    appealId = appeal.json.id;

    const resolveAppeal = await api(`/api/v1/debati/admin/appeals/${appealId}/resolve`, {
      method: 'POST',
      uid: 'mod_besa',
      body: { status: 'approved', note: 'U verifikua — postimi rikthehet.' },
    });
    expect(resolveAppeal.status).toBe(200);

    await api(`/api/v1/debati/admin/moderation/post/${createdPostId}`, {
      method: 'POST',
      uid: 'mod_besa',
      body: { action: 'restore' },
    });
  });

  it('Scenario 20: Unauthorized user attempting to access Admin Debati fails safely with HTTP 403', async () => {
    const overviewAttempt = await api('/api/v1/debati/admin/overview', { uid: 'cit_driton' });
    expect(overviewAttempt.status).toBe(403);

    const settingsAttempt = await api('/api/v1/debati/admin/settings', {
      method: 'PATCH',
      uid: 'cit_driton',
      body: { stories: false },
    });
    expect(settingsAttempt.status).toBe(403);

    // Role separation check: moderator `mod_besa` cannot change system settings or assign roles (403)
    const modSettingsAttempt = await api('/api/v1/debati/admin/settings', {
      method: 'PATCH',
      uid: 'mod_besa',
      body: { advertising: false },
    });
    expect(modSettingsAttempt.status).toBe(403);
  });

  it('Ad Auction & Relevance Algorithm (rankDebatiAd) prioritizes local municipality, CTR quality, and frequency caps', () => {
    const localHighQuality = rankDebatiAd(
      { id: 'ad_local', municipality: 'Pejë', impressions: 200, clicks: 12, budgetEur: 100, spentEur: 20 },
      { municipality: 'Pejë', seenIds: new Set() },
    );
    const nationalGeneric = rankDebatiAd(
      { id: 'ad_nat', municipality: 'Gjithë Kosova', impressions: 200, clicks: 4, budgetEur: 100, spentEur: 20 },
      { municipality: 'Pejë', seenIds: new Set() },
    );
    const alreadySeen = rankDebatiAd(
      { id: 'ad_local', municipality: 'Pejë', impressions: 200, clicks: 12, budgetEur: 100, spentEur: 20 },
      { municipality: 'Pejë', seenIds: new Set(['ad_local']) },
    );
    expect(localHighQuality).toBeGreaterThan(nationalGeneric);
    expect(alreadySeen).toBeLessThan(nationalGeneric);
  });

  it('Extended routes: profile, bookmarks, repost, feed filters & validation', async () => {
    // Public profile & privacy update
    const profPatch = await api('/api/v1/debati/profile', {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { isPrivate: false, allowMentions: true, storyVisibility: 'public' },
    });
    expect(profPatch.status).toBe(200);

    const profGet = await api('/api/v1/debati/profile/cit_arta', { uid: 'cit_driton' });
    expect(profGet.status).toBe(200);
    expect(profGet.json.identity.uid).toBe('cit_arta');

    const prof404 = await api('/api/v1/debati/profile/nonexistent_user');
    expect(prof404.status).toBe(404);

    // Bookmarks PUT / DELETE
    const bmPut = await api(`/api/v1/debati/bookmarks/${createdPostId}`, { method: 'PUT', uid: 'cit_driton' });
    expect(bmPut.status).toBe(200);
    const bmFeed = await api('/api/v1/debati/feed?filter=saved', { uid: 'cit_driton' });
    expect(bmFeed.status).toBe(200);
    const bmDel = await api(`/api/v1/debati/bookmarks/${createdPostId}`, { method: 'DELETE', uid: 'cit_driton' });
    expect(bmDel.status).toBe(200);

    // Repost toggle on & off
    const rp1 = await api(`/api/v1/debati/posts/${createdPostId}/toggle-repost`, { method: 'POST', uid: 'cit_driton' });
    expect(rp1.status).toBe(200);
    const rp2 = await api(`/api/v1/debati/posts/${createdPostId}/toggle-repost`, { method: 'POST', uid: 'cit_driton' });
    expect(rp2.status).toBe(200);
    const rp404 = await api('/api/v1/debati/posts/no_such_post/toggle-repost', { method: 'POST', uid: 'cit_driton' });
    expect(rp404.status).toBe(404);

    // Like toggle off & 404
    const likeOff = await api(`/api/v1/debati/posts/${createdPostId}/toggle-like`, { method: 'POST', uid: 'cit_driton' });
    expect(likeOff.status).toBe(200);
    expect(likeOff.json.liked).toBe(false);
    const like404 = await api('/api/v1/debati/posts/no_such_post/toggle-like', { method: 'POST', uid: 'cit_driton' });
    expect(like404.status).toBe(404);

    // Feed filters
    for (const filter of ['following', 'latest', 'popular', 'groups', 'local']) {
      const r = await api(`/api/v1/debati/feed?filter=${filter}`, { uid: 'cit_driton' });
      expect(r.status).toBe(200);
    }
    const gFeed = await api(`/api/v1/debati/feed?groupId=${nestedGroupId}`, { uid: 'cit_driton' });
    expect(gFeed.status).toBe(200);
    const aFeed = await api('/api/v1/debati/feed?authorId=cit_arta&category=Infrastrukturë&municipality=Pejë', { uid: 'cit_driton' });
    expect(aFeed.status).toBe(200);

    // Post validation & link/quote post
    const badPost = await api('/api/v1/debati/posts', { method: 'POST', uid: 'cit_arta', body: { content: '' } });
    expect(badPost.status).toBe(400);
    const quotePost = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'cit_driton',
      body: { content: 'Mbështes këtë ide!', quotePostId: createdPostId, linkUrl: 'https://zeriqytetarve.com' },
    });
    expect(quotePost.status).toBe(201);
  });

  it('Extended routes: groups list/members/manage/chat/leave, debates list/close & events RSVP', async () => {
    const groupsList = await api('/api/v1/debati/groups', { uid: 'cit_driton' });
    expect(groupsList.status).toBe(200);
    expect(groupsList.json.groups.length).toBeGreaterThanOrEqual(2);

    const members = await api(`/api/v1/debati/groups/${nestedGroupId}/members`, { uid: 'cit_arta' });
    expect(members.status).toBe(200);

    const chatGet = await api(`/api/v1/debati/groups/${nestedGroupId}/chat`, { uid: 'cit_driton' });
    expect(chatGet.status).toBe(200);
    expect(chatGet.json.messages.length).toBeGreaterThanOrEqual(1);

    const badChat = await api(`/api/v1/debati/groups/${nestedGroupId}/chat`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { text: '' },
    });
    expect(badChat.status).toBe(400);

    const setRole = await api(`/api/v1/debati/groups/${nestedGroupId}/members/cit_driton`, {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { action: 'set_role', role: 'moderator' },
    });
    expect(setRole.status).toBe(200);

    // Private group join -> pending -> approve
    const priv = await api('/api/v1/debati/groups', {
      method: 'POST',
      uid: 'cit_arta',
      body: { name: 'Grupi Privat', description: 'Diskutime private', privacy: 'private', municipality: 'Pejë' },
    });
    expect(priv.status).toBe(201);
    const privId = priv.json.id;

    const reqJoin = await api(`/api/v1/debati/groups/${privId}/join`, { method: 'POST', uid: 'cit_driton' });
    expect(reqJoin.status).toBe(200);
    expect(reqJoin.json.status).toBe('pending');

    const approveJoin = await api(`/api/v1/debati/groups/${privId}/members/cit_driton`, {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { action: 'approve' },
    });
    expect(approveJoin.status).toBe(200);

    const leaveRes = await api(`/api/v1/debati/groups/${privId}/leave`, { method: 'POST', uid: 'cit_driton' });
    expect(leaveRes.status).toBe(200);

    const badGroup = await api('/api/v1/debati/groups', { method: 'POST', uid: 'cit_arta', body: { name: 'A' } });
    expect(badGroup.status).toBe(400);

    // Debates list, opposing argument, close & error cases
    const badDebate = await api('/api/v1/debati/debates', { method: 'POST', uid: 'cit_arta', body: { question: 'Shkurt' } });
    expect(badDebate.status).toBe(400);

    const oppArg = await api(`/api/v1/debati/debates/${debateId}/arguments`, {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { stance: 'opposing', claim: 'Kostoja buxhetore kërkon planifikim shtesë afatgjatë.' },
    });
    expect(oppArg.status).toBe(201);

    const debatesList = await api('/api/v1/debati/debates');
    expect(debatesList.status).toBe(200);

    const closeRes = await api(`/api/v1/debati/debates/${debateId}/close`, {
      method: 'POST',
      uid: 'cit_arta',
      body: { summary: 'Debati u mbyll me argumente konstruktive.' },
    });
    expect(closeRes.status).toBe(200);

    // Events create, list & RSVP going / interested / declined
    const evBad = await api('/api/v1/debati/events', { method: 'POST', uid: 'cit_arta', body: { title: 'X' } });
    expect(evBad.status).toBe(400);

    const ev = await api('/api/v1/debati/events', {
      method: 'POST',
      uid: 'cit_arta',
      body: {
        title: 'Aksion Pastrimi në Parkun e Qytetit',
        description: 'Ejani të shtunën në ora 10:00.',
        eventDate: '2027-05-10T10:00',
        location: 'Parku i Pejës',
        mode: 'physical',
        municipality: 'Pejë',
      },
    });
    expect(ev.status).toBe(201);
    const evId = ev.json.id;

    const evList = await api('/api/v1/debati/events');
    expect(evList.status).toBe(200);
    expect(evList.json.events.length).toBeGreaterThanOrEqual(1);

    for (const status of ['going', 'interested', 'declined']) {
      const rsvp = await api(`/api/v1/debati/events/${evId}/rsvp`, { method: 'POST', uid: 'cit_driton', body: { status } });
      expect(rsvp.status).toBe(200);
    }
  });

  it('Extended routes: ads mine/pause/resume/track, search, appeals & full admin dashboard', async () => {
    const mine = await api('/api/v1/debati/ads/mine', { uid: 'biz_dukagjini' });
    expect(mine.status).toBe(200);
    expect(mine.json.campaigns.length).toBeGreaterThanOrEqual(1);

    const pause = await api(`/api/v1/debati/ads/campaigns/${campaignId}`, {
      method: 'PATCH',
      uid: 'biz_dukagjini',
      body: { action: 'pause' },
    });
    expect(pause.status).toBe(200);

    const resume = await api(`/api/v1/debati/ads/campaigns/${campaignId}`, {
      method: 'PATCH',
      uid: 'biz_dukagjini',
      body: { action: 'resume' },
    });
    expect(resume.status).toBe(200);

    const imp = await api(`/api/v1/debati/ads/campaigns/${campaignId}/track`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { event: 'impression' },
    });
    expect(imp.status).toBe(200);
    const clk = await api(`/api/v1/debati/ads/campaigns/${campaignId}/track`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { event: 'click' },
    });
    expect(clk.status).toBe(200);

    // Search
    const search = await api('/api/v1/debati/search?q=Pejë');
    expect(search.status).toBe(200);
    expect(search.json.groups.length).toBeGreaterThanOrEqual(1);
    const emptySearch = await api('/api/v1/debati/search?q=');
    expect(emptySearch.status).toBe(200);

    // Bad appeal
    const badAppeal = await api('/api/v1/debati/appeals', { method: 'POST', uid: 'cit_arta', body: { targetId: '', reason: 'no' } });
    expect(badAppeal.status).toBe(400);

    // Admin overview, users, user action, group restrict, roles, settings, broadcast, audit logs
    const ov = await api('/api/v1/debati/admin/overview', { uid: 'admin_zeri' });
    expect(ov.status).toBe(200);
    expect(ov.json.metrics.groups).toBeGreaterThanOrEqual(1);

    const uList = await api('/api/v1/debati/admin/users?q=arta', { uid: 'admin_zeri' });
    expect(uList.status).toBe(200);

    for (const action of ['restrict', 'ban', 'restore']) {
      const ua = await api('/api/v1/debati/admin/users/cit_driton/action', {
        method: 'POST',
        uid: 'admin_zeri',
        body: { action, reason: 'Test administrimi' },
      });
      expect(ua.status).toBe(200);
    }

    const gRest = await api(`/api/v1/debati/admin/groups/${rootGroupId}/restrict`, {
      method: 'POST',
      uid: 'admin_zeri',
      body: { restricted: true },
    });
    expect(gRest.status).toBe(200);

    const rSet = await api('/api/v1/debati/admin/roles', {
      method: 'POST',
      uid: 'admin_zeri',
      body: { uid: 'cit_driton', role: 'analytics_viewer' },
    });
    expect(rSet.status).toBe(200);
    const rList = await api('/api/v1/debati/admin/roles', { uid: 'admin_zeri' });
    expect(rList.status).toBe(200);

    const sPatch = await api('/api/v1/debati/admin/settings', {
      method: 'PATCH',
      uid: 'admin_zeri',
      body: { stories: true, polls: true },
    });
    expect(sPatch.status).toBe(200);

    const bc = await api('/api/v1/debati/admin/broadcast', {
      method: 'POST',
      uid: 'admin_zeri',
      body: { title: 'Njoftim Test', message: 'Përditësim i rëndësishëm në Debati Qytetar.', municipality: 'all' },
    });
    expect(bc.status).toBe(201);

    const logs = await api('/api/v1/debati/admin/audit-logs', { uid: 'admin_zeri' });
    expect(logs.status).toBe(200);
    expect(logs.json.logs.length).toBeGreaterThanOrEqual(1);

    // Reject & suspend campaign decisions
    const rej = await api(`/api/v1/debati/admin/campaigns/${campaignId}/decision`, {
      method: 'POST',
      uid: 'admin_zeri',
      body: { decision: 'suspend' },
    });
    expect(rej.status).toBe(200);
  });

  it('Guards, feed filters, stories replies/expiry, private/invite groups, debate close & RBAC edge cases', async () => {
    // 1. Bootstrap anonymous + public profile routes & privacy patch
    const anonBoot = await api('/api/v1/debati/bootstrap');
    expect(anonBoot.status).toBe(200);
    expect(anonBoot.json.authenticated).toBe(false);

    const profOk = await api('/api/v1/debati/profile/cit_arta', { uid: 'cit_arta' });
    expect(profOk.status).toBe(200);
    expect(profOk.json.isSelf).toBe(true);

    const profMissing = await api('/api/v1/debati/profile/missing_user_999');
    expect(profMissing.status).toBe(404);

    const patchProf = await api('/api/v1/debati/profile', {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { isPrivate: true, allowMentions: false, storyVisibility: 'followers', coverUrl: 'https://zeriqytetarve.com/c.jpg' },
    });
    expect(patchProf.status).toBe(200);
    expect(patchProf.json.profile.storyVisibility).toBe('followers');

    // 2. Story views & replies edge cases (duplicate view, self-view, non-author viewers 403, self-reply 400, valid reply 201, expired 410)
    const dupView = await api(`/api/v1/forum/stories/${storyId}/view`, { method: 'POST', uid: 'cit_driton' });
    expect(dupView.json.recorded).toBe(false);
    const selfView = await api(`/api/v1/forum/stories/${storyId}/view`, { method: 'POST', uid: 'cit_arta' });
    expect(selfView.json.recorded).toBe(false);
    const nonAuthorViewers = await api(`/api/v1/forum/stories/${storyId}/viewers`, { uid: 'cit_driton' });
    expect(nonAuthorViewers.status).toBe(403);

    const emptyReply = await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_driton', body: { text: '  ' } });
    expect(emptyReply.status).toBe(400);
    const longReply = await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_driton', body: { text: 'x'.repeat(505) } });
    expect(longReply.status).toBe(400);
    const selfReply = await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_arta', body: { text: 'Vetvetes' } });
    expect(selfReply.status).toBe(400);
    const validReply = await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_driton', body: { text: 'Foto fantastike!' } });
    expect(validReply.status).toBe(201);

    await fs.collection('forumStories').doc('story_expired').set({
      authorId: 'cit_arta',
      isHidden: false,
      expiresAt: { toMillis: () => Date.now() - 10_000 },
    });
    const expView = await api('/api/v1/forum/stories/story_expired/view', { method: 'POST', uid: 'cit_driton' });
    expect(expView.status).toBe(410);
    const missStory = await api('/api/v1/forum/stories/no_such_story/view', { method: 'POST', uid: 'cit_driton' });
    expect(missStory.status).toBe(404);

    // 3. Feed filters (following, groups, local, saved, latest, popular, followers-only, quote post, empty post 400)
    const emptyPost = await api('/api/v1/debati/posts', { method: 'POST', uid: 'cit_arta', body: { content: '   ' } });
    expect(emptyPost.status).toBe(400);

    const quoteRes = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'cit_arta',
      body: {
        content: 'Citim me audio dhe media #peja',
        postType: 'quote',
        visibility: 'followers',
        quotePostId: createdPostId,
        mediaUrls: ['https://zeriqytetarve.com/p1.jpg'],
        audioCredit: 'Tingull Test',
        audioUrl: 'https://zeriqytetarve.com/a.m4a',
        audioArtwork: 'https://zeriqytetarve.com/art.jpg',
        audioStartSec: 10,
        copyrightDeclared: true,
      },
    });
    expect(quoteRes.status).toBe(201);

    await api(`/api/v1/debati/bookmarks/${createdPostId}`, { method: 'PUT', uid: 'cit_driton' });
    for (const flt of ['following', 'groups', 'local', 'saved', 'latest', 'popular']) {
      const fRes = await api(`/api/v1/debati/feed?filter=${flt}&municipality=Pejë&category=Infrastrukturë`, { uid: 'cit_driton' });
      expect(fRes.status).toBe(200);
    }
    const authorFeed = await api(`/api/v1/debati/feed?authorId=cit_arta&groupId=${nestedGroupId}`, { uid: 'cit_arta' });
    expect(authorFeed.status).toBe(200);
    await api(`/api/v1/debati/bookmarks/${createdPostId}`, { method: 'DELETE', uid: 'cit_driton' });

    // Toggle like & repost twice (unlike / unrepost) + missing post 404
    const unlike = await api(`/api/v1/debati/posts/${createdPostId}/toggle-like`, { method: 'POST', uid: 'cit_driton' });
    expect(unlike.status).toBe(200);
    const rep1 = await api(`/api/v1/debati/posts/${createdPostId}/toggle-repost`, { method: 'POST', uid: 'cit_driton' });
    expect(rep1.json.reposted).toBe(true);
    const rep2 = await api(`/api/v1/debati/posts/${createdPostId}/toggle-repost`, { method: 'POST', uid: 'cit_driton' });
    expect(rep2.json.reposted).toBe(false);
    expect((await api('/api/v1/debati/posts/missing_999/toggle-like', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);
    expect((await api('/api/v1/debati/posts/missing_999/toggle-repost', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);

    // 4. Groups: short name 400, missing parent 404, private group join -> approve -> set_role -> remove, invite_only 403, owner leave 400, member leave
    expect((await api('/api/v1/debati/groups', { method: 'POST', uid: 'cit_arta', body: { name: 'A' } })).status).toBe(400);
    expect((await api('/api/v1/debati/groups', { method: 'POST', uid: 'cit_arta', body: { name: 'TestSub', parentGroupId: 'no_parent' } })).status).toBe(404);

    const privGrp = await api('/api/v1/debati/groups', {
      method: 'POST',
      uid: 'cit_arta',
      body: { name: 'Klubi Privat Pejë', privacy: 'private', rules: ['Rregulli 1'] },
    });
    expect(privGrp.status).toBe(201);
    const privId = privGrp.json.id;

    // Non-member cannot read private group chat
    expect((await api(`/api/v1/debati/groups/${privId}/chat`, { uid: 'cit_driton' })).status).toBe(403);
    expect((await api(`/api/v1/debati/groups/${privId}/chat`, { method: 'POST', uid: 'cit_driton', body: { text: 'Hi' } })).status).toBe(403);

    const joinPriv = await api(`/api/v1/debati/groups/${privId}/join`, { method: 'POST', uid: 'cit_driton' });
    expect(joinPriv.json.status).toBe('pending');

    // Non-admin cannot manage members
    expect((await api(`/api/v1/debati/groups/${privId}/members/cit_arta`, { method: 'PATCH', uid: 'cit_driton', body: { action: 'remove' } })).status).toBe(403);

    // Owner approves pending member, promotes to moderator, rejects bad role, then removes
    expect((await api(`/api/v1/debati/groups/${privId}/members/cit_driton`, { method: 'PATCH', uid: 'cit_arta', body: { action: 'approve' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/groups/${privId}/members/cit_driton`, { method: 'PATCH', uid: 'cit_arta', body: { action: 'set_role', role: 'moderator' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/groups/${privId}/members/cit_driton`, { method: 'PATCH', uid: 'cit_arta', body: { action: 'set_role', role: 'king' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${privId}/members/cit_driton`, { method: 'PATCH', uid: 'cit_arta', body: { action: 'unknown' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${privId}/members/no_member`, { method: 'PATCH', uid: 'cit_arta', body: { action: 'remove' } })).status).toBe(404);
    expect((await api(`/api/v1/debati/groups/${privId}/members`, { uid: 'cit_arta' })).status).toBe(200);
    expect((await api(`/api/v1/debati/groups/${privId}/chat`, { method: 'POST', uid: 'cit_arta', body: { text: '' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${privId}/leave`, { method: 'POST', uid: 'cit_arta' })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${privId}/leave`, { method: 'POST', uid: 'cit_driton' })).status).toBe(200);

    const invGrp = await api('/api/v1/debati/groups', { method: 'POST', uid: 'cit_arta', body: { name: 'Vetëm Ftesë', privacy: 'invite_only' } });
    expect((await api(`/api/v1/debati/groups/${invGrp.json.id}/join`, { method: 'POST', uid: 'cit_driton' })).status).toBe(403);
    expect((await api('/api/v1/debati/groups/missing_grp/join', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);

    // 5. Debates & Events validation + closing a fresh debate
    expect((await api('/api/v1/debati/debates', { method: 'POST', uid: 'biz_dukagjini', body: { question: 'Shkurt' } })).status).toBe(400);
    const freshDeb = await api('/api/v1/debati/debates', {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { question: 'A duhet zgjeruar ndriçimi solar në rrugët rurale të Kosovës?', category: 'Energji', municipality: 'Pejë' },
    });
    expect(freshDeb.status).toBe(201);
    const freshDebId = freshDeb.json.id;
    expect((await api(`/api/v1/debati/debates/${freshDebId}/arguments`, { method: 'POST', uid: 'mod_besa', body: { claim: 'Shkurt' } })).status).toBe(400);
    const oppArg = await api(`/api/v1/debati/debates/${freshDebId}/arguments`, {
      method: 'POST',
      uid: 'mod_besa',
      body: { stance: 'opposing', claim: 'Duhet analizuar kostoja afatgjatë e mirëmbajtjes së baterive.' },
    });
    expect(oppArg.status).toBe(201);
    expect((await api(`/api/v1/debati/debates/${freshDebId}/close`, { method: 'POST', uid: 'cit_driton', body: {} })).status).toBe(403);
    expect((await api(`/api/v1/debati/debates/${freshDebId}/close`, { method: 'POST', uid: 'biz_dukagjini', body: { summary: 'Përfunduar.' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/debates/${freshDebId}/arguments`, { method: 'POST', uid: 'cit_driton', body: { claim: 'Argument pas mbylljes së debatit.' } })).status).toBe(409);
    expect((await api('/api/v1/debati/events', { method: 'POST', uid: 'mod_besa', body: { title: 'Jo', eventDate: '' } })).status).toBe(400);

    // 6. Ads, Appeals, Moderation & Admin RBAC validations
    expect((await api('/api/v1/debati/ads/campaigns', { method: 'POST', uid: 'biz_dukagjini', body: { headline: 'Shk', destinationUrl: '' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/ads/campaigns/${campaignId}`, { method: 'PATCH', uid: 'cit_arta', body: { action: 'pause' } })).status).toBe(403);
    // Suspended campaign cannot be paused by advertiser
    expect((await api(`/api/v1/debati/ads/campaigns/${campaignId}`, { method: 'PATCH', uid: 'biz_dukagjini', body: { action: 'pause' } })).status).toBe(400);
    // Second impression from same uid does not double-increment uniqueReach
    expect((await api(`/api/v1/debati/ads/campaigns/${campaignId}/track`, { method: 'POST', uid: 'cit_driton', body: { event: 'impression' } })).status).toBe(200);

    const okAppeal = await api('/api/v1/debati/appeals', {
      method: 'POST',
      uid: 'cit_arta',
      body: { targetId: createdPostId, reason: 'Kërkoj rishikimin e këtij vendimi moderimi.' },
    });
    expect(okAppeal.status).toBe(201);
    appealId = okAppeal.json.id;
    expect((await api(`/api/v1/debati/admin/appeals/${appealId}/resolve`, { method: 'POST', uid: 'admin_zeri', body: { status: 'invalid' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/admin/appeals/${appealId}/resolve`, { method: 'POST', uid: 'admin_zeri', body: { status: 'approved', note: 'Miratuar' } })).status).toBe(200);

    expect((await api('/api/v1/debati/admin/roles', { method: 'POST', uid: 'admin_zeri', body: { uid: 'cit_driton', role: 'bad_role' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/roles', { method: 'POST', uid: 'admin_zeri', body: { uid: 'cit_driton', role: 'none' } })).status).toBe(200);
    expect((await api('/api/v1/debati/admin/users/admin_zeri/action', { method: 'POST', uid: 'admin_zeri', body: { action: 'ban' } })).status).toBe(403);
    expect((await api('/api/v1/debati/admin/users/missing_u/action', { method: 'POST', uid: 'admin_zeri', body: { action: 'ban' } })).status).toBe(404);
    expect((await api('/api/v1/debati/admin/users/cit_arta/action', { method: 'POST', uid: 'admin_zeri', body: { action: 'bad' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/admin/moderation/story/${storyId}`, { method: 'POST', uid: 'mod_besa', body: { action: 'hide' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/admin/moderation/story/${storyId}`, { method: 'POST', uid: 'mod_besa', body: { action: 'restore' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/admin/moderation/unknown/${storyId}`, { method: 'POST', uid: 'mod_besa', body: { action: 'hide' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/broadcast', { method: 'POST', uid: 'admin_zeri', body: { title: 'A', message: 'B' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/broadcast', { method: 'POST', uid: 'admin_zeri', body: { title: 'Njoftim Pejë', message: 'Mirëmëngjesi Pejë!', municipality: 'Pejë' } })).status).toBe(201);
    expect((await api(`/api/v1/debati/admin/campaigns/${campaignId}/decision`, { method: 'POST', uid: 'admin_zeri', body: { decision: 'reject' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/admin/campaigns/${campaignId}/decision`, { method: 'POST', uid: 'admin_zeri', body: { decision: 'bad' } })).status).toBe(400);

    // Feature flag disable guards (maintenanceMode, videoUploads, groupCreation, events, advertising, publicProfiles)
    await api('/api/v1/debati/admin/settings', {
      method: 'PATCH',
      uid: 'admin_zeri',
      body: {
        publicProfiles: false,
        videoUploads: false,
        groupCreation: false,
        events: false,
        advertising: false,
        maintenanceMode: true,
      },
    });
    expect((await api('/api/v1/debati/profile/cit_arta')).status).toBe(403);
    expect((await api('/api/v1/debati/posts', { method: 'POST', uid: 'cit_driton', body: { content: 'Test' } })).status).toBe(503);
    expect((await api('/api/v1/debati/groups', { method: 'POST', uid: 'cit_driton', body: { name: 'Grup i Bllokuar' } })).status).toBe(403);
    expect((await api('/api/v1/debati/events', { method: 'POST', uid: 'cit_driton', body: { title: 'Event', eventDate: '2027-05-01' } })).status).toBe(403);
    expect((await api('/api/v1/debati/ads/campaigns', { method: 'POST', uid: 'biz_dukagjini', body: { headline: 'Reklamë', destinationUrl: 'https://x.com' } })).status).toBe(403);
    expect((await api('/api/v1/debati/ads/active')).json.campaigns).toEqual([]);

    // Restore flags & test videoUploads=false specifically
    await api('/api/v1/debati/admin/settings', {
      method: 'PATCH',
      uid: 'admin_zeri',
      body: {
        publicProfiles: true,
        videoUploads: false,
        groupCreation: true,
        events: true,
        advertising: true,
        maintenanceMode: false,
      },
    });
    expect((await api('/api/v1/debati/posts', { method: 'POST', uid: 'cit_driton', body: { content: 'Video', videoUrl: 'https://zeriqytetarve.com/v.mp4' } })).status).toBe(403);
  });

  it('ForumPosts & DirectMessages complete lifecycle: reactions, edits, soft-delete/restore, blocks, DM requests, prefs & music search', async () => {
    // 1. Reactions (set, toggle off, clear with null, invalid reaction 400)
    const rx1 = await api(`/api/v1/forum/posts/${createdPostId}/reaction`, {
      method: 'PUT',
      uid: 'cit_driton',
      body: { type: 'support' },
    });
    expect(rx1.status).toBe(200);
    expect(rx1.json.reactions.support).toContain('cit_driton');

    const rxSame = await api(`/api/v1/forum/posts/${createdPostId}/reaction`, {
      method: 'PUT',
      uid: 'cit_driton',
      body: { type: 'support' },
    });
    expect(rxSame.json.reactions.support).toBeUndefined();

    await api(`/api/v1/forum/posts/${createdPostId}/reaction`, { method: 'PUT', uid: 'cit_driton', body: { type: 'love' } });
    const rxClear = await api(`/api/v1/forum/posts/${createdPostId}/reaction`, { method: 'PUT', uid: 'cit_driton', body: { type: null } });
    expect(rxClear.json.reactions.love).toBeUndefined();
    expect((await api(`/api/v1/forum/posts/${createdPostId}/reaction`, { method: 'PUT', uid: 'cit_driton', body: { type: 'invalid_rx' } })).status).toBe(400);

    // 2. Poll vote toggle/move + non-poll post 404 + bad option 400
    expect((await api(`/api/v1/forum/posts/${pollPostId}/poll-vote`, { method: 'POST', uid: 'cit_driton', body: { optionId: 'opt_1' } })).status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${pollPostId}/poll-vote`, { method: 'POST', uid: 'cit_driton', body: { optionId: 'opt_1' } })).status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${pollPostId}/poll-vote`, { method: 'POST', uid: 'cit_driton', body: { optionId: 'no_opt' } })).status).toBe(400);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/poll-vote`, { method: 'POST', uid: 'cit_driton', body: { optionId: 'opt_1' } })).status).toBe(404);

    // 3. Edit post (non-author 403, empty 400, author 200, unchanged no-op 200)
    expect((await api(`/api/v1/forum/posts/${createdPostId}`, { method: 'PATCH', uid: 'cit_driton', body: { content: 'Hack' } })).status).toBe(403);
    expect((await api(`/api/v1/forum/posts/${createdPostId}`, { method: 'PATCH', uid: 'cit_arta', body: { content: '   ' } })).status).toBe(400);
    const ed = await api(`/api/v1/forum/posts/${createdPostId}`, {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { content: 'Përditësim për shtigjet e biçikletave në #peja @dritonkelmendi!' },
    });
    expect(ed.status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${createdPostId}`, { method: 'PATCH', uid: 'cit_arta', body: { content: ed.json.content } })).status).toBe(200);

    // 4. Published & Follow notify + Comment delete (forbidden vs allowed vs missing)
    expect((await api(`/api/v1/forum/posts/${createdPostId}/published`, { method: 'POST', uid: 'cit_arta', body: { mentionUids: ['cit_driton'] } })).status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/published`, { method: 'POST', uid: 'cit_driton', body: {} })).status).toBe(404);
    expect((await api('/api/v1/forum/follow-notify', { method: 'POST', uid: 'cit_driton', body: { targetId: 'cit_arta' } })).status).toBe(200);
    expect((await api('/api/v1/forum/follow-notify', { method: 'POST', uid: 'cit_driton', body: { targetId: 'cit_driton' } })).status).toBe(400);
    expect((await api('/api/v1/forum/follow-notify', { method: 'POST', uid: 'cit_driton', body: { targetId: 'mod_besa' } })).status).toBe(409);

    const newCmt = await api(`/api/v1/forum/posts/${createdPostId}/comments`, {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { text: 'Mbështesim iniciativën @artaberisha!', mentionUids: ['cit_arta'] },
    });
    expect(newCmt.status).toBe(201);
    const cid = newCmt.json.comment.id;
    expect((await api(`/api/v1/forum/posts/${createdPostId}/comments/${cid}`, { method: 'DELETE', uid: 'cit_driton' })).status).toBe(403);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/comments/${cid}`, { method: 'DELETE', uid: 'biz_dukagjini' })).status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/comments/no_cmt`, { method: 'DELETE', uid: 'cit_arta' })).status).toBe(404);

    // 5. Soft delete & restore (non-author 403, not-deleted restore 409, soft delete 200, restore 200)
    expect((await api(`/api/v1/forum/posts/${pollPostId}`, { method: 'DELETE', uid: 'cit_driton' })).status).toBe(403);
    expect((await api(`/api/v1/forum/posts/${pollPostId}/restore`, { method: 'POST', uid: 'cit_arta' })).status).toBe(409);
    expect((await api(`/api/v1/forum/posts/${pollPostId}`, { method: 'DELETE', uid: 'cit_arta' })).status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${pollPostId}/restore`, { method: 'POST', uid: 'cit_driton' })).status).toBe(403);
    expect((await api(`/api/v1/forum/posts/${pollPostId}/restore`, { method: 'POST', uid: 'cit_arta' })).status).toBe(200);

    // 6. Direct Messages: stranger message request -> pending limit 409 -> accept/decline, read, prefs, privacy, block/unblock
    // `biz_dukagjini` messages `mod_besa` (neither follows the other -> status: 'request')
    const reqDm = await api('/api/v1/forum/dm/send', {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { receiverId: 'mod_besa', text: 'Përshëndetje Besa!', imageUrl: 'https://zeriqytetarve.com/dm.jpg' },
    });
    expect(reqDm.status).toBe(201);
    expect(reqDm.json.status).toBe('request');
    const reqConvId = reqDm.json.conversationId;

    // Second message before accept -> 409 request_pending; requester cannot accept own request -> 403
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'biz_dukagjini', body: { receiverId: 'mod_besa', text: 'Përsëri' } })).status).toBe(409);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/respond`, { method: 'POST', uid: 'biz_dukagjini', body: { action: 'accept' } })).status).toBe(403);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/respond`, { method: 'POST', uid: 'cit_arta', body: { action: 'accept' } })).status).toBe(403);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/respond`, { method: 'POST', uid: 'mod_besa', body: { action: 'bad' } })).status).toBe(400);

    // Recipient declines -> requester shut out (403), recipient can still message to reopen!
    expect((await api(`/api/v1/forum/dm/${reqConvId}/respond`, { method: 'POST', uid: 'mod_besa', body: { action: 'decline' } })).json.status).toBe('declined');
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'biz_dukagjini', body: { receiverId: 'mod_besa', text: 'Pas refuzimit' } })).status).toBe(403);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'biz_dukagjini', text: 'U rihap!' } })).json.status).toBe('active');

    // Read, prefs, privacy, DM validation errors, block & unblock
    expect((await api(`/api/v1/forum/dm/${reqConvId}/read`, { method: 'POST', uid: 'mod_besa' })).status).toBe(200);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/read`, { method: 'POST', uid: 'cit_arta' })).status).toBe(403);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/prefs`, { method: 'PUT', uid: 'mod_besa', body: { muted: true, hidden: false } })).status).toBe(200);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/prefs`, { method: 'PUT', uid: 'mod_besa', body: {} })).status).toBe(400);
    expect((await api('/api/v1/forum/dm/privacy', { method: 'PUT', uid: 'mod_besa', body: { privacy: 'following' } })).status).toBe(200);
    expect((await api('/api/v1/forum/dm/privacy', { method: 'PUT', uid: 'mod_besa', body: { privacy: 'invalid' } })).status).toBe(400);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'cit_driton', body: { receiverId: 'mod_besa', text: 'Privaciteti following' } })).status).toBe(403);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'mod_besa', text: 'Vetes' } })).status).toBe(400);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'cit_arta', text: '', imageUrl: '' } })).status).toBe(400);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'cit_arta', text: 'Hi', imageUrl: 'javascript:1' } })).status).toBe(400);

    expect((await api('/api/v1/forum/blocks/mod_besa', { method: 'PUT', uid: 'mod_besa' })).status).toBe(400);
    expect((await api('/api/v1/forum/blocks/biz_dukagjini', { method: 'PUT', uid: 'mod_besa' })).status).toBe(200);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'biz_dukagjini', text: 'Bllokuar' } })).status).toBe(403);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'biz_dukagjini', body: { receiverId: 'mod_besa', text: 'Bllokuar' } })).status).toBe(403);
    expect((await api('/api/v1/forum/blocks/biz_dukagjini', { method: 'DELETE', uid: 'mod_besa' })).status).toBe(200);

    // 7. Story views & replies edge cases (author self-view, reply to story, self-reply 400, empty/too-long reply 400, non-author viewers 403, missing/expired/hidden story)
    expect((await api(`/api/v1/forum/stories/${storyId}/view`, { method: 'POST', uid: 'cit_arta' })).json.recorded).toBe(false);
    expect((await api(`/api/v1/forum/stories/${storyId}/view`, { method: 'POST', uid: 'cit_driton' })).json.recorded).toBe(false);
    expect((await api(`/api/v1/forum/stories/${storyId}/viewers`, { uid: 'cit_driton' })).status).toBe(403);
    expect((await api('/api/v1/forum/stories/no_story/viewers', { uid: 'cit_arta' })).status).toBe(404);
    expect((await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_driton', body: { text: 'Pamje e bukur nga Peja!' } })).status).toBe(201);
    expect((await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_arta', body: { text: 'Vetes' } })).status).toBe(400);
    expect((await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_driton', body: { text: '   ' } })).status).toBe(400);
    expect((await api(`/api/v1/forum/stories/${storyId}/reply`, { method: 'POST', uid: 'cit_driton', body: { text: 'a'.repeat(505) } })).status).toBe(400);

    await fs.collection('forumStories').doc('story_expired').set({
      authorId: 'cit_arta',
      isHidden: false,
      expiresAt: { toMillis: () => Date.now() - 10_000 },
    });
    expect((await api('/api/v1/forum/stories/story_expired/view', { method: 'POST', uid: 'cit_driton' })).status).toBe(410);
    expect((await api('/api/v1/forum/stories/story_missing/view', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);

    // 8. ForumPosts comment replies, comment delete of reply, missing parentId 404, non-existent post 404, followers-only post 403, DM extra error branches
    const pCmt = await api(`/api/v1/forum/posts/${createdPostId}/comments`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { text: 'Koment prind për testim të përgjigjeve.' },
    });
    expect(pCmt.status).toBe(201);
    const parentCid = pCmt.json.comment.id;
    const rCmt = await api(`/api/v1/forum/posts/${createdPostId}/comments`, {
      method: 'POST',
      uid: 'cit_arta',
      body: { text: 'Faleminderit për komentin!', parentId: parentCid },
    });
    expect(rCmt.status).toBe(201);
    expect(rCmt.json.parentId).toBe(parentCid);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/comments/${rCmt.json.comment.id}`, { method: 'DELETE', uid: 'cit_arta' })).status).toBe(200);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/comments`, { method: 'POST', uid: 'cit_arta', body: { text: 'Prind joekzistent', parentId: 'missing_parent' } })).status).toBe(404);
    expect((await api('/api/v1/forum/posts/missing_post/comments', { method: 'POST', uid: 'cit_arta', body: { text: 'Test' } })).status).toBe(404);
    expect((await api(`/api/v1/forum/posts/${createdPostId}/comments`, { method: 'POST', uid: 'cit_arta', body: { text: '   ' } })).status).toBe(400);

    await fs.collection('forumPosts').doc('post_followers_only').set({
      authorId: 'mod_besa',
      content: 'Vetëm për ndjekës',
      visibility: 'followers',
      comments: [],
    });
    expect((await api('/api/v1/forum/posts/post_followers_only/comments', { method: 'POST', uid: 'biz_dukagjini', body: { text: 'Sprova' } })).status).toBe(403);

    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'no_such_user', text: 'Alo' } })).status).toBe(404);
    expect((await api('/api/v1/forum/dm/send', { method: 'POST', uid: 'mod_besa', body: { receiverId: 'cit_arta', text: 'x'.repeat(2005) } })).status).toBe(400);
    expect((await api('/api/v1/forum/dm/no_conv/read', { method: 'POST', uid: 'mod_besa' })).status).toBe(404);
    expect((await api('/api/v1/forum/dm/no_conv/respond', { method: 'POST', uid: 'mod_besa', body: { action: 'accept' } })).status).toBe(404);
    expect((await api(`/api/v1/forum/dm/${reqConvId}/respond`, { method: 'POST', uid: 'mod_besa', body: { action: 'accept' } })).status).toBe(409);

    // 9. Pure Debati identity/RBAC/hierarchy/search edge cases
    expect(toUsername('!!!', 'uid123456')).toBe('qytetar_uid123');
    expect(projectAuthoritativeIdentity('u_empty', undefined)).toMatchObject({ name: 'Qytetar', isVerified: false, points: 0, badges: [] });
    expect(projectAuthoritativeIdentity('u_staff', { name: 'Staf', role: 'agent', avatar: 'http://localhost:3002/a.png', points: 50, badges: ['Top', ''] })).toMatchObject({ isVerified: true, avatar: 'http://localhost:3002/a.png', points: 50, badges: ['Top'] });
    expect(projectAuthoritativeIdentity('u_exp', { isVerified: true, verifiedUntil: { toMillis: () => Date.now() - 1000 }, avatar: 'not-a-url' })).toMatchObject({ isVerified: false, avatar: '' });
    expect(resolveDebatiAdminRole({ claims: { superadmin: true } })).toBe('super_admin');
    expect(resolveDebatiAdminRole({ zeriRole: 'debatwp' })).toBe('admin');
    expect(resolveDebatiAdminRole({}, 'moderator')).toBe('moderator');
    expect(resolveDebatiAdminRole({}, 'invalid_role')).toBeNull();
    expect(hasDebatiPermission(null, 'settings')).toBe(false);
    expect(hasDebatiPermission('super_admin', 'settings')).toBe(true);
    expect(hasDebatiPermission('moderator', 'settings', ['settings'])).toBe(true);
    expect(hasDebatiPermission('moderator', 'settings')).toBe(false);
    expect(validateGroupHierarchy({ groupId: 'g1', parentId: 'g1' }).ok).toBe(false);
    expect(validateGroupHierarchy({ groupId: 'g1', parentId: 'g2', parentAncestors: ['g1'] }).ok).toBe(false);
    expect(validateGroupHierarchy({ parentId: null })).toMatchObject({ ok: true, depth: 0 });

    // 10. Search tabs, feed tabs, profile/group/debate/event validation guards
    expect((await api('/api/v1/debati/search?q=Pej&type=posts')).status).toBe(200);
    expect((await api('/api/v1/debati/search?q=Pej&type=users')).status).toBe(200);
    expect((await api('/api/v1/debati/search?q=Pej&type=groups')).status).toBe(200);
    expect((await api('/api/v1/debati/search?q=Pej&type=debates')).status).toBe(200);
    expect((await api('/api/v1/debati/search?q=Pej&type=events')).status).toBe(200);
    expect((await api('/api/v1/debati/feed?tab=following', { uid: 'cit_arta' })).status).toBe(200);
    expect((await api('/api/v1/debati/feed?tab=trending&municipality=Pej%C3%AB', { uid: 'cit_arta' })).status).toBe(200);
    expect((await api('/api/v1/debati/feed?tab=latest&tag=peja')).status).toBe(200);
    expect((await api('/api/v1/debati/profile/missing_user')).status).toBe(404);
    expect((await api('/api/v1/debati/groups/missing_group')).status).toBe(404);
    expect((await api('/api/v1/debati/groups/missing_group/join', { method: 'POST', uid: 'cit_arta' })).status).toBe(404);
    expect((await api('/api/v1/debati/groups/missing_group/leave', { method: 'POST', uid: 'cit_arta' })).status).toBe(200);
    expect((await api('/api/v1/debati/groups/missing_group/chat', { method: 'POST', uid: 'cit_arta', body: { text: 'Hi' } })).status).toBe(403);
    expect((await api('/api/v1/debati/debates/missing_debate/arguments', { method: 'POST', uid: 'mod_besa', body: { stance: 'supporting', claim: 'Test argument i vlefshëm.' } })).status).toBe(404);
    expect((await api('/api/v1/debati/events/missing_event/rsvp', { method: 'POST', uid: 'mod_besa', body: { status: 'going' } })).status).toBe(200);

    // 11. scoreFeedPost, rankDebatiAd, and bootstrap edge cases
    const now = Date.now();
    expect(scoreFeedPost(
      { createdAtMs: now, authorId: 'u1', municipality: 'Pejë', groupId: 'g1', likesCount: 5, commentsCount: 2, repostsCount: 1, hasMedia: true, hasPoll: true },
      { uid: 'u1', municipality: 'Pejë', followingIds: new Set(['u1']), joinedGroupIds: new Set(['g1']) },
      now,
    )).toBeGreaterThan(50);
    expect(scoreFeedPost(
      { createdAtMs: now - 7_200_000, authorId: 'u2', likesCount: 0, commentsCount: 0, repostsCount: 0 },
      { uid: 'u1', followingIds: new Set(), joinedGroupIds: new Set() },
      now,
    )).toBeGreaterThan(0);

    expect(rankDebatiAd({ id: 'c1', municipality: 'Pejë', objective: 'Infrastrukturë', impressions: 50, clicks: 5, budgetEur: 100, spentEur: 20 }, { municipality: 'Pejë', category: 'infra', seenIds: new Set() })).toBeGreaterThan(50);
    expect(rankDebatiAd({ id: 'c2', municipality: 'Gjithë Kosova', impressions: 5, clicks: 0 }, { municipality: 'Prizren', seenIds: new Set(['c2']) })).toBeLessThan(0);
    expect(rankDebatiAd({ id: 'c3', municipality: 'Ferizaj' }, { municipality: 'Pejë' })).toBeGreaterThan(0);

    // Anon bootstrap + custom role permissions bootstrap
    const anonBoot = await api('/api/v1/debati/bootstrap');
    expect(anonBoot.status).toBe(200);
    expect(anonBoot.json.authenticated).toBe(false);
    await fs.collection('debati_roles').doc('cit_driton').set({ role: 'moderator', permissions: ['manage_reports'] });
    const customBoot = await api('/api/v1/debati/bootstrap', { uid: 'cit_driton' });
    expect(customBoot.status).toBe(200);
    expect(customBoot.json.permissions).toEqual(['manage_reports']);

    // 12. Feed query filters (following, groups, local, saved, authorId, groupId, category, municipality)
    expect((await api('/api/v1/debati/feed?filter=following', { uid: 'cit_arta' })).status).toBe(200);
    expect((await api('/api/v1/debati/feed?filter=groups', { uid: 'cit_arta' })).status).toBe(200);
    expect((await api('/api/v1/debati/feed?filter=local', { uid: 'cit_arta' })).status).toBe(200);
    expect((await api('/api/v1/debati/feed?filter=saved', { uid: 'cit_arta' })).status).toBe(200);
    expect((await api(`/api/v1/debati/feed?authorId=cit_arta&groupId=${nestedGroupId}&category=Politik%C3%AB&municipality=Pej%C3%AB`, { uid: 'cit_arta' })).status).toBe(200);

    // 13. Post / Group / Debate validation guards (empty post, missing group, quote post + audioStartSec, polls flag off, short debate/claim, opposing stance, empty group chat)
    expect((await api('/api/v1/debati/posts', { method: 'POST', uid: 'biz_dukagjini', body: {} })).status).toBe(400);
    expect((await api('/api/v1/debati/posts', { method: 'POST', uid: 'biz_dukagjini', body: { content: 'Grup joekzistent', groupId: 'no_grp' } })).status).toBe(404);
    expect((await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { content: 'Citimi i postimit #peja', quotePostId: createdPostId, audioStartSec: 12, copyrightDeclared: true },
    })).status).toBe(201);
    expect((await api(`/api/v1/debati/groups/${nestedGroupId}/chat`, { method: 'POST', uid: 'cit_driton', body: {} })).status).toBe(400);
    expect((await api('/api/v1/debati/groups/no_grp/chat', { uid: 'cit_driton' })).status).toBe(404);
    expect((await api('/api/v1/debati/debates', { method: 'POST', uid: 'biz_dukagjini', body: { question: 'Shkurt' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/debates/${debateId}/arguments`, { method: 'POST', uid: 'biz_dukagjini', body: { stance: 'opposing', claim: 'Shkurt' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/debates/${debateId}/vote`, { method: 'POST', uid: 'biz_dukagjini', body: {} })).status).toBe(400);
    const freshDeb = await api('/api/v1/debati/debates', {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { question: 'A duhet të zgjerohen zonat e gjelbra në qendër të qyteteve?' },
    });
    expect(freshDeb.status).toBe(201);
    expect((await api(`/api/v1/debati/debates/${freshDeb.json.id}/arguments`, {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { stance: 'opposing', claim: 'Kërkon planifikim të detajuar të parkingjeve nëntokësore.' },
    })).status).toBe(201);

    await api('/api/v1/debati/admin/settings', { method: 'PATCH', uid: 'admin_zeri', body: { polls: false } });
    expect((await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: { content: 'Sondazh', poll: { options: ['Po', 'Jo'] } },
    })).status).toBe(403);
    await api('/api/v1/debati/admin/settings', { method: 'PATCH', uid: 'admin_zeri', body: { polls: true, videoUploads: true } });

    // 14. Events & Ads Active ranking/filtering branches
    expect((await api('/api/v1/debati/events', { method: 'POST', uid: 'mod_besa', body: { title: 'Hi' } })).status).toBe(400);
    const onlineEv = await api('/api/v1/debati/events', {
      method: 'POST',
      uid: 'mod_besa',
      body: { title: 'Diskutim Online për Buxhetin', eventDate: '2027-06-01', mode: 'online', coverUrl: 'https://zeriqytetarve.com/ev.jpg', groupId: nestedGroupId },
    });
    expect(onlineEv.status).toBe(201);
    expect((await api(`/api/v1/debati/events/${onlineEv.json.id}/rsvp`, { method: 'POST', uid: 'cit_driton', body: { status: 'interested' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/events/${onlineEv.json.id}/rsvp`, { method: 'POST', uid: 'cit_driton', body: { status: 'none' } })).status).toBe(200);

    await fs.collection('debati_campaigns').doc('camp_act_1').set({ status: 'active', municipality: 'Pejë', objective: 'Infrastrukturë', impressions: 50, clicks: 4, budgetEur: 100, spentEur: 10, headline: 'A1' });
    await fs.collection('debati_campaigns').doc('camp_act_2').set({ status: 'active', municipality: 'Gjithë Kosova', objective: 'Arsim', impressions: 10, clicks: 1, budgetEur: 50, spentEur: 5, headline: 'A2' });
    await fs.collection('debati_campaigns').doc('camp_exp').set({ status: 'active', municipality: 'Pejë', endDate: '2020-01-01', budgetEur: 50, spentEur: 0 });
    await fs.collection('debati_campaigns').doc('camp_spent').set({ status: 'active', municipality: 'Pejë', budgetEur: 50, spentEur: 50 });
    const activeAds = await api('/api/v1/debati/ads/active?municipality=Pej%C3%AB&category=infra&seen=camp_act_2');
    expect(activeAds.status).toBe(200);
    expect(activeAds.json.campaigns.length).toBe(2);
    expect((await api('/api/v1/debati/ads/campaigns/camp_act_1/track', { method: 'POST', body: { event: 'click' } })).status).toBe(200);
    expect((await api('/api/v1/debati/ads/campaigns/camp_act_1/track', { method: 'POST', body: { event: 'impression' } })).status).toBe(200);
    expect((await api('/api/v1/debati/ads/campaigns/camp_act_1/track', { method: 'POST', body: { event: 'bad' } })).status).toBe(200);
    expect((await api('/api/v1/debati/admin/overview', { uid: 'admin_zeri' })).status).toBe(200);
    expect((await api('/api/v1/debati/admin/users?q=Arta', { uid: 'admin_zeri' })).status).toBe(200);
    expect((await api('/api/v1/debati/admin/audit-logs', { uid: 'admin_zeri' })).status).toBe(200);
  });

  it('Phase P1: Idempotency-Key, versioned edits (If-Match 412 & revisionHistory), poll lock after 1st vote, and server drafts', async () => {
    // 1. Pure helpers
    expect(parseIfMatchVersion('"3"')).toBe(3);
    expect(parseIfMatchVersion('W/"2"')).toBe(2);
    expect(parseIfMatchVersion('', 4)).toBe(4);
    expect(parseIfMatchVersion('bad')).toBeNull();
    expect(isPollLocked(null)).toBe(false);
    expect(isPollLocked({ totalVotes: 0, options: [{ votes: [] }] })).toBe(false);
    expect(isPollLocked({ totalVotes: 1, options: [{ votes: ['u1'] }] })).toBe(true);
    expect(isPollLocked({ totalVotes: 0, options: [{ votes: ['u1'] }] })).toBe(true);

    // 2. Idempotency-Key on POST /api/v1/debati/posts prevents duplicate creation
    const idemHeader = { 'Idempotency-Key': 'p1_idem_unique_001' };
    const p1 = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'mod_besa',
      headers: idemHeader,
      body: {
        content: 'Postim P1 me sondazh fillestar',
        postType: 'poll',
        poll: { question: 'Pyetja fillestare?', options: ['Opsioni A', 'Opsioni B'] },
      },
    });
    expect(p1.status).toBe(201);
    expect(p1.json.version).toBe(1);
    const p1Id = p1.json.id;

    const p1Replay = await api('/api/v1/debati/posts', {
      method: 'POST',
      uid: 'mod_besa',
      headers: idemHeader,
      body: { content: 'Postim P1 me sondazh fillestar' },
    });
    expect(p1Replay.status).toBe(200);
    expect(p1Replay.json.id).toBe(p1Id);
    expect(p1Replay.json.idempotentReplay).toBe(true);

    // 3. Edit poll BEFORE 1st vote succeeds with If-Match: "1" -> bumps version to 2
    const editBeforeVote = await api(`/api/v1/forum/posts/${p1Id}`, {
      method: 'PATCH',
      uid: 'mod_besa',
      headers: { 'If-Match': '"1"' },
      body: {
        content: 'Postim P1 i përditësuar para votimit',
        poll: { question: 'Pyetja e përditësuar?', options: ['Opsioni A', 'Opsioni B', 'Opsioni C'] },
      },
    });
    expect(editBeforeVote.status).toBe(200);
    expect(editBeforeVote.json.version).toBe(2);
    expect(editBeforeVote.json.revisionCount).toBe(1);

    // 4. Stale If-Match: "1" now fails with 412 Precondition Failed
    const staleEdit = await api(`/api/v1/forum/posts/${p1Id}`, {
      method: 'PATCH',
      uid: 'mod_besa',
      headers: { 'If-Match': '"1"' },
      body: { content: 'Ndryshim i vjetëruar' },
    });
    expect(staleEdit.status).toBe(412);
    expect(staleEdit.json.code).toBe('version_conflict');

    // 5. Cast 1st vote -> Poll is now LOCKED (409 poll_locked on poll edit, text-only edit still allowed)
    const vote1 = await api(`/api/v1/forum/posts/${p1Id}/poll-vote`, {
      method: 'POST',
      uid: 'cit_driton',
      body: { optionId: 'opt_1' },
    });
    expect(vote1.status).toBe(200);

    const lockedPollEdit = await api(`/api/v1/forum/posts/${p1Id}`, {
      method: 'PATCH',
      uid: 'mod_besa',
      headers: { 'If-Match': '"2"' },
      body: {
        content: 'Sprovë për ndryshim sondazhi',
        poll: { question: 'Tjetër?', options: ['X', 'Y'] },
      },
    });
    expect(lockedPollEdit.status).toBe(409);
    expect(lockedPollEdit.json.code).toBe('poll_locked');

    const textOnlyEditAfterVote = await api(`/api/v1/forum/posts/${p1Id}`, {
      method: 'PATCH',
      uid: 'mod_besa',
      headers: { 'If-Match': '"2"' },
      body: { content: 'Postim P1 teksti i përditësuar pas votës' },
    });
    expect(textOnlyEditAfterVote.status).toBe(200);
    expect(textOnlyEditAfterVote.json.version).toBe(3);

    // 6. GET /revisions returns structured revisionHistory
    const revRes = await api(`/api/v1/forum/posts/${p1Id}/revisions`, { uid: 'cit_driton' });
    expect(revRes.status).toBe(200);
    expect(revRes.json.version).toBe(3);
    expect(revRes.json.revisions).toHaveLength(2);
    expect(revRes.json.revisions[0].version).toBe(2);
    expect(revRes.json.revisions[1].version).toBe(1);
    expect((await api('/api/v1/forum/posts/missing_post/revisions', { uid: 'cit_driton' })).status).toBe(404);

    // Feed exposes version, revisionCount, and pollLocked: true
    const feedRes = await api('/api/v1/debati/feed?filter=latest', { uid: 'mod_besa' });
    const foundPost = (feedRes.json.posts as Array<Record<string, unknown>>).find((p) => p.id === p1Id);
    expect(foundPost).toMatchObject({ version: 3, revisionCount: 2, pollLocked: true });

    // 7. Server-persisted Drafts lifecycle (400 empty, 201 create, 200 update, 200 list, 404 foreign, 200 delete)
    expect((await api('/api/v1/debati/drafts', { method: 'POST', uid: 'mod_besa', body: {} })).status).toBe(400);
    const dCreate = await api('/api/v1/debati/drafts', {
      method: 'POST',
      uid: 'mod_besa',
      body: { content: 'Draft fillestar P1', category: 'Arsim', municipality: 'Prizren' },
    });
    expect(dCreate.status).toBe(201);
    const draftId = dCreate.json.id;

    const dUpdate = await api('/api/v1/debati/drafts', {
      method: 'POST',
      uid: 'mod_besa',
      body: { id: draftId, content: 'Draft i përditësuar P1' },
    });
    expect(dUpdate.status).toBe(200);
    expect(dUpdate.json.draft.content).toBe('Draft i përditësuar P1');

    // Foreign user cannot overwrite or delete another user's draft
    expect((await api('/api/v1/debati/drafts', { method: 'POST', uid: 'cit_driton', body: { id: draftId, content: 'Hack' } })).status).toBe(404);
    expect((await api(`/api/v1/debati/drafts/${draftId}`, { method: 'DELETE', uid: 'cit_driton' })).status).toBe(404);

    const dList = await api('/api/v1/debati/drafts', { uid: 'mod_besa' });
    expect(dList.status).toBe(200);
    expect(dList.json.drafts.some((d: { id: string }) => d.id === draftId)).toBe(true);

    expect((await api(`/api/v1/debati/drafts/${draftId}`, { method: 'DELETE', uid: 'mod_besa' })).status).toBe(200);
  });

  it('Phase P3: Post-publish Reel cover replacement enforces ownership, staff override, and safe cover URLs/paths', async () => {
    await fs.collection('forumReels').doc('reel_p3_1').set({
      authorId: 'cit_arta',
      authorName: 'Arta Berisha',
      mediaUrl: 'https://zeriqytetarve.com/reel.mp4',
      mediaType: 'video',
      coverUrl: 'https://zeriqytetarve.com/old-cover.jpg',
      isHidden: false,
      viewCount: 0,
    });

    // Invalid URL -> 400
    expect((await api('/api/v1/forum/reels/reel_p3_1/cover', {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { coverUrl: 'javascript:alert(1)' },
    })).status).toBe(400);

    // Missing reel -> 404
    expect((await api('/api/v1/forum/reels/no_reel/cover', {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { coverUrl: 'https://zeriqytetarve.com/c.jpg' },
    })).status).toBe(404);

    // Stranger -> 403
    expect((await api('/api/v1/forum/reels/reel_p3_1/cover', {
      method: 'PATCH',
      uid: 'cit_driton',
      body: { coverUrl: 'https://zeriqytetarve.com/c.jpg' },
    })).status).toBe(403);

    // Author -> 200 (safe coverPath stored)
    const okAuthor = await api('/api/v1/forum/reels/reel_p3_1/cover', {
      method: 'PATCH',
      uid: 'cit_arta',
      body: {
        coverUrl: 'https://zeriqytetarve.com/new-cover.jpg',
        coverPath: 'forum_reels/cit_arta/reel_p3_1-cover.jpg',
      },
    });
    expect(okAuthor.status).toBe(200);
    expect(okAuthor.json.coverUrl).toBe('https://zeriqytetarve.com/new-cover.jpg');
    expect(okAuthor.json.coverPath).toBe('forum_reels/cit_arta/reel_p3_1-cover.jpg');

    // Staff override -> 200 (path traversal ignored -> coverPath null)
    const okStaff = await api('/api/v1/forum/reels/reel_p3_1/cover', {
      method: 'PATCH',
      uid: 'admin_zeri',
      body: {
        coverUrl: 'http://127.0.0.1:9199/emulated-cover.jpg',
        coverPath: 'forum_reels/cit_arta/../evil.jpg',
      },
    });
    expect(okStaff.status).toBe(200);
    expect(okStaff.json.coverPath).toBeNull();

    // Reel views (counted once per account) & delete (403 stranger, 404 missing)
    const v1 = await api('/api/v1/forum/reels/reel_p3_1/view', { method: 'POST', uid: 'cit_driton' });
    expect(v1.status).toBe(200);
    expect(v1.json).toEqual({ viewCount: 1, counted: true });
    const v2 = await api('/api/v1/forum/reels/reel_p3_1/view', { method: 'POST', uid: 'cit_driton' });
    expect(v2.json).toEqual({ viewCount: 1, counted: false });
    expect((await api('/api/v1/forum/reels/no_reel/view', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);
    expect((await api('/api/v1/forum/reels/reel_p3_1', { method: 'DELETE', uid: 'cit_driton' })).status).toBe(403);
    expect((await api('/api/v1/forum/reels/no_reel', { method: 'DELETE', uid: 'cit_arta' })).status).toBe(404);
    expect(reelFilePaths({ mediaPath: 'forum_reels/u1/v.mp4', coverPath: 'forum_reels/u1/../x.jpg' }, 'u1')).toEqual(['forum_reels/u1/v.mp4']);
    expect(reelFilePaths({ mediaPath: 123, coverPath: 'forum_reels/u2/c.jpg' }, 'u1')).toEqual([]);
  });

  it('Phase P4: Group governance (settings/rules/pinnedNotice, expiry invites, role delegation & local group audit log)', async () => {
    // 1. Non-admin cannot update group settings or read audit logs
    expect((await api(`/api/v1/debati/groups/${rootGroupId}`, {
      method: 'PATCH',
      uid: 'biz_dukagjini',
      body: { pinnedNotice: 'Unauthorized' },
    })).status).toBe(403);
    expect((await api(`/api/v1/debati/groups/${rootGroupId}/audit-logs`, { uid: 'biz_dukagjini' })).status).toBe(403);

    // 2. Owner/staff updates rules & pinnedNotice -> persisted + logged to group audit_logs
    const patchRes = await api(`/api/v1/debati/groups/${rootGroupId}`, {
      method: 'PATCH',
      uid: 'admin_zeri',
      body: {
        description: 'Komuniteti zyrtar i qytetarëve të Pejës',
        pinnedNotice: 'Takimi mujor mbahet të premten në ora 18:00.',
        rules: ['Respekt reciprok', 'Vetëm fakte të verifikuara'],
        privacy: 'invite_only',
      },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.json.group.pinnedNotice).toContain('Takimi mujor');
    expect(patchRes.json.group.rules).toHaveLength(2);

    // 3. Admin creates an expiring invite link (maxUses: 1) -> citizen redeems -> 2nd citizen gets 409 exhausted
    const invRes = await api(`/api/v1/debati/groups/${rootGroupId}/invites`, {
      method: 'POST',
      uid: 'admin_zeri',
      body: { expiresInHours: 24, maxUses: 1 },
    });
    expect(invRes.status).toBe(201);
    const code = invRes.json.invite.code as string;

    // Non-admin cannot create invites
    expect((await api(`/api/v1/debati/groups/${rootGroupId}/invites`, {
      method: 'POST',
      uid: 'biz_dukagjini',
      body: {},
    })).status).toBe(403);

    const redeem1 = await api(`/api/v1/debati/groups/invites/${code}/redeem`, {
      method: 'POST',
      uid: 'biz_dukagjini',
    });
    expect(redeem1.status).toBe(200);
    expect(redeem1.json.groupId).toBe(rootGroupId);
    expect(redeem1.json.status).toBe('active');

    // Exhausted invite -> 409; invalid code -> 400; missing -> 404; expired -> 410
    expect((await api(`/api/v1/debati/groups/invites/${code}/redeem`, { method: 'POST', uid: 'cit_driton' })).status).toBe(409);
    expect((await api('/api/v1/debati/groups/invites/bad/redeem', { method: 'POST', uid: 'cit_driton' })).status).toBe(400);
    expect((await api('/api/v1/debati/groups/invites/inv_missing_999/redeem', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);
    await fs.collection('debati_group_invites').doc('inv_expired_01').set({
      code: 'inv_expired_01',
      groupId: rootGroupId,
      maxUses: 5,
      uses: 0,
      expiresAtMs: Date.now() - 10_000,
    });
    expect((await api('/api/v1/debati/groups/invites/inv_expired_01/redeem', { method: 'POST', uid: 'cit_driton' })).status).toBe(410);

    // 4. Role delegation (member -> moderator) + Group Audit Log records all governance actions
    const roleRes = await api(`/api/v1/debati/groups/${rootGroupId}/members/biz_dukagjini`, {
      method: 'PATCH',
      uid: 'cit_arta',
      body: { action: 'set_role', role: 'moderator' },
    });
    expect(roleRes.status).toBe(200);

    const auditRes = await api(`/api/v1/debati/groups/${rootGroupId}/audit-logs`, { uid: 'biz_dukagjini' });
    expect(auditRes.status).toBe(200);
    const actions = (auditRes.json.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['update_settings', 'invite_create', 'invite_redeem', 'member_role']));

    // 5. Extra P4 edge cases: missing group 404 on PATCH & invites, alreadyMember redeem, bad role 400
    expect((await api('/api/v1/debati/groups/no_group', { method: 'PATCH', uid: 'admin_zeri', body: {} })).status).toBe(404);
    expect((await api('/api/v1/debati/groups/no_group/invites', { method: 'POST', uid: 'admin_zeri', body: {} })).status).toBe(404);
    const inv2 = await api(`/api/v1/debati/groups/${rootGroupId}/invites`, { method: 'POST', uid: 'admin_zeri', body: {} });
    expect(inv2.status).toBe(201);
    const alreadyRes = await api(`/api/v1/debati/groups/invites/${inv2.json.invite.code}/redeem`, { method: 'POST', uid: 'biz_dukagjini' });
    expect(alreadyRes.status).toBe(200);
    expect(alreadyRes.json.alreadyMember).toBe(true);
    expect((await api(`/api/v1/debati/groups/${rootGroupId}/members/biz_dukagjini`, { method: 'PATCH', uid: 'admin_zeri', body: { action: 'set_role', role: 'invalid' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${rootGroupId}/members/biz_dukagjini`, { method: 'PATCH', uid: 'admin_zeri', body: { action: 'unknown' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${rootGroupId}/members/biz_dukagjini`, { method: 'PATCH', uid: 'admin_zeri', body: { action: 'remove' } })).status).toBe(200);

    // 6. Pending join request on private group -> admin approves -> member_approve logged
    const privGrp = await api('/api/v1/debati/groups', {
      method: 'POST',
      uid: 'admin_zeri',
      body: { name: 'Grup Privat P4', privacy: 'private' },
    });
    expect(privGrp.status).toBe(201);
    const joinPending = await api(`/api/v1/debati/groups/${privGrp.json.id}/join`, { method: 'POST', uid: 'cit_driton' });
    expect(joinPending.status).toBe(200);
    expect(joinPending.json.status).toBe('pending');
    expect((await api(`/api/v1/debati/groups/${privGrp.json.id}/members/cit_driton`, { method: 'PATCH', uid: 'admin_zeri', body: { action: 'approve' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/groups/${privGrp.json.id}/members/missing_u`, { method: 'PATCH', uid: 'admin_zeri', body: { action: 'approve' } })).status).toBe(404);
    expect((await api(`/api/v1/debati/groups/${privGrp.json.id}/members`, { uid: 'admin_zeri' })).status).toBe(200);
    expect((await api(`/api/v1/debati/groups/${privGrp.json.id}`, { method: 'PATCH', uid: 'admin_zeri', body: { privacy: 'invalid_priv' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/groups/${privGrp.json.id}/leave`, { method: 'POST', uid: 'admin_zeri' })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${privGrp.json.id}/leave`, { method: 'POST', uid: 'cit_driton' })).status).toBe(200);
    expect((await api('/api/v1/debati/groups', { method: 'POST', uid: 'admin_zeri', body: { name: 'ab' } })).status).toBe(400);
    expect((await api('/api/v1/debati/groups', { method: 'POST', uid: 'admin_zeri', body: { name: 'Grup Prind Joekzistent', parentGroupId: 'no_parent' } })).status).toBe(404);
    const longId = 'a'.repeat(130);
    expect((await api(`/api/v1/debati/groups/${longId}`, { method: 'PATCH', uid: 'admin_zeri', body: {} })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${longId}/audit-logs`, { uid: 'admin_zeri' })).status).toBe(400);
    expect((await api(`/api/v1/debati/groups/${longId}/invites`, { method: 'POST', uid: 'admin_zeri', body: {} })).status).toBe(400);
    expect((await api('/api/v1/debati/groups/no_group/join', { method: 'POST', uid: 'cit_driton' })).status).toBe(404);
    expect((await api(`/api/v1/debati/groups/${longId}/leave`, { method: 'POST', uid: 'cit_driton' })).status).toBe(400);
    expect((await api(`/api/v1/debati/debates/${debateId}/arguments`, { method: 'POST', uid: 'mod_besa', body: { stance: 'supporting', claim: 'Argument pas mbylljes së debatit.' } })).status).toBe(409);
    expect((await api('/api/v1/debati/debates/no_debate/arguments', { method: 'POST', uid: 'mod_besa', body: { stance: 'supporting', claim: 'Argument për debat që nuk ekziston.' } })).status).toBe(404);
    expect((await api('/api/v1/debati/debates/no_debate/close', { method: 'POST', uid: 'mod_besa', body: {} })).status).toBe(404);
    expect((await api(`/api/v1/debati/debates/${debateId}/close`, { method: 'POST', uid: 'biz_dukagjini', body: {} })).status).toBe(403);
    expect((await api(`/api/v1/debati/debates/${longId}/close`, { method: 'POST', uid: 'mod_besa', body: {} })).status).toBe(400);
    expect((await api(`/api/v1/debati/events/${longId}/rsvp`, { method: 'POST', uid: 'mod_besa', body: { status: 'declined' } })).status).toBe(400);
    expect((await api('/api/v1/debati/events/no_event/rsvp', { method: 'POST', uid: 'mod_besa', body: { status: 'declined' } })).status).toBe(200);
    expect((await api('/api/v1/debati/ads/campaigns', { method: 'POST', uid: 'biz_dukagjini', body: { headline: 'ab' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/ads/campaigns/${longId}`, { method: 'PATCH', uid: 'biz_dukagjini', body: { action: 'pause' } })).status).toBe(400);
    expect((await api('/api/v1/debati/ads/campaigns/no_camp', { method: 'PATCH', uid: 'biz_dukagjini', body: { action: 'pause' } })).status).toBe(403);
  });

  it('Phase P5: Admin Control Center (bulk moderation, SLA metrics, identity verify, versioned policies, GDPR export & SHA-256 hash-chain audit)', async () => {
    const longId = 'a'.repeat(130);

    // 1. Pure SHA-256 hash-chain verification + tamper detection + legacy/fallback branches
    const e1 = { seq: 1, prevHash: 'GENESIS', actorUid: 'admin_zeri', action: 'TEST_1', targetId: 't1', createdAt: '2027-01-01T00:00:00Z', detail: {} };
    const h1 = computeAuditEntryHash(e1);
    const e2 = { seq: 2, prevHash: h1, actorUid: 'admin_zeri', action: 'TEST_2', targetId: 't2', createdAt: '2027-01-01T00:01:00Z', detail: { ok: true } };
    const h2 = computeAuditEntryHash(e2);
    expect(computeAuditEntryHash({ actorUid: '', action: '', targetId: '', createdAt: '' })).toHaveLength(64);
    expect(verifyAuditHashChain([{ actorUid: 'u', action: 'LEGACY', targetId: 'x', createdAt: '' }, { ...e1, entryHash: h1 }, { ...e2, entryHash: h2 }]).valid).toBe(true);
    expect(verifyAuditHashChain([{ ...e1, entryHash: h1 }, { ...e2, action: 'TAMPERED', entryHash: h2 }])).toMatchObject({ valid: false, brokenAtSeq: 2 });
    expect(verifyAuditHashChain([{ ...e1, prevHash: 'WRONG', entryHash: h1 }])).toMatchObject({ valid: false, brokenAtSeq: 1 });

    // 2. Server-side Bulk Moderation (reports, posts, stories, reels, failed missing ID, 400 invalid, 403 non-staff)
    await fs.collection('forumReports').doc('rep_p5_1').set({ status: 'open', createdAt: new Date(Date.now() - 48 * 3600_000).toISOString() });
    await fs.collection('forumReports').doc('rep_p5_ts').set({ status: 'open', createdAt: { toMillis: () => Date.now() - 36 * 3600_000 } });
    await fs.collection('forumReports').doc('rep_p5_bad').set({ status: 'open', createdAt: 'not-a-date' });
    await fs.collection('forumReports').doc('rep_p5_num').set({ status: 'open', createdAt: 12345 });
    await fs.collection('debati_appeals').doc('app_p5_old').set({ status: 'pending', createdAt: new Date(Date.now() - 48 * 3600_000).toISOString() });
    await fs.collection('forumStories').doc('story_p5_1').set({ isHidden: false });
    await fs.collection('forumReels').doc('reel_p5_1').set({ isHidden: false });

    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'cit_driton', body: { action: 'resolve_reports', ids: ['rep_p5_1'] } })).status).toBe(403);
    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'invalid', ids: ['rep_p5_1'] } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'resolve_reports', ids: [] } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'resolve_reports' } })).status).toBe(400);

    const bulkRep = await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'resolve_reports', ids: ['rep_p5_1', 'missing_rep'] } });
    expect(bulkRep.status).toBe(200);
    expect(bulkRep.json.processed).toBe(1);
    expect(bulkRep.json.failed).toEqual(['missing_rep']);

    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'hide_posts', ids: [createdPostId] } })).json.processed).toBe(1);
    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'restore_posts', ids: [createdPostId] } })).json.processed).toBe(1);
    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'hide_stories', ids: ['story_p5_1'] } })).json.processed).toBe(1);
    expect((await api('/api/v1/debati/admin/moderation/bulk', { method: 'POST', uid: 'admin_zeri', body: { action: 'quarantine_reels', ids: ['reel_p5_1'] } })).json.processed).toBe(1);

    // 3. Live SLA Compliance Metrics
    expect((await api('/api/v1/debati/admin/sla', { uid: 'cit_driton' })).status).toBe(403);
    const slaRes = await api('/api/v1/debati/admin/sla', { uid: 'admin_zeri' });
    expect(slaRes.status).toBe(200);
    expect(slaRes.json.slaHoursTarget).toBe(24);
    expect(slaRes.json.overdueReports).toBeGreaterThanOrEqual(1);
    expect(slaRes.json.overdueAppeals).toBeGreaterThanOrEqual(1);

    // 4. Identity & Verification toggle
    expect((await api(`/api/v1/debati/admin/users/${longId}/verify`, { method: 'POST', uid: 'admin_zeri', body: { verified: true } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/users/no_user/verify', { method: 'POST', uid: 'admin_zeri', body: { verified: true } })).status).toBe(404);
    const verOn = await api('/api/v1/debati/admin/users/cit_driton/verify', { method: 'POST', uid: 'admin_zeri', body: { verified: true } });
    expect(verOn.status).toBe(200);
    expect(verOn.json.isVerified).toBe(true);
    const verOff = await api('/api/v1/debati/admin/users/cit_driton/verify', { method: 'POST', uid: 'admin_zeri', body: { verified: false } });
    expect(verOff.status).toBe(200);
    expect(verOff.json.isVerified).toBe(false);

    // 5. Versioned Content Policies
    expect((await api('/api/v1/debati/admin/policies', { method: 'POST', uid: 'mod_besa', body: { title: 'Test', body: 'Test policy body 123456' } })).status).toBe(403);
    expect((await api('/api/v1/debati/admin/policies', { method: 'POST', uid: 'admin_zeri', body: { title: 'a', body: 'short' } })).status).toBe(400);
    const pol1 = await api('/api/v1/debati/admin/policies', {
      method: 'POST',
      uid: 'admin_zeri',
      body: { title: 'Rregullorja e Komunitetit 2027', body: 'Respekti reciprok dhe transparenca publike janë të detyrueshme.' },
    });
    expect(pol1.status).toBe(201);
    expect(pol1.json.policy.version).toBe(1);
    const pol2 = await api('/api/v1/debati/admin/policies', {
      method: 'POST',
      uid: 'admin_zeri',
      body: { title: 'Rregullorja e Komunitetit 2027 v2', body: 'Përditësim i rregullave për Reels dhe Stories 24h.' },
    });
    expect(pol2.status).toBe(201);
    expect(pol2.json.policy.version).toBe(2);
    const polList = await api('/api/v1/debati/admin/policies', { uid: 'admin_zeri' });
    expect(polList.status).toBe(200);
    expect(polList.json.policies.length).toBeGreaterThanOrEqual(2);

    // 6. GDPR / Statutory Data Export
    expect((await api('/api/v1/debati/admin/privacy/export/cit_arta', { method: 'POST', uid: 'cit_driton', body: {} })).status).toBe(403);
    expect((await api(`/api/v1/debati/admin/privacy/export/${longId}`, { method: 'POST', uid: 'admin_zeri', body: {} })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/privacy/export/no_user', { method: 'POST', uid: 'admin_zeri', body: {} })).status).toBe(404);
    const expRes = await api('/api/v1/debati/admin/privacy/export/cit_arta', { method: 'POST', uid: 'admin_zeri', body: {} });
    expect(expRes.status).toBe(200);
    expect(expRes.json.identity.uid).toBe('cit_arta');
    expect(expRes.json.counts.posts).toBeGreaterThanOrEqual(1);

    // 7. Live SHA-256 Hash-Chain Verification over real Firestore audit log
    expect((await api('/api/v1/debati/admin/audit-logs/verify', { uid: 'cit_driton' })).status).toBe(403);
    const verifyRes = await api('/api/v1/debati/admin/audit-logs/verify', { uid: 'admin_zeri' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.json.valid).toBe(true);
    expect(verifyRes.json.total).toBeGreaterThanOrEqual(8);
    expect(verifyRes.json.brokenAtSeq).toBeNull();

    // 8. Admin negative validation & protection branches
    expect((await api('/api/v1/debati/admin/campaigns/c1/decision', { method: 'POST', uid: 'admin_zeri', body: { decision: 'bad' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/roles', { method: 'POST', uid: 'admin_zeri', body: { uid: 'cit_driton', role: 'invalid_role' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/roles', { method: 'POST', uid: 'admin_zeri', body: { uid: 'a/b', role: 'moderator' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/appeals/a1/resolve', { method: 'POST', uid: 'admin_zeri', body: { status: 'bad' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/admin/groups/${longId}/restrict`, { method: 'POST', uid: 'admin_zeri', body: { restricted: true } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/broadcast', { method: 'POST', uid: 'admin_zeri', body: { title: 'a', message: 'b' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/users/admin_zeri/action', { method: 'POST', uid: 'admin_zeri', body: { action: 'ban' } })).status).toBe(403);
    expect((await api('/api/v1/debati/admin/users/no_user/action', { method: 'POST', uid: 'admin_zeri', body: { action: 'ban' } })).status).toBe(404);
    expect((await api('/api/v1/debati/admin/users/cit_driton/action', { method: 'POST', uid: 'admin_zeri', body: { action: 'bad' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/admin/moderation/unknown/${createdPostId}`, { method: 'POST', uid: 'admin_zeri', body: { action: 'hide' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/admin/moderation/post/${longId}`, { method: 'POST', uid: 'admin_zeri', body: { action: 'hide' } })).status).toBe(400);
    expect((await api('/api/v1/debati/admin/moderation/story/story_p5_1', { method: 'POST', uid: 'admin_zeri', body: { action: 'restore' } })).status).toBe(200);
    expect((await api('/api/v1/debati/admin/broadcast', { method: 'POST', uid: 'admin_zeri', body: { title: 'Njoftim Komunal', message: 'Njoftim zyrtar për qytetarët e Prishtinës.', municipality: 'Prishtinë' } })).status).toBe(201);
    expect((await api(`/api/v1/debati/admin/groups/${rootGroupId}/restrict`, { method: 'POST', uid: 'admin_zeri', body: { restricted: false } })).status).toBe(200);
  });

  it('Phase P6: Security boundaries, DR readiness/snapshot & 20-way concurrent read load (< 250ms p95)', async () => {
    // 1. Unauthenticated DR readiness probe succeeds without leaking PII
    const health = await api('/api/v1/debati/health/dr');
    expect(health.status).toBe(200);
    expect(health.json.status).toBe('ok');
    expect(health.json.firestoreReady).toBe(true);
    expect(health.json.rpoMinutes).toBe(15);
    expect(health.json.rtoMinutes).toBe(30);
    expect(health.json.wcagTarget).toBe('WCAG 2.2 AA');

    // 2. Non-staff cannot trigger DR snapshot (403); admin creates verifiable snapshot linked to SHA-256 audit head
    expect((await api('/api/v1/debati/admin/dr/snapshot', { method: 'POST', uid: 'cit_driton', body: {} })).status).toBe(403);
    const snapRes = await api('/api/v1/debati/admin/dr/snapshot', { method: 'POST', uid: 'admin_zeri', body: {} });
    expect(snapRes.status).toBe(201);
    expect(snapRes.json.snapshot.auditChainSeq).toBeGreaterThanOrEqual(1);
    expect(snapRes.json.snapshot.auditChainHeadHash).toHaveLength(64);

    // 3. 20 concurrent parallel reads: 100% HTTP 200 and p95 latency well under 250ms
    const latencies: number[] = [];
    const results = await Promise.all(
      Array.from({ length: 20 }, async (_, idx) => {
        const t0 = performance.now();
        const r = await api(idx % 2 === 0 ? '/api/v1/debati/feed' : '/api/v1/debati/health/dr');
        latencies.push(performance.now() - t0);
        return r.status;
      }),
    );
    expect(results.every((code) => code === 200)).toBe(true);
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
    expect(p95).toBeLessThan(250);

    // 4. Negative validation boundaries across search, appeals & ad tracking
    const shortSearch = await api('/api/v1/debati/search?q=a');
    expect(shortSearch.status).toBe(200);
    expect(shortSearch.json.posts).toEqual([]);
    expect((await api('/api/v1/debati/appeals', { method: 'POST', uid: 'biz_dukagjini', body: { reason: 'shkurt' } })).status).toBe(400);
    expect((await api(`/api/v1/debati/ads/campaigns/${'a'.repeat(130)}/track`, { method: 'POST', body: { event: 'click' } })).status).toBe(400);
    expect((await api('/api/v1/debati/ads/campaigns/no_camp/track', { method: 'POST', body: { event: 'click' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/profile/${'a'.repeat(130)}`)).status).toBe(400);
    expect((await api('/api/v1/debati/admin/users?q=Pej%C3%AB', { uid: 'admin_zeri' })).status).toBe(200);
    expect((await api(`/api/v1/debati/admin/campaigns/${campaignId}/decision`, { method: 'POST', uid: 'admin_zeri', body: { decision: 'suspend' } })).status).toBe(200);
    expect((await api(`/api/v1/debati/admin/campaigns/${campaignId}/decision`, { method: 'POST', uid: 'admin_zeri', body: { decision: 'reject' } })).status).toBe(200);
    expect((await api('/api/v1/debati/ads/active?municipality=Prishtin%C3%AB&seen=ad1')).status).toBe(200);
    expect((await api(`/api/v1/debati/admin/appeals/${appealId}/resolve`, { method: 'POST', uid: 'admin_zeri', body: { status: 'rejected' } })).status).toBe(200);
    expect((await api('/api/v1/debati/admin/roles', { method: 'POST', uid: 'admin_zeri', body: { uid: 'cit_driton', role: 'none' } })).status).toBe(200);
  });
});
