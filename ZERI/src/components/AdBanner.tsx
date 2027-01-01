import { dt } from '@/src/lib/dt';
import React, { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStore } from '../lib/store';
import { cn } from '../lib/utils';
import { isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { AD_FREE_SECTIONS, getAdSectionFromPath, getAdSectionLabel } from '../lib/adSections';
import {
  ExternalLink,
  Phone,
  MessageCircle,
  X,
  Send,
  ArrowUpRight,
  CheckCircle2,
  LayoutTemplate,
  Sidebar,
  PanelTop,
  Copy,
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { realContactOrEmpty } from '../lib/placeholderContacts';
import { postPublic } from '../lib/publicSubmit';
import { MunicipalityShield } from './MunicipalityShield';

const SanitizedAdHtml = React.lazy(() => import('./SanitizedAdHtml'));

interface AdBannerProps {
  position: string;
  className?: string;
  municipality?: string;
  slotIndex?: number;
  slotLabel?: string;
}

const SILENT_EMPTY_POSITIONS = new Set([
  'floating',
  'modal',
  'auth',
]);

const FORMAT_META: Record<
  string,
  { badge: string; headline: string; sub: string; roi: string[]; icon: typeof LayoutTemplate }
> = {
  top: {
    badge: 'Pozicion Kryesor · Ekskluziv',
    headline: 'Bëhu marka e parë që shohin qytetarët në këtë rubrikë',
    sub: '100% vëmendje pa konkurrencë vizuale · Raport privat klikimesh direkt nga administrata',
    roi: ['Ekskluzivitet lokal', 'Raport privat partneri', 'Aktivizim < 24h'],
    icon: PanelTop,
  },
  feed: {
    badge: 'Partner i Rrjedhës Live',
    headline: 'Prani natyrale aty ku qytetarët lexojnë dhe veprojnë çdo ditë',
    sub: 'Format editorial i pastër me dukshmëri të lartë dhe besim publik',
    roi: ['Lexues aktivë ditorë', 'Lidhje direkte', 'Targetim komunal'],
    icon: LayoutTemplate,
  },
  inline: {
    badge: 'Partner Zyrtar i Komunitetit',
    headline: 'Rrit besimin dhe klientët lokalë përmes pranisë në platformën qytetare',
    sub: 'Fushata juaj shfaqet me stemën e komunës suaj — pa zhurmë dhe pa spam',
    roi: ['Targetim 100% lokal', 'Analitikë private', 'Format HD / Video'],
    icon: LayoutTemplate,
  },
  article: {
    badge: 'Mbështetës Redaksional',
    headline: 'Lidh markën tënde me gazetarinë e verifikuar dhe informimin publik',
    sub: 'Audiencë e angazhuar vendimmarrëse me kohë të lartë leximi',
    roi: ['Besueshmëri e lartë', 'Raport konfidencial', 'Pa bllokues spam-i'],
    icon: LayoutTemplate,
  },
  sidebar: {
    badge: 'Kolonë Anësore · Sticky',
    headline: 'Dukshmëri e vazhdueshme anësore gjatë gjithë shfletimit',
    sub: 'Ideale për klinika, banka, shërbime profesionale dhe biznese premium lokale',
    roi: ['E dukshme non-stop', 'Pa penguar leximin', 'Ekskluzivitet'],
    icon: Sidebar,
  },
  vertical: {
    badge: 'Vitrinë Anësore Premium',
    headline: 'Pozicion anësor strategjik për bizneset lidere të komunës',
    sub: 'Kartelë e dedikuar me klikim direkt në faqe, WhatsApp ose telefonatë',
    roi: ['Klikim direkt', 'Targetim sipas qytetit', 'Raport privat'],
    icon: Sidebar,
  },
  banner: {
    badge: 'Partneritet Panoramik',
    headline: 'Prezencë e gjerë kombëtare ose komunale në 38 komunat e Kosovës',
    sub: 'Pozicion përmbyllës me impakt të lartë vizual dhe raportim privat për klientin',
    roi: ['38 Komuna / 1 Komunë', 'Raport konfidencial', 'Konfirmim < 24h'],
    icon: LayoutTemplate,
  },
  'native-card': {
    badge: 'Kartë Partneri · Native',
    headline: 'Prani natyrale brenda rrjedhës së raportimeve — pa penguar lexuesin',
    sub: 'Formati më efektiv: shfaqet me të njëjtin dizajn si kartat e raportimeve me targetim komunal',
    roi: ['Format Native 16:10', 'Ekskluzivitet lokal', 'Raport privat'],
    icon: LayoutTemplate,
  },
};

export default function AdBanner({
  position,
  className,
  municipality,
  slotIndex = 0,
  slotLabel,
}: AdBannerProps) {
  const ads = useStore((state) => state.ads);
  const systemSettings = useStore((state) => state.systemSettings);
  const userMunicipality = useStore((state) => state.userMunicipality);
  const incrementAdView = useStore((state) => state.incrementAdView);
  const incrementAdClick = useStore((state) => state.incrementAdClick);
  const location = useLocation();
  const dialogTitleId = useId();

  const currentSection = getAdSectionFromPath(location.pathname);
  const isAdFreeSection = AD_FREE_SECTIONS.has(currentSection);
  const effectiveMunicipality = isSpecificScope(municipality)
    ? scopeKey(municipality)
    : isSpecificScope(userMunicipality)
      ? scopeKey(userMunicipality)
      : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [activeAd, setActiveAd] = useState<any>(null);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [showInquiryModal, setShowInquiryModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [inquiryForm, setInquiryForm] = useState({
    name: '',
    businessName: '',
    phone: '',
    email: '',
    duration: '2 Javë (Më e kërkuara)',
    notes: '',
    website: '',
  });
  const [formLoadedAt] = useState(() => Date.now());

  const adsSignature = (ads || [])
    .map(
      (ad) =>
        `${ad.id}:${ad.status}:${ad.position}:${ad.section}:${ad.target}:${ad.mediaType}:${ad.mediaUrl}:${ad.title}:${ad.targetUrl}`,
    )
    .join(',');

  useEffect(() => {
    if (isAdFreeSection) {
      setActiveAd(null);
      return;
    }

    const positionMatched = ads.filter(
      (ad) =>
        ad.status === 'active' &&
        !(typeof ad.maxViews === 'number' && ad.maxViews > 0 && (ad.views || 0) >= ad.maxViews) &&
        (ad.position === position ||
          (position === 'native-card' && (ad.position === 'feed' || ad.position === 'inline')) ||
          (position === 'vertical' && (ad.position === 'sidebar' || ad.position === 'floating')) ||
          (position === 'banner' && ad.position === 'bottom') ||
          (position === 'sidebar' && ad.position === 'floating')),
    );

    const localTargetAds = effectiveMunicipality
      ? positionMatched.filter(
          (ad) => ad.target !== 'Nacionale' && scopeKey(ad.target) === effectiveMunicipality,
        )
      : [];
    const nationalTargetAds = positionMatched.filter((ad) => ad.target === 'Nacionale');

    const pickBySection = (pool: typeof positionMatched) => {
      const exact = pool.filter(
        (ad) =>
          ad.section === currentSection ||
          (currentSection === 'lajme' && ad.section === 'news'),
      );
      const chosen = exact.length > 0 ? exact : pool.filter((ad) => !ad.section || ad.section === 'all' || ad.section === 'global');
      // Weighted delivery algorithm: prioritize higher priorityWeight and lower-served campaigns first
      return [...chosen].sort((a, b) => {
        const wDiff = (b.priorityWeight || 1) - (a.priorityWeight || 1);
        if (wDiff !== 0) return wDiff;
        const aRatio = a.maxViews && a.maxViews > 0 ? (a.views || 0) / a.maxViews : (a.views || 0) / 10_000;
        const bRatio = b.maxViews && b.maxViews > 0 ? (b.views || 0) / b.maxViews : (b.views || 0) / 10_000;
        return aRatio - bRatio;
      });
    };

    const localEligible = pickBySection(localTargetAds);
    const eligibleAds =
      localEligible.length > 0 ? localEligible : pickBySection(nationalTargetAds);

    if (eligibleAds.length > 0) {
      const selected = eligibleAds[slotIndex % eligibleAds.length];
      setActiveAd(selected);
      incrementAdView(selected.id);
    } else {
      setActiveAd(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, effectiveMunicipality, adsSignature, currentSection, isAdFreeSection, slotIndex]);

  useEffect(() => {
    setMediaFailed(false);
  }, [activeAd?.id, activeAd?.mediaUrl]);

  useEffect(() => {
    if (!showInquiryModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowInquiryModal(false);
        setSubmittedRef(null);
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showInquiryModal]);

  if (isAdFreeSection) return null;

  const handleClick = () => {
    if (!activeAd) return;
    const targetUrl = typeof activeAd.targetUrl === 'string' ? activeAd.targetUrl.trim() : '';
    if (activeAd.mediaType !== 'html' && targetUrl && targetUrl !== '#') {
      incrementAdClick(activeAd.id);
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const openModal = () => {
    setSubmittedRef(null);
    setShowInquiryModal(true);
  };

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryForm.name || !inquiryForm.phone) {
      toast.error(dt('Ju lutemi plotësoni emrin dhe numrin e telefonit'));
      return;
    }

    setIsSubmitting(true);
    try {
      const composedNotes = `[Afati: ${inquiryForm.duration}] ${inquiryForm.notes.trim()}`.trim();
      const apiRes = await postPublic('/api/v1/public/ad-inquiries', {
        name: inquiryForm.name.trim(),
        businessName: inquiryForm.businessName.trim(),
        phone: inquiryForm.phone.trim(),
        email: inquiryForm.email.trim(),
        targetMunicipality: effectiveMunicipality || 'Të gjitha Komunat',
        position: String(position),
        postId: `Pozicioni: ${position} | Rubrika: ${currentSection} | Komuna: ${effectiveMunicipality || 'Nacionale'}`,
        notes: composedNotes,
        website: inquiryForm.website,
        formLoadedAt,
      });

      let refCode = `RK-${Date.now().toString(36).toUpperCase().slice(-6)}`;

      if (!apiRes.ok) {
        if (apiRes.status >= 400 && apiRes.status < 500) {
          toast.error(
            apiRes.error ||
              dt('Ndodhi një gabim. Ju lutemi provoni përsëri ose na telefononi direkt.'),
          );
          return;
        }
        const uid = auth.currentUser?.uid;
        if (!uid) {
          toast.error(
            apiRes.error ||
              dt('Ndodhi një gabim. Ju lutemi provoni përsëri ose na telefononi direkt.'),
          );
          return;
        }
        const docRef = await addDoc(collection(db, 'adRequests'), {
          userId: uid,
          name: inquiryForm.name.trim(),
          businessName: inquiryForm.businessName.trim(),
          phone: inquiryForm.phone.trim(),
          contactPhone: inquiryForm.phone.trim(),
          contactEmail: inquiryForm.email.trim(),
          userEmail: inquiryForm.email.trim(),
          targetMunicipality: effectiveMunicipality || 'Të gjitha Komunat',
          postId: `Pozicioni: ${position} | Rubrika: ${currentSection} | Komuna: ${effectiveMunicipality || 'Nacionale'}`,
          adNotes: composedNotes,
          notes: composedNotes,
          status: 'pending',
          createdAt: serverTimestamp(),
        });
        refCode = `RK-${docRef.id.slice(0, 6).toUpperCase()}`;
      } else if (apiRes.id) {
        refCode = `RK-${String(apiRes.id).slice(0, 6).toUpperCase()}`;
      }

      toast.success(dt("Kërkesa u dërgua me sukses! Do t'ju kontaktojmë së shpejti."));
      setSubmittedRef(refCode);
      setInquiryForm({
        name: '',
        businessName: '',
        phone: '',
        email: '',
        duration: '2 Javë (Më e kërkuara)',
        notes: '',
        website: '',
      });
    } catch (err) {
      console.error('Gabim gjatë dërgimit të kërkesës:', err);
      toast.error(dt('Ndodhi një gabim. Ju lutemi provoni përsëri ose na telefononi direkt.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const pos = position as string;
  const isNativeCard = pos === 'native-card';
  const isVerticalSlot =
    pos === 'sidebar' || pos === 'vertical' || pos === 'mobile-nav' || pos === 'map';
  const isTopStrip = pos === 'top' || pos === 'feed';
  const widthClass = isVerticalSlot || isNativeCard ? 'w-full' : 'w-full max-w-5xl mx-auto';

  let activeHeightClass = 'min-h-[110px]';
  if (pos === 'top') activeHeightClass = 'min-h-[72px] h-[84px]';
  else if (pos === 'banner') activeHeightClass = 'h-[128px] min-h-0';
  else if (pos === 'inline') activeHeightClass = 'min-h-[148px] sm:min-h-[184px]';
  else if (pos === 'article') activeHeightClass = 'min-h-[164px] sm:min-h-[204px]';
  else if (pos === 'sidebar') activeHeightClass = 'min-h-[220px]';
  else if (pos === 'vertical') activeHeightClass = 'min-h-[290px]';
  else if (pos === 'auth') activeHeightClass = 'min-h-[250px] aspect-video sm:aspect-square md:aspect-auto md:h-[300px]';
  else if (pos === 'mobile-nav') activeHeightClass = 'min-h-[140px]';
  else if (pos === 'feed') activeHeightClass = 'min-h-[84px] sm:min-h-[96px]';
  else if (pos === 'modal') activeHeightClass = 'min-h-[100px]';

  if (activeAd) {
    const adTargetUrl = typeof activeAd.targetUrl === 'string' ? activeAd.targetUrl.trim() : '';
    const isClickable = activeAd.mediaType !== 'html' && Boolean(adTargetUrl && adTargetUrl !== '#');
    const showMedia = !mediaFailed;
    const isStrip = pos === 'top' || pos === 'banner' || pos === 'feed';

    if (isNativeCard && activeAd.mediaType !== 'html') {
      return (
        <article
          onClick={handleClick}
          onKeyDown={(event) => {
            if (isClickable && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              handleClick();
            }
          }}
          role={isClickable ? 'link' : undefined}
          tabIndex={isClickable ? 0 : undefined}
          aria-label={isClickable ? `${dt('Reklamë')}: ${activeAd.title ?? ''}` : undefined}
          className={cn(
            'cv-auto group flex h-full cursor-pointer flex-col overflow-hidden rounded-3xl border border-slate-200/85 bg-white shadow-xs transition duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-xl dark:border-white/10 dark:bg-slate-900',
            !isClickable && 'cursor-default',
            className,
          )}
        >
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
            {showMedia && (activeAd.mediaType === 'image' || activeAd.mediaType === 'gif') && (
              <img
                src={activeAd.mediaUrl}
                alt={activeAd.title ?? ''}
                loading="lazy"
                decoding="async"
                onError={() => setMediaFailed(true)}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
              />
            )}
            {showMedia && activeAd.mediaType === 'video' && (
              <video
                src={activeAd.mediaUrl}
                muted
                playsInline
                autoPlay
                loop
                preload="metadata"
                aria-hidden="true"
                onError={() => setMediaFailed(true)}
                className="h-full w-full object-cover"
              />
            )}
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/85 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur">
              {activeAd.target && activeAd.target !== 'Nacionale' && (
                <MunicipalityShield name={activeAd.target} size="xs" />
              )}
              <span>
                {activeAd.target && activeAd.target !== 'Nacionale'
                  ? `${dt('Sponzorizuar')} · ${activeAd.target}`
                  : dt('Sponzorizuar')}
              </span>
            </span>
          </div>

          <div className="flex flex-1 flex-col justify-between p-5">
            <div>
              <span className="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 text-[10.5px] font-extrabold text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                Partner i Verifikuar
              </span>
              <h4 className="mt-2.5 line-clamp-2 text-lg font-black leading-snug tracking-tight text-slate-950 group-hover:text-blue-700 dark:text-white dark:group-hover:text-cyan-300">
                {activeAd.title}
              </h4>
            </div>
            {isClickable && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 dark:border-white/10">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {activeAd.target && activeAd.target !== 'Nacionale' ? activeAd.target : 'Gjithë Kosova'}
                </span>
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-black text-white transition group-hover:bg-blue-700 dark:bg-white dark:text-slate-950">
                  {dt('Shiko Ofertën')}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            )}
          </div>
        </article>
      );
    }

    return (
      <div
        onClick={handleClick}
        onKeyDown={(event) => {
          if (isClickable && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            handleClick();
          }
        }}
        role={isClickable ? 'link' : undefined}
        tabIndex={isClickable ? 0 : undefined}
        aria-label={isClickable ? `${dt('Reklamë')}: ${activeAd.title ?? ''}` : undefined}
        className={cn(
          'bg-slate-900 relative isolate group overflow-hidden flex flex-col justify-center cursor-pointer transition duration-300',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
          pos === 'floating'
            ? 'border border-slate-200/60 dark:border-white/10'
            : 'border border-slate-200/80 dark:border-white/15 rounded-2xl shadow-sm hover:-translate-y-0.5 hover:shadow-lg',
          widthClass,
          activeHeightClass,
          !isClickable && 'cursor-default',
          className,
        )}
      >
        <div className="absolute top-0 right-0 z-10 flex items-center gap-1.5 rounded-bl-xl bg-slate-950/90 px-2.5 py-1 backdrop-blur-sm rtl:left-0 rtl:right-auto rtl:rounded-bl-none rtl:rounded-br-xl">
          {activeAd.target && activeAd.target !== 'Nacionale' && (
            <MunicipalityShield name={activeAd.target} size="xs" />
          )}
          <span className="text-[10px] font-black tracking-wider text-white uppercase">
            {activeAd.target && activeAd.target !== 'Nacionale'
              ? `${dt('Sponzorizuar')} · ${activeAd.target}`
              : dt('Sponzorizuar')}
          </span>
        </div>

        {showMedia && (activeAd.mediaType === 'image' || activeAd.mediaType === 'gif') && (
          <img
            src={activeAd.mediaUrl}
            alt={activeAd.title ?? ''}
            loading="lazy"
            decoding="async"
            onError={() => setMediaFailed(true)}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
        )}

        {showMedia && activeAd.mediaType === 'video' && (
          <video
            src={activeAd.mediaUrl}
            muted
            playsInline
            autoPlay
            loop
            preload="metadata"
            aria-hidden="true"
            onError={() => setMediaFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {activeAd.mediaType === 'html' && (
          <div className="absolute inset-0 h-full w-full overflow-hidden">
            <React.Suspense fallback={null}>
              <SanitizedAdHtml html={activeAd.mediaUrl} />
            </React.Suspense>
          </div>
        )}

        {activeAd.mediaType !== 'html' && (
          <div
            className={cn(
              'absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent',
              isStrip
                ? 'flex flex-row items-end justify-between gap-3 px-3.5 pb-2.5 pt-5 sm:px-4'
                : 'flex flex-row items-end justify-between gap-3 px-4 pb-3.5 pt-8 sm:px-5',
            )}
          >
            <h4
              className={cn(
                'min-w-0 font-black text-white leading-tight drop-shadow-sm',
                isStrip ? 'line-clamp-1 text-xs sm:text-sm' : 'line-clamp-2 text-sm sm:text-base',
              )}
            >
              {activeAd.title}
            </h4>
            {isClickable && (
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-black text-slate-950 shadow-sm">
                {dt('Shiko Ofertën')}{' '}
                <ExternalLink
                  className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (SILENT_EMPTY_POSITIONS.has(pos)) return null;

  const contactPhone = realContactOrEmpty(systemSettings?.adContactPhone);
  const cleanPhone = contactPhone.replace(/\s+/g, '');
  const cleanWhatsApp = (realContactOrEmpty(systemSettings?.adWhatsApp) || contactPhone || '').replace(
    /[^0-9+]/g,
    '',
  );

  const meta = FORMAT_META[pos] || FORMAT_META.inline;
  const FormatIcon = meta.icon;
  const sectionDisplay = getAdSectionLabel(currentSection);
  const scopeTitle = effectiveMunicipality
    ? `Komuna e ${effectiveMunicipality}`
    : '38 Komunat · Nacionale';

  return (
    <>
      <div
        onClick={openModal}
        onKeyDown={(event) => {
          if (
            event.target === event.currentTarget &&
            (event.key === 'Enter' || event.key === ' ')
          ) {
            event.preventDefault();
            openModal();
          }
        }}
        role="group"
        tabIndex={0}
        aria-label={`Partneritet — ${sectionDisplay}${slotLabel ? ` · ${slotLabel}` : ''}`}
        className={cn(
          '@container/ad focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
          'group relative isolate cursor-pointer overflow-hidden print:hidden transition-all duration-300 ease-out',
          isNativeCard
            ? 'cv-auto flex h-full flex-col rounded-3xl border border-slate-200/85 bg-white text-slate-900 shadow-xs hover:-translate-y-1 hover:border-blue-300 hover:shadow-xl dark:border-white/10 dark:bg-slate-900 dark:text-white'
            : isVerticalSlot
              ? 'rounded-[22px] border border-slate-200/75 bg-white/85 p-4 text-slate-900 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.08)] backdrop-blur-xl hover:border-blue-300/70 hover:bg-white hover:shadow-md dark:border-white/10 dark:bg-slate-900/75 dark:text-white dark:hover:bg-slate-900/90'
              : isTopStrip
                ? 'rounded-[20px] border border-slate-200/70 bg-white/75 px-3.5 py-2.5 text-slate-900 shadow-[0_2px_14px_-6px_rgba(15,23,42,0.06)] backdrop-blur-xl hover:border-blue-300/70 hover:bg-white/95 sm:px-4.5 dark:border-white/10 dark:bg-slate-900/70 dark:text-white'
                : 'rounded-[20px] border border-slate-200/70 bg-white/80 p-4 text-slate-900 shadow-[0_4px_20px_-8px_rgba(15,23,42,0.08)] backdrop-blur-xl hover:border-blue-300/70 hover:bg-white hover:shadow-md sm:px-5 sm:py-4 dark:border-white/10 dark:bg-slate-900/75 dark:text-white',
          widthClass,
          className,
        )}
      >
        {/* Subtle executive cobalt-to-gold top hairline accent */}
        {!isNativeCard && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-blue-600/35 via-amber-400/50 to-blue-600/35 opacity-80 transition-opacity group-hover:opacity-100"
          />
        )}

        {isNativeCard ? (
          /* ── FORMAT N: NATIVE REPORT-CARD PARTNER SHOWCASE (BLENDS 100% INTO GRIDS) ── */
          <div className="flex h-full flex-col">
            <div className="relative flex aspect-[16/10] w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#071426] via-[#0e264a] to-[#173a6e] p-4 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-cyan-400/20 blur-2xl"
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-cyan-200 backdrop-blur">
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" aria-hidden="true" />
                  {meta.badge}
                </span>
                <span className="rounded-lg bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300">
                  16:10 HD
                </span>
              </div>

              <div className="relative z-10 flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 backdrop-blur">
                  <MunicipalityShield name={effectiveMunicipality || 'Gjithë Kosova'} size="md" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                    Fokusi Gjeografik
                  </p>
                  <p className="truncate text-sm font-black text-white">{scopeTitle}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <h4 className="text-base font-black leading-snug tracking-tight text-slate-950 group-hover:text-blue-700 dark:text-white dark:group-hover:text-cyan-300">
                  {effectiveMunicipality
                    ? `Kartë Native për bizneset lidere në Komunën e ${effectiveMunicipality}`
                    : meta.headline}
                </h4>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {meta.sub}
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {meta.roi.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100/90 px-2 py-1 text-[10.5px] font-bold text-slate-700 dark:bg-white/[0.06] dark:text-slate-200"
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-white/10">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openModal();
                  }}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-3.5 text-xs font-extrabold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                >
                  <span>Rezervo këtë Kartë</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <Link
                  to="/partneret"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:border-blue-300 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>Paketat</span>
                </Link>
              </div>
            </div>
          </div>
        ) : isVerticalSlot ? (
          /* ── FORMAT A: EXECUTIVE SIDE-RAIL / VERTICAL PARTNER SHOWCASE ── */
          <div className="relative z-10 flex h-full flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50/90 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-blue-800 dark:border-blue-500/25 dark:bg-blue-500/15 dark:text-cyan-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-cyan-400" aria-hidden="true" />
                  {meta.badge}
                </span>
                <FormatIcon className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              </div>

              <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-gradient-to-r from-slate-50 to-blue-50/40 px-3 py-2.5 dark:border-white/10 dark:from-white/[0.04] dark:to-blue-950/20">
                <MunicipalityShield name={effectiveMunicipality || 'Gjithë Kosova'} size="sm" />
                <div className="min-w-0 leading-tight">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Audiencë e targetuar
                  </span>
                  <span className="block truncate text-xs font-black text-slate-900 dark:text-white">{scopeTitle}</span>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-black leading-snug tracking-tight text-slate-900 dark:text-white">
                  {meta.headline}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{meta.sub}</p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {meta.roi.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100/90 px-2 py-1 text-[10px] font-bold text-slate-700 dark:bg-white/[0.07] dark:text-slate-200"
                  >
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openModal();
                }}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98] dark:bg-white dark:text-slate-950 dark:hover:bg-blue-50"
              >
                <span>Rezervo Pozicionin</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <Link
                to="/partneret"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
              >
                <span>Paketat</span>
              </Link>
            </div>
          </div>
        ) : isTopStrip ? (
          /* ── FORMAT B: EXECUTIVE HIGH-ROI TOP STRIP ── */
          <div className="relative z-10 flex w-full flex-col gap-2 @min-[540px]/ad:flex-row @min-[540px]/ad:items-center @min-[540px]/ad:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200/70 bg-blue-50/70 dark:border-white/10 dark:bg-white/5">
                <MunicipalityShield name={effectiveMunicipality || 'Gjithë Kosova'} size="xs" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-extrabold text-blue-700 dark:text-cyan-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-cyan-400" aria-hidden="true" />
                    {meta.badge}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-slate-700 dark:text-slate-200">{scopeTitle}</span>
                  <span className="hidden @min-[700px]/ad:inline text-emerald-700 dark:text-emerald-400">
                    · Ekskluzivitet komunal
                  </span>
                </div>
                <h4 className="truncate text-xs font-black tracking-tight text-slate-900 sm:text-[13.5px] dark:text-white">
                  {effectiveMunicipality
                    ? `Pozicion ekskluziv për bizneset lidere në Komunën e ${effectiveMunicipality} — dukshmëri direkte qytetare`
                    : meta.headline}
                </h4>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/partneret"
                onClick={(e) => e.stopPropagation()}
                className="hidden min-h-8 items-center gap-1 rounded-full border border-slate-200/90 bg-slate-50/80 px-3 py-1 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:text-slate-900 @min-[600px]/ad:inline-flex dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
              >
                <span>Paketat</span>
              </Link>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openModal();
                }}
                className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-slate-900 px-3.5 py-1 text-xs font-extrabold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98] @min-[540px]/ad:flex-none dark:bg-white dark:text-slate-950"
              >
                <span>Rezervo Pozicionin</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          /* ── FORMAT C: EXECUTIVE HIGH-CONVERSION FEATURE PARTNER CARD ── */
          <div className="relative z-10 flex w-full flex-col gap-3 @min-[580px]/ad:flex-row @min-[580px]/ad:items-center @min-[580px]/ad:justify-between">
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-blue-200/70 bg-gradient-to-br from-blue-50 to-slate-50 dark:border-white/10 dark:from-slate-800 dark:to-slate-900">
                <MunicipalityShield name={effectiveMunicipality || 'Gjithë Kosova'} size="md" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2 py-0.5 font-extrabold text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-cyan-400" aria-hidden="true" />
                    {meta.badge}
                  </span>
                  <span className="font-bold text-slate-700 dark:text-slate-200">{scopeTitle}</span>
                  <span className="hidden @min-[680px]/ad:inline">· {sectionDisplay}</span>
                </div>
                <h4 className="mt-1 text-sm font-black leading-snug tracking-tight text-slate-900 sm:text-[15px] dark:text-white">
                  {effectiveMunicipality
                    ? `Shfaq markën tënde ekskluzivisht para qytetarëve aktivë të Komunës së ${effectiveMunicipality}`
                    : meta.headline}
                </h4>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {meta.roi.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openModal();
                }}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-4 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98] @min-[580px]/ad:flex-none dark:bg-white dark:text-slate-950 dark:hover:bg-blue-50"
              >
                <span>Rezervo Pozicionin</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <Link
                to="/partneret"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300"
              >
                <span>Paketat</span>
              </Link>
              {cleanWhatsApp && (
                <a
                  href={`https://wa.me/${cleanWhatsApp.replace('+', '')}?text=${encodeURIComponent(dt('Përshëndetje! Jam i interesuar për reklamim në platformën Qytetari.'))}`}
                  onClick={(e) => e.stopPropagation()}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden min-h-9 items-center justify-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/60 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 @min-[760px]/ad:inline-flex dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{dt('WhatsApp')}</span>
                </a>
              )}
              {cleanPhone && !cleanWhatsApp && (
                <a
                  href={`tel:${cleanPhone}`}
                  onClick={(e) => e.stopPropagation()}
                  className="hidden min-h-9 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 @min-[760px]/ad:inline-flex dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{dt('Thirr')}</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Executive Reservation & Expectation Modal */}
      {showInquiryModal && (
        <div
          className="fixed inset-0 z-[99999] flex items-end justify-center overflow-y-auto bg-slate-950/65 p-0 md:backdrop-blur-md sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowInquiryModal(false);
              setSubmittedRef(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="relative max-h-[96dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-0 dark:border-white/10 dark:bg-slate-900"
          >
            {/* Modal Top Header */}
            <div className="relative bg-gradient-to-r from-[#071426] via-[#0b1f3a] to-[#13325c] px-5 py-5 text-white sm:px-6">
              <button
                type="button"
                onClick={() => {
                  setShowInquiryModal(false);
                  setSubmittedRef(null);
                }}
                aria-label={dt('Mbyll')}
                className="absolute right-3.5 top-3.5 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-3.5 pr-10">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
                  <MunicipalityShield name={effectiveMunicipality || 'Gjithë Kosova'} size="md" />
                </div>
                <div>
                  <span className="inline-block rounded-md bg-[#f0c75e] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                    {meta.badge}
                  </span>
                  <h3 id={dialogTitleId} className="mt-1 text-lg font-black tracking-tight text-white sm:text-xl">
                    {submittedRef ? 'Kërkesa u Regjistrua me Sukses' : dt('Kërkesë për Reklamim')}
                  </h3>
                  <p className="text-xs font-medium text-slate-300">
                    {scopeTitle} · Rubrika: {sectionDisplay}
                  </p>
                </div>
              </div>
            </div>

            {submittedRef ? (
              /* ── POST-SUBMISSION EXPECTATION & RECEIPT SCREEN ── */
              <div className="space-y-4 p-5 sm:p-6">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center dark:border-emerald-500/30 dark:bg-emerald-950/25">
                  <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <p className="mt-2 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    Kodi i Kërkesës Suaj
                  </p>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <span className="font-mono text-2xl font-black tracking-wider text-slate-950 dark:text-white">
                      {submittedRef}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(submittedRef);
                        toast.success('Kodi u kopjua.');
                      }}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300"
                      aria-label="Kopjo kodin"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50">
                  <p className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Çfarë duhet të prisni tani?
                  </p>
                  <ol className="mt-3 space-y-2.5 text-xs">
                    <li className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 font-mono text-[10px] font-black text-white">
                        ✓
                      </span>
                      <div>
                        <strong className="text-slate-900 dark:text-white">1. Rezervimi paraprak u ruajt</strong>
                        <p className="text-slate-600 dark:text-slate-400">Pozicioni për {scopeTitle} u shënua në sistem.</p>
                      </div>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0b1f3a] font-mono text-[10px] font-black text-white dark:bg-blue-600">
                        2
                      </span>
                      <div>
                        <strong className="text-slate-900 dark:text-white">2. Kontakt nga ekipi brenda 24 orëve</strong>
                        <p className="text-slate-600 dark:text-slate-400">Ju dërgojmë ofertën zyrtare dhe detajet e faturimit.</p>
                      </div>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-300 font-mono text-[10px] font-black text-slate-800 dark:bg-slate-700 dark:text-slate-200">
                        3
                      </span>
                      <div>
                        <strong className="text-slate-900 dark:text-white">3. Verifikimi i kreativit & Publikimi Live</strong>
                        <p className="text-slate-600 dark:text-slate-400">Fushata del menjëherë live në komunën dhe pozicionin e zgjedhur.</p>
                      </div>
                    </li>
                  </ol>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  {cleanWhatsApp && (
                    <a
                      href={`https://wa.me/${cleanWhatsApp.replace('+', '')}?text=${encodeURIComponent(`Përshëndetje! Dërgova kërkesën për reklamim me kod ${submittedRef} (${scopeTitle}).`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-black text-white transition hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      Përshpejto në WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowInquiryModal(false);
                      setSubmittedRef(null);
                    }}
                    className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#0b1f3a] px-4 text-xs font-black text-white dark:bg-blue-600"
                  >
                    Mbyll Dritaren
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 sm:p-6">
                {/* 3-Step SLA Expectation Strip */}
                <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 p-2 text-center text-[11px] dark:border-white/10 dark:bg-slate-800/60">
                  <div className="rounded-lg bg-white px-2 py-1.5 shadow-2xs dark:bg-slate-900">
                    <span className="block font-black text-slate-900 dark:text-white">01 · Apliko</span>
                    <span className="block text-[10px] text-slate-500">30 sekonda</span>
                  </div>
                  <div className="rounded-lg bg-white px-2 py-1.5 shadow-2xs dark:bg-slate-900">
                    <span className="block font-black text-slate-900 dark:text-white">02 · Oferta</span>
                    <span className="block text-[10px] text-emerald-600 dark:text-emerald-400">Brenda 24h</span>
                  </div>
                  <div className="rounded-lg bg-white px-2 py-1.5 shadow-2xs dark:bg-slate-900">
                    <span className="block font-black text-slate-900 dark:text-white">03 · Live</span>
                    <span className="block text-[10px] text-slate-500">{effectiveMunicipality || '38 Komuna'}</span>
                  </div>
                </div>

                <form onSubmit={handleInquirySubmit} className="space-y-3.5">
                  <input
                    type="text"
                    name="website"
                    value={inquiryForm.website}
                    onChange={(e) => setInquiryForm({ ...inquiryForm, website: e.target.value })}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="hidden"
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {dt('Emri & Mbiemri *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={inquiryForm.name}
                        onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                        placeholder={dt('psh. Agron Krasniqi')}
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {dt('Emri i Biznesit / Kompanisë')}
                      </label>
                      <input
                        type="text"
                        value={inquiryForm.businessName}
                        onChange={(e) => setInquiryForm({ ...inquiryForm, businessName: e.target.value })}
                        placeholder={dt('psh. Auto Servis Prishtina')}
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {dt('Numri i Telefonit *')}
                      </label>
                      <input
                        type="tel"
                        required
                        value={inquiryForm.phone}
                        onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                        placeholder={dt('+383 4X XXX XXX')}
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {dt('Email Adresa')}
                      </label>
                      <input
                        type="email"
                        value={inquiryForm.email}
                        onChange={(e) => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                        placeholder={dt('info@kompania.com')}
                        className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Kohëzgjatja e Preferuar
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {['1 Javë', '2 Javë (Më e kërkuara)', '1 Muaj VIP'].map((dur) => (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => setInquiryForm({ ...inquiryForm, duration: dur })}
                          className={cn(
                            'min-h-10 rounded-xl border px-2 py-1.5 text-xs font-black transition',
                            inquiryForm.duration === dur
                              ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white dark:border-blue-500 dark:bg-blue-600'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                          )}
                        >
                          {dur.replace(' (Më e kërkuara)', '')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {dt('Shënime ose format i preferuar')}
                    </label>
                    <textarea
                      rows={2}
                      value={inquiryForm.notes}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, notes: e.target.value })}
                      placeholder={dt('psh. Dëshiroj reklamë në Ballinë dhe Hartë për 1 muaj')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <div className="mt-2 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowInquiryModal(false)}
                      className="min-h-11 rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {dt('Anulo')}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0b1f3a] px-6 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-blue-900 active:scale-95 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
                      <span>{isSubmitting ? dt('Po dërgohet...') : dt('Dërgo Kërkesën')}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
