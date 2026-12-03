import type { HeritageLang } from '../../lib/heritage/types';
import { PHOTO_CREDITS } from '../../lib/heritage/photoCredits';
import { Photo } from './Photo';

function CornerFiligree({ color = '#d9b566' }: { color?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 125"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {/* Outer hairline brass border */}
      <rect x="4" y="4" width="92" height="117" rx="6" fill="none" stroke={color} strokeOpacity="0.55" strokeWidth="0.8" />
      {/* Inner hairline border */}
      <rect x="7.5" y="7.5" width="85" height="110" rx="4" fill="none" stroke={color} strokeOpacity="0.28" strokeWidth="0.55" />
      {/* Corner filigree L-brackets */}
      <path d="M9 17 V9 H17 M83 9 H91 V17 M9 108 V116 H17 M83 116 H91 V108" fill="none" stroke={color} strokeOpacity="0.85" strokeWidth="1.15" strokeLinecap="round" />
      {/* Corner diamond dots */}
      <circle cx="11.5" cy="11.5" r="0.9" fill={color} fillOpacity="0.85" />
      <circle cx="88.5" cy="11.5" r="0.9" fill={color} fillOpacity="0.85" />
      <circle cx="11.5" cy="113.5" r="0.9" fill={color} fillOpacity="0.85" />
      <circle cx="88.5" cy="113.5" r="0.9" fill={color} fillOpacity="0.85" />
    </svg>
  );
}

function LaurelStarEmblem({ isPreUck }: { isPreUck?: boolean }) {
  if (isPreUck) {
    // Eternal flame & olive sprig motif for pre-UÇK forerunners
    return (
      <svg aria-hidden="true" viewBox="0 0 36 24" className="h-5 w-7 text-[#e6c473]">
        {/* Subtle olive arcs */}
        <path d="M5 19 C7 13, 11 10, 14 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        <path d="M31 19 C29 13, 25 10, 22 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        <ellipse cx="9" cy="13.5" rx="1.7" ry="0.9" transform="rotate(-35 9 13.5)" fill="currentColor" opacity="0.7" />
        <ellipse cx="27" cy="13.5" rx="1.7" ry="0.9" transform="rotate(35 27 13.5)" fill="currentColor" opacity="0.7" />
        {/* Eternal flame */}
        <path d="M18 3.5 C20.4 7.2, 21.8 10.1, 21.2 13.4 C20.7 15.8, 19.4 17.4, 18 17.8 C16.6 17.4, 15.3 15.8, 14.8 13.4 C14.2 10.1, 15.6 7.2, 18 3.5 Z" fill="currentColor" opacity="0.92" />
        <path d="M18 8.6 C19.1 10.5, 19.6 12.1, 19.2 13.8 C18.9 15.1, 18.4 15.8, 18 16.1 C17.6 15.8, 17.1 15.1, 16.8 13.8 C16.4 12.1, 16.9 10.5, 18 8.6 Z" fill="#2a070d" opacity="0.55" />
        <line x1="13.5" y1="20.2" x2="22.5" y2="20.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
      </svg>
    );
  }
  // Dignified laurel & five-pointed star motif for UÇK martyrs
  return (
    <svg aria-hidden="true" viewBox="0 0 36 24" className="h-5 w-7 text-[#e6c473]">
      {/* Left & right laurel arcs */}
      <path d="M11 20 C6.5 16.5, 6 10.5, 10 6.5" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.75" />
      <path d="M25 20 C29.5 16.5, 30 10.5, 26 6.5" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" opacity="0.75" />
      <circle cx="7.4" cy="13" r="1.1" fill="currentColor" opacity="0.75" />
      <circle cx="8.6" cy="9.2" r="1" fill="currentColor" opacity="0.7" />
      <circle cx="9.2" cy="16.8" r="1" fill="currentColor" opacity="0.7" />
      <circle cx="28.6" cy="13" r="1.1" fill="currentColor" opacity="0.75" />
      <circle cx="27.4" cy="9.2" r="1" fill="currentColor" opacity="0.7" />
      <circle cx="26.8" cy="16.8" r="1" fill="currentColor" opacity="0.7" />
      {/* Central honour star */}
      <path d="M18 5.2 L19.55 9.8 L24.4 9.85 L20.5 12.75 L21.95 17.4 L18 14.55 L14.05 17.4 L15.5 12.75 L11.6 9.85 L16.45 9.8 Z" fill="currentColor" opacity="0.95" />
    </svg>
  );
}

/**
 * Museum-grade commemorative archival plate for martyrs without a licensed photograph.
 * Matches the exact `w-24 sm:w-28 aspect-[4/5]` architectural rhythm of photographed martyrs.
 */
export function MartyrMemorialPlate({
  name,
  years,
  initials,
  role,
  isPreUck = false,
  lang = 'sq',
}: {
  name: string;
  years: string;
  initials: string;
  role?: string;
  isPreUck?: boolean;
  lang?: HeritageLang;
}) {
  const plateLabel = lang === 'sq' ? 'Pllakë përkujtimore' : 'Memorial plate';
  const bg = isPreUck
    ? 'radial-gradient(ellipse at 50% 24%, #44131c 0%, #1d070c 58%, #0b0305 100%)'
    : 'radial-gradient(ellipse at 50% 24%, #5e0d1c 0%, #24050b 58%, #0c0204 100%)';

  return (
    <figure className="w-24 shrink-0 sm:w-28" title={role ? `${name} — ${role}` : name}>
      <div
        role="img"
        aria-label={`${plateLabel}: ${name} (${years})`}
        className="relative flex aspect-[4/5] flex-col items-center justify-between overflow-hidden rounded-xl px-2 py-2.5 text-center shadow-[inset_0_1px_0_rgba(245,215,127,0.22),0_10px_24px_-14px_rgba(0,0,0,0.65)] ring-1 ring-[#c8102e]/60"
        style={{ background: bg }}
      >
        <CornerFiligree color={isPreUck ? '#d9b566' : '#e4c272'} />

        <div className="relative z-10 mt-0.5 flex flex-col items-center">
          <LaurelStarEmblem isPreUck={isPreUck} />
        </div>

        <div className="relative z-10 flex flex-col items-center">
          <span
            className="hx-serif select-none text-[1.75rem] font-black leading-none tracking-[0.06em] sm:text-[2rem]"
            style={{
              background: 'linear-gradient(180deg, #fff8e7 0%, #ebd08c 55%, #b98f3a 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            {initials}
          </span>
          <span
            aria-hidden="true"
            className="mt-2 block h-px w-9"
            style={{ background: 'linear-gradient(90deg, transparent, rgba(230,196,115,0.8), transparent)' }}
          />
        </div>

        <div className="relative z-10 mb-0.5">
          <span className="inline-block rounded-full border border-[#e6c473]/35 bg-black/35 px-2 py-0.5 font-serif text-[10px] font-bold tracking-[0.08em] text-[#f3dca0]">
            {years}
          </span>
        </div>
      </div>
      <figcaption className="hx-ink-3 mt-1.5 text-[10px] font-semibold leading-snug">
        {plateLabel}
      </figcaption>
    </figure>
  );
}

/**
 * Clean responsive archival plaque for legendary families without a licensed site photograph.
 * Adapts seamlessly from mobile 16:10 to desktop vertical `sm:w-48` without clipping text.
 */
export function FamilyMemorialPlate({
  familyName,
  municipality,
  memberCount,
  lang = 'sq',
}: {
  familyName: string;
  municipality: string;
  memberCount: number;
  lang?: HeritageLang;
}) {
  const shortSurname = familyName.replace(/^Familja\s+/i, '').trim() || familyName;
  const memberLabel = lang === 'sq'
    ? `${memberCount} ${memberCount === 1 ? 'dëshmor' : 'dëshmorë'}`
    : `${memberCount} ${memberCount === 1 ? 'martyr' : 'martyrs'}`;
  const plaqueKicker = lang === 'sq' ? 'Pllakë përkujtimore' : 'Memorial plaque';

  return (
    <div
      role="img"
      aria-label={`${plaqueKicker}: ${familyName}, ${municipality}`}
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4 py-5 text-center"
      style={{ background: 'radial-gradient(ellipse at 50% 25%, #5b0d1b 0%, #23050b 60%, #0b0204 100%)' }}
    >
      {/* Crisp vector frame */}
      <svg
        aria-hidden="true"
        viewBox="0 0 160 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <rect x="6" y="6" width="148" height="108" rx="8" fill="none" stroke="#e4c272" strokeOpacity="0.48" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <rect x="10" y="10" width="140" height="100" rx="5" fill="none" stroke="#e4c272" strokeOpacity="0.22" strokeWidth="0.7" vectorEffect="non-scaling-stroke" />
      </svg>

      <div className="relative z-10 flex max-w-full flex-col items-center gap-1.5">
        <LaurelStarEmblem />
        <p className="text-[9px] font-extrabold uppercase tracking-[0.22em] text-[#e8c675]/80">
          {plaqueKicker}
        </p>
        <p
          className="hx-serif text-balance text-xl font-black leading-tight tracking-wide text-white sm:text-lg"
          style={{
            background: 'linear-gradient(180deg, #fffaf0 0%, #edd391 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
        >
          {shortSurname}
        </p>
        <span
          aria-hidden="true"
          className="block h-px w-10"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(230,196,115,0.75), transparent)' }}
        />
        <p className="text-balance text-[11px] font-semibold leading-snug text-slate-200/85">
          {municipality}
        </p>
        <span className="mt-1 inline-block rounded-full border border-[#e6c473]/35 bg-black/35 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#f3dca0]">
          {memberLabel}
        </span>
      </div>
    </div>
  );
}

export interface HagueLeaderFrameProps {
  leader: {
    id: string;
    name: string;
    photoKey: string;
  };
  lang?: HeritageLang;
}

const HAGUE_MONOGRAM: Record<string, string> = {
  'hashim-thaci': 'HTh',
  'kadri-veseli': 'KV',
  'jakup-krasniqi': 'JK',
  'rexhep-selimi': 'RS',
};

/**
 * Unified editorial portrait frame for the 4 Hague leaders.
 * Renders the licensed Wikimedia portrait for Rexhep Selimi with tasteful warm archival framing,
 * and dignified matching crimson & antique-gold institutional monogram medallions for the other 3
 * (without fake portraits or misleading Wikimedia credits).
 */
export function HaguePortraitFrame({ leader, lang = 'sq' }: HagueLeaderFrameProps) {
  const hasRealPhoto = Boolean(PHOTO_CREDITS[leader.photoKey]);
  const credit = PHOTO_CREDITS[leader.photoKey];
  const monogram = HAGUE_MONOGRAM[leader.id]
    ?? leader.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  if (hasRealPhoto) {
    return (
      <figure className="w-24 shrink-0 sm:w-28">
        <div
          className="relative aspect-[4/5] overflow-hidden rounded-xl border border-[#e6c473]/45 shadow-lg"
          style={{ background: 'linear-gradient(160deg, #ede5d8 0%, #cfc2ae 100%)' }}
        >
          <Photo
            name={leader.photoKey}
            alt={leader.name}
            bare
            noCredit
            position="top"
            className="!absolute inset-0 !bg-transparent"
            imgClassName="grayscale-[22%] sepia-[16%] contrast-[1.04] brightness-[0.95]"
          />
          {/* Subtle warm archival edge vignette so white cutout integrates into the crimson card */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse at 50% 42%, rgba(236,220,192,0.06) 46%, rgba(28,6,10,0.42) 100%)',
              boxShadow: 'inset 0 0 0 1px rgba(230,196,115,0.35)',
            }}
          />
        </div>
        {credit && (
          <figcaption className="mt-1.5 text-[10px] leading-snug text-slate-300/75">
            <a href={credit.source} target="_blank" rel="noopener noreferrer" className="hover:text-white hover:underline">
              © {credit.author} · {credit.license}
            </a>
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <figure className="w-24 shrink-0 sm:w-28">
      <div
        role="img"
        aria-label={`${leader.name} — ${lang === 'sq' ? 'Medalion institucional' : 'Institutional monogram'}`}
        className="relative flex aspect-[4/5] flex-col items-center justify-center overflow-hidden rounded-xl border border-[#e6c473]/45 shadow-lg"
        style={{ background: 'radial-gradient(ellipse at 50% 28%, #5c0e1d 0%, #24050b 62%, #0c0204 100%)' }}
      >
        <CornerFiligree color="#e6c473" />
        {/* Concentric antique-gold institutional medallion */}
        <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border border-[#e6c473]/65 bg-black/25 shadow-[inset_0_0_0_3px_rgba(230,196,115,0.16)] sm:h-[4.5rem] sm:w-[4.5rem]">
          <span
            className="hx-serif select-none text-xl font-black tracking-[0.04em] sm:text-2xl"
            style={{
              background: 'linear-gradient(180deg, #fff8e7 0%, #ebd08c 60%, #b98f3a 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            {monogram}
          </span>
        </div>
        <span className="relative z-10 mt-2 text-[9px] font-extrabold uppercase tracking-[0.2em] text-[#e6c473]/80">
          {lang === 'sq' ? 'UÇK' : 'KLA'}
        </span>
      </div>
      <figcaption className="mt-1.5 text-[10px] leading-snug text-slate-300/70">
        {lang === 'sq' ? 'Arkivi zyrtar' : 'Official record'}
      </figcaption>
    </figure>
  );
}
