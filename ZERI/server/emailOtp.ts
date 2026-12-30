import crypto from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { isEmailAddress, type Mailer } from './mailer';

const OTP_COLLECTION = 'email_otp_codes';
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
const RESET_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_ATTEMPTS = 5;

const resetCooldownMap = new Map<string, number>();

function hashCode(uid: string, code: string): string {
  return crypto.createHash('sha256').update(`${uid}:${code}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type MailLang = 'sq' | 'en' | 'de' | 'sr';

function normalizeMailLang(raw?: unknown): MailLang {
  const s = String(raw ?? 'sq').toLowerCase().slice(0, 2);
  if (s === 'en' || s === 'de' || s === 'sr') return s;
  return 'sq';
}

const RESET_COPY: Record<
  MailLang,
  {
    subject: string;
    eyebrow: string;
    heading: string;
    intro: string;
    cta: string;
    expire: string;
    ignore: string;
    fallbackLabel: string;
  }
> = {
  sq: {
    subject: 'Zëri i Qytetarëve — Rivendosja e Fjalëkalimit',
    eyebrow: 'SIGURIA E LLOGARISË · ZËRI I QYTETARËVE',
    heading: 'Rivendosni fjalëkalimin tuaj',
    intro: 'Kemi pranuar një kërkesë për të vendosur një fjalëkalim të ri për llogarinë tuaj zyrtare në Zëri i Qytetarëve (zeriqytetarve.com).',
    cta: 'Vendos Fjalëkalimin e Ri →',
    expire: 'Kjo lidhje e sigurt është e vlefshme për 1 orë dhe mund të përdoret vetëm një herë.',
    ignore: 'Nëse nuk e keni kërkuar ju këtë ndryshim, injorojeni këtë email — llogaria juaj mbetet 100% e sigurt.',
    fallbackLabel: 'Nëse butoni nuk hapet, kopjoni këtë lidhje në shfletues:',
  },
  en: {
    subject: 'Zëri i Qytetarëve — Password Reset Request',
    eyebrow: 'ACCOUNT SECURITY · ZËRI I QYTETARËVE',
    heading: 'Reset your password',
    intro: 'We received a request to set a new password for your official Zëri i Qytetarëve account (zeriqytetarve.com).',
    cta: 'Set New Password →',
    expire: 'This secure link is valid for 1 hour and can only be used once.',
    ignore: 'If you did not request this change, you can safely ignore this email — your account remains secure.',
    fallbackLabel: 'If the button does not open, copy this link into your browser:',
  },
  de: {
    subject: 'Zëri i Qytetarëve — Passwort zurücksetzen',
    eyebrow: 'KONTOSICHERHEIT · ZËRI I QYTETARËVE',
    heading: 'Passwort zurücksetzen',
    intro: 'Wir haben eine Anfrage erhalten, ein neues Passwort für Ihr offizielles Zëri i Qytetarëve-Konto (zeriqytetarve.com) festzulegen.',
    cta: 'Neues Passwort festlegen →',
    expire: 'Dieser sichere Link ist 1 Stunde lang gültig und kann nur einmal verwendet werden.',
    ignore: 'Wenn Sie diese Änderung nicht angefordert haben, können Sie diese E-Mail ignorieren — Ihr Konto bleibt geschützt.',
    fallbackLabel: 'Falls der Button nicht funktioniert, kopieren Sie diesen Link in Ihren Browser:',
  },
  sr: {
    subject: 'Zëri i Qytetarëve — Resetovanje lozinke',
    eyebrow: 'BEZBEDNOST NALOGA · ZËRI I QYTETARËVE',
    heading: 'Resetujte svoju lozinku',
    intro: 'Primili smo zahtev za postavljanje nove lozinke za vaš zvanični Zëri i Qytetarëve nalog (zeriqytetarve.com).',
    cta: 'Postavi novu lozinku →',
    expire: 'Ovaj bezbedni link važi 1 sat i može se iskoristiti samo jednom.',
    ignore: 'Ako niste tražili ovu promenu, slobodno ignorišite ovaj email — vaš nalog ostaje potpuno bezbedan.',
    fallbackLabel: 'Ako dugme ne radi, kopirajte ovaj link u pregledač:',
  },
};

function buildBrandedEmailHtml(opts: {
  eyebrow: string;
  heading: string;
  intro: string;
  ctaLabel?: string;
  ctaUrl?: string;
  otpCode?: string;
  expireNote: string;
  ignoreNote: string;
  fallbackLabel?: string;
}): string {
  const safeUrl = opts.ctaUrl ? escapeHtml(opts.ctaUrl) : '';
  return `<!DOCTYPE html>
<html lang="sq">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6fb;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 16px 40px rgba(15,23,42,0.08);">
          <!-- Branded Navy Header with Zëri Emblem -->
          <tr>
            <td style="background:linear-gradient(135deg,#050f24 0%,#0b2554 55%,#14408a 100%);padding:28px 32px;text-align:left;">
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="width:44px;height:44px;border-radius:12px;background:#2563eb;text-align:center;vertical-align:middle;font-weight:900;font-size:18px;color:#ffffff;letter-spacing:-0.5px;">
                    ZQ
                  </td>
                  <td style="padding-left:14px;">
                    <div style="font-size:18px;font-weight:900;color:#ffffff;letter-spacing:-0.3px;">Zëri i Qytetarëve</div>
                    <div style="font-size:11px;font-weight:700;color:#93c5fd;text-transform:uppercase;letter-spacing:1.4px;">Republika e Kosovës · 38 Komuna</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px;">
              <div style="font-size:11px;font-weight:800;color:#2563eb;letter-spacing:1.2px;text-transform:uppercase;">${escapeHtml(opts.eyebrow)}</div>
              <h1 style="margin:10px 0 12px;font-size:24px;line-height:1.25;font-weight:900;color:#0f172a;">${escapeHtml(opts.heading)}</h1>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#334155;">${escapeHtml(opts.intro)}</p>

              ${
                opts.otpCode
                  ? `<div style="margin:24px 0;padding:20px;background:#f8fafc;border:2px dashed #cbd5e1;border-radius:16px;text-align:center;">
                      <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:1.4px;color:#64748b;margin-bottom:8px;">KODI I VERIFIKIMIT</div>
                      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:34px;font-weight:900;letter-spacing:8px;color:#0f172a;">${escapeHtml(opts.otpCode)}</div>
                    </div>`
                  : ''
              }

              ${
                opts.ctaUrl && opts.ctaLabel
                  ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 24px;">
                      <tr>
                        <td style="border-radius:14px;background:#2563eb;">
                          <a href="${safeUrl}" target="_blank" rel="noreferrer" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:14px;">
                            ${escapeHtml(opts.ctaLabel)}
                          </a>
                        </td>
                      </tr>
                    </table>`
                  : ''
              }

              <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#475569;">${escapeHtml(opts.expireNote)}</p>
              <p style="margin:0 0 20px;font-size:13px;line-height:1.6;color:#64748b;">${escapeHtml(opts.ignoreNote)}</p>

              ${
                opts.ctaUrl && opts.fallbackLabel
                  ? `<div style="padding:14px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;font-size:11px;color:#64748b;word-break:break-all;">
                      <div style="font-weight:700;margin-bottom:4px;color:#475569;">${escapeHtml(opts.fallbackLabel)}</div>
                      <a href="${safeUrl}" style="color:#2563eb;text-decoration:none;">${safeUrl}</a>
                    </div>`
                  : ''
              }
            </td>
          </tr>

          <!-- Multilingual Trust Footer (SQ · EN · DE · SR) -->
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 32px;font-size:11px;line-height:1.6;color:#64748b;">
              <div style="font-weight:800;color:#0f172a;margin-bottom:6px;">Zëri i Qytetarëve · zeriqytetarve.com</div>
              <div><strong>SQ:</strong> Platforma zyrtare qytetare e Republikës së Kosovës.</div>
              <div><strong>EN:</strong> Official civic platform of the Republic of Kosovo.</div>
              <div><strong>DE:</strong> Offizielle Bürgerplattform der Republik Kosovo.</div>
              <div><strong>SR:</strong> Zvanična građanska platforma Republike Kosovo.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export interface EmailOtpDeps {
  db: () => Firestore;
  requireAuth: RequestHandler;
  mailer: Mailer;
  markEmailVerified: (uid: string) => Promise<void>;
  generatePasswordResetLink?: (email: string, continueUrl: string) => Promise<string>;
}

/**
 * Branded Zëri i Qytetarëve authentication email routes:
 *   POST /api/v1/auth/send-otp               — 6-digit verification code (branded HTML)
 *   POST /api/v1/auth/verify-otp             — checks 6-digit code & verifies email
 *   POST /api/v1/auth/request-password-reset — sends branded 4-language HTML reset-password email
 */
export function registerEmailOtpRoutes(app: Express, deps: EmailOtpDeps): void {
  app.post('/api/v1/auth/request-password-reset', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { email?: string; lang?: string };
      const email = String(body.email ?? '').trim().toLowerCase();
      if (!isEmailAddress(email)) {
        return res.status(400).json({ error: 'Adresa e email-it nuk është e vlefshme.' });
      }

      const lastSent = resetCooldownMap.get(email) ?? 0;
      if (Date.now() - lastSent < RESET_COOLDOWN_MS) {
        const waitSec = Math.ceil((RESET_COOLDOWN_MS - (Date.now() - lastSent)) / 1000);
        return res.status(429).json({ error: `Prisni ${waitSec} sekonda para se të kërkoni sërish lidhjen.` });
      }

      // If custom branded mailer or Firebase Admin link generator isn't configured (e.g. local dev),
      // tell the client cleanly so it uses Firebase client SDK seamlessly.
      if (!deps.mailer.configured || !deps.generatePasswordResetLink) {
        return res.json({ ok: false, fallbackToClient: true });
      }

      const lang = normalizeMailLang(body.lang);
      const copy = RESET_COPY[lang];
      const appBase = (process.env.PUBLIC_APP_URL || 'https://zeriqytetarve.com').replace(/\/+$/, '');
      const continueUrl = `${appBase}/login`;

      let resetLink = '';
      try {
        const firebaseLink = await deps.generatePasswordResetLink(email, continueUrl);
        // Rewrite Firebase's generic action URL directly to our own branded /auth/action page
        try {
          const parsed = new URL(firebaseLink);
          const oobCode = parsed.searchParams.get('oobCode');
          resetLink = oobCode
            ? `${appBase}/auth/action?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`
            : firebaseLink;
        } catch {
          resetLink = firebaseLink;
        }
      } catch (err: any) {
        const code = String(err?.code ?? '');
        if (code === 'auth/user-not-found') {
          // Do not leak whether an email exists
          resetCooldownMap.set(email, Date.now());
          return res.json({ ok: true, sentViaBrandMail: true });
        }
        return res.json({ ok: false, fallbackToClient: true });
      }

      const html = buildBrandedEmailHtml({
        eyebrow: copy.eyebrow,
        heading: copy.heading,
        intro: copy.intro,
        ctaLabel: copy.cta,
        ctaUrl: resetLink,
        expireNote: copy.expire,
        ignoreNote: copy.ignore,
        fallbackLabel: copy.fallbackLabel,
      });

      const mailRes = await deps.mailer.send({
        to: email,
        subject: copy.subject,
        text: `${copy.heading}\n\n${copy.intro}\n\n${copy.cta} ${resetLink}\n\n${copy.expire}\n${copy.ignore}\n\n— Zëri i Qytetarëve · zeriqytetarve.com`,
        html,
      });

      if (!mailRes.ok) {
        return res.json({ ok: false, fallbackToClient: true });
      }

      resetCooldownMap.set(email, Date.now());
      return res.json({ ok: true, sentViaBrandMail: true });
    } catch (err) {
      console.error('[AUTH_RESET] request-password-reset failed:', (err as Error)?.message || err);
      return res.json({ ok: false, fallbackToClient: true });
    }
  });

  app.post('/api/v1/auth/send-otp', deps.requireAuth, async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { user?: { uid?: string; email?: string } }).user;
      const uid = authUser?.uid;
      const email = String(authUser?.email || (req.body as { email?: string })?.email || '').trim();
      if (!uid || !isEmailAddress(email)) {
        return res.status(400).json({ error: 'Adresa e email-it nuk është e vlefshme.' });
      }

      const ref = deps.db().collection(OTP_COLLECTION).doc(uid);
      const existing = await ref.get();
      if (existing.exists) {
        const prev = existing.data() as { lastSentAt?: number } | undefined;
        if (prev?.lastSentAt && Date.now() - prev.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (Date.now() - prev.lastSentAt)) / 1000);
          return res.status(429).json({ error: `Prisni ${waitSec} sekonda para se të ridërgoni kodin.` });
        }
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const now = Date.now();
      await ref.set({
        uid,
        email,
        codeHash: hashCode(uid, code),
        attempts: 0,
        lastSentAt: now,
        expiresAt: now + OTP_TTL_MS,
      });

      let sentViaMail = false;
      if (deps.mailer.configured) {
        const html = buildBrandedEmailHtml({
          eyebrow: 'VERIFIKIMI I LLOGARISË · ZËRI I QYTETARËVE',
          heading: 'Kodi juaj i verifikimit',
          intro: 'Shkruani kodin 6-shifror më poshtë në faqen e regjistrimit për ta aktivizuar automatikisht llogarinë tuaj në Zëri i Qytetarëve.',
          otpCode: code,
          expireNote: 'Kodi është i vlefshëm për 10 minuta.',
          ignoreNote: 'Nëse nuk e keni kërkuar ju këtë regjistrim, injorojeni këtë mesazh.',
        });

        const result = await deps.mailer.send({
          to: email,
          subject: `${code} — Kodi i verifikimit në Zëri i Qytetarëve`,
          text: [
            'Përshëndetje,',
            '',
            `Kodi juaj 6-shifror për verifikimin e llogarisë në Zëri i Qytetarëve është: ${code}`,
            '',
            'Shkruajeni këtë kod në faqen e regjistrimit dhe llogaria juaj aktivizohet automatikisht.',
            'Kodi është i vlefshëm për 10 minuta.',
            '',
            'Nëse nuk e keni kërkuar ju këtë regjistrim, injorojeni këtë mesazh.',
            '— Zëri i Qytetarëve · Republika e Kosovës',
          ].join('\n'),
          html,
        });
        sentViaMail = result.ok;
      }

      return res.json({
        ok: true,
        sentViaMail,
        expiresInSec: Math.round(OTP_TTL_MS / 1000),
      });
    } catch (err) {
      console.error('[EMAIL_OTP] send-otp failed:', (err as Error)?.message || err);
      return res.status(500).json({ error: 'Nuk u arrit dërgimi i kodit. Provoni përsëri.' });
    }
  });

  app.post('/api/v1/auth/verify-otp', deps.requireAuth, async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { user?: { uid?: string } }).user;
      const uid = authUser?.uid;
      const rawCode = String((req.body as { code?: string })?.code || '').replace(/\D/g, '');
      if (!uid || rawCode.length !== 6) {
        return res.status(400).json({ error: 'Shkruani kodin e saktë 6-shifror.' });
      }

      const ref = deps.db().collection(OTP_COLLECTION).doc(uid);
      const snap = await ref.get();
      if (!snap.exists) {
        return res.status(400).json({ error: 'Kodi nuk u gjet ose ka skaduar. Kërkoni një kod të ri.' });
      }

      const data = snap.data() as { codeHash: string; attempts: number; expiresAt: number };
      if (Date.now() > data.expiresAt) {
        await ref.delete().catch(() => {});
        return res.status(400).json({ error: 'Kodi ka skaduar. Klikoni "Ridërgo kodin".' });
      }
      if ((data.attempts || 0) >= MAX_ATTEMPTS) {
        await ref.delete().catch(() => {});
        return res.status(429).json({ error: 'Shumë tentativa të gabuara. Kërkoni një kod të ri.' });
      }

      const expected = data.codeHash;
      const actual = hashCode(uid, rawCode);
      if (!safeEqualHex(expected, actual)) {
        await ref.update({ attempts: (data.attempts || 0) + 1 }).catch(() => {});
        return res.status(400).json({ error: 'Kodi është i pasaktë. Kontrolloni email-in dhe provoni përsëri.' });
      }

      await deps.markEmailVerified(uid);
      await deps.db().collection('users').doc(uid).set(
        { emailVerified: true, emailVerifiedAt: new Date().toISOString() },
        { merge: true },
      ).catch(() => {});
      await ref.delete().catch(() => {});

      return res.json({ ok: true, verified: true });
    } catch (err) {
      console.error('[EMAIL_OTP] verify-otp failed:', (err as Error)?.message || err);
      return res.status(500).json({ error: 'Verifikimi i kodit dështoi. Provoni përsëri.' });
    }
  });
}
