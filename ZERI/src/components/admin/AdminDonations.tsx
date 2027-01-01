import { dt } from '@/src/lib/dt';
import { useState } from 'react';
import { useStore, DonationCause } from '../../lib/store';
import { Heart, Plus, Trash2, Link as LinkIcon, Image, Type, Edit3, Download, MapPin, ShieldCheck, Phone, Mail, Lock } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { db } from '../../lib/firebase';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import DecisionBar from './DecisionBar';
import { askConfirm } from '../../lib/dialogs';
import { normalizeSearch } from '../../lib/adminNav';

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface PrivateApplicantContact {
  applicantName?: string;
  applicantPhone?: string;
  applicantEmail?: string;
}

export default function AdminDonations({ extended }: { extended?: boolean }) {
  const donationCauses = useStore(state => state.donationCauses);
  const addDonationCause = useStore(state => state.addDonationCause);
  const deleteDonationCause = useStore(state => state.deleteDonationCause);
  const updateDonationCause = useStore(state => state.updateDonationCause);
  const setDonationCauses = useStore(state => state.setDonationCauses);

  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [privateContacts, setPrivateContacts] = useState<Record<string, PrivateApplicantContact | 'none' | 'loading'>>({});
  const [newCause, setNewCause] = useState<Omit<DonationCause, 'id' | 'createdAt'>>({
    title: '',
    description: '',
    category: 'shtepi',
    status: 'approved',
    mediaType: 'image',
    mediaUrl: '',
    donationUrl: '',
    municipality: 'Nacionale',
    urgency: 'normale',
    targetAmountEur: 0,
  });

  const loadPrivateContact = async (causeId: string) => {
    setPrivateContacts((prev) => ({ ...prev, [causeId]: 'loading' }));
    try {
      const snap = await getDoc(doc(db, 'donationPrivate', causeId));
      if (snap.exists()) {
        const data = snap.data() as PrivateApplicantContact;
        setPrivateContacts((prev) => ({
          ...prev,
          [causeId]: data.applicantName || data.applicantPhone || data.applicantEmail ? data : 'none',
        }));
      } else {
        setPrivateContacts((prev) => ({ ...prev, [causeId]: 'none' }));
      }
    } catch {
      toast.error('Kontakti privat nuk u ngarkua.');
      setPrivateContacts((prev) => ({ ...prev, [causeId]: 'none' }));
    }
  };

  const csvSafeCell = (value: unknown) => {
    const raw = String(value ?? '').replace(/\r?\n/g, ' ').trim();
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleDownloadCSV = () => {
    const headers = ['ID', 'Titulli', 'Përshkrimi', 'Statusi', 'Kategoria', 'Komuna', 'Urgjenca', 'Shuma EUR', 'URL Donacionit', 'Data e Krijimit'];
    const csvRows = [headers.map(csvSafeCell).join(',')];

    donationCauses.forEach(c => {
      const row = [
        c.id,
        c.title,
        c.description,
        c.status,
        c.category,
        c.municipality || 'Nacionale',
        c.urgency || 'normale',
        c.targetAmountEur ?? 0,
        c.donationUrl,
        c.createdAt
      ].map(csvSafeCell);
      csvRows.push(row.join(','));
    });

    const csvContent = '\uFEFF' + csvRows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Regjistri_Aplikimeve_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAdd = () => {
    if (!newCause.title.trim() || !newCause.description.trim() || !newCause.mediaUrl.trim()) {
      toast.error('Të gjitha fushat e detyrueshme duhet të plotësohen.');
      return;
    }
    if (!isSafeHttpUrl(newCause.mediaUrl) || !isSafeHttpUrl(newCause.donationUrl || '')) {
      toast.error(dt('URL-ja e medias ose donacionit duhet të fillojë me https:// ose http://.'));
      return;
    }

    if (editingId) {
      updateDonationCause(editingId, newCause);
      setEditingId(null);
      toast.success(dt('Rasti i donacionit u përditësua.'));
    } else {
      addDonationCause({ ...newCause, status: 'approved' });
      toast.success(dt('Rasti i ri i donacionit u publikua.'));
    }

    setNewCause({
      title: '',
      description: '',
      category: 'shtepi',
      status: 'approved',
      mediaType: 'image',
      mediaUrl: '',
      donationUrl: '',
      municipality: 'Nacionale',
      urgency: 'normale',
      targetAmountEur: 0,
    });
    setIsAdding(false);
  };

  const handleEdit = (cause: DonationCause) => {
    setNewCause({
      ...cause,
      municipality: cause.municipality || 'Nacionale',
      urgency: cause.urgency || 'normale',
      targetAmountEur: cause.targetAmountEur ?? 0,
    });
    setEditingId(cause.id);
    setIsAdding(true);
  };

  const cancelEdit = () => {
    setIsAdding(false);
    setEditingId(null);
    setNewCause({
      title: '',
      description: '',
      category: 'shtepi',
      status: 'approved',
      mediaType: 'image',
      mediaUrl: '',
      donationUrl: '',
      municipality: 'Nacionale',
      urgency: 'normale',
      targetAmountEur: 0,
    });
  };

  /** Which pile is open. Rejected appeals are kept and visible, never silently deleted. */
  const [view, setView] = useState<'pending' | 'approved' | 'rejected'>('pending');

  const needle = normalizeSearch(searchQuery);
  const filteredDonations = donationCauses.filter(c =>
    !needle ||
    normalizeSearch(c.title).includes(needle) ||
    normalizeSearch(c.id).includes(needle) ||
    normalizeSearch(c.municipality || '').includes(needle) ||
    normalizeSearch(c.category || '').includes(needle)
  );

  const pendingCauses = filteredDonations.filter(c => (c.status ?? 'pending') === 'pending');
  const approvedCauses = filteredDonations.filter(c => c.status === 'approved');
  const rejectedCauses = filteredDonations.filter(c => c.status === 'rejected');
  const piles = { pending: pendingCauses, approved: approvedCauses, rejected: rejectedCauses };
  const shown = piles[view];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200/60 dark:border-white/10 gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Heart className="w-6 h-6 text-rose-600" />
            {extended ? 'Menaxhimi i Miratimeve & Aplikimeve' : 'Menaxhimi i Donacioneve'}
          </h2>
          <p className="text-sm text-neutral-500 dark:text-slate-400 mt-1">{extended ? 'Analizë e detajuar e kërkesave për ndihmë nga qytetarët.' : 'Menaxho rastet aktive dhe aprovo/refuzo aplikimet e reja nga qytetarët.'}</p>
        </div>
        <div className="flex flex-col md:flex-row gap-4 w-full md:w-auto">
          <input 
            type="text" 
            placeholder={dt(`Kërko Titull ose ID...`)}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full md:w-64 px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-white/10 rounded-2xl text-sm font-medium text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition"
          />
          <div className="flex gap-2">
            {!isAdding && (
              <button 
                onClick={() => setIsAdding(true)}
                className="bg-rose-600 text-white px-4 py-2 rounded-2xl font-bold text-sm tracking-wide flex items-center gap-2 hover:bg-rose-700 transition"
              >
                <Plus className="w-4 h-4" />{dt(`Shto Rast të Ri`)}
              </button>
            )}
            <button 
              onClick={handleDownloadCSV}
              className="bg-emerald-600 text-white px-4 py-2 rounded-2xl font-bold text-sm tracking-wide flex items-center gap-2 hover:bg-emerald-700 transition whitespace-nowrap"
            >
              <Download className="w-4 h-4" />{dt(`Eksporto CSV`)}
            </button>
          </div>
        </div>
      </div>

      {isAdding && (
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200/60 dark:border-white/10 shadow-sm dark:shadow-none">
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4 border-b border-slate-100 dark:border-white/5 pb-2">{editingId ? 'Ndrysho Rastin' : 'Shto Rast të Ri'}</h3>
          <div className="grid gap-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1"><Type className="w-3 h-3" />{dt(`Titulli`)}</label>
                <input type="text" value={newCause.title} onChange={e => setNewCause({...newCause, title: e.target.value})} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none" placeholder={dt(`psh. Ndihmë për familjen...`)} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1"><Type className="w-3 h-3" />{dt(`Kategoria`)}</label>
                <select value={newCause.category} onChange={e => setNewCause({...newCause, category: e.target.value as any})} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none bg-white dark:bg-slate-900">
                  <option value="shtepi">{dt(`Shtëpi`)}</option>
                  <option value="semundje">{dt(`Sëmundje dhe trajtim`)}</option>
                  <option value="ushqim">{dt(`Ushqim`)}</option>
                  <option value="veshmbathje">{dt(`Veshmbathje`)}</option>
                  <option value="tjera">{dt(`Të Tjera`)}</option>
                </select>
              </div>
            </div>
            
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1"><Type className="w-3 h-3" />{dt(`Përshkrimi`)}</label>
              <textarea value={newCause.description} onChange={e => setNewCause({...newCause, description: e.target.value})} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none min-h-[100px]" placeholder={dt(`Detajet e rastit...`)}></textarea>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1"><Image className="w-3 h-3" />{dt(`Lloj i Medias`)}</label>
                <select value={newCause.mediaType} onChange={e => setNewCause({...newCause, mediaType: e.target.value as 'image' | 'video'})} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none bg-white dark:bg-slate-900">
                  <option value="image">{dt(`Fotografi`)}</option>
                  <option value="video">{dt(`Video (MP4, etj)`)}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1"><Image className="w-3 h-3" />{dt(`URL e Medias (Foto/Video)`)}</label>
                <input type="url" value={newCause.mediaUrl} onChange={e => setNewCause({...newCause, mediaUrl: e.target.value})} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none" placeholder={dt(`https://...`)} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1"><LinkIcon className="w-3 h-3" />{dt(`URL për Donacion (Opsionale)`)}</label>
                <input type="url" value={newCause.donationUrl} onChange={e => setNewCause({...newCause, donationUrl: e.target.value})} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none" placeholder={dt(`https://...`)} />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{dt(`Komuna`)}</label>
                <select value={newCause.municipality || 'Nacionale'} onChange={e => setNewCause({ ...newCause, municipality: e.target.value })} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none bg-white dark:bg-slate-900">
                  <option value="Nacionale">Nacionale</option>
                  {KOSOVO_MUNICIPALITIES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{dt(`Urgjenca`)}</label>
                <select value={newCause.urgency || 'normale'} onChange={e => setNewCause({ ...newCause, urgency: e.target.value as DonationCause['urgency'] })} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none bg-white dark:bg-slate-900">
                  <option value="normale">Normale</option>
                  <option value="mesatare">Mesatare</option>
                  <option value="urgjente">Urgjente</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Shuma e synuar (EUR)</label>
                <input type="number" min={0} max={500000} value={newCause.targetAmountEur ?? 0} onChange={e => setNewCause({ ...newCause, targetAmountEur: Number(e.target.value) || 0 })} className="w-full border border-slate-200/60 dark:border-white/10 rounded-2xl p-2.5 text-sm focus:border-rose-600 outline-none" />
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-4">
              <button onClick={cancelEdit} className="px-5 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50 dark:bg-slate-800/50 rounded-2xl transition">{dt(`Anulo`)}</button>
              <button onClick={handleAdd} className="px-5 py-2 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-2xl transition">{editingId ? 'Përditëso Rastin' : 'Ruaj Rastin'}</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label={dt('Gjendja e kauzave')}>
        {([
          ['pending', 'Në pritje', pendingCauses.length],
          ['approved', 'Aktive', approvedCauses.length],
          ['rejected', 'Të refuzuara', rejectedCauses.length],
        ] as const).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${view === id ? 'bg-slate-900 text-white dark:bg-rose-600' : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-slate-800'}`}
          >
            {dt(label)} <span className="ml-1 tabular-nums opacity-70">{count}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {shown.map(cause => (
          <div key={cause.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200/60 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900 dark:shadow-none">
            <div className="relative h-48 w-full bg-slate-100 dark:bg-slate-800">
              {cause.mediaType === 'video' ? (
                <video src={cause.mediaUrl} className="h-full w-full object-cover" controls muted />
              ) : (
                <img src={cause.mediaUrl} alt={cause.title} className="h-full w-full object-cover" />
              )}
              <span className="absolute left-2 top-2 rounded bg-white/90 px-2 py-1 text-[11px] font-bold text-slate-900">{cause.category}</span>
              <div className="absolute right-2 top-2 flex gap-2">
                <button onClick={() => handleEdit(cause)} className="rounded bg-slate-900/90 p-1.5 text-white transition hover:bg-slate-900" title={dt(`Ndrysho`)}>
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  onClick={async () => { if (await askConfirm(dt('Të fshihet përgjithmonë kjo kauzë? Për ta hequr nga publiku mjafton "Refuzo".'))) deleteDonationCause(cause.id); }}
                  className="rounded bg-red-600/90 p-1.5 text-white transition hover:bg-red-600"
                  title={dt(`Fshi përgjithmonë`)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <h3 className="mb-2 font-bold text-slate-900 dark:text-white">{cause.title}</h3>
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="rounded border border-slate-100 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-400 dark:border-white/5 dark:bg-slate-800">#{cause.id.substring(0, 8)}</span>
                {cause.municipality && (
                  <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                    <MapPin className="h-3 w-3" />{cause.municipality}
                  </span>
                )}
                {cause.urgency && (
                  <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${cause.urgency === 'urgjente' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' : cause.urgency === 'mesatare' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                    {cause.urgency}
                  </span>
                )}
                {typeof cause.targetAmountEur === 'number' && cause.targetAmountEur > 0 && (
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    €{cause.targetAmountEur.toLocaleString('sq-AL')}
                  </span>
                )}
                {cause.aiVerification && (
                  <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ${cause.aiVerification.degraded ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                    <ShieldCheck className="h-3 w-3" />AI {typeof cause.aiVerification.score === 'number' ? `${cause.aiVerification.score}%` : 'OK'}
                  </span>
                )}
              </div>
              <p className="mb-3 line-clamp-3 text-sm text-neutral-600 dark:text-slate-400">{cause.description}</p>
              <div className="mb-3">
                {privateContacts[cause.id] === undefined ? (
                  <button
                    type="button"
                    onClick={() => loadPrivateContact(cause.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <Lock className="h-3 w-3" />Kontakti privat i aplikuesit
                  </button>
                ) : privateContacts[cause.id] === 'loading' ? (
                  <span className="text-xs text-slate-400">Po ngarkohet kontakti...</span>
                ) : privateContacts[cause.id] === 'none' ? (
                  <span className="text-xs text-slate-400">Nuk ka kontakt privat të ruajtur.</span>
                ) : (
                  <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-2.5 text-xs text-slate-700 dark:border-amber-500/20 dark:bg-amber-950/20 dark:text-slate-200 space-y-1">
                    {(privateContacts[cause.id] as PrivateApplicantContact).applicantName && (
                      <div className="font-bold">{(privateContacts[cause.id] as PrivateApplicantContact).applicantName}</div>
                    )}
                    {(privateContacts[cause.id] as PrivateApplicantContact).applicantPhone && (
                      <a href={`tel:${(privateContacts[cause.id] as PrivateApplicantContact).applicantPhone}`} className="flex items-center gap-1.5 text-blue-700 hover:underline dark:text-blue-300">
                        <Phone className="h-3 w-3" />{(privateContacts[cause.id] as PrivateApplicantContact).applicantPhone}
                      </a>
                    )}
                    {(privateContacts[cause.id] as PrivateApplicantContact).applicantEmail && (
                      <a href={`mailto:${(privateContacts[cause.id] as PrivateApplicantContact).applicantEmail}`} className="flex items-center gap-1.5 text-blue-700 hover:underline dark:text-blue-300">
                        <Mail className="h-3 w-3" />{(privateContacts[cause.id] as PrivateApplicantContact).applicantEmail}
                      </a>
                    )}
                  </div>
                )}
              </div>
              <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
                <span>{new Date(cause.createdAt).toLocaleDateString('sq-AL')}</span>
                {cause.donationUrl && (
                  <a href={cause.donationUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-bold text-rose-600 hover:underline">
                    <LinkIcon className="h-3 w-3" />{dt(`Shih Linkun`)}
                  </a>
                )}
              </div>
              <DecisionBar
                kind="donation"
                id={cause.id}
                doc={cause}
                className="mt-auto border-t border-slate-100 pt-3 dark:border-white/5"
                onDecided={state => setDonationCauses(useStore.getState().donationCauses.map(c => c.id === cause.id ? { ...c, status: state as DonationCause['status'] } : c))}
              />
            </div>
          </div>
        ))}
        {shown.length === 0 && (
          <div className="col-span-full rounded-xl border-2 border-dashed border-slate-200/60 py-12 text-center text-slate-500 dark:border-white/10 dark:text-slate-400">
            {view === 'pending' ? dt('Asnjë aplikim në pritje.') : view === 'approved' ? dt('Nuk ka kauza aktive.') : dt('Asnjë kauzë e refuzuar.')}
          </div>
        )}
      </div>
    </div>
  );
}
