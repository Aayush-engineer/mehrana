# Mehrana

![CI](https://github.com/Aayush-engineer/mehrana/actions/workflows/ci.yml/badge.svg)

An online catalogue and order system for **Mehrana**, a Jodhpur handicraft business selling hand-carved furniture, wall clocks and brass and leather crafts. Live at [mehrana.in](https://mehrana.in).

I built it for a real shop, so every choice was made against real constraints: no hosting budget, one person to run it, customers who order over WhatsApp, and orders that must never be lost.

## How it works

```mermaid
flowchart LR
  C[Customer browser] -->|HTTPS| CF[Cloudflare Tunnel]
  CF --> S[Express server]
  S --> D[(JSON data files)]
  S -->|order saved| T[Telegram alert to owner]
  S -->|ready-made message| W[WhatsApp chat with the shop]
  A[Admin panel] --> S
  K[Cron: backup twice a day] --> D
  K --> O[Cloud-synced second copy]
```

1. The customer fills the cart and sends details. **The server recalculates every price**, applies the coupon, and saves the order.
2. The server returns a ready-to-send WhatsApp message, and the owner is **alerted on Telegram** at the same moment, even if the customer never presses Send.
3. The owner confirms, packs, ships and delivers the order from the **admin panel**. The dashboard counts confirmed orders as sales.
4. The customer can track the order with the order number and the phone number used.

## What I built and the problem each part solves

| Problem | What I did |
|---|---|
| Customers could place an order and never send it on WhatsApp, so the owner never heard of it | Telegram alert at the moment the order is saved. The alert is fire-and-forget, so a Telegram outage can never break an order. |
| The admin screens and sales numbers were built for online payment and ignored WhatsApp orders | Added a `confirmed` status, a confirm step, correct sales and to-ship counts, and honest wording on the tracking page. |
| Prices and discounts could be tampered with in the browser | The server owns all prices, discounts and coupons. Quantities are capped and inputs are cleaned. |
| A crash during a write could corrupt order data | Writes go to a temp file and are then renamed, so a file is always complete. |
| Losing the PC would lose every order | Backups twice a day, mirrored to a second, cloud-synced location. |
| Placeholder text and wrong answers in the help chat | Rewrote the answers to match how the shop really takes orders. |
| Slow pages on mobile | One minified CSS file, built and minified JS, AVIF and WebP images in several sizes, self-hosted fonts, long-cache headers and compression. |

## Engineering decisions

- **Two runtime dependencies** (`express`, `compression`). Less to patch and less to break. `npm audit` runs in CI.
- **JSON files instead of a database**, on purpose: one small shop, one machine, easy to back up and inspect. Writes are atomic, and the order-race test proves that concurrent orders are not lost. The known limit is below.
- **Safe-by-default production**: the server refuses to start in production with the dummy payment or sign-in providers, or without an admin key.
- **Admin security**: passwords hashed with scrypt and a per-user salt, constant-time comparison, a lockout after repeated failures, short sessions, and every admin route behind a login check.
- **Abuse limits**: per-visitor and per-phone limits on orders and the newsletter, with correct visitor IPs behind the proxy.
- **Content Security Policy** is shipped in report-only mode first, then enforced once the browser console is clean.
- **Hosting**: runs as a systemd service behind a Cloudflare Tunnel, so the site has no open ports and no hosting cost.

## Tests and CI

Every push runs on GitHub Actions: audit of production dependencies, build, unit tests, a route self-check, and two end-to-end flows.

| Command | What it proves |
|---|---|
| `npm test` | Pricing, discount rounding and order-number rules |
| `npm run check` | The server starts, pages and assets load, admin routes are locked, rate limiting and 404s work |
| `npm run test:race` | Orders are not lost when another order is placed during a payment, and a double payment is refused |
| `npm run test:wa` | The WhatsApp flow: server-side prices, coupons, bad input refused, order limits, admin confirm, sales count, tracking |

The end-to-end tests run on a throwaway copy of the project, so real data is never touched.

## Run it locally

```bash
npm ci
cp .env.example .env     # then set ADMIN_KEY to a long random value
npm run build
npm start                # http://localhost:3000
```

## Known limits and what I would do next

- Data lives in JSON files on one machine. If order volume grows or a second server is needed, the next step is SQLite with a migration script, keeping the same backup routine.
- Rate limits are held in memory, so they reset when the server restarts.
- The content security policy is still in report-only mode.
- Only the WhatsApp ordering mode is live. An online sign-in and payment mode exists in the code but is switched off, and no real payment provider is connected.

## Developer notes

# Mehrana

![CI](https://github.com/Aayush-engineer/mehrana/actions/workflows/ci.yml/badge.svg)

An online catalogue and order system for **Mehrana**, a Jodhpur handicraft business selling hand-carved furniture, wall clocks and brass and leather crafts. Live at [mehrana.in](https://mehrana.in).

I built it for a real shop, so every choice was made against real constraints: no hosting budget, one person to run it, customers who order over WhatsApp, and orders that must never be lost.

### How it works

```mermaid
flowchart LR
  C[Customer browser] -->|HTTPS| CF[Cloudflare Tunnel]
  CF --> S[Express server]
  S --> D[(JSON data files)]
  S -->|order saved| T[Telegram alert to owner]
  S -->|ready-made message| W[WhatsApp chat with the shop]
  A[Admin panel] --> S
  K[Cron: backup twice a day] --> D
  K --> O[Cloud-synced second copy]
```

1. The customer fills the cart and sends details. **The server recalculates every price**, applies the coupon, and saves the order.
2. The server returns a ready-to-send WhatsApp message, and the owner is **alerted on Telegram** at the same moment, even if the customer never presses Send.
3. The owner confirms, packs, ships and delivers the order from the **admin panel**. The dashboard counts confirmed orders as sales.
4. The customer can track the order with the order number and the phone number used.

### What I built and the problem each part solves

| Problem | What I did |
|---|---|
| Customers could place an order and never send it on WhatsApp, so the owner never heard of it | Telegram alert at the moment the order is saved. The alert is fire-and-forget, so a Telegram outage can never break an order. |
| The admin screens and sales numbers were built for online payment and ignored WhatsApp orders | Added a `confirmed` status, a confirm step, correct sales and to-ship counts, and honest wording on the tracking page. |
| Prices and discounts could be tampered with in the browser | The server owns all prices, discounts and coupons. Quantities are capped and inputs are cleaned. |
| A crash during a write could corrupt order data | Writes go to a temp file and are then renamed, so a file is always complete. |
| Losing the PC would lose every order | Backups twice a day, mirrored to a second, cloud-synced location. |
| Placeholder text and wrong answers in the help chat | Rewrote the answers to match how the shop really takes orders. |
| Slow pages on mobile | One minified CSS file, a built and minified JS bundle set, AVIF and WebP images in several sizes, self-hosted fonts, long-cache headers and compression. |

### Engineering decisions

- **Two runtime dependencies** (`express`, `compression`). Less to patch and less to break. `npm audit` runs in CI.
- **JSON files instead of a database**, on purpose: one small shop, one machine, easy to back up and inspect. Writes are atomic, and the order-race test proves that concurrent orders are not lost. The known limit is below.
- **Safe-by-default production**: the server refuses to start in production with the dummy payment or sign-in providers, or without an admin key.
- **Admin security**: passwords hashed with scrypt and a per-user salt, constant-time comparison, a lockout after repeated failures, short sessions, and every admin route behind a login check.
- **Abuse limits**: per-visitor and per-phone limits on orders and the newsletter, with correct visitor IPs behind the proxy.
- **Content Security Policy** is shipped in report-only mode first, then enforced once the browser console is clean.
- **Hosting**: runs as a systemd service behind a Cloudflare Tunnel, so the site has no open ports and no hosting cost.

### Tests and CI

Every push runs on GitHub Actions: audit of production dependencies, build, unit tests, a route self-check, and two end-to-end flows.

| Command | What it proves |
|---|---|
| `npm test` | Pricing, discount rounding and order-number rules |
| `npm run check` | The server starts, pages and assets load, admin routes are locked, rate limiting and 404s work |
| `npm run test:race` | Orders are not lost when another order is placed during a payment, and a double payment is refused |
| `npm run test:wa` | The WhatsApp flow: server-side prices, coupons, bad input refused, order limits, admin confirm, sales count, tracking |

The end-to-end tests run on a throwaway copy of the project, so real data is never touched.

### Run it locally

```bash
npm ci
cp .env.example .env     # then set ADMIN_KEY to a long random value
npm run build
npm start                # http://localhost:3000
```

### Known limits and what I would do next

- Data lives in JSON files on one machine. If order volume grows or a second server is needed, the next step is SQLite with a migration script, keeping the same backup routine.
- Rate limits are held in memory, so they reset when the server restarts.
- The content security policy is still in report-only mode.
- Only the WhatsApp ordering mode is live. An online-payment mode exists, but only with a mock provider.

### Developer notes

### Structure

server.js entry point
src/routes/ API routes (auth, staff, catalog, admin, features, bulk, track)
src/lib/ pricing, otp, hardening, perf
src/payments/ payment providers (mock now; add razorpay.js later)
client/css, js front-end SOURCE: edit these
client/manifest.json order the files are combined in
public/ what visitors receive: index.html, policies.html, admin.html, img/
public/assets/ BUILT files: never edit by hand
data/ products, orders, users (private, not in git)
scripts/ build.js, check.js
_archive/ old backups and patch scripts (not served)


### Everyday commands
- `npm start`: run the site
- `npm run build`: rebuild front-end files after editing client/
- `npm run watch`: rebuild automatically while you edit
- `npm run check`: self-test the server and main routes

### Environment variables
NODE_ENV, ADMIN_KEY (first admin setup code), PAYMENT_PROVIDER, OTP_PROVIDER, SESSION_SECRET, TRUST_PROXY, PORT.
In production the server refuses to start with the dummy payment or sign-in providers.

### Operations
- `npm run backup` saves `data/` and `public/img` to `backups/` (keeps the newest 14). Copy `backups/` off this computer regularly.
  Daily at 2 am with cron: `0 2 * * * cd /path/to/mehrana && npm run backup >> backups/backup.log 2>&1`
- `npm test` runs unit tests. `npm run check` self-tests the routes. `npm run test:race` proves orders are not lost during payment (it uses a temporary copy and never touches real data).
- Copy `.env.example` to `.env`. `npm start` loads it automatically.
- Logs are one JSON line per request (every request in production, errors only in development). Request bodies and query strings are never logged.
- The content security policy runs in report-only mode. Open the browser console on every page; when no "[Report Only]" messages appear, set `CSP_ENFORCE=1`.
- Order numbers look like `MEH7K3P9Q`. They are random and checked against existing orders.
- Unknown pages show `public/404.html`. Unknown `/api` routes return JSON. Unexpected errors are logged and shown to visitors as a generic message.

### Mobile UI (client/css/mobile-pro.css, client/js/mobile-pro.js)
- Phone layout order, product rails, the product-page gallery and the fixed buy bar live in these two files.
- Product photos come from `/api/photos`; the gallery shows every `p{id}.jpg` and `p{id}-2..4.jpg` that exists.
- Edit in `client/`, then run `npm run build`.

### Mobile home hero
- Phones show an image-first carousel (client/js/mobile-home.js). Add `public/img/hero-m.jpg` (1080x1350) for a single hero image, or `cat-furniture.jpg`, `cat-wall-clocks.jpg`, `cat-handicrafts.jpg` for one slide per category. Without them, product photos are used.

### Final polish (client/css/finish.css, client/js/finish.js)
- Loaded last. It sizes the mobile hero from the measured header and bottom bar, switches hover effects to mouse-only, and lays out the craftsmanship strip (2x2 on tablets, swipe row on phones).

### Motion (client/css/motion.css, client/js/motion.js)
- One easing (`--m-ease`), reveals and hero intro. Everything is inside `prefers-reduced-motion: no-preference`, and the script exits early for reduce-motion visitors. To remove all of it, delete both files from `client/manifest.json` and run `npm run build`.

### Experience pack (client/css/experience.css, client/js/experience.js)
- Brand tokens (palette, Manrope), predictive search (desktop dropdown, phone sheet) and the newsletter band.
- Newsletter addresses are saved to `data/newsletter.json` (private). Admins download them at `/api/admin/newsletter.csv`. Nothing sends email yet: you need an email provider, and an unsubscribe link in every email.

### Rate limiting and input checks
- `src/lib/ratelimit.js` is a small in-memory limiter (per process; counts reset on restart). Newsletter: 8 per visitor per hour, 3 per minute, 300 per hour site-wide, 3 per address per day.
- Behind a proxy or load balancer set `TRUST_PROXY=1`, otherwise all visitors share one IP.
- Scripts in `scripts/` that change the project never run git. Review with `git status --short` and commit yourself.

### Brand pages and mega-menu
- `content/pages.json` holds the six brand pages (Our Story, Art of Marwar, Artisans, Bespoke, Corporate Gifting, Journal). Edit the text there; `src/lib/render.js` renders it, all text is escaped.
- Every page starts as `"status": "draft"`: visible in development, **404 in production** and absent from the menu. Set `"status": "live"` when the content is real.
- Photos are `public/img/<name>.jpg`; the draft view shows the exact file name each missing picture needs.
- The desktop mega-menu is `client/js/nav.js` + `client/css/nav.css`. `npm run links` checks every internal link.
