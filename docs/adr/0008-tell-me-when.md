# Tell me when: alerts are detected from ingest diffs, never spoil, and batch

> **Status: superseded by [ADR-0009](0009-back-to-basics.md).** Alerts, Web Push and Hark were removed; their tables are unused but kept. Kept as history.

ADR-0006 left "tell me when" unbuilt. A follower should hear when a Story they follow gets a new chapter, breaks wide, or reaches an ending — and the owner wants to hear about every new Story ingest finds, on their phone via Hark. Notifications land on lock screens, outside the spoiler shield, and ingest can mint hundreds of Stories in a backfill.

## Decisions

- **Detect from diffs, in the cron.** After extraction and narration, every Story is compared with the last run's snapshot (`story_alert_state`: its confirmed tellings, broke wide, ended). Events go to `story_events` with a dedupe key (`story:<case>`, `chapter:<media>`, `wide:<case>:<wave>`, `ending:<case>`), so detection is idempotent. The first run only takes the snapshot.
- **What counts as news:**
  - _New story_: a live Case with a confirmed telling that no snapshot has seen, none of whose tellings were known. Proposed links don't count until confirmed.
  - _New chapter_: a telling no Story has ever had, aired within the last 14 days. A backfilled episode from 2015 has not "aired".
  - _Broke wide_ / _ending_: the flag flipped **and** a new telling caused it. A merge or an edited span changing the shape is a correction, not news.
- **Merges never re-alert.** Snapshots of merged-away Stories are kept, so every telling ever seen is known: a telling moved by a merge (or its undo) is not new, and a Story re-formed from known tellings is not a new Story. A new Story sharing a victim name or title with an announced one is held back as a likely duplicate — it belongs in the merge queue — so a Story minted twice and merged alerts once.
- **Fan-out** to `alert_deliveries`, unique per (event, user, channel): followers whose master switch, per-kind setting and per-story override allow it get Web Push (if they have a device); new Stories go to readers who turned "new stories" on (on by default for the owner only). The owner also gets Hark.
- **The owner hears on one channel.** With Hark configured and on, the owner's alerts — new Stories and followed Stories alike — go to Hark only. Their push-enabled browsers get them too only if they turn on "Also send to this browser" (off by default; migration 0007). With Hark off or unset, the owner is on Web Push like everyone else. Test pushes always arrive.
- **Copy never spoils.** It names the Story (unless its title carries an outcome word, when it says "a story you follow") and the programme — never a telling's title or synopsis, a chapter name, an outcome or the accused. "An ending has arrived for X. The spoiler shield is holding it until you get there." A TMDb still rides along on a new-Story Hark notice only from a telling that stops before the accused; otherwise Hark shows the app's PNG mark (`/icon-512.png`, a public static asset).
- **Web Push** (VAPID + RFC 8291 `aes128gcm`, in WebCrypto): subscriptions are accepted only for known push-service hosts (the Worker POSTs to them); a 404/410 drops the subscription; several pending alerts for one reader become one push; six pushes per reader per day; anything older than three days is dropped.
- **Hark** (the owner's single webhook, `HARK_WEBHOOK_URL`): at most **3 individual notices per run and 10 per day**, oldest fresh first. Backfill (nothing aired in the fortnight), overflow, and everything in **digest-only** mode roll into a digest — at most **2 digests a day, 6 hours apart** ("12 new stories tonight: …"). Every send carries an `Idempotency-Key` recorded in `hark_sends` first, so a retried or crashed run never double-sends; a 429 or outage defers the rest to the next run with the same keys; a 404 (rotated token) fails without retrying. The webhook URL is never logged, stored or returned: errors pass through `redactUrl`.
- **Quiet hours** (local, in the reader's browser time zone) defer delivery until the window ends; they apply to Hark too.
- **Settings** at `/settings`: master switch, each kind, new stories, quiet hours, this device (enable, disable, test), the owner's Hark (on/off, digest-only, test), the default shield, and sign-out — which detaches the device from push first. Test buttons are limited to one per 30 seconds. Per-story toggles live on a followed Story's page (`user_story_settings`).

## What the docuseries backfill produces

The curated catalogue's backfill mints hundreds of Stories over about a week. Their tellings aired years ago, so none is fresh: **at most 2 Hark notifications a day** (two digests), roughly 12–14 over the whole backfill. Even a worst case of fresh Stories is capped at 12 a day (10 individual + 2 digests). Other readers get nothing for new Stories unless they opt in, and then at most 6 pushes a day.

## Considered options

- **Alert at read time** (compute "new since last visit" on page load). That is the existing "new chapter" mark; it can't reach someone who isn't looking.
- **Email.** ADR-0004 rejected a digest by email for needing a provider and per-user preferences; Web Push needs neither, and Hark is the owner's existing channel.
- **A push per Story during backfill, rate-limited by Hark's 300/minute.** Rejected: a phone buzzing hundreds of times is a bug, whatever the API allows.
- **A third-party Web Push library.** The npm `web-push` needs Node's crypto and http; the protocol is ~150 lines of WebCrypto that run in workerd, tested by decrypting independently.

## Consequences

- Migrations 0006 and 0007 are additive. 0006: `push_subscriptions`, `story_alert_state`, `story_events`, `alert_deliveries`, `hark_sends`, alert columns on `user_settings` and `user_story_settings`.
- Production secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (Web Push; generate with `bun scripts/vapid-keys.ts`) and `HARK_WEBHOOK_URL`. Without them the channel is off and its deliveries are suppressed, not queued. Optional vars: `PUBLIC_BASE_URL` (links; defaults to `BETTER_AUTH_URL`) and `ALERT_OWNER_EMAIL` (defaults to the first allowlisted email).
- The first cron after deploy takes the snapshot and sends nothing.
- Push needs the service worker (production builds); on iPhone, CrimeWeb must be added to the Home Screen.
