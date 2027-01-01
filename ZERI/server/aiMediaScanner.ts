import type { Express, Request, RequestHandler, Response } from 'express';
import { Type } from '@google/genai';
import { createIpRateLimiter } from './security';
import { normalizeTrackingId, TRACKING_ID_PATTERN } from './trackView';

/**
 * Super-Intelligent Gemini AI Media, Video, Document & Track-ID Forensic Scanner.
 *
 * Responsibilities:
 *  1. Inspects citizen report photos, video keyframes, and document photos with Gemini Vision.
 *  2. Blocks and deletes AI-generated / synthetic images (Midjourney, DALL-E, Stable Diffusion, deepfakes).
 *  3. Differentiates between live Camera captures (`camera`) and Gallery uploads (`gallery`):
 *     - Gallery uploads are allowed when they are genuine photos from Kosovo,
 *       but scrutinized strictly to block downloaded photos from foreign countries
 *       (e.g., China, India, USA, Russia) or stock websites (Shutterstock, Getty, Google Images).
 *  4. Enforces Kosovo legal compliance (Law No. 06/L-082 on Personal Data Protection,
 *     prohibition of NSFW, violence, hate speech, defamation, or exposed private IDs/bank cards).
 *  5. Scans photos/screenshots/documents on `/trackid` to extract Track IDs (`ZQ-`, `LJ-`, `DN-`, `HC-`)
 *     while verifying legal compliance of the uploaded image.
 */

import {
  evaluateFileMetadataHeuristics,
  type CaptureSource,
  type FileMetaInput,
  type HeuristicEvaluation,
  type MediaVerificationFlow,
  type MediaVerificationResult,
  type RejectionCode,
  type ScannedMediaType,
} from './mediaHeuristics';

export {
  evaluateFileMetadataHeuristics,
  type CaptureSource,
  type FileMetaInput,
  type HeuristicEvaluation,
  type MediaVerificationFlow,
  type MediaVerificationResult,
  type RejectionCode,
  type ScannedMediaType,
};

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const SECTOR_CATEGORIES = [
  'Komuna - Drejtoria e Infrastrukturës (Rrugë lokale, Gropa, Asfaltim në qytet/fshat)',
  'Ministria e Infrastrukturës (Rrugë magjistrale, Autostrada, Rrugë rajonale)',
  'Komuna - Parkingjet dhe Qarkullimi (Parkim ilegal, Zona blu, Sinjalizim)',
  'Komuna - QKMF / Ambulancat lokale (Shëndetësia primare)',
  'Ministria e Shëndetësisë / SHSKUK (QKUK, Spitalet Rajonale)',
  'Komuna - Drejtoria e Arsimit (Kopshte, Shkolla fillore dhe të mesme)',
  'Ministria e Arsimit, Shkencës dhe Teknologjisë (Universitetet, Kurrikulat)',
  'Ujësjellësi Rajonal - KRU (Mungesë uji, Gyp i pëlcitur, Faturim)',
  'Komuna - Kanalizimi lokal dhe Ujërat e zeza (Zgjerim rrjeti, Bllokim i madh)',
  'KEDS / KESCO (Ndërprerje e rrymës, Kabllo e rrezikshme, Fatura)',
  'Komuna - Ndriçimi Publik (Llamba të djegura në rrugë, Errësirë)',
  "Kompania 'Pastrimi' (Vonesa në mbledhjen e bërllokut/mbeturinave)",
  'Komuna - Deponi Ilegale, Ndotje e natyrës, dhe Mjedisi',
  'Policia e Kosovës / Siguria Publike (Krim, Aksident, Prishje e rendit)',
  'Inspekcioni Komunal (Zhurmë në lokale, Tregje, Ndërtime pa leje)',
  'Zjarrfikësit dhe Shpëtimi',
  'Komuna - Mbrojtja Civile (Përmbytje, Rrëshqitje dheu, Dëbora)',
  'Komuna - Qentë endacakë & Kafshët e rrezikshme',
  'Komuna - Transporti Publik (Urbanët, Stacionet, Vonesat)',
  'Komuna - Parqet, Hapësirat e gjelbra, Drunjtë (Mirëmbajtja)',
  'Komuna - Drejtoria e Urbanizmit (Leje ndërtimi, Plan rregullues, Zonim)',
];

/**
 * Normalizes the raw JSON response from Gemini Vision into a strict, deterministic decision.
 */
export function normalizeScannerVerdict(
  raw: Record<string, unknown> | null | undefined,
  captureSource: CaptureSource,
  heuristics: HeuristicEvaluation,
): MediaVerificationResult {
  if (heuristics.immediateReject) {
    return {
      approved: false,
      shouldDelete: true,
      verdict: 'rejected',
      rejectionCode: heuristics.rejectionCode,
      isAiGenerated: heuristics.rejectionCode === 'AI_GENERATED',
      isForeignOrStock: heuristics.rejectionCode === 'FOREIGN_LOCATION' || heuristics.rejectionCode === 'STOCK_OR_SCREENSHOT',
      isLegallyCompliant: heuristics.rejectionCode !== 'ILLEGAL_CONTENT' && heuristics.rejectionCode !== 'PRIVACY_VIOLATION',
      isRelevantCivicIssue: false,
      authenticityScore: 0,
      captureSource,
      detectedCountryOrContext: 'Refuzuar nga filtri forenzik',
      reasonSq: heuristics.reasonSq,
      forensicsSummary: heuristics.reasonSq,
    };
  }

  const isAiGenerated = raw?.isAiGenerated === true;
  const isForeignOrStock = raw?.isForeignOrStock === true;
  const isLegallyCompliant = raw?.isLegallyCompliant !== false;
  const isRelevantCivicIssue = raw?.isRelevantCivicIssue !== false;
  const rawScore = Number(raw?.authenticityScore);
  // Gallery uploads require a slightly higher authenticity threshold than live camera captures
  const minThreshold = captureSource === 'gallery' ? 50 : 40;
  const authenticityScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 80;

  let rejectionCode: RejectionCode = 'NONE';
  if (isAiGenerated) {
    rejectionCode = 'AI_GENERATED';
  } else if (!isLegallyCompliant) {
    rejectionCode = String(raw?.rejectionCode) === 'PRIVACY_VIOLATION' ? 'PRIVACY_VIOLATION' : 'ILLEGAL_CONTENT';
  } else if (isForeignOrStock) {
    rejectionCode = String(raw?.rejectionCode) === 'STOCK_OR_SCREENSHOT' ? 'STOCK_OR_SCREENSHOT' : 'FOREIGN_LOCATION';
  } else if (!isRelevantCivicIssue || authenticityScore < minThreshold) {
    const code = String(raw?.rejectionCode ?? '');
    if (
      code === 'AI_GENERATED' ||
      code === 'FOREIGN_LOCATION' ||
      code === 'STOCK_OR_SCREENSHOT' ||
      code === 'ILLEGAL_CONTENT' ||
      code === 'PRIVACY_VIOLATION' ||
      code === 'IRRELEVANT_OR_FAKE'
    ) {
      rejectionCode = code;
    } else {
      rejectionCode = 'IRRELEVANT_OR_FAKE';
    }
  }

  const approved =
    rejectionCode === 'NONE' &&
    !isAiGenerated &&
    !isForeignOrStock &&
    isLegallyCompliant &&
    isRelevantCivicIssue &&
    authenticityScore >= minThreshold;

  const defaultRejectionReasons: Record<RejectionCode, string> = {
    NONE: 'Dëshmia u verifikua me sukses nga Gemini AI.',
    AI_GENERATED: 'Fotoja/videoja u fshi automatikisht: U detektua si e gjeneruar ose e manipuluar me Inteligjencë Artificiale (AI). Lejohen vetëm pamje reale.',
    FOREIGN_LOCATION: 'Fotoja/videoja u fshi automatikisht: Pamja tregon shenja të qarta se është nga një shtet tjetër jashtë Kosovës (p.sh. mbishkrime të huaja, targa ose infrastrukturë e huaj).',
    STOCK_OR_SCREENSHOT: 'Fotoja/videoja u fshi automatikisht: Duket e shkarkuar nga interneti, rrjete sociale ose faqe Stock Photo. Ngarkoni vetëm foto reale të problemit në Kosovë.',
    ILLEGAL_CONTENT: 'Skedari u fshi automatikisht: Përmbajtja bie ndesh me ligjet në fuqi dhe rregullat e sigurisë publike.',
    PRIVACY_VIOLATION: 'Skedari u fshi automatikisht: Ekspozon të dhëna personale të ndjeshme (dokument identiteti privat, kartelë bankare ose fytyra private) në kundërshtim me Ligjin Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale.',
    IRRELEVANT_OR_FAKE: 'Skedari u fshi automatikisht: Nuk paraqet një problem real qytetar/komunal ose dokument të vlefshëm për raportim.',
  };

  const reasonSq = typeof raw?.reasonSq === 'string' && raw.reasonSq.trim().length > 5
    ? raw.reasonSq.trim()
    : defaultRejectionReasons[rejectionCode];

  const urgencyRaw = String(raw?.suggestedUrgency ?? 'Mesatare');
  const suggestedUrgency: 'E ulët' | 'Mesatare' | 'E lartë' | 'Kritike' =
    urgencyRaw === 'E ulët' || urgencyRaw === 'Mesatare' || urgencyRaw === 'E lartë' || urgencyRaw === 'Kritike'
      ? urgencyRaw
      : 'Mesatare';

  return {
    approved,
    shouldDelete: !approved,
    verdict: approved ? 'approved' : 'rejected',
    rejectionCode,
    isAiGenerated,
    isForeignOrStock,
    isLegallyCompliant,
    isRelevantCivicIssue,
    authenticityScore,
    captureSource,
    detectedCountryOrContext: typeof raw?.detectedCountryOrContext === 'string' && raw.detectedCountryOrContext.trim()
      ? raw.detectedCountryOrContext.trim()
      : (approved ? 'Kosovë' : 'E pavlefshme'),
    reasonSq,
    forensicsSummary: typeof raw?.forensicsSummary === 'string' && raw.forensicsSummary.trim()
      ? raw.forensicsSummary.trim()
      : reasonSq,
    suggestedTitle: typeof raw?.suggestedTitle === 'string' ? raw.suggestedTitle.trim() : undefined,
    suggestedDescription: typeof raw?.suggestedDescription === 'string' ? raw.suggestedDescription.trim() : undefined,
    suggestedCategory: typeof raw?.suggestedCategory === 'string' ? raw.suggestedCategory.trim() : undefined,
    suggestedTopicId: typeof raw?.suggestedTopicId === 'string' ? raw.suggestedTopicId.trim() : undefined,
    suggestedUrgency,
  };
}

const SECTOR_TRACK_REGEX = /\b(?:ZQ|LJ|DN|HC)-[A-Z0-9]{4,14}(?:-[A-Z0-9]{2,12})?\b/gi;

/**
 * Extracts valid platform Track IDs (`ZQ-...`, `LJ-...`, `DN-...`, `HC-...`) from OCR text.
 */
export function extractTrackingIdsFromText(text: string): string[] {
  if (!text || typeof text !== 'string') return [];
  const matches = text.toUpperCase().match(SECTOR_TRACK_REGEX) ?? [];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const normalized = normalizeTrackingId(m);
    if (!normalized || seen.has(normalized)) continue;
    if (
      /^(LJ|DN|HC)-[A-Z0-9]{4,12}(-[A-Z0-9]{2,8})?$/.test(normalized) ||
      TRACKING_ID_PATTERN.test(normalized)
    ) {
      seen.add(normalized);
      valid.push(normalized);
    }
  }
  return valid;
}

export interface AiScannerDeps {
  generateContent: (options: {
    contents: unknown;
    config?: unknown;
    defaultModel?: string;
    fallbackModels?: string[];
  }) => Promise<{ text?: string; degraded?: boolean }>;
  optionalAuth?: RequestHandler;
  limiter?: RequestHandler;
}

const ALLOWED_MEDIA_FLOWS = new Set<MediaVerificationFlow>([
  'report',
  'donation',
  'news_tip',
  'forum',
  'health_doc',
]);

function resolveMediaFlow(raw: unknown): MediaVerificationFlow {
  if (typeof raw === 'string' && ALLOWED_MEDIA_FLOWS.has(raw as MediaVerificationFlow)) {
    return raw as MediaVerificationFlow;
  }
  return 'report';
}

function buildFlowGuidance(flow: MediaVerificationFlow): { privacyRule: string; relevanceRule: string } {
  switch (flow) {
    case 'donation':
      return {
        privacyRule: `3. PËRPUTHSHMËRIA ME LIGJET E KOSOVËS (isLegallyCompliant) — DONACIONE:
   - Kontrollo sipas Ligjit Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale dhe sigurisë financiare:
     a) REFUZO menjëherë (PRIVACY_VIOLATION) nëse fotoja ekspozon letërnjoftim personal (ID), pasaportë, numër personal ose kartelë bankare (Visa/Mastercard/CVV)!
     b) REFUZO menjëherë (ILLEGAL_CONTENT) nëse ka përmbajtje NSFW, dhunë ekstreme ose shfrytëzim.
     c) REFUZO (STOCK_OR_SCREENSHOT ose FOREIGN_LOCATION) nëse është foto stock, foto e njerëzve të famshëm (celebrity), foto mashtrimi nga interneti ose nga vende të huaja jashtë Kosovës.`,
        relevanceRule: `4. RELEVANCA HUMANITARE PËR DONACION (isRelevantCivicIssue):
   - A tregon një pamje reale humanitare, kushte banimi, nevojë sociale apo kontekst mjekësor/familjar real nga Kosova?
   - Nëse është reklamë komerciale, meme, foto pa lidhje ose mashtrim (scam) -> isRelevantCivicIssue = false, rejectionCode = "IRRELEVANT_OR_FAKE".`,
      };
    case 'news_tip':
      return {
        privacyRule: `3. PËRPUTHSHMËRIA ME LIGJET E KOSOVËS (isLegallyCompliant) — LAJMËRIM REDAKSIONAL:
   - Ndalohet përmbajtja pornografike/NSFW, dhuna ekstreme, simbolet e urrejtjes -> rejectionCode = "ILLEGAL_CONTENT".
   - Ndalohet ekspozimi keqdashës i kartelave bankare apo dokumenteve private personale pa interes publik -> rejectionCode = "PRIVACY_VIOLATION".
   - Dokumentet zyrtare publike, tenderët, kontratat publike dhe skenat e ngjarjeve qytetare LEJOHEN.`,
        relevanceRule: `4. RELEVANCA GAZETARESKE / LAJMËRIMIT (isRelevantCivicIssue):
   - A tregon një skenë reale qytetare/lajmi ose dokument me interes publik në Kosovë?
   - Nëse është meme, selfie pa kontekst ose foto e rreme/manipuluar -> isRelevantCivicIssue = false, rejectionCode = "IRRELEVANT_OR_FAKE".`,
      };
    case 'forum':
      return {
        privacyRule: `3. PËRPUTHSHMËRIA ME LIGJET E KOSOVËS (isLegallyCompliant) — DEBATI PUBLIK:
   - Ndalohet përmbajtja pornografike/NSFW, dhuna ekstreme, gjuha e urrejtjes -> rejectionCode = "ILLEGAL_CONTENT".
   - Ndalohet ekspozimi i letërnjoftimeve personale ose kartelave bankare -> rejectionCode = "PRIVACY_VIOLATION".`,
        relevanceRule: `4. RELEVANCA NË DEBATIN PUBLIK (isRelevantCivicIssue):
   - A është foto reale dhe e përshtatshme për diskutim publik qytetar (jo spam, jo deepfake, jo mashtrim)?`,
      };
    case 'health_doc':
      return {
        privacyRule: `3. PËRPUTHSHMËRIA PËR DOKUMENTE SHËNDETËSORE PRIVATE (isLegallyCompliant):
   - SHUMË E RËNDËSISHME: Ky skedar po ngarkohet në hapësirën PRIVATE dhe të enkriptuar të Regjistrit Shëndetësor (qasje vetëm për stafin e autorizuar).
   - MOS E REFUZO për shfaqjen e dokumentacionit mjekësor, recetave, raporteve spitalore, analizave laboratorike apo diagnozave! Këto janë të lejuara dhe të pritura në këtë rrjedhë.
   - REFUZO VETËM nëse përmban përmbajtje NSFW/pornografike, dhunë grafike jo-mjekësore ose material të paligjshëm (ILLEGAL_CONTENT).`,
        relevanceRule: `4. AUTENTICITETI I DOKUMENTIT MJEKËSOR (isRelevantCivicIssue):
   - A tregon një dokument real mjekësor, recetë, raport spitalor, analizë ose dëshmi shëndetësore (jo meme, jo foto stock nga interneti, jo imazh i gjeneruar nga AI)?
   - Nëse është meme, selfie pa lidhje ose imazh i rremë -> isRelevantCivicIssue = false, rejectionCode = "IRRELEVANT_OR_FAKE".`,
      };
    case 'report':
    default:
      return {
        privacyRule: `3. PËRPUTHSHMËRIA ME LIGJET E KOSOVËS (isLegallyCompliant):
   - Kontrollo sipas Ligjit Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale dhe Kodit Penal të Republikës së Kosovës:
     a) Ndalohet ekspozimi keqdashës i letërnjoftimeve personale, pasaportave, kartelave bankare të personave të tretë -> rejectionCode = "PRIVACY_VIOLATION".
     b) Ndalohet përmbajtja pornografike/NSFW, dhuna ekstreme, simbolet e urrejtjes -> rejectionCode = "ILLEGAL_CONTENT".
   - Dokumentet zyrtare komunale, faturat publike, shkresat institucionale ose dëshmitë e problemeve publike LEJOHEN nëse nuk shkelin privatësinë e palëve të treta.`,
        relevanceRule: `4. RELEVANCA QYTETARE DHE KLASIFIKIMI (isRelevantCivicIssue):
   - A tregon një problem real (infrastrukturë, rrugë, gropa, mbeturina, ujë, rrymë, ndriçim, shëndetësi, arsim, siguri, ambient, qen endacakë, ose dokument dëshmues)?
   - Nëse është selfie, meme, foto tavanesh/dyshemeje pa kuptim ose objekt pa asnjë lidhje me raportim publik -> isRelevantCivicIssue = false, rejectionCode = "IRRELEVANT_OR_FAKE".
   - Nëse pranohet, sugjero titullin, përshkrimin dhe kategorinë e saktë nga kjo listë:
${SECTOR_CATEGORIES.join('\n')}`,
      };
  }
}

/**
 * Scrubs direct personal identifiers (10-digit Kosovo personal IDs, emails,
 * phone numbers) from untrusted citizen free-text before sending prompts to Gemini.
 */
export function redactPiiForGemini(raw: string): string {
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
    .replace(/(?:\+?383|0)\s*4[3-9][\s.-]*\d{3}[\s.-]*\d{3}/g, '[TEL]')
    .replace(/\b\d{10}\b/g, '[NR_PERSONAL]');
}

const MAX_BASE64_CHARS = 6_500_000;
const MAX_TOTAL_BASE64_CHARS = 10_000_000;

/**
 * Verifies magic-byte signatures of base64-encoded raster images (JPEG, PNG,
 * WebP, GIF) or PDF documents so attackers cannot send megabytes of arbitrary
 * non-media payloads to burn Gemini Vision tokens.
 */
export function hasValidMediaMagicBytes(cleanBase64: string): boolean {
  if (!cleanBase64 || cleanBase64.length < 16) return false;
  return (
    cleanBase64.startsWith('/9j/') ||       // JPEG (FF D8 FF)
    cleanBase64.startsWith('iVBORw0KGgo') || // PNG  (89 50 4E 47 0D 0A 1A 0A)
    cleanBase64.startsWith('UklGR') ||       // WebP (RIFF....WEBP)
    cleanBase64.startsWith('R0lGOD') ||      // GIF  (GIF87a / GIF89a)
    cleanBase64.startsWith('JVBERi0')        // PDF  (%PDF-)
  );
}

export function registerAiMediaScannerRoutes(app: Express, deps: AiScannerDeps): void {
  const limiter = deps.limiter ?? createIpRateLimiter({
    windowMs: 60_000,
    max: 25,
    floodFactor: 2,
    banMs: 10 * 60_000,
    message: 'Shumë skanime AI në kohë të shkurtër. Provoni përsëri pas një minute.',
    code: 'AI_SCAN_RATE_LIMIT',
  });

  /**
   * 1. Deep Forensic, Geo-Authenticity (Kosovo vs Foreign/Stock) & Legal Media Verification
   *    Handles photos, video keyframes, and document scans across report, donation, news_tip, forum, and health_doc flows.
   */
  app.post('/api/v1/ai/verify-media', limiter, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const flow: MediaVerificationFlow = resolveMediaFlow(body.flow);
      const captureSource: CaptureSource = body.captureSource === 'camera' ? 'camera' : 'gallery';
      const mediaType: ScannedMediaType =
        body.mediaType === 'video' || body.mediaType === 'document' || body.mediaType === 'audio'
          ? body.mediaType
          : 'image';

      const fileMeta: FileMetaInput = (body.fileMeta && typeof body.fileMeta === 'object' ? body.fileMeta : {}) as FileMetaInput;
      const context = (body.context && typeof body.context === 'object' ? body.context : {}) as Record<string, unknown>;

      // Run fast deterministic metadata & filename forensics first
      const heuristics = evaluateFileMetadataHeuristics(fileMeta, captureSource, Date.now(), flow);
      if (heuristics.immediateReject) {
        return res.status(200).json(normalizeScannerVerdict(null, captureSource, heuristics));
      }

      // Collect up to 3 image frames (1 for photo/document, up to 3 keyframes for video)
      const rawFrames = Array.isArray(body.frames) ? body.frames.slice(0, 3) : [];
      const inlineParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
      let totalChars = 0;

      for (const frame of rawFrames) {
        if (!frame || typeof frame !== 'object') continue;
        const f = frame as { data?: unknown; mimeType?: unknown };
        const dataStr = typeof f.data === 'string' ? f.data.replace(/^data:[^,]+,/, '').trim() : '';
        const mime = typeof f.mimeType === 'string' && ALLOWED_IMAGE_MIMES.has(f.mimeType.toLowerCase())
          ? f.mimeType.toLowerCase()
          : 'image/jpeg';
        if (!dataStr) continue;
        if (dataStr.length > MAX_BASE64_CHARS || totalChars + dataStr.length > MAX_TOTAL_BASE64_CHARS) {
          return res.status(413).json({ error: 'Skedari është shumë i madh për skanim AI.' });
        }
        if (!hasValidMediaMagicBytes(dataStr)) {
          return res.status(400).json({ error: 'Formati binar i skedarit nuk përputhet me foto ose PDF të vlefshme.' });
        }
        totalChars += dataStr.length;
        inlineParts.push({ inlineData: { mimeType: mime, data: dataStr } });
      }

      if (inlineParts.length === 0 && typeof body.imageBase64 === 'string' && body.imageBase64.trim()) {
        const cleanData = body.imageBase64.replace(/^data:[^,]+,/, '').trim();
        if (cleanData.length > MAX_BASE64_CHARS) {
          return res.status(413).json({ error: 'Skedari është shumë i madh për skanim AI.' });
        }
        if (!hasValidMediaMagicBytes(cleanData)) {
          return res.status(400).json({ error: 'Formati binar i skedarit nuk përputhet me foto ose PDF të vlefshme.' });
        }
        const mime = typeof body.mimeType === 'string' && ALLOWED_IMAGE_MIMES.has(body.mimeType.toLowerCase())
          ? body.mimeType.toLowerCase()
          : 'image/jpeg';
        inlineParts.push({ inlineData: { mimeType: mime, data: cleanData } });
      }

      if (inlineParts.length === 0) {
        return res.status(400).json({ error: 'Mungojnë pamjet (foto/video/dokument) për skanim nga Gemini AI.' });
      }

      const municipality = String(context.municipality ?? '').slice(0, 80);
      const userTitle = redactPiiForGemini(String(context.title ?? '').slice(0, 200));
      const userDesc = redactPiiForGemini(String(context.description ?? '').slice(0, 1000));
      const coordsText = Number.isFinite(Number(context.lat)) && Number.isFinite(Number(context.lng))
        ? `${Number(context.lat).toFixed(5)}, ${Number(context.lng).toFixed(5)}`
        : 'Pa koordinata';
      const flowGuidance = buildFlowGuidance(flow);

      const prompt = `Ti je Sistemi Qendror i Inteligjencës Forenzike, Gjeo-Autenticitetit dhe Përputhshmërisë Ligjore i platformës "Zëri i Qytetarëve" në Republikën e Kosovës.

Po analizon një ${mediaType === 'video' ? 'VIDEO (përmes kuadrove kryesore të saj)' : mediaType === 'document' ? 'DOKUMENT / FOTO DOKUMENTI' : 'FOTOGRAFI'} të ngarkuar nga një qytetar (Rrjedha / Flow: ${flow.toUpperCase()}).

TË DHËNAT E BURIMIT (PROVENANCE):
- Burimi i ngarkimit: ${captureSource === 'camera' ? 'KAMERË DIREKTE (Bërë live nga telefoni)' : 'GALERIA E PAJISJES (Zgjidhur nga galeria — KËRKON KUJDES MAKSIMAL!)'}
- Niveli i dyshimit nga metadata: ${heuristics.suspicionLevel.toUpperCase()} (${heuristics.signals.join(', ') || 'normal'})
- Emri i skedarit: "${String(fileMeta.name ?? 'pa-emer').slice(0, 120)}"
- Komuna e deklaruar: "${municipality || 'E papërcaktuar'}" (${coordsText})
- Konteksti nga qytetari: "${userTitle} ${userDesc}"

RREGULLAT STRIKTE TË INSPEKTIMIT (ZERO TOLERANCË NDAJ MASHTRIMEVE):
1. DETEKTIMI I AI (isAiGenerated):
   - Kontrollo nëse fotoja/videoja është e gjeneruar ose e manipuluar me Inteligjencë Artificiale (Midjourney, DALL-E, Stable Diffusion, Flux, Deepfake, tekstura sintetike, shkronja të shtrembëruara artificialisht, dritë/hije joreale).
   - Nëse është me AI -> isAiGenerated = true, verdict = "rejected", rejectionCode = "AI_GENERATED".

2. DETEKTIMI I FOTOVE NGA SHTETE TË HUAJA OSE INTERNETI (isForeignOrStock):
   - SHUMË E RËNDËSISHME: Edhe kur qytetari e merr foton nga Galeria, ajo MUND të jetë foto e saktë që e ka shkrepur vetë më herët në Kosovë, POR dikush mund të shkarkojë foto nga KINA, INDIA, SHBA, RUSIA, ose Google Images / Stock Photos dhe ta paraqesë si foto nga Kosova!
   - Kontrollo me vëmendje çdo tregues vizual:
     a) Alfabetet dhe mbishkrimet në tabela rrugore/dyqane: Karakteret Kineze/Aziatike (漢字), Hindi, Arabe, tabela rrugore tipike amerikane ("Speed Limit", semaforë dhe shirita të verdhë amerikanë), ose cirilike ruse jashtë kontekstit ballkanik. Në Kosovë tabelat janë në Shqip (dhe serbisht/anglisht sipas standardit të RKS).
     b) Targat e veturave: Nëse shihen targa të huaja të largëta (p.sh. targa blu kineze, targa amerikane pa shirit evropian, targa aziatike/afrikane) në vend të targave RKS / evropiane.
     c) Trafiku në krahun e majtë (UK, Indi, Japoni, Australi), palma tropikale, rrokaqiej aziatikë/amerikanë, uniforma ose mjete policie/zjarrfikëse të shteteve të huaja.
     d) Watermarks nga Shutterstock, Getty, iStock, Alamy, ose korniza screenshot-esh nga TikTok, Instagram, Facebook, Google Images, apo SCREENSHOT i një faqeje interneti / aplikacioni / harte digjitale (përfshirë vetë platformën Zëri i Qytetarëve, Google Maps ose Leaflet).
   - Nëse fotoja është screenshot ekrani/faqeje, nga shtet i huaj (si Kina, SHBA, India etj.) ose e marrë nga interneti/stock -> isForeignOrStock = true, verdict = "rejected", rejectionCode = "FOREIGN_LOCATION" (ose "STOCK_OR_SCREENSHOT").
   - Nëse fotoja është nga Galeria POR tregon mjedis normal që përputhet plotësisht me Kosovën/rajonin dhe nuk ka shenja të huaja apo stock -> PRANOJE (isForeignOrStock = false).

${flowGuidance.privacyRule}

${flowGuidance.relevanceRule}`;

      const response = await deps.generateContent({
        contents: {
          parts: [
            ...inlineParts,
            { text: prompt },
          ],
        },
        defaultModel: 'gemini-2.5-flash',
        fallbackModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING },
              rejectionCode: { type: Type.STRING },
              isAiGenerated: { type: Type.BOOLEAN },
              isForeignOrStock: { type: Type.BOOLEAN },
              isLegallyCompliant: { type: Type.BOOLEAN },
              isRelevantCivicIssue: { type: Type.BOOLEAN },
              authenticityScore: { type: Type.INTEGER },
              detectedCountryOrContext: { type: Type.STRING },
              reasonSq: { type: Type.STRING },
              forensicsSummary: { type: Type.STRING },
              suggestedTitle: { type: Type.STRING },
              suggestedDescription: { type: Type.STRING },
              suggestedCategory: { type: Type.STRING },
              suggestedTopicId: { type: Type.STRING },
              suggestedUrgency: { type: Type.STRING },
            },
            required: [
              'verdict',
              'rejectionCode',
              'isAiGenerated',
              'isForeignOrStock',
              'isLegallyCompliant',
              'isRelevantCivicIssue',
              'authenticityScore',
              'detectedCountryOrContext',
              'reasonSq',
              'forensicsSummary',
            ],
          },
        },
      });

      if (response.degraded) {
        const fallback = normalizeScannerVerdict(
          {
            verdict: 'approved',
            rejectionCode: 'NONE',
            isAiGenerated: false,
            isForeignOrStock: false,
            isLegallyCompliant: true,
            isRelevantCivicIssue: true,
            authenticityScore: 80,
            detectedCountryOrContext: 'Kosovë (Kontroll bazik)',
            reasonSq: 'Skedari kaloi kontrollin bazik të sigurisë.',
            forensicsSummary: 'Skedari kaloi kontrollin e metadatave.',
          },
          captureSource,
          heuristics,
        );
        return res.json({ ...fallback, degraded: true });
      }

      const rawText = String(response.text ?? '').replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
      const result = normalizeScannerVerdict(parsed, captureSource, heuristics);
      return res.json(result);
    } catch (error: unknown) {
      console.error('[AI_MEDIA_SCANNER] verify-media failed:', (error as Error)?.message || error);
      return res.status(500).json({ error: 'Gabim gjatë skanimit me Gemini AI. Ju lutem provoni përsëri.' });
    }
  });

  /**
   * 2. Track ID Photo / Screenshot / Document Scanner with Legal & Authenticity Check
   *    Reads a photo of a receipt, screenshot, or document to extract `ZQ-...`, `LJ-...`, `DN-...`, `HC-...`
   */
  app.post('/api/v1/ai/scan-trackid', limiter, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { imageBase64?: unknown; mimeType?: unknown; fileName?: unknown };
      const rawData = typeof body.imageBase64 === 'string' ? body.imageBase64.replace(/^data:[^,]+,/, '').trim() : '';
      if (!rawData) {
        return res.status(400).json({ ok: false, error: 'Ju lutem ngarkoni një foto ose screenshot që përmban Track ID-në.' });
      }
      if (rawData.length > MAX_BASE64_CHARS) {
        return res.status(413).json({ ok: false, error: 'Fotoja është shumë e madhe (maksimumi 5MB).' });
      }
      if (!hasValidMediaMagicBytes(rawData)) {
        return res.status(400).json({ ok: false, error: 'Formati binar i skedarit nuk është foto ose PDF e vlefshme.' });
      }
      const mimeType = typeof body.mimeType === 'string' && ALLOWED_IMAGE_MIMES.has(body.mimeType.toLowerCase())
        ? body.mimeType.toLowerCase()
        : 'image/jpeg';

      const prompt = `Ti je Skaneri Zyrtar i Track ID dhe Verifikuesi Ligjor i platformës "Zëri i Qytetarëve" në Kosovë.
Detyra jote:
1. Kontrollo që imazhi i ngarkuar të jetë në përputhje me ligjin (jo përmbajtje e paligjshme, pornografike, e dhunshme ose abuzive). Nëse shkel ligjin, kthe isLegallyCompliant = false.
2. Lexo me saktësi maksimale (OCR inteligjent) çdo kod gjurmimi (Track ID / Kod Reference) që ndodhet në këtë foto, screenshot, fletëpalosje apo dokument.
   Formatet e Track ID në platformë janë:
   - ZQ-YYYYMMDD-XXXXXXXX (p.sh. ZQ-20261016-AB12CD34 ose ZQ-...)
   - LJ-XXXXXXXX (për lajme)
   - DN-XXXXXXXX (për donacione)
   - HC-XXXXXXXX-XXXX (për raste shëndetësore)
   - SH-XXXXXXXX (për mungesë barnash)
   - ID-XXXXXXXX (për ide qytetare)
   - PP-XXXXXXXX (për propozime sondazhesh)
   - FB-XXXXXXXX (për vlerësime)
3. Kthe kodin e saktë në fushën "trackingId" dhe të gjithë tekstin relevant ku u gjet kodi në "extractedText". Nëse nuk ka asnjë Track ID në foto, lëre "trackingId" bosh dhe shpjego arsye në "reasonSq".`;

      const response = await deps.generateContent({
        contents: {
          parts: [
            { inlineData: { mimeType, data: rawData } },
            { text: prompt },
          ],
        },
        defaultModel: 'gemini-2.5-flash',
        fallbackModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isLegallyCompliant: { type: Type.BOOLEAN },
              trackingId: { type: Type.STRING },
              extractedText: { type: Type.STRING },
              documentType: { type: Type.STRING },
              reasonSq: { type: Type.STRING },
            },
            required: ['isLegallyCompliant', 'trackingId', 'extractedText', 'reasonSq'],
          },
        },
      });

      if (response.degraded) {
        return res.status(503).json({
          ok: false,
          degraded: true,
          error: 'Skaneri Gemini AI nuk është i disponueshëm për momentin. Shkruani Track ID-në manualisht.',
        });
      }

      const rawText = String(response.text ?? '').replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};

      if (parsed.isLegallyCompliant === false) {
        return res.status(422).json({
          ok: false,
          code: 'ILLEGAL_CONTENT',
          error: String(parsed.reasonSq || 'Fotoja e ngarkuar bie ndesh me rregullat ligjore të platformës dhe u refuzua.'),
        });
      }

      const candidateText = `${String(parsed.trackingId ?? '')} ${String(parsed.extractedText ?? '')}`;
      const foundIds = extractTrackingIdsFromText(candidateText);
      const directNormalized = normalizeTrackingId(String(parsed.trackingId ?? ''));
      const bestId = foundIds[0] ?? (directNormalized && TRACKING_ID_PATTERN.test(directNormalized) ? directNormalized : '');

      if (!bestId) {
        return res.status(404).json({
          ok: false,
          code: 'TRACK_ID_NOT_FOUND_IN_IMAGE',
          error: String(parsed.reasonSq || 'Në këtë foto nuk u gjet asnjë kod i vlefshëm Track ID (p.sh. ZQ-..., LJ-..., DN-..., HC-...). Sigurohuni që kodi të jetë i lexueshëm.'),
        });
      }

      return res.json({
        ok: true,
        trackingId: bestId,
        allFound: foundIds.length > 0 ? foundIds : [bestId],
        documentType: String(parsed.documentType || 'Dëshmi / Screenshot'),
        reasonSq: String(parsed.reasonSq || `Track ID (${bestId}) u lexua dhe u verifikua me sukses nga Gemini AI.`),
      });
    } catch (error: unknown) {
      console.error('[AI_MEDIA_SCANNER] scan-trackid failed:', (error as Error)?.message || error);
      return res.status(500).json({
        ok: false,
        error: 'Skanimi i fotos nuk u krye. Provoni përsëri ose shkruani kodin manualisht.',
      });
    }
  });
}
