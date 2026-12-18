import fs from 'node:fs';
import path from 'node:path';
import {
  FEATURES_REGISTRY,
  ROUTE_TO_FEATURE_COVERAGE,
} from '../src/config/features-registry.ts';

const IGNORED_ROUTES = new Set([
  'updates',
  'changelog',
  'admin',
  'api',
  'to',
  'robots.txt',
  'sitemap.xml',
  'manifest.webmanifest',
]);

function extractRoutesFromAppTsx(filePath: string): string[] {
  if (!fs.existsSync(filePath)) return [];
  const source = fs.readFileSync(filePath, 'utf8');
  const routes = new Set<string>(['/']);

  const blockNames = ['isLegalPage', 'isFeaturesPage', 'isKnownPublicRoute'];
  for (const name of blockNames) {
    const idx = source.indexOf(`const ${name}`);
    if (idx === -1) continue;
    const stmtEnd = source.indexOf(';', idx);
    const slice = source.slice(idx, stmtEnd === -1 ? idx + 400 : stmtEnd);
    const literalRegex = /'([a-z0-9-]+)'/g;
    let m: RegExpExecArray | null;
    while ((m = literalRegex.exec(slice)) !== null) {
      const seg = m[1];
      if (!IGNORED_ROUTES.has(seg)) {
        routes.add(`/${seg}`);
      }
    }
  }

  return Array.from(routes);
}

function scanNextAppDir(dir: string, base = ''): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('(') || entry.name.startsWith('[') || entry.name.startsWith('_')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_ROUTES.has(entry.name)) continue;
      results.push(...scanNextAppDir(full, `${base}/${entry.name}`));
    } else if (entry.name === 'page.tsx' || entry.name === 'page.ts') {
      results.push(base || '/');
    }
  }
  return results;
}

function main() {
  const root = process.cwd();
  const strict = process.argv.includes('--strict');
  const validSlugs = new Set(FEATURES_REGISTRY.map((f) => f.slug));

  const discoveredRoutes = new Set<string>([
    ...extractRoutesFromAppTsx(path.join(root, 'src/App.tsx')),
    ...scanNextAppDir(path.join(root, 'src/app')),
  ]);

  const missingRoutes: string[] = [];
  const brokenRefs: string[] = [];

  for (const route of Array.from(discoveredRoutes).sort()) {
    const mappedSlug = ROUTE_TO_FEATURE_COVERAGE[route];
    if (!mappedSlug) {
      missingRoutes.push(route);
    } else if (!validSlugs.has(mappedSlug)) {
      brokenRefs.push(`${route} -> "${mappedSlug}" (slug missing in FEATURES_REGISTRY)`);
    }
  }

  for (const [route, slug] of Object.entries(ROUTE_TO_FEATURE_COVERAGE)) {
    if (!validSlugs.has(slug)) {
      const msg = `${route} -> "${slug}" (slug missing in FEATURES_REGISTRY)`;
      if (!brokenRefs.includes(msg)) brokenRefs.push(msg);
    }
  }

  if (brokenRefs.length > 0) {
    console.error('❌ Broken ROUTE_TO_FEATURE_COVERAGE references:');
    for (const ref of brokenRefs) console.error(`  - ${ref}`);
    process.exit(1);
  }

  if (missingRoutes.length > 0) {
    console.warn('⚠️  Uncovered public routes missing from ROUTE_TO_FEATURE_COVERAGE:');
    for (const r of missingRoutes) console.warn(`  - ${r}`);
    if (strict) process.exit(1);
  } else {
    console.log(
      `✅ All ${discoveredRoutes.size} public routes are covered in ROUTE_TO_FEATURE_COVERAGE.`,
    );
  }

  // Also ensure core features page & registry route are present
  if (!ROUTE_TO_FEATURE_COVERAGE['/features']) {
    console.error('❌ Route "/features" must be mapped in ROUTE_TO_FEATURE_COVERAGE.');
    process.exit(1);
  }
}

main();
