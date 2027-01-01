import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  clampToSafeArea,
  consumeSharePayloadRef,
  createLayerHistory,
  createStoryLayer,
  MAX_STORY_LAYERS,
  pushLayerState,
  redoLayerState,
  serializeStoryLayers,
  storeSharePayloadRef,
  STORY_SAFE_AREA,
  undoLayerState,
} from '../../src/lib/storyLayers';

describe('storyLayers (Phase P2 — Story Studio Layers & sharePayloadRef)', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    });
  });

  it('clamps layer coordinates inside the 9:16 safe area and handles non-finite values', () => {
    expect(clampToSafeArea(-10, 200)).toEqual({ x: STORY_SAFE_AREA.minX, y: STORY_SAFE_AREA.maxY });
    expect(clampToSafeArea(120, 0)).toEqual({ x: STORY_SAFE_AREA.maxX, y: STORY_SAFE_AREA.minY });
    expect(clampToSafeArea(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ x: 50, y: 50 });
  });

  it('supports push, undo, redo, and bounded layer history', () => {
    const l1 = createStoryLayer({ kind: 'location', text: 'Pejë', x: 50, y: 40 });
    const l2 = createStoryLayer({ kind: 'poll', text: 'A pajtoheni?', pollOptions: ['Po', 'Jo'], existingCount: 1 });

    let hist = createLayerHistory([]);
    expect(undoLayerState(hist)).toBe(hist);
    expect(redoLayerState(hist)).toBe(hist);

    hist = pushLayerState(hist, [l1]);
    hist = pushLayerState(hist, [l1, l2]);
    expect(hist.present).toHaveLength(2);

    hist = undoLayerState(hist);
    expect(hist.present).toHaveLength(1);
    expect(hist.present[0].kind).toBe('location');

    hist = redoLayerState(hist);
    expect(hist.present).toHaveLength(2);
    expect(hist.present[1].pollOptions).toEqual(['Po', 'Jo']);
  });

  it('serializes and bounds layers cleanly for Firestore persistence', () => {
    const many = Array.from({ length: MAX_STORY_LAYERS + 5 }, (_, idx) =>
      createStoryLayer({
        kind: idx === 0 ? 'share_card' : 'hashtag',
        text: idx === 0 ? 'Raportim i shpërndarë' : `tag${idx}`,
        x: idx * 20,
        y: idx * 20,
        color: '#ffffff',
        bgColor: 'rgba(0,0,0,0.6)',
        shareMeta: idx === 0 ? { sourceType: 'post', sourceId: 'p1', authorName: 'Arta', url: 'https://zeriqytetarve.com/debati' } : undefined,
        existingCount: idx,
      }),
    );
    const out = serializeStoryLayers(many);
    expect(out).toHaveLength(MAX_STORY_LAYERS);
    expect(out[0].shareMeta?.authorName).toBe('Arta');
    expect(out[0].zIndex).toBe(1);
    expect(out.every((l) => l.x >= STORY_SAFE_AREA.minX && l.x <= STORY_SAFE_AREA.maxX)).toBe(true);
  });

  it('stores and consumes structured sharePayloadRef once (single-use handoff) and rejects invalid/expired refs', () => {
    const refId = storeSharePayloadRef({
      target: 'story',
      title: 'Ndriçimi në Lagjen Dardania',
      text: 'Përshkrim i raportimit qytetar',
      url: 'https://zeriqytetarve.com/debati',
      sourceType: 'post',
      sourceId: 'post_99',
      authorName: 'Arta Berisha',
    });
    expect(refId).toMatch(/^sh_/);

    const consumed = consumeSharePayloadRef(refId);
    expect(consumed).toMatchObject({
      target: 'story',
      title: 'Ndriçimi në Lagjen Dardania',
      sourceId: 'post_99',
      authorName: 'Arta Berisha',
    });
    // Single-use: second consume returns null
    expect(consumeSharePayloadRef(refId)).toBeNull();
    expect(consumeSharePayloadRef(null)).toBeNull();
    expect(consumeSharePayloadRef('../bad')).toBeNull();

    // Expired ref, corrupt JSON, and fallback branches in createStoryLayer/serializeStoryLayers
    mem.set('zeri_share_payload_ref_sh_old', JSON.stringify({ url: 'https://x', createdAtMs: Date.now() - 20 * 60_000 }));
    expect(consumeSharePayloadRef('sh_old')).toBeNull();
    mem.set('zeri_share_payload_ref_sh_bad', '{not-json');
    expect(consumeSharePayloadRef('sh_bad')).toBeNull();

    const emptyPoll = createStoryLayer({ kind: 'poll', text: 'Pyetje', pollOptions: ['', ''] });
    expect(emptyPoll.pollOptions).toEqual(['Po', 'Jo']);
    const serializedBad = serializeStoryLayers([
      {
        id: '',
        kind: 'poll',
        x: Number.NaN,
        y: Number.NaN,
        scale: Number.NaN,
        rotation: Number.NaN,
        zIndex: 0,
        text: 'T',
        pollOptions: ['', ''] as [string, string],
        shareMeta: { url: 'https://zeriqytetarve.com' },
      },
    ]);
    expect(serializedBad[0]).toMatchObject({ id: 'lyr_0', scale: 1, rotation: 0, x: 50, y: 50 });
  });
});
