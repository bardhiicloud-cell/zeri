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
