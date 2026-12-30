import { describe, expect, it } from 'vitest';
import { generateRedemptionCode, isRedeemFailure, redeemCivicReward } from '../../server/rewards';

function createFakeFirestore(initialUsers: Record<string, Record<string, unknown>>) {
  const users = new Map<string, Record<string, unknown>>(
    Object.entries(initialUsers).map(([k, v]) => [k, { ...v }])
  );
  const redemptions = new Map<string, Record<string, unknown>>();

  const makeRef = (col: string, id: string) => ({ col, id });
  const fs = {
    collection: (col: string) => ({
      doc: (id: string) => makeRef(col, id),
    }),
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const tx = {
        get: async (ref: { col: string; id: string }) => {
          const store = ref.col === 'users' ? users : redemptions;
          const data = store.get(ref.id);
          return { exists: data !== undefined, data: () => (data ? { ...data } : undefined) };
        },
        update: (ref: { col: string; id: string }, patch: Record<string, unknown>) => {
          const store = ref.col === 'users' ? users : redemptions;
          const cur = store.get(ref.id) ?? {};
          store.set(ref.id, { ...cur, ...patch });
        },
        create: (ref: { col: string; id: string }, doc: Record<string, unknown>) => {
          const store = ref.col === 'users' ? users : redemptions;
          if (store.has(ref.id)) throw new Error('ALREADY_EXISTS');
          store.set(ref.id, { ...doc });
        },
      };
      return fn(tx);
    },
  };
  return { fs: fs as any, users, redemptions };
}

describe('server/rewards transactional redemption (ENG-004 regression)', () => {
  it('generates cryptographically random ZERI-RWD codes', () => {
    const a = generateRedemptionCode();
    const b = generateRedemptionCode();
    expect(a).toMatch(/^ZERI-RWD-[A-F0-9]{10}$/);
    expect(a).not.toBe(b);
  });

  it('atomically deducts points, records claimedRewards, and persists voucher', async () => {
    const { fs, users, redemptions } = createFakeFirestore({
      u1: { points: 150, claimedRewards: [] },
    });
    const res = await redeemCivicReward(fs, 'u1', 'rew-1');
    expect(isRedeemFailure(res)).toBe(false);
    if (isRedeemFailure(res)) return;
    expect(res.newPoints).toBe(70);
    expect(res.claimedRewards).toEqual(['rew-1']);
    expect(res.code).toMatch(/^ZERI-RWD-/);
    expect(users.get('u1')?.points).toBe(70);
    expect(redemptions.get(res.code)?.uid).toBe('u1');
    expect(redemptions.get(res.code)?.cost).toBe(80);
  });

  it('rejects duplicate redemption of the same reward (409)', async () => {
    const { fs } = createFakeFirestore({
      u1: { points: 500, claimedRewards: ['rew-1'] },
    });
    const res = await redeemCivicReward(fs, 'u1', 'rew-1');
    expect(isRedeemFailure(res)).toBe(true);
    if (!isRedeemFailure(res)) return;
    expect(res.status).toBe(409);
    expect(res.code).toBe('ALREADY_CLAIMED');
  });

  it('rejects insufficient points without modifying user state (400)', async () => {
    const { fs, users } = createFakeFirestore({
      u1: { points: 40, claimedRewards: [] },
    });
    const res = await redeemCivicReward(fs, 'u1', 'rew-1');
    expect(isRedeemFailure(res)).toBe(true);
    if (!isRedeemFailure(res)) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('INSUFFICIENT_POINTS');
    expect(res.missingPoints).toBe(40);
    expect(users.get('u1')?.points).toBe(40);
  });

  it('rejects unknown reward IDs (400)', async () => {
    const { fs } = createFakeFirestore({ u1: { points: 999 } });
    const res = await redeemCivicReward(fs, 'u1', 'fake-free-reward');
    expect(isRedeemFailure(res)).toBe(true);
    if (!isRedeemFailure(res)) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('UNKNOWN_REWARD');
  });
});
