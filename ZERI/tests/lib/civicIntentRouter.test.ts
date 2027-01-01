import { describe, expect, it } from 'vitest';
import { resolveCivicIntent } from '../../src/lib/civicIntentRouter';

describe('resolveCivicIntent (Zëri 1-Klik)', () => {
  it('routes Track IDs directly to /trackid with prefilled code', () => {
    const intent = resolveCivicIntent('ZQ-2026-4812');
    expect(intent?.kind).toBe('track');
    expect(intent?.to).toBe('/trackid?id=ZQ-2026-4812');
  });

  it('routes natural-language municipal problems to prefilled /raporto', () => {
    const intent = resolveCivicIntent('Ka një gropë të madhe te rruga B në Prishtinë');
    expect(intent?.kind).toBe('report');
    expect(intent?.municipality).toBe('Prishtinë');
    expect(intent?.to).toContain('/raporto?');
    expect(intent?.to).toContain('municipality=Prishtin');
    expect(intent?.to).toContain('title=');
  });

  it('detects health & medicine shortages with accent-insensitive municipality', () => {
    const intent = resolveCivicIntent('Mungon insulina ne QKMF Peje');
    expect(intent?.kind).toBe('health');
    expect(intent?.municipality).toBe('Pejë');
    expect(intent?.to).toContain('/shendetesia');
  });

  it('detects emergency/utility queries and offers direct contact + 1-click report', () => {
    const intent = resolveCivicIntent('KEDS ska rryme ne Gjakove');
    expect(intent?.kind).toBe('emergency');
    expect(intent?.municipality).toBe('Gjakovë');
    expect(intent?.to).toContain('/numrat-institucionet');
    expect(intent?.secondary?.to).toContain('/raporto?');
  });

  it('detects standalone municipality searches without diacritics', () => {
    const intent = resolveCivicIntent('Suhareke');
    expect(intent?.kind).toBe('municipality');
    expect(intent?.municipality).toBe('Suharekë');
    expect(intent?.to).toContain('/detailed-registry?municipality=');
  });

  it('returns null for empty or 1-character queries', () => {
    expect(resolveCivicIntent('')).toBeNull();
    expect(resolveCivicIntent('a')).toBeNull();
  });
});
