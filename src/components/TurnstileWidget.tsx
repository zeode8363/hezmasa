import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => boolean | void;
          'timeout-callback'?: () => void;
          'unsupported-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
          retry?: 'auto' | 'never';
        },
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

interface TurnstileWidgetProps {
  siteKey: string | null;
  onToken: (token: string) => void;
  theme?: 'light' | 'dark';
}

const DOMAIN_OR_KEY_ERROR_PREFIXES = ['110200', '400020', '400070'];

export function TurnstileWidget({ siteKey, onToken, theme = 'light' }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    setStatusMessage(null);

    const safeRemove = () => {
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      safeRemove();
      try {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          retry: 'auto',
          callback: (token) => {
            if (!cancelled) {
              setStatusMessage(null);
              onTokenRef.current(token);
            }
          },
          'expired-callback': () => {
            if (!cancelled) onTokenRef.current('');
          },
          'timeout-callback': () => {
            if (!cancelled) onTokenRef.current('');
          },
          'unsupported-callback': () => {
            if (!cancelled) {
              onTokenRef.current('');
              setStatusMessage('متصفحك الحالي ما يدعم التحقق الأمني التلقائي.');
            }
          },
          'error-callback': (errorCode?: string) => {
            if (!cancelled) {
              onTokenRef.current('');
              const code = String(errorCode ?? '');
              const isConfigError = DOMAIN_OR_KEY_ERROR_PREFIXES.some((p) => code.startsWith(p));
              if (isConfigError) {
                safeRemove();
                setStatusMessage(
                  'التحقق الأمني (Turnstile) مو مفعّل لهالنطاق الحين، وبيشتغل تلقائي على الرابط الرسمي.',
                );
              } else {
                setStatusMessage('ما ضبط التحقق الأمني الحين، جرّب بعد شوي.');
              }
            }
            // Return true so Turnstile treats the error as handled and does not throw uncaught Script error.
            return true;
          },
        });
      } catch {
        if (!cancelled) {
          onTokenRef.current('');
          setStatusMessage('ما قدرنا نجهّز التحقق الأمني الحين.');
        }
      }
    };

    if (window.turnstile) {
      renderWidget();
      return () => {
        cancelled = true;
        safeRemove();
      };
    }

    const handleScriptError = () => {
      if (!cancelled) {
        onTokenRef.current('');
        setStatusMessage('ما قدرنا نحمّل أداة التحقق الأمني، جرّب تحدّث الصفحة.');
      }
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile="true"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.dataset['turnstile'] = 'true';
      script.addEventListener('load', renderWidget, { once: true });
      script.addEventListener('error', handleScriptError, { once: true });
      document.head.appendChild(script);
    } else {
      existing.addEventListener('load', renderWidget, { once: true });
      existing.addEventListener('error', handleScriptError, { once: true });
    }

    return () => {
      cancelled = true;
      existing?.removeEventListener('load', renderWidget);
      existing?.removeEventListener('error', handleScriptError);
      safeRemove();
    };
  }, [siteKey, theme]);

  if (!siteKey) return null;

  return (
    <div className="my-2">
      <div ref={containerRef} />
      {statusMessage && (
        <p className="mt-1.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#EDE8D0]/60 dark:bg-[#2A151A] px-3 py-2 text-xs text-[#6E4F55] dark:text-[#EDE8D0] leading-relaxed">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
