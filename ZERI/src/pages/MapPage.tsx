import { isAcceptedForPublic } from '../lib/publicReportsApi';
import React, { useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, ZoomControl } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import 'leaflet/dist/leaflet.css';
import { useStore } from '../lib/store';
import { formatDistanceToNow } from 'date-fns';
import { sq } from 'date-fns/locale';
import { MapPin, Search, Filter, Layers, Clock, X, ChevronRight, Moon, Sun, Maximize, Minimize, LocateFixed, Activity, RotateCcw, Flame, Navigation, Info } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '../lib/utils';
import { useLocation, useSearchParams } from 'react-router-dom';
import { KOSOVO_MUNICIPALITIES, KOSOVO_BOUNDS, MUNICIPALITY_COORDINATES } from '../lib/constants';
import { ALL_KOSOVO_MUNICIPALITY_NEIGHBORHOODS, getMunicipalNeighborhoods } from '../lib/kosovoNeighborhoods';
import ReportDetailModal from '../components/ReportDetailModal.tsx';
import AdBanner from '../components/AdBanner.tsx';
import { Report } from '../types';
import { useLanguage } from '../lib/LanguageContext';
import toast from 'react-hot-toast';
import { getNextMapTheme, MAP_TILE_LAYERS, KOSOVO_OVERVIEW_CENTER, KOSOVO_OVERVIEW_ZOOM } from '../lib/mapTiles';
import { HeatmapLayer, type HeatPoint } from '../components/map/HeatmapLayer';
import { MapUpdater } from '../components/map/MapUpdater';
import { createUrgencyMarkerIcon, URGENCY_COLORS, configureDefaultLeafletIcons } from '../components/map/mapMarkerIcons';
import { getReportTopic, getReportTopicValueLabel, REPORT_TOPICS } from '../lib/reportTopics';
import { ALL_SCOPE, isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { MunicipalityShield } from '../components/MunicipalityShield';
import { getMunicipalityPhoto } from '../lib/municipalityPhotos';
import { triggerHaptic, useCivicPulse } from '../lib/civicPulse';

configureDefaultLeafletIcons();

const urgencyColors = URGENCY_COLORS;
const createCustomIcon = createUrgencyMarkerIcon;

export const MUNICIPALITY_NEIGHBORHOODS: Record<string, string[]> = ALL_KOSOVO_MUNICIPALITY_NEIGHBORHOODS;

export const NEIGHBORHOOD_COORDINATES: Record<string, [number, number]> = {
  // Prishtinë
  'Dardania': [42.6558, 21.1528],
  'Ulpiana': [42.6531, 21.1601],
  'Lakrishte': [42.6588, 21.1472],
  'Mati 1': [42.6465, 21.1788],
  'Mati 2': [42.6412, 21.1832],
  'Kodra e Trimave': [42.6781, 21.1610],
  'Tophane': [42.6685, 21.1625],
  'Arbëria (Dragodan)': [42.6644, 21.1461],
  'Bregu i Diellit': [42.6515, 21.1795],
  'Aktash': [42.6592, 21.1678],
  'Vellania': [42.6675, 21.1755],
  'Sofalia': [42.6685, 21.1880],
  'Taslixhe': [42.6650, 21.1715],
  'Kalabria (Emshir)': [42.6490, 21.1445],
  'Prishtina e Re': [42.6338, 21.1640],
  'Hajvali': [42.6175, 21.1852],
  'Qendra': [42.6629, 21.1655],
  // Prizren
  'Shadërvan': [42.2081, 20.7415],
  'Ortakoll': [42.2154, 20.7310],
  'Kurrillë': [42.2120, 20.7490],
  'Bajram Curri': [42.2195, 20.7370],
  'Bazhdarhane': [42.2102, 20.7365],
  'Tusuz': [42.2035, 20.7285],
  'Dardania (Arbanë)': [42.2260, 20.7220],
  // Pejë
  'Karagaq': [42.6525, 20.2885],
  'Çarshia e Gjatë': [42.6610, 20.2920],
  'Jarina': [42.6590, 20.3010],
  'Asllan Çeshme': [42.6505, 20.2980],
  'Fidanishte': [42.6572, 20.2825],
  'Kapeshnicë': [42.6635, 20.2810],
  'Dardania (Blloku)': [42.6545, 20.3065],
  'Vitomiricë': [42.7005, 20.3208],
  'Banjë e Pejës': [42.7225, 20.3865],
  // Deçan
  'Lagja e Manastirit': [42.5442, 20.2738],
  'Strellc i Epërm': [42.5835, 20.2915],
  'Strellc i Ulët': [42.5762, 20.3030],
  'Carrabreg': [42.5515, 20.2975],
  'Isniq': [42.5592, 20.3045],
  // Gjakovë
  'Çarshia e Vjetër': [42.3815, 20.4275],
  'Orize': [42.3890, 20.4310],
  'Blloku i Ri': [42.3758, 20.4355],
  'Piskotë': [42.3690, 20.4220],
  // Gjilan
  'Kamnik': [42.4590, 21.4620],
  'Gavran': [42.4660, 21.4710],
  'Balec': [42.4570, 21.4745],
  'Arbëria': [42.4695, 21.4590],
  // Ferizaj
  'Lagja e Re': [42.3742, 21.1585],
  'Lagja e Dëshmorëve': [42.3685, 21.1510],
  'Bibaj': [42.3690, 21.1965],
  // Mitrovicë
  'Bair': [42.8875, 20.8750],
  'Ura e Gjakut': [42.8902, 20.8640],
  'Ilirida (Tavnik)': [42.8835, 20.8580],
  'Shipol': [42.8745, 20.8595],
  // Fushë Kosovë & të tjera
  'Bresje': [42.6335, 21.0840],
  'Prekaz i Poshtëm': [42.7625, 20.8180],
  'Prekaz i Epërm': [42.7695, 20.8310],
  'Brezovicë': [42.2215, 21.0055],
};

const URGENCY_DESCRIPTIONS: Record<string, { label: string; hint: string; dot: string }> = {
  Kritike: {
    label: 'Kritike',
    hint: 'Rrezik i menjëhershëm · ndërhyrje urgjente',
    dot: 'bg-red-500 ring-red-500/30',
  },
  'E lartë': {
    label: 'E lartë',
    hint: 'Ndikon drejtpërdrejt shumë banorë të lagjes',
    dot: 'bg-orange-500 ring-orange-500/30',
  },
  Mesatare: {
    label: 'Mesatare',
    hint: 'Problem lokal që kërkon planifikim komunal',
    dot: 'bg-amber-400 ring-amber-400/30',
  },
  'E ulët': {
    label: 'E ulët',
    hint: 'Mirëmbajtje e rregullt dhe përmirësim publik',
    dot: 'bg-emerald-500 ring-emerald-500/30',
  },
  Baxhë: {
    label: 'Informative',
    hint: 'Sugjerim qytetar ose rregullim i vogël',
    dot: 'bg-blue-500 ring-blue-500/30',
  },
};

export default function MapPage() {
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const { t, dt } = useLanguage();
  const reports = useStore(state => state.reports);
  const currentUser = useStore(state => state.currentUser);
  const userMunicipality = useStore(state => state.userMunicipality);
  const setUserMunicipality = useStore(state => state.setUserMunicipality);
  const upvoteReport = useStore(state => state.upvoteReport);
  const { storage: pulseStorage, act: pulseAct } = useCivicPulse(
    currentUser?.points ?? 0,
    isSpecificScope(userMunicipality),
  );
  const [showMobileLegend, setShowMobileLegend] = useState(false);
  const [isLocatingNeighborhood, setIsLocatingNeighborhood] = useState(false);
  const neighborhoodGeocodeCache = React.useRef<Record<string, [number, number]>>({});

  /**
   * Scope priority, in order:
   *
   *   1. `?municipality=` in the URL — an explicit, shareable intent.
   *   2. the global scope, which the sidebar switcher and the dashboard write.
   *   3. no filter at all.
   *
   * Rule 2 is what the "Pejë sent me to the whole-country map" report was
   * about. The dashboard's full-map link used to pass the *hero* municipality
   * (which falls back to Prishtinë when nothing is selected) instead of the
   * active scope, so a citizen who had never chosen anything landed on a map
   * filtered to a city they had not picked — and a citizen scoped to Pejë who
   * arrived without a query string had their scope ignored on the first paint
   * because the effect below ran after the map was already centred.
   *
   * The value is read once, at mount, so the first render is already correct.
   */
  const requestedMunicipality = new URLSearchParams(location.search).get('municipality') || '';
  const resolveScope = React.useCallback(
    (requested: string, global: string) => (
      isSpecificScope(requested)
        ? scopeKey(requested)
        : isSpecificScope(global) ? scopeKey(global) : ''
    ),
    []
  );

  const [selectedMunicipality, setSelectedMunicipality] = useState(() =>
    resolveScope(requestedMunicipality, userMunicipality)
  );
  const [selectedNeighborhood, setSelectedNeighborhood] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [mapZoom, setMapZoom] = useState(() => {
    const initialScope = resolveScope(requestedMunicipality, userMunicipality);
    return initialScope ? 13 : KOSOVO_OVERVIEW_ZOOM;
  });
  const [activeFilter, setActiveFilter] = useState('map_all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [activePreviewReport, setActivePreviewReport] = useState<Report | null>(null);
  const [isHudOpen, setIsHudOpen] = useState(window.innerWidth >= 1024);
  // Starts in the site's own theme: a night map under a light page was the low-contrast default.
  const siteTheme = (): 'light' | 'dark' => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  const [mapTheme, setMapTheme] = useState<'light' | 'dark' | 'satellite'>(siteTheme);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isHeatmapView, setIsHeatmapView] = useState(false);
  const [legendFilters, setLegendFilters] = useState<Record<string, boolean>>({
    'Kritike': true,
    'E lartë': true,
    'Mesatare': true,
    'E ulët': true,
    'Baxhë': true,
  });

  const defaultPosition: [number, number] = [42.6629, 21.1655]; // Prishtina center

  /**
   * The map opens on the scoped municipality, not on the country centre.
   * Leaving the centre at Prishtinë while the filter said Pejë is exactly how
   * the page read as "it sent me to the big map, not to Pejë".
   */
  const [mapCenter, setMapCenter] = useState<[number, number]>(() => {
    const initialScope = resolveScope(requestedMunicipality, userMunicipality);
    return (initialScope && MUNICIPALITY_COORDINATES[initialScope]) || KOSOVO_OVERVIEW_CENTER;
  });

  React.useEffect(() => {
    // One source of truth. The previous comparison listed the two "all"
    // spellings it had heard of, so a scope written by the sidebar switcher in
    // any other casing left the map on the old municipality while the rest of
    // the site had moved.
    const nextMunicipality = resolveScope(requestedMunicipality, userMunicipality);
    setSelectedMunicipality(nextMunicipality);

    /**
     * Arriving with `?municipality=Pejë` promotes that municipality to the
     * global scope, so the sidebar, the dashboard and every other page agree
     * with the map the citizen is looking at. Arriving with no query string
     * must NOT write anything: the global scope is the input here, and echoing
     * it back into the store on mount is what produced a stale choice after a
     * reload.
     */
    if (isSpecificScope(requestedMunicipality)) {
      setUserMunicipality(scopeKey(requestedMunicipality));
    }
    setSelectedNeighborhood('');
  }, [requestedMunicipality, resolveScope, setUserMunicipality, userMunicipality]);

  const currentNeighborhoods = React.useMemo(() => {
    return getMunicipalNeighborhoods(selectedMunicipality, reports);
  }, [selectedMunicipality, reports]);

  /**
   * Update map centre and zoom when municipality/neighborhood changes.
   *
   * The no-selection branch is deliberate: deselecting used to leave the map
   * parked on the previous town with a country-wide filter, so the pins on
   * screen and the count in the HUD described different sets of reports.
   */
  React.useEffect(() => {
    const controller = new AbortController();

    if (selectedNeighborhood) {
      const normalizedHood = selectedNeighborhood.trim();
      const cacheKey = `${selectedMunicipality || 'Kosovo'}::${normalizedHood}`.toLowerCase();

      // 1. Direct center if "Qendra" of the chosen municipality
      if (normalizedHood.toLowerCase().startsWith('qendra') && selectedMunicipality && MUNICIPALITY_COORDINATES[selectedMunicipality]) {
        setMapCenter(MUNICIPALITY_COORDINATES[selectedMunicipality]);
        setMapZoom(15);
        setIsLocatingNeighborhood(false);
        return () => controller.abort();
      }

      // 2. Known high-precision dictionary match (only when municipality matches or no ambiguity)
      const known = NEIGHBORHOOD_COORDINATES[normalizedHood];
      const muniCenter = selectedMunicipality ? MUNICIPALITY_COORDINATES[selectedMunicipality] : undefined;
      if (known && (!muniCenter || (Math.abs(known[0] - muniCenter[0]) < 0.25 && Math.abs(known[1] - muniCenter[1]) < 0.25))) {
        setMapCenter(known);
        setMapZoom(15);
        setIsLocatingNeighborhood(false);
        return () => controller.abort();
      }

      // 3. Centroid of real mappable reports matching this neighborhood
      const hoodLower = normalizedHood.toLowerCase();
      const matchingCoords = reports
        .filter((r) => {
          if (selectedMunicipality && r.location?.municipality !== selectedMunicipality) return false;
          const hay = [r.location?.address, r.title, r.description].filter(Boolean).join(' ').toLowerCase();
          return hay.includes(hoodLower) && Number.isFinite(Number(r.location?.lat)) && Number.isFinite(Number(r.location?.lng));
        })
        .map((r) => [Number(r.location.lat), Number(r.location.lng)] as [number, number]);

      if (matchingCoords.length > 0) {
        const avgLat = matchingCoords.reduce((s, c) => s + c[0], 0) / matchingCoords.length;
        const avgLng = matchingCoords.reduce((s, c) => s + c[1], 0) / matchingCoords.length;
        setMapCenter([avgLat, avgLng]);
        setMapZoom(15);
        setIsLocatingNeighborhood(false);
        return () => controller.abort();
      }

      // 4. Session geocode cache
      if (neighborhoodGeocodeCache.current[cacheKey]) {
        setMapCenter(neighborhoodGeocodeCache.current[cacheKey]);
        setMapZoom(15);
        setIsLocatingNeighborhood(false);
        return () => controller.abort();
      }

      // 5. Live OpenStreetMap Nominatim lookup for any Kosovo neighborhood/village
      setIsLocatingNeighborhood(true);
      const query = `${normalizedHood}, ${selectedMunicipality || ''}, Kosovo`.trim();
      fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
        { signal: controller.signal, headers: { Accept: 'application/json' } },
      )
        .then((res) => (res.ok ? res.json() : []))
        .then((rows: Array<{ lat?: string; lon?: string }>) => {
          const first = rows?.[0];
          const lat = first ? Number(first.lat) : NaN;
          const lon = first ? Number(first.lon) : NaN;
          if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= 41.8 && lat <= 43.35 && lon >= 19.9 && lon <= 21.85) {
            const coords: [number, number] = [lat, lon];
            neighborhoodGeocodeCache.current[cacheKey] = coords;
            setMapCenter(coords);
            setMapZoom(15);
          } else if (muniCenter) {
            setMapCenter(muniCenter);
            setMapZoom(15);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted && muniCenter) {
            setMapCenter(muniCenter);
            setMapZoom(15);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLocatingNeighborhood(false);
          }
        });

      return () => controller.abort();
    }

    setIsLocatingNeighborhood(false);
    if (selectedMunicipality && MUNICIPALITY_COORDINATES[selectedMunicipality]) {
      setMapCenter(MUNICIPALITY_COORDINATES[selectedMunicipality]);
      setMapZoom(13); // Zoom to city level
    } else {
      setMapCenter(KOSOVO_OVERVIEW_CENTER);
      setMapZoom(KOSOVO_OVERVIEW_ZOOM);
    }

    return () => controller.abort();
  }, [selectedNeighborhood, selectedMunicipality, reports]);

  React.useEffect(() => {
    if (!activePreviewReport) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePreviewReport(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePreviewReport]);

  const handleResetMap = () => {
    setMapCenter(KOSOVO_OVERVIEW_CENTER);
    setMapZoom(KOSOVO_OVERVIEW_ZOOM);
    setSelectedMunicipality('');
    setSelectedNeighborhood('');
    setSelectedTopic('');
    setActiveFilter('map_all');
    setIsHeatmapView(false);
    setMapTheme(siteTheme());
    setIsFullscreen(false);
    setLegendFilters({
      'Kritike': true,
      'E lartë': true,
      'Mesatare': true,
      'E ulët': true,
      'Baxhë': true,
    });
    setUserMunicipality(ALL_SCOPE);
    if (location.search) setSearchParams({}, { replace: true });
    toast.success(t('map_reset') + '!');
  };

  const handleMyLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((position) => {
        setMapCenter([position.coords.latitude, position.coords.longitude]);
        setMapZoom(14);
      }, (error) => {
        console.error("Geolocation error:", error);
        toast.error("Nuk mund të qasemi në lokacionin tuaj. Sigurohuni që keni dhënë leje për lokacionin në shfletues.");
      });
    } else {
      toast.error("Shfletuesi juaj nuk mbështet kërkimin e lokacionit.");
    }
  };

  /**
   * The filtered list drives the markers, the heatmap and every counter, and the
   * heatmap effect keys off its identity - so it must be memoised instead of being
   * rebuilt (with new array identities) on each render.
   */
  const filteredReports = useMemo(() => {
    // The public map shows only what a reviewer has accepted, for everyone, staff
    // included: a report in "Në pritje" on the map looked published without approval.
    // Staff see pending reports in the admin queue; authors on "Raportet e mia".
    const isVisibleToViewer = (report: Report) => isAcceptedForPublic(report.status);

    const neighborhoodQuery = selectedNeighborhood.trim().toLowerCase();

    return reports.filter((report) => {
      if (!isVisibleToViewer(report)) return false;

      if (selectedMunicipality && report.location?.municipality !== selectedMunicipality) return false;

      if (neighborhoodQuery) {
        const searchableText = [report.location?.address, report.title, report.description]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!searchableText.includes(neighborhoodQuery)) return false;
      }

      if (activeFilter === 'map_critical' && report.urgency !== 'Kritike') return false;
      if (activeFilter === 'map_urgent' && report.urgency !== 'Kritike' && report.urgency !== 'E lartë') return false;
      if (selectedTopic && getReportTopic(report)?.id !== selectedTopic) return false;

      return legendFilters[report.urgency] !== false;
    });
  }, [reports, selectedMunicipality, selectedNeighborhood, activeFilter, selectedTopic, legendFilters]);

  /** Only reports with real coordinates can be drawn. */
  const mappableReports = useMemo(
    () => filteredReports.filter((report) => {
      const lat = Number(report.location?.lat);
      const lng = Number(report.location?.lng);
      return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }),
    [filteredReports]
  );

  const heatmapPoints = useMemo<HeatPoint[]>(
    () => mappableReports.map((report) => [report.location.lat, report.location.lng, (report.upvotes || 1) * 10]),
    [mappableReports]
  );

  const urgencyCounts = useMemo(() => {
    const counts: Record<string, number> = {
      Kritike: 0,
      'E lartë': 0,
      Mesatare: 0,
      'E ulët': 0,
      Baxhë: 0,
    };
    for (const r of reports) {
      if (!isAcceptedForPublic(r.status)) continue;
      if (selectedMunicipality && r.location?.municipality !== selectedMunicipality) continue;
      if (r.urgency && counts[r.urgency] !== undefined) {
        counts[r.urgency] += 1;
      }
    }
    return counts;
  }, [reports, selectedMunicipality]);

  const handleNeighborhoodSelect = (hood: string) => {
    triggerHaptic('light');
    setSelectedNeighborhood(hood);
    setActivePreviewReport(null);
    if (hood && window.innerWidth < 1024) {
      setIsHudOpen(false);
    }
  };

  const handleEndorsePreview = (report: Report) => {
    triggerHaptic('success');
    const already = pulseStorage.boostedIds.includes(report.id);
    if (!already && currentUser && currentUser.role !== 'guest') {
      upvoteReport(report.id);
    }
    const res = pulseAct('boost', report.id);
    if (res.xpEarned > 0) {
      toast.success(`Çështja u mbështet! +${res.xpEarned + res.missionBonusEarned} pikë qytetare.`);
    }
  };

  const handleMunicipalityChange = (municipality: string) => {
    setSelectedMunicipality(municipality);
    setUserMunicipality(municipality || ALL_SCOPE);
    if (municipality) {
      setSearchParams({ municipality }, { replace: true });
    } else if (location.search) {
      setSearchParams({}, { replace: true });
    }
    if (window.innerWidth < 1024) {
      setIsHudOpen(false);
    }
  };

  const getUrgencyTranslation = (filter: string) => {
    if (filter === 'map_all') return t('map_all');
    if (filter === 'map_urgent') return t('map_urgent');
    if (filter === 'map_critical') return t('map_critical');
    return filter;
  };

  const getUrgencyLabel = (level: string) => {
    const translationKeys = {
      Kritike: 'report_urgency_critical',
      'E lartë': 'report_urgency_high',
      Mesatare: 'report_urgency_medium',
      'E ulët': 'report_urgency_low',
      Baxhë: 'report_urgency_trivial',
    } as const;
    const key = translationKeys[level as keyof typeof translationKeys];
    return key ? t(key) : level;
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
      "w-full relative flex flex-col font-sans overflow-hidden bg-slate-900 transition-all duration-300 animate-in fade-in duration-700 zoom-in-[0.98]",
      isFullscreen 
        ? "fixed inset-0 h-[100dvh] w-screen z-[10000] border-0" 
        : "flex-1 h-full min-h-[50vh] z-0"
    )}>
      <h1 className="sr-only">{dt('Harta e Raporteve')}</h1>
      {!isFullscreen && (
        <div className="px-3 py-2 bg-(--color-page) border-b border-slate-200/70 dark:border-white/10">
          <AdBanner
            position="top"
            slotIndex={0}
            slotLabel="Pozicioni 1 · Krye Harta"
            municipality={selectedMunicipality || undefined}
            className="max-w-none"
          />
        </div>
      )}
      {/* Searching Overlay */}
      {isSearching && (
        <div className="absolute inset-0 z-[12000] bg-white/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-500 text-[var(--color-text)] dark:text-[var(--color-surface)]">
          <div className="w-16 h-16 border-8 border-slate-900 dark:border-slate-700 border-t-rose-600 rounded-full animate-spin mb-6" />
          <h3 className="text-2xl font-bold text-[var(--color-text)] dark:text-[var(--color-surface)] tracking-wide title-serif">
            {t('map_searching')}
          </h3>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200 dark:text-slate-300 mt-2 tracking-wide">{selectedMunicipality || t('map_all_kosovo')}</p>
        </div>
      )}

      {/* Dedicated Exit Fullscreen Button - Only visible in fullscreen */}
      {isFullscreen && (
        <button aria-label={dt('Mbyll')}  
          onClick={() => setIsFullscreen(false)}
          className="fixed top-4 right-4 md:top-6 md:right-6 z-[11000] bg-rose-600 text-white p-4 sm:p-5 border-2 border-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none hover:shadow-[0_20px_40px_-10px_rgba(0,0,0,0.08)] transition-all duration-300 rounded-xl md:shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none hover:shadow-[0_20px_40px_-10px_rgba(0,0,0,0.08)] transition-all duration-300 rounded-xl active:shadow-none active:translate-x-1 active:translate-y-1 transition-all pointer-events-auto flex items-center gap-2 font-bold uppercase text-sm sm:text-xs tracking-widest group min-h-[48px]"
        >
<X className="w-6 h-6 group-hover:rotate-90 transition-transform" />
          <span className="hidden sm:inline">{t('map_close')} {t('map_fullscreen')}</span>
          <span className="sm:hidden">{t('map_close').toUpperCase()}</span>
        </button>
      )}

      {/* Mobile Floating Search Bar - Improved styling and functionality */}
      {!isFullscreen && (
        <div data-tour="map-search" className="lg:hidden absolute top-4 left-4 right-4 z-[2000] pointer-events-none">
          <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none transition-all duration-300 flex items-center p-1.5 pointer-events-auto text-slate-900 dark:text-white">
            <div className="w-10 h-10 flex items-center justify-center text-slate-400 shrink-0">
              <Search className="w-5 h-5" />
            </div>
            <div className="flex-1 relative h-10">
              <select aria-label={dt('Komuna')}
                value={selectedMunicipality}
                onChange={(e) => handleMunicipalityChange(e.target.value)}
                className="absolute inset-0 w-full h-full bg-transparent font-bold text-slate-900 dark:text-white text-sm outline-none tracking-wide cursor-pointer appearance-none px-2 z-10"
              >
                <option value="">{t('map_all_kosovo')} ({KOSOVO_MUNICIPALITIES.length})</option>
                {KOSOVO_MUNICIPALITIES.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none z-0">
                 <ChevronRight className="w-4 h-4 text-slate-400 rotate-90" />
              </div>
            </div>
            <button 
              onClick={() => setIsHudOpen(!isHudOpen)}
              aria-label={isHudOpen ? dt('Mbyll filtrat') : dt('Hap filtrat')}
              aria-expanded={isHudOpen}
              className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center transition shrink-0 ml-1",
                isHudOpen ? "bg-rose-600 text-white shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none shadow-rose-600/20" : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
              )}
            >
              {isHudOpen ? <X className="w-5 h-5" /> : <Filter className="w-5 h-5" />}
            </button>
          </div>
        </div>
      )}

      {/* Desktop HUD Container */}
      <div className={cn(
        "hidden lg:flex absolute z-[1000] flex-col gap-4 pointer-events-none transition-all duration-500",
        selectedReportId && "hidden",
        isHudOpen 
          ? "top-6 left-6 w-[360px]" 
          : "top-6 -left-[320px] w-[360px]"
      )}>
        
        {/* Toggle Button for Desktop */}
        <button 
          onClick={() => setIsHudOpen(!isHudOpen)}
          aria-label={isHudOpen ? dt('Mbyll panelin e hartës') : dt('Hap panelin e hartës')}
          aria-expanded={isHudOpen}
          className={cn(
            "absolute z-[1001] transition-all duration-500 pointer-events-auto flex items-center justify-center shadow-xl backdrop-blur-md",
            isHudOpen 
              ? "top-4 -right-14 bg-slate-900/90 text-white p-3 rounded-2xl border border-white/25 hover:bg-slate-800"
              : "top-4 left-[340px] bg-white dark:bg-slate-900 text-slate-900 dark:text-white p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm dark:shadow-none hover:scale-110"
          )}
        >
          {isHudOpen ? <X className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
        </button>

        {/* Main Controls Panel (Desktop) */}
        <div className="bg-slate-900/90 dark:bg-black/80 backdrop-blur-3xl border border-white/20 dark:border-white/10 rounded-[2rem] shadow-[0_20px_50px_rgba(0,0,0,0.5)] transition duration-300 overflow-hidden pointer-events-auto">
          <div className="p-5 border-b border-white/10 bg-transparent relative">
            <div className="flex items-center gap-3 text-white">
              <div className="w-10 h-10 bg-neutral-100 border border-slate-200 dark:border-white/10 rounded-xl flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h2 className="font-bold text-sm md:text-base tracking-wide leading-none text-white">
                  {t('map_navigator')}
                </h2>
                <p className="text-xs font-bold text-slate-300 mt-1 tracking-normal">
                   {t('map_location_system')}
                </p>
              </div>
            </div>
          </div>
          
          <div className="p-4 md:p-5">
            <div className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-white tracking-wide ml-1">
                   {t('map_search_city')}
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <select 
                      aria-label={dt('Komuna')}
                      value={selectedMunicipality}
                      onChange={(e) => handleMunicipalityChange(e.target.value)}
                      className="w-full pl-9 pr-4 py-3 bg-slate-800 border border-white/10 rounded-xl font-bold text-white! text-sm md:text-xs outline-none transition focus:border-white focus:ring-1 focus:ring-white cursor-pointer tracking-wide appearance-none"
                    >
                      <option value="">{t('map_all_kosovo')} ({KOSOVO_MUNICIPALITIES.length})</option>
                      {KOSOVO_MUNICIPALITIES.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="map-topic-filter" className="text-xs font-bold text-white tracking-wide ml-1">{dt('Tema e raportimit')}</label>
                <select
                  id="map-topic-filter"
                  value={selectedTopic}
                  onChange={event => setSelectedTopic(event.target.value)}
                  className="w-full px-4 py-3 bg-slate-800 border border-white/10 rounded-xl font-bold text-white! text-sm md:text-xs outline-none transition focus:border-white focus:ring-1 focus:ring-white cursor-pointer tracking-wide"
                >
                  <option value="">{dt('Të gjitha temat')}</option>
                  {REPORT_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{getReportTopicValueLabel(topic.id)}</option>)}
                </select>
              </div>

              {selectedMunicipality && currentNeighborhoods.length > 0 && (
                <div className="space-y-1 animate-in fade-in slide-in-from-top-2 duration-300">
                  <label className="text-xs font-bold text-white tracking-wide ml-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />{dt(`Filtro sipas Lagjes`)}
                  </label>
                  <div className="relative">
                    <select 
                      aria-label={dt('Lagjet e Qytetit')}
                      value={selectedNeighborhood}
                      onChange={(e) => handleNeighborhoodSelect(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-800 border border-white/10 rounded-xl font-bold text-white! text-sm md:text-xs outline-none transition focus:border-white focus:ring-1 focus:ring-white cursor-pointer tracking-wide appearance-none"
                    >
                      <option value="">{dt(`TË GJITHA LAGJET`)} ({currentNeighborhoods.length})</option>
                      {currentNeighborhoods.map(n => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                 <button
                    onClick={() => setMapTheme(getNextMapTheme(mapTheme))}
                    className="flex-1 py-3 bg-white/10 border border-white/10 rounded-xl font-bold text-xs text-white tracking-wide hover:bg-white/20 transition flex items-center justify-center gap-2"
                  >
                    {mapTheme === 'dark' && <><Sun className="w-4 h-4" /> {t('map_theme_day').toUpperCase()}</>}
                    {mapTheme === 'light' && <><Layers className="w-4 h-4" />{dt(`SATELIT`)}</>}
                    {mapTheme === 'satellite' && <><Moon className="w-4 h-4" /> {t('map_theme_night').toUpperCase()}</>}
                  </button>
                  <button
                    onClick={() => setIsFullscreen(!isFullscreen)}
                    className="flex-1 py-3 bg-white/10 border border-white/10 rounded-xl font-bold text-xs text-white tracking-wide hover:bg-white/20 transition flex items-center justify-center gap-2"
                  >
                    {isFullscreen ? <><Minimize className="w-4 h-4" /> {t('map_minimize').toUpperCase()}</> : <><Maximize className="w-4 h-4" /> {t('map_fullscreen').toUpperCase()}</>}
                  </button>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl">
                 {['map_all', 'map_urgent', 'map_critical'].map(f => (
                   <button 
                     key={f}
                     onClick={() => setActiveFilter(f)} 
                     className={cn(
                       "py-2 text-xs font-bold tracking-normal transition",
                       activeFilter === f ? 'bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] text-rose-700 dark:text-rose-400' : 'text-white hover:bg-white/10'
                     )}
                   >
                     {getUrgencyTranslation(f)}
                   </button>
                 ))}
              </div>
            </div>
          </div>
        </div>

        {/* Stats Panel (Desktop) */}
        <div className={cn(
          "bg-slate-900/90 dark:bg-black/80 backdrop-blur-3xl border border-white/20 dark:border-white/10 p-5 pointer-events-auto flex items-center justify-between transition-all duration-300 shadow-[0_20px_50px_rgba(0,0,0,0.5)] rounded-[2rem]",
          isHudOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
        )}>
           <div className="flex items-center gap-2">
             <div className="w-2 h-2 bg-[#10B981] animate-pulse" />
             <span className="text-xs font-bold text-slate-300 tracking-wider">{t('active_reports')}</span>
           </div>
           <span className="text-2xl font-black text-white drop-shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none">{filteredReports.length} <span className="text-slate-400 text-xs font-bold tracking-normal">
             {t('nav_report')}
           </span></span>
        </div>
        
         {isHudOpen && (
          <div className="pointer-events-auto bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] p-2 border-2 border-slate-200/60 dark:border-white/10 rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none">
            <div className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              {t('map_legend')}
            </div>
          </div>
        )}
      </div>

      {/* Backdrop Dimmer for Mobile Bottom Sheet */}
      <AnimatePresence>
        {isHudOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsHudOpen(false)}
            className="lg:hidden fixed inset-0 bg-slate-900/60 md:backdrop-blur-sm z-[10000] cursor-pointer"
          />
        )}
      </AnimatePresence>

      {/* Mobile Bottom Sheets / Filter Panel - Professional Style */}
      <div className={cn(
        "lg:hidden absolute inset-x-0 bottom-0 z-[10001] bg-slate-900/95 dark:bg-black/95 backdrop-blur-3xl border-t border-white/20 dark:border-white/10 rounded-t-[40px] transition-transform duration-500 pointer-events-auto shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.5)] max-h-[85dvh] overscroll-contain overflow-y-auto",
        selectedReportId && "hidden",
        isHudOpen ? "translate-y-0" : "translate-y-full"
      )}>
        <div className="p-6 md:p-8 pb-10">
          <div className="w-16 h-1.5 bg-white/20 rounded-full mx-auto mb-8" />
          <div className="flex justify-between items-center mb-8">
            <h3 className="font-black text-white tracking-tight text-xl flex items-center gap-2 drop-shadow-sm dark:shadow-none">
               <Filter className="w-5 h-5 text-rose-600" />
               {t('map_filters')}
            </h3>
            <button aria-label={dt('Mbyll')}  onClick={() => setIsHudOpen(false)} className="w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors border border-white/10">
<X className="w-5 h-5" />
            </button>
          </div>
          
          <div className="space-y-6">
            <div className="space-y-2">
              <label htmlFor="map-topic-filter-mobile" className="text-xs font-bold text-slate-400 tracking-widest uppercase">{dt('Tema e raportimit')}</label>
              <select
                id="map-topic-filter-mobile"
                value={selectedTopic}
                onChange={event => setSelectedTopic(event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-800 px-4 py-3.5 text-sm font-bold text-white! outline-none focus:border-white"
              >
                <option value="">{dt('Të gjitha temat')}</option>
                {REPORT_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{getReportTopicValueLabel(topic.id)}</option>)}
              </select>
            </div>
            <div className="space-y-3">
               <label className="text-xs font-bold text-slate-400 tracking-widest uppercase">{t('map_urgency_level')}</label>
              <div className="grid grid-cols-3 gap-2">
                {['map_all', 'map_urgent', 'map_critical'].map(f => (
                  <button 
                    key={f}
                    onClick={() => setActiveFilter(f)}
                    className={cn(
                      "py-3 font-bold text-xs sm:text-sm tracking-wide rounded-2xl transition active:scale-[0.98] w-full flex items-center justify-center gap-2 border",
                      activeFilter === f ? 'bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] text-black dark:text-white border-white shadow-[0_0_15px_rgba(255,255,255,0.3)]' : 'bg-white/5 text-white border-white/10 hover:bg-white/10'
                    )}
                  >
                    {activeFilter === f && <div className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />}
                    {getUrgencyTranslation(f)}
                  </button>
                ))}
              </div>
            </div>

            {selectedMunicipality && currentNeighborhoods.length > 0 && (
              <div className="space-y-3 animate-in fade-in duration-300">
                <label className="text-xs font-bold text-slate-400 tracking-widest uppercase flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-rose-500" />{dt(`Lagjet e Qytetit (`)}{selectedMunicipality})
                </label>
                <div className="relative">
                  <select 
                    aria-label={dt('Lagjet e Qytetit')}
                    value={selectedNeighborhood}
                    onChange={(e) => handleNeighborhoodSelect(e.target.value)}
                    className="w-full px-4 py-3.5 bg-slate-800 border border-white/10 rounded-2xl font-bold text-white! text-sm outline-none cursor-pointer tracking-wide focus:border-white focus:ring-1 focus:ring-white transition appearance-none"
                  >
                    <option value="">{dt(`TË GJITHA LAGJET`)} ({currentNeighborhoods.length})</option>
                    {currentNeighborhoods.map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-400 tracking-widest uppercase">{t('map_display')}</label>
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <button 
                  onClick={() => setMapTheme(getNextMapTheme(mapTheme))}
                  className="py-3.5 bg-white/5 border border-white/10 hover:bg-white/10 rounded-2xl font-bold text-xs sm:text-sm tracking-wider flex items-center justify-center gap-2 active:bg-white/20 transition-colors text-white"
                >
                  {mapTheme === 'dark' && <><Sun className="w-4 h-4 text-amber-500" /> {t('map_theme_day').toUpperCase()}</>}
                  {mapTheme === 'light' && <><Layers className="w-4 h-4 text-indigo-500" />{dt(`SATELIT`)}</>}
                  {mapTheme === 'satellite' && <><Moon className="w-4 h-4 text-slate-400" /> {t('map_theme_night').toUpperCase()}</>}
                </button>
                <button 
                  onClick={() => setIsFullscreen(!isFullscreen)}
                  className="py-3.5 bg-white/5 border border-white/10 hover:bg-white/10 rounded-2xl font-bold text-xs sm:text-sm tracking-wider flex items-center justify-center gap-2 active:bg-white/20 transition-colors text-white"
                >
                   {isFullscreen ? <><Minimize className="w-4 h-4 text-slate-400" /> {t('map_minimize').toUpperCase()}</> : <><Maximize className="w-4 h-4 text-slate-400" /> {t('map_fullscreen').toUpperCase()}</>}
                </button>
              </div>
            </div>

            <div className="bg-black/40 border border-white/10 p-5 rounded-[2rem] flex justify-between items-center text-white shadow-inner mt-6">
              <div className="flex items-center gap-3">
                <div className="relative flex w-3 h-3">
                  <div className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                  <div className="relative inline-flex rounded-full w-3 h-3 bg-emerald-500" />
                </div>
                <span className="text-xs font-bold tracking-widest uppercase text-slate-300">

                   {t('map_results_found').toUpperCase()}
                </span>
              </div>
              <span className="font-bold text-2xl md:text-3xl">{filteredReports.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Action Buttons Area (Mobile & Desktop) */}
      <div className={cn(
        "absolute right-4 z-[1500] flex flex-col gap-3 pointer-events-none transition-all duration-300",
        isFullscreen 
          ? "bottom-6"
          : isHudOpen
            ? "bottom-[52%] lg:bottom-24"
            : "bottom-28 lg:bottom-24"
      )}>
        <button
          type="button"
          onClick={() => setShowMobileLegend((prev) => !prev)}
          aria-label="Legjenda e ngjyrave të hartës"
          className={cn(
            "md:hidden w-14 h-14 border rounded-full shadow-[0_8px_30px_rgb(0,0,0,0.12)] flex items-center justify-center pointer-events-auto active:scale-95 transition-all",
            showMobileLegend
              ? "bg-blue-600 border-blue-600 text-white"
              : "bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-slate-200 dark:border-white/10 text-slate-900 dark:text-white",
          )}
          title="Legjenda e ngjyrave"
        >
          <Info className="w-6 h-6" />
        </button>
        <button 
          onClick={handleMyLocation}
          aria-label={t('map_my_location')}
          className="w-14 h-14 md:w-12 md:h-12 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-full shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none flex items-center justify-center text-slate-900 dark:text-white pointer-events-auto hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
          title={t('map_my_location')}
        >
          <LocateFixed className="w-7 h-7 md:w-6 md:h-6" />
        </button>
        <button 
          onClick={() => setIsHeatmapView(!isHeatmapView)}
          aria-label={t('map_heatmap')}
          aria-pressed={isHeatmapView}
          className={cn(
            "w-14 h-14 md:w-12 md:h-12 border rounded-full shadow-[0_8px_30px_rgb(0,0,0,0.12)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.16)] flex items-center justify-center pointer-events-auto active:scale-95 transition-all mt-3",
            isHeatmapView ? "bg-rose-600 border-rose-600 text-white shadow-rose-600/30" : "bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-slate-200/60 dark:border-white/10 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          )}
          title={t('map_heatmap')}
        >
          <Activity className="w-7 h-7 md:w-6 md:h-6" />
        </button>
        <button 
          onClick={handleResetMap}
          aria-label={t('map_reset')}
          className="w-14 h-14 md:w-12 md:h-12 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/60 dark:border-white/10 rounded-full shadow-[0_8px_30px_rgb(0,0,0,0.12)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.16)] flex items-center justify-center text-slate-900 dark:text-white pointer-events-auto hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all mt-3"
          title={t('map_reset')}
        >
          <RotateCcw className="w-7 h-7 md:w-6 md:h-6" />
        </button>
      </div>

      {/* Map Content */}
      <div data-tour="map-canvas" className="flex-1 w-full bg-slate-900 z-0 relative min-h-[60vh] md:min-h-[500px]">
        <div className="absolute inset-0">
          <MapContainer
            center={mapCenter}
            zoom={13}
            scrollWheelZoom={true}
            className="w-full h-full z-0"
            style={{ background: '#e2e8f0' }}
            zoomControl={false}
            maxBounds={KOSOVO_BOUNDS}
            maxBoundsViscosity={0.9}
            minZoom={7}
            maxZoom={18}
          >
          <ZoomControl position="bottomright" />
          <MapUpdater
            center={mapCenter}
            zoom={mapZoom}
            resizeKey={`${isHudOpen ? 'hud-open' : 'hud-closed'}-${isFullscreen ? 'fullscreen' : 'inline'}`}
            onMapClick={() => setActivePreviewReport(null)}
          />
          {/*
            `key` forces a remount: Leaflet only applies `className` when the layer is
            created, so switching day/night would otherwise keep the night filter applied.
          */}
          <TileLayer
            key={mapTheme}
            url={MAP_TILE_LAYERS[mapTheme].url}
            className={MAP_TILE_LAYERS[mapTheme].className}
            attribution={MAP_TILE_LAYERS[mapTheme].attribution}
          />

          {isHeatmapView ? (
            <HeatmapLayer points={heatmapPoints} />
          ) : (
            <MarkerClusterGroup chunkedLoading>
              {mappableReports.map(report => {
                const lat = Number(report.location?.lat);
                const lng = Number(report.location?.lng);
                if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

                return (
                  <Marker
                    key={report.id}
                    position={[lat, lng]}
                    icon={createCustomIcon(report.urgency)}
                    title={report.title || report.category}
                    alt={report.title || report.category}
                    eventHandlers={{
                      click: () => {
                        triggerHaptic('light');
                        setActivePreviewReport(report);
                        setMapCenter([lat, lng]);
                        setMapZoom((z) => Math.max(z, 15));
                      },
                    }}
                  />
                );
              })}
            </MarkerClusterGroup>
          )}
        </MapContainer>
        
        {/* Active Neighborhood Focus Pill (Apple Maps style) */}
        <AnimatePresence>
          {(selectedNeighborhood || isLocatingNeighborhood) && (
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto absolute left-1/2 top-20 z-[1200] flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1.5 text-xs font-bold text-slate-900 shadow-lg backdrop-blur-xl lg:top-6 dark:border-white/15 dark:bg-slate-900/95 dark:text-white"
            >
              <Navigation className={cn('h-3.5 w-3.5 text-blue-600 dark:text-cyan-400', isLocatingNeighborhood && 'animate-pulse')} aria-hidden="true" />
              <span>
                {isLocatingNeighborhood
                  ? `Duke u afruar te ${selectedNeighborhood}...`
                  : `${selectedNeighborhood}${selectedMunicipality ? ` · ${selectedMunicipality}` : ''}`}
              </span>
              <button
                type="button"
                onClick={() => setSelectedNeighborhood('')}
                aria-label="Hiq filtrin e lagjes"
                className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-950 dark:bg-white/10 dark:text-slate-300"
              >
                <X className="h-3 w-3" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Smooth Apple Maps Pin Preview Sheet */}
        <AnimatePresence>
          {activePreviewReport && (() => {
            const muni = activePreviewReport.location?.municipality || selectedMunicipality || 'Kosovë';
            const coverPhoto = activePreviewReport.images?.[0] || getMunicipalityPhoto(muni, 'day');
            const boosted = pulseStorage.boostedIds.includes(activePreviewReport.id);
            const totalSupport = (activePreviewReport.upvotes || 0) + (boosted ? 1 : 0);
            const isResolved = activePreviewReport.status === 'Resolved' || activePreviewReport.status === 'Closed';
            const parsedDate = Date.parse(activePreviewReport.createdAt || '');
            const daysOpen =
              !isResolved && Number.isFinite(parsedDate)
                ? Math.max(1, Math.floor((Date.now() - parsedDate) / 86_400_000))
                : null;
            return (
              <motion.div
                key={activePreviewReport.id}
                initial={{ opacity: 0, y: 28, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 24, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                className="absolute bottom-24 left-1/2 z-[1400] w-[calc(100%-1.5rem)] max-w-[380px] -translate-x-1/2 overflow-hidden rounded-[24px] border border-slate-200/90 bg-white/95 shadow-[0_24px_64px_-16px_rgba(15,23,42,0.35)] backdrop-blur-2xl lg:bottom-6 lg:left-auto lg:right-6 lg:translate-x-0 dark:border-white/15 dark:bg-slate-900/95"
              >
                <button
                  type="button"
                  aria-label={dt('Mbyll')}
                  onClick={() => setActivePreviewReport(null)}
                  className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md transition hover:bg-slate-950/85 active:scale-90"
                >
                  <X className="h-4 w-4" />
                </button>

                {coverPhoto && (
                  <div className="relative h-36 w-full overflow-hidden bg-slate-900">
                    <img
                      src={coverPhoto}
                      className="h-full w-full object-cover"
                      alt={activePreviewReport.title}
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/65 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                        <MunicipalityShield name={muni} size="xs" />
                        <span>{muni}</span>
                      </span>
                      <span className="rounded-full border border-white/20 bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                        {dt(activePreviewReport.category)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold text-white',
                      activePreviewReport.urgency === 'Kritike' ? 'bg-red-600' :
                      activePreviewReport.urgency === 'E lartë' ? 'bg-orange-500' :
                      activePreviewReport.urgency === 'Mesatare' ? 'bg-amber-500' :
                      'bg-emerald-600'
                    )}>
                      <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                      {getUrgencyLabel(activePreviewReport.urgency)}
                    </span>
                    <span className={cn(
                      'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                      isResolved
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                    )}>
                      {isResolved ? t('dash_resolved') : dt('Në Proces')}
                    </span>
                    {daysOpen !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {daysOpen}d në pritje
                      </span>
                    )}
                  </div>

                  <h3 className="mb-1.5 line-clamp-2 text-base font-black leading-snug tracking-tight text-slate-900 dark:text-white">
                    {activePreviewReport.title}
                  </h3>

                  {getReportTopic(activePreviewReport) && (
                    <p className="mb-2 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-200">
                      {getReportTopic(activePreviewReport)?.icon} {getReportTopic(activePreviewReport) && getReportTopicValueLabel(getReportTopic(activePreviewReport)!.id)}
                    </p>
                  )}

                  <div className="mb-3.5 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <p className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span>
                        {formatDistanceToNow(new Date(activePreviewReport.createdAt), { addSuffix: true, locale: sq })} {dt('nga')}{' '}
                        <strong className="font-semibold text-slate-800 dark:text-slate-200">{activePreviewReport.authorName}</strong>
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                      <span className="truncate">{activePreviewReport.location?.address || muni}</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleEndorsePreview(activePreviewReport)}
                      className={cn(
                        'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-black transition active:scale-95',
                        boosted
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-white',
                      )}
                    >
                      <Flame className={cn('h-3.5 w-3.5', boosted ? 'text-white' : 'text-orange-500')} aria-hidden="true" />
                      <span>{boosted ? `Mbështetur (${totalSupport})` : `Edhe mua (${totalSupport})`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedReportId(activePreviewReport.id);
                        setActivePreviewReport(null);
                      }}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3 text-xs font-black text-white transition hover:bg-blue-700 active:scale-95 dark:bg-white dark:text-slate-950"
                    >
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('map_details')}</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })()}
        </AnimatePresence>

        {/* Apple-Glass Interactive Color Legend (Desktop always visible; Mobile toggleable) */}
        <div
          className={cn(
            'absolute bottom-6 left-4 z-[1000] flex-col gap-2 rounded-[22px] border border-slate-200/85 bg-white/92 p-4 text-slate-900 shadow-[0_20px_50px_-14px_rgba(15,23,42,0.22)] backdrop-blur-xl transition-all duration-300 md:left-6 md:min-w-[265px] dark:border-white/15 dark:bg-slate-900/92 dark:text-white',
            selectedReportId
              ? 'hidden'
              : showMobileLegend
                ? 'flex max-w-[290px]'
                : 'hidden md:flex',
          )}
        >
          <div className="flex items-center justify-between border-b border-slate-200/75 pb-2 dark:border-white/10">
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-900 dark:text-white">
                {t('map_urgency_level')}
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                Prek ngjyrën për të filtruar pikat në hartë
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMobileLegend(false)}
              aria-label="Mbyll legjendën"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-500 md:hidden dark:bg-white/10 dark:text-slate-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {Object.entries(urgencyColors).map(([level, colorClass]) => {
              const isActive = legendFilters[level] !== false;
              const info = URGENCY_DESCRIPTIONS[level];
              const count = urgencyCounts[level] ?? 0;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setLegendFilters((prev) => ({ ...prev, [level]: !isActive }));
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2.5 rounded-xl px-2 py-1.5 text-left transition-all active:scale-[0.98]',
                    isActive
                      ? 'bg-slate-50/90 hover:bg-slate-100 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]'
                      : 'opacity-40 grayscale',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ring-2',
                        info?.dot || colorClass,
                      )}
                    >
                      <span className="h-1 w-1 rounded-full bg-white" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-xs font-extrabold leading-tight text-slate-900 dark:text-white">
                        {getUrgencyLabel(level)}
                      </span>
                      {info?.hint && (
                        <span className="block truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {info.hint}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums text-slate-700 shadow-2xs dark:bg-slate-800 dark:text-slate-200">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        </div>
      </div>

      {!isFullscreen && (
        <div className="space-y-4 border-t border-slate-200/70 bg-(--color-page) px-3 py-5 sm:px-6 dark:border-white/10">
          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-white/10 dark:bg-slate-900">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                  Harta Interaktive Komunale · {selectedMunicipality || 'Gjithë Kosova'}
                </span>
                <h2 className="font-serif text-lg font-black text-slate-900 sm:text-xl dark:text-white">
                  Çdo pikë në hartë lidhet me një raportim të verifikuar qytetar
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                  Zgjidhni komunën tuaj nga filtri sipër për të parë çështjet aktive të lagjes, urgjencën dhe partnerët lokalë që mbështesin transparencën në atë komunë.
                </p>
              </div>
              <AdBanner
                position="inline"
                slotIndex={1}
                slotLabel="Pozicioni 2 · Vitrinë Lokale pranë Hartës"
                municipality={selectedMunicipality || undefined}
                className="max-w-none"
              />
            </div>

            <AdBanner
              position="vertical"
              slotIndex={2}
              slotLabel="Pozicioni 3 · Shtylla Vertikale e Hartës"
              municipality={selectedMunicipality || undefined}
              className="max-w-none"
            />
          </div>

          <AdBanner
            position="banner"
            slotIndex={3}
            slotLabel="Pozicioni 4 · Brezi Përmbyllës i Hartës"
            municipality={selectedMunicipality || undefined}
            className="max-w-none"
          />
        </div>
      )}

      {selectedReportId && (() => {
        const selectedReport = reports.find(r => r.id === selectedReportId);
        if (!selectedReport) return null;
        return (
          <ReportDetailModal
            report={selectedReport}
            onClose={() => setSelectedReportId(null)}
          />
        );
      })()}
    </motion.div>
  );
}
