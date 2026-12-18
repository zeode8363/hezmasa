import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  KeyRound,
  Lock,
  LogOut,
  Megaphone,
  Pin,
  RotateCcw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  adminAddBanHash,
  adminAddBlockedWord,
  adminAddProtectedName,
  adminBulkActionMessages,
  adminBulkImportBlockedWords,
  adminDeleteBanHash,
  adminDeleteBlockedWord,
  adminDeleteProtectedName,
  adminDeleteReply,
  adminExportData,
  adminResolveReport,
  adminRestoreMessage,
  adminSaveSiteSettings,
  adminUpdateMessage,
  adminWipeAllMessages,
  fetchAdminAnalytics,
  fetchAdminMessagesAndReplies,
  fetchAdminModerationData,
  fetchAdminReports,
  getAdminTotpDoc,
  saveAdminTotpDoc,
  subscribeLivePresenceCount,
  type AdminBlockedWordRow,
  type AdminMessageRow,
  type AdminReplyRow,
  type AdminReportRow,
  type AdminSettingsData,
  type ProtectedNameRow,
} from '../lib/firestore-service.ts';
import {
  adminFetch,
  auth,
  completeGoogleRedirect,
  logOut,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from '../lib/firebase.ts';
import {
  MODERATION_CATEGORIES,
  REPORT_REASONS,
  formatRelativeArabic,
} from '../shared/arabic.ts';
import { evaluateContentSafety, type SafetyEvaluationResult } from '../shared/safety.ts';
import { BrandLoader } from './BrandLoader.tsx';
import { HezmaLogo } from './HezmaLogo.tsx';
import { LegalPages } from './LegalPages.tsx';
import { useToast } from './Toast.tsx';
import { AdminAnnouncementsTab } from './admin/AdminAnnouncementsTab.tsx';
import { AdminFeaturesTab } from './admin/AdminFeaturesTab.tsx';
import { AdminSocialTab } from './admin/AdminSocialTab.tsx';

const WIPE_CONFIRM_PHRASE = 'حذف جميع الرسائل نهائياً';

function getReportReasonLabel(reason: string): string {
  return REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

function getCategoryLabel(cat: string): string {
  return MODERATION_CATEGORIES.find((c) => c.value === cat)?.label ?? cat;
}

export function AdminDashboard({
  slug,
  onBackHome,
}: {
  slug: string;
  onBackHome: () => void;
}) {
  const { showToast } = useToast();
  const [routeAllowed, setRouteAllowed] = useState<boolean | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Admin session & TOTP 2FA state (kept in JS memory only)
  const [adminSession, setAdminSession] = useState<{
    email: string;
    role: string;
    totpEnabled: boolean;
    totpVerified: boolean;
    totpSecretEncrypted: string | null;
  } | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [totpSessionToken, setTotpSessionToken] = useState<string | null>(null);
  const [totpSetupInfo, setTotpSetupInfo] = useState<{
    secret: string;
    encryptedSecret: string;
    otpauthUri: string;
  } | null>(null);
  const [totpCodeInput, setTotpCodeInput] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);

  // Dashboard tabs
  const [activeTab, setActiveTab] = useState<
    | 'overview'
    | 'messages'
    | 'reports'
    | 'announcements'
    | 'features'
    | 'social'
    | 'moderation'
    | 'export'
  >('overview');
  const [liveOnlineCount, setLiveOnlineCount] = useState<number>(1);

  // Data state
  const [analytics, setAnalytics] = useState<{
    totalMessages: number;
    totalReplies: number;
    pendingReviewCount: number;
    openReportsCount: number;
    todayMessagesCount: number;
    dailyTrend: Array<{ day: string; count: number }>;
  } | null>(null);

  const [msgList, setMsgList] = useState<AdminMessageRow[]>([]);
  const [replyList, setReplyList] = useState<AdminReplyRow[]>([]);
  const [msgSearch, setMsgSearch] = useState('');
  const [msgStatusFilter, setMsgStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingMsg, setEditingMsg] = useState<AdminMessageRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editBody, setEditBody] = useState('');
  const [pinningMsg, setPinningMsg] = useState<AdminMessageRow | null>(null);
  const [pinLabelDraft, setPinLabelDraft] = useState('رسالة مثبتة');
  const [pinOrderDraft, setPinOrderDraft] = useState(0);

  const [reportsData, setReportsData] = useState<{
    reports: AdminReportRow[];
    targetMessages: AdminMessageRow[];
    targetReplies: AdminReplyRow[];
  }>({ reports: [], targetMessages: [], targetReplies: [] });

  const [modData, setModData] = useState<{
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
  } | null>(null);

  // Settings local draft for text inputs so typing doesn't hammer Firestore on every keystroke
  const [bannerTextDraft, setBannerTextDraft] = useState('');
  const [announcementTextDraft, setAnnouncementTextDraft] = useState('');

  // Blocked words studio state
  const [newWordTerm, setNewWordTerm] = useState('');
  const [newWordMatchType, setNewWordMatchType] = useState<'contains' | 'exact' | 'regex'>(
    'contains',
  );
  const [newWordCategory, setNewWordCategory] = useState<string>('profanity_severe');
  const [newWordSeverity, setNewWordSeverity] = useState<'block' | 'review' | 'warn'>('block');
  const [bulkWordsText, setBulkWordsText] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Live Sandbox Tester state
  const [sandboxText, setSandboxText] = useState('');
  const [sandboxResult, setSandboxResult] = useState<SafetyEvaluationResult | null>(null);

  // Protected names state
  const [newProtectedName, setNewProtectedName] = useState('');
  const [newProtectedMode, setNewProtectedMode] = useState<'review' | 'block'>('review');

  // Banned hashes state
  const [newBanHash, setNewBanHash] = useState('');
  const [newBanReason, setNewBanReason] = useState('');

  // Danger Zone wipe state
  const [wipeBackupDone, setWipeBackupDone] = useState(false);
  const [wipePhrase, setWipePhrase] = useState('');
  const [wipeTotpCode, setWipeTotpCode] = useState('');
  const [wipeBusy, setWipeBusy] = useState(false);

  // 1. Verify admin slug against backend
  useEffect(() => {
    fetch(`/api/admin/route-check/${encodeURIComponent(slug)}`)
      .then((res) => {
        const isJson = res.headers.get('content-type')?.includes('application/json');
        if (isJson) {
          setRouteAllowed(res.ok);
        } else {
          const fallbackSlug =
            (import.meta as { env?: Record<string, string | undefined> }).env?.[
              'VITE_ADMIN_ROUTE_SLUG'
            ]?.trim() || 'ops-hezma';
          setRouteAllowed(slug === fallbackSlug);
        }
      })
      .catch(() => setRouteAllowed(false));
  }, [slug]);

  const formatAuthErrorMessage = useCallback((err: unknown): string => {
    const code = (err as { code?: string })?.code ?? '';
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const isIframe = typeof window !== 'undefined' && window.self !== window.top;

    if (code === 'auth/unauthorized-domain') {
      return `النطاق الحالي (${host}) غير مضاف في النطاقات المصرح بها (Authorized domains) داخل إعدادات Authentication في Firebase.`;
    }
    if (code === 'auth/popup-blocked') {
      return isIframe
        ? 'تم حظر النافذة المنبثقة داخل إطار المعاينة. افتح صفحة الإدارة في نافذة جديدة أو اسمح بالنوافذ المنبثقة.'
        : 'تم حظر النافذة المنبثقة من المتصفح. اسمح بالنوافذ المنبثقة أو استخدم خيار إعادة التوجيه أدناه.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'انقفلت نافذة تسجيل الدخول قبل ما تكمل، جرّب مرة ثانية.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'تسجيل الدخول بحساب Google مو مفعّل حالياً في Firebase Console.';
    }
    if (code === 'auth/network-request-failed') {
      return 'ما قدرنا نوصل لخوادم Google، تأكد من اتصال الإنترنت عندك.';
    }
    const suffix = code ? ` (${code})` : '';
    return isIframe
      ? `ما قدرنا نسجّل دخول داخل إطار المعاينة${suffix}. جرّب تفتح الصفحة في تبويب لحالها أو اسمح بالنوافذ المنبثقة.`
      : `ما قدرنا نسجّل دخول بحساب Google${suffix}.`;
  }, []);

  // 2. Listen to Firebase Auth state & resolve any redirect flow
  useEffect(() => {
    completeGoogleRedirect().catch((err) => {
      const code = (err as { code?: string })?.code ?? '';
      if (code && code !== 'auth/no-auth-event') {
        setAuthError(formatAuthErrorMessage(err));
      }
    });

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        setAuthError(null);
      } else {
        setAdminSession(null);
        setTotpSessionToken(null);
      }
    });
    return () => unsub();
  }, [formatAuthErrorMessage]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
      setAuthLoading(false);
    }
  };

  // 3. Load admin session status & Firestore encrypted TOTP record
  const checkAdminSession = useCallback(async () => {
    if (!firebaseUser) return;
    setSessionError(null);
    try {
      const res = await adminFetch('/api/admin/session', {}, totpSessionToken);
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (!isJson) {
        setSessionError(
          `خادم التحقق الإداري لم يُرجع استجابة صالحة (HTTP ${res.status}). تأكد من نشر مجلد api/ على Vercel وتفعيل Serverless Functions.`,
        );
        setAdminSession(null);
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setSessionError(json.error || `غير مصرح لك بالوصول إلى لوحة الإدارة (HTTP ${res.status})`);
        setAdminSession(null);
        return;
      }
      try {
        const totpDoc = await getAdminTotpDoc(firebaseUser.uid);
        setAdminSession({
          email: json.email,
          role: json.role,
          totpEnabled: totpDoc.totpEnabled,
          totpVerified: Boolean(json.totpVerified) && totpDoc.totpEnabled,
          totpSecretEncrypted: totpDoc.totpSecretEncrypted,
        });
      } catch (fsErr) {
        const msg = fsErr instanceof Error ? fsErr.message : String(fsErr);
        setSessionError(`تعذر قراءة بيانات التحقق الثنائي من Firestore: ${msg}`);
        setAdminSession(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setSessionError(
        msg ? `تعذر التحقق من صلاحيات الإدارة: ${msg}` : 'تعذر التحقق من صلاحيات الإدارة',
      );
    }
  }, [firebaseUser, totpSessionToken]);

  useEffect(() => {
    if (routeAllowed && firebaseUser) {
      checkAdminSession();
    }
  }, [routeAllowed, firebaseUser, checkAdminSession]);

  const handleInitTotpSetup = async () => {
    if (!firebaseUser) return;
    setTotpBusy(true);
    try {
      const res = await adminFetch('/api/admin/totp/setup', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'تعذر تهيئة المصادقة الثنائية', 'error');
        return;
      }
      await saveAdminTotpDoc(firebaseUser.uid, json.encryptedSecret, false);
      setAdminSession((prev) =>
        prev ? { ...prev, totpSecretEncrypted: json.encryptedSecret } : prev,
      );
      setTotpSetupInfo(json);
    } finally {
      setTotpBusy(false);
    }
  };

  const handleVerifyTotp = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const encryptedSecret = totpSetupInfo?.encryptedSecret ?? adminSession?.totpSecretEncrypted;
    if (!encryptedSecret) {
      showToast('فعّل المصادقة الثنائية أول', 'error');
      return;
    }
    setTotpBusy(true);
    try {
      const res = await adminFetch('/api/admin/totp/verify', {
        method: 'POST',
        body: JSON.stringify({ code: totpCodeInput, encryptedSecret }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'رمز التحقق غير صحيح', 'error');
        return;
      }
      if (!adminSession?.totpEnabled) {
        await saveAdminTotpDoc(firebaseUser.uid, encryptedSecret, true);
        setAdminSession((prev) => (prev ? { ...prev, totpEnabled: true } : prev));
      }
      setTotpSessionToken(json.totpSessionToken);
      setTotpCodeInput('');
      setTotpSetupInfo(null);
      showToast('تم تفعيل وتوثيق جلسة الإدارة بنجاح');
    } finally {
      setTotpBusy(false);
    }
  };

  // Fetch tab data directly from Firestore
  const loadOverview = useCallback(async () => {
    if (!totpSessionToken) return;
    const data = await fetchAdminAnalytics();
    setAnalytics(data);
  }, [totpSessionToken]);

  const loadMessages = useCallback(async () => {
    if (!totpSessionToken) return;
    const isPinnedFilter = msgStatusFilter === 'pinned';
    const data = await fetchAdminMessagesAndReplies(
      msgSearch,
      isPinnedFilter ? 'published' : msgStatusFilter,
    );
    setMsgList(isPinnedFilter ? data.messages.filter((m) => m.isPinned) : data.messages);
    setReplyList(data.replies);
  }, [totpSessionToken, msgSearch, msgStatusFilter]);

  const loadReports = useCallback(async () => {
    if (!totpSessionToken) return;
    const data = await fetchAdminReports();
    setReportsData(data);
  }, [totpSessionToken]);

  const loadModeration = useCallback(async () => {
    if (!totpSessionToken) return;
    const data = await fetchAdminModerationData();
    setModData(data);
    setBannerTextDraft(data.settings.bannerText);
    setAnnouncementTextDraft(data.settings.announcementText);
  }, [totpSessionToken]);

  useEffect(() => {
    if (!totpSessionToken) return;
    if (activeTab === 'overview') loadOverview();
    if (activeTab === 'messages') loadMessages();
    if (activeTab === 'reports') loadReports();
    if (activeTab === 'moderation' || activeTab === 'social' || activeTab === 'export') {
      loadModeration();
    }
  }, [activeTab, totpSessionToken, loadOverview, loadMessages, loadReports, loadModeration]);

  useEffect(() => {
    if (!totpSessionToken || activeTab !== 'overview') return;
    return subscribeLivePresenceCount(setLiveOnlineCount, { trackSelf: false });
  }, [totpSessionToken, activeTab]);

  if (routeAllowed === null) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 flex flex-col items-center gap-3">
        <BrandLoader size="md" label="لحظة.. نتأكد من الصلاحية..." />
      </div>
    );
  }

  if (!routeAllowed) {
    return <LegalPages page="404" onBack={onBackHome} onOpenCompose={onBackHome} />;
  }

  if (!authReady) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 flex flex-col items-center gap-3">
        <BrandLoader size="md" label="نجهّز تسجيل الدخول..." />
      </div>
    );
  }

  // Gate 1: Google Sign-In
  if (!firebaseUser) {
    const isIframe = typeof window !== 'undefined' && window.self !== window.top;
    return (
      <div className="max-w-md mx-auto px-4 py-20">
        <div className="rounded-3xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-7 text-center space-y-5 shadow-sm">
          <div className="flex justify-center">
            <HezmaLogo size="sm" />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#EDE8D0] dark:bg-[#2A151A] text-[#791C2E] dark:text-[#C42348] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-[#36171D] dark:text-[#F8F6EF]">
              لوحة إدارة حزمة
            </h1>
            <p className="text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
              الوصول مقصور على مالك المنصة مع التحقق الثنائي الإلزامي (2FA).
            </p>
          </div>
          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-[#2A151A] p-3.5 text-xs text-red-800 dark:text-red-200 text-start leading-relaxed"
            >
              {authError}
            </div>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={authLoading}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[46px] rounded-xl bg-[#C42348] hover:bg-[#A61C3B] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              {authLoading ? 'نفتح نافذة Google...' : 'تسجيل الدخول بحساب Google'}
            </button>
            {authError && !isIframe && (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleRedirectSignIn}
                className="w-full min-h-[44px] rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold text-[#36171D] dark:text-[#F8F6EF] hover:bg-[#EDE8D0]/50 dark:hover:bg-[#2A151A] cursor-pointer"
              >
                تسجيل الدخول عبر إعادة التوجيه (بديل)
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (sessionError) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-[#2A151A] p-6 space-y-3">
          <p className="text-sm font-semibold text-red-800 dark:text-red-200">{sessionError}</p>
          <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">{firebaseUser.email}</p>
          <button
            type="button"
            onClick={() => logOut()}
            className="min-h-[44px] px-5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold cursor-pointer"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  // Gate 2: Mandatory TOTP 2FA Verification
  if (!adminSession || !totpSessionToken) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-3xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-7 space-y-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-[#791C2E] dark:text-[#C42348]" />
              <h1 className="text-lg font-bold text-[#36171D] dark:text-[#F8F6EF]">
                التحقق الثنائي (TOTP 2FA)
              </h1>
            </div>
            <button
              type="button"
              onClick={() => logOut()}
              className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] hover:text-red-600 cursor-pointer min-h-[36px] px-2"
            >
              خروج
            </button>
          </div>

          <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
            الحساب: <span dir="ltr">{adminSession?.email ?? firebaseUser.email}</span>
          </p>

          {adminSession && !adminSession.totpEnabled && !totpSetupInfo && (
            <div className="space-y-3">
              <p className="text-sm text-[#36171D] dark:text-[#F8F6EF]">
                لحماية لوحة الإدارة، يجب ربط تطبيق المصادقة (Google Authenticator أو Apple Passwords)
                أولاً.
              </p>
              <button
                type="button"
                disabled={totpBusy}
                onClick={handleInitTotpSetup}
                className="w-full min-h-[44px] rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-semibold cursor-pointer"
              >
                إنشاء مفتاح المصادقة الثنائية
              </button>
            </div>
          )}

          {totpSetupInfo && (
            <div className="rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] p-4 space-y-3">
              <p className="text-xs font-semibold">أضف هذا المفتاح في تطبيق المصادقة:</p>
              <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#22191B] p-2.5 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B]">
                <code dir="ltr" className="text-xs font-mono break-all select-all">
                  {totpSetupInfo.secret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(totpSetupInfo.secret);
                    showToast('انتسخ مفتاح 2FA ✓');
                  }}
                  aria-label="نسخ مفتاح 2FA"
                  className="p-2 text-[#791C2E] dark:text-[#C42348] cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {(adminSession?.totpEnabled || totpSetupInfo) && (
            <form onSubmit={handleVerifyTotp} className="space-y-3">
              <label htmlFor="totp-code" className="block text-xs font-semibold">
                أدخل الرمز المكون من 6 أرقام
              </label>
              <input
                id="totp-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                dir="ltr"
                value={totpCodeInput}
                onChange={(e) => setTotpCodeInput(e.target.value)}
                placeholder="000000"
                className="w-full min-h-[46px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-center font-mono text-lg tracking-widest focus:outline-none focus:border-[#C42348]"
              />
              <button
                type="submit"
                disabled={totpBusy}
                className="w-full min-h-[44px] rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-semibold cursor-pointer"
              >
                {totpBusy ? 'نتأكد من الرمز...' : 'تأكيد الدخول'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Admin Helper Actions (Firestore direct)
  const handleStatusChange = async (id: string, status: string) => {
    await adminUpdateMessage(id, { status });
    showToast('تم تحديث حالة الرسالة');
    loadMessages();
  };

  const handleRestoreMessage = async (id: string) => {
    await adminRestoreMessage(id);
    showToast('تمت استعادة الرسالة من سلة المحذوفات');
    loadMessages();
  };

  const handleTogglePin = (msg: AdminMessageRow) => {
    setPinningMsg(msg);
    setPinLabelDraft(msg.pinLabel || 'رسالة مثبتة');
    setPinOrderDraft(msg.pinOrder ?? 0);
  };

  const handleConfirmPin = async (pin: boolean) => {
    if (!pinningMsg) return;
    if (pin && pinningMsg.status !== 'published') {
      showToast('لا يمكن تثبيت رسالة غير منشورة.', 'error');
      return;
    }
    await adminUpdateMessage(pinningMsg.id, {
      isPinned: pin,
      pinLabel: pin ? pinLabelDraft.trim() || 'رسالة مثبتة' : null,
      pinOrder: pin ? Math.max(0, Math.min(999, Number(pinOrderDraft) || 0)) : 0,
    });
    showToast(pin ? 'تم تثبيت الرسالة في أعلى الرئيسية' : 'تم إلغاء التثبيت');
    setPinningMsg(null);
    loadMessages();
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMsg) return;
    await adminUpdateMessage(editingMsg.id, { recipientName: editName, body: editBody });
    showToast('تم حفظ التعديلات');
    setEditingMsg(null);
    loadMessages();
  };

  const handleBulkAction = async (action: string) => {
    if (selectedIds.size === 0) return;
    await adminBulkActionMessages(Array.from(selectedIds), action);
    showToast(`تم تنفيذ الإجراء على ${selectedIds.size} رسالة`);
    setSelectedIds(new Set());
    loadMessages();
  };

  const handleDeleteReply = async (replyId: string) => {
    await adminDeleteReply(replyId);
    showToast('تم حذف الرد');
    loadMessages();
  };

  const handleResolveReport = async (
    rep: AdminReportRow,
    action: 'dismiss_restore' | 'hide' | 'delete' | 'ban_sender',
  ) => {
    await adminResolveReport(rep, action);
    showToast('تمت معالجة البلاغ');
    loadReports();
  };

  const handleSaveSettings = async (next: AdminSettingsData) => {
    await adminSaveSiteSettings(next);
    showToast('تم حفظ إعدادات المنصة');
    loadModeration();
  };

  const handleAddBlockedWord = async (e: FormEvent) => {
    e.preventDefault();
    if (!newWordTerm.trim()) return;
    try {
      await adminAddBlockedWord(newWordTerm, newWordMatchType, newWordCategory, newWordSeverity);
      setNewWordTerm('');
      showToast('تمت إضافة القاعدة بنجاح');
      loadModeration();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة القاعدة', 'error');
    }
  };

  const parseBulkLines = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((x) => x && typeof x.term === 'string')
            .map((x) => ({
              term: String(x.term),
              matchType:
                x.matchType === 'exact' || x.matchType === 'regex' ? x.matchType : 'contains',
              category: typeof x.category === 'string' ? x.category : newWordCategory,
              severity:
                x.severity === 'review' || x.severity === 'warn' ? x.severity : newWordSeverity,
            }));
        }
      } catch {
        // Fallback to line-by-line parsing below
      }
    }
    return trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(',').map((p) => p.trim());
        const term = parts[0] ?? '';
        const matchType: 'contains' | 'exact' | 'regex' =
          parts[1] === 'exact' || parts[1] === 'regex' ? parts[1] : 'contains';
        const category = parts[2] || newWordCategory;
        const severity: 'block' | 'review' | 'warn' =
          parts[3] === 'review' || parts[3] === 'warn' ? parts[3] : newWordSeverity;
        return { term, matchType, category, severity };
      });
  };

  const handleBulkImportWords = async () => {
    const items = parseBulkLines(bulkWordsText);
    if (items.length === 0) {
      showToast('أدخل كلمات صالحة للاستيراد أولاً', 'error');
      return;
    }
    setBulkBusy(true);
    try {
      const added = await adminBulkImportBlockedWords(items);
      showToast(`تم استيراد ${added} قاعدة جديدة بنجاح`);
      setBulkWordsText('');
      loadModeration();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر الاستيراد الجماعي', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBulkWordsText(text);
    e.target.value = '';
  };

  const handleExportRulesJson = () => {
    if (!modData) return;
    const blob = new Blob([JSON.stringify(modData.blockedWords, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hezma-moderation-rules.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunSandbox = (e: FormEvent) => {
    e.preventDefault();
    if (!modData || !sandboxText.trim()) return;
    const rules = modData.blockedWords.map((w) => ({
      term: w.term,
      normalizedTerm: w.term,
      matchType:
        w.matchType === 'exact' || w.matchType === 'regex' ? w.matchType : ('contains' as const),
      category: w.category,
      severity:
        w.severity === 'review' || w.severity === 'warn' ? w.severity : ('block' as const),
      active: w.active,
    }));
    const result = evaluateContentSafety(sandboxText, rules, {
      includeDefaults: true,
      blockSocialHandles: modData.settings.blockSocialHandles,
    });
    setSandboxResult(result);
  };

  const handleAddProtectedName = async (e: FormEvent) => {
    e.preventDefault();
    if (!newProtectedName.trim()) return;
    try {
      await adminAddProtectedName(newProtectedName, newProtectedMode);
      setNewProtectedName('');
      showToast('تمت إضافة الاسم المحمي');
      loadModeration();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة الاسم المحمي', 'error');
    }
  };

  const handleAddBanHash = async (e: FormEvent) => {
    e.preventDefault();
    if (!newBanHash.trim()) return;
    try {
      await adminAddBanHash(newBanHash, newBanReason || 'مخالفة');
      setNewBanHash('');
      setNewBanReason('');
      showToast('تم حظر التوقيع');
      loadModeration();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر إضافة الحظر', 'error');
    }
  };

  const handleExport = async (format: 'csv' | 'json') => {
    try {
      const blob = await adminExportData(format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hezma-export-${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setWipeBackupDone(true);
      showToast(`تم تنزيل النسخة الاحتياطية (${format.toUpperCase()})`);
    } catch {
      showToast('تعذر التصدير', 'error');
    }
  };

  const handleExportAuditLogs = () => {
    if (!modData) return;
    const blob = new Blob([JSON.stringify(modData.auditLogs, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hezma-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleWipeAllMessages = async (e: FormEvent) => {
    e.preventDefault();
    if (!wipeBackupDone) {
      showToast('نزّل نسخة احتياطية قبل الحذف الشامل', 'error');
      return;
    }
    if (wipePhrase.trim() !== WIPE_CONFIRM_PHRASE) {
      showToast('عبارة التأكيد غير مطابقة تماماً', 'error');
      return;
    }
    const encryptedSecret = adminSession.totpSecretEncrypted;
    if (!encryptedSecret) {
      showToast('ما لقينا مفتاح المصادقة الثنائية لإعادة التحقق', 'error');
      return;
    }
    setWipeBusy(true);
    try {
      // Fresh TOTP 2FA verification before destructive wipe
      const verifyRes = await adminFetch('/api/admin/totp/verify', {
        method: 'POST',
        body: JSON.stringify({ code: wipeTotpCode.trim(), encryptedSecret }),
      });
      const verifyJson = await verifyRes.json();
      if (!verifyRes.ok) {
        showToast(verifyJson.error || 'رمز 2FA غير صحيح', 'error');
        return;
      }
      if (verifyJson.totpSessionToken) {
        setTotpSessionToken(verifyJson.totpSessionToken);
      }
      const result = await adminWipeAllMessages();
      showToast(`تم حذف ${result.deletedCount} رسالة وكل ارتباطاتها نهائياً`);
      setWipePhrase('');
      setWipeTotpCode('');
      setWipeBackupDone(false);
      loadOverview();
      loadMessages();
      loadModeration();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تنفيذ الحذف الشامل', 'error');
    } finally {
      setWipeBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E4DBC3] dark:border-[#3A262B]">
        <div className="flex items-center gap-3">
          <HezmaLogo size="sm" />
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#36171D] dark:text-[#F8F6EF]">
              لوحة تحكم حزمة
            </h1>
            <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              جلسة محمية بالتحقق الثنائي · <span dir="ltr">{adminSession.email}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTotpSessionToken(null)}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-xs font-semibold cursor-pointer"
          >
            قفل الجلسة
          </button>
          <button
            type="button"
            onClick={() => logOut()}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-xs font-semibold text-red-600 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-[#EDE8D0]/60 dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B]">
        {[
          { id: 'overview', label: 'نظرة عامة', icon: BarChart3 },
          { id: 'messages', label: 'إدارة الرسايل', icon: FileText },
          { id: 'reports', label: 'البلاغات', icon: ShieldAlert },
          { id: 'announcements', label: 'الإعلانات', icon: Megaphone },
          { id: 'features', label: 'المميزات', icon: Sparkles },
          { id: 'social', label: 'روابط التواصل والدعم', icon: Share2 },
          { id: 'moderation', label: 'الرقابة والأمان', icon: Sliders },
          { id: 'export', label: 'التصدير ومنطقة الخطر', icon: Download },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#791C2E] dark:bg-[#C42348] text-white shadow-sm'
                  : 'text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#36171D] dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && !analytics && (
        <div className="py-12 flex justify-center">
          <BrandLoader size="md" label="نحمّل الإحصائيات..." />
        </div>
      )}
      {activeTab === 'overview' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              { label: 'متواجدين الحين', value: Math.max(1, liveOnlineCount), live: true },
              { label: 'إجمالي الرسايل', value: analytics.totalMessages },
              { label: 'إجمالي الردود', value: analytics.totalReplies },
              { label: 'بانتظار المراجعة', value: analytics.pendingReviewCount },
              { label: 'بلاغات مفتوحة', value: analytics.openReportsCount },
              { label: 'رسايل اليوم', value: analytics.todayMessagesCount },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-5 space-y-1"
              >
                <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] flex items-center gap-1.5">
                  {'live' in kpi && kpi.live && (
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                  )}
                  <span>{kpi.label}</span>
                </p>
                <p className="text-2xl font-bold tabular-nums text-[#791C2E] dark:text-[#E56783]">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
            <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
              نشاط الرسائل (آخر 7 أيام)
            </h2>
            {analytics.dailyTrend.length === 0 ? (
              <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">لا توجد بيانات كافية بعد.</p>
            ) : (
              <div className="flex items-end gap-3 h-36 pt-4">
                {analytics.dailyTrend.map((d) => {
                  const maxVal = Math.max(...analytics.dailyTrend.map((x) => x.count), 1);
                  const pct = Math.max(12, Math.round((d.count / maxVal) * 100));
                  return (
                    <div key={d.day} className="flex-1 flex flex-col items-center gap-2">
                      <span className="text-xs font-bold tabular-nums">{d.count}</span>
                      <div
                        style={{ height: `${pct}%` }}
                        className="w-full max-w-[44px] rounded-t-lg bg-[#791C2E] dark:bg-[#C42348]"
                      />
                      <span dir="ltr" className="text-[11px] font-mono text-[#6E4F55] dark:text-[#D6C9C4]">
                        {d.day.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Messages & Replies Manager */}
      {activeTab === 'messages' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="search"
              value={msgSearch}
              onChange={(e) => setMsgSearch(e.target.value)}
              placeholder="بحث إداري: بالاسم، نص الرسالة، أو الكود المختصر..."
              className="flex-1 min-h-[44px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-base sm:text-sm"
            />
            <select
              value={msgStatusFilter}
              onChange={(e) => setMsgStatusFilter(e.target.value)}
              className="min-h-[44px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-base sm:text-sm"
            >
              <option value="all">جميع الحالات</option>
              <option value="pinned">المثبتة (pinned)</option>
              <option value="published">منشور (published)</option>
              <option value="pending">قيد الانتظار (pending)</option>
              <option value="under_review">قيد المراجعة (under_review)</option>
              <option value="hidden">مخفي (hidden)</option>
              <option value="deleted">سلة المحذوفات (deleted)</option>
            </select>
            <button
              type="button"
              onClick={loadMessages}
              className="min-h-[44px] px-5 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-semibold cursor-pointer"
            >
              تحديث
            </button>
          </div>

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#EDE8D0] dark:bg-[#2A151A] text-xs">
              <span className="font-bold">تم تحديد {selectedIds.size}:</span>
              <button
                type="button"
                onClick={() => handleBulkAction('published')}
                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#22191B] font-semibold cursor-pointer"
              >
                نشر المحدد
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('hidden')}
                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#22191B] font-semibold cursor-pointer"
              >
                إخفاء المحدد
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('deleted')}
                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#22191B] text-red-600 font-semibold cursor-pointer"
              >
                حذف ناعم
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('hard_delete')}
                className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
              >
                حذف نهائي
              </button>
            </div>
          )}

          <div className="space-y-3">
            {msgList.map((m) => {
              const msgReplies = replyList.filter((r) => r.messageId === m.id);
              const checked = selectedIds.has(m.id);
              return (
                <div
                  key={m.id}
                  className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (checked) next.delete(m.id);
                          else next.add(m.id);
                          setSelectedIds(next);
                        }}
                        aria-label={`تحديد ${m.shortCode}`}
                        className="mt-1 accent-[#791C2E] w-4 h-4"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[#791C2E] dark:text-[#E56783] text-sm">
                            إلى: {m.recipientName}
                          </span>
                          <span dir="ltr" className="font-mono text-[#6E4F55] dark:text-[#D6C9C4]">
                            #{m.shortCode}
                          </span>
                          <span className="text-[#6E4F55] dark:text-[#D6C9C4]">·</span>
                          <span className="font-semibold">{m.status}</span>
                          {m.editCount && m.editCount > 0 ? (
                            <>
                              <span className="text-[#6E4F55] dark:text-[#D6C9C4]">·</span>
                              <span className="text-[#791C2E] dark:text-[#EDE8D0]">
                                معدلة ({m.editCount})
                              </span>
                            </>
                          ) : null}
                          <span className="text-[#6E4F55] dark:text-[#D6C9C4]">·</span>
                          <span className="tabular-nums">بلاغات: {m.reportsCount}</span>
                          <span className="text-[#6E4F55] dark:text-[#D6C9C4]">·</span>
                          <span>{formatRelativeArabic(m.createdAt)}</span>
                        </div>
                        <p className="text-sm mt-1.5 whitespace-pre-line">{m.body}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsg(m);
                          setEditName(m.recipientName);
                          setEditBody(m.body);
                        }}
                        aria-label="تعديل"
                        className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] hover:bg-[#F8F6EF] dark:hover:bg-[#181213] cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(m)}
                        aria-label="تثبيت"
                        className={`p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] cursor-pointer ${
                          m.isPinned ? 'text-[#791C2E] bg-[#EDE8D0]' : ''
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      {m.status === 'deleted' ? (
                        <button
                          type="button"
                          onClick={() => handleRestoreMessage(m.id)}
                          aria-label="استعادة من سلة المحذوفات"
                          title="استعادة"
                          className="p-2 min-h-[40px] px-3 flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>استعادة</span>
                        </button>
                      ) : m.status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(m.id, 'published')}
                          aria-label="نشر"
                          className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-emerald-700 dark:text-emerald-400 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(m.id, 'hidden')}
                          aria-label="إخفاء"
                          className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-amber-700 dark:text-amber-400 cursor-pointer"
                        >
                          <EyeOff className="w-4 h-4" />
                        </button>
                      )}
                      {m.status !== 'deleted' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(m.id, 'deleted')}
                          aria-label="حذف ناعم"
                          className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {msgReplies.length > 0 && (
                    <div className="ps-6 pt-2 border-t border-[#E4DBC3] dark:border-[#3A262B] space-y-2">
                      <p className="text-xs font-semibold text-[#6E4F55] dark:text-[#D6C9C4]">
                        الردود ({msgReplies.length}):
                      </p>
                      {msgReplies.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-3 text-xs bg-[#F8F6EF] dark:bg-[#181213] p-2.5 rounded-lg"
                        >
                          <span>{r.body}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteReply(r.id)}
                            className="text-red-600 shrink-0 cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {editingMsg && (
            <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveEdit}
                className="bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] rounded-2xl w-full max-w-lg p-6 space-y-4"
              >
                <h3 className="text-base font-bold">تعديل الرسالة #{editingMsg.shortCode}</h3>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-base sm:text-sm"
                />
                <textarea
                  rows={4}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-base sm:text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingMsg(null)}
                    className="min-h-[40px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] px-5 rounded-xl bg-[#C42348] text-white text-xs font-semibold cursor-pointer"
                  >
                    حفظ التعديلات
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Reports Queue */}
      {activeTab === 'reports' && (
        <div className="space-y-3">
          {reportsData.reports.length === 0 ? (
            <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-10 text-center text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
              لا توجد بلاغات مسجلة حالياً.
            </div>
          ) : (
            reportsData.reports.map((rep) => {
              const targetMsg = reportsData.targetMessages.find((m) => m.id === rep.targetId);
              const targetReply = reportsData.targetReplies.find((r) => r.id === rep.targetId);
              const isUrgent = rep.reason === 'about_me' || rep.reason === 'pii';
              return (
                <div
                  key={rep.id}
                  className={`rounded-2xl border bg-white dark:bg-[#22191B] p-5 space-y-3 ${
                    isUrgent
                      ? 'border-[#C42348] dark:border-[#C42348]'
                      : 'border-[#E4DBC3] dark:border-[#3A262B]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {isUrgent && (
                        <span className="inline-flex items-center gap-1 font-bold text-[#C42348] bg-[#EDE8D0] dark:bg-[#2A151A] px-2 py-0.5 rounded-md">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>عاجل</span>
                        </span>
                      )}
                      <span className="font-bold text-[#791C2E] dark:text-[#E56783]">
                        {rep.targetType === 'message' ? 'بلاغ على رسالة' : 'بلاغ على رد'}
                      </span>
                      <span>·</span>
                      <span>السبب: {getReportReasonLabel(rep.reason)}</span>
                      <span>·</span>
                      <span className="font-semibold">الحالة: {rep.status}</span>
                    </div>
                    <span className="text-[#6E4F55] dark:text-[#D6C9C4]">
                      {formatRelativeArabic(rep.createdAt)}
                    </span>
                  </div>

                  <p className="text-sm bg-[#F8F6EF] dark:bg-[#181213] p-3.5 rounded-xl leading-relaxed">
                    {targetMsg?.body || targetReply?.body || 'المحتوى محذوف'}
                  </p>
                  {rep.note && (
                    <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
                      ملاحظة المبلّغ: {rep.note}
                    </p>
                  )}

                  {rep.status === 'open' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'dismiss_restore')}
                        className="min-h-[38px] px-3.5 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>تجاهل واستعادة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'hide')}
                        className="min-h-[38px] px-3.5 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold cursor-pointer"
                      >
                        إخفاء المحتوى
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'delete')}
                        className="min-h-[38px] px-3.5 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold text-red-600 cursor-pointer"
                      >
                        حذف المحتوى
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'ban_sender')}
                        className="min-h-[38px] px-3.5 rounded-lg bg-red-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>حذف وحظر المرسل</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 4: Moderation, Dynamic Site Configurator & Security */}
      {activeTab === 'moderation' && !modData && (
        <div className="py-12 flex justify-center">
          <BrandLoader size="md" label="نحمّل إعدادات الرقابة..." />
        </div>
      )}
      {activeTab === 'moderation' && modData && (
        <div className="space-y-6">
          {/* Panic / Freeze Strip */}
          <div className="rounded-2xl border border-[#C42348]/40 bg-[#EDE8D0]/70 dark:bg-[#2A151A] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#791C2E] dark:text-[#EDE8D0]">
              <AlertOctagon className="w-4 h-4 text-[#C42348]" />
              <span>مفاتيح الطوارئ والتجميد السريع (Panic Controls)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {(
                [
                  { key: 'maintenanceMode', label: 'وضع الصيانة الشامل', invert: false },
                  { key: 'preModerationEnabled', label: 'المراجعة المسبقة', invert: false },
                  { key: 'submissionsEnabled', label: 'استقبال الرسائل', invert: true },
                  { key: 'repliesEnabled', label: 'تفعيل الردود', invert: true },
                  { key: 'reactionsEnabled', label: 'تفعيل التفاعلات', invert: true },
                ] as const
              ).map((item) => {
                const active = Boolean(modData.settings[item.key]);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      handleSaveSettings({
                        ...modData.settings,
                        [item.key]: !active,
                      })
                    }
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      item.key === 'maintenanceMode' && active
                        ? 'bg-[#C42348] text-white border-[#C42348]'
                        : active
                          ? 'bg-white dark:bg-[#22191B] text-[#36171D] dark:text-[#F8F6EF] border-[#791C2E]'
                          : 'bg-transparent text-[#6E4F55] dark:text-[#D6C9C4] border-[#E4DBC3] dark:border-[#3A262B]'
                    }`}
                  >
                    {item.label}: {active ? 'مفعّل' : 'متوقف'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Dynamic Site Configurator */}
            <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
                إعدادات المنصة والرقابة الديناميكية
              </h2>

              <div className="space-y-3 text-sm">
                {[
                  { key: 'showTrendingNames', label: 'إظهار الأسماء الأكثر ذكراً اليوم' },
                  { key: 'showLiveStats', label: 'إظهار عدّاد المتصلين الآن وإجمالي الرسائل' },
                  { key: 'showQuranCard', label: 'إظهار بطاقة الآية القرآنية بجانب البحث' },
                  { key: 'scheduledMessagesEnabled', label: 'السماح بالرسائل المجدولة للمستقبل' },
                  { key: 'allowEditRecipientName', label: 'السماح بتعديل اسم المستلم برمز الإدارة' },
                  { key: 'blockSocialHandles', label: 'حظر معرّفات التواصل (@handle) لمنع التشهير' },
                  { key: 'bannerEnabled', label: 'تفعيل نص الآية القرآنية' },
                  { key: 'announcementEnabled', label: 'إظهار شريط التنبيه العام' },
                ].map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex items-center justify-between gap-3 cursor-pointer min-h-[36px]"
                  >
                    <span>{toggle.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(modData.settings[toggle.key as keyof AdminSettingsData])}
                      onChange={(e) =>
                        handleSaveSettings({
                          ...modData.settings,
                          [toggle.key]: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#C42348]"
                    />
                  </label>
                ))}
              </div>

              <div className="pt-2 border-t border-[#E4DBC3] dark:border-[#3A262B] space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#6E4F55] dark:text-[#D6C9C4]">
                    نص الشريط القرآني العلوي
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={bannerTextDraft}
                      onChange={(e) => setBannerTextDraft(e.target.value)}
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSettings({ ...modData.settings, bannerText: bannerTextDraft })
                      }
                      className="min-h-[42px] px-4 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
                    >
                      حفظ
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#6E4F55] dark:text-[#D6C9C4]">
                    نص الإعلان / التنبيه العام
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={announcementTextDraft}
                      onChange={(e) => setAnnouncementTextDraft(e.target.value)}
                      placeholder="مثال: أهلاً بكم في النسخة المحدّثة من حزمة"
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveSettings({
                          ...modData.settings,
                          announcementText: announcementTextDraft,
                        })
                      }
                      className="min-h-[42px] px-4 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
                    >
                      حفظ
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <span>
                    إصدار الشروط الحالي: <strong className="tabular-nums">v{modData.settings.termsVersion}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveSettings({
                        ...modData.settings,
                        termsVersion: (modData.settings.termsVersion || 1) + 1,
                      })
                    }
                    className="min-h-[38px] px-3 rounded-xl border border-[#791C2E] text-[#791C2E] dark:text-[#EDE8D0] font-semibold cursor-pointer"
                  >
                    إلزام الجميع بإعادة الموافقة (+1)
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E4DBC3] dark:border-[#3A262B] grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#6E4F55] dark:text-[#D6C9C4]">حد البلاغات للإخفاء</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={modData.settings.autoHideReportThreshold}
                    onChange={(e) =>
                      handleSaveSettings({
                        ...modData.settings,
                        autoHideReportThreshold: Number(e.target.value) || 5,
                      })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-center tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6E4F55] dark:text-[#D6C9C4]">حد المخالفات للتهدئة</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={modData.settings.severeStrikeThreshold}
                    onChange={(e) =>
                      handleSaveSettings({
                        ...modData.settings,
                        severeStrikeThreshold: Number(e.target.value) || 3,
                      })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-center tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6E4F55] dark:text-[#D6C9C4]">أقصى طول للرسالة</span>
                  <input
                    type="number"
                    min={100}
                    max={2000}
                    value={modData.settings.maxMessageLength}
                    onChange={(e) =>
                      handleSaveSettings({
                        ...modData.settings,
                        maxMessageLength: Number(e.target.value) || 600,
                      })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-center tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#6E4F55] dark:text-[#D6C9C4]">أقصى طول للرد</span>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={modData.settings.maxReplyLength}
                    onChange={(e) =>
                      handleSaveSettings({
                        ...modData.settings,
                        maxReplyLength: Number(e.target.value) || 400,
                      })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-center tabular-nums"
                  />
                </label>
              </div>
            </div>

            {/* Live Profanity & Moderation Studio */}
            <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
                  استوديو الكلمات وقواعد الرقابة ({modData.blockedWords.length})
                </h2>
                <button
                  type="button"
                  onClick={handleExportRulesJson}
                  className="text-xs font-semibold text-[#791C2E] dark:text-[#EDE8D0] hover:underline cursor-pointer"
                >
                  تصدير JSON
                </button>
              </div>

              <form onSubmit={handleAddBlockedWord} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newWordTerm}
                    onChange={(e) => setNewWordTerm(e.target.value)}
                    placeholder="أضف كلمة أو نمطاً..."
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 rounded-xl bg-[#C42348] text-white text-xs font-semibold cursor-pointer"
                  >
                    إضافة
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newWordMatchType}
                    onChange={(e) =>
                      setNewWordMatchType(e.target.value as 'contains' | 'exact' | 'regex')
                    }
                    className="min-h-[38px] px-2 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                  >
                    <option value="contains">يحتوي</option>
                    <option value="exact">مطابق</option>
                    <option value="regex">Regex آمن</option>
                  </select>
                  <select
                    value={newWordCategory}
                    onChange={(e) => setNewWordCategory(e.target.value)}
                    className="min-h-[38px] px-2 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                  >
                    {MODERATION_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newWordSeverity}
                    onChange={(e) =>
                      setNewWordSeverity(e.target.value as 'block' | 'review' | 'warn')
                    }
                    className="min-h-[38px] px-2 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                  >
                    <option value="block">منع فوري</option>
                    <option value="review">مراجعة يدوية</option>
                    <option value="warn">تحذير</option>
                  </select>
                </div>
              </form>

              <div className="space-y-1.5 max-h-44 overflow-y-auto overscroll-contain-y">
                {modData.blockedWords.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-[#F8F6EF] dark:bg-[#181213]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold">{w.term}</span>{' '}
                      <span className="text-[#6E4F55] dark:text-[#D6C9C4]">
                        · {w.matchType} · {getCategoryLabel(w.category)} · {w.severity}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminDeleteBlockedWord(w.id);
                        loadModeration();
                      }}
                      className="text-red-600 shrink-0 cursor-pointer"
                    >
                      حذف
                    </button>
                  </div>
                ))}
              </div>

              {/* Bulk Import */}
              <div className="pt-3 border-t border-[#E4DBC3] dark:border-[#3A262B] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-[#791C2E] dark:text-[#C42348]" />
                    <span>استيراد جماعي (سطر لكل كلمة أو CSV أو JSON)</span>
                  </span>
                  <label className="text-xs font-semibold text-[#791C2E] dark:text-[#EDE8D0] cursor-pointer hover:underline">
                    <span>رفع ملف</span>
                    <input
                      type="file"
                      accept=".txt,.csv,.json"
                      onChange={handleBulkFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={bulkWordsText}
                  onChange={(e) => setBulkWordsText(e.target.value)}
                  placeholder="كلمة1,contains,profanity_severe,block"
                  className="w-full p-2.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={bulkBusy || !bulkWordsText.trim()}
                  onClick={handleBulkImportWords}
                  className="min-h-[38px] px-4 rounded-xl bg-[#791C2E] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {bulkBusy ? 'جاري الاستيراد...' : 'تنفيذ الاستيراد الجماعي'}
                </button>
              </div>

              {/* Live Sandbox Tester */}
              <form
                onSubmit={handleRunSandbox}
                className="pt-3 border-t border-[#E4DBC3] dark:border-[#3A262B] space-y-2"
              >
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-[#791C2E] dark:text-[#C42348]" />
                  <span>مختبر الفحص الفوري (Sandbox)</span>
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sandboxText}
                    onChange={(e) => setSandboxText(e.target.value)}
                    placeholder="اكتب جملة لاختبار رد فعل محرك الرقابة..."
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl border border-[#791C2E] text-[#791C2E] dark:text-[#EDE8D0] text-xs font-semibold cursor-pointer"
                  >
                    فحص
                  </button>
                </div>
                {sandboxResult && (
                  <div
                    className={`p-3 rounded-xl text-xs border ${
                      sandboxResult.action === 'allow'
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                        : sandboxResult.action === 'review'
                          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
                          : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                    }`}
                  >
                    النتيجة: <strong>{sandboxResult.action}</strong>
                    {sandboxResult.category ? ` · الفئة: ${getCategoryLabel(sandboxResult.category)}` : ''}
                    {sandboxResult.matchedTerm ? ` · المطابقة: ${sandboxResult.matchedTerm}` : ''}
                  </div>
                )}
              </form>
            </div>

            {/* Protected Names Manager */}
            <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#C42348]" />
                <span>الأسماء المحمية / المحجوزة ({modData.protectedNames.length})</span>
              </h2>
              <form onSubmit={handleAddProtectedName} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newProtectedName}
                  onChange={(e) => setNewProtectedName(e.target.value)}
                  placeholder="أدخل اسماً لحمايته..."
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
                />
                <select
                  value={newProtectedMode}
                  onChange={(e) => setNewProtectedMode(e.target.value as 'review' | 'block')}
                  className="min-h-[42px] px-2.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                >
                  <option value="review">تحويل للمراجعة</option>
                  <option value="block">منع الإرسال</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
                >
                  حماية
                </button>
              </form>
              <div className="space-y-1.5 max-h-44 overflow-y-auto overscroll-contain-y">
                {modData.protectedNames.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#F8F6EF] dark:bg-[#181213]"
                  >
                    <span>
                      <strong>{p.name}</strong>{' '}
                      <span className="text-[#6E4F55] dark:text-[#D6C9C4]">
                        ({p.mode === 'block' ? 'منع' : 'مراجعة'})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminDeleteProtectedName(p.id);
                        loadModeration();
                      }}
                      className="text-red-600 cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Banned Hashes */}
            <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
              <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
                التوقيعات المحظورة (بدون IP خام)
              </h2>
              <form onSubmit={handleAddBanHash} className="space-y-2">
                <input
                  type="text"
                  value={newBanHash}
                  onChange={(e) => setNewBanHash(e.target.value)}
                  placeholder="Actor Token / Hash..."
                  dir="ltr"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs font-mono"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newBanReason}
                    onChange={(e) => setNewBanReason(e.target.value)}
                    placeholder="سبب الحظر..."
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
                  >
                    حظر
                  </button>
                </div>
              </form>
              <div className="space-y-2 max-h-40 overflow-y-auto overscroll-contain-y">
                {modData.bannedHashes.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-[#F8F6EF] dark:bg-[#181213]"
                  >
                    <span className="truncate font-mono" dir="ltr">
                      {b.hash.slice(0, 14)}... · {b.reason}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminDeleteBanHash(b.id);
                        loadModeration();
                      }}
                      className="text-red-600 shrink-0 cursor-pointer"
                    >
                      فك الحظر
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Audit Logs */}
          <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
                سجل التدقيق الإداري
              </h2>
              <button
                type="button"
                onClick={handleExportAuditLogs}
                className="min-h-[36px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير السجل (JSON)</span>
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto overscroll-contain-y text-xs">
              {modData.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F8F6EF] dark:bg-[#181213]"
                >
                  <span className="font-mono" dir="ltr">
                    {log.action} ({log.targetType})
                  </span>
                  <span className="text-[#6E4F55] dark:text-[#D6C9C4]">
                    {formatRelativeArabic(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Export & Danger Zone */}
      {activeTab === 'export' && (
        <div className="space-y-6 max-w-2xl">
          <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4">
            <h2 className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
              النسخ الاحتياطي وتصدير البيانات
            </h2>
            <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
              صدّر نسخة كاملة من الرسائل والبلاغات بصيغة CSV أو JSON للاحتفاظ بنسخة احتياطية آمنة.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="min-h-[44px] px-5 rounded-xl bg-[#791C2E] hover:bg-[#5E1523] text-white text-sm font-semibold cursor-pointer"
              >
                تصدير CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport('json')}
                className="min-h-[44px] px-5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-sm font-semibold cursor-pointer"
              >
                تصدير JSON
              </button>
            </div>
          </div>

          {/* Danger Zone: Wipe All Messages */}
          <div className="rounded-2xl border-2 border-red-600/70 bg-red-50/70 dark:bg-[#2A151A] p-6 space-y-4">
            <div className="flex items-center gap-2 text-red-700 dark:text-red-300">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-bold">منطقة الخطر — حذف جميع الرسائل في الموقع</h2>
            </div>
            <p className="text-xs sm:text-sm text-red-900 dark:text-red-100/90 leading-relaxed">
              هذا الإجراء يمسح نهائياً <strong>جميع الرسائل والردود والتفاعلات ورموز الإدارة والبلاغات المرتبطة بها</strong> ولا يمكن التراجع عنه إطلاقاً. يجب أخذ نسخة احتياطية وتأكيد الهوية عبر 2FA قبل التنفيذ.
            </p>

            <div className="flex items-center gap-2 text-xs font-semibold">
              <span
                className={`px-2.5 py-1 rounded-lg ${
                  wipeBackupDone
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                }`}
              >
                {wipeBackupDone
                  ? '1. تم تنزيل النسخة الاحتياطية'
                  : '1. حمّل نسخة احتياطية أعلاه أولاً (إلزامي)'}
              </span>
            </div>

            <form onSubmit={handleWipeAllMessages} className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="wipe-phrase" className="block text-xs font-semibold">
                  2. اكتب العبارة التالية حرفياً للتأكيد:{' '}
                  <strong className="text-red-700 dark:text-red-300 select-all">
                    {WIPE_CONFIRM_PHRASE}
                  </strong>
                </label>
                <input
                  id="wipe-phrase"
                  type="text"
                  value={wipePhrase}
                  onChange={(e) => setWipePhrase(e.target.value)}
                  placeholder={WIPE_CONFIRM_PHRASE}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-red-300 dark:border-red-900 bg-white dark:bg-[#181213] text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="wipe-totp" className="block text-xs font-semibold">
                  3. أدخل رمز التحقق الثنائي (TOTP) الحالي المكون من 6 أرقام
                </label>
                <input
                  id="wipe-totp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  dir="ltr"
                  value={wipeTotpCode}
                  onChange={(e) => setWipeTotpCode(e.target.value)}
                  placeholder="000000"
                  className="w-40 min-h-[44px] px-3 rounded-xl border border-red-300 dark:border-red-900 bg-white dark:bg-[#181213] text-center font-mono text-base tracking-widest"
                />
              </div>

              <button
                type="submit"
                disabled={
                  wipeBusy ||
                  !wipeBackupDone ||
                  wipePhrase.trim() !== WIPE_CONFIRM_PHRASE ||
                  wipeTotpCode.trim().length !== 6
                }
                className="min-h-[46px] px-6 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{wipeBusy ? 'جاري الحذف النهائي...' : 'حذف جميع الرسائل في الموقع نهائياً'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Tab: Timed Announcements */}
      {activeTab === 'announcements' && (
        <AdminAnnouncementsTab onToast={(msg, type) => showToast(msg, type)} />
      )}

      {/* Tab: Features Showcase & Sync */}
      {activeTab === 'features' && (
        <AdminFeaturesTab
          onToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : 'success')}
        />
      )}

      {/* Tab: Social Media, Contact & Support Links */}
      {activeTab === 'social' && (
        modData ? (
          <AdminSocialTab settings={modData.settings} onSave={handleSaveSettings} />
        ) : (
          <BrandLoader variant="section" label="نحمّل روابط التواصل..." />
        )
      )}

      {/* Pin Customization Modal */}
      {pinningMsg && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPinningMsg(null)}
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-[#791C2E] dark:text-[#F4B8C4]">
              <Pin className="w-5 h-5" />
              <h3 className="text-base font-bold">
                {pinningMsg.isPinned ? 'إدارة تثبيت الرسالة' : 'تثبيت الرسالة أعلى الرئيسية'}
              </h3>
            </div>
            <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              الرسالة إلى: <strong className="text-[#36171D] dark:text-[#F8F6EF]">{pinningMsg.recipientName}</strong>
              {' '}
              <span className="ltr-isolate font-mono">#{pinningMsg.shortCode}</span>
            </p>
            {!pinningMsg.isPinned && msgList.filter((m) => m.isPinned).length >= 5 && (
              <p className="text-xs p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                تنبيه: يوجد حالياً 5 رسائل مثبتة أو أكثر. يُنصح بالاكتفاء بعدد محدود للحفاظ على هدوء الصفحة الرئيسية.
              </p>
            )}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold">وسم التثبيت الظاهر فوق الرسالة</label>
              <input
                type="text"
                maxLength={40}
                value={pinLabelDraft}
                onChange={(e) => setPinLabelDraft(e.target.value)}
                placeholder="رسالة مثبتة"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold">ترتيب العرض (الأصغر يظهر أولاً)</label>
              <input
                type="number"
                min={0}
                max={999}
                value={pinOrderDraft}
                onChange={(e) => setPinOrderDraft(Number(e.target.value))}
                className="w-32 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {pinningMsg.isPinned && (
                <button
                  type="button"
                  onClick={() => handleConfirmPin(false)}
                  className="min-h-[40px] px-4 rounded-xl border border-red-300 text-red-600 text-xs font-bold cursor-pointer me-auto"
                >
                  إلغاء التثبيت
                </button>
              )}
              <button
                type="button"
                onClick={() => setPinningMsg(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={() => handleConfirmPin(true)}
                className="min-h-[40px] px-5 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white text-xs font-bold cursor-pointer"
              >
                {pinningMsg.isPinned ? 'تحديث التثبيت' : 'تأكيد التثبيت'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
