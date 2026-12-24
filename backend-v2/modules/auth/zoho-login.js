const { randomBytes, createHash } = require('node:crypto');
const axios = require('axios');
const clientUrl = require('../../config/clientUrl');
const { accountsUrl } = require('../zoho/zoho.auth');

function config() {
  const { ZOHO_CLIENT_ID: client_id, ZOHO_CLIENT_SECRET: client_secret } = process.env;
  if (!client_id || !client_secret) throw new Error('Missing Zoho credentials');
  const redirect_uri = process.env.ZOHO_LOGIN_REDIRECT_URI || clientUrl() + '/login';
  return { client_id, client_secret, redirect_uri };
}

exports.start = () => {
  const { client_id, redirect_uri } = config();
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(32).toString('base64url');
  const params = new URLSearchParams({
    client_id, redirect_uri, state, scope: 'email', response_type: 'code',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  return { url: accountsUrl() + '/oauth/v2/auth?' + params, verifier, state };
};

exports.verifiedEmail = async ({ code, verifier }) => {
  if (typeof code !== 'string' || !code || code.length > 2048 ||
      typeof verifier !== 'string' || !/^[\w-]{43}$/.test(verifier)) {
    throw new Error('Invalid authorization response');
  }
  const origin = accountsUrl();
  const credentials = config();
  const { data } = await axios.post(origin + '/oauth/v2/token', new URLSearchParams({
    ...credentials, code, code_verifier: verifier, grant_type: 'authorization_code',
  }), { timeout: 10000, maxRedirects: 0 });

  // OIDC code flow: accept ID tokens only directly from the configured TLS endpoint.
  const parts = data.id_token.split('.');
  if (parts.length !== 3 || !parts[2]) throw new Error('Invalid ID token');
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  if (![origin, new URL(origin).hostname].includes(claims.iss) ||
      claims.aud !== credentials.client_id || !claims.sub ||
      (claims.azp && claims.azp !== credentials.client_id) ||
      !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000 ||
      claims.email_verified !== true || typeof claims.email !== 'string' ||
      !claims.email.includes('@')) {
    throw new Error('Invalid Zoho identity');
  }
  return claims.email.trim().toLowerCase();
};
