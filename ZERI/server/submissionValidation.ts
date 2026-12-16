/**
 * Validation of citizen submissions (news tips, donation applications, poll proposals,
 * health cases, medicine shortages), shared by the server routes and the browser's
 * direct Firestore path.
 *
 * Pure and dependency-free on purpose, so the client bundle can import it: when the
 * /api server is not reachable the page writes to Firestore itself, and the record
 * must then pass exactly the checks the server would have applied. firestore.rules
 * enforces the same bounds on that write.
 */

type Result<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

/** Same as server/contactMessages.ts `clean`: strip control characters, trim, cap. */
const clean = (v: unknown, max: number): string =>
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const BLOCKED_URL_DOMAINS = [
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'cutt.ly',
  'rb.gy',
  'shorturl.at',
  'rebrand.ly',
  'tiny.cc',
] as const;

function validateSafeExternalUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  if (!raw) return { ok: true, url: '' };
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { ok: false, error: 'Lidhja duhet të fillojë me https://' };
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (BLOCKED_URL_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return {
        ok: false,
        error: 'Lidhjet e shkurtuara ose të rreme (p.sh. bit.ly, tinyurl.com, example.com) nuk lejohen.',
      };
    }
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false, error: 'Lidhja duhet të fillojë me https://' };
  }
}

export const TIP_CATEGORIES = ['korrupsion', 'antipropagande', 'politike', 'ekonomi', 'siguri', 'mjedis', 'shoqeri', 'tjera'] as const;

/** The body ceiling is 1 MB, so the embedded media has to leave room for the text. */
export const TIP_MEDIA_MAX_CHARS = 700_000;
export const TIP_MEDIA_MAX_ITEMS = 3;
const MEDIA_DATA_URI = /^data:(image\/(?:jpeg|png|webp)|video\/(?:mp4|webm));base64,[A-Za-z0-9+/=]+$/;

export interface TipInput {
  title: string; body: string; category: string; municipality: string; place: string;
  anonymous: boolean; contactName: string; contactEmail: string; contactPhone: string;
  media: Array<{ type: 'image' | 'video'; url: string }>;
}

export function validateTip(body: unknown): Result<TipInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const title = clean(b.title, 160);
  const text = clean(b.body, 6000);
  const category = clean(b.category, 30);
  const anonymous = b.anonymous === true;
  const contactEmail = anonymous ? '' : clean(b.contactEmail, 160);
  const rawMedia = Array.isArray(b.media) ? b.media : [];
  if (title.length < 8) errors.title = 'Titulli duhet të ketë të paktën 8 shkronja.';
  if (text.length < 40) errors.body = 'Shkruani çfarë dini (të paktën 40 shkronja): kush, çfarë, ku dhe kur.';
  if (!(TIP_CATEGORIES as readonly string[]).includes(category)) errors.category = 'Zgjidhni një kategori.';
  if (contactEmail && !EMAIL_RE.test(contactEmail)) errors.contactEmail = 'Emaili nuk është i vlefshëm.';
  if (rawMedia.length > TIP_MEDIA_MAX_ITEMS) errors.media = `Maksimumi ${TIP_MEDIA_MAX_ITEMS} foto ose video.`;
  const media: TipInput['media'] = [];
  let total = 0;
  for (const item of rawMedia.slice(0, TIP_MEDIA_MAX_ITEMS)) {
    const url = typeof item === 'string' ? item : typeof (item as { url?: unknown })?.url === 'string' ? (item as { url: string }).url : '';
    const match = MEDIA_DATA_URI.exec(url.trim());
    total += url.length;
    if (!match) { errors.media = 'Lejohen vetëm foto JPG, PNG, WebP ose video MP4, WebM.'; break; }
    media.push({ type: match[1].startsWith('video') ? 'video' : 'image', url: url.trim() });
  }
  if (total > TIP_MEDIA_MAX_CHARS) errors.media = 'Fotot dhe videoja janë shumë të mëdha; zvogëloni ose dërgoni më pak.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title, body: text, category, anonymous,
      municipality: clean(b.municipality, 80), place: clean(b.place, 200),
      contactName: anonymous ? '' : clean(b.contactName, 120), contactEmail, contactPhone: anonymous ? '' : clean(b.contactPhone, 40),
      media,
    },
  };
}

export const DONATION_CATEGORIES = ['semundje', 'shtepi', 'ushqim', 'veshmbathje', 'tjera'] as const;
export const DONATION_URGENCIES = ['urgjente', 'mesatare', 'normale'] as const;
export type DonationUrgency = (typeof DONATION_URGENCIES)[number];

/** The JSON body ceiling is 1 MB, so the embedded media has to leave room for the text fields. */
export const DONATION_MEDIA_MAX_CHARS = 880_000;

export interface DonationApplicationInput {
  title: string;
  description: string;
  category: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  donationUrl: string;
  municipality: string;
  urgency: DonationUrgency;
  targetAmountEur: number;
  applicantName: string;
  applicantPhone: string;
  applicantEmail: string;
}

export function validateDonationApplication(body: unknown): Result<DonationApplicationInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const title = clean(b.title, 140);
  const description = clean(b.description, 3000);
  const category = clean(b.category, 20);
  const donationUrlRaw = clean(b.donationUrl, 500);
  const mediaUrl = typeof b.mediaUrl === 'string' ? b.mediaUrl.trim() : '';
  const municipality = clean(b.municipality, 80);
  const urgencyRaw = clean(b.urgency, 20).toLowerCase();
  const applicantName = clean(b.applicantName, 120);
  const applicantPhone = clean(b.applicantPhone, 40);
  const applicantEmail = clean(b.applicantEmail, 120);

  const errors: Record<string, string> = {};
  if (title.length < 5) errors.title = 'Titulli duhet të ketë të paktën 5 shkronja.';
  if (description.length < 20) errors.description = 'Përshkrimi duhet të ketë të paktën 20 shkronja.';
  if (!(DONATION_CATEGORIES as readonly string[]).includes(category)) errors.category = 'Zgjidhni një kategori.';

  let donationUrl = '';
  if (donationUrlRaw) {
    const urlRes = validateSafeExternalUrl(donationUrlRaw);
    if (urlRes.ok === false) errors.donationUrl = urlRes.error;
    else donationUrl = urlRes.url;
  }

  let urgency: DonationUrgency = 'normale';
  if (urgencyRaw) {
    if ((DONATION_URGENCIES as readonly string[]).includes(urgencyRaw)) {
      urgency = urgencyRaw as DonationUrgency;
    } else {
      errors.urgency = 'Urgjenca duhet të jetë urgjente, mesatare ose normale.';
    }
  }

  let targetAmountEur = 0;
  if (b.targetAmountEur !== undefined && b.targetAmountEur !== null && b.targetAmountEur !== '') {
    const parsedAmount = Number(b.targetAmountEur);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0 || parsedAmount > 500_000) {
      errors.targetAmountEur = 'Shuma e synuar duhet të jetë ndërmjet 0 dhe 500,000 EUR.';
    } else {
      targetAmountEur = Math.round(parsedAmount * 100) / 100;
    }
  }

  if (applicantEmail && !EMAIL_RE.test(applicantEmail)) {
    errors.applicantEmail = 'Emaili i kontaktit nuk është i vlefshëm.';
  }

  const media = MEDIA_DATA_URI.exec(mediaUrl);
  if (!media || mediaUrl.length > DONATION_MEDIA_MAX_CHARS) {
    errors.mediaUrl = 'Shtoni një foto (JPG, PNG, WebP) ose video të shkurtër (MP4, WebM) brenda kufirit të madhësisë.';
  }

  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    value: {
      title,
      description,
      category,
      mediaType: media![1].startsWith('video') ? 'video' : 'image',
      mediaUrl,
      donationUrl,
      municipality,
      urgency,
      targetAmountEur,
      applicantName,
      applicantPhone,
      applicantEmail,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Poll Proposals                                                             */
/* -------------------------------------------------------------------------- */

export interface PollProposalInput {
  question: string;
  description: string;
  municipality: string;
  category: string;
  options: string[];
}

export function validatePollProposal(body: unknown): Result<PollProposalInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const question = clean(b.question, 240);
  const description = clean(b.description, 600);
  const municipality = clean(b.municipality, 80);
  const category = clean(b.category, 60);
  const rawOptions = Array.isArray(b.options) ? b.options : [];

  const errors: Record<string, string> = {};
  if (question.length < 12) errors.question = 'Pyetja e sondazhit duhet të ketë të paktën 12 shkronja.';
  if (rawOptions.length < 2 || rawOptions.length > 6) {
    errors.options = 'Sondazhi duhet të ketë nga 2 deri në 6 opsione votimi.';
  }

  const options: string[] = [];
  const seen = new Set<string>();
  for (const item of rawOptions.slice(0, 6)) {
    const text = clean(item, 120);
    if (!text) continue;
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      options.push(text);
    }
  }
  if (!errors.options && options.length < 2) {
    errors.options = 'Shkruani të paktën 2 opsione të ndryshme dhe jo-boshe.';
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { question, description, municipality, category, options } };
}

/* -------------------------------------------------------------------------- */
/* Health Registry Cases & Medicine Shortages                                 */
/* -------------------------------------------------------------------------- */

export interface HealthCaseInput {
  fullName: string;
  age: number;
  gender: string;
  municipality: string;
  neighborhood: string;
  category: string;
  diagnosis: string;
  diagnosedYear: number;
  urgency: string;
  needs: string[];
  description: string;
  contactPhone: string;
  contactName: string;
  isAnonymous: boolean;
  consentToProcessing: boolean;
  supportAmountNeeded: number;
  donationUrl: string;
  imageUrl: string;
  documentType?: 'image' | 'pdf';
  documentName: string;
}

export function validateHealthCase(body: unknown): Result<HealthCaseInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const isAnonymous = b.isAnonymous === true;
  const consentToProcessing = b.consentToProcessing === true;
  const fullName = isAnonymous ? '' : clean(b.fullName, 120);
  const gender = clean(b.gender, 30) || 'Tjetër';
  const municipality = clean(b.municipality, 80);
  const neighborhood = isAnonymous ? '' : clean(b.neighborhood, 120);
  const category = clean(b.category, 100);
  const diagnosis = clean(b.diagnosis, 240);
  const urgency = clean(b.urgency, 40) || 'Mesatare';
  const description = clean(b.description, 2000);
  const contactPhone = isAnonymous ? '' : clean(b.contactPhone, 40);
  const contactName = isAnonymous ? '' : clean(b.contactName, 120);
  const donationUrlRaw = clean(b.donationUrl, 500);
  const imageUrlRaw = clean(b.imageUrl, 500);
  const documentName = clean(b.documentName, 160);
  const documentType: 'image' | 'pdf' | undefined =
    b.documentType === 'pdf' ? 'pdf' : b.documentType === 'image' ? 'image' : undefined;

  const rawNeeds: string[] = Array.isArray(b.needs)
    ? b.needs.map((n) => clean(n, 120)).filter(Boolean).slice(0, 10)
    : typeof b.needsInput === 'string'
      ? b.needsInput.split(',').map((s) => clean(s, 120)).filter(Boolean).slice(0, 10)
      : [];

  const currentYear = new Date().getFullYear();
  const age = b.age !== undefined && b.age !== null && b.age !== '' ? Number(b.age) : 0;
  const diagnosedYear =
    b.diagnosedYear !== undefined && b.diagnosedYear !== null && b.diagnosedYear !== ''
      ? Number(b.diagnosedYear)
      : currentYear;
  const supportAmountNeeded =
    b.supportAmountNeeded !== undefined && b.supportAmountNeeded !== null && b.supportAmountNeeded !== ''
      ? Number(b.supportAmountNeeded)
      : 0;

  const errors: Record<string, string> = {};
  if (!isAnonymous && fullName.length < 2) {
    errors.fullName = 'Shënoni emrin ose zgjidhni regjistrimin anonim.';
  }
  if (!Number.isFinite(age) || age < 0 || age > 120) {
    errors.age = 'Mosha duhet të jetë ndërmjet 0 dhe 120.';
  }
  if (municipality.length < 2) errors.municipality = 'Zgjidhni komunën.';
  if (category.length < 2) errors.category = 'Zgjidhni kategorinë mjekësore.';
  if (diagnosis.length < 3) errors.diagnosis = 'Shënoni diagnozën specifike (të paktën 3 shkronja).';
  if (!Number.isInteger(diagnosedYear) || diagnosedYear < 1900 || diagnosedYear > currentYear + 1) {
    errors.diagnosedYear = 'Viti i diagnostikimit nuk është i vlefshëm.';
  }
  if (!consentToProcessing) {
    errors.consentToProcessing = 'Konfirmoni pëlqimin për përpunimin konfidencial të të dhënave.';
  }
  if (!Number.isFinite(supportAmountNeeded) || supportAmountNeeded < 0 || supportAmountNeeded > 1_000_000) {
    errors.supportAmountNeeded = 'Shuma e kërkuar nuk është e vlefshme.';
  }

  let donationUrl = '';
  if (donationUrlRaw) {
    const urlRes = validateSafeExternalUrl(donationUrlRaw);
    if (urlRes.ok === false) errors.donationUrl = urlRes.error;
    else donationUrl = urlRes.url;
  }

  // Only allow private Storage path (`health/<uid>/<scope>/<file>`) or https URL for medical documents
  let imageUrl = '';
  if (imageUrlRaw) {
    if (/^health\/[A-Za-z0-9_-]{4,128}\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9._-]{3,160}$/.test(imageUrlRaw) && !imageUrlRaw.includes('..')) {
      const callerUid = typeof b.callerUid === 'string' && b.callerUid.trim() ? b.callerUid.trim() : null;
      if (callerUid && !imageUrlRaw.startsWith(`health/${callerUid}/`)) {
        errors.imageUrl = 'Dokumenti shëndetësor nuk i përket sesionit tuaj.';
      } else {
        imageUrl = imageUrlRaw;
      }
    } else if (/^https:\/\//i.test(imageUrlRaw)) {
      const urlRes = validateSafeExternalUrl(imageUrlRaw);
      if (urlRes.ok === false) errors.imageUrl = urlRes.error;
      else imageUrl = urlRes.url;
    } else {
      errors.imageUrl = 'Rruga e dokumentit shëndetësor nuk është e vlefshme.';
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      fullName,
      age: Math.round(age),
      gender,
      municipality,
      neighborhood,
      category,
      diagnosis,
      diagnosedYear,
      urgency,
      needs: rawNeeds,
      description,
      contactPhone,
      contactName,
      isAnonymous,
      consentToProcessing,
      supportAmountNeeded: Math.round(supportAmountNeeded * 100) / 100,
      donationUrl,
      imageUrl,
      ...(documentType ? { documentType } : {}),
      documentName,
    },
  };
}

export const MEDICINE_QUANTITY_STATUSES = [
  'Ka mungesë totale',
  'Sasi e kufizuar',
  'Pjesërisht e disponueshme',
  'E panjohur',
] as const;
export type MedicineQuantityStatus = (typeof MEDICINE_QUANTITY_STATUSES)[number];

export interface MedicineShortageInput {
  medicineName: string;
  dose: string;
  form: string;
  institution: string;
  municipality: string;
  quantityStatus: MedicineQuantityStatus;
  comment: string;
  isAnonymous: boolean;
}

export function validateMedicineShortage(body: unknown): Result<MedicineShortageInput> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const medicineName = clean(b.medicineName, 160);
  const dose = clean(b.dose, 80);
  const form = clean(b.form, 80);
  const institution = clean(b.institution, 160);
  const municipality = clean(b.municipality, 80);
  const quantityRaw = clean(b.quantityStatus, 60);
  const comment = clean(b.comment, 1000);
  const isAnonymous = b.isAnonymous === true;

  const errors: Record<string, string> = {};
  if (medicineName.length < 2) errors.medicineName = 'Shkruani emrin e barit (të paktën 2 shkronja).';
  if (institution.length < 2) errors.institution = 'Shkruani institucionin shëndetësor (p.sh. QKUK, QKMF).';
  if (municipality.length < 2) errors.municipality = 'Zgjidhni komunën.';

  let quantityStatus: MedicineQuantityStatus = 'Ka mungesë totale';
  if (quantityRaw) {
    if ((MEDICINE_QUANTITY_STATUSES as readonly string[]).includes(quantityRaw)) {
      quantityStatus = quantityRaw as MedicineQuantityStatus;
    } else {
      errors.quantityStatus = 'Gjendja e sasisë nuk njihet.';
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      medicineName,
      dose,
      form,
      institution,
      municipality,
      quantityStatus,
      comment,
      isAnonymous,
    },
  };
}
