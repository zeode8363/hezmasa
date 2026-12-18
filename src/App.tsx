import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AnnouncementRenderer } from './components/AnnouncementRenderer.tsx';
import { ComposeModal } from './components/ComposeModal.tsx';
import { DirectionProvider } from './components/DirectionProvider.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FeaturesPage } from './components/FeaturesPage.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { HezmaLogo } from './components/HezmaLogo.tsx';
import { HomeFeedView } from './components/HomeFeedView.tsx';
import { LegalPages } from './components/LegalPages.tsx';
import { MobileBottomBar } from './components/MobileBottomBar.tsx';
import { NameBoardView } from './components/NameBoardView.tsx';
import { NavigationLoaderProvider } from './components/NavigationLoaderProvider.tsx';
import { ReportModal } from './components/ReportModal.tsx';
import { ShareCardModal } from './components/ShareCardModal.tsx';
import { SingleMessageView } from './components/SingleMessageView.tsx';
import { TermsGateModal } from './components/TermsGateModal.tsx';
import { ToastProvider, useToast } from './components/Toast.tsx';
import {
  fetchActiveAnnouncements,
  getPublicSiteConfig,
  subscribeLivePresenceCount,
} from './lib/firestore-service.ts';
import { isValidShortCode } from './shared/arabic.ts';
import { extractXHandle } from './shared/social.ts';
import type { AnnouncementItem, PublicMessage, SitePublicConfig } from './types.ts';
import {
  applyTheme,
  getSavedMessageIds,
  getSavedTheme,
  isTermsAccepted,
  markTermsAccepted,
  triggerHaptic,
  type ThemeMode,
} from './utils/localPrefs.ts';

const DEFAULT_QURAN_BANNER = '﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾';

const DEFAULT_SITE_CONFIG: SitePublicConfig = {
  turnstileSiteKey: null,
  showTrendingNames: true,
  submissionsEnabled: true,
  maxMessageLength: 600,
  maxReplyLength: 400,
  bannerEnabled: true,
  bannerText: DEFAULT_QURAN_BANNER,
  termsVersion: 1,
  announcementEnabled: false,
  announcementText: '',
  repliesEnabled: true,
  reactionsEnabled: true,
  scheduledMessagesEnabled: true,
  maintenanceMode: false,
  allowEditRecipientName: true,
  severeStrikeThreshold: 3,
  blockSocialHandles: true,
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

function AppShell() {
  const { showToast } = useToast();
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [composeOpen, setComposeOpen] = useState(false);
  const [composePrefillName, setComposePrefillName] = useState('');
  const [shareMessage, setShareMessage] = useState<PublicMessage | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    type: 'message' | 'reply';
    id: string;
    label: string;
  } | null>(null);
  const [searchFocusTrigger, setSearchFocusTrigger] = useState(0);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [savedCount, setSavedCount] = useState<number>(() => getSavedMessageIds().length);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [config, setConfig] = useState<SitePublicConfig>(DEFAULT_SITE_CONFIG);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(() =>
    isTermsAccepted(DEFAULT_SITE_CONFIG.termsVersion),
  );

  useEffect(() => {
    getPublicSiteConfig()
      .then((data) => {
        setConfig(data);
        setTermsAccepted(isTermsAccepted(data.termsVersion));
      })
      .catch(() => {});
    fetchActiveAnnouncements().then(setAnnouncements).catch(() => {});
  }, []);

  useEffect(() => {
    return subscribeLivePresenceCount(setOnlineCount);
  }, []);

  // Dynamically sync twitter:site / twitter:creator meta tags with configured X handle
  useEffect(() => {
    const handle = extractXHandle(config.socialX);
    const setMeta = (name: string, value: string | null) => {
      let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!value) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute('name', name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };
    const tag = handle ? `@${handle}` : null;
    setMeta('twitter:site', tag);
    setMeta('twitter:creator', tag);
  }, [config.socialX]);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
      setPath(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const openCompose = useCallback((prefillName = '') => {
    setComposePrefillName(prefillName);
    setComposeOpen(true);
  }, []);

  const closeCompose = useCallback(() => {
    setComposeOpen(false);
    setComposePrefillName('');
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    triggerHaptic(8);
  };

  const handleFocusSearch = () => {
    if (path !== '/') {
      navigate('/');
      window.setTimeout(() => setSearchFocusTrigger((n) => n + 1), 120);
    } else {
      setSearchFocusTrigger((n) => n + 1);
    }
  };

  const handleAcceptTerms = () => {
    markTermsAccepted(config.termsVersion);
    setTermsAccepted(true);
  };

  const trimmedSlug = path.replace(/^\/+|\/+$/g, '');
  const isLegalPage =
    trimmedSlug === 'about' ||
    trimmedSlug === 'terms' ||
    trimmedSlug === 'privacy' ||
    trimmedSlug === 'guidelines';

  const isBoardRoute = trimmedSlug.startsWith('to/') && trimmedSlug.length > 3;
  const decodedBoardName = isBoardRoute
    ? (() => {
        try {
          return decodeURIComponent(trimmedSlug.slice(3)).trim();
        } catch {
          return trimmedSlug.slice(3).trim();
        }
      })()
    : '';

  const isFeaturesPage =
    trimmedSlug === 'features' ||
    trimmedSlug === 'updates' ||
    trimmedSlug === 'changelog';

  const isKnownPublicRoute =
    trimmedSlug === '' ||
    trimmedSlug === 'send' ||
    trimmedSlug === 'saved' ||
    isFeaturesPage ||
    isLegalPage ||
    isBoardRoute ||
    isValidShortCode(trimmedSlug);

  // Skip Terms Gate on legal pages (so visitors can read them before agreeing) and admin slug routes
  const showTermsGate = !termsAccepted && isKnownPublicRoute && !isLegalPage;

  // Allow owner to reach the admin slug even while maintenanceMode is active
  const showMaintenanceView = config.maintenanceMode && isKnownPublicRoute && !isLegalPage;

  const renderPage = () => {
    if (showMaintenanceView) {
      return (
        <main className="max-w-lg mx-auto px-4 py-20 text-center space-y-5">
          <div className="flex justify-center">
            <HezmaLogo size="md" />
          </div>
          <div className="rounded-3xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-8 space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-[#EDE8D0] dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F8F6EF] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#36171D] dark:text-[#F8F6EF]">
              الموقع تحت صيانة خفيفة الحين
            </h1>
            <p className="text-sm leading-relaxed text-[#6E4F55] dark:text-[#D6C9C4]">
              قاعدين نحدّث كم شغلة عشان تطلع لك التجربة أحلى وأأمن، وراجعين لك بعد شوي بإذن الله.
            </p>
            {config.announcementText && (
              <p className="text-xs font-medium px-3 py-2 rounded-xl bg-[#EDE8D0] dark:bg-[#2A151A] text-[#36171D] dark:text-[#EDE8D0]">
                {config.announcementText}
              </p>
            )}
          </div>
        </main>
      );
    }

    if (path === '/' || trimmedSlug === '') {
      return (
        <HomeFeedView
          onOpenCompose={(name) => openCompose(name ?? '')}
          onOpenMessage={(code) => navigate(`/${code}`)}
          onOpenBoard={(name) => navigate(`/to/${encodeURIComponent(name)}`)}
          onShare={(msg) => setShareMessage(msg)}
          onReport={(msg) =>
            setReportTarget({
              type: 'message',
              id: msg.id,
              label: `الرسالة #${msg.shortCode}`,
            })
          }
          showTrendingNames={config.showTrendingNames}
          showLiveStats={config.showLiveStats}
          showQuranCard={config.showQuranCard && config.bannerEnabled}
          quranText={config.bannerText || DEFAULT_QURAN_BANNER}
          onlineCount={onlineCount}
          reactionsEnabled={config.reactionsEnabled}
          searchFocusTrigger={searchFocusTrigger}
          refreshTrigger={refreshTrigger}
          onSavedCountChange={setSavedCount}
        />
      );
    }

    if (trimmedSlug === 'saved') {
      return (
        <HomeFeedView
          savedOnly
          onOpenCompose={(name) => openCompose(name ?? '')}
          onOpenMessage={(code) => navigate(`/${code}`)}
          onOpenBoard={(name) => navigate(`/to/${encodeURIComponent(name)}`)}
          onShare={(msg) => setShareMessage(msg)}
          onReport={(msg) =>
            setReportTarget({
              type: 'message',
              id: msg.id,
              label: `الرسالة #${msg.shortCode}`,
            })
          }
          showTrendingNames={false}
          reactionsEnabled={config.reactionsEnabled}
          searchFocusTrigger={searchFocusTrigger}
          refreshTrigger={refreshTrigger}
          onSavedCountChange={setSavedCount}
        />
      );
    }

    if (isBoardRoute && decodedBoardName) {
      return (
        <NameBoardView
          recipientName={decodedBoardName}
          reactionsEnabled={config.reactionsEnabled}
          socialX={config.socialX}
          onBack={() => navigate('/')}
          onOpenCompose={(name) => openCompose(name)}
          onOpenMessage={(code) => navigate(`/${code}`)}
          onShare={(msg) => setShareMessage(msg)}
          onReport={(msg) =>
            setReportTarget({
              type: 'message',
              id: msg.id,
              label: `الرسالة #${msg.shortCode}`,
            })
          }
          refreshTrigger={refreshTrigger}
        />
      );
    }

    if (trimmedSlug === 'send') {
      return (
        <main className="max-w-4xl mx-auto px-4 py-8">
          <ComposeModal
            open
            inline
            initialRecipientName={composePrefillName}
            onClose={() => navigate('/')}
            onCreated={() => setRefreshTrigger((n) => n + 1)}
            onOpenShareCard={(msg) => setShareMessage(msg)}
            onOpenMessage={(code) => navigate(`/${code}`)}
            turnstileSiteKey={config.turnstileSiteKey}
            maxMessageLength={config.maxMessageLength}
            scheduledMessagesEnabled={config.scheduledMessagesEnabled}
            allowEditRecipientName={config.allowEditRecipientName}
            theme={theme}
          />
        </main>
      );
    }

    if (isFeaturesPage) {
      return (
        <FeaturesPage
          siteConfig={config}
          onNavigate={navigate}
          onFocusSearch={handleFocusSearch}
          onOpenCompose={() => openCompose()}
          onShowToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : 'success')}
        />
      );
    }

    if (isLegalPage) {
      return (
        <LegalPages
          page={trimmedSlug}
          onBack={() => navigate('/')}
          onOpenCompose={() => openCompose()}
          siteConfig={config}
        />
      );
    }

    if (isValidShortCode(trimmedSlug)) {
      return (
        <SingleMessageView
          shortCode={trimmedSlug}
          onBack={() => navigate('/')}
          onShare={(msg) => setShareMessage(msg)}
          onReport={(target) => setReportTarget(target)}
          turnstileSiteKey={config.turnstileSiteKey}
          maxReplyLength={config.maxReplyLength}
          repliesEnabled={config.repliesEnabled}
          reactionsEnabled={config.reactionsEnabled}
          theme={theme}
          onSavedCountChange={setSavedCount}
        />
      );
    }

    // Configurable non-obvious admin route slug (server checks constant-time equality; renders 404 if invalid)
    if (!trimmedSlug.includes('/')) {
      return <AdminDashboard slug={trimmedSlug} onBackHome={() => navigate('/')} />;
    }

    return (
      <LegalPages
        page="404"
        onBack={() => navigate('/')}
        onOpenCompose={() => openCompose()}
      />
    );
  };

  return (
    <NavigationLoaderProvider currentPath={path}>
      <div className="min-h-[100dvh] flex flex-col overflow-x-clip bg-[#F8F6EF] dark:bg-[#181213] text-[#36171D] dark:text-[#F8F6EF] pb-16 sm:pb-0">
        {!showMaintenanceView && (
          <AnnouncementRenderer
            announcements={announcements}
            termsBlocking={showTermsGate}
            onNavigate={navigate}
          />
        )}

        <Header
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenCompose={() => openCompose()}
          onFocusSearch={handleFocusSearch}
          onNavigate={navigate}
          currentPath={path}
          savedCount={savedCount}
        />

        <div className="flex-1">{renderPage()}</div>

        <Footer onNavigate={navigate} siteConfig={config} />

      <MobileBottomBar
        activePath={path}
        theme={theme}
        onGoHome={() => navigate('/')}
        onFocusSearch={handleFocusSearch}
        onOpenCompose={() => openCompose()}
        onOpenFeatures={() => navigate('/features')}
        onToggleTheme={toggleTheme}
      />

      {showTermsGate && (
        <TermsGateModal
          version={config.termsVersion}
          quranText={config.bannerText || DEFAULT_QURAN_BANNER}
          onAccept={handleAcceptTerms}
          onOpenLegal={(legalPath) => navigate(legalPath)}
        />
      )}

      <ComposeModal
        open={composeOpen}
        initialRecipientName={composePrefillName}
        onClose={closeCompose}
        onCreated={() => setRefreshTrigger((n) => n + 1)}
        onOpenShareCard={(msg) => {
          closeCompose();
          setShareMessage(msg);
        }}
        onOpenMessage={(code) => navigate(`/${code}`)}
        turnstileSiteKey={config.turnstileSiteKey}
        maxMessageLength={config.maxMessageLength}
        scheduledMessagesEnabled={config.scheduledMessagesEnabled}
        allowEditRecipientName={config.allowEditRecipientName}
        theme={theme}
      />

      <ShareCardModal
        message={shareMessage}
        socialX={config.socialX}
        onClose={() => setShareMessage(null)}
      />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        turnstileSiteKey={config.turnstileSiteKey}
        theme={theme}
      />
      </div>
    </NavigationLoaderProvider>
  );
}

export default function App() {
  return (
    <DirectionProvider dir="rtl">
      <ErrorBoundary>
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      </ErrorBoundary>
    </DirectionProvider>
  );
}
