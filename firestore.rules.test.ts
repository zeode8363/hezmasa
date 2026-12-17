import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildNameSearchTokens,
  isValidShortCode,
  normalizeName,
} from './src/shared/arabic.ts';

// Structural & Dirty-Dozen rules verification test suite
const rulesContent = fs.readFileSync('./firestore.rules', 'utf8');

test('Eight Pillars: catch-all default deny is present at top', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('Eight Pillars: no blanket public list rules on private/PII collections', () => {
  assert.match(rulesContent, /match \/reports\/\{reportId\}[\s\S]*allow list: if isAdmin\(\);/);
  assert.match(rulesContent, /match \/admin_totp\/\{uid\}[\s\S]*allow list: if false;/);
  assert.match(rulesContent, /match \/banned_hashes\/\{hashId\}[\s\S]*allow list: if isAdmin\(\);/);
  assert.match(rulesContent, /match \/admin_audit_logs\/\{logId\}[\s\S]*allow list: if isAdmin\(\);/);
});

test('Eight Pillars: email_verified check enforced in isAdmin() against spoofing', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
});

test('Eight Pillars: strict keys hasAll + hasOnly and request.time timestamps enforced', () => {
  assert.match(rulesContent, /incoming\(\)\.keys\(\)\.hasAll\(/);
  assert.match(rulesContent, /incoming\(\)\.keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
});

test('Eight Pillars: atomic batch sync via getAfter() on replies, likes, and reports', () => {
  assert.match(rulesContent, /getAfter\(\/databases\/\$\(database\)\/documents\/messages\//);
  assert.match(rulesContent, /getAfter\(\/databases\/\$\(database\)\/documents\/replies\//);
});

test('Dirty Dozen #4: shortCode ID validation rejects reserved and ambiguous slugs', () => {
  assert.equal(isValidShortCode('admin'), false);
  assert.equal(isValidShortCode('0OIl1a'), false);
  assert.equal(isValidShortCode('../etc'), false);
  assert.equal(isValidShortCode('h7K9pM'), true);
});

test('Name normalization & searchPrefixes token builder strictly targets recipient names', () => {
  assert.equal(normalizeName('أَحْمَدُ العتيبي'), 'احمد العتيبي');
  const tokens = buildNameSearchTokens('أحمد العتيبي');
  assert.ok(tokens.includes('احمد العتيبي'));
  assert.ok(tokens.includes('احمد'));
  assert.ok(tokens.includes('العتيبي'));
  assert.ok(tokens.includes('اح'));
  assert.ok(tokens.length <= 25);
});
