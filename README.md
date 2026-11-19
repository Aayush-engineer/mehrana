# Mehrana

Heritage furniture, wall clocks and handicrafts from Jodhpur.

## Structure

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


## Everyday commands
- `npm start`: run the site
- `npm run build`: rebuild front-end files after editing client/
- `npm run watch`: rebuild automatically while you edit
- `npm run check`: self-test the server and main routes

## Environment variables
NODE_ENV, ADMIN_KEY (first admin setup code), PAYMENT_PROVIDER, OTP_PROVIDER, SESSION_SECRET, TRUST_PROXY, PORT.
In production the server refuses to start with the dummy payment or sign-in providers.

## Operations
- `npm run backup` saves `data/` and `public/img` to `backups/` (keeps the newest 14). Copy `backups/` off this computer regularly.
  Daily at 2 am with cron: `0 2 * * * cd /path/to/mehrana && npm run backup >> backups/backup.log 2>&1`
- `npm test` runs unit tests. `npm run check` self-tests the routes. `npm run test:race` proves orders are not lost during payment (it uses a temporary copy and never touches real data).
- Copy `.env.example` to `.env`. `npm start` loads it automatically.
- Logs are one JSON line per request (every request in production, errors only in development). Request bodies and query strings are never logged.
- The content security policy runs in report-only mode. Open the browser console on every page; when no "[Report Only]" messages appear, set `CSP_ENFORCE=1`.
- Order numbers look like `MEH7K3P9Q`. They are random and checked against existing orders.
- Unknown pages show `public/404.html`. Unknown `/api` routes return JSON. Unexpected errors are logged and shown to visitors as a generic message.

## Mobile UI (client/css/mobile-pro.css, client/js/mobile-pro.js)
- Phone layout order, product rails, the product-page gallery and the fixed buy bar live in these two files.
- Product photos come from `/api/photos`; the gallery shows every `p{id}.jpg` and `p{id}-2..4.jpg` that exists.
- Edit in `client/`, then run `npm run build`.

## Mobile home hero
- Phones show an image-first carousel (client/js/mobile-home.js). Add `public/img/hero-m.jpg` (1080x1350) for a single hero image, or `cat-furniture.jpg`, `cat-wall-clocks.jpg`, `cat-handicrafts.jpg` for one slide per category. Without them, product photos are used.

## Final polish (client/css/finish.css, client/js/finish.js)
- Loaded last. It sizes the mobile hero from the measured header and bottom bar, switches hover effects to mouse-only, and lays out the craftsmanship strip (2x2 on tablets, swipe row on phones).

## Motion (client/css/motion.css, client/js/motion.js)
- One easing (`--m-ease`), reveals and hero intro. Everything is inside `prefers-reduced-motion: no-preference`, and the script exits early for reduce-motion visitors. To remove all of it, delete both files from `client/manifest.json` and run `npm run build`.

## Experience pack (client/css/experience.css, client/js/experience.js)
- Brand tokens (palette, Manrope), predictive search (desktop dropdown, phone sheet) and the newsletter band.
- Newsletter addresses are saved to `data/newsletter.json` (private). Admins download them at `/api/admin/newsletter.csv`. Nothing sends email yet: you need an email provider, and an unsubscribe link in every email.

## Rate limiting and input checks
- `src/lib/ratelimit.js` is a small in-memory limiter (per process; counts reset on restart). Newsletter: 8 per visitor per hour, 3 per minute, 300 per hour site-wide, 3 per address per day.
- Behind a proxy or load balancer set `TRUST_PROXY=1`, otherwise all visitors share one IP.
- Scripts in `scripts/` that change the project never run git. Review with `git status --short` and commit yourself.

## Brand pages and mega-menu
- `content/pages.json` holds the six brand pages (Our Story, Art of Marwar, Artisans, Bespoke, Corporate Gifting, Journal). Edit the text there; `src/lib/render.js` renders it, all text is escaped.
- Every page starts as `"status": "draft"`: visible in development, **404 in production** and absent from the menu. Set `"status": "live"` when the content is real.
- Photos are `public/img/<name>.jpg`; the draft view shows the exact file name each missing picture needs.
- The desktop mega-menu is `client/js/nav.js` + `client/css/nav.css`. `npm run links` checks every internal link.
