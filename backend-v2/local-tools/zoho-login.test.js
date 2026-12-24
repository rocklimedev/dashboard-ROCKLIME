const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');

test('Zoho and password sign-in share ERP account checks and sessions', async (t) => {
  const user = { userId: 1, email: 'test@example.org', status: 'active',
    password: await bcrypt.hash('correct', 4) };
  const claims = { aud: 'client', iss: 'accounts.zoho.in', sub: '123',
    email: 'Test@example.org', email_verified: true };
  const stub = (name, exports) => {
    const id = require.resolve(name);
    const previous = require.cache[id];
    require.cache[id] = { id, loaded: true, exports };
    t.after(() => { if (previous) require.cache[id] = previous; else delete require.cache[id]; });
  };
  const original = process.env;
  process.env = { ...original, ZOHO_CLIENT_ID: 'client', ZOHO_CLIENT_SECRET: 'secret',
    REFRESH_SECRET: 'test', ZOHO_LOGIN_REDIRECT_URI: 'https://example.org/login' };
  t.after(() => { process.env = original; });
  stub('../modules/zoho/zoho.auth', { accountsUrl: () => 'https://accounts.zoho.in' });
  stub('../models', { User: { findOne: async ({ where }) => where.email === user.email ? user : null },
    ActivityLog: { CONTEXT_TAGS: {}, SUB_CONTEXTS: {} } });
  stub('../middleware/auth', { generateToken: () => 'access' });
  stub('../modules/auth/models/verification-token.model', {});
  stub('../middleware/sendMail', {});
  stub('../utils/activityLogger', async () => {});
  const auth = require('../modules/auth/auth.controller');
  const start = require('../modules/auth/zoho-login').start();
  const params = new URL(start.url).searchParams;
  assert.equal(params.get('state'), start.state);
  assert.equal(params.get('code_challenge'), crypto.createHash('sha256').update(start.verifier).digest('base64url'));
  assert.equal(params.get('client_secret'), null);
  t.mock.method(require('axios'), 'post', async (url, body) => {
    assert.equal(url, 'https://accounts.zoho.in/oauth/v2/token');
    assert.equal(body.get('code_verifier'), start.verifier);
    return { data: { id_token: jwt.sign(claims, 'fixture', { expiresIn: 60 }) } };
  });
  const invoke = async (handler, body) => {
    const res = { status(n) { this.code = n; return this; },
      cookie(name, value) { this[name] = value; }, json(data) { this.data = data; } };
    await handler({ body }, res);
    return res;
  };
  const zoho = () => invoke(auth.zohoLogin, { code: 'abc', verifier: start.verifier });
  const password = (password) => invoke(auth.login, { email: user.email, password });
  const success = await zoho();
  assert.equal(success.code, 200);
  assert.equal(success.data.accessToken, 'access');
  assert.ok(success.refreshToken);
  assert.deepEqual(success.data, (await password('correct')).data);
  assert.equal((await password('wrong')).code, 400);
  user.status = 'inactive';
  assert.equal((await zoho()).code, 403);
  assert.equal((await password('correct')).code, 403);
  user.status = 'active';
  claims.email = 'unknown@example.org';
  assert.equal((await zoho()).code, 403);
  claims.email = user.email;
  claims.email_verified = false;
  assert.equal((await zoho()).code, 400);
  claims.email_verified = true;
  claims.aud = 'other';
  assert.equal((await zoho()).code, 400);
});
