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
git clone https://github.com/prokhorzsk/avito.git
cd avito
npm install
cp .env.example .env           # set BOT_TOKEN and ADMIN_TELEGRAM_ID; keep TELEGRAM_BOT_MODE=polling
npm run init-db                # creates tables (SQLite in data/ by default)
npm run seed-db                # optional demo data
npm run dev                    # http://localhost:3000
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
  utils/               # Cloudinary, moderation, publication expiry, validation
frontend/              # Mini App: index.html, app.js, styles.css, assets
scripts/               # maintenance and Railway helpers
```
