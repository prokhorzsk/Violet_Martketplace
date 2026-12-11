/**
 * Protection against IDOR (insecure direct object references).
 *
 * State-changing requests carry the acting user's internal ID (`user_id` in the
 * body or route params). The guard resolves the requester from the authenticated
 * Telegram ID and rejects the request if it tries to act on behalf of someone else.
 * Admins (ADMIN_TELEGRAM_ID) are allowed to act on any user.
 */
const User = require('../models/User');
const { isAdminTelegramId } = require('../middleware/auth');

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function ownershipGuard({ exemptPaths = [] } = {}) {
  return async function guard(req, res, next) {
    if (!WRITE_METHODS.has(req.method) || exemptPaths.some((path) => req.path.startsWith(path))) {
      return next();
    }

    const claimedUserId = String(req.body?.user_id || req.params?.user_id || '').trim();
    const telegramId = req.telegramAuth?.telegramId || '';

    if (!telegramId) {
      return res.status(401).json({ error: 'Откройте приложение через Telegram, чтобы продолжить' });
    }

    if (!claimedUserId || isAdminTelegramId(telegramId)) {
      return next();
    }

    try {
      const requester = await User.findByTelegramId(telegramId);
      if (!requester || String(requester.id) !== claimedUserId) {
        return res.status(403).json({ error: 'Недостаточно прав для этого действия' });
      }
      req.requester = requester;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { ownershipGuard };
