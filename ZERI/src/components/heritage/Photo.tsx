import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { PHOTO_CREDITS } from '../../lib/heritage/photoCredits';

/**
 * A photograph from /public/heritage/photos/<name>.webp (made by scripts/crop-heritage-photos.mjs). When the file is not there (or fails to load)
 * the frame stays as a quiet plate, so a missing image never breaks a card. `credit` is shown on the
 * photo itself — a picture without its author and licence should not be published.
 */
export function Photo({
  name, alt, credit, className = '', imgClassName = '', position = 'center', ext = 'webp', bare = false, noCredit = false, sizes = '(max-width: 640px) 100vw, 480px',
}: {
  name: string; alt: string; credit?: string; className?: string; imgClassName?: string; position?: string; ext?: 'jpg' | 'webp' | 'png';
  /** Draw nothing when the file is missing, so the art behind the frame shows instead of a plate. */
  bare?: boolean;
  /** The caller shows the credit itself (for example inside a card that is already a link). */
  noCredit?: boolean;
  /** Responsive image sizes hint. */
  sizes?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [name, ext]);
  const found = noCredit ? undefined : PHOTO_CREDITS[name];
  const shownCredit = credit ?? (found ? `${found.author} · ${found.license}` : undefined);
  if (failed && bare) return null;
  return (
    <div className={`hx-photo ${className}`}>
      {failed
        ? <span className="hx-photo-fallback" aria-hidden="true"><Camera className="h-6 w-6" /></span>
        : ext === 'webp'
          ? <img src={`/heritage/photos/${name}.webp`} srcSet={`/heritage/photos/${name}-640.webp 640w, /heritage/photos/${name}.webp 1600w`} sizes={sizes}
              alt={alt} loading="lazy" decoding="async" className={imgClassName || undefined} style={{ objectPosition: position }} onError={() => setFailed(true)} />
          : <img src={`/heritage/photos/${name}.${ext}`} alt={alt} loading="lazy" decoding="async" className={imgClassName || undefined} style={{ objectPosition: position }} onError={() => setFailed(true)} />}
      {shownCredit && !failed && (found && !credit
        ? <a href={found.source} target="_blank" rel="noopener noreferrer" className="absolute bottom-1 right-1 z-10 inline-flex min-h-6 max-w-[75%] items-center truncate rounded bg-black/60 px-2 text-[11px] font-semibold text-white/90 backdrop-blur-sm hover:text-white">© {shownCredit}</a>
        : <span className="absolute bottom-1 right-1.5 z-10 max-w-[75%] truncate rounded bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur-sm">© {shownCredit}</span>)}
    </div>
  );
}
