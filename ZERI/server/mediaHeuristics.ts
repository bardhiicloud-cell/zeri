/**
 * Pure, dependency-free media metadata & filename forensics shared between
 * the browser (`src/lib/aiMediaScanner.ts`) and the server (`server/aiMediaScanner.ts`).
 *
 * Keep this module strictly free of Node, Express, or server/security imports so
 * Vite dev mode and client bundles never load server-only code.
 */

export type CaptureSource = 'camera' | 'gallery';
export type ScannedMediaType = 'image' | 'video' | 'document' | 'audio';
export type MediaVerificationFlow = 'report' | 'donation' | 'news_tip' | 'forum' | 'health_doc';
export type RejectionCode =
  | 'NONE'
  | 'AI_GENERATED'
  | 'FOREIGN_LOCATION'
  | 'STOCK_OR_SCREENSHOT'
  | 'ILLEGAL_CONTENT'
  | 'PRIVACY_VIOLATION'
  | 'IRRELEVANT_OR_FAKE';

export interface FileMetaInput {
  name?: string;
  sizeBytes?: number;
  lastModified?: number;
  width?: number;
  height?: number;
  mimeType?: string;
}

export interface HeuristicEvaluation {
  immediateReject: boolean;
  rejectionCode: RejectionCode;
  reasonSq: string;
  suspicionLevel: 'low' | 'medium' | 'high';
  signals: string[];
  liveCaptureLikely: boolean;
}

export interface MediaVerificationResult {
  approved: boolean;
  shouldDelete: boolean;
  verdict: 'approved' | 'rejected';
  rejectionCode: RejectionCode;
  isAiGenerated: boolean;
  isForeignOrStock: boolean;
  isLegallyCompliant: boolean;
  isRelevantCivicIssue: boolean;
  authenticityScore: number;
  captureSource: CaptureSource;
  detectedCountryOrContext: string;
  reasonSq: string;
  forensicsSummary: string;
  suggestedTitle?: string;
  suggestedDescription?: string;
  suggestedCategory?: string;
  suggestedTopicId?: string;
  suggestedUrgency?: 'E ulët' | 'Mesatare' | 'E lartë' | 'Kritike';
  degraded?: boolean;
}

const AI_FILENAME_PATTERNS = [
  /(?:^|[^a-z0-9])midjourney(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])dall[-_]?e(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])stable[-_]?diffusion(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])sdxl(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])flux[-_]?dev(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])chatgpt[-_]?image(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])firefly[-_]?ai(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])ai[-_]?generated(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])synthetic[-_]?image(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])deepfake(?:$|[^a-z0-9])/i,
];

const STOCK_FILENAME_PATTERNS = [
  /(?:^|[^a-z0-9])shutterstock(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])gettyimages(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])istockphoto(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])adobestock(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])123rf(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])depositphotos(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])alamy(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])dreamstime(?:$|[^a-z0-9])/i,
];

const FOREIGN_FILENAME_PATTERNS = [
  /(?:^|[^a-z0-9])(china|beijing|shanghai|shenzhen|guangzhou|india|mumbai|delhi|bangalore|pakistan|karachi|bangladesh|dhaka|indonesia|jakarta|philippines|manila|vietnam|thailand|bangkok|nigeria|lagos|kenya|egypt|cairo|new[-_]?york|california|texas|chicago|florida|toronto|sydney|melbourne|london|manchester|moscow|petersburg|tokyo|osaka|brazil|sao[-_]?paulo|mexico|argentina|colombia|peru|chile)(?:$|[^a-z0-9])/i,
  /(?:[\u4E00-\u9FFF]|[\u3040-\u30FF]|[\uAC00-\uD7AF]|[\u0900-\u097F]|[\u0E00-\u0E7F])/u,
];

const SCREENSHOT_SOCIAL_PATTERNS = [
  /^screen[\s_-]?shot/i,
  /(?:^|[^a-z0-9])screen[\s_-]?shot(?:$|[^a-z0-9])/i,
  /^snip(?:ping)?[\s_-]/i,
  /^ekran[\s_-]/i,
  /^fb_img_/i,
  /(?:^|[^a-z0-9])tiktok(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])snapinsta(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])pinterest(?:$|[^a-z0-9])/i,
  /(?:^|[^a-z0-9])reddit(?:$|[^a-z0-9])/i,
];

export function evaluateFileMetadataHeuristics(
  fileMeta: FileMetaInput,
  captureSource: CaptureSource,
  nowMs: number = Date.now(),
  flow: MediaVerificationFlow = 'report',
): HeuristicEvaluation {
  const name = String(fileMeta.name ?? '').trim();
  const signals: string[] = [];

  for (const pat of AI_FILENAME_PATTERNS) {
    if (pat.test(name)) {
      return {
        immediateReject: true,
        rejectionCode: 'AI_GENERATED',
        reasonSq:
          'Skedari u refuzua dhe u fshi automatikisht: U detektua si imazh i gjeneruar nga Inteligjenca Artificiale (AI). Lejohen vetëm foto dhe video reale nga terreni.',
        suspicionLevel: 'high',
        signals: ['ai_filename_match'],
        liveCaptureLikely: false,
      };
    }
  }

  for (const pat of STOCK_FILENAME_PATTERNS) {
    if (pat.test(name)) {
      return {
        immediateReject: true,
        rejectionCode: 'STOCK_OR_SCREENSHOT',
        reasonSq:
          'Skedari u refuzua dhe u fshi automatikisht: Fotoja vjen nga faqe të fotove të gatshme (Stock Photo) në internet. Ngarkoni vetëm dëshmi reale nga Kosova.',
        suspicionLevel: 'high',
        signals: ['stock_filename_match'],
        liveCaptureLikely: false,
      };
    }
  }

  for (const pat of FOREIGN_FILENAME_PATTERNS) {
    if (pat.test(name)) {
      return {
        immediateReject: true,
        rejectionCode: 'FOREIGN_LOCATION',
        reasonSq:
          'Skedari u refuzua dhe u fshi automatikisht: Emërtimi ose metadada tregon se skedari i përket një shteti të huaj jashtë Kosovës.',
        suspicionLevel: 'high',
        signals: ['foreign_filename_match'],
        liveCaptureLikely: false,
      };
    }
  }

  const ageMs =
    typeof fileMeta.lastModified === 'number' && fileMeta.lastModified > 0
      ? Math.max(0, nowMs - fileMeta.lastModified)
      : null;

  const liveCaptureLikely =
    captureSource === 'camera' && (ageMs === null || ageMs < 10 * 60 * 1000);

  if (captureSource === 'gallery') {
    signals.push('uploaded_from_gallery');
  }
  if (ageMs !== null && ageMs > 180 * 24 * 3600 * 1000) {
    signals.push('file_older_than_6_months');
  }
  for (const pat of SCREENSHOT_SOCIAL_PATTERNS) {
    if (pat.test(name)) {
      signals.push('screenshot_or_social_filename');
      if (flow === 'report' || flow === 'donation') {
        return {
          immediateReject: true,
          rejectionCode: 'STOCK_OR_SCREENSHOT',
          reasonSq:
            'Fotoja u refuzua dhe u fshi automatikisht: Duket të jetë screenshot ose imazh i shkarkuar nga rrjetet sociale. Ngarkoni vetëm fotografi reale nga terreni.',
          suspicionLevel: 'high',
          signals,
          liveCaptureLikely: false,
        };
      }
      break;
    }
  }

  const suspicionLevel: 'low' | 'medium' | 'high' =
    signals.includes('screenshot_or_social_filename') ||
    signals.includes('file_older_than_6_months')
      ? 'high'
      : captureSource === 'gallery'
        ? 'medium'
        : 'low';

  return {
    immediateReject: false,
    rejectionCode: 'NONE',
    reasonSq: '',
    suspicionLevel,
    signals,
    liveCaptureLikely,
  };
}
