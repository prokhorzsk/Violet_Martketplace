const Listing = require('../models/Listing');
const Service = require('../models/Service');

function buildExpiryMessage(title) {
  return (
    `Ваша публикация «${title}» истекла и перенесена в архив.\n\n` +
    'Нажмите кнопку ниже, чтобы бесплатно активировать её ещё на 2 месяца.'
  );
}

async function archiveExpiredPublications(bot) {
  const [expiredListings, expiredServices] = await Promise.all([
    Listing.findExpiredActive(),
    Service.findExpiredActive()
  ]);

  const publications = [
    ...expiredListings.map((item) => ({ ...item, type: 'listing' })),
    ...expiredServices.map((item) => ({ ...item, type: 'service' }))
  ];

  for (const publication of publications) {
    const archived = publication.type === 'service'
      ? await Service.archive(publication.id)
      : await Listing.archive(publication.id);

    if (archived && bot && publication.telegram_id) {
      try {
        await bot.sendMessage(publication.telegram_id, buildExpiryMessage(publication.title), {
          reply_markup: {
            inline_keyboard: [[{
              text: 'Активировать ещё на 2 месяца',
              callback_data: `reactivate:${publication.type}:${publication.id}`
            }]]
          }
        });
      } catch (error) {
        console.error('Failed to send publication expiry notification:', error);
      }
    }
  }

  return publications.length;
}

module.exports = {
  archiveExpiredPublications
};
