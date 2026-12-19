# Incident notes

Problems found while running Mehrana from a single laptop behind a Cloudflare Tunnel, and how each one was handled. Every number comes from a log or a test run. Where something is a best guess, it says so.

## 1. Orders could be lost silently (2026-12-06)

- **Symptom:** In WhatsApp mode the site saves an order and then opens WhatsApp with a ready message that the customer has to press Send on. After weeks online, the orders file held a single test order, and there was no way to tell lost orders from no orders.
- **Fix:** A Telegram message the moment an order is saved. It has an 8 second timeout and swallows errors, so a Telegram outage can never block an order. The delivery address is left out of the message on purpose.
- **Still open:** Comparing alerts with WhatsApp messages over a few weeks would show how many customers abandon the last step.

## 2. The tunnel kept dropping (2026-12-09)

- **Symptom:** Cloudflare error 1033 for the public site while the server answered on the machine itself in about 1.5 ms.
- **Evidence:** The tunnel log repeated `failed to dial to edge with quic: timeout: no recent network activity`. The tunnel's own connectivity pre-check reported `QUIC connection failed` next to `HTTP/2 connection successful`.
- **Cause:** The UDP path that QUIC needs was unreliable on this network. Plain TCP worked.
- **Fix:** `protocol: http2` in the tunnel configuration. Afterwards all four tunnel connections registered over http2 and the public health check returned 200 in a row.
- **Lesson:** The deploy script's health check only tests `localhost`, so it cannot see a tunnel failure. That led to the tunnel watchdog (incident 6) and an outside uptime monitor.

## 3. A rollback command ran by accident (2026-12-13)

- **What happened:** A rollback command was placed in the same copy-paste block as the steps that apply a change. It ran, and a deploy was reverted.
- **Recovery:** Reverting the revert restored the change, and live checks confirmed the result (the new hero image served at 97,378 bytes, redirects still in place, `/healthz` ok).
- **Rule since:** Rollback commands are never in the same block as the steps they undo.

## 4. Packet loss inside WSL (2026-12-14)

- **Evidence:** 60 pings to the same address: 0 lost from Windows, 4 lost (6.7%) from WSL. A 40-request HTTPS test: 0 failures from Windows, 2 from WSL.
- **Change tried:** WSL mirrored networking (`networkingMode=mirrored`), which makes WSL use the Windows network interfaces directly.
- **Result:** WSL ping loss fell to 0 of 40, and the tunnel was quiet for a 30 minute window. Later the tunnel flapped in bursts (64, 3, 65 and 30 trouble events in four consecutive hours) while the laptop was on a mobile hotspot. So the weak uplink is a separate factor. This is only partly solved, and it is not proven that mirrored mode alone was the cause of the improvement.

## 5. Unexpected shutdowns (2026-12-09 to 2026-12-13: 10 events)

- **Evidence:** Ten Windows "unexpected shutdown" events (event 41), none of them a crash (`bugcheck=0`). Six had a sleep state and a power-button timestamp. Four had neither. Every one of the eight recorded sleeps in three days had the reason `Button or Lid`.
- **Best explanation:** The laptop went to sleep when the lid or a button was used, sometimes failed to resume, and was forced off. The four with no trace are most likely sudden power loss, because the laptop's battery is dead and any interruption of the charger switches it off. That second part is an inference.
- **Fix:** Sleep and hibernate disabled, lid and power-button actions set to do nothing. The next 24 hour check showed 0 sleeps (against 8 in the three days before).
- **Recovery chain:** A Telegram alert on every server start, a watchdog that restarts the tunnel, and a Task Scheduler job that starts the Linux environment at boot.
- **Still open:** The remaining risk is power. A working battery or a small UPS is the real fix.

## 6. Tunnel watchdog (2026-12-14)

- **Why:** From the machine's point of view everything was healthy while the public site was down, so only a check of the public address could notice.
- **What it does:** A systemd timer requests `https://mehrana.in/healthz` every 2 minutes. After 3 failures in a row, and only while the local server is healthy, it restarts the tunnel (at most once every 10 minutes) and sends a Telegram message. Every check is logged, and `npm run availability` turns the log into outages and a percentage.
- **Still open:** The log started on 2026-12-15, so there is not yet enough data to state availability.

## 7. Unfinished text on public pages (2026-12-10)

- **Symptom:** `policies.html` still contained `[EDIT]` placeholders and a draft banner, and the chat answers contained `EDIT THIS`. Both were visible to customers.
- **Fix:** Wording that promises nothing the shop has not already said, and a test (`test/placeholders.test.js`) that fails the build if such text comes back.
- **Caught by the test:** its first run found one more in the product page code (`client/js/catalog.js`), which none of the earlier manual checks had caught.

## 8. The hero image was heavier than needed (2026-12-13)

- **Evidence:** The desktop hero was a 640 KB JPG, the largest file in the project. The page scripts also downloaded the whole image just to check that it existed, even on phones, which never show it.
- **Fix:** AVIF (95 KB) and WebP (177 KB) copies served through CSS `image-set`, the existence checks replaced by `HEAD` requests, and the AVIF preloaded.
- **Measured:** 97,378 bytes served as `image/avif` against 654,606 bytes for the JPG.

## 9. A test setup bug turned CI red (2026-12-16)

- **Symptom:** The end-to-end check for quotes failed in CI with a total of 965,000, which is the price with no bulk discount.
- **Cause:** The throwaway copy of the project used for tests excluded every file starting with `data/bulk`, including `bulk-tiers.json`, so the discount tiers were missing.
- **Fix:** Exclude exact file names only, and also exclude `quotes.json` so a test can never read real customer quotes.
