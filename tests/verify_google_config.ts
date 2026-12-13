import assert from 'node:assert/strict';
import { googleConfigured } from '../lib/googleConfig';
const config = {
  ...process.env,
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_OAUTH_ORIGIN: 'https://example.org',
  NEXTAUTH_URL: 'https://example.org/',
};
assert.equal(googleConfigured(config), true);
assert.equal(googleConfigured({ ...config, NEXTAUTH_URL: 'http://127.0.0.1:3100' }), false);
assert.equal(googleConfigured({ ...config, GOOGLE_OAUTH_ORIGIN: 'invalid' }), false);
assert.equal(googleConfigured({ ...config, GOOGLE_CLIENT_SECRET: ' ' }), false);
assert.equal(googleConfigured({ ...config, GOOGLE_OAUTH_ORIGIN: undefined }), true);
console.log('Google origin and credentials configuration checks passed');
