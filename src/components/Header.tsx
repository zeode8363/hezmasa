import { Moon, PenLine, Search, Sun } from 'lucide-react';
import { HezmaLogo } from './HezmaLogo.tsx';
import type { ThemeMode } from '../utils/localPrefs.ts';

interface HeaderProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenCompose: () => void;
  onFocusSearch: () => void;
  onNavigate: (path: string) => void;
  currentPath: string;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenCompose,
  onFocusSearch,
  onNavigate,
  currentPath,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#EAE4E0] dark:border-[#2D2125] bg-white/88 dark:bg-[#0E0A0B]/88 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
          aria-label="حزمة — الصفحة الرئيسية"
        >
          <HezmaLogo className="w-8 h-8 transition-transform duration-150 group-hover:scale-105" />
          <span className="text-xl font-bold tracking-tight text-[#1A1416] dark:text-[#F5F1ED]">
            حزمة
          </span>
        </a>

        {/* Zone 2: Concise Navigation Links */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6B5E62] dark:text-[#A9989E]"
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#791C2E] dark:hover:text-[#F5F1ED] ${
              currentPath === '/' ? 'text-[#791C2E] dark:text-[#F5F1ED] font-semibold' : ''
            }`}
          >
            الرسائل
          </a>
          <a
            href="/about"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/about');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#791C2E] dark:hover:text-[#F5F1ED] ${
              currentPath === '/about' ? 'text-[#791C2E] dark:text-[#F5F1ED] font-semibold' : ''
            }`}
          >
            عن حزمة
          </a>
          <a
            href="/guidelines"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/guidelines');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#791C2E] dark:hover:text-[#F5F1ED] ${
              currentPath === '/guidelines'
                ? 'text-[#791C2E] dark:text-[#F5F1ED] font-semibold'
                : ''
            }`}
          >
            الإرشادات
          </a>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/privacy');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#791C2E] dark:hover:text-[#F5F1ED] ${
              currentPath === '/privacy' ? 'text-[#791C2E] dark:text-[#F5F1ED] font-semibold' : ''
            }`}
          >
            الخصوصية
          </a>
        </nav>

        {/* Zone 3: Actions (Compact Search + Theme + Primary CTA) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onFocusSearch}
            aria-label="البحث بالاسم"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-[#6B5E62] dark:text-[#A9989E] hover:text-[#1A1416] dark:hover:text-[#F5F1ED] hover:bg-[#FAF9F6] dark:hover:bg-[#181214] transition-colors"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-[#6B5E62] dark:text-[#A9989E] hover:text-[#1A1416] dark:hover:text-[#F5F1ED] hover:bg-[#FAF9F6] dark:hover:bg-[#181214] transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenCompose}
            className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] dark:hover:bg-[#9E2A40] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <PenLine className="w-4 h-4 shrink-0" />
            <span>أرسل رسالة مجهولة</span>
          </button>
        </div>
      </div>
    </header>
  );
}
