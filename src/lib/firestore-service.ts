import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  testConnection,
} from './firebase.ts';
import {
  buildNameSearchTokens,
  fuzzyNameSuggestions,
  isValidManageCodeFormat,
  isValidShortCode,
  normalizeForModeration,
  normalizeManageCodeInput,
  normalizeName,
  type CardStyle,
  type MoodTag,
  type ReactionKey,
} from '../shared/arabic.ts';
import {
  evaluateContentSafety,
  generateManageCodeBrowser,
  generateShortCodeBrowser,
  isSafeRegex,
  sanitizeTextInput,
  sha256HexBrowser,
  type BlockedWordRule,
} from '../shared/safety.ts';
import {
  normalizeSafeCtaUrl,
  normalizeSafeEmail,
  normalizeSocialLink,
  normalizeSupportAccountHref,
} from '../shared/social.ts';
import type {
  AnnouncementDisplayMode,
  AnnouncementItem,
  AnnouncementType,
  PublicMessage,
  PublicReply,
  PublicStatsStrip,
  ReactionsMap,
  SitePublicConfig,
  SiteFeatureRecord,
  FeatureCategory,
  FeatureStatus,
  SupportAccountItem,
  SupportAccountType,
} from '../types.ts';
import { FEATURES_REGISTRY } from '../config/features-registry.ts';
import {
  computeFeaturesSyncDiff,
  isSafeInternalFeatureHref,
  mergeFeaturesWithRegistry,
  registryEntryToRecord,
} from './features-sync.ts';
import {
  getModerationCooldownRemaining,
  getOrCreateClientActorId,
  isTargetReportedLocally,
  markTargetReportedLocally,
  recordModerationStrike,
} from '../utils/localPrefs.ts';

export interface AdminMessageRow extends PublicMessage {
  status: string;
  reportsCount: number;
  senderToken?: string;
}

export interface AdminReplyRow extends PublicReply {
  status: string;
  reportsCount: number;
  senderToken?: string;
}

export interface AdminReportRow {
  id: string;
  targetType: 'message' | 'reply';
  targetId: string;
  reason: string;
  note: string | null;
  status: string;
  createdAt: string;
}

export interface ProtectedNameRow {
  id: string;
  name: string;
  normalizedName: string;
  mode: 'block' | 'review';
  active: boolean;
}

export interface AdminBlockedWordRow {
  id: string;
  term: string;
  matchType: string;
  category: string;
  severity: string;
  active: boolean;
}

export interface AdminSettingsData {
  preModerationEnabled: boolean;
  autoHideReportThreshold: number;
  showTrendingNames: boolean;
  submissionsEnabled: boolean;
  maxMessageLength: number;
  maxReplyLength: number;
  bannerEnabled: boolean;
  bannerText: string;
  termsVersion: number;
  announcementEnabled: boolean;
  announcementText: string;
  repliesEnabled: boolean;
  reactionsEnabled: boolean;
  scheduledMessagesEnabled: boolean;
  maintenanceMode: boolean;
  allowEditRecipientName: boolean;
  severeStrikeThreshold: number;
  blockSocialHandles: boolean;
  showLiveStats: boolean;
  showQuranCard: boolean;
  socialX: string;
  socialInstagram: string;
  socialTiktok: string;
  socialYoutube: string;
  socialSnapchat: string;
  contactEmail: string;
  supportEmail: string;
  supportAccounts: SupportAccountItem[];
}

const DEFAULT_BANNER_TEXT = '﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾';

const DEFAULT_SETTINGS: AdminSettingsData = {
  preModerationEnabled: false,
  autoHideReportThreshold: 5,
  showTrendingNames: true,
  submissionsEnabled: true,
  maxMessageLength: 600,
  maxReplyLength: 400,
  bannerEnabled: true,
  bannerText: DEFAULT_BANNER_TEXT,
  termsVersion: 1,
  announcementEnabled: false,
  announcementText: '',
  repliesEnabled: true,
  reactionsEnabled: true,
  scheduledMessagesEnabled: true,
  maintenanceMode: false,
  allowEditRecipientName: true,
  severeStrikeThreshold: 3,
  blockSocialHandles: false,
  showLiveStats: true,
  showQuranCard: true,
  socialX: '',
  socialInstagram: '',
  socialTiktok: '',
  socialYoutube: '',
  socialSnapchat: '',
  contactEmail: '',
  supportEmail: '',
  supportAccounts: [],
};

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function optionalTsToIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return null;
}

function parseReactions(raw: unknown): ReactionsMap {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: ReactionsMap = {};
  for (const key of ['love', 'rose', 'sparkle', 'dua'] as const) {
    const val = Number(obj[key] ?? 0);
    if (Number.isFinite(val) && val > 0) out[key] = Math.floor(val);
  }
  return out;
}

function docToPublicMessage(id: string, data: Record<string, unknown>): PublicMessage {
  return {
    id,
    shortCode: String(data['shortCode'] ?? id),
    recipientName: String(data['recipientName'] ?? ''),
    body: String(data['body'] ?? ''),
    cardStyle: String(data['cardStyle'] ?? 'default'),
    moodTag: (typeof data['moodTag'] === 'string' ? data['moodTag'] : '') as MoodTag | '',
    isPinned: Boolean(data['isPinned']),
    pinnedAt: optionalTsToIso(data['pinnedAt']),
    pinLabel:
      typeof data['pinLabel'] === 'string' && data['pinLabel'].trim()
        ? data['pinLabel'].trim().slice(0, 40)
        : null,
    pinOrder: typeof data['pinOrder'] === 'number' && Number.isFinite(data['pinOrder'])
      ? data['pinOrder']
      : 0,
    likesCount: Number(data['likesCount'] ?? 0),
    repliesCount: Number(data['repliesCount'] ?? 0),
    reactions: parseReactions(data['reactions']),
    unlockAt: optionalTsToIso(data['unlockAt']),
    editedAt: optionalTsToIso(data['editedAt']),
    editCount: typeof data['editCount'] === 'number' ? data['editCount'] : 0,
    createdAt: tsToIso(data['createdAt']),
  };
}

function docToPublicReply(id: string, data: Record<string, unknown>): PublicReply {
  return {
    id,
    messageId: String(data['messageId'] ?? ''),
    body: String(data['body'] ?? ''),
    likesCount: Number(data['likesCount'] ?? 0),
    createdAt: tsToIso(data['createdAt']),
  };
}

function isMessageUnlocked(msg: PublicMessage, nowMs = Date.now()): boolean {
  if (!msg.unlockAt) return true;
  const unlockMs = new Date(msg.unlockAt).getTime();
  return Number.isNaN(unlockMs) || unlockMs <= nowMs;
}

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export async function getSiteSettingsData(): Promise<AdminSettingsData> {
  try {
    const snap = await getDoc(doc(db, 'site_settings', 'public'));
    if (!snap.exists()) return { ...DEFAULT_SETTINGS };
    const d = snap.data();
    return {
      preModerationEnabled: Boolean(d['preModerationEnabled'] ?? false),
      autoHideReportThreshold: Number(d['autoHideReportThreshold'] ?? 5),
      showTrendingNames: Boolean(d['showTrendingNames'] ?? true),
      submissionsEnabled: Boolean(d['submissionsEnabled'] ?? true),
      maxMessageLength: Number(d['maxMessageLength'] ?? 600),
      maxReplyLength: Number(d['maxReplyLength'] ?? 400),
      bannerEnabled: Boolean(d['bannerEnabled'] ?? true),
      bannerText:
        typeof d['bannerText'] === 'string' && d['bannerText'].trim()
          ? d['bannerText']
          : DEFAULT_BANNER_TEXT,
      termsVersion: Math.max(1, Number(d['termsVersion'] ?? 1)),
      announcementEnabled: Boolean(d['announcementEnabled'] ?? false),
      announcementText: typeof d['announcementText'] === 'string' ? d['announcementText'] : '',
      repliesEnabled: Boolean(d['repliesEnabled'] ?? true),
      reactionsEnabled: Boolean(d['reactionsEnabled'] ?? true),
      scheduledMessagesEnabled: Boolean(d['scheduledMessagesEnabled'] ?? true),
      maintenanceMode: Boolean(d['maintenanceMode'] ?? false),
      allowEditRecipientName: Boolean(d['allowEditRecipientName'] ?? true),
      severeStrikeThreshold: Math.max(1, Number(d['severeStrikeThreshold'] ?? 3)),
      blockSocialHandles: Boolean(d['blockSocialHandles'] ?? false),
      showLiveStats: Boolean(d['showLiveStats'] ?? true),
      showQuranCard: Boolean(d['showQuranCard'] ?? true),
      socialX: typeof d['socialX'] === 'string' ? d['socialX'].trim() : '',
      socialInstagram: typeof d['socialInstagram'] === 'string' ? d['socialInstagram'].trim() : '',
      socialTiktok: typeof d['socialTiktok'] === 'string' ? d['socialTiktok'].trim() : '',
      socialYoutube: typeof d['socialYoutube'] === 'string' ? d['socialYoutube'].trim() : '',
      socialSnapchat: typeof d['socialSnapchat'] === 'string' ? d['socialSnapchat'].trim() : '',
      contactEmail: typeof d['contactEmail'] === 'string' ? d['contactEmail'].trim() : '',
      supportEmail: typeof d['supportEmail'] === 'string' ? d['supportEmail'].trim() : '',
      supportAccounts: parseSupportAccounts(d['supportAccounts']),
    };
  } catch (error) {
    console.warn('Using default site settings fallback:', error);
    return { ...DEFAULT_SETTINGS };
  }
}

function parseSupportAccounts(raw: unknown): SupportAccountItem[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<SupportAccountType>(['x', 'whatsapp', 'telegram', 'link', 'email']);
  const out: SupportAccountItem[] = [];
  for (const item of raw.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj['id'] === 'string' && obj['id'].trim() ? obj['id'].trim().slice(0, 48) : makeDocId('sa');
    const label = typeof obj['label'] === 'string' ? obj['label'].trim().slice(0, 48) : '';
    const typeRaw = String(obj['type'] ?? 'link') as SupportAccountType;
    const type: SupportAccountType = validTypes.has(typeRaw) ? typeRaw : 'link';
    const value = typeof obj['value'] === 'string' ? obj['value'].trim().slice(0, 200) : '';
    if (!label || !value) continue;
    out.push({ id, label, type, value });
  }
  return out;
}

export async function getPublicSiteConfig(): Promise<SitePublicConfig> {
  await testConnection();
  const s = await getSiteSettingsData();
  const envTurnstile =
    (import.meta as { env?: Record<string, string | undefined> }).env?.['VITE_TURNSTILE_SITE_KEY']?.trim() ||
    null;
  return {
    turnstileSiteKey: envTurnstile,
    showTrendingNames: s.showTrendingNames,
    submissionsEnabled: s.submissionsEnabled,
    maxMessageLength: s.maxMessageLength,
    maxReplyLength: s.maxReplyLength,
    bannerEnabled: s.bannerEnabled,
    bannerText: s.bannerText,
    termsVersion: s.termsVersion,
    announcementEnabled: s.announcementEnabled,
    announcementText: s.announcementText,
    repliesEnabled: s.repliesEnabled,
    reactionsEnabled: s.reactionsEnabled,
    scheduledMessagesEnabled: s.scheduledMessagesEnabled,
    maintenanceMode: s.maintenanceMode,
    allowEditRecipientName: s.allowEditRecipientName,
    severeStrikeThreshold: s.severeStrikeThreshold,
    blockSocialHandles: s.blockSocialHandles,
    showLiveStats: s.showLiveStats,
    showQuranCard: s.showQuranCard,
    socialX: s.socialX,
    socialInstagram: s.socialInstagram,
    socialTiktok: s.socialTiktok,
    socialYoutube: s.socialYoutube,
    socialSnapchat: s.socialSnapchat,
    contactEmail: s.contactEmail,
    supportEmail: s.supportEmail,
    supportAccounts: s.supportAccounts,
  };
}

let seedCheckPromise: Promise<void> | null = null;

export async function ensureInitialSeedOnce(): Promise<void> {
  if (!seedCheckPromise) {
    seedCheckPromise = runGuardedSeed().catch((err) => {
      seedCheckPromise = null;
      console.warn('Initial seed skipped/error:', err);
    });
  }
  return seedCheckPromise;
}

async function runGuardedSeed(): Promise<void> {
  const metaRef = doc(db, 'seed_meta', 'initial_v1');
  const metaSnap = await getDoc(metaRef);
  if (metaSnap.exists()) return;

  const existingSnap = await getDocs(
    query(collection(db, 'messages'), where('status', '==', 'published'), limit(1)),
  );
  if (!existingSnap.empty) {
    try {
      await setDoc(metaRef, { seeded: true, createdAt: serverTimestamp() });
    } catch {
      // Ignore race condition
    }
    return;
  }

  const samples = [
    {
      shortCode: 'h7K9pM',
      recipientName: 'أحمد العتيبي',
      moodTag: 'gratitude',
      body: 'شكراً لأنك كنت السند الهادئ في أصعب أسبوع مر علي هذا العام. وجودك في الفريق يصنع فرقاً حقيقياً دون أن تطلب مقابلاً.',
      cardStyle: 'default' as CardStyle,
      replies: [
        'أحمد يستاهل كل خير فعلاً، تعامله الراقي يترك أثراً طيباً في كل مكان.',
        'أجمل ما يُقال في حق شخص دون علمه.',
      ],
    },
    {
      shortCode: 'n4R8vX',
      recipientName: 'سارة',
      moodTag: 'congrats',
      body: 'أتمنى أن تبتسمي اليوم وأنتِ تقرئين هذه السطور. القهوة الصباحية التي أعددتِها لنا قبل الاجتماع أنقذت مزاجنا جميعاً.',
      cardStyle: 'classic' as CardStyle,
      replies: ['اللهم أسعد قلبها أينما كانت.'],
    },
    {
      shortCode: 'm9Q3wZ',
      recipientName: 'نورة القحطاني',
      moodTag: 'memory',
      body: 'ما زلت أحتفظ بنصيحتكِ يوم التخرج: «لا تستعجلي نضج الثمار، الأهم أن تسقي جذوركِ بصبر». لقد صدقتِ في كل حرف.',
      cardStyle: 'dark' as CardStyle,
      replies: ['عبارة تستحق أن تُكتب بماء الذهب.'],
    },
    {
      shortCode: 'k5T2bY',
      recipientName: 'عبدالله',
      moodTag: 'apology',
      body: 'أعتذر عن سوء الفهم الذي حدث بيننا العام الماضي. لم أجد الشجاعة لقولها وجهاً لوجه، لكنني ممتن لكل لحظة أخوة جمعتنا.',
      cardStyle: 'default' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'p6W8cD',
      recipientName: 'ليان',
      moodTag: 'confession',
      body: 'تصاميمكِ الأخيرة تحمل روحاً دافئة وتفاصيل متقنة. استمري، صوتكِ الإبداعي سيصل بعيداً بإذن الله.',
      cardStyle: 'classic' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'r3F7gN',
      recipientName: 'Khalid',
      moodTag: 'gratitude',
      body: 'Your calm presence during the product launch kept everyone steady. Thank you for always backing up the team.',
      cardStyle: 'default' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'v8J4sP',
      recipientName: 'ريم الشمري',
      moodTag: 'memory',
      body: 'الكتاب الذي أهديتِني إياه صار رفيق مسائي كل يوم. أشكركِ على ذوقكِ الرفيع.',
      cardStyle: 'default' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'z2M6hQ',
      recipientName: 'فيصل',
      moodTag: 'advice',
      body: 'لا تنسَ أن تمنح نفسك استراحة تستحقها بعد هذا التعب الطويل. صحتك وهدوء بالك أولاً.',
      cardStyle: 'dark' as CardStyle,
      replies: [],
    },
  ];

  const batch1 = writeBatch(db);
  batch1.set(metaRef, { seeded: true, createdAt: serverTimestamp() });
  for (const item of samples) {
    const normalized = normalizeName(item.recipientName).slice(0, 60);
    batch1.set(doc(db, 'messages', item.shortCode), {
      shortCode: item.shortCode,
      recipientName: item.recipientName,
      recipientNameNormalized: normalized,
      searchPrefixes: buildNameSearchTokens(item.recipientName, 25),
      body: item.body,
      cardStyle: item.cardStyle,
      moodTag: item.moodTag,
      status: 'published',
      isPinned: false,
      likesCount: 0,
      repliesCount: 0,
      reportsCount: 0,
      senderToken: 'seed_initial_editorial',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch1.commit();

  for (const item of samples) {
    for (let idx = 0; idx < item.replies.length; idx++) {
      const replyBatch = writeBatch(db);
      const replyId = `${item.shortCode}_seed_${idx + 1}`;
      replyBatch.set(doc(db, 'replies', replyId), {
        messageId: item.shortCode,
        body: item.replies[idx],
        status: 'published',
        likesCount: 0,
        reportsCount: 0,
        senderToken: 'seed_initial_editorial',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      replyBatch.update(doc(db, 'messages', item.shortCode), {
        repliesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await replyBatch.commit();
    }
  }
}

export async function fetchPublicStatsStrip(): Promise<PublicStatsStrip> {
  try {
    const snap = await getDocs(
      query(collection(db, 'messages'), where('status', '==', 'published'), limit(200)),
    );
    const todayKey = new Date().toISOString().slice(0, 10);
    const nowMs = Date.now();
    let total = 0;
    let today = 0;
    for (const d of snap.docs) {
      const msg = docToPublicMessage(d.id, d.data() as Record<string, unknown>);
      if (!isMessageUnlocked(msg, nowMs)) continue;
      total += 1;
      if (msg.createdAt.slice(0, 10) === todayKey) today += 1;
    }
    return { totalMessages: total, todayMessages: today };
  } catch {
    return { totalMessages: 0, todayMessages: 0 };
  }
}

export async function fetchPublicMessages(params: {
  sort: 'latest' | 'popular';
  queryText: string;
  moodTag?: string;
  exactBoardName?: boolean;
  savedIds?: string[];
  offset?: number;
  pageSize?: number;
  showTrendingNames?: boolean;
}): Promise<{
  messages: PublicMessage[];
  hasMore: boolean;
  trendingNames: Array<{ name: string; count: number }>;
  suggestions: string[];
}> {
  await ensureInitialSeedOnce();

  const pageSize = params.pageSize ?? 18;
  const offset = params.offset ?? 0;
  const rawQ = params.queryText.trim();
  const normalizedQuery = rawQ ? normalizeName(rawQ) : '';

  if (rawQ && !normalizedQuery) {
    return { messages: [], hasMore: false, trendingNames: [], suggestions: [] };
  }

  const path = 'messages';
  let rawDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const snap = await getDocs(
      query(collection(db, path), where('status', '==', 'published'), limit(150)),
    );
    rawDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const nowMs = Date.now();
  const allUnlocked = rawDocs
    .map((item) => ({
      id: item.id,
      normName: String(item.data['recipientNameNormalized'] ?? ''),
      displayName: String(item.data['recipientName'] ?? ''),
      msg: docToPublicMessage(item.id, item.data),
    }))
    .filter((entry) => isMessageUnlocked(entry.msg, nowMs));

  // HARD ENFORCEMENT: Public search strictly matches ONLY recipientNameNormalized (NEVER body!)
  let filtered = allUnlocked;
  if (params.savedIds) {
    const savedSet = new Set(params.savedIds);
    filtered = filtered.filter((entry) => savedSet.has(entry.id));
  }
  if (normalizedQuery) {
    filtered = filtered.filter((entry) =>
      params.exactBoardName
        ? entry.normName === normalizedQuery || entry.normName.includes(normalizedQuery)
        : entry.normName.includes(normalizedQuery),
    );
  }
  if (params.moodTag && params.moodTag !== 'all') {
    filtered = filtered.filter((entry) => entry.msg.moodTag === params.moodTag);
  }

  const mapped = filtered.map((e) => e.msg);

  mapped.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (params.sort === 'popular' && b.likesCount !== a.likesCount) {
      return b.likesCount - a.likesCount;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const sliced = mapped.slice(offset, offset + pageSize);
  const hasMore = mapped.length > offset + pageSize;

  let suggestions: string[] = [];
  if (normalizedQuery && mapped.length === 0) {
    suggestions = fuzzyNameSuggestions(
      rawQ,
      allUnlocked.map((e) => e.displayName),
      4,
    );
  }

  let trendingNames: Array<{ name: string; count: number }> = [];
  if (params.showTrendingNames && !normalizedQuery && !params.savedIds && offset === 0) {
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const counts = new Map<string, { name: string; count: number }>();
    for (const entry of allUnlocked) {
      const createdMs = new Date(entry.msg.createdAt).getTime();
      if (createdMs < cutoff) continue;
      if (!entry.normName || !entry.displayName) continue;
      const prev = counts.get(entry.normName);
      if (prev) prev.count += 1;
      else counts.set(entry.normName, { name: entry.displayName, count: 1 });
    }
    trendingNames = Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }

  return { messages: sliced, hasMore, trendingNames, suggestions };
}

export async function fetchSingleMessageByCode(shortCode: string): Promise<{
  message: PublicMessage | null;
  replies: PublicReply[];
  lockedUntil?: string | null;
}> {
  if (!isValidShortCode(shortCode)) {
    return { message: null, replies: [] };
  }

  const msgPath = `messages/${shortCode}`;
  let msgSnap;
  try {
    msgSnap = await getDoc(doc(db, 'messages', shortCode));
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return { message: null, replies: [] };
    }
    handleFirestoreError(error, OperationType.GET, msgPath);
  }

  if (!msgSnap.exists()) {
    return { message: null, replies: [] };
  }
  const msgData = msgSnap.data() as Record<string, unknown>;
  if (msgData['status'] !== 'published') {
    return { message: null, replies: [] };
  }

  const parsedMessage = docToPublicMessage(msgSnap.id, msgData);
  if (!isMessageUnlocked(parsedMessage)) {
    return { message: null, replies: [], lockedUntil: parsedMessage.unlockAt };
  }

  const repliesPath = 'replies';
  let repliesList: PublicReply[] = [];
  try {
    const repSnap = await getDocs(
      query(
        collection(db, repliesPath),
        where('status', '==', 'published'),
        where('messageId', '==', shortCode),
        limit(100),
      ),
    );
    repliesList = repSnap.docs
      .map((d) => docToPublicReply(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, repliesPath);
  }

  return { message: parsedMessage, replies: repliesList };
}

async function fetchActiveBlockedWords(): Promise<BlockedWordRule[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'blocked_words'), where('active', '==', true), limit(200)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        term: String(data['term'] ?? ''),
        normalizedTerm: String(data['normalizedTerm'] ?? ''),
        matchType: String(data['matchType'] ?? 'contains'),
        category: typeof data['category'] === 'string' ? data['category'] : 'profanity_severe',
        severity: typeof data['severity'] === 'string' ? data['severity'] : 'block',
        active: Boolean(data['active'] ?? true),
      };
    });
  } catch {
    return [];
  }
}

async function fetchActiveProtectedNames(): Promise<ProtectedNameRow[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'protected_names'), where('active', '==', true), limit(150)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data['name'] ?? ''),
        normalizedName: String(data['normalizedName'] ?? ''),
        mode: data['mode'] === 'review' ? 'review' : 'block',
        active: true,
      };
    });
  } catch {
    return [];
  }
}

async function runSecurityPreflight(turnstileToken: string, action: string): Promise<void> {
  try {
    const res = await fetch('/api/security/preflight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ turnstileToken, action }),
    });
    if (res.status === 400 || res.status === 403 || res.status === 429) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'ما قدرنا نكمل التحقق الأمني');
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }
}

async function requestManageCodePair(): Promise<{ rawCode: string; codeHash: string }> {
  try {
    const res = await fetch('/api/manage/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as { rawCode?: string; codeHash?: string };
      if (data.rawCode && data.codeHash && /^[a-f0-9]{64}$/.test(data.codeHash)) {
        return { rawCode: data.rawCode, codeHash: data.codeHash };
      }
    }
  } catch {
    // Fallback below if running static without API route
  }
  const rawCode = generateManageCodeBrowser();
  const codeHash = await sha256HexBrowser(normalizeManageCodeInput(rawCode));
  return { rawCode, codeHash };
}

async function hashManageCodeForLookup(rawCode: string, turnstileToken: string): Promise<string> {
  try {
    const res = await fetch('/api/manage/hash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: rawCode, turnstileToken }),
    });
    if (res.ok) {
      const data = (await res.json()) as { codeHash?: string };
      if (data.codeHash && /^[a-f0-9]{64}$/.test(data.codeHash)) {
        return data.codeHash;
      }
    } else if (res.status === 400 || res.status === 429) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errJson.error || 'ما قدرنا نتأكد من الكود');
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }
  return sha256HexBrowser(normalizeManageCodeInput(rawCode));
}

function checkProtectedNameMatch(
  normalizedRecipient: string,
  protectedNames: ProtectedNameRow[],
): ProtectedNameRow | null {
  for (const pn of protectedNames) {
    if (!pn.active || !pn.normalizedName) continue;
    if (
      normalizedRecipient === pn.normalizedName ||
      normalizedRecipient.includes(pn.normalizedName)
    ) {
      return pn;
    }
  }
  return null;
}

export async function createPublicMessage(input: {
  recipientName: string;
  body: string;
  cardStyle: CardStyle;
  moodTag?: MoodTag | '';
  unlockAt?: string | null;
  website: string;
  startedAt: number;
  turnstileToken: string;
}): Promise<{
  message: PublicMessage;
  pendingReview: boolean;
  manageCode: string;
}> {
  if (input.website && input.website.trim().length > 0) {
    throw new Error('ما قدرنا نرسل رسالتك الحين');
  }
  if (Date.now() - input.startedAt < 900) {
    throw new Error('خذ نفس شوي قبل الإرسال');
  }

  const cooldown = getModerationCooldownRemaining();
  if (cooldown > 0) {
    const mins = Math.ceil(cooldown / 60);
    throw new Error(`وقفنا الإرسال مؤقتاً بسبب محاولات مخالفة متكررة. جرّب بعد ${mins} دقيقة.`);
  }

  const settings = await getSiteSettingsData();
  if (settings.maintenanceMode || !settings.submissionsEnabled) {
    throw new Error('موقفين استقبال الرسايل الجديدة شوي الحين');
  }

  const cleanName = sanitizeTextInput(input.recipientName, 0);
  const cleanBody = sanitizeTextInput(input.body, 2);
  const normalizedName = normalizeName(cleanName);

  if (cleanName.length < 2 || cleanName.length > 50 || normalizedName.length < 2) {
    throw new Error('اسم المستلم لازم يكون بين حرفين و50 حرف');
  }
  const maxBodyLen = Math.min(1200, settings.maxMessageLength);
  if (cleanBody.length < 5 || cleanBody.length > maxBodyLen) {
    throw new Error(`نص الرسالة لازم يكون بين 5 و${maxBodyLen} حرف`);
  }

  const actorId = getOrCreateClientActorId();
  try {
    const banSnap = await getDoc(doc(db, 'banned_hashes', actorId));
    if (banSnap.exists()) {
      throw new Error('تم تقييد الإرسال مؤقتاً من هذا المتصفح');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('تقييد الإرسال')) throw err;
  }

  await runSecurityPreflight(input.turnstileToken, 'create_message');

  const [wordRules, protectedNames] = await Promise.all([
    fetchActiveBlockedWords(),
    fetchActiveProtectedNames(),
  ]);

  const protectedMatch = checkProtectedNameMatch(normalizedName, protectedNames);
  if (protectedMatch?.mode === 'block') {
    throw new Error('ما نقدر نرسل رسايل لهالاسم لأنه محمي.');
  }

  const nameEval = evaluateContentSafety(cleanName, wordRules, {
    blockSocialHandles: settings.blockSocialHandles,
  });
  const bodyEval = evaluateContentSafety(cleanBody, wordRules, {
    blockSocialHandles: settings.blockSocialHandles,
  });

  if (nameEval.action === 'block' || bodyEval.action === 'block') {
    const match = bodyEval.action === 'block' ? bodyEval : nameEval;
    if (match.category !== 'pii_doxxing') {
      recordModerationStrike();
    }
    throw new Error(match.publicMessage || 'كلام الرسالة فيه عبارات مخالفة لقواعد حِزْمَة.');
  }

  const flaggedForReview =
    nameEval.action === 'review' ||
    bodyEval.action === 'review' ||
    protectedMatch?.mode === 'review';

  let unlockTimestamp: Timestamp | null = null;
  let unlockIso: string | null = null;
  if (settings.scheduledMessagesEnabled && input.unlockAt) {
    const d = new Date(input.unlockAt);
    if (!Number.isNaN(d.getTime()) && d.getTime() > Date.now() + 60_000) {
      unlockTimestamp = Timestamp.fromDate(d);
      unlockIso = d.toISOString();
    }
  }

  let shortCode = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateShortCodeBrowser(6);
    try {
      const existing = await getDoc(doc(db, 'messages', candidate));
      if (!existing.exists()) {
        shortCode = candidate;
        break;
      }
    } catch {
      continue;
    }
  }
  if (!shortCode) {
    throw new Error('ما قدرنا نطلع رابط خاص للرسالة، جرّب مرة ثانية');
  }

  const { rawCode, codeHash } = await requestManageCodePair();
  const status = settings.preModerationEnabled || flaggedForReview ? 'pending' : 'published';

  const msgPayload: Record<string, unknown> = {
    shortCode,
    recipientName: cleanName,
    recipientNameNormalized: normalizedName.slice(0, 60),
    searchPrefixes: buildNameSearchTokens(cleanName, 25),
    body: cleanBody,
    cardStyle: input.cardStyle,
    moodTag: input.moodTag ?? '',
    status,
    isPinned: false,
    likesCount: 0,
    repliesCount: 0,
    reportsCount: 0,
    reactions: {},
    editCount: 0,
    manageCodeRef: codeHash,
    senderToken: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (unlockTimestamp) {
    msgPayload['unlockAt'] = unlockTimestamp;
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'messages', shortCode), msgPayload);
    batch.set(doc(db, 'manage_codes', codeHash), {
      shortCode,
      active: true,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `messages/${shortCode}`);
  }

  return {
    message: {
      id: shortCode,
      shortCode,
      recipientName: cleanName,
      body: cleanBody,
      cardStyle: input.cardStyle,
      moodTag: input.moodTag ?? '',
      isPinned: false,
      likesCount: 0,
      repliesCount: 0,
      reactions: {},
      unlockAt: unlockIso,
      editCount: 0,
      createdAt: new Date().toISOString(),
    },
    pendingReview: status === 'pending',
    manageCode: rawCode,
  };
}

// --- Private Author Manage Code Lookup, Edit & Delete ---

export async function lookupMessageByManageCode(
  rawCode: string,
  turnstileToken: string,
): Promise<{
  codeHash: string;
  message: PublicMessage;
  status: string;
}> {
  if (!isValidManageCodeFormat(rawCode)) {
    throw new Error('شكل الكود مو صح. لازم يكون بهالصيغة: HZM-XXXX-XXXX-XXXX');
  }

  const codeHash = await hashManageCodeForLookup(rawCode, turnstileToken);
  const lookupSnap = await getDoc(doc(db, 'manage_codes', codeHash));
  if (!lookupSnap.exists() || lookupSnap.data()['active'] === false) {
    throw new Error('ما لقينا رسالة بهالكود، أو يمكن انحذفت قبل كذا.');
  }

  const shortCode = String(lookupSnap.data()['shortCode'] ?? '');
  if (!isValidShortCode(shortCode)) {
    throw new Error('ما قدرنا نجيب الرسالة المرتبطة بهالكود.');
  }

  const msgSnap = await getDoc(doc(db, 'messages', shortCode));
  if (!msgSnap.exists()) {
    throw new Error('الرسالة مو موجودة أو انحذفت نهائياً.');
  }
  const data = msgSnap.data() as Record<string, unknown>;
  if (data['status'] === 'deleted' || data['status'] === 'hidden') {
    throw new Error('هالرسالة محذوفة أو مو متاحة للتعديل.');
  }

  return {
    codeHash,
    message: docToPublicMessage(msgSnap.id, data),
    status: String(data['status'] ?? 'published'),
  };
}

export async function authorEditMessage(input: {
  codeHash: string;
  shortCode: string;
  recipientName: string;
  body: string;
  moodTag?: MoodTag | '';
}): Promise<{ message: PublicMessage; status: string; pendingReview: boolean }> {
  const settings = await getSiteSettingsData();
  const cleanName = sanitizeTextInput(input.recipientName, 0);
  const cleanBody = sanitizeTextInput(input.body, 2);
  const normalizedName = normalizeName(cleanName);

  if (cleanBody.length < 5 || cleanBody.length > Math.min(1200, settings.maxMessageLength)) {
    throw new Error(`نص الرسالة لازم يكون بين 5 و${Math.min(1200, settings.maxMessageLength)} حرف`);
  }
  if (settings.allowEditRecipientName && (cleanName.length < 2 || cleanName.length > 50)) {
    throw new Error('اسم المستلم لازم يكون بين حرفين و50 حرف');
  }

  const [wordRules, protectedNames] = await Promise.all([
    fetchActiveBlockedWords(),
    fetchActiveProtectedNames(),
  ]);

  const protectedMatch = settings.allowEditRecipientName
    ? checkProtectedNameMatch(normalizedName, protectedNames)
    : null;
  if (protectedMatch?.mode === 'block') {
    throw new Error('ما نقدر نرسل رسايل لهالاسم لأنه محمي.');
  }

  const bodyEval = evaluateContentSafety(cleanBody, wordRules, {
    blockSocialHandles: settings.blockSocialHandles,
  });
  const nameEval = settings.allowEditRecipientName
    ? evaluateContentSafety(cleanName, wordRules, { blockSocialHandles: settings.blockSocialHandles })
    : { action: 'allow' as const };

  if (bodyEval.action === 'block' || nameEval.action === 'block') {
    const m = bodyEval.action === 'block' ? bodyEval : nameEval;
    if (m.category !== 'pii_doxxing') recordModerationStrike();
    throw new Error(m.publicMessage || 'التعديل فيه كلام مخالف لقواعد حِزْمَة.');
  }

  const flagged =
    bodyEval.action === 'review' ||
    nameEval.action === 'review' ||
    protectedMatch?.mode === 'review';

  const msgRef = doc(db, 'messages', input.shortCode);
  const snap = await getDoc(msgRef);
  if (!snap.exists()) throw new Error('الرسالة مو موجودة');
  const existing = snap.data() as Record<string, unknown>;
  const currentEditCount = Number(existing['editCount'] ?? 0);
  const nextStatus =
    settings.preModerationEnabled || flagged
      ? 'pending'
      : existing['status'] === 'pending'
        ? 'pending'
        : 'published';

  const finalName = settings.allowEditRecipientName
    ? cleanName
    : String(existing['recipientName'] ?? cleanName);
  const finalNorm = normalizeName(finalName).slice(0, 60);

  await updateDoc(msgRef, {
    recipientName: finalName,
    recipientNameNormalized: finalNorm,
    searchPrefixes: buildNameSearchTokens(finalName, 25),
    body: cleanBody,
    moodTag: input.moodTag ?? '',
    status: nextStatus,
    editedAt: serverTimestamp(),
    editCount: currentEditCount + 1,
    updatedAt: serverTimestamp(),
  });

  const updatedPublic = docToPublicMessage(snap.id, {
    ...existing,
    recipientName: finalName,
    body: cleanBody,
    moodTag: input.moodTag ?? '',
    status: nextStatus,
    editCount: currentEditCount + 1,
    editedAt: new Date().toISOString(),
  });

  return {
    message: updatedPublic,
    status: nextStatus,
    pendingReview: nextStatus === 'pending',
  };
}

export async function authorDeleteMessage(input: {
  codeHash: string;
  shortCode: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'messages', input.shortCode), {
    status: 'deleted',
    isPinned: false,
    pinnedAt: null,
    pinLabel: null,
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'manage_codes', input.codeHash));
  await batch.commit();
}

export async function createPublicReply(input: {
  shortCode: string;
  body: string;
  website: string;
  startedAt: number;
  turnstileToken: string;
}): Promise<{ reply: PublicReply; pendingReview: boolean }> {
  if (input.website && input.website.trim().length > 0) {
    throw new Error('ما قدرنا نرسل ردّك الحين');
  }
  if (Date.now() - input.startedAt < 900) {
    throw new Error('خذ نفس شوي قبل الإرسال');
  }

  const settings = await getSiteSettingsData();
  if (settings.maintenanceMode || !settings.submissionsEnabled || !settings.repliesEnabled) {
    throw new Error('موقفين الردود الجديدة شوي الحين');
  }

  const cleanBody = sanitizeTextInput(input.body, 2);
  const maxLen = Math.min(600, settings.maxReplyLength);
  if (cleanBody.length < 2 || cleanBody.length > maxLen) {
    throw new Error(`الرد لازم يكون بين حرفين و${maxLen} حرف`);
  }

  const actorId = getOrCreateClientActorId();
  try {
    const banSnap = await getDoc(doc(db, 'banned_hashes', actorId));
    if (banSnap.exists()) {
      throw new Error('تم تقييد الإرسال مؤقتاً من هذا المتصفح');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('تقييد الإرسال')) throw err;
  }

  await runSecurityPreflight(input.turnstileToken, 'create_reply');

  const wordRules = await fetchActiveBlockedWords();
  const evalRes = evaluateContentSafety(cleanBody, wordRules, {
    blockSocialHandles: settings.blockSocialHandles,
  });
  if (evalRes.action === 'block') {
    if (evalRes.category !== 'pii_doxxing') recordModerationStrike();
    throw new Error(evalRes.publicMessage || 'الرد فيه عبارات مخالفة لقواعد حِزْمَة.');
  }

  const parentRef = doc(db, 'messages', input.shortCode);
  const parentSnap = await getDoc(parentRef);
  if (!parentSnap.exists() || parentSnap.data()['status'] !== 'published') {
    throw new Error('الرسالة مو موجودة أو انحذفت');
  }

  const status =
    settings.preModerationEnabled || evalRes.action === 'review' ? 'pending' : 'published';
  const replyId = makeDocId('rep');
  const replyRef = doc(db, 'replies', replyId);

  try {
    const batch = writeBatch(db);
    batch.set(replyRef, {
      messageId: input.shortCode,
      body: cleanBody,
      status,
      likesCount: 0,
      reportsCount: 0,
      senderToken: actorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (status === 'published') {
      batch.update(parentRef, {
        repliesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `replies/${replyId}`);
  }

  return {
    reply: {
      id: replyId,
      messageId: input.shortCode,
      body: cleanBody,
      likesCount: 0,
      createdAt: new Date().toISOString(),
    },
    pendingReview: status === 'pending',
  };
}

export async function togglePublicLike(
  targetType: 'message' | 'reply',
  targetId: string,
): Promise<{ liked: boolean; likesCount: number }> {
  const actorId = getOrCreateClientActorId();
  const likeId = `${targetId}_${actorId}`;
  const likeCollection = targetType === 'message' ? 'message_likes' : 'reply_likes';
  const targetCollection = targetType === 'message' ? 'messages' : 'replies';

  const likeRef = doc(db, likeCollection, likeId);
  const targetRef = doc(db, targetCollection, targetId);

  try {
    const [likeSnap, targetSnap] = await Promise.all([getDoc(likeRef), getDoc(targetRef)]);
    if (!targetSnap.exists()) {
      throw new Error('هالعنصر مو موجود');
    }
    const currentLikes = Number(targetSnap.data()['likesCount'] ?? 0);
    const batch = writeBatch(db);

    if (likeSnap.exists()) {
      if (currentLikes > 0) {
        batch.delete(likeRef);
        batch.update(targetRef, {
          likesCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return { liked: false, likesCount: Math.max(0, currentLikes - 1) };
      }
      return { liked: false, likesCount: 0 };
    } else {
      batch.set(likeRef, {
        targetId,
        actorId,
        createdAt: serverTimestamp(),
      });
      batch.update(targetRef, {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { liked: true, likesCount: currentLikes + 1 };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${likeCollection}/${likeId}`);
  }
}

export async function toggleMessageReaction(
  messageId: string,
  reaction: ReactionKey,
): Promise<{ active: boolean; reactions: ReactionsMap }> {
  const actorId = getOrCreateClientActorId();
  const reactionId = `${messageId}_${actorId}_${reaction}`;
  const reactionRef = doc(db, 'message_reactions', reactionId);
  const messageRef = doc(db, 'messages', messageId);

  try {
    const [rSnap, mSnap] = await Promise.all([getDoc(reactionRef), getDoc(messageRef)]);
    if (!mSnap.exists()) throw new Error('الرسالة مو موجودة');
    const currentMap = parseReactions(mSnap.data()['reactions']);
    const currentCount = Number(currentMap[reaction] ?? 0);
    const batch = writeBatch(db);

    if (rSnap.exists()) {
      const nextCount = Math.max(0, currentCount - 1);
      const nextMap: ReactionsMap = { ...currentMap };
      if (nextCount === 0) delete nextMap[reaction];
      else nextMap[reaction] = nextCount;
      batch.delete(reactionRef);
      batch.update(messageRef, {
        reactions: nextMap,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { active: false, reactions: nextMap };
    } else {
      const nextMap: ReactionsMap = { ...currentMap, [reaction]: currentCount + 1 };
      batch.set(reactionRef, {
        targetId: messageId,
        actorId,
        reaction,
        createdAt: serverTimestamp(),
      });
      batch.update(messageRef, {
        reactions: nextMap,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { active: true, reactions: nextMap };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `message_reactions/${reactionId}`);
  }
}

export async function submitPublicReport(input: {
  targetType: 'message' | 'reply';
  targetId: string;
  reason: string;
  note?: string;
  turnstileToken: string;
}): Promise<{ alreadyReported: boolean; autoHidden: boolean }> {
  if (isTargetReportedLocally(input.targetType, input.targetId)) {
    return { alreadyReported: true, autoHidden: false };
  }

  await runSecurityPreflight(input.turnstileToken, 'create_report');

  const actorId = getOrCreateClientActorId();
  const reportId = `${input.targetType}_${input.targetId}_${actorId}`;
  const targetCollection = input.targetType === 'message' ? 'messages' : 'replies';
  const targetRef = doc(db, targetCollection, input.targetId);
  const reportRef = doc(db, 'reports', reportId);

  const settings = await getSiteSettingsData();
  const targetSnap = await getDoc(targetRef);
  if (!targetSnap.exists() || targetSnap.data()['status'] !== 'published') {
    throw new Error('هالمحتوى مو متاح للبلاغ الحين');
  }

  const nextReports = Number(targetSnap.data()['reportsCount'] ?? 0) + 1;
  const shouldHide =
    nextReports >= settings.autoHideReportThreshold || input.reason === 'about_me';
  const cleanNote = input.note ? sanitizeTextInput(input.note, 1).slice(0, 240) : '';

  if (cleanNote) {
    const wordRules = await fetchActiveBlockedWords();
    const noteEval = evaluateContentSafety(cleanNote, wordRules);
    if (noteEval.action === 'block') {
      throw new Error('ملاحظة البلاغ فيها عبارات غير مسموحة.');
    }
  }

  try {
    const batch = writeBatch(db);
    const reportPayload: Record<string, unknown> = {
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      status: 'open',
      createdAt: serverTimestamp(),
    };
    if (cleanNote) reportPayload['note'] = cleanNote;
    batch.set(reportRef, reportPayload);
    batch.update(targetRef, {
      reportsCount: increment(1),
      status: shouldHide ? 'under_review' : 'published',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    markTargetReportedLocally(input.targetType, input.targetId);
    return { alreadyReported: false, autoHidden: shouldHide };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      markTargetReportedLocally(input.targetType, input.targetId);
      return { alreadyReported: true, autoHidden: false };
    }
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

// --- Admin Operations ---

async function writeAuditLog(action: string, targetType: string, targetId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = makeDocId('log');
  await setDoc(doc(db, 'admin_audit_logs', logId), {
    adminUserId: uid,
    action: action.slice(0, 80),
    targetType: targetType.slice(0, 40),
    targetId: targetId.slice(0, 200),
    createdAt: serverTimestamp(),
  });
}

export async function getAdminTotpDoc(uid: string): Promise<{
  totpEnabled: boolean;
  totpSecretEncrypted: string | null;
}> {
  const path = `admin_totp/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admin_totp', uid));
    if (!snap.exists()) {
      return { totpEnabled: false, totpSecretEncrypted: null };
    }
    const d = snap.data();
    return {
      totpEnabled: Boolean(d['totpEnabled']),
      totpSecretEncrypted:
        typeof d['totpSecretEncrypted'] === 'string' ? d['totpSecretEncrypted'] : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAdminTotpDoc(
  uid: string,
  totpSecretEncrypted: string,
  totpEnabled: boolean,
): Promise<void> {
  const path = `admin_totp/${uid}`;
  try {
    await setDoc(doc(db, 'admin_totp', uid), {
      uid,
      totpSecretEncrypted,
      totpEnabled,
      updatedAt: serverTimestamp(),
    });
    if (totpEnabled) {
      await writeAuditLog('enable_totp_2fa', 'admin_user', uid);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAdminAnalytics(): Promise<{
  totalMessages: number;
  totalReplies: number;
  pendingReviewCount: number;
  openReportsCount: number;
  todayMessagesCount: number;
  dailyTrend: Array<{ day: string; count: number }>;
}> {
  try {
    const [totalMsgSnap, totalRepSnap, pendingSnap, reviewSnap, openRepSnap, recentMsgsSnap] =
      await Promise.all([
        getCountFromServer(collection(db, 'messages')),
        getCountFromServer(collection(db, 'replies')),
        getCountFromServer(query(collection(db, 'messages'), where('status', '==', 'pending'))),
        getCountFromServer(
          query(collection(db, 'messages'), where('status', '==', 'under_review')),
        ),
        getCountFromServer(query(collection(db, 'reports'), where('status', '==', 'open'))),
        getDocs(query(collection(db, 'messages'), orderBy('createdAt', 'desc'), limit(200))),
      ]);

    const todayKey = new Date().toISOString().slice(0, 10);
    const sevenDaysAgo = Date.now() - 6 * 24 * 60 * 60 * 1000;
    const trendMap = new Map<string, number>();
    let todayCount = 0;

    for (const d of recentMsgsSnap.docs) {
      const iso = tsToIso(d.data()['createdAt']);
      const ms = new Date(iso).getTime();
      const dayKey = iso.slice(0, 10);
      if (dayKey === todayKey) todayCount += 1;
      if (ms >= sevenDaysAgo) {
        trendMap.set(dayKey, (trendMap.get(dayKey) ?? 0) + 1);
      }
    }

    const dailyTrend = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({ day, count }));

    return {
      totalMessages: totalMsgSnap.data().count,
      totalReplies: totalRepSnap.data().count,
      pendingReviewCount: pendingSnap.data().count + reviewSnap.data().count,
      openReportsCount: openRepSnap.data().count,
      todayMessagesCount: todayCount,
      dailyTrend,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'messages');
  }
}

export async function fetchAdminMessagesAndReplies(
  search: string,
  statusFilter: string,
): Promise<{ messages: AdminMessageRow[]; replies: AdminReplyRow[] }> {
  try {
    const q =
      statusFilter !== 'all'
        ? query(collection(db, 'messages'), where('status', '==', statusFilter), limit(150))
        : query(collection(db, 'messages'), orderBy('createdAt', 'desc'), limit(150));

    const [msgSnap, repSnap] = await Promise.all([
      getDocs(q),
      getDocs(query(collection(db, 'replies'), orderBy('createdAt', 'desc'), limit(200))),
    ]);

    let msgs: AdminMessageRow[] = msgSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        ...docToPublicMessage(d.id, data),
        status: String(data['status'] ?? 'published'),
        reportsCount: Number(data['reportsCount'] ?? 0),
        senderToken: typeof data['senderToken'] === 'string' ? data['senderToken'] : undefined,
      };
    });

    if (search.trim()) {
      const lower = search.trim().toLowerCase();
      msgs = msgs.filter(
        (m) =>
          m.recipientName.toLowerCase().includes(lower) ||
          m.body.toLowerCase().includes(lower) ||
          m.shortCode.toLowerCase().includes(lower),
      );
    }

    msgs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const msgIds = new Set(msgs.map((m) => m.id));
    const reps: AdminReplyRow[] = repSnap.docs
      .filter((d) => msgIds.has(String(d.data()['messageId'] ?? '')))
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...docToPublicReply(d.id, data),
          status: String(data['status'] ?? 'published'),
          reportsCount: Number(data['reportsCount'] ?? 0),
          senderToken: typeof data['senderToken'] === 'string' ? data['senderToken'] : undefined,
        };
      });

    return { messages: msgs, replies: reps };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'messages');
  }
}

export async function adminUpdateMessage(
  id: string,
  updates: Partial<{
    recipientName: string;
    body: string;
    status: string;
    isPinned: boolean;
    pinLabel: string | null;
    pinOrder: number;
    cardStyle: string;
    moodTag: string;
  }>,
): Promise<void> {
  const path = `messages/${id}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
      editedByAdminAt: serverTimestamp(),
    };
    if (typeof updates.recipientName === 'string') {
      const cleanName = sanitizeTextInput(updates.recipientName, 0);
      if (cleanName.length >= 2 && cleanName.length <= 50) {
        payload['recipientName'] = cleanName;
        payload['recipientNameNormalized'] = normalizeName(cleanName).slice(0, 60);
        payload['searchPrefixes'] = buildNameSearchTokens(cleanName, 25);
      }
    }
    if (typeof updates.body === 'string') {
      const cleanBody = sanitizeTextInput(updates.body, 2);
      if (cleanBody.length >= 5 && cleanBody.length <= 1200) {
        payload['body'] = cleanBody;
      }
    }
    if (typeof updates.status === 'string') {
      payload['status'] = updates.status;
      if (updates.status === 'hidden' || updates.status === 'deleted') {
        payload['isPinned'] = false;
        payload['pinnedAt'] = null;
        payload['pinnedBy'] = null;
        payload['pinLabel'] = null;
      }
    }
    if (typeof updates.isPinned === 'boolean') {
      payload['isPinned'] = updates.isPinned;
      if (updates.isPinned) {
        payload['pinnedAt'] = serverTimestamp();
        payload['pinnedBy'] = auth.currentUser?.uid ?? null;
        payload['pinLabel'] =
          typeof updates.pinLabel === 'string' && updates.pinLabel.trim()
            ? sanitizeTextInput(updates.pinLabel, 0).slice(0, 40)
            : 'رسالة مثبتة';
        payload['pinOrder'] =
          typeof updates.pinOrder === 'number' && Number.isFinite(updates.pinOrder)
            ? Math.max(0, Math.min(999, Math.round(updates.pinOrder)))
            : 0;
      } else {
        payload['pinnedAt'] = null;
        payload['pinnedBy'] = null;
        payload['pinLabel'] = null;
        payload['pinOrder'] = 0;
      }
    } else {
      if (updates.pinLabel !== undefined) {
        payload['pinLabel'] =
          typeof updates.pinLabel === 'string' && updates.pinLabel.trim()
            ? sanitizeTextInput(updates.pinLabel, 0).slice(0, 40)
            : null;
      }
      if (typeof updates.pinOrder === 'number' && Number.isFinite(updates.pinOrder)) {
        payload['pinOrder'] = Math.max(0, Math.min(999, Math.round(updates.pinOrder)));
      }
    }
    if (typeof updates.cardStyle === 'string') payload['cardStyle'] = updates.cardStyle;
    if (typeof updates.moodTag === 'string') payload['moodTag'] = updates.moodTag;

    await updateDoc(doc(db, 'messages', id), payload);
    const auditAction =
      updates.isPinned === true
        ? 'pin_message'
        : updates.isPinned === false
          ? 'unpin_message'
          : 'edit_message';
    await writeAuditLog(auditAction, 'message', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRestoreMessage(id: string): Promise<void> {
  await adminUpdateMessage(id, { status: 'published' });
  await writeAuditLog('restore_message', 'message', id);
}

export async function adminBulkActionMessages(ids: string[], action: string): Promise<void> {
  if (ids.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of ids) {
      const ref = doc(db, 'messages', id);
      if (action === 'hard_delete') {
        batch.delete(ref);
      } else {
        batch.update(ref, {
          status: action,
          updatedAt: serverTimestamp(),
          editedByAdminAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    await writeAuditLog(`bulk_${action}`, 'message_batch', ids.join(','));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'messages');
  }
}

/**
 * DANGER ZONE: Permanently wipes ALL messages, replies, likes, reactions, reports, and manage_codes.
 * Writes an immutable audit log entry with total deleted count.
 */
export async function adminWipeAllMessages(): Promise<{ deletedCount: number }> {
  const collectionsToClear = [
    'messages',
    'replies',
    'message_likes',
    'reply_likes',
    'message_reactions',
    'reports',
    'manage_codes',
  ];
  let deletedCount = 0;

  for (const colName of collectionsToClear) {
    let keepGoing = true;
    while (keepGoing) {
      const snap = await getDocs(query(collection(db, colName), limit(250)));
      if (snap.empty) {
        keepGoing = false;
        break;
      }
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
        if (colName === 'messages') deletedCount += 1;
      }
      await batch.commit();
      if (snap.size < 250) keepGoing = false;
    }
  }

  await writeAuditLog('DANGER_WIPE_ALL_MESSAGES', 'system', `deleted=${deletedCount}`);
  return { deletedCount };
}

export async function adminDeleteReply(replyId: string): Promise<void> {
  const path = `replies/${replyId}`;
  try {
    const repRef = doc(db, 'replies', replyId);
    const snap = await getDoc(repRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const batch = writeBatch(db);
    batch.delete(repRef);
    if (data['status'] === 'published' && typeof data['messageId'] === 'string') {
      batch.update(doc(db, 'messages', data['messageId']), {
        repliesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await writeAuditLog('delete_reply', 'reply', replyId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAdminReports(): Promise<{
  reports: AdminReportRow[];
  targetMessages: AdminMessageRow[];
  targetReplies: AdminReplyRow[];
}> {
  try {
    const repSnap = await getDocs(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(150)),
    );
    const reportsList: AdminReportRow[] = repSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        targetType: data['targetType'] === 'reply' ? 'reply' : 'message',
        targetId: String(data['targetId'] ?? ''),
        reason: String(data['reason'] ?? 'other'),
        note: typeof data['note'] === 'string' ? data['note'] : null,
        status: String(data['status'] ?? 'open'),
        createdAt: tsToIso(data['createdAt']),
      };
    });

    // Prioritize urgent "about_me" and "pii" reports first
    reportsList.sort((a, b) => {
      const aUrgent = a.reason === 'about_me' || a.reason === 'pii' ? 1 : 0;
      const bUrgent = b.reason === 'about_me' || b.reason === 'pii' ? 1 : 0;
      if (a.status === 'open' && b.status !== 'open') return -1;
      if (a.status !== 'open' && b.status === 'open') return 1;
      if (aUrgent !== bUrgent) return bUrgent - aUrgent;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const msgIds = Array.from(
      new Set(reportsList.filter((r) => r.targetType === 'message').map((r) => r.targetId)),
    ).slice(0, 40);
    const replyIds = Array.from(
      new Set(reportsList.filter((r) => r.targetType === 'reply').map((r) => r.targetId)),
    ).slice(0, 40);

    const msgSnaps = await Promise.all(msgIds.map((id) => getDoc(doc(db, 'messages', id))));
    const replySnaps = await Promise.all(replyIds.map((id) => getDoc(doc(db, 'replies', id))));

    const targetMessages: AdminMessageRow[] = msgSnaps
      .filter((s) => s.exists())
      .map((s) => {
        const data = s.data() as Record<string, unknown>;
        return {
          ...docToPublicMessage(s.id, data),
          status: String(data['status'] ?? ''),
          reportsCount: Number(data['reportsCount'] ?? 0),
          senderToken: typeof data['senderToken'] === 'string' ? data['senderToken'] : undefined,
        };
      });

    const targetReplies: AdminReplyRow[] = replySnaps
      .filter((s) => s.exists())
      .map((s) => {
        const data = s.data() as Record<string, unknown>;
        return {
          ...docToPublicReply(s.id, data),
          status: String(data['status'] ?? ''),
          reportsCount: Number(data['reportsCount'] ?? 0),
          senderToken: typeof data['senderToken'] === 'string' ? data['senderToken'] : undefined,
        };
      });

    return { reports: reportsList, targetMessages, targetReplies };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reports');
  }
}

export async function adminResolveReport(
  report: AdminReportRow,
  action: 'dismiss_restore' | 'hide' | 'delete' | 'ban_sender',
): Promise<void> {
  try {
    const targetCollection = report.targetType === 'message' ? 'messages' : 'replies';
    const targetRef = doc(db, targetCollection, report.targetId);
    const targetSnap = await getDoc(targetRef);
    const senderToken =
      targetSnap.exists() && typeof targetSnap.data()['senderToken'] === 'string'
        ? String(targetSnap.data()['senderToken'])
        : null;

    const batch = writeBatch(db);
    batch.update(doc(db, 'reports', report.id), {
      status: action === 'dismiss_restore' ? 'dismissed' : 'resolved',
    });

    if (targetSnap.exists()) {
      if (action === 'dismiss_restore') {
        batch.update(targetRef, {
          status: 'published',
          reportsCount: 0,
          updatedAt: serverTimestamp(),
          editedByAdminAt: serverTimestamp(),
        });
      } else {
        batch.update(targetRef, {
          status: action === 'delete' ? 'deleted' : 'hidden',
          updatedAt: serverTimestamp(),
          editedByAdminAt: serverTimestamp(),
        });
      }
    }

    if (action === 'ban_sender' && senderToken && senderToken !== 'seed_initial_editorial') {
      batch.set(doc(db, 'banned_hashes', senderToken), {
        hash: senderToken,
        reason: `حظر بسبب بلاغ (${report.reason})`,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog(`resolve_report_${action}`, report.targetType, report.targetId);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reports/${report.id}`);
  }
}

export async function fetchAdminModerationData(): Promise<{
  settings: AdminSettingsData;
  blockedWords: AdminBlockedWordRow[];
  protectedNames: ProtectedNameRow[];
  bannedHashes: Array<{ id: string; hash: string; reason: string; createdAt: string }>;
  auditLogs: Array<{
    id: string;
    action: string;
    targetType: string;
    targetId: string;
    createdAt: string;
  }>;
}> {
  try {
    const [settings, wordsSnap, protectedSnap, bansSnap, logsSnap] = await Promise.all([
      getSiteSettingsData(),
      getDocs(query(collection(db, 'blocked_words'), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'protected_names'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'banned_hashes'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(150))),
    ]);

    return {
      settings,
      blockedWords: wordsSnap.docs.map((d) => ({
        id: d.id,
        term: String(d.data()['term'] ?? ''),
        matchType: String(d.data()['matchType'] ?? 'contains'),
        category: String(d.data()['category'] ?? 'profanity_severe'),
        severity: String(d.data()['severity'] ?? 'block'),
        active: Boolean(d.data()['active'] ?? true),
      })),
      protectedNames: protectedSnap.docs.map((d) => ({
        id: d.id,
        name: String(d.data()['name'] ?? ''),
        normalizedName: String(d.data()['normalizedName'] ?? ''),
        mode: d.data()['mode'] === 'review' ? 'review' : 'block',
        active: Boolean(d.data()['active'] ?? true),
      })),
      bannedHashes: bansSnap.docs.map((d) => ({
        id: d.id,
        hash: String(d.data()['hash'] ?? d.id),
        reason: String(d.data()['reason'] ?? ''),
        createdAt: tsToIso(d.data()['createdAt']),
      })),
      auditLogs: logsSnap.docs.map((d) => ({
        id: d.id,
        action: String(d.data()['action'] ?? ''),
        targetType: String(d.data()['targetType'] ?? ''),
        targetId: String(d.data()['targetId'] ?? ''),
        createdAt: tsToIso(d.data()['createdAt']),
      })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_audit_logs');
  }
}

export async function adminSaveSiteSettings(next: AdminSettingsData): Promise<void> {
  const path = 'site_settings/public';
  const cleanSocial = (
    platform: 'x' | 'instagram' | 'tiktok' | 'youtube' | 'snapchat',
    raw: string,
  ): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const norm = normalizeSocialLink(platform, trimmed);
    if (!norm) {
      throw new Error(`رابط أو معرف ${platform} غير صالح. استخدم رابط https:// رسمي أو اسم المستخدم فقط.`);
    }
    return trimmed.slice(0, 200);
  };

  const cleanEmailField = (raw: string, label: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const email = normalizeSafeEmail(trimmed);
    if (!email) throw new Error(`البريد الإلكتروني (${label}) غير صالح.`);
    return email;
  };

  const cleanAccounts: SupportAccountItem[] = [];
  for (const item of (next.supportAccounts ?? []).slice(0, 10)) {
    const label = sanitizeTextInput(item.label || '', 0).slice(0, 48);
    const value = (item.value || '').trim().slice(0, 200);
    if (!label && !value) continue;
    if (!label || !value) {
      throw new Error('كل حساب دعم يجب أن يحتوي على عنوان وقيمة صالحة.');
    }
    const candidate: SupportAccountItem = {
      id: item.id?.trim() ? item.id.trim().slice(0, 48) : makeDocId('sa'),
      label,
      type: item.type,
      value,
    };
    if (!normalizeSupportAccountHref(candidate)) {
      throw new Error(`قيمة حساب الدعم "${label}" غير صالحة أو غير آمنة.`);
    }
    cleanAccounts.push(candidate);
  }

  try {
    await setDoc(doc(db, 'site_settings', 'public'), {
      preModerationEnabled: Boolean(next.preModerationEnabled),
      autoHideReportThreshold: Math.max(1, Math.min(50, Math.round(next.autoHideReportThreshold))),
      showTrendingNames: Boolean(next.showTrendingNames),
      submissionsEnabled: Boolean(next.submissionsEnabled),
      maxMessageLength: Math.max(100, Math.min(1200, Math.round(next.maxMessageLength))),
      maxReplyLength: Math.max(50, Math.min(600, Math.round(next.maxReplyLength))),
      bannerEnabled: Boolean(next.bannerEnabled),
      bannerText: sanitizeTextInput(next.bannerText || DEFAULT_BANNER_TEXT, 0).slice(0, 200),
      termsVersion: Math.max(1, Math.min(1000, Math.round(next.termsVersion || 1))),
      announcementEnabled: Boolean(next.announcementEnabled),
      announcementText: sanitizeTextInput(next.announcementText || '', 0).slice(0, 240),
      repliesEnabled: Boolean(next.repliesEnabled),
      reactionsEnabled: Boolean(next.reactionsEnabled),
      scheduledMessagesEnabled: Boolean(next.scheduledMessagesEnabled),
      maintenanceMode: Boolean(next.maintenanceMode),
      allowEditRecipientName: Boolean(next.allowEditRecipientName),
      severeStrikeThreshold: Math.max(1, Math.min(20, Math.round(next.severeStrikeThreshold || 3))),
      blockSocialHandles: Boolean(next.blockSocialHandles),
      showLiveStats: Boolean(next.showLiveStats),
      showQuranCard: Boolean(next.showQuranCard),
      socialX: cleanSocial('x', next.socialX ?? ''),
      socialInstagram: cleanSocial('instagram', next.socialInstagram ?? ''),
      socialTiktok: cleanSocial('tiktok', next.socialTiktok ?? ''),
      socialYoutube: cleanSocial('youtube', next.socialYoutube ?? ''),
      socialSnapchat: cleanSocial('snapchat', next.socialSnapchat ?? ''),
      contactEmail: cleanEmailField(next.contactEmail ?? '', 'التواصل العام'),
      supportEmail: cleanEmailField(next.supportEmail ?? '', 'الدعم الفني'),
      supportAccounts: cleanAccounts,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog('update_site_settings', 'site_settings', 'public');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminAddBlockedWord(
  term: string,
  matchType: 'contains' | 'exact' | 'regex',
  category = 'profanity_severe',
  severity: 'block' | 'review' | 'warn' = 'block',
): Promise<void> {
  const clean = sanitizeTextInput(term, 0).slice(0, 80);
  if (!clean) throw new Error('اكتب الكلمة المحظورة أول');
  if (matchType === 'regex' && !isSafeRegex(clean)) {
    throw new Error('تعبير Regex مو آمن أو مو صحيح.');
  }
  const id = makeDocId('bw');
  try {
    await setDoc(doc(db, 'blocked_words', id), {
      term: clean,
      normalizedTerm: normalizeForModeration(clean).slice(0, 80) || clean,
      matchType,
      category,
      severity,
      active: true,
      createdAt: serverTimestamp(),
    });
    await writeAuditLog('add_blocked_word', 'blocked_word', clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `blocked_words/${id}`);
  }
}

export async function adminBulkImportBlockedWords(
  items: Array<{
    term: string;
    matchType?: 'contains' | 'exact' | 'regex';
    category?: string;
    severity?: 'block' | 'review' | 'warn';
  }>,
): Promise<number> {
  const batch = writeBatch(db);
  let added = 0;
  for (const item of items.slice(0, 100)) {
    const clean = sanitizeTextInput(item.term || '', 0).slice(0, 80);
    if (!clean) continue;
    const mt = item.matchType === 'exact' || item.matchType === 'regex' ? item.matchType : 'contains';
    if (mt === 'regex' && !isSafeRegex(clean)) continue;
    const id = makeDocId('bw');
    batch.set(doc(db, 'blocked_words', id), {
      term: clean,
      normalizedTerm: normalizeForModeration(clean).slice(0, 80) || clean,
      matchType: mt,
      category: item.category || 'profanity_severe',
      severity: item.severity === 'review' || item.severity === 'warn' ? item.severity : 'block',
      active: true,
      createdAt: serverTimestamp(),
    });
    added += 1;
  }
  if (added > 0) {
    await batch.commit();
    await writeAuditLog('bulk_import_words', 'blocked_word', `count=${added}`);
  }
  return added;
}

export async function adminDeleteBlockedWord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'blocked_words', id));
    await writeAuditLog('remove_blocked_word', 'blocked_word', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blocked_words/${id}`);
  }
}

export async function adminAddProtectedName(
  name: string,
  mode: 'block' | 'review',
): Promise<void> {
  const clean = sanitizeTextInput(name, 0).slice(0, 50);
  const norm = normalizeName(clean).slice(0, 60);
  if (clean.length < 2 || norm.length < 2) {
    throw new Error('الاسم المحمي يجب أن يكون بين حرفين و50 حرفاً');
  }
  const id = makeDocId('pn');
  await setDoc(doc(db, 'protected_names', id), {
    name: clean,
    normalizedName: norm,
    mode,
    active: true,
    createdAt: serverTimestamp(),
  });
  await writeAuditLog('add_protected_name', 'protected_name', clean);
}

export async function adminDeleteProtectedName(id: string): Promise<void> {
  await deleteDoc(doc(db, 'protected_names', id));
  await writeAuditLog('remove_protected_name', 'protected_name', id);
}

export async function adminAddBanHash(hash: string, reason: string): Promise<void> {
  const cleanHash = hash.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const cleanReason = sanitizeTextInput(reason || 'مخالفة إرشادات المجتمع', 0).slice(0, 200);
  if (cleanHash.length < 8) {
    throw new Error('صيغة التوقيع غير صالحة (8 أحرف فأكثر)');
  }
  try {
    await setDoc(doc(db, 'banned_hashes', cleanHash), {
      hash: cleanHash,
      reason: cleanReason,
      createdAt: serverTimestamp(),
    });
    await writeAuditLog('ban_hash', 'banned_hash', cleanHash);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `banned_hashes/${cleanHash}`);
  }
}

export async function adminDeleteBanHash(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'banned_hashes', id));
    await writeAuditLog('unban_hash', 'banned_hash', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `banned_hashes/${id}`);
  }
}

export async function adminExportData(format: 'csv' | 'json'): Promise<Blob> {
  try {
    const [msgSnap, repSnap] = await Promise.all([
      getDocs(query(collection(db, 'messages'), orderBy('createdAt', 'desc'), limit(500))),
      getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(500))),
    ]);

    const allMsgs = msgSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: tsToIso(d.data()['createdAt']),
    }));
    const allReps = repSnap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: tsToIso(d.data()['createdAt']),
    }));

    await writeAuditLog('export_data', 'system', format);

    if (format === 'csv') {
      const escapeCell = (val: unknown) =>
        `"${String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
      const header =
        'id,short_code,recipient_name,body,mood_tag,status,likes_count,replies_count,reports_count,created_at';
      const lines = allMsgs.map((m) =>
        [
          escapeCell(m.id),
          escapeCell((m as Record<string, unknown>)['shortCode']),
          escapeCell((m as Record<string, unknown>)['recipientName']),
          escapeCell((m as Record<string, unknown>)['body']),
          escapeCell((m as Record<string, unknown>)['moodTag']),
          escapeCell((m as Record<string, unknown>)['status']),
          Number((m as Record<string, unknown>)['likesCount'] ?? 0),
          Number((m as Record<string, unknown>)['repliesCount'] ?? 0),
          Number((m as Record<string, unknown>)['reportsCount'] ?? 0),
          escapeCell(m.createdAt),
        ].join(','),
      );
      return new Blob([`\uFEFF${header}\n${lines.join('\n')}`], {
        type: 'text/csv;charset=utf-8',
      });
    }

    return new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), messages: allMsgs, reports: allReps }, null, 2)],
      { type: 'application/json;charset=utf-8' },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'messages');
  }
}

// ============================================================================
// Pinned Messages (Dedicated homepage section, deduplicated from standard feed)
// ============================================================================

export async function fetchPinnedMessages(): Promise<PublicMessage[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'messages'),
        where('status', '==', 'published'),
        where('isPinned', '==', true),
        limit(20),
      ),
    );
    const nowMs = Date.now();
    const list = snap.docs
      .map((d) => docToPublicMessage(d.id, d.data() as Record<string, unknown>))
      .filter((m) => isMessageUnlocked(m, nowMs));

    list.sort((a, b) => {
      const orderDiff = (a.pinOrder ?? 0) - (b.pinOrder ?? 0);
      if (orderDiff !== 0) return orderDiff;
      const aTime = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
      const bTime = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
      return bTime - aTime;
    });
    return list;
  } catch {
    return [];
  }
}

// ============================================================================
// Live Online Visitors Presence (Ephemeral random tab UUID — ZERO PII / ZERO IP)
// ============================================================================

function getOrCreatePresenceTabId(): string {
  const key = 'hezma-presence-id';
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) return existing;
  } catch {
    // Ignore storage issues
  }
  const id = makeDocId('vp');
  try {
    window.sessionStorage.setItem(key, id);
  } catch {
    // Ignore storage issues
  }
  return id;
}

export function subscribeLivePresenceCount(
  onCount: (count: number) => void,
  options?: { trackSelf?: boolean },
): () => void {
  const trackSelf = options?.trackSelf ?? true;
  if (typeof window === 'undefined') return () => {};

  const sessionId = getOrCreatePresenceTabId();
  const selfRef = doc(db, 'presence', sessionId);
  let closed = false;
  let unsubSnap: (() => void) | null = null;
  let heartbeatTimer: number | null = null;

  const beat = async () => {
    if (closed || !trackSelf) return;
    if (document.visibilityState === 'hidden') return;
    try {
      await setDoc(selfRef, { lastSeen: serverTimestamp() });
    } catch {
      // Fail silently — never block UI for analytics
    }
  };

  const leave = () => {
    if (!trackSelf) return;
    deleteDoc(selfRef).catch(() => {
      // Ignore cleanup errors
    });
  };

  const attachListener = () => {
    if (unsubSnap || closed) return;
    try {
      const cutoff = Timestamp.fromMillis(Date.now() - 120_000);
      const q = query(collection(db, 'presence'), where('lastSeen', '>=', cutoff), limit(300));
      unsubSnap = onSnapshot(
        q,
        (snap) => {
          if (closed) return;
          const nowCutoff = Date.now() - 120_000;
          let active = 0;
          for (const d of snap.docs) {
            const ls = d.data()['lastSeen'];
            if (ls instanceof Timestamp && ls.toMillis() >= nowCutoff) {
              active += 1;
            }
          }
          onCount(Math.max(1, active));
        },
        () => {
          if (!closed) onCount(1);
        },
      );
    } catch {
      onCount(1);
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void beat();
    }
  };

  if (trackSelf) void beat();
  attachListener();

  heartbeatTimer = window.setInterval(() => {
    void beat();
  }, 45_000);

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', leave);

  return () => {
    closed = true;
    if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
    if (unsubSnap) unsubSnap();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', leave);
    leave();
  };
}

// ============================================================================
// Timed Admin Announcements
// ============================================================================

function docToAnnouncement(id: string, data: Record<string, unknown>): AnnouncementItem {
  const typeRaw = String(data['type'] ?? 'info') as AnnouncementType;
  const modeRaw = String(data['displayMode'] ?? 'banner') as AnnouncementDisplayMode;
  return {
    id,
    title: String(data['title'] ?? ''),
    body: String(data['body'] ?? ''),
    type: ['info', 'celebration', 'warning', 'urgent'].includes(typeRaw) ? typeRaw : 'info',
    displayMode: ['banner', 'floating_card', 'modal'].includes(modeRaw) ? modeRaw : 'banner',
    ctaLabel: typeof data['ctaLabel'] === 'string' && data['ctaLabel'].trim() ? data['ctaLabel'].trim() : null,
    ctaUrl: typeof data['ctaUrl'] === 'string' && data['ctaUrl'].trim() ? data['ctaUrl'].trim() : null,
    isActive: Boolean(data['isActive']),
    isDismissible: Boolean(data['isDismissible'] ?? true),
    startsAt: tsToIso(data['startsAt']),
    endsAt: tsToIso(data['endsAt']),
    priority: typeof data['priority'] === 'number' && Number.isFinite(data['priority']) ? data['priority'] : 0,
    createdAt: tsToIso(data['createdAt']),
    updatedAt: tsToIso(data['updatedAt']),
  };
}

export async function fetchActiveAnnouncements(): Promise<AnnouncementItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'announcements'), where('isActive', '==', true), limit(25)),
    );
    const nowMs = Date.now();
    const list = snap.docs
      .map((d) => docToAnnouncement(d.id, d.data() as Record<string, unknown>))
      .filter((a) => {
        const startMs = new Date(a.startsAt).getTime();
        const endMs = new Date(a.endsAt).getTime();
        return !Number.isNaN(startMs) && !Number.isNaN(endMs) && startMs <= nowMs && endMs > nowMs;
      });
    list.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    return list;
  } catch {
    return [];
  }
}

export async function fetchAdminAnnouncements(): Promise<AnnouncementItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'announcements'), orderBy('updatedAt', 'desc'), limit(100)),
    );
    return snap.docs.map((d) => docToAnnouncement(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'announcements');
  }
}

export interface SaveAnnouncementInput {
  id?: string;
  title: string;
  body: string;
  type: AnnouncementType;
  displayMode: AnnouncementDisplayMode;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  isActive: boolean;
  isDismissible: boolean;
  startsAtIso: string;
  endsAtIso: string;
  priority: number;
}

export async function adminSaveAnnouncement(input: SaveAnnouncementInput): Promise<string> {
  const title = sanitizeTextInput(input.title, 0).slice(0, 120);
  const body = sanitizeTextInput(input.body, 2).slice(0, 600);
  if (!title || !body) {
    throw new Error('اكتب عنوان الإعلان ونص الرسالة أول.');
  }

  const startsMs = new Date(input.startsAtIso).getTime();
  const endsMs = new Date(input.endsAtIso).getTime();
  if (Number.isNaN(startsMs) || Number.isNaN(endsMs)) {
    throw new Error('تاريخ البداية أو النهاية غير صالح.');
  }
  if (endsMs <= startsMs) {
    throw new Error('يجب أن يكون وقت انتهاء الإعلان بعد وقت البداية.');
  }

  const rawCtaLabel = sanitizeTextInput(input.ctaLabel ?? '', 0).slice(0, 60);
  const rawCtaUrl = (input.ctaUrl ?? '').trim();
  let safeCtaUrl: string | null = null;
  if (rawCtaUrl) {
    safeCtaUrl = normalizeSafeCtaUrl(rawCtaUrl);
    if (!safeCtaUrl) {
      throw new Error('رابط الزر يجب أن يبدأ بـ https:// أو يكون مساراً داخلياً يبدأ بـ /');
    }
  }

  const id = input.id?.trim() || makeDocId('ann');
  const ref = doc(db, 'announcements', id);
  const commonFields = {
    title,
    body,
    type: input.type,
    displayMode: input.displayMode,
    ctaLabel: rawCtaLabel || null,
    ctaUrl: safeCtaUrl,
    isActive: Boolean(input.isActive),
    isDismissible: Boolean(input.isDismissible),
    startsAt: Timestamp.fromMillis(startsMs),
    endsAt: Timestamp.fromMillis(endsMs),
    priority: Math.max(0, Math.min(100, Math.round(input.priority || 0))),
    createdBy: auth.currentUser?.uid ?? null,
    updatedAt: serverTimestamp(),
  };

  try {
    if (input.id?.trim()) {
      await updateDoc(ref, commonFields);
      await writeAuditLog('update_announcement', 'announcement', id);
    } else {
      await setDoc(ref, {
        ...commonFields,
        createdAt: serverTimestamp(),
      });
      await writeAuditLog('create_announcement', 'announcement', id);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `announcements/${id}`);
  }
}

export async function adminToggleAnnouncementActive(id: string, isActive: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'announcements', id), {
      isActive: Boolean(isActive),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(isActive ? 'activate_announcement' : 'pause_announcement', 'announcement', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `announcements/${id}`);
  }
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
    await writeAuditLog('delete_announcement', 'announcement', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

// ============================================================================
// Site Features Showcase (`site_features` collection + auto-merge fallback)
// ============================================================================

const VALID_FEATURE_CATEGORIES: FeatureCategory[] = [
  'messaging',
  'discovery',
  'privacy',
  'sharing',
  'experience',
];

const VALID_FEATURE_STATUSES: FeatureStatus[] = ['live', 'beta', 'coming_soon', 'hidden'];

function docToSiteFeature(id: string, data: Record<string, unknown>): SiteFeatureRecord {
  const catRaw = String(data['category'] ?? 'experience') as FeatureCategory;
  const statusRaw = String(data['status'] ?? 'live') as FeatureStatus;
  const sourceRaw = data['source'] === 'custom' ? 'custom' : 'system';
  return {
    id,
    slug: String(data['slug'] ?? id),
    titleAr: String(data['titleAr'] ?? ''),
    descriptionAr: String(data['descriptionAr'] ?? ''),
    category: VALID_FEATURE_CATEGORIES.includes(catRaw) ? catRaw : 'experience',
    iconName: String(data['iconName'] ?? 'Sparkles'),
    addedAt: String(data['addedAt'] ?? new Date().toISOString().slice(0, 10)),
    version: typeof data['version'] === 'string' && data['version'].trim() ? data['version'].trim() : null,
    status: VALID_FEATURE_STATUSES.includes(statusRaw) ? statusRaw : 'live',
    isFeatured: Boolean(data['isFeatured']),
    settingKey:
      typeof data['settingKey'] === 'string' && data['settingKey'].trim()
        ? data['settingKey'].trim()
        : null,
    ctaLabelAr:
      typeof data['ctaLabelAr'] === 'string' && data['ctaLabelAr'].trim()
        ? data['ctaLabelAr'].trim()
        : null,
    ctaHref:
      typeof data['ctaHref'] === 'string' && isSafeInternalFeatureHref(data['ctaHref'])
        ? data['ctaHref'].trim() || null
        : null,
    sortOrder:
      typeof data['sortOrder'] === 'number' && Number.isFinite(data['sortOrder'])
        ? Math.max(0, Math.min(10000, Math.round(data['sortOrder'])))
        : 100,
    source: sourceRaw,
    isCustomized: Boolean(data['isCustomized']),
    isVisible: data['isVisible'] !== false,
    createdAt: tsToIso(data['createdAt']),
    updatedAt: tsToIso(data['updatedAt']),
  };
}

/**
 * Fetches publicly visible features from Firestore and seamlessly merges any
 * newly shipped code registry entries not yet synced to Firestore.
 */
export async function fetchPublicSiteFeatures(): Promise<SiteFeatureRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'site_features'),
        where('isVisible', '==', true),
        where('status', 'in', ['live', 'beta', 'coming_soon']),
        limit(200),
      ),
    );
    const dbFeatures = snap.docs.map((d) =>
      docToSiteFeature(d.id, d.data() as Record<string, unknown>),
    );
    return mergeFeaturesWithRegistry(dbFeatures, FEATURES_REGISTRY, { includeHidden: false });
  } catch {
    // Graceful offline / rules-pending fallback directly from typed code registry
    return mergeFeaturesWithRegistry([], FEATURES_REGISTRY, { includeHidden: false });
  }
}

export async function fetchAdminSiteFeatures(): Promise<SiteFeatureRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'site_features'), limit(300)));
    const dbFeatures = snap.docs.map((d) =>
      docToSiteFeature(d.id, d.data() as Record<string, unknown>),
    );
    return mergeFeaturesWithRegistry(dbFeatures, FEATURES_REGISTRY, { includeHidden: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'site_features');
  }
}

export interface SaveSiteFeatureInput {
  slug: string;
  titleAr: string;
  descriptionAr: string;
  category: FeatureCategory;
  iconName: string;
  addedAt: string;
  version?: string | null;
  status: FeatureStatus;
  isFeatured: boolean;
  settingKey?: string | null;
  ctaLabelAr?: string | null;
  ctaHref?: string | null;
  sortOrder: number;
  source: 'system' | 'custom';
  isVisible: boolean;
  isExistingInDb?: boolean;
}

export async function adminSaveSiteFeature(input: SaveSiteFeatureInput): Promise<void> {
  const slug = input.slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (!slug || slug.length < 2) {
    throw new Error('المعرّف (slug) لازم يكون بحروف إنجليزية صغيرة وأرقام أو شرطات (حرفين أو أكثر).');
  }
  const titleAr = sanitizeTextInput(input.titleAr, 0).slice(0, 100);
  const descriptionAr = sanitizeTextInput(input.descriptionAr, 1).slice(0, 360);
  if (titleAr.length < 2 || descriptionAr.length < 5) {
    throw new Error('اكتب عنوان واضح ووصف قصير للميزة أول.');
  }

  const ctaHref = input.ctaHref?.trim() || null;
  if (ctaHref && !isSafeInternalFeatureHref(ctaHref)) {
    throw new Error('رابط الزر لازم يكون مسار داخلي يبدأ بـ / فقط (بدون روابط خارجية).');
  }

  const ref = doc(db, 'site_features', slug);
  const payload: Record<string, unknown> = {
    slug,
    titleAr,
    descriptionAr,
    category: VALID_FEATURE_CATEGORIES.includes(input.category) ? input.category : 'experience',
    iconName: (input.iconName || 'Sparkles').trim().slice(0, 40),
    addedAt: /^\d{4}-\d{2}-\d{2}$/.test(input.addedAt.trim())
      ? input.addedAt.trim()
      : new Date().toISOString().slice(0, 10),
    version: input.version?.trim() ? input.version.trim().slice(0, 24) : null,
    status: VALID_FEATURE_STATUSES.includes(input.status) ? input.status : 'live',
    isFeatured: Boolean(input.isFeatured),
    settingKey: input.settingKey?.trim() ? input.settingKey.trim().slice(0, 64) : null,
    ctaLabelAr: input.ctaLabelAr?.trim()
      ? sanitizeTextInput(input.ctaLabelAr, 0).slice(0, 48)
      : null,
    ctaHref,
    sortOrder: Math.max(0, Math.min(10000, Math.round(input.sortOrder || 100))),
    source: input.source === 'custom' ? 'custom' : 'system',
    isCustomized: input.source === 'system',
    isVisible: Boolean(input.isVisible),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
      await writeAuditLog('update_feature', 'site_feature', slug);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await writeAuditLog(
        input.source === 'custom' ? 'create_custom_feature' : 'customize_system_feature',
        'site_feature',
        slug,
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `site_features/${slug}`);
  }
}

export async function adminResetSystemFeature(slug: string): Promise<void> {
  const def = FEATURES_REGISTRY.find((f) => f.slug === slug);
  if (!def) {
    throw new Error('ما لقينا هالميزة في سجل الكود.');
  }
  const rec = registryEntryToRecord(def);
  const ref = doc(db, 'site_features', slug);
  const existingSnap = await getDoc(ref);
  const payload = {
    slug: rec.slug,
    titleAr: rec.titleAr,
    descriptionAr: rec.descriptionAr,
    category: rec.category,
    iconName: rec.iconName,
    addedAt: rec.addedAt,
    version: rec.version ?? null,
    status: rec.status,
    isFeatured: rec.isFeatured,
    settingKey: rec.settingKey ?? null,
    ctaLabelAr: rec.ctaLabelAr ?? null,
    ctaHref: rec.ctaHref ?? null,
    sortOrder: rec.sortOrder,
    source: 'system',
    isCustomized: false,
    isVisible: true,
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    await writeAuditLog('reset_system_feature', 'site_feature', slug);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `site_features/${slug}`);
  }
}

export async function adminDeleteSiteFeature(slug: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'site_features', slug));
    await writeAuditLog('delete_feature', 'site_feature', slug);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `site_features/${slug}`);
  }
}

/**
 * Idempotent non-destructive sync from `FEATURES_REGISTRY` into Firestore `site_features`.
 * Preserves customized system entries and admin-created custom features.
 */
export async function adminSyncFeaturesFromRegistry(): Promise<{
  createdCount: number;
  updatedCount: number;
  skippedCustomizedCount: number;
  unchangedCount: number;
}> {
  try {
    const snap = await getDocs(query(collection(db, 'site_features'), limit(300)));
    const existingRecords = snap.docs.map((d) =>
      docToSiteFeature(d.id, d.data() as Record<string, unknown>),
    );
    const diff = computeFeaturesSyncDiff(FEATURES_REGISTRY, existingRecords);
    const batch = writeBatch(db);

    for (const item of diff.toCreate) {
      batch.set(doc(db, 'site_features', item.slug), {
        slug: item.slug,
        titleAr: item.titleAr,
        descriptionAr: item.descriptionAr,
        category: item.category,
        iconName: item.iconName,
        addedAt: item.addedAt,
        version: item.version ?? null,
        status: item.status,
        isFeatured: item.isFeatured,
        settingKey: item.settingKey ?? null,
        ctaLabelAr: item.ctaLabelAr ?? null,
        ctaHref: item.ctaHref ?? null,
        sortOrder: item.sortOrder,
        source: 'system',
        isCustomized: false,
        isVisible: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const item of diff.toUpdate) {
      batch.update(doc(db, 'site_features', item.slug), {
        slug: item.slug,
        titleAr: item.titleAr,
        descriptionAr: item.descriptionAr,
        category: item.category,
        iconName: item.iconName,
        addedAt: item.addedAt,
        version: item.version ?? null,
        status: item.status,
        isFeatured: item.isFeatured,
        settingKey: item.settingKey ?? null,
        ctaLabelAr: item.ctaLabelAr ?? null,
        ctaHref: item.ctaHref ?? null,
        sortOrder: item.sortOrder,
        source: 'system',
        isCustomized: false,
        isVisible: item.isVisible,
        updatedAt: serverTimestamp(),
      });
    }

    if (diff.toCreate.length > 0 || diff.toUpdate.length > 0) {
      await batch.commit();
    }

    await writeAuditLog(
      'sync_features_registry',
      'site_feature',
      `created=${diff.toCreate.length},updated=${diff.toUpdate.length}`,
    );

    return {
      createdCount: diff.toCreate.length,
      updatedCount: diff.toUpdate.length,
      skippedCustomizedCount: diff.skippedCustomized.length,
      unchangedCount: diff.unchanged,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_features');
  }
}

