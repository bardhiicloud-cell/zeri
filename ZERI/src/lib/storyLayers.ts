/**
 * P2 — Story Studio Serialized Layers (`storyDraftDoc.layers[]`),
 * Safe-Area Clamping, Undo/Redo History, and Structured `sharePayloadRef`.
 */

export type StoryLayerKind = 'text' | 'location' | 'hashtag' | 'civic_badge' | 'poll' | 'share_card';

export interface StoryLayer {
  id: string;
  kind: StoryLayerKind;
  x: number; // 0..100 (% within 9:16 frame, clamped to safe area)
  y: number; // 0..100 (% within 9:16 frame, clamped to safe area)
  scale: number; // 0.6..2.0
  rotation: number; // -45..45 deg
  zIndex: number;
  text: string;
  color?: string;
  bgColor?: string;
  /** Optional poll options for `poll` layer */
  pollOptions?: [string, string];
  /** Optional attribution metadata for `share_card` layer */
  shareMeta?: {
    sourceType?: 'post' | 'reel' | 'report' | 'debate' | 'article';
    sourceId?: string;
    authorName?: string;
    url: string;
  };
}

export interface StoryDraftDoc {
  version: 1;
  aspectRatio: '9:16';
  layers: StoryLayer[];
}

export interface StoryLayerHistory {
  past: StoryLayer[][];
  present: StoryLayer[];
  future: StoryLayer[][];
}

export const STORY_SAFE_AREA = {
  minX: 8,
  maxX: 92,
  minY: 14,
  maxY: 82,
} as const;

export const MAX_STORY_LAYERS = 12;
export const MAX_HISTORY_STEPS = 30;

export function clampToSafeArea(x: number, y: number): { x: number; y: number } {
  const safeX = Number.isFinite(x) ? Math.min(STORY_SAFE_AREA.maxX, Math.max(STORY_SAFE_AREA.minX, Math.round(x))) : 50;
  const safeY = Number.isFinite(y) ? Math.min(STORY_SAFE_AREA.maxY, Math.max(STORY_SAFE_AREA.minY, Math.round(y))) : 50;
  return { x: safeX, y: safeY };
}

export function createLayerHistory(initial: StoryLayer[] = []): StoryLayerHistory {
  return { past: [], present: initial, future: [] };
}

export function pushLayerState(history: StoryLayerHistory, next: StoryLayer[]): StoryLayerHistory {
  const bounded = next.slice(0, MAX_STORY_LAYERS);
  return {
    past: [...history.past.slice(-(MAX_HISTORY_STEPS - 1)), history.present],
    present: bounded,
    future: [],
  };
}

export function undoLayerState(history: StoryLayerHistory): StoryLayerHistory {
  if (history.past.length === 0) return history;
  const prev = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future.slice(0, MAX_HISTORY_STEPS - 1)],
  };
}

export function redoLayerState(history: StoryLayerHistory): StoryLayerHistory {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past.slice(-(MAX_HISTORY_STEPS - 1)), history.present],
    present: next,
    future: rest,
  };
}

export function createStoryLayer(input: {
  kind: StoryLayerKind;
  text: string;
  x?: number;
  y?: number;
  color?: string;
  bgColor?: string;
  pollOptions?: [string, string];
  shareMeta?: StoryLayer['shareMeta'];
  existingCount?: number;
}): StoryLayer {
  const pos = clampToSafeArea(input.x ?? 50, input.y ?? (42 + ((input.existingCount ?? 0) % 4) * 10));
  return {
    id: `lyr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: input.kind,
    x: pos.x,
    y: pos.y,
    scale: 1,
    rotation: 0,
    zIndex: (input.existingCount ?? 0) + 1,
    text: input.text.trim().slice(0, 140),
    ...(input.color ? { color: input.color } : {}),
    ...(input.bgColor ? { bgColor: input.bgColor } : {}),
    ...(input.pollOptions ? { pollOptions: [input.pollOptions[0].trim().slice(0, 40) || 'Po', input.pollOptions[1].trim().slice(0, 40) || 'Jo'] } : {}),
    ...(input.shareMeta ? { shareMeta: input.shareMeta } : {}),
  };
}

/** Sanitizes layers before writing to Firestore `forumStories.layers` so rules & size limits stay clean. */
export function serializeStoryLayers(layers: readonly StoryLayer[]): StoryLayer[] {
  return layers.slice(0, MAX_STORY_LAYERS).map((l, idx) => {
    const pos = clampToSafeArea(l.x, l.y);
    return {
      id: String(l.id || `lyr_${idx}`).slice(0, 40),
      kind: l.kind,
      x: pos.x,
      y: pos.y,
      scale: Number.isFinite(l.scale) ? Math.min(2, Math.max(0.6, Number(l.scale.toFixed(2)))) : 1,
      rotation: Number.isFinite(l.rotation) ? Math.min(45, Math.max(-45, Math.round(l.rotation))) : 0,
      zIndex: idx + 1,
      text: String(l.text ?? '').trim().slice(0, 140),
      ...(l.color ? { color: String(l.color).slice(0, 24) } : {}),
      ...(l.bgColor ? { bgColor: String(l.bgColor).slice(0, 40) } : {}),
      ...(l.pollOptions
        ? { pollOptions: [String(l.pollOptions[0] ?? 'Po').slice(0, 40), String(l.pollOptions[1] ?? 'Jo').slice(0, 40)] as [string, string] }
        : {}),
      ...(l.shareMeta
        ? {
            shareMeta: {
              ...(l.shareMeta.sourceType ? { sourceType: l.shareMeta.sourceType } : {}),
              ...(l.shareMeta.sourceId ? { sourceId: String(l.shareMeta.sourceId).slice(0, 80) } : {}),
              ...(l.shareMeta.authorName ? { authorName: String(l.shareMeta.authorName).slice(0, 80) } : {}),
              url: String(l.shareMeta.url ?? '').slice(0, 500),
            },
          }
        : {}),
    };
  });
}

/* ───────────── Structured `sharePayloadRef` Handoff (Zero Blind Redirects) ───────────── */

export interface StructuredSharePayload {
  refId: string;
  target: 'post' | 'reel' | 'story' | 'message' | 'raporto';
  title: string;
  text: string;
  url: string;
  sourceType?: 'post' | 'reel' | 'report' | 'debate' | 'article';
  sourceId?: string;
  authorName?: string;
  mediaUrl?: string;
  createdAtMs: number;
}

const SHARE_REF_PREFIX = 'zeri_share_payload_ref_';
const SHARE_REF_TTL_MS = 15 * 60_000;

export function storeSharePayloadRef(input: Omit<StructuredSharePayload, 'refId' | 'createdAtMs'>): string {
  const refId = `sh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const record: StructuredSharePayload = {
    ...input,
    refId,
    title: input.title.trim().slice(0, 160),
    text: (input.text || '').trim().slice(0, 600),
    url: input.url.trim().slice(0, 600),
    createdAtMs: Date.now(),
  };
  try {
    sessionStorage.setItem(`${SHARE_REF_PREFIX}${refId}`, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
  return refId;
}

export function consumeSharePayloadRef(refId: string | null | undefined): StructuredSharePayload | null {
  if (!refId || !/^sh_[a-z0-9_]+$/i.test(refId)) return null;
  try {
    const key = `${SHARE_REF_PREFIX}${refId}`;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    const parsed = JSON.parse(raw) as StructuredSharePayload;
    if (!parsed || typeof parsed.url !== 'string' || Date.now() - Number(parsed.createdAtMs || 0) > SHARE_REF_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
