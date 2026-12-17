import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Ban,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Pin,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  adminAddBanHash,
  adminAddBlockedWord,
  adminBulkActionMessages,
  adminDeleteBanHash,
  adminDeleteBlockedWord,
  adminDeleteReply,
  adminExportData,
  adminResolveReport,
  adminSaveSiteSettings,
  adminUpdateMessage,
  fetchAdminAnalytics,
  fetchAdminMessagesAndReplies,
  fetchAdminModerationData,
  fetchAdminReports,
  getAdminTotpDoc,
  saveAdminTotpDoc,
  type AdminMessageRow,
  type AdminReplyRow,
  type AdminReportRow,
  type AdminSettingsData,
} from '../lib/firestore-service.ts';
import {
  adminFetch,
  auth,
  completeGoogleRedirect,
  logOut,
  signInWithGoogle,
  signInWithGoogleRedirect,
} from '../lib/firebase.ts';
import { formatRelativeArabic } from '../shared/arabic.ts';
import { LegalPages } from './LegalPages.tsx';
import { useToast } from './Toast.tsx';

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
    'overview' | 'messages' | 'reports' | 'moderation' | 'export'
  >('overview');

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

  const [reportsData, setReportsData] = useState<{
    reports: AdminReportRow[];
    targetMessages: AdminMessageRow[];
    targetReplies: AdminReplyRow[];
  }>({ reports: [], targetMessages: [], targetReplies: [] });

  const [modData, setModData] = useState<{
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
  } | null>(null);
  const [newWordTerm, setNewWordTerm] = useState('');
  const [newWordMatchType, setNewWordMatchType] = useState<'contains' | 'exact' | 'regex'>(
    'contains',
  );
  const [newBanHash, setNewBanHash] = useState('');
  const [newBanReason, setNewBanReason] = useState('');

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
      return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية، يرجى المحاولة مجدداً.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'تسجيل الدخول بحساب Google غير مفعّل حالياً في Firebase Console.';
    }
    if (code === 'auth/network-request-failed') {
      return 'تعذر الاتصال بخوادم Google، يرجى التحقق من اتصال الإنترنت.';
    }
    const suffix = code ? ` (${code})` : '';
    return isIframe
      ? `تعذر تسجيل الدخول داخل إطار المعاينة${suffix}. جرّب فتح الصفحة في تبويب مستقل أو السماح بالنوافذ المنبثقة.`
      : `تعذر تسجيل الدخول بحساب Google${suffix}.`;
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
        msg
          ? `تعذر التحقق من صلاحيات الإدارة: ${msg}`
          : 'تعذر التحقق من صلاحيات الإدارة',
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
      showToast('يرجى تهيئة المصادقة الثنائية أولاً', 'error');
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
    const data = await fetchAdminMessagesAndReplies(msgSearch, msgStatusFilter);
    setMsgList(data.messages);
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
  }, [totpSessionToken]);

  useEffect(() => {
    if (!totpSessionToken) return;
    if (activeTab === 'overview') loadOverview();
    if (activeTab === 'messages') loadMessages();
    if (activeTab === 'reports') loadReports();
    if (activeTab === 'moderation') loadModeration();
  }, [activeTab, totpSessionToken, loadOverview, loadMessages, loadReports, loadModeration]);

  if (routeAllowed === null) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-[#6B5E62]">
        جارٍ التحقق...
      </div>
    );
  }

  if (!routeAllowed) {
    return <LegalPages page="404" onBack={onBackHome} onOpenCompose={onBackHome} />;
  }

  if (!authReady) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center text-sm text-[#6B5E62]">
        جارٍ تهيئة المصادقة...
      </div>
    );
  }

  // Gate 1: Google Sign-In
  if (!firebaseUser) {
    const isIframe = typeof window !== 'undefined' && window.self !== window.top;
    return (
      <div className="max-w-md mx-auto px-4 py-20">
        <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-7 text-center space-y-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#F5ECEE] dark:bg-[#2C151B] text-[#791C2E] dark:text-[#E37589] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
              لوحة إدارة حزمة
            </h1>
            <p className="text-xs sm:text-sm text-[#6B5E62] dark:text-[#A9989E]">
              الوصول مقصور على مالك المنصة مع التحقق الثنائي الإلزامي (2FA).
            </p>
          </div>
          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-[#2C151B] p-3.5 text-xs text-red-800 dark:text-red-200 text-start leading-relaxed"
            >
              {authError}
            </div>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={authLoading}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[46px] rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {authLoading ? 'جارٍ فتح نافذة Google...' : 'تسجيل الدخول بحساب Google'}
            </button>
            {authError && !isIframe && (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleRedirectSignIn}
                className="w-full min-h-[40px] rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold text-[#1A1416] dark:text-[#F5F1ED] hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] cursor-pointer"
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
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-[#2C151B] p-6 space-y-3">
          <p className="text-sm font-semibold text-red-800 dark:text-red-200">{sessionError}</p>
          <p className="text-xs text-[#6B5E62] dark:text-[#A9989E]">{firebaseUser.email}</p>
          <button
            type="button"
            onClick={() => logOut()}
            className="min-h-[40px] px-4 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold cursor-pointer"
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
        <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-7 space-y-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-[#791C2E] dark:text-[#E37589]" />
              <h1 className="text-lg font-bold">التحقق الثنائي (TOTP 2FA)</h1>
            </div>
            <button
              type="button"
              onClick={() => logOut()}
              className="text-xs text-[#6B5E62] hover:text-red-600 cursor-pointer"
            >
              خروج
            </button>
          </div>

          <p className="text-xs text-[#6B5E62] dark:text-[#A9989E]">
            الحساب: <span dir="ltr">{adminSession?.email ?? firebaseUser.email}</span>
          </p>

          {adminSession && !adminSession.totpEnabled && !totpSetupInfo && (
            <div className="space-y-3">
              <p className="text-sm text-[#1A1416] dark:text-[#F5F1ED]">
                لحماية لوحة الإدارة، يجب ربط تطبيق المصادقة (Google Authenticator أو Apple Passwords) أولاً.
              </p>
              <button
                type="button"
                disabled={totpBusy}
                onClick={handleInitTotpSetup}
                className="w-full min-h-[44px] rounded-xl bg-[#791C2E] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer"
              >
                إنشاء مفتاح المصادقة الثنائية
              </button>
            </div>
          )}

          {totpSetupInfo && (
            <div className="rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] p-4 space-y-3">
              <p className="text-xs font-semibold">أضف هذا المفتاح في تطبيق المصادقة:</p>
              <div className="flex items-center justify-between gap-2 bg-white dark:bg-[#181214] p-2.5 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125]">
                <code dir="ltr" className="text-xs font-mono break-all select-all">
                  {totpSetupInfo.secret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(totpSetupInfo.secret);
                    showToast('تم نسخ مفتاح 2FA');
                  }}
                  aria-label="نسخ مفتاح 2FA"
                  className="p-1.5 text-[#791C2E] cursor-pointer"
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
                className="w-full min-h-[46px] px-4 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] text-center font-mono text-lg tracking-widest focus:outline-none focus:border-[#791C2E]"
              />
              <button
                type="submit"
                disabled={totpBusy}
                className="w-full min-h-[44px] rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer"
              >
                {totpBusy ? 'جارٍ التحقق...' : 'تأكيد الدخول'}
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

  const handleTogglePin = async (msg: AdminMessageRow) => {
    await adminUpdateMessage(msg.id, { isPinned: !msg.isPinned });
    showToast(msg.isPinned ? 'تم إلغاء التثبيت' : 'تم تثبيت الرسالة');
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
    await adminAddBlockedWord(newWordTerm, newWordMatchType);
    setNewWordTerm('');
    showToast('تمت إضافة الكلمة المحظورة');
    loadModeration();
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
      a.download = `hezma-export.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showToast('تعذر التصدير', 'error');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EAE4E0] dark:border-[#2D2125]">
        <div>
          <h1 className="text-2xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
            لوحة تحكم حزمة
          </h1>
          <p className="text-xs text-[#6B5E62] dark:text-[#A9989E]">
            جلسة محمية بالتحقق الثنائي · <span dir="ltr">{adminSession.email}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTotpSessionToken(null)}
            className="min-h-[38px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold cursor-pointer"
          >
            قفل الجلسة
          </button>
          <button
            type="button"
            onClick={() => logOut()}
            className="min-h-[38px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold text-red-600 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#FAF9F6] dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125]">
        {[
          { id: 'overview', label: 'نظرة عامة', icon: BarChart3 },
          { id: 'messages', label: 'الرسائل والردود', icon: FileText },
          { id: 'reports', label: 'البلاغات', icon: ShieldAlert },
          { id: 'moderation', label: 'الرقابة والأمان', icon: Sliders },
          { id: 'export', label: 'التصدير', icon: Download },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#791C2E] dark:bg-[#B5334C] text-white'
                  : 'text-[#6B5E62] dark:text-[#A9989E] hover:text-[#1A1416] dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'إجمالي الرسائل', value: analytics.totalMessages },
              { label: 'إجمالي الردود', value: analytics.totalReplies },
              { label: 'بانتظار المراجعة', value: analytics.pendingReviewCount },
              { label: 'بلاغات مفتوحة', value: analytics.openReportsCount },
              { label: 'رسائل اليوم', value: analytics.todayMessagesCount },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-5 space-y-1"
              >
                <p className="text-xs text-[#6B5E62] dark:text-[#A9989E]">{kpi.label}</p>
                <p className="text-2xl font-bold tabular-nums text-[#791C2E] dark:text-[#E37589]">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-6 space-y-4">
            <h2 className="text-base font-bold">نشاط الرسائل (آخر 7 أيام)</h2>
            {analytics.dailyTrend.length === 0 ? (
              <p className="text-xs text-[#6B5E62]">لا توجد بيانات كافية بعد.</p>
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
                        className="w-full max-w-[44px] rounded-t-lg bg-[#791C2E] dark:bg-[#B5334C]"
                      />
                      <span dir="ltr" className="text-[11px] font-mono text-[#6B5E62]">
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
              className="flex-1 min-h-[42px] px-4 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] text-sm"
            />
            <select
              value={msgStatusFilter}
              onChange={(e) => setMsgStatusFilter(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] text-sm"
            >
              <option value="all">جميع الحالات</option>
              <option value="published">منشور (published)</option>
              <option value="pending">قيد الانتظار (pending)</option>
              <option value="under_review">قيد المراجعة (under_review)</option>
              <option value="hidden">مخفي (hidden)</option>
              <option value="deleted">محذوف (deleted)</option>
            </select>
            <button
              type="button"
              onClick={loadMessages}
              className="min-h-[42px] px-4 rounded-xl bg-[#791C2E] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer"
            >
              تحديث
            </button>
          </div>

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#F5ECEE] dark:bg-[#2C151B] text-xs">
              <span className="font-bold">تم تحديد {selectedIds.size}:</span>
              <button
                type="button"
                onClick={() => handleBulkAction('published')}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#181214] font-semibold cursor-pointer"
              >
                نشر المحدد
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('hidden')}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#181214] font-semibold cursor-pointer"
              >
                إخفاء المحدد
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('deleted')}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#181214] text-red-600 font-semibold cursor-pointer"
              >
                حذف ناعم
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('hard_delete')}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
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
                  className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-4 space-y-3"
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
                        className="mt-1 accent-[#791C2E]"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[#791C2E] dark:text-[#E37589] text-sm">
                            إلى: {m.recipientName}
                          </span>
                          <span dir="ltr" className="font-mono text-[#6B5E62]">
                            #{m.shortCode}
                          </span>
                          <span className="text-[#6B5E62]">·</span>
                          <span className="font-semibold">{m.status}</span>
                          <span className="text-[#6B5E62]">·</span>
                          <span className="tabular-nums">بلاغات: {m.reportsCount}</span>
                          <span className="text-[#6B5E62]">·</span>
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
                        className="p-2 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] hover:bg-[#FAF9F6] cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(m)}
                        aria-label="تثبيت"
                        className={`p-2 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] cursor-pointer ${
                          m.isPinned ? 'text-[#791C2E] bg-[#F5ECEE]' : ''
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      {m.status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(m.id, 'published')}
                          aria-label="نشر"
                          className="p-2 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] text-emerald-700 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(m.id, 'hidden')}
                          aria-label="إخفاء"
                          className="p-2 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] text-amber-700 cursor-pointer"
                        >
                          <EyeOff className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStatusChange(m.id, 'deleted')}
                        aria-label="حذف"
                        className="p-2 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {msgReplies.length > 0 && (
                    <div className="ps-6 pt-2 border-t border-[#EAE4E0] dark:border-[#2D2125] space-y-2">
                      <p className="text-xs font-semibold text-[#6B5E62]">
                        الردود ({msgReplies.length}):
                      </p>
                      {msgReplies.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-3 text-xs bg-[#FAF9F6] dark:bg-[#120D0F] p-2.5 rounded-lg"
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
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveEdit}
                className="bg-white dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125] rounded-2xl w-full max-w-lg p-6 space-y-4"
              >
                <h3 className="text-base font-bold">تعديل الرسالة #{editingMsg.shortCode}</h3>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] text-sm"
                />
                <textarea
                  rows={4}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingMsg(null)}
                    className="px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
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
            <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] p-10 text-center text-sm text-[#6B5E62]">
              لا توجد بلاغات مسجلة حالياً.
            </div>
          ) : (
            reportsData.reports.map((rep) => {
              const targetMsg = reportsData.targetMessages.find((m) => m.id === rep.targetId);
              const targetReply = reportsData.targetReplies.find((r) => r.id === rep.targetId);
              return (
                <div
                  key={rep.id}
                  className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#791C2E] dark:text-[#E37589]">
                        {rep.targetType === 'message' ? 'بلاغ على رسالة' : 'بلاغ على رد'}
                      </span>
                      <span>·</span>
                      <span>السبب: {rep.reason}</span>
                      <span>·</span>
                      <span className="font-semibold">الحالة: {rep.status}</span>
                    </div>
                    <span>{formatRelativeArabic(rep.createdAt)}</span>
                  </div>

                  <p className="text-sm bg-[#FAF9F6] dark:bg-[#120D0F] p-3 rounded-xl">
                    {targetMsg?.body || targetReply?.body || 'المحتوى محذوف'}
                  </p>
                  {rep.note && (
                    <p className="text-xs text-[#6B5E62]">ملاحظة المبلّغ: {rep.note}</p>
                  )}

                  {rep.status === 'open' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'dismiss_restore')}
                        className="px-3 py-1.5 rounded-lg border border-[#EAE4E0] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>تجاهل واستعادة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'hide')}
                        className="px-3 py-1.5 rounded-lg border border-[#EAE4E0] text-xs font-semibold cursor-pointer"
                      >
                        إخفاء المحتوى
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'delete')}
                        className="px-3 py-1.5 rounded-lg border border-[#EAE4E0] text-xs font-semibold text-red-600 cursor-pointer"
                      >
                        حذف المحتوى
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep, 'ban_sender')}
                        className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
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

      {/* Tab 4: Moderation & Security Controls */}
      {activeTab === 'moderation' && modData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Site Settings */}
          <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-6 space-y-4">
            <h2 className="text-base font-bold">إعدادات الرقابة والنشر</h2>
            {[
              { key: 'preModerationEnabled', label: 'تفعيل المراجعة المسبقة (Pre-Moderation)' },
              { key: 'submissionsEnabled', label: 'السماح بإرسال رسائل وردود جديدة' },
              { key: 'showTrendingNames', label: 'إظهار قسم الأسماء الأكثر ذكراً اليوم' },
            ].map((toggle) => (
              <label key={toggle.key} className="flex items-center justify-between gap-3 text-sm cursor-pointer">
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
                  className="w-4 h-4 accent-[#791C2E]"
                />
              </label>
            ))}

            <div className="flex items-center justify-between gap-3 text-sm">
              <label htmlFor="threshold-input">حد البلاغات للإخفاء التلقائي</label>
              <input
                id="threshold-input"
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
                className="w-20 px-2.5 py-1.5 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] text-center tabular-nums"
              />
            </div>
          </div>

          {/* Blocked Words */}
          <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-6 space-y-4">
            <h2 className="text-base font-bold">قائمة الكلمات المحظورة</h2>
            <form onSubmit={handleAddBlockedWord} className="flex gap-2">
              <input
                type="text"
                value={newWordTerm}
                onChange={(e) => setNewWordTerm(e.target.value)}
                placeholder="أضف كلمة أو نمطاً..."
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-sm"
              />
              <select
                value={newWordMatchType}
                onChange={(e) =>
                  setNewWordMatchType(e.target.value as 'contains' | 'exact' | 'regex')
                }
                className="px-2.5 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs"
              >
                <option value="contains">يحتوي</option>
                <option value="exact">مطابق</option>
                <option value="regex">Regex</option>
              </select>
              <button
                type="submit"
                className="px-4 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
              >
                إضافة
              </button>
            </form>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {modData.blockedWords.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#FAF9F6] dark:bg-[#120D0F]"
                >
                  <span>
                    {w.term} <span className="text-[#6B5E62]">({w.matchType})</span>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminDeleteBlockedWord(w.id);
                      loadModeration();
                    }}
                    className="text-red-600 cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Banned Hashes */}
          <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-6 space-y-4">
            <h2 className="text-base font-bold">التوقيعات المحظورة (بدون IP خام)</h2>
            <form onSubmit={handleAddBanHash} className="space-y-2">
              <input
                type="text"
                value={newBanHash}
                onChange={(e) => setNewBanHash(e.target.value)}
                placeholder="Actor Token / Hash..."
                dir="ltr"
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-mono"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newBanReason}
                  onChange={(e) => setNewBanReason(e.target.value)}
                  placeholder="سبب الحظر..."
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs"
                />
                <button
                  type="submit"
                  className="px-4 rounded-xl bg-[#791C2E] text-white text-xs font-semibold cursor-pointer"
                >
                  حظر
                </button>
              </div>
            </form>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {modData.bannedHashes.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-[#FAF9F6] dark:bg-[#120D0F]"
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

          {/* Audit Logs */}
          <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-6 space-y-4">
            <h2 className="text-base font-bold">سجل التدقيق الإداري</h2>
            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {modData.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAF9F6] dark:bg-[#120D0F]"
                >
                  <span className="font-mono" dir="ltr">
                    {log.action} ({log.targetType})
                  </span>
                  <span className="text-[#6B5E62]">{formatRelativeArabic(log.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Export */}
      {activeTab === 'export' && (
        <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-6 space-y-4 max-w-xl">
          <h2 className="text-base font-bold">النسخ الاحتياطي وتصدير البيانات</h2>
          <p className="text-sm text-[#6B5E62] dark:text-[#A9989E]">
            صدّر نسخة كاملة من الرسائل والبلاغات بصيغة CSV أو JSON للاحتفاظ بنسخة احتياطية آمنة.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="min-h-[42px] px-5 rounded-xl bg-[#791C2E] text-white text-sm font-semibold cursor-pointer"
            >
              تصدير CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="min-h-[42px] px-5 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-sm font-semibold cursor-pointer"
            >
              تصدير JSON
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
