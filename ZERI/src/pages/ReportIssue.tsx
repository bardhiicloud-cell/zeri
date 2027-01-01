import SubmissionJourney from '../components/SubmissionJourney';
import { AuraHero, AuraOrbit } from '../components/aura/Aura';
import { dt } from '@/src/lib/dt';
import React, { useState, useEffect, useRef, Component } from 'react';
import toast from 'react-hot-toast';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useStore } from '../lib/store';
import { useLanguage } from '../lib/LanguageContext';
import { Camera, MapPin, AlertCircle, CheckCircle2, ChevronRight, Loader2, ArrowLeft, ShieldAlert, FileText, Music, X, Mic, MicOff } from 'lucide-react';
import AdBanner from '../components/AdBanner.tsx';
import { CitizenRightsStrip } from '../components/CitizenRightsStrip';
import { useLocation, useNavigate } from 'react-router-dom';
import { UrgentLevel } from '../types';
import { cn } from '../lib/utils';
import { getAccountabilityDueDate, getAccountabilityProfile } from '../lib/accountability';
import { MUNICIPAL_DIRECTORATES, SECTOR_CATALOG, LEVEL_LABEL, checkLocation, nearestMunicipality, sectorByName, sectorLabel, suggestSectors, type MunicipalDirectoratePreset } from '../lib/sectorCatalog';
import { buildSmartReportAssist, resolveCanonicalSector } from '../lib/smartReportAssist';
import { applyZeriWatermark, isDuplicateMedia, probeImageReadable, rotateImageFile90 } from '../lib/mediaPipeline';
import { evaluateSubmissionQuality, getCooldownStatus, polishCitizenText, recordAbuseStrike } from '../lib/civicStrikeGuard';
import { ImagePreviewCard, UploadDropzone } from '../components/ui/CivicPrimitives';


import { KOSOVO_MUNICIPALITIES, MUNICIPALITY_COORDINATES } from '../lib/constants';
import { getReportTopicValueLabel, REPORT_TOPICS } from '../lib/reportTopics';
import { isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { compressImage, looksLikeImage } from '../lib/imageCompress';
import { scanMediaWithGemini, verifySubmissionWithAI, type CaptureSource, type ContentVerificationResult, type MediaVerificationResult } from '../lib/aiMediaScanner';
import { uploadReportPhotoViaApi } from '../lib/reportPhotoUpload';
import { auth, db, uploadFileToStorage, MAX_UPLOAD_BYTES, MAX_REPORT_VIDEO_BYTES, REPORT_MEDIA_LIMITS, formatBytes } from '../lib/firebase';
import { authHeaders } from '../lib/apiAuth';
import { doc, setDoc, getDocFromServer, collection, serverTimestamp } from 'firebase/firestore';
import { fetchWithTimeout, isJsonResponse, withTimeout, TimeoutError } from '../lib/timeouts';
import { apiReady, markApiUnavailable } from '../lib/apiAvailability';
import { createTrackingId, saveGuestReportHistory } from '../lib/session';
import { ensureReportSession } from '../lib/reportSession';


import { validations } from '../lib/validations';
import { handleFirebaseError } from '../lib/errorHandler';

// Fix for default Leaflet icon in React
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

function MapUpdater({ mapCenter }: { mapCenter: [number, number] }) {
  const map = useMapEvents({
    click() {
      // The parent uses click differently via LocationMarker, but map doesn't trigger here unless we intercept
    }
  });
  
  React.useEffect(() => {
    map.flyTo(mapCenter, Math.max(map.getZoom(), 16));
  }, [mapCenter[0], mapCenter[1], map]);

  return null;
}

// Safe Kosovo Municipality Mapping Helper to resolve standardizing OpenStreetMap names
const mapToKosovoMunicipality = (name: string): string => {
  if (!name) return '';
  const n = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  
  const mappings: Record<string, string> = {
    'pristina': 'Prishtinë',
    'prishtina': 'Prishtinë',
    'prishtine': 'Prishtinë',
    'pec': 'Pejë',
    'peja': 'Pejë',
    'peje': 'Pejë',
    'gnjilane': 'Gjilan',
    'gjilani': 'Gjilan',
    'gjilan': 'Gjilan',
    'prizren': 'Prizren',
    'prizreni': 'Prizren',
    'urosevac': 'Ferizaj',
    'ferizaj': 'Ferizaj',
    'dakovica': 'Gjakovë',
    'gjakova': 'Gjakovë',
    'gjakove': 'Gjakovë',
    'mitrovica': 'Mitrovicë',
    'mitrovice': 'Mitrovicë',
    'kosovska mitrovica': 'Mitrovicë',
    'mitrovica e veriut': 'Mitrovica e Veriut',
    'severna mitrovica': 'Mitrovica e Veriut',
    'vushtrri': 'Vushtrri',
    'vucitrn': 'Vushtrri',
    'podujeva': 'Podujevë',
    'podujeve': 'Podujevë',
    'podujevo': 'Podujevë',
    'fushe kosove': 'Fushë Kosovë',
    'kosovo polje': 'Fushë Kosovë',
    'skenderaj': 'Skenderaj',
    'srbica': 'Skenderaj',
    'drenas': 'Drenas',
    'glogovac': 'Drenas',
    'gllogoc': 'Drenas',
    'suhareke': 'Suharekë',
    'suva reka': 'Suharekë',
    'suhareka': 'Suharekë',
    'rahovec': 'Rahovec',
    'orahovac': 'Rahovec',
    'malisheve': 'Malishevë',
    'malisevo': 'Malishevë',
    'malisheva': 'Malishevë',
    'kamenice': 'Kamenicë',
    'kamenica': 'Kamenicë',
    'kosovska kamenica': 'Kamenicë',
    'viti': 'Viti',
    'vitina': 'Viti',
    'decan': 'Deçan',
    'decani': 'Deçan',
    'kline': 'Klinë',
    'klina': 'Klinë',
    'lipjan': 'Lipjan',
    'lipljan': 'Lipjan',
    'istog': 'Istog',
    'istok': 'Istog',
    'kacanik': 'Kaçanik',
    'shtime': 'Shtime',
    'stimlje': 'Shtime',
    'dragash': 'Dragash',
    'dragas': 'Dragash',
    'obiliq': 'Obiliq',
    'obilic': 'Obiliq',
    'novoberde': 'Novobërdë',
    'novo brdo': 'Novobërdë',
    'artana': 'Novobërdë',
    'artane': 'Novobërdë',
    'shterpce': 'Shtërpcë',
    'strpce': 'Shtërpcë',
    'junik': 'Junik',
    'hani i elezit': 'Hani i Elezit',
    'general jankovic': 'Hani i Elezit',
    'elez han': 'Hani i Elezit',
    'gracanice': 'Graçanicë',
    'gracanica': 'Graçanicë',
    'ranillug': 'Ranillug',
    'ranilug': 'Ranillug',
    'partesh': 'Partesh',
    'partes': 'Partesh',
    'kllokot': 'Kllokot',
    'klokot': 'Kllokot',
    'mamushe': 'Mamushë',
    'mamusa': 'Mamushë',
    'leposaviq': 'Leposaviq',
    'leposavic': 'Leposaviq',
    'zubin potok': 'Zubin Potok',
    'zvecan': 'Zveçan',
    'zvecane': 'Zveçan'
  };

  if (mappings[n]) return mappings[n];

  for (const key of Object.keys(mappings)) {
    if (n.includes(key) || key.includes(n)) {
      return mappings[key];
    }
  }

  const exactMatch = KOSOVO_MUNICIPALITIES.find(
    m => m.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === n
  );
  if (exactMatch) return exactMatch;

  return '';
};

// Error Boundary for the Leaflet Map to prevent entire app crashes in sandboxed iframes
class SafeMapContainer extends Component<any, any> {
  state = { hasError: false };

  constructor(props: any) {
    super(props);
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("Leaflet Map crash intercepted gracefully:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-800 border-2 border-dashed border-neutral-300 rounded-xl p-8 text-center">
          <MapPin className="w-12 h-12 text-indigo-600 mb-3 animate-pulse" />
          <h4 className="font-bold text-[var(--color-text)] dark:text-white text-sm uppercase tracking-wider">{dt(`Harta interaktive po ngarkohet...`)}</h4>
          <p className="text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted)] mt-2 max-w-sm leading-relaxed">{dt(`Ju mund të vazhdoni duke shkruar adresën tuaj ose duke përdorur butonin GPS më lart për të zbuluar automatikisht vendndodhjen.`)}</p>
        </div>
      );
    }
    return (this as any).props.children;
  }
}

function LocationMarker({ position, setPosition, setAddress, setMunicipality, preventSearchRef }: { position: [number, number], setPosition: (pos: [number, number]) => void, setAddress: (addr: string) => void, setMunicipality: (m: string) => void, preventSearchRef?: React.MutableRefObject<boolean> }) {
  useMapEvents({
    async click(e) {
      const lat = e.latlng.lat;
      const lng = e.latlng.lng;
      setPosition([lat, lng]);
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
        const data = await res.json();
        if (data && data.address) {
          const city = data.address.city || data.address.town || data.address.village || data.address.municipality;
          if (city) {
            const exactCommune = mapToKosovoMunicipality(city);
            if (exactCommune) {
              setMunicipality(exactCommune); 
            }
          }
          if (!city || !mapToKosovoMunicipality(city)) {
            const near = nearestMunicipality(lat, lng);
            if (near && near.km < 25) setMunicipality(near.name);
          }
          if (preventSearchRef) preventSearchRef.current = true;
          setAddress(data.display_name);
        }
      } catch (err) {
         console.error(err);
      }
    },
  });

  return (
    <>
      <MapUpdater mapCenter={position} />
      <Marker position={position} />
    </>
  );
}

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
      return;
    }
    const img = new Image();
    img.src = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX_WIDTH = 800;
      const scaleSize = MAX_WIDTH / img.width;
      canvas.width = MAX_WIDTH;
      canvas.height = img.height * scaleSize;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = error => reject(error);
  });
};

function getSimulatedIP() {
  return "Private";
}

import { motion } from 'framer-motion';
import { askConfirm } from '../lib/dialogs';

export default function ReportIssue() {
  const { t, dt } = useLanguage();
  const bannedIPs = useStore(state => state.bannedIPs);
  const currentIP = getSimulatedIP();
  const isBanned = bannedIPs.includes(currentIP);

  const addReport = useStore(state => state.addReport);
  const currentUser = useStore(state => state.currentUser);
  const addPoints = useStore(state => state.addPoints);
  const categories = useStore(state => state.categories);
  const navigate = useNavigate();
  const routeLocation = useLocation();

  const [step, setStep] = useState(1);
  const [submittedReportId, setSubmittedReportId] = useState('');
  const [isDictating, setIsDictating] = useState(false);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const startTime = useRef(Date.now());

  const toggleVoiceDictation = () => {
    if (isDictating) {
      speechRecRef.current?.stop();
      speechRecRef.current = null;
      setIsDictating(false);
      return;
    }
    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      toast.error('Shfletuesi juaj nuk e mbështet diktimin me zë. Shkruani përshkrimin direkt.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'sq-AL';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const chunks: string[] = [];
        for (let i = 0; i < ev.results.length; i += 1) {
          const item = ev.results[i]?.[0]?.transcript?.trim();
          if (item) chunks.push(item);
        }
        const spoken = chunks.join(' ').trim();
        if (spoken) {
          setDescription((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          setErrors((prev) => (prev.description ? { ...prev, description: '' } : prev));
          toast.success('Teksti i diktuar u shtua!');
        }
      };
      rec.onerror = () => {
        setIsDictating(false);
        speechRecRef.current = null;
        toast.error('Mikrofoni nuk u lexua. Kontrolloni lejet e mikrofonit.');
      };
      rec.onend = () => {
        setIsDictating(false);
        speechRecRef.current = null;
      };
      speechRecRef.current = rec;
      setIsDictating(true);
      rec.start();
    } catch {
      setIsDictating(false);
      toast.error('Diktimi me zë nuk mund të niset tani.');
    }
  };
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Held for a beat after success so the progress reads 100% before the receipt appears.
  const [finishing, setFinishing] = useState(false);
  /** What the processing screen says is happening right now. */
  const [submitStage, setSubmitStage] = useState('');
  /**
   * One report id per attempt *series*: a retry after a timeout reuses it, so the
   * server (clientReportId) and the direct write both land on the same document
   * instead of creating a duplicate when the first try did reach the database.
   */
  const pendingReportIdRef = useRef<string | null>(null);
  /** Firebase Storage failed once in this visit: photos go straight to the platform server. */
  const storageFailedRef = useRef(false);

  // Warm up while the citizen fills the form: the anonymous session (its uid owns
  // the report and its media) and the check whether /api is usable. Pressing
  // "Protokollo" then only uploads and saves, with nothing left to wait for.
  useEffect(() => {
    void ensureReportSession();
    void apiReady();
  }, []);

  // Each step starts at its top. The "next" and "send" buttons sit at the bottom of a
  // long form, so the next screen used to appear with the reader left far down it.
  const topRef = useRef<HTMLDivElement | null>(null);
  const firstStepRender = useRef(true);
  useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    topRef.current?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
  }, [step, isSubmitting]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiInsights, setAiInsights] = useState<any>(null);
  const [aiContentVerdict, setAiContentVerdict] = useState<ContentVerificationResult | null>(null);
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [mediaError, setMediaError] = useState(false);
  
  // Form State (supports Zëri 1-Klik URL prefill: ?title=&category=&urgency=)
  const [title, setTitle] = useState(() => {
    const params = new URLSearchParams(routeLocation.search);
    return (params.get('title') || '').trim().slice(0, 140);
  });
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(() => {
    const params = new URLSearchParams(routeLocation.search);
    return (params.get('category') || '').trim();
  });
  const [topicCategory, setTopicCategory] = useState('');
  const [categorySearchTerm, setCategorySearchTerm] = useState('');
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [showAllDirectorates, setShowAllDirectorates] = useState(false);
  const [showAdvancedSector, setShowAdvancedSector] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(event.target as Node)) {
        setIsCategoryDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Every institution of Kosovo by topic and level lives in the sector catalog.
  const defaultCategories: { name: string; group: string; keywords: string }[] = SECTOR_CATALOG.map(e => ({ name: e.name, group: e.group, keywords: e.keywords }));

  const combinedCategories = [...defaultCategories];
  categories.forEach(storeCat => {
    if (!combinedCategories.find(c => c.name === storeCat.name)) {
      combinedCategories.push({ name: storeCat.name, group: storeCat.group || 'Të tjera', keywords: '' });
    }
  });

  const allCategories = combinedCategories;
  const groups = Array.from(new Set(allCategories.map(c => c.group || 'Të tjera')));
  const [urgency, setUrgency] = useState<UrgentLevel>(() => {
    const params = new URLSearchParams(routeLocation.search);
    const raw = (params.get('urgency') || '').trim();
    if (raw === 'Kritike' || raw === 'E lartë' || raw === 'Mesatare' || raw === 'E ulët') return raw;
    return 'Mesatare';
  });
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isAd, setIsAd] = useState(false);
  const [adLink, setAdLink] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const userMunicipality = useStore(state => state.userMunicipality);
  /**
   * Prefilled from the global scope, but deliberately not re-synced: the citizen
   * is allowed to file a report for a neighbouring municipality without changing
   * what the rest of the platform is filtered to. Re-syncing on every scope
   * change overwrote a choice they had already made on the form.
   */
  const [municipality, setMunicipality] = useState(() => {
    const params = new URLSearchParams(routeLocation.search);
    const fromUrl = params.get('municipality') || params.get('komuna') || '';
    if (fromUrl && isSpecificScope(fromUrl)) return scopeKey(fromUrl);
    const qLat = Number(params.get('lat'));
    const qLng = Number(params.get('lng'));
    if (Number.isFinite(qLat) && Number.isFinite(qLng) && qLat >= 41.8 && qLat <= 43.35 && qLng >= 19.9 && qLng <= 21.85) {
      const near = nearestMunicipality(qLat, qLng);
      if (near?.name) return near.name;
    }
    return isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '';
  });
  const preventSearch = React.useRef(false);
  const [address, setAddress] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<any[]>([]);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [coordinates, setCoordinates] = useState<[number, number]>(() => {
    const params = new URLSearchParams(routeLocation.search);
    const qLat = Number(params.get('lat'));
    const qLng = Number(params.get('lng'));
    if (Number.isFinite(qLat) && Number.isFinite(qLng) && qLat >= 41.8 && qLat <= 43.35 && qLng >= 19.9 && qLng <= 21.85) {
      return [qLat, qLng];
    }
    const fromUrl = params.get('municipality') || params.get('komuna') || '';
    const initialMuni = fromUrl && isSpecificScope(fromUrl)
      ? scopeKey(fromUrl)
      : (isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '');
    return (initialMuni && MUNICIPALITY_COORDINATES[initialMuni]) || [42.6629, 21.1655];
  });

  /** Bodies that answer the chosen topic, named after the chosen municipality. */
  const sectorSuggestions = React.useMemo(
    () => suggestSectors({ topicId: topicCategory, municipality, text: `${title} ${description}` }),
    [topicCategory, municipality, title, description]
  );
  /** True while `category` was filled by the suggestion, so a new topic may replace it; a manual pick is never overwritten. */
  const categoryAutoRef = useRef(false);
  useEffect(() => {
    if (!topicCategory || sectorSuggestions.length === 0) return;
    if (category && !categoryAutoRef.current) return;
    const best = sectorSuggestions[0].entry.name;
    if (best !== category) {
      categoryAutoRef.current = true;
      setCategory(best);
    }
  }, [topicCategory, sectorSuggestions]);
  const pickSector = (name: string) => {
    categoryAutoRef.current = false;
    setCategory(name);
    setCategorySearchTerm('');
    setIsCategoryDropdownOpen(false);
    setErrors(prev => (prev.category ? { ...prev, category: '' } : prev));
  };

  const pickDirectoratePreset = (preset: MunicipalDirectoratePreset, fillSampleTitle = false) => {
    categoryAutoRef.current = false;
    setTopicCategory(preset.topicId);
    setCategory(preset.sectorName);
    setCategorySearchTerm('');
    setIsCategoryDropdownOpen(false);
    if (fillSampleTitle && !title.trim()) {
      setTitle(municipality ? `${preset.sampleTitle} (${municipality})` : preset.sampleTitle);
    }
    setErrors(prev => ({
      ...prev,
      ...(prev.topicCategory ? { topicCategory: '' } : {}),
      ...(prev.category ? { category: '' } : {}),
      ...(fillSampleTitle && prev.title ? { title: '' } : {}),
    }));
  };
  const locationCheck = React.useMemo(
    () => checkLocation(coordinates[0], coordinates[1], municipality),
    [coordinates, municipality]
  );



  useEffect(() => {
    if (preventSearch.current) {
        preventSearch.current = false;
        return;
    }
    const delayDebounceFn = setTimeout(async () => {
      if (address.length > 3) {
        setIsSearchingAddress(true);
        try {
          // Add 'Kosovo' if not already present to guide Nominatim, but keep user query flexible
          const searchQuery = address.toLowerCase().includes('kosov') ? address : `${address}, Kosovo`;
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(searchQuery)}&limit=5`);
          const data = await res.json();
          setAddressSuggestions(data);
        } catch (e) {
          console.error('Search error', e);
        } finally {
          setIsSearchingAddress(false);
        }
      } else {
        setAddressSuggestions([]);
      }
    }, 800);

    return () => clearTimeout(delayDebounceFn);
  }, [address]);

  const selectSuggestion = (sug: any) => {
    const newAddress = sug.display_name;
    const lat = parseFloat(sug.lat);
    const lon = parseFloat(sug.lon);
    
    preventSearch.current = true;
    setCoordinates([lat, lon]);
    setAddress(newAddress);
    
    // Attempt to extract municipality from OpenStreetMap address
    if (sug.address) {
      const city = sug.address.city || sug.address.town || sug.address.village || sug.address.municipality;
      if (city) {
         const upperCity = city.toUpperCase();
         const match = KOSOVO_MUNICIPALITIES.find(m => m.toUpperCase() === upperCity || upperCity.includes(m.toUpperCase()));
         if (match) setMunicipality(match);
      }
    }
    
    // Only set suggestions empty after state updates, to avoid re-triggering search immediately
    setTimeout(() => {
      setAddressSuggestions([]);
    }, 100);
  };
  
  useEffect(() => {
    // Removed automatic geolocation on mount so browser doesn't prompt immediately
    // Users will click the GPS button to allow location
  }, []);

  const [mediaItems, setMediaItems] = useState<{
    id: string;
    file: File;
    url: string;
    type: 'image' | 'video' | 'document' | 'audio';
    captureSource: CaptureSource;
    scanStatus?: 'scanning' | 'verified' | 'rejected';
    scanInfo?: MediaVerificationResult;
  }[]>([]);
  const [aiRejectionAlerts, setAiRejectionAlerts] = useState<Array<{ fileName: string; reason: string; code: string }>>([]);
  const [previewMedia, setPreviewMedia] = useState<{ url: string; type: 'image' | 'video'; name: string } | null>(null);

  /*
   * The text of an unfinished report is kept on this device (photos cannot be), so a
   * dropped connection, a closed tab or a failed send never costs the citizen what they
   * typed. It is removed once the report is stored (confirmSubmission).
   */
  const draftRestored = useRef(false);
  const [offlineMemo, setOfflineMemo] = useState<{ muni?: string; title?: string; body?: string; savedAt?: string } | null>(null);
  useEffect(() => {
    try {
      const memoRaw = localStorage.getItem('zeri_offline_report_memo_v1');
      if (memoRaw) {
        const parsedMemo = JSON.parse(memoRaw);
        if (parsedMemo && (parsedMemo.title || parsedMemo.body)) {
          setOfflineMemo(parsedMemo);
        }
      }
    } catch { /* ignore */ }
    try {
      const raw = localStorage.getItem('reportDraft');
      const draft = raw ? JSON.parse(raw) : null;
      if (draft && Date.now() - (draft.savedAt || 0) < 7 * 24 * 3600 * 1000 && (draft.title || draft.description)) {
        if (draft.title) setTitle(draft.title);
        if (draft.description) setDescription(draft.description);
        if (draft.topicCategory) setTopicCategory(draft.topicCategory);
        if (draft.category) setCategory(draft.category);
        if (draft.urgency) setUrgency(draft.urgency);
        if (draft.municipality) setMunicipality(draft.municipality);
        if (draft.address) setAddress(draft.address);
        if (Array.isArray(draft.coordinates) && draft.coordinates.length === 2) setCoordinates([draft.coordinates[0], draft.coordinates[1]]);
        toast(dt('Keni një raport të papërfunduar. Të dhënat u rikthyen — shtoni foton dhe vazhdoni dërgimin.'), { duration: 10000 });
      }
    } catch { /* storage unavailable: start with an empty form */ }
    draftRestored.current = true;
  }, []);
  useEffect(() => {
    if (!draftRestored.current || step === 3) return;
    const timer = window.setTimeout(() => {
      try {
        if (!title && !description) { localStorage.removeItem('reportDraft'); return; }
        localStorage.setItem('reportDraft', JSON.stringify({
          title, description, topicCategory, category, urgency, municipality, address, coordinates, savedAt: Date.now(),
        }));
      } catch { /* private mode or full storage */ }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [title, description, topicCategory, category, urgency, municipality, address, coordinates, step]);

  // A send that outlives every network bound must still be escapable by the citizen.
  const cancelledRef = useRef(false);
  const [canCancel, setCanCancel] = useState(false);
  useEffect(() => {
    if (!isSubmitting) { setCanCancel(false); return; }
    const timer = window.setTimeout(() => setCanCancel(true), 40000);
    return () => window.clearTimeout(timer);
  }, [isSubmitting]);
  const cancelSubmit = () => {
    cancelledRef.current = true;
    setIsSubmitting(false);
    setSubmitStage('');
    toast.error(dt('Dërgimi u ndalua. Të dhënat e formës janë ruajtur — kontrolloni lidhjen dhe provoni përsëri.'), { duration: 8000 });
  };

  const analyzeWithAI = async () => {
    const targetMedia = mediaItems.find(m => m.type === 'image') ?? mediaItems.find(m => m.type === 'video');
    setIsAnalyzing(true);
    try {
      let scanResult: MediaVerificationResult | null = targetMedia?.scanInfo ?? null;

      if (targetMedia && (!scanResult || scanResult.degraded)) {
        scanResult = await scanMediaWithGemini({
          file: targetMedia.file,
          mediaType: targetMedia.type,
          captureSource: targetMedia.captureSource,
          flow: 'report',
          context: {
            title,
            description,
            municipality,
            lat: coordinates[0],
            lng: coordinates[1],
          },
        });

        if (!scanResult.approved || scanResult.shouldDelete) {
          if (targetMedia.url) URL.revokeObjectURL(targetMedia.url);
          setMediaItems(prev => prev.filter(item => item.id !== targetMedia.id));
          setAiRejectionAlerts(prev => [
            { fileName: targetMedia.file.name, reason: scanResult!.reasonSq, code: scanResult!.rejectionCode },
            ...prev.slice(0, 4),
          ]);
          toast.error(scanResult.reasonSq, { duration: 9000 });
          return;
        }
      }

      const assist = buildSmartReportAssist({
        geminiResult: scanResult,
        title,
        description,
        category,
        topicCategory,
        municipality,
        address,
        coordinates,
        fileName: targetMedia?.file.name,
      });

      if (assist.municipality && !municipality) setMunicipality(assist.municipality);
      if (assist.topicId) setTopicCategory(assist.topicId);
      if (assist.category) {
        categoryAutoRef.current = false;
        setCategory(assist.category);
      }
      if (assist.title && (!title.trim() || assist.source === 'gemini')) setTitle(assist.title);
      if (assist.description && (!description.trim() || assist.source === 'gemini')) setDescription(assist.description);
      if (assist.urgency) setUrgency(assist.urgency);
      setErrors(prev => ({
        ...prev,
        ...(assist.title ? { title: '' } : {}),
        ...(assist.description ? { description: '' } : {}),
        ...(assist.category ? { category: '' } : {}),
        ...(assist.topicId ? { topicCategory: '' } : {}),
        ...(assist.municipality ? { municipality: '' } : {}),
      }));
      setAiInsights({
        authenticityScore: scanResult?.authenticityScore ?? 85,
        forensicsReport: scanResult?.forensicsSummary ?? assist.summarySq,
        routingReason: assist.summarySq,
      });
      toast.success(dt(assist.summarySq));
    } catch (e) {
      console.error(e);
      const fallback = buildSmartReportAssist({
        geminiResult: null,
        title,
        description,
        category,
        topicCategory,
        municipality,
        address,
        coordinates,
        fileName: targetMedia?.file.name,
      });
      if (fallback.topicId) setTopicCategory(fallback.topicId);
      if (fallback.category) setCategory(fallback.category);
      if (fallback.title && !title.trim()) setTitle(fallback.title);
      if (fallback.description && !description.trim()) setDescription(fallback.description);
      toast.success(dt(fallback.summarySq));
    } finally {
      setIsAnalyzing(false);
    }
  };

  /** Length of a video in seconds, read from its metadata; null when the browser cannot read it. */
  const videoSeconds = (url: string) => new Promise<number | null>((resolve) => {
    const probe = document.createElement('video');
    const done = (value: number | null) => { probe.removeAttribute('src'); probe.load(); resolve(value); };
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => done(Number.isFinite(probe.duration) ? probe.duration : null);
    probe.onerror = () => done(null);
    setTimeout(() => done(null), 5000);
    probe.src = url;
  });

  const runMediaScanForItem = (
    itemId: string,
    file: File,
    url: string,
    type: 'image' | 'video' | 'audio' | 'document',
    inferredSource: CaptureSource,
    origMeta: { name: string; lastModified: number; mimeType: string },
  ) => {
    setMediaItems(prev => prev.map(item => (item.id === itemId ? { ...item, scanStatus: 'scanning' as const } : item)));
    void (async () => {
      const scanResult = await scanMediaWithGemini({
        file,
        mediaType: type,
        captureSource: inferredSource,
        flow: 'report',
        originalFileName: origMeta.name,
        originalLastModified: origMeta.lastModified,
        originalMimeType: origMeta.mimeType,
        context: {
          title,
          description,
          municipality,
          lat: coordinates[0],
          lng: coordinates[1],
        },
      });

      if (!scanResult.approved || scanResult.shouldDelete) {
        if (url) URL.revokeObjectURL(url);
        setMediaItems(prev => prev.filter(item => item.id !== itemId));
        setAiRejectionAlerts(prev => [
          { fileName: origMeta.name || file.name, reason: scanResult.reasonSq, code: scanResult.rejectionCode },
          ...prev.slice(0, 4),
        ]);
        toast.error(scanResult.reasonSq, { duration: 9000 });
        return;
      }

      setMediaItems(prev =>
        prev.map(item => (item.id === itemId ? { ...item, scanStatus: 'verified', scanInfo: scanResult } : item)),
      );

      if (!scanResult.degraded) {
        if (scanResult.suggestedTitle) setTitle(prev => prev || scanResult.suggestedTitle || '');
        if (scanResult.suggestedDescription) setDescription(prev => prev || scanResult.suggestedDescription || '');
        const resolved = resolveCanonicalSector({
          suggestedCategory: scanResult.suggestedCategory,
          suggestedTopicId: scanResult.suggestedTopicId,
          text: `${scanResult.suggestedTitle ?? ''} ${scanResult.suggestedDescription ?? ''}`,
          municipality,
        });
        if (resolved.topicId) setTopicCategory(prev => prev || resolved.topicId || '');
        if (resolved.entry) setCategory(prev => prev || resolved.entry!.name);
        if (scanResult.suggestedUrgency) setUrgency(scanResult.suggestedUrgency);
        setAiInsights((prev: any) => prev ?? {
          authenticityScore: scanResult.authenticityScore,
          forensicsReport: scanResult.forensicsSummary,
          routingReason: scanResult.reasonSq,
        });
      }
    })();
  };

  const processSelectedFiles = async (files: File[], explicitSource?: CaptureSource, hasCaptureAttr = false) => {
    const limits = REPORT_MEDIA_LIMITS;
    let images = mediaItems.filter(m => m.type === 'image').length;
    let videos = mediaItems.filter(m => m.type === 'video').length;
    const seen = mediaItems.map(m => ({ name: m.file.name, size: m.file.size, lastModified: m.file.lastModified, type: m.file.type }));

    for (const picked of files) {
      if (isDuplicateMedia({ name: picked.name, size: picked.size, lastModified: picked.lastModified, type: picked.type }, seen)) {
        toast(dt(`Skedari "${picked.name}" është ngarkuar tashmë.`));
        continue;
      }

      const inferredSource: CaptureSource =
        explicitSource ?? (hasCaptureAttr || (picked.lastModified > 0 && Date.now() - picked.lastModified < 90_000) ? 'camera' : 'gallery');

      if (looksLikeImage(picked)) {
        const probe = await probeImageReadable(picked);
        if (!probe.ok) {
          toast.error(dt(`Fotoja "${picked.name}" duket e dëmtuar ose e palexueshme.`));
          continue;
        }
      }

      // Photos are shrunk to ~1600 px JPEG first (HEIC included): seconds to upload on 4G instead of minutes.
      const file = looksLikeImage(picked) ? await compressImage(picked) : picked;
      const mime = file.type || '';
      const type: 'image' | 'video' | 'audio' | 'document' =
        mime.startsWith('video/') ? 'video'
        : mime.startsWith('audio/') ? 'audio'
        : mime.startsWith('image/') ? 'image'
        : 'document';
      if (type === 'image' && images >= limits.images) {
        toast.error(dt(`Maksimumi është ${limits.images} foto.`));
        continue;
      }
      if (type === 'video' && videos >= limits.videos) {
        toast.error(dt(`Maksimumi është ${limits.videos} video.`));
        continue;
      }
      const cap = type === 'video' ? MAX_REPORT_VIDEO_BYTES : MAX_UPLOAD_BYTES.reports;
      if (file.size > cap) {
        toast.error(dt(`Fajlli "${file.name}" është ${(file.size / 1024 / 1024).toFixed(1)}MB. Kufiri është ${formatBytes(cap)}.`));
        continue;
      }
      const url = type === 'image' || type === 'video' ? URL.createObjectURL(file) : '';
      if (type === 'video') {
        const seconds = await videoSeconds(url);
        if (seconds !== null && seconds > limits.videoSeconds + 0.5) {
          URL.revokeObjectURL(url);
          toast.error(dt(`Videoja "${file.name}" zgjat ${Math.round(seconds)} sekonda. Maksimumi është ${limits.videoSeconds} sekonda.`));
          continue;
        }
        videos++;
      } else if (type === 'image') {
        images++;
      }
      seen.push({ name: picked.name, size: picked.size, lastModified: picked.lastModified, type: picked.type });
      const itemId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setMediaItems(prev => [
        ...prev,
        { id: itemId, file, url, type, captureSource: inferredSource, scanStatus: 'scanning' as const },
      ].slice(0, 16));
      setMediaError(false);

      runMediaScanForItem(itemId, file, url, type, inferredSource, {
        name: picked.name,
        lastModified: picked.lastModified,
        mimeType: picked.type,
      });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, explicitSource?: CaptureSource) => {
    const files = Array.from(e.target.files ?? []);
    const hasCaptureAttr = e.target.hasAttribute('capture');
    e.target.value = '';
    await processSelectedFiles(files, explicitSource, hasCaptureAttr);
  };

  const handleRotateMedia = async (index: number) => {
    const target = mediaItems[index];
    if (!target || target.type !== 'image') return;
    try {
      const rotated = await rotateImageFile90(target.file);
      const nextUrl = URL.createObjectURL(rotated);
      if (target.url) URL.revokeObjectURL(target.url);
      setMediaItems(prev => prev.map((m, i) => (i === index ? { ...m, file: rotated, url: nextUrl } : m)));
      toast.success(dt('Fotoja u rrotullua 90° dhe u pastrua nga metadata EXIF.'));
    } catch {
      toast.error(dt('Fotoja nuk mund të rrotullohej.'));
    }
  };

  const removeMedia = (index: number) => {
    setMediaItems(prev => {
      const target = prev[index];
      if (target?.url) URL.revokeObjectURL(target.url);
      return prev.filter((_, i) => i !== index);
    });
  };

  const [errors, setErrors] = useState<Record<string, string>>({});

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    
    const titleErr = validations.isRequired(title, 'Emërtimi i Çështjes') || validations.minLength(title, 5, 'Emërtimi i Çështjes');
    if (titleErr) newErrors.title = titleErr;
    
    const descErr = validations.isRequired(description, 'Raporti i Detajuar') || validations.minLength(description, 20, 'Raporti i Detajuar');
    if (descErr) newErrors.description = descErr;
    
    const catErr = validations.isRequired(category, 'Sektori / Ministria');
    if (catErr) newErrors.category = catErr;

    const topicErr = validations.isRequired(topicCategory, 'Kategoria tematike');
    if (topicErr) newErrors.topicCategory = topicErr;
    
    const munErr = validations.isRequired(municipality, 'Komuna');
    if (munErr) newErrors.municipality = munErr;

    if (municipality) {
      const where = checkLocation(coordinates[0], coordinates[1], municipality);
      if (where.status === 'outside') newErrors.location = where.message;
    }

    if (mediaItems.length === 0) {
      newErrors.media = 'Ngarkoni të paktën 1 foto ose video si dëshmi reale të problemit.';
    }

    if ((!currentUser || currentUser?.role === 'guest') && !isAnonymous) {
      const nameErr = validations.isRequired(guestName, 'Emri dhe Mbiemri') || validations.minLength(guestName, 3, 'Emri dhe Mbiemri');
      if (nameErr) newErrors.guestName = nameErr;
      
      const phoneErr = validations.isRequired(guestPhone, 'Telefoni') || validations.isPhone(guestPhone);
      if (phoneErr) newErrors.guestPhone = phoneErr;
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) {
      // The errors print next to their fields, far above this button on a phone:
      // without this the press looked like it did nothing at all.
      toast.error(dt('Plotësoni fushat e shënuara më lart.'));
      window.setTimeout(() => {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        document.querySelector('[data-field-error]')?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'center' });
      }, 60);
      return;
    }
    if (isSubmitting) return;

    // Duplicate-Report 60m GPS Radius Guard: prevent citizens from submitting the exact same open problem twice
    const existingReports = useStore.getState().reports || [];
    if (coordinates?.[0] && coordinates?.[1]) {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const distMeters = (lat1: number, lng1: number, lat2: number, lng2: number) => {
        const R = 6371000;
        const dLat = toRad(lat2 - lat1);
        const dLng = toRad(lng2 - lng1);
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      };
      const duplicate = existingReports.find((r) => {
        if (!r.location?.lat || !r.location?.lng) return false;
        const st = String(r.status || '').toLowerCase();
        if (st === 'resolved' || st === 'zgjidhur' || st === 'rejected' || st === 'closed') return false;
        if (r.category !== (category || 'Të tjera')) return false;
        return distMeters(coordinates[0], coordinates[1], r.location.lat, r.location.lng) <= 60;
      });
      if (duplicate) {
        const code = duplicate.trackingId || duplicate.id.slice(0, 8).toUpperCase();
        toast.error(
          `Ky problem në këtë lokacion (brenda rrezes 60m) është raportuar tashmë (#${code}). Mbështeteni raportin ekzistues në hartë në vend që ta dubloni!`,
          { duration: 7000 },
        );
        return;
      }
    }

    cancelledRef.current = false;
    setIsSubmitting(true);
    setSubmitStage(dt('Duke verifikuar sesionin...'));
    const timeSpentMs = Date.now() - startTime.current;
    
    try {
      // 0. Firestore requires `authorId == request.auth.uid`, so a report can
      //    only be stored together with a real identity. Guarantee one up front
      //    instead of showing a Track ID for a report that was never persisted.
      const authorUid = await withTimeout(ensureReportSession(), 20000, 'Sesioni nuk u hap në kohë.');
      if (!authorUid || !auth.currentUser) {
        toast.error(
          'Për të ruajtur raportin nevojitet një sesion aktiv. Kyçuni ose vazhdoni si mysafir (Guest) dhe provoni përsëri — të dhënat e formës ruhen.',
          { duration: 10000 }
        );
        setIsSubmitting(false);
        return;
      }

      // The report id is generated up front so media lands under
      // reports/{uid}/{reportId}/... which the Storage rules accept.
      if (!pendingReportIdRef.current) pendingReportIdRef.current = doc(collection(db, 'reports')).id;
      const reportRef = doc(db, 'reports', pendingReportIdRef.current);

      // No automatic gate: nothing here decides whether a report is accepted. Photos,
      // videos and text are kept as sent; a person on the admin side reviews the report
      // (status 'Pending Review') and the citizen gets the Track ID straight away.

      // 3-Strike Anti-Abuse Cooldown Gate
      const cooldown = getCooldownStatus('raporto');
      if (cooldown.inCooldown) {
        toast.error(
          dt(`Jeni në bllokim të përkohshëm (${cooldown.remainingLabel}) pas 3/3 vërejtjeve për përmbajtje të pavlefshme.`),
          { duration: 8000 },
        );
        setIsSubmitting(false);
        return;
      }

      const localQuality = evaluateSubmissionQuality({ title, body: description });
      if (!localQuality.ok) {
        const strike = recordAbuseStrike(localQuality.reasonSq || 'Përmbajtje e pavlefshme.', 'raporto');
        toast.error(strike.messageSq, { duration: 9000 });
        setIsSubmitting(false);
        return;
      }

      // Simulate AI Moderation for Text + Live Gemini AI Content/Anti-Spam Verification
      // A moderation check that never answers must not hold the report: skip it after 12 s.
      const aiCheck = await withTimeout((async () => {
        const { validateReportByAI } = await import('../lib/moderation');
        return validateReportByAI(title, description);
      })(), 12000, 'timeout').catch((error) => {
        if (error instanceof TimeoutError) return { valid: true } as { valid: boolean; error?: string };
        throw error;
      });
      
      if (!aiCheck.valid) {
        const strike = recordAbuseStrike(aiCheck.error || 'Përmbajtja nuk kaloi filtrin e moderimit.', 'raporto');
        toast.error(strike.messageSq, { duration: 9000 });
        setIsSubmitting(false);
        return;
      }

      setSubmitStage('Duke kryer verifikimin AI të fotos & tekstit...');
      const contentCheck = await verifySubmissionWithAI({
        flow: 'report',
        title: title.trim(),
        body: description.trim(),
        municipality,
        extraFields: { category, topicCategory, urgency },
      });
      setAiContentVerdict(contentCheck);
      if (!contentCheck.approved) {
        const strike = recordAbuseStrike(
          contentCheck.reasonSq || 'Raportimi u refuzua nga kontrolli AI kundër spam-it.',
          'raporto',
        );
        toast.error(strike.messageSq, { duration: 9000 });
        setIsSubmitting(false);
        return;
      }

      // Auto-polish citizen Albanian text cleanly while preserving original meaning
      const polished = polishCitizenText({ title, description });
      if (polished.changed) {
        setTitle(polished.title);
        setDescription(polished.description);
      }

      // Guests leave a name and a phone so staff can reach them. They go to the private
      // `reportPrivate` document, never onto the public report.
      const guestContact = (!currentUser || currentUser.role === 'guest') && !isAnonymous && (guestName.trim() || guestPhone.trim())
        ? { name: guestName.trim().slice(0, 120), phone: guestPhone.trim().slice(0, 40) }
        : null;

      const reportData: any = {
        title: polished.title,
        description: polished.description,
        category: category || 'Të tjera',
        topicCategory,
        urgency,
        status: 'Pending Review',
        location: { lat: coordinates[0], lng: coordinates[1], address: address || 'Nuk ka adresë', municipality: municipality || 'Prishtinë' },
        images: [],
        media: [],
        authorId: authorUid,
        // A guest's real name stays out of the public report (see reportPrivate below).
        authorName: isAnonymous ? 'Qytetar Anonim' : (currentUser?.name || 'Qytetar'),
        isAnonymous,
        createdAt: new Date().toISOString(),
        ...(aiInsights ? { 
          aiCategoryScore: aiInsights.authenticityScore, 
          aiRoutingReason: aiInsights.routingReason,
          aiForensicsReport: aiInsights.forensicsReport 
        } : {})
      };
      const accountability = getAccountabilityProfile(reportData.category);
      reportData.responsibleInstitution = accountability.institution;
      reportData.responsibleLevel = accountability.level;
      reportData.responsibleOffice = accountability.office;
      reportData.responseDueAt = getAccountabilityDueDate(reportData.createdAt, accountability.responseHours);
      reportData.accountabilityStatus = 'Në pritje';

      if ((currentUser?.role === 'adsadmin' || currentUser?.role === 'superadmin') && isAd) {
        reportData.isAd = true;
        reportData.adLink = adLink;
      }

      reportData.id = reportRef.id;

      /**
       * Everything that tells the citizen "your report exists" lives here and is
       * called only after the report has actually been written. It used to run
       * before the uploads and before the save, so a failed save still ended on
       * the Track ID screen for a report that was never stored.
       */
      const confirmSubmission = (finalTrackingId: string, finalId: string) => {
        const safeMedia = Array.isArray(reportData.media)
          ? reportData.media
              .filter((m: { url?: string }) => typeof m?.url === 'string' && !m.url.startsWith('data:'))
              .slice(0, 10)
              .map((m: { url: string; type?: string; name?: string }) => ({
                url: m.url,
                type: (m.type === 'video' || m.type === 'audio' || m.type === 'document' ? m.type : 'image') as 'image' | 'video' | 'document' | 'audio',
                name: m.name,
              }))
          : [];
        const safeImages = Array.isArray(reportData.images)
          ? reportData.images.filter((u: string) => typeof u === 'string' && !u.startsWith('data:')).slice(0, 10)
          : [];
        saveGuestReportHistory({
          id: finalId,
          trackingId: finalTrackingId,
          title: title || 'Raportim i ri',
          description,
          category: category || 'Të tjera',
          topicCategory,
          urgency,
          address: reportData.location?.address || '',
          responsibleInstitution: reportData.responsibleInstitution || '',
          images: safeImages,
          media: safeMedia,
          status: 'Pending Review',
          municipality: municipality || 'Prishtinë',
          createdAt: reportData.createdAt
        });
        setSubmittedReportId(finalTrackingId);
        pendingReportIdRef.current = null;
        if (currentUser) addPoints(10);
        localStorage.removeItem('reportDraft');
        setFinishing(true);
        window.setTimeout(() => { setStep(3); setFinishing(false); }, 1100);
      };

      if (mediaItems.length > 0) {
        setSubmitStage(dt(`Duke ngarkuar ${mediaItems.length} foto/video/dokument...`));
      }
      let uploadedCount = 0;
      const sentBytes = new Map<number, number>();
      const totalBytes = mediaItems.reduce((sum, m) => sum + m.file.size, 0) || 1;
      const showProgress = () => {
        const sent = Array.from(sentBytes.values()).reduce((a, b) => a + b, 0);
        const pct = Math.min(99, Math.round((sent / totalBytes) * 100));
        setSubmitStage(dt(`Duke ngarkuar ${mediaItems.length} foto/video/dokument... ${pct}% (${uploadedCount} nga ${mediaItems.length} gati)`));
      };
      const uploadResults = await Promise.allSettled(
        mediaItems.map(async (media, index) => {
          // Automatically stamp "© Zëri i Qytetarëve" copyright watermark + strip EXIF on photos
          const fileToUpload =
            media.type === 'image'
              ? await applyZeriWatermark(media.file, { municipality: municipality || 'Kosovë' })
              : media.file;
          const send = () => uploadFileToStorage(fileToUpload, 'reports', {
            userId: authorUid,
            scope: reportRef.id,
            anonymous: isAnonymous,
            onProgress: (sent) => { sentBytes.set(index, sent); showProgress(); },
          });
          // When Storage is unusable (not set up, or refusing the file) a photo still goes
          // through the platform server, which keeps it in Firestore.
          const viaServer = (original: Error) => media.type === 'image'
            ? uploadReportPhotoViaApi(fileToUpload, reportRef.id).catch(() => Promise.reject(original))
            : Promise.reject(original);
          let downloadUrl: string;
          if (media.type === 'image' && storageFailedRef.current) {
            downloadUrl = await viaServer(new Error('Storage nuk është i disponueshëm.'));
          } else {
            // One retry for a flaky link, except for a refusal (permissions, format), which repeats
            // identically, and for photos, which have the server as their second route anyway.
            downloadUrl = await send()
              .catch((error: Error) => (media.type === 'image' || /refuzua|konfiguruar|plotë/.test(error.message)) ? Promise.reject(error) : send())
              .catch((error: Error) => { if (media.type === 'image') storageFailedRef.current = true; return viaServer(error); });
          }
          uploadedCount += 1;
          sentBytes.set(index, media.file.size);
          showProgress();
          return {
            url: downloadUrl,
            type: media.type,
            name: media.file.name,
            sizeBytes: media.file.size,
            mimeType: media.file.type || undefined,
          };
        })
      );
      if (cancelledRef.current) return;
      const uploadedMedia = uploadResults.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      const failedUploads = uploadResults.filter(result => result.status === 'rejected');
      if (failedUploads.length > 0) {
        const firstReason = (failedUploads[0] as PromiseRejectedResult).reason;
        const reasonText = firstReason instanceof Error ? firstReason.message : 'Gabim i panjohur gjatë ngarkimit.';
        console.warn('Media upload failed:', reasonText);
        // Never drop the citizen's evidence silently: they choose to send without it or retry.
        const sendWithout = await askConfirm(
          dt(`${failedUploads.length} nga ${mediaItems.length} foto/video nuk u ngarkuan (${reasonText}). Shtypni "OK" për ta dërguar raportin pa to, ose "Anulo" për të provuar përsëri (të dhënat ruhen).`)
        );
        if (!sendWithout) {
          setIsSubmitting(false);
          return;
        }
      }

      reportData.images = uploadedMedia.filter(m => m.type === 'image').map(m => m.url);
      reportData.media = uploadedMedia;

      /*
       * Preferred path: the server endpoint. The server re-validates fields,
       * applies a per-uid duplicate + rate window and assembles the document
       * itself, so a modified client cannot skip those checks. The direct
       * Firestore write below remains as the fallback for the case where the
       * server is unreachable — the security rules still bound what that write
       * may contain, and the citizen's report is never lost either way.
       */
      setSubmitStage(dt('Duke ruajtur raportin dhe duke krijuar Track ID...'));
      let serverRefusal: string | null = null;
      try {
        const token = auth.currentUser
          ? await withTimeout(auth.currentUser.getIdToken(), 15000, 'Tokeni i sesionit nuk u mor në kohë.')
          : null;
        // Only a server that can store the report is worth waiting for; otherwise the
        // report goes straight to Firestore below, which is what makes the Track ID fast.
        if (token && await apiReady()) {
          const response = await fetchWithTimeout('/api/v1/reports', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: reportData.title,
              description: reportData.description,
              category: reportData.category,
              topicCategory: reportData.topicCategory,
              urgency: reportData.urgency,
              location: reportData.location,
              media: reportData.media,
              isAnonymous: reportData.isAnonymous === true,
              authorName: reportData.authorName ?? '',
              ...(guestContact ? { contactName: guestContact.name, contactPhone: guestContact.phone } : {}),
              // The server mints the Track ID; the report id only makes a retry idempotent.
              clientReportId: reportRef.id,
              aiCategoryScore: reportData.aiCategoryScore,
              aiRoutingReason: reportData.aiRoutingReason,
              aiForensicsReport: reportData.aiForensicsReport,
              website: honeypotWebsite,
              formLoadedAt: startTime.current,
            }),
          }, 20000);

          // Only a JSON answer is the API: a static host without the /api forward
          // answers 200 with index.html, which is not a stored report.
          const body = isJsonResponse(response)
            ? await response.json().catch(() => null) as { id?: string; trackingId?: string; error?: string } | null
            : null;

          if (response.ok && body?.trackingId && body?.id) {
            reportData.trackingId = body.trackingId;
            reportData.id = body.id;
            addReport({ ...reportData, id: body.id } as any);
            confirmSubmission(body.trackingId, body.id);
            return;
          }
          // The server read the report and refused it (validation, duplicate, rate):
          // say why instead of writing around a decision it just made.
          if (body && [400, 409, 413, 422, 429].includes(response.status)) {
            serverRefusal = body.error || 'Raportimi u refuzua nga serveri.';
          }
          // Any other answer (5xx, HTML, no API) falls through to the direct write.
          if (!serverRefusal) markApiUnavailable();
        }
      } catch (error) {
        markApiUnavailable();
        console.warn('Server path unavailable; falling back to direct Firestore write.', error);
      }
      if (serverRefusal) {
        toast.error(serverRefusal, { duration: 8000 });
        return;
      }

      // Server unreachable: the only case the browser has to mint an id itself.
      reportData.trackingId = createTrackingId('ZQ', reportRef.id);
      try {
        // A Firestore write settles only when the server acknowledges it, which on a
        // dead link is never. Bound it, then ask the server whether it landed anyway.
        await withTimeout(setDoc(reportRef, {
          ...reportData,
          createdAt: serverTimestamp() // native firebase timestamp
        }), 45000, 'Ruajtja zgjati shumë.');
        if (guestContact) {
          // Best effort: the report is already stored; a refused contact write must not undo it.
          await withTimeout(setDoc(doc(db, 'reportPrivate', reportRef.id), {
            authorId: authorUid, ...guestContact, createdAt: serverTimestamp(),
          }), 15000, 'timeout').catch(() => undefined);
        }
      } catch (e) {
        const landed = await withTimeout(getDocFromServer(reportRef), 10000, 'timeout')
          .then(snap => snap.exists() ? (snap.data() as { trackingId?: string }) : null)
          .catch(() => null);
        if (landed) {
          reportData.trackingId = landed.trackingId || reportData.trackingId;
          addReport({ ...reportData, id: reportRef.id });
          confirmSubmission(reportData.trackingId, reportRef.id);
          return;
        }
        // The report was not stored anywhere the municipality or platform can
        // see. Saying otherwise (the old "saved locally" success toast and Track
        // ID) left citizens waiting on a complaint that did not exist. Keep the
        // form and the draft so they can simply try again.
        const appError = handleFirebaseError(e);
        console.warn('Firestore save failed; the report was NOT stored.', appError.technicalMessage);
        toast.error(
          'Raporti NUK u dërgua dhe nuk u krijua Track ID. Të dhënat e formës janë ruajtur në këtë pajisje — kontrolloni lidhjen dhe provoni përsëri.',
          { duration: 10000 }
        );
        return;
      }

      addReport({
        ...reportData,
        id: reportData.id || `rep_${Date.now()}`
      });
      confirmSubmission(reportData.trackingId || reportData.id, reportData.id || reportRef.id);
    } catch(err) {
      const appError = handleFirebaseError(err);
      console.error('Submission error:', appError.technicalMessage);
      toast.error(appError.message || 'Ka ndodhur një gabim gjatë procesimit të të dhënave, provoni përsëri.');
    } finally {
      setIsSubmitting(false);
      setSubmitStage('');
    }
  };

  if (isBanned) {
    return (
      <div className="max-w-md mx-auto my-12 bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-900 border border-indigo-600 rounded-[2rem] p-8 text-center space-y-6 shadow-xl animate-fade-in">
        <div className="w-16 h-16 bg-rose-50 border border-rose-200 rounded-2xl flex items-center justify-center text-indigo-600 mx-auto animate-pulse">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-extrabold text-[var(--color-text)] dark:text-white uppercase">{dt('Raportimi u Bllokua')}</h2>
        <p className="text-xs text-[var(--color-text-muted)] dark:text-[var(--color-text-muted)] font-bold leading-relaxed">{dt('Sistemi i Sigurisë (AI Guard) ka bllokuar këtë pajisje (IP:')} {currentIP}{dt(') për shkak të shkeljes së kushteve të përdorimit ose dyshimit për spam të vazhdueshëm.')}
        </p>
        <div className="border-t border-slate-100 dark:border-white/5 pt-4">
          <p className="text-xs text-[var(--color-text-muted)] font-mono">{dt('CODE: BAN_IP_PREVENT_SUBMIT')}</p>
        </div>
      </div>
    );
  }

  return (
    <>
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      ref={topRef}
      className="max-w-4xl mx-auto pt-6 pb-32 md:py-12 px-4 sm:px-6 lg:px-8 scroll-mt-20"
    >
      
      {/* CLEAN ENTERPRISE STEPPER */}
      {step < 3 && (
        <div className="mx-auto mb-6 flex w-full max-w-md items-center justify-center gap-3 sm:mb-8">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition-colors',
              step === 1
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
            )}
          >
            <span>1</span>
            <span>{dt('Dëshmitë')}</span>
          </button>
          <div className="h-0.5 flex-1 rounded-full bg-slate-200 dark:bg-white/10">
            <div className={cn('h-full rounded-full bg-blue-600 transition-all', step > 1 ? 'w-full' : 'w-0')} />
          </div>
          <span
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition-colors',
              step === 2
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-slate-900 dark:text-slate-400',
            )}
          >
            <span>2</span>
            <span>{dt('Detajet')}</span>
          </span>
        </div>
      )}

      {step === 1 && (
        <div className="au-page mb-5 bg-transparent space-y-4">
          <AuraHero tone="blue" eyebrow={dt('Raportim qytetar')} icon={Camera} visual={<AuraOrbit core={Camera} />}
            title={dt('Raporto një problem')}
            subtitle={dt('Përshkruani problemin, shënoni vendndodhjen dhe shtoni foto. Do të merrni një Track-ID për ta ndjekur raportin.')} />
          <CitizenRightsStrip context="report" />
          {offlineMemo && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs dark:border-blue-500/30 dark:bg-blue-500/10">
              <div className="min-w-0">
                <span className="font-extrabold text-blue-900 dark:text-sky-200">
                  {dt('Shënim Privat i Ruajtur Jashtë Linje')}
                  {offlineMemo.savedAt ? ` (${offlineMemo.savedAt})` : ''}:
                </span>{' '}
                <span className="text-slate-700 dark:text-slate-300">
                  {offlineMemo.title || offlineMemo.body?.slice(0, 80)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (offlineMemo.title) setTitle(offlineMemo.title.slice(0, 140));
                    if (offlineMemo.body) setDescription(offlineMemo.body.slice(0, 3000));
                    if (offlineMemo.muni) setMunicipality(offlineMemo.muni);
                    try { localStorage.removeItem('zeri_offline_report_memo_v1'); } catch { /* ignore */ }
                    setOfflineMemo(null);
                    toast.success(dt('Shënimi privat offline u importua në raportim!'));
                  }}
                  className="rounded-xl bg-blue-600 px-3 py-1.5 font-bold text-white hover:bg-blue-700"
                >
                  {dt('Importo në Raport')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try { localStorage.removeItem('zeri_offline_report_memo_v1'); } catch { /* ignore */ }
                    setOfflineMemo(null);
                  }}
                  className="rounded-xl px-2.5 py-1.5 font-semibold text-slate-500 hover:bg-white/70 dark:text-slate-400"
                >
                  {dt('Fshi')}
                </button>
              </div>
            </div>
          )}
          <AdBanner
            position="top"
            slotIndex={0}
            slotLabel="Pozicioni 1 · Krye Raportimi"
            municipality={municipality || undefined}
            className="max-w-none"
          />
        </div>
      )}

      {step === 1 && (
        <div className="relative rounded-3xl border border-slate-200/80 bg-white/95 p-4 shadow-sm backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/90">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-5 dark:border-white/10">
            <div>
              <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                {dt('Hapi 1 nga 2 · Dëshmitë Vizuale')}
              </span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                {dt('Ngarko Dëshminë e Problemit')}
              </h2>
              <p className="mt-1 max-w-xl text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                {dt('Tërhiqni foto/video ose shkrepni direkt me kamerë. Metadata EXIF fshihet automatikisht për privatësinë tuaj.')}
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <div data-tour="report-upload" className="space-y-3">
              <UploadDropzone
                onFiles={(dropped, src) => void processSelectedFiles(dropped, src, false)}
                accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt"
                ariaLabel={dt('Shto foto, video ose dokumente')}
                title={dt('Tërhiqni skedarët këtu ose klikoni për të zgjedhur')}
                subtitle={dt(`JPG, PNG, WebP, MP4, MOV, PDF · foto deri ${formatBytes(MAX_UPLOAD_BYTES.reports)} · video deri ${formatBytes(MAX_REPORT_VIDEO_BYTES)}`)}
                hint={dt('Detektim automatik i dublikateve, rrotullim 90°, pastrim EXIF dhe kontroll kundër fotove të rreme.')}
              />

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="relative flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs font-extrabold text-blue-800 transition hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-200 dark:hover:bg-blue-900/50">
                  <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{dt('Shkrep Direkt me Kamerë')}</span>
                  <input type="file" accept="image/*,video/*" capture="environment" onChange={(e) => void handleImageUpload(e, 'camera')} className="sr-only" />
                </label>
                <label className="relative flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800">
                  <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>{dt('Zgjidh nga Galeria ose Dokument')}</span>
                  <input type="file" multiple accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt" onChange={(e) => void handleImageUpload(e, 'gallery')} className="sr-only" />
                </label>
              </div>

              {aiRejectionAlerts.length > 0 && (
                <div className="space-y-2" role="alert">
                  {aiRejectionAlerts.map((alert, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-100">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                        <div className="min-w-0 text-xs">
                          <p className="font-extrabold text-rose-700 dark:text-rose-300">
                            {dt('Skedari u refuzua')}: {alert.fileName}
                          </p>
                          <p className="mt-1 font-medium leading-relaxed">{alert.reason}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiRejectionAlerts(prev => prev.filter((_, idx) => idx !== i))}
                        className="shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:text-rose-200 dark:hover:bg-rose-900/50"
                      >
                        {dt('Mbyll')}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {mediaItems.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {mediaItems.map((media, idx) => (
                    <ImagePreviewCard
                      key={media.id || idx}
                      url={media.url}
                      type={media.type}
                      fileName={media.file.name}
                      sizeLabel={formatBytes(media.file.size)}
                      sourceLabel={media.captureSource === 'camera' ? dt('Kamerë') : dt('Galeri')}
                      scanStatus={media.scanStatus}
                      degraded={media.scanInfo?.degraded}
                      onPreview={
                        media.type === 'image' || media.type === 'video'
                          ? () => setPreviewMedia({ url: media.url, type: media.type as 'image' | 'video', name: media.file.name })
                          : undefined
                      }
                      onRotate={media.type === 'image' ? () => void handleRotateMedia(idx) : undefined}
                      onRetryScan={() =>
                        runMediaScanForItem(media.id, media.file, media.url, media.type, media.captureSource, {
                          name: media.file.name,
                          lastModified: media.file.lastModified,
                          mimeType: media.file.type,
                        })
                      }
                      onRemove={() => removeMedia(idx)}
                    />
                  ))}
                </div>
              )}

              {previewMedia && (
                <div
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setPreviewMedia(null)}
                  className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
                >
                  <div className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-slate-900" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs font-bold text-white">
                      <span className="truncate">{previewMedia.name}</span>
                      <button
                        type="button"
                        onClick={() => setPreviewMedia(null)}
                        aria-label={dt('Mbyll pamjen')}
                        className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {previewMedia.type === 'image' ? (
                      <img src={previewMedia.url} alt={previewMedia.name} className="max-h-[80vh] w-auto object-contain" />
                    ) : (
                      <video src={previewMedia.url} controls autoPlay className="max-h-[80vh] w-auto" />
                    )}
                  </div>
                </div>
              )}
               
               {mediaItems.length > 0 && (() => {
                 const isScanningNow = mediaItems.some(m => m.scanStatus === 'scanning');
                 const verifiedWithAi = mediaItems.find(m => m.scanStatus === 'verified' && m.scanInfo && !m.scanInfo.degraded);
                 const isDegradedOnly = !isScanningNow && !verifiedWithAi;
                 if (!isScanningNow && verifiedWithAi?.scanInfo) {
                   const info = verifiedWithAi.scanInfo;
                   return (
                     <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-4 md:p-5 text-white shadow-lg">
                       <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                         <div className="flex items-center gap-2">
                           <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                           <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                             Gemini AI Forensics
                           </span>
                         </div>
                         <div className="flex flex-wrap items-center gap-1.5">
                           <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-black text-emerald-200">
                             {Math.round(info.authenticityScore)}% Autenticitet
                           </span>
                           {info.detectedCountryOrContext && (
                             <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-200">
                               {info.detectedCountryOrContext}
                             </span>
                           )}
                         </div>
                       </div>
                       <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-100">
                         {info.forensicsSummary || dt('Dëshmitë u kontrolluan nga Gemini AI (autentike nga Kosova dhe në përputhje me ligjin). Mund të vazhdoni te hapi tjetër.')}
                       </p>
                       {(info.suggestedCategory || info.suggestedUrgency) && (
                         <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10 text-[11px]">
                           {info.suggestedCategory && (
                             <span className="rounded-lg bg-indigo-500/25 border border-indigo-400/30 px-2.5 py-1 font-bold text-indigo-100">
                               {info.suggestedCategory}
                             </span>
                           )}
                           {info.suggestedUrgency && (
                             <span className="rounded-lg bg-amber-500/20 border border-amber-400/30 px-2.5 py-1 font-bold text-amber-200">
                               Urgjenca: {info.suggestedUrgency}
                             </span>
                           )}
                         </div>
                       )}
                     </div>
                   );
                 }
                 return (
                   <div className={`${isDegradedOnly ? 'bg-amber-950/95 border-amber-400' : 'bg-blue-900 border-emerald-400'} border-l-4 rounded-l-xl p-3 md:p-5 flex gap-3 text-white items-start`}>
                     <CheckCircle2 className={`w-4 h-4 md:w-5 md:h-5 flex-shrink-0 ${isDegradedOnly ? 'text-amber-300' : 'text-emerald-300'}`} />
                     <p className="text-xs md:text-xs font-bold tracking-wide leading-relaxed">
                       {isScanningNow
                         ? dt('Gemini AI po skanon dëshminë tuaj për autenticitet gjeografik në Kosovë, detektim kundër AI dhe përputhshmëri ligjore...')
                         : dt('Dëshmia kaloi kontrollin bazik të sigurisë. Mund të vazhdoni te hapi tjetër.')}
                     </p>
                   </div>
                 );
               })()}
            </div>

            {mediaError && (
              <div className="bg-rose-50 border-l-4 border-indigo-600 p-4 mb-6 rounded-r-xl flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <AlertCircle className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
                <p className="text-rose-700 text-xs md:text-sm font-bold">{t('report_error_media')}</p>
              </div>
            )}

            <button 
              data-tour="report-continue"
              onClick={() => {
                if (mediaItems.length === 0) {
                  setMediaError(true);
                  setTimeout(() => setMediaError(false), 5000);
                  return;
                }
                if (mediaItems.some(m => m.scanStatus === 'scanning')) {
                  toast(dt('Ju lutem prisni disa sekonda sa Gemini AI të përfundojë verifikimin e fotos/videos.'));
                  return;
                }
                setStep(2);
              }}
              className="w-full flex items-center justify-center gap-3 p-4 md:p-5 font-bold transition tracking-wide text-sm md:text-sm border rounded-xl active:scale-[0.99] mb-8 bg-slate-900 hover:bg-blue-600 text-white border-slate-200/60 dark:border-white/10 shadow-xs"
            >{dt(`Vazhdo te hapi tjetër (Konfirmo Lokacionin)`)} <ChevronRight className="w-4 h-4 animate-pulse text-rose-500" />
            </button>

            {/* Dynamic & Beautiful Step-by-Step Reporting Guide for Citizens */}
            <div className="bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-900 border border-slate-200/60 dark:border-white/10 rounded-2xl p-6 md:p-8 hover:border-slate-950 transition-colors duration-300">
              <div className="flex items-start gap-3 mb-6 border-b border-slate-200/60 dark:border-white/10 pb-4">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                  ?
                </div>
                <div>
                  <h3 className="font-bold text-[var(--color-text)] dark:text-white text-sm md:text-base uppercase tracking-wider">{dt(`Nuk dini si të raportoni? Ndihmë e Shpejtë`)}</h3>
                  <p className="text-xs text-neutral-500 dark:text-[var(--color-text-muted)]">{dt(`Mësoni si të dërgoni një raportim të saktë dhe me impakt në komunitet vetëm me 3 hapa të thjeshtë.`)}</p>
                </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-800 p-5 border border-slate-200/60 dark:border-white/10 rounded-xl flex flex-col justify-between hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none transition-shadow">
                  <div>
                    <div className="w-7 h-7 rounded-full bg-slate-900 text-rose-500 flex items-center justify-center font-bold text-xs mb-3 shadow-sm dark:shadow-none">
                      1
                    </div>
                    <h4 className="font-bold text-[var(--color-text)] dark:text-white text-xs uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-indigo-600 rounded-full"></span>{dt(`Ngarko Dëshminë`)}
                    </h4>
                    <p className="text-xs text-neutral-600 dark:text-[var(--color-text-muted)] leading-relaxed font-semibold">{dt(`Bëni një foto ose video të problemit (gropë në rrugë, ndotje mjedisore, shtyllë e dëmtuar) dhe ngarkojeni te kutia më lart.`)}
                    </p>
                  </div>
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 font-bold mt-3 border-t border-slate-100 dark:border-white/5 pt-2 uppercase tracking-wider">{dt(`Foto duhet të jetë e qartë`)}
                  </p>
                </div>
                
                <div className="bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-800 p-5 border border-slate-200/60 dark:border-white/10 rounded-xl flex flex-col justify-between hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none transition-shadow">
                  <div>
                    <div className="w-7 h-7 rounded-full bg-slate-900 text-rose-500 flex items-center justify-center font-bold text-xs mb-3 shadow-sm dark:shadow-none">
                      2
                    </div>
                    <h4 className="font-bold text-[var(--color-text)] dark:text-white text-xs uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-indigo-600 rounded-full"></span>{dt(`Vendodhja`)}
                    </h4>
                    <p className="text-xs text-neutral-600 dark:text-[var(--color-text-muted)] leading-relaxed font-semibold">{dt(`Sistemi do të gjejë GPS tuaj automatikisht, ose mund të klikoni`)} <strong>{dt(`direkt mbi hartë`)}</strong>{dt(`për të vendosur pikën e saktë ku ndodhet problemi.`)}
                    </p>
                  </div>
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 font-bold mt-3 border-t border-slate-100 dark:border-white/5 pt-2 uppercase tracking-wider">{dt(`Kliko mbi Hartë për saktësi`)}
                  </p>
                </div>
                
                <div className="bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-800 p-5 border border-slate-200/60 dark:border-white/10 rounded-xl flex flex-col justify-between hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none transition-shadow">
                  <div>
                    <div className="w-7 h-7 rounded-full bg-slate-900 text-rose-500 flex items-center justify-center font-bold text-xs mb-3 shadow-sm dark:shadow-none">
                      3
                    </div>
                    <h4 className="font-bold text-[var(--color-text)] dark:text-white text-xs uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-indigo-600 rounded-full"></span>{dt(`Detajet & AI`)}
                    </h4>
                    <p className="text-xs text-neutral-600 dark:text-[var(--color-text-muted)] leading-relaxed font-semibold">{dt(`Kliko`)} <strong>{dt(`"Krijim me AI"`)}</strong>{dt(`që inteligjenca jonë të lexojë foton dhe të shkruajë automatikisht titullin/kategorinë. Më pas kliko dërgo.`)}
                    </p>
                  </div>
                  <p className="text-xs text-indigo-600 dark:text-indigo-300 font-bold mt-3 border-t border-slate-100 dark:border-white/5 pt-2 uppercase tracking-wider">{dt(`E lehtë dhe automatike`)}
                  </p>
                </div>
              </div>
              
              <div className="mt-6 bg-slate-900 border-l-4 border-indigo-600 p-4 flex gap-3 text-white items-start rounded-r-xl">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div className="text-xs font-bold leading-relaxed space-y-1">
                  <span className="text-xs text-rose-500 uppercase tracking-widest block font-extrabold">{dt(`Shënim për Sigurinë`)}</span>
                  <p className="text-slate-200 font-medium font-sans">Zëri i Qytetarëve është portal nga komuniteti, për komunitetin. Të gjitha të dhënat janë të sigurta dhe mund të zgjidhni të mbeteni anonim gjatë raportimeve tuaja.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 2 && !isSubmitting && !finishing && (
        <form
          noValidate
          onSubmit={handleSubmit}
          className="relative mx-auto max-w-4xl rounded-3xl border border-slate-200/80 bg-white/95 p-4 shadow-sm backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/90"
        >
          {/* Hidden Anti-Spam Honeypot */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="report-website">Website</label>
            <input
              id="report-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypotWebsite}
              onChange={(e) => setHoneypotWebsite(e.target.value)}
            />
          </div>

          {/* Clean Top Header */}
          <div className="mb-6 flex flex-col gap-4 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
            <div>
              <div className="mb-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {dt('Dëshmitë')}
                </button>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                  {dt('Hapi 2 nga 2')}
                </span>
                {mediaItems.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {mediaItems.length} {mediaItems.length === 1 ? dt('dëshmi') : dt('dëshmi')}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                {dt('Detajet e Raportimit')}
              </h1>
              <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                {dt('Zgjidhni komunën, drejtorinë dhe përshkruani shkurt problemin.')}
              </p>
            </div>

            <button
              type="button"
              data-tour="report-ai"
              onClick={analyzeWithAI}
              disabled={isAnalyzing}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 text-xs font-extrabold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200 dark:hover:bg-blue-500/25"
            >
              {isAnalyzing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isAnalyzing ? dt('Duke analizuar…') : dt('Plotëso Automatikisht (AI)')}</span>
            </button>
          </div>

          {aiInsights?.routingReason && (
            <div className="mb-6 flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/80 px-4 py-3 text-xs font-semibold text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/30 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>{dt(aiInsights.routingReason)}</span>
            </div>
          )}

          <div className="space-y-6">
            {/* ── SEKSIONI 1: KU NDODHET PROBLEMI? (Komuna + GPS + Harta + Adresa) ── */}
            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-white/10 dark:bg-slate-800/40">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-blue-600 text-xs font-extrabold text-white">1</span>
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base dark:text-white">
                    {dt('Komuna dhe Lokacioni')}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={dt('Zgjidhni komunën nga 38 komunat e Kosovës')}
                    value={municipality}
                    onChange={e => {
                      setMunicipality(e.target.value);
                      if (errors.municipality) setErrors({ ...errors, municipality: '' });
                      if (MUNICIPALITY_COORDINATES[e.target.value]) {
                        setCoordinates(MUNICIPALITY_COORDINATES[e.target.value]);
                      }
                    }}
                    className={cn(
                      'h-10 rounded-xl border bg-white px-3 text-xs font-bold text-slate-900 outline-none focus:border-blue-600 dark:bg-slate-900 dark:text-white sm:min-w-[200px]',
                      errors.municipality ? 'border-rose-500' : 'border-slate-300 dark:border-white/15',
                    )}
                  >
                    <option value="">{dt('Zgjidh Komunën (38 Komunat)')}</option>
                    {KOSOVO_MUNICIPALITIES.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-tour="report-location"
                    disabled={isLocating}
                    onClick={() => {
                      if (navigator.geolocation) {
                        setIsLocating(true);
                        navigator.geolocation.getCurrentPosition(
                          async (pos) => {
                            const lat = pos.coords.latitude;
                            const lng = pos.coords.longitude;
                            setCoordinates([lat, lng]);
                            const near = nearestMunicipality(lat, lng);
                            if (near && near.km < 30) {
                              setMunicipality(near.name);
                              setErrors(prev => (prev.municipality ? { ...prev, municipality: '' } : prev));
                            }
                            try {
                              const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
                              const data = await res.json();
                              if (data && data.address) {
                                const city = data.address.city || data.address.town || data.address.village || data.address.municipality;
                                if (city) {
                                  const exactCommune = mapToKosovoMunicipality(city);
                                  if (exactCommune) setMunicipality(exactCommune);
                                }
                                preventSearch.current = true;
                                setAddress(data.display_name);
                              } else {
                                setAddress('Lokacioni juaj GPS (Live)');
                              }
                            } catch (err) {
                              console.error('Reverse geocode error', err);
                              setAddress('Lokacioni juaj GPS (Live)');
                            } finally {
                              setIsLocating(false);
                            }
                          },
                          (err) => {
                            console.warn(err);
                            setIsLocating(false);
                            toast.error(dt('Nuk u gjet lokacioni GPS. Lejoni qasjen ose klikoni direkt në hartë.'));
                          },
                          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
                        );
                      } else {
                        toast.error(dt('Shfletuesi juaj nuk e mbështet GPS-in.'));
                      }
                    }}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    {isLocating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{isLocating ? dt('Duke gjetur…') : dt('Zbulo me GPS')}</span>
                  </button>
                </div>
              </div>

              {errors.municipality && (
                <p data-field-error className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {errors.municipality}
                </p>
              )}

              <div className="flex flex-wrap gap-1.5" role="group" aria-label={dt('Komunat kryesore')}>
                {(['Prishtinë', 'Prizren', 'Pejë', 'Gjilan', 'Ferizaj', 'Mitrovicë', 'Gjakovë'] as const).map(city => {
                  const active = municipality === city;
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => {
                        setMunicipality(city);
                        if (errors.municipality) setErrors({ ...errors, municipality: '' });
                        if (MUNICIPALITY_COORDINATES[city]) setCoordinates(MUNICIPALITY_COORDINATES[city]);
                      }}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-bold transition-colors',
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200',
                      )}
                    >
                      {city}
                    </button>
                  );
                })}
              </div>

              <div className="relative z-0 h-48 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white sm:h-56 dark:border-white/15 dark:bg-slate-900">
                <SafeMapContainer>
                  <MapContainer center={coordinates} zoom={13} scrollWheelZoom={true} className="h-full w-full" zoomControl={true}>
                    <TileLayer
                      attribution=""
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      className={document.documentElement.classList.contains('dark') ? 'map-tiles-dark' : undefined}
                    />
                    <LocationMarker position={coordinates} setPosition={setCoordinates} setAddress={setAddress} setMunicipality={setMunicipality} preventSearchRef={preventSearch} />
                  </MapContainer>
                </SafeMapContainer>
              </div>

              {locationCheck.status !== 'ok' && (
                <p role="alert" data-field-error className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {dt(locationCheck.message)}
                    {locationCheck.status === 'mismatch' && (
                      <button type="button" onClick={() => setMunicipality(locationCheck.suggested)} className="ml-2 underline">
                        {dt(`Përdor ${locationCheck.suggested}`)}
                      </button>
                    )}
                  </span>
                </p>
              )}

              <div className="relative">
                <input
                  type="text"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                  placeholder={dt('Rruga, lagjja ose pika e referimit (ose prekni direkt në hartë)…')}
                />
                {isSearchingAddress && (
                  <div className="absolute right-4 top-1/2 -translate-y-1/2">
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
                  </div>
                )}
                {addressSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900">
                    {addressSuggestions.map((sug, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => selectSuggestion(sug)}
                        className="flex w-full items-start gap-2 border-b border-slate-100 px-4 py-2.5 text-left text-xs font-medium text-slate-700 last:border-0 hover:bg-slate-50 dark:border-white/5 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span>{sug.display_name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* ── SEKSIONI 2: KUJT I DREJTOHET? (Drejtoria Komunale / Institucioni) ── */}
            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-white/10 dark:bg-slate-800/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-blue-600 text-xs font-extrabold text-white">2</span>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 sm:text-base dark:text-white">
                      {dt('Drejtoria Komunale ose Institucioni')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {municipality
                        ? `${dt('Adresohet direkt te Komuna')} ${municipality} ${dt('me afat ligjor përgjigjeje.')}`
                        : dt('Zgjidhni me 1 klik drejtorinë përgjegjëse.')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllDirectorates(v => !v)}
                  className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                >
                  {showAllDirectorates
                    ? dt('Shfaq më pak')
                    : `${dt('Shfaq të gjitha')} (${MUNICIPAL_DIRECTORATES.length})`}
                </button>
              </div>

              {/* AI Smart Directorate Recommendation (auto-corrects mismatch between photo/text and chosen directorate) */}
              {(() => {
                const topAi = sectorSuggestions[0]?.entry;
                if (!topAi) return null;
                const matchesAi = category === topAi.name;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-950/30">
                    <div className="min-w-0 flex-1">
                      <span className="font-extrabold text-indigo-900 dark:text-indigo-200">
                        {matchesAi ? dt('✓ Drejtoria e rekomanduar nga AI') : dt('Rekomandim nga AI (bazuar në foto & tekst)')}:{' '}
                      </span>
                      <span className="font-bold text-indigo-700 dark:text-indigo-300">
                        {dt(sectorLabel(topAi, municipality))}
                      </span>
                    </div>
                    {!matchesAi && (
                      <button
                        type="button"
                        onClick={() => {
                          pickSector(topAi.name);
                          toast.success(dt(`Drejtoria u përditësua: ${topAi.name}`));
                        }}
                        className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-indigo-700"
                      >
                        {dt('Përmirëso automatikisht')}
                      </button>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {(showAllDirectorates ? MUNICIPAL_DIRECTORATES : MUNICIPAL_DIRECTORATES.slice(0, 6)).map(dir => {
                  const active = category === dir.sectorName;
                  const entry = sectorByName(dir.sectorName);
                  return (
                    <button
                      key={dir.id}
                      type="button"
                      onClick={() => pickDirectoratePreset(dir, true)}
                      aria-pressed={active}
                      className={cn(
                        'flex flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-all',
                        active
                          ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400 dark:border-white/10 dark:bg-slate-900 dark:text-slate-100',
                      )}
                    >
                      <div>
                        <span className="block text-xs font-extrabold leading-snug">{dt(dir.shortTitle)}</span>
                        <span className={cn('mt-1 block line-clamp-2 text-[11px] leading-relaxed', active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400')}>
                          {dt(dir.subtitle)}
                        </span>
                      </div>
                      {entry && (
                        <span className={cn('mt-2.5 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold', active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300')}>
                          {dt('Afati')}: {entry.responseHours}h
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {category && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-xs dark:border-blue-400/20 dark:bg-blue-500/10">
                  <span className="font-bold text-blue-900 dark:text-blue-200">
                    {dt('Zgjedhur')}: {sectorByName(category) ? dt(sectorLabel(sectorByName(category)!, municipality)) : dt(category)}
                  </span>
                  {sectorByName(category) && (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700 dark:bg-slate-900 dark:text-blue-300">
                      {dt(LEVEL_LABEL[sectorByName(category)!.level])} · {sectorByName(category)!.responseHours}h
                    </span>
                  )}
                </div>
              )}

              {(errors.topicCategory || errors.category) && (
                <p data-field-error className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {errors.category || errors.topicCategory}
                </p>
              )}

              {/* Collapsible Advanced Ministries / 40-Topic Selector */}
              <div className="border-t border-slate-200/70 pt-3 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAdvancedSector(v => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
                >
                  <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', showAdvancedSector && 'rotate-90')} aria-hidden="true" />
                  {dt('Kërko institucion tjetër, ministri ose agjenci qendrore (60+ institucione)')}
                </button>

                {showAdvancedSector && (
                  <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div data-tour="report-topic">
                      <label htmlFor="report-topic-category" className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        {dt('Tema kryesore')}
                      </label>
                      <select
                        id="report-topic-category"
                        value={topicCategory}
                        onChange={event => {
                          setTopicCategory(event.target.value);
                          if (errors.topicCategory) setErrors({ ...errors, topicCategory: '' });
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="">{dt('Zgjidhni temën kryesore')}</option>
                        {REPORT_TOPICS.map(topic => (
                          <option key={topic.id} value={topic.id}>{getReportTopicValueLabel(topic.id)}</option>
                        ))}
                      </select>
                    </div>

                    <div className="relative" ref={categoryDropdownRef} data-tour="report-sector">
                      <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        {dt('Kërko institucionin ose ministrinë')}
                      </label>
                      <div
                        className="flex cursor-text items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                        onClick={() => setIsCategoryDropdownOpen(true)}
                      >
                        <input
                          type="text"
                          value={isCategoryDropdownOpen ? categorySearchTerm : (category ? (sectorByName(category) ? dt(sectorLabel(sectorByName(category)!, municipality)) : dt(category)) : '')}
                          onChange={(e) => {
                            setCategorySearchTerm(e.target.value);
                            setIsCategoryDropdownOpen(true);
                            if (errors.category) setErrors({ ...errors, category: '' });
                          }}
                          placeholder={dt('Shkruani p.sh. Policia, KEDS, Ministria, ATK…')}
                          className="w-full bg-transparent outline-none placeholder:font-normal placeholder:text-slate-400"
                        />
                        <ChevronRight className={cn('h-4 w-4 text-slate-400 transition-transform', isCategoryDropdownOpen && 'rotate-90')} aria-hidden="true" />
                      </div>

                      {isCategoryDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900">
                          {groups.map(group => {
                            const filteredInGroup = allCategories.filter(c => {
                              if ((c.group || 'Të tjera') !== group) return false;
                              if (!categorySearchTerm) return true;
                              const term = categorySearchTerm.toLowerCase();
                              return dt(c.name).toLowerCase().includes(term) || Boolean((c as { keywords?: string }).keywords?.toLowerCase().includes(term));
                            });
                            if (filteredInGroup.length === 0) return null;
                            return (
                              <div key={group}>
                                <div className="sticky top-0 bg-slate-100 px-3.5 py-1.5 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {dt(group)}
                                </div>
                                {filteredInGroup.map(c => (
                                  <button
                                    key={c.name}
                                    type="button"
                                    onClick={() => {
                                      pickSector(c.name);
                                      const entry = sectorByName(c.name);
                                      if (entry && !topicCategory) setTopicCategory(entry.topics[0]);
                                    }}
                                    className="w-full border-b border-slate-100 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 last:border-0 hover:bg-blue-50 dark:border-white/5 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    {sectorByName(c.name) ? dt(sectorLabel(sectorByName(c.name)!, municipality)) : dt(c.name)}
                                  </button>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {topicCategory && sectorSuggestions.length > 0 && (
                        <div className="mt-2.5 flex flex-col gap-1.5" data-testid="sector-suggestions">
                          {sectorSuggestions.slice(0, 3).map(({ entry, label, reason }) => (
                            <button
                              key={entry.name}
                              type="button"
                              onClick={() => pickSector(entry.name)}
                              aria-pressed={category === entry.name}
                              className={cn(
                                'w-full rounded-xl border px-3 py-2 text-left text-xs transition-colors',
                                category === entry.name
                                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-500/15'
                                  : 'border-slate-200 bg-white hover:border-blue-400 dark:border-white/10 dark:bg-slate-900',
                              )}
                            >
                              <span className="font-bold text-slate-900 dark:text-white">{dt(label)}</span>
                              <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                                {dt(reason)} · {entry.responseHours}h
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* ── SEKSIONI 3: ÇFARË KA NDODHUR? (Titulli + Përshkrimi + Urgjenca) ── */}
            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-white/10 dark:bg-slate-800/40">
              <div className="flex items-center gap-2.5">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-blue-600 text-xs font-extrabold text-white">3</span>
                <h2 className="text-sm font-extrabold text-slate-900 sm:text-base dark:text-white">
                  {dt('Përshkrimi i Problemit')}
                </h2>
              </div>

              <div>
                <label htmlFor="report-title-input" className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {dt('Titulli i shkurtër')}
                </label>
                <input
                  id="report-title-input"
                  required
                  type="text"
                  value={title}
                  onChange={(e) => { setTitle(e.target.value); if (errors.title) setErrors({ ...errors, title: '' }); }}
                  placeholder={dt('P.sh. Gropë e rrezikshme në rrugën kryesore…')}
                  className={cn(
                    'w-full rounded-xl border bg-white px-4 py-3 text-sm font-semibold text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:bg-slate-900 dark:text-white',
                    errors.title ? 'border-rose-500' : 'border-slate-200 dark:border-white/15',
                  )}
                />
                {errors.title && (
                  <p data-field-error className="mt-1.5 flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> {errors.title}
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="report-desc-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {dt('Përshkrimi i detajuar')}
                  </label>
                  <button
                    type="button"
                    onClick={toggleVoiceDictation}
                    className={cn(
                      'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-bold transition',
                      isDictating
                        ? 'border-rose-500 bg-rose-600 text-white animate-pulse'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200',
                    )}
                  >
                    {isDictating ? <MicOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Mic className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />}
                    <span>{isDictating ? dt('Ndalo diktimin') : dt('Dikto me Zë')}</span>
                  </button>
                </div>
                <textarea
                  id="report-desc-input"
                  required
                  value={description}
                  onChange={(e) => { setDescription(e.target.value); if (errors.description) setErrors({ ...errors, description: '' }); }}
                  rows={4}
                  className={cn(
                    'w-full resize-none rounded-xl border bg-white px-4 py-3 text-sm font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:bg-slate-900 dark:text-white',
                    errors.description ? 'border-rose-500' : 'border-slate-200 dark:border-white/15',
                  )}
                  placeholder={dt('Shkruani shkurt çfarë po ndodh dhe sa kohë ka që ekziston problemi…')}
                />
                {errors.description && (
                  <p data-field-error className="mt-1.5 flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> {errors.description}
                  </p>
                )}
              </div>

              <div>
                <span className="mb-2 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {dt('Niveli i urgjencës')}
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={dt('Niveli i urgjencës')}>
                  {([
                    { value: 'E ulët', label: 'E ulët', activeClass: 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' },
                    { value: 'Mesatare', label: 'Mesatare', activeClass: 'border-blue-600 bg-blue-600 text-white' },
                    { value: 'E lartë', label: 'E lartë', activeClass: 'border-amber-600 bg-amber-600 text-white' },
                    { value: 'Kritike', label: 'Kritike', activeClass: 'border-rose-600 bg-rose-600 text-white' },
                  ] as const).map(opt => {
                    const active = urgency === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setUrgency(opt.value)}
                        className={cn(
                          'h-10 rounded-xl border text-xs font-extrabold transition-all',
                          active
                            ? opt.activeClass
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200',
                        )}
                      >
                        {dt(opt.label)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* ── SEKSIONI 4: PRIVATËSIA & DËRGIMI ── */}
            <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 dark:border-white/10 dark:bg-slate-800/40">
              <label data-tour="report-anon" className="flex cursor-pointer select-none items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-3.5 transition hover:border-blue-400 dark:border-white/10 dark:bg-slate-900">
                <div>
                  <span className="block text-xs font-extrabold text-slate-900 dark:text-white">
                    {dt('Dërgo raportimin si Anonim')}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {dt('Emri dhe kontakti juaj nuk publikohen askund në platformë.')}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={e => setIsAnonymous(e.target.checked)}
                  className="h-5 w-5 shrink-0 rounded accent-blue-600"
                />
              </label>

              {(!currentUser || currentUser?.role === 'guest') && !isAnonymous && (
                <div data-tour="report-identity" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {dt('Emri dhe Mbiemri')}
                    </label>
                    <input
                      required
                      type="text"
                      value={guestName}
                      onChange={(e) => { setGuestName(e.target.value); if (errors.guestName) setErrors({ ...errors, guestName: '' }); }}
                      placeholder={dt('Emri juaj (mbetet privat për stafin)')}
                      className={cn(
                        'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 dark:bg-slate-900 dark:text-white',
                        errors.guestName ? 'border-rose-500' : 'border-slate-200 dark:border-white/15',
                      )}
                    />
                    {errors.guestName && (
                      <p data-field-error className="mt-1 flex items-center gap-1 text-xs font-bold text-rose-600">
                        <AlertCircle className="h-3 w-3" aria-hidden="true" /> {errors.guestName}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {dt('Numri i telefonit')}
                    </label>
                    <input
                      required
                      type="tel"
                      value={guestPhone}
                      onChange={(e) => { setGuestPhone(e.target.value); if (errors.guestPhone) setErrors({ ...errors, guestPhone: '' }); }}
                      placeholder="+383 44 XXX XXX"
                      className={cn(
                        'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 dark:bg-slate-900 dark:text-white',
                        errors.guestPhone ? 'border-rose-500' : 'border-slate-200 dark:border-white/15',
                      )}
                    />
                    {errors.guestPhone && (
                      <p data-field-error className="mt-1 flex items-center gap-1 text-xs font-bold text-rose-600">
                        <AlertCircle className="h-3 w-3" aria-hidden="true" /> {errors.guestPhone}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {(currentUser?.role === 'adsadmin' || currentUser?.role === 'superadmin') && (
                <div className="space-y-2">
                  <label className="flex cursor-pointer select-none items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-400/20 dark:bg-indigo-500/10">
                    <input type="checkbox" checked={isAd} onChange={e => setIsAd(e.target.checked)} className="h-4 w-4 rounded accent-indigo-600" />
                    <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200">{dt('Posto si Reklamë (Sponsorizuar)')}</span>
                  </label>
                  {isAd && (
                    <input
                      type="url"
                      value={adLink}
                      onChange={e => setAdLink(e.target.value)}
                      placeholder={dt('Linku i reklamës (opsional) — https://…')}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    />
                  )}
                </div>
              )}

              {aiContentVerdict && !aiContentVerdict.approved && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-bold text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <span>{aiContentVerdict.reasonSq}</span>
                </div>
              )}

              <button
                type="submit"
                data-tour="report-submit"
                disabled={isSubmitting}
                className="flex h-13 w-full items-center justify-center gap-2.5 rounded-2xl bg-blue-600 px-6 text-sm font-extrabold text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {dt('Duke dërguar raportimin…')}</>
                ) : (
                  dt('Dërgo Raportimin')
                )}
              </button>
            </section>
          </div>
        </form>
      )}

      {step === 2 && (isSubmitting || finishing) && (
        <div className="bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)]/80 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200/60 dark:border-white/10 rounded-[28px] p-8 md:p-16 text-center animate-in zoom-in-95 duration-500 max-w-2xl mx-auto relative overflow-hidden flex flex-col items-center justify-center min-h-[420px]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.12),transparent_35%),radial-gradient(circle_at_bottom,_rgba(244,63,94,0.12),transparent_40%)]" />
          <div className="relative z-10 flex w-full flex-col items-center">
            <h2 className="text-2xl md:text-3xl font-black text-[var(--color-text)] dark:text-white tracking-tight mb-3 uppercase">{finishing ? dt('U dërgua') : dt('Duke Procesuar')}</h2>
            <p className="text-[var(--color-text-muted)] dark:text-slate-300 font-medium max-w-md mx-auto leading-relaxed mb-8">{dt('Raporti juaj po dërgohet te institucioni përgjegjës.')}</p>
            <SubmissionJourney done={finishing} stage={submitStage} institution={municipality || undefined} />
            <p className="mt-5 text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">{dt('Mos e mbyllni faqen. Nëse lidhja dështon, forma ruhet dhe merrni mesazh për ta provuar përsëri.')}</p>
            {canCancel && !finishing && (
              <button type="button" onClick={cancelSubmit} className="mt-6 px-5 py-3 rounded-xl border-2 border-indigo-600 text-indigo-700 dark:text-indigo-300 font-bold text-sm">
                {dt('Po vonon? Ndale dhe provo përsëri')}
              </button>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)]/80 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200/60 dark:border-white/10 rounded-[28px] p-8 md:p-14 text-center animate-in zoom-in-95 duration-500 max-w-2xl mx-auto relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-amber-500 text-slate-950 px-3 md:px-4 py-1 text-xs md:text-xs font-bold tracking-wide border-b-4 border-l-4 border-white">{dt(`Raporti: Në shqyrtim`)}
          </div>
          
          <div className="w-20 h-20 md:w-28 md:h-28 bg-emerald-50 border-2 border-emerald-200 rounded-[28px] flex items-center justify-center mx-auto mb-6 md:mb-8 relative">
            <CheckCircle2 className="w-10 h-10 md:w-16 md:h-16 text-emerald-600 relative z-10" />
          </div>
          <h1 className="text-[28px] md:text-[36px] font-bold text-[var(--color-text)] dark:text-white tracking-tight mb-4">{dt(`Raportimi u pranua`)}<span className="text-indigo-600">.</span></h1>
          <p className="text-slate-600 dark:text-slate-200 font-medium text-sm md:text-base lg:text-lg mb-6 md:mb-8 font-serif italic max-w-md mx-auto">{dt(`Raportimi iu dërgua agjentëve dhe administratorëve për shqyrtim. Përdorni Track-ID për ta ndjekur statusin e tij në çdo moment.`)}</p>
          <div className="w-full mb-8 rounded-2xl border border-slate-200/60 dark:border-white/10 bg-slate-50 dark:bg-slate-800 p-4 text-left shadow-inner">
            <div className="text-xs uppercase tracking-[0.2em] text-slate-600 dark:text-slate-400 font-bold">{dt('Track-ID i raportimit')}</div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <code className="text-lg font-black tracking-wider text-slate-900 dark:text-white break-all">{submittedReportId}</code>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(submittedReportId);
                    toast.success(dt('Track-ID u kopjua.'));
                  } catch {
                    toast.error(dt('Kopjimi nuk u realizua. Shënojeni Track-ID me dorë.'));
                  }
                }}
                className="shrink-0 min-h-11 px-3 text-xs font-bold text-blue-600 hover:text-blue-700"
              >{dt('Kopjo')}</button>
            </div>
          </div>
          
          <div role="note" className="mb-8 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-xs leading-relaxed text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-100">
            <p className="font-black">{dt('Çfarë ndodh tani')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>{dt('Statusi është “Në pritje”: raporti pret shqyrtimin. Nuk është ende publik.')}</li>
              <li>{dt('Pasi të aprovohet, dërgohet te institucioni përgjegjës dhe shfaqet në hartë dhe regjistër.')}</li>
              <li>{dt('Ruajeni Track-ID: është mënyra e vetme për ta ndjekur raportin pa llogari.')}</li>
            </ul>
          </div>

          {currentUser && (
            <div className="inline-flex items-center justify-center gap-3 bg-[#0b1f3a] text-white px-6 md:px-8 py-3 md:py-4 font-bold tracking-wide text-xs md:text-xs mb-6 w-full rounded-2xl shadow-sm">
              <CheckCircle2 className="w-4 h-4 md:w-5 md:h-5 text-emerald-400" />{dt(`Titulli: +10 Pikë Qytetare`)}
            </div>
          )}

          {/* 1-Click Share to Debati Qytetar (Post / Reel / Story / Message) */}
          <div className="mb-8 rounded-2xl border border-blue-200/80 bg-blue-50/60 p-4 text-left dark:border-blue-900/40 dark:bg-blue-950/20">
            <p className="text-xs font-black uppercase tracking-wider text-blue-900 dark:text-blue-200">
              {dt('Shpërndaje rastin edhe në Debati Qytetar')}
            </p>
            <p className="mt-0.5 text-[11px] text-blue-800/80 dark:text-blue-300/80">
              {dt('Rrit ndërgjegjësimin e komunitetit duke e ndarë raportimin me një klikim:')}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => navigate(`/share-target?title=${encodeURIComponent(title || 'Raportim qytetar')}&text=${encodeURIComponent(`${description || ''} Track-ID: ${submittedReportId}`.trim())}`)}
                className="rounded-xl bg-white px-3 py-2.5 text-center text-[11px] font-black text-slate-900 shadow-xs ring-1 ring-slate-200 hover:bg-blue-600 hover:text-white dark:bg-slate-900 dark:text-white dark:ring-slate-700 transition-colors cursor-pointer"
              >
                {dt('Postim Debati')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/debati/reels')}
                className="rounded-xl bg-white px-3 py-2.5 text-center text-[11px] font-black text-slate-900 shadow-xs ring-1 ring-slate-200 hover:bg-slate-900 hover:text-white dark:bg-slate-900 dark:text-white dark:ring-slate-700 transition-colors cursor-pointer"
              >
                {dt('Reel 9:16')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/debati')}
                className="rounded-xl bg-white px-3 py-2.5 text-center text-[11px] font-black text-slate-900 shadow-xs ring-1 ring-slate-200 hover:bg-indigo-600 hover:text-white dark:bg-slate-900 dark:text-white dark:ring-slate-700 transition-colors cursor-pointer"
              >
                {dt('Story 24h')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/debati/messages')}
                className="rounded-xl bg-white px-3 py-2.5 text-center text-[11px] font-black text-slate-900 shadow-xs ring-1 ring-slate-200 hover:bg-emerald-600 hover:text-white dark:bg-slate-900 dark:text-white dark:ring-slate-700 transition-colors cursor-pointer"
              >
                {dt('Dërgo Mesazh')}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <button onClick={() => navigate(`/trackid?id=${encodeURIComponent(submittedReportId)}`)} className="flex-1 px-6 md:px-8 py-4 md:py-5 bg-slate-900 hover:bg-[#003865] text-white font-bold tracking-wide text-xs md:text-xs transition-colors border border-slate-200/60 dark:border-white/10 rounded-xl">{dt(`Ndiq raportimin`)}
            </button>
            <button onClick={() => { mediaItems.forEach((item) => { if (item.url?.startsWith('blob:')) URL.revokeObjectURL(item.url); }); pendingReportIdRef.current = null; setStep(1); setTitle(''); setDescription(''); setMediaItems([]); }} className="flex-1 px-6 md:px-8 py-4 md:py-5 bg-[var(--color-surface)] dark:bg-[var(--color-surface-dark)] dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[var(--color-text)] dark:text-white border border-slate-200/60 dark:border-white/10 rounded-xl font-bold tracking-wide text-xs md:text-xs transition-colors">{dt(`Rast i Ri`)}
            </button>
          </div>
        </div>
       )}

       {/* Strategic Transparent Partner Slot — Below Form / Receipt (Never Interrupts Input Flow) */}
       {!isSubmitting && !finishing && (
         <div className="mt-8">
           <AdBanner
             position="banner"
             slotIndex={1}
             slotLabel="Pozicioni 2 · Fund Raportimi"
             municipality={municipality || undefined}
             className="max-w-none"
           />
         </div>
       )}

     </motion.div>
    </>
  );
}
