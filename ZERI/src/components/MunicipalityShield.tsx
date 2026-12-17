import { useState } from 'react';
import { cn } from '../lib/utils';

interface MunicipalityShieldProps {
  name: string;
  code?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const EMBLEM_SLUGS: Record<string, string> = {
  'decan': 'decan',
  'deçan': 'decan',
  'deçani': 'decan',
  'dragash': 'dragash',
  'dragashi': 'dragash',
  'sharr': 'dragash',
  'drenas': 'drenas',
  'drenasi': 'drenas',
  'gllogoc': 'drenas',
  'gllogovc': 'drenas',
  'ferizaj': 'ferizaj',
  'ferizaji': 'ferizaj',
  'fushe kosove': 'fushe-kosove',
  'fushë kosovë': 'fushe-kosove',
  'fushë kosova': 'fushe-kosove',
  'fushe kosova': 'fushe-kosove',
  'gjakove': 'gjakove',
  'gjakovë': 'gjakove',
  'gjakova': 'gjakove',
  'gjilan': 'gjilan',
  'gjilani': 'gjilan',
  'gracanice': 'gracanice',
  'graçanicë': 'gracanice',
  'graçanica': 'gracanice',
  'hani i elezit': 'hani-i-elezit',
  'istog': 'istog',
  'istogu': 'istog',
  'burim': 'istog',
  'junik': 'junik',
  'juniku': 'junik',
  'kacanik': 'kacanik',
  'kaçanik': 'kacanik',
  'kaçaniku': 'kacanik',
  'kamenice': 'kamenice',
  'kamenicë': 'kamenice',
  'kamenica': 'kamenice',
  'dardane': 'kamenice',
  'dardanë': 'kamenice',
  'kline': 'kline',
  'klinë': 'kline',
  'klina': 'kline',
  'kllokot': 'kllokot',
  'kllokoti': 'kllokot',
  'leposaviq': 'leposaviq',
  'leposaviqi': 'leposaviq',
  'albanik': 'leposaviq',
  'lipjan': 'lipjan',
  'lipjani': 'lipjan',
  'malisheve': 'malisheve',
  'malishevë': 'malisheve',
  'malisheva': 'malisheve',
  'mamushe': 'mamushe',
  'mamushë': 'mamushe',
  'mamusha': 'mamushe',
  'mitrovice': 'mitrovice',
  'mitrovicë': 'mitrovice',
  'mitrovica': 'mitrovice',
  'mitrovica e jugut': 'mitrovice',
  'mitrovica e veriut': 'mitrovica-veriut',
  'mitrovicë e veriut': 'mitrovica-veriut',
  'mitrovica veriore': 'mitrovica-veriut',
  'novoberde': 'novoberde',
  'novobërdë': 'novoberde',
  'novobërda': 'novoberde',
  'artane': 'novoberde',
  'artanë': 'novoberde',
  'obiliq': 'obiliq',
  'obiliqi': 'obiliq',
  'kastriot': 'obiliq',
  'partesh': 'partesh',
  'parteshi': 'partesh',
  'peje': 'peje',
  'pejë': 'peje',
  'peja': 'peje',
  'podujeve': 'podujeve',
  'podujevë': 'podujeve',
  'podujeva': 'podujeve',
  'besiane': 'podujeve',
  'besianë': 'podujeve',
  'prishtine': 'prishtine',
  'prishtinë': 'prishtine',
  'prishtina': 'prishtine',
  'prizren': 'prizren',
  'prizreni': 'prizren',
  'rahovec': 'rahovec',
  'rahoveci': 'rahovec',
  'ranillug': 'ranillug',
  'ranillugu': 'ranillug',
  'shterpce': 'shterpce',
  'shtërpcë': 'shterpce',
  'shtërpca': 'shterpce',
  'shtime': 'shtime',
  'shtimja': 'shtime',
  'skenderaj': 'skenderaj',
  'skënderaj': 'skenderaj',
  'skenderaji': 'skenderaj',
  'suhareke': 'suhareke',
  'suharekë': 'suhareke',
  'suhareka': 'suhareke',
  'therande': 'suhareke',
  'therandë': 'suhareke',
  'viti': 'viti',
  'vitia': 'viti',
  'vushtrri': 'vushtrri',
  'vushtrria': 'vushtrri',
  'zubin potok': 'zubin-potok',
  'zubin potoku': 'zubin-potok',
  'zvecan': 'zvecan',
  'zveçan': 'zvecan',
  'zveçani': 'zvecan',
};

const NATIONAL_NAMES = new Set([
  '',
  'kosova',
  'kosovë',
  'gjithë kosova',
  'gjithe kosova',
  'të gjitha komunat',
  'te gjitha komunat',
  'nacionale',
  'republika e kosovës',
  'all',
]);

export function resolveMunicipalityEmblemUrl(name?: string | null): string | null {
  const normalized = (name ?? '').trim().toLocaleLowerCase('sq-AL');
  if (NATIONAL_NAMES.has(normalized)) {
    return '/heritage/stema-kosoves.png';
  }
  const slug = EMBLEM_SLUGS[normalized];
  return slug ? `/emblems/${slug}.webp` : null;
}

/**
 * Renders the authentic official Coat of Arms (Stema Zyrtare) of all 38 Kosovo municipalities,
 * or the Coat of Arms of the Republic of Kosovo when scoped nationally.
 */
export function MunicipalityShield({
  name,
  code,
  size = 'md',
  className = '',
}: MunicipalityShieldProps) {
  const [failed, setFailed] = useState(false);

  const sizeClasses: Record<NonNullable<MunicipalityShieldProps['size']>, string> = {
    xs: 'w-4 h-5',
    sm: 'w-5 h-6',
    md: 'w-7 h-8 sm:w-8 sm:h-9',
    lg: 'w-10 h-12',
    xl: 'w-14 h-16',
  };

  const currentSize = sizeClasses[size] || sizeClasses.md;
  const emblemUrl = resolveMunicipalityEmblemUrl(name);

  if (emblemUrl && !failed) {
    return (
      <img
        src={emblemUrl}
        alt={name ? `Stema e ${name}` : 'Stema e Republikës së Kosovës'}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn(
          currentSize,
          'shrink-0 object-contain select-none drop-shadow-[0_1px_2px_rgba(15,23,42,0.22)]',
          className,
        )}
      />
    );
  }

  const displayCode = (code || (name || 'KS').slice(0, 2)).toUpperCase();
  return (
    <svg viewBox="0 0 100 120" className={cn(currentSize, 'shrink-0 drop-shadow-sm', className)} aria-hidden="true">
      <path
        d="M 50,4 C 85,4 96,20 96,55 C 96,90 50,116 50,116 C 50,116 4,90 4,55 C 4,20 15,4 50,4 Z"
        fill="#0f284e"
        stroke="#c89b3c"
        strokeWidth="5"
      />
      <path d="M 32,17 L 37,23 L 44,18 L 50,23 L 56,18 L 63,23 L 68,17 L 66,26 L 34,26 Z" fill="#c89b3c" />
      <text
        x="50"
        y="74"
        fontSize="26"
        fontWeight="800"
        fill="#ffffff"
        textAnchor="middle"
        fontFamily="system-ui, sans-serif"
      >
        {displayCode}
      </text>
    </svg>
  );
}
