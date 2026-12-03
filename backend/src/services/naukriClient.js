'use strict';

/**
 * Shared Naukri HTTP client: headers, login, token cache, request helper.
 *
 * Naukri access tokens (nauk_at) expire 1 hour after login. With NAUKRI_EMAIL /
 * NAUKRI_PASSWORD set we log in and cache the token in memory until ~5 min before
 * it expires; otherwise we fall back to NAUKRI_ACCESS_TOKEN (pasted from browser).
 */
const config = require('../config/env');
const AppError = require('../utils/AppError');

const BASE_URL   = 'https://www.naukri.com';
const LOGIN_URL  = `${BASE_URL}/central-login-services/v1/login`;
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';
const TIMEOUT_MS = 30_000;
const REFRESH_MARGIN_S = 5 * 60;

let cached = null; // { token, authMethod }

const baseHeaders = () => ({
  accept: 'application/json',
  'content-type': 'application/json',
  appid: '105',
  clientid: 'd3skt0p',
  systemid: 'Naukri',
  origin: BASE_URL,
  'user-agent': USER_AGENT,
  'x-requested-with': 'XMLHttpRequest',
});

/** Seconds left before a JWT expires (negative = expired, null = unreadable). */
const tokenSecondsLeft = (token) => {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return payload.exp - Math.floor(Date.now() / 1000);
  } catch {
    return null;
  }
};

const readBody = async (res) => {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text; }
};

const errorText = (body) => {
  if (typeof body !== 'object' || body === null) return String(body).slice(0, 300);
  // Naukri puts the useful reason in validationErrors (e.g. "reCaptcha is required")
  const details = [...(body.validationErrors || []), ...(body.fieldValidationErrors || [])]
    .map((e) => e.message || e.field).filter(Boolean);
  const main = (body.message || body.error || '').toString();
  return (details.length ? `${main ? `${main}: ` : ''}${details.join('; ')}` : main || JSON.stringify(body)).slice(0, 300);
};

/** Log in and return a fresh access token (the nauk_at cookie). */
const login = async () => {
  const res = await fetch(LOGIN_URL, {
    method: 'POST',
    // Same headers as naukri.com's own login page (appid 121, systemid jobseeker)
    headers: { ...baseHeaders(), appid: '121', systemid: 'jobseeker', referer: `${BASE_URL}/nlogin/login` },
    body: JSON.stringify({ username: config.naukri.email, password: config.naukri.password }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await readBody(res);
  if (!res.ok) throw new AppError(`Naukri login failed (${res.status}): ${errorText(body)}`, res.status);

  // Token comes back as a Set-Cookie header and/or in body.cookies[]
  const fromHeader = res.headers.getSetCookie()
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('nauk_at='))
    ?.slice('nauk_at='.length);
  const fromBody = Array.isArray(body?.cookies)
    ? body.cookies.find((c) => c.name === 'nauk_at')?.value
    : undefined;

  const token = fromHeader || fromBody;
  if (!token) throw new AppError('Naukri login succeeded but no nauk_at token was returned', 502);
  return token;
};

// After a failed login (wrong password, reCAPTCHA demanded) don't retry for a while:
// repeated failed logins make Naukri demand a captcha / lock the account.
// Persisted (stateStore) so the server and every CLI script share the back-off.
const LOGIN_BACKOFF_MS = 6 * 60 * 60 * 1000;
const state = require('../utils/stateStore');
const loginState = () => state.get('naukriLogin', { blockedUntil: 0, error: null });

const pastedToken = () => {
  const { accessToken } = config.naukri;
  const left = accessToken ? tokenSecondsLeft(accessToken) : null;
  return accessToken && (left === null || left > 60) ? { token: accessToken, authMethod: 'token' } : null;
};

/** Email (throttled) when login fails, so the daily jobs don't silently die. */
const alertLoginFailure = (err) => {
  // Lazy require: alerts → mailer → env; avoids a require cycle at load time
  const { sendAlert } = require('../utils/alerts');
  const captcha = /captcha/i.test(err.message);
  return sendAlert({
    key: captcha ? 'naukri-login:captcha' : 'naukri-login:failed',
    subject: captcha ? '⚠️ NaukriBot: Naukri login needs a CAPTCHA' : '⚠️ NaukriBot: Naukri login failed',
    lines: [
      ['Error', err.message],
      ['Fallback', pastedToken() ? 'Using NAUKRI_ACCESS_TOKEN from .env until it expires' : 'No valid NAUKRI_ACCESS_TOKEN: profile update / jobs / apply will fail'],
      ['Next login attempt', new Date(loginState().blockedUntil).toLocaleString('en-IN', { timeZone: config.naukri.cronTimezone })],
    ],
    fix: captcha
      ? 'Log in once on naukri.com in your browser (solve the captcha), then copy a fresh nauk_at token into NAUKRI_ACCESS_TOKEN in backend/.env.'
      : 'Check NAUKRI_EMAIL / NAUKRI_PASSWORD in backend/.env (accounts that sign in with Google may have no password).',
  }).catch(() => {});
};

/** Return a usable token: cached → fresh login → pasted fallback. */
const getAccessToken = async ({ forceLogin = false } = {}) => {
  if (!forceLogin && cached && (tokenSecondsLeft(cached.token) ?? 0) > REFRESH_MARGIN_S) return cached;

  const { email, password } = config.naukri;
  if (email && password && Date.now() >= loginState().blockedUntil) {
    try {
      cached = { token: await login(), authMethod: 'login' };
      state.set('naukriLogin', null);
      return cached;
    } catch (err) {
      state.set('naukriLogin', { blockedUntil: Date.now() + LOGIN_BACKOFF_MS, error: err.message, at: new Date().toISOString() });
      await alertLoginFailure(err);
      // fall through to the pasted token
    }
  }

  const pasted = pastedToken();
  if (pasted) return pasted;

  const { error: lastLoginError } = loginState();
  if (lastLoginError) throw new AppError(`Naukri login failed (${lastLoginError}) and NAUKRI_ACCESS_TOKEN is missing or expired`, 401);
  if (config.naukri.accessToken) throw new AppError('NAUKRI_ACCESS_TOKEN has expired. Paste a fresh token or set NAUKRI_EMAIL / NAUKRI_PASSWORD', 401);
  throw new AppError('No Naukri credentials: set NAUKRI_EMAIL and NAUKRI_PASSWORD (or NAUKRI_ACCESS_TOKEN) in .env', 400);
};

/** For the status page / scripts. */
const authStatus = () => ({
  loginConfigured: Boolean(config.naukri.email && config.naukri.password),
  loginBlockedUntil: loginState().blockedUntil > Date.now() ? new Date(loginState().blockedUntil) : null,
  lastLoginError: loginState().error,
  pastedTokenSecondsLeft: config.naukri.accessToken ? tokenSecondsLeft(config.naukri.accessToken) : null,
  cachedAuthMethod: cached?.authMethod || null,
});

/**
 * Authenticated request to naukri.com. Retries once with a fresh login on 401.
 *   headers:    extra headers; a value of null removes a default header
 *   authHeader: (token) => authorization value (default "Bearer <token>")
 *   token:      use exactly this token (no login / refresh), e.g. to test a pasted one
 * Returns { status, body, authMethod }.
 */
const request = async (path, { method = 'GET', body, headers = {}, referer, authHeader, token } = {}) => {
  const send = async (auth) => {
    const merged = {
      ...baseHeaders(),
      authorization: authHeader ? authHeader(auth.token) : `Bearer ${auth.token}`,
      cookie: `nauk_at=${auth.token}; is_login=1`,
      ...(referer ? { referer: referer.startsWith('http') ? referer : `${BASE_URL}${referer}` } : {}),
      ...headers,
    };
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== null && v !== undefined)),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { res, body: await readBody(res) };
  };

  let auth = token ? { token, authMethod: 'test' } : await getAccessToken();
  let { res, body: resBody } = await send(auth);

  if (!token && res.status === 401 && auth.authMethod === 'login' && Date.now() >= loginState().blockedUntil) {
    auth = await getAccessToken({ forceLogin: true });
    ({ res, body: resBody } = await send(auth));
  }

  if (!res.ok) {
    throw new AppError(`Naukri ${method} ${path.split('?')[0]} failed (${res.status}): ${errorText(resBody)}`, res.status);
  }
  return { status: res.status, body: resBody, authMethod: auth.authMethod };
};

module.exports = { BASE_URL, request, getAccessToken, tokenSecondsLeft, authStatus };
