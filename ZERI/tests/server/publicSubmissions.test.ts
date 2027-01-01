import http from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerPublicSubmissionRoutes, validateAdInquiry, validateDonationApplication, validateFeedback, validateIdea, validatePollProposal } from '../../server/publicSubmissions';

describe('ideas and feedback', () => {
  const rows: Record<string, any[]> = { platformIdeas: [], platformFeedback: [], donationCauses: [], donationPrivate: [], pollProposals: [], adRequests: [] };
  let server: http.Server;
  let base = '';
  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    registerPublicSubmissionRoutes(app, {
      db: (() => ({ collection: (c: string) => ({ doc: () => ({ id: 'zz11yy22xx', set: async (d: any) => { rows[c].push(d); }, create: async () => {} }) }) })) as any,
      limiter: (_q, _s, n) => n(),
      optionalUid: async req => (req.headers.authorization === 'Bearer good' ? 'uid-1' : null),
    });
    server = http.createServer(app);
    await new Promise<void>(r => server.listen(0, r));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterAll(() => server.close());
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const idea = { title: 'Autobus i natës', category: 'Tjetër', problem: 'Nuk ka transport pas orës 22:00.', solution: 'Një linjë nate çdo orë.', impact: '', audience: 'Të gjithë', scope: 'Prishtinë' };

  it('validates ideas and feedback', () => {
    expect(validateIdea({}).ok).toBe(false);
    expect(validateFeedback({ rating: 9, feedback: 'mjaft gjatë tekst' }).ok).toBe(false);
    expect(validateFeedback({ rating: 4, feedback: 'mjaft gjatë tekst' }).ok).toBe(true);
  });
  it('stores an idea and takes the author from the verified token only', async () => {
    const res = await post('/api/v1/public/ideas', { ...idea, authorId: 'spoofed' }, { authorization: 'Bearer good' });
    expect(res.status).toBe(201);
    expect((await res.json()).reference).toMatch(/^ID-[A-Z0-9]{8}$/);
    expect(rows.platformIdeas[0].authorId).toBe('uid-1');
    const anon = await post('/api/v1/public/ideas', idea);
    expect(anon.status).toBe(201);
    expect(rows.platformIdeas[1].authorId).toBeNull();
  });
  it('stores feedback and rejects invalid input', async () => {
    expect((await post('/api/v1/public/feedback', { rating: 5, feedback: 'Shumë e dobishme faqja.', source: 'SherbimetPage' })).status).toBe(201);
    expect(rows.platformFeedback.length).toBe(1);
    expect((await post('/api/v1/public/feedback', { rating: 0, feedback: 'x' })).status).toBe(400);
    expect(rows.platformFeedback.length).toBe(1);
  });

  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const app = { title: 'Ndihmë për familjen', description: 'Familja ka nevojë për ngrohje këtë dimër.', category: 'shtepi', mediaUrl: png, donationUrl: 'https://gofund.me/abc' };

  it('validates donation applications', () => {
    expect(validateDonationApplication(app).ok).toBe(true);
    const bad = validateDonationApplication({ ...app, category: 'x', donationUrl: 'javascript:alert(1)', mediaUrl: 'http://evil/x.png' });
    expect(bad.ok).toBe(false);
    if (bad.ok === false) expect(Object.keys(bad.errors).sort()).toEqual(['category', 'donationUrl', 'mediaUrl']);
  });
  it('stores a donation application as pending, never approved, whatever the body says', async () => {
    const res = await post('/api/v1/public/donation-applications', { ...app, status: 'approved' });
    expect(res.status).toBe(201);
    expect(rows.donationCauses[0].status).toBe('pending');
    expect(rows.donationCauses[0].mediaType).toBe('image');
    expect((await post('/api/v1/public/donation-applications', { ...app, title: 'x' })).status).toBe(400);
    expect(rows.donationCauses.length).toBe(1);

    // Applicant PII split into donationPrivate
    const withPii = await post('/api/v1/public/donation-applications', {
      ...app,
      applicantName: 'Filan Fisteku',
      applicantPhone: '+38344123456',
      applicantEmail: 'filan@example.com',
    });
    expect(withPii.status).toBe(201);
    expect(rows.donationPrivate.length).toBe(1);
    expect(rows.donationCauses[1].applicantPhone).toBeUndefined();
  });

  it('handles poll proposals, ad inquiries, honeypots and bot-speed guards', async () => {
    // Honeypot & too-fast guards across endpoints
    expect((await post('/api/v1/public/ideas', { ...idea, website: 'http://bot.test' })).status).toBe(202);
    expect((await post('/api/v1/public/ideas', { ...idea, formLoadedAt: Date.now() })).status).toBe(400);
    expect((await post('/api/v1/public/feedback', { rating: 5, feedback: 'Shumë mirë!', website: 'bot' })).status).toBe(202);
    expect((await post('/api/v1/public/donation-applications', { ...app, website: 'bot' })).status).toBe(202);
    expect((await post('/api/v1/public/poll-proposals', { website: 'bot' })).status).toBe(202);
    expect((await post('/api/v1/public/ad-inquiries', { website: 'bot' })).status).toBe(202);

    // Poll proposal validation & creation
    expect((await post('/api/v1/public/poll-proposals', { question: 'Jo' })).status).toBe(400);
    const pollOk = await post('/api/v1/public/poll-proposals', {
      question: 'Cili investim komunal duhet të ketë përparësi këtë vit?',
      description: 'Votim publik për buxhetin participativ të komunës.',
      category: 'Infrastrukturë',
      municipality: 'Prishtinë',
      options: ['Transporti publik', 'Ndriçimi rrugor', 'Parqet urbane'],
    });
    expect(pollOk.status).toBe(201);
    expect(rows.pollProposals.length).toBe(1);

    // Ad inquiry validation & creation
    expect(validateAdInquiry({ name: '', phone: '12', email: 'bad', destinationUrl: 'javascript:1' }).ok).toBe(false);
    expect((await post('/api/v1/public/ad-inquiries', { name: 'A', phone: '1' })).status).toBe(400);
    const adOk = await post('/api/v1/public/ad-inquiries', {
      businessName: 'Kafeteri Dardania',
      phone: '+38349111222',
      email: 'info@dardania.ks',
      targetMunicipality: 'Prishtinë',
      packageId: '2_weeks',
      packageName: '2 Javë',
      packagePrice: '90 €',
      destinationUrl: 'https://dardania.ks',
      position: 'Krye Faqes',
      notes: 'Fushata verore.',
    }, { authorization: 'Bearer good' });
    expect(adOk.status).toBe(201);
    expect(rows.adRequests.length).toBe(1);
    expect(rows.adRequests[0].userId).toBe('uid-1');

    // Extra validation & too-fast branches
    expect(validateIdea(null).ok).toBe(false);
    expect(validateFeedback(null).ok).toBe(false);
    expect(validateFeedback({ rating: 6, feedback: 'short' }).ok).toBe(false);
    expect(validateFeedback({ rating: 5, feedback: 'Shumë mirë, faleminderit për shërbimin!' }).ok).toBe(true);
    expect((await post('/api/v1/public/feedback', { rating: 5, feedback: 'Shumë mirë, faleminderit!', formLoadedAt: Date.now() })).status).toBe(400);
    expect((await post('/api/v1/public/donation-applications', { ...app, formLoadedAt: Date.now() })).status).toBe(400);
    expect((await post('/api/v1/public/poll-proposals', { question: 'Pyetje e vlefshme për sondazh?', options: ['Po', 'Jo'], formLoadedAt: Date.now() })).status).toBe(400);
    expect((await post('/api/v1/public/ad-inquiries', { businessName: 'Test', phone: '+38344111222', email: 'a@b.co', formLoadedAt: Date.now() })).status).toBe(400);
    expect(validateDonationApplication(null).ok).toBe(false);
    expect(validateDonationApplication({ ...app, description: 'short', mediaUrl: '' }).ok).toBe(false);
    expect(validateDonationApplication({ ...app, urgency: 'bad_urg' }).ok).toBe(false);
    expect(validatePollProposal(null).ok).toBe(false);
    expect(validatePollProposal({ question: 'Shkurt?', options: ['A'] }).ok).toBe(false);
    expect(validatePollProposal({ question: 'Pyetje e vlefshme për votim publik?', options: ['Një', 'Dy', 'Tre'] }).ok).toBe(true);
    expect(validatePollProposal({ question: 'Pyetje e vlefshme për votim publik?', options: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }).ok).toBe(false);
  });
});
