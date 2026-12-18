import { ArrowRight, Shield } from 'lucide-react';
import type { SitePublicConfig } from '../types.ts';
import { HezmaLogo } from './HezmaLogo.tsx';
import { SocialContactHub } from './SocialContactHub.tsx';

interface LegalPageProps {
  page: 'about' | 'terms' | 'privacy' | 'guidelines' | '404';
  onBack: () => void;
  onOpenCompose: () => void;
  siteConfig?: Partial<SitePublicConfig>;
}

export function LegalPages({ page, onBack, onOpenCompose, siteConfig }: LegalPageProps) {
  if (page === '404') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <div className="flex justify-center">
          <HezmaLogo size="sm" />
        </div>
        <p className="text-5xl font-bold text-[#791C2E] dark:text-[#C42348] tabular-nums">404</p>
        <h1 className="text-2xl font-bold text-[#36171D] dark:text-[#F8F6EF]">
          هالصفحة مو موجودة!
        </h1>
        <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
          الرابط اللي فتحته مو موجود أو يمكن انحذف. ارجع للرئيسية ودوّر على اسمك.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-semibold cursor-pointer transition-colors"
        >
          ارجع للرئيسية
        </button>
      </div>
    );
  }

  const contentMap = {
    about: {
      title: 'عن حِزْمَة | Hezma',
      subtitle: 'مساحة عربية هادية.. للرسايل المجهولة اللي توصلك باسمك.',
      sections: [
        {
          heading: 'وش فكرة حِزْمَة؟',
          body: 'سوينا حِزْمَة عشان تكون صندوق رسايل مفتوح ومرتب، يخلي أي شخص يكتب كلمة شكر، اعتذار، أو فضفضة صادقة باسم شخص معين بدون ما يحتاج يسجّل حساب أو يكشف هويته.',
        },
        {
          heading: 'البحث بالاسم فقط',
          body: 'احتراماً لخصوصية الرسايل وأصحابها، البحث في حِزْمَة يدعم مطابقة اسم المستلم فقط مع مراعاة اختلاف الهمزات والتاء المربوطة، وما يسمح أبداً بالبحث داخل نص الرسايل.',
        },
        {
          heading: 'إدارة رسالتك بسرية تامة',
          body: 'بعد ما ترسل أي رسالة يطلع لك كود سري خاص (HZM-...) مرة وحدة بس وما نحفظ نصه الخام، وتقدر من خلاله تعدّل رسالتك أو تحذفها بعدين بكل خصوصية.',
        },
        {
          heading: 'تبي تطلب حذف رسالة؟',
          body: 'أي زائر يقدر يبلّغ عن أي رسالة أو رد من زر البلاغ ويختار «هالرسالة تخصني وأبي أحذفها الحين»، وتنخفي الرسايل تلقائياً للمراجعة إذا وصلت للحد المعتمد من البلاغات.',
        },
      ],
    },
    privacy: {
      title: 'سياسة الخصوصية',
      subtitle: 'الخصوصية عندنا مو خيار إضافي.. هي أساس حِزْمَة.',
      sections: [
        {
          heading: 'ما نجمع بياناتك الشخصية (Zero Raw PII)',
          body: 'ما نطلب من الزوار أو المرسلين أي إيميل أو رقم جوال أو تسجيل دخول. وبرضو ما نخزّن عناوين IP الخام أو بصمات متصفح دائمة.',
        },
        {
          heading: 'توقيعات حماية مؤقتة وتشفير كود الإدارة',
          body: 'عشان نتيح التفاعل ونمنع البلاغات المكررة والسبام، نشتق بصمة مشفرة باتجاه واحد (HMAC-SHA256) بمفتاح يتغير يومياً تلقائياً. وكود الإدارة السري يُخزّن بتجزئة مشفرة فقط بدون حفظه بنصه الأصلي.',
        },
        {
          heading: 'البيانات المحفوظة في متصفحك',
          body: 'آخر الأسماء اللي بحثت عنها، والرسايل المحفوظة، والوضع الفاتح أو الليلي، وموافقتك على الشروط كلها تنحفظ محلياً في متصفحك (localStorage) فقط، وتقدر تمسحها بأي وقت.',
        },
      ],
    },
    terms: {
      title: 'شروط الاستخدام',
      subtitle: 'قواعد استخدام منصة حِزْمَة (hezma.sa).',
      sections: [
        {
          heading: 'الاحترام والمسؤولية الكاملة',
          body: 'باستخدامك لحِزْمَة، أنت تتعهد إنك ما ترسل أي كلام فيه تنمر، تشهير، قذف، تهديد، أو تحريض، وتتحمل المسؤولية الأخلاقية والقانونية الكاملة عن كل كلمة تكتبها أمام الله ثم وفق الأنظمة المعمول بها.',
        },
        {
          heading: 'حماية البيانات الشخصية',
          body: 'ممنوع تماماً نشر أرقام الجوال، أرقام الهويات، الحسابات البنكية، الإيميلات، أو الروابط وحسابات التواصل بقصد التشهير داخل الرسايل أو الردود.',
        },
        {
          heading: 'الفلترة الآلية وحق الإشراف والحذف',
          body: 'المنصة تستخدم أنظمة تصفية آلية ومراجعة إشرافية لحماية الجميع، ويحق للإدارة تعديل أو إخفاء أو حذف أي رسالة أو رد يخالف هالشروط أو توصل عليه بلاغات موثقة بدون إشعار مسبق.',
        },
      ],
    },
    guidelines: {
      title: 'إرشادات المجتمع',
      subtitle: 'كلنا نحافظ على مكان رايق وآمن للجميع.',
      sections: [
        {
          heading: 'اختر كلام يترك أثر حلو',
          body: 'الكلمة المجهولة ممكن تسعد يوم شخص كامل. خلّ رسالتك صادقة، محترمة، وبعيدة عن التجريح.',
        },
        {
          heading: 'لا للتشهير أو كشف الهويات',
          body: 'ابتعد عن ذكر الأسماء الكاملة مع تفاصيل حساسة أو جهات عمل أو معلومات شخصية تكشف هوية الأشخاص وتضرهم.',
        },
        {
          heading: 'استخدم البلاغ بمسؤولية',
          body: 'إذا شفت رسالة مخالفة أو تخصك وتبي تحذفها، بلّغ عنها على طول. نظام الحماية يحوّلها للمراجعة العاجلة ويخفيها أول ما تتجاوز الحد المسموح.',
        },
      ],
    },
  }[page];

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 sm:py-14 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 min-h-[44px] text-sm font-medium text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#791C2E] dark:hover:text-[#F8F6EF] cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>ارجع للرئيسية</span>
      </button>

      <header className="space-y-2 pb-6 border-b border-[#E4DBC3] dark:border-[#3A262B]">
        <h1 className="text-3xl font-bold text-[#36171D] dark:text-[#F8F6EF]">
          {contentMap.title}
        </h1>
        <p className="text-base text-[#6E4F55] dark:text-[#D6C9C4]">{contentMap.subtitle}</p>
      </header>

      <div className="space-y-7">
        {contentMap.sections.map((sec) => (
          <section key={sec.heading} className="space-y-2">
            <h2 className="text-lg font-bold text-[#791C2E] dark:text-[#E56783]">
              {sec.heading}
            </h2>
            <p className="text-[15.5px] leading-[1.85] text-[#36171D] dark:text-[#F8F6EF]">
              {sec.body}
            </p>
          </section>
        ))}
      </div>

      <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#EDE8D0]/60 dark:bg-[#22191B] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#791C2E] dark:text-[#C42348] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-[#36171D] dark:text-[#F8F6EF]">
              عندك كلمة حلوة بخاطرك وتبي ترسلها الحين؟
            </p>
            <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              اكتب رسالتك المجهولة بثواني وبدون أي تسجيل.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenCompose}
          className="min-h-[44px] px-5 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-semibold shrink-0 cursor-pointer transition-colors"
        >
          اكتب رسالة الحين
        </button>
      </div>

      {siteConfig && <SocialContactHub config={siteConfig} variant="card" />}
    </div>
  );
}
