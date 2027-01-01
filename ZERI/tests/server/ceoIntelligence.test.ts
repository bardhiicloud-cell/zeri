import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { registerCeoIntelligenceRoutes } from '../../server/ceoIntelligence';

function makeMockFirestore(): Firestore {
  const cols: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {
    reports: [
      { id: 'r1', data: { status: 'pending', urgency: 'urgent', municipality: 'Pejë' } },
      { id: 'r2', data: { status: 'resolved', urgency: 'normal', location: { municipality: 'Prishtinë' } } },
      { id: 'r3', data: { status: 'in_progress', priority: 'Kritike', location: { municipality: 'Pejë' } } },
    ],
    healthCases: [{ id: 'h1', data: { status: 'pending' } }],
    donationCauses: [{ id: 'd1', data: { status: 'pending' } }],
    ads: [{ id: 'ad1', data: { status: 'active' } }],
    adRequests: [{ id: 'ar1', data: { status: 'pending' } }],
    debati_campaigns: [
      { id: 'dc1', data: { status: 'active', budgetEur: 150 } },
      { id: 'dc2', data: { status: 'pending_approval', budgetEur: 90 } },
    ],
    forumReports: [{ id: 'fr1', data: { status: 'open' } }],
    debati_appeals: [{ id: 'ap1', data: { status: 'pending' } }],
    auditLogs: [
      { id: 'a0', data: { userName: 'Sistemi', action: 'Auto' } },
      { id: 'a1', data: { userName: 'Agjent Arta', action: 'Miratoi raportin #r2' } },
      { id: 'a2', data: { actorName: 'Agjent Arta', action: 'Përcill te Komuna' } },
    ],
  };

  return {
    collection: (name: string) => ({
      count: () => ({
        get: async () => ({ data: () => ({ count: (cols[name] ?? []).length }) }),
      }),
      limit: () => ({
        get: async () => ({
          docs: (cols[name] ?? []).map((row) => ({ id: row.id, data: () => row.data })),
          size: (cols[name] ?? []).length,
        }),
      }),
    }),
  } as unknown as Firestore;
}

describe('CEO Executive Intelligence RBAC & Live Telemetry', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const fs = makeMockFirestore();

    registerCeoIntelligenceRoutes(app, {
      db: () => fs,
      hasAdminCredentials: true,
      resolveGeminiApiKey: () => '', // deterministic live telemetry path in tests
      requireAuth: (req: Request, res: Response, next) => {
        const role = String(req.headers['x-test-role'] ?? '');
        if (!role) return res.status(401).json({ error: 'Unauthorized' });
        req.user = { uid: `u_${role}`, role, claims: role === 'superadmin' ? { superadmin: true } : {} };
        return next();
      },
    });

    await new Promise<void>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        closeServer = () => new Promise((r) => server.close(() => r()));
        resolve();
      });
    });
  });

  afterAll(async () => {
    await closeServer?.();
  });

  it('rejects regular workers, municipalities, and citizens with HTTP 403', async () => {
    for (const role of ['citizen', 'agent', 'municipality', 'adsadmin', 'newsadmin', 'debatwp']) {
      const res = await fetch(`${baseUrl}/api/v1/admin/ceo-intelligence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-test-role': role },
        body: JSON.stringify({ message: 'Më jep gjendjen e platformës' }),
      });
      expect(res.status).toBe(403);
    }
  });

  it('allows superadmin CEO and returns live real-time telemetry briefing', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/ceo-intelligence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-role': 'superadmin' },
      body: JSON.stringify({
        message: 'Cila është gjendja e raporteve dhe stafit sot?',
        history: [{ role: 'user', text: 'Përshëndetje' }],
      }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.snapshot.reports.total).toBe(3);
    expect(json.snapshot.reports.inProgress).toBe(1);
    expect(json.snapshot.reports.urgent).toBe(2);
    expect(json.snapshot.ads.approvedBudgetEur).toBe(150);
    expect(json.snapshot.staffActivity[0].actor).toBe('Agjent Arta');
    expect(json.reply).toContain('Pejë');
  });

  it('validates empty prompts, owner email checks, and clientSnapshot fallback mode', async () => {
    const emptyRes = await fetch(`${baseUrl}/api/v1/admin/ceo-intelligence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-role': 'superadmin' },
      body: JSON.stringify({ message: ' ' }),
    });
    expect(emptyRes.status).toBe(400);

    // Local/no-credentials mode with clientSnapshot
    const app2 = express();
    app2.use(express.json());
    registerCeoIntelligenceRoutes(app2, {
      db: () => makeMockFirestore(),
      hasAdminCredentials: false,
      resolveGeminiApiKey: () => '',
      requireAuth: (req: Request, _res: Response, next) => {
        const email = String(req.headers['x-email'] ?? '');
        req.user = { uid: 'u_ceo', email, role: 'superadmin', claims: { superadmin: true } };
        next();
      },
    });
    let srv2!: ReturnType<typeof app2.listen>;
    await new Promise<void>((resolve) => {
      srv2 = app2.listen(0, '127.0.0.1', () => resolve());
    });
    const port2 = (srv2.address() as AddressInfo).port;
    try {
      const wrongOwner = await fetch(`http://127.0.0.1:${port2}/api/v1/admin/ceo-intelligence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-email': 'stranger@example.com' },
        body: JSON.stringify({ message: 'Test' }),
      });
      expect(wrongOwner.status).toBe(403);

      const clientSnapRes = await fetch(`http://127.0.0.1:${port2}/api/v1/admin/ceo-intelligence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-email': 'bardhiicloud@gmail.com' },
        body: JSON.stringify({
          message: 'Si jemi?',
          clientSnapshot: {
            capturedAt: new Date().toISOString(),
            source: 'client_live',
            reports: { total: 0, pending: 0, inProgress: 0, resolved: 0, urgent: 0, topMunicipalities: [] },
            health: { total: 0, pending: 0 },
            donations: { total: 0, pending: 0 },
            ads: { activeSiteAds: 0, pendingAdRequests: 0, debatiCampaigns: 0, approvedBudgetEur: 0 },
            debati: { posts: 0, groups: 0, debates: 0, openReports: 0, pendingAppeals: 0 },
            newsAndPolls: { newsArticles: 0, polls: 0 },
            staffActivity: [],
          },
        }),
      });
      expect(clientSnapRes.status).toBe(200);
      const j2 = await clientSnapRes.json();
      expect(j2.snapshot.source).toBe('client_live');
      expect(j2.reply).toContain('ende pa shpërndarje');
    } finally {
      await new Promise<void>((r) => srv2.close(() => r()));
    }
  });
});
