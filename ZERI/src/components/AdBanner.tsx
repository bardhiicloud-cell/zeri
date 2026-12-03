import { dt } from '@/src/lib/dt';
import React, { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStore } from '../lib/store';
import { cn } from '../lib/utils';
import { isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { AD_FREE_SECTIONS, getAdSectionFromPath } from '../lib/adSections';
import {
  ExternalLink, Phone, MessageCircle, Mail, Sparkles,
  MapPin, X, Send, ArrowUpRight, LogIn
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { realContactOrEmpty } from '../lib/placeholderContacts';

const SanitizedAdHtml = React.lazy(() => import('./SanitizedAdHtml'));

interface AdBannerProps {
  position: string;
  className?: string;
  municipality?: string;
}

const SILENT_EMPTY_POSITIONS = new Set([
  'floating',
  'modal',
  'auth',
  'map',
  'banner',
  'feed',
  'article',
]);

export default function AdBanner({ position, className, municipality }: AdBannerProps) {
  const ads = useStore(state => state.ads);
  const systemSettings = useStore(state => state.systemSettings);
  const userMunicipality = useStore(state => state.userMunicipality);
  const currentUser = useStore(state => state.currentUser);
  const incrementAdView = useStore(state => state.incrementAdView);
  const incrementAdClick = useStore(state => state.incrementAdClick);
  const location = useLocation();
  const dialogTitleId = useId();

  const currentSection = getAdSectionFromPath(location.pathname);
  const isAdFreeSection = AD_FREE_SECTIONS.has(currentSection);

  const [activeAd, setActiveAd] = useState<any>(null);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [showInquiryModal, setShowInquiryModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inquiryForm, setInquiryForm] = useState({
    name: '',
    businessName: '',
    phone: '',
    email: '',
    notes: ''
  });

  const adsSignature = (ads || [])
    .map(ad => `${ad.id}:${ad.status}:${ad.position}:${ad.section}:${ad.target}:${ad.mediaType}:${ad.mediaUrl}:${ad.title}:${ad.targetUrl}`)
    .join(',');

  useEffect(() => {
    if (isAdFreeSection) {
      setActiveAd(null);
      return;
    }

    const selectedMunicipality = isSpecificScope(municipality)
      ? scopeKey(municipality)
      : isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : undefined;

    // Filter matching ads based on status, position, and target
    const targetAds = ads.filter(ad =>
      ad.status === 'active' &&
      (ad.position === position ||
        (position === 'banner' && ad.position === 'bottom') ||
        (position === 'sidebar' && ad.position === 'floating')) &&
      (ad.target === 'Nacionale' ||
        (selectedMunicipality !== undefined && scopeKey(ad.target) === selectedMunicipality))
    );

    let eligibleAds = targetAds.filter(ad =>
      ad.section === currentSection ||
      (currentSection === 'lajme' && ad.section === 'news')
    );

    // Use a campaign for this section, or one explicitly marked as global.
    if (eligibleAds.length === 0) {
      eligibleAds = targetAds.filter(ad => !ad.section || ad.section === 'all' || ad.section === 'global');
    }

    if (eligibleAds.length > 0) {
      const selected = eligibleAds[Math.floor(Math.random() * eligibleAds.length)];
      setActiveAd(selected);
      incrementAdView(selected.id);
    } else {
      setActiveAd(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, municipality, userMunicipality, adsSignature, currentSection, isAdFreeSection]);

  // A new creative gets a fresh chance to load; only the failed one is hidden.
  useEffect(() => {
    setMediaFailed(false);
  }, [activeAd?.id, activeAd?.mediaUrl]);

  // Escape closes the inquiry dialog and locks background scroll while open.
  useEffect(() => {
    if (!showInquiryModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowInquiryModal(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showInquiryModal]);

  // Memorial and legal pages stay strictly ad-free.
  if (isAdFreeSection) return null;

  const handleClick = () => {
    if (!activeAd) return;

    const targetUrl = typeof activeAd.targetUrl === 'string' ? activeAd.targetUrl.trim() : '';
    if (activeAd.mediaType !== 'html' && targetUrl && targetUrl !== '#') {
      incrementAdClick(activeAd.id);
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryForm.name || !inquiryForm.phone) {
      toast.error(dt('Ju lutemi plotësoni emrin dhe numrin e telefonit'));
      return;
    }

    // Same contract as AdRequestModal: the create rule needs the signed-in uid.
    const uid = auth.currentUser?.uid;
    if (!uid) {
      toast.error(dt('Kyçuni për të dërguar kërkesën, ose na telefononi direkt.'));
      return;
    }

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'adRequests'), {
        userId: uid,
        name: inquiryForm.name.trim(),
        businessName: inquiryForm.businessName.trim(),
        phone: inquiryForm.phone.trim(),
        contactPhone: inquiryForm.phone.trim(),
        contactEmail: inquiryForm.email.trim(),
        userEmail: inquiryForm.email.trim(),
        targetMunicipality: municipality || 'Të gjitha Komunat',
        postId: `Pozicioni: ${position} | Rubrika: ${currentSection} | Komuna: ${municipality || 'Nacionale'}`,
        adNotes: inquiryForm.notes.trim(),
        notes: inquiryForm.notes.trim(),
        status: 'pending',
        createdAt: serverTimestamp()
      });

      toast.success(dt('Kërkesa u dërgua me sukses! Do t\'ju kontaktojmë së shpejti.'));
      setShowInquiryModal(false);
      setInquiryForm({ name: '', businessName: '', phone: '', email: '', notes: '' });
    } catch (err) {
      console.error('Gabim gjatë dërgimit të kërkesës:', err);
      toast.error(dt('Ndodhi një gabim. Ju lutemi provoni përsëri ose na telefononi direkt.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const pos = position as string;
  const widthClass = ['sidebar', 'mobile-nav', 'map', 'auth', 'modal'].includes(pos)
    ? 'w-full'
    : 'w-full max-w-4xl mx-auto';

  let heightClass = 'min-h-[100px]';
  if (pos === 'top') heightClass = 'min-h-[68px] h-[76px]';
  else if (pos === 'banner') heightClass = 'h-[120px] min-h-0';
  else if (pos === 'inline') heightClass = 'min-h-[140px] sm:min-h-[176px]';
  else if (pos === 'article') heightClass = 'min-h-[160px] sm:min-h-[200px]';
  else if (pos === 'sidebar') heightClass = 'min-h-[200px]';
  else if (pos === 'auth') heightClass = 'min-h-[250px] aspect-video sm:aspect-square md:aspect-auto md:h-[300px]';
  else if (pos === 'mobile-nav') heightClass = 'min-h-[140px]';
  else if (pos === 'feed') heightClass = 'min-h-20 sm:min-h-24';
  else if (pos === 'modal') heightClass = 'min-h-[100px]';

  // Strips (`top`, `banner`) are short horizontal bands; lay out title + CTA side by side.
  const isStrip = pos === 'top' || pos === 'banner';

  const baseStyle = cn(
    'bg-slate-50 dark:bg-slate-800 relative isolate group overflow-hidden flex flex-col justify-center cursor-pointer transition duration-300',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
    pos === 'floating'
      ? 'border border-slate-200/60 dark:border-white/10'
      : 'border border-slate-200/70 dark:border-white/10 rounded-xl hover:-translate-y-0.5 hover:shadow-md',
    widthClass,
    heightClass,
    className
  );

  if (activeAd) {
    const adTargetUrl = typeof activeAd.targetUrl === 'string' ? activeAd.targetUrl.trim() : '';
    const isClickable = activeAd.mediaType !== 'html' && Boolean(adTargetUrl && adTargetUrl !== '#');
    const showMedia = !mediaFailed;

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
        className={cn(baseStyle, !isClickable && 'cursor-default')}
      >
        <div className="absolute top-0 right-0 z-10 flex items-center gap-1 rounded-bl-lg bg-slate-900/90 px-2.5 py-0.5 backdrop-blur-sm rtl:left-0 rtl:right-auto rtl:rounded-bl-none rtl:rounded-br-lg">
          <span className="text-[11px] font-bold tracking-wider text-white uppercase">{dt('Sponzorizuar')}</span>
        </div>

        <div className="absolute inset-0 -z-10 bg-(--color-sponsor-surface)" />

        {showMedia && (activeAd.mediaType === 'image' || activeAd.mediaType === 'gif') && (
          <img
            src={activeAd.mediaUrl}
            alt={activeAd.title ?? ''}
            loading="lazy"
            decoding="async"
            onError={() => setMediaFailed(true)}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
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
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {activeAd.mediaType === 'html' && (
          <div className="absolute inset-0 w-full h-full overflow-hidden">
            <React.Suspense fallback={null}>
              <SanitizedAdHtml html={activeAd.mediaUrl} />
            </React.Suspense>
          </div>
        )}

        {/* Slim bottom caption scrim so designed advertiser creatives stay clearly visible */}
        {activeAd.mediaType !== 'html' && (
          <div
            className={cn(
              'absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent transition-opacity',
              isStrip
                ? 'flex flex-row items-end justify-between gap-3 px-3 pb-2 pt-5 sm:px-4'
                : 'flex flex-row items-end justify-between gap-3 px-4 pb-3 pt-8 sm:px-5'
            )}
          >
            <h4
              className={cn(
                'min-w-0 font-bold text-white leading-tight drop-shadow-sm',
                isStrip
                  ? 'line-clamp-1 text-xs sm:text-sm'
                  : 'line-clamp-2 text-sm sm:text-base tracking-wide'
              )}
            >
              {activeAd.title}
            </h4>
            {isClickable && (
              <p className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold tracking-wide text-white backdrop-blur-sm">
                {dt('Shiko Ofertën')} <ExternalLink className="w-3 h-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  /**
   * Unsold slots that render nothing.
   * Keep house promotion cards ONLY on intentional discovery slots (`top`, `inline`, `sidebar`).
   */
  if (SILENT_EMPTY_POSITIONS.has(pos)) return null;

  // Contact Info from System Settings (administered in Admin panel)
  const contactPhone = realContactOrEmpty(systemSettings?.adContactPhone);
  const contactEmail = realContactOrEmpty(systemSettings?.adContactEmail);
  const adSlogan = systemSettings?.adSlogan || 'Përzgjidhni hapësirën që i përshtatet biznesit tuaj dhe promovoni shërbimet tuaja në platformë.';
  const cleanPhone = contactPhone.replace(/\s+/g, '');
  const cleanWhatsApp = (realContactOrEmpty(systemSettings?.adWhatsApp) || contactPhone || '').replace(/[^0-9+]/g, '');

  const isCompact = pos === 'sidebar' || pos === 'mobile-nav';
  const isTopStrip = pos === 'top';
  const isSignedIn = Boolean(auth.currentUser?.uid || (currentUser && currentUser.role !== 'guest' && auth.currentUser));

  return (
    <>
      <div
        onClick={() => setShowInquiryModal(true)}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            setShowInquiryModal(true);
          }
        }}
        role="group"
        tabIndex={0}
        aria-label={dt('Kërkesë për Reklamim')}
        className={cn(
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
          'relative overflow-hidden group rounded-xl border border-slate-200/90 dark:border-slate-700/70',
          'bg-gradient-to-r from-white via-slate-50/95 to-blue-50/55 dark:from-slate-900 dark:via-slate-900/95 dark:to-blue-950/30',
          'shadow-xs transition duration-300 cursor-pointer flex flex-col justify-center',
          'hover:border-blue-300/80 dark:hover:border-blue-700/60 hover:shadow-md hover:shadow-slate-900/5 dark:hover:shadow-black/30',
          isTopStrip ? 'min-h-[68px] px-3 py-2 sm:px-4' : isCompact ? 'p-4' : 'px-4 py-4 sm:px-5 sm:py-4',
          widthClass,
          className
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-blue-600 via-indigo-600 to-sky-500 opacity-85"
        />

        {isCompact ? (
          /* Compact Vertical Editorial Card (Sidebar) */
          <div className="relative z-10 flex w-full flex-col gap-2.5 pl-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-md border border-blue-200/70 bg-blue-50/80 px-2 py-0.5 dark:border-blue-800/60 dark:bg-blue-950/50">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" />
                <span className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-200">
                  {dt('Hapësirë reklamimi')}
                </span>
              </div>
              {municipality && municipality !== 'Të gjitha Komunat' && (
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-600 dark:text-slate-400">
                  <MapPin className="w-3 h-3" aria-hidden="true" /> {municipality}
                </span>
              )}
            </div>

            <div>
              <h4 className="text-sm font-black leading-snug tracking-tight text-slate-900 dark:text-white">
                {dt('Vendosni biznesin tuaj para qytetarëve të komunës suaj')}
              </h4>
              <ul className="mt-2 space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-1.5">
                  <span aria-hidden="true" className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                  <span>{dt('Synim sipas komunës suaj')}</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <span aria-hidden="true" className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                  <span>{dt('Fushatë e shënuar qartë si reklamë')}</span>
                </li>
              </ul>
            </div>

            <div className="mt-1 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowInquiryModal(true); }}
                className="min-h-9 w-full rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-black text-white shadow-xs transition-colors hover:bg-blue-800"
              >
                {dt('Kërko ofertë')}
              </button>
              <Link
                to="/partneret"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300"
              >
                <span>{dt('Paketat')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>

            {(cleanPhone || cleanWhatsApp) && (
              <div className="flex items-center gap-1.5">
                {cleanPhone && (
                  <a
                    href={`tel:${cleanPhone}`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex-1 min-h-8 py-1 bg-white dark:bg-slate-950 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-600 dark:hover:text-blue-400 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors border border-slate-200/80 dark:border-white/10"
                  >
                    <Phone className="w-3 h-3" aria-hidden="true" />
                    <span>{dt('Thirr')}</span>
                  </a>
                )}
                {cleanWhatsApp && (
                  <a
                    href={`https://wa.me/${cleanWhatsApp.replace('+', '')}?text=${encodeURIComponent(dt('Përshëndetje! Jam i interesuar për reklamim në platformën Qytetari.'))}`}
                    onClick={(e) => e.stopPropagation()}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 min-h-8 py-1 bg-white dark:bg-slate-950 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors border border-slate-200/80 dark:border-white/10"
                  >
                    <MessageCircle className="w-3 h-3" aria-hidden="true" />
                    <span>{dt('WhatsApp')}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        ) : isTopStrip ? (
          /* Single-Row Compact Strip (Top discovery slot ~72px) */
          <div className="relative z-10 flex w-full flex-row items-center justify-between gap-3 pl-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-blue-200/70 bg-blue-50/80 px-2 py-0.5 dark:border-blue-800/60 dark:bg-blue-950/50">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" />
                <span className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-200">
                  {dt('Hapësirë reklamimi')}
                </span>
              </div>
              <h4 className="min-w-0 truncate text-xs sm:text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">
                {dt('Vendosni biznesin tuaj para qytetarëve të komunës suaj')}
              </h4>
              {municipality && municipality !== 'Të gjitha Komunat' && (
                <span className="hidden lg:inline-flex shrink-0 items-center gap-0.5 rounded bg-white/80 px-1.5 py-0.5 text-xs font-bold text-slate-600 border border-slate-200/60 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300">
                  <MapPin className="w-3 h-3" aria-hidden="true" /> {municipality}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/partneret"
                onClick={(e) => e.stopPropagation()}
                className="hidden sm:inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300"
              >
                <span>{dt('Paketat')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowInquiryModal(true); }}
                className="min-h-9 whitespace-nowrap rounded-lg bg-blue-700 px-3 sm:px-3.5 py-1.5 text-xs font-black text-white shadow-xs transition-colors hover:bg-blue-800"
              >
                {dt('Kërko ofertë')}
              </button>
            </div>
          </div>
        ) : (
          /* Editorial Horizontal Card (Inline discovery slot) */
          <div className="relative z-10 flex w-full flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pl-2">
            <div className="flex min-w-0 items-start sm:items-center gap-3">
              <div className="hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200/70 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-blue-200/70 bg-blue-50/80 px-2 py-0.5 dark:border-blue-800/60 dark:bg-blue-950/50">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" />
                    <span className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-blue-200">
                      {dt('Hapësirë reklamimi')}
                    </span>
                  </div>
                  {municipality && municipality !== 'Të gjitha Komunat' && (
                    <span className="inline-flex items-center gap-0.5 rounded border border-slate-200/70 bg-white/80 px-1.5 py-0.5 text-xs font-bold text-slate-600 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300">
                      <MapPin className="w-3 h-3" aria-hidden="true" /> {municipality}
                    </span>
                  )}
                </div>
                <h4 className="line-clamp-2 text-sm sm:text-[15px] font-black tracking-tight text-slate-900 dark:text-white">
                  {dt('Vendosni biznesin tuaj para qytetarëve të komunës suaj')}
                </h4>
                <p className="mt-0.5 hidden max-w-2xl text-xs sm:block leading-relaxed text-slate-600 dark:text-slate-300">
                  {adSlogan}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowInquiryModal(true); }}
                className="min-h-10 whitespace-nowrap rounded-lg bg-blue-700 px-3.5 sm:px-4 py-2 text-xs font-black text-white shadow-xs transition-colors hover:bg-blue-800"
              >
                {dt('Kërko ofertë')}
              </button>
              <Link
                to="/partneret"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-blue-700 dark:hover:text-blue-300"
              >
                <span>{dt('Paketat')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              {cleanWhatsApp && (
                <a
                  href={`https://wa.me/${cleanWhatsApp.replace('+', '')}?text=${encodeURIComponent(dt('Përshëndetje! Jam i interesuar për reklamim në platformën Qytetari.'))}`}
                  onClick={(e) => e.stopPropagation()}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden md:inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-white/10 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-400"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{dt('WhatsApp')}</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Direct Ad Inquiry Modal */}
      {showInquiryModal && (
        <div
          className="fixed inset-0 z-[99999] flex items-end justify-center overflow-y-auto bg-slate-900/60 p-0 md:backdrop-blur-md animate-in fade-in duration-200 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowInquiryModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            className="relative max-h-[100dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:max-h-[92dvh] sm:rounded-2xl sm:p-6 md:p-8 dark:border-white/10 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => setShowInquiryModal(false)}
              aria-label={dt('Mbyll')}
              className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:text-slate-800 rtl:left-3 rtl:right-auto dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="mb-5 flex items-center gap-3 pe-10">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-900/30 border border-blue-100 dark:border-blue-900/60 text-blue-600 flex items-center justify-center shadow-sm shrink-0">
                <Sparkles className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h3 id={dialogTitleId} className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                  {dt('Kërkesë për Reklamim')}
                </h3>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                  {dt('Pozicioni:')} <strong className="text-slate-700 dark:text-slate-200 capitalize">{position}</strong> {municipality && municipality !== 'Të gjitha Komunat' ? `• ${municipality}` : ''}
                </p>
              </div>
            </div>

            {!isSignedIn ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-950 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-100">
                  <p className="font-semibold leading-relaxed">
                    {dt('Kyçuni për të dërguar kërkesën, ose na telefononi direkt.')}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Link
                      to="/login"
                      onClick={() => setShowInquiryModal(false)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-black text-white shadow-xs transition hover:bg-blue-800"
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{dt('Kyçuni')}</span>
                    </Link>
                    <Link
                      to="/partneret"
                      onClick={() => setShowInquiryModal(false)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-800 transition hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
                    >
                      <span>{dt('Paketat')}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {(cleanPhone || cleanWhatsApp || contactEmail) && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {cleanPhone && (
                      <a
                        href={`tel:${cleanPhone}`}
                        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <Phone className="w-4 h-4 text-blue-600" aria-hidden="true" />
                        <span>{contactPhone}</span>
                      </a>
                    )}
                    {cleanWhatsApp && (
                      <a
                        href={`https://wa.me/${cleanWhatsApp.replace('+', '')}?text=${encodeURIComponent(dt('Përshëndetje! Jam i interesuar për reklamim në platformën Qytetari.'))}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
                      >
                        <MessageCircle className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                        <span>{dt('WhatsApp')}</span>
                      </a>
                    )}
                    {contactEmail && (
                      <a
                        href={`mailto:${contactEmail}`}
                        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 sm:col-span-2 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <Mail className="w-4 h-4 text-blue-600" aria-hidden="true" />
                        <span>{contactEmail}</span>
                      </a>
                    )}
                  </div>
                )}

                <div className="flex justify-end border-t border-slate-100 pt-3 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowInquiryModal(false)}
                    className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {dt('Mbyll')}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    {dt('Emri & Mbiemri *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={inquiryForm.name}
                    onChange={e => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                    placeholder={dt('psh. Agron Krasniqi')}
                    className="w-full min-h-11 px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-base sm:text-sm outline-none focus:border-blue-500 text-slate-900 dark:text-white font-medium transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    {dt('Emri i Biznesit / Kompanisë')}
                  </label>
                  <input
                    type="text"
                    value={inquiryForm.businessName}
                    onChange={e => setInquiryForm({ ...inquiryForm, businessName: e.target.value })}
                    placeholder={dt('psh. Auto Servis Prishtina')}
                    className="w-full min-h-11 px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-base sm:text-sm outline-none focus:border-blue-500 text-slate-900 dark:text-white font-medium transition-colors"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {dt('Numri i Telefonit *')}
                    </label>
                    <input
                      type="tel"
                      required
                      value={inquiryForm.phone}
                      onChange={e => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                      placeholder={dt('+383 4X XXX XXX')}
                      className="w-full min-h-11 px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-base sm:text-sm outline-none focus:border-blue-500 text-slate-900 dark:text-white font-medium transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {dt('Email Adresa')}
                    </label>
                    <input
                      type="email"
                      value={inquiryForm.email}
                      onChange={e => setInquiryForm({ ...inquiryForm, email: e.target.value })}
                      placeholder={dt('info@kompania.com')}
                      className="w-full min-h-11 px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-base sm:text-sm outline-none focus:border-blue-500 text-slate-900 dark:text-white font-medium transition-colors"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    {dt('Shënime ose format i preferuar')}
                  </label>
                  <textarea
                    rows={2}
                    value={inquiryForm.notes}
                    onChange={e => setInquiryForm({ ...inquiryForm, notes: e.target.value })}
                    placeholder={dt('psh. Dëshiroj reklamë në Ballinë dhe Hartë për 1 muaj')}
                    className="w-full min-h-11 px-4 py-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-base sm:text-sm outline-none focus:border-blue-500 text-slate-900 dark:text-white font-medium transition-colors custom-scrollbar"
                  />
                </div>
                <div className="pt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3 border-t border-slate-100 dark:border-white/10 mt-2">
                  <button
                    type="button"
                    onClick={() => setShowInquiryModal(false)}
                    className="min-h-11 px-5 py-3 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {dt('Anulo')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-11 px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-black tracking-wide flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 transition active:scale-95"
                  >
                    <Send className="w-4 h-4 rtl:-scale-x-100" aria-hidden="true" />
                    <span>{isSubmitting ? dt('Po dërgohet...') : dt('Dërgo Kërkesën')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
