import { useCallback, useEffect, useState } from 'react';

export interface CivicFlashOption {
  id: string;
  label: string;
  seedWeight: number;
}

export interface CivicFlashPoll {
  id: string;
  category: string;
  kicker: string;
  question: string;
  context: string;
  options: CivicFlashOption[];
}

export const CIVIC_FLASH_POLLS: readonly CivicFlashPoll[] = [
  {
    id: 'flash-infra-priority',
    category: 'Infrastrukturë',
    kicker: 'Prioriteti i Lagjes',
    question: 'Cila duhet të jetë ndërhyrja nr. 1 e komunës në lagjen tuaj këtë muaj?',
    context: 'Renditja u ndihmon qytetarëve dhe drejtorive komunale të shohin nevojën më urgjente.',
    options: [
      { id: 'roads', label: 'Rrugët, gropat dhe trotuaret', seedWeight: 42 },
      { id: 'lighting', label: 'Ndriçimi publik inteligjent LED', seedWeight: 24 },
      { id: 'waste', label: 'Pastrimi dhe kontejnerët e mbeturinave', seedWeight: 21 },
      { id: 'parks', label: 'Parqet dhe këndet për fëmijë', seedWeight: 13 },
    ],
  },
  {
    id: 'flash-sla-deadline',
    category: 'Llogaridhënie',
    kicker: 'Standardi i Përgjigjes',
    question: 'Brenda sa ditësh duhet të përgjigjet zyrtarisht komuna për një raportim me foto?',
    context: 'Përcaktimi i pritshmërisë qytetare për afatin maksimal të reagimit institucional.',
    options: [
      { id: '48h', label: 'Brenda 48 orëve për çdo rast', seedWeight: 54 },
      { id: '7d', label: 'Brenda 7 ditëve pune', seedWeight: 35 },
      { id: '14d', label: 'Brenda 14 ditëve me plan punimesh', seedWeight: 11 },
    ],
  },
  {
    id: 'flash-env-fines',
    category: 'Mjedis',
    kicker: 'Mbrojtja e Hapësirës Publike',
    question: 'Si duhet të ndalet hedhja e mbeturinave jashtë pikave të caktuara në komunë?',
    context: 'Debat mbi balancën mes infrastrukturës së pastrimit dhe gjobave ligjore.',
    options: [
      { id: 'cameras', label: 'Gjoba strikte dhe monitorim në pikat e zeza', seedWeight: 58 },
      { id: 'bins', label: 'Dyfishim i kontejnerëve dhe orarit të pastrimit', seedWeight: 31 },
      { id: 'awareness', label: 'Fushata në shkolla dhe paralajmërim i parë', seedWeight: 11 },
    ],
  },
  {
    id: 'flash-mobility',
    category: 'Transport & Trafik',
    kicker: 'Mobiliteti Urban',
    question: 'Çfarë do ta lironte më shpejt trafikun në qendër të qytetit tuaj?',
    context: 'Zgjidhja më efektive për lëvizjen e përditshme në komunat e Kosovës.',
    options: [
      { id: 'transit', label: 'Transport publik i saktë me orar digjital', seedWeight: 46 },
      { id: 'parking', label: 'Parkingje nëntokësore në hyrje të qendrës', seedWeight: 33 },
      { id: 'walk', label: 'Trotuare të lira dhe shtigje biçikletash', seedWeight: 21 },
    ],
  },
  {
    id: 'flash-school-safety',
    category: 'Arsim & Siguri',
    kicker: 'Siguria e Nxënësve',
    question: 'Cila masë e rrit më shumë sigurinë e fëmijëve përreth shkollave?',
    context: 'Masat prioritare komunale në perimetrin 200 metra rreth çdo shkolle.',
    options: [
      { id: 'carfree', label: 'Ndalim i veturave para hyrjes së shkollës', seedWeight: 49 },
      { id: 'crossings', label: 'Kalime të ngritura me sinjalistikë LED', seedWeight: 34 },
      { id: 'patrol', label: 'Prani e rregullt në fillim dhe mbarim të mësimit', seedWeight: 17 },
    ],
  },
  {
    id: 'flash-qkmf-health',
    category: 'Shëndetësi',
    kicker: 'Kujdesi Parësor (QKMF)',
    question: 'Çfarë duhet përmirësuar së pari në Qendrat e Mjekësisë Familjare?',
    context: 'Fokusi i buxhetit shëndetësor komunal sipas përvojës së pacientëve.',
    options: [
      { id: 'meds', label: 'Furnizim i pandërprerë me barna esenciale', seedWeight: 53 },
      { id: 'booking', label: 'Termine online për të shmangur radhët', seedWeight: 26 },
      { id: 'labs', label: 'Analiza laboratorike të plota brenda ditës', seedWeight: 21 },
    ],
  },
  {
    id: 'flash-budget-100k',
    category: 'Buxhet & Shërbime',
    kicker: 'Buxhetimi me Pjesëmarrje',
    question: 'Nëse komuna ndan 100,000 € direkt për lagjen tuaj, ku do t’i drejtonit?',
    context: 'Simulim i drejtpërdrejtë i buxhetimit me pjesëmarrje qytetare.',
    options: [
      { id: 'green', label: 'Park lagjeje, drunj dhe kënd rekreativ', seedWeight: 41 },
      { id: 'water', label: 'Kanalizim atmosferik dhe rrjet ujësjellësi', seedWeight: 37 },
      { id: 'youth', label: 'Qendër inovacioni, leximi dhe sporti për të rinjtë', seedWeight: 22 },
    ],
  },
  {
    id: 'flash-diaspora',
    category: 'Opinion Publik',
    kicker: 'Mërgata & Zhvillimi Lokal',
    question: 'Cili është modeli më i mirë për përfshirjen e mërgatës në zhvillimin e komunës?',
    context: 'Bashkërendimi transparent mes komunave dhe bashkatdhetarëve.',
    options: [
      { id: 'coinvest', label: 'Grante të përbashkëta 1:1 për biznese e punësim', seedWeight: 48 },
      { id: 'digital', label: 'Konsultim digjital publik për projektet kapitale', seedWeight: 29 },
      { id: 'mentorship', label: 'Bursa dhe mentorim profesional për të rinjtë', seedWeight: 23 },
    ],
  },
];

const FLASH_STORAGE_KEY = 'zeri_flash_votes_v1';
const FLASH_EVENT = 'zeri:flash-votes-updated';

export type FlashVotesMap = Record<string, string>;

export function readFlashVotes(): FlashVotesMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FLASH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FlashVotesMap) : {};
  } catch {
    return {};
  }
}

export function writeFlashVote(pollId: string, optionId: string): FlashVotesMap {
  const current = readFlashVotes();
  const next: FlashVotesMap = { ...current, [pollId]: optionId };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FLASH_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // private mode fallback
    }
    window.dispatchEvent(new CustomEvent(FLASH_EVENT));
  }
  return next;
}

export function computeFlashOptionShare(
  poll: CivicFlashPoll,
  optionId: string,
  chosenOptionId?: string,
): number {
  const totalWeight = poll.options.reduce(
    (sum, o) => sum + o.seedWeight + (chosenOptionId === o.id ? 6 : 0),
    0,
  );
  if (totalWeight <= 0) return 0;
  const opt = poll.options.find((o) => o.id === optionId);
  if (!opt) return 0;
  const weight = opt.seedWeight + (chosenOptionId === optionId ? 6 : 0);
  return Math.round((weight / totalWeight) * 100);
}

export function useCivicFlashVotes() {
  const [votes, setVotes] = useState<FlashVotesMap>(() => readFlashVotes());

  useEffect(() => {
    const sync = () => setVotes(readFlashVotes());
    window.addEventListener(FLASH_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FLASH_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const castFlashVote = useCallback((pollId: string, optionId: string) => {
    const updated = writeFlashVote(pollId, optionId);
    setVotes(updated);
    return updated;
  }, []);

  return {
    votes,
    votedCount: Object.keys(votes).length,
    totalFlashPolls: CIVIC_FLASH_POLLS.length,
    castFlashVote,
  };
}
