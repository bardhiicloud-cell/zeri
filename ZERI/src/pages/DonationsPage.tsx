import { Button } from '../components/ui/Button';
import { dt } from '@/src/lib/dt';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { submitDonationApplication } from '../lib/directSubmissions';
import { saveGuestReportHistory } from '../lib/session';
import { TrackIdIssuedModal } from '../components/TrackIdIssuedModal';
import { useStore, DonationCause } from '../lib/store';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import {
  scanMediaWithGemini,
  verifySubmissionWithAI,
  type ContentVerificationResult,
  type MediaVerificationResult,
} from '../lib/aiMediaScanner';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ExternalLink,
  Heart,
  Globe,
  X,
  PlusCircle,
  Home,
  Utensils,
  Shirt,
  Grid,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  FileCheck2,
  MapPin,
  Lock,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  BadgeCheck,
} from 'lucide-react';
import AdBanner from '../components/AdBanner.tsx';
import { isSpecificScope, recordMatchesScope } from '../lib/municipalityScope';
import { AuraHero, AuraStats, AuraEmpty, Reveal, AuraOrbit } from '../components/aura/Aura';
import SubmissionOverlay from '../components/SubmissionOverlay';

const BLOCKED_DOMAINS = [
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'cutt.ly',
  'rb.gy',
  'shorturl.at',
  'rebrand.ly',
  'tiny.cc',
];

/** Applicant-supplied & portal links are only followed when they are real http(s) URLs, never `javascript:` or placeholder domains. */
function safeExternalUrl(value: string | undefined): string {
  try {
    const raw = String(value ?? '').trim();
    if (!raw) return '#';
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '#';
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return '#';
    return url.toString();
  } catch {
    return '#';
  }
}

type DonationUrgency = 'urgjente' | 'mesatare' | 'normale';

const URGENCY_META: Record<DonationUrgency, { label: string; badge: string }> = {
  urgjente: {
    label: 'Urgjente',
    badge: 'bg-rose-600 text-white border-rose-500/40',
  },
  mesatare: {
    label: 'Mesatare',
    badge: 'bg-amber-500/90 text-white border-amber-400/40',
  },
  normale: {
    label: 'Normale',
    badge: 'bg-slate-700/85 text-white border-slate-500/40',
  },
};

function formatEur(amount: number | undefined): string | null {
  if (!amount || !Number.isFinite(amount) || amount <= 0) return null;
  return `${Math.round(amount).toLocaleString('de-DE')} €`;
}

const INITIAL_APPLICATION = {
  title: '',
  description: '',
  category: 'shtepi' as DonationCause['category'],
  mediaType: 'image' as DonationCause['mediaType'],
  mediaUrl: '',
  donationUrl: '',
  municipality: 'Nacionale',
  urgency: 'mesatare' as DonationUrgency,
  targetAmountEur: '',
  applicantName: '',
  applicantPhone: '',
  applicantEmail: '',
  website: '', // hidden honeypot
};

export default function DonationsPage() {
  const donationCauses = useStore((state) => state.donationCauses).filter((c) => c.status === 'approved');
  const donationUrls = useStore((state) => state.donationUrls);
  const userMunicipality = useStore((state) => state.userMunicipality);
  const [selectedCause, setSelectedCause] = useState<DonationCause | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [isApplying, setIsApplying] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [issuedReference, setIssuedReference] = useState<string | null>(null);
  const [applyErrors, setApplyErrors] = useState<Record<string, string>>({});

  // Anti-spam timestamp captured when application form opens
  const formLoadedAtRef = useRef<number>(Date.now());

  // Live Gemini AI media & content scan state
  const [isScanningMedia, setIsScanningMedia] = useState(false);
  const [mediaScanResult, setMediaScanResult] = useState<MediaVerificationResult | null>(null);
  const [mediaRejectReason, setMediaRejectReason] = useState<string | null>(null);
  const [contentScanResult, setContentScanResult] = useState<ContentVerificationResult | null>(null);

  // Escape closes the open campaign dialog.
  useEffect(() => {
    if (!selectedCause) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCause(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedCause]);

  const ITEMS_PER_PAGE = 6;

  const [newApplication, setNewApplication] = useState(INITIAL_APPLICATION);

  const openApplicationForm = () => {
    formLoadedAtRef.current = Date.now();
    setApplyErrors({});
    setMediaRejectReason(null);
    setContentScanResult(null);
    setIsApplying(true);
  };

  const categories = [
    { id: 'all', label: 'Të Gjitha', icon: Grid },
    { id: 'semundje', label: 'Sëmundje & trajtim', icon: HeartPulse },
    { id: 'shtepi', label: 'Shtëpi', icon: Home },
    { id: 'ushqim', label: 'Ushqim', icon: Utensils },
    { id: 'veshmbathje', label: 'Veshmbathje', icon: Shirt },
    { id: 'tjera', label: 'Të Tjera', icon: Heart },
  ];

  const handleCategoryChange = (catId: string) => {
    setActiveCategory(catId);
    setCurrentPage(1);
  };

  /**
   * Causes follow the global municipality scope. Causes marked `Nacionale` (or with no
   * municipality) match every scope as nationwide humanitarian appeals.
   */
  const scopedCauses = useMemo(
    () =>
      isSpecificScope(userMunicipality)
        ? donationCauses.filter(
            (c) =>
              !c.municipality ||
              c.municipality === 'Nacionale' ||
              recordMatchesScope(c, userMunicipality),
          )
        : donationCauses,
    [donationCauses, userMunicipality],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: scopedCauses.length };
    scopedCauses.forEach((c) => {
      counts[c.category] = (counts[c.category] || 0) + 1;
    });
    return counts;
  }, [scopedCauses]);

  const filteredCauses =
    activeCategory === 'all'
      ? scopedCauses
      : scopedCauses.filter((c) => c.category === activeCategory);

  const totalPages = Math.ceil(filteredCauses.length / ITEMS_PER_PAGE);
  const activePage = currentPage > totalPages ? Math.max(1, totalPages) : currentPage;
  const indexOfLastItem = activePage * ITEMS_PER_PAGE;
  const indexOfFirstItem = indexOfLastItem - ITEMS_PER_PAGE;
  const currentItems = filteredCauses.slice(indexOfFirstItem, indexOfLastItem);

  const getPageNumbers = () => {
    const pages: Array<number | string> = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else if (activePage <= 3) {
      pages.push(1, 2, 3, 4, '...', totalPages);
    } else if (activePage >= totalPages - 2) {
      pages.push(1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
    } else {
      pages.push(1, '...', activePage - 1, activePage, activePage + 1, '...', totalPages);
    }
    return pages;
  };

  const charityPortalUrl = safeExternalUrl(donationUrls.charity);
  const maintenancePortalUrl = safeExternalUrl(donationUrls.maintenance);
  const hasPortalLinks = charityPortalUrl !== '#' || maintenancePortalUrl !== '#';

  const handleMediaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    if (isVideo && file.size > 600 * 1024) {
      toast.error(dt('Videoja është shumë e madhe (maksimumi 600 KB).'));
      return;
    }

    setIsScanningMedia(true);
    setMediaRejectReason(null);
    setMediaScanResult(null);

    try {
      const scan = await scanMediaWithGemini({
        file,
        mediaType: isVideo ? 'video' : 'image',
        captureSource: 'gallery',
        flow: 'donation',
        context: {
          title: newApplication.title,
          description: newApplication.description,
          municipality: newApplication.municipality,
        },
      });

      if (!scan.approved || scan.shouldDelete) {
        const reason =
          scan.reasonSq ||
          'Skedari u refuzua nga kontrolli automatik AI (foto sintetike, stock, e huaj ose dokument me të dhëna sensitive).';
        setNewApplication((prev) => ({ ...prev, mediaUrl: '', mediaType: 'image' }));
        setMediaScanResult(null);
        setMediaRejectReason(reason);
        toast.error(reason, { duration: 7000 });
        return;
      }

      if (isVideo) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Skedari nuk u lexua dot.'));
          reader.readAsDataURL(file);
        });
        setNewApplication((prev) => ({ ...prev, mediaType: 'video', mediaUrl: dataUrl }));
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const img = new Image();
            img.src = String(reader.result || '');
            img.onload = () => {
              const canvas = document.createElement('canvas');
              let width = img.width;
              let height = img.height;
              const maxDim = 800;
              if (width > height) {
                if (width > maxDim) {
                  height = Math.round((height * maxDim) / width);
                  width = maxDim;
                }
              } else if (height > maxDim) {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
              canvas.width = Math.max(1, width);
              canvas.height = Math.max(1, height);
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.75));
              } else {
                resolve(String(reader.result || ''));
              }
            };
            img.onerror = () => reject(new Error('Fotoja nuk u lexua dot.'));
          };
          reader.onerror = () => reject(new Error('Skedari nuk u lexua dot.'));
          reader.readAsDataURL(file);
        });
        setNewApplication((prev) => ({ ...prev, mediaType: 'image', mediaUrl: dataUrl }));
      }

      setMediaScanResult(scan);
      toast.success(
        scan.degraded
          ? 'Media kaloi kontrollin bazik të sigurisë.'
          : 'Fotoja u verifikua me sukses nga Gemini AI.',
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Skedari nuk u procesua dot.');
    } finally {
      setIsScanningMedia(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isScanningMedia) return;
    setApplyErrors({});
    setContentScanResult(null);

    const localErrors: Record<string, string> = {};
    if (newApplication.title.trim().length < 5) {
      localErrors.title = 'Titulli duhet të ketë të paktën 5 shkronja.';
    }
    if (newApplication.description.trim().length < 20) {
      localErrors.description = 'Përshkrimi duhet të ketë të paktën 20 shkronja.';
    }
    if (!newApplication.mediaUrl) {
      localErrors.mediaUrl = 'Shtoni një foto ose video të verifikuar për rastin.';
    }
    if (newApplication.donationUrl.trim()) {
      const checked = safeExternalUrl(newApplication.donationUrl.trim());
      if (checked === '#') {
        localErrors.donationUrl =
          'Vendosni një link real me https:// (lidhjet e shkurtuara ose example.com nuk lejohen).';
      }
    }
    if (newApplication.targetAmountEur.trim()) {
      const num = Number(newApplication.targetAmountEur);
      if (!Number.isFinite(num) || num < 0 || num > 500_000) {
        localErrors.targetAmountEur = 'Shuma e synuar duhet të jetë ndërmjet 0 dhe 500,000 EUR.';
      }
    }
    if (Object.keys(localErrors).length > 0) {
      setApplyErrors(localErrors);
      toast.error(dt('Plotësoni titullin, përshkrimin dhe shtoni një foto ose video.'));
      return;
    }

    setSubmitting(true);
    try {
      // Live Gemini AI text / anti-scam / anti-phishing verification before submission
      const aiCheck = await verifySubmissionWithAI({
        flow: 'donation',
        title: newApplication.title.trim(),
        body: newApplication.description.trim(),
        municipality: newApplication.municipality,
        extraFields: {
          category: newApplication.category,
          urgency: newApplication.urgency,
          targetAmountEur: newApplication.targetAmountEur ? Number(newApplication.targetAmountEur) : 0,
          donationUrl: newApplication.donationUrl.trim(),
        },
      });
      setContentScanResult(aiCheck);

      if (!aiCheck.approved) {
        setApplyErrors({
          ai: aiCheck.reasonSq || 'Aplikimi u bllokua nga filtri kundër mashtrimeve dhe spam-it.',
        });
        toast.error(aiCheck.reasonSq || 'Aplikimi u refuzua nga kontrolli AI.', { duration: 7000 });
        return;
      }

      const payload: Record<string, unknown> = {
        title: newApplication.title.trim(),
        description: newApplication.description.trim(),
        category: newApplication.category,
        mediaType: newApplication.mediaType,
        mediaUrl: newApplication.mediaUrl,
        donationUrl: newApplication.donationUrl.trim(),
        municipality: newApplication.municipality,
        urgency: newApplication.urgency,
        targetAmountEur: newApplication.targetAmountEur ? Number(newApplication.targetAmountEur) : 0,
        applicantName: newApplication.applicantName.trim(),
        applicantPhone: newApplication.applicantPhone.trim(),
        applicantEmail: newApplication.applicantEmail.trim(),
        website: newApplication.website,
        formLoadedAt: formLoadedAtRef.current,
      };

      const result = await submitDonationApplication(payload);
      if (!result.ok) {
        setApplyErrors(result.fields);
        toast.error(result.error || dt('Aplikimi nuk u dërgua. Provoni përsëri.'));
        return;
      }
      if (result.reference && result.reference !== 'OK') {
        saveGuestReportHistory({
          id: result.reference,
          trackingId: result.reference,
          title: newApplication.title.trim().slice(0, 160),
          category: newApplication.category,
          status: 'pending',
          municipality: newApplication.municipality,
          createdAt: new Date().toISOString(),
        });
        setIssuedReference(result.reference);
      } else {
        toast.success(dt('Aplikimi u ruajt. Publikohet vetëm pasi ta miratojë administratori.'), {
          duration: 8000,
        });
      }
      setIsApplying(false);
      setNewApplication(INITIAL_APPLICATION);
      setMediaScanResult(null);
      setMediaRejectReason(null);
      setContentScanResult(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <SubmissionOverlay busy={submitting} kind="donation" />
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="au-page mx-auto min-h-screen max-w-6xl px-3 pb-32 pt-3 sm:px-6 md:pb-20 lg:px-8"
      >
        <TrackIdIssuedModal
          trackingId={issuedReference}
          title={dt('Aplikimi u ruajt')}
          note={dt('Publikohet vetëm pasi ta miratojë administratori. Me këtë kod ndiqni fazën e aplikimit.')}
          onClose={() => setIssuedReference(null)}
        />

        {/* Humanitarian Hero — always first, never preceded by an ad */}
        <div className="mb-5">
          <AuraHero
            visual={<AuraOrbit core={Heart} />}
            tone="rose"
            eyebrow={dt(`Fushatat e Donacioneve`)}
            icon={Heart}
            title={dt(`Njerëzit Me Nevojë`)}
            subtitle={dt(`Fushata ndihme të miratuara nga administratori i platformës. Donacionet nuk kalojnë përmes kësaj faqeje: çdo fushatë të çon te faqja e saj e jashtme.`)}
            actions={
              <>
                <button
                  type="button"
                  data-tour="donation-apply"
                  onClick={openApplicationForm}
                  className="au-btn au-btn-light"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  {dt(`Aplikoni Për Rast Ndihme`)}
                </button>
                {scopedCauses.length > 0 && (
                  <a href="#fushatat" className="au-btn au-btn-glass">
                    {dt('Shiko fushatat')}
                  </a>
                )}
              </>
            }
            aside={
              scopedCauses.length > 0 ? (
                <AuraStats items={[{ value: scopedCauses.length, label: dt('Miratuar për publikim') }]} />
              ) : undefined
            }
          />
      <AdBanner position="top" slotIndex={0} slotLabel="Pozicioni 1 · Donacionet Krye" className="my-4 max-w-none" />
        </div>

        {/* 3-Step Transparency & Trust Bar */}
        <section
          aria-label="Si funksionon verifikimi i rasteve humanitare"
          className="au-tile mb-6 grid divide-y divide-[var(--au-line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          {[
            {
              step: '1',
              title: 'Aplikimi i qytetarit',
              text: 'Paraqitni rastin me përshkrim, komunë, urgjencë dhe kontakt privat për verifikim.',
              icon: FileCheck2,
            },
            {
              step: '2',
              title: 'Kontrolli automatik AI & Anti-Spam',
              text: 'Gemini AI skanon foton dhe tekstin kundër mashtrimeve, fotove artificiale dhe linkeve të rreme.',
              icon: Sparkles,
            },
            {
              step: '3',
              title: 'Verifikimi dhe publikimi',
              text: 'Ekipi i platformës shqyrton çdo rast para publikimit. Paratë shkojnë direkt te fushata zyrtare.',
              icon: ShieldCheck,
            },
          ].map((item) => (
            <div key={item.step} className="flex items-start gap-3 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-50 to-amber-50 text-rose-600 ring-1 ring-rose-200/70 dark:from-rose-500/15 dark:to-amber-500/10 dark:text-rose-300 dark:ring-rose-500/25">
                <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white">
                  <span className="mr-1.5 text-rose-600 dark:text-rose-400">{item.step}.</span>
                  {item.title}
                </h2>
                <p className="au-sub mt-0.5 text-[12.5px] leading-snug">{item.text}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Warm Humanitarian Solidarity & Zero-Commission Trust Card */}
        <section
          aria-label="Premtimi ynë humanitar"
          className="mb-6 overflow-hidden rounded-[26px] border border-rose-200/75 bg-gradient-to-br from-rose-50/90 via-amber-50/55 to-white p-5 shadow-[0_12px_36px_-18px_rgba(225,29,72,0.16)] sm:p-6 dark:border-rose-500/20 dark:from-rose-950/30 dark:via-amber-950/15 dark:to-slate-900"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white shadow-md shadow-rose-600/20">
                <Heart className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <span className="inline-block rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-rose-800 dark:bg-rose-500/20 dark:text-rose-200">
                  Solidaritet i Drejtpërdrejtë · 0% Komision
                </span>
                <h2 className="text-base font-black tracking-tight text-slate-900 sm:text-lg dark:text-white">
                  Çdo euro shkon 100% te familja ose fushata e verifikuar — pa asnjë ndërmjetës
                </h2>
                <p className="max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                  Zëri Qytetarëve nuk mban asnjë përqindje dhe nuk prek fondet. Ne verifikojmë çdo kauzë me kujdes njerëzor dhe kontroll AI që bamirësia juaj të arrijë pikërisht aty ku ka më shumë nevojë.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              {['0% Komision', 'Verifikim AI + Staf', 'Lidhje Direkte'].map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-white/90 px-3 py-1.5 text-xs font-bold text-rose-900 shadow-2xs dark:border-rose-500/25 dark:bg-slate-900/80 dark:text-rose-200"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  {pill}
                </span>
              ))}
            </div>
          </div>
        </section>

        <AdBanner position="inline" slotIndex={1} slotLabel="Donacionet · Mes" className="mb-6 max-w-none" />

        {isApplying && (
          <div className="mb-12 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-white/10 p-5 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none relative overflow-hidden">
            <div className="absolute top-0 left-0 w-2 h-full bg-rose-600" />
            <div className="flex justify-between items-center mb-6 border-b border-rose-100 dark:border-white/10 pb-4">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white uppercase tracking-tight">
                  {dt(`Aplikoni për Donacion`)}
                </h3>
                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Mbrojtur me verifikim Gemini AI kundër mashtrimeve dhe fotove të rreme.
                </p>
              </div>
              <button
                type="button"
                aria-label={dt('Mbyll')}
                onClick={() => setIsApplying(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-2xl transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSubmitApplication} className="space-y-5" aria-busy={submitting}>
              {/* Hidden Anti-Spam Honeypot */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="donation-website">Website</label>
                <input
                  id="donation-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={newApplication.website}
                  onChange={(e) => setNewApplication({ ...newApplication, website: e.target.value })}
                />
              </div>

              <p className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                {dt('Aplikimi ruhet si “në pritje” dhe shfaqet publikisht vetëm pasi ta miratojë administratori. Platforma nuk i mbledh paratë: lidhja që jepni (p.sh. GoFundMe) është faqja ku bëhen donacionet.')}
              </p>

              {Object.values(applyErrors).length > 0 && (
                <ul
                  role="alert"
                  className="list-disc rounded-xl border border-red-200 bg-red-50 p-3.5 pl-7 text-xs font-semibold text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
                >
                  {Object.values(applyErrors).map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}

              {contentScanResult && contentScanResult.approved && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {contentScanResult.degraded
                      ? 'Kontrolli bazik i sigurisë u krye.'
                      : 'Teksti kaloi verifikimin AI kundër mashtrimeve dhe spam-it.'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    {dt(`Titulli i Rastit *`)}
                  </label>
                  <input
                    required
                    maxLength={140}
                    value={newApplication.title}
                    onChange={(e) => setNewApplication({ ...newApplication, title: e.target.value })}
                    className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition"
                    placeholder={dt(`psh. Ndihmë për fëmijën...`)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    {dt(`Kategoria *`)}
                  </label>
                  <select
                    value={newApplication.category}
                    onChange={(e) =>
                      setNewApplication({
                        ...newApplication,
                        category: e.target.value as DonationCause['category'],
                      })
                    }
                    className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition"
                  >
                    <option value="semundje">{dt(`Sëmundje & trajtim`)}</option>
                    <option value="shtepi">{dt(`Shtëpi`)}</option>
                    <option value="ushqim">{dt(`Ushqim`)}</option>
                    <option value="veshmbathje">{dt(`Veshmbathje`)}</option>
                    <option value="tjera">{dt(`Të Tjera`)}</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="donation-municipality"
                    className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Komuna / Shtrirja *
                  </label>
                  <select
                    id="donation-municipality"
                    value={newApplication.municipality}
                    onChange={(e) =>
                      setNewApplication({ ...newApplication, municipality: e.target.value })
                    }
                    className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition"
                  >
                    <option value="Nacionale">Nacionale (Gjithë Kosova)</option>
                    {KOSOVO_MUNICIPALITIES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="donation-urgency"
                      className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Urgjenca *
                    </label>
                    <select
                      id="donation-urgency"
                      value={newApplication.urgency}
                      onChange={(e) =>
                        setNewApplication({
                          ...newApplication,
                          urgency: e.target.value as DonationUrgency,
                        })
                      }
                      className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition"
                    >
                      <option value="urgjente">Urgjente</option>
                      <option value="mesatare">Mesatare</option>
                      <option value="normale">Normale</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="donation-target-eur"
                      className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Shuma (EUR, ops.)
                    </label>
                    <input
                      id="donation-target-eur"
                      type="number"
                      min={0}
                      max={500000}
                      step={50}
                      value={newApplication.targetAmountEur}
                      onChange={(e) =>
                        setNewApplication({ ...newApplication, targetAmountEur: e.target.value })
                      }
                      placeholder="p.sh. 5000"
                      className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    {dt(`Përshkrimi i Rastit *`)}
                  </label>
                  <textarea
                    required
                    maxLength={3000}
                    value={newApplication.description}
                    onChange={(e) =>
                      setNewApplication({ ...newApplication, description: e.target.value })
                    }
                    className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none min-h-[120px] transition"
                    placeholder={dt(`Shpjegoni detajet e rastit paktën disa rreshta...`)}
                  />
                </div>

                {/* Media upload with live Gemini AI scan */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    {dt(`Foto ose video (video deri në 600 KB; fotoja ngjishet automatikisht) *`)}
                  </label>
                  <div
                    className="flex items-center justify-center w-full overflow-hidden"
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const droppedFile = e.dataTransfer.files?.[0];
                      if (!droppedFile || isScanningMedia) return;
                      const syntheticEvent = { target: { files: [droppedFile] } } as unknown as React.ChangeEvent<HTMLInputElement>;
                      void handleMediaChange(syntheticEvent);
                    }}
                  >
                    <label
                      className={`flex flex-col items-center justify-center w-full h-36 border-2 border-dashed rounded-2xl cursor-pointer transition-colors ${
                        isScanningMedia
                          ? 'border-blue-400 bg-blue-50/60 dark:bg-blue-950/30'
                          : 'border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex flex-col items-center justify-center pt-5 pb-6 px-4 text-center">
                        {isScanningMedia ? (
                          <>
                            <Loader2 className="w-8 h-8 mb-2 text-blue-600 animate-spin" />
                            <p className="text-sm font-bold text-blue-700 dark:text-blue-300">
                              Gemini AI po verifikon autenticitetin e fotos...
                            </p>
                          </>
                        ) : (
                          <>
                            <svg
                              className="w-8 h-8 mb-3 text-rose-500"
                              aria-hidden="true"
                              xmlns="http://www.w3.org/2000/svg"
                              fill="none"
                              viewBox="0 0 20 16"
                            >
                              <path
                                stroke="currentColor"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M13 13h3a3 3 0 0 0 0-6h-.025A5.56 5.56 0 0 0 16 6.5 5.5 5.5 0 0 0 5.207 5.021C5.137 5.017 5.071 5 5 5a4 4 0 0 0 0 8h2.167M10 15V6m0 0L8 8m2-2 2 2"
                              />
                            </svg>
                            <p className="mb-1 text-sm text-slate-600 dark:text-slate-300 font-bold">
                              <span className="text-rose-600 underline">
                                {dt(`Kliko për të ngarkuar`)}
                              </span>{' '}
                              {dt(`ose tërhiq këtu`)}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-widest font-black">
                              {dt(`PNG, JPG, WebP, MP4 ose WebM`)} · Kontrollohet nga Gemini AI
                            </p>
                          </>
                        )}
                      </div>
                      <input
                        id="dropzone-file"
                        type="file"
                        className="hidden"
                        disabled={isScanningMedia}
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                        onChange={(e) => void handleMediaChange(e)}
                      />
                    </label>
                  </div>

                  {mediaRejectReason && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <span>{mediaRejectReason}</span>
                    </div>
                  )}

                  {newApplication.mediaUrl && (
                    <div className="mt-4 flex flex-wrap items-center gap-4">
                      <div className="relative w-36 h-36 rounded-2xl overflow-hidden border-2 border-emerald-400/70 dark:border-emerald-500/50 shadow-sm">
                        {newApplication.mediaType === 'video' ? (
                          <video
                            src={newApplication.mediaUrl}
                            className="w-full h-full object-cover"
                            controls
                            muted
                          />
                        ) : (
                          <img
                            loading="lazy"
                            decoding="async"
                            src={newApplication.mediaUrl}
                            className="w-full h-full object-cover"
                            alt={dt('Pamje paraprake e skedarit të zgjedhur')}
                          />
                        )}
                        <button
                          type="button"
                          aria-label={dt('Hiq')}
                          onClick={() => {
                            setNewApplication((prev) => ({
                              ...prev,
                              mediaUrl: '',
                              mediaType: 'image',
                            }));
                            setMediaScanResult(null);
                          }}
                          className="absolute top-2 right-2 bg-rose-600 hover:bg-rose-700 text-white rounded-full p-1.5 shadow-sm transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {mediaScanResult?.approved && (
                        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            {mediaScanResult.degraded
                              ? 'Skedari kaloi kontrollin bazik'
                              : 'Foto e verifikuar nga AI'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    {dt(`Link Për Donacion (Opsionale)`)}
                  </label>
                  <input
                    type="url"
                    value={newApplication.donationUrl}
                    onChange={(e) =>
                      setNewApplication({ ...newApplication, donationUrl: e.target.value })
                    }
                    className="w-full border border-slate-200/80 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3.5 text-sm text-slate-900 dark:text-white focus:border-rose-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition"
                    placeholder={dt(`https://gofund.me/...`)}
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 font-medium">
                    {dt(`Nëse keni një fushatë të hapur në GoFundMe, KosovaCharity apo rrjete tjera`)}
                  </p>
                </div>

                {/* Private Verification Contact section (Staff-Only, NEVER published publicly) */}
                <fieldset className="md:col-span-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-slate-800/40">
                  <legend className="px-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Kontakti Privat për Verifikim (vetëm për stafin — nuk publikohet)
                  </legend>
                  <p className="mb-3 text-xs text-slate-600 dark:text-slate-400">
                    Këto të dhëna ruhen në koleksion të veçantë privat dhe përdoren vetëm që stafi të konfirmojë autenticitetin e rastit para publikimit.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="donation-applicant-name"
                        className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
                      >
                        Emri dhe Mbiemri
                      </label>
                      <input
                        id="donation-applicant-name"
                        maxLength={120}
                        value={newApplication.applicantName}
                        onChange={(e) =>
                          setNewApplication({ ...newApplication, applicantName: e.target.value })
                        }
                        placeholder="Emri i kontaktit"
                        className="w-full border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 rounded-xl p-3 text-sm text-slate-900 dark:text-white focus:border-rose-600 outline-none transition"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="donation-applicant-phone"
                        className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
                      >
                        Telefoni / Viber / WhatsApp
                      </label>
                      <input
                        id="donation-applicant-phone"
                        type="tel"
                        maxLength={40}
                        value={newApplication.applicantPhone}
                        onChange={(e) =>
                          setNewApplication({ ...newApplication, applicantPhone: e.target.value })
                        }
                        placeholder="+383 44 123 456"
                        className="w-full border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 rounded-xl p-3 text-sm text-slate-900 dark:text-white focus:border-rose-600 outline-none transition"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="donation-applicant-email"
                        className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
                      >
                        Email (opsional)
                      </label>
                      <input
                        id="donation-applicant-email"
                        type="email"
                        maxLength={120}
                        value={newApplication.applicantEmail}
                        onChange={(e) =>
                          setNewApplication({ ...newApplication, applicantEmail: e.target.value })
                        }
                        placeholder="kontakt@shembull.net"
                        className="w-full border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 rounded-xl p-3 text-sm text-slate-900 dark:text-white focus:border-rose-600 outline-none transition"
                      />
                    </div>
                  </div>
                </fieldset>
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  size="lg"
                  variant="primary"
                  fullWidth
                  disabled={submitting || isScanningMedia}
                >
                  {submitting ? dt('Po dërgohet…') : dt('Dërgo aplikimin për shqyrtim')}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Categories */}
        <div
          id="fushatat"
          data-tour="donation-causes"
          className="au-rail mb-4 scroll-mt-20"
          role="group"
          aria-label={dt('Kategoritë')}
        >
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              aria-pressed={activeCategory === cat.id}
              onClick={() => handleCategoryChange(cat.id)}
              className="au-chip"
            >
              <cat.icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cat.label}</span>
              <span className="au-count">{categoryCounts[cat.id] || 0}</span>
            </button>
          ))}
        </div>

        {/* Campaigns Grid Layout */}
        <div className="mb-8 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {currentItems.map((cause, index) => {
            const categoryObj = categories.find((c) => c.id === cause.category);
            const link = safeExternalUrl(cause.donationUrl);
            const urgencyInfo = cause.urgency ? URGENCY_META[cause.urgency] : null;
            const targetFormatted = formatEur(cause.targetAmountEur);
            return (
              <Reveal key={cause.id} delay={(index % 3) * 50} className="h-full">
                <article
                  onClick={() => setSelectedCause(cause)}
                  className="au-tile au-tile-link flex h-full cursor-pointer flex-col overflow-hidden"
                >
                  <div className="au-photo" style={{ aspectRatio: '16/10' }}>
                    {cause.mediaType === 'video' ? (
                      <video src={cause.mediaUrl} muted playsInline preload="metadata" />
                    ) : (
                      <img src={cause.mediaUrl} alt={cause.title} loading="lazy" decoding="async" />
                    )}
                    <div className="absolute inset-x-2.5 top-2.5 z-10 flex items-center justify-between gap-2">
                      {categoryObj && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur">
                          <categoryObj.icon className="h-3 w-3" aria-hidden="true" />
                          {categoryObj.label}
                        </span>
                      )}
                      {urgencyInfo && (
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider backdrop-blur ${urgencyInfo.badge}`}
                        >
                          {urgencyInfo.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                        <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                        Verifikuar
                      </span>
                      {cause.municipality && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          {cause.municipality}
                        </span>
                      )}
                      {targetFormatted && (
                        <span className="ml-auto rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          Synimi: {targetFormatted}
                        </span>
                      )}
                    </div>
                    <h3 className="line-clamp-2 break-words text-[15px] font-semibold leading-snug">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCause(cause);
                        }}
                        className="text-left hover:underline focus:outline-none focus-visible:underline"
                      >
                        {cause.title}
                      </button>
                    </h3>
                    <p className="au-sub line-clamp-2 break-words text-[13px] leading-relaxed">
                      {cause.description}
                    </p>
                    <p className="au-sub mt-auto flex items-center justify-between pt-1 text-xs">
                      <span>{dt(`Miratuar për publikim`)}</span>
                      <span>
                        {new Date(cause.createdAt).toLocaleDateString('sq-AL', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </p>
                    <div onClick={(e) => e.stopPropagation()}>
                      {link === '#' ? (
                        <p className="rounded-full bg-black/5 px-3 py-2 text-center text-[12px] font-medium au-sub dark:bg-white/10">
                          {dt('Kjo fushatë nuk ka lidhje donacioni')}
                        </p>
                      ) : (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="au-btn au-btn-primary w-full !h-9 !text-[13px]"
                        >
                          {dt(`Hap faqen e donacionit`)}{' '}
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}

          {filteredCauses.length === 0 && (
            <div className="col-span-full">
              <AuraEmpty
                icon={Heart}
                title={dt(`Nuk ka fushata për t’u shfaqur`)}
                text={dt(`Nuk ka fushata të miratuara në këtë kategori ose komunë.`)}
                action={
                  <button type="button" onClick={openApplicationForm} className="au-btn au-btn-primary">
                    <PlusCircle className="h-4 w-4" aria-hidden="true" />
                    {dt(`Aplikoni Për Rast Ndihme`)}
                  </button>
                }
              />
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-12 mb-16 select-none flex-wrap">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              disabled={activePage === 1}
              className="flex items-center justify-center p-2.5 rounded-xl border border-slate-200/60 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition shadow-sm dark:shadow-none active:scale-95 cursor-pointer"
              aria-label={dt('Faqja e mëparshme')}
            >
              <ChevronLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {getPageNumbers().map((page, index) => {
                if (page === '...') {
                  return (
                    <span
                      key={`ellipsis-${index}`}
                      className="px-2 text-slate-600 dark:text-slate-400 font-bold font-mono"
                    >
                      ...
                    </span>
                  );
                }
                const isCurrent = page === activePage;
                return (
                  <button
                    type="button"
                    key={`page-${page}`}
                    onClick={() => setCurrentPage(Number(page))}
                    className={`min-w-[40px] h-[40px] px-2 flex items-center justify-center rounded-xl font-extrabold font-mono text-sm transition focus:outline-none cursor-pointer ${
                      isCurrent
                        ? 'bg-rose-600 text-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none shadow-rose-600/10'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300'
                    } active:scale-95`}
                  >
                    {page}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              disabled={activePage === totalPages}
              className="flex items-center justify-center p-2.5 rounded-xl border border-slate-200/60 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition shadow-sm dark:shadow-none active:scale-95 cursor-pointer"
              aria-label={dt('Faqja tjetër')}
            >
              <ChevronRight className="w-5 h-5 text-slate-600 dark:text-slate-400" />
            </button>
          </div>
        )}

        {/* Portal-level links — shown cleanly only when valid non-placeholder URLs are configured */}
        {hasPortalLinks && (
          <section className="au-tile flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <h2 className="flex items-center gap-2 text-[17px] font-semibold">
                <Globe className="h-4 w-4 text-[var(--au-accent)]" aria-hidden="true" />
                {dt(`Kontribuo Për Komunitetin`)}
              </h2>
              <p className="au-sub mt-1 text-[13px]">
                {dt(`Lidhjet më poshtë i ka caktuar administratori i platformës dhe hapen në faqe të jashtme.`)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {charityPortalUrl !== '#' && (
                <a
                  href={charityPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="au-btn au-btn-primary"
                >
                  {dt(`Njerëzit me Nevojë`)}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {maintenancePortalUrl !== '#' && (
                <a
                  href={maintenancePortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="au-btn au-btn-soft"
                >
                  {dt(`Mirëmbajtja e Web-it`)}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </section>
        )}

        {/* Discreet closing billboard: strictly below all humanitarian content */}
        <div className="mt-8">
          <AdBanner position="banner" slotIndex={2} slotLabel="Donacionet · Fund" className="max-w-none" />
        </div>

        <AnimatePresence>
          {selectedCause && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 md:backdrop-blur-md"
              onClick={() => setSelectedCause(null)}
              role="dialog"
              aria-modal="true"
              aria-label={selectedCause.title}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-slate-900 rounded-2xl overflow-hidden shadow-xl dark:shadow-none border border-slate-200/60 dark:border-white/10 w-full max-w-3xl flex flex-col max-h-[90vh]"
              >
                <div className="relative aspect-video w-full bg-slate-50 dark:bg-slate-900 shrink-0 select-none">
                  {selectedCause.mediaType === 'video' ? (
                    <video
                      src={selectedCause.mediaUrl}
                      className="w-full h-full object-cover"
                      controls
                      muted
                    />
                  ) : (
                    <img
                      loading="lazy"
                      decoding="async"
                      src={selectedCause.mediaUrl}
                      alt={selectedCause.title}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <button
                    type="button"
                    aria-label={dt('Mbyll')}
                    onClick={() => setSelectedCause(null)}
                    className="absolute top-4 right-4 min-h-11 min-w-11 p-2 bg-slate-900/50 hover:bg-slate-900 text-white rounded-full transition-colors backdrop-blur-md cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 sm:p-8 overflow-y-auto w-full flex-1">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Verifikuar
                    </span>
                    {selectedCause.municipality && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-white/10 dark:text-slate-200">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {selectedCause.municipality}
                      </span>
                    )}
                    {selectedCause.urgency && URGENCY_META[selectedCause.urgency] && (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-black uppercase ${URGENCY_META[selectedCause.urgency].badge}`}
                      >
                        {URGENCY_META[selectedCause.urgency].label}
                      </span>
                    )}
                    {formatEur(selectedCause.targetAmountEur) && (
                      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-1 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                        Shuma e synuar: {formatEur(selectedCause.targetAmountEur)}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-900 dark:text-white title-serif mb-4 leading-snug break-words">
                    {selectedCause.title}
                  </h2>
                  <div className="text-xs font-extrabold text-slate-600 dark:text-slate-400 mb-6 flex items-center gap-2 uppercase tracking-wider">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                    {dt(`Publikuar:`)}{' '}
                    {new Date(selectedCause.createdAt).toLocaleDateString('sq-AL', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </div>
                  <div className="prose prose-slate dark:prose-invert max-w-none text-neutral-600 dark:text-slate-300 leading-relaxed font-semibold text-sm md:text-base space-y-4 break-words">
                    {selectedCause.description.split('\n').map((paragraph, i) => (
                      <p key={i}>{paragraph}</p>
                    ))}
                  </div>
                </div>

                <div className="p-5 sm:p-6 border-t border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-slate-900 shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                  <p className="text-xs font-extrabold text-slate-600 dark:text-slate-400 max-w-xs text-center sm:text-left leading-normal uppercase break-words">
                    {dt(`Donacioni bëhet në faqen e jashtme të fushatës. Zëri i Qytetarëve nuk e merr pagesën dhe nuk e kontrollon përdorimin e mjeteve.`)}
                  </p>
                  {safeExternalUrl(selectedCause.donationUrl) === '#' ? (
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                      {dt('Kjo fushatë nuk ka lidhje donacioni.')}
                    </p>
                  ) : (
                    <a
                      href={safeExternalUrl(selectedCause.donationUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto px-6 py-3.5 sm:px-8 sm:py-4 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-2xl transition-all flex items-center justify-center gap-2 shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none hover:shadow-[0_20px_40px_-10px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 active:translate-y-0 text-sm cursor-pointer uppercase tracking-wider text-center"
                    >
                      {dt(`Hap faqen e donacionit`)}
                      <Heart className="w-4 h-4 ml-1 fill-transparent" />
                    </a>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  );
}
