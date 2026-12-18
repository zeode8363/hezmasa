import { Bookmark, Moon, PenLine, Search, Sun } from 'lucide-react';
import { HezmaLogo } from './HezmaLogo.tsx';
import { triggerHaptic, type ThemeMode } from '../utils/localPrefs.ts';

interface HeaderProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenCompose: () => void;
  onFocusSearch: () => void;
  onNavigate: (path: string) => void;
  currentPath: string;
  savedCount?: number;
}

export function Header({
  theme,
  onToggleTheme,
  onOpenCompose,
  onFocusSearch,
  onNavigate,
  currentPath,
  savedCount = 0,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF]/92 dark:bg-[#181213]/92 backdrop-blur-safari">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Brand Logo */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="flex items-center gap-2 whitespace-nowrap shrink-0 group min-h-[44px]"
          aria-label="حِزْمَة — الصفحة الرئيسية"
        >
          <HezmaLogo size="sm" />
        </a>

        {/* Navigation Links (Desktop) */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6E4F55] dark:text-[#D6C9C4]"
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#C42348] ${
              currentPath === '/' ? 'text-[#791C2E] dark:text-[#F8F6EF] font-bold' : ''
            }`}
          >
            الرسايل
          </a>
          <a
            href="/saved"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/saved');
            }}
            className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors hover:text-[#C42348] ${
              currentPath === '/saved' ? 'text-[#791C2E] dark:text-[#F8F6EF] font-bold' : ''
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>الرسايل المحفوظة</span>
            {savedCount > 0 && (
              <span className="text-[11px] tabular-nums text-[#C42348] font-bold">
                ({savedCount})
              </span>
            )}
          </a>
          <a
            href="/features"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/features');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#C42348] ${
              currentPath === '/features' || currentPath === '/updates' || currentPath === '/changelog'
                ? 'text-[#791C2E] dark:text-[#F8F6EF] font-bold'
                : ''
            }`}
          >
            مميزات حِزْمَة
          </a>
          <a
            href="/about"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/about');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#C42348] ${
              currentPath === '/about' ? 'text-[#791C2E] dark:text-[#F8F6EF] font-bold' : ''
            }`}
          >
            عن حِزْمَة
          </a>
          <a
            href="/guidelines"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/guidelines');
            }}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#C42348] ${
              currentPath === '/guidelines' ? 'text-[#791C2E] dark:text-[#F8F6EF] font-bold' : ''
            }`}
          >
            الإرشادات
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onFocusSearch}
            aria-label="دوّر اسمك"
            title="دوّر اسمك"
            className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348] hover:border-[#C42348]/40 transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/saved')}
            aria-label="الرسايل المحفوظة"
            className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-[#6E4F55] dark:text-[#D6C9C4] cursor-pointer"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onToggleTheme();
            }}
            aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الليلي'}
            className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-[#6E4F55] dark:text-[#EDE8D0] hover:text-[#C42348] dark:hover:text-[#F8F6EF] hover:border-[#C42348]/40 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onOpenCompose();
            }}
            className="min-h-[40px] px-3 sm:px-4 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-sm"
          >
            <PenLine className="w-4 h-4 shrink-0" />
            <span>أرسل رسالة</span>
          </button>
        </div>
      </div>
    </header>
  );
}
