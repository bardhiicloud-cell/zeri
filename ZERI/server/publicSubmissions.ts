import type { Express, Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { reserveReference } from './trackingIds';
import { FieldValue } from 'firebase-admin/firestore';
import { createIpRateLimiter, getClientIp } from './security';
import { clean, type ContactDeps } from './contactMessages';
import {
  checkDuplicateAndBurst,
  checkExternalUrlSafety,
  isHoneypotTripped,
  isTooFastSubmission,
} from './antiSpam';
import { verifySubmissionContent } from './aiContentVerifier';

/**
 * Citizen ideas, service feedback, donation applications, and poll proposals.
 *
 * All public submissions pass through:
 *  1. IP rate limiting
 *  2. Honeypot & bot-speed checks
 *  3. Schema validation
 *  4. Duplicate-hash & burst flood protection
 *  5. Unified AI Content / Anti-Spam verification (with safe degraded fallback)
 */
export const IDEA_LIMITS = { title: 140, category: 80, problem: 2000, solution: 2000, impact: 1000, audience: 120, scope: 120 } as const;

export interface IdeaInput { title: string; category: string; problem: string; solution: string; impact: string; audience: string; scope: string }

type Result<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

export function validateIdea(body: unknown): Result<IdeaInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const value: IdeaInput = {
    title: clean(b.title, IDEA_LIMITS.title),
    category: clean(b.category, IDEA_LIMITS.category),
    problem: clean(b.problem, IDEA_LIMITS.problem),
    solution: clean(b.solution, IDEA_LIMITS.solution),
    impact: clean(b.impact, IDEA_LIMITS.impact),
    audience: clean(b.audience, IDEA_LIMITS.audience),
    scope: clean(b.scope, IDEA_LIMITS.scope),
  };
  const errors: Record<string, string> = {};
  if (value.title.length < 5) errors.title = 'Titulli duhet të ketë të paktën 5 shkronja.';
  if (value.problem.length < 20) errors.problem = 'Përshkruani problemin me të paktën 20 shkronja.';
  if (value.solution.length < 20) errors.solution = 'Përshkruani zgjidhjen me të paktën 20 shkronja.';
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function validateFeedback(body: unknown): Result<{ rating: number; feedback: string; source: string }> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const rating = Number(b.rating);
  const feedback = clean(b.feedback, 2000);
  const source = clean(b.source, 60) || 'unknown';
  const errors: Record<string, string> = {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Zgjidhni një vlerësim nga 1 në 5.';
  if (feedback.length < 10) errors.feedback = 'Shkruani të paktën 10 shkronja.';
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { rating, feedback, source } };
}

/* -------------------------------------------------------------------------- */
/* Donation applications & Poll proposals                                     */
/* -------------------------------------------------------------------------- */

export {
  DONATION_CATEGORIES,
  DONATION_URGENCIES,
  DONATION_MEDIA_MAX_CHARS,
  validateDonationApplication,
  validatePollProposal,
  type DonationApplicationInput,
  type DonationUrgency,
  type PollProposalInput,
} from './submissionValidation';
import { validateDonationApplication, validatePollProposal } from './submissionValidation';

export interface SubmissionDeps extends ContactDeps {
  /** Verified uid when the request carries a valid sign-in token, else null. Never trusts the body. */
  optionalUid?: (req: Request) => Promise<string | null>;
  /** Opt-in duplicate check even when a custom `limiter` test seam is supplied. */
  enforceDuplicateCheck?: boolean;
}

export function registerPublicSubmissionRoutes(app: Express, deps: SubmissionDeps): void {
  const limiter = deps.limiter ?? createIpRateLimiter({
    windowMs: 60 * 60_000,
    max: 12,
    floodFactor: 2,
    banMs: 30 * 60_000,
    message: 'Keni dërguar shumë kërkesa. Provoni përsëri pas pak.',
    code: 'SUBMISSION_RATE_LIMIT',
  });

  const donationLimiter = deps.limiter ?? createIpRateLimiter({
    windowMs: 60 * 60_000,
    max: 5,
    floodFactor: 2,
    banMs: 60 * 60_000,
    message: 'Keni dërguar shumë aplikime për donacion. Provoni përsëri më vonë.',
    code: 'DONATION_RATE_LIMIT',
  });

  const pollProposalLimiter = deps.limiter ?? createIpRateLimiter({
    windowMs: 60 * 60_000,
    max: 5,
    floodFactor: 2,
    banMs: 30 * 60_000,
    message: 'Keni dërguar shumë propozime për sondazhe. Provoni përsëri më vonë.',
    code: 'POLL_PROPOSAL_RATE_LIMIT',
  });

  const runDuplicateGuard = !deps.limiter || deps.enforceDuplicateCheck === true;

  const store = async (
    collection: string,
    prefix: string,
    data: Record<string, unknown>,
    req: Request,
    res: Response,
    privateRecord?: { collection: string; data: Record<string, unknown> },
  ) => {
    try {
      const uid = deps.optionalUid ? await deps.optionalUid(req).catch(() => null) : null;
      const db = deps.db();
      const ref = db.collection(collection).doc();
      const reference = await reserveReference(db, { prefix, kind: collection, ownerUid: uid, randomBytes });
      await ref.set({ status: 'submitted', ...data, reference, authorId: uid, createdAt: FieldValue.serverTimestamp() });
      if (privateRecord) {
        await db.collection(privateRecord.collection).doc(ref.id).set({
          ...privateRecord.data,
          reference,
          authorId: uid,
          createdAt: FieldValue.serverTimestamp(),
        }).catch((err: unknown) => {
          console.error(`[${privateRecord.collection}] private record store failed:`, (err as Error)?.message);
        });
      }
      return res.status(201).json({ ok: true, id: ref.id, reference });
    } catch (error: unknown) {
      console.error(`[${collection}] store failed:`, (error as Error)?.message);
      return res.status(500).json({ error: 'Nuk u ruajt. Provoni përsëri.', code: 'STORE_FAILED' });
    }
  };

  app.post('/api/v1/public/ideas', limiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) return res.status(202).json({ ok: true, id: 'ok', trackingId: 'OK' });
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validateIdea(req.body);
    if (parsed.ok === false) return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });

    if (runDuplicateGuard) {
      const dup = checkDuplicateAndBurst({
        scope: 'idea',
        identityKey: getClientIp(req),
        text: `${parsed.value.title}\n${parsed.value.problem}\n${parsed.value.solution}`,
      });
      if (dup.ok === false) return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
    }

    const ai = await verifySubmissionContent({
      flow: 'idea',
      title: parsed.value.title,
      body: `${parsed.value.problem}\n${parsed.value.solution}`,
      municipality: parsed.value.scope,
      extraFields: { category: parsed.value.category, impact: parsed.value.impact },
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    return store('platformIdeas', 'ID', {
      ...parsed.value,
      aiVerification: { score: ai.score, verdict: ai.verdict, flags: ai.flags, degraded: Boolean(ai.degraded) },
    }, req, res);
  });

  app.post('/api/v1/public/feedback', limiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) return res.status(202).json({ ok: true, id: 'ok', trackingId: 'OK' });
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validateFeedback(req.body);
    if (parsed.ok === false) return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });

    if (runDuplicateGuard) {
      const dup = checkDuplicateAndBurst({
        scope: 'feedback',
        identityKey: getClientIp(req),
        text: parsed.value.feedback,
      });
      if (dup.ok === false) return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
    }

    const ai = await verifySubmissionContent({
      flow: 'feedback',
      body: parsed.value.feedback,
      extraFields: { rating: parsed.value.rating, source: parsed.value.source },
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    return store('platformFeedback', 'FB', {
      ...parsed.value,
      aiVerification: { score: ai.score, verdict: ai.verdict, flags: ai.flags, degraded: Boolean(ai.degraded) },
    }, req, res);
  });

  app.post('/api/v1/public/donation-applications', donationLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) return res.status(202).json({ ok: true, id: 'ok', trackingId: 'OK' });
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validateDonationApplication(req.body);
    if (parsed.ok === false) return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });

    const { applicantName, applicantPhone, applicantEmail, ...publicFields } = parsed.value;

    if (runDuplicateGuard) {
      const dup = checkDuplicateAndBurst({
        scope: 'donation',
        identityKey: getClientIp(req),
        text: `${publicFields.title}\n${publicFields.description}`,
        duplicateWindowMs: 15 * 60_000,
        maxBurst: 3,
        burstWindowMs: 10 * 60_000,
      });
      if (dup.ok === false) return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
    }

    const ai = await verifySubmissionContent({
      flow: 'donation',
      title: publicFields.title,
      body: publicFields.description,
      municipality: publicFields.municipality,
      extraFields: {
        category: publicFields.category,
        urgency: publicFields.urgency,
        targetAmountEur: publicFields.targetAmountEur,
        donationUrl: publicFields.donationUrl,
      },
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    const hasPrivateContact = Boolean(applicantName || applicantPhone || applicantEmail);

    // Stored as `pending`: it is not shown publicly until an administrator approves it.
    // Applicant PII (name, phone, email) is stored ONLY in `donationPrivate/{id}`, never in `donationCauses`.
    return store(
      'donationCauses',
      'DN',
      {
        ...publicFields,
        status: 'pending',
        aiVerification: { score: ai.score, verdict: ai.verdict, flags: ai.flags, degraded: Boolean(ai.degraded) },
      },
      req,
      res,
      hasPrivateContact
        ? {
            collection: 'donationPrivate',
            data: { applicantName, applicantPhone, applicantEmail },
          }
        : undefined,
    );
  });

  app.post('/api/v1/public/poll-proposals', pollProposalLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) return res.status(202).json({ ok: true, id: 'ok', trackingId: 'OK' });
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validatePollProposal(req.body);
    if (parsed.ok === false) return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });

    if (runDuplicateGuard) {
      const dup = checkDuplicateAndBurst({
        scope: 'poll_proposal',
        identityKey: getClientIp(req),
        text: `${parsed.value.question}\n${parsed.value.options.join('|')}`,
        duplicateWindowMs: 15 * 60_000,
        maxBurst: 3,
        burstWindowMs: 10 * 60_000,
      });
      if (dup.ok === false) return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
    }

    const ai = await verifySubmissionContent({
      flow: 'poll_proposal',
      title: parsed.value.question,
      body: parsed.value.description,
      municipality: parsed.value.municipality,
      extraFields: {
        category: parsed.value.category,
        options: parsed.value.options,
      },
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    return store('pollProposals', 'PP', {
      ...parsed.value,
      status: 'pending',
      aiVerification: { score: ai.score, verdict: ai.verdict, flags: ai.flags, degraded: Boolean(ai.degraded) },
    }, req, res);
  });

  const adInquiryLimiter = deps.limiter ?? createIpRateLimiter({
    windowMs: 60 * 60_000,
    max: 5,
    floodFactor: 2,
    banMs: 60 * 60_000,
    message: 'Keni dërguar shumë kërkesa për reklamim. Provoni përsëri më vonë.',
    code: 'AD_INQUIRY_RATE_LIMIT',
  });

  app.post('/api/v1/public/ad-inquiries', adInquiryLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) return res.status(202).json({ ok: true, id: 'ok' });
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validateAdInquiry(req.body);
    if (parsed.ok === false) return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });
    const v = parsed.value;

    if (runDuplicateGuard) {
      const dup = checkDuplicateAndBurst({
        scope: 'ad_inquiry',
        identityKey: getClientIp(req),
        text: `${v.businessName || v.name}|${v.phone}|${v.notes}`,
        duplicateWindowMs: 15 * 60_000,
        maxBurst: 3,
        burstWindowMs: 10 * 60_000,
      });
      if (dup.ok === false) return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
    }

    const ai = await verifySubmissionContent({
      flow: 'contact',
      title: v.businessName || v.name,
      body: v.notes || `Kërkesë reklamimi nga ${v.businessName || v.name}`,
      municipality: v.targetMunicipality,
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    try {
      const uid = deps.optionalUid ? await deps.optionalUid(req).catch(() => null) : null;
      const ref = deps.db().collection('adRequests').doc();
      const aiVerification = { score: ai.score, verdict: ai.verdict, flags: ai.flags, degraded: Boolean(ai.degraded) };
      await ref.set({
        userId: uid ?? null,
        name: v.name || v.businessName,
        businessName: v.businessName || v.name,
        phone: v.phone,
        contactPhone: v.phone,
        contactEmail: v.email,
        userEmail: v.email,
        targetMunicipality: v.targetMunicipality,
        packageId: v.packageId || null,
        packageName: v.packageName || null,
        packagePrice: v.packagePrice || '',
        destinationUrl: v.destinationUrl,
        adNotes: v.notes,
        notes: v.notes,
        postId: v.postId || (v.position ? `Pozicioni: ${v.position} | Komuna: ${v.targetMunicipality}` : null),
        status: 'pending',
        paymentStatus: 'awaiting_confirmation',
        aiVerification,
        createdAt: FieldValue.serverTimestamp(),
      });
      return res.status(201).json({ ok: true, id: ref.id, aiVerification });
    } catch (error: unknown) {
      console.error('[AD_INQUIRIES] store failed:', (error as Error)?.message || error);
      return res.status(503).json({ error: 'Kërkesa nuk u ruajt tani. Provoni përsëri.', code: 'UNAVAILABLE' });
    }
  });
}

export interface AdInquiryInput {
  name: string;
  businessName: string;
  phone: string;
  email: string;
  targetMunicipality: string;
  packageId: '' | '1_week' | '2_weeks' | '1_month';
  packageName: string;
  packagePrice: string;
  destinationUrl: string;
  position: string;
  notes: string;
  postId: string;
}

const AD_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const AD_PACKAGE_IDS = new Set(['1_week', '2_weeks', '1_month']);

export function validateAdInquiry(body: unknown): Result<AdInquiryInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = clean(b.name, 120);
  const businessName = clean(b.businessName, 140);
  const phone = clean(b.phone ?? b.contactPhone, 40);
  const email = clean(b.email ?? b.contactEmail, 140);
  const targetMunicipality = clean(b.targetMunicipality, 80) || 'Të gjitha Komunat';
  const rawPkg = clean(b.packageId, 20);
  const packageId = (AD_PACKAGE_IDS.has(rawPkg) ? rawPkg : '') as AdInquiryInput['packageId'];
  const packageName = clean(b.packageName, 60);
  const packagePrice = clean(b.packagePrice, 40);
  const destinationUrl = clean(b.destinationUrl, 500);
  const position = clean(b.position, 60);
  const notes = clean(b.notes ?? b.adNotes, 1500);
  const postId = clean(b.postId, 160);

  const errors: Record<string, string> = {};
  if (name.length < 2 && businessName.length < 2) {
    errors.businessName = 'Shënoni emrin ose emrin e biznesit.';
  }
  if (phone.length < 6) {
    errors.phone = 'Shënoni një numër telefoni të vlefshëm.';
  }
  if (email && !AD_EMAIL_RE.test(email)) {
    errors.email = 'Emaili nuk është i vlefshëm.';
  }
  if (destinationUrl) {
    const urlCheck = checkExternalUrlSafety(destinationUrl);
    if (urlCheck.blocked) errors.destinationUrl = urlCheck.reasonSq;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      businessName,
      phone,
      email,
      targetMunicipality,
      packageId,
      packageName,
      packagePrice,
      destinationUrl,
      position,
      notes,
      postId,
    },
  };
}
