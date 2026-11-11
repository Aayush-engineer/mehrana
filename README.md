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
