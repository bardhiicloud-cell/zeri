import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import {
  hasDebatiPermission,
  projectAuthoritativeIdentity,
  rankDebatiAd,
  registerDebatiPlatformRoutes,
  resolveDebatiAdminRole,
  scoreFeedPost,
  validateGroupHierarchy,
} from '../../server/debatiPlatform';
import { registerDirectMessageRoutes } from '../../server/directMessages';
import { registerForumPeopleRoutes } from '../../server/forumPeople';
import { registerForumPostRoutes } from '../../server/forumPosts';
import { registerForumReportRoutes } from '../../server/forumReports';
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

  async function api(path: string, opts: { method?: string; uid?: string; body?: unknown } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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
});
