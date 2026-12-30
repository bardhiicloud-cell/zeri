/**
 * Client-side 1080x1350 (4:5 Instagram/Facebook/Viber) Story Share Card generator.
 * Pure HTML5 Canvas — zero external dependencies, zero bundle bloat, instant download/share.
 */

export interface StoryCardPayload {
  trackingId: string;
  title: string;
  municipality: string;
  category: string;
  status: string;
  dateLabel?: string;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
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
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

export async function downloadOrShareStoryCard(payload: StoryCardPayload): Promise<'shared' | 'downloaded'> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Deep Kosovo institutional navy gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#071426');
  bg.addColorStop(0.55, '#0b1f3a');
  bg.addColorStop(1, '#102a52');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(W * 0.82, H * 0.14, 40, W * 0.82, H * 0.14, 520);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Top Gold Accent Hairline
  ctx.fillStyle = '#f0c75e';
  ctx.fillRect(80, 76, 140, 8);

  // Eyebrow brand
  ctx.fillStyle = '#f0c75e';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('ZËRI I QYTETARËVE · REPUBLIKA E KOSOVËS', 80, 140);

  // Tracking ID badge
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.roundRect(80, 178, 360, 62, 16);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px ui-monospace, monospace';
  ctx.fillText(`#${payload.trackingId}`, 108, 220);

  // Status pill
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.roundRect(464, 178, 310, 62, 16);
  ctx.fill();
  ctx.fillStyle = '#052e16';
  ctx.font = '800 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.status.toUpperCase().slice(0, 18), 492, 219);

  // Main editorial white card
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(80, 290, W - 160, 760, 36);
  ctx.fill();

  // Municipality & Category label
  ctx.fillStyle = '#1d4ed8';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${payload.municipality.toUpperCase()}  ·  ${payload.category.toUpperCase()}`.slice(0, 44), 132, 375);

  // Report Title
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 58px Georgia, serif';
  const titleLines = wrapLines(ctx, payload.title, W - 264, 5);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 132, 470 + idx * 76);
  });

  // Legal Accountability Footer inside card
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(132, 875);
  ctx.lineTo(W - 132, 875);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '600 27px system-ui, -apple-system, sans-serif';
  ctx.fillText('Raportim publik i verifikuar · Bazuar në Ligjin 06/L-081', 132, 932);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 29px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.dateLabel ? `Data e regjistrimit: ${payload.dateLabel}` : 'Mbështete dhe ndiqe statusin live në platformë', 132, 985);

  // Bottom CTA bar
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('zeriqytetarve.com', 80, 1175);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('38 Komunat · Transparencë & Llogaridhënie Qytetare', 80, 1222);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Image export failed');

  const fileName = `zeri-${payload.trackingId.toLowerCase()}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: payload.title,
        text: `Raportim qytetar nga ${payload.municipality} — zeriqytetarve.com`,
        files: [file],
      });
      return 'shared';
    } catch {
      // Fallback to download if user cancels share sheet
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return 'downloaded';
}
