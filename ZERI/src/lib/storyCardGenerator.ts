import type { Report } from '../types';
import { statusLabel } from './reportStatus';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:\s]+$/, '')}…`;
  }
  return lines;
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

/**
 * Generates an Apple-clean 1080x1920 (9:16) Story Card PNG for Instagram,
 * Facebook, WhatsApp, and Viber directly in the browser with zero server cost.
 */
export async function shareOrDownloadStoryCard(report: Report, supportCount: number): Promise<'shared' | 'downloaded'> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Deep Apple Navy gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
  bg.addColorStop(0, '#071328');
  bg.addColorStop(0.55, '#0e2347');
  bg.addColorStop(1, '#050b18');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(840, 260, 40, 840, 260, 520);
  glow.addColorStop(0, 'rgba(0, 102, 255, 0.28)');
  glow.addColorStop(1, 'rgba(0, 102, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1920);

  // Top Header: Brand & Tracking ID
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('ZËRI QYTETARËVE · KOSOVË', 84, 150);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '700 28px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(report.trackingId || 'RAPORT PUBLIK', 84, 200);

  // Municipality & Status Card
  drawRoundedRect(ctx, 84, 270, 912, 1180, 44);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const muni = report.location?.municipality || 'Kosovë';
  // Municipality Pill
  drawRoundedRect(ctx, 136, 330, Math.min(460, ctx.measureText(muni).width + 180), 66, 33);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Komuna e ${muni}`, 168, 374);

  // Urgency & Status Pill
  const urgColor =
    report.urgency === 'Kritike'
      ? '#e11d48'
      : report.urgency === 'E lartë'
        ? '#f97316'
        : '#0284c7';
  drawRoundedRect(ctx, 136, 430, 320, 58, 29);
  ctx.fillStyle = urgColor;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${report.urgency || 'Raport'} · ${statusLabel(report.status)}`, 166, 468);

  // Title
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 62px system-ui, -apple-system, sans-serif';
  const titleLines = wrapLines(ctx, report.title || 'Raportim Qytetar', 808, 4);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 136, 595 + idx * 78);
  });

  // Description
  if (report.description) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = '500 34px system-ui, -apple-system, sans-serif';
    const descLines = wrapLines(ctx, report.description, 808, 4);
    const startY = 640 + titleLines.length * 78;
    descLines.forEach((line, idx) => {
      ctx.fillText(line, 136, startY + idx * 50);
    });
  }

  // Bottom Stats Strip inside Card
  const parsed = Date.parse(report.createdAt || '');
  const days = Number.isFinite(parsed) ? Math.max(1, Math.floor((Date.now() - parsed) / 86_400_000)) : 1;

  drawRoundedRect(ctx, 136, 1210, 808, 180, 30);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 54px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`${supportCount}`, 184, 1295);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Mbështetje qytetare', 184, 1345);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 54px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`${days} ditë`, 590, 1295);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Në monitorim publik', 590, 1345);

  // Footer CTA
  drawRoundedRect(ctx, 84, 1540, 912, 130, 65);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#071328';
  ctx.font = '900 36px system-ui, -apple-system, sans-serif';
  ctx.fillText('Mbështete këtë çështje në zeriqytetarve.com', 162, 1618);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Platforma Kombëtare e Angazhimit Qytetar · 38 Komunat e Kosovës', 132, 1765);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });

  const file = new File([blob], `zeri-${report.trackingId || report.id}.png`, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({
      title: report.title,
      text: `${report.title} — Komuna e ${muni} | zeriqytetarve.com`,
      files: [file],
    });
    return 'shared';
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  return 'downloaded';
}
