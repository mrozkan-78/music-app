import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_BIO_LENGTH,
  validateBio,
  validateEmail,
  validatePassword,
} from './validation.ts';

test('validateEmail rejects empty or invalid emails and accepts valid ones', () => {
  assert.ok(validateEmail(''));
  assert.ok(validateEmail('   '));
  assert.ok(validateEmail('not-an-email'));
  assert.ok(validateEmail('a@b'));
  assert.equal(validateEmail('user@example.com'), null);
  assert.equal(validateEmail('  test.user+1@domain.com.tr  '), null);
});

test('validatePassword checks emptiness and optional minimum length', () => {
  assert.ok(validatePassword(''));
  assert.ok(validatePassword('12345', true));
  assert.equal(validatePassword('12345', false), null);
  assert.equal(validatePassword('123456', true), null);
});

test('validateBio enforces 80-character limit after trimming', () => {
  assert.equal(MAX_BIO_LENGTH, 80);
  assert.equal(validateBio(''), null);
  assert.equal(validateBio('   '), null);
  assert.equal(validateBio('a'.repeat(80)), null);
  assert.equal(validateBio(`  ${'a'.repeat(80)}  `), null);
  assert.ok(validateBio('a'.repeat(81)));
});
