/**
 * Small in-memory fixed-window rate limiter (no external dependencies).
 * Keys requests by verified Telegram ID when available, otherwise by client IP.
 * For several instances behind a load balancer use a shared store (e.g. Redis).
 */
function createRateLimiter({ windowMs, max, name = 'default', methods = null, skipPaths = ['/telegram/webhook'] }) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, windowMs);
  cleanup.unref?.();

  return function rateLimit(req, res, next) {
    if ((methods && !methods.includes(req.method)) || skipPaths.some((path) => req.path.startsWith(path))) {
      return next();
    }

    const identity = req.telegramAuth?.verified ? `tg:${req.telegramAuth.telegramId}` : `ip:${req.ip}`;
    const key = `${name}:${identity}`;
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Слишком много запросов. Попробуйте чуть позже' });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
