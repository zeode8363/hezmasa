import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { blockedWords, messages, replies, siteSettings } from '../db/schema.ts';
import { normalizeName } from '../shared/arabic.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureInitialSeed(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      console.error('Initial seed error:', err);
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  await db
    .insert(siteSettings)
    .values({
      id: 1,
      preModerationEnabled: false,
      autoHideReportThreshold: 5,
      showTrendingNames: true,
      submissionsEnabled: true,
      maxMessageLength: 600,
      maxReplyLength: 400,
    })
    .onConflictDoNothing();

  const existingCount = await db.select({ value: count() }).from(messages);
  if ((existingCount[0]?.value ?? 0) > 0) {
    return;
  }

  const now = Date.now();
  const sampleMessages = [
    {
      shortCode: 'h7K9pM',
      recipientName: 'أحمد العتيبي',
      body: 'شكراً لأنك كنت السند الهادئ في أصعب أسبوع مر علي هذا العام. وجودك في الفريق يصنع فرقاً حقيقياً دون أن تطلب مقابلاً.',
      cardStyle: 'default',
      likesCount: 28,
      repliesCount: 2,
      minutesAgo: 18,
      sampleReplies: [
        'أحمد يستاهل كل خير فعلاً، تعامله الراقي يترك أثراً طيباً في كل مكان.',
        'أجمل ما يُقال في حق شخص دون علمه.',
      ],
    },
    {
      shortCode: 'n4R8vX',
      recipientName: 'سارة',
      body: 'أتمنى أن تبتسمي اليوم وأنتِ تقرئين هذه السطور. القهوة الصباحية التي أعددتِها لنا قبل الاجتماع أنقذت مزاجنا جميعاً.',
      cardStyle: 'classic',
      likesCount: 19,
      repliesCount: 1,
      minutesAgo: 47,
      sampleReplies: ['اللهم أسعد قلبها أينما كانت.'],
    },
    {
      shortCode: 'm9Q3wZ',
      recipientName: 'نورة القحطاني',
      body: 'ما زلت أحتفظ بنصيحتكِ يوم التخرج: «لا تستعجلي نضج الثمار، الأهم أن تسقي جذوركِ بصبر». لقد صدقتِ في كل حرف.',
      cardStyle: 'dark',
      likesCount: 42,
      repliesCount: 1,
      minutesAgo: 115,
      sampleReplies: ['عبارة تستحق أن تُكتب بماء الذهب.'],
    },
    {
      shortCode: 'k5T2bY',
      recipientName: 'عبدالله',
      body: 'أعتذر عن سوء الفهم الذي حدث بيننا العام الماضي. لم أجد الشجاعة لقولها وجهاً لوجه، لكنني ممتن لكل لحظة أخوة جمعتنا.',
      cardStyle: 'default',
      likesCount: 34,
      repliesCount: 0,
      minutesAgo: 210,
      sampleReplies: [],
    },
    {
      shortCode: 'p6W8cD',
      recipientName: 'ليان',
      body: 'تصاميمكِ الأخيرة تحمل روحاً دافئة وتفاصيل متقنة. استمري، صوتكِ الإبداعي سيصل بعيداً بإذن الله.',
      cardStyle: 'classic',
      likesCount: 15,
      repliesCount: 0,
      minutesAgo: 320,
      sampleReplies: [],
    },
    {
      shortCode: 'r3F7gN',
      recipientName: 'Khalid',
      body: 'Your calm presence during the product launch kept everyone steady. Thank you for always backing up the team.',
      cardStyle: 'default',
      likesCount: 12,
      repliesCount: 0,
      minutesAgo: 480,
      sampleReplies: [],
    },
    {
      shortCode: 'v8J4sP',
      recipientName: 'ريم الشمري',
      body: 'الكتاب الذي أهديتِني إياه صار رفيق مسائي كل يوم. أشكركِ على ذوقكِ الرفيع.',
      cardStyle: 'default',
      likesCount: 9,
      repliesCount: 0,
      minutesAgo: 720,
      sampleReplies: [],
    },
    {
      shortCode: 'z2M6hQ',
      recipientName: 'فيصل',
      body: 'لا تنسَ أن تمنح نفسك استراحة تستحقها بعد هذا التعب الطويل. صحتك وهدوء بالك أولاً.',
      cardStyle: 'dark',
      likesCount: 23,
      repliesCount: 0,
      minutesAgo: 980,
      sampleReplies: [],
    },
  ];

  for (const item of sampleMessages) {
    const createdAt = new Date(now - item.minutesAgo * 60 * 1000);
    const [inserted] = await db
      .insert(messages)
      .values({
        shortCode: item.shortCode,
        recipientName: item.recipientName,
        recipientNameNormalized: normalizeName(item.recipientName),
        body: item.body,
        cardStyle: item.cardStyle,
        status: 'published',
        likesCount: item.likesCount,
        repliesCount: item.sampleReplies.length,
        reportsCount: 0,
        senderHash: 'seed-initial-editorial',
        createdAt,
        updatedAt: createdAt,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted && item.sampleReplies.length > 0) {
      for (let idx = 0; idx < item.sampleReplies.length; idx++) {
        await db.insert(replies).values({
          messageId: inserted.id,
          body: item.sampleReplies[idx],
          status: 'published',
          likesCount: 3 - idx,
          reportsCount: 0,
          senderHash: 'seed-initial-editorial',
          createdAt: new Date(createdAt.getTime() + (idx + 1) * 5 * 60 * 1000),
        });
      }
    }
  }

  await db
    .insert(blockedWords)
    .values([
      { term: 'كلمة_تجريبية_محظورة', normalizedTerm: 'كلمه_تجريبيه_محظوره', matchType: 'contains' },
    ])
    .onConflictDoNothing();
}
