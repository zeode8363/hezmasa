import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyFirebaseIdToken } from './firebase-jwt';

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: string,
  kid = 'test-kid-1',
): string {
  const header = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = toBase64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${body}`);
  signer.end();
  const sig = toBase64Url(signer.sign(privateKey));
  return `${header}.${body}.${sig}`;
}

test('verifyFirebaseIdToken validates legitimate RS256 token and rejects tampered/expired tokens', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const projectId = 'gen-lang-client-0077585102';
  const now = 1_760_000_000;
  const certs = { 'test-kid-1': publicKey };

  const validJwt = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user-uid-123',
      email: 'zeode8363@gmail.com',
      email_verified: true,
      iat: now - 30,
      exp: now + 3600,
      auth_time: now - 30,
    },
    privateKey,
  );

  const verified = await verifyFirebaseIdToken(validJwt, projectId, certs, now);
  assert.equal(verified.uid, 'user-uid-123');
  assert.equal(verified.email, 'zeode8363@gmail.com');
  assert.equal(verified.email_verified, true);

  const expiredJwt = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user-uid-123',
      iat: now - 7200,
      exp: now - 10,
    },
    privateKey,
  );
  await assert.rejects(() => verifyFirebaseIdToken(expiredJwt, projectId, certs, now), /expired/);

  const wrongAudJwt = signTestJwt(
    {
      aud: 'other-project',
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user-uid-123',
      iat: now - 10,
      exp: now + 3600,
    },
    privateKey,
  );
  await assert.rejects(() => verifyFirebaseIdToken(wrongAudJwt, projectId, certs, now), /audience/);
});
