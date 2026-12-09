import { afterEach, describe, expect, it, vi } from 'vitest';

const setDocMock = vi.fn(async (..._args: unknown[]) => undefined);
const deleteDocMock = vi.fn(async (..._args: unknown[]) => undefined);
const updateDocMock = vi.fn(async (..._args: unknown[]) => undefined);

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (...args: unknown[]) => ({ args }),
    setDoc: (...args: unknown[]) => setDocMock(...args),
    deleteDoc: (...args: unknown[]) => deleteDocMock(...args),
    updateDoc: (...args: unknown[]) => updateDocMock(...args),
  };
});

vi.mock('../../src/lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
}));

import { useStore } from '../../src/lib/store';
import { hasValidMediaMagicBytes } from '../../server/aiMediaScanner';
import {
  validateDonationApplication,
  validateHealthCase,
  validateMedicineShortage,
  validatePollProposal,
} from '../../server/submissionValidation';
import { validateFeedback, validateIdea } from '../../server/publicSubmissions';

describe('src/lib/store launch-clean defaults & actions', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
    setDocMock.mockClear();
  });

  it('starts with empty production donationCauses, polls, and non-placeholder donationUrls', () => {
    const state = useStore.getState();
    expect(state.donationCauses).toEqual([]);
    expect(state.polls).toEqual([]);
    expect(state.donationUrls.charity).toBe('');
    expect(state.donationUrls.maintenance).toBe('');
  });

  it('persists donationUrls, fires ad telemetry via server API, and updates core slices cleanly', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const s = useStore.getState();
    s.setUserMunicipality('Prishtinë');
    s.setReports([]);
    s.setReportsStatus('ready');
    s.setPolls([]);
    s.setAds([]);
    s.setDonationCauses([]);
    s.setNotifications([]);
    s.setAuditLogs([]);
    s.setCurrentUser(null);
    s.setSystemSettings({ ...s.systemSettings });

    s.incrementAdView('ad-1');
    s.incrementAdClick('ad-1');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/ads/ad-1/view', expect.objectContaining({ method: 'POST' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/ads/ad-1/click', expect.objectContaining({ method: 'POST' }));

    await s.updateDonationUrls({ charity: 'https://gofundme.com/f/kosova', maintenance: 'https://opencollective.com/zeri' });
    expect(useStore.getState().donationUrls.charity).toBe('https://gofundme.com/f/kosova');
    expect(setDocMock).toHaveBeenCalled();
  });

  it('never leaks PII/roles/adSense to localStorage, clears sensitive slices on logout, and guards failed report mutations', async () => {
    const s = useStore.getState();
    s.setCurrentUser({ id: 'u1', name: 'Staff', email: 'staff@ks.gov', role: 'superadmin', points: 0, avatar: '' } as never);
    s.setAuditLogs([{ id: 'a1', action: 'Login', status: 'success', details: 'ok', createdAt: '2026-12-09', user: 'staff@ks.gov' } as never]);
    s.setSystemSettings({ ...s.systemSettings, adSenseClientId: 'ca-pub-secret', adSenseSlot: '999' });
    s.setReports([{ id: 'rep-1', title: 'Rruga', description: 'Dëmtim', status: 'Approved' } as never]);

    if (typeof localStorage !== 'undefined') {
      const persistedRaw = localStorage.getItem('civic-platform-prefs-v4') || '{}';
      expect(persistedRaw).not.toContain('staff@ks.gov');
      expect(persistedRaw).not.toContain('ca-pub-secret');
      expect(persistedRaw).not.toContain('superadmin');
    }

    // Failed deleteReport / updateReport must NOT mutate local state
    deleteDocMock.mockRejectedValueOnce(new Error('permission-denied'));
    await s.deleteReport('rep-1');
    expect(useStore.getState().reports.map((r) => r.id)).toContain('rep-1');

    updateDocMock.mockRejectedValueOnce(new Error('permission-denied'));
    await s.updateReport('rep-1', { title: 'Changed', status: 'Resolved' } as never);
    expect(useStore.getState().reports.find((r) => r.id === 'rep-1')?.title).toBe('Rruga');

    // Successful updateReport strips `status` and updates allowed fields
    updateDocMock.mockResolvedValueOnce(undefined);
    await s.updateReport('rep-1', { title: 'Rruga e Re', status: 'Resolved' } as never);
    expect(useStore.getState().reports.find((r) => r.id === 'rep-1')?.title).toBe('Rruga e Re');
    expect(useStore.getState().reports.find((r) => r.id === 'rep-1')?.status).toBe('Approved');

    // Logout wipes all sensitive slices
    s.logout();
    const afterLogout = useStore.getState();
    expect(afterLogout.currentUser).toBeNull();
    expect(afterLogout.auditLogs).toEqual([]);
    expect(afterLogout.reports).toEqual([]);
    expect(afterLogout.systemSettings.adSenseClientId).toBeUndefined();
  });

  it('validates media magic-byte signatures against non-image base64 abuse', () => {
    expect(hasValidMediaMagicBytes('/9j/4AAQSkZJRgABAQAAAQABAAD/')).toBe(true);
    expect(hasValidMediaMagicBytes('iVBORw0KGgoAAAANSUhEUgAAAAUA')).toBe(true);
    expect(hasValidMediaMagicBytes('JVBERi0xLjQKJeLjz9MKMyAwIG9i')).toBe(true);
    expect(hasValidMediaMagicBytes('AAAAAAAAAAAAAAAAAAAAAAAAAAAA')).toBe(false);
    expect(hasValidMediaMagicBytes('')).toBe(false);
  });
});

describe('server/submissionValidation & publicSubmissions edge branches', () => {
  it('covers all validation error branches across donations, polls, health cases, shortages, ideas, and feedback', () => {
    expect(validateDonationApplication({
      title: 'ok title',
      description: 'Valid long enough description for testing purposes.',
      category: 'semundje',
      mediaUrl: 'data:video/mp4;base64,AAAA',
      urgency: 'invalid_urg',
      targetAmountEur: 999_999,
      donationUrl: 'ftp://bad.test',
    }).ok).toBe(false);

    expect(validateDonationApplication({
      title: 'ok title',
      description: 'Valid long enough description for testing purposes.',
      category: 'semundje',
      mediaUrl: 'data:video/mp4;base64,AAAA',
      urgency: 'mesatare',
      targetAmountEur: 250,
      donationUrl: 'not-a-url',
    }).ok).toBe(false);

    expect(validatePollProposal({
      question: 'A duhet të rregullohet transporti publik në qytet?',
      options: ['Po', 'po'],
    }).ok).toBe(false);

    expect(validatePollProposal({
      question: 'A duhet të rregullohet transporti publik në qytet?',
      options: ['1', '2', '3', '4', '5', '6', '7'],
    }).ok).toBe(false);

    expect(validateHealthCase({
      isAnonymous: false,
      fullName: 'A',
      age: 150,
      municipality: '',
      category: '',
      diagnosis: '',
      description: 'short',
      diagnosedYear: 1800,
      supportAmountNeeded: -10,
      donationUrl: 'https://example.com/fake',
      imageUrl: 'ftp://bad',
      consentToProcessing: false,
    }).ok).toBe(false);

    expect(validateHealthCase({
      isAnonymous: false,
      fullName: 'Arta Krasniqi',
      age: 34,
      gender: 'F',
      municipality: 'Prishtinë',
      neighborhood: 'Dardania',
      category: 'Onkologji',
      diagnosis: 'Trajtim specialistik',
      diagnosedYear: 2025,
      urgency: 'E lartë',
      needsInput: 'Barna, Kontroll, Terapi',
      description: 'Pacientja ka nevojë për vazhdimin e terapisë mjekësore.',
      contactPhone: '+383 44 555 666',
      contactName: 'Arta Krasniqi',
      supportAmountNeeded: 2500,
      donationUrl: 'https://gofundme.com/f/arta-kosova',
      imageUrl: 'https://firebasestorage.googleapis.com/v0/b/zeri/o/doc.pdf',
      documentType: 'pdf',
      documentName: 'raport.pdf',
      consentToProcessing: true,
    }).ok).toBe(true);

    expect(validateMedicineShortage({
      medicineName: 'Paracetamol',
      municipality: 'Pejë',
      institution: 'QKMF Pejë',
      quantityStatus: 'status-i-panjohur',
    }).ok).toBe(false);

    expect(validateIdea({ title: 'a', problem: 'b', solution: 'c' }).ok).toBe(false);
    expect(validateIdea({
      title: 'Park i gjelbër në lagje',
      category: 'Mjedis',
      problem: 'Lagjja nuk ka hapësira të gjelbra për fëmijët dhe të moshuarit.',
      solution: 'Të shndërrohet parcela komunale në park me ulëse dhe ndriçim.',
    }).ok).toBe(true);

    expect(validateFeedback({ rating: 0, feedback: 'ok' }).ok).toBe(false);
    expect(validateFeedback({ rating: 5, feedback: 'Shërbimi ka qenë shumë i shpejtë dhe korrekt.' }).ok).toBe(true);
  });
});
