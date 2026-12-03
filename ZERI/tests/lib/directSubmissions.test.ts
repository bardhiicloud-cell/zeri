import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setDocMock = vi.fn();
const getDocFromServerMock = vi.fn();
const getDocsFromServerMock = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ name }),
  doc: (col: { name: string }) => ({ id: `${col.name}-1`, col: col.name }),
  setDoc: (...args: unknown[]) => setDocMock(...args),
  getDocFromServer: (...args: unknown[]) => getDocFromServerMock(...args),
  getDocsFromServer: (...args: unknown[]) => getDocsFromServerMock(...args),
  limit: () => ({}),
  query: (...args: unknown[]) => args,
  serverTimestamp: () => 'TS',
  where: (...args: unknown[]) => args,
}));

vi.mock('../../src/lib/firebase', () => ({
  auth: { currentUser: { uid: 'u-1', isAnonymous: false, getIdToken: async () => 'tok-123' } },
  db: {},
}));

vi.mock('../../src/lib/apiAvailability', () => ({
  apiReady: vi.fn(async () => true),
  markApiUnavailable: vi.fn(),
}));

vi.mock('../../src/lib/reportSession', () => ({
  ensureReportSession: vi.fn(async () => undefined),
}));

import {
  lookupDonationDirect,
  mintReference,
  submitDonationApplication,
  submitHealthCaseViaApi,
  submitMedicineShortageViaApi,
  submitNewsTip,
  submitPollProposal,
} from '../../src/lib/directSubmissions';
import { apiReady } from '../../src/lib/apiAvailability';

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

describe('src/lib/directSubmissions', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    setDocMock.mockReset();
    getDocFromServerMock.mockReset();
    getDocsFromServerMock.mockReset();
    vi.mocked(apiReady).mockResolvedValue(true);
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('mints valid LJ- and DN- references', () => {
    expect(mintReference('LJ')).toMatch(/^LJ-[A-Z2-9]{8}$/);
    expect(mintReference('DN')).toMatch(/^DN-[A-Z2-9]{8}$/);
  });

  it('submits donation, poll proposal, health case, medicine shortage, and news tip via server', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: true, id: 'd1', reference: 'DN-12345678', trackingId: 'DN-12345678' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const don = await submitDonationApplication({
      title: 'Ndihmë për familjen në Prishtinë',
      description: 'Përshkrim i mjaftueshëm dhe i qartë për nevojën humanitare të familjes.',
      category: 'shtepi',
      mediaUrl: IMG,
      municipality: 'Prishtinë',
      urgency: 'urgjente',
      applicantName: 'Arben',
    });
    expect(don.ok).toBe(true);
    expect(don.reference).toBe('DN-12345678');

    const poll = await submitPollProposal({
      question: 'A duhet të ndërtohet park i ri në lagje?',
      description: 'Hapësirë e gjelbër për fëmijë dhe qytetarë.',
      municipality: 'Prishtinë',
      category: 'Mjedisi',
      options: ['Po', 'Jo'],
    });
    expect(poll.ok).toBe(true);

    const hc = await submitHealthCaseViaApi({
      category: 'Kardiologji',
      diagnosis: 'Hipertension kronik',
      municipality: 'Pejë',
      description: 'Kërkohet kontroll specialistik dhe terapi mujore.',
      isAnonymous: true,
      consentToProcessing: true,
    });
    expect(hc.ok).toBe(true);

    const sh = await submitMedicineShortageViaApi({
      medicineName: 'Insulina',
      municipality: 'Prishtinë',
      institution: 'QKUK',
      quantityStatus: 'Ka mungesë totale',
    });
    expect(sh.ok).toBe(true);

    const tip = await submitNewsTip({
      title: 'Tender i dyshimtë në komunë',
      body: 'Dokumentet tregojnë parregullsi në kontratën e ndriçimit publik në qendër.',
      category: 'korrupsion',
      anonymous: true,
    });
    expect(tip.ok).toBe(true);
  });

  it('surfaces validation errors and 400 server refusals without fallback', async () => {
    expect((await submitDonationApplication({ title: 'a' })).ok).toBe(false);
    expect((await submitPollProposal({ question: 'shkurt' })).ok).toBe(false);
    expect((await submitHealthCaseViaApi({ diagnosis: '' })).ok).toBe(false);
    expect((await submitMedicineShortageViaApi({ medicineName: '' })).ok).toBe(false);
    expect((await submitNewsTip({ title: 'a' })).ok).toBe(false);

    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: 'Refuzuar si spam', fields: { title: 'Spam' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const refused = await submitPollProposal({
      question: 'A duhet të ndërtohet park i ri në lagje?',
      options: ['Po', 'Jo'],
    });
    expect(refused.ok).toBe(false);
    expect(refused.error).toBe('Refuzuar si spam');
  });

  it('falls back to Firestore cleanly on donation/tip when API is unavailable and strips private PII', async () => {
    vi.mocked(apiReady).mockResolvedValue(false);
    setDocMock.mockResolvedValueOnce(undefined);

    const don = await submitDonationApplication({
      title: 'Ndihmë urgjente për familjen',
      description: 'Familja ka nevojë urgjente për mbështetje bazike dhe strehim.',
      category: 'shtepi',
      mediaUrl: IMG,
      applicantName: 'Emër Privat',
      applicantPhone: '+38344111222',
      applicantEmail: 'privat@kosova.net',
    });
    expect(don.ok).toBe(true);
    const written = setDocMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(written.applicantName).toBeUndefined();
    expect(written.applicantPhone).toBeUndefined();
    expect(written.applicantEmail).toBeUndefined();

    expect((await submitPollProposal({ question: 'A duhet të shtohet ndriçimi publik?', options: ['Po', 'Jo'] })).serverUnavailable).toBe(true);
    expect((await submitHealthCaseViaApi({ category: 'Kardiologji', diagnosis: 'Aritmi', municipality: 'Pejë', description: 'Nevojë për terapi mujore.', isAnonymous: true, consentToProcessing: true })).serverUnavailable).toBe(true);
    expect((await submitMedicineShortageViaApi({ medicineName: 'Insulina', municipality: 'Pejë', institution: 'QKMF' })).serverUnavailable).toBe(true);
  });

  it('looks up donation status directly from Firestore', async () => {
    getDocsFromServerMock.mockResolvedValueOnce({ empty: true, docs: [] });
    expect(await lookupDonationDirect('DN-NOTFOUND')).toBeNull();

    getDocsFromServerMock.mockResolvedValueOnce({
      empty: false,
      docs: [{ data: () => ({ status: 'approved', createdAt: '2026-12-01T10:00:00Z' }) }],
    });
    const found = await lookupDonationDirect('DN-12345678');
    expect(found).toMatchObject({ kind: 'donation', stage: 'U aprovua', rejected: false });
  });
});
