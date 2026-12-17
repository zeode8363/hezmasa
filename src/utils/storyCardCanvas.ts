export interface StoryCardOptions {
  recipientName: string;
  body: string;
  shortCode: string;
  aspect: '9:16' | '4:5';
  theme: 'light' | 'dark';
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length < maxLines) lines.push('');
      continue;
    }
    let current = words[0] ?? '';
    for (let i = 1; i < words.length; i++) {
      const testLine = `${current} ${words[i]}`;
      if (ctx.measureText(testLine).width <= maxWidth) {
        current = testLine;
      } else {
        lines.push(current);
        current = words[i] ?? '';
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length < maxLines && current) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  return lines;
}

export async function renderStoryCardDataUrl(opts: StoryCardOptions): Promise<string> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }

  const width = 1080;
  const height = opts.aspect === '9:16' ? 1920 : 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const isDark = opts.theme === 'dark';
  const bgOuter = isDark ? '#0E0A0B' : '#FAF9F6';
  const bgCard = isDark ? '#181214' : '#FFFFFF';
  const borderCol = isDark ? '#2D2125' : '#EAE4E0';
  const brandCol = isDark ? '#B5334C' : '#791C2E';
  const textPrimary = isDark ? '#F5F1ED' : '#1A1416';
  const textSecondary = isDark ? '#A9989E' : '#6B5E62';
  const tintBg = isDark ? '#2C151B' : '#F5ECEE';

  // Background
  ctx.fillStyle = bgOuter;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative border frame
  const padX = 72;
  const cardTop = opts.aspect === '9:16' ? 220 : 110;
  const cardHeight = opts.aspect === '9:16' ? 1420 : 1100;
  const cardWidth = width - padX * 2;
  const radius = 36;

  ctx.fillStyle = bgCard;
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(padX, cardTop, cardWidth, cardHeight, radius);
  ctx.fill();
  ctx.stroke();

  // Top brand badge inside card
  const badgeW = 160;
  const badgeH = 56;
  const badgeX = width - padX - 64 - badgeW;
  const badgeY = cardTop + 64;
  ctx.fillStyle = brandCol;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 14);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 30px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('حزمة', badgeX + badgeW / 2, badgeY + badgeH / 2 + 2);

  // Short URL on top-left of card
  ctx.direction = 'ltr';
  ctx.fillStyle = textSecondary;
  ctx.font = '500 28px "IBM Plex Sans", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`hezma.sa/${opts.shortCode}`, padX + 64, badgeY + badgeH / 2);

  // Recipient block
  const recipientY = badgeY + 135;
  ctx.fillStyle = tintBg;
  ctx.beginPath();
  ctx.roundRect(padX + 64, recipientY, cardWidth - 128, 92, 18);
  ctx.fill();

  ctx.fillStyle = brandCol;
  ctx.font = '600 36px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText(`إلى: ${opts.recipientName}`, width - padX - 96, recipientY + 48);

  // Message body lines
  ctx.fillStyle = textPrimary;
  ctx.font = '500 42px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  const maxBodyWidth = cardWidth - 140;
  const maxLines = opts.aspect === '9:16' ? 12 : 9;
  const lines = wrapTextLines(ctx, opts.body, maxBodyWidth, maxLines);

  const lineHeight = 76;
  const bodyStartY = recipientY + 170;
  lines.forEach((line, idx) => {
    ctx.fillText(line, width - padX - 68, bodyStartY + idx * lineHeight);
  });

  // Footer hairline & callout
  const footerLineY = cardTop + cardHeight - 130;
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + 64, footerLineY);
  ctx.lineTo(width - padX - 64, footerLineY);
  ctx.stroke();

  ctx.fillStyle = textSecondary;
  ctx.font = '500 28px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText('رسالة مجهولة عبر منصة حزمة', width - padX - 64, footerLineY + 62);

  ctx.direction = 'ltr';
  ctx.fillStyle = brandCol;
  ctx.font = '600 28px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`#${opts.shortCode}`, padX + 64, footerLineY + 62);

  return canvas.toDataURL('image/png');
}
