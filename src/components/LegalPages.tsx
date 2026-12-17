import { ArrowRight, Shield } from 'lucide-react';

interface LegalPageProps {
  page: 'about' | 'terms' | 'privacy' | 'guidelines' | '404';
  onBack: () => void;
  onOpenCompose: () => void;
}

export function LegalPages({ page, onBack, onOpenCompose }: LegalPageProps) {
  if (page === '404') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <p className="text-5xl font-bold text-[#791C2E] dark:text-[#E37589] tabular-nums">404</p>
        <h1 className="text-2xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
          الصفحة غير موجودة
        </h1>
        <p className="text-sm text-[#6B5E62] dark:text-[#A9989E]">
          الرابط الذي طلبته غير متاح أو قد تم نقله. يمكنك العودة إلى الصفحة الرئيسية والبحث باسمك.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 rounded-xl bg-[#791C2E] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer"
        >
          العودة إلى الرئيسية
        </button>
      </div>
    );
  }

  const contentMap = {
    about: {
      title: 'عن منصة حزمة | Hezma',
      subtitle: 'مساحة عربية هادئة للرسائل المجهولة الموجهة بالاسم.',
      sections: [
        {
          heading: 'فكرة حزمة',
          body: 'وُلدت حزمة لتكون صندوق رسائل مفتوحاً وأنيقاً، يتيح لأي شخص كتابة كلمة امتنان أو اعتذار أو خاطرة صادقة موجهة إلى اسم محدد دون الحاجة لإنشاء حساب أو الكشف عن هويته.',
        },
        {
          heading: 'البحث بالاسم فقط',
          body: 'احتراماً لخصوصية الرسائل ومقصدها، يدعم محرك البحث في حزمة مطابقة اسم المستلم فقط مع تطبيع ذكي للهجاء والهمزات والتاء المربوطة، ولا يسمح إطلاقاً بالبحث داخل نصوص الرسائل.',
        },
        {
          heading: 'طلب إزالة محتوى',
          body: 'يمكن لأي زائر الإبلاغ عن أي رسالة أو رد عبر زر الإبلاغ باستخدام الرمز المختصر للرسالة (مثل #h7K9pM)، وتُخفى الرسائل تلقائياً للمراجعة عند بلوغ حد البلاغات المعتمد.',
        },
      ],
    },
    privacy: {
      title: 'سياسة الخصوصية',
      subtitle: 'الخصوصية ليست خياراً إضافياً في حزمة، بل بنية أساسية.',
      sections: [
        {
          heading: 'انعدام البيانات الشخصية (Zero Raw PII)',
          body: 'لا نطلب من الزوار أو المرسلين أي بريد إلكتروني أو رقم هاتف أو تسجيل دخول. كما لا نخزن عناوين IP الخام أو بصمات المتصفح الدائمة.',
        },
        {
          heading: 'توقيعات حماية مؤقتة متجددة يومياً',
          body: 'لإتاحة ميزات الإعجاب ومنع البلاغات المكررة والحد من السبام، يتم اشتقاق بصمة مشفرة أحادية الاتجاه (HMAC-SHA256) بمفتاح يتغير يومياً تلقائياً، مما يمنع تتبع الزوار على المدى الطويل.',
        },
        {
          heading: 'البيانات المحلية في متصفحك',
          body: 'يتم حفظ سجل عمليات البحث الأخيرة وتفضيل المظهر الفاتح/الداكن وحالات الإعجاب في ذاكرة متصفحك المحلية (localStorage) فقط، ويمكنك مسحها بنقرة واحدة في أي وقت.',
        },
      ],
    },
    terms: {
      title: 'شروط الاستخدام',
      subtitle: 'قواعد استخدام منصة حزمة (hezma.sa).',
      sections: [
        {
          heading: 'الالتزام بالاحترام والمسؤولية',
          body: 'باستخدامك منصة حزمة، فإنك تتعهد بعدم إرسال أي محتوى يتضمن تنمراً، تشهيراً، قذفاً، تهديداً، أو تحريضاً، وتتحمل المسؤولية الأخلاقية والقانونية الكاملة عمّا تكتبه.',
        },
        {
          heading: 'حماية البيانات الشخصية',
          body: 'يُمنع منعاً باتاً نشر أرقام الهواتف، أرقام الهويات، الحسابات البنكية، البريد الإلكتروني، أو الروابط الخارجية داخل الرسائل أو الردود.',
        },
        {
          heading: 'حق الإشراف والإزالة',
          body: 'يحق لإدارة المنصة تعديل أو إخفاء أو حذف أي رسالة أو رد يخالف هذه الشروط أو يرد عليه بلاغات موثقة دون إشعار مسبق.',
        },
      ],
    },
    guidelines: {
      title: 'إرشادات المجتمع',
      subtitle: 'نحافظ معاً على بيئة دافئة وآمنة للجميع.',
      sections: [
        {
          heading: 'اختر كلماتٍ تترك أثراً جميلاً',
          body: 'الكلمات المجهولة قد تصنع يوم شخصٍ ما. اجعل رسالتك صادقة، محترمة، وبعيدة عن التجريح.',
        },
        {
          heading: 'لا للتشهير أو كشف الهويات',
          body: 'تجنب ذكر الأسماء الكاملة مقترنة بمعلومات حساسة أو أماكن عمل أو تفاصيل شخصية تكشف هوية الأفراد وتعرضهم للأذى.',
        },
        {
          heading: 'استخدم زر الإبلاغ بمسؤولية',
          body: 'إذا صادفت رسالة مخالفة، أبلغ عنها فوراً. يقوم نظام الحماية التلقائي بتحويل الرسائل المبلغ عنها إلى المراجعة فور تجاوز الحد المسموح.',
        },
      ],
    },
  }[page];

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 sm:py-14 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#6B5E62] dark:text-[#A9989E] hover:text-[#791C2E] dark:hover:text-[#F5F1ED] cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>العودة إلى الرئيسية</span>
      </button>

      <header className="space-y-2 pb-6 border-b border-[#EAE4E0] dark:border-[#2D2125]">
        <h1 className="text-3xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
          {contentMap.title}
        </h1>
        <p className="text-base text-[#6B5E62] dark:text-[#A9989E]">{contentMap.subtitle}</p>
      </header>

      <div className="space-y-7">
        {contentMap.sections.map((sec) => (
          <section key={sec.heading} className="space-y-2">
            <h2 className="text-lg font-bold text-[#791C2E] dark:text-[#E37589]">
              {sec.heading}
            </h2>
            <p className="text-[15.5px] leading-[1.85] text-[#1A1416] dark:text-[#F5F1ED]">
              {sec.body}
            </p>
          </section>
        ))}
      </div>

      <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-[#791C2E] dark:text-[#E37589] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-[#1A1416] dark:text-[#F5F1ED]">
              هل لديك رسالة لطيفة تود إرسالها الآن؟
            </p>
            <p className="text-xs text-[#6B5E62] dark:text-[#A9989E]">
              أرسل رسالتك المجهولة في ثوانٍ دون أي تسجيل.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenCompose}
          className="min-h-[42px] px-5 rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] text-white text-sm font-semibold shrink-0 cursor-pointer"
        >
          اكتب رسالة الآن
        </button>
      </div>
    </div>
  );
}
