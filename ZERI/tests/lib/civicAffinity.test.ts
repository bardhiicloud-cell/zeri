import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAffinitySignals,
  computeAffinityBoost,
  recordAffinitySignal,
} from '../../src/lib/civicAffinity';

describe('civicAffinity (Search-Driven Personalization Algorithm)', () => {
  beforeEach(() => {
    clearAffinitySignals();
  });

  it('boosts content matching searched terms & municipalities (accent-insensitive)', () => {
    const t0 = 1_700_000_000_000;
    recordAffinitySignal('Prishtine rruge ndricim', 3, t0);
    recordAffinitySignal('Prishtinë asfalt', 3, t0 + 1000);

    const matching = computeAffinityBoost('Asfaltim i ri në Prishtinë me ndriçim LED', t0 + 2000);
    const unrelated = computeAffinityBoost('Kampionati i shahut në Dragash', t0 + 2000);

    expect(matching).toBeGreaterThan(unrelated);
    expect(unrelated).toBe(0);
  });

  it('caps boost cleanly at 30 so popularity/recency still matter', () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 30; i++) {
      recordAffinitySignal('peje sport futboll stadium', 5, t0 + i * 100);
    }
    expect(computeAffinityBoost('Stadiumi i futbollit dhe sporti në Pejë', t0 + 5000)).toBeLessThanOrEqual(30);
  });
});
