import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  FolderTree,
  Globe,
  Link2,
  Lock,
  MessageSquare,
  Paperclip,
  Pin,
  Plus,
  Send,
  Share2,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import { useStore } from '../../lib/store';
import {
  createDebatiGroup,
  createDebatiPost,
  createGroupInvite,
  DEBATI_CATEGORIES,
  fetchDebatiFeed,
  fetchDebatiGroups,
  fetchGroupAuditLogs,
  fetchGroupChat,
  fetchGroupMembers,
  joinDebatiGroup,
  leaveDebatiGroup,
  manageGroupMember,
  redeemGroupInvite,
  sendGroupChatMessage,
  updateDebatiGroupSettings,
  type DebatiGroup,
  type DebatiGroupAuditLog,
  type DebatiGroupChatMsg,
  type DebatiGroupInvite,
  type DebatiIdentity,
  type DebatiPost,
} from '../../lib/debati/debatiClient';
import { DebatiAvatar, DebatiVerifiedTick, formatRelativeSq } from './DebatiBadge';
import { UniversalShareSheet, type UniversalSharePayload } from '../../components/UniversalShareSheet';

interface Props {
  identity: DebatiIdentity | null;
  groupCreationEnabled: boolean;
  initialGroupId?: string | null;
  onGroupsUpdated: (groups: DebatiGroup[]) => void;
  onRequireAuth: () => void;
}

export function DebatiGroupsModule({
  identity,
  groupCreationEnabled,
  initialGroupId = null,
  onGroupsUpdated,
  onRequireAuth,
}: Props) {
  const currentUser = useStore((s) => s.currentUser);
  const [groups, setGroups] = useState<DebatiGroup[]>([]);
  const [groupPostText, setGroupPostText] = useState('');
  const [groupPosting, setGroupPosting] = useState(false);
  const [memberships, setMemberships] = useState<Record<string, { role: string; status: string }>>({});
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(initialGroupId);
  const [groupTab, setGroupTab] = useState<'posts' | 'subgroups' | 'chat' | 'members' | 'rules' | 'audit'>('posts');
  const [groupAuditLogs, setGroupAuditLogs] = useState<DebatiGroupAuditLog[]>([]);
  const [editingRules, setEditingRules] = useState(false);
  const [rulesDraft, setRulesDraft] = useState('');
  const [generatedInvite, setGeneratedInvite] = useState<DebatiGroupInvite | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);

  // Active group detail state
  const [groupPosts, setGroupPosts] = useState<DebatiPost[]>([]);
  const [groupPostQuery, setGroupPostQuery] = useState('');
  const [groupPostSort, setGroupPostSort] = useState<'latest' | 'popular'>('latest');
  const [sharePayload, setSharePayload] = useState<UniversalSharePayload | null>(null);
  const [chatMessages, setChatMessages] = useState<DebatiGroupChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatFile, setChatFile] = useState<File | null>(null);
  const [groupMembers, setGroupMembers] = useState<
    Array<{ userId: string; userName: string; userAvatar: string; userVerified?: boolean; role: string; status: string }>
  >([]);

  // Create group modal (root or nested sub-group)
  const [createOpen, setCreateOpen] = useState(false);
  const [parentForCreate, setParentForCreate] = useState<DebatiGroup | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Komunitete Lokale');
  const [municipality, setMunicipality] = useState<string>(identity?.municipality || 'Gjithë Kosova');
  const [privacy, setPrivacy] = useState<'public' | 'private' | 'invite_only'>('public');
  const [rulesText, setRulesText] = useState('Respektoni çdo qytetar\nPa gjuhë urrejtjeje dhe spam');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);

  // Pinned Group Announcement & Invite Modal
  const [pinnedNotice, setPinnedNotice] = useState('');
  const [editingNotice, setEditingNotice] = useState(false);
  const [noticeDraft, setNoticeDraft] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);

  const [inviteGroupId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('join');
    } catch {
      return null;
    }
  });

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDebatiGroups();
      setGroups(data.groups);
      setMemberships(data.myMemberships);
      onGroupsUpdated(data.groups);
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [onGroupsUpdated]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('invite');
    if (inviteCode) {
      params.delete('invite');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
      if (!identity) {
        onRequireAuth();
      } else {
        void redeemGroupInvite(inviteCode)
          .then(async (res) => {
            await loadGroups();
            setSelectedGroupId(res.groupId);
            toast.success('U bashkuat me grupin përmes ftesës.');
          })
          .catch((err) => toast.error((err as Error)?.message || 'Ftesa nuk është e vlefshme ose ka skaduar.'));
      }
    }
    if (params.get('create') === '1' && groupCreationEnabled) {
      params.delete('create');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
      if (!identity) onRequireAuth();
      else {
        setParentForCreate(null);
        setCreateOpen(true);
      }
    }
    const onOpenEvt = (ev: Event) => {
      const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
      if (kind !== 'group' || !groupCreationEnabled) return;
      if (!identity) onRequireAuth();
      else {
        setParentForCreate(null);
        setCreateOpen(true);
      }
    };
    window.addEventListener('debati:open-composer', onOpenEvt);
    return () => window.removeEventListener('debati:open-composer', onOpenEvt);
  }, [groupCreationEnabled, identity, loadGroups, onRequireAuth]);

  useEffect(() => {
    if (initialGroupId) setSelectedGroupId(initialGroupId);
    else if (inviteGroupId) setSelectedGroupId(inviteGroupId);
  }, [initialGroupId, inviteGroupId]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  // Load selected group's posts, chat, and members
  useEffect(() => {
    if (!selectedGroup) return;
    try {
      const savedNotice = localStorage.getItem(`debati_group_pin_${selectedGroup.id}`) || '';
      setPinnedNotice(savedNotice);
      setNoticeDraft(savedNotice);
    } catch {
      setPinnedNotice('');
    }
    setEditingNotice(false);
    void fetchDebatiFeed({ groupId: selectedGroup.id }).then(setGroupPosts);
    if (identity) {
      void fetchGroupChat(selectedGroup.id).then(setChatMessages);
      void fetchGroupMembers(selectedGroup.id).then(setGroupMembers);
    }
    const timer = setInterval(() => {
      if (identity && document.visibilityState === 'visible') {
        void fetchGroupChat(selectedGroup.id).then(setChatMessages).catch(() => {});
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [selectedGroup, identity]);

  const groupById = useMemo(() => {
    const map = new Map<string, DebatiGroup>();
    groups.forEach((g) => map.set(g.id, g));
    return map;
  }, [groups]);

  const childGroups = useMemo(
    () => (parentId: string | null) =>
      groups
        .filter((g) => (g.parentGroupId ?? null) === parentId)
        .filter((g) => !searchText || `${g.name} ${g.municipality} ${g.category}`.toLowerCase().includes(searchText.toLowerCase())),
    [groups, searchText],
  );

  const breadcrumbChain = useMemo(() => {
    if (!selectedGroup) return [];
    const chain: DebatiGroup[] = [];
    (selectedGroup.ancestors ?? []).forEach((aid) => {
      const found = groupById.get(aid);
      if (found) chain.push(found);
    });
    chain.push(selectedGroup);
    return chain;
  }, [selectedGroup, groupById]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    if (name.trim().length < 3) {
      toast.error('Emri i grupit duhet të ketë të paktën 3 shkronja.');
      return;
    }
    setCreating(true);
    try {
      const created = await createDebatiGroup({
        name: name.trim(),
        description: description.trim(),
        category,
        municipality,
        privacy,
        rules: rulesText.split('\n').map((r) => r.trim()).filter(Boolean),
        parentGroupId: parentForCreate?.id ?? null,
        avatarFile,
        coverFile,
      });
      toast.success(
        parentForCreate
          ? `Nën-grupi "${created.name}" u krijua brenda "${parentForCreate.name}".`
          : `Grupi "${created.name}" u krijua me sukses.`,
      );
      setCreateOpen(false);
      setParentForCreate(null);
      setName('');
      setDescription('');
      setAvatarFile(null);
      setCoverFile(null);
      await loadGroups();
      setSelectedGroupId(created.id);
    } catch (err) {
      toast.error((err as Error)?.message || 'Krijimi i grupit dështoi.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinLeave = async (group: DebatiGroup) => {
    if (!identity) return onRequireAuth();
    const my = memberships[group.id];
    try {
      if (my?.status === 'active') {
        await leaveDebatiGroup(group.id);
        toast.success(`U larguat nga "${group.name}".`);
      } else {
        const status = await joinDebatiGroup(group.id);
        toast.success(
          status === 'pending'
            ? 'Kërkesa për anëtarësim u dërgua te administratorët e grupit.'
            : `U bashkuat në "${group.name}".`,
        );
      }
      await loadGroups();
    } catch (err) {
      toast.error((err as Error)?.message || 'Veprimi dështoi.');
    }
  };

  const handleSendGroupChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity || !selectedGroup) return onRequireAuth();
    if (!chatInput.trim() && !chatFile) return;
    try {
      const msg = await sendGroupChatMessage(selectedGroup.id, chatInput.trim(), chatFile);
      setChatMessages((prev) => [...prev, msg]);
      setChatInput('');
      setChatFile(null);
    } catch (err) {
      toast.error((err as Error)?.message || 'Mesazhi nuk u dërgua.');
    }
  };

  const myRoleInSelected = selectedGroup ? memberships[selectedGroup.id]?.role : null;
  const canManageSelected = myRoleInSelected === 'owner' || myRoleInSelected === 'admin' || myRoleInSelected === 'moderator';

  return (
    <div className="space-y-4">
      {/* Top Header & Create Root Group CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <FolderTree className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Komunitetet & Grupet e Ndërthurura
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Strukturë hierarkike (p.sh. KOSOVA › PEJË › QENDRA / KAPESHNICA / STUDENTËT / BIZNESET) ose grupe tematike e private.
          </p>
        </div>

        {groupCreationEnabled && (
          <button
            type="button"
            onClick={() => {
              if (!identity) return onRequireAuth();
              setParentForCreate(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Krijo Grup
          </button>
        )}
      </div>

      {/* Selected Group Workspace */}
      {selectedGroup ? (
        <div className="space-y-4">
          {/* Breadcrumb Trail */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setSelectedGroupId(null)}
              className="font-semibold text-blue-600 hover:underline dark:text-sky-400"
            >
              Të gjitha Grupet
            </button>
            {breadcrumbChain.map((node) => (
              <React.Fragment key={node.id}>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setSelectedGroupId(node.id)}
                  className={`font-semibold ${
                    node.id === selectedGroup.id
                      ? 'text-slate-900 dark:text-white'
                      : 'text-blue-600 hover:underline dark:text-sky-400'
                  }`}
                >
                  {node.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          {/* Group Hero Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div
              className="h-32 w-full bg-[#0b1f3a] bg-cover bg-center dark:bg-slate-800"
              style={selectedGroup.coverUrl ? { backgroundImage: `url(${selectedGroup.coverUrl})` } : undefined}
            />
            <div className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <DebatiAvatar name={selectedGroup.name} src={selectedGroup.avatarUrl} size="lg" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedGroup.name}</h3>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {selectedGroup.privacy === 'public' ? (
                          <><Globe className="h-3 w-3" /> Publik</>
                        ) : (
                          <><Lock className="h-3 w-3" /> {selectedGroup.privacy === 'private' ? 'Privat' : 'Me Ftesë'}</>
                        )}
                      </span>
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                        Niveli {selectedGroup.depth + 1}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {selectedGroup.description || 'Komunitet qytetar në kuadër të Debatit Qytetar.'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      <span>{selectedGroup.membersCount} anëtarë</span>
                      <span>· {selectedGroup.municipality}</span>
                      <span>· {selectedGroup.category}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInviteModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Link2 className="h-3.5 w-3.5" /> Fto Anëtarë
                  </button>

                  {groupCreationEnabled && selectedGroup.depth < 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!identity) return onRequireAuth();
                        setParentForCreate(selectedGroup);
                        setMunicipality(selectedGroup.municipality);
                        setCategory(selectedGroup.category);
                        setCreateOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                    >
                      <Plus className="h-3.5 w-3.5" /> Krijo Nën-Grup
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleJoinLeave(selectedGroup)}
                    className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
                      memberships[selectedGroup.id]?.status === 'active'
                        ? 'border border-slate-200 bg-slate-100 text-slate-700 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        : memberships[selectedGroup.id]?.status === 'pending'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {memberships[selectedGroup.id]?.status === 'active'
                      ? myRoleInSelected === 'owner'
                        ? 'Themelues ✓'
                        : 'Anëtar ✓ (Largohu)'
                      : memberships[selectedGroup.id]?.status === 'pending'
                        ? 'Në pritje të miratimit'
                        : 'Bashkohu në Grup'}
                  </button>
                </div>
              </div>

              {/* Pinned Group Announcement Banner */}
              {(pinnedNotice || canManageSelected) && (
                <div className="mt-3 rounded-xl border border-blue-200/80 bg-blue-50/60 p-3 text-xs dark:border-blue-500/30 dark:bg-blue-500/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-blue-700 dark:text-sky-300">
                      <Pin className="h-3.5 w-3.5" /> Njoftim i Fiksuar i Grupit
                    </span>
                    {canManageSelected && (
                      <button
                        type="button"
                        onClick={() => setEditingNotice((v) => !v)}
                        className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-sky-300"
                      >
                        {editingNotice ? 'Anulo' : pinnedNotice ? 'Ndrysho' : '+ Fikso Njoftim'}
                      </button>
                    )}
                  </div>
                  {editingNotice ? (
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={noticeDraft}
                        onChange={(e) => setNoticeDraft(e.target.value)}
                        placeholder="Shkruani njoftimin zyrtar për të gjithë anëtarët..."
                        className="flex-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const clean = noticeDraft.trim();
                          try {
                            const updated = await updateDebatiGroupSettings(selectedGroup.id, { pinnedNotice: clean });
                            setGroups((prev) => prev.map((g) => (g.id === selectedGroup.id ? { ...g, ...updated } : g)));
                            setPinnedNotice(clean);
                            setEditingNotice(false);
                            toast.success(clean ? 'Njoftimi u fiksua dhe u ruajt në server.' : 'Njoftimi i fiksuar u hoq.');
                          } catch (err) {
                            toast.error((err as Error)?.message || 'Njoftimi nuk u ruajt.');
                          }
                        }}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
                      >
                        Ruaj
                      </button>
                    </div>
                  ) : pinnedNotice ? (
                    <p className="mt-1 text-slate-700 dark:text-slate-200">{pinnedNotice}</p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Asnjë njoftim i fiksuar aktualisht. Fiksoni orare takimesh ose lajmërime të rëndësishme për anëtarët.
                    </p>
                  )}
                </div>
              )}

              {/* Group Sub-Navigation */}
              <div className="mt-4 flex gap-1.5 overflow-x-auto border-t border-slate-100 pt-3 dark:border-slate-800">
                {[
                  { id: 'posts', label: `Diskutimet (${groupPosts.length})` },
                  { id: 'subgroups', label: `Nën-Grupet (${childGroups(selectedGroup.id).length})` },
                  { id: 'chat', label: 'Biseda & Skedarët Live' },
                  { id: 'members', label: `Anëtarët (${groupMembers.length || selectedGroup.membersCount})` },
                  { id: 'rules', label: 'Rregullorja' },
                  ...(canManageSelected ? [{ id: 'audit', label: 'Audit Log' }] : []),
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const nextTab = t.id as typeof groupTab;
                      setGroupTab(nextTab);
                      if (nextTab === 'audit' && selectedGroup) {
                        void fetchGroupAuditLogs(selectedGroup.id).then(setGroupAuditLogs);
                      }
                    }}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      groupTab === t.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tab Content */}
          {groupTab === 'subgroups' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {childGroups(selectedGroup.id).length === 0 ? (
                <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  Ky grup nuk ka ende nën-grupe (p.sh. lagje, studentë, biznese). Klikoni &ldquo;+ Krijo Nën-Grup&rdquo; për ta zgjeruar hierarkinë.
                </div>
              ) : (
                childGroups(selectedGroup.id).map((sub) => (
                  <div
                    key={sub.id}
                    onClick={() => setSelectedGroupId(sub.id)}
                    className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{sub.name}</h4>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{sub.description}</p>
                    <div className="mt-2 text-[11px] text-slate-400">{sub.membersCount} anëtarë · {sub.privacy}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {groupTab === 'posts' && (
            <div className="space-y-3">
              {memberships[selectedGroup.id]?.status === 'active' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!identity) return onRequireAuth();
                    if (!groupPostText.trim()) return;
                    setGroupPosting(true);
                    try {
                      await createDebatiPost({
                        content: groupPostText.trim(),
                        postType: 'discussion',
                        category: selectedGroup.category || 'Komunitete Lokale',
                        municipality: selectedGroup.municipality || 'Gjithë Kosova',
                        visibility: 'group',
                        groupId: selectedGroup.id,
                        currentUser,
                      });
                      setGroupPostText('');
                      toast.success(`U publikua në "${selectedGroup.name}".`);
                      const updated = await fetchDebatiFeed({ groupId: selectedGroup.id });
                      setGroupPosts(updated);
                    } catch (err) {
                      toast.error((err as Error)?.message || 'Publikimi në grup dështoi.');
                    } finally {
                      setGroupPosting(false);
                    }
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <textarea
                    value={groupPostText}
                    onChange={(e) => setGroupPostText(e.target.value)}
                    rows={2}
                    placeholder={`Shkruani një postim ose njoftim në "${selectedGroup.name}"...`}
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={groupPosting || !groupPostText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" /> {groupPosting ? 'Duke publikuar...' : 'Publiko në Grup'}
                    </button>
                  </div>
                </form>
              )}

              {groupPosts.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <input
                    type="search"
                    value={groupPostQuery}
                    onChange={(e) => setGroupPostQuery(e.target.value)}
                    placeholder="Kërko postime brenda grupit..."
                    className="min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setGroupPostSort('latest')}
                      className={`rounded-xl px-2.5 py-1 text-[11px] font-bold ${groupPostSort === 'latest' ? 'bg-slate-900 text-white dark:bg-blue-600' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}
                    >
                      Më të rejat
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupPostSort('popular')}
                      className={`rounded-xl px-2.5 py-1 text-[11px] font-bold ${groupPostSort === 'popular' ? 'bg-slate-900 text-white dark:bg-blue-600' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}
                    >
                      Më të rëndësishmet
                    </button>
                  </div>
                </div>
              )}

              {groupPosts.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  Ende nuk ka postime brenda këtij grupi. Bëhuni anëtari i parë që ndan një diskutim!
                </div>
              ) : (
                [...groupPosts]
                  .filter((p) => !groupPostQuery.trim() || `${p.content} ${p.authorName}`.toLowerCase().includes(groupPostQuery.toLowerCase()))
                  .sort((a, b) =>
                    groupPostSort === 'popular'
                      ? (b.likes.length + (b.comments?.length ?? 0) * 2) - (a.likes.length + (a.comments?.length ?? 0) * 2)
                      : (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0),
                  )
                  .map((p) => (
                  <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <DebatiAvatar name={p.authorName} src={p.authorAvatar} size="sm" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">{p.authorName}</span>
                        {p.authorVerified && <DebatiVerifiedTick size={14} />}
                        <span className="text-[11px] text-slate-400">· {formatRelativeSq(p.createdAtMs)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSharePayload({
                            title: p.content?.slice(0, 80) || `${selectedGroup.name} — Postim`,
                            text: p.content?.slice(0, 200),
                            url: `${window.location.origin}/debati/groups?join=${encodeURIComponent(selectedGroup.id)}`,
                          })
                        }
                        title="Shpërnda postimin"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {p.content && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{p.content}</p>
                    )}
                    {p.mediaUrls?.length > 0 && (
                      <div className={`mt-2.5 grid gap-2 ${p.mediaUrls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        {p.mediaUrls.map((u, idx) => (
                          <img key={idx} src={u} alt="" loading="lazy" className="max-h-72 w-full rounded-xl object-cover" />
                        ))}
                      </div>
                    )}
                    {p.videoUrl && (
                      <video src={p.videoUrl} controls preload="metadata" className="mt-2.5 max-h-80 w-full rounded-xl bg-black" />
                    )}
                  </div>
                ))
              )}
              <UniversalShareSheet
                open={Boolean(sharePayload)}
                payload={sharePayload}
                onClose={() => setSharePayload(null)}
              />
            </div>
          )}

          {groupTab === 'chat' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                  <MessageSquare className="h-4 w-4 text-blue-600" />
                  Biseda e Grupit & Dokumentet e Ndara
                </div>
                <span className="text-[11px] text-slate-400">Vetëm për anëtarët aktivë</span>
              </div>

              <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {chatMessages.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">Nisni bisedën e parë në dhomën e grupit.</p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-950/60">
                      <DebatiAvatar name={m.senderName} src={m.senderAvatar} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white">{m.senderName}</span>
                          {m.senderVerified && <DebatiVerifiedTick size={13} />}
                          <span className="text-[10px] text-slate-400">{formatRelativeSq(m.createdAtMs)}</span>
                        </div>
                        {m.text && <p className="mt-0.5 text-slate-700 dark:text-slate-200">{m.text}</p>}
                        {m.attachmentUrl && (() => {
                          const refName = (m.attachmentName || m.attachmentUrl).toLowerCase();
                          if (/mesazh-zanor-|\.(mp3|wav|ogg|m4a)(\?|$)/i.test(refName)) {
                            return <audio controls src={m.attachmentUrl} className="mt-1.5 h-8 w-56 max-w-full" />;
                          }
                          if (/\.(mp4|mov|m4v|webm)(\?|$)/i.test(refName)) {
                            return <video controls playsInline src={m.attachmentUrl} className="mt-1.5 max-h-56 rounded-xl bg-black" />;
                          }
                          if (/\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(refName)) {
                            return <img src={m.attachmentUrl} alt="" loading="lazy" className="mt-1.5 max-h-56 rounded-xl object-cover" />;
                          }
                          return (
                            <a
                              href={m.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-blue-600 hover:underline"
                            >
                              <Paperclip className="h-3.5 w-3.5" /> {m.attachmentName || 'Hap skedarin e bashkëngjitur'}
                            </a>
                          );
                        })()}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendGroupChat} className="mt-3 flex items-center gap-2">
                <label className="cursor-pointer rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Paperclip className="h-4 w-4" />
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => setChatFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={chatFile ? `Skedar: ${chatFile.name} — shtoni mesazh...` : 'Shkruani në bisedën e grupit...'}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Send className="h-3.5 w-3.5" /> Dërgo
                </button>
              </form>
            </div>
          )}

          {groupTab === 'members' && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              {groupMembers.map((m) => (
                <div key={m.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5 text-xs dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <DebatiAvatar name={m.userName} src={m.userAvatar} size="sm" />
                    <div>
                      <div className="flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                        {m.userName}
                        {m.userVerified && <DebatiVerifiedTick size={13} />}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        Roli: {m.role} · Gjendja: {m.status}
                      </span>
                    </div>
                  </div>
                  {canManageSelected && m.role !== 'owner' && (
                    <div className="flex items-center gap-1.5">
                      {m.status === 'pending' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await manageGroupMember(selectedGroup.id, m.userId, 'approve');
                            setGroupMembers(await fetchGroupMembers(selectedGroup.id));
                            toast.success('Anëtari u miratua.');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <UserCheck className="h-3.5 w-3.5" /> Mirato
                        </button>
                      )}
                      <select
                        value={m.role}
                        onChange={async (e) => {
                          await manageGroupMember(selectedGroup.id, m.userId, 'set_role', e.target.value);
                          setGroupMembers(await fetchGroupMembers(selectedGroup.id));
                          toast.success('Roli u përditësua.');
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="member">Anëtar</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {groupTab === 'rules' && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Shield className="h-4 w-4 text-blue-600" /> Rregullat e Komunitetit
                </div>
                {canManageSelected && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!editingRules) {
                        setRulesDraft((selectedGroup.rules ?? []).join('\n'));
                      }
                      setEditingRules((v) => !v);
                    }}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {editingRules ? 'Anulo' : 'Redakto Rregullat'}
                  </button>
                )}
              </div>
              {editingRules ? (
                <div className="space-y-2">
                  <textarea
                    value={rulesDraft}
                    onChange={(e) => setRulesDraft(e.target.value)}
                    rows={5}
                    placeholder="Shkruani nga një rregull për rresht..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextRules = rulesDraft.split('\n').map((s) => s.trim()).filter(Boolean);
                        try {
                          const updated = await updateDebatiGroupSettings(selectedGroup.id, { rules: nextRules });
                          setGroups((prev) => prev.map((g) => (g.id === selectedGroup.id ? { ...g, ...updated } : g)));
                          setEditingRules(false);
                          toast.success('Rregullorja e grupit u përditësua.');
                        } catch (err) {
                          toast.error((err as Error)?.message || 'Rregullat nuk u ruajtën.');
                        }
                      }}
                      className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Ruaj Rregullat
                    </button>
                  </div>
                </div>
              ) : (
                <ol className="list-decimal space-y-1.5 pl-5 text-xs text-slate-600 dark:text-slate-300">
                  {(selectedGroup.rules?.length ? selectedGroup.rules : ['Respekt reciprok dhe debat i bazuar në fakte.']).map(
                    (r, i) => (
                      <li key={i}>{r}</li>
                    ),
                  )}
                </ol>
              )}

              {canManageSelected && (
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Lidhje Ftese me Skadim (24 orë · maks. 25 përdorime)
                    </span>
                    <button
                      type="button"
                      disabled={creatingInvite}
                      onClick={async () => {
                        setCreatingInvite(true);
                        try {
                          const inv = await createGroupInvite(selectedGroup.id, { expiresInHours: 24, maxUses: 25 });
                          setGeneratedInvite(inv);
                          const url = `${window.location.origin}/debati/groups?invite=${encodeURIComponent(inv.code)}`;
                          await navigator.clipboard.writeText(url).catch(() => {});
                          toast.success('Lidhja e ftesës u krijua dhe u kopjua!');
                        } catch (err) {
                          toast.error((err as Error)?.message || 'Ftesa nuk u krijua.');
                        } finally {
                          setCreatingInvite(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-600 disabled:opacity-50 dark:bg-white dark:text-slate-950"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {creatingInvite ? 'Duke krijuar...' : 'Gjenero Ftesë 24h'}
                    </button>
                  </div>
                  {generatedInvite && generatedInvite.groupId === selectedGroup.id && (
                    <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                      <span className="font-mono font-bold">
                        {`${window.location.origin}/debati/groups?invite=${generatedInvite.code}`}
                      </span>
                      <span className="ml-2 text-slate-400">
                        (skadon: {new Date(generatedInvite.expiresAtMs).toLocaleString('sq-AL')})
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {groupTab === 'audit' && canManageSelected && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Regjistri i Auditimit të Grupit ({groupAuditLogs.length})
                </span>
                <button
                  type="button"
                  onClick={() => void fetchGroupAuditLogs(selectedGroup.id).then(setGroupAuditLogs)}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Rifresko
                </button>
              </div>
              {groupAuditLogs.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">Ende nuk ka veprime të regjistruara në këtë grup.</p>
              ) : (
                <div className="space-y-1.5">
                  {groupAuditLogs.map((log) => (
                    <div key={log.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">{log.actorName}</span>{' '}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {log.action}
                        </span>
                      </div>
                      <span className="text-[10.5px] text-slate-400">{formatRelativeSq(log.createdAtMs)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Root & Nested Tree Directory */
        <div className="space-y-3">
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Kërko grupe sipas qytetit, lagjes, profesionit ose interesit..."
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-2xs focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900"
          />

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
          ) : groups.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <Users className="mx-auto h-9 w-9 text-blue-600/70" />
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Krijoni grupin e parë qytetar</h3>
              <p className="mt-1 text-xs text-slate-500">
                 Mund të krijoni grupe kryesore (p.sh. KOSOVA, PEJË, PRISHTINË) dhe nën-grupe për çdo lagje, universitet ose komunitet.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {childGroups(null).map((root) => {
                const subs = groups.filter((g) => g.parentGroupId === root.id);
                return (
                  <div
                    key={root.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs transition [content-visibility:auto] hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedGroupId(root.id)}
                        className="flex items-center gap-3 text-left"
                      >
                        <DebatiAvatar name={root.name} src={root.avatarUrl} />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 hover:text-blue-600 dark:text-white">
                            {root.name}
                          </h3>
                          <div className="text-[11px] text-slate-500">
                            {root.membersCount} anëtarë · {root.municipality}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleJoinLeave(root)}
                        className="rounded-xl bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300"
                      >
                        {memberships[root.id]?.status === 'active' ? 'Anëtar ✓' : 'Bashkohu'}
                      </button>
                    </div>
                    {root.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{root.description}</p>
                    )}

                    {/* Nested Sub-Groups Tree Pills */}
                    {subs.length > 0 && (
                      <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Nën-Grupet ({subs.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {subs.slice(0, 6).map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => setSelectedGroupId(sub.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <FolderTree className="h-3 w-3 text-blue-500" />
                              {sub.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Group Invite & Share Modal */}
      {inviteModalOpen && selectedGroup && (
        <div
          onClick={() => setInviteModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Fto Anëtarë në &ldquo;{selectedGroup.name}&rdquo;</h3>
              <button type="button" onClick={() => setInviteModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Ndani këtë link ftesë me qytetarët, fqinjët ose anëtarët e komunitetit tuaj.
            </p>
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] font-mono text-slate-700 break-all dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
              {`${window.location.origin}/debati/groups?join=${selectedGroup.id}`}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(`${window.location.origin}/debati/groups?join=${selectedGroup.id}`);
                  toast.success('Linku i ftesës u kopjua!');
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2 font-semibold text-white hover:bg-blue-700"
              >
                <Link2 className="h-3.5 w-3.5" /> Kopjo Linkun
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Bashkohu në grupin "${selectedGroup.name}" në Debatin Qytetar: ${window.location.origin}/debati/groups?join=${selectedGroup.id}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Share2 className="h-3.5 w-3.5" /> Ndaj në WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Create Group / Sub-Group Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateGroup}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {parentForCreate ? `Krijo Nën-Grup brenda "${parentForCreate.name}"` : 'Krijo Grup të Ri'}
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Emri i Grupit</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={parentForCreate ? 'p.sh. Qendra, Kapeshnica, Studentët, Bizneset...' : 'p.sh. Peja Qytetare, Inxhinierët e Kosovës...'}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Përshkrimi</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder="Qëllimi dhe temat që diskutohen në këtë komunitet..."
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Kategoria</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    {DEBATI_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Komuna</label>
                  <select
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Gjithë Kosova">Gjithë Kosova</option>
                    {KOSOVO_MUNICIPALITIES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Privatësia</label>
                <select
                  value={privacy}
                  onChange={(e) => setPrivacy(e.target.value as 'public' | 'private' | 'invite_only')}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="public">Publik — Çdokush mund të lexojë dhe t’i bashkohet</option>
                  <option value="private">Privat — Kërkohet miratim nga administratori</option>
                  <option value="invite_only">Vetëm me Ftesë (Familjar / Rreth i mbyllur)</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Rregullat (një për rresht)</label>
                <textarea
                  value={rulesText}
                  onChange={(e) => setRulesText(e.target.value)}
                  rows={2}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Foto e profilit</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)}
                    className="mt-1 w-full text-[11px]"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-200">Kopertina</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                    className="mt-1 w-full text-[11px]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-600"
              >
                Anulo
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {creating ? 'Duke krijuar...' : 'Krijo Grupin'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
