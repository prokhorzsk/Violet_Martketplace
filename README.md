# Violet — Telegram Mini App Marketplace

A classifieds marketplace for Montenegro that runs as a **Telegram Mini App**: users publish goods and services, browse by category and city, like and review sellers and contact them in Telegram. Admins moderate content and manage promotions straight from the bot.

![Promo banner](frontend/assets/IMG_5898.PNG)

## Features

**Marketplace**
- Listings (goods) and services with up to 10 photos or a video, price types and subcategories
- Category tiles, search with subcategory chips, city filter, view counter
- Telegram auto-profile: avatar, username link, editable "about" and city
- Likes, seller ratings and reviews with photos (screenshot-verified reviews)
- Light / dark theme, Telegram viewport and theme integration

**Monetisation**
- Paid promotion of listings with **Telegram Stars** (premium items are sorted first)
- Paid publication plans for services with automatic expiry and archiving
- Hero banner ad managed by admins

**Moderation and admin tools** (bot commands for IDs from `ADMIN_TELEGRAM_ID`)
- Reports from users, forbidden words filter (`/words`, `/word_add`, `/word_remove`), bans and `/unban`
- Archive any listing or service, edit media limits
- Hero banner (`/ad_create`, `/ad_photo`, `/hero_photo`, `/ad_reset`)
- Post to the announcement channel with inline buttons (`/channel_post`)
- Notifications to sellers about new reviews

## Architecture

```
Telegram ─► bot (node-telegram-bot-api, webhook or polling) ─► opens Mini App
                                   │
Mini App (frontend/: vanilla JS) ──► REST API (Express, ~40 endpoints)
                                   │
            PostgreSQL (production) / SQLite (local)   Cloudinary (media)
```

## Tech stack

Node.js 18+, Express, node-telegram-bot-api, PostgreSQL (`pg`) with SQLite fallback, Cloudinary, vanilla JavaScript/HTML/CSS, Docker, Railway.

## Run locally

```bash
git clone https://github.com/prokhorzsk/Violet_Martketplace.git
cd Violet_Martketplace
npm install
cp .env.example .env           # set BOT_TOKEN and ADMIN_TELEGRAM_ID; keep TELEGRAM_BOT_MODE=polling
npm run init-db                # creates tables (SQLite in data/ by default)
npm run seed-db                # optional demo data
npm run dev                    # http://localhost:3000
npm test                       # security tests
```

- With the placeholder `DATABASE_URL` the app uses SQLite at `data/marketplace.db`; set a real PostgreSQL URL for production.
- The Mini App can be opened in a regular browser for UI work. To open it inside Telegram, expose port 3000 over HTTPS (e.g. `ngrok http 3000`) and put the URL into `WEBAPP_URL`.
- Uploading photos requires Cloudinary credentials; browsing works without them.

### Docker

```bash
docker compose up -d --build
```

### Railway

`railway.json` and the scripts in `scripts/` set up a Railway service with PostgreSQL; the bot switches to webhook mode automatically when `WEBAPP_URL` is public.

## Security

The API is designed to be safe to expose publicly from inside a Telegram Mini App:

| Threat | Protection | Where |
|---|---|---|
| Impersonation / forged user IDs | Every request carries Telegram `initData`; the server verifies its **HMAC-SHA256 signature** with a key derived from the bot token (constant-time compare) and checks `auth_date` freshness. Client-supplied IDs are ignored in production. | `backend/security/telegramAuth.js` |
| IDOR (acting on someone else's listings, reviews, profile) | Ownership guard resolves the requester from the verified Telegram ID and rejects any write whose `user_id` belongs to another user (admins excepted) | `backend/security/ownershipGuard.js` |
| Privilege escalation | Admin actions require a verified Telegram ID from `ADMIN_TELEGRAM_ID`; reference-data re-seeding is admin-only | `backend/middleware/auth.js`, `routes/referenceRoutes.js` |
| Brute force, spam, DoS | Rate limiting per verified user / IP: general API, write requests and reports have separate budgets (HTTP 429 + `Retry-After`) | `backend/security/rateLimit.js` |
| Oversized or malformed input | 1 MB JSON limit (50 MB only on media endpoints), type checks, length limits and control-character stripping for text fields | `backend/server.js`, `backend/security/inputLimits.js` |
| Stored XSS | User content is HTML-escaped before rendering; values passed to inline handlers are JSON-encoded | `frontend/app.js` |
| Clickjacking, MIME sniffing, mixed content | CSP (`frame-ancestors` limited to Telegram), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS in production | `backend/security/securityHeaders.js` |
| Cross-origin abuse | CORS allows only `WEBAPP_URL` (+ `CORS_ORIGINS`, localhost in development) | `backend/server.js` |
| Forged webhook updates | Webhook registered with `secret_token`; updates without a matching `X-Telegram-Bot-Api-Secret-Token` are rejected | `backend/telegramBot.js` |
| Payment tampering | Telegram Stars invoices are accepted only if the payload, currency (`XTR`) and amount match the server-side plan | `backend/telegramBot.js` |
| Secrets leakage | All credentials come from environment variables; `.env` is git-ignored | `.env.example` |

Security tests: `npm test` (initData signature validation, tampering, expiry, rate limiting, input validation).

For local testing in a regular browser set `TELEGRAM_AUTH_MODE=optional`; in production it defaults to `required`.

## Configuration

| Variable | Description |
|---|---|
| `BOT_TOKEN` | Bot token from [@BotFather](https://t.me/BotFather) |
| `WEBAPP_URL` | Public HTTPS URL of the Mini App |
| `TELEGRAM_BOT_MODE` | `polling` or `webhook` |
| `DATABASE_URL` | PostgreSQL URL or SQLite file path |
| `ADMIN_TELEGRAM_ID` | Comma-separated admin Telegram IDs |
| `TELEGRAM_CHANNEL_ID` | Channel for announcements |
| `SUPPORT_USERNAME` | Support contact |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Media storage |
| `TELEGRAM_AUTH_MODE` | `required` (production default) or `optional` for browser testing |
| `TELEGRAM_WEBHOOK_SECRET` | Webhook secret token (derived from the bot token if empty) |
| `CORS_ORIGINS`, `RATE_LIMIT_PER_MINUTE`, `WRITE_RATE_LIMIT_PER_MINUTE` | CORS and rate-limit tuning |

## Useful scripts

| Command | Purpose |
|---|---|
| `npm run backup` | Back up the SQLite database |
| `npm run stats` | Print marketplace statistics |
| `npm run health` | Check `/api/health` |
| `npm run clean-logs` | Remove old logs |

## Project structure

```
backend/
  server.js            # Express app, static frontend, startup
  telegramBot.js       # bot commands, admin tools, payments, channel posts
  routes/, controllers/ # REST API: listings, services, users, reviews, likes, reports
  models/              # data access, PostgreSQL / SQLite adapter, migrations
  middleware/auth.js   # requester identification and admin check
  security/            # initData verification, ownership guard, rate limits, headers, input limits
  utils/               # Cloudinary, moderation, publication expiry, validation
frontend/              # Mini App: index.html, app.js, styles.css, assets
scripts/               # maintenance and Railway helpers
```
