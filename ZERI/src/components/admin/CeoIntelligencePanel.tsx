import React, { useMemo, useRef, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { BellRing, Crown, Download, RotateCcw, Send, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { db } from '../../lib/firebase';
import { useStore } from '../../lib/store';
import { authHeaders } from '../../lib/apiAuth';
import { getAccountabilityProfile } from '../../lib/accountability';

const CEO_OWNER_EMAIL = 'bardhiicloud@gmail.com';

interface ChatTurn {
  id: string;
  role: 'ceo' | 'assistant';
  text: string;
  at: string;
  mode?: string;
}

const STARTER_PROMPTS = [
  'Bëj një raport të plotë ekzekutiv të gjendjes së platformës sot dhe top 3 prioritetet e mia.',
  'Cilat komuna dhe sektorë kanë më shumë ngarkesë ose vonesa dhe si ta rrisim efikasitetin?',
  'Analizo punën e stafit aktual: kush po performon më mirë dhe ku duhet mbikëqyrje?',
  'Propozo një strategji konkrete rritjeje dhe monetizimi për Reklamat dhe Debati Ads këtë muaj.',
  'Më ndihmo të hartoj një njoftim zyrtar profesional për qytetarët e 38 komunave.',
  'Çfarë rreziqesh teknike, ligjore ose reputacioni duhet të kemi parasysh me rritjen në miliona përdorues?',
];

export function CeoIntelligencePanel() {
  const currentUser = useStore((s) => s.currentUser);
  const reports = useStore((s) => s.reports ?? []);
  const ads = useStore((s) => s.ads ?? []);
  const donationCauses = useStore((s) => s.donationCauses ?? []);
  const auditLogs = useStore((s) => s.auditLogs ?? []);

  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Mirë se vini në Qendrën e Inteligjencës Ekzekutive (vetëm për CEO). Lexoj në kohë reale gjendjen e të gjithë sektorëve dhe jam mendje e lirë për çdo analizë, strategji, vendim ose ide — shkruani lirshëm çfarëdo pyetjeje.',
      at: new Date().toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeTarget, setNoticeTarget] = useState<'all_staff' | 'agent' | 'municipality' | 'adsadmin' | 'newsadmin' | 'debatwp'>('all_staff');
  const [noticeText, setNoticeText] = useState('');
  const [sendingNotice, setSendingNotice] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const isCeo =
    currentUser?.role === 'superadmin' &&
    String(currentUser?.email ?? '').trim().toLowerCase() === CEO_OWNER_EMAIL;

  const handleDispatchStaffNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeText.trim() || sendingNotice) return;
    setSendingNotice(true);
    try {
      const targetLabels: Record<typeof noticeTarget, string> = {
        all_staff: 'Të gjithë punëtorët',
        agent: 'Agjentët e Terrenit',
        municipality: 'Llogaritë e Komunave',
        adsadmin: 'Ekipi i Reklamave',
        newsadmin: 'Redaksia e Lajmeve',
        debatwp: 'Administrimi i Debatit',
      };
      await addDoc(collection(db, 'notifications'), {
        title: `Udhëzim nga CEO (${targetLabels[noticeTarget]})`,
        message: noticeText.trim(),
        channel: 'ceo_directive',
        category: 'staff',
        type: 'info',
        priority: 'high',
        urgent: true,
        audience: noticeTarget === 'all_staff' ? 'staff' : noticeTarget,
        targetRole: noticeTarget,
        state: 'published',
        link: '/admin',
        sender: 'CEO — Bardh Berisha',
        createdAt: serverTimestamp(),
      });
      toast.success(`Njoftimi u dërgua drejtpërdrejt te: ${targetLabels[noticeTarget]}!`);
      setMessages((prev) => [
        ...prev,
        {
          id: `dir_${Date.now()}`,
          role: 'assistant',
          text: `U dërgua njoftim zyrtar te **${targetLabels[noticeTarget]}**:\n"${noticeText.trim()}"`,
          at: new Date().toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      setNoticeText('');
      setNoticeOpen(false);
    } catch (err) {
      toast.error((err as Error)?.message || 'Dërgimi i njoftimit te stafi dështoi.');
    } finally {
      setSendingNotice(false);
    }
  };

  // Live client telemetry snapshot (used seamlessly on local dev when server has no serviceAccountKey)
  const clientSnapshot = useMemo(() => {
    let pending = 0;
    let inProgress = 0;
    let resolved = 0;
    let urgent = 0;
    const muniMap = new Map<string, number>();
    const officeMap = new Map<string, number>();

    for (const r of reports) {
      const st = String(r.status || '').toLowerCase();
      if (st === 'resolved' || st === 'zgjidhur' || st === 'closed') resolved += 1;
      else if (st === 'in progress' || st === 'in_progress' || st === 'ne_proces' || st === 'approved' || st === 'assigned') inProgress += 1;
      else pending += 1;
      const rec = r as unknown as {
        municipality?: string;
        location?: { municipality?: string } | string;
        urgency?: string;
        priority?: string;
        responsibleOffice?: string;
        category?: string;
      };
      const sev = String(rec.urgency || rec.priority || '').toLowerCase();
      if (sev === 'urgent' || sev === 'urgjente' || sev === 'high' || sev === 'critical' || sev === 'kritike' || sev === 'e lartë' || sev === 'e larte') urgent += 1;
      const locMuni = typeof rec.location === 'object' && rec.location ? rec.location.municipality : (typeof rec.location === 'string' ? rec.location : '');
      const m = String(locMuni || rec.municipality || 'Kosovë').trim();
      if (m) muniMap.set(m, (muniMap.get(m) || 0) + 1);
      const office = rec.responsibleOffice || getAccountabilityProfile(rec.category || '').office;
      if (office) officeMap.set(office, (officeMap.get(office) || 0) + 1);
    }

    const staffMap = new Map<string, { actor: string; actions: number; lastAction: string }>();
    for (const l of auditLogs) {
      const actor = String(l.userName || l.userEmail || '').trim();
      if (!actor || actor === 'Sistemi') continue;
      const cur = staffMap.get(actor) ?? { actor, actions: 0, lastAction: String(l.action || '') };
      cur.actions += 1;
      if (l.action) cur.lastAction = String(l.action);
      staffMap.set(actor, cur);
    }

    return {
      capturedAt: new Date().toISOString(),
      source: 'client_live' as const,
      reports: {
        total: reports.length,
        pending,
        inProgress,
        resolved,
        urgent,
        topMunicipalities: Array.from(muniMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([name, count]) => ({ name, count })),
        topDirectorates: Array.from(officeMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([name, count]) => ({ name, count })),
      },
      health: { total: 0, pending: 0 },
      donations: {
        total: donationCauses.length,
        pending: donationCauses.filter((d) => d.status === 'pending').length,
      },
      ads: {
        activeSiteAds: ads.filter((a) => a.status === 'active').length,
        pendingAdRequests: 0,
        debatiCampaigns: 0,
        approvedBudgetEur: 0,
      },
      debati: { posts: 0, groups: 0, debates: 0, openReports: 0, pendingAppeals: 0 },
      newsAndPolls: { newsArticles: 0, polls: 0 },
      staffActivity: Array.from(staffMap.values())
        .sort((a, b) => b.actions - a.actions)
        .slice(0, 12),
    };
  }, [reports, ads, donationCauses, auditLogs]);

  if (!isCeo) return null;

  const sendQuestion = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || thinking) return;

    const nowTime = new Date().toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit' });
    const userTurn: ChatTurn = { id: `u_${Date.now()}`, role: 'ceo', text, at: nowTime };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInput('');
    setThinking(true);

    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/v1/admin/ceo-intelligence', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          history: nextHistory.slice(-10).map((m) => ({ role: m.role === 'ceo' ? 'user' : 'assistant', text: m.text })),
          clientSnapshot,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data?.reply === 'string') {
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: data.reply,
            at: new Date().toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit' }),
            mode: data.mode,
          },
        ]);
      } else {
        // Honest local analytical briefing when local server has no Firebase Admin credentials
        const topM = clientSnapshot.reports.topMunicipalities.map((m) => `${m.name} (${m.count})`).join(', ') || 'ende pa të dhëna';
        const topD = clientSnapshot.reports.topDirectorates.slice(0, 4).map((d) => `${d.name} (${d.count})`).join(', ') || 'ende pa të dhëna';
        const localBrief = [
          `Pasqyrë Live Lokale (mjedisi lokal pa serviceAccountKey):`,
          `• Raportime në memorie: ${clientSnapshot.reports.total} (Në pritje: ${clientSnapshot.reports.pending} · Në trajtim: ${clientSnapshot.reports.inProgress} · Zgjidhur: ${clientSnapshot.reports.resolved} · Urgjente: ${clientSnapshot.reports.urgent})`,
          `• Komunat kryesore: ${topM}`,
          `• Drejtoritë më të ngarkuara: ${topD}`,
          `• Reklama aktive: ${clientSnapshot.ads.activeSiteAds} · Donacione: ${clientSnapshot.donations.total} (${clientSnapshot.donations.pending} në pritje)`,
          `• Staf aktiv në audit log: ${clientSnapshot.staffActivity.length} operatorë`,
          '',
          typeof data?.error === 'string'
            ? `Shënim serveri: ${data.error}`
            : 'Në prodhim (zeriqytetarve.com) aktivizohet automatikisht arsyetimi i plotë real-time me Gemini + Firestore O(1).',
        ].join('\n');
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: localBrief,
            at: new Date().toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit' }),
            mode: 'local_snapshot',
          },
        ]);
      }
    } catch {
      toast.error('Lidhja me serverin u ndërpre.');
    } finally {
      setThinking(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  const handleExportMd = () => {
    const md = [
      `# CEO Executive Intelligence — Zëri i Qytetarëve`,
      `Data: ${new Date().toLocaleString('sq-AL')}`,
      '',
      ...messages.map((m) => `### ${m.role === 'ceo' ? 'CEO' : 'Këshilltari Ekzekutiv'} (${m.at})\n${m.text}\n`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ceo-intelligence-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Raporti ekzekutiv u eksportua (.md).');
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Executive Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-black tracking-tight">CEO Executive Intelligence</h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> Privat · Telemetri Live
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Këshilltar strategjik vetëm me tekst — lexon të gjitha të dhënat live të platformës dhe arsyeton lirisht për çdo vendim.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNoticeOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-400"
          >
            <BellRing className="h-3.5 w-3.5" /> Njofto Punëtorët
          </button>
          <button
            type="button"
            onClick={handleExportMd}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" /> Eksporto (.md)
          </button>
          <button
            type="button"
            onClick={() => setMessages((prev) => prev.slice(0, 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Pastro
          </button>
        </div>
      </div>

      {/* Direct CEO Staff Directive Dispatcher */}
      {noticeOpen && (
        <form
          onSubmit={handleDispatchStaffNotice}
          className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50/80 px-4 py-3 text-xs dark:border-amber-500/30 dark:bg-amber-500/10"
        >
          <select
            value={noticeTarget}
            onChange={(e) => setNoticeTarget(e.target.value as typeof noticeTarget)}
            className="rounded-xl border border-amber-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all_staff">Të gjithë punëtorët</option>
            <option value="agent">Agjentët e Terrenit</option>
            <option value="municipality">Llogaritë e Komunave</option>
            <option value="adsadmin">Ekipi i Reklamave</option>
            <option value="newsadmin">Redaksia e Lajmeve</option>
            <option value="debatwp">Administrimi i Debatit</option>
          </select>
          <input
            type="text"
            required
            value={noticeText}
            onChange={(e) => setNoticeText(e.target.value)}
            placeholder="Shkruani udhëzimin ose njoftimin për punëtorët..."
            className="min-w-[220px] flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={sendingNotice}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
          >
            {sendingNotice ? 'Duke dërguar...' : 'Dërgo Njoftimin'}
          </button>
        </form>
      )}

      {/* Starter Prompts */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={thinking}
            onClick={() => void sendQuestion(prompt)}
            className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-500 hover:text-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {prompt.length > 52 ? `${prompt.slice(0, 52)}…` : prompt}
          </button>
        ))}
      </div>

      {/* Conversation Stream */}
      <div className="max-h-[420px] space-y-3 overflow-y-auto p-4">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'ceo' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[86%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                m.role === 'ceo'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'border border-slate-200/80 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-100'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-65">
                <span className="font-bold">{m.role === 'ceo' ? 'CEO' : 'Këshilltari Ekzekutiv'}</span>
                <span>{m.at}</span>
              </div>
              <div className="whitespace-pre-wrap">{m.text}</div>
            </div>
          </div>
        ))}
        {thinking && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
              Duke lexuar telemetrinë live dhe duke analizuar...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Free-Form Text Composer (Strictly Text — No Voice) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="flex items-end gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendQuestion(input);
            }
          }}
          rows={2}
          placeholder="Shkruani çdo pyetje, analizë, strategji ose udhëzim... (Enter për dërgim, Shift+Enter rresht i ri)"
          className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />
        <button
          type="submit"
          disabled={thinking || !input.trim()}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" /> Dërgo
        </button>
      </form>
    </section>
  );
}
