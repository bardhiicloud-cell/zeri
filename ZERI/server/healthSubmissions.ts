import { randomBytes } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { createIpRateLimiter, getClientIp } from './security';
import { reserveReference } from './trackingIds';
import {
  checkDuplicateAndBurst,
  isHoneypotTripped,
  isTooFastSubmission,
} from './antiSpam';
import { verifySubmissionContent } from './aiContentVerifier';
import {
  validateHealthCase,
  validateMedicineShortage,
  type HealthCaseInput,
  type MedicineShortageInput,
} from './submissionValidation';

export { validateHealthCase, validateMedicineShortage, type HealthCaseInput, type MedicineShortageInput };

export interface HealthSubmissionDeps {
  db: () => Firestore;
  optionalUid?: (req: Request) => Promise<string | null>;
  caseLimiter?: RequestHandler;
  shortageLimiter?: RequestHandler;
  enforceDuplicateCheck?: boolean;
}

export function registerHealthSubmissionRoutes(app: Express, deps: HealthSubmissionDeps): void {
  const caseLimiter = deps.caseLimiter ?? createIpRateLimiter({
    windowMs: 60 * 60_000,
    max: 6,
    floodFactor: 2,
    banMs: 60 * 60_000,
    message: 'Keni regjistruar shumë raste shëndetësore brenda një ore. Provoni përsëri më vonë.',
    code: 'HEALTH_CASE_RATE_LIMIT',
  });

  const shortageLimiter = deps.shortageLimiter ?? createIpRateLimiter({
    windowMs: 60 * 60_000,
    max: 10,
    floodFactor: 2,
    banMs: 30 * 60_000,
    message: 'Keni dërguar shumë raportime për mungesë barnash. Provoni përsëri më vonë.',
    code: 'MEDICINE_SHORTAGE_RATE_LIMIT',
  });

  /**
   * 1. POST /api/v1/public/health-cases
   *    Registers a confidential health case with PII-safe AI verification and `HC-` Track ID.
   */
  app.post('/api/v1/public/health-cases', caseLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) {
      return res.status(202).json({ ok: true, id: 'ok', trackingId: 'OK', reference: 'OK' });
    }
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validateHealthCase(req.body);
    if (parsed.ok === false) {
      return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });
    }
    const v = parsed.value;

    const runDup = !deps.caseLimiter || deps.enforceDuplicateCheck === true;
    if (runDup) {
      const dup = checkDuplicateAndBurst({
        scope: 'health_case',
        identityKey: getClientIp(req),
        text: `${v.category}|${v.municipality}|${v.diagnosis}|${v.description}`,
        duplicateWindowMs: 15 * 60_000,
        maxBurst: 3,
        burstWindowMs: 10 * 60_000,
      });
      if (dup.ok === false) {
        return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
      }
    }

    // STRICT PII REDACTION: Only category, diagnosis, description, needs & optional donationUrl are verified.
    // Patient fullName, contactName, contactPhone, and neighborhood are NEVER sent to AI.
    const ai = await verifySubmissionContent({
      flow: 'health_case',
      title: v.diagnosis,
      body: v.description,
      extraFields: {
        category: v.category,
        diagnosis: v.diagnosis,
        needs: v.needs,
        donationUrl: v.donationUrl,
      },
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    try {
      const uid = deps.optionalUid ? await deps.optionalUid(req).catch(() => null) : null;
      const db = deps.db();
      const trackingId = await reserveReference(db, {
        prefix: 'HC',
        kind: 'healthRegistry',
        ownerUid: uid,
        randomBytes,
      });
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const ref = db.collection('healthRegistry').doc();

      const aiVerification = {
        score: ai.score,
        verdict: ai.verdict,
        flags: ai.flags,
        degraded: Boolean(ai.degraded),
      };

      const docData: Record<string, unknown> = {
        trackingId,
        reference: trackingId,
        status: 'pending',
        authorId: uid,
        fullName: v.isAnonymous ? '' : v.fullName,
        age: v.age,
        gender: v.gender,
        municipality: v.municipality,
        neighborhood: v.isAnonymous ? '' : v.neighborhood,
        category: v.category,
        diagnosis: v.diagnosis,
        diagnosedYear: v.diagnosedYear,
        urgency: v.urgency,
        needs: v.needs,
        description: v.description,
        contactPhone: v.isAnonymous ? '' : v.contactPhone,
        contactName: v.isAnonymous ? '' : v.contactName,
        isAnonymous: v.isAnonymous,
        consentToProcessing: v.consentToProcessing,
        contactVisibility: 'admin_only',
        hospitalPrivacyNotice: v.isAnonymous
          ? 'RAST ANONIM: Nuk është mbledhur emër ose kontakt. Të dhënat shëndetësore janë konfidenciale dhe të qasshme vetëm për stafin e autorizuar.'
          : 'Kontakti i pacientit është i qasshëm vetëm për administratorët e autorizuar; nuk publikohet në platformë.',
        supportAmountNeeded: v.supportAmountNeeded,
        supportAmountRaised: 0,
        ...(v.donationUrl ? { donationUrl: v.donationUrl } : {}),
        ...(v.imageUrl ? {
          imageUrl: v.imageUrl,
          ...(v.documentType ? { documentType: v.documentType } : {}),
          ...(v.documentName ? { documentName: v.documentName } : {}),
        } : {}),
        aiVerification,
        expiresAt,
        createdAt: nowIso,
        createdAtServer: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await ref.set(docData);
      return res.status(201).json({
        ok: true,
        id: ref.id,
        trackingId,
        reference: trackingId,
        status: 'pending',
        aiVerification,
      });
    } catch (error: unknown) {
      console.error('[healthRegistry] store failed:', (error as Error)?.message);
      return res.status(500).json({ error: 'Rasti shëndetësor nuk u ruajt. Provoni përsëri.', code: 'STORE_FAILED' });
    }
  });

  /**
   * 2. POST /api/v1/public/medicine-shortages
   *    Reports a medicine shortage in a Kosovo health facility for staff verification.
   */
  app.post('/api/v1/public/medicine-shortages', shortageLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isHoneypotTripped(req.body)) {
      return res.status(202).json({ ok: true, id: 'ok', trackingId: 'OK', reference: 'OK' });
    }
    if (isTooFastSubmission(req.body)) {
      return res.status(400).json({ error: 'Dërgesa u krye shumë shpejt. Provoni përsëri.', code: 'TOO_FAST' });
    }

    const parsed = validateMedicineShortage(req.body);
    if (parsed.ok === false) {
      return res.status(400).json({ error: 'Kontrolloni fushat e shënuara.', code: 'VALIDATION', fields: parsed.errors });
    }
    const v = parsed.value;

    const runDup = !deps.shortageLimiter || deps.enforceDuplicateCheck === true;
    if (runDup) {
      const dup = checkDuplicateAndBurst({
        scope: 'medicine_shortage',
        identityKey: getClientIp(req),
        text: `${v.medicineName}|${v.dose}|${v.institution}|${v.municipality}|${v.comment}`,
        duplicateWindowMs: 10 * 60_000,
        maxBurst: 5,
        burstWindowMs: 10 * 60_000,
      });
      if (dup.ok === false) {
        return res.status(dup.status).json({ error: dup.reasonSq, code: dup.code });
      }
    }

    const ai = await verifySubmissionContent({
      flow: 'medicine_shortage',
      title: v.medicineName,
      body: v.comment,
      municipality: v.municipality,
      extraFields: {
        medicineName: v.medicineName,
        dose: v.dose,
        form: v.form,
        institution: v.institution,
        quantityStatus: v.quantityStatus,
      },
    });
    if (!ai.approved) {
      return res.status(400).json({ error: ai.reasonSq, code: 'AI_CONTENT_REJECTED', flags: ai.flags });
    }

    try {
      const uid = deps.optionalUid ? await deps.optionalUid(req).catch(() => null) : null;
      const db = deps.db();
      const reference = await reserveReference(db, {
        prefix: 'SH',
        kind: 'medicineShortages',
        ownerUid: uid,
        randomBytes,
      });
      const nowIso = new Date().toISOString();
      const ref = db.collection('medicineShortages').doc();

      const aiVerification = {
        score: ai.score,
        verdict: ai.verdict,
        flags: ai.flags,
        degraded: Boolean(ai.degraded),
      };

      await ref.set({
        ...v,
        reference,
        status: 'pending',
        authorId: uid,
        reportedDate: nowIso,
        createdAt: nowIso,
        createdAtServer: FieldValue.serverTimestamp(),
        aiVerification,
      });

      return res.status(201).json({
        ok: true,
        id: ref.id,
        reference,
        status: 'pending',
        aiVerification,
      });
    } catch (error: unknown) {
      console.error('[medicineShortages] store failed:', (error as Error)?.message);
      return res.status(500).json({ error: 'Raportimi i mungesës nuk u ruajt. Provoni përsëri.', code: 'STORE_FAILED' });
    }
  });
}
