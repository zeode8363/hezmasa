import type { SupportAccountItem, SupportAccountType } from '../types.ts';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const X_HANDLE_REGEX = /^[A-Za-z0-9_]{1,15}$/;
const GENERIC_HANDLE_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

export interface NormalizedSocialLink {
  platform: 'x' | 'instagram' | 'tiktok' | 'youtube' | 'snapchat';
  label: string;
  handle: string;
  url: string;
}

function safeHttpsUrl(raw: string, allowedHosts: string[]): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractXHandle(raw?: string | null): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;

  if (value.startsWith('http://') || value.startsWith('https://')) {
    const safe = safeHttpsUrl(value, ['x.com', 'twitter.com']);
    if (!safe) return null;
    try {
      const seg = new URL(safe).pathname.split('/').filter(Boolean)[0] ?? '';
      return X_HANDLE_REGEX.test(seg) ? seg : null;
    } catch {
      return null;
    }
  }

  const cleaned = value.replace(/^@+/, '').trim();
  return X_HANDLE_REGEX.test(cleaned) ? cleaned : null;
}

export function normalizeSocialLink(
  platform: 'x' | 'instagram' | 'tiktok' | 'youtube' | 'snapchat',
  raw?: string | null,
): NormalizedSocialLink | null {
  const value = (raw ?? '').trim();
  if (!value) return null;

  const meta: Record<
    NormalizedSocialLink['platform'],
    { label: string; hosts: string[]; toUrl: (h: string) => string }
  > = {
    x: { label: 'إكس (X)', hosts: ['x.com', 'twitter.com'], toUrl: (h) => `https://x.com/${h}` },
    instagram: {
      label: 'إنستغرام',
      hosts: ['instagram.com'],
      toUrl: (h) => `https://instagram.com/${h}`,
    },
    tiktok: {
      label: 'تيك توك',
      hosts: ['tiktok.com'],
      toUrl: (h) => `https://tiktok.com/@${h}`,
    },
    youtube: {
      label: 'يوتيوب',
      hosts: ['youtube.com', 'youtu.be'],
      toUrl: (h) => `https://youtube.com/@${h}`,
    },
    snapchat: {
      label: 'سناب شات',
      hosts: ['snapchat.com'],
      toUrl: (h) => `https://www.snapchat.com/add/${h}`,
    },
  };

  const cfg = meta[platform];
  if (platform === 'x') {
    const handle = extractXHandle(value);
    if (!handle) return null;
    return { platform, label: cfg.label, handle: `@${handle}`, url: cfg.toUrl(handle) };
  }

  if (value.startsWith('http://') || value.startsWith('https://')) {
    const safe = safeHttpsUrl(value, cfg.hosts);
    if (!safe) return null;
    try {
      const seg = new URL(safe).pathname.split('/').filter(Boolean).pop() ?? '';
      const displayHandle = seg ? (seg.startsWith('@') ? seg : `@${seg}`) : cfg.label;
      return { platform, label: cfg.label, handle: displayHandle, url: safe };
    } catch {
      return null;
    }
  }

  const cleaned = value.replace(/^@+/, '').trim();
  if (!GENERIC_HANDLE_REGEX.test(cleaned)) return null;
  return { platform, label: cfg.label, handle: `@${cleaned}`, url: cfg.toUrl(cleaned) };
}

export function normalizeSafeEmail(raw?: string | null): string | null {
  const clean = (raw ?? '').trim().toLowerCase();
  if (!clean || clean.length > 160) return null;
  return EMAIL_REGEX.test(clean) ? clean : null;
}

export function normalizeSafeCtaUrl(raw?: string | null): string | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (value.startsWith('/') && !value.startsWith('//')) {
    return value.slice(0, 300);
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 300);
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeSupportAccountHref(item: SupportAccountItem): string | null {
  const value = (item.value ?? '').trim();
  if (!value) return null;
  const type: SupportAccountType = item.type;

  if (type === 'email') {
    const email = normalizeSafeEmail(value);
    return email ? `mailto:${email}` : null;
  }
  if (type === 'x') {
    const handle = extractXHandle(value);
    return handle ? `https://x.com/${handle}` : null;
  }
  if (type === 'telegram') {
    if (value.startsWith('https://')) {
      return safeHttpsUrl(value, ['t.me', 'telegram.me']);
    }
    const clean = value.replace(/^@+/, '');
    return GENERIC_HANDLE_REGEX.test(clean) ? `https://t.me/${clean}` : null;
  }
  if (type === 'whatsapp') {
    if (value.startsWith('https://')) {
      return safeHttpsUrl(value, ['wa.me', 'api.whatsapp.com', 'whatsapp.com']);
    }
    const digits = value.replace(/[^\d]/g, '');
    return digits.length >= 8 && digits.length <= 16 ? `https://wa.me/${digits}` : null;
  }
  // generic https link
  if (value.startsWith('https://')) {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Counts effective X (Twitter) character length where any URL counts as 23 chars.
 */
export function estimateXWeightedLength(text: string): number {
  const urlRegex = /https?:\/\/[^\s]+/g;
  const withoutUrls = text.replace(urlRegex, '');
  const urls = text.match(urlRegex) ?? [];
  return Array.from(withoutUrls).length + urls.length * 23;
}

/**
 * Builds an official X intent URL (`https://x.com/intent/tweet?text=...`)
 * automatically embedding `@{xHandle}` when configured in Admin settings,
 * never duplicating the URL, and keeping total weighted length <= 280.
 */
export function buildXShareUrl(params: {
  socialX?: string | null;
  recipientName?: string | null;
  url: string;
  customText?: string | null;
}): string {
  const handle = extractXHandle(params.socialX);
  const url = params.url.trim();
  const mention = handle ? `@${handle}` : '';
  const platformTag = handle ? `على ${mention}` : 'في حِزْمَة';

  let body: string;
  if (params.customText && params.customText.trim()) {
    body = params.customText.trim().replaceAll(url, '').trim();
    if (handle && !body.toLowerCase().includes(`@${handle.toLowerCase()}`)) {
      body = `${body}\nعلى ${mention}`;
    }
  } else if (params.recipientName && params.recipientName.trim()) {
    body = `رسالة مجهولة وصلت لـ «${params.recipientName.trim()}» ${platformTag}\nتتوقع وش مكتوب فيها؟ دوّر على اسمك بعد، يمكن تلقى لك رسالة مستنيتك!`;
  } else {
    body = `كلام بقلبك؟ أرسله بمجهولية ${platformTag}.. دوّر على اسمك الحين، يمكن لك رسالة مستنيتك!`;
  }

  let candidate = `${body}\n${url}`;
  if (estimateXWeightedLength(candidate) > 280) {
    const tail = handle ? ` على ${mention}` : '';
    const cleanedBody = handle ? body.replaceAll(mention, '').replace(/\s{2,}/g, ' ').trim() : body;
    const maxBodyLen = Math.max(20, 280 - 23 - 2 - Array.from(tail).length - 1);
    const trimmedBody = Array.from(cleanedBody).slice(0, maxBodyLen).join('').trim() + '…';
    candidate = `${trimmedBody}${tail}\n${url}`;
  }

  return `https://x.com/intent/tweet?text=${encodeURIComponent(candidate)}`;
}
