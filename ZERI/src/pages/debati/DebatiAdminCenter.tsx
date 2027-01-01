import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  Database,
  FileText,
  Film,
  FolderTree,
  Globe,
  KeyRound,
  Lock,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import {
  adminAssignRole,
  adminBulkModeration,
  adminDecideCampaign,
  adminExportCitizenData,
  adminFetchAuditLogs,
  adminFetchPolicies,
  adminFetchRoles,
  adminFetchSla,
  adminModerationAction,
  adminPublishPolicy,
  adminResolveAppeal,
  adminRestrictGroup,
  adminSendBroadcast,
  adminUpdateFlags,
  adminUserAction,
  adminVerifyAuditChain,
  adminVerifyIdentity,
  fetchDebatiAdminOverview,
  fetchDebatiAdminUsers,
  fetchDebatiGroups,
  type DebatiAdminOverview,
  type DebatiAdminRole,
  type DebatiAdminSla,
  type DebatiAuditChainVerification,
  type DebatiContentPolicy,
  type DebatiFeatureFlags,
  type DebatiGroup,
  type DebatiIdentity,
} from '../../lib/debati/debatiClient';
import { DebatiAvatar, DebatiVerifiedTick, formatRelativeSq } from './DebatiBadge';

interface Props {
  adminRole: DebatiAdminRole | null;
  permissions: string[];
  onFlagsUpdated: (flags: DebatiFeatureFlags) => void;
  onExitAdmin: () => void;
}

type AdminModuleId =
  | 'overview'
  | 'users'
  | 'identity'
  | 'posts'
  | 'stories'
  | 'reels'
  | 'groups'
  | 'moderation'
  | 'reports'
  | 'media'
  | 'comments'
  | 'messaging_safety'
  | 'ads'
  | 'analytics'
  | 'municipalities'
  | 'roles'
  | 'security'
  | 'audit'
  | 'config'
  | 'flags'
  | 'notifications'
  | 'support'
  | 'policies'
  | 'privacy';

const MODULES: Array<{ id: AdminModuleId; num: number; label: string; perm: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', num: 1, label: 'Executive Overview', perm: 'overview', icon: Activity },
  { id: 'users', num: 2, label: 'User Management', perm: 'users', icon: Users },
  { id: 'identity', num: 3, label: 'Identity & Verification', perm: 'users', icon: BadgeCheck },
  { id: 'posts', num: 4, label: 'Posts Management', perm: 'moderation', icon: FileText },
  { id: 'stories', num: 5, label: 'Stories Management', perm: 'media', icon: Sparkles },
  { id: 'reels', num: 6, label: 'Reels Management', perm: 'media', icon: Video },
  { id: 'groups', num: 7, label: 'Groups Management', perm: 'groups', icon: FolderTree },
  { id: 'moderation', num: 8, label: 'Community Moderation', perm: 'moderation', icon: ShieldAlert },
  { id: 'reports', num: 9, label: 'Reports & Appeals', perm: 'moderation', icon: AlertTriangle },
  { id: 'media', num: 10, label: 'Media Management', perm: 'media', icon: Film },
  { id: 'comments', num: 11, label: 'Comments & Discussions', perm: 'moderation', icon: MessageSquare },
  { id: 'messaging_safety', num: 12, label: 'Messaging Safety', perm: 'moderation', icon: Lock },
  { id: 'ads', num: 13, label: 'Advertising Management', perm: 'ads', icon: Megaphone },
  { id: 'analytics', num: 14, label: 'Analytics & Insights', perm: 'analytics', icon: BarChart3 },
  { id: 'municipalities', num: 15, label: 'Municipality Management', perm: 'notifications', icon: Globe },
  { id: 'roles', num: 16, label: 'Roles & Permissions', perm: 'roles', icon: KeyRound },
  { id: 'security', num: 17, label: 'Security Center', perm: 'audit', icon: ShieldCheck },
  { id: 'audit', num: 18, label: 'Audit Logs (SHA-256)', perm: 'audit', icon: FileText },
  { id: 'config', num: 19, label: 'System Configuration', perm: 'settings', icon: Sliders },
  { id: 'flags', num: 20, label: 'Feature Flags', perm: 'settings', icon: Settings },
  { id: 'notifications', num: 21, label: 'Notifications', perm: 'notifications', icon: Bell },
  { id: 'support', num: 22, label: 'Support Center & SLA', perm: 'moderation', icon: Activity },
  { id: 'policies', num: 23, label: 'Content Policies', perm: 'settings', icon: BookOpen },
  { id: 'privacy', num: 24, label: 'Data & Privacy Mgmt', perm: 'users', icon: Database },
];

const ROLE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'none', label: 'Pa rol në Admin Debati' },
  { id: 'super_admin', label: 'Super Admin (Qasje e plotë në Debat)' },
  { id: 'admin', label: 'Admin' },
  { id: 'moderator', label: 'Moderator Përmbajtjeje' },
  { id: 'group_moderator', label: 'Moderator Grupesh' },
  { id: 'ads_manager', label: 'Menaxher Reklamash' },
  { id: 'analytics_viewer', label: 'Analist (Vetëm Lexim)' },
  { id: 'support_agent', label: 'Agjent Mbështetjeje' },
];

export function DebatiAdminCenter({
  adminRole,
  permissions,
  onFlagsUpdated,
  onExitAdmin,
}: Props) {
  const [activeModule, setActiveModule] = useState<AdminModuleId>('overview');
  const [overview, setOverview] = useState<DebatiAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);

  // Module B: Users & Roles
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<Array<DebatiIdentity & { isBanned: boolean; debatiRestricted: boolean; debatiRole: string | null }>>([]);
  const [rolesList, setRolesList] = useState<Array<{ uid: string; role: string; name?: string; updatedAt?: string }>>([]);
  const [roleUidInput, setRoleUidInput] = useState('');
  const [roleSelect, setRoleSelect] = useState('moderator');
  const [confirmAction, setConfirmAction] = useState<{ uid: string; name: string; action: 'restrict' | 'ban' | 'restore' } | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Module C & F: Direct moderation & appeal notes
  const [appealNoteMap, setAppealNoteMap] = useState<Record<string, string>>({});
  const [directTargetKind, setDirectTargetKind] = useState<'post' | 'story'>('post');
  const [directTargetId, setDirectTargetId] = useState('');

  // Module D: Groups
  const [allGroups, setAllGroups] = useState<DebatiGroup[]>([]);

  // Module G: Broadcast
  const [bcTitle, setBcTitle] = useState('');
  const [bcMsg, setBcMsg] = useState('');
  const [bcMuni, setBcMuni] = useState('all');

  // Module I: Audit Logs + P5 Hash-Chain, SLA, Policies, Privacy Export & Bulk Quarantine
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; seq?: number; entryHash?: string; actorUid: string; actorName: string; action: string; targetId: string; createdAt: string }>>([]);
  const [auditFilter, setAuditFilter] = useState('');
  const [auditChainStatus, setAuditChainStatus] = useState<DebatiAuditChainVerification | null>(null);
  const [sla, setSla] = useState<DebatiAdminSla | null>(null);
  const [policies, setPolicies] = useState<DebatiContentPolicy[]>([]);
  const [policyTitle, setPolicyTitle] = useState('');
  const [policyBody, setPolicyBody] = useState('');
  const [privacyUid, setPrivacyUid] = useState('');
  const [privacyExportPreview, setPrivacyExportPreview] = useState<string | null>(null);
  const [bulkIdsInput, setBulkIdsInput] = useState('');
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);

  const canAccess = useCallback(
    (perm: string) => adminRole === 'super_admin' || permissions.includes(perm),
    [adminRole, permissions],
  );

  const refreshOverview = useCallback(async () => {
    setLoading(true);
    setAccessDenied(null);
    try {
      const [data, slaData] = await Promise.all([
        fetchDebatiAdminOverview(),
        adminFetchSla().catch(() => null),
      ]);
      setOverview(data);
      if (slaData) setSla(slaData);
    } catch (err) {
      setAccessDenied((err as Error)?.message || 'Qasja në Admin Debati është e kufizuar vetëm për stafin e autorizuar.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!adminRole) {
      setLoading(false);
      setAccessDenied('Nuk keni leje administrative për Admin Debati (403).');
      return;
    }
    void refreshOverview();
  }, [adminRole, refreshOverview]);

  useEffect(() => {
    if (!adminRole) return;
    if ((activeModule === 'users' || activeModule === 'identity' || activeModule === 'roles' || activeModule === 'privacy') && canAccess('users')) {
      void fetchDebatiAdminUsers(userQuery).then(setUsers).catch(() => {});
      if (canAccess('roles')) void adminFetchRoles().then(setRolesList).catch(() => {});
    }
    if (activeModule === 'groups' && canAccess('groups')) {
      void fetchDebatiGroups().then((r) => setAllGroups(r.groups)).catch(() => {});
    }
    if ((activeModule === 'audit' || activeModule === 'security') && canAccess('audit')) {
      void adminFetchAuditLogs().then(setAuditLogs).catch(() => {});
      void adminVerifyAuditChain().then(setAuditChainStatus).catch(() => {});
    }
    if (activeModule === 'policies' && canAccess('settings')) {
      void adminFetchPolicies().then(setPolicies).catch(() => {});
    }
  }, [activeModule, adminRole, canAccess, userQuery]);

  if (!adminRole || accessDenied) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-10 text-center shadow-xs dark:border-rose-500/30 dark:bg-slate-900">
        <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
        <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">Qasja e Ndaluar · Admin Debati</h2>
        <p className="mt-1 text-xs text-slate-500">
          {accessDenied || 'Ky panel është i ndarë dhe i mbrojtur me kontroll të roleve në backend.'}
        </p>
        <button
          type="button"
          onClick={onExitAdmin}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Kthehu në Debatin Qytetar
        </button>
      </div>
    );
  }

  const metrics = overview?.metrics;
  const flags = overview?.flags;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Enterprise Admin Sidebar */}
      <aside className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-black tracking-wide text-blue-600 dark:text-sky-400">
              <ShieldCheck className="h-4 w-4" /> ADMIN DEBATI
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {adminRole}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Administratë e pavarur nga Zëri kryesor · E lidhur me llogarinë tuaj Zëri.
          </p>
        </div>

        <nav className="max-h-[62vh] space-y-0.5 overflow-y-auto pr-1">
          {MODULES.filter((m) => canAccess(m.perm)).map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveModule(m.id)}
                className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11.5px] font-semibold transition ${
                  activeModule === m.id
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span className="w-4 shrink-0 text-[10px] opacity-65">{m.num}.</span>
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 pt-2 dark:border-slate-800">
          <button
            type="button"
            onClick={onExitAdmin}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> Kthehu te Rrjeti Social
          </button>
        </div>
      </aside>

      {/* Main Enterprise Module Canvas */}
      <section className="space-y-4 lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              {MODULES.find((m) => m.id === activeModule)?.label}
            </h1>
            <p className="text-xs text-slate-500">
              Çdo veprim administrativ verifikohet në server dhe regjistrohet në Regjistrin e Auditimit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshOverview()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Rifresko
          </button>
        </div>

        {/* MODULE A: OVERVIEW */}
        {activeModule === 'overview' && metrics && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Qytetarë të Regjistruar', value: metrics.registeredUsers },
                { label: 'Postime Aktive', value: metrics.posts },
                { label: 'Komente & Përgjigje', value: metrics.comments },
                { label: 'Stories (24h)', value: metrics.stories },
                { label: 'Grupe Gjithsej', value: metrics.groups },
                { label: 'Nën-Grupe të Ndërthurura', value: metrics.nestedGroups },
                { label: 'Debate të Strukturuara', value: metrics.debates },
                { label: 'Ngjarje Komunitare', value: metrics.events },
                { label: 'Raportime në Pritje', value: metrics.pendingReports },
                { label: 'Ankesa Moderimi', value: metrics.pendingAppeals },
                { label: 'Fushata në Pritje', value: metrics.pendingCampaigns },
                { label: 'Buxhet i Miratuar Reklamash', value: `${metrics.approvedAdBudgetEur} €` },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="text-[11px] font-medium text-slate-500">{kpi.label}</div>
                  <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-xs dark:border-emerald-500/20 dark:bg-emerald-500/10">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Shëndeti i Sistemit, SLA (24h) & Privatësia e Mesazheve
                </span>
                {sla && (
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    SLA Compliance: {sla.compliancePct}% · Overdue: {sla.overdueReports + sla.overdueAppeals}
                  </span>
                )}
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                24 Module Enterprise Aktive · Identiteti Qendror Zëri: I sinkronizuar · Audit Log: Append-only me SHA-256 Hash-Chain · Mesazhet private 1:1 nuk ekspozohen.
              </p>
            </div>
          </div>
        )}

        {/* MODULE 3: IDENTITY & VERIFICATION */}
        {activeModule === 'identity' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Verifikimi i Identitetit Qytetar (Blue Tick)</h3>
            <p className="mt-1 text-slate-500">Miratoni ose revokoni shenjën e verifikimit me regjistrim të detyrueshëm në Audit Log (SHA-256).</p>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <div key={u.uid} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-2">
                    <DebatiAvatar name={u.name} src={u.avatar} size="sm" />
                    <div>
                      <div className="flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                        {u.name} {u.isVerified && <DebatiVerifiedTick size={13} />}
                      </div>
                      <div className="text-[11px] text-slate-500">@{u.username} · {u.municipality}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminVerifyIdentity(u.uid, !u.isVerified);
                      setUsers(await fetchDebatiAdminUsers(userQuery));
                      toast.success(u.isVerified ? 'Verifikimi u revokua.' : 'Qytetari u verifikua zyrtarisht.');
                    }}
                    className={`rounded-lg px-3 py-1 text-[11px] font-semibold ${
                      u.isVerified ? 'border border-rose-300 text-rose-700 dark:border-rose-500/40 dark:text-rose-300' : 'bg-blue-600 text-white'
                    }`}
                  >
                    {u.isVerified ? 'Revoko Verifikimin' : 'Verifiko Identitetin'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MODULES 4, 5, 6, 11, 12: POSTS / STORIES / REELS / COMMENTS / MESSAGING SAFETY */}
        {(activeModule === 'posts' || activeModule === 'stories' || activeModule === 'reels' || activeModule === 'comments' || activeModule === 'messaging_safety') && (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">
              Veprime Masive Server-Side ({MODULES.find((m) => m.id === activeModule)?.label})
            </h3>
            <p className="text-slate-500">
              Vendosni ID-të të ndara me presje (maks. 50) për moderim masiv atomik me gjurmim SHA-256 në Audit Log.
            </p>
            <textarea
              rows={3}
              value={bulkIdsInput}
              onChange={(e) => setBulkIdsInput(e.target.value)}
              placeholder="p.sh. id_1, id_2, id_3..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['hide_posts', 'Fshih Postimet (Bulk)'],
                  ['restore_posts', 'Rikthe Postimet (Bulk)'],
                  ['hide_stories', 'Hiq Stories 24h (Bulk)'],
                  ['quarantine_reels', 'Karantino Reels (Bulk)'],
                ] as const
              ).map(([act, lbl]) => (
                <button
                  key={act}
                  type="button"
                  disabled={bulkProcessing}
                  onClick={async () => {
                    const ids = bulkIdsInput.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
                    if (ids.length === 0) return toast.error('Shkruani të paktën një ID.');
                    setBulkProcessing(true);
                    try {
                      const res = await adminBulkModeration(act, ids);
                      setBulkIdsInput('');
                      toast.success(`U përpunuan ${res.processed} elemente (${res.failed.length} të dështuara).`);
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setBulkProcessing(false);
                    }
                  }}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* MODULE B / 16: USER MANAGEMENT & DEBATI RBAC ROLES */}
        {(activeModule === 'users' || activeModule === 'roles') && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Kërko përdorues sipas emrit, @username ose komunës..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <div key={u.uid} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <DebatiAvatar name={u.name} src={u.avatar} size="sm" />
                      <div>
                        <div className="flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                          {u.name}
                          {u.isVerified && <DebatiVerifiedTick size={13} />}
                          <span className="font-normal text-slate-400">@{u.username}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          UID: <code className="text-[10px]">{u.uid}</code> · {u.municipality}
                          {u.debatiRole && (
                            <span className="ml-2 rounded-md bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                              Rol Debati: {u.debatiRole}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {u.isBanned || u.debatiRestricted ? (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ uid: u.uid, name: u.name, action: 'restore' })}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Rikthe Llogarinë
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ uid: u.uid, name: u.name, action: 'restrict' })}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                          >
                            Kufizo
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ uid: u.uid, name: u.name, action: 'ban' })}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Blloko
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Assign Separate Admin Debati Roles (Super Admin only) */}
            {canAccess('roles') && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Caktimi i Roleve të Admin Debati (pa dhënë qasje në Zëri /admin)
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={roleUidInput}
                    onChange={(e) => setRoleUidInput(e.target.value)}
                    placeholder="UID i llogarisë Zëri..."
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <select
                    value={roleSelect}
                    onChange={(e) => setRoleSelect(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!roleUidInput.trim()) return;
                      await adminAssignRole(roleUidInput.trim(), roleSelect);
                      setRoleUidInput('');
                      setRolesList(await adminFetchRoles());
                      toast.success('Roli i Admin Debati u përditësua.');
                    }}
                    className="rounded-xl bg-blue-600 px-4 py-1.5 font-semibold text-white"
                  >
                    Ruaj Rolin
                  </button>
                </div>

                {rolesList.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {rolesList.map((r) => (
                      <div key={r.uid} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-950">
                        <span><strong>{r.name || r.uid}</strong> — {r.role}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminAssignRole(r.uid, 'none');
                            setRolesList(await adminFetchRoles());
                            toast.success('Roli u hoq.');
                          }}
                          className="text-rose-600 hover:underline"
                        >
                          Hiq lejen
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* MODULE C / 9 / 22: CONTENT MODERATION, REPORTS, APPEALS & SLA */}
        {(activeModule === 'moderation' || activeModule === 'reports' || activeModule === 'support') && overview && (
          <div className="space-y-4">
            {sla && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-500">SLA Compliance (24h)</div>
                  <div className="mt-1 text-lg font-black text-emerald-600">{sla.compliancePct}%</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-500">Raportime të Hapura</div>
                  <div className="mt-1 text-lg font-black text-slate-900 dark:text-white">{sla.openReports}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-500">Tejkalim SLA (&gt;24h)</div>
                  <div className="mt-1 text-lg font-black text-rose-600">{sla.overdueReports + sla.overdueAppeals}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-500">Ankesa në Pritje</div>
                  <div className="mt-1 text-lg font-black text-amber-600">{sla.openAppeals}</div>
                </div>
              </div>
            )}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white">Raportimet e Përmbajtjes ({overview.reports.length})</h3>
                {selectedReportIds.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkProcessing}
                    onClick={async () => {
                      setBulkProcessing(true);
                      try {
                        const res = await adminBulkModeration('resolve_reports', selectedReportIds);
                        setSelectedReportIds([]);
                        await refreshOverview();
                        toast.success(`${res.processed} raportime u zgjidhën masivisht në server.`);
                      } finally {
                        setBulkProcessing(false);
                      }
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {bulkProcessing ? 'Duke procesuar...' : `Mbyll të Zgjedhurat (${selectedReportIds.length})`}
                  </button>
                )}
              </div>
              {overview.reports.length === 0 ? (
                <p className="mt-2 text-slate-500">Radha e moderimit është e pastër.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {overview.reports.map((rep) => (
                    <div key={rep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedReportIds.includes(rep.id)}
                          onChange={(e) =>
                            setSelectedReportIds((prev) =>
                              e.target.checked ? [...prev, rep.id] : prev.filter((id) => id !== rep.id),
                            )
                          }
                          className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                        />
                        <div>
                          <span className="font-bold text-slate-900 dark:text-white">
                            [{rep.kind || 'post'}] Arsyeja: {rep.reason}
                          </span>
                          {rep.details && <p className="text-slate-500">{rep.details}</p>}
                          <div className="text-[11px] text-slate-400">Objekti: {rep.targetId} · Statusi: {rep.status || 'open'}</div>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        {rep.targetId && (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminModerationAction('post', rep.targetId!, 'hide');
                              toast.success('Postimi u fsheh nga rrjedha publike.');
                            }}
                            className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white"
                          >
                            Fshih Postimin
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await adminModerationAction('report', rep.id, 'resolve');
                            await refreshOverview();
                            toast.success('Raportimi u mbyll.');
                          }}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                        >
                          Shëno të Shqyrtuar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-bold text-slate-900 dark:text-white">Ankesat e Qytetarëve ({overview.appeals.length})</h3>
              {overview.appeals.length === 0 ? (
                <p className="mt-2 text-slate-500">Nuk ka ankesa në pritje.</p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {overview.appeals.map((ap) => (
                    <div key={ap.id} className="space-y-2 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white">{ap.userName}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800">
                          {ap.status}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{ap.reason}</p>
                      {ap.status === 'pending' && (
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={appealNoteMap[ap.id] || ''}
                            onChange={(e) => setAppealNoteMap((prev) => ({ ...prev, [ap.id]: e.target.value }))}
                            placeholder="Shënimi i moderatorit..."
                            className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await adminResolveAppeal(ap.id, 'approved', appealNoteMap[ap.id] || '');
                              await refreshOverview();
                              toast.success('Ankesa u miratua.');
                            }}
                            className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                          >
                            Mirato
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminResolveAppeal(ap.id, 'rejected', appealNoteMap[ap.id] || '');
                              await refreshOverview();
                              toast.success('Ankesa u refuzua.');
                            }}
                            className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
                          >
                            Refuzo
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODULE D: GROUPS & NESTED GROUPS MANAGEMENT */}
        {activeModule === 'groups' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Të gjitha Grupet & Hierarkia ({allGroups.length})</h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {allGroups.map((g) => (
                <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {'— '.repeat(g.depth || 0)}
                      {g.name}
                    </span>
                    <span className="ml-2 text-slate-400">
                      (Niveli {(g.depth || 0) + 1} · {g.privacy} · {g.membersCount} anëtarë · Themelues: {g.ownerName})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminRestrictGroup(g.id, !g.isRestricted);
                      const refreshed = await fetchDebatiGroups();
                      setAllGroups(refreshed.groups);
                      toast.success('Gjendja e grupit u përditësua.');
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
                  >
                    {g.isRestricted ? 'Hiq Kufizimin' : 'Kufizo Grupin'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MODULE E: ADVERTISING CAMPAIGN APPROVALS */}
        {activeModule === 'ads' && overview && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Miratimi i Fushatave të Debati Ads ({overview.campaigns.length})</h3>
            {overview.campaigns.length === 0 ? (
              <p className="text-slate-500">Nuk ka fushata reklamuese të regjistruara.</p>
            ) : (
              overview.campaigns.map((c) => (
                <div key={c.id} className="rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white">{c.businessName} — {c.headline}</span>
                      <div className="text-[11px] text-slate-500">
                        Formati: {c.format} · Komuna: {c.municipality} · Buxheti: {c.budgetEur} € · Statusi: <strong>{c.status}</strong>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Shfaqje: {c.impressions || 0} · Arritje unike: {c.uniqueReach || 0} · Klikime: {c.clicks || 0}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDecideCampaign(c.id, 'approve');
                          await refreshOverview();
                          toast.success('Fushata u miratua dhe u aktivizua.');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mirato
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDecideCampaign(c.id, 'suspend');
                          await refreshOverview();
                          toast.success('Fushata u pezullua.');
                        }}
                        className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white"
                      >
                        Pezullo
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminDecideCampaign(c.id, 'reject');
                          await refreshOverview();
                          toast.success('Fushata u refuzua.');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Refuzo
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* MODULE F: STORIES & MEDIA MANAGEMENT */}
        {activeModule === 'media' && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Moderimi i Drejtpërdrejtë i Stories dhe Mediave</h3>
            <p className="text-slate-500">
              Skedarët e mëdhenj ruhen në Firebase Cloud Storage (jo në dokumente të databazës), ndërsa Stories skadojnë automatikisht pas 24 orësh.
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                value={directTargetKind}
                onChange={(e) => setDirectTargetKind(e.target.value as 'post' | 'story')}
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="story">Story (24h)</option>
                <option value="post">Postim me Media</option>
              </select>
              <input
                type="text"
                value={directTargetId}
                onChange={(e) => setDirectTargetId(e.target.value)}
                placeholder="ID e Story ose Postimit..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!directTargetId.trim()) return;
                  await adminModerationAction(directTargetKind, directTargetId.trim(), 'hide');
                  setDirectTargetId('');
                  toast.success('Media u fsheh menjëherë.');
                }}
                className="rounded-xl bg-rose-600 px-3.5 py-2 font-semibold text-white"
              >
                Fshih Median
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!directTargetId.trim()) return;
                  await adminModerationAction(directTargetKind, directTargetId.trim(), 'restore');
                  setDirectTargetId('');
                  toast.success('Media u rikthye.');
                }}
                className="rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white"
              >
                Rikthe
              </button>
            </div>
          </div>
        )}

        {/* MODULE G / 15 / 21: NOTIFICATION BROADCASTS & MUNICIPALITIES */}
        {(activeModule === 'notifications' || activeModule === 'municipalities') && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Dërgo Njoftim Zyrtar në Debatin Qytetar</h3>
            <input
              type="text"
              value={bcTitle}
              onChange={(e) => setBcTitle(e.target.value)}
              placeholder="Titulli i njoftimit..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              value={bcMsg}
              onChange={(e) => setBcMsg(e.target.value)}
              rows={3}
              placeholder="Përmbajtja e njoftimit..."
              className="w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex items-center justify-between gap-2">
              <select
                value={bcMuni}
                onChange={(e) => setBcMuni(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="all">Gjithë Kosova (Global)</option>
                {KOSOVO_MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  await adminSendBroadcast(bcTitle.trim(), bcMsg.trim(), bcMuni);
                  setBcTitle('');
                  setBcMsg('');
                  toast.success('Njoftimi u shpërnda në kohë reale.');
                }}
                className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white"
              >
                Shpërndaj Njoftimin
              </button>
            </div>
          </div>
        )}

        {/* MODULE H: ANALYTICS */}
        {activeModule === 'analytics' && metrics && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Analitika Reale e Angazhimit (Pa Shifra të Sajura)</h3>
            <div className="space-y-3 pt-2">
              {[
                {
                  label: 'Raporti Komente / Postime',
                  val: metrics.posts > 0 ? (metrics.comments / metrics.posts).toFixed(2) : '0.00',
                },
                {
                  label: 'Përqindja e Nën-Grupeve në Hierarki',
                  val: metrics.groups > 0 ? `${Math.round((metrics.nestedGroups / metrics.groups) * 100)}%` : '0%',
                },
                {
                  label: 'Debate Qytetare Aktive & të Arkivuara',
                  val: String(metrics.debates),
                },
                {
                  label: 'Të Hyra të Kontraktuara nga Fushatat Aktive',
                  val: `${metrics.approvedAdBudgetEur} €`,
                },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-950">
                  <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                  <span className="text-sm font-black text-slate-900 dark:text-white">{row.val}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MODULE 17 & 18: SECURITY CENTER & AUDIT LOGS (SHA-256 HASH-CHAIN) */}
        {(activeModule === 'audit' || activeModule === 'security') && (() => {
          const filteredLogs = auditFilter.trim()
            ? auditLogs.filter((l) =>
                `${l.action} ${l.actorName} ${l.targetId}`.toLowerCase().includes(auditFilter.trim().toLowerCase()),
              )
            : auditLogs;
          return (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white">
                    Regjistri i Pandryshueshëm i Auditimit — SHA-256 Hash-Chain ({filteredLogs.length})
                  </h3>
                  {auditChainStatus && (
                    <p className={`mt-0.5 text-[11px] font-semibold ${auditChainStatus.valid ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {auditChainStatus.valid
                        ? `✓ Integriteti i Zinxhirit: 100% i verifikuar (${auditChainStatus.total} hyrje · hash: ${auditChainStatus.latestHash.slice(0, 14)}...)`
                        : `⚠ Thyerje e zinxhirit në seq #${auditChainStatus.brokenAtSeq}`}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const v = await adminVerifyAuditChain();
                      setAuditChainStatus(v);
                      toast.success(v.valid ? 'Zinxhiri SHA-256 u verifikua 100% i paprekur.' : 'U zbulua anomali në zinxhirin audit!');
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                  >
                    Verifiko Hash-Chain
                  </button>
                  <input
                    type="search"
                    value={auditFilter}
                    onChange={(e) => setAuditFilter(e.target.value)}
                    placeholder="Filtro sipas aktorit, veprimit ose ID..."
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  {filteredLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const csv = [
                          'seq,action,targetId,actorName,createdAt,entryHash',
                          ...filteredLogs.map((l) =>
                            [l.seq ?? '', l.action, l.targetId, l.actorName, l.createdAt, l.entryHash ?? '']
                              .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
                              .join(','),
                          ),
                        ].join('\n');
                        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `debati-audit-${new Date().toISOString().slice(0, 10)}.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Eksporto CSV
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.length === 0 ? (
                  <p className="py-4 text-slate-500">Nuk ka veprime administrative që përputhen me filtrin.</p>
                ) : (
                  filteredLogs.map((log) => (
                    <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div>
                        {typeof log.seq === 'number' && <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">#{log.seq}</span>}
                        <span className="font-bold text-slate-900 dark:text-white">{log.action}</span>
                        <span className="ml-2 text-slate-500">Objekti: {log.targetId}</span>
                        {log.entryHash && <span className="ml-2 font-mono text-[10px] text-emerald-600">{log.entryHash.slice(0, 10)}</span>}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Nga {log.actorName} · {formatRelativeSq(log.createdAt)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}

        {/* MODULE 19 & 20: SYSTEM CONFIGURATION & FEATURE FLAGS */}
        {(activeModule === 'config' || activeModule === 'flags') && flags && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">Kontrolli i Moduleve & Çelësat e Veçorive (Feature Flags)</h3>
              <p className="text-slate-500">
                Çaktivizimi i një moduli zbatohet njëkohësisht në backend dhe frontend pa fshirë asnjë të dhënë ekzistuese.
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  ['stories', 'Stories 24-orëshe'],
                  ['groupCreation', 'Krijimi i Grupeve & Nën-Grupeve'],
                  ['privateMessaging', 'Mesazhet Private (Messenger)'],
                  ['polls', 'Sondazhet në Postime'],
                  ['advertising', 'Debati Ads (Sistemi i Reklamave)'],
                  ['events', 'Ngjarjet & Aktivitetet'],
                  ['publicProfiles', 'Profilet Publike Sociale'],
                  ['videoUploads', 'Ngarkimi i Videove'],
                  ['liveStreaming', 'Transmetimet Live (Faza pasuese)'],
                  ['maintenanceMode', 'Modaliteti i Mirëmbajtjes (Vetëm lexim për publikun)'],
                ] as Array<[keyof DebatiFeatureFlags, string]>
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(flags[key])}
                    onChange={async (e) => {
                      const updated = await adminUpdateFlags({ [key]: e.target.checked });
                      setOverview((prev) => (prev ? { ...prev, flags: updated } : prev));
                      onFlagsUpdated(updated);
                      toast.success('Cilësimi u ruajt në server.');
                    }}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* MODULE 23: CONTENT POLICIES (VERSIONED) */}
        {activeModule === 'policies' && (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Politikat e Përmbajtjes & Versionimi Zyrtar</h3>
            <div className="space-y-2">
              <input
                type="text"
                value={policyTitle}
                onChange={(e) => setPolicyTitle(e.target.value)}
                placeholder="Titulli i politikës (p.sh. Rregullorja e Komunitetit 2027)..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={4}
                value={policyBody}
                onChange={(e) => setPolicyBody(e.target.value)}
                placeholder="Përmbajtja e plotë e politikës..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const created = await adminPublishPolicy(policyTitle.trim(), policyBody.trim());
                    setPolicies((prev) => [created, ...prev]);
                    setPolicyTitle('');
                    setPolicyBody('');
                    toast.success(`Politika v${created.version} u publikua dhe u auditua.`);
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
                className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white"
              >
                Publiko Version të Ri
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {policies.map((p) => (
                <div key={p.id} className="py-2.5">
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span>v{p.version} — {p.title}</span>
                    <span className="text-[11px] font-normal text-slate-400">{p.publishedByName} · {formatRelativeSq(p.publishedAt)}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{p.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MODULE 24: DATA & PRIVACY MANAGEMENT (GDPR EXPORT) */}
        {activeModule === 'privacy' && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-bold text-slate-900 dark:text-white">Menaxhimi i të Dhënave & Eksporti Ligjor (GDPR)</h3>
            <p className="text-slate-500">Eksportoni portofolin e të dhënave të një qytetari (identiteti, postimet, anëtarësimet) me gjurmim të plotë në Audit Log.</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={privacyUid}
                onChange={(e) => setPrivacyUid(e.target.value)}
                placeholder="UID i qytetarit..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!privacyUid.trim()) return;
                  try {
                    const data = await adminExportCitizenData(privacyUid.trim());
                    setPrivacyExportPreview(JSON.stringify(data, null, 2));
                    toast.success('Eksporti i të dhënave u gjenerua dhe u auditua.');
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
                className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white"
              >
                Eksporto JSON
              </button>
            </div>
            {privacyExportPreview && (
              <pre className="max-h-64 overflow-auto rounded-xl bg-slate-950 p-3 text-[11px] text-emerald-300">
                {privacyExportPreview}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* Destructive Action Confirmation Dialog */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-sm font-bold">Konfirmoni Veprimin Administrativ</h3>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Po kryeni veprimin <strong>{confirmAction.action.toUpperCase()}</strong> mbi llogarinë e{' '}
              <strong>{confirmAction.name}</strong>. Ky veprim regjistrohet në Audit Logs.
            </p>
            <input
              type="text"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Shënoni arsyen zyrtare..."
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-4 flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setConfirmAction(null)} className="px-3 py-1.5">
                Anulo
              </button>
              <button
                type="button"
                onClick={async () => {
                  await adminUserAction(confirmAction.uid, confirmAction.action, actionReason);
                  setConfirmAction(null);
                  setActionReason('');
                  setUsers(await fetchDebatiAdminUsers(userQuery));
                  toast.success('Veprimi u ekzekutua dhe u auditua.');
                }}
                className="rounded-xl bg-rose-600 px-4 py-1.5 font-semibold text-white"
              >
                Konfirmo Veprimin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
