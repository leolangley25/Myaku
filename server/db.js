const { DatabaseSync } = require("node:sqlite");
const path = require("path");
const { dataDir } = require("./paths");

const db = new DatabaseSync(path.join(dataDir, "myaku.db"));

/* Write-ahead logging lets the reminder scheduler read while a request writes.
   Foreign keys are enforced so a child row can never outlive its user. */
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  /* Baseline context captured once at signup so the psychological channel has
     a reference point on day one instead of waiting a month for one. */
  CREATE TABLE IF NOT EXISTS calibration (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    sport TEXT,
    training_days INTEGER,
    typical_bedtime TEXT,
    baseline_training INTEGER,
    baseline_academic INTEGER,
    baseline_personal INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  /* Channel A. One row per day, sourced from a wearable. */
  CREATE TABLE IF NOT EXISTS daily_metrics (
    user_id INTEGER NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    hrv_ms REAL,
    rhr_bpm REAL,
    sleep_minutes REAL,
    sleep_efficiency REAL,
    source TEXT,
    PRIMARY KEY (user_id, date)
  );

  /* Channel C. One row per completed vigilance session. */
  CREATE TABLE IF NOT EXISTS pvt_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    started_at TEXT NOT NULL,
    duration_ms INTEGER,
    n_trials INTEGER,
    mean_rt REAL,
    median_rt REAL,
    mean_reciprocal REAL,
    sd_rt REAL,
    sem_rt REAL,
    lapses INTEGER,
    false_starts INTEGER,
    caffeine_minutes_prior INTEGER,
    valid INTEGER NOT NULL DEFAULT 1
  );

  /* Channel P, daily tier. Load and recovery are separate axes, and the affect
     grid stores valence and arousal as the circumplex coordinates. */
  CREATE TABLE IF NOT EXISTS daily_checkins (
    user_id INTEGER NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    load_0_10 INTEGER,
    recovery_0_10 INTEGER,
    valence REAL,
    arousal REAL,
    attribution TEXT,
    prompted_at TEXT,
    responded_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, date)
  );

  /* Channel P, weekly tier. Demand, control, and feeling per domain. */
  CREATE TABLE IF NOT EXISTS weekly_checkins (
    user_id INTEGER NOT NULL REFERENCES users(id),
    week_start TEXT NOT NULL,
    demand_training INTEGER, control_training INTEGER, feeling_training INTEGER,
    demand_academic INTEGER, control_academic INTEGER, feeling_academic INTEGER,
    demand_personal INTEGER, control_personal INTEGER, feeling_personal INTEGER,
    sleep_satisfaction INTEGER,
    social_connection INTEGER,
    emotions TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, week_start)
  );

  CREATE TABLE IF NOT EXISTS journal_entries (
    user_id INTEGER NOT NULL REFERENCES users(id),
    entry_date TEXT NOT NULL,
    content TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, entry_date)
  );

  /* Caffeine is not a channel input. It is a utility, and a covariate that
     explains away a vigilance session the athlete dosed before taking. */
  CREATE TABLE IF NOT EXISTS caffeine_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    label TEXT,
    mg REAL,
    logged_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS phases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    label TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS integrations (
    user_id INTEGER NOT NULL REFERENCES users(id),
    provider TEXT NOT NULL,
    connected_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_synced_at TEXT,
    PRIMARY KEY (user_id, provider)
  );

  CREATE TABLE IF NOT EXISTS share_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    token TEXT NOT NULL UNIQUE,
    label TEXT,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_viewed_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_pvt_user_date ON pvt_sessions(user_id, date);
  CREATE INDEX IF NOT EXISTS idx_caffeine_user_date ON caffeine_logs(user_id, date);
`);

/* Columns added after the first schema shipped. SQLite has no IF NOT EXISTS for
   a column, so each one is attempted and the duplicate error is swallowed. */
function addColumn(table, definition) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  } catch {
    /* already added on a previous run */
  }
}

/* How eagerly the model should speak up. Some people want a nudge the moment
   something drifts; others only want to hear about a large, sustained problem. */
addColumn("users", "sensitivity TEXT NOT NULL DEFAULT 'medium'");

/* The daily tier grew from two sliders into three two-axis pads. Control and
   focus come from those pads at no extra cost in taps, and both earn their
   place: control is the half of demand that decides whether load is stressful,
   and focus is the felt version of what the vigilance test measures, which is
   what makes the brain-against-life gap mean something specific. */
addColumn("daily_checkins", "control_0_10 INTEGER");
addColumn("daily_checkins", "focus_0_10 INTEGER");
addColumn("daily_checkins", "motivation_0_10 INTEGER");

/* Deliberately kept out of the psychological channel. Subjective sleep quality
   exists to be compared against what the wearable recorded, and a number cannot
   be one side of a comparison and an input to the other side at once. */
addColumn("daily_checkins", "sleep_quality_0_10 INTEGER");

/* Athlete Burnout Questionnaire dimensions, one item each, asked weekly.
   Exhaustion, reduced sense of accomplishment, and devaluation of the sport are
   separable: an athlete can be exhausted and still love the game, and the
   reverse is the one nobody notices in time. */
addColumn("weekly_checkins", "abq_exhaustion INTEGER");
addColumn("weekly_checkins", "abq_accomplishment INTEGER");
addColumn("weekly_checkins", "abq_devaluation INTEGER");

/* How a journal entry reaches the psychological channel. The rating is typed by
   the person, on the same grid the daily check-in uses. The text is read only
   when the athlete turns that on, and only by a model on this machine; see the
   read_ columns below. */
addColumn("journal_entries", "valence REAL");
addColumn("journal_entries", "arousal REAL");
addColumn("journal_entries", "domains TEXT");

/* Which kind of writing an entry was, and how much of it there was. */
addColumn("journal_entries", "mode TEXT");
addColumn("journal_entries", "word_count INTEGER");

/* Whether journal ratings are allowed to reach the Life channel. Asked once,
   before the first entry, and changeable afterwards. Null means never asked. */
addColumn("calibration", "journal_in_life INTEGER");

/* Onboarding, so a new account lands on the welcome flow and the demo does not. */
addColumn("users", "onboarded_at TEXT");

/* Who the app is being used by. Myaku started around college athletes, but a club
   swimmer, a high school runner and someone training on their own all live the
   same three channels with different calendars around them. */
addColumn("calibration", "audience TEXT");
addColumn("calibration", "wake_time TEXT");
addColumn("calibration", "season_phase TEXT");
addColumn("calibration", "setup_version INTEGER");

/* Questions about the athlete's own readings are answered by a model, which means
   their data leaves this server. It never happens without an explicit yes. */
addColumn("users", "assistant_opt_in TEXT");
addColumn("integrations", "last_error TEXT");
addColumn("integrations", "rows_imported INTEGER");

/* When each night started and ended, as wall-clock time where the athlete was.
   Duration alone cannot show a schedule drifting later, and an irregular
   schedule is its own problem even when the hours add up. */
addColumn("daily_metrics", "sleep_start TEXT");
addColumn("daily_metrics", "sleep_end TEXT");
addColumn("calibration", "sleep_goal_minutes INTEGER");

/* Which device ran a reaction test, and the hour on the athlete's own clock. Phones
   differ in how quickly they register a tap, and alertness follows the time of day,
   so both decide whether two tests can be compared at all. started_at is UTC. */
addColumn("pvt_sessions", "device TEXT");
addColumn("pvt_sessions", "local_time TEXT");

/* What a model on this machine took from an entry, when the athlete allows it.
   Kept as the words the model chose, so the athlete can see and correct exactly
   that. Edited marks a reading they changed by hand; excluded marks an entry they
   chose to keep out of the channel. Cleared whenever the entry's text changes. */
addColumn("journal_entries", "read_json TEXT");
addColumn("journal_entries", "read_model TEXT");
addColumn("journal_entries", "read_at TEXT");
addColumn("journal_entries", "read_edited INTEGER");
addColumn("journal_entries", "read_excluded INTEGER");

/* Whether entries may be read at all. Separate from journal_in_life, which only
   ever covered the rating typed under an entry. Null means never asked. */
addColumn("calibration", "journal_read INTEGER");

/* Setup, version three: what the first three weeks are built from.
   Sleep timing on school or work days and on free days, which gives social
   jetlag and a sign of short nights before a single night is recorded. */
addColumn("calibration", "school_bed TEXT");
addColumn("calibration", "school_wake TEXT");
addColumn("calibration", "free_bed TEXT");
addColumn("calibration", "free_wake TEXT");
/* The five scored items of the Athlete Sleep Screening Questionnaire, stored as
   the option chosen (0 for the first), plus its two breathing questions. */
addColumn("calibration", "sleep_q_hours INTEGER");
addColumn("calibration", "sleep_q_satisfaction INTEGER");
addColumn("calibration", "sleep_q_latency INTEGER");
addColumn("calibration", "sleep_q_waking INTEGER");
addColumn("calibration", "sleep_q_medicine INTEGER");
addColumn("calibration", "sleep_q_snore INTEGER");
addColumn("calibration", "sleep_q_apnea INTEGER");
/* A normal day, answered on the same squares as the check-in, so the Life
   channel has a starting reference from the first check-in onward. */
addColumn("calibration", "base_load INTEGER");
addColumn("calibration", "base_control INTEGER");
addColumn("calibration", "base_recovery INTEGER");
addColumn("calibration", "base_focus INTEGER");
addColumn("calibration", "base_valence REAL");
addColumn("calibration", "base_arousal REAL");


db.exec(`
  /* What the athlete's weeks are made of: games, practices, travel, exams and
     deadlines. Imported from a calendar or added by hand, and never analysed for
     anything except when they land and what they collide with. */
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    end_date TEXT,
    start_time TEXT,
    kind TEXT NOT NULL,
    title TEXT,
    source TEXT NOT NULL DEFAULT 'manual',
    uid TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_events_user_date ON events(user_id, date);
  /* One row per calendar entry, so re-importing a feed updates instead of doubling. */
  CREATE UNIQUE INDEX IF NOT EXISTS idx_events_uid ON events(user_id, uid) WHERE uid IS NOT NULL;

  /* Sessions survive a restart instead of signing everybody out. */
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires);

  /* OAuth tokens, encrypted at rest. The columns hold ciphertext, never tokens. */
  CREATE TABLE IF NOT EXISTS oauth_tokens (
    user_id INTEGER NOT NULL REFERENCES users(id),
    provider TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at INTEGER,
    scope TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, provider)
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS reminder_prefs (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    enabled INTEGER NOT NULL DEFAULT 0,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    pvt_time TEXT NOT NULL DEFAULT '07:30',
    pvt_days TEXT NOT NULL DEFAULT '1,3,5',
    checkin_time TEXT NOT NULL DEFAULT '21:00',
    weekly_day INTEGER NOT NULL DEFAULT 0,
    weekly_time TEXT NOT NULL DEFAULT '19:00',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  /* One row per reminder actually sent, so a reminder fires once a day at most. */
  CREATE TABLE IF NOT EXISTS reminder_log (
    user_id INTEGER NOT NULL REFERENCES users(id),
    kind TEXT NOT NULL,
    local_date TEXT NOT NULL,
    sent_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, kind, local_date)
  );
`);

/* The moment the athlete chose for their check-in, said back in the reminder. */
addColumn("reminder_prefs", "checkin_anchor TEXT");

/* The daily step can be switched off on its own, without losing the other reminders. */
addColumn("reminder_prefs", "plan_on INTEGER NOT NULL DEFAULT 1");

/* Off unless the athlete turns it on, since it leaves some days blank on purpose. */
addColumn("users", "research_mode INTEGER NOT NULL DEFAULT 0");

db.exec(`
  /* One row per day the coach had something to offer, with everything needed to ask
     later whether it was worth offering: the evidence, the options, the chance each
     choice had, what was picked, and what the data did next. */
  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    status TEXT NOT NULL,
    rule TEXT NOT NULL,
    label TEXT,
    level INTEGER NOT NULL DEFAULT 1,
    severity REAL,
    why TEXT,
    evidence_json TEXT,
    options_json TEXT NOT NULL,
    primary_action TEXT NOT NULL,
    propensity REAL,
    hold_chance REAL NOT NULL DEFAULT 0,
    channels_json TEXT,
    pick TEXT,
    pick_title TEXT,
    picked_at TEXT,
    picked_local TEXT,
    remind_at TEXT,
    done INTEGER,
    helped INTEGER,
    measure TEXT,
    before_value REAL,
    after_value REAL,
    spread REAL,
    effect REAL,
    verdict TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, date)
  );

  /* A change the athlete is testing on themselves, one at a time. */
  CREATE TABLE IF NOT EXISTS experiments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    title TEXT NOT NULL,
    how TEXT,
    measure TEXT NOT NULL,
    design TEXT NOT NULL,
    start_date TEXT NOT NULL,
    days_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    verdict TEXT,
    line TEXT,
    before_value REAL,
    after_value REAL,
    effect REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS experiments_user ON experiments (user_id, status);
`);

/* Every table holding a user's data, in an order that satisfies the foreign keys
   when deleting. Kept here, next to the schema, so a new table cannot be added
   without somebody noticing that account deletion has to know about it. */
db.USER_TABLES = [
  "calibration", "daily_metrics", "pvt_sessions", "daily_checkins", "weekly_checkins",
  "journal_entries", "caffeine_logs", "phases", "events", "integrations", "share_links",
  "oauth_tokens", "push_subscriptions", "reminder_prefs", "reminder_log",
  "plans", "experiments",
];

module.exports = db;
