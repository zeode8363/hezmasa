export { buildXShareUrl, extractXHandle } from './social.ts';

export interface ShareTemplate {
  id: string;
  label: string;
  getText: (ctx: { recipientName?: string; url: string; shortCode?: string }) => string;
}

export const MESSAGE_SHARE_TEMPLATES: ShareTemplate[] = [
  {
    id: 'direct',
    label: 'رسالة دافية',
    getText: ({ recipientName, url }) =>
      `وصلت رسالة مجهولة في حِزْمَة${recipientName ? ` لـ «${recipientName}»` : ''}.. يمكن تكون لك!\n${url}`,
  },
  {
    id: 'curious',
    label: 'فضول خفيف',
    getText: ({ recipientName, url }) =>
      `فيه كلام انكتب من القلب${recipientName ? ` لـ ${recipientName}` : ''} بدون اسم 🤍\nافتحها وشوف وش مكتوب في حِزْمَة:\n${url}`,
  },
  {
    id: 'x-short',
    label: 'مختصر لـ X',
    getText: ({ recipientName, url }) =>
      `رسالة مجهولة${recipientName ? ` لـ ${recipientName}` : ''} في حِزْمَة ✉️ ${url}`,
  },
];

export const SITE_SHARE_TEMPLATES: ShareTemplate[] = [
  {
    id: 'invite',
    label: 'دعوة للأصحاب',
    getText: ({ url }) =>
      `دوّر على اسمك في «حِزْمَة».. يمكن في أحد كتب لك كلام وما قاله لك بوجهك 🤍\n${url}`,
  },
  {
    id: 'kindness',
    label: 'كلمة بخاطرك',
    getText: ({ url }) =>
      `كلام بقلبك؟ أرسله بمجهولية لأي شخص وبسرية تامة في حِزْمَة:\n${url}`,
  },
];

export const NAME_BOARD_SHARE_TEMPLATES: ShareTemplate[] = [
  {
    id: 'board',
    label: 'شارك رابط صفحتك',
    getText: ({ recipientName, url }) =>
      `عندك شي تقوله لي وما قدرت بوجهي؟ اكتبه لي بسرية على صفحتي في حِزْمَة${recipientName ? ` (${recipientName})` : ''} ✉️\n${url}`,
  },
];

export function formatManageReceiptText(params: {
  recipientName: string;
  shortCode: string;
  manageCode: string;
  url: string;
  createdAt?: Date;
}): string {
  const dateLabel = (params.createdAt ?? new Date()).toLocaleString('ar-SA');
  return [
    '═══════════════════════════════════',
    '        إيصال رسالتك — حِزْمَة',
    '═══════════════════════════════════',
    `إلى: ${params.recipientName}`,
    `رابط الرسالة: ${params.url}`,
    `رمز الرسالة: ${params.shortCode}`,
    `وقت الإرسال: ${dateLabel}`,
    '-----------------------------------',
    `كود التعديل والحذف السري:`,
    `${params.manageCode}`,
    '-----------------------------------',
    'انتبه:',
    'هالكود يطلع لك مرة واحدة بس، ومحد يقدر يشوفه',
    'أو يرجّعه لك لو ضاع. احفظ هالملف بمكان آمن',
    'عشان تقدر تعدّل رسالتك أو تحذفها بأي وقت بدون ما ينعرف مين أنت.',
    '═══════════════════════════════════',
  ].join('\n');
}
