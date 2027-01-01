import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCivicStrikes,
  COOLDOWN_DURATION_MS,
  evaluateSubmissionQuality,
  getCooldownStatus,
  polishCitizenText,
  recordAbuseStrike,
} from '../../src/lib/civicStrikeGuard';

describe('civicStrikeGuard (3-Strike Warning, Cooldown & Text Polish)', () => {
  beforeEach(() => {
    clearCivicStrikes('test');
  });

  it('flags obvious spam/profanity/keyboard mash and accepts real civic reports', () => {
    expect(evaluateSubmissionQuality({ title: 'pldh test', body: 'asdfghjkl' }).ok).toBe(false);
    expect(evaluateSubmissionQuality({ title: 'aaaaaaa', body: 'bbbbbbbbbb' }).ok).toBe(false);
    expect(
      evaluateSubmissionQuality({
        title: 'Gropë e rrezikshme në Rrugën B',
        body: 'Asfalti është dëmtuar rëndë afër shkollës dhe rrezikon veturat.',
      }).ok,
    ).toBe(true);
  });

  it('escalates from Strike 1 -> Strike 2 -> Strike 3 (15-min cooldown)', () => {
    const t0 = 1_700_000_000_000;
    const s1 = recordAbuseStrike('Foto jo-reale.', 'test', t0);
    expect(s1.strikes).toBe(1);
    expect(s1.inCooldown).toBe(false);
    expect(s1.messageSq).toContain('1/3');

    const s2 = recordAbuseStrike('Teksti është spam.', 'test', t0 + 1000);
    expect(s2.strikes).toBe(2);
    expect(s2.inCooldown).toBe(false);
    expect(s2.messageSq).toContain('2/3');

    const s3 = recordAbuseStrike('Përsëritje e përmbajtjes së pavlefshme.', 'test', t0 + 2000);
    expect(s3.strikes).toBe(3);
    expect(s3.inCooldown).toBe(true);
    expect(s3.messageSq).toContain('3/3');

    const statusDuring = getCooldownStatus('test', t0 + 5000);
    expect(statusDuring.inCooldown).toBe(true);
    expect(statusDuring.remainingMs).toBeGreaterThan(0);

    const statusAfter = getCooldownStatus('test', t0 + 2000 + COOLDOWN_DURATION_MS + 1000);
    expect(statusAfter.inCooldown).toBe(false);
  });

  it('polishes citizen title and description cleanly without changing meaning', () => {
    const polished = polishCitizenText({
      title: '   grope   e madhe te rruga B  ',
      description: '  ka nje grope te madhe qe pengon qarkullimin e veturave  ',
    });
    expect(polished.changed).toBe(true);
    expect(polished.title).toBe('Grope e madhe te rruga B');
    expect(polished.description).toBe('Ka nje grope te madhe qe pengon qarkullimin e veturave.');
  });
});
