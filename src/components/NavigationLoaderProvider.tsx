import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

interface NavigationLoaderContextValue {
  navigating: boolean;
  startNavigation: () => void;
  finishNavigation: () => void;
}

const NavigationLoaderContext = createContext<NavigationLoaderContextValue>({
  navigating: false,
  startNavigation: () => {},
  finishNavigation: () => {},
});

export function NavigationLoaderProvider({
  currentPath,
  children,
}: {
  currentPath: string;
  children: ReactNode;
}) {
  const [navigating, setNavigating] = useState(false);
  const timerRef = useRef<number | null>(null);
  const prevPathRef = useRef(currentPath);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const finishNavigation = useCallback(() => {
    clearTimer();
    setNavigating(false);
  }, []);

  const startNavigation = useCallback(() => {
    clearTimer();
    setNavigating(true);
    // Safety auto-dismiss so the progress bar can never get stuck
    timerRef.current = window.setTimeout(() => {
      setNavigating(false);
    }, 600);
  }, []);

  useEffect(() => {
    if (prevPathRef.current !== currentPath) {
      prevPathRef.current = currentPath;
      startNavigation();
    }
  }, [currentPath, startNavigation]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const href = anchor.getAttribute('href') ?? '';
      if (
        !href ||
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('javascript:')
      ) {
        return;
      }
      try {
        const dest = new URL(anchor.href, window.location.origin);
        if (dest.origin === window.location.origin && dest.pathname !== window.location.pathname) {
          startNavigation();
        }
      } catch {
        // Ignore invalid URLs
      }
    };
    document.addEventListener('click', onDocClick, { capture: true });
    return () => {
      document.removeEventListener('click', onDocClick, { capture: true });
      clearTimer();
    };
  }, [startNavigation]);

  return (
    <NavigationLoaderContext.Provider value={{ navigating, startNavigation, finishNavigation }}>
      {navigating && (
        <div
          aria-hidden="true"
          className="fixed top-0 inset-x-0 z-[100] h-[3px] pointer-events-none overflow-hidden bg-transparent"
        >
          <div className="h-full w-full bg-[#C42348] animate-hezma-nav-bar" />
        </div>
      )}
      {children}
    </NavigationLoaderContext.Provider>
  );
}

export function useNavigationLoader() {
  return useContext(NavigationLoaderContext);
}
