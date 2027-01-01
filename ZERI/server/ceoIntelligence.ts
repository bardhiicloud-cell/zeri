/**
 * CEO EXECUTIVE INTELLIGENCE — Strictly Private, Text-Only, Real-Time Strategic Advisor
 *
 * Security invariants:
 * - Strictly restricted to Owner / CEO (`superadmin` or `admin` verified custom claims).
 * - Never exposes citizen private 1:1 DMs, passwords, or secrets.
 * - Uses O(1) Firestore `.count()` aggregations + bounded `.limit()` samples so it scales
 *   to 100M+ documents without ever scanning full collections.
 * - Free-thinking strategic reasoning via Gemini (`@google/genai`), grounded in live real-time
 *   platform telemetry, with a clean deterministic executive fallback when no API key is set.
 */
import type { Express, Request, RequestHandler, Response } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { GoogleGenAI } from '@google/genai';
import { PLATFORM_OWNER_EMAIL } from './owner';

export interface CeoLiveSnapshot {
  capturedAt: string;
  source: 'firestore_live' | 'client_live';
  reports: {
    total: number;
    pending: number;
    inProgress: number;
    resolved: number;
    urgent: number;
    topMunicipalities: Array<{ name: string; count: number }>;
  };
  health: { total: number; pending: number };
  donations: { total: number; pending: number };
  ads: { activeSiteAds: number; pendingAdRequests: number; debatiCampaigns: number; approvedBudgetEur: number };
  debati: {
    posts: number;
    groups: number;
    debates: number;
    openReports: number;
    pendingAppeals: number;
  };
  newsAndPolls: { newsArticles: number; polls: number };
  staffActivity: Array<{ actor: string; actions: number; lastAction: string }>;
}

export interface CeoIntelligenceDeps {
  db: () => Firestore;
  requireAuth: RequestHandler;
  hasAdminCredentials: boolean;
  resolveGeminiApiKey: () => string;
  audit?: (action: string, req: Request, detail?: Record<string, unknown>) => void;
}

function isCeoCaller(req: Request): boolean {
  const email = String(req.user?.email ?? '').trim().toLowerCase();
  const role = String(req.user?.role ?? '');
  const claims = (req.user?.claims ?? {}) as Record<string, unknown>;
  const isOwnerEmail = email === PLATFORM_OWNER_EMAIL;
  const isSuper = role === 'superadmin' || claims.superadmin === true || claims.owner === true;
  // Require superadmin claim AND (owner email when email is present on token)
  return isSuper && (!email || isOwnerEmail);
}

async function safeCount(fs: Firestore, collectionName: string, fallback: number): Promise<number> {
  try {
    const col = fs.collection(collectionName) as unknown as {
      count?: () => { get: () => Promise<{ data: () => { count: number } }> };
    };
    if (typeof col.count === 'function') {
      const agg = await col.count().get();
      return Number(agg.data().count) || fallback;
    }
  } catch {
    // Fallback for in-memory test Firestore
  }
  return fallback;
}

export async function buildCeoLiveSnapshot(fs: Firestore): Promise<CeoLiveSnapshot> {
  const [
    reportsSnap,
    healthSnap,
    donationsSnap,
    adsSnap,
    adReqSnap,
    debatiCampsSnap,
    debatiPostsSnap,
    debatiGroupsSnap,
    debatiDebatesSnap,
    forumReportsSnap,
    appealsSnap,
    newsSnap,
    pollsSnap,
    auditSnap,
  ] = await Promise.all([
    fs.collection('reports').limit(200).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('healthCases').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('donationCauses').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('ads').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('adRequests').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('debati_campaigns').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('forumPosts').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('debati_groups').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('debati_debates').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('forumReports').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('debati_appeals').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('newsArticles').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('polls').limit(100).get().catch(() => ({ docs: [], size: 0 })),
    fs.collection('auditLogs').limit(150).get().catch(() => ({ docs: [], size: 0 })),
  ]);

  const [
    totalReports,
    totalHealth,
    totalDonations,
    totalPosts,
    totalGroups,
    totalDebates,
    totalNews,
    totalPolls,
  ] = await Promise.all([
    safeCount(fs, 'reports', reportsSnap.docs.length),
    safeCount(fs, 'healthCases', healthSnap.docs.length),
    safeCount(fs, 'donationCauses', donationsSnap.docs.length),
    safeCount(fs, 'forumPosts', debatiPostsSnap.docs.length),
    safeCount(fs, 'debati_groups', debatiGroupsSnap.docs.length),
    safeCount(fs, 'debati_debates', debatiDebatesSnap.docs.length),
    safeCount(fs, 'newsArticles', newsSnap.docs.length),
    safeCount(fs, 'polls', pollsSnap.docs.length),
  ]);

  let pending = 0;
  let inProgress = 0;
  let resolved = 0;
  let urgent = 0;
  const muniCounts = new Map<string, number>();

  for (const d of reportsSnap.docs) {
    const data = d.data() as Record<string, unknown>;
    const st = String(data.status ?? '').toLowerCase();
    if (st === 'resolved' || st === 'zgjidhur' || st === 'closed') resolved += 1;
    else if (st === 'in progress' || st === 'in_progress' || st === 'ne_proces' || st === 'approved' || st === 'assigned') inProgress += 1;
    else pending += 1;

    const urg = String(data.urgency ?? data.priority ?? '').toLowerCase();
    if (urg === 'urgent' || urg === 'urgjente' || urg === 'critical' || urg === 'high' || urg === 'kritike' || urg === 'e lartë' || urg === 'e larte') urgent += 1;

    const locObj = data.location && typeof data.location === 'object' ? (data.location as Record<string, unknown>) : null;
    const muni = String(locObj?.municipality ?? data.municipality ?? 'Kosovë').trim();
    if (muni) muniCounts.set(muni, (muniCounts.get(muni) || 0) + 1);
  }

  const topMunicipalities = Array.from(muniCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({ name, count }));

  const staffMap = new Map<string, { actor: string; actions: number; lastAction: string }>();
  for (const d of auditSnap.docs) {
    const data = d.data() as Record<string, unknown>;
    const actor = String(data.userName || data.actorName || data.userEmail || '').trim();
    if (!actor || actor === 'Sistemi') continue;
    const prev = staffMap.get(actor) ?? { actor, actions: 0, lastAction: String(data.action ?? '') };
    prev.actions += 1;
    if (data.action) prev.lastAction = String(data.action);
    staffMap.set(actor, prev);
  }

  const approvedBudgetEur = debatiCampsSnap.docs
    .map((d) => d.data() as Record<string, unknown>)
    .filter((c) => c.status === 'active' || c.status === 'completed')
    .reduce((sum, c) => sum + (Number(c.budgetEur) || 0), 0);

  return {
    capturedAt: new Date().toISOString(),
    source: 'firestore_live',
    reports: { total: totalReports, pending, inProgress, resolved, urgent, topMunicipalities },
    health: {
      total: totalHealth,
      pending: healthSnap.docs.filter((d) => String((d.data() as Record<string, unknown>).status ?? '') === 'pending').length,
    },
    donations: {
      total: totalDonations,
      pending: donationsSnap.docs.filter((d) => String((d.data() as Record<string, unknown>).status ?? '') === 'pending').length,
    },
    ads: {
      activeSiteAds: adsSnap.docs.filter((d) => String((d.data() as Record<string, unknown>).status ?? '') === 'active').length,
      pendingAdRequests: adReqSnap.docs.filter((d) => String((d.data() as Record<string, unknown>).status ?? 'pending') === 'pending').length,
      debatiCampaigns: debatiCampsSnap.docs.length,
      approvedBudgetEur,
    },
    debati: {
      posts: totalPosts,
      groups: totalGroups,
      debates: totalDebates,
      openReports: forumReportsSnap.docs.filter((d) => String((d.data() as Record<string, unknown>).status ?? '') !== 'resolved').length,
      pendingAppeals: appealsSnap.docs.filter((d) => String((d.data() as Record<string, unknown>).status ?? '') === 'pending').length,
    },
    newsAndPolls: { newsArticles: totalNews, polls: totalPolls },
    staffActivity: Array.from(staffMap.values())
      .sort((a, b) => b.actions - a.actions)
      .slice(0, 12),
  };
}

export function buildDeterministicCeoBriefing(question: string, snap: CeoLiveSnapshot): string {
  const topMunis = snap.reports.topMunicipalities.length
    ? snap.reports.topMunicipalities.map((m) => `${m.name} (${m.count})`).join(', ')
    : 'ende pa shpërndarje të lartë';

  const topStaff = snap.staffActivity.length
    ? snap.staffActivity
        .slice(0, 5)
        .map((s) => `- **${s.actor}**: ${s.actions} veprime (i fundit: ${s.lastAction || 'përditësim'})`)
        .join('\n')
    : '- Ende nuk ka veprime të regjistruara nga stafi në dritaren aktuale.';

  return [
    `### Pasqyra Ekzekutive Live (${new Date(snap.capturedAt).toLocaleTimeString('sq-AL')})`,
    `Pyetja juaj: *"${question}"*`,
    '',
    '**1. Operacionet & 38 Komunat**',
    `- Raportime gjithsej: **${snap.reports.total}** (Në pritje: **${snap.reports.pending}**, Në trajtim: **${snap.reports.inProgress}**, Të zgjidhura: **${snap.reports.resolved}**, Urgjente: **${snap.reports.urgent}**)`,
    `- Komunat më aktive: ${topMunis}`,
    `- Shëndetësia: **${snap.health.total}** raste (${snap.health.pending} në pritje) · Donacionet: **${snap.donations.total}** (${snap.donations.pending} në pritje)`,
    '',
    '**2. Reklamat, Redaksia & Debati Qytetar**',
    `- Reklama aktive në portal: **${snap.ads.activeSiteAds}** · Kërkesa të reja: **${snap.ads.pendingAdRequests}** · Fushata Debati Ads: **${snap.ads.debatiCampaigns}** (buxhet i miratuar: **${snap.ads.approvedBudgetEur} €**)`,
    `- Debati Qytetar: **${snap.debati.posts}** postime, **${snap.debati.groups}** grupe, **${snap.debati.debates}** debate, **${snap.debati.openReports}** raportime moderimi, **${snap.debati.pendingAppeals}** ankesa në pritje`,
    `- Lajme: **${snap.newsAndPolls.newsArticles}** · Sondazhe: **${snap.newsAndPolls.polls}**`,
    '',
    '**3. Aktiviteti i Stafit**',
    topStaff,
    '',
    '> *Shënim: Për bisedë të plotë strategjike me arsyetim të lirë, sigurohuni që `GEMINI_API_KEY` është aktiv në mjedisin e serverit.*',
  ].join('\n');
}

export function registerCeoIntelligenceRoutes(app: Express, deps: CeoIntelligenceDeps): void {
  app.post('/api/v1/admin/ceo-intelligence', deps.requireAuth, async (req: Request, res: Response) => {
    if (!isCeoCaller(req)) {
      return res.status(403).json({
        error: 'Qasja e mohuar: CEO Executive Intelligence është rreptësisht vetëm për Owner / CEO.',
      });
    }

    const body = (req.body ?? {}) as {
      message?: unknown;
      history?: Array<{ role?: string; text?: string }>;
      clientSnapshot?: CeoLiveSnapshot;
    };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
    if (message.length < 2) {
      return res.status(400).json({ error: 'Shkruani një pyetje ose udhëzim për këshilltarin ekzekutiv.' });
    }

    deps.audit?.('ceo_intelligence_query', req, { length: message.length });

    let snapshot: CeoLiveSnapshot;
    if (deps.hasAdminCredentials) {
      snapshot = await buildCeoLiveSnapshot(deps.db());
    } else if (body.clientSnapshot && typeof body.clientSnapshot === 'object') {
      snapshot = { ...body.clientSnapshot, source: 'client_live', capturedAt: new Date().toISOString() };
    } else {
      snapshot = await buildCeoLiveSnapshot(deps.db());
    }

    const apiKey = deps.resolveGeminiApiKey();
    if (!apiKey) {
      return res.json({
        ok: true,
        mode: 'live_telemetry_only',
        reply: buildDeterministicCeoBriefing(message, snapshot),
        snapshot,
      });
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const historyLines = Array.isArray(body.history)
        ? body.history
            .slice(-10)
            .map((h) => `${h.role === 'assistant' ? 'Këshilltari' : 'CEO'}: ${String(h.text ?? '').slice(0, 1200)}`)
            .join('\n')
        : '';

      const systemPrompt = [
        'Ti je Këshilltari Strategjik Ekzekutiv i CEO-së për ekosistemin kombëtar Zëri i Qytetarëve & Debati Qytetar (38 komunat e Kosovës).',
        'Rregullat kryesore:',
        '1. Je mendje e lirë, kreative, analitike dhe e sinqertë: mund të diskutosh lirisht për çdo temë që ngre CEO (strategji rritjeje, monetizim, menaxhim stafi, PR, politika komunale, ide produkti, hartim komunikatash zyrtare, zgjidhje problemesh).',
        '2. Kur përmend shifra të platformës, përdor VETËM të dhënat reale live nga telemetria e bashkëngjitur më poshtë — mos shpik kurrë statistika të rreme.',
        '3. Përgjigju në Shqip të pastër, të drejtpërdrejtë dhe ekzekutive, me strukturë të qartë (pika, prioritete dhe hapa konkretë).',
        '4. Kjo bisedë është plotësisht private me CEO-në (vetëm tekst).',
        '',
        'TELEMETRIA LIVE E PLATFORMËS NË KËTË SEKONDË (JSON):',
        JSON.stringify(snapshot),
      ].join('\n');

      const fullPrompt = historyLines
        ? `${systemPrompt}\n\nHISTORIA E BISEDËS:\n${historyLines}\n\nCEO: ${message}\nKëshilltari:`
        : `${systemPrompt}\n\nCEO: ${message}\nKëshilltari:`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: fullPrompt,
      });

      const reply = (response.text || '').trim() || buildDeterministicCeoBriefing(message, snapshot);
      return res.json({ ok: true, mode: 'gemini_live', reply, snapshot });
    } catch (err) {
      console.error('[CEO_INTELLIGENCE] Gemini failed, serving live briefing:', (err as Error)?.message);
      return res.json({
        ok: true,
        mode: 'live_telemetry_fallback',
        reply: buildDeterministicCeoBriefing(message, snapshot),
        snapshot,
      });
    }
  });
}
