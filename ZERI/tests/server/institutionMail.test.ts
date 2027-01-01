import express from 'express';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createMailerFromEnv, isEmailAddress, parseSender, type Mailer } from '../../server/mailer';
import { buildInstitutionEmail, decideInstitutionEmail, registerInstitutionMailRoutes, type SendInput } from '../../server/institutionMail';
import { completenessChecks as serverCompletenessChecks, pipelineRoleOf, stageOf } from '../../server/approvalPipeline';

const NOW = Date.parse('2026-10-12T12:00:00.000Z');
const report = {
  title: 'Gropë në rrugë', description: 'Gropë e thellë.', category: 'Rrugë', urgency: 'E lartë', status: 'Approved', trackingId: 'ZQ-1001',
  location: { municipality: 'Pejë', address: 'Rr. Bajram Curri' },
  media: [{ type: 'image', url: 'https://cdn.example/a.jpg' }, { type: 'image', url: 'javascript:alert(1)' }],
  // These must never appear in the email:
  authorName: 'Emri Sekret', authorEmail: 'sekret@x.test', authorId: 'u-secret',
};
const contact = { municipality: 'Pejë', institution: 'Drejtoria e Infrastrukturës', name: 'Z. Hoxha', email: 'hoxha@peja.test' };
const staff = { uid: 's', role: 'superadmin', municipality: '', permissions: [] as string[], plan: 'pro' };
const run = (patch: Partial<SendInput>) =>
  decideInstitutionEmail({ actor: staff, report, contact, note: '', recent: [], nowMs: NOW, ...patch });

describe('decideInstitutionEmail', () => {
  it('lets staff and agents send an approved report to a verified contact', () => {
    expect(run({})).toMatchObject({ outcome: 'allow', to: 'hoxha@peja.test', institution: 'Drejtoria e Infrastrukturës' });
    expect(run({ actor: { ...staff, role: 'agent' } }).outcome).toBe('allow');
  });

  it('lets a municipality send only with the Pro plan and only its own reports', () => {
    const muni = { uid: 'k', role: 'municipality', municipality: 'Pejë', permissions: [] as string[] };
    expect(run({ actor: { ...muni, plan: 'standard' } })).toMatchObject({ outcome: 'deny', status: 403, code: 'PLAN_REQUIRED' });
    expect(run({ actor: { ...muni, plan: 'pro' } }).outcome).toBe('allow');
    expect(run({ actor: { ...muni, municipality: 'Gjilan', plan: 'pro' } })).toMatchObject({ outcome: 'deny', status: 404 });
  });

  it('refuses monitors, citizens and anonymous roles', () => {
    for (const role of ['monitor', 'citizen', '']) {
      expect(run({ actor: { ...staff, role } }), role).toMatchObject({ outcome: 'deny', status: 403 });
    }
  });

  it('sends only what is already public record', () => {
    for (const status of ['Pending Review', 'Rejected', 'Draft']) {
      expect(run({ report: { ...report, status } }), status).toMatchObject({ outcome: 'deny', status: 409 });
    }
    for (const status of ['Approved', 'In Progress', 'Resolved']) expect(run({ report: { ...report, status } }).outcome, status).toBe('allow');
  });

  it('sends only to a verified contact of the same area (or the whole country)', () => {
    expect(run({ contact: null })).toMatchObject({ outcome: 'deny', status: 404 });
    expect(run({ contact: { ...contact, email: 'not-an-email' } })).toMatchObject({ outcome: 'deny', status: 400 });
    expect(run({ contact: { ...contact, municipality: 'Gjilan' } })).toMatchObject({ outcome: 'deny', status: 400 });
    expect(run({ contact: { ...contact, municipality: 'Kosovë' } }).outcome).toBe('allow');
  });

  it('does not send the same report to the same address twice in 24 hours', () => {
    expect(run({ recent: [{ to: 'HOXHA@peja.test', atMs: NOW - 3_600_000 }] })).toMatchObject({ outcome: 'deny', status: 409, code: 'DUPLICATE' });
    expect(run({ recent: [{ to: 'hoxha@peja.test', atMs: NOW - 25 * 3_600_000 }] }).outcome).toBe('allow');
    expect(run({ recent: [{ to: 'other@peja.test', atMs: NOW - 60_000 }] }).outcome).toBe('allow');
  });

  it('limits the note', () => {
    expect(run({ note: 'x'.repeat(601) })).toMatchObject({ outcome: 'deny', status: 400 });
    expect(run({ note: 'Urgjente, ka ujë në rrugë.' })).toMatchObject({ outcome: 'allow', note: 'Urgjente, ka ujë në rrugë.' });
  });
});

describe('buildInstitutionEmail', () => {
  const mail = buildInstitutionEmail(report, contact, { reportId: 'r1', baseUrl: 'https://zeri.example/', note: 'Urgjente.' });

  it('carries the report: code, title, place, description, photos and the note', () => {
    expect(mail.subject).toBe('Raportim qytetar ZQ-1001: Gropë në rrugë');
    for (const part of ['ZQ-1001', 'Rr. Bajram Curri', 'Gropë e thellë.', 'https://cdn.example/a.jpg', 'Urgjente.', 'Z. Hoxha', 'https://zeri.example/detailed-registry?report=r1']) {
      expect(mail.text, part).toContain(part);
    }
  });

  it('never carries who reported it', () => {
    for (const secret of ['Emri Sekret', 'sekret@x.test', 'u-secret']) expect(mail.text).not.toContain(secret);
  });

  it('drops non-http media links', () => {
    expect(mail.text).not.toContain('javascript:');
  });
});

describe('mailer', () => {
  const ok = { ok: true, status: 202, text: async () => '', headers: { get: () => 'msg-1' } };
  const record = () => {
    const calls: Array<{ url: string; init: any }> = [];
    const fetchImpl = async (url: string, init: any) => { calls.push({ url, init }); return ok; };
    return { calls, fetchImpl };
  };
  const base = { MAIL_API_KEY: 'key-123', MAIL_FROM: 'Zëri <no-reply@zeri.test>' };

  it('is not configured without a provider, a key and a sender, and says so', async () => {
    for (const env of [{}, { MAIL_PROVIDER: 'sendgrid' }, { ...base }, { MAIL_PROVIDER: 'sendgrid', MAIL_API_KEY: 'k', MAIL_FROM: 'junk' }, { ...base, MAIL_PROVIDER: 'mailgun' }, { ...base, MAIL_PROVIDER: 'smtp' }]) {
      const mailer = createMailerFromEnv(env as never);
      expect(mailer.configured).toBe(false);
      expect(await mailer.send({ to: 'a@b.test', subject: 's', text: 't' })).toMatchObject({ ok: false, retryable: false });
    }
  });

  it('speaks to SendGrid, Resend and Mailgun in their own format', async () => {
    const message = { to: 'hoxha@peja.test', subject: 'Tema', text: 'Trupi' };

    const sg = record();
    const sendgrid = createMailerFromEnv({ ...base, MAIL_PROVIDER: 'sendgrid' } as never, sg.fetchImpl as never);
    expect(await sendgrid.send(message)).toMatchObject({ ok: true, provider: 'sendgrid', messageId: 'msg-1' });
    expect(sg.calls[0].url).toBe('https://api.sendgrid.com/v3/mail/send');
    expect(sg.calls[0].init.headers.Authorization).toBe('Bearer key-123');
    expect(JSON.parse(sg.calls[0].init.body)).toMatchObject({ personalizations: [{ to: [{ email: 'hoxha@peja.test' }] }], from: { email: 'no-reply@zeri.test', name: 'Zëri' }, subject: 'Tema' });

    const rs = record();
    await createMailerFromEnv({ ...base, MAIL_PROVIDER: 'resend' } as never, rs.fetchImpl as never).send(message);
    expect(rs.calls[0].url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(rs.calls[0].init.body)).toMatchObject({ from: 'Zëri <no-reply@zeri.test>', to: ['hoxha@peja.test'] });

    const mg = record();
    await createMailerFromEnv({ ...base, MAIL_PROVIDER: 'mailgun', MAILGUN_DOMAIN: 'mg.zeri.test', MAILGUN_REGION: 'eu' } as never, mg.fetchImpl as never).send(message);
    expect(mg.calls[0].url).toBe('https://api.eu.mailgun.net/v3/mg.zeri.test/messages');
    expect(mg.calls[0].init.headers.Authorization).toBe(`Basic ${Buffer.from('api:key-123').toString('base64')}`);
    expect(new URLSearchParams(mg.calls[0].init.body).get('to')).toBe('hoxha@peja.test');
  });

  it('keeps a newline out of the subject (header injection)', async () => {
    const { calls, fetchImpl } = record();
    await createMailerFromEnv({ ...base, MAIL_PROVIDER: 'resend' } as never, fetchImpl as never).send({ to: 'a@b.test', subject: 'Tema\r\nBcc: x@y.test', text: 't' });
    expect(JSON.parse(calls[0].init.body).subject).not.toMatch(/[\r\n]/);
  });

  it('refuses a bad recipient without calling the provider, and reports provider errors honestly', async () => {
    const { calls, fetchImpl } = record();
    const mailer = createMailerFromEnv({ ...base, MAIL_PROVIDER: 'resend' } as never, fetchImpl as never);
    expect(await mailer.send({ to: 'nope', subject: 's', text: 't' })).toMatchObject({ ok: false, retryable: false });
    expect(calls.length).toBe(0);

    const failing = (status: number) => createMailerFromEnv({ ...base, MAIL_PROVIDER: 'resend' } as never, (async () => ({ ok: false, status, text: async () => 'boom', headers: { get: () => null } })) as never);
    expect(await failing(401).send({ to: 'a@b.test', subject: 's', text: 't' })).toMatchObject({ ok: false, retryable: false });
    expect(await failing(503).send({ to: 'a@b.test', subject: 's', text: 't' })).toMatchObject({ ok: false, retryable: true });
    const down = createMailerFromEnv({ ...base, MAIL_PROVIDER: 'resend' } as never, (async () => { throw new Error('network'); }) as never);
    expect(await down.send({ to: 'a@b.test', subject: 's', text: 't' })).toMatchObject({ ok: false, retryable: true });
  });

  it('validates addresses and senders', () => {
    expect(isEmailAddress('a@b.co')).toBe(true);
    for (const bad of ['', 'a', 'a@b', 'a b@c.co', '<a@b.co>', 5]) expect(isEmailAddress(bad), String(bad)).toBe(false);
    expect(parseSender('Zëri <no-reply@zeri.test>')).toEqual({ name: 'Zëri', email: 'no-reply@zeri.test' });
    expect(parseSender('no-reply@zeri.test')).toEqual({ name: '', email: 'no-reply@zeri.test' });
    expect(parseSender('junk')).toBeNull();
  });
});

describe('registerInstitutionMailRoutes HTTP lifecycle', () => {
  it('handles /mail/status, queued/sent/failed/denied sends, and /reports/:id/emails RBAC', async () => {
    const store = new Map<string, Record<string, any>>();
    store.set('reports/r1', { ...report });
    store.set('reportRoutingContacts/c1', { ...contact });
    store.set('users/u_muni', { municipalityPlan: 'pro', name: 'Komuna Pejë' });
    let outboxSeq = 0;
    let currentMailer: Mailer = createMailerFromEnv({});

    const fakeDb: any = {
      collection: (col: string) => ({
        doc: (id?: string) => {
          const docId = id ?? `ob_${++outboxSeq}`;
          const key = `${col}/${docId}`;
          return {
            id: docId,
            get: async () => ({ id: docId, exists: store.has(key), data: () => store.get(key) }),
            set: async (data: Record<string, any>) => { store.set(key, { ...data }); },
            update: async (patch: Record<string, any>) => { store.set(key, { ...(store.get(key) ?? {}), ...patch }); },
          };
        },
        where: (_field: string, _op: string, val: string) => ({
          limit: () => ({
            get: async () => {
              const docs = [...store.entries()]
                .filter(([k, v]) => k.startsWith(`${col}/`) && v.reportId === val)
                .map(([k, v]) => ({ id: k.split('/')[1], data: () => v }));
              return { docs, size: docs.length };
            },
          }),
        }),
      }),
    };

    const app = express();
    app.use(express.json());
    registerInstitutionMailRoutes(app, {
      requireAuth: (_req, _res, next) => next(),
      db: () => fakeDb,
      mailer: () => currentMailer,
      actingUser: (req) => ({
        uid: String(req.headers['x-uid'] || 'u_staff'),
        email: 'staff@zeri.test',
        role: String(req.headers['x-role'] || 'superadmin'),
        municipality: String(req.headers['x-muni'] || 'Pejë'),
        permissions: [],
      }),
      audit: () => {},
      baseUrl: () => 'https://zeriqytetarve.com',
    });

    let srv!: ReturnType<typeof app.listen>;
    await new Promise<void>((r) => { srv = app.listen(0, '127.0.0.1', () => r()); });
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    try {
      const st = await fetch(`${base}/api/v1/mail/status`);
      expect((await st.json()).configured).toBe(false);

      // Missing contactId -> 400
      expect((await fetch(`${base}/api/v1/reports/r1/email-institution`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status).toBe(400);

      // Denied for citizen -> 403
      expect((await fetch(`${base}/api/v1/reports/r1/email-institution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'citizen' },
        body: JSON.stringify({ contactId: 'c1' }),
      })).status).toBe(403);

      // Unconfigured mailer -> 202 queued
      const qRes = await fetch(`${base}/api/v1/reports/r1/email-institution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-role': 'municipality', 'x-uid': 'u_muni', 'x-muni': 'Pejë' },
        body: JSON.stringify({ contactId: 'c1', note: 'Shënim zyrtar' }),
      });
      expect(qRes.status).toBe(202);

      // Configured mailer (success 201 on fresh report r2, failure 502 on r3)
      store.set('reports/r2', { ...report, images: ['https://cdn.example/b.jpg'], media: undefined });
      currentMailer = { configured: true, provider: 'resend', send: async () => ({ ok: true, provider: 'resend', messageId: 'm1' }) };
      const sentRes = await fetch(`${base}/api/v1/reports/r2/email-institution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: 'c1' }),
      });
      expect(sentRes.status).toBe(201);

      store.set('reports/r3', { ...report });
      currentMailer = { configured: true, provider: 'resend', send: async () => ({ ok: false, provider: 'resend', error: 'down', retryable: true }) };
      const failRes = await fetch(`${base}/api/v1/reports/r3/email-institution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: 'c1' }),
      });
      expect(failRes.status).toBe(502);

      // History endpoint RBAC & missing/foreign municipality & buildInstitutionEmail minimal fallback
      expect((await fetch(`${base}/api/v1/reports/r2/emails`, { headers: { 'x-role': 'citizen' } })).status).toBe(403);
      expect((await fetch(`${base}/api/v1/reports/no_such_r/emails`, { headers: { 'x-role': 'municipality', 'x-muni': 'Pejë' } })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/reports/r2/emails`, { headers: { 'x-role': 'municipality', 'x-muni': 'Prizren' } })).status).toBe(200);
      const hist = await fetch(`${base}/api/v1/reports/r2/emails`, { headers: { 'x-role': 'municipality', 'x-muni': 'Pejë' } });
      expect(hist.status).toBe(200);
      expect((await hist.json()).items).toHaveLength(1);

      const minimal = buildInstitutionEmail({}, {}, { reportId: 'r_min' });
      expect(minimal.subject).toContain('r_min');
      expect(minimal.text).toContain('Pa komunë');
      expect(minimal.text).toContain('Nuk ka përshkrim.');
      expect(decideInstitutionEmail({ actor: { uid: 'u1', role: 'superadmin', municipality: '', permissions: [], plan: 'pro' }, report: null, contact, recent: [], nowMs: NOW, note: '' }).outcome).toBe('deny');
      expect(decideInstitutionEmail({ actor: { uid: 'u1', role: 'superadmin', municipality: '', permissions: [], plan: 'pro' }, report: { status: 'Approved', location: { municipality: 'Pejë' } }, contact: { email: 'bad', municipality: 'Pejë' }, recent: [], nowMs: NOW, note: '' }).outcome).toBe('deny');

      expect(stageOf({ status: 'Draft' })).toBe('submitted');
      expect(stageOf({ status: 'Pending Review', assignedTo: 'a1' })).toBe('inspecting');
      expect(stageOf({ status: 'Approved' })).toBe('inspected');
      expect(stageOf({ status: 'In Progress', resolutionClaimed: true })).toBe('responded');
      expect(stageOf({ status: 'Overdue' })).toBe('responding');
      expect(stageOf({ status: 'Resolved' })).toBe('published');
      expect(stageOf({ status: 'Rejected' })).toBe('rejected');
      expect(stageOf({ status: 'Unknown' })).toBe('submitted');
      expect(pipelineRoleOf('municipality')).toBe('municipality');
      expect(pipelineRoleOf('admin')).toBe('staff');
      expect(pipelineRoleOf('dispatcher')).toBe('agent');
      expect(pipelineRoleOf('citizen', ['agents'])).toBe('agent');
      expect(pipelineRoleOf('citizen')).toBeNull();
      expect(serverCompletenessChecks({}).every(c => !c.ok)).toBe(true);
      expect(serverCompletenessChecks({ location: { municipality: 'Pejë', address: 'Rr. 1' }, description: 'Përshkrim i plotë dhe i verifikueshëm', media: ['x'], category: 'Rrugë' }).every(c => c.ok)).toBe(true);
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });
});
