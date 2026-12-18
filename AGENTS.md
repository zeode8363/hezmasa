# Hezma (`حِزْمَة`) Engineering Rules

## Auto-Updating `/features` Page (Standing Rule)
Whenever you add, rename, or remove a **user-facing feature, public route, or toggleable setting** in Hezma:
1. Update `src/config/features-registry.ts` (`FEATURES_REGISTRY`) with:
   - A unique kebab-case `slug`.
   - Authentic **Saudi White Dialect (اللهجة السعودية البيضاء)** `titleAr` and `descriptionAr` (never alter `﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾`).
   - An allowlisted `lucide-react` `iconName` supported by `src/components/FeatureIcon.tsx`.
   - Today's ISO date (`YYYY-MM-DD`) in `addedAt` so the automatic 30-day **«جديد»** badge and monthly timeline stay accurate.
   - Safe relative internal `ctaHref` starting with `/` (never `//`, external URLs, or `javascript:`).
2. If you add a new public route, also map it in `ROUTE_TO_FEATURE_COVERAGE` inside `src/config/features-registry.ts` and add its slug to `RESERVED_SLUGS` in `src/shared/arabic.ts` (and `supabase/migrations/002_site_features.sql`).
3. **Security Rule**: Never put internal secrets, `ADMIN_ROUTE_SLUG`, exact moderation regexes, hash salts, table names, or brute-force thresholds in `FEATURES_REGISTRY`.
4. Run `npm run features:check` and `npm run features:sync` before finishing.
