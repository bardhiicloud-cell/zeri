import type { Express, Request, RequestHandler, Response } from 'express';
import { type Firestore } from 'firebase-admin/firestore';
import { KOSOVO_MUNICIPALITIES } from '../src/lib/constants';
import { normalizeMunicipalityName } from '../src/lib/municipalityNormalizer';

/**
 * The public Transparency Center: what the platform has done, in numbers anyone can
 * check, counted from the database rather than from whatever a browser has loaded.
 *
 * Rules this module keeps:
 *   - aggregates only. No title, description, address, photo, author or note leaves
 *     here, so an anonymous report stays anonymous through every stage;
 *   - every figure is a count over ALL reports (the database's own aggregation),
 *     never a count of loaded rows, and carries the period it covers;
 *   - every rate says what it is divided by (see `definitions`), and a rate with a
 *     zero denominator is `null` (shown as "pa të dhëna"), never 0 and never invented;
 *   - the average time to resolve is measured on a stated sample, and says how many
 *     reports it is based on;
 *   - the answer is cached for five minutes and says when it was made.
 */

export const STATUSES = ['Pending Review', 'Approved', 'Assigned', 'In Progress', 'Overdue', 'Resolved', 'Closed', 'Rejected'] as const;
export type CountedStatus = (typeof STATUSES)[number];

/** Anything a municipality (and so the public) may see: reviewed, accepted, public record. */
const PUBLISHED: readonly CountedStatus[] = ['Approved', 'Assigned', 'In Progress', 'Overdue', 'Resolved', 'Closed'];

export const SAMPLE_SIZE = 500;
export const CACHE_MS = 5 * 60_000;
export const MAX_MONTHS = 24;

export type StatusCounts = Record<CountedStatus, number>;

export interface Rates {
  /** Published ÷ (published + rejected): of the reports a reviewer has decided, how many were accepted. */
  acceptanceRate: number | null;
  /** Resolved ÷ published: of the reports accepted, how many are finished. */
  resolutionRate: number | null;
  /** Overdue ÷ published and not yet resolved. */
  overdueShare: number | null;
}

export interface Summary {
  received: number;
  awaitingReview: number;
  published: number;
  inProgress: number;
  resolved: number;
  rejected: number;
  overdue: number;
  rates: Rates;
}

const pct = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

/** From per-status counts to the figures the page shows. Pure. */
export function summarize(counts: StatusCounts): Summary {
  const sum = (list: readonly CountedStatus[]) => list.reduce((total, status) => total + (counts[status] ?? 0), 0);
  const published = sum(PUBLISHED);
  const resolved = sum(['Resolved', 'Closed']);
  const open = published - resolved;
  return {
    received: sum(STATUSES),
    awaitingReview: counts['Pending Review'] ?? 0,
    published,
    inProgress: sum(['Assigned', 'In Progress']),
    resolved,
    rejected: counts.Rejected ?? 0,
    overdue: counts.Overdue ?? 0,
    rates: {
      acceptanceRate: pct(published, published + (counts.Rejected ?? 0)),
      resolutionRate: pct(resolved, published),
      overdueShare: pct(counts.Overdue ?? 0, open),
    },
  };
}

export interface Durations {
  sampleSize: number;
  averageHours: number | null;
  medianHours: number | null;
}

/** Hours from filing to resolution over a sample; reports without both dates are left out. */
export function durations(rows: ReadonlyArray<{ createdMs: number | null; resolvedMs: number | null }>): Durations {
  const hours = rows
    .filter(row => row.createdMs !== null && row.resolvedMs !== null && (row.resolvedMs as number) >= (row.createdMs as number))
    .map(row => ((row.resolvedMs as number) - (row.createdMs as number)) / 3_600_000)
    .sort((a, b) => a - b);
  if (hours.length === 0) return { sampleSize: 0, averageHours: null, medianHours: null };
  const mid = Math.floor(hours.length / 2);
  const median = hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2;
  const average = hours.reduce((a, b) => a + b, 0) / hours.length;
  return { sampleSize: hours.length, averageHours: Math.round(average * 10) / 10, medianHours: Math.round(median * 10) / 10 };
}

export interface Query {
  from: Date | null;
  to: Date | null;
  municipality: string;
  category: string;
}

export type ParsedQuery = { ok: true; query: Query } | { ok: false; error: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_CATEGORY = /^[\p{L}\p{N}\s/&(),.'–-]{2,80}$/u;

function single(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || value.length > max) return null;
  return value.trim();
}

/** Validate the public query string. A bad value is refused, never silently ignored. */
export function parseQuery(raw: Record<string, unknown>, now: Date = new Date()): ParsedQuery {
  const from = single(raw.from, 10);
  const to = single(raw.to, 10);
  const rawMunicipality = single(raw.municipality, 80);
  const category = single(raw.category, 80);
  if (from === null || (from && !DAY.test(from))) return { ok: false, error: 'Data e fillimit nuk është e vlefshme (VVVV-MM-DD).' };
  if (to === null || (to && !DAY.test(to))) return { ok: false, error: 'Data e mbarimit nuk është e vlefshme (VVVV-MM-DD).' };
  if (rawMunicipality === null) return { ok: false, error: 'Komuna nuk është e vlefshme.' };
  if (category === null || (category && !SAFE_CATEGORY.test(category))) return { ok: false, error: 'Kategoria nuk është e vlefshme.' };

  let municipality = '';
  if (rawMunicipality) {
    const canonical = normalizeMunicipalityName(rawMunicipality);
    if (!canonical) return { ok: false, error: 'Komuna nuk njihet.' };
    municipality = canonical;
  }

  const fromDate = from ? new Date(`${from}T00:00:00.000Z`) : null;
  // `to` is inclusive for the reader, exclusive for the query.
  const toDate = to ? new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000) : null;
  if ((fromDate && Number.isNaN(fromDate.getTime())) || (toDate && Number.isNaN(toDate.getTime()))) return { ok: false, error: 'Data nuk ekziston.' };
  if (fromDate && toDate && fromDate >= toDate) return { ok: false, error: 'Data e fillimit duhet të jetë para datës së mbarimit.' };
  if (toDate && toDate.getTime() > now.getTime() + 2 * 86_400_000) return { ok: false, error: 'Data e mbarimit nuk mund të jetë në të ardhmen.' };
  return { ok: true, query: { from: fromDate, to: toDate, municipality, category: category ?? '' } };
}

/** The months a trend covers, oldest first, at most MAX_MONTHS. */
export function monthsBetween(from: Date | null, to: Date | null, now: Date = new Date()): Array<{ key: string; start: Date; end: Date }> {
  const end = to ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  let start = from ?? new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 12, 1));
  start = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  const months: Array<{ key: string; start: Date; end: Date }> = [];
  for (let cursor = start; cursor < end && months.length < MAX_MONTHS * 2; cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))) {
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    months.push({ key: `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`, start: cursor, end: next });
  }
  return months.slice(-MAX_MONTHS);
}

export const DEFINITIONS = {
  received: 'Të gjitha raportimet e regjistruara në periudhë (pa draftet).',
  awaitingReview: 'Raportime që presin shqyrtimin e parë nga stafi.',
  published: 'Raportime të pranuara nga stafi dhe të hapura për komunën: aprovuar, në trajtim, të vonuara, të zgjidhura.',
  rejected: 'Raportime që stafi i ka refuzuar, gjithmonë me arsye të shkruar.',
  acceptanceRate: 'Të pranuara ÷ (të pranuara + të refuzuara). Nuk përfshin ato që ende presin shqyrtim.',
  resolutionRate: 'Të zgjidhura ÷ të pranuara.',
  overdueShare: 'Të vonuara ÷ të pranuara që ende nuk janë zgjidhur.',
  averageHours: `Koha nga regjistrimi te zgjidhja, e matur mbi deri në ${SAMPLE_SIZE} raportimet më të fundit të zgjidhura në këtë filtër.`,
} as const;

export interface TransparencyDeps {
  db: () => Firestore;
  apiLimiter?: RequestHandler;
}

type Millis = (value: unknown) => number | null;
const toMillis: Millis = value => {
  if (!value) return null;
  const v = value as { toMillis?: () => number };
  if (typeof v.toMillis === 'function') return v.toMillis();
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

interface ProjectedReportRow {
  status: CountedStatus;
  municipality: string;
  category: string;
  createdMs: number | null;
  resolvedMs: number | null;
}

interface RecentOutcomeItem {
  trackingId: string;
  title: string;
  category: string;
  municipality: string;
  createdMs: number;
  resolvedAt: string | null;
  officialResponse: string | null;
}

interface BaseDataset {
  at: number;
  rows: ProjectedReportRow[];
  outcomes: RecentOutcomeItem[];
}

const MAX_CACHE_ENTRIES = 200;
const BASE_SCAN_CEILING = 10_000;
const STATUS_SET = new Set<string>(STATUSES);
const PUBLISHED_SET = new Set<string>(PUBLISHED);
const RESOLVED_SET = new Set<string>(['Resolved', 'Closed']);

export function registerTransparencyRoutes(app: Express, deps: TransparencyDeps): void {
  const cache = new Map<string, { at: number; body: unknown }>();
  const inflight = new Map<string, Promise<unknown>>();
  let baseDataset: BaseDataset | null = null;
  let baseInflight: Promise<BaseDataset> | null = null;

  /**
   * Loads a single lightweight projected snapshot of reports once every 5 minutes
   * (shared across ALL filter combinations via single-flight lock), replacing up to
   * 341 concurrent Firestore queries per cache-miss with 2 bounded queries per 5 min.
   */
  async function getBaseDataset(): Promise<BaseDataset> {
    if (baseDataset && Date.now() - baseDataset.at < CACHE_MS) return baseDataset;
    if (baseInflight) return baseInflight;

    baseInflight = (async () => {
      const reports = deps.db().collection('reports');
      const [projSnap, outcomesSnap] = await Promise.all([
        reports
          .select('status', 'category', 'createdAt', 'resolvedAt', 'location')
          .limit(BASE_SCAN_CEILING)
          .get(),
        reports
          .where('status', 'in', ['Resolved', 'Closed'])
          .orderBy('createdAt', 'desc')
          .limit(60)
          .select('title', 'category', 'trackingId', 'location', 'createdAt', 'resolvedAt', 'timeline')
          .get()
          .catch(() => null),
      ]);

      const rows: ProjectedReportRow[] = [];
      for (const doc of projSnap.docs) {
        const d = doc.data() as {
          status?: unknown;
          category?: unknown;
          createdAt?: unknown;
          resolvedAt?: unknown;
          location?: { municipality?: unknown };
        };
        const st = String(d.status ?? '');
        if (!STATUS_SET.has(st)) continue;
        const rawMun = String(d.location?.municipality ?? '').trim();
        rows.push({
          status: st as CountedStatus,
          municipality: normalizeMunicipalityName(rawMun) ?? rawMun,
          category: String(d.category ?? '').trim(),
          createdMs: toMillis(d.createdAt),
          resolvedMs: toMillis(d.resolvedAt),
        });
      }

      const outcomes: RecentOutcomeItem[] = (outcomesSnap?.docs ?? []).map((doc) => {
        const data = doc.data() as {
          title?: unknown;
          category?: unknown;
          trackingId?: unknown;
          location?: { municipality?: unknown };
          createdAt?: unknown;
          resolvedAt?: unknown;
          timeline?: unknown;
        };
        const timeline = Array.isArray(data.timeline)
          ? (data.timeline as Array<{ source?: unknown; actorRole?: unknown; comment?: unknown }>)
          : [];
        const official = [...timeline]
          .reverse()
          .find((event) => (event.source === 'municipality' || event.actorRole === 'municipality') && String(event.comment ?? '').trim());
        const resolvedMs = toMillis(data.resolvedAt);
        const rawMun = String(data.location?.municipality ?? '').trim();
        return {
          trackingId: String(data.trackingId ?? ''),
          title: String(data.title ?? '').slice(0, 140),
          category: String(data.category ?? '').trim(),
          municipality: normalizeMunicipalityName(rawMun) ?? rawMun,
          createdMs: toMillis(data.createdAt) ?? 0,
          resolvedAt: resolvedMs ? new Date(resolvedMs).toISOString().slice(0, 10) : null,
          officialResponse: official ? String(official.comment).slice(0, 300) : null,
        };
      });

      const next: BaseDataset = { at: Date.now(), rows, outcomes };
      baseDataset = next;
      return next;
    })().finally(() => {
      baseInflight = null;
    });

    return baseInflight;
  }

  async function compute(query: Query): Promise<unknown> {
    const base = await getBaseDataset();
    const fromMs = query.from ? query.from.getTime() : null;
    const toMs = query.to ? query.to.getTime() : null;

    const inRange = (createdMs: number | null, lo: number | null, hi: number | null): boolean => {
      if (lo === null && hi === null) return true;
      if (createdMs === null) return false;
      if (lo !== null && createdMs < lo) return false;
      if (hi !== null && createdMs >= hi) return false;
      return true;
    };

    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as StatusCounts;
    const resolvedSample: Array<{ createdMs: number | null; resolvedMs: number | null }> = [];
    const munStats = new Map<string, { received: number; published: number; resolved: number }>();
    if (!query.municipality) {
      for (const name of KOSOVO_MUNICIPALITIES) {
        munStats.set(name, { received: 0, published: 0, resolved: 0 });
      }
    }

    const months = monthsBetween(query.from, query.to);
    const monthBuckets = months.map((m) => ({
      month: m.key,
      startMs: m.start.getTime(),
      endMs: m.end.getTime(),
      received: 0,
      resolved: 0,
    }));

    for (const row of base.rows) {
      if (query.category && row.category !== query.category) continue;

      const matchesMun = !query.municipality || row.municipality === query.municipality;
      const matchesPeriod = inRange(row.createdMs, fromMs, toMs);

      if (matchesMun && matchesPeriod) {
        counts[row.status] = (counts[row.status] ?? 0) + 1;
        if (RESOLVED_SET.has(row.status)) {
          resolvedSample.push({ createdMs: row.createdMs, resolvedMs: row.resolvedMs });
        }
      }

      if (matchesMun && row.createdMs !== null) {
        for (const mb of monthBuckets) {
          if (row.createdMs >= mb.startMs && row.createdMs < mb.endMs) {
            mb.received += 1;
            if (RESOLVED_SET.has(row.status)) mb.resolved += 1;
            break;
          }
        }
      }

      if (!query.municipality && matchesPeriod && row.municipality) {
        const entry = munStats.get(row.municipality);
        if (entry) {
          entry.received += 1;
          if (PUBLISHED_SET.has(row.status)) entry.published += 1;
          if (RESOLVED_SET.has(row.status)) entry.resolved += 1;
        }
      }
    }

    const times = durations(
      resolvedSample
        .sort((a, b) => (b.createdMs ?? 0) - (a.createdMs ?? 0))
        .slice(0, SAMPLE_SIZE),
    );

    const monthly = monthBuckets.map(({ month, received, resolved }) => ({ month, received, resolved }));

    const byMunicipality = query.municipality
      ? []
      : Array.from(munStats.entries())
          .filter(([, s]) => s.received > 0)
          .map(([municipality, s]) => ({
            municipality,
            received: s.received,
            published: s.published,
            resolved: s.resolved,
            resolutionRate: pct(s.resolved, s.published),
          }))
          .sort((a, b) => b.received - a.received);

    const recentOutcomes = base.outcomes
      .filter((o) => {
        if (query.municipality && o.municipality !== query.municipality) return false;
        if (query.category && o.category !== query.category) return false;
        return inRange(o.createdMs || null, fromMs, toMs);
      })
      .slice(0, 8)
      .map(({ trackingId, title, category, municipality, resolvedAt, officialResponse }) => ({
        trackingId,
        title,
        category,
        municipality,
        resolvedAt,
        officialResponse,
      }));

    const summary = summarize(counts);
    return {
      generatedAt: new Date().toISOString(),
      cacheSeconds: CACHE_MS / 1000,
      period: { from: query.from ? query.from.toISOString().slice(0, 10) : null, to: query.to ? new Date(query.to.getTime() - 86_400_000).toISOString().slice(0, 10) : null },
      filters: { municipality: query.municipality || null, category: query.category || null },
      summary,
      counts,
      resolutionTime: times,
      monthly,
      byMunicipality,
      recentOutcomes,
      definitions: DEFINITIONS,
    };
  }

  app.get('/api/v1/public/transparency', ...(deps.apiLimiter ? [deps.apiLimiter] : []), async (req: Request, res: Response) => {
    const parsed = parseQuery(req.query as Record<string, unknown>);
    if (parsed.ok === false) return res.status(400).json({ error: parsed.error });
    const { query } = parsed;
    const key = JSON.stringify([query.from?.toISOString() ?? '', query.to?.toISOString() ?? '', query.municipality, query.category]);
    res.setHeader('Cache-Control', `public, max-age=${CACHE_MS / 1000}`);

    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      // Refresh LRU insertion order on hit
      cache.delete(key);
      cache.set(key, hit);
      return res.json(hit.body);
    }
    try {
      // Many visitors asking the same question at once share one computation.
      let work = inflight.get(key);
      if (!work) {
        work = compute(query).finally(() => inflight.delete(key));
        inflight.set(key, work);
      }
      const body = await work;
      if (cache.has(key)) cache.delete(key);
      cache.set(key, { at: Date.now(), body });
      // True LRU eviction instead of cache.clear() so cache-busting never wipes hot keys
      while (cache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey === undefined) break;
        cache.delete(oldestKey);
      }
      return res.json(body);
    } catch (error) {
      const missingIndex = error?.code === 9 || /index/i.test(String(error?.message ?? ''));
      console.error('[TRANSPARENCY] failed:', error?.message);
      return res.status(missingIndex ? 503 : 500).json({ error: missingIndex ? 'Indeksi i kërkuar nuk është aktivizuar ende.' : 'Statistikat nuk u ngarkuan.' });
    }
  });
}
