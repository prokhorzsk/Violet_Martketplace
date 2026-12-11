require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const userRoutes = require('./routes/userRoutes');
const listingRoutes = require('./routes/listingRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const serviceRoutes = require('./routes/serviceRoutes');
const referenceRoutes = require('./routes/referenceRoutes');
const likeRoutes = require('./routes/likeRoutes');
const reportRoutes = require('./routes/reportRoutes');
const { initializeData } = require('./models/Reference');
const { healthCheck, initializeDatabase, close } = require('./models/database');
const { getTelegramBotStatus, startTelegramBot, stopTelegramBot } = require('./telegramBot');
const { isCloudinaryConfigured } = require('./utils/cloudinary');
const { archiveExpiredPublications } = require('./utils/publicationExpiry');
const Listing = require('./models/Listing');
const Service = require('./models/Service');
const AppSettings = require('./models/AppSettings');

const { securityHeaders } = require('./security/securityHeaders');
const { telegramAuth, getAuthMode } = require('./security/telegramAuth');
const { createRateLimiter } = require('./security/rateLimit');
const { ownershipGuard } = require('./security/ownershipGuard');
const { inputLimits } = require('./security/inputLimits');

const app = express();
const PORT = process.env.PORT || 3000;
let serverInstance = null;
let expiryInterval = null;

// --- Security middleware -------------------------------------------------
app.disable('x-powered-by');
app.set('trust proxy', 1); // Railway / reverse proxy: use the real client IP for rate limiting
app.use(securityHeaders);

// CORS: the Mini App is served from the same origin, so only WEBAPP_URL (and
// localhost in development) may call the API from a browser.
const allowedOrigins = new Set(
  [process.env.WEBAPP_URL, ...(process.env.CORS_ORIGINS || '').split(',')]
    .map((value) => {
      try {
        const raw = String(value || '').trim();
        return raw ? new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin : '';
      } catch (error) {
        return '';
      }
    })
    .filter(Boolean)
);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    if (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  }
}));

// Body size limits: large JSON only where photos/videos are uploaded.
const mediaJson = bodyParser.json({ limit: process.env.MEDIA_BODY_LIMIT || '50mb' });
['/api/listings', '/api/services', '/api/reviews', '/api/reference'].forEach((prefix) => app.use(prefix, mediaJson));
app.use(bodyParser.json({ limit: '1mb' }));
app.use(bodyParser.urlencoded({ limit: '1mb', extended: false }));

// Authentication and abuse protection for the REST API.
app.use('/api', telegramAuth);
app.use('/api', createRateLimiter({ name: 'api', windowMs: 60 * 1000, max: Number(process.env.RATE_LIMIT_PER_MINUTE) || 120 }));
app.use('/api', createRateLimiter({
  name: 'write',
  windowMs: 60 * 1000,
  max: Number(process.env.WRITE_RATE_LIMIT_PER_MINUTE) || 30,
  methods: ['POST', 'PUT', 'PATCH', 'DELETE']
}));
app.use('/api/reports', createRateLimiter({ name: 'reports', windowMs: 60 * 60 * 1000, max: 20, methods: ['POST'] }));
app.use('/api', ownershipGuard({ exemptPaths: ['/telegram/webhook'] }));
app.use('/api', (req, res, next) => (req.path.startsWith('/telegram/webhook') ? next() : inputLimits(req, res, next)));
console.log(`Telegram Mini App auth mode: ${getAuthMode()}`);
app.use(express.static(path.join(__dirname, '../frontend')));

app.use('/api/users', userRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/reference', referenceRoutes);
app.use('/api/likes', likeRoutes);
app.use('/api/reports', reportRoutes);

app.get('/api/health', async (req, res) => {
  const database = await healthCheck();
  const telegramBot = await getTelegramBotStatus();
  const statusCode = database.ok ? 200 : 503;

  res.status(statusCode).json({
    status: database.ok ? 'OK' : 'DEGRADED',
    timestamp: new Date().toISOString(),
    database,
    cloudinary: {
      configured: isCloudinaryConfigured()
    },
    telegramBot
  });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);

  try {
    if (expiryInterval) {
      clearInterval(expiryInterval);
    }
    await stopTelegramBot();
    await close();
  } catch (error) {
    console.error('Error during shutdown:', error);
  }

  if (!serverInstance) {
    process.exit(0);
    return;
  }

  serverInstance.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

async function startServer() {
  try {
    await initializeDatabase();
    await initializeData();

    const durationMigrationKey = 'publication_duration_60_days_applied';
    if (!await AppSettings.get(durationMigrationKey)) {
      const [listingsExtended, servicesExtended] = await Promise.all([
        Listing.extendActiveExpirations(30),
        Service.extendActiveExpirations(30)
      ]);
      await AppSettings.set(durationMigrationKey, {
        applied_at: new Date().toISOString(),
        listings_extended: listingsExtended,
        services_extended: servicesExtended
      });
    }

    serverInstance = app.listen(PORT, async () => {
      console.log(`Server running on port ${PORT}`);

      let bot = null;
      try {
        bot = await startTelegramBot({ app });
      } catch (error) {
        console.error('Error starting Telegram bot:', error);
      }

      await archiveExpiredPublications(bot);
      expiryInterval = setInterval(() => {
        archiveExpiredPublications(bot).catch((error) => {
          console.error('Error archiving expired publications:', error);
        });
      }, 60 * 60 * 1000);
    });
  } catch (error) {
    console.error('Failed to start application:', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();

module.exports = app;
