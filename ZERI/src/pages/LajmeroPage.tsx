import { useRef, useState } from 'react';
import { submitNewsTip } from '../lib/directSubmissions';
import { saveGuestReportHistory } from '../lib/session';
import { BackLink } from '../components/BackLink';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Loader2,
  Megaphone,
  ShieldCheck,
  X,
  Scale,
  ShieldAlert,
  Landmark,
  Briefcase,
  Siren,
  Leaf,
  Users,
  FileText,
  Lock,
  ArrowRight,
  Eye,
  RotateCw,
  type LucideIcon,
} from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import SubmissionOverlay from '../components/SubmissionOverlay';
import { scanMediaWithGemini, verifySubmissionWithAI } from '../lib/aiMediaScanner';
import { evaluateSubmissionQuality, getCooldownStatus, polishCitizenText, recordAbuseStrike } from '../lib/civicStrikeGuard';
import { isDuplicateMedia, probeImageReadable, rotateImageFile90 } from '../lib/mediaPipeline';
import { UploadDropzone } from '../components/ui/CivicPrimitives';
import { MunicipalityShield } from '../components/MunicipalityShield';
import AdBanner from '../components/AdBanner.tsx';
import { cn } from '../lib/utils';

/**
 * "Lajmëro": Editorial investigative tip desk.
 * Citizens send public-interest news tips with photos/short video and receive
 * a Track-ID (LJ-…) to follow verification and publication on /trackid.
 */
const CATEGORIES: Array<{ id: string; name: string; icon: LucideIcon; hint: string }> = [
  { id: 'korrupsion', name: 'Korrupsion', icon: Scale, hint: 'Keqpërdorim fondesh, tenderë, ryshfet' },
  { id: 'antipropagande', name: 'Antipropagandë', icon: ShieldAlert, hint: 'Lajme të rreme dhe dezinformim' },
  { id: 'politike', name: 'Politikë', icon: Landmark, hint: 'Vendime publike dhe institucione' },
  { id: 'ekonomi', name: 'Ekonomi', icon: Briefcase, hint: 'Çmime, tregti, punësim dhe biznese' },
  { id: 'siguri', name: 'Siguri', icon: Siren, hint: 'Rrezik publik dhe siguri rrugore' },
  { id: 'mjedis', name: 'Mjedis', icon: Leaf, hint: 'Ndotje, lumenj, pyje dhe hapësira' },
  { id: 'shoqeri', name: 'Shoqëri', icon: Users, hint: 'Arsim, shëndetësi dhe komunitet' },
  { id: 'tjera', name: 'Tjera', icon: FileText, hint: 'Çështje tjetër me interes publik' },
];
const MAX_MEDIA = 3;
const MAX_TOTAL_CHARS = 650_000;

/** Photos are scaled down in the browser so three of them fit one request. */
async function toDataUri(file: File): Promise<string> {
  if (file.type.startsWith('video/')) {
    if (file.size > 380_000) throw new Error(dt('Videoja duhet të jetë deri në rreth 380 KB (disa sekonda). Për video më të gjata, shkruani te Kontakti.'));
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error(dt('Skedari nuk u lexua.')));
      r.readAsDataURL(file);
    });
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.72);
}

export default function LajmeroPage() {
  const [form, setForm] = useState({
    title: '',
    body: '',
    category: '',
    municipality: '',
    place: '',
    anonymous: true,
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    website: '',
  });
  const [media, setMedia] = useState<Array<{ name: string; url: string; file?: File }>>([]);
  const [previewItem, setPreviewItem] = useState<{ name: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanningMedia, setScanningMedia] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [reference, setReference] = useState('');
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const formLoadedAtRef = useRef<number>(Date.now());

  const set = (key: keyof typeof form, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const total = media.reduce((sum, m) => sum + m.url.length, 0);
  const mediaPct = Math.min(100, Math.round((total / MAX_TOTAL_CHARS) * 100));

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list) return;
    setError('');
    setScanningMedia(true);
    try {
      const next = [...media];
      const existingIdentities = next
        .filter((m) => m.file)
        .map((m) => ({ name: m.file!.name, size: m.file!.size, lastModified: m.file!.lastModified, type: m.file!.type }));
      for (const file of Array.from(list)) {
        if (next.length >= MAX_MEDIA) break;
        const identity = { name: file.name, size: file.size, lastModified: file.lastModified, type: file.type };
        if (isDuplicateMedia(identity, existingIdentities)) {
          continue;
        }
        if (file.type.startsWith('image/')) {
          const probe = await probeImageReadable(file);
          if (!probe.ok) {
            throw new Error(dt(`Fotoja "${file.name}" duket e dëmtuar ose e palexueshme.`));
          }
        }
        const verdict = await scanMediaWithGemini({
          file,
          mediaType: file.type.startsWith('video/') ? 'video' : 'image',
          captureSource: 'gallery',
          flow: 'news_tip',
          context: {
            municipality: form.municipality,
            title: form.title,
            description: form.body,
          },
        });
        if (!verdict.approved || verdict.shouldDelete) {
          throw new Error(verdict.reasonSq || dt('Skedari u refuzua dhe u fshi nga Gemini AI (AI-gjeneruar, jashtë Kosovës ose në kundërshtim me ligjin).'));
        }
        const url = await toDataUri(file);
        next.push({ name: file.name, url, file });
        existingIdentities.push(identity);
      }
      if (next.reduce((sum, m) => sum + m.url.length, 0) > MAX_TOTAL_CHARS) {
        throw new Error(dt('Fotot janë shumë të mëdha bashkë; hiqni një ose zgjidhni më të vogla.'));
      }
      setMedia(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setScanningMedia(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const rotateTipImage = async (idx: number) => {
    const target = media[idx];
    if (!target?.file || !target.file.type.startsWith('image/')) return;
    try {
      const rotated = await rotateImageFile90(target.file);
      const nextUrl = await toDataUri(rotated);
      setMedia((prev) => prev.map((item, i) => (i === idx ? { ...item, file: rotated, url: nextUrl } : item)));
    } catch {
      setError(dt('Fotoja nuk mund të rrotullohej.'));
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cooldown = getCooldownStatus('lajmero');
    if (cooldown.inCooldown) {
      setError(dt(`Jeni në bllokim të përkohshëm (${cooldown.remainingLabel}) pas 3/3 vërejtjeve.`));
      return;
    }
    const localQuality = evaluateSubmissionQuality({ title: form.title, body: form.body });
    if (!localQuality.ok) {
      const strike = recordAbuseStrike(localQuality.reasonSq || 'Përmbajtje e pavlefshme.', 'lajmero');
      setError(strike.messageSq);
      return;
    }
    setBusy(true);
    setError('');
    setFields({});
    try {
      const polished = polishCitizenText({ title: form.title, description: form.body });
      const aiCheck = await verifySubmissionWithAI({
        flow: 'news_tip',
        title: polished.title,
        body: polished.description,
        municipality: form.municipality,
        extraFields: { category: form.category, place: form.place },
      });
      if (!aiCheck.approved) {
        const strike = recordAbuseStrike(
          aiCheck.reasonSq || 'Informacioni u refuzua nga kontrolli AI kundër spam-it.',
          'lajmero',
        );
        throw new Error(strike.messageSq);
      }

      const result = await submitNewsTip({
        ...form,
        title: polished.title,
        body: polished.description,
        media: media.map((m) => m.url),
        formLoadedAt: formLoadedAtRef.current,
      });
      if (!result.ok || !result.reference) {
        setFields(result.fields);
        throw new Error(result.error || dt('Lajmi nuk u dërgua. Provoni përsëri.'));
      }
      const issued = result.reference;
      saveGuestReportHistory({
        id: issued,
        trackingId: issued,
        title: form.title,
        status: 'submitted',
        createdAt: new Date().toISOString(),
      });
      setReference(issued);
    } catch (e) {
      setError((e as Error).message || dt('Pa lidhje me serverin. Provoni përsëri.'));
    } finally {
      setBusy(false);
    }
  };

  const input =
    'w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-sm font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/10 dark:border-white/10 dark:bg-slate-950/70 dark:text-white dark:focus:bg-slate-900';
  const label = 'mb-1.5 block text-xs font-black uppercase tracking-[0.12em] text-slate-600 dark:text-slate-400';
  const err = (key: string) =>
    fields[key] ? <p className="mt-1 text-xs font-semibold text-rose-600">{fields[key]}</p> : null;

  if (reference) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="overflow-hidden rounded-[26px] border border-emerald-200/90 bg-white shadow-xl dark:border-emerald-500/30 dark:bg-slate-900">
          <div className="bg-[#0b1f3a] px-6 py-5 text-white">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Fletë-Pranim Redaksional
              </span>
              <MunicipalityShield name={form.municipality || 'Gjithë Kosova'} size="sm" />
            </div>
            <h1 className="mt-2 font-serif text-2xl font-black">{dt('Lajmi u dërgua')}</h1>
          </div>

          <div className="p-6 text-center sm:p-8">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {dt('Ruajeni këtë kod. Me të ndiqni fazën: në pritje, pranuar, në përpunim, publikuar.')}
            </p>
            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4 dark:border-white/10 dark:bg-slate-950">
              <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                Kodi i Gjurmimit
              </span>
              <p className="mt-1 font-mono text-3xl font-black tracking-wider text-slate-950 dark:text-white">
                {reference}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(reference);
                  setCopied(true);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-50 dark:border-white/10 dark:text-white dark:hover:bg-slate-800"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {copied ? dt('U kopjua') : dt('Kopjo kodin')}
              </button>
              <Link
                to={`/trackid?id=${reference}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0b1f3a] px-5 text-sm font-black text-white transition hover:bg-blue-900"
              >
                {dt('Ndiq lajmin')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-6 text-xs text-slate-600 dark:text-slate-400">
              {dt('Redaksia e shqyrton. Nuk publikohet siç është dërguar: nëse mbahet, e shkruajmë vetë si artikull.')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <SubmissionOverlay busy={busy} kind="news" />
      <div className="mx-auto max-w-4xl space-y-6 px-3 py-6 sm:px-6 sm:py-8">
        <BackLink to="/lajme" label="Lajmet" />

        {/* Authoritative Editorial Newsroom Desk Header */}
        <header className="relative overflow-hidden rounded-[26px] border border-slate-200/90 bg-gradient-to-br from-[#071426] via-[#0b1f3a] to-[#122e56] p-5 text-white shadow-lg sm:p-7 dark:border-white/10">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-300">
                <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                Sporteli i Redaksisë · Sinjalizim Publik
              </div>
              <h1 className="mt-3 font-serif text-3xl font-black leading-tight tracking-tight sm:text-4xl">
                {dt('Lajmëro')}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">
                {dt('Keni informacion të interesit publik: korrupsion, propagandë, abuzim? Dërgojeni këtu me foto ose video. Merrni një kod për ta ndjekur.')}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-emerald-200">
              <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="text-xs leading-tight">
                <span className="block font-black text-white">Mbrojtje e Burimit</span>
                <span className="block text-emerald-200/85">100% Anonim sipas zgjedhjes</span>
              </div>
            </div>
          </div>

          {/* 3-Step Verification Pipeline */}
          <ol className="mt-5 grid grid-cols-1 gap-2 border-t border-white/10 pt-4 text-xs sm:grid-cols-3">
            {[
              { step: '01', title: 'Dërgimi & Kodi LJ-ID', desc: 'Ruhet në mënyrë të sigurt me kod unik gjurmimi.' },
              { step: '02', title: 'Verifikimi Redaksional & AI', desc: 'Redaksia kontrollon faktet dhe vërtetësinë e dëshmisë.' },
              { step: '03', title: 'Publikimi Zyrtar', desc: 'Shkruhet si artikull profesional duke mbrojtur burimin.' },
            ].map((item) => (
              <li key={item.step} className="flex items-start gap-2.5 rounded-xl bg-white/5 px-3 py-2.5">
                <span className="font-mono text-xs font-black text-[#f0c75e]">{item.step}</span>
                <div>
                  <span className="block font-black text-white">{item.title}</span>
                  <span className="block text-[11px] text-slate-300">{item.desc}</span>
                </div>
              </li>
            ))}
          </ol>
        </header>

        <AdBanner
          position="top"
          slotIndex={0}
          slotLabel="Pozicioni 1 · Krye Sporteli i Redaksisë"
          municipality={form.municipality || undefined}
          className="max-w-none"
        />

        <form
          onSubmit={submit}
          noValidate
          className="space-y-6 rounded-[26px] border border-slate-200/90 bg-white p-5 shadow-sm sm:p-7 dark:border-white/10 dark:bg-slate-900"
        >
          {/* Hidden Anti-Spam Honeypot */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="tip-website">Website</label>
            <input
              id="tip-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form.website}
              onChange={(e) => set('website', e.target.value)}
            />
          </div>

          {/* 1. Headline */}
          <div>
            <label className={label} htmlFor="tip-title">{dt('Titulli')}</label>
            <input
              id="tip-title"
              className={cn(input, 'text-base font-bold')}
              placeholder="P.sh. Keqpërdorim në tenderin e ndriçimit publik..."
              value={form.title}
              maxLength={160}
              onChange={(e) => set('title', e.target.value)}
            />
            {err('title')}
          </div>

          {/* 2. Visual Iconic Category Selector (Zero Emojis) */}
          <div>
            <span className={label}>{dt('Kategoria')}</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = form.category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => set('category', cat.id)}
                    aria-pressed={active}
                    className={cn(
                      'flex flex-col items-start gap-1.5 rounded-2xl border p-3 text-left transition active:scale-[0.98]',
                      active
                        ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white shadow-sm dark:border-blue-500 dark:bg-blue-600'
                        : 'border-slate-200/80 bg-slate-50/70 text-slate-800 hover:border-blue-300 dark:border-white/10 dark:bg-slate-800/60 dark:text-slate-100',
                    )}
                  >
                    <Icon className={cn('h-4 w-4', active ? 'text-[#f0c75e]' : 'text-blue-700 dark:text-cyan-400')} aria-hidden="true" />
                    <span className="text-xs font-black leading-tight">{dt(cat.name)}</span>
                    <span className={cn('line-clamp-1 text-[10px]', active ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400')}>
                      {cat.hint}
                    </span>
                  </button>
                );
              })}
            </div>
            {err('category')}
          </div>

          {/* 3. Municipality with Official Coat of Arms + Specific Place */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="tip-muni">{dt('Komuna (opsionale)')}</label>
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-slate-800">
                  <MunicipalityShield name={form.municipality || 'Gjithë Kosova'} size="sm" />
                </div>
                <select
                  id="tip-muni"
                  className={input}
                  value={form.municipality}
                  onChange={(e) => set('municipality', e.target.value)}
                >
                  <option value="">{dt('Pa komunë të caktuar')}</option>
                  {KOSOVO_MUNICIPALITIES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={label} htmlFor="tip-place">{dt('Vendi (opsionale)')}</label>
              <input
                id="tip-place"
                className={input}
                placeholder="Lagjja, rruga ose institucioni"
                value={form.place}
                maxLength={200}
                onChange={(e) => set('place', e.target.value)}
              />
            </div>
          </div>

          {/* 4. Full Editorial Fact Description */}
          <div>
            <label className={label} htmlFor="tip-body">{dt('Çfarë dini? Kush, çfarë, ku, kur')}</label>
            <textarea
              id="tip-body"
              className={cn(input, 'leading-relaxed')}
              rows={7}
              maxLength={6000}
              placeholder="Shkruani faktet e verifikueshme: datat, institucionin, çfarë ndodhi dhe si mund ta konfirmojë redaksia..."
              value={form.body}
              onChange={(e) => set('body', e.target.value)}
            />
            <div className="mt-1.5 flex items-center justify-between text-xs">
              <span className={cn('font-semibold', form.body.trim().length >= 40 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400')}>
                {form.body.trim().length}/40+ {dt('shenja')}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="h-3 w-3 text-blue-600" aria-hidden="true" />
                Verifikim automatik kundër spam-it
              </span>
            </div>
            {err('body')}
          </div>

          {/* 5. Evidence Media Desk */}
          <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-[0.12em] text-slate-700 dark:text-slate-200">
                {dt('Foto ose video (deri në 3)')}
              </span>
              <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {Math.round(total / 1024)} KB · {media.length}/{MAX_MEDIA}
              </span>
            </div>

            {media.length < MAX_MEDIA && (
              <div data-tour="tip-media">
                <UploadDropzone
                  onFiles={(files) => void addFiles(files)}
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  ariaLabel={dt('Shto foto ose video për redaksinë')}
                  title={scanningMedia ? dt('Duke verifikuar dëshminë…') : dt('Tërhiqni foto/video këtu ose klikoni për të ngarkuar')}
                  subtitle={dt('JPG, PNG, WebP ose video e shkurtër MP4/WebM · deri në 3 skedarë')}
                  hint={dt('Pastrim automatik EXIF, detektim dublikatesh, rrotullim 90° dhe verifikim sigurie.')}
                  className="min-h-36 py-4"
                />
              </div>
            )}

            {media.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {media.map((m, i) => (
                  <div
                    key={m.name + i}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-white/10 dark:bg-slate-900"
                  >
                    <div className="relative aspect-video bg-slate-100 dark:bg-slate-800">
                      {m.url.startsWith('data:video') ? (
                        <video src={m.url} className="h-full w-full object-cover" muted />
                      ) : (
                        <img loading="lazy" decoding="async" src={m.url} alt={m.name} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
                      <span className="truncate text-[11px] font-semibold text-slate-600 dark:text-slate-300">{m.name}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewItem({ name: m.name, url: m.url })}
                          aria-label={dt('Shiko pamjen e plotë')}
                          className="grid h-7 w-7 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {!m.url.startsWith('data:video') && m.file && (
                          <button
                            type="button"
                            onClick={() => void rotateTipImage(i)}
                            aria-label={dt('Rrotullo 90°')}
                            className="grid h-7 w-7 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setMedia((list) => list.filter((_, j) => j !== i))}
                          aria-label={dt('Hiq')}
                          className="grid h-7 w-7 place-items-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {previewItem && (
              <div
                role="dialog"
                aria-modal="true"
                onClick={() => setPreviewItem(null)}
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
              >
                <div className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-slate-900" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs font-bold text-white">
                    <span className="truncate">{previewItem.name}</span>
                    <button type="button" onClick={() => setPreviewItem(null)} aria-label={dt('Mbyll')} className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {previewItem.url.startsWith('data:video') ? (
                    <video src={previewItem.url} controls autoPlay className="max-h-[80vh] w-auto" />
                  ) : (
                    <img src={previewItem.url} alt={previewItem.name} className="max-h-[80vh] w-auto object-contain" />
                  )}
                </div>
              </div>
            )}

            {media.length > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${mediaPct}%` }} />
              </div>
            )}

            {scanningMedia && (
              <p role="status" className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Duke analizuar dëshminë…
              </p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
              multiple
              className="hidden"
              onChange={(e) => void addFiles(e.target.files)}
            />
            {err('media')}
          </div>

          {/* 6. Source Protection & Confidentiality Box */}
          <fieldset className={cn(
            'rounded-2xl border p-4 transition-colors',
            form.anonymous
              ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-950/20'
              : 'border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/5',
          )}>
            <label className="flex cursor-pointer items-center gap-3 text-sm font-black text-slate-900 dark:text-white">
              <input
                type="checkbox"
                checked={form.anonymous}
                onChange={(e) => set('anonymous', e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>{dt('Dërgo anonimisht (pa emër dhe kontakt)')}</span>
            </label>
            {!form.anonymous && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <input
                  className={input}
                  placeholder={dt('Emri')}
                  value={form.contactName}
                  onChange={(e) => set('contactName', e.target.value)}
                />
                <div>
                  <input
                    className={input}
                    placeholder="Email"
                    value={form.contactEmail}
                    onChange={(e) => set('contactEmail', e.target.value)}
                  />
                  {err('contactEmail')}
                </div>
                <input
                  className={input}
                  placeholder={dt('Telefoni')}
                  value={form.contactPhone}
                  onChange={(e) => set('contactPhone', e.target.value)}
                />
              </div>
            )}
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              {dt('Kontakti, nëse e jepni, e sheh vetëm redaksia dhe nuk publikohet kurrë.')}
            </p>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            data-tour="tip-submit"
            disabled={busy || scanningMedia}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0b1f3a] px-6 text-base font-black text-white shadow-md transition hover:bg-blue-900 active:scale-[0.99] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            <span>{dt('Dërgo lajmin')}</span>
          </button>
        </form>

        <section className="rounded-3xl border border-slate-200/80 bg-slate-50/80 p-5 sm:p-6 dark:border-white/10 dark:bg-slate-900/80">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">Standardi i Redaksisë · Konfidencialitet i Plotë</p>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                Çdo sinjalizim ruhet me kod unik <span className="font-mono font-bold">LJ-ID</span> dhe shqyrtohet nga redaktorët para çdo publikimi. Metadatat e kamerës pastrohen automatikisht për të mbrojtur burimin tuaj.
              </p>
            </div>
            <Link
              to="/lajme"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-black text-slate-900 transition hover:border-blue-500 hover:text-blue-700 dark:border-white/15 dark:bg-slate-800 dark:text-white"
            >
              Shiko lajmet e verifikuara
            </Link>
          </div>
        </section>

        <AdBanner
          position="banner"
          slotIndex={2}
          slotLabel="Pozicioni 3 · Fund Sporteli Lajmëro"
          municipality={form.municipality || undefined}
          className="max-w-none"
        />
      </div>
    </>
  );
}
