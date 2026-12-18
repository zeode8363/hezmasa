import type { SitePublicConfig } from '../types.ts';
import { HezmaLogo } from './HezmaLogo.tsx';
import { SocialContactHub } from './SocialContactHub.tsx';

export function Footer({
  onNavigate,
  siteConfig,
}: {
  onNavigate: (path: string) => void;
  siteConfig?: Partial<SitePublicConfig>;
}) {
  return (
    <footer className="border-t border-[#E4DBC3] dark:border-[#3A262B] bg-[#EDE8D0]/45 dark:bg-[#140E10] mt-16 pb-20 sm:pb-0">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <HezmaLogo size="sm" />
              <span className="ltr-isolate text-[#6E4F55] dark:text-[#D6C9C4] font-mono text-xs">
                hezma.sa
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
              حِزْمَة — مساحة عربية مجهولة، نحترم خصوصيتك ونحب الكلام الطيب.
            </p>
          </div>

          <nav
            aria-label="روابط التذييل"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4]"
          >
            <a
              href="/features"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/features');
              }}
              className="font-semibold text-[#791C2E] dark:text-[#F4B8C4] hover:text-[#C42348] transition-colors min-h-[36px] inline-flex items-center"
            >
              مميزات حِزْمَة
            </a>
            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/about');
              }}
              className="hover:text-[#C42348] transition-colors min-h-[36px] inline-flex items-center"
            >
              عن حِزْمَة
            </a>
            <a
              href="/guidelines"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/guidelines');
              }}
              className="hover:text-[#C42348] transition-colors min-h-[36px] inline-flex items-center"
            >
              إرشادات المجتمع
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/terms');
              }}
              className="hover:text-[#C42348] transition-colors min-h-[36px] inline-flex items-center"
            >
              شروط الاستخدام
            </a>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacy');
              }}
              className="hover:text-[#C42348] transition-colors min-h-[36px] inline-flex items-center"
            >
              سياسة الخصوصية
            </a>
          </nav>
        </div>

        {siteConfig && <SocialContactHub config={siteConfig} variant="footer" />}
      </div>
    </footer>
  );
}
