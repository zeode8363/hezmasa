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
  isValidShortCode,
  normalizeForModeration,
  normalizeName,
  type CardStyle,
} from '../shared/arabic.ts';
import {
  checkBlockedWords,
  detectPiiDoxxing,
  generateShortCodeBrowser,
  sanitizeTextInput,
  type BlockedWordRule,
} from '../shared/safety.ts';
import type { PublicMessage, PublicReply, SitePublicConfig } from '../types.ts';
import {
  getOrCreateClientActorId,
  isTargetReportedLocally,
  markTargetReportedLocally,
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

export interface AdminSettingsData {
  preModerationEnabled: boolean;
  autoHideReportThreshold: number;
  showTrendingNames: boolean;
  submissionsEnabled: boolean;
  maxMessageLength: number;
  maxReplyLength: number;
}

const DEFAULT_SETTINGS: AdminSettingsData = {
  preModerationEnabled: false,
  autoHideReportThreshold: 5,
  showTrendingNames: true,
  submissionsEnabled: true,
  maxMessageLength: 600,
  maxReplyLength: 400,
};

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function docToPublicMessage(id: string, data: Record<string, unknown>): PublicMessage {
  return {
    id,
    shortCode: String(data['shortCode'] ?? id),
    recipientName: String(data['recipientName'] ?? ''),
    body: String(data['body'] ?? ''),
    cardStyle: String(data['cardStyle'] ?? 'default'),
    isPinned: Boolean(data['isPinned']),
    likesCount: Number(data['likesCount'] ?? 0),
    repliesCount: Number(data['repliesCount'] ?? 0),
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

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export async function getSiteSettingsData(): Promise<AdminSettingsData> {
  const path = 'site_settings/public';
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
    };
  } catch (error) {
    // Fallback cleanly to defaults if offline or unavailable on initial load
    console.warn('Using default site settings fallback:', error);
    return { ...DEFAULT_SETTINGS };
  }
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
      // Ignore race condition if another tab created sentinel
    }
    return;
  }

  const samples = [
    {
      shortCode: 'h7K9pM',
      recipientName: 'أحمد العتيبي',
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
      body: 'أتمنى أن تبتسمي اليوم وأنتِ تقرئين هذه السطور. القهوة الصباحية التي أعددتِها لنا قبل الاجتماع أنقذت مزاجنا جميعاً.',
      cardStyle: 'classic' as CardStyle,
      replies: ['اللهم أسعد قلبها أينما كانت.'],
    },
    {
      shortCode: 'm9Q3wZ',
      recipientName: 'نورة القحطاني',
      body: 'ما زلت أحتفظ بنصيحتكِ يوم التخرج: «لا تستعجلي نضج الثمار، الأهم أن تسقي جذوركِ بصبر». لقد صدقتِ في كل حرف.',
      cardStyle: 'dark' as CardStyle,
      replies: ['عبارة تستحق أن تُكتب بماء الذهب.'],
    },
    {
      shortCode: 'k5T2bY',
      recipientName: 'عبدالله',
      body: 'أعتذر عن سوء الفهم الذي حدث بيننا العام الماضي. لم أجد الشجاعة لقولها وجهاً لوجه، لكنني ممتن لكل لحظة أخوة جمعتنا.',
      cardStyle: 'default' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'p6W8cD',
      recipientName: 'ليان',
      body: 'تصاميمكِ الأخيرة تحمل روحاً دافئة وتفاصيل متقنة. استمري، صوتكِ الإبداعي سيصل بعيداً بإذن الله.',
      cardStyle: 'classic' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'r3F7gN',
      recipientName: 'Khalid',
      body: 'Your calm presence during the product launch kept everyone steady. Thank you for always backing up the team.',
      cardStyle: 'default' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'v8J4sP',
      recipientName: 'ريم الشمري',
      body: 'الكتاب الذي أهديتِني إياه صار رفيق مسائي كل يوم. أشكركِ على ذوقكِ الرفيع.',
      cardStyle: 'default' as CardStyle,
      replies: [],
    },
    {
      shortCode: 'z2M6hQ',
      recipientName: 'فيصل',
      body: 'لا تنسَ أن تمنح نفسك استراحة تستحقها بعد هذا التعب الطويل. صحتك وهدوء بالك أولاً.',
      cardStyle: 'dark' as CardStyle,
      replies: [],
    },
  ];

  // Batch 1: seed sentinel + 8 editorial messages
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

  // Sequential atomic batches for sample replies (each satisfies +1 repliesCount invariant)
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

export async function fetchPublicMessages(params: {
  sort: 'latest' | 'popular';
  queryText: string;
  offset?: number;
  pageSize?: number;
  showTrendingNames?: boolean;
}): Promise<{
  messages: PublicMessage[];
  hasMore: boolean;
  trendingNames: Array<{ name: string; count: number }>;
}> {
  await ensureInitialSeedOnce();

  const pageSize = params.pageSize ?? 18;
  const offset = params.offset ?? 0;
  const rawQ = params.queryText.trim();
  const normalizedQuery = rawQ ? normalizeName(rawQ) : '';

  if (rawQ && !normalizedQuery) {
    return { messages: [], hasMore: false, trendingNames: [] };
  }

  const path = 'messages';
  let rawDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    // Uses single equality filter `status == 'published'` + bounded limit so no composite index is required
    const snap = await getDocs(
      query(collection(db, path), where('status', '==', 'published'), limit(100)),
    );
    rawDocs = snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  // HARD ENFORCEMENT: Public search strictly matches ONLY recipientNameNormalized (NEVER body!)
  let filtered = rawDocs;
  if (normalizedQuery) {
    filtered = rawDocs.filter((item) => {
      const recNorm = String(item.data['recipientNameNormalized'] ?? '');
      return recNorm.includes(normalizedQuery);
    });
  }

  const mapped = filtered.map((item) => docToPublicMessage(item.id, item.data));

  mapped.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (params.sort === 'popular' && b.likesCount !== a.likesCount) {
      return b.likesCount - a.likesCount;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const sliced = mapped.slice(offset, offset + pageSize);
  const hasMore = mapped.length > offset + pageSize;

  let trendingNames: Array<{ name: string; count: number }> = [];
  if (params.showTrendingNames && !normalizedQuery && offset === 0) {
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const counts = new Map<string, { name: string; count: number }>();
    for (const item of rawDocs) {
      const createdMs = new Date(tsToIso(item.data['createdAt'])).getTime();
      if (createdMs < cutoff) continue;
      const norm = String(item.data['recipientNameNormalized'] ?? '');
      const display = String(item.data['recipientName'] ?? '');
      if (!norm || !display) continue;
      const prev = counts.get(norm);
      if (prev) prev.count += 1;
      else counts.set(norm, { name: display, count: 1 });
    }
    trendingNames = Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }

  return { messages: sliced, hasMore, trendingNames };
}

export async function fetchSingleMessageByCode(shortCode: string): Promise<{
  message: PublicMessage | null;
  replies: PublicReply[];
}> {
  if (!isValidShortCode(shortCode)) {
    return { message: null, replies: [] };
  }

  const msgPath = `messages/${shortCode}`;
  let msgSnap;
  try {
    msgSnap = await getDoc(doc(db, 'messages', shortCode));
  } catch (error) {
    // Permission denied means status != published (hidden / under_review / pending / deleted)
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

  return {
    message: docToPublicMessage(msgSnap.id, msgData),
    replies: repliesList,
  };
}

async function fetchActiveBlockedWords(): Promise<BlockedWordRule[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'blocked_words'), where('active', '==', true), limit(100)),
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        term: String(data['term'] ?? ''),
        normalizedTerm: String(data['normalizedTerm'] ?? ''),
        matchType: String(data['matchType'] ?? 'contains'),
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
      throw new Error(json.error || 'تعذر إتمام التحقق الأمني');
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }
}

export async function createPublicMessage(input: {
  recipientName: string;
  body: string;
  cardStyle: CardStyle;
  website: string;
  startedAt: number;
  turnstileToken: string;
}): Promise<{ message: PublicMessage; pendingReview: boolean }> {
  if (input.website && input.website.trim().length > 0) {
    throw new Error('تعذر إرسال الرسالة');
  }
  if (Date.now() - input.startedAt < 1000) {
    throw new Error('يرجى التمهل قليلاً قبل الإرسال');
  }

  const settings = await getSiteSettingsData();
  if (!settings.submissionsEnabled) {
    throw new Error('تم إيقاف استقبال الرسائل الجديدة مؤقتاً');
  }

  const cleanName = sanitizeTextInput(input.recipientName, 0);
  const cleanBody = sanitizeTextInput(input.body, 2);
  const normalizedName = normalizeName(cleanName);

  if (cleanName.length < 2 || cleanName.length > 50 || normalizedName.length < 2) {
    throw new Error('اسم المستلم يجب أن يكون بين حرفين و50 حرفاً');
  }
  const maxBodyLen = Math.min(1200, settings.maxMessageLength);
  if (cleanBody.length < 5 || cleanBody.length > maxBodyLen) {
    throw new Error(`نص الرسالة يجب أن يكون بين 5 و${maxBodyLen} حرفاً`);
  }

  const piiName = detectPiiDoxxing(cleanName);
  const piiBody = detectPiiDoxxing(cleanBody);
  if (piiName.flagged || piiBody.flagged) {
    const reasons = Array.from(new Set([...piiName.reasons, ...piiBody.reasons]));
    throw new Error(`لحماية الخصوصية، لا يُسمح بتضمين: ${reasons.join('، ')}`);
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

  const wordRules = await fetchActiveBlockedWords();
  if (
    checkBlockedWords(cleanName, wordRules).blocked ||
    checkBlockedWords(cleanBody, wordRules).blocked
  ) {
    throw new Error('تحتوي الرسالة على عبارات مخالفة لإرشادات المجتمع');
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
      // Permission denied means a hidden/deleted doc already occupies this shortCode -> retry
      continue;
    }
  }
  if (!shortCode) {
    throw new Error('تعذر توليد رابط فريد للرسالة');
  }

  const status = settings.preModerationEnabled ? 'pending' : 'published';
  const payload = {
    shortCode,
    recipientName: cleanName,
    recipientNameNormalized: normalizedName.slice(0, 60),
    searchPrefixes: buildNameSearchTokens(cleanName, 25),
    body: cleanBody,
    cardStyle: input.cardStyle,
    status,
    isPinned: false,
    likesCount: 0,
    repliesCount: 0,
    reportsCount: 0,
    senderToken: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const docPath = `messages/${shortCode}`;
  try {
    await setDoc(doc(db, 'messages', shortCode), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  return {
    message: {
      id: shortCode,
      shortCode,
      recipientName: cleanName,
      body: cleanBody,
      cardStyle: input.cardStyle,
      isPinned: false,
      likesCount: 0,
      repliesCount: 0,
      createdAt: new Date().toISOString(),
    },
    pendingReview: status === 'pending',
  };
}

export async function createPublicReply(input: {
  shortCode: string;
  body: string;
  website: string;
  startedAt: number;
  turnstileToken: string;
}): Promise<{ reply: PublicReply; pendingReview: boolean }> {
  if (input.website && input.website.trim().length > 0) {
    throw new Error('تعذر إرسال الرد');
  }
  if (Date.now() - input.startedAt < 900) {
    throw new Error('يرجى التمهل قليلاً قبل الإرسال');
  }

  const settings = await getSiteSettingsData();
  if (!settings.submissionsEnabled) {
    throw new Error('تم إيقاف الردود الجديدة مؤقتاً');
  }

  const cleanBody = sanitizeTextInput(input.body, 2);
  const maxLen = Math.min(600, settings.maxReplyLength);
  if (cleanBody.length < 2 || cleanBody.length > maxLen) {
    throw new Error(`الرد يجب أن يكون بين حرفين و${maxLen} حرفاً`);
  }

  const pii = detectPiiDoxxing(cleanBody);
  if (pii.flagged) {
    throw new Error(`لحماية الخصوصية، لا يُسمح بتضمين: ${pii.reasons.join('، ')}`);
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
  if (checkBlockedWords(cleanBody, wordRules).blocked) {
    throw new Error('يحتوي الرد على عبارات مخالفة لإرشادات المجتمع');
  }

  const parentRef = doc(db, 'messages', input.shortCode);
  const parentSnap = await getDoc(parentRef);
  if (!parentSnap.exists() || parentSnap.data()['status'] !== 'published') {
    throw new Error('الرسالة غير موجودة أو غير متاحة');
  }

  const status = settings.preModerationEnabled ? 'pending' : 'published';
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
      throw new Error('العنصر غير موجود');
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
    throw new Error('المحتوى غير متاح للإبلاغ');
  }

  const nextReports = Number(targetSnap.data()['reportsCount'] ?? 0) + 1;
  const shouldHide = nextReports >= settings.autoHideReportThreshold;
  const cleanNote = input.note ? sanitizeTextInput(input.note, 1).slice(0, 240) : '';

  try {
    const batch = writeBatch(db);
    const reportPayload: Record<string, unknown> = {
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      status: 'open',
      createdAt: serverTimestamp(),
    };
    if (cleanNote) {
      reportPayload['note'] = cleanNote;
    }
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
    // Permission denied on duplicate report ID creation because update is admin-only
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      markTargetReportedLocally(input.targetType, input.targetId);
      return { alreadyReported: true, autoHidden: false };
    }
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

// --- Admin Operations (Requires Authenticated Google Admin + TOTP Session) ---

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
        ? query(collection(db, 'messages'), where('status', '==', statusFilter), limit(100))
        : query(collection(db, 'messages'), orderBy('createdAt', 'desc'), limit(100));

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
    cardStyle: string;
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
    if (typeof updates.status === 'string') payload['status'] = updates.status;
    if (typeof updates.isPinned === 'boolean') payload['isPinned'] = updates.isPinned;
    if (typeof updates.cardStyle === 'string') payload['cardStyle'] = updates.cardStyle;

    await updateDoc(doc(db, 'messages', id), payload);
    await writeAuditLog('edit_message', 'message', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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
  blockedWords: Array<{ id: string; term: string; matchType: string }>;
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
    const [settings, wordsSnap, bansSnap, logsSnap] = await Promise.all([
      getSiteSettingsData(),
      getDocs(query(collection(db, 'blocked_words'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'banned_hashes'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'admin_audit_logs'), orderBy('createdAt', 'desc'), limit(100))),
    ]);

    return {
      settings,
      blockedWords: wordsSnap.docs.map((d) => ({
        id: d.id,
        term: String(d.data()['term'] ?? ''),
        matchType: String(d.data()['matchType'] ?? 'contains'),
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
  try {
    await setDoc(doc(db, 'site_settings', 'public'), {
      preModerationEnabled: Boolean(next.preModerationEnabled),
      autoHideReportThreshold: Math.max(1, Math.min(50, Math.round(next.autoHideReportThreshold))),
      showTrendingNames: Boolean(next.showTrendingNames),
      submissionsEnabled: Boolean(next.submissionsEnabled),
      maxMessageLength: Math.max(100, Math.min(1200, Math.round(next.maxMessageLength))),
      maxReplyLength: Math.max(50, Math.min(600, Math.round(next.maxReplyLength))),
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
): Promise<void> {
  const clean = sanitizeTextInput(term, 0).slice(0, 80);
  if (!clean) throw new Error('يرجى إدخال الكلمة المحظورة');
  const id = makeDocId('bw');
  try {
    await setDoc(doc(db, 'blocked_words', id), {
      term: clean,
      normalizedTerm: normalizeForModeration(clean).slice(0, 80) || clean,
      matchType,
      active: true,
      createdAt: serverTimestamp(),
    });
    await writeAuditLog('add_blocked_word', 'blocked_word', clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `blocked_words/${id}`);
  }
}

export async function adminDeleteBlockedWord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'blocked_words', id));
    await writeAuditLog('remove_blocked_word', 'blocked_word', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blocked_words/${id}`);
  }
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
        'id,short_code,recipient_name,body,status,likes_count,replies_count,reports_count,created_at';
      const lines = allMsgs.map((m) =>
        [
          escapeCell(m.id),
          escapeCell((m as Record<string, unknown>)['shortCode']),
          escapeCell((m as Record<string, unknown>)['recipientName']),
          escapeCell((m as Record<string, unknown>)['body']),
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
