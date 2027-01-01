import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Archive,
  Ban,
  BellOff,
  Check,
  CheckCheck,
  Globe,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquarePlus,
  Mic,
  Paperclip,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Square,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { db, uploadFileToStorage } from '../../lib/firebase';
import { consumeSharePayloadRef } from '../../lib/storyLayers';
import {
  blockUser,
  composerState,
  markDmRead,
  respondToDmRequest,
  sendDm,
  setConversationPrefsApi,
  viewOfConversation,
  type DmPrivacy,
} from '../../lib/directMessagesApi';
import {
  createDebatiGroup,
  fetchDebatiGroups,
  fetchGroupChat,
  sendGroupChatMessage,
  type DebatiGroup,
  type DebatiGroupChatMsg,
  type DebatiIdentity,
  type DebatiPerson,
} from '../../lib/debati/debatiClient';
import { DebatiAvatar, DebatiVerifiedTick, formatRelativeSq } from './DebatiBadge';

interface Props {
  identity: DebatiIdentity | null;
  people: DebatiPerson[];
  groups: DebatiGroup[];
  messagingEnabled: boolean;
  onGroupsUpdated?: (groups: DebatiGroup[]) => void;
  onRequireAuth: () => void;
}

interface ConvDoc {
  id: string;
  participants: string[];
  participantNames?: Record<string, string>;
  participantAvatars?: Record<string, string>;
  lastMessage?: string;
  lastMessageAtMs?: number;
  unreadCount?: Record<string, number>;
  status?: string;
  requestedBy?: string;
  requestMessages?: number;
  mutedBy?: string[];
  hiddenBy?: string[];
}

interface MsgDoc {
  id: string;
  senderId: string;
  text: string;
  imageUrl?: string;
  createdAtMs: number;
  readBy?: string[];
}

export function DebatiMessagingModule({
  identity,
  people,
  groups,
  messagingEnabled,
  onGroupsUpdated,
  onRequireAuth,
}: Props) {
  const [conversations, setConversations] = useState<ConvDoc[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MsgDoc[]>([]);
  const [groupMessages, setGroupMessages] = useState<DebatiGroupChatMsg[]>([]);
  const [inboxTab, setInboxTab] = useState<'inbox' | 'groups' | 'requests'>('inbox');
  const [msgText, setMsgText] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    const shareRefParam = params.get('shareRef');
    if (!shareRefParam) return '';
    params.delete('shareRef');
    const qs = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    const shared = consumeSharePayloadRef(shareRefParam);
    if (!shared) return '';
    return `${shared.title}\n${shared.url}`.trim();
  });
  const [replyingTo, setReplyingTo] = useState<{ author: string; text: string } | null>(null);
  const [msgReactions, setMsgReactions] = useState<Record<string, string>>({});
  const [msgFile, setMsgFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [searchConv, setSearchConv] = useState('');
  const [searchInsideChat, setSearchInsideChat] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [_privacy, _setPrivacyState] = useState<DmPrivacy>('everyone');

  // Create Group Chat modal inside Messenger
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupPrivacy, setNewGroupPrivacy] = useState<'public' | 'private' | 'invite_only'>('private');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Voice Note Recorder
  const [recordingVoice, setRecordingVoice] = useState(false);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const voiceChunksRef = React.useRef<Blob[]>([]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  // Load and live-sync group chat messages when a group chat is selected
  useEffect(() => {
    if (!identity || !selectedGroupId) {
      setGroupMessages([]);
      return;
    }
    let alive = true;
    const sync = () => {
      void fetchGroupChat(selectedGroupId)
        .then((msgs) => {
          if (alive) setGroupMessages(msgs);
        })
        .catch(() => {});
    };
    sync();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') sync();
    }, 6000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [identity, selectedGroupId]);

  const toggleVoiceRecord = async () => {
    if (recordingVoice) {
      mediaRecorderRef.current?.stop();
      setRecordingVoice(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      voiceChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(voiceChunksRef.current, { type: 'audio/webm' });
        const voiceFile = new File([blob], `mesazh-zanor-${Date.now()}.webm`, { type: 'audio/webm' });
        setMsgFile(voiceFile);
        toast.success('Mesazhi zanor u regjistrua. Klikoni Dërgo.');
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setRecordingVoice(true);
    } catch {
      toast.error('Lejoni qasjen në mikrofon për të regjistruar mesazh zanor.');
    }
  };

  const handleCreateGroupChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    if (newGroupName.trim().length < 3) {
      toast.error('Emri i bisedës së grupit duhet të ketë të paktën 3 shkronja.');
      return;
    }
    setCreatingGroup(true);
    try {
      const created = await createDebatiGroup({
        name: newGroupName.trim(),
        description: 'Bisedë grupi e krijuar në Mesazhet e Debatit Qytetar.',
        category: 'Komunitete Lokale',
        municipality: identity.municipality || 'Gjithë Kosova',
        privacy: newGroupPrivacy,
        rules: ['Respekt reciprok në bisedë.'],
        parentGroupId: null,
      });
      const updated = await fetchDebatiGroups();
      onGroupsUpdated?.(updated.groups);
      setCreateGroupOpen(false);
      setNewGroupName('');
      setInboxTab('groups');
      setSelectedPeerId(null);
      setSelectedGroupId(created.id);
      toast.success(`Grupi "${created.name}" u krijua. Mund ta ndani linkun e ftesës!`);
    } catch (err) {
      toast.error((err as Error)?.message || 'Krijimi i grupit dështoi.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const copyGroupInvite = (group: DebatiGroup) => {
    const url = `${window.location.origin}/debati/groups?join=${group.id}`;
    void navigator.clipboard?.writeText(url);
    toast.success(`Linku i ftesës për "${group.name}" u kopjua!`);
  };

  // Subscribe to caller's private 1:1 conversations
  useEffect(() => {
    if (!identity) return;
    const q = query(
      collection(db, 'forum_conversations'),
      where('participants', 'array-contains', identity.uid),
      limit(60),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ConvDoc[] = snap.docs.map((d) => {
          const data = d.data();
          const lastMs =
            typeof data.lastMessageAt?.toMillis === 'function'
              ? data.lastMessageAt.toMillis()
              : Number(data.lastMessageAtMs) || 0;
          return {
            id: d.id,
            participants: Array.isArray(data.participants) ? data.participants : [],
            participantNames: data.participantNames ?? {},
            participantAvatars: data.participantAvatars ?? {},
            lastMessage: String(data.lastMessage ?? ''),
            lastMessageAtMs: lastMs,
            unreadCount: data.unreadCount ?? {},
            status: data.status ?? 'active',
            requestedBy: data.requestedBy,
            requestMessages: data.requestMessages,
            mutedBy: Array.isArray(data.mutedBy) ? data.mutedBy : [],
            hiddenBy: Array.isArray(data.hiddenBy) ? data.hiddenBy : [],
          };
        });
        list.sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0));
        setConversations(list);
      },
      () => {},
    );
    return () => unsub();
  }, [identity]);

  const activeConv = useMemo(() => {
    if (!identity || !selectedPeerId) return null;
    return conversations.find((c) => c.participants.includes(selectedPeerId)) ?? null;
  }, [conversations, identity, selectedPeerId]);

  // Subscribe to real-time messages inside active conversation
  useEffect(() => {
    if (!identity || !activeConv) {
      setMessages([]);
      return;
    }
    void markDmRead(activeConv.id).catch(() => {});
    const q = query(
      collection(db, 'forum_conversations', activeConv.id, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => {
            const data = d.data();
            const ms =
              typeof data.createdAt?.toMillis === 'function'
                ? data.createdAt.toMillis()
                : Date.now();
            return {
              id: d.id,
              senderId: String(data.senderId ?? ''),
              text: String(data.text ?? ''),
              imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
              createdAtMs: ms,
              readBy: Array.isArray(data.readBy) ? data.readBy : [],
            };
          }),
        );
      },
      () => {},
    );
    return () => unsub();
  }, [identity, activeConv]);

  if (!messagingEnabled) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Mesazhet private janë çaktivizuar përkohësisht nga administrata.
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <Lock className="mx-auto h-9 w-9 text-blue-600" />
        <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">Mesazhet Private të Debatit</h3>
        <p className="mt-1 text-xs text-slate-500">
          Kyçuni me llogarinë tuaj Zëri i Qytetarëve për të biseduar në mënyrë të sigurt dhe private.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Kyçu me Llogarinë Zëri
        </button>
      </div>
    );
  }

  const peerDirectory = new Map(people.map((p) => [p.id, p]));
  const selectedPeer = selectedPeerId
    ? peerDirectory.get(selectedPeerId) ?? {
        id: selectedPeerId,
        name: activeConv?.participantNames?.[selectedPeerId] || 'Qytetar',
        avatar: activeConv?.participantAvatars?.[selectedPeerId] || '',
        followers: 0,
        followingIds: [],
      }
    : null;

  const visibleConversations = conversations.filter((c) => {
    const view = viewOfConversation(c, identity.uid);
    if (view === 'hidden') return false;
    if (inboxTab === 'requests') return view === 'incoming_request';
    if (view === 'incoming_request') return false;
    const peerId = c.participants.find((id) => id !== identity.uid) || '';
    const peerName = peerDirectory.get(peerId)?.name || c.participantNames?.[peerId] || '';
    return !searchConv || peerName.toLowerCase().includes(searchConv.toLowerCase());
  });

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim() && !msgFile) return;
    const composedText = replyingTo
      ? `↩ ${replyingTo.author}: "${replyingTo.text.slice(0, 70)}"\n${msgText.trim()}`
      : msgText.trim();

    if (selectedGroup) {
      setSending(true);
      try {
        const sent = await sendGroupChatMessage(selectedGroup.id, composedText, msgFile);
        setGroupMessages((prev) => [...prev, sent]);
        setMsgText('');
        setMsgFile(null);
        setReplyingTo(null);
      } catch (err) {
        toast.error((err as Error)?.message || 'Mesazhi në grup nuk u dërgua.');
      } finally {
        setSending(false);
      }
      return;
    }

    if (!selectedPeerId) return;
    setSending(true);
    try {
      let imageUrl = '';
      if (msgFile) imageUrl = await uploadFileToStorage(msgFile, 'forum_dms');
      await sendDm(selectedPeerId, composedText, imageUrl);
      setMsgText('');
      setMsgFile(null);
      setReplyingTo(null);
    } catch (err) {
      toast.error((err as Error)?.message || 'Mesazhi nuk u dërgua.');
    } finally {
      setSending(false);
    }
  };

  const filteredGroups = groups.filter(
    (g) => !searchConv || `${g.name} ${g.municipality}`.toLowerCase().includes(searchConv.toLowerCase()),
  );

  const composer = composerState(activeConv, identity.uid, false);
  const filteredMessages = searchInsideChat
    ? messages.filter((m) => m.text.toLowerCase().includes(searchInsideChat.toLowerCase()))
    : messages;

  return (
    <div className="grid min-h-[580px] overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs md:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
      {/* Left Conversations List */}
      <div className="flex flex-col border-b border-slate-200 md:col-span-5 md:border-b-0 md:border-r dark:border-slate-800">
        <div className="space-y-2.5 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-slate-900 dark:text-white">Mesazhet</h2>
              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate">Biseda private &amp; grupe</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setNewChatOpen((v) => !v)}
              title="Bisedë e re"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
            >
              <MessageSquarePlus className="h-4 w-4 shrink-0" />
              <span>Bisedë e re</span>
            </button>
          </div>

          {/* Start New Conversation Picker */}
          {newChatOpen && (
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-blue-200 bg-blue-50/40 p-2 dark:border-blue-500/30 dark:bg-slate-950">
              <div className="flex items-center justify-between px-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <span>Zgjidh qytetarin</span>
                <button type="button" onClick={() => setNewChatOpen(false)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {people
                .filter((p) => p.id !== identity.uid)
                .slice(0, 20)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPeerId(p.id);
                      setNewChatOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white dark:hover:bg-slate-800"
                  >
                    <DebatiAvatar name={p.name} src={p.avatar} size="sm" />
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-100">{p.name}</span>
                    {p.isVerified && <DebatiVerifiedTick size={13} />}
                  </button>
                ))}
            </div>
          )}

          {/* Search & Tabs */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchConv}
              onChange={(e) => setSearchConv(e.target.value)}
              placeholder="Kërko bisedë..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-[11px] dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setInboxTab('inbox');
                setSelectedGroupId(null);
              }}
              className={`rounded-lg py-1 font-semibold ${
                inboxTab === 'inbox' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Bisedat 1:1
            </button>
            <button
              type="button"
              onClick={() => {
                setInboxTab('groups');
                setSelectedPeerId(null);
              }}
              className={`rounded-lg py-1 font-semibold ${
                inboxTab === 'groups' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Grupet ({groups.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setInboxTab('requests');
                setSelectedGroupId(null);
              }}
              className={`rounded-lg py-1 font-semibold ${
                inboxTab === 'requests' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Kërkesat
            </button>
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {inboxTab === 'groups' ? (
            <div className="space-y-1 p-2">
              <button
                type="button"
                onClick={() => setCreateGroupOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-blue-300 bg-blue-50/60 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-sky-300"
              >
                <Plus className="h-3.5 w-3.5" /> Krijo Bisedë Grupi (Publike / Private / Me Ftesë)
              </button>
              {filteredGroups.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">
                  Nuk ka ende biseda grupi. Krijoni një grup bisede më sipër dhe ftoni anëtarët me link.
                </p>
              ) : (
                filteredGroups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSelectedPeerId(null);
                      setSelectedGroupId(g.id);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      selectedGroupId === g.id
                        ? 'bg-blue-50/80 dark:bg-blue-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <DebatiAvatar name={g.name} src={g.avatarUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-white">{g.name}</span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                          {g.privacy === 'public' ? <Globe className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                          {g.privacy === 'public' ? 'Publik' : g.privacy === 'private' ? 'Privat' : 'Ftesë'}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {g.membersCount} anëtarë · {g.municipality}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          ) : visibleConversations.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-400">
              Nuk ka biseda në këtë skedë. Klikoni butonin + lart për të nisur një bisedë.
            </p>
          ) : (
            visibleConversations.map((c) => {
              const peerId = c.participants.find((id) => id !== identity.uid) || '';
              const peer = peerDirectory.get(peerId);
              const name = peer?.name || c.participantNames?.[peerId] || 'Qytetar';
              const avatar = peer?.avatar || c.participantAvatars?.[peerId] || '';
              const unread = c.unreadCount?.[identity.uid] || 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedGroupId(null);
                    setSelectedPeerId(peerId);
                  }}
                  className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition ${
                    selectedPeerId === peerId
                      ? 'bg-blue-50/70 dark:bg-blue-500/10'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <DebatiAvatar name={name} src={avatar} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1 truncate text-xs font-bold text-slate-900 dark:text-white">
                        {name}
                        {peer?.isVerified && <DebatiVerifiedTick size={13} />}
                      </span>
                      <span className="text-[10px] text-slate-400">{formatRelativeSq(c.lastMessageAtMs)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-1">
                      <p className="truncate text-xs text-slate-500">{c.lastMessage || 'Foto / Bashkëngjitje'}</p>
                      {unread > 0 && (
                        <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Thread (1:1 DM OR Group Chat) */}
      <div className="flex flex-col md:col-span-7">
        {selectedGroup ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <DebatiAvatar name={selectedGroup.name} src={selectedGroup.avatarUrl} size="sm" />
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    {selectedGroup.name}
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {selectedGroup.privacy === 'public'
                        ? 'Publik'
                        : selectedGroup.privacy === 'private'
                          ? 'Privat'
                          : 'Me Ftesë'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {selectedGroup.membersCount} anëtarë · {selectedGroup.municipality}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyGroupInvite(selectedGroup)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300"
              >
                <Link2 className="h-3.5 w-3.5" /> Fto me Link
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {groupMessages.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-400">
                  Dërgoni mesazhin e parë në bisedën e grupit &ldquo;{selectedGroup.name}&rdquo;.
                </p>
              ) : (
                groupMessages.map((m) => {
                  const mine = m.senderId === identity.uid;
                  const refName = (m.attachmentName || m.attachmentUrl || '').toLowerCase();
                  const isAudio = Boolean(m.attachmentUrl && /mesazh-zanor-|\.(mp3|wav|ogg|m4a)(\?|$)/i.test(refName));
                  const isVideo = Boolean(m.attachmentUrl && !isAudio && /\.(mp4|mov|m4v|webm)(\?|$)/i.test(refName));
                  const isImage = Boolean(m.attachmentUrl && /\.(jpg|jpeg|png|webp|gif|avif)(\?|$)/i.test(refName));
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${
                          mine
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {!mine && (
                          <div className="mb-0.5 flex items-center gap-1 text-[10px] font-bold">
                            <span>{m.senderName}</span>
                            {m.senderVerified && <DebatiVerifiedTick size={12} />}
                          </div>
                        )}
                        {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                        {m.attachmentUrl &&
                          (isAudio ? (
                            <audio controls src={m.attachmentUrl} className="mt-1.5 h-8 w-52 max-w-full" />
                          ) : isVideo ? (
                            <video controls playsInline src={m.attachmentUrl} className="mt-1.5 max-h-56 rounded-xl bg-black" />
                          ) : isImage ? (
                            <img src={m.attachmentUrl} alt="" loading="lazy" className="mt-1.5 max-h-56 rounded-xl object-cover" />
                          ) : (
                            <a
                              href={m.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`mt-1 inline-flex items-center gap-1 underline ${
                                mine ? 'text-blue-100' : 'text-blue-600 dark:text-sky-400'
                              }`}
                            >
                              <Paperclip className="h-3 w-3" /> {m.attachmentName || 'Hap skedarin'}
                            </a>
                          ))}
                        <div className={`mt-1 text-right text-[10px] ${mine ? 'text-blue-100' : 'text-slate-400'}`}>
                          {formatRelativeSq(m.createdAtMs)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="border-t border-slate-200 p-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <label className="cursor-pointer rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Paperclip className="h-4 w-4" />
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => setMsgFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void toggleVoiceRecord()}
                  title={recordingVoice ? 'Ndalo regjistrimin' : 'Regjistro mesazh zanor'}
                  className={`rounded-xl border p-2 transition ${
                    recordingVoice
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  {recordingVoice ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder={msgFile ? `Bashkëngjitje: ${msgFile.name}` : `Shkruani në ${selectedGroup.name}...`}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Dërgo
                </button>
              </div>
            </form>
          </>
        ) : selectedPeer ? (
          <>
            {/* Thread Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <DebatiAvatar name={selectedPeer.name} src={selectedPeer.avatar} size="sm" />
                <div>
                  <div className="flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-white">
                    {selectedPeer.name}
                    {selectedPeer.isVerified && <DebatiVerifiedTick size={13} />}
                  </div>
                  <span className="text-[11px] text-emerald-600">Lidhje e drejtpërdrejtë</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="search"
                  value={searchInsideChat}
                  onChange={(e) => setSearchInsideChat(e.target.value)}
                  placeholder="Kërko në mesazhe..."
                  className="w-32 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                />
                {activeConv && (
                  <>
                    <button
                      type="button"
                      title="Heshto njoftimet"
                      onClick={async () => {
                        const muted = activeConv.mutedBy?.includes(identity.uid);
                        await setConversationPrefsApi(activeConv.id, { muted: !muted });
                        toast.success(muted ? 'Njoftimet u riaktivizuan.' : 'Biseda u heshtua.');
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <BellOff className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Arkivo bisedën"
                      onClick={async () => {
                        await setConversationPrefsApi(activeConv.id, { hidden: true });
                        setSelectedPeerId(null);
                        toast.success('Biseda u arkivua.');
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  title="Blloko llogarinë"
                  onClick={async () => {
                    await blockUser(selectedPeer.id);
                    setSelectedPeerId(null);
                    toast.success('Llogaria u bllokua.');
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                >
                  <Ban className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Incoming Request Banner */}
            {activeConv && viewOfConversation(activeConv, identity.uid) === 'incoming_request' && (
              <div className="flex items-center justify-between bg-amber-50 px-4 py-2.5 text-xs dark:bg-amber-500/10">
                <span>Kërkesë bisede nga {selectedPeer.name}.</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void respondToDmRequest(activeConv.id, 'accept')}
                    className="rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white"
                  >
                    Prano
                  </button>
                  <button
                    type="button"
                    onClick={() => void respondToDmRequest(activeConv.id, 'decline')}
                    className="rounded-lg bg-slate-200 px-3 py-1 font-semibold text-slate-700"
                  >
                    Refuzo
                  </button>
                </div>
              </div>
            )}

            {/* Message Stream */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {filteredMessages.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-400">
                  Dërgoni mesazhin e parë për të nisur bisedën me {selectedPeer.name}.
                </p>
              ) : (
                filteredMessages.map((m) => {
                  const mine = m.senderId === identity.uid;
                  const seenByPeer = Boolean(m.readBy && m.readBy.includes(selectedPeer.id));
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs ${
                          mine
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {m.imageUrl &&
                          (/mesazh-zanor-|\.(mp3|wav|ogg|m4a)(\?|$)/i.test(m.imageUrl) ? (
                            <audio controls src={m.imageUrl} className="mb-1.5 h-8 w-52 max-w-full" />
                          ) : /\.(mp4|mov|m4v|webm)(\?|$)/i.test(m.imageUrl) ? (
                            <video controls playsInline src={m.imageUrl} className="mb-1.5 max-h-60 rounded-xl bg-black" />
                          ) : (
                            <img
                              src={m.imageUrl}
                              alt="Bashkëngjitje"
                              className="mb-1.5 max-h-56 rounded-xl object-cover"
                            />
                          ))}
                        {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                        <div
                          className={`mt-1 flex items-center justify-end gap-2 text-[10px] ${
                            mine ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            {['❤️', '👍', '🔥'].map((emo) => (
                              <button
                                key={emo}
                                type="button"
                                onClick={() =>
                                  setMsgReactions((prev) => ({
                                    ...prev,
                                    [m.id]: prev[m.id] === emo ? '' : emo,
                                  }))
                                }
                                className={`rounded px-1 transition ${
                                  msgReactions[m.id] === emo ? 'bg-white/25 scale-110' : 'opacity-65 hover:opacity-100'
                                }`}
                              >
                                {emo}
                              </button>
                            ))}
                          </div>
                          {m.text && (
                            <button
                              type="button"
                              onClick={() =>
                                setReplyingTo({
                                  author: mine ? identity.name : selectedPeer.name,
                                  text: m.text,
                                })
                              }
                              className="hover:underline"
                            >
                              Përgjigju
                            </button>
                          )}
                          <span>{formatRelativeSq(m.createdAtMs)}</span>
                          {mine && (seenByPeer ? <CheckCheck className="h-3 w-3" /> : <Check className="h-3 w-3" />)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="border-t border-slate-200 p-3 dark:border-slate-800">
              {replyingTo && (
                <div className="mb-2 flex items-center justify-between rounded-xl bg-blue-50/70 px-3 py-1.5 text-[11px] text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
                  <span className="truncate">
                    Duke iu përgjigjur <strong>{replyingTo.author}</strong>: &ldquo;{replyingTo.text.slice(0, 60)}&rdquo;
                  </span>
                  <button type="button" onClick={() => setReplyingTo(null)} className="ml-2 text-slate-400 hover:text-slate-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {!composer.canSend ? (
                <div className="text-center text-xs text-slate-500">
                  {composer.reason === 'request_pending'
                    ? 'Në pritje që qytetari ta pranojë kërkesën tuaj të bisedës.'
                    : 'Pranoni kërkesën më sipër për t’u përgjigjur.'}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <label className="cursor-pointer rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                    <ImageIcon className="h-4 w-4" />
                    <input
                      type="file"
                      accept="image/*,video/*,audio/*"
                      className="hidden"
                      onChange={(e) => setMsgFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void toggleVoiceRecord()}
                    title={recordingVoice ? 'Ndalo regjistrimin' : 'Regjistro mesazh zanor'}
                    className={`rounded-xl border p-2 transition ${
                      recordingVoice
                        ? 'border-rose-500 bg-rose-600 text-white'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
                    }`}
                  >
                    {recordingVoice ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder={msgFile ? `Skedar: ${msgFile.name}` : 'Shkruani një mesazh...'}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" /> Dërgo
                  </button>
                </div>
              )}
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <MessageSquarePlus className="h-10 w-10 text-blue-600/60" />
            <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Zgjidhni ose nisni një bisedë</h3>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Komunikoni drejtpërdrejt me qytetarë, përfaqësues të lagjeve dhe organizatorë të grupeve.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> Mesazh i ri
              </button>
              <button
                type="button"
                onClick={() => setCreateGroupOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Users className="h-3.5 w-3.5" /> Krijo Bisedë Grupi
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Group Chat Modal */}
      {createGroupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateGroupChat}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Krijo Bisedë të Re Grupi</h3>
              <button type="button" onClick={() => setCreateGroupOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Emri i Grupit</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="p.sh. Lagjja Qendra, Familja, Ekipi i Projektit..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-200">Lloji i Qasjes</label>
                <select
                  value={newGroupPrivacy}
                  onChange={(e) => setNewGroupPrivacy(e.target.value as 'public' | 'private' | 'invite_only')}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="public">Publik — Çdokush mund të hyjë në bisedë</option>
                  <option value="private">Privat — Kërkohet miratim nga administratori</option>
                  <option value="invite_only">Me Ftesë — Vetëm përmes linkut të ftesës</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateGroupOpen(false)}
                className="rounded-xl px-3 py-1.5 text-xs font-medium text-slate-500"
              >
                Anulo
              </button>
              <button
                type="submit"
                disabled={creatingGroup}
                className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {creatingGroup ? 'Duke krijuar...' : 'Krijo Bisedën'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
