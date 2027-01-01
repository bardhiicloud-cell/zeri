/**
 * Enterprise Civic-Tech Client Media Pipeline.
 *
 * Pure & browser-safe helpers for:
 *  - Deterministic duplicate detection across multi-uploads
 *  - Safe format & size validation
 *  - Client-side 90° clockwise image rotation (canvas re-encode strips EXIF metadata automatically)
 *  - Corrupt / unreadable image detection before upload
 */

export interface MediaIdentity {
  name: string;
  size: number;
  lastModified: number;
  type: string;
}

/** Deterministic fingerprint used to detect duplicate file selections in the same submission. */
export function mediaFingerprint(file: MediaIdentity): string {
  const cleanName = (file.name || '').trim().toLowerCase();
  const cleanType = (file.type || '').trim().toLowerCase();
  return `${cleanName}|${file.size}|${file.lastModified}|${cleanType}`;
}

/** Returns true if `candidate` matches any file already in `existing`. */
export function isDuplicateMedia(
  candidate: MediaIdentity,
  existing: readonly MediaIdentity[],
): boolean {
  const fp = mediaFingerprint(candidate);
  return existing.some((item) => mediaFingerprint(item) === fp);
}

/**
 * Checks if a browser image File can actually be decoded into non-zero dimensions
 * (prevents uploading corrupt/truncated 0x0 images).
 */
export function probeImageReadable(file: File): Promise<{ ok: boolean; width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      resolve({ ok: true, width: 0, height: 0 });
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (ok: boolean, width: number, height: number) => {
      URL.revokeObjectURL(url);
      resolve({ ok, width, height });
    };
    const timer = window.setTimeout(() => done(false, 0, 0), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      done(w > 0 && h > 0, w, h);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(false, 0, 0);
    };
    img.src = url;
  });
}

/**
 * Rotates an image File 90° clockwise on an offscreen Canvas and returns a fresh JPEG File.
 * Re-encoding through Canvas also strips EXIF GPS/device metadata for citizen privacy (Law 06/L-082).
 */
export function rotateImageFile90(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const canvas = document.createElement('canvas');
        canvas.width = h;
        canvas.height = w;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas nuk është i disponueshëm.'));
          return;
        }
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(img, -w / 2, -h / 2);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              reject(new Error('Rrotullimi i fotos dështoi.'));
              return;
            }
            const nextName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
            resolve(new File([blob], nextName, { type: 'image/jpeg', lastModified: Date.now() }));
          },
          'image/jpeg',
          0.88,
        );
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Fotoja nuk u lexua dot për rrotullim.'));
    };
    img.src = url;
  });
}

export interface ZeriWatermarkOptions {
  municipality?: string;
  label?: string;
  /** Reserved for optional future Admin-configured non-intrusive sponsor tag. */
  sponsorText?: string;
}

/**
 * Stamps a clean, subtle, non-intrusive "© Zëri i Qytetarëve" copyright pill
 * onto uploaded citizen evidence photos (bottom-right corner) while stripping
 * EXIF metadata via Canvas re-encoding. Fails safely to the original file if
 * Canvas is unavailable.
 */
export function applyZeriWatermark(file: File, options: ZeriWatermarkOptions = {}): Promise<File> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || !file.type.startsWith('image/')) {
      resolve(file);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        const baseLabel = options.label?.trim() || '© Zëri i Qytetarëve';
        const suffix = options.municipality?.trim() ? ` · ${options.municipality.trim()}` : ' · Verifikuar';
        const stamp = options.sponsorText?.trim()
          ? `${baseLabel}${suffix} · ${options.sponsorText.trim()}`
          : `${baseLabel}${suffix}`;

        const fontSize = Math.max(13, Math.min(34, Math.round(Math.min(w, h) * 0.026)));
        const padX = Math.round(fontSize * 0.75);
        const padY = Math.round(fontSize * 0.42);
        const margin = Math.max(12, Math.round(Math.min(w, h) * 0.022));

        ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        const textWidth = ctx.measureText(stamp).width;
        const pillW = Math.min(w - margin * 2, textWidth + padX * 2);
        const pillH = fontSize + padY * 2;
        const x = Math.max(margin, w - pillW - margin);
        const y = Math.max(margin, h - pillH - margin);
        const r = Math.min(12, Math.round(pillH / 2));

        // Translucent dark-glass pill so text is legible on both bright snow and night asphalt
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = Math.max(1, Math.round(fontSize * 0.06));
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + pillW - r, y);
        ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
        ctx.lineTo(x + pillW, y + pillH - r);
        ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
        ctx.lineTo(x + r, y + pillH);
        ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.textBaseline = 'middle';
        ctx.fillText(stamp, x + padX, y + pillH / 2, pillW - padX * 2);
        ctx.restore();

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              resolve(file);
              return;
            }
            const nextName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
            resolve(new File([blob], nextName, { type: 'image/jpeg', lastModified: Date.now() }));
          },
          'image/jpeg',
          0.9,
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}
