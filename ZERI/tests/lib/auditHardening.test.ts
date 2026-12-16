import { describe, expect, it, vi } from 'vitest';
import { parseExpiresAtMs, isAnonymousOrGuestUser } from '../../server/polls';
import { normalizeIpForRateLimit } from '../../server/security';
import { validateHealthCase } from '../../server/submissionValidation';
import {
  buildMonthlyCsv,
  buildMonthlyDossierHtml,
  buildRecentMonthOptions,
  classifyReportDepartment,
  DEPARTMENT_PROFILES,
  formatDateTimeSq,
  formatMonthKeyLabel,
  getDepartmentProfile,
  getReportMonthKey,
  getReportPhotoUrls,
  openMonthlyPdfPrintWindow,
} from '../../src/lib/adminDepartmentReports';
import type { Report } from '../../src/types';

const makeReport = (overrides: Partial<Report> = {}): Report => ({
  id: 'rep-12345678',
  trackingId: 'ZQ-20261215-TEST01',
  title: '=HYPERLINK("http://evil") <script>alert(1)</script>',
  description: '+SUM(1,2) Dëmtim i rrugës',
  category: 'Infrastrukturë',
  urgency: 'Kritike',
  status: 'Approved',
  createdAt: '2026-12-15T10:00:00.000Z',
  location: {
    municipality: 'Prishtinë',
    neighborhood: 'Dardania',
    address: 'Rr. B',
    lat: 42.6629,
    lng: 21.1655,
  },
  images: [],
  upvotes: 3,
  comments: [],
  commentsCount: 0,
  timeline: [],
  authorId: 'u1',
  authorName: 'Qytetar',
  isAnonymous: false,
  ...overrides,
});

describe('server/polls parseExpiresAtMs & guest check', () => {
  it('handles Firestore Timestamp-like objects, Dates, numbers, and ISO strings', () => {
    const fixed = Date.UTC(2026, 11, 20, 12, 0, 0);
    expect(parseExpiresAtMs({ toMillis: () => fixed })).toBe(fixed);
    expect(parseExpiresAtMs({ seconds: Math.floor(fixed / 1000) })).toBe(fixed);
    expect(parseExpiresAtMs({ _seconds: Math.floor(fixed / 1000) })).toBe(fixed);
    expect(parseExpiresAtMs(new Date(fixed))).toBe(fixed);
    expect(parseExpiresAtMs(fixed)).toBe(fixed);
    expect(parseExpiresAtMs('2026-12-20T12:00:00.000Z')).toBe(fixed);
    expect(Number.isNaN(parseExpiresAtMs(null))).toBe(true);
    expect(Number.isNaN(parseExpiresAtMs({}))).toBe(true);
    expect(Number.isNaN(parseExpiresAtMs('not-a-date'))).toBe(true);
  });

  it('identifies anonymous and guest users accurately', () => {
    expect(isAnonymousOrGuestUser(undefined)).toBe(true);
    expect(isAnonymousOrGuestUser({ role: 'guest' })).toBe(true);
    expect(isAnonymousOrGuestUser({ role: 'citizen', claims: { guest: true } })).toBe(true);
    expect(isAnonymousOrGuestUser({ role: 'citizen', claims: { firebase: { sign_in_provider: 'anonymous' } } })).toBe(true);
    expect(isAnonymousOrGuestUser({ role: 'citizen', claims: { firebase: { sign_in_provider: 'password' } } })).toBe(false);
  });
});

describe('server/security normalizeIpForRateLimit', () => {
  it('unwraps IPv4-mapped IPv6 and collapses global IPv6 to /64', () => {
    expect(normalizeIpForRateLimit('')).toBe('127.0.0.1');
    expect(normalizeIpForRateLimit('::ffff:192.0.2.10')).toBe('192.0.2.10');
    expect(normalizeIpForRateLimit('203.0.113.5')).toBe('203.0.113.5');
    expect(normalizeIpForRateLimit('::1')).toBe('::1');
    const a = normalizeIpForRateLimit('2001:db8:abcd:12::1');
    const b = normalizeIpForRateLimit('2001:db8:abcd:12:ffff:9999:8888:7777');
    expect(a).toBe('2001:0db8:abcd:0012::/64');
    expect(a).toBe(b);
  });
});

describe('server/submissionValidation validateHealthCase callerUid ownership', () => {
  it('enforces health/<uid>/<scope>/<file> ownership when callerUid is present', () => {
    const base = {
      isAnonymous: false,
      fullName: 'Filan Fisteku',
      age: 40,
      gender: 'Mashkull',
      municipality: 'Prishtinë',
      category: 'Kancer / Onkologji',
      diagnosis: 'Adenokarcinomë në trajtim',
      diagnosedYear: 2025,
      urgency: 'Urgjente',
      description: 'Kërkohet mbështetje për terapi onkologjike urgjente në QKUK.',
      consentToProcessing: true,
      supportAmountNeeded: 0,
    };
    const denied = validateHealthCase({
      ...base,
      callerUid: 'user_A123',
      imageUrl: 'health/user_B999/docs/epikriza.pdf',
    });
    expect(denied.ok).toBe(false);

    const allowed = validateHealthCase({
      ...base,
      callerUid: 'user_A123',
      imageUrl: 'health/user_A123/docs/epikriza.pdf',
    });
    expect(allowed.ok).toBe(true);
  });
});

describe('adminDepartmentReports helpers, monthly dossier & CSV hardening', () => {
  it('classifies departments, extracts deduplicated photos, and formats months/dates', () => {
    expect(getDepartmentProfile('mjedis').id).toBe('mjedis');
    expect(getDepartmentProfile('unknown' as any).id).toBe('all');

    expect(classifyReportDepartment(makeReport({ category: 'Mbeturina', title: 'Bërllok', description: '' })).id).toBe('mjedis');
    expect(classifyReportDepartment(makeReport({ category: 'Ujë', title: 'Kanalizim', description: '' })).id).toBe('ujesjelles');
    expect(classifyReportDepartment(makeReport({ category: 'Energji', title: 'KEDS llambë', description: '' })).id).toBe('energji');
    expect(classifyReportDepartment(makeReport({ category: 'Tjetër', title: 'Pa fjalë kyçe', description: '' })).id).toBe('inspekcion');

    const withPhotos = makeReport({
      images: [' https://img.example/1.jpg ', '', 'https://img.example/1.jpg'],
      media: [
        { type: 'image', url: 'https://img.example/2.jpg' },
        { type: 'video', url: 'https://img.example/v.mp4' },
      ],
      resolvedImage: 'https://img.example/3.jpg',
    });
    expect(getReportPhotoUrls(withPhotos)).toEqual([
      'https://img.example/1.jpg',
      'https://img.example/2.jpg',
      'https://img.example/3.jpg',
    ]);

    expect(getReportMonthKey(undefined)).toBe('');
    expect(getReportMonthKey('invalid')).toBe('');
    expect(getReportMonthKey('2026-05-10T10:00:00Z')).toBe('2026-05');

    expect(formatMonthKeyLabel('')).toBe('Të gjithë muajt');
    expect(formatMonthKeyLabel('all')).toBe('Të gjithë muajt');
    expect(formatMonthKeyLabel('2026-99')).toBe('2026-99');
    expect(formatMonthKeyLabel('2026-12')).toBe('Dhjetor 2026');

    const months = buildRecentMonthOptions([makeReport({ createdAt: '2024-02-10T00:00:00Z' }), makeReport({ createdAt: '' })]);
    expect(months).toContain('2024-02');

    expect(formatDateTimeSq(undefined).full).toBe('—');
    expect(formatDateTimeSq('bad').full).toBe('—');
    expect(formatDateTimeSq('2026-12-15T10:05:00Z').date).toContain('2026');
  });

  it('produces CSP-safe monthly dossier HTML across empty and multi-urgency datasets', () => {
    const emptyHtml = buildMonthlyDossierHtml([], {
      department: DEPARTMENT_PROFILES[0],
      municipalityLabel: 'Gjithë Kosova',
      monthLabel: 'Të gjithë muajt',
      generatedBy: 'Admin',
      generatedAt: '15.12.2026 12:00',
    });
    expect(emptyHtml).toContain('Nuk ka të dhëna për filtrat e zgjedhur.');

    const reports: Report[] = [
      makeReport({ images: ['https://img.example/a.jpg'], zone: 'urban' }),
      makeReport({
        id: 'rep-high0002',
        trackingId: '',
        urgency: 'E lartë',
        status: 'Resolved',
        zone: 'rural',
        location: { municipality: '', address: '', lat: 0, lng: 0 },
        category: '',
        description: '',
      }),
      makeReport({ id: 'rep-med0003', urgency: 'Mesatare', status: 'Closed' }),
      makeReport({ id: 'rep-low0004', urgency: 'E ulët' }),
    ];

    const html = buildMonthlyDossierHtml(reports, {
      department: DEPARTMENT_PROFILES[0],
      municipalityLabel: 'Prishtinë <b>test</b>',
      monthLabel: 'Dhjetor 2026',
      generatedBy: 'Admin',
      generatedAt: '15.12.2026 12:00',
    });
    expect(html).toContain('id="btn-print"');
    expect(html).not.toContain('onclick=');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Prishtinë &lt;b&gt;test&lt;/b&gt;');
    expect(html).toContain('Pa GPS');

    const csv = buildMonthlyCsv(reports);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"") <script>alert(1)</script>"`);
    expect(csv).toContain(`"'+SUM(1,2) Dëmtim i rrugës"`);
    expect(csv).toContain('"Urbane"');
    expect(csv).toContain('"Rurale"');
  });

  it('opens print window without noopener/noreferrer and binds #btn-print click listener', () => {
    let clickedHandler: (() => void) | null = null;
    const printSpy = vi.fn();
    const fakeWin = {
      opener: {},
      document: {
        open: vi.fn(),
        write: vi.fn(),
        close: vi.fn(),
        getElementById: vi.fn((id: string) =>
          id === 'btn-print'
            ? {
                addEventListener: (_ev: string, cb: () => void) => {
                  clickedHandler = cb;
                },
              }
            : null,
        ),
      },
      focus: vi.fn(),
      print: printSpy,
    };

    const origWindow = (globalThis as any).window;
    (globalThis as any).window = {
      ...(origWindow || {}),
      open: vi.fn((_url: string, _target: string, features?: string) => {
        expect(features).not.toContain('noopener');
        return fakeWin;
      }),
      setTimeout: vi.fn((fn: () => void) => {
        fn();
        return 1;
      }),
    };

    try {
      const ok = openMonthlyPdfPrintWindow([makeReport()], {
        department: DEPARTMENT_PROFILES[0],
        municipalityLabel: 'Prishtinë',
        monthLabel: 'Dhjetor 2026',
        generatedBy: 'Admin',
        generatedAt: '15.12.2026',
      });
      expect(ok).toBe(true);
      expect(fakeWin.opener).toBeNull();
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(clickedHandler).not.toBeNull();
      clickedHandler!();
      expect(printSpy).toHaveBeenCalledTimes(2);

      (globalThis as any).window.open = vi.fn(() => null);
      expect(
        openMonthlyPdfPrintWindow([], {
          department: DEPARTMENT_PROFILES[0],
          municipalityLabel: 'Prishtinë',
          monthLabel: 'Dhjetor 2026',
          generatedBy: 'Admin',
          generatedAt: '15.12.2026',
        }),
      ).toBe(false);
    } finally {
      (globalThis as any).window = origWindow;
    }
  });
});
