/**
 * Single source of truth for ad creative sizes.
 *
 * Every placement renders the creative with `object-cover` at a fixed display
 * size (see AdBanner.tsx). The "ideal" size below is 2× that display size, so
 * it stays sharp on retina screens. The "minimum" is 1× and is the smallest
 * file that still looks acceptable. Admin uploads and the public Partners page
 * both read from here, so advertisers and staff always see the same numbers.
 */

export type AdMediaKind = 'image' | 'gif' | 'video';

export interface AdPositionSpec {
  label: string;
  /** Where the placement appears on the site, for advertisers. */
  where: string;
  /** Rendered size on desktop, in CSS pixels (width × height). */
  display: { w: number; h: number };
  /** Recommended upload size (2× the display size). */
  ideal: { w: number; h: number };
  /** Smallest upload accepted (1× the display size). */
  min: { w: number; h: number };
}

export const AD_POSITION_SPECS: Record<string, AdPositionSpec> = {
  top: {
    label: 'Baneri i sipërm',
    where: 'Nën navigimin kryesor, në krye të faqes',
    display: { w: 896, h: 76 },
    ideal: { w: 1792, h: 152 },
    min: { w: 896, h: 76 },
  },
  banner: {
    label: 'Baneri i fundit',
    where: 'Në fund të faqeve strategjike (Donacionet, Idetë, Lajmet)',
    display: { w: 896, h: 120 },
    ideal: { w: 1792, h: 240 },
    min: { w: 896, h: 120 },
  },
  article: {
    label: 'Brenda artikullit',
    where: 'Brenda faqes së lajmit, pas përmbajtjes hyrëse',
    display: { w: 896, h: 224 },
    ideal: { w: 1792, h: 448 },
    min: { w: 896, h: 224 },
  },
  inline: {
    label: 'Mes seksioneve',
    where: 'Mes seksioneve të ballinës, sondazheve dhe statistikave',
    display: { w: 800, h: 200 },
    ideal: { w: 1600, h: 400 },
    min: { w: 800, h: 200 },
  },
  feed: {
    label: 'Mes kartave në rrjedhë',
    where: 'Në rrjedhën e postimeve dhe rezultateve',
    display: { w: 760, h: 96 },
    ideal: { w: 1520, h: 192 },
    min: { w: 760, h: 96 },
  },
  sidebar: {
    label: 'Kolona anësore',
    where: 'Kolona anësore në desktop (forum, lajme, sondazhe)',
    display: { w: 320, h: 200 },
    ideal: { w: 640, h: 400 },
    min: { w: 320, h: 200 },
  },
  vertical: {
    label: 'Shtylla vertikale',
    where: 'Kartelë e lartë vertikale në skajin e djathtë të faqeve kryesore',
    display: { w: 320, h: 360 },
    ideal: { w: 640, h: 720 },
    min: { w: 320, h: 360 },
  },
  corner: {
    label: 'Dritarja VIP në qoshe',
    where: 'Dritare lundruese jo-penguese në këndin e poshtëm të faqes (Pop-up VIP)',
    display: { w: 320, h: 180 },
    ideal: { w: 640, h: 360 },
    min: { w: 320, h: 180 },
  },
};

/** Maximum file size per media kind. Video is the only large format. */
export const AD_MAX_BYTES: Record<AdMediaKind, number> = {
  image: 5 * 1024 * 1024,
  gif: 3 * 1024 * 1024,
  video: 10 * 1024 * 1024,
};

export const AD_VIDEO_MAX_SECONDS = 30;
/** Tolerated difference between the upload's ratio and the placement's ratio. */
const RATIO_TOLERANCE = 0.1;

export const AD_ACCEPT: Record<AdMediaKind, string> = {
  image: 'image/jpeg,image/png,image/webp',
  gif: 'image/gif',
  video: 'video/mp4,video/webm',
};

export const formatMb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(0)} MB`;

/** Human-readable guide shown next to the upload field. */
export function describeAdSpec(position: string, kind: AdMediaKind): string {
  const spec = AD_POSITION_SPECS[position];
  if (!spec) return 'Përzgjidhni një pozicion për të parë madhësinë e rekomanduar.';
  const size = `${spec.ideal.w} × ${spec.ideal.h} px`;
  const min = `minimumi ${spec.min.w} × ${spec.min.h} px`;
  const kindText =
    kind === 'video'
      ? `Video MP4 ose WebM, maks. ${AD_VIDEO_MAX_SECONDS} sekonda, maks. ${formatMb(AD_MAX_BYTES.video)}, pa zë të domosdoshëm.`
      : kind === 'gif'
        ? `GIF e animuar, maks. ${formatMb(AD_MAX_BYTES.gif)}.`
        : `JPG, PNG ose WebP, maks. ${formatMb(AD_MAX_BYTES.image)}.`;
  return `Madhësia ideale: ${size} (${min}). ${kindText}`;
}

export interface AdFileCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  optimized?: boolean;
  durationSeconds?: number;
  posterDataUrl?: string;
}

export type AdImageFitMode = 'cover' | 'contain-blur';

export interface OptimizedAdImageResult {
  file: File;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  optimizedBytes: number;
  warnings: string[];
}

/**
 * Automatically converts any uploaded JPG / PNG / WebP into the exact crisp HD
 * resolution (2x retina) required by the selected ad slot, using high-quality
 * canvas resampling so banners never appear blurry, stretched, or mis-sized.
 */
export function optimizeAdImageFile(
  file: File,
  position: string,
  fitMode: AdImageFitMode = 'cover',
): Promise<OptimizedAdImageResult> {
  const spec = AD_POSITION_SPECS[position] ?? AD_POSITION_SPECS.inline;
  const targetW = spec.ideal.w;
  const targetH = spec.ideal.h;
  const warnings: string[] = [];

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const srcW = img.naturalWidth;
      const srcH = img.naturalHeight;
      if (!srcW || !srcH) {
        reject(new Error('Imazhi nuk ka dimensione të vlefshme.'));
        return;
      }

      if (srcW < Math.round(spec.min.w * 0.6) || srcH < Math.round(spec.min.h * 0.6)) {
        warnings.push(
          `Fotoja origjinale (${srcW} × ${srcH} px) ishte relativisht e vogël; sistemi e përshtati automatikisht në ${targetW} × ${targetH} px HD.`,
        );
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Nuk mund të hapet motori grafik i optimizimit.'));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const srcRatio = srcW / srcH;
      const dstRatio = targetW / targetH;

      if (fitMode === 'contain-blur') {
        // Draw crisp blurred ambient backdrop filling the entire slot
        ctx.save();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.filter = 'blur(26px) brightness(0.68) saturate(1.15)';
        let bgW: number;
        let bgH: number;
        if (srcRatio > dstRatio) {
          bgH = targetH * 1.15;
          bgW = bgH * srcRatio;
        } else {
          bgW = targetW * 1.15;
          bgH = bgW / srcRatio;
        }
        ctx.drawImage(img, (targetW - bgW) / 2, (targetH - bgH) / 2, bgW, bgH);
        ctx.restore();

        // Draw crisp full image centered without cutting off logos/text
        let drawW: number;
        let drawH: number;
        if (srcRatio > dstRatio) {
          drawW = targetW;
          drawH = targetW / srcRatio;
        } else {
          drawH = targetH;
          drawW = targetH * srcRatio;
        }
        ctx.drawImage(img, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
      } else {
        // Smart center-crop (object-cover) into exact targetW x targetH
        let cropW = srcW;
        let cropH = srcH;
        let cropX = 0;
        let cropY = 0;
        if (srcRatio > dstRatio) {
          cropW = srcH * dstRatio;
          cropX = (srcW - cropW) / 2;
        } else {
          cropH = srcW / dstRatio;
          cropY = (srcH - cropH) / 2;
        }
        ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
      }

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'reklama';
      const finishBlob = (blob: Blob | null, mime: string, ext: string) => {
        if (!blob) {
          reject(new Error('Optimizimi i fotos dështoi.'));
          return;
        }
        const optimizedFile = new File([blob], `${baseName}-${targetW}x${targetH}.${ext}`, {
          type: mime,
          lastModified: Date.now(),
        });
        resolve({
          file: optimizedFile,
          width: targetW,
          height: targetH,
          originalWidth: srcW,
          originalHeight: srcH,
          originalBytes: file.size,
          optimizedBytes: optimizedFile.size,
          warnings,
        });
      };

      canvas.toBlob(
        (webpBlob) => {
          if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
            finishBlob(webpBlob, 'image/webp', 'webp');
          } else {
            canvas.toBlob((jpgBlob) => finishBlob(jpgBlob, 'image/jpeg', 'jpg'), 'image/jpeg', 0.92);
          }
        },
        'image/webp',
        0.92,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Skedari nuk është imazh i vlefshëm (JPG, PNG ose WebP).'));
    };
    img.src = objectUrl;
  });
}

/** Reads a local image or video and checks it against the placement. */
export function checkAdFile(file: File, position: string, kind: AdMediaKind): Promise<AdFileCheck> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const spec = AD_POSITION_SPECS[position];

  const maxBytes = kind === 'image' ? 15 * 1024 * 1024 : AD_MAX_BYTES[kind];
  if (file.size > maxBytes) {
    errors.push(`Skedari është ${formatMb(file.size)}, por limiti për ${kind === 'video' ? 'video' : kind === 'gif' ? 'GIF' : 'foto'} është ${formatMb(maxBytes)}.`);
  }
  if (!spec) {
    errors.push('Zgjidhni një pozicion para ngarkimit, që të kontrollohen dimensionet.');
  }

  const url = URL.createObjectURL(file);
  const finish = (partial: Partial<AdFileCheck>) => {
    URL.revokeObjectURL(url);
    const result: AdFileCheck = { ok: errors.length === 0, errors, warnings, ...partial };
    result.ok = errors.length === 0;
    return result;
  };

  const compare = (width: number, height: number) => {
    if (!spec) return;
    if (kind === 'video') {
      if (width < 320 || height < 120) {
        errors.push(`Rezolucioni i videos (${width} × ${height} px) është shumë i ulët për shfaqje të pastër HD.`);
      }
      const ratio = width / height;
      const idealRatio = spec.ideal.w / spec.ideal.h;
      if (Math.abs(ratio - idealRatio) / idealRatio > RATIO_TOLERANCE) {
        warnings.push(`Videoja (${width} × ${height} px) përshtatet automatikisht me raport të pastër në kornizën ${spec.ideal.w} × ${spec.ideal.h} px.`);
      }
      return;
    }
    if (kind === 'gif' && (width < spec.min.w || height < spec.min.h)) {
      warnings.push(`GIF (${width} × ${height} px) është më i vogël se rekomandimi ${spec.min.w} × ${spec.min.h} px.`);
    }
  };

  return new Promise((resolve) => {
    if (kind === 'video') {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        const durationSeconds = Math.round(video.duration || 0);
        if (durationSeconds > AD_VIDEO_MAX_SECONDS) {
          errors.push(`Videoja zgjat ${durationSeconds} sekonda; maksimumi është ${AD_VIDEO_MAX_SECONDS} sekonda.`);
        }
        compare(video.videoWidth, video.videoHeight);
        // Extract a crisp poster frame at the exact slot aspect ratio for preview
        const targetW = spec ? Math.min(spec.ideal.w, 960) : 640;
        const targetH = spec ? Math.max(80, Math.round((targetW * spec.ideal.h) / spec.ideal.w)) : 360;
        const captureFrame = () => {
          try {
            const c = document.createElement('canvas');
            c.width = targetW;
            c.height = targetH;
            const ctx = c.getContext('2d');
            if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              const sRatio = video.videoWidth / video.videoHeight;
              const dRatio = targetW / targetH;
              let cw = video.videoWidth;
              let ch = video.videoHeight;
              let cx = 0;
              let cy = 0;
              if (sRatio > dRatio) {
                cw = video.videoHeight * dRatio;
                cx = (video.videoWidth - cw) / 2;
              } else {
                ch = video.videoWidth / dRatio;
                cy = (video.videoHeight - ch) / 2;
              }
              ctx.drawImage(video, cx, cy, cw, ch, 0, 0, targetW, targetH);
              const posterDataUrl = c.toDataURL('image/jpeg', 0.85);
              resolve(finish({ width: video.videoWidth, height: video.videoHeight, durationSeconds, posterDataUrl }));
              return;
            }
          } catch {
            // Fallback without poster if frame capture fails
          }
          resolve(finish({ width: video.videoWidth, height: video.videoHeight, durationSeconds }));
        };
        video.onseeked = captureFrame;
        try {
          video.currentTime = Math.min(0.4, Math.max(0.05, (video.duration || 1) * 0.1));
        } catch {
          resolve(finish({ width: video.videoWidth, height: video.videoHeight, durationSeconds }));
        }
      };
      video.onerror = () => {
        errors.push('Videoja nuk mund të lexohet. Përdorni MP4 (H.264) ose WebM.');
        resolve(finish({}));
      };
      video.src = url;
      return;
    }

    const img = new Image();
    img.onload = () => {
      compare(img.naturalWidth, img.naturalHeight);
      resolve(finish({ width: img.naturalWidth, height: img.naturalHeight }));
    };
    img.onerror = () => {
      errors.push('Skedari nuk është imazh i vlefshëm.');
      resolve(finish({}));
    };
    img.src = url;
  });
}
