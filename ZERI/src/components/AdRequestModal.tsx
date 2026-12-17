import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LayoutTemplate,
  MessageCircle,
  PanelTop,
  Rows3,
  Send,
  ShieldCheck,
  Sidebar,
  Sparkles,
  X,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { auth, db } from '../lib/firebase';
import { useStore } from '../lib/store';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import { dt } from '@/src/lib/dt';
import { postPublic } from '../lib/publicSubmit';
import { PaymentInstructions } from './forum/PaymentInstructions';
import {
  createPaymentOrder,
  formatEur,
  getPaymentConfig,
  type BankDetails,
  type PaymentConfig,
  type PaymentOrder,
} from '../lib/debateApi';
import { realContactOrEmpty } from '../lib/placeholderContacts';
import { MunicipalityShield } from './MunicipalityShield';
import { cn } from '../lib/utils';

/**
 * Shared with the public Partners & Advertising page so packages are defined
 * once. `price` and `reach` are deliberately empty: the owner sets them. While
 * a price is empty nothing is shown, and the request is confirmed by the team.
 */
export const AD_PACKAGES: ReadonlyArray<{
  id: '1_week' | '2_weeks' | '1_month';
  name: string;
  price: string;
  reach: string;
  desc: string;
}> = [
  { id: '1_week', name: '1 Javë', price: '', reach: '', desc: 'Shfaqje e dedikuar në seksionet kryesore dhe banner' },
  { id: '2_weeks', name: '2 Javë', price: '', reach: '', desc: 'Pozicionim strategjik + prani e zgjeruar në komuna' },
  { id: '1_month', name: '1 Muaj', price: '', reach: '', desc: 'Mbulim i plotë kombëtar në të 38 komunat e Kosovës' },
];

export const AD_FORMAT_CHOICES = [
  { id: 'all', label: 'Paketa 360° Multi-Format', hint: 'Horizontale + Vertikale + Këndi VIP', icon: Sparkles },
  { id: 'top', label: 'Brezi Kryesor Horizontal', hint: '1456 × 180 px · Krye Faqeje', icon: PanelTop },
  { id: 'inline', label: 'Vitrina Mes-Faqeje & Fund', hint: '1456 × 280 px · Impakt i Lartë', icon: Rows3 },
  { id: 'vertical', label: 'Shtylla Vertikale', hint: '640 × 720 px · Kolona Anësore', icon: Sidebar },
  { id: 'corner', label: 'Dritarja VIP në Qoshe (Pop-up)', hint: '640 × 360 px · Këndi Fluturues', icon: LayoutTemplate },
] as const;

export type AdFormatChoiceId = (typeof AD_FORMAT_CHOICES)[number]['id'];

interface AdRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPackage?: '1_week' | '2_weeks' | '1_month';
  initialFormat?: string;
  initialMunicipality?: string;
  initialPostId?: string;
  initialPostContent?: string;
}

export function AdRequestModal({
  isOpen,
  onClose,
  initialPackage,
  initialFormat,
  initialMunicipality,
  initialPostId,
  initialPostContent,
}: AdRequestModalProps) {
  const currentUser = useStore((state) => state.currentUser);
  const systemSettings = useStore((state) => state.systemSettings);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [businessName, setBusinessName] = useState(currentUser?.name || '');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState(currentUser?.email || '');
  const [targetMunicipality, setTargetMunicipality] = useState(
    initialMunicipality || 'Të gjitha Komunat',
  );
  const [selectedPackage, setSelectedPackage] = useState<'1_week' | '2_weeks' | '1_month'>(
    initialPackage ?? '2_weeks',
  );
  const [selectedFormat, setSelectedFormat] = useState<AdFormatChoiceId>('all');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [adNotes, setAdNotes] = useState(
    initialPostContent ? `Promovim për postimin ID: ${initialPostId}` : '',
  );
  const [websiteHp, setWebsiteHp] = useState('');
  const [formLoadedAt] = useState(() => Date.now());
  const [receipt, setReceipt] = useState<{
    reference: string;
    business: string;
    municipality: string;
    packageLabel: string;
    formatLabel: string;
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setReceipt(null);
    if (initialPackage) setSelectedPackage(initialPackage);
    if (initialMunicipality) setTargetMunicipality(initialMunicipality);
    if (initialFormat) {
      const match = AD_FORMAT_CHOICES.find((f) => f.id === initialFormat);
      setSelectedFormat(match ? match.id : initialFormat === 'sidebar' ? 'vertical' : 'inline');
    }
  }, [isOpen, initialPackage, initialFormat, initialMunicipality]);

  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [payment, setPayment] = useState<{
    order: PaymentOrder;
    bank: BankDetails | null;
    payseraEnabled: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || !auth.currentUser) return;
    getPaymentConfig().then(setConfig).catch(() => setConfig(null));
  }, [isOpen]);

  const phone = realContactOrEmpty(systemSettings?.adContactPhone);
  const whatsapp = (realContactOrEmpty(systemSettings?.adWhatsApp) || phone).replace(/[^0-9]/g, '');

  const handleCloseAll = () => {
    setReceipt(null);
    setPayment(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim() || !contactPhone.trim()) {
      toast.error(dt('Ju lutem plotësoni emrin dhe telefonin kontaktues.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedPkgObj = AD_PACKAGES.find((p) => p.id === selectedPackage);
      const formatObj = AD_FORMAT_CHOICES.find((f) => f.id === selectedFormat) ?? AD_FORMAT_CHOICES[0];
      const combinedNotes = [
        `Formati i kërkuar: ${formatObj.label} (${formatObj.hint})`,
        adNotes.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const apiRes = await postPublic('/api/v1/public/ad-inquiries', {
        name: businessName.trim(),
        businessName: businessName.trim(),
        phone: contactPhone.trim(),
        email: contactEmail.trim(),
        targetMunicipality,
        packageId: selectedPackage,
        packageName: selectedPkgObj?.name || '2 Javë',
        packagePrice: selectedPkgObj?.price || '',
        destinationUrl: destinationUrl.trim(),
        notes: combinedNotes,
        postId: initialPostId || '',
        website: websiteHp,
        formLoadedAt,
      });

      let requestId: string | null = apiRes.ok ? (apiRes.id ?? null) : null;

      if (!apiRes.ok) {
        if (apiRes.status >= 400 && apiRes.status < 500) {
          toast.error(apiRes.error || dt('Gabim gjatë dërgimit të kërkesës. Ju lutem provoni përsëri.'));
          return;
        }
        const uid = auth.currentUser?.uid;
        if (!uid) {
          toast.error(apiRes.error || dt('Gabim gjatë dërgimit të kërkesës. Ju lutem provoni përsëri.'));
          return;
        }
        const requestRef = await addDoc(collection(db, 'adRequests'), {
          userId: uid,
          businessName: businessName.trim(),
          phone: contactPhone.trim(),
          contactPhone: contactPhone.trim(),
          contactEmail: contactEmail.trim(),
          targetMunicipality,
          packageId: selectedPackage,
          packageName: selectedPkgObj?.name || '2 Javë',
          packagePrice: selectedPkgObj?.price || '',
          destinationUrl: destinationUrl.trim(),
          adNotes: combinedNotes,
          postId: initialPostId || null,
          status: 'pending',
          paymentStatus: 'awaiting_confirmation',
          createdAt: serverTimestamp(),
        });
        requestId = requestRef.id;
      }

      const priced = Boolean(
        auth.currentUser &&
          requestId &&
          config?.adPackagePrices?.[selectedPackage] !== undefined &&
          (config.methods?.iban || config.methods?.paysera),
      );
      if (priced && requestId) {
        try {
          const result = await createPaymentOrder({
            kind: 'ad-package',
            packageId: selectedPackage,
            adRequestId: requestId,
          });
          setPayment(result);
          toast.success(dt('Kërkesa u dërgua. Përfundoni pagesën me kodin më poshtë.'));
          return;
        } catch {
          // Fall through to official reservation receipt screen.
        }
      }

      const refCode = requestId
        ? `RK-${String(requestId).slice(-6).toUpperCase()}`
        : `RK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

      setReceipt({
        reference: refCode,
        business: businessName.trim(),
        municipality: targetMunicipality,
        packageLabel: selectedPkgObj?.name || '2 Javë',
        formatLabel: formatObj.label,
      });
      toast.success('Rezervimi u regjistrua me sukses!');
    } catch (err) {
      console.error(err);
      toast.error(dt('Gabim gjatë dërgimit të kërkesës. Ju lutem provoni përsëri.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  if (payment) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/65 md:backdrop-blur-xs sm:items-center sm:p-4">
        <div className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl dark:bg-zinc-900">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-black text-slate-900 dark:text-white">{dt('Pagesa e reklamës')}</h3>
            <button
              type="button"
              onClick={handleCloseAll}
              aria-label={dt('Mbyll')}
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <PaymentInstructions order={payment.order} bank={payment.bank} payseraEnabled={payment.payseraEnabled} />
        </div>
      </div>
    );
  }

  const shieldName =
    targetMunicipality === 'Të gjitha Komunat' ? 'Gjithë Kosova' : targetMunicipality;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rezervo Hapësirë Strategjike Reklamimi"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-3 sm:p-4 md:backdrop-blur-xs"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="my-6 max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-[28px] border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900"
      >
        {/* Executive Navy & Gold Header */}
        <div className="relative overflow-hidden bg-gradient-to-r from-[#071529] via-[#0b1f3a] to-[#13325c] px-5 py-5 text-white sm:px-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#f0c75e]/20 blur-2xl"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
                <MunicipalityShield name={shieldName} size="md" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[#f6d982]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Sporteli Zyrtar i Partneritetit & Reklamimit
                </span>
                <h3 className="mt-0.5 font-serif text-lg font-black text-white sm:text-xl">
                  {receipt
                    ? 'Konfirmim Zyrtar i Rezervimit'
                    : initialPostId
                      ? dt('Promovo këtë Postim')
                      : 'Rezervo Hapësirë Strategjike Reklamimi'}
                </h3>
                <p className="text-xs text-slate-300">
                  {targetMunicipality === 'Të gjitha Komunat'
                    ? 'Shtrirje Nacionale në të 38 komunat e Kosovës'
                    : `Izolim ekskluziv në Komunën e ${targetMunicipality}`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseAll}
              aria-label={dt('Mbyll')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {receipt ? (
          /* Post-Submission Official Reservation Receipt & Expectation Timeline */
          <div className="space-y-5 p-5 sm:p-7">
            <div className="flex items-start gap-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-500/30 dark:bg-emerald-950/30">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black text-emerald-950 dark:text-emerald-100">
                  Kërkesa e {receipt.business} u regjistrua në radhën e miratimit!
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-emerald-900/85 dark:text-emerald-200/85">
                  Nuk kërkohet asnjë pagesë paraprake tani. Ekipi ynë i partneriteteve ju kontakton me ofertën zyrtare dhe udhëzimet e publikimit.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-800/60">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-white/10">
                <div>
                  <span className="block text-[10px] font-black uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                    Kodi i Referencës së Aplikimit
                  </span>
                  <span className="font-mono text-lg font-black text-slate-900 dark:text-white">
                    {receipt.reference}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(receipt.reference);
                      setCopiedRef(true);
                      window.setTimeout(() => setCopiedRef(false), 1800);
                    } catch {
                      /* clipboard unavailable */
                    }
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-black text-slate-800 transition hover:border-blue-500 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                >
                  {copiedRef ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      U kopjua
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Kopjo kodin
                    </>
                  )}
                </button>
              </div>

              <dl className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">Shënjestrimi</dt>
                  <dd className="mt-0.5 font-black text-slate-900 dark:text-white">{receipt.municipality}</dd>
                </div>
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">Formati</dt>
                  <dd className="mt-0.5 font-black text-slate-900 dark:text-white">{receipt.formatLabel}</dd>
                </div>
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">Kohëzgjatja</dt>
                  <dd className="mt-0.5 font-black text-slate-900 dark:text-white">{receipt.packageLabel}</dd>
                </div>
              </dl>
            </div>

            {/* Clear SLA Expectations */}
            <div className="space-y-2">
              <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
                Çfarë ndodh tani (Pritshmëritë & Afati Zyrtar)
              </p>
              <ol className="grid gap-2.5 sm:grid-cols-3">
                {[
                  {
                    step: '01 · Tani',
                    title: 'Rezervim i Ruajtur',
                    desc: 'Pozicioni dhe komuna juaj u shënuan në panelin e stafit.',
                  },
                  {
                    step: '02 · Brenda < 24h',
                    title: 'Kontakt & Konfirmim',
                    desc: 'Ju kontaktojmë në telefon/WhatsApp me ofertën përfundimtare.',
                  },
                  {
                    step: '03 · Aktivizimi',
                    title: 'Kontroll Retina & Live',
                    desc: 'Pas dërgimit të banerit/videos, fushata del menjëherë live.',
                  },
                ].map((item) => (
                  <li
                    key={item.step}
                    className="rounded-2xl border border-slate-200/90 bg-white p-3.5 dark:border-white/10 dark:bg-slate-800/40"
                  >
                    <span className="font-mono text-[10px] font-black uppercase text-blue-700 dark:text-cyan-300">
                      {item.step}
                    </span>
                    <p className="mt-1 text-xs font-black text-slate-900 dark:text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.desc}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-white/10">
              {whatsapp && (
                <a
                  href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(
                    `Përshëndetje! Sapo dërgova rezervimin ${receipt.reference} për ${receipt.business} (${receipt.formatLabel} · ${receipt.municipality}).`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-black text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  Përshpejto në WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={handleCloseAll}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0b1f3a] px-5 text-xs font-black text-white transition hover:bg-blue-900 dark:bg-blue-600"
              >
                Mbyll dritaren
              </button>
            </div>
          </div>
        ) : (
          /* Application Form */
          <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-7">
            <input
              type="text"
              name="website"
              value={websiteHp}
              onChange={(e) => setWebsiteHp(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />

            {/* Expectation SLA Ribbon */}
            <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-3 text-xs sm:grid-cols-3 dark:border-white/10 dark:bg-slate-800/50">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                <span className="font-bold text-slate-800 dark:text-slate-200">Përgjigje brenda &lt; 24 orëve</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="font-bold text-slate-800 dark:text-slate-200">0€ parapagesë në aplikim</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span className="font-bold text-slate-800 dark:text-slate-200">Foto, GIF ose Video HD</span>
              </div>
            </div>

            {/* Step 1: Ad Format Selection */}
            <div>
              <label className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-slate-700 dark:text-slate-300">
                1. Zgjidhni Formatin Strategjik të Reklamës
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {AD_FORMAT_CHOICES.map((fmt) => {
                  const Icon = fmt.icon;
                  const active = selectedFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setSelectedFormat(fmt.id)}
                      className={cn(
                        'flex items-start gap-2.5 rounded-2xl border p-3 text-left transition',
                        fmt.id === 'all' && 'sm:col-span-2',
                        active
                          ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white shadow-xs dark:border-blue-500 dark:bg-blue-600'
                          : 'border-slate-200 bg-slate-50/70 text-slate-900 hover:border-blue-300 dark:border-white/10 dark:bg-slate-800/50 dark:text-white',
                      )}
                    >
                      <Icon
                        className={cn(
                          'mt-0.5 h-4 w-4 shrink-0',
                          active ? 'text-[#f0c75e]' : 'text-blue-700 dark:text-cyan-400',
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-xs font-black leading-tight">{fmt.label}</span>
                        <span
                          className={cn(
                            'mt-0.5 block text-[11px]',
                            active ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400',
                          )}
                        >
                          {fmt.hint}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Duration Package */}
            <div>
              <label className="mb-2 block text-xs font-black uppercase tracking-[0.12em] text-slate-700 dark:text-slate-300">
                2. Kohëzgjatja e Fushatës
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {AD_PACKAGES.map((pkg) => {
                  const active = selectedPackage === pkg.id;
                  return (
                    <button
                      type="button"
                      key={pkg.id}
                      onClick={() => setSelectedPackage(pkg.id)}
                      className={cn(
                        'rounded-2xl border p-3.5 text-left transition',
                        active
                          ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20 dark:border-blue-400 dark:bg-blue-950/35'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-white/10 dark:bg-slate-800/40',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-black text-slate-900 dark:text-white">{dt(pkg.name)}</span>
                        {config?.adPackagePrices?.[pkg.id] !== undefined && (
                          <span className="text-sm font-black text-blue-600 dark:text-blue-400">
                            {formatEur(config.adPackagePrices?.[pkg.id])}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                        {dt(pkg.desc)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Contact & Municipality */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {dt('Emri i Biznesit / Personit *')}
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={dt('psh. Restorant Drenica ose Emri Juaj')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {dt('Numri Kontaktues (Tel / WhatsApp) *')}
                </label>
                <input
                  type="text"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+383 44 123 456"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {dt('Komuna e Synuar')}
                </label>
                <select
                  value={targetMunicipality}
                  onChange={(e) => setTargetMunicipality(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Të gjitha Komunat">{dt('Gjithë Kosova (Të gjitha Komunat)')}</option>
                  {KOSOVO_MUNICIPALITIES.map((m) => (
                    <option key={m} value={m}>
                      Komuna e {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Email ose Linku i Biznesit (opsionale)
                </label>
                <input
                  type="text"
                  value={destinationUrl || contactEmail}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.includes('@') && !v.startsWith('http')) setContactEmail(v);
                    else setDestinationUrl(v);
                  }}
                  placeholder="https://biznesi-juaj.com ose email"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {dt('Përshkrimi i Reklamës / Mesazhi')}
              </label>
              <textarea
                rows={2}
                value={adNotes}
                onChange={(e) => setAdNotes(e.target.value)}
                placeholder=" tregoni shkurt qëllimin e fushatës ose rubrikat ku dëshironi fokus..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Pas dërgimit merrni menjëherë kodin e rezervimit <span className="font-mono font-bold">RK-ID</span>.
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseAll}
                  className="px-4 py-2.5 text-sm font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {dt('Anulo')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0b1f3a] px-6 py-2.5 text-sm font-black text-white shadow-md transition hover:bg-blue-900 active:scale-95 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{isSubmitting ? dt('Duke dërguar...') : 'Konfirmo Rezervimin'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
