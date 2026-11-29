import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSavedAccountEntry,
  maskEmail,
  upsertSavedAccountList,
} from './savedAccountsPure.ts';

test('maskEmail masks short, medium, and long local parts while preserving domain', () => {
  assert.equal(maskEmail('a@b.com'), 'a***@b.com');
  assert.equal(maskEmail('ab@b.com'), 'a***@b.com');
  assert.equal(maskEmail('john@example.com'), 'j***n@example.com');
  assert.equal(maskEmail('bayram.ozkan@example.com'), 'ba***n@example.com');
  assert.equal(maskEmail('invalid'), 'invalid');
});

test('buildSavedAccountEntry and upsertSavedAccountList never persist tokens to AsyncStorage payload', () => {
  const maliciousInput = {
    userId: 'u-1',
    email: 'user@example.com',
    fullName: 'Test User',
    username: 'testuser',
    localAvatarUri: 'file:///docs/saved_avatars/u-1.jpg',
    refreshToken: 'SUPER_SECRET_REFRESH_TOKEN',
    accessToken: 'SUPER_SECRET_ACCESS_TOKEN',
    token: 'SHOULD_NOT_BE_SAVED',
  };

  const entry = buildSavedAccountEntry(maliciousInput, null, '2026-11-29T00:00:00Z');
  const serialized = JSON.stringify(entry);

  assert.equal(serialized.includes('SUPER_SECRET'), false);
  assert.equal(serialized.includes('refreshToken'), false);
  assert.equal(serialized.includes('accessToken'), false);
  assert.equal(serialized.includes('SHOULD_NOT_BE_SAVED'), false);

  const list = upsertSavedAccountList(
    [
      {
        userId: 'u-2',
        email: 'other@example.com',
        fullName: 'Other',
        username: null,
        lastUsedAt: '2026-11-28T00:00:00Z',
      },
    ],
    maliciousInput,
    '2026-11-29T00:00:00Z'
  );

  assert.equal(list.length, 2);
  assert.equal(list[0].userId, 'u-1');
  assert.equal(JSON.stringify(list).includes('SUPER_SECRET'), false);
});
