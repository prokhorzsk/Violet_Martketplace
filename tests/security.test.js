const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');

const { validateInitData } = require('../backend/security/telegramAuth');
const { createRateLimiter } = require('../backend/security/rateLimit');
const { inputLimits } = require('../backend/security/inputLimits');

const BOT_TOKEN = '123456:TEST_TOKEN';

function signInitData(fields, token = BOT_TOKEN) {
  const params = new URLSearchParams(fields);
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex'));
  return params.toString();
}

const now = () => String(Math.floor(Date.now() / 1000));
const user = JSON.stringify({ id: 42, first_name: 'Ann', username: 'ann' });

function mockRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('accepts correctly signed initData', () => {
  const result = validateInitData(signInitData({ auth_date: now(), user }), BOT_TOKEN);
  assert.strictEqual(result.user.id, 42);
});

test('rejects tampered user payload', () => {
  const signed = signInitData({ auth_date: now(), user });
  const tampered = signed.replace(encodeURIComponent('"id":42'), encodeURIComponent('"id":1'));
  assert.strictEqual(validateInitData(tampered, BOT_TOKEN), null);
});

test('rejects data signed with another bot token', () => {
  assert.strictEqual(validateInitData(signInitData({ auth_date: now(), user }, '999:OTHER'), BOT_TOKEN), null);
});

test('rejects expired initData', () => {
  const old = String(Math.floor(Date.now() / 1000) - 2 * 24 * 3600);
  assert.strictEqual(validateInitData(signInitData({ auth_date: old, user }), BOT_TOKEN), null);
});

test('rejects missing hash and garbage', () => {
  assert.strictEqual(validateInitData('auth_date=1&user=%7B%7D', BOT_TOKEN), null);
  assert.strictEqual(validateInitData('', BOT_TOKEN), null);
});

test('rate limiter returns 429 after the limit', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, name: 't' });
  const req = { ip: '1.2.3.4', method: 'GET', path: '/x', telegramAuth: null };
  const codes = [1, 2, 3].map(() => {
    const res = mockRes();
    let passed = false;
    limiter(req, res, () => { passed = true; });
    return passed ? 200 : res.statusCode;
  });
  assert.deepStrictEqual(codes, [200, 200, 429]);
});

test('rate limiter skips the Telegram webhook', () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 0, name: 'w' });
  let passed = false;
  limiter({ ip: '1.1.1.1', method: 'POST', path: '/telegram/webhook' }, mockRes(), () => { passed = true; });
  assert.ok(passed);
});

test('input limits reject oversized fields and strip control characters', () => {
  const res = mockRes();
  inputLimits({ body: { title: 'x'.repeat(500) } }, res, () => {});
  assert.strictEqual(res.statusCode, 400);

  const req = { body: { title: '  Bike\u0000 ' } };
  let passed = false;
  inputLimits(req, mockRes(), () => { passed = true; });
  assert.ok(passed);
  assert.strictEqual(req.body.title, 'Bike');
});

test('input limits reject non-string values', () => {
  const res = mockRes();
  inputLimits({ body: { description: { $gt: '' } } }, res, () => {});
  assert.strictEqual(res.statusCode, 400);
});
