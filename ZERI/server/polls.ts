/**
 * Poll voting.
 *
 * Votes used to be written by the browser straight into the poll document, and
 * the Firestore rule allowed any signed-in user - guests included - to replace the
 * whole `options` array, so a single request could set any result. "Already
 * voted" lived only in `localStorage`.
 *
 * Now the counters change only here, inside one transaction that also creates a
 * `polls/{pollId}/votes/{uid}` document and enforces:
 *   • registered (non-anonymous, non-guest) accounts only
 *   • non-banned / non-restricted users only
 *   • one vote per account
 *   • per-poll salted IP-hash ballot-stuffing cap (`polls/{pollId}/voteIps/{ipHash}`, max 5)
 *
 * The Firestore instance is a parameter so the logic can be tested against the
 * emulator without importing the server's global Firebase initialisation.
 */
import type { RequestHandler } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { isRestricted } from './accountRestrictions';
import { createIpRateLimiter } from './security';

export const DEFAULT_MAX_VOTES_PER_IP = 5;

export function parseExpiresAtMs(raw: unknown): number {
  if (!raw) return Number.NaN;
  if (typeof raw === 'number') return raw;
  if (raw instanceof Date) return raw.getTime();
  const maybeTs = raw as { toMillis?: () => number; seconds?: number; _seconds?: number };
  if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
  if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  if (typeof maybeTs._seconds === 'number') return maybeTs._seconds * 1000;
  if (typeof raw === 'string') return Date.parse(raw);
  return Number.NaN;
}

export const pollVoteRateLimiter: RequestHandler = createIpRateLimiter({
  windowMs: 10 * 60_000,
  max: 20,
  floodFactor: 2,
  banMs: 30 * 60_000,
  message: 'Shumë tentativa votimi nga ky rrjet. Provoni përsëri pas pak minutash.',
  code: 'POLL_VOTE_RATE_LIMIT',
});

export function isAnonymousOrGuestUser(user: { role?: string; claims?: Record<string, unknown> } | undefined): boolean {
  if (!user) return true;
  const claims = (user.claims ?? {}) as Record<string, unknown>;
  const firebaseClaim = claims.firebase as { sign_in_provider?: unknown } | undefined;
  return (
    firebaseClaim?.sign_in_provider === 'anonymous' ||
    claims.guest === true ||
    user.role === 'guest'
  );
}

export class VoteError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 403 | 404 | 409 | 410 | 429,
    public readonly votedOptionId?: string
  ) {
    super(message);
    this.name = 'VoteError';
  }
}

export interface VoteResult {
  options: Array<Record<string, unknown>>;
  totalVotes: number;
  votedOptionId: string;
}

export interface CastVoteOptions {
  ipHash?: string;
  maxPerIp?: number;
}

export async function castVote(
  firestore: Firestore,
  pollId: string,
  uid: string,
  optionId: string,
  now: number = Date.now(),
  options: CastVoteOptions = {}
): Promise<VoteResult> {
  if (!pollId || !uid || !optionId) throw new VoteError('Sondazhi ose opsioni mungon.', 400);

  const pollRef = firestore.collection('polls').doc(pollId);
  const voteRef = pollRef.collection('votes').doc(uid);
  const userRef = firestore.collection('users').doc(uid);
  const ipHash = typeof options.ipHash === 'string' && options.ipHash.trim() ? options.ipHash.trim() : '';
  const ipRef = ipHash ? pollRef.collection('voteIps').doc(ipHash) : null;
  const maxPerIp = options.maxPerIp ?? DEFAULT_MAX_VOTES_PER_IP;

  try {
    return await firestore.runTransaction(async (transaction) => {
      const [pollSnapshot, voteSnapshot, userSnapshot, ipSnapshot] = await Promise.all([
        transaction.get(pollRef),
        transaction.get(voteRef),
        transaction.get(userRef),
        ipRef ? transaction.get(ipRef) : Promise.resolve(null),
      ]);

      if (userSnapshot.exists) {
        const userData = userSnapshot.data() as Record<string, unknown> | undefined;
        if (userData?.isBanned === true || isRestricted(userData)) {
          throw new VoteError('Llogaria juaj është e kufizuar dhe nuk mund të votojë.', 403);
        }
        if (userData?.role === 'guest') {
          throw new VoteError('Kërkohet llogari e regjistruar për të votuar në sondazhe.', 403);
        }
      }

      if (!pollSnapshot.exists) throw new VoteError('Sondazhi nuk ekziston.', 404);
      if (voteSnapshot.exists) {
        throw new VoteError(
          'Keni votuar tashmë në këtë sondazh.',
          409,
          String(voteSnapshot.data()?.optionId ?? '')
        );
      }

      if (ipRef && ipSnapshot) {
        const currentIpVotes = Number(ipSnapshot.data()?.count) || 0;
        if (currentIpVotes >= maxPerIp) {
          throw new VoteError(
            'Është arritur kufiri i votave nga ky rrjet për këtë sondazh.',
            429
          );
        }
      }

      const poll = pollSnapshot.data() as Record<string, unknown>;

      const expiresAt = parseExpiresAtMs(poll.expiresAt);
      if (Number.isFinite(expiresAt) && expiresAt < now) throw new VoteError('Sondazhi ka përfunduar.', 410);

      const pollOptions = Array.isArray(poll.options) ? (poll.options as Array<Record<string, unknown>>) : [];
      if (!pollOptions.some((option) => option?.id === optionId)) {
        throw new VoteError('Opsioni i zgjedhur nuk ekziston.', 400);
      }

      const updatedOptions = pollOptions.map((option) =>
        option.id === optionId ? { ...option, votes: (Number(option.votes) || 0) + 1 } : option
      );
      const totalVotes = (Number(poll.totalVotes) || 0) + 1;

      transaction.update(pollRef, { options: updatedOptions, totalVotes });
      // `uid` is stored (the document id is the uid too) so a collection-group query can
      // find and erase this person's ballots on an erasure request.
      transaction.create(voteRef, { optionId, uid, createdAt: FieldValue.serverTimestamp() });
      if (ipRef) {
        const currentIpVotes = Number(ipSnapshot?.data()?.count) || 0;
        transaction.set(
          ipRef,
          { count: currentIpVotes + 1, updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
      }

      return { options: updatedOptions, totalVotes, votedOptionId: optionId };
    });
  } catch (error) {
    // Two simultaneous requests from one account can both pass the existence
    // check above; the ballot is written with create(), so the second commit is
    // refused by Firestore itself (ALREADY_EXISTS). That is the real one-vote
    // guarantee - the read above only produces a friendlier message.
    const code = (error as { code?: unknown }).code;
    if (code === 6 || code === 'already-exists' || /ALREADY_EXISTS/i.test(String((error as Error)?.message))) {
      const ballot = await voteRef.get();
      throw new VoteError('Keni votuar tashmë në këtë sondazh.', 409, String(ballot.data()?.optionId ?? ''));
    }
    throw error;
  }
}
