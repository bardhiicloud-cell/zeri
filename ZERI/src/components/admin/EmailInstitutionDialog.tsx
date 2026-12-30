import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, Clock, FileText, Loader2, Mail, RotateCw, Scale, XCircle, X } from 'lucide-react';
import { escapeHtml } from '../../lib/escapeHtml';
import { dt } from '@/src/lib/dt';
import { cn } from '../../lib/utils';
import { getMailStatus, listReportEmails, retryEmail, sendReportEmail, type MailStatus, type SentEmail } from '../../lib/institutionMailApi';

/**
 * Send a report to the institution responsible for it, and see what was sent.
 *
 * The platform sends the message and keeps a record of every send. When no email
 * provider is configured the dialog says so plainly: a send is then kept in the
 * queue (and can be retried once a provider is set), and the staffer can still open
 * their own mail program with the same text instead.
 */
export interface EmailInstitutionDialogProps {
  reportId: string;
  reportTitle: string;
  contact: { id: string; name: string; email: string; institution: string };
  canRetry: boolean;
  onClose: () => void;
  /** Opens the person's own mail program with the same message (always available). */
  onUseMailProgram: () => void;
}

const STATE: Record<SentEmail['status'], { label: string; tone: string; icon: typeof Clock }> = {
  sent: { label: 'U dërgua', tone: 'text-emerald-700 bg-emerald-50', icon: CheckCircle2 },
  queued: { label: 'Në radhë', tone: 'text-amber-700 bg-amber-50', icon: Clock },
  failed: { label: 'Dështoi', tone: 'text-rose-700 bg-rose-50', icon: XCircle },
};

const when = (iso: string | null) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString('sq-AL', { dateStyle: 'short', timeStyle: 'short' }) : '');

export default function EmailInstitutionDialog({ reportId, reportTitle, contact, canRetry, onClose, onUseMailProgram }: EmailInstitutionDialogProps) {
  const [status, setStatus] = useState<MailStatus | null>(null);
  const [history, setHistory] = useState<SentEmail[] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try { setHistory(await listReportEmails(reportId)); } catch { setHistory([]); }
  }, [reportId]);

  useEffect(() => {
    void getMailStatus().then(setStatus).catch(() => setStatus({ configured: false, provider: null }));
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const send = async () => {
    setBusy(true);
    try {
      const result = await sendReportEmail(reportId, contact.id, note.trim());
      if (result.status === 'sent') toast.success(dt('Emaili u dërgua dhe u regjistrua.'));
      else if (result.status === 'queued') toast(dt('U ruajt në radhë: ofruesi i emailit nuk është konfiguruar.'));
      else toast.error(result.error || dt('Ofruesi nuk e pranoi dërgimin.'));
      setNote('');
      await refresh();
    } catch (error) {
      toast.error((error as Error).message || dt('Dërgimi nuk u krye.'));
    } finally {
      setBusy(false);
    }
  };

  const retry = async (id: string) => {
    setBusy(true);
    try {
      const result = await retryEmail(id);
      if (result.status === 'sent') toast.success(dt('Emaili u dërgua.'));
      else toast.error(result.error || dt('Riprovimi dështoi.'));
      await refresh();
    } catch (error) {
      toast.error((error as Error).message || dt('Riprovimi nuk u krye.'));
    } finally {
      setBusy(false);
    }
  };

  const openOfficialDispatchLetter = () => {
    const today = new Date().toLocaleDateString('sq-AL', { day: 'numeric', month: 'long', year: 'numeric' });
    const html = `<!doctype html><html lang="sq"><head><meta charset="utf-8"/><title>Shkresë Zyrtare - ${escapeHtml(reportId)}</title>
<style>body{font-family:Georgia,serif;max-width:760px;margin:36px auto;padding:0 24px;color:#0f172a;line-height:1.6}
.top{border-bottom:3px solid #0b1f3a;padding-bottom:16px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:flex-end}
.brand{font-family:system-ui,sans-serif;font-weight:900;font-size:18px;letter-spacing:.04em;color:#0b1f3a}
.meta{font-family:system-ui,sans-serif;font-size:12px;color:#475569;text-align:right}
.box{background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:18px 0;font-family:system-ui,sans-serif;font-size:13px}
.law{background:#eff6ff;border-left:4px solid #1d4ed8;padding:12px 16px;margin:20px 0;font-size:13px}
@media print{.no-print{display:none}}</style></head><body>
<div class="top"><div><div class="brand">ZËRI I QYTETARËVE · REPUBLIKA E KOSOVËS</div><div style="font-size:12px;color:#64748b">Platformë e Transparencës dhe Llogaridhënies Qytetare</div></div>
<div class="meta">Data: <strong>${escapeHtml(today)}</strong><br/>Referenca: <strong>${escapeHtml(reportId)}</strong></div></div>
<p><strong>Drejtuar:</strong> ${escapeHtml(contact.institution)} (${escapeHtml(contact.name)} · ${escapeHtml(contact.email)})</p>
<h1 style="font-size:20px;margin:16px 0 8px">Kërkesë Zyrtare për Trajtim dhe Përgjigje: ${escapeHtml(reportTitle)}</h1>
<div class="box">${note.trim() ? escapeHtml(note.trim()) : 'Kërkohet shqyrtimi në terren dhe informimi publik mbi hapat konkretë të ndërmarrë për zgjidhjen e këtij raportimi qytetar.'}</div>
<div class="law"><strong>Baza Ligjore:</strong> Kjo shkresë përcillet në mbështetje të <strong>Nenit 41 të Kushtetutës së Republikës së Kosovës</strong>, <strong>Ligjit Nr. 06/L-081 për Qasjen në Dokumente Publike</strong> (afat ligjor përgjigjeje 7 ditë pune) dhe <strong>Ligjit Nr. 03/L-040 për Vetëqeverisjen Lokale</strong>. Identiteti i qytetarit mbetet i mbrojtur sipas <strong>Ligjit Nr. 06/L-085</strong>.</div>
<p style="margin-top:32px;font-size:13px;color:#475569">Përgjigjen zyrtare mund ta ktheni përmes emailit zyrtar ose direkt në Konsolën Komunale në <strong>zeriqytetarve.com/komuna</strong>.</p>
<p class="no-print" style="margin-top:24px"><button onclick="window.print()" style="background:#0b1f3a;color:#fff;border:0;padding:10px 18px;border-radius:8px;font-weight:700;cursor:pointer">Printo / Ruaj si PDF</button></p>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <div className="fixed inset-0 z-[570] flex items-center justify-center bg-slate-950/60 p-4 md:backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={dt('Dërgo te institucioni')}>
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
        <header className="flex items-start gap-3 border-b border-slate-200 p-5 dark:border-white/10">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white"><Mail className="h-4 w-4" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{dt('Dërgo te')} {contact.institution}</h3>
            <p className="truncate text-xs text-slate-500">{contact.name} · <span className="font-mono">{contact.email}</span></p>
            <p className="mt-0.5 truncate text-xs text-slate-400">{reportTitle}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={dt('Mbyll')} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-sm">
          {status && !status.configured && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {dt('Emaili automatik nuk është konfiguruar ende. Dërgimi do të ruhet në radhë dhe mund të riprovohet kur të vendoset ofruesi. Ose hapni programin tuaj të emailit me të njëjtin tekst.')}
            </p>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400" htmlFor="mail-note">{dt('Shënim nga ju (opsional)')}</label>
              <button
                type="button"
                onClick={() =>
                  setNote((prev) =>
                    prev.includes('06/L-081')
                      ? prev
                      : `${prev ? `${prev.trim()}\n` : ''}Bazuar në Ligjin Nr. 06/L-081 për Qasjen në Dokumente Publike, kërkojmë përgjigje zyrtare dhe veprim brenda afatit ligjor 7-ditor.`,
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-extrabold text-blue-700 transition hover:bg-blue-100 dark:bg-blue-500/15 dark:text-cyan-300"
              >
                <Scale className="h-3 w-3" aria-hidden="true" />
                <span>Shto bazën ligjore 06/L-081</span>
              </button>
            </div>
            <textarea id="mail-note" value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={600} placeholder={dt('p.sh. Ka rrezik për kalimtarët, ju lutemi trajtoni sa më parë.')} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm dark:border-white/10 dark:bg-slate-800 dark:text-white" />
            <p className="mt-1 text-[11px] text-slate-400">{dt('Mesazhi përmban raportimin me foto dhe vendndodhje, por kurrë emrin e atij që e ka raportuar.')}</p>
          </div>

          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{dt('Çfarë është dërguar për këtë raportim')}</h4>
            {history === null ? (
              <p className="mt-2 text-xs text-slate-400"><Loader2 className="inline h-3.5 w-3.5 animate-spin" /> {dt('Duke lexuar…')}</p>
            ) : history.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">{dt('Ende asgjë.')}</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {history.map(row => {
                  const state = STATE[row.status] ?? STATE.queued;
                  const Icon = state.icon;
                  const openOfficialDispatchLetter = () => {
    const today = new Date().toLocaleDateString('sq-AL', { day: 'numeric', month: 'long', year: 'numeric' });
    const html = `<!doctype html><html lang="sq"><head><meta charset="utf-8"/><title>Shkresë Zyrtare - ${escapeHtml(reportId)}</title>
<style>body{font-family:Georgia,serif;max-width:760px;margin:36px auto;padding:0 24px;color:#0f172a;line-height:1.6}
.top{border-bottom:3px solid #0b1f3a;padding-bottom:16px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:flex-end}
.brand{font-family:system-ui,sans-serif;font-weight:900;font-size:18px;letter-spacing:.04em;color:#0b1f3a}
.meta{font-family:system-ui,sans-serif;font-size:12px;color:#475569;text-align:right}
.box{background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:16px;margin:18px 0;font-family:system-ui,sans-serif;font-size:13px}
.law{background:#eff6ff;border-left:4px solid #1d4ed8;padding:12px 16px;margin:20px 0;font-size:13px}
@media print{.no-print{display:none}}</style></head><body>
<div class="top"><div><div class="brand">ZËRI I QYTETARËVE · REPUBLIKA E KOSOVËS</div><div style="font-size:12px;color:#64748b">Platformë e Transparencës dhe Llogaridhënies Qytetare</div></div>
<div class="meta">Data: <strong>${escapeHtml(today)}</strong><br/>Referenca: <strong>${escapeHtml(reportId)}</strong></div></div>
<p><strong>Drejtuar:</strong> ${escapeHtml(contact.institution)} (${escapeHtml(contact.name)} · ${escapeHtml(contact.email)})</p>
<h1 style="font-size:20px;margin:16px 0 8px">Kërkesë Zyrtare për Trajtim dhe Përgjigje: ${escapeHtml(reportTitle)}</h1>
<div class="box">${note.trim() ? escapeHtml(note.trim()) : 'Kërkohet shqyrtimi në terren dhe informimi publik mbi hapat konkretë të ndërmarrë për zgjidhjen e këtij raportimi qytetar.'}</div>
<div class="law"><strong>Baza Ligjore:</strong> Kjo shkresë përcillet në mbështetje të <strong>Nenit 41 të Kushtetutës së Republikës së Kosovës</strong>, <strong>Ligjit Nr. 06/L-081 për Qasjen në Dokumente Publike</strong> (afat ligjor përgjigjeje 7 ditë pune) dhe <strong>Ligjit Nr. 03/L-040 për Vetëqeverisjen Lokale</strong>. Identiteti i qytetarit mbetet i mbrojtur sipas <strong>Ligjit Nr. 06/L-085</strong>.</div>
<p style="margin-top:32px;font-size:13px;color:#475569">Përgjigjen zyrtare mund ta ktheni përmes emailit zyrtar ose direkt në Konsolën Komunale në <strong>zeriqytetarve.com/komuna</strong>.</p>
<p class="no-print" style="margin-top:24px"><button onclick="window.print()" style="background:#0b1f3a;color:#fff;border:0;padding:10px 18px;border-radius:8px;font-weight:700;cursor:pointer">Printo / Ruaj si PDF</button></p>
</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
                    <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 p-2 text-xs dark:border-white/5">
                      <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold', state.tone)}><Icon className="h-3 w-3" aria-hidden="true" /> {dt(state.label)}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">{row.institution || row.to}</span>
                      <span className="text-slate-400">{row.byName} · {when(row.at)}</span>
                      {row.error && <span className="w-full text-rose-600">{row.error}</span>}
                      {canRetry && row.status !== 'sent' && status?.configured && (
                        <button type="button" disabled={busy} onClick={() => void retry(row.id)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:text-slate-300">
                          <RotateCw className="h-3 w-3" aria-hidden="true" /> {dt('Riprovo')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={onUseMailProgram} className="text-xs font-semibold text-slate-500 underline-offset-2 hover:underline">{dt('Hap programin tim të emailit')}</button>
            <button type="button" onClick={openOfficialDispatchLetter} className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 underline-offset-2 hover:underline dark:text-cyan-400">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Shkresa Zyrtare (PDF)</span>
            </button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 dark:border-white/10 dark:text-slate-300">{dt('Mbyll')}</button>
            <button type="button" disabled={busy} onClick={() => void send()} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-40">
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {dt('Dërgo')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
