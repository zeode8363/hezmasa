export function Footer({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <footer className="border-t border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-base font-bold text-[#1A1416] dark:text-[#F5F1ED]">
            <span>حزمة</span>
            <span className="text-[#6B5E62] dark:text-[#A9989E] font-normal text-sm" dir="ltr">
              hezma.sa
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#6B5E62] dark:text-[#A9989E]">
            منصة رسائل مجهولة بالاسم — خصوصية كاملة بدون حسابات أو تتبع.
          </p>
        </div>

        <nav
          aria-label="روابط التذييل"
          className="flex flex-wrap items-center gap-5 text-xs sm:text-sm text-[#6B5E62] dark:text-[#A9989E]"
        >
          <a
            href="/about"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/about');
            }}
            className="hover:text-[#791C2E] dark:hover:text-[#F5F1ED] transition-colors"
          >
            عن المنصة
          </a>
          <a
            href="/guidelines"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/guidelines');
            }}
            className="hover:text-[#791C2E] dark:hover:text-[#F5F1ED] transition-colors"
          >
            إرشادات المجتمع
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/terms');
            }}
            className="hover:text-[#791C2E] dark:hover:text-[#F5F1ED] transition-colors"
          >
            شروط الاستخدام
          </a>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/privacy');
            }}
            className="hover:text-[#791C2E] dark:hover:text-[#F5F1ED] transition-colors"
          >
            سياسة الخصوصية
          </a>
        </nav>
      </div>
    </footer>
  );
}
