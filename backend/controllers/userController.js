const User = require('../models/User');
const Review = require('../models/Review');
const { getRequesterTelegramId, isAdminTelegramId } = require('../middleware/auth');
const { getTelegramBot } = require('../telegramBot');

function serializeUser(user) {
  if (!user) {
    return user;
  }

  return {
    ...user,
    is_admin: isAdminTelegramId(user.telegram_id)
  };
}

async function getTelegramProfileAbout(telegramId) {
  if (!/^\d+$/.test(String(telegramId || ''))) {
    return '';
  }

  const bot = getTelegramBot();
  if (!bot) {
    return '';
  }

  try {
    const chat = await bot.getChat(telegramId);
    return chat?.bio || '';
  } catch (error) {
    console.warn(`Unable to load Telegram profile bio for ${telegramId}: ${error.message}`);
    return '';
  }
}

async function register(req, res) {
  try {
    const verifiedUser = req.telegramAuth?.verified ? req.telegramAuth.user : null;
    // Identity always comes from the authenticated request, not from the request body.
    const telegram_id = getRequesterTelegramId(req);
    const first_name = String(verifiedUser?.first_name ?? req.body.first_name ?? '').slice(0, 64);
    const last_name = String(verifiedUser?.last_name ?? req.body.last_name ?? '').slice(0, 64);
    const username = String(verifiedUser?.username ?? req.body.username ?? '').slice(0, 64);
    const avatar_url = String(verifiedUser?.photo_url ?? req.body.avatar_url ?? '').slice(0, 512);
    const about = String(req.body.about ?? '').slice(0, 500);

    if (!telegram_id) {
      return res.status(400).json({ error: 'Не передан Telegram ID' });
    }

    const telegramAbout = await getTelegramProfileAbout(telegram_id) || about;
    const existingUser = await User.findByTelegramId(telegram_id);
    if (existingUser) {
      const syncedUser = await User.fillMissingFromTelegram(existingUser.id, {
        first_name,
        last_name,
        username,
        avatar_url,
        about: telegramAbout
      });
      return res.json(serializeUser(syncedUser));
    }

    const newUser = await User.create(telegram_id, {
      first_name,
      last_name,
      username,
      avatar_url,
      about: telegramAbout
    });

    res.json(serializeUser(newUser));
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Не удалось создать профиль' });
  }
}

async function getUserProfile(req, res) {
  try {
    const { user_id } = req.params;

    const user = await User.findById(user_id);
    if (!user) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    const reviews = await Review.findByTargetUserId(user_id);

    res.json({
      ...serializeUser(user),
      reviews
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ error: 'Не удалось загрузить профиль' });
  }
}

async function updateUserProfile(req, res) {
  try {
    const { user_id } = req.params;
    const { first_name = '', last_name = '', username = '', phone = '', city = '', about = '' } = req.body;
    const requesterTelegramId = getRequesterTelegramId(req);

    if (!requesterTelegramId) {
      return res.status(401).json({ error: 'Не удалось определить пользователя Telegram' });
    }

    const requester = await User.findByTelegramId(requesterTelegramId);
    if (!requester) {
      return res.status(401).json({ error: 'Пользователь не найден' });
    }

    if (requester.id !== user_id) {
      return res.status(403).json({ error: 'Нельзя редактировать чужой профиль' });
    }

    const updated = await User.updateProfile(user_id, {
      first_name,
      last_name,
      username,
      phone,
      city,
      about
    });

    if (!updated) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }

    const user = await User.findById(user_id);
    res.json({ success: true, user: serializeUser(user) });
  } catch (error) {
    console.error('Error updating profile:', error);
    res.status(500).json({ error: 'Не удалось обновить профиль' });
  }
}

module.exports = {
  register,
  getUserProfile,
  updateUserProfile
};
