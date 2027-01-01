import express, { type Request, type Response } from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import {
  AI_CONFIDENCE_THRESHOLD,
  classifyCivicSignal,
  computeTextEmbedding,
  cosineSimilarity,
  DEFAULT_VERIFIED_KNOWLEDGE_CHUNKS,
  generateAgentCopilotSuggestions,
  maskCivicPii,
  registerCivicAiRoutes,
  retrieveKnowledgeChunks,
} from '../../server/civicAiEcosystem';

function createMemFirestore(): Firestore {
  const store = new Map<string, Map<string, Record<string, unknown>>>();
  const col = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name)!;
  };
  let seq = 1;
  const makeDocRef = (colName: string, id: string) => ({
    id,
    async get() {
      const data = col(colName).get(id);
      return { id, exists: data !== undefined, data: () => (data ? { ...data } : undefined) };
    },
    async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
      const prev = opts?.merge ? (col(colName).get(id) ?? {}) : {};
      col(colName).set(id, { ...prev, ...data });
    },
    async update(patch: Record<string, unknown>) {
      const prev = col(colName).get(id);
      if (!prev) throw new Error('NOT_FOUND');
      col(colName).set(id, { ...prev, ...patch });
    },
  });

  const makeCollection = (colName: string) => ({
    doc: (id: string) => makeDocRef(colName, id),
    async add(data: Record<string, unknown>) {
      const id = `${colName}_${seq++}`;
      col(colName).set(id, { ...data });
      return { id };
    },
    limit: () => ({
      async get() {
        const docs = Array.from(col(colName).entries()).map(([id, data]) => ({
          id,
          exists: true,
          data: () => ({ ...data }),
        }));
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    }),
  });

  return { collection: (name: string) => makeCollection(name) } as unknown as Firestore;
}

describe('Section 30: Ekosistemi Civic-Tech AI (RAG Shqip, PII Masking, Anti-Hallucination & Live Agent Handoff)', () => {
  let server: ReturnType<express.Express['listen']>;
  let baseUrl = '';
  const audited: string[] = [];

  beforeAll(async () => {
    const db = createMemFirestore();
    const app = express();
    app.use(express.json());
    const requireAuth = (req: Request, res: Response, next: () => void) => {
      const uid = req.header('x-test-uid');
      if (!uid) return res.status(401).json({ error: 'Unauthorized' });
      (req as unknown as { user?: { uid: string } }).user = { uid };
      next();
    };
    const optionalUid = async (req: Request) => req.header('x-test-uid') ?? null;
    const isStaff = async (req: Request) => req.header('x-test-staff') === 'true';

    registerCivicAiRoutes(app, {
      db: () => db,
      requireAuth,
      optionalUid,
      isStaff,
      audit: (action) => audited.push(action),
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function api(path: string, opts: { method?: string; uid?: string; staff?: boolean; body?: unknown } = {}) {
    const headers: Record<string, string> = {};
    if (opts.uid) headers['x-test-uid'] = opts.uid;
    if (opts.staff) headers['x-test-staff'] = 'true';
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  }

  it('masks sensitive PII (email, Kosovo phone, 10-digit personal ID, bank card) accurately', () => {
    const sample = 'Emaili im arta@test.ks, tel +383 44 123 456, ID 1234567890, karta 4532-1111-2222-3333.';
    const res = maskCivicPii(sample);
    expect(res.piiMasked).toBe(true);
    expect(res.detections).toEqual(expect.arrayContaining(['email', 'phone', 'personal_id', 'card_number']));
    expect(res.maskedText).not.toContain('arta@test.ks');
    expect(res.maskedText).not.toContain('1234567890');
    expect(res.maskedText).not.toContain('4532-1111-2222-3333');

    const clean = maskCivicPii('Si funksionon Raporto në Prishtinë?');
    expect(clean.piiMasked).toBe(false);
    expect(clean.detections).toEqual([]);
  });

  it('classifies Albanian civic signals across P1-P4, municipalities, queues and explicit /agent requests', () => {
    expect(classifyCivicSignal('Ka rryme e keputur dhe zjarr te rruga në Prishtinë')).toMatchObject({
      urgency: 'P1',
      municipalityId: 'Prishtinë',
      queue: 'municipality_officer',
    });
    expect(classifyCivicSignal('Kemi gropë në rrugë dhe mungesë ndriçimi në Pejë')).toMatchObject({
      urgency: 'P2',
      municipalityId: 'Pejë',
      queue: 'municipality_officer',
    });
    expect(classifyCivicSignal('Dikush po bën spam dhe fyerje në grup')).toMatchObject({
      urgency: 'P3',
      queue: 'community_moderator',
    });
    expect(classifyCivicSignal('Nuk po më punon fjalekalimi dhe Track ID')).toMatchObject({
      urgency: 'P3',
      queue: 'technical_support',
    });
    expect(classifyCivicSignal('Dua të bisedoj me /agent')).toMatchObject({
      urgency: 'P4',
      explicitAgentRequest: true,
    });
  });

  it('computes vector embeddings, cosine similarity, RAG retrieval and Agent Copilot suggestions', () => {
    const v1 = computeTextEmbedding('Procedura e raportimit qytetar dhe Track ID');
    const v2 = computeTextEmbedding('Si të raportoj një problem dhe të marr Track ID');
    const empty = computeTextEmbedding('');
    expect(cosineSimilarity(v1, v2)).toBeGreaterThan(0.3);
    expect(cosineSimilarity([], v1)).toBe(0);
    expect(cosineSimilarity(empty, v1)).toBe(0);

    const rag = retrieveKnowledgeChunks('Procedura e Raportimit Qytetar Track ID Gjurmo', DEFAULT_VERIFIED_KNOWLEDGE_CHUNKS, null);
    expect(rag.confidence).toBeGreaterThanOrEqual(AI_CONFIDENCE_THRESHOLD);
    expect(rag.citations[0].id).toBe('kc_raporto_procedure');

    expect(generateAgentCopilotSuggestions('siguri_urgjente', 'Prishtinë', 'P1')).toHaveLength(3);
    expect(generateAgentCopilotSuggestions('suport_teknik', null, 'P3')).toHaveLength(3);
  });

  it('executes full HTTP lifecycle: RAG citation, <0.78 anti-hallucination, P1 emergency, Warm Handoff, KnowledgeChunk RBAC & LiveAgentSession SLA', async () => {
    // 1. Validation 400
    expect((await api('/api/v1/ai/civic/chat', { method: 'POST', body: { message: 'a' } })).status).toBe(400);

    // 2. High-confidence RAG response (>= 0.78) cites verified source without offering handoff
    const ragRes = await api('/api/v1/ai/civic/chat', {
      method: 'POST',
      uid: 'cit_arta',
      body: { message: 'Procedura e Raportimit Qytetar Track ID Gjurmo' },
    });
    expect(ragRes.status).toBe(200);
    expect(ragRes.json.confidence).toBeGreaterThanOrEqual(AI_CONFIDENCE_THRESHOLD);
    expect(ragRes.json.handoffRecommended).toBe(false);
    expect(ragRes.json.reply).toContain('[Burimi zyrtar:');
    const convId = ragRes.json.conversationId as string;

    // 3. Low-confidence (< 0.78) triggers Anti-Hallucination gate & offers Warm Handoff (continuing same conversation)
    const lowRes = await api('/api/v1/ai/civic/chat', {
      method: 'POST',
      uid: 'cit_arta',
      body: { conversationId: convId, message: 'Sa është tarifa e qirasë për anije kozmike në Mars?' },
    });
    expect(lowRes.status).toBe(200);
    expect(lowRes.json.confidence).toBeLessThan(AI_CONFIDENCE_THRESHOLD);
    expect(lowRes.json.handoffRecommended).toBe(true);
    expect(lowRes.json.reply).toContain('nuk hamendësoj');

    // 4. P1 Emergency + PII masking
    const p1Res = await api('/api/v1/ai/civic/chat', {
      method: 'POST',
      uid: 'cit_arta',
      body: { conversationId: convId, message: 'Urgjencë zjarr në Prishtinë, më thirrni në 044 555 666!' },
    });
    expect(p1Res.status).toBe(200);
    expect(p1Res.json.urgency).toBe('P1');
    expect(p1Res.json.piiMasked).toBe(true);
    expect(p1Res.json.handoffRecommended).toBe(true);

    // 5. Explicit /agent request
    const agRes = await api('/api/v1/ai/civic/chat', {
      method: 'POST',
      uid: 'cit_arta',
      body: { message: 'Dua /agent menjëherë' },
    });
    expect(agRes.status).toBe(200);
    expect(agRes.json.handoffRecommended).toBe(true);

    // 6. Warm Handoff to Live Human Agent + RBAC/validation checks
    expect((await api('/api/v1/ai/civic/handoff', { method: 'POST', body: { conversationId: convId } })).status).toBe(401);
    expect((await api('/api/v1/ai/civic/handoff', { method: 'POST', uid: 'cit_arta', body: { conversationId: '' } })).status).toBe(400);
    expect((await api('/api/v1/ai/civic/handoff', { method: 'POST', uid: 'cit_arta', body: { conversationId: 'missing_conv' } })).status).toBe(404);
    expect((await api('/api/v1/ai/civic/handoff', { method: 'POST', uid: 'other_user', body: { conversationId: convId } })).status).toBe(403);

    const handoff = await api('/api/v1/ai/civic/handoff', {
      method: 'POST',
      uid: 'cit_arta',
      body: { conversationId: convId },
    });
    expect(handoff.status).toBe(201);
    expect(handoff.json.session.queue).toBe('municipality_officer');
    expect(handoff.json.session.copilotSuggestions).toHaveLength(3);
    expect(handoff.json.session.summary).not.toContain('044 555 666');
    const sessionId = handoff.json.session.id as string;

    // 7. KnowledgeChunk RBAC (citizen 403, staff 400 invalid, staff 201 creates & lists)
    expect((await api('/api/v1/ai/knowledge', { method: 'POST', uid: 'cit_arta', body: { title: 'Test', content: 'Body content long enough 123456' } })).status).toBe(403);
    expect((await api('/api/v1/ai/knowledge', { method: 'POST', uid: 'admin_1', staff: true, body: { title: 'a', content: 'short' } })).status).toBe(400);
    const kcCreate = await api('/api/v1/ai/knowledge', {
      method: 'POST',
      uid: 'admin_1',
      staff: true,
      body: {
        municipalityId: 'Pejë',
        category: 'sherbime_komunale',
        title: 'Orari i Mbledhjes së Mbeturinave Pejë',
        content: 'Kompania regjionale grumbullon mbeturinat çdo të hënë dhe të enjte prej orës 07:00 në qendër të Pejës.',
      },
    });
    expect(kcCreate.status).toBe(201);
    const kcList = await api('/api/v1/ai/knowledge');
    expect(kcList.status).toBe(200);
    expect(kcList.json.chunks.some((c: { title: string }) => c.title.includes('Pejë'))).toBe(true);

    // 8. Live Agent Queue, SLA Accept & Close with CSAT
    expect((await api('/api/v1/ai/live-sessions', { uid: 'cit_arta' })).status).toBe(403);
    const queueRes = await api('/api/v1/ai/live-sessions', { uid: 'agent_1', staff: true });
    expect(queueRes.status).toBe(200);
    expect(queueRes.json.sessions.some((s: { id: string }) => s.id === sessionId)).toBe(true);

    expect((await api(`/api/v1/ai/live-sessions/${sessionId}/accept`, { method: 'POST', uid: 'cit_arta' })).status).toBe(403);
    expect((await api('/api/v1/ai/live-sessions/no_sess/accept', { method: 'POST', uid: 'agent_1', staff: true })).status).toBe(404);
    const acc = await api(`/api/v1/ai/live-sessions/${sessionId}/accept`, { method: 'POST', uid: 'agent_1', staff: true });
    expect(acc.status).toBe(200);
    expect(acc.json.status).toBe('active');
    expect(acc.json.slaAcceptedAt).toBeTruthy();

    expect((await api(`/api/v1/ai/live-sessions/${sessionId}/close`, { method: 'POST', uid: 'cit_arta' })).status).toBe(403);
    expect((await api('/api/v1/ai/live-sessions/no_sess/close', { method: 'POST', uid: 'agent_1', staff: true })).status).toBe(404);
    const cls = await api(`/api/v1/ai/live-sessions/${sessionId}/close`, {
      method: 'POST',
      uid: 'agent_1',
      staff: true,
      body: { csat: 5 },
    });
    expect(cls.status).toBe(200);
    expect(cls.json.status).toBe('closed');
    expect(cls.json.csat).toBe(5);
    expect(audited).toEqual(expect.arrayContaining(['LIVE_AGENT_HANDOFF', 'KNOWLEDGE_CHUNK_UPSERT', 'LIVE_AGENT_ACCEPTED', 'LIVE_AGENT_CLOSED']));
  });
});
