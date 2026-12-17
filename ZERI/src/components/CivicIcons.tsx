import React from 'react';
import { cn } from '../lib/utils';

/**
 * Bespoke institutional civic vector emblems for Zëri i Qytetarëve.
 * Replaces generic Unicode emojis with razor-sharp 1.75px heraldic & architectural SVG marks.
 */

export function PulseRadarMark({ className = 'w-4 h-4', live = false }: { className?: string; live?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
      <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="5.5" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.5" />
      <path
        d="M3.5 12h4.2l1.8-3.8 3 7.6 2-3.8h6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {live && <circle cx="19.5" cy="5.5" r="2.5" fill="#10b981" />}
    </svg>
  );
}

export function CivicEndorseSeal({
  className = 'w-5 h-5',
  active = false,
}: {
  className?: string;
  active?: boolean;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
      <path
        d="M12 2.4l2.45 1.55 2.88-.32 1.15 2.66 2.52 1.44-.74 2.8 1.24 2.62-2.08 2.02-.1 2.9-2.82.66-1.5 2.48L12 20.3l-3 1.91-1.5-2.48-2.82-.66-.1-2.9-2.08-2.02 1.24-2.62-.74-2.8 2.52-1.44 1.15-2.66 2.88.32L12 2.4z"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.16 : 0}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 12.2l2.35 2.35 4.85-4.95"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CivicRankCrest({
  rankId,
  className = 'w-6 h-6',
}: {
  rankId: 'observer' | 'voice' | 'guardian' | 'champion' | 'ambassador';
  className?: string;
}) {
  switch (rankId) {
    case 'observer':
      return (
        <svg viewBox="0 0 28 28" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path
            d="M14 2.5L23.5 6.5V14.2C23.5 19.9 19.4 24.1 14 25.8C8.6 24.1 4.5 19.9 4.5 14.2V6.5L14 2.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            fill="currentColor"
            fillOpacity="0.1"
          />
          <circle cx="14" cy="13.8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="14" cy="13.8" r="1.3" fill="currentColor" />
        </svg>
      );
    case 'voice':
      return (
        <svg viewBox="0 0 28 28" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path
            d="M14 2.5L23.5 6.5V14.2C23.5 19.9 19.4 24.1 14 25.8C8.6 24.1 4.5 19.9 4.5 14.2V6.5L14 2.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            fill="currentColor"
            fillOpacity="0.12"
          />
          <path d="M9.5 15V12.2L16.8 9.4V17.8L9.5 15Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
          <path d="M19.3 11.4C20.2 12.3 20.2 14.9 19.3 15.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'guardian':
      return (
        <svg viewBox="0 0 28 28" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path
            d="M14 2.5L23.5 6.5V14.2C23.5 19.9 19.4 24.1 14 25.8C8.6 24.1 4.5 19.9 4.5 14.2V6.5L14 2.5Z"
            stroke="currentColor"
            strokeWidth="1.85"
            fill="currentColor"
            fillOpacity="0.14"
          />
          <path d="M14 7.5V20.5M9.2 13.8H18.8" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />
          <circle cx="14" cy="13.8" r="4.2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'champion':
      return (
        <svg viewBox="0 0 28 28" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path
            d="M14 2.5L23.5 6.5V14.2C23.5 19.9 19.4 24.1 14 25.8C8.6 24.1 4.5 19.9 4.5 14.2V6.5L14 2.5Z"
            stroke="currentColor"
            strokeWidth="1.9"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path
            d="M14 8.2l1.65 3.35 3.7.54-2.68 2.61.63 3.68L14 16.65l-3.3 1.73.63-3.68-2.68-2.61 3.7-.54L14 8.2z"
            stroke="currentColor"
            strokeWidth="1.65"
            fill="currentColor"
            fillOpacity="0.28"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'ambassador':
      return (
        <svg viewBox="0 0 28 28" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path
            d="M14 2.2L24 6.4V14.2C24 20.3 19.7 24.6 14 26.2C8.3 24.6 4 20.3 4 14.2V6.4L14 2.2Z"
            stroke="currentColor"
            strokeWidth="2"
            fill="currentColor"
            fillOpacity="0.18"
          />
          {/* Six Stars Arc of the Republic of Kosovo + Institutional Laurel */}
          <circle cx="9.2" cy="9.6" r="0.95" fill="currentColor" />
          <circle cx="11.1" cy="8.7" r="0.95" fill="currentColor" />
          <circle cx="13.05" cy="8.25" r="0.95" fill="currentColor" />
          <circle cx="14.95" cy="8.25" r="0.95" fill="currentColor" />
          <circle cx="16.9" cy="8.7" r="0.95" fill="currentColor" />
          <circle cx="18.8" cy="9.6" r="0.95" fill="currentColor" />
          <path
            d="M14 11.2L18.4 14.8L15.8 19.6L14 18.2L12.2 19.6L9.6 14.8L14 11.2Z"
            stroke="currentColor"
            strokeWidth="1.65"
            fill="currentColor"
            fillOpacity="0.32"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function CivicMedalGlyph({
  badgeId,
  className = 'w-5 h-5',
}: {
  badgeId: string;
  className?: string;
}) {
  switch (badgeId) {
    case 'first_spark':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'neighborhood_eye':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path d="M2.5 12S6.2 5.8 12 5.8 21.5 12 21.5 12 17.8 18.2 12 18.2 2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'voice_booster':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path d="M12 3.2L19.5 6.4V12.4C19.5 16.9 16.4 20.1 12 21.5C7.6 20.1 4.5 16.9 4.5 12.4V6.4L12 3.2Z" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8.8 12.3l2.2 2.2 4.3-4.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'town_proud':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path d="M3 20h18M5 20V10l7-5 7 5v10M9 20v-5h6v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'daily_hero':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <circle cx="12" cy="12" r="8.8" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="4.8" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cn('shrink-0', className)} aria-hidden="true">
          <path d="M7 4h10v4.5a5 5 0 0 1-10 0V4ZM7 6H4.5a2 2 0 0 0 0 4H7M17 6h2.5a2 2 0 0 1 0 4H17M12 13.5V18M8.5 20h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}
