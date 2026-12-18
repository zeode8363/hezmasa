import React from 'react';
import { Home, Search, PenSquare, Sparkles, Sun, Moon } from 'lucide-react';
import type { ThemeMode } from '../utils/localPrefs.ts';
import { triggerHaptic } from '../utils/localPrefs.ts';

interface MobileBottomBarProps {
  activePath: string;
  theme: ThemeMode;
  onGoHome: () => void;
  onFocusSearch: () => void;
  onOpenCompose: () => void;
  onOpenFeatures: () => void;
  onToggleTheme: () => void;
}

export function MobileBottomBar({
  activePath,
  theme,
  onGoHome,
  onFocusSearch,
  onOpenCompose,
  onOpenFeatures,
  onToggleTheme,
}: MobileBottomBarProps) {
  const isHome = activePath === '/';
  const isFeatures =
    activePath === '/features' || activePath === '/updates' || activePath === '/changelog';

  return (
    <nav
      aria-label="التنقل السريع"
      className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFFFF]/95 dark:bg-[#22191B]/95 backdrop-blur-safari border-t border-[#E4DBC3] dark:border-[#3A262B] safe-pb"
    >
      <div className="grid grid-cols-5 h-14 max-w-md mx-auto">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onGoHome();
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] cursor-pointer transition-colors ${
            isHome
              ? 'text-[#C42348]'
              : 'text-[#6E4F55] dark:text-[#D6C9C4]'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>الرئيسية</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onFocusSearch();
          }}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348] cursor-pointer transition-colors"
        >
          <Search className="w-5 h-5" />
          <span>دوّر اسمك</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onOpenCompose();
          }}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold min-h-[44px] text-[#791C2E] dark:text-[#F8F6EF] cursor-pointer"
        >
          <span className="inline-flex items-center justify-center w-8 h-6 rounded-lg bg-[#C42348] text-white shadow-sm">
            <PenSquare className="w-3.5 h-3.5" />
          </span>
          <span>أرسل</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onOpenFeatures();
          }}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] cursor-pointer transition-colors ${
            isFeatures
              ? 'text-[#C42348]'
              : 'text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348]'
          }`}
        >
          <Sparkles className="w-5 h-5" />
          <span>المميزات</span>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onToggleTheme();
          }}
          aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الليلي'}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348] cursor-pointer transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          <span>{theme === 'dark' ? 'فاتح' : 'ليلي'}</span>
        </button>
      </div>
    </nav>
  );
}
