import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

/**
 * CrimeWeb v2 schema. See docs/v2-schema.md for the rationale behind each
 * shape, and CONTEXT.md for the vocabulary (Case, Case Series, Coverage,
 * Provisional Case, Merge, Media Item, Source).
 *
 * Timestamps are `mode: "timestamp"`, i.e. Unix SECONDS — matching
 * `unixepoch()`, which the Heat query uses. Switching any of them to
 * `timestamp_ms` silently breaks ranking.
 */

// ── Better Auth core tables ──────────────────────────────────────────────────
// Hand-authored to the documented v1.x SQLite/D1 shape, as dinnertable does.
// Consumed in #21; present here because the case graph references user.id.

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

// ── Catalogue ────────────────────────────────────────────────────────────────

export const sources = sqliteTable("sources", {
  id: text("id").primaryKey(),
  tmdbId: integer("tmdb_id").notNull().unique(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["network", "streamer"] }).notNull(),
  // Curated seed sources are a permanent floor; discovery never drops them.
  isCurated: integer("is_curated", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),

  // How this Source's Media Items map onto Cases (ADR-0005). `episode`: each
  // item is its own Case candidate (Dateline, Forensic Files, anthologies,
  // the films bucket). `season`: one Case per season (Wild Crime). `series`:
  // one Case across every episode (Making a Murderer, The Jinx).
  caseScope: text("case_scope", { enum: ["episode", "season", "series"] })
    .notNull()
    .default("episode"),
  // The series overview — the best single description of a docuseries' Case,
  // read by series- and season-scope extraction. Null for the films bucket.
  overview: text("overview"),
  // TMDb's own status ("Returning Series", "Ended", "Canceled"). An ended
  // Source is re-walked rarely rather than daily.
  tmdbStatus: text("tmdb_status"),
  // Last COMPLETE refresh walk. Refresh visits least-recently-refreshed first
  // under a per-run TMDb budget, so an interrupted backfill resumes here.
  refreshedAt: integer("refreshed_at", { mode: "timestamp" }),
});

export const mediaItems = sqliteTable(
  "media_items",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    tmdbId: integer("tmdb_id").notNull(),
    kind: text("kind", { enum: ["episode", "film"] }).notNull(),

    title: text("title").notNull(),
    overview: text("overview"),
    stillPath: text("still_path"),

    // Binge-dropped series share one releasedAt across every episode.
    releasedAt: integer("released_at", { mode: "timestamp" }),
    seasonNumber: integer("season_number"),
    episodeNumber: integer("episode_number"),

    // Within-source duplicates: 13% of the v1 catalogue, 54% of The First 48.
    duplicateOf: text("duplicate_of"),

    // Hash of the TMDb title+overview last extracted from, so ingest can detect
    // volunteer-edited upstream metadata without re-extracting over human work.
    contentHash: text("content_hash"),

    extractionStatus: text("extraction_status", {
      enum: ["pending", "extracted", "failed", "stale"],
    })
      .notNull()
      .default("pending"),
    extractedAt: integer("extracted_at", { mode: "timestamp" }),
    ingestedAt: integer("ingested_at", { mode: "timestamp" }).notNull(),
    refreshedAt: integer("refreshed_at", { mode: "timestamp" }),
  },
  (t) => [
    unique("media_tmdb_kind").on(t.tmdbId, t.kind),
    index("media_released_idx").on(t.releasedAt),
    index("media_extraction_idx").on(t.extractionStatus),
  ],
);

// ── Case graph ───────────────────────────────────────────────────────────────

export const cases = sqliteTable(
  "cases",
  {
    // Opaque and locally minted. Stable whether or not Wikidata gains an item.
    id: text("id").primaryKey(),
    displayTitle: text("display_title").notNull(), // the only required attribute
    summary: text("summary"),

    // Nullable by necessity: only 8% of source metadata carries both a
    // location and a year.
    location: text("location"),
    occurredOn: integer("occurred_on", { mode: "timestamp" }),
    occurredYear: integer("occurred_year"),

    isProvisional: integer("is_provisional", { mode: "boolean" }).notNull().default(true),

    // Enrichment only, never a key. Expected ~92% null, human-confirmed.
    wikidataQid: text("wikidata_qid"),
    wikipediaTitle: text("wikipedia_title"),
    enrichmentStatus: text("enrichment_status", {
      enum: ["none", "proposed", "confirmed"],
    })
      .notNull()
      .default("none"),

    // Heat INPUTS, not Heat itself — decay is applied at query time so the
    // value never goes stale between cron runs.
    lastCoverageAt: integer("last_coverage_at", { mode: "timestamp" }),
    sourceCount90d: integer("source_count_90d").notNull().default(0),

    // Non-null means this case was merged away; reads follow the chain.
    mergedInto: text("merged_into"),

    createdBy: text("created_by").references(() => user.id),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("cases_heat_idx").on(t.lastCoverageAt, t.sourceCount90d),
    index("cases_provisional_idx").on(t.isProvisional),
    index("cases_merged_idx").on(t.mergedInto),
  ],
);

// Multi-victim and multi-perpetrator incidents are the norm, so people are rows.
export const casePeople = sqliteTable(
  "case_people",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    role: text("role", { enum: ["victim", "perpetrator", "suspect", "other"] }).notNull(),
    provenance: text("provenance", { enum: ["llm", "human", "import"] }).notNull(),
  },
  (t) => [index("case_people_case_idx").on(t.caseId)],
);

export const caseSeries = sqliteTable("case_series", {
  id: text("id").primaryKey(),
  displayTitle: text("display_title").notNull(),
  summary: text("summary"),
  createdBy: text("created_by").references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const caseSeriesMembers = sqliteTable(
  "case_series_members",
  {
    seriesId: text("series_id")
      .notNull()
      .references(() => caseSeries.id, { onDelete: "cascade" }),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id, { onDelete: "cascade" }),
    addedBy: text("added_by").references(() => user.id),
    addedAt: integer("added_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.seriesId, t.caseId] })],
);

// ── Coverage ─────────────────────────────────────────────────────────────────

/**
 * Many-to-many by necessity: one episode can cover two unrelated cases (The
 * First 48's "Circle of Friends & Rearview Murder" covers Tulsa AND Mobile).
 *
 * Targets either a Case or a Case Series — exactly one. Drizzle cannot express
 * CHECK constraints, so that rule is added by hand to the generated migration,
 * inline in CREATE TABLE. SQLite has no ALTER TABLE ADD CONSTRAINT.
 */
export const coverage = sqliteTable(
  "coverage",
  {
    id: text("id").primaryKey(),
    mediaItemId: text("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    caseId: text("case_id").references(() => cases.id, { onDelete: "cascade" }),
    seriesId: text("series_id").references(() => caseSeries.id, { onDelete: "cascade" }),

    confidence: real("confidence"), // null when human-asserted
    provenance: text("provenance", { enum: ["llm", "human", "import"] }).notNull(),
    status: text("status", { enum: ["proposed", "confirmed", "rejected"] }).notNull(),

    createdBy: text("created_by").references(() => user.id), // null when LLM-asserted
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
  },
  (t) => [
    index("coverage_case_idx").on(t.caseId),
    index("coverage_media_idx").on(t.mediaItemId),
    // Drives the correction surface's review queue: least certain first.
    index("coverage_status_idx").on(t.status, t.confidence),
  ],
);

// ── Audit ────────────────────────────────────────────────────────────────────

// Reversal is the only error-correction mechanism (ADR-0002), so history is
// what makes it safe. Every graph mutation appends here.
export const graphAudit = sqliteTable(
  "graph_audit",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type", {
      enum: ["case", "coverage", "case_series", "case_people"],
    }).notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action", {
      enum: ["create", "update", "confirm", "reject", "merge", "reverse"],
    }).notNull(),
    actorId: text("actor_id").references(() => user.id),
    detail: text("detail", { mode: "json" }), // before/after, for reversal
    at: integer("at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("audit_entity_idx").on(t.entityType, t.entityId)],
);

// ── Private per-user state ───────────────────────────────────────────────────

export const userMediaState = sqliteTable(
  "user_media_state",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mediaItemId: text("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    viewedAt: integer("viewed_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.mediaItemId] })],
);

/**
 * Following a Story (ADR-0006). The table predates the Story model; the two
 * columns below were added in 0002 and are nullable so the migration stays
 * additive.
 */
export const watchlist = sqliteTable(
  "watchlist",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id, { onDelete: "cascade" }),
    addedAt: integer("added_at", { mode: "timestamp" }).notNull(),
    // When the follower last opened the Story; a telling released after this
    // is a "new chapter". Null until the first visit after following.
    lastSeenAt: integer("last_seen_at", { mode: "timestamp" }),
    // Per-story override of the user's shield setting. Null inherits it.
    spoilerShield: integer("spoiler_shield", { mode: "boolean" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.caseId] })],
);

/** Per-user preferences. A missing row means every default applies. */
export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  // The spoiler shield is up unless the reader takes it down.
  spoilerShield: integer("spoiler_shield", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),

  // "Tell me when" (ADR-0008). The master switch, then each kind of alert
  // for followed Stories; a Story can override each kind.
  alertsEnabled: integer("alerts_enabled", { mode: "boolean" }).notNull().default(true),
  alertNewChapter: integer("alert_new_chapter", { mode: "boolean" }).notNull().default(true),
  alertBrokeWide: integer("alert_broke_wide", { mode: "boolean" }).notNull().default(true),
  alertEnding: integer("alert_ending", { mode: "boolean" }).notNull().default(true),
  // New Stories from ingest. Null is the default: on for the owner, off for
  // everyone else.
  alertNewStories: integer("alert_new_stories", { mode: "boolean" }),
  // Hark is the owner's channel (one webhook). Null is the default: on.
  harkEnabled: integer("hark_enabled", { mode: "boolean" }),
  // Only ever send Hark digests, never a notification per story.
  harkDigestOnly: integer("hark_digest_only", { mode: "boolean" }).notNull().default(false),
  // With Hark on, the owner's alerts go to Hark only; this sends them to the
  // owner's push-enabled browsers as well. Ignored for everyone else.
  ownerPushAlso: integer("owner_push_also", { mode: "boolean" }).notNull().default(false),
  // Quiet hours, minutes after local midnight; both null means none.
  quietStart: integer("quiet_start"),
  quietEnd: integer("quiet_end"),
  // IANA zone the quiet hours are in, from the reader's browser.
  timeZone: text("time_zone"),
  // The test buttons are rate-limited per user.
  lastTestAt: integer("last_test_at", { mode: "timestamp" }),
});

// ── Narration (ADR-0007) ─────────────────────────────────────────────────────

/**
 * AI narration of a Story, written once per (story, telling set) by the
 * ingest cron and never on read. `draft` is the validated model output and
 * `edits` a human's overrides from the Cutting Room; the two are stored
 * apart so regenerating replaces the draft and never an edit.
 */
export const storyNarration = sqliteTable(
  "story_narration",
  {
    caseId: text("case_id")
      .primaryKey()
      .references(() => cases.id, { onDelete: "cascade" }),
    // The (telling set, prompt) the draft was written for — see
    // narrationInputHash. A mismatch means the Story changed: regenerate.
    inputHash: text("input_hash"),
    model: text("model"),
    promptVersion: integer("prompt_version"),
    draft: text("draft", { mode: "json" }),
    // Field-level validation rejections from the last generation.
    rejected: text("rejected", { mode: "json" }),
    generatedAt: integer("generated_at", { mode: "timestamp" }),
    neurons: integer("neurons"),
    // The last attempt, successful or not, so a failing story is not retried
    // every run: three failures for one hash and it waits for a change.
    attemptedHash: text("attempted_hash"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    // An editor asked for a fresh draft; the next run takes it first.
    requestedAt: integer("requested_at", { mode: "timestamp" }),
    edits: text("edits", { mode: "json" }),
    editedBy: text("edited_by").references(() => user.id),
    editedAt: integer("edited_at", { mode: "timestamp" }),
  },
  (t) => [index("story_narration_requested_idx").on(t.requestedAt)],
);

/**
 * Workers AI spend per UTC day, by purpose. Every model call records its
 * neurons here so extraction and narration share one daily budget inside
 * the free allocation (ADR-0007).
 */
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    day: text("day").notNull(), // YYYY-MM-DD, UTC — the allocation resets at 00:00 UTC
    purpose: text("purpose", { enum: ["extract", "narrate"] }).notNull(),
    calls: integer("calls").notNull().default(0),
    neurons: integer("neurons").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.purpose] })],
);

/**
 * A reader's settings for one Story, followed or not. Until 0005 the
 * per-story shield lived on `watchlist`, so a Story you didn't follow had
 * nowhere to keep it; the migration copied those values here. Every column
 * is nullable: null inherits the user's own setting.
 */
export const userStorySettings = sqliteTable(
  "user_story_settings",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    caseId: text("case_id")
      .notNull()
      .references(() => cases.id, { onDelete: "cascade" }),
    spoilerShield: integer("spoiler_shield", { mode: "boolean" }),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    // Per-story "tell me when" overrides (ADR-0008); null inherits.
    alertNewChapter: integer("alert_new_chapter", { mode: "boolean" }),
    alertBrokeWide: integer("alert_broke_wide", { mode: "boolean" }),
    alertEnding: integer("alert_ending", { mode: "boolean" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.caseId] })],
);

// ── Alerts (ADR-0008) ────────────────────────────────────────────────────────

/** A browser's Web Push subscription. One user, many devices. */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    lastSentAt: integer("last_sent_at", { mode: "timestamp" }),
    failures: integer("failures").notNull().default(0),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/**
 * What each Story looked like at the last cron, so the next one can tell
 * what changed. `tellings` is every confirmed telling id; rows for merged-away
 * Stories are kept, so a telling moved by a merge is never "new".
 */
export const storyAlertState = sqliteTable("story_alert_state", {
  caseId: text("case_id").primaryKey(),
  tellings: text("tellings", { mode: "json" }).$type<Array<string>>().notNull(),
  brokeWide: integer("broke_wide", { mode: "boolean" }).notNull(),
  ended: integer("ended", { mode: "boolean" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/**
 * Something that happened to a Story, detected from an ingest diff. Global:
 * fanned out to readers as `alert_deliveries`. `dedupe_key` makes detection
 * idempotent — a story is new once, a telling arrives once.
 */
export const storyEvents = sqliteTable(
  "story_events",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id").notNull(),
    kind: text("kind", { enum: ["new_story", "new_chapter", "broke_wide", "ending"] }).notNull(),
    mediaId: text("media_id"),
    dedupeKey: text("dedupe_key").notNull().unique(),
    // Spoiler-safe facts the copy is written from: title, programme, still.
    payload: text("payload", { mode: "json" }).notNull(),
    // Aired in the last fortnight; older arrivals are backfill, digest-only.
    fresh: integer("fresh", { mode: "boolean" }).notNull(),
    detectedAt: integer("detected_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("story_events_case_idx").on(t.caseId)],
);

/** One event for one reader on one channel. The unique key dedupes fan-out. */
export const alertDeliveries = sqliteTable(
  "alert_deliveries",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id")
      .notNull()
      .references(() => storyEvents.id, { onDelete: "cascade" }),
    // A user id. Not a foreign key: the owner's Hark channel works before the
    // owner has ever signed in, as "owner".
    userId: text("user_id").notNull(),
    channel: text("channel", { enum: ["webpush", "hark"] }).notNull(),
    status: text("status", {
      enum: ["pending", "sent", "digested", "suppressed", "failed"],
    }).notNull(),
    // The send that carried it: a Hark idempotency key or a push batch id.
    batchKey: text("batch_key"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    sentAt: integer("sent_at", { mode: "timestamp" }),
  },
  (t) => [
    unique("alert_deliveries_once").on(t.eventId, t.userId, t.channel),
    index("alert_deliveries_pending_idx").on(t.channel, t.status),
  ],
);

/**
 * Every Hark request, by its Idempotency-Key, so a retried run never sends
 * twice and the daily caps can be counted.
 */
export const harkSends = sqliteTable("hark_sends", {
  key: text("key").primaryKey(),
  kind: text("kind", { enum: ["story", "digest", "followed", "test"] }).notNull(),
  status: text("status", { enum: ["sending", "sent", "failed"] }).notNull(),
  events: integer("events").notNull().default(0),
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  sentAt: integer("sent_at", { mode: "timestamp" }),
});
