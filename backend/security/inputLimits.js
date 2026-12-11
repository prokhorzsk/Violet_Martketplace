/**
 * Server-side validation of free-text fields: type check, length limits and
 * removal of control characters. Rejects oversized input instead of storing it.
 */
const LIMITS = {
  title: 120,
  description: 5000,
  subcategory: 80,
  reason: 500,
  about: 500,
  text: 2000,
  comment: 2000,
  first_name: 64,
  last_name: 64,
  username: 64,
  phone: 32,
  city: 64
};

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function inputLimits(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next();
  }

  for (const [field, max] of Object.entries(LIMITS)) {
    if (body[field] === undefined || body[field] === null) continue;

    if (typeof body[field] !== 'string' && typeof body[field] !== 'number') {
      return res.status(400).json({ error: `Некорректное поле: ${field}` });
    }

    const value = String(body[field]).replace(CONTROL_CHARS, '').trim();
    if (value.length > max) {
      return res.status(400).json({ error: `Поле «${field}» длиннее ${max} символов` });
    }
    body[field] = value;
  }

  return next();
}

module.exports = { inputLimits, LIMITS };
