import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  GraduationCap,
  Handshake,
  HeartPulse,
  Image as ImageIcon,
  Landmark,
  Languages,
  LayoutTemplate,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  Newspaper,
  Newspaper as ArticleIcon,
  PanelTop,
  Phone,
  Rocket,
  Rows3,
  Ruler,
  Send,
  ShieldCheck,
  Sidebar,
  Smartphone,
  Sparkles,
  Store,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { AuraHero, AuraOrbit, AuraStats } from '../components/aura/Aura';
import { useStore, type AdCampaign } from '../lib/store';
import { formatEur, getPaymentConfig, type PaymentConfig } from '../lib/debateApi';
import { AD_PACKAGES, AdRequestModal } from '../components/AdRequestModal';
import { AD_MAX_BYTES, AD_POSITION_SPECS, formatMb } from '../lib/adSpecs';
import { getAdSectionLabel } from '../lib/adSections';
import { LANGUAGE_OPTIONS } from '../lib/languageConstants';
import { realContactOrEmpty } from '../lib/placeholderContacts';
import { MunicipalityShield } from '../components/MunicipalityShield';
import { isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { cn } from '../lib/utils';

const PLACEMENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  top: PanelTop,
  inline: Rows3,
  article: ArticleIcon,
  vertical: Sidebar,
  sidebar: Sidebar,
  corner: LayoutTemplate,
  banner: LayoutTemplate,
  feed: Rows3,
};

const PARTNER_TYPES = [
  { icon: Landmark, title: 'Bankat dhe financat', desc: 'Kredi, llogari dhe pagesa për qytetarët dhe bizneset lokale.' },
  { icon: Smartphone, title: 'Telekomunikacioni', desc: 'Operatorë dhe ofrues interneti që qytetarët i përdorin çdo ditë.' },
  { icon: Zap, title: 'Ndërmarrjet publike dhe shërbimet', desc: 'Uji, energjia dhe pastrimi: njoftime për shërbimet që prekin çdo shtëpi.' },
  { icon: GraduationCap, title: 'Universitetet dhe arsimi', desc: 'Programe, kurse dhe mundësi për të rinjtë.' },
  { icon: HeartPulse, title: 'Shëndetësia dhe farmacitë', desc: 'Klinika, laboratorë dhe farmaci pranë qytetarëve.' },
  { icon: Users, title: 'OJQ dhe fondacionet', desc: 'Organizata që punojnë për komunitetin dhe kërkojnë mbështetje.' },
  { icon: Newspaper, title: 'Media dhe portalet', desc: 'Shkëmbim përmbajtjeje dhe bashkëpunim editorial.' },
  { icon: Store, title: 'Bizneset lokale', desc: 'Dyqane, restorante dhe shërbime në komunën tuaj.' },
] as const;

const FACTS = [
  { icon: MapPin, value: '38', label: 'komuna të Kosovës' },
  { icon: Languages, value: String(LANGUAGE_OPTIONS.length), label: 'gjuhë të platformës' },
  { icon: LayoutTemplate, value: String(Object.keys(AD_POSITION_SPECS).length), label: 'pozicione reklamimi' },
] as const;

const STEPS = [
  {
    icon: Send,
    sla: 'Hapi 1 · 60 sekonda',
    title: 'Rezervimi Online (0€ parapagesë)',
    desc: 'Zgjidhni formatin (Horizontal, Vertikal, Këndi VIP), komunën dhe paketën. Merrni menjëherë kodin e referencës RK-ID.',
  },
  {
    icon: BadgeCheck,
    sla: 'Hapi 2 · Brenda < 24 orëve',
    title: 'Oferta Zyrtare & Konfirmimi',
    desc: 'Ekipi i partneriteteve shqyrton kërkesën dhe ju kontakton në telefon ose WhatsApp me ofertën dhe detajet e faturimit.',
  },
  {
    icon: Upload,
    sla: 'Hapi 3 · Kontroll Retina 2×',
    title: 'Verifikimi i Kreativit',
    desc: 'Dërgoni foton, GIF-in ose videon HD; sistemi verifikon qartësinë dhe përshtatjen për telefon dhe kompjuter.',
  },
  {
    icon: Rocket,
    sla: 'Hapi 4 · Publikim Live',
    title: 'Aktivizim me Izolim Komunal',
    desc: 'Fushata shfaqet menjëherë në komunën e zgjedhur ose në gjithë Kosovën, bashkë me praninë në vitrinën aktive.',
  },
] as const;

const hostOf = (url?: string) => {
  if (!url || url === '#') return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

export default function PartnersPage() {
  const systemSettings = useStore((state) => state.systemSettings);
  const ads = useStore((state) => state.ads);
  const userMunicipality = useStore((state) => state.userMunicipality);
  const incrementAdClick = useStore((state) => state.incrementAdClick);

  const activeUserCity = isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '';

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPkg, setSelectedPkg] = useState<'1_week' | '2_weeks' | '1_month'>('2_weeks');
  const [selectedFormat, setSelectedFormat] = useState<string>('all');
  const [selectedModalMuni, setSelectedModalMuni] = useState<string | undefined>(
    activeUserCity || undefined,
  );
  const [campaignFilter, setCampaignFilter] = useState<string>('ALL');

  const [config, setConfig] = useState<PaymentConfig | null>(null);
  useEffect(() => {
    getPaymentConfig().then(setConfig).catch(() => setConfig(null));
  }, []);

  const openReservation = (opts?: {
    pkg?: '1_week' | '2_weeks' | '1_month';
    format?: string;
    muni?: string;
  }) => {
    if (opts?.pkg) setSelectedPkg(opts.pkg);
    setSelectedFormat(opts?.format || 'all');
    setSelectedModalMuni(
      opts?.muni || (activeUserCity ? activeUserCity : 'Të gjitha Komunat'),
    );
    setIsModalOpen(true);
  };

  const phone = realContactOrEmpty(systemSettings?.adContactPhone);
  const email = realContactOrEmpty(systemSettings?.adContactEmail);
  const whatsapp = (realContactOrEmpty(systemSettings?.adWhatsApp) || phone).replace(/[^0-9]/g, '');
  const tel = phone.replace(/\s+/g, '');
  const waText = encodeURIComponent(
    'Përshëndetje! Jam i interesuar për partneritet dhe reklamim strategjik në platformën Zëri i Qytetarëve.',
  );

  // Official Partners (flagged `isPartner` by Admin)
  const partners = useMemo(() => {
    const flagged = (ads || []).filter((ad: AdCampaign) => ad.status === 'active' && ad.title && ad.isPartner);
    const seen = new Set<string>();
    return flagged
      .filter((ad: AdCampaign) => {
        const key = String(ad.title).trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12);
  }, [ads]);

  // Latest active advertising campaigns across the platform
  const liveCampaigns = useMemo(() => {
    return (ads || [])
      .filter(
        (ad: AdCampaign) =>
          ad.status === 'active' &&
          ad.title &&
          ad.mediaType !== 'html' &&
          Boolean(ad.mediaUrl),
      )
      .slice(0, 18);
  }, [ads]);

  const campaignScopes = useMemo(() => {
    const set = new Set<string>();
    liveCampaigns.forEach((ad: AdCampaign) => {
      if (ad.target) set.add(ad.target);
    });
    if (activeUserCity) set.add(activeUserCity);
    return Array.from(set);
  }, [liveCampaigns, activeUserCity]);

  const filteredCampaigns = useMemo(() => {
    if (campaignFilter === 'ALL') return liveCampaigns;
    return liveCampaigns.filter((ad: AdCampaign) => ad.target === campaignFilter);
  }, [liveCampaigns, campaignFilter]);

  const contactBtn =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
  const sectionTitle = 'text-[20px] font-black leading-tight sm:text-[26px] font-serif';
  const eyebrow = 'text-[11px] font-black uppercase tracking-[0.14em] text-[var(--au-accent)]';

  return (
    <div className="au-page min-h-screen px-3 pb-24 pt-3 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-10 sm:space-y-12">
        <AuraHero
          visual={<AuraOrbit core={Handshake} />}
          tone="green"
          eyebrow={dt('Partnerët & Reklama')}
          icon={Handshake}
          title={dt('Bëhuni partner i platformës qytetare')}
          subtitle={dt('Arrini qytetarët e Kosovës ku ata informohen, raportojnë dhe marrin pjesë. Kontaktoni ekipin për partneritet ose reklamim.')}
          actions={
            <>
              <button
                type="button"
                onClick={() => openReservation()}
                className="au-btn au-btn-light"
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                Rezervo Hapësirën Online
              </button>
              {phone && (
                <a href={`tel:${tel}`} className="au-btn au-btn-glass">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  <span dir="ltr">{phone}</span>
                </a>
              )}
              {whatsapp && (
                <a
                  href={`https://wa.me/${whatsapp}?text=${waText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="au-btn au-btn-glass"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  {dt('WhatsApp')}
                </a>
              )}
            </>
          }
          aside={<AuraStats items={FACTS.map((f) => ({ value: f.value, label: dt(f.label) }))} />}
        />

        {/* Executive SLA & Advertiser Guarantee Strip */}
        <section
          aria-label="Standardi i Partneritetit dhe Pritshmëritë"
          className="grid grid-cols-1 gap-3 rounded-[24px] border border-slate-200/90 bg-gradient-to-r from-[#071529] via-[#0b1f3a] to-[#122e54] p-5 text-white shadow-md sm:grid-cols-3 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-[#f0c75e]">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#f6d982]">Pritshmëri e Qartë</p>
              <p className="mt-0.5 text-sm font-black">Përgjigje Zyrtare &lt; 24 Orë</p>
              <p className="mt-0.5 text-xs text-slate-300">
                Çdo aplikim merr kod reference <span className="font-mono">RK-ID</span> dhe shqyrtohet pa vonesa.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-cyan-300">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-cyan-200">Shënjestrim i Saktë</p>
              <p className="mt-0.5 text-sm font-black">Izolim në 38 Komuna ose Nacional</p>
              <p className="mt-0.5 text-xs text-slate-300">
                Reklama e komunës suaj u shfaqet vetëm qytetarëve që ndjekin atë komunë.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-emerald-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-emerald-200">Siguri & Transparencë</p>
              <p className="mt-0.5 text-sm font-black">0€ Parapagesë para Konfirmimit</p>
              <p className="mt-0.5 text-xs text-slate-300">
                Pagesa dhe aktivizimi kryhen vetëm pas dakordimit të ofertës dhe kontrollit Retina.
              </p>
            </div>
          </div>
        </section>

        {/* Latest Active Campaigns Live Showcase */}
        <section aria-labelledby="live-ads-heading" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className={eyebrow}>Vitrina Aktive · Në Kohë Reale</p>
              <h2 id="live-ads-heading" className={`${sectionTitle} mt-1`}>
                Reklamat dhe Fushatat e Fundit në Platformë
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
                Shikoni fushatat aktive që po shfaqen aktualisht në pozicionet horizontale, vertikale dhe në këndin VIP sipas komunave.
              </p>
            </div>

            <button
              type="button"
              onClick={() => openReservation()}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 self-start rounded-xl bg-[#0b1f3a] px-4 text-xs font-black text-white shadow-xs transition hover:bg-blue-900 sm:self-auto dark:bg-blue-600"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#f0c75e]" aria-hidden="true" />
              Shto biznesin tënd këtu
            </button>
          </div>

          {campaignScopes.length > 0 && (
            <div className="hide-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCampaignFilter('ALL')}
                className={cn(
                  'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-black transition',
                  campaignFilter === 'ALL'
                    ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white dark:border-blue-500 dark:bg-blue-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200',
                )}
              >
                Të gjitha fushatat ({liveCampaigns.length})
              </button>
              {campaignScopes.map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setCampaignFilter(scope)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition',
                    campaignFilter === scope
                      ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white dark:border-blue-500 dark:bg-blue-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200',
                  )}
                >
                  <MunicipalityShield
                    name={scope === 'Nacionale' ? 'Gjithë Kosova' : scope}
                    size="xs"
                  />
                  <span>{scope === 'Nacionale' ? 'Gjithë Kosova' : scope}</span>
                </button>
              ))}
            </div>
          )}

          {filteredCampaigns.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCampaigns.slice(0, 9).map((ad: AdCampaign) => {
                const host = hostOf(ad.targetUrl);
                const isVideo = ad.mediaType === 'video' && ad.mediaUrl;
                const targetName = ad.target === 'Nacionale' ? 'Gjithë Kosova' : ad.target || 'Gjithë Kosova';
                return (
                  <li
                    key={ad.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-slate-900"
                  >
                    <div className="relative aspect-[16/9] overflow-hidden bg-slate-950">
                      {isVideo ? (
                        <video
                          src={ad.mediaUrl}
                          muted
                          playsInline
                          autoPlay
                          loop
                          preload="metadata"
                          aria-hidden="true"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img
                          src={ad.mediaUrl}
                          alt={ad.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain p-2 transition duration-500 group-hover:scale-[1.02]"
                        />
                      )}
                      <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#f6d982] backdrop-blur-xs">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                        Live · {AD_POSITION_SPECS[ad.position]?.label || 'Hapësirë Strategjike'}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                            <MunicipalityShield name={targetName} size="xs" />
                            <span>{targetName}</span>
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {getAdSectionLabel(ad.section)}
                          </span>
                        </div>
                        <h3 className="mt-2 line-clamp-1 text-base font-black text-slate-900 dark:text-white">
                          {ad.title}
                        </h3>
                        {ad.partnerDescription && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {ad.partnerDescription}
                          </p>
                        )}
                      </div>

                      {ad.targetUrl && ad.targetUrl !== '#' ? (
                        <a
                          href={ad.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer sponsored"
                          onClick={() => incrementAdClick(ad.id)}
                          className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-black text-slate-900 transition hover:border-blue-400 hover:text-blue-700 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                        >
                          <span>Vizito {host || 'fushatën'}</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="grid gap-3 rounded-3xl border border-slate-200/90 bg-white p-5 sm:grid-cols-3 sm:p-6 dark:border-white/10 dark:bg-slate-900">
              {[
                {
                  format: 'top',
                  badge: 'Pozicioni #1 · Krye Faqeje',
                  title: 'Brezi Kryesor Horizontal',
                  desc: 'Hapësira e parë që shohin qytetarët sapo hapin Ballinën ose Lajmet në komunën tuaj.',
                },
                {
                  format: 'vertical',
                  badge: 'Pozicioni Anësor · Ekskluziv',
                  title: 'Shtylla Vertikale 640×720',
                  desc: 'Qëndron pranë përmbajtjes gjatë leximit në Hartë, Ide dhe artikujt kryesorë.',
                },
                {
                  format: 'corner',
                  badge: 'Format i Ri · Këndi VIP',
                  title: 'Dritarja Fluturuese në Qoshe',
                  desc: 'Pop-up diskret me vëmendje maksimale dhe kontroll të plotë nga vizitori.',
                },
              ].map((slot) => (
                <div
                  key={slot.format}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                        {slot.badge}
                      </span>
                      <MunicipalityShield
                        name={
                          campaignFilter !== 'ALL' && campaignFilter !== 'Nacionale'
                            ? campaignFilter
                            : activeUserCity || 'Gjithë Kosova'
                        }
                        size="xs"
                      />
                    </div>
                    <h3 className="mt-2.5 font-serif text-base font-black text-slate-900 dark:text-white">
                      {slot.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {slot.desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openReservation({
                        format: slot.format,
                        muni:
                          campaignFilter !== 'ALL' && campaignFilter !== 'Nacionale'
                            ? campaignFilter
                            : activeUserCity || 'Të gjitha Komunat',
                      })
                    }
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0b1f3a] px-3.5 text-xs font-black text-white transition hover:bg-blue-900 dark:bg-blue-600"
                  >
                    <span>Rezervo këtë pozicion</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Official Institutional Partners */}
        <section aria-labelledby="partners-heading">
          <p className={eyebrow}>{dt('Bashkëpunëtorët tanë')}</p>
          <h2 id="partners-heading" className={`${sectionTitle} mt-1`}>
            {dt('Partnerët aktualë')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
            {dt('Organizatat që mbështesin platformën dhe u shërbejnë qytetarëve në komunat e tyre.')}
          </p>

          {partners.length > 0 ? (
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {partners.map((ad: AdCampaign) => {
                const host = hostOf(ad.targetUrl);
                const isImage = (ad.mediaType === 'image' || ad.mediaType === 'gif') && ad.mediaUrl;
                const isVideo = ad.mediaType === 'video' && ad.mediaUrl;
                const targetName = ad.target === 'Nacionale' ? 'Gjithë Kosova' : ad.target || 'Gjithë Kosova';
                return (
                  <li key={ad.id} className="au-tile au-tile-link group flex flex-col overflow-hidden">
                    <div className="relative aspect-[16/9] overflow-hidden bg-[var(--au-card-2)]">
                      {isImage ? (
                        <img
                          src={ad.mediaUrl}
                          alt={ad.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain p-4"
                        />
                      ) : isVideo ? (
                        <video
                          src={ad.mediaUrl}
                          muted
                          playsInline
                          autoPlay
                          loop
                          preload="metadata"
                          aria-hidden="true"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center p-6 text-center text-xl font-black text-slate-700 dark:text-slate-200">
                          {ad.title}
                        </div>
                      )}
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-black uppercase tracking-wider text-slate-800 shadow-sm rtl:left-auto rtl:right-3">
                        <BadgeCheck className="h-3 w-3 text-blue-600" aria-hidden="true" />
                        {dt('Partner')}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <h3 className="text-base font-black text-slate-900 dark:text-white">{ad.title}</h3>
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
                        <MunicipalityShield name={targetName} size="xs" />
                        {ad.target === 'Nacionale' ? dt('E gjithë Kosova') : `Komuna e ${ad.target}`}
                      </p>
                      <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {ad.partnerDescription}
                      </p>
                      {host && (
                        <a
                          href={ad.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer sponsored"
                          onClick={() => incrementAdClick(ad.id)}
                          className="au-btn au-btn-soft mt-3 w-full !h-9 !text-[13px]"
                        >
                          {dt('Vizito')} {host}
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-6 flex flex-col items-center justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-6 text-center sm:flex-row sm:p-8 sm:text-left dark:border-white/10 dark:bg-slate-900">
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#0b1f3a] text-[#f0c75e]">
                  <Handshake className="h-7 w-7" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-serif text-lg font-black text-slate-900 dark:text-white">
                    Bëhuni Partner Zyrtar në Komunën Tuaj
                  </h3>
                  <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-slate-300">
                    Partnerët zyrtarë listohen me distinktiv të verifikuar në këtë faqe dhe shfaqen në hapësirat kryesore të platformës.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openReservation()}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#0b1f3a] px-5 text-sm font-black text-white transition hover:bg-blue-900 dark:bg-blue-600"
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                {dt('Bëhu partneri i parë')}
              </button>
            </div>
          )}
        </section>

        {/* Process & Expectation Timeline */}
        <section aria-labelledby="process-heading">
          <p className={eyebrow}>{dt('Si funksionon')}</p>
          <h2 id="process-heading" className={`${sectionTitle} mt-1`}>
            {dt('Nga kërkesa te publikimi në katër hapa')}
          </h2>
          <ol className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, sla, title, desc }, index) => (
              <li key={title} className="au-tile relative flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-xs font-black text-slate-400">0{index + 1}</span>
                  </div>
                  <p className="mt-3 text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {sla}
                  </p>
                  <h3 className="mt-1 text-sm font-black text-slate-900 dark:text-white">{title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Packages */}
        <section aria-labelledby="packages-heading">
          <p className={eyebrow}>{dt('Paketat')}</p>
          <h2 id="packages-heading" className={`${sectionTitle} mt-1`}>
            {dt('Paketat e reklamimit')}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {dt('Pagesa nuk kryhet në këtë faqe. Administrata shqyrton kërkesën dhe ju kontakton për konfirmim.')}
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {AD_PACKAGES.map((pkg, index) => (
              <div
                key={pkg.id}
                className={`au-tile relative flex flex-col p-6 ${index === 1 ? '!border-[var(--au-accent)] ring-2 ring-[var(--au-accent)]/30' : ''}`}
              >
                {index === 1 && (
                  <span className="absolute -top-3 right-4 rounded-full bg-[#0b1f3a] px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-[#f6d982] rtl:left-4 rtl:right-auto dark:bg-blue-600 dark:text-white">
                    {dt('Më i zgjedhuri')}
                  </span>
                )}
                <div className="au-sub text-xs font-black uppercase tracking-wider">{dt(pkg.name)}</div>
                <div className="mt-1.5 text-[28px] font-black tabular-nums">
                  {config?.adPackagePrices?.[pkg.id] !== undefined ? (
                    formatEur(config.adPackagePrices?.[pkg.id])
                  ) : (
                    <span className="text-lg">{dt('Çmimi sipas ofertës')}</span>
                  )}
                </div>
                {pkg.reach && (
                  <div className="mt-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">{dt(pkg.reach)}</div>
                )}
                <p className="au-sub mt-2 flex-1 text-[13px] leading-relaxed">{dt(pkg.desc)}</p>
                <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    Izolim komunal ose shtrirje nacionale
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    Mbështet Foto HD, GIF dhe Video MP4
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => openReservation({ pkg: pkg.id })}
                  className={index === 1 ? 'au-btn au-btn-primary mt-5' : 'au-btn au-btn-dark mt-5'}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {dt('Zgjidh paketën')}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* All 8 Placements & Technical Creative Specifications (Horizontal, Vertical, Corner Pop-up, Inline, etc.) */}
        <section aria-labelledby="specs-heading">
          <p className={eyebrow}>{dt('Specifikimet teknike')}</p>
          <h2 id="specs-heading" className={`${sectionTitle} mt-1`}>
            {dt('Ku shfaqet reklama juaj dhe çfarë dimensionesh duhen')}
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
            {dt('Përgatitni kreativin në madhësinë ideale: ajo është dyfishi i madhësisë në ekran, që reklama të duket e qartë edhe në ekranet retina. Mbani logon dhe tekstin në qendër, sepse në telefon skajet anësore priten.')}
          </p>

          <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(AD_POSITION_SPECS).map(([key, spec]) => {
              const Icon = PLACEMENT_ICONS[key] || LayoutTemplate;
              const ratio = spec.ideal.w / spec.ideal.h;
              return (
                <article
                  key={key}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-blue-300 dark:border-white/10 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">{spec.label}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {spec.where}
                        </p>
                      </div>
                    </div>

                    <div
                      className="mt-4 flex h-16 items-center justify-center rounded-xl bg-slate-50 p-2 dark:bg-slate-800/60"
                      aria-hidden="true"
                    >
                      <div
                        className="max-h-full max-w-full rounded border-2 border-dashed border-blue-400 bg-blue-100/60 dark:border-blue-600 dark:bg-blue-900/30"
                        style={
                          ratio >= 1
                            ? { width: '100%', aspectRatio: `${spec.ideal.w} / ${spec.ideal.h}` }
                            : { height: '100%', aspectRatio: `${spec.ideal.w} / ${spec.ideal.h}` }
                        }
                      />
                    </div>

                    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {dt('Ideale')}
                        </dt>
                        <dd className="whitespace-nowrap font-mono text-[11px] font-bold text-slate-900 dark:text-white" dir="ltr">
                          {spec.ideal.w}×{spec.ideal.h}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {dt('Minimumi')}
                        </dt>
                        <dd className="whitespace-nowrap font-mono text-[11px] font-bold text-slate-900 dark:text-white" dir="ltr">
                          {spec.min.w}×{spec.min.h}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <button
                    type="button"
                    onClick={() => openReservation({ format: key })}
                    className="mt-4 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-black text-slate-800 transition hover:border-blue-500 hover:bg-blue-50 hover:text-blue-800 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                  >
                    <span>Rezervo formatin</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {[
              { icon: ImageIcon, title: 'Foto', formats: 'JPG, PNG, WebP', max: AD_MAX_BYTES.image, note: '' },
              { icon: ImageIcon, title: 'GIF e animuar', formats: 'GIF', max: AD_MAX_BYTES.gif, note: '' },
              { icon: Film, title: 'Video', formats: 'MP4 (H.264), WebM', max: AD_MAX_BYTES.video, note: 'Luhet pa zë, deri në 30 sekonda' },
            ].map(({ icon: Icon, title, formats, max, note }) => (
              <div
                key={title}
                className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"
              >
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-300" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{dt(title)}</h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <span dir="ltr">{formats}</span> · {dt('maks.')} <span dir="ltr">{formatMb(max)}</span>
                    {note && <> · {dt(note)}</>}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
            {dt('Sistemi i kontrollon dimensionet automatikisht gjatë ngarkimit dhe refuzon skedarët më të vegjël se minimumi.')}
          </p>
        </section>

        {/* Strategic partner types */}
        <section aria-labelledby="types-heading">
          <p className={eyebrow}>{dt('Sektorët')}</p>
          <h2 id="types-heading" className={`${sectionTitle} mt-1`}>
            {dt('Partnerët që kërkojmë')}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {dt('Bashkëpunojmë me organizata që i shërbejnë qytetarëve dhe e forcojnë platformën.')}
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PARTNER_TYPES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="au-tile p-4">
                <span className="au-ico">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-black text-slate-900 dark:text-white">{dt(title)}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{dt(desc)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Closing call to action */}
        <section className="rounded-[28px] border border-slate-200 bg-white p-6 sm:p-10 dark:border-white/10 dark:bg-slate-900">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <h2 className={sectionTitle}>{dt('Le të flasim për partneritetin tuaj')}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {dt('Ekipi ynë ju ndihmon të zgjidhni pozicionin, komunën dhe formatin që i përshtatet organizatës suaj.')}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => openReservation()}
                className={`${contactBtn} bg-[#0b1f3a] text-white hover:bg-blue-900 dark:bg-blue-600`}
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                Rezervo Online Tani
              </button>
              {email && (
                <a
                  href={`mailto:${email}`}
                  className={`${contactBtn} border border-slate-200 text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5`}
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  <span dir="ltr">{email}</span>
                </a>
              )}
              {phone && (
                <a
                  href={`tel:${tel}`}
                  className={`${contactBtn} border border-slate-200 text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5`}
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  <span dir="ltr">{phone}</span>
                </a>
              )}
            </div>
          </div>
        </section>
      </div>

      <AdRequestModal
        isOpen={isModalOpen}
        initialPackage={selectedPkg}
        initialFormat={selectedFormat}
        initialMunicipality={selectedModalMuni}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}
