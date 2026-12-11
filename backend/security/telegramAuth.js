/**
 * Telegram Mini App authentication.
 *
 * The client sends `window.Telegram.WebApp.initData` in the `x-telegram-init-data`
 * header. The server recomputes its HMAC-SHA256 signature with a key derived from
 * BOT_TOKEN (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app),
 * checks freshness and only then trusts the Telegram user ID inside it.
 *
 * TELEGRAM_AUTH_MODE
 *   required (default in production) — identity comes only from signed initData
 *   optional (default in development) — signed initData wins; otherwise the legacy
 *            `x-telegram-id` header is accepted so the app can be tested in a browser
 */
const crypto = require('crypto');

const INIT_DATA_HEADER = 'x-telegram-init-data';
const DEFAULT_MAX_AGE_SEC = 24 * 60 * 60;

function getAuthMode() {
  const configured = String(process.env.TELEGRAM_AUTH_MODE || '').trim().toLowerCase();
  if (configured === 'required' || configured === 'optional') {
    return configured;
  }
  return process.env.NODE_ENV === 'production' ? 'required' : 'optional';
}

function safeEqualHex(a, b) {
  const left = Buffer.from(String(a), 'hex');
  const right = Buffer.from(String(b), 'hex');
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

/**
 * Validates a raw initData string. Returns { user, authDate } or null.
 */
function validateInitData(initData, botToken, maxAgeSec = DEFAULT_MAX_AGE_SEC) {
  if (!initData || !botToken || typeof initData !== 'string' || initData.length > 4096) {
    return null;
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) {
    return null;
  }
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!safeEqualHex(expectedHash, hash)) {
    return null;
  }

  const authDate = Number(params.get('auth_date'));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > maxAgeSec) {
    return null;
  }

  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!user || !user.id) {
      return null;
    }
    return { user, authDate };
  } catch (error) {
    return null;
  }
}

/**
 * Express middleware: attaches req.telegramAuth = { verified, telegramId, user }.
 * Never rejects by itself — handlers and the ownership guard decide what needs identity.
 */
function telegramAuth(req, res, next) {
  const maxAge = Number(process.env.TELEGRAM_INIT_DATA_MAX_AGE_SEC) || DEFAULT_MAX_AGE_SEC;
  const result = validateInitData(req.get(INIT_DATA_HEADER), process.env.BOT_TOKEN, maxAge);

  if (result) {
    req.telegramAuth = { verified: true, telegramId: String(result.user.id), user: result.user };
  } else if (getAuthMode() === 'optional') {
    const legacyId = String(req.get('x-telegram-id') || '').trim();
    req.telegramAuth = { verified: false, telegramId: legacyId, user: null };
  } else {
    req.telegramAuth = { verified: false, telegramId: '', user: null };
  }

  next();
}

module.exports = {
  INIT_DATA_HEADER,
  getAuthMode,
  telegramAuth,
  validateInitData
};
