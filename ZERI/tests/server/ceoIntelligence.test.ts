import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { registerCeoIntelligenceRoutes } from '../../server/ceoIntelligence';

function makeMockFirestore(): Firestore {
  const cols: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {
    reports: [
      { id: 'r1', data: { status: 'pending', urgency: 'urgent', municipality: 'Pejë' } },
      { id: 'r2', data: { status: 'resolved', urgency: 'normal', municipality: 'Prishtinë' } },
    ],
    auditLogs: [
      { id: 'a1', data: { userName: 'Agjent Arta', action: 'Miratoi raportin #r2' } },
    ],
  };

  return {
    collection: (name: string) => ({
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
    expect(json.snapshot.reports.total).toBe(2);
    expect(json.snapshot.reports.urgent).toBe(1);
    expect(json.snapshot.staffActivity[0].actor).toBe('Agjent Arta');
    expect(json.reply).toContain('Pejë');
  });
});
