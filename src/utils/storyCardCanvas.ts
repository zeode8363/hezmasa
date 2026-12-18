import QRCode from 'qrcode';
import { getMoodLabel } from '../shared/arabic.ts';

export type StoryCardTemplate = 'garnet' | 'bone' | 'sand' | 'espresso';

export interface StoryCardOptions {
  recipientName: string;
  body: string;
  shortCode: string;
  moodTag?: string;
  aspect: '9:16' | '4:5';
  template: StoryCardTemplate;
  originUrl?: string;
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

  if (lines.length > maxLines) return lines.slice(0, maxLines);
  return lines;
}

const PALETTES: Record<
  StoryCardTemplate,
  {
    outer: string;
    card: string;
    border: string;
    accent: string;
    accentText: string;
    textPrimary: string;
    textSecondary: string;
    recipientBg: string;
    recipientText: string;
  }
> = {
  bone: {
    outer: '#F8F6EF',
    card: '#FFFFFF',
    border: '#EDE8D0',
    accent: '#791C2E',
    accentText: '#FFFFFF',
    textPrimary: '#36171D',
    textSecondary: '#6E4F55',
    recipientBg: '#EDE8D0',
    recipientText: '#791C2E',
  },
  garnet: {
    outer: '#5E1523',
    card: '#791C2E',
    border: '#C42348',
    accent: '#EDE8D0',
    accentText: '#36171D',
    textPrimary: '#F8F6EF',
    textSecondary: '#EDE8D0',
    recipientBg: '#5E1523',
    recipientText: '#EDE8D0',
  },
  sand: {
    outer: '#E4DBC3',
    card: '#EDE8D0',
    border: '#C9BC96',
    accent: '#791C2E',
    accentText: '#FFFFFF',
    textPrimary: '#36171D',
    textSecondary: '#5F4349',
    recipientBg: '#FFFFFF',
    recipientText: '#791C2E',
  },
  espresso: {
    outer: '#120D0E',
    card: '#181213',
    border: '#3A262B',
    accent: '#C42348',
    accentText: '#FFFFFF',
    textPrimary: '#F8F6EF',
    textSecondary: '#D6C9C4',
    recipientBg: '#2A151A',
    recipientText: '#EDE8D0',
  },
};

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

  const p = PALETTES[opts.template] ?? PALETTES.bone;

  // Outer canvas background
  ctx.fillStyle = p.outer;
  ctx.fillRect(0, 0, width, height);

  // Inner card container
  const padX = 68;
  const cardTop = opts.aspect === '9:16' ? 170 : 96;
  const cardHeight = opts.aspect === '9:16' ? 1560 : 1158;
  const cardWidth = width - padX * 2;
  const radius = 38;

  ctx.fillStyle = p.card;
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(padX, cardTop, cardWidth, cardHeight, radius);
  ctx.fill();
  ctx.stroke();

  // Top accent strip inside card
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.roundRect(padX + 64, cardTop + 46, cardWidth - 128, 10, 5);
  ctx.fill();

  // Official transparent Hezma logo (right side for RTL)
  const isLightCard = opts.template === 'bone' || opts.template === 'sand';
  const logoSrc = isLightCard ? '/brand/logo-garnet.svg' : '/brand/logo-bone.svg';
  const badgeW = 190;
  const badgeH = 72;
  const badgeX = width - padX - 64 - badgeW;
  const badgeY = cardTop + 86;

  let logoDrawn = false;
  try {
    const logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = logoSrc;
    });
    const ratio = logoImg.naturalWidth > 0 ? logoImg.naturalWidth / logoImg.naturalHeight : 1024 / 386;
    const drawH = badgeH;
    const drawW = Math.min(230, drawH * ratio);
    ctx.drawImage(logoImg, width - padX - 64 - drawW, badgeY, drawW, drawH);
    logoDrawn = true;
  } catch {
    logoDrawn = false;
  }

  if (!logoDrawn) {
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY + 7, 166, 58, 14);
    ctx.fill();
    ctx.fillStyle = p.accentText;
    ctx.font = '700 30px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('حزمة', badgeX + 83, badgeY + 38);
  }

  // Short code / URL on top-left
  ctx.direction = 'ltr';
  ctx.fillStyle = p.textSecondary;
  ctx.font = '600 28px "IBM Plex Sans", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`hezma.sa/${opts.shortCode}`, padX + 64, badgeY + badgeH / 2);

  // Recipient band
  const recipientY = badgeY + 110;
  ctx.fillStyle = p.recipientBg;
  ctx.beginPath();
  ctx.roundRect(padX + 64, recipientY, cardWidth - 128, 96, 20);
  ctx.fill();

  const moodLabel = getMoodLabel(opts.moodTag);
  ctx.direction = 'rtl';
  ctx.fillStyle = p.recipientText;
  ctx.font = '700 36px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`إلى: ${opts.recipientName}`, width - padX - 96, recipientY + 50);

  if (moodLabel) {
    ctx.direction = 'rtl';
    ctx.fillStyle = p.textSecondary;
    ctx.font = '500 24px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(moodLabel, padX + 96, recipientY + 50);
  }

  // Body text
  ctx.fillStyle = p.textPrimary;
  ctx.font = '500 42px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  const maxBodyWidth = cardWidth - 136;
  const maxLines = opts.aspect === '9:16' ? 11 : 7;
  const lines = wrapTextLines(ctx, opts.body, maxBodyWidth, maxLines);

  const lineHeight = 76;
  const bodyStartY = recipientY + 170;
  lines.forEach((line, idx) => {
    ctx.fillText(line, width - padX - 68, bodyStartY + idx * lineHeight);
  });

  // Footer with REAL SCANNABLE QR CODE
  const footerLineY = cardTop + cardHeight - 210;
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + 64, footerLineY);
  ctx.lineTo(width - padX - 64, footerLineY);
  ctx.stroke();

  const targetUrl = `${(opts.originUrl || 'https://hezma.sa').replace(/\/$/, '')}/${opts.shortCode}`;
  const qrSize = 148;
  try {
    const qrDataUrl = await QRCode.toDataURL(targetUrl, {
      margin: 1,
      width: qrSize,
      color: {
        dark: '#36171D',
        light: '#FFFFFF',
      },
    });
    const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = qrDataUrl;
    });
    const qrX = padX + 64;
    const qrY = footerLineY + 32;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, 14);
    ctx.fill();
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  } catch {
    // Skip QR cleanly if encoding fails
  }

  ctx.direction = 'rtl';
  ctx.fillStyle = p.textPrimary;
  ctx.font = '700 28px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('امسح الكود واقرأ الرسالة كاملة أو ردّ عليها', width - padX - 64, footerLineY + 78);

  ctx.fillStyle = p.textSecondary;
  ctx.font = '500 24px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('دوّر اسمك في hezma.sa', width - padX - 64, footerLineY + 128);

  return canvas.toDataURL('image/png');
}
