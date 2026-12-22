import assert from 'node:assert/strict';
import test from 'node:test';
import { googleConfigured } from '../lib/googleConfig';

const config: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_OAUTH_ORIGIN: 'https://example.org',
  NEXTAUTH_URL: 'https://example.org/',
};

test('Google is enabled for the configured origin', () => {
  assert.equal(googleConfigured(config), true);
  assert.equal(googleConfigured({ ...config, NEXTAUTH_URL: 'https://example.org:443' }), true);
});

test('Google is disabled for different or invalid origins', () => {
  for (const NEXTAUTH_URL of ['http://example.org', 'https://example.org:3100',
    'https://preview.example.org', 'http://127.0.0.1:3100', 'invalid', undefined]) {
    assert.equal(googleConfigured({ ...config, NEXTAUTH_URL }), false, String(NEXTAUTH_URL));
  }
  assert.equal(googleConfigured({ ...config, GOOGLE_OAUTH_ORIGIN: 'invalid' }), false);
});

test('Google requires both credentials', () => {
  for (const value of ['', ' ', undefined]) {
    assert.equal(googleConfigured({ ...config, GOOGLE_CLIENT_ID: value }), false);
    assert.equal(googleConfigured({ ...config, GOOGLE_CLIENT_SECRET: value }), false);
  }
});

test('origin restriction may be omitted for a multi-environment client', () => {
  assert.equal(googleConfigured({
    ...config, GOOGLE_OAUTH_ORIGIN: undefined, NEXTAUTH_URL: 'http://127.0.0.1:3100',
  }), true);
});
