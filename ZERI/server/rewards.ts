/**
 * Server-authoritative civic reward redemption (`POST /api/v1/rewards/redeem`).
 *
 * `firestore.rules` blocks client writes to the privileged `points` field on
 * `users/{uid}`. Redeeming a reward therefore executes inside an Admin SDK
 * Firestore transaction that:
 *   1. Validates `rewardId` against the canonical server-side catalog (clients
 *      cannot spoof cost).
 *   2. Verifies sufficient points and rejects duplicate claims atomically.
 *   3. Deducts `points`, appends `claimedRewards`, and persists a verifiable
 *      `rewardRedemptions/{code}` voucher with a cryptographically random code.
 */
import { randomBytes } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { createIpRateLimiter } from './security';

export interface CivicRewardDefinition {
  id: string;
  title: string;
  cost: number;
}

export const REWARD_CATALOG: readonly CivicRewardDefinition[] = [
  { id: 'rew-1', title: 'Tiketë Autobusi Publik', cost: 80 },
  { id: 'rew-2', title: 'Mbill një Pemë', cost: 150 },
  { id: 'rew-3', title: 'Hyrje në Pishinën e Qytetit', cost: 200 },
  { id: 'rew-4', title: 'Biletë për Teatrin/Kinemanë', cost: 120 },
];

const REWARD_BY_ID = new Map(REWARD_CATALOG.map((r) => [r.id, r]));

export interface RedeemSuccess {
  ok: true;
  reward: CivicRewardDefinition;
  code: string;
  newPoints: number;
  claimedRewards: string[];
}

export interface RedeemFailure {
  ok: false;
  status: 400 | 404 | 409;
  code: 'UNKNOWN_REWARD' | 'USER_NOT_FOUND' | 'ALREADY_CLAIMED' | 'INSUFFICIENT_POINTS';
  error: string;
  missingPoints?: number;
}

export type RedeemOutcome = RedeemSuccess | RedeemFailure;

export function isRedeemFailure(outcome: RedeemOutcome): outcome is RedeemFailure {
  return outcome.ok === false;
}

export function generateRedemptionCode(): string {
  return `ZERI-RWD-${randomBytes(5).toString('hex').toUpperCase()}`;
}

export async function redeemCivicReward(
  fs: Firestore,
  uid: string,
  rewardId: string
): Promise<RedeemOutcome> {
  const reward = REWARD_BY_ID.get(String(rewardId || '').trim());
  if (!reward) {
    return { ok: false, status: 400, code: 'UNKNOWN_REWARD', error: 'Shpërblimi i zgjedhur nuk ekziston.' };
  }

  const userRef = fs.collection('users').doc(uid);
  const voucherCode = generateRedemptionCode();
  const redemptionRef = fs.collection('rewardRedemptions').doc(voucherCode);

  return fs.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists) {
      return { ok: false, status: 404, code: 'USER_NOT_FOUND', error: 'Llogaria nuk u gjet.' };
    }
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    const currentPoints = Math.max(0, Number(data.points) || 0);
    const claimed = Array.isArray(data.claimedRewards)
      ? data.claimedRewards.filter((x): x is string => typeof x === 'string')
      : [];

    if (claimed.includes(reward.id)) {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_CLAIMED',
        error: 'Ky shpërblim është përfituar tashmë nga llogaria juaj.',
      };
    }

    if (currentPoints < reward.cost) {
      return {
        ok: false,
        status: 400,
        code: 'INSUFFICIENT_POINTS',
        error: `Ju nuk keni pikë të mjaftueshme. Ju duhen edhe ${reward.cost - currentPoints} pikë.`,
        missingPoints: reward.cost - currentPoints,
      };
    }

    const newPoints = currentPoints - reward.cost;
    const updatedClaimed = [...claimed, reward.id];

    tx.update(userRef, {
      points: newPoints,
      claimedRewards: updatedClaimed,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(redemptionRef, {
      code: voucherCode,
      uid,
      rewardId: reward.id,
      rewardTitle: reward.title,
      cost: reward.cost,
      status: 'issued',
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      ok: true,
      reward,
      code: voucherCode,
      newPoints,
      claimedRewards: updatedClaimed,
    };
  });
}

export interface RewardRouteDeps {
  requireAuth: RequestHandler;
  db: () => Firestore;
  audit?: (action: string, req: Request, details: Record<string, unknown>) => void;
  limiter?: RequestHandler;
}

export function registerRewardRoutes(app: Express, deps: RewardRouteDeps): void {
  const redeemLimiter =
    deps.limiter ??
    createIpRateLimiter({
      windowMs: 60_000,
      max: 15,
      message: 'Shumë kërkesa për përfitim shpërblimesh. Provoni pas pak.',
      code: 'REWARD_REDEEM_RATE_LIMIT',
    });

  app.post('/api/v1/rewards/redeem', redeemLimiter, deps.requireAuth, async (req: Request, res: Response) => {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const rewardId = String(req.body?.rewardId ?? '').trim();
    try {
      const outcome = await redeemCivicReward(deps.db(), uid, rewardId);
      if (isRedeemFailure(outcome)) {
        return res.status(outcome.status).json({
          error: outcome.error,
          code: outcome.code,
          missingPoints: outcome.missingPoints,
        });
      }
      deps.audit?.('reward.redeemed', req, {
        rewardId: outcome.reward.id,
        cost: outcome.reward.cost,
        voucherCode: outcome.code,
      });
      return res.status(200).json({
        ok: true,
        reward: outcome.reward,
        code: outcome.code,
        newPoints: outcome.newPoints,
        claimedRewards: outcome.claimedRewards,
      });
    } catch (err) {
      console.error('[REWARDS] redeem failed:', (err as Error)?.message);
      return res.status(500).json({ error: 'Përfitimi i shpërblimit dështoi. Provoni përsëri.' });
    }
  });
}
