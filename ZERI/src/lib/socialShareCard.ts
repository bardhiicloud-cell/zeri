import type { Report } from '../types';
import { statusLabel } from './reportStatus';

export interface StoryCardMeta {
  titleLines: string[];
  municipalityLabel: string;
  urgencyBadge: string;
  urgencyColor: string;
  statusText: string;
  trackingCode: string;
  endorsementsText: string;
}

/** Pure helper (unit-testable without DOM canvas) that prepares clean wrapped lines & badges for a 9:16 Story Card. */
export function wrapStoryText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return ['Raportim Qytetar'];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxCharsPerLine ? `${word.slice(0, maxCharsPerLine - 1)}…` : word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    const remainingIdx = words.join(' ').indexOf(current);
    const hasMore = remainingIdx >= 0 && remainingIdx + current.length < words.join(' ').length;
    lines.push(hasMore && !current.endsWith('…') ? `${current.slice(0, maxCharsPerLine - 1)}…` : current);
  }
  return lines.slice(0, maxLines);
}

export function buildStoryCardMeta(report: Report): StoryCardMeta {
  const muni = report.location?.municipality?.trim() || 'Republika e Kosovës';
  const municipalityLabel = muni === 'Gjithë Kosova' ? muni : `Komuna e ${muni}`;
  const urg = report.urgency || 'Mesatare';
  const urgencyColor =
    urg === 'Kritike'
      ? '#e11d48'
      : urg === 'E lartë'
        ? '#ea580c'
        : urg === 'Mesatare'
          ? '#d97706'
          : '#0284c7';

  const rawTrack = (report.trackingId || report.id || 'ZQ-KOSOVA').toUpperCase();
  const trackingCode = rawTrack.startsWith('ZQ-') ? rawTrack : `ZQ-${rawTrack.slice(0, 10)}`;
  const upvotes = Math.max(1, Number(report.upvotes) || 1);

  return {
    titleLines: wrapStoryText(report.title || 'Raportim Qytetar në Terren', 26, 3),
    municipalityLabel,
    urgencyBadge: `URGJENCA: ${urg.toUpperCase()}`,
    urgencyColor,
    statusText: statusLabel(report.status).toUpperCase(),
    trackingCode,
    endorsementsText: `Mbështetur nga ${upvotes} qytetarë`,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function loadCorsSafeImage(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return await new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Generates an executive 1080x1920 (9:16) Instagram / Facebook Story PNG card
 * for any civic report, then triggers native mobile file-sharing or desktop download.
 */
export async function shareOrDownloadCivicStoryCard(report: Report): Promise<'shared' | 'downloaded'> {
  const meta = buildStoryCardMeta(report);
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas nuk mbështetet në këtë pajisje.');

  // 1. Deep Executive Royal Navy Civic Background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#050f21');
  bgGrad.addColorStop(0.5, '#0b254e');
  bgGrad.addColorStop(1, '#061328');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient civic radial glow
  const radial = ctx.createRadialGradient(W * 0.8, 220, 40, W * 0.8, 220, 620);
  radial.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  radial.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, W, 900);

  // 2. Top Official Platform Masthead Pill
  drawRoundedRect(ctx, 72, 88, W - 144, 108, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('ZËRI I QYTETARËVE · REPUBLIKA E KOSOVËS', 110, 136);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${meta.municipalityLabel}  ·  ${meta.statusText}`, 110, 172);

  // 3. Urgency & Category Pills
  drawRoundedRect(ctx, 72, 228, 360, 58, 29);
  ctx.fillStyle = meta.urgencyColor;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(meta.urgencyBadge, 102, 265);

  const catText = (report.category || 'Infrastrukturë').slice(0, 28).toUpperCase();
  drawRoundedRect(ctx, 452, 228, 556, 58, 29);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(catText, 484, 265);

  // 4. Center Photo / Visual Evidence Frame (936 x 760)
  const photoUrl =
    report.images?.[0] ||
    report.media?.find((m) => m.type === 'image')?.url;
  const loadedImg = await loadCorsSafeImage(photoUrl);

  drawRoundedRect(ctx, 72, 322, W - 144, 760, 38);
  ctx.save();
  ctx.clip();

  let drewPhoto = false;
  if (loadedImg && loadedImg.naturalWidth > 0 && loadedImg.naturalHeight > 0) {
    try {
      const boxW = W - 144;
      const boxH = 760;
      const scale = Math.max(boxW / loadedImg.naturalWidth, boxH / loadedImg.naturalHeight);
      const drawW = loadedImg.naturalWidth * scale;
      const drawH = loadedImg.naturalHeight * scale;
      const dx = 72 + (boxW - drawW) / 2;
      const dy = 322 + (boxH - drawH) / 2;
      ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
      // Verify canvas wasn't tainted
      ctx.getImageData(0, 0, 1, 1);
      drewPhoto = true;
    } catch {
      drewPhoto = false;
    }
  }

  if (!drewPhoto) {
    const phGrad = ctx.createLinearGradient(72, 322, W - 72, 1082);
    phGrad.addColorStop(0, '#0f2d5c');
    phGrad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = phGrad;
    ctx.fillRect(72, 322, W - 144, 760);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.arc(W / 2, 650, 130, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '900 64px Georgia, serif';
    ctx.fillText('ZQ', W / 2, 672);
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.fillText('DËSHMI PUBLIKE QYTETARE · 38 KOMUNAT', W / 2, 845);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 72, 322, W - 144, 760, 38);
  ctx.stroke();

  // 5. Bold Headline & Civic Address
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 56px Georgia, serif';
  meta.titleLines.forEach((line, idx) => {
    ctx.fillText(line, 76, 1178 + idx * 72);
  });

  const addr = (report.location?.address || meta.municipalityLabel).slice(0, 56);
  ctx.fillStyle = '#93c5fd';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`📍 ${addr}`, 76, 1425);

  // 6. Official Track ID & Citizen Endorsement Card
  drawRoundedRect(ctx, 72, 1480, W - 144, 190, 32);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '800 21px system-ui, -apple-system, sans-serif';
  ctx.fillText('KODI ZYRTAR I NDJEKJES (TRACK ID)', 112, 1536);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px ui-monospace, SFMono-Regular, Consolas, monospace';
  ctx.fillText(meta.trackingCode, 112, 1596);

  ctx.fillStyle = '#34d399';
  ctx.font = '700 25px system-ui, -apple-system, sans-serif';
  ctx.fillText(`✓ ${meta.endorsementsText}`, 112, 1642);

  // 7. Bottom Viral Call-To-Action Strip
  drawRoundedRect(ctx, 72, 1718, W - 144, 116, 32);
  ctx.fillStyle = '#2563eb';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('Mbështete ose raporto në zeriqytetarve.com', W / 2, 1787);
  ctx.textAlign = 'left';

  // 8. Export PNG Blob & Share/Download
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) throw new Error('Gjenerimi i kartelës dështoi.');

  const fileName = `zeri-story-${meta.trackingCode.toLowerCase()}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      files: [file],
      title: report.title,
      text: `${report.title} (${meta.municipalityLabel}) — Ndiqe me ${meta.trackingCode} në zeriqytetarve.com`,
    });
    return 'shared';
  }

  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
  return 'downloaded';
}
