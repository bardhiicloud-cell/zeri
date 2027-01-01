import { isAcceptedForPublic } from '../lib/publicReportsApi';
import React, { useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, ZoomControl } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import 'leaflet/dist/leaflet.css';
import { useStore } from '../lib/store';
import { formatDistanceToNow } from 'date-fns';
import { sq } from 'date-fns/locale';
import { MapPin, Search, Filter, Layers, Clock, X, ChevronRight, Moon, Sun, Maximize, Minimize, LocateFixed, Activity, RotateCcw, Navigation, Info, ArrowRight, ExternalLink } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '../lib/utils';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CivicEndorseSeal } from '../components/CivicIcons';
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
import { normalizeSearch } from '../lib/adminNav';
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
  const [searchParams, setSearchParams] = useSearchParams();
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
  const [nearbyRadar, setNearbyRadar] = useState<{
    lat: number;
    lng: number;
    total: number;
    urgent: number;
  } | null>(null);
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
  // Deep-link `/harta?report=<id>` flies straight to that problem pin and opens its preview sheet
  const deepLinkedReportId = searchParams.get('report');
  React.useEffect(() => {
    if (!deepLinkedReportId || reports.length === 0) return;
    const match = reports.find((r) => r.id === deepLinkedReportId);
    if (!match) return;
    const lat = Number(match.location?.lat);
    const lng = Number(match.location?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setMapCenter([lat, lng]);
      setMapZoom(16);
    }
    setActivePreviewReport(match);
  }, [deepLinkedReportId, reports]);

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
      const hoodLower = normalizeSearch(normalizedHood);
      const selectedMuniKey = selectedMunicipality ? scopeKey(selectedMunicipality) : '';
      const matchingCoords = reports
        .filter((r) => {
          if (selectedMuniKey && scopeKey(r.location?.municipality || '') !== selectedMuniKey) return false;
          const hay = normalizeSearch([r.location?.address, r.title, r.description].filter(Boolean).join(' '));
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
        const uLat = position.coords.latitude;
        const uLng = position.coords.longitude;
        setMapCenter([uLat, uLng]);
        setMapZoom(15);

        // Compute 2km Haversine Civic Proximity Radar
        const toRad = (deg: number) => (deg * Math.PI) / 180;
        let nearTotal = 0;
        let nearUrgent = 0;
        for (const r of reports) {
          if (!isAcceptedForPublic(r.status)) continue;
          const rLat = Number(r.location?.lat);
          const rLng = Number(r.location?.lng);
          if (!Number.isFinite(rLat) || !Number.isFinite(rLng)) continue;
          const dLat = toRad(rLat - uLat);
          const dLng = toRad(rLng - uLng);
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(uLat)) * Math.cos(toRad(rLat)) * Math.sin(dLng / 2) ** 2;
          const distKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          if (distKm <= 2) {
            nearTotal += 1;
            if (r.urgency === 'Kritike' || r.urgency === 'E lartë') nearUrgent += 1;
          }
        }
        setNearbyRadar({ lat: uLat, lng: uLng, total: nearTotal, urgent: nearUrgent });
        toast.success(
          nearTotal > 0
            ? `Afër jush (2 km): ${nearTotal} raportime publike.`
            : 'Pozicioni juaj u gjet — 0 raportime të hapura në rreze 2 km.',
        );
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

    const neighborhoodQuery = normalizeSearch(selectedNeighborhood);
    const selectedMuniKey = selectedMunicipality ? scopeKey(selectedMunicipality) : '';

    return reports.filter((report) => {
      if (!isVisibleToViewer(report)) return false;

      if (selectedMuniKey && scopeKey(report.location?.municipality || '') !== selectedMuniKey) return false;

      if (neighborhoodQuery) {
        const searchableText = normalizeSearch(
          [report.location?.address, report.title, report.description].filter(Boolean).join(' '),
        );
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

      {/* Bounded Interactive Map Viewport: all HUDs, Legend & Action Buttons stay strictly inside */}
      <div
        className={cn(
          'relative w-full overflow-hidden bg-slate-900',
          isFullscreen ? 'flex-1 h-full' : 'h-[72dvh] min-h-[560px] max-h-[820px]',
        )}
      >
      {/* Floating Waze-style 2km GPS Civic Proximity Radar Pill */}
      {nearbyRadar && (
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-[2100] flex max-w-[94vw] -translate-x-1/2 items-center gap-2.5 rounded-full border border-blue-400/40 bg-slate-950/90 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur-xl">
          <span className="h-2 w-2 shrink-0 animate-ping rounded-full bg-emerald-400" aria-hidden="true" />
          <span className="truncate">
            Afër jush (2 km): <strong>{nearbyRadar.total}</strong> çështje
            {nearbyRadar.urgent > 0 ? ` (${nearbyRadar.urgent} urgjente)` : ''}
          </span>
          <Link
            to={`/raporto?lat=${nearbyRadar.lat.toFixed(5)}&lng=${nearbyRadar.lng.toFixed(5)}`}
            className="shrink-0 rounded-full bg-blue-600 px-3 py-1 text-[11px] font-black text-white transition hover:bg-blue-500"
          >
            Raporto këtu →
          </Link>
          <button
            type="button"
            onClick={() => setNearbyRadar(null)}
            aria-label="Mbyll radarin"
            className="rounded-full p-1 text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* Mobile Floating Search & Quick Neighborhood Pill Bar */}
      {!isFullscreen && (
        <div data-tour="map-search" className="lg:hidden absolute top-3 left-3 right-3 z-[2000] pointer-events-none space-y-2">
          <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/85 dark:border-white/15 rounded-2xl shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] transition-all duration-300 flex items-center p-1.5 pointer-events-auto text-slate-900 dark:text-white gap-1">
            <div className="w-9 h-9 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 pl-1">
              {selectedMunicipality ? (
                <MunicipalityShield name={selectedMunicipality} size="sm" />
              ) : (
                <Search className="w-4 h-4" />
              )}
            </div>
            <div className="flex-1 relative h-10 min-w-0">
              <select aria-label={dt('Komuna')}
                value={selectedMunicipality}
                onChange={(e) => handleMunicipalityChange(e.target.value)}
                className="absolute inset-0 w-full h-full bg-transparent font-extrabold text-slate-900 dark:text-white text-sm outline-none tracking-tight cursor-pointer appearance-none pl-1.5 pr-6 z-10 truncate"
              >
                <option value="">{t('map_all_kosovo')} ({KOSOVO_MUNICIPALITIES.length})</option>
                {KOSOVO_MUNICIPALITIES.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none z-0">
                 <ChevronRight className="w-4 h-4 text-slate-400 rotate-90" />
              </div>
            </div>
            <button 
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsHudOpen(!isHudOpen);
              }}
              aria-label={isHudOpen ? dt('Mbyll filtrat') : dt('Hap filtrat')}
              aria-expanded={isHudOpen}
              className={cn(
                "relative inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition shrink-0",
                isHudOpen
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-slate-100/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200/80"
              )}
            >
              {isHudOpen ? <X className="w-4 h-4" /> : <Filter className="w-4 h-4" />}
              <span>Filtrat</span>
              {(Boolean(selectedTopic) || Boolean(selectedNeighborhood) || activeFilter !== 'map_all' || Object.values(legendFilters).some(v => v === false)) && !isHudOpen && (
                <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" />
              )}
            </button>
          </div>

          {selectedMunicipality && currentNeighborhoods.length > 0 && (
            <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 pr-12">
              <button
                type="button"
                onClick={() => handleNeighborhoodSelect('')}
                className={cn(
                  "shrink-0 min-h-7 rounded-full px-3 py-1 text-[11px] font-extrabold backdrop-blur-xl border shadow-sm transition active:scale-95",
                  !selectedNeighborhood
                    ? "bg-blue-600 border-blue-600 text-white"
                    : "bg-white/92 dark:bg-slate-900/92 border-slate-200/80 dark:border-white/15 text-slate-700 dark:text-slate-200"
                )}
              >
                Të gjitha lagjet
              </button>
              {currentNeighborhoods.slice(0, 10).map((nb) => (
                <button
                  key={nb}
                  type="button"
                  onClick={() => handleNeighborhoodSelect(nb)}
                  className={cn(
                    "shrink-0 min-h-7 rounded-full px-3 py-1 text-[11px] font-bold backdrop-blur-xl border shadow-sm transition active:scale-95",
                    selectedNeighborhood === nb
                      ? "bg-blue-600 border-blue-600 text-white"
                      : "bg-white/92 dark:bg-slate-900/92 border-slate-200/80 dark:border-white/15 text-slate-700 dark:text-slate-200"
                  )}
                >
                  {nb}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Desktop HUD Container (Apple Maps Frosted Glass) */}
      <div className={cn(
        "hidden lg:flex absolute z-[1000] flex-col gap-2.5 pointer-events-none transition-all duration-500 max-h-[calc(100%-2rem)]",
        selectedReportId && "hidden",
        isHudOpen 
          ? "top-4 left-4 w-[332px]" 
          : "top-4 -left-[314px] w-[332px]"
      )}>
        
        {/* Toggle Button for Desktop */}
        <button 
          type="button"
          onClick={() => setIsHudOpen(!isHudOpen)}
          aria-label={isHudOpen ? dt('Mbyll panelin e hartës') : dt('Hap panelin e hartës')}
          aria-expanded={isHudOpen}
          className={cn(
            "absolute z-[1001] transition-all duration-500 pointer-events-auto flex items-center justify-center shadow-lg backdrop-blur-xl",
            isHudOpen 
              ? "top-3 -right-11 bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-white p-2.5 rounded-full border border-slate-200/85 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-slate-800"
              : "top-3 left-[328px] bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white p-3 rounded-2xl border border-slate-200/85 dark:border-white/15 shadow-md hover:scale-105"
          )}
        >
          {isHudOpen ? <X className="w-4 h-4" /> : <ChevronRight className="w-5 h-5" />}
        </button>

        {/* Main Controls Panel (Desktop Apple Glass) */}
        <div className="bg-white/94 dark:bg-slate-900/94 backdrop-blur-2xl border border-slate-200/85 dark:border-white/15 rounded-[24px] shadow-[0_20px_50px_-16px_rgba(15,23,42,0.22)] transition duration-300 overflow-hidden pointer-events-auto text-slate-900 dark:text-white">
          <div className="px-4 py-3.5 border-b border-slate-200/75 dark:border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 bg-blue-50 dark:bg-blue-500/15 border border-blue-100 dark:border-blue-400/20 rounded-xl flex items-center justify-center shrink-0">
                {selectedMunicipality ? (
                  <MunicipalityShield name={selectedMunicipality} size="sm" />
                ) : (
                  <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="font-black text-sm tracking-tight leading-none text-slate-900 dark:text-white truncate">
                  {selectedMunicipality ? `Komuna e ${selectedMunicipality}` : t('map_navigator')}
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 truncate">
                  {t('map_location_system')}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-700 dark:text-emerald-300 shrink-0">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {filteredReports.length}
            </span>
          </div>
          
          <div className="p-4 space-y-3">
            <div className="space-y-1">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-0.5">
                {t('map_search_city')}
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                <select 
                  aria-label={dt('Komuna')}
                  value={selectedMunicipality}
                  onChange={(e) => handleMunicipalityChange(e.target.value)}
                  className="w-full pl-8 pr-8 py-2.5 bg-slate-100/80 dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 rounded-xl font-bold text-slate-900 dark:text-white text-xs outline-none transition focus:border-blue-500 cursor-pointer"
                >
                  <option value="">{t('map_all_kosovo')} ({KOSOVO_MUNICIPALITIES.length})</option>
                  {KOSOVO_MUNICIPALITIES.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>

            {selectedMunicipality && currentNeighborhoods.length > 0 && (
              <div className="space-y-1 animate-in fade-in slide-in-from-top-1 duration-200">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400 ml-0.5 flex items-center gap-1">
                  <Navigation className="w-3 h-3" /> {dt('Filtro sipas Lagjes')}
                </label>
                <select 
                  aria-label={dt('Lagjet e Qytetit')}
                  value={selectedNeighborhood}
                  onChange={(e) => handleNeighborhoodSelect(e.target.value)}
                  className="w-full px-3 py-2.5 bg-blue-50/70 dark:bg-slate-800/90 border border-blue-200/80 dark:border-blue-500/25 rounded-xl font-bold text-slate-900 dark:text-white text-xs outline-none transition focus:border-blue-500 cursor-pointer"
                >
                  <option value="">{dt('TË GJITHA LAGJET')} ({currentNeighborhoods.length})</option>
                  {currentNeighborhoods.map(n => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="map-topic-filter" className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-0.5">{dt('Tema e raportimit')}</label>
              <select
                id="map-topic-filter"
                value={selectedTopic}
                onChange={event => setSelectedTopic(event.target.value)}
                className="w-full px-3 py-2.5 bg-slate-100/80 dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 rounded-xl font-bold text-slate-900 dark:text-white text-xs outline-none transition focus:border-blue-500 cursor-pointer"
              >
                <option value="">{dt('Të gjitha temat')}</option>
                {REPORT_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{getReportTopicValueLabel(topic.id)}</option>)}
              </select>
            </div>

            {/* 3-Mode Direct Map Layer Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-white/10 rounded-xl">
              {([
                { id: 'light', label: 'Ditë', icon: Sun },
                { id: 'satellite', label: 'Satelit', icon: Layers },
                { id: 'dark', label: 'Natë', icon: Moon },
              ] as const).map((mode) => {
                const ModeIcon = mode.icon;
                const active = mapTheme === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setMapTheme(mode.id)}
                    className={cn(
                      "min-h-8 py-1.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1 transition",
                      active
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    )}
                  >
                    <ModeIcon className="w-3.5 h-3.5" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-white/10 rounded-xl">
               {['map_all', 'map_urgent', 'map_critical'].map(f => (
                 <button 
                   key={f}
                   type="button"
                   onClick={() => setActiveFilter(f)} 
                   className={cn(
                     "min-h-8 py-1.5 rounded-lg text-[11px] font-extrabold tracking-normal transition",
                     activeFilter === f
                       ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-2xs'
                       : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                   )}
                 >
                   {getUrgencyTranslation(f)}
                 </button>
               ))}
            </div>

            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="w-full min-h-9 py-2 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-white/10 rounded-xl font-bold text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/80 transition flex items-center justify-center gap-1.5"
            >
              {isFullscreen ? <><Minimize className="w-3.5 h-3.5" /> {t('map_minimize')}</> : <><Maximize className="w-3.5 h-3.5" /> {t('map_fullscreen')}</>}
            </button>
          </div>
        </div>
      </div>

      {/* Backdrop Dimmer for Mobile Bottom Sheet */}
      <AnimatePresence>
        {isHudOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsHudOpen(false)}
            className="lg:hidden fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-[10000] cursor-pointer"
          />
        )}
      </AnimatePresence>

      {/* Mobile Bottom Sheet Filter Panel — Apple Maps Frosted Glass */}
      <div className={cn(
        "lg:hidden fixed inset-x-0 bottom-0 z-[10001] bg-white/96 dark:bg-slate-900/96 backdrop-blur-2xl border-t border-slate-200/90 dark:border-white/15 rounded-t-[28px] transition-transform duration-300 ease-out pointer-events-auto shadow-[0_-20px_50px_-16px_rgba(15,23,42,0.35)] max-h-[85dvh] flex flex-col text-slate-900 dark:text-white",
        selectedReportId && "hidden",
        isHudOpen ? "translate-y-0" : "translate-y-full"
      )}>
        <div className="px-5 pt-3 pb-3 border-b border-slate-200/75 dark:border-white/10 shrink-0">
          <div className="w-10 h-1 bg-slate-300 dark:bg-white/20 rounded-full mx-auto mb-3" />
          <div className="flex justify-between items-center gap-3">
            <div>
              <h3 className="font-black text-slate-900 dark:text-white tracking-tight text-base flex items-center gap-2">
                <Filter className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                {t('map_filters')}
              </h3>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Filtro komunën, lagjen, temën dhe ngjyrat e urgjencës
              </p>
            </div>
            <button
              type="button"
              aria-label={dt('Mbyll')}
              onClick={() => setIsHudOpen(false)}
              className="w-9 h-9 bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 rounded-full flex items-center justify-center text-slate-700 dark:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
          {/* 1. Municipality */}
          <div className="space-y-1.5">
            <label htmlFor="map-muni-filter-mobile" className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
              Komuna (38)
            </label>
            <select
              id="map-muni-filter-mobile"
              value={selectedMunicipality}
              onChange={(e) => handleMunicipalityChange(e.target.value)}
              className="w-full rounded-xl border border-slate-200/90 dark:border-white/10 bg-slate-50 dark:bg-slate-800/90 px-3.5 py-3 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
            >
              <option value="">{t('map_all_kosovo')} ({KOSOVO_MUNICIPALITIES.length})</option>
              {KOSOVO_MUNICIPALITIES.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          {/* 2. Neighborhood Fly-To */}
          {selectedMunicipality && currentNeighborhoods.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-blue-100 bg-blue-50/50 p-3 dark:border-blue-500/20 dark:bg-blue-950/20">
              <label htmlFor="map-nb-filter-mobile" className="text-[11px] font-extrabold text-blue-700 dark:text-blue-300 tracking-wider uppercase flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5" /> Lagjet e Qytetit ({selectedMunicipality})
              </label>
              <select
                id="map-nb-filter-mobile"
                value={selectedNeighborhood}
                onChange={(e) => handleNeighborhoodSelect(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-blue-200/80 dark:border-white/10 rounded-xl font-bold text-slate-900 dark:text-white text-sm outline-none focus:border-blue-500"
              >
                <option value="">{dt('TË GJITHA LAGJET')} ({currentNeighborhoods.length})</option>
                {currentNeighborhoods.map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          )}

          {/* 3. Topic */}
          <div className="space-y-1.5">
            <label htmlFor="map-topic-filter-mobile" className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
              {dt('Tema e raportimit')}
            </label>
            <select
              id="map-topic-filter-mobile"
              value={selectedTopic}
              onChange={event => setSelectedTopic(event.target.value)}
              className="w-full rounded-xl border border-slate-200/90 dark:border-white/10 bg-slate-50 dark:bg-slate-800/90 px-3.5 py-3 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
            >
              <option value="">{dt('Të gjitha temat')}</option>
              {REPORT_TOPICS.map(topic => <option key={topic.id} value={topic.id}>{getReportTopicValueLabel(topic.id)}</option>)}
            </select>
          </div>

          {/* 4. Urgency Quick Segmented Control */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
              {t('map_urgency_level')}
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90">
              {['map_all', 'map_urgent', 'map_critical'].map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFilter(f)}
                  className={cn(
                    "min-h-9 py-2 font-extrabold text-xs rounded-lg transition active:scale-[0.98] flex items-center justify-center gap-1.5",
                    activeFilter === f
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300'
                  )}
                >
                  {activeFilter === f && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                  {getUrgencyTranslation(f)}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Interactive Color Legend inside Mobile Sheet */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
              Ngjyrat e Pikave (Prek për të filtruar)
            </label>
            <div className="grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-white/10 dark:bg-slate-800/40">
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
                      'flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-all',
                      isActive
                        ? 'bg-white shadow-2xs dark:bg-slate-900/90'
                        : 'opacity-45 grayscale'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={cn('flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ring-2', info?.dot || colorClass)}>
                        <span className="h-1 w-1 rounded-full bg-white" />
                      </span>
                      <div className="min-w-0">
                        <span className="block text-xs font-extrabold text-slate-900 dark:text-white">
                          {getUrgencyLabel(level)}
                        </span>
                        {info?.hint && (
                          <span className="block truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            {info.hint}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Direct Map Display Mode */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
              {t('map_display')}
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90">
              {([
                { id: 'light', label: 'Ditë', icon: Sun },
                { id: 'satellite', label: 'Satelit', icon: Layers },
                { id: 'dark', label: 'Natë', icon: Moon },
              ] as const).map((mode) => {
                const ModeIcon = mode.icon;
                const active = mapTheme === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setMapTheme(mode.id)}
                    className={cn(
                      "min-h-9 py-2 rounded-lg font-extrabold text-xs flex items-center justify-center gap-1.5 transition",
                      active
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                        : "text-slate-600 dark:text-slate-300"
                    )}
                  >
                    <ModeIcon className="w-3.5 h-3.5" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sticky Mobile Action Footer */}
        <div className="shrink-0 border-t border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 px-5 py-3.5 pb-6 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              handleResetMap();
              setSelectedTopic('');
              setActiveFilter('map_all');
              setLegendFilters({});
            }}
            className="min-h-11 rounded-xl border border-slate-200 dark:border-white/15 px-4 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition"
          >
            Rivendos
          </button>
          <button
            type="button"
            onClick={() => setIsHudOpen(false)}
            className="flex-1 min-h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black tracking-wide shadow-sm transition active:scale-[0.99] flex items-center justify-center gap-2"
          >
            <span>Shfaq në Hartë ({filteredReports.length})</span>
          </button>
        </div>
      </div>

      {/* Floating Action Buttons Area (Strictly inside map canvas, top-right) */}
      <div
        className={cn(
          'absolute right-3.5 z-[1500] flex flex-col gap-2 pointer-events-none transition-all duration-300',
          isFullscreen
            ? 'top-20'
            : selectedMunicipality && currentNeighborhoods.length > 0
              ? 'top-28 lg:top-4'
              : 'top-18 lg:top-4',
        )}
      >
        <button
          type="button"
          onClick={() => setShowMobileLegend((prev) => !prev)}
          aria-label="Legjenda e ngjyrave të hartës"
          className={cn(
            'md:hidden flex h-11 w-11 items-center justify-center rounded-full border shadow-lg pointer-events-auto active:scale-95 transition-all',
            showMobileLegend
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-slate-200 dark:border-white/15 text-slate-900 dark:text-white',
          )}
          title="Legjenda e ngjyrave"
        >
          <Info className="h-5 w-5" />
        </button>
        <button 
          onClick={handleMyLocation}
          aria-label={t('map_my_location')}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-900 shadow-lg backdrop-blur-md pointer-events-auto transition-all hover:bg-slate-100 active:scale-95 dark:border-white/15 dark:bg-slate-900/95 dark:text-white dark:hover:bg-slate-800"
          title={t('map_my_location')}
        >
          <LocateFixed className="h-5 w-5" />
        </button>
        <button 
          onClick={() => setIsHeatmapView(!isHeatmapView)}
          aria-label={t('map_heatmap')}
          aria-pressed={isHeatmapView}
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-full border shadow-lg pointer-events-auto transition-all active:scale-95',
            isHeatmapView ? 'bg-rose-600 border-rose-600 text-white' : 'bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-slate-200 dark:border-white/15 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
          title={t('map_heatmap')}
        >
          <Activity className="h-5 w-5" />
        </button>
        <button 
          onClick={handleResetMap}
          aria-label={t('map_reset')}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-900 shadow-lg backdrop-blur-md pointer-events-auto transition-all hover:bg-slate-100 active:scale-95 dark:border-white/15 dark:bg-slate-900/95 dark:text-white dark:hover:bg-slate-800"
          title={t('map_reset')}
        >
          <RotateCcw className="h-5 w-5" />
        </button>
      </div>

      {/* Map Content */}
      <div data-tour="map-canvas" className="relative h-full w-full bg-slate-900 z-0">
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

                  <h3 className="mb-1 line-clamp-2 text-base font-black leading-snug tracking-tight text-slate-900 dark:text-white">
                    {activePreviewReport.title}
                  </h3>

                  {activePreviewReport.description && (
                    <p className="mb-2.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {activePreviewReport.description}
                    </p>
                  )}

                  {getReportTopic(activePreviewReport) && (
                    <p className="mb-2.5 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                      {getReportTopic(activePreviewReport) && getReportTopicValueLabel(getReportTopic(activePreviewReport)!.id)}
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
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" />
                      <span className="truncate">{activePreviewReport.location?.address || muni}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEndorsePreview(activePreviewReport)}
                      className={cn(
                        'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black transition active:scale-95',
                        boosted
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-white',
                      )}
                    >
                      <CivicEndorseSeal className="h-4 w-4" active={boosted} />
                      <span>{totalSupport}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedReportId(activePreviewReport.id);
                        setActivePreviewReport(null);
                      }}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-black text-white shadow-xs transition hover:bg-blue-700 active:scale-95"
                    >
                      <span>Hap Raportimin</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <Link
                      to={`/detailed-registry?report=${encodeURIComponent(activePreviewReport.id)}`}
                      aria-label="Hap në Regjistrin e Raportimeve"
                      title="Hap në Regjistër"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-blue-300 hover:text-blue-700 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            );
          })()}
        </AnimatePresence>

        {/* Apple-Glass Interactive Color Legend (Bottom-Right clear of Navigatori & ZoomControl) */}
        <div
          className={cn(
            'absolute bottom-4 left-3 z-[1000] flex-col gap-1.5 rounded-[20px] border border-slate-200/85 bg-white/94 p-3.5 text-slate-900 shadow-[0_18px_44px_-14px_rgba(15,23,42,0.22)] backdrop-blur-xl transition-all duration-300 md:left-auto md:right-16 md:w-[255px] dark:border-white/15 dark:bg-slate-900/94 dark:text-white',
            selectedReportId || activePreviewReport
              ? 'hidden'
              : showMobileLegend
                ? 'flex max-w-[275px]'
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
      </div>

      {!isFullscreen && (
        <div className="border-t border-slate-200/70 bg-(--color-page) px-3 py-4 sm:px-6 dark:border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col gap-3">
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:flex-row sm:items-center dark:border-white/10 dark:bg-slate-900">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                    Harta Komunale · {selectedMunicipality || '38 Komunat'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {filteredReports.length} raportime në pamje
                  </span>
                </div>
                <h2 className="text-sm font-black text-slate-900 sm:text-base dark:text-white">
                  Klikoni çdo pikë në hartë për foton, urgjencën dhe statusin e zgjidhjes
                </h2>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  to="/raporto"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-extrabold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                >
                  <span>+ Raporto pikë të re</span>
                </Link>
                <Link
                  to="/detailed-registry"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-800 transition hover:border-blue-300 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>Lista e plotë</span>
                </Link>
              </div>
            </div>

            <AdBanner
              position="banner"
              slotIndex={1}
              slotLabel="Partner i Hartës"
              municipality={selectedMunicipality || undefined}
              className="max-w-none"
            />
          </div>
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
