import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';
import {
  BadgeCheck,
  CheckCircle2,
  FileText,
  Heart,
  HeartPulse,
  Lightbulb,
  ListChecks,
  Megaphone,
  Newspaper,
  Trash2,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import NewsTipsPanel from './NewsTipsPanel';
import ReportQueuesPanel from './ReportQueuesPanel';
import { dt } from '@/src/lib/dt';
import { db } from '../../../lib/firebase';
import { useStore } from '../../../lib/store';
import { cn } from '../../../lib/utils';
import { canAccessSection, type AdminSection } from '../../../lib/adminPermissions';
import { STAFF_LIMITS } from '../../../lib/loadLimits';
import { isSpecificScope, normalizeScope } from '../../../lib/municipalityScope';
import { takeDecision } from '../../../lib/decisionsApi';
import { DECISION_KINDS } from '../../../lib/decisionRules';
import {
  daysSince,
  docStage,
  planDocMove,
  type Actor,
  type BoardKind,
  type DocBoardKind,
  type StageKey,
} from '../../../lib/workflowStages';
import { StageBoard, type BoardItem, type MoveCheck } from './StageBoard';

type ApprovalDomainKind = 'reports' | BoardKind | 'tips' | 'ideas' | 'verifications';

interface Domain {
  kind: ApprovalDomainKind;
  label: string;
  section: AdminSection;
  icon: typeof FileText;
}

const DOMAINS: readonly Domain[] = [
  { kind: 'reports', label: 'Raportimet', section: 'reports', icon: FileText },
  { kind: 'donation', label: 'Donacionet', section: 'donations', icon: Heart },
  { kind: 'health', label: 'Regjistri shëndetësor', section: 'health', icon: HeartPulse },
  { kind: 'tips', label: 'Lajme nga qytetarët', section: 'news', icon: Megaphone },
  { kind: 'news', label: 'Artikujt & Lajmet', section: 'news', icon: Newspaper },
  { kind: 'ideas', label: 'Idetë qytetare', section: 'reports', icon: Lightbulb },
  { kind: 'verifications', label: 'Verifikime ✓ & Reklama', section: 'ads', icon: BadgeCheck },
];

/** A date that may be an ISO string, a Firestore timestamp or missing. */
function shortDate(value: unknown): string {
  let date: Date | null = null;
  if (typeof value === 'string') date = new Date(value);
  else if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value && typeof (value as { seconds?: number }).seconds === 'number') {
    date = new Date((value as { seconds: number }).seconds * 1000);
  }
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('sq-AL') : '';
}

/**
 * Qendra e Unifikuar e Aprovimeve — çdo departament është i ndarë në skedën e vet
 * me sistem fazash, pranim/refuzim/fshirje dhe numërues live.
 */
export default function WorkflowCenter({
  viewer,
}: {
  viewer?: { role: string; email?: string; permissions?: readonly string[] } | null;
}) {
  const storeUser = useStore((s) => s.currentUser);
  const currentUser = viewer ?? storeUser;
  const reports = useStore((s) => s.reports);
  const donations = useStore((s) => s.donationCauses);

  const domains = DOMAINS.filter((d) => {
    if (!canAccessSection(currentUser, d.section)) return false;
    if (d.kind === 'ideas' && !['superadmin', 'admin', 'approver'].includes(String(currentUser?.role ?? ''))) {
      return false;
    }
    if (
      currentUser?.role === 'municipality' &&
      (d.kind === 'donation' || d.kind === 'news' || d.kind === 'tips' || d.kind === 'verifications')
    ) {
      return false;
    }
    return true;
  });

  const [kind, setKind] = useState<ApprovalDomainKind | null>(null);
  const active = domains.find((d) => d.kind === kind) ?? domains[0];

  const pendingReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'Pending Review' || r.status === 'Draft').length,
    [reports],
  );
  const pendingDonationsCount = useMemo(
    () =>
      donations.filter((d) => {
        const st = String((d as unknown as { status?: string }).status ?? '');
        return st === 'pending' || st === 'Pending Review';
      }).length,
    [donations],
  );

  if (!active) {
    return (
      <p className="rounded-2xl bg-slate-100 p-4 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">
        {dt('Nuk keni qasje në asnjë fushë të kësaj rrjedhe.')}
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <header className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-2xs sm:p-5 dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white dark:bg-blue-600">
            <ListChecks className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-black uppercase tracking-[0.15em] text-blue-700 dark:text-cyan-400">
              Qendra e Aprovimeve · Departamente të Ndara
            </span>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Aprovimet sipas Sektorit (Raportime · Donacione · Shëndetësi · Lajme · Ide · Verifikime)
            </h1>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm dark:text-slate-300">
              Çdo sektor është i ndarë me sistem të njëjtë fazash — zgjidhni departamentin më poshtë për të shqyrtuar, pranuar, refuzuar ose arkivuar rastet.
            </p>
          </div>
        </div>
      </header>

      {/* Separated Department Switcher */}
      {domains.length > 1 && (
        <div
          role="tablist"
          aria-label={dt('Fusha')}
          className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/85 bg-white p-2 shadow-2xs dark:border-white/10 dark:bg-slate-900"
        >
          {domains.map(({ kind: k, label, icon: Icon }) => {
            const badge =
              k === 'reports'
                ? pendingReportsCount
                : k === 'donation'
                  ? pendingDonationsCount
                  : null;
            const isActive = active.kind === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setKind(k)}
                className={cn(
                  'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-extrabold transition',
                  isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
                {badge !== null && badge > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black',
                      isActive ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Separated Domain Panels */}
      {active.kind === 'reports' ? (
        <ReportQueuesPanel key="reports" />
      ) : active.kind === 'tips' ? (
        <NewsTipsPanel key="tips" />
      ) : active.kind === 'ideas' ? (
        <SimpleApprovalQueue
          key="ideas"
          collectionName="ideas"
          title="Aprovimi i Ideve Qytetare"
          subtitle="Shqyrtoni, pranoni si Prioritet Qytetar ose refuzoni propozimet e reja nga Banka e Ideve."
        />
      ) : active.kind === 'verifications' ? (
        <VerificationAndAdsQueue key="verifications" />
      ) : (
        <DocBoard key={active.kind} kind={active.kind as DocBoardKind} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dedicated Approval Queue for Ideas (Firestore `ideas`)             */
/* ------------------------------------------------------------------ */

type Raw = Record<string, any> & { id: string };

function SimpleApprovalQueue({
  collectionName,
  title,
  subtitle,
}: {
  collectionName: string;
  title: string;
  subtitle: string;
}) {
  const [rows, setRows] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  useEffect(() => {
    setLoading(true);
    const q = query(collection(db, collectionName), orderBy('createdAt', 'desc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        setRows(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [collectionName]);

  const filtered = useMemo(() => {
    if (stageFilter === 'all') return rows;
    return rows.filter((r) => {
      const st = String(r.status ?? 'pending').toLowerCase();
      if (stageFilter === 'pending') return st === 'pending' || st === 'new' || !r.status;
      if (stageFilter === 'approved') return st === 'approved' || st === 'published' || st === 'priority';
      return st === 'rejected';
    });
  }, [rows, stageFilter]);

  const setStatus = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, collectionName, id), { status, reviewedAt: new Date().toISOString() });
      toast.success(status === 'approved' ? 'U aprovua me sukses.' : 'U refuzua.');
    } catch {
      toast.error('Nuk u arrit përditësimi i statusit.');
    }
  };

  const removeRow = async (id: string) => {
    try {
      await deleteDoc(doc(db, collectionName, id));
      toast.success('U fshi nga lista.');
    } catch {
      toast.error('Fshirja dështoi.');
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/85 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ['all', 'Të gjitha'],
            ['pending', 'Në pritje'],
            ['approved', 'Të aprovuara'],
            ['rejected', 'Të refuzuara'],
          ] as const).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStageFilter(id)}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-bold transition',
                stageFilter === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200',
              )}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="py-8 text-center text-xs font-semibold text-slate-500">Duke ngarkuar listën...</p>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs font-semibold text-slate-500 dark:border-white/10">
          Nuk ka asnjë rekord në këtë fazë.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/10">
          {filtered.map((item) => (
            <div key={item.id} className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-slate-900 dark:text-white">
                  {item.title || item.reference || item.id}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {[item.category, item.scope, shortDate(item.createdAt)].filter(Boolean).join(' · ')}
                </p>
                {item.solution && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{item.solution}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStatus(item.id, 'approved')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Prano</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatus(item.id, 'rejected')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Refuzo</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeRow(item.id)}
                  aria-label="Fshij"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-white/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Dedicated Approval Queue for Verified Tick Requests & Ad Inquiries */
/* ------------------------------------------------------------------ */

function VerificationAndAdsQueue() {
  const [subTab, setSubTab] = useState<'verify' | 'ads'>('verify');
  const [verifyRows, setVerifyRows] = useState<Raw[]>([]);
  const [adRows, setAdRows] = useState<Raw[]>([]);

  useEffect(() => {
    const qv = query(collection(db, 'verification_requests'), orderBy('createdAt', 'desc'), limit(80));
    const u1 = onSnapshot(qv, (s) => setVerifyRows(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {});
    const qa = query(collection(db, 'adInquiries'), orderBy('createdAt', 'desc'), limit(80));
    const u2 = onSnapshot(qa, (s) => setAdRows(s.docs.map((d) => ({ ...d.data(), id: d.id }))), () => {});
    return () => {
      u1();
      u2();
    };
  }, []);

  const approveVerification = async (row: Raw) => {
    try {
      await updateDoc(doc(db, 'verification_requests', row.id), {
        status: 'approved',
        reviewedAt: new Date().toISOString(),
      });
      if (row.userId) {
        await updateDoc(doc(db, 'users', row.userId), { isVerified: true }).catch(() => {});
      }
      toast.success(`Shenja Blu ✓ u aktivizua për ${row.userName || 'qytetarin'}.`);
    } catch {
      toast.error('Nuk u arrit aktivizimi.');
    }
  };

  const rejectDoc = async (col: string, id: string) => {
    try {
      await updateDoc(doc(db, col, id), { status: 'rejected', reviewedAt: new Date().toISOString() });
      toast.success('Kërkesa u refuzua.');
    } catch {
      toast.error('Gabim gjatë refuzimit.');
    }
  };

  const approveAdInquiry = async (id: string) => {
    try {
      await updateDoc(doc(db, 'adInquiries', id), { status: 'approved', reviewedAt: new Date().toISOString() });
      toast.success('Kërkesa për reklamë u aprovua.');
    } catch {
      toast.error('Gabim gjatë aprovimit.');
    }
  };

  const activeRows = subTab === 'verify' ? verifyRows : adRows;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/85 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            Kërkesat për Shenjën Blu ✓ & Partneritete Reklamuese
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Të ndara plotësisht nga raportimet — miratoni abonimet Zëri Verified ose kërkesat e reklamuesve me 1 klik.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('verify')}
            className={cn(
              'rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition',
              subTab === 'verify' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
            )}
          >
            Shenja Blu ✓ ({verifyRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ads')}
            className={cn(
              'rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition',
              subTab === 'ads' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
            )}
          >
            Reklama ({adRows.length})
          </button>
        </div>
      </div>

      {activeRows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs font-semibold text-slate-500 dark:border-white/10">
          Nuk ka asnjë kërkesë në pritje në këtë sektor.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/10">
          {activeRows.map((row) => (
            <div key={row.id} className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-slate-900 dark:text-white">
                  {subTab === 'verify'
                    ? `${row.userName || 'Qytetar'} · ${row.plan === 'yearly' ? '39€/vit' : '4.99€/muaj'}`
                    : row.businessName || row.company || row.name || row.id}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {[row.refCode, row.municipality, row.paymentMethod, row.status || 'pending', shortDate(row.createdAt)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => (subTab === 'verify' ? approveVerification(row) : approveAdInquiry(row.id))}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Prano</span>
                </button>
                <button
                  type="button"
                  onClick={() => rejectDoc(subTab === 'verify' ? 'verification_requests' : 'adInquiries', row.id)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Refuzo</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Donations, health cases, news                                       */
/* ------------------------------------------------------------------ */

/** The records of one kind, live. Donations come from the store, which already listens. */
function useRecords(kind: DocBoardKind): { rows: Raw[]; loading: boolean; error: string | null } {
  const donations = useStore((s) => s.donationCauses);
  const [rows, setRows] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(kind !== 'donation');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind === 'donation') return;
    setLoading(true);
    const source =
      kind === 'health'
        ? query(collection(db, 'healthRegistry'), orderBy('createdAt', 'desc'), limit(STAFF_LIMITS.healthCases))
        : query(collection(db, 'newsArticles'), orderBy('createdAt', 'desc'), limit(STAFF_LIMITS.newsArticles));
    return onSnapshot(
      source,
      (snapshot) => {
        setRows(snapshot.docs.map((d) => ({ ...d.data(), id: d.id })));
        setError(null);
        setLoading(false);
      },
      (caught) => {
        setError(caught?.message || dt('Lista nuk u ngarkua.'));
        setLoading(false);
      },
    );
  }, [kind]);

  return kind === 'donation' ? { rows: donations as unknown as Raw[], loading: false, error: null } : { rows, loading, error };
}

function describe(kind: DocBoardKind, row: Raw): Omit<BoardItem, 'stage'> {
  if (kind === 'donation') {
    return {
      id: row.id,
      title: row.title || row.id,
      subtitle: row.category,
      meta: shortDate(row.createdAt),
      ageDays: daysSince(row.createdAt),
    };
  }
  if (kind === 'health') {
    return {
      id: row.id,
      title: row.isAnonymous ? row.trackingId || dt('Rast anonim') : row.fullName || row.trackingId || row.id,
      subtitle: [row.municipality, row.category].filter(Boolean).join(' · '),
      meta: shortDate(row.createdAt),
      tag: row.urgency,
      ageDays: daysSince(row.createdAt),
      urgent: /kritik|urgjent/i.test(String(row.urgency ?? '')),
    };
  }
  return {
    id: row.id,
    title: row.title || row.id,
    subtitle: [row.municipality, row.category].filter(Boolean).join(' · '),
    meta: shortDate(row.date || row.createdAt),
    ageDays: daysSince(row.date || row.createdAt),
  };
}

function DocBoard({ kind }: { kind: DocBoardKind }) {
  const currentUser = useStore((s) => s.currentUser);
  const scope = useStore((s) => s.userMunicipality);
  const { rows, loading, error } = useRecords(kind);

  const actor = useMemo<Actor>(
    () => ({
      uid: currentUser?.id ?? '',
      role: currentUser?.role ?? '',
      municipality: currentUser?.municipality ?? '',
      permissions: currentUser?.permissions ?? [],
    }),
    [currentUser?.id, currentUser?.role, currentUser?.municipality, currentUser?.permissions],
  );

  const scoped = useMemo(() => {
    if (kind === 'donation' || !isSpecificScope(scope)) return rows;
    const wanted = normalizeScope(scope);
    return rows.filter((r) => normalizeScope(r.municipality) === wanted);
  }, [kind, rows, scope]);

  const byId = useMemo(() => new Map(scoped.map((r) => [r.id, r])), [scoped]);
  const items = useMemo<BoardItem[]>(
    () => scoped.map((r) => ({ ...describe(kind, r), stage: docStage(kind, r) })),
    [kind, scoped],
  );

  const check = useCallback(
    (item: BoardItem, target: StageKey): MoveCheck => {
      const raw = byId.get(item.id);
      if (!raw) return { ok: false, reason: dt('Nuk është më në listë.') };
      const plan = planDocMove(kind, raw, target, actor);
      return plan.ok === false ? { ok: false, reason: plan.reason } : { ok: true, note: plan.needsReason ? 'required' : 'none' };
    },
    [byId, kind, actor],
  );

  const move = useCallback(
    async (item: BoardItem, target: StageKey, note: string) => {
      const raw = byId.get(item.id);
      if (!raw) throw new Error(dt('Nuk është më në listë.'));
      const plan = planDocMove(kind, raw, target, actor);
      if (plan.ok === false) throw new Error(plan.reason);

      for (const [index, action] of plan.actions.entries()) {
        const needsReason = Boolean(DECISION_KINDS[kind].actions[action]?.needsReason);
        try {
          await takeDecision(kind as Parameters<typeof takeDecision>[0], item.id, action, needsReason ? { reason: note } : {});
        } catch (caught) {
          const message = (caught as Error)?.message || dt('Serveri e refuzoi.');
          throw new Error(
            index > 0
              ? `${dt('Hapi')} ${index + 1}/${plan.actions.length}: ${message} (${dt('rekordi mbeti në një fazë të ndërmjetme')})`
              : message,
          );
        }
      }
    },
    [byId, kind, actor],
  );

  return <StageBoard kind={kind} items={items} loading={loading} error={error} check={check} move={move} />;
}
