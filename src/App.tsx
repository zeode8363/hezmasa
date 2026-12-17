import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { ComposeModal } from './components/ComposeModal.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { HomeFeedView } from './components/HomeFeedView.tsx';
import { LegalPages } from './components/LegalPages.tsx';
import { ReportModal } from './components/ReportModal.tsx';
import { ShareCardModal } from './components/ShareCardModal.tsx';
import { SingleMessageView } from './components/SingleMessageView.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { getPublicSiteConfig } from './lib/firestore-service.ts';
import { isValidShortCode } from './shared/arabic.ts';
import type { PublicMessage, SitePublicConfig } from './types.ts';
import { applyTheme, getSavedTheme, type ThemeMode } from './utils/localPrefs.ts';

function AppShell() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [composeOpen, setComposeOpen] = useState(false);
  const [shareMessage, setShareMessage] = useState<PublicMessage | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    type: 'message' | 'reply';
    id: string;
    label: string;
  } | null>(null);
  const [searchFocusTrigger, setSearchFocusTrigger] = useState(0);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const [config, setConfig] = useState<SitePublicConfig>({
    turnstileSiteKey: null,
    showTrendingNames: true,
    submissionsEnabled: true,
    maxMessageLength: 600,
    maxReplyLength: 400,
  });

  useEffect(() => {
    getPublicSiteConfig()
      .then((data) => setConfig(data))
      .catch(() => {});
  }, []);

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

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  const handleFocusSearch = () => {
    if (path !== '/') {
      navigate('/');
      window.setTimeout(() => setSearchFocusTrigger((n) => n + 1), 100);
    } else {
      setSearchFocusTrigger((n) => n + 1);
    }
  };

  const trimmedSlug = path.replace(/^\/+|\/+$/g, '');

  const renderPage = () => {
    if (path === '/' || trimmedSlug === '') {
      return (
        <HomeFeedView
          onOpenCompose={() => setComposeOpen(true)}
          onOpenMessage={(code) => navigate(`/${code}`)}
          onShare={(msg) => setShareMessage(msg)}
          onReport={(msg) =>
            setReportTarget({
              type: 'message',
              id: msg.id,
              label: `الرسالة #${msg.shortCode}`,
            })
          }
          showTrendingNames={config.showTrendingNames}
          searchFocusTrigger={searchFocusTrigger}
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
            onClose={() => navigate('/')}
            onCreated={() => setRefreshTrigger((n) => n + 1)}
            onOpenShareCard={(msg) => setShareMessage(msg)}
            onOpenMessage={(code) => navigate(`/${code}`)}
            turnstileSiteKey={config.turnstileSiteKey}
            maxMessageLength={config.maxMessageLength}
            theme={theme}
          />
        </main>
      );
    }

    if (
      trimmedSlug === 'about' ||
      trimmedSlug === 'terms' ||
      trimmedSlug === 'privacy' ||
      trimmedSlug === 'guidelines'
    ) {
      return (
        <LegalPages
          page={trimmedSlug}
          onBack={() => navigate('/')}
          onOpenCompose={() => setComposeOpen(true)}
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
          theme={theme}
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
        onOpenCompose={() => setComposeOpen(true)}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#0E0A0B] text-[#1A1416] dark:text-[#F5F1ED]">
      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenCompose={() => setComposeOpen(true)}
        onFocusSearch={handleFocusSearch}
        onNavigate={navigate}
        currentPath={path}
      />

      <div className="flex-1">{renderPage()}</div>

      <Footer onNavigate={navigate} />

      <ComposeModal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        onCreated={() => setRefreshTrigger((n) => n + 1)}
        onOpenShareCard={(msg) => {
          setComposeOpen(false);
          setShareMessage(msg);
        }}
        onOpenMessage={(code) => navigate(`/${code}`)}
        turnstileSiteKey={config.turnstileSiteKey}
        maxMessageLength={config.maxMessageLength}
        theme={theme}
      />

      <ShareCardModal message={shareMessage} onClose={() => setShareMessage(null)} />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        turnstileSiteKey={config.turnstileSiteKey}
        theme={theme}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </ErrorBoundary>
  );
}
