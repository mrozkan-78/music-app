import assert from 'node:assert/strict';
import test from 'node:test';
import { isResetPasswordUrl, parseRecoveryUrl } from './recoveryUrl.ts';

test('isResetPasswordUrl detects reset-password and type=recovery URLs', () => {
  assert.equal(isResetPasswordUrl('music://reset-password#access_token=a'), true);
  assert.equal(isResetPasswordUrl('exp://192.168.1.5:8081/--/reset-password?code=123'), true);
  assert.equal(isResetPasswordUrl('music://callback#type=recovery'), true);
  assert.equal(isResetPasswordUrl('music://song/123'), false);
  assert.equal(isResetPasswordUrl(null), false);
});

test('parseRecoveryUrl parses implicit fragment tokens', () => {
  const res = parseRecoveryUrl(
    'music://reset-password#access_token=acc_123&refresh_token=ref_456&type=recovery'
  );
  assert.deepEqual(res, {
    kind: 'implicit',
    accessToken: 'acc_123',
    refreshToken: 'ref_456',
    type: 'recovery',
  });
});

test('parseRecoveryUrl parses PKCE code parameter', () => {
  const res = parseRecoveryUrl(
    'exp://127.0.0.1:8081/--/reset-password?code=pkce_xyz_99'
  );
  assert.deepEqual(res, { kind: 'pkce', code: 'pkce_xyz_99' });
});

test('parseRecoveryUrl maps error params to Turkish messages', () => {
  const expired = parseRecoveryUrl(
    'music://reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  assert.equal(expired.kind, 'error');
  assert.ok(expired.message.includes('süresi dolmuş'));

  const pkceErr = parseRecoveryUrl(
    'music://reset-password?error_description=PKCE+code+verifier+not+found'
  );
  assert.equal(pkceErr.kind, 'error');
  assert.ok(pkceErr.message.includes('aynı telefonda'));
});

test('parseRecoveryUrl handles malformed or adversarial URLs safely', () => {
  assert.deepEqual(parseRecoveryUrl(''), { kind: 'none' });
  assert.deepEqual(parseRecoveryUrl('music://reset-password'), { kind: 'none' });
  assert.deepEqual(parseRecoveryUrl('not a url %ZZ%2'), { kind: 'none' });
  const malformedCode = parseRecoveryUrl('music://reset-password?code=%ZZbad');
  assert.deepEqual(malformedCode, { kind: 'pkce', code: '%ZZbad' });
});
