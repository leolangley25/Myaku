/* Myaku — demo account.
 *
 * Eight weeks of a plausible season for one athlete, ending today. The body holds
 * up the whole way through; from about week five, coursework climbs, control over
 * it falls, reaction time slows, and self-report follows. That is the pattern the
 * product exists to name, and it is invisible to anything measuring only the
 * autonomic side.
 *
 * Around it sits everything a real account would have: setup answers (so Life
 * can show where the athlete started), a season calendar with a crunch week
 * coming up, journal entries already read by a model on the machine, and a
 * check-in moment. Re-run it to bring the dates up to today.
 *
 * Deterministic, so the demo looks the same every time it is rebuilt.
 */

const crypto = require("crypto");
const db = require("../server/db");

const EMAIL = "demo@myaku.app";
const PASSWORD = "seasondemo2026";
const NAME = "Jordan Reyes";
const WEEKS = 8;

/* ---------------- deterministic noise ---------------- */

let seed = 20260911;
function rnd() {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
function gauss(mean, sd) {
  let z = 0;
  for (let i = 0; i < 6; i++) z += rnd();
  return mean + ((z - 3) / Math.sqrt(0.5)) * sd;
}
const round = (v, d = 0) => Number(v.toFixed(d));

/* ---------------- timeline ---------------- */

const DAYS = WEEKS * 7;
const start = new Date();
start.setHours(0, 0, 0, 0);
start.setDate(start.getDate() - (DAYS - 1));

const dayKey = (i) => {
  const d = new Date(start);
  d.setDate(d.getDate() + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const mondayOf = (key) => {
  const d = new Date(key + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* Pressure ramps in from day 28 and keeps climbing to the end. */
const pressure = (i) => Math.max(0, Math.min(1, (i - 28) / 24));

/* ---------------- reset ---------------- */

const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(EMAIL);
if (existing) {
  const id = existing.id;
  db.USER_TABLES.forEach((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(id));
  db.prepare("DELETE FROM users WHERE id = ?").run(id);
}

const salt = crypto.randomBytes(16).toString("hex");
const hash = `${salt}:${crypto.scryptSync(PASSWORD, salt, 64).toString("hex")}`;
const userId = Number(
  db.prepare("INSERT INTO users (name, email, password_hash, sensitivity, onboarded_at) VALUES (?, ?, ?, 'medium', datetime('now'))")
    .run(NAME, EMAIL, hash).lastInsertRowid
);

/* Setup as the current flow records it: who they are, their nights on school and
   free days, the Athlete Sleep Screening Questionnaire (a mild score of 5), a
   normal day on the check-in's own scales, and the journal counted and read. */
db.prepare(`INSERT INTO calibration (user_id, audience, sport, training_days, season_phase,
  typical_bedtime, wake_time, sleep_goal_minutes, setup_version,
  baseline_training, baseline_academic, baseline_personal,
  school_bed, school_wake, free_bed, free_wake,
  sleep_q_hours, sleep_q_satisfaction, sleep_q_latency, sleep_q_waking, sleep_q_medicine, sleep_q_snore, sleep_q_apnea,
  base_load, base_control, base_recovery, base_focus, base_valence, base_arousal,
  journal_in_life, journal_read)
  VALUES (?, 'college', 'Soccer', 5, 'inseason', '23:30', '07:00', 480, 3, 4, 3, 3,
    '23:30', '07:00', '01:00', '09:45', 2, 1, 1, 1, 0, 0, 0,
    5, 7, 7, 7, 0.4, 0.1, 1, 1)`).run(userId);

// Labelled as demo data rather than as a Whoop connection, so nothing in the
// app implies a real wearable is attached to this account.
db.prepare("INSERT INTO integrations (user_id, provider, last_synced_at, rows_imported) VALUES (?, 'demo', datetime('now'), ?)")
  .run(userId, DAYS);
db.prepare("INSERT INTO reminder_prefs (user_id, timezone, checkin_time, checkin_anchor) VALUES (?, ?, '20:30', 'after_dinner')")
  .run(userId, Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");

/* ---------------- the season calendar ---------------- */

/* Practice Monday to Thursday, a team lift on Tuesday mornings, and a game every
   Saturday, alternating home and away, with the trip on the Friday before an away
   game. Midterms sit in weeks five and six. Two weeks from today the conference
   semifinal lands on top of an exam, a project deadline, and a flight, which is the
   crunch week Trends should warn about. Built before the nights, so the night
   before each trip can run short the way it does for real. */
const T = DAYS - 1; // today
const OPPONENTS = ["Westbrook", "Lakeview", "St. Anselm", "Northfield", "Carroll", "Ridgemont", "Bayside", "Holloway", "Crestwood", "Marion", "Eastgate", "Pinecrest"];
const events = [];
const addEvent = (i, kind, title, time = null, endI = null) =>
  events.push({ date: dayKey(i), end_date: endI == null ? null : dayKey(endI), start_time: time, kind, title });
for (let i = 0; i <= T + 28; i++) {
  const dow = new Date(dayKey(i) + "T00:00:00").getDay();
  const week = Math.floor(i / 7);
  if (dow >= 1 && dow <= 4) addEvent(i, "practice", "Practice", "15:30");
  if (dow === 2) addEvent(i, "lift", "Team Lift", "07:00");
  if (dow === 6 && i !== T + 12) {
    const opponent = OPPONENTS[week % OPPONENTS.length];
    if (week % 2) {
      addEvent(i - 1, "travel", `Bus to ${opponent}`, "13:00");
      addEvent(i, "game", `at ${opponent}`, "13:00");
    } else addEvent(i, "game", `vs. ${opponent}`, "19:00");
  }
}
[[31, "exam", "Organic Chemistry Midterm"], [33, "exam", "Statistics Midterm"], [38, "exam", "History Midterm"],
  [45, "deadline", "Lab Report Due"], [50, "deadline", "Problem Set 7 Due"], [T + 3, "deadline", "Problem Set 8 Due"],
  [T + 9, "exam", "Organic Chemistry Exam 3"], [T + 10, "deadline", "Statistics Project Due"]]
  .forEach(([i, kind, title]) => addEvent(i, kind, title, "09:00"));
addEvent(T + 11, "travel", "Flight to Denver", "10:15", T + 12);
addEvent(T + 12, "game", "Conference Semifinal at Denver", "13:00");
const travelMornings = new Set(events.filter((e) => e.kind === "travel").map((e) => e.date));

/* ---------------- channel A: steady body ---------------- */

const insertMetric = db.prepare(`INSERT INTO daily_metrics
  (user_id, date, hrv_ms, rhr_bpm, sleep_minutes, sleep_efficiency, sleep_start, sleep_end, source)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'demo')`);

/* When each night started and ended. Drawn from a generator of its own, so adding
   it does not shift a single number the demo's named patterns depend on. Bedtime
   drifts later as the term gets heavier, and weekend nights start later. */
let timingSeed = 20260914;
function jitter(sd) {
  let z = 0;
  for (let k = 0; k < 6; k++) {
    timingSeed = (timingSeed * 1103515245 + 12345) & 0x7fffffff;
    z += timingSeed / 0x7fffffff;
  }
  return ((z - 3) / Math.sqrt(0.5)) * sd;
}
const pad2 = (n) => String(n).padStart(2, "0");
function stampFor(i, minutesFromMidnight) {
  const d = new Date(start);
  d.setDate(d.getDate() + i);
  d.setMinutes(Math.round(minutesFromMidnight));
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

for (let i = 0; i < DAYS; i++) {
  const p = pressure(i);
  /* Sleep shortens a little under pressure, but nothing a recovery score would
     call alarming. The body is deliberately the boring channel. The drift is kept
     inside how far one person's weekly averages usually move, because the engine
     now knows that spread from population data and would rightly call a bigger
     drift a change. The heart readings ease a touch, the way they do on a body that is
     adapting. The night before a trip runs short, as it does for real. */
  const hrv = round(gauss(68 + p * 1.2, 5.5), 1);
  const rhr = round(gauss(52 - p * 0.7, 2.2), 1);
  const asleep = round(gauss(452 - p * 12, 32) - (travelMornings.has(dayKey(i)) ? 38 : 0));
  const efficiency = round(gauss(92 - p * 0.2, 1.1), 1);

  const morning = new Date(start);
  morning.setDate(morning.getDate() + i);
  const weekend = morning.getDay() === 0 || morning.getDay() === 6;
  const bed = -55 + p * 45 + (weekend ? 50 : 0) + jitter(22);
  const inBed = asleep / (efficiency / 100);

  insertMetric.run(userId, dayKey(i), hrv, rhr, asleep, efficiency, stampFor(i, bed), stampFor(i, bed + inBed));
}

/* ---------------- channel C: reaction time slows ---------------- */

const insertPvt = db.prepare(`INSERT INTO pvt_sessions
  (user_id, date, started_at, duration_ms, n_trials, mean_rt, median_rt,
   mean_reciprocal, sd_rt, sem_rt, lapses, false_starts, caffeine_minutes_prior, device, local_time, valid)
  VALUES (?, ?, ?, 180000, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`);

// The hour drifts a little from test to test, the way a real morning routine does.
const testTime = () => {
  const m = Math.round(440 + jitter(14));
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
};

for (let i = 0; i < DAYS; i++) {
  // Monday, Wednesday, Friday, before training.
  const dow = new Date(dayKey(i) + "T00:00:00").getDay();
  if (![1, 3, 5].includes(dow)) continue;

  const p = pressure(i);
  const n = Math.round(gauss(44, 3));
  const mean = gauss(268 + p * 34, 11);
  const sd = gauss(62 + p * 18, 7);
  const lapses = Math.max(0, Math.round(gauss(1.2 + p * 5.5, 1.1)));

  insertPvt.run(
    userId, dayKey(i), `${dayKey(i)} 07:20:00`, n,
    round(mean, 1), round(mean - gauss(8, 3), 1),
    round(1000 / mean, 3), round(sd, 1), round(sd / Math.sqrt(n), 2),
    lapses, Math.round(rnd() * 1.4),
    rnd() < 0.35 ? Math.round(gauss(50, 20)) : null,
    "iPhone · Touch · 120 Hz",
    testTime()
  );
}

/* ---------------- channel P: load climbs, control falls ---------------- */

const insertDaily = db.prepare(`INSERT INTO daily_checkins
  (user_id, date, load_0_10, recovery_0_10, control_0_10, focus_0_10,
   motivation_0_10, sleep_quality_0_10, valence, arousal, attribution, responded_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

const clamp10 = (v) => Math.max(0, Math.min(10, Math.round(v)));

for (let i = 0; i < DAYS; i++) {
  if (rnd() < 0.12) continue; // a few missed nights, which is realistic

  const p = pressure(i);
  const key = dayKey(i);
  const dow = new Date(key + "T00:00:00").getDay();
  const matchDay = dow === 6;

  const load = clamp10(gauss(4.2 + p * 3.6 + (matchDay ? 1.2 : 0), 1.1));
  const recovery = clamp10(gauss(7 - p * 3.1, 1.2));

  // Control is the half that collapses. The schedule did not get much heavier;
  // the say over it disappeared, which is the difference that makes a season
  // feel survivable or not.
  const control = clamp10(gauss(7.2 - p * 4.4, 1.0));

  // Subjective sharpness tracks the measured slowdown but arrives later and
  // shallower, which is what opens the brain-against-life gap.
  const focus = clamp10(gauss(7.4 - p * 2.4, 1.1));

  // Motivation holds, then goes last. Devaluation is the dimension nobody
  // catches in time precisely because it lags everything else.
  const motivation = clamp10(gauss(8.1 - Math.max(0, p - 0.45) * 6.5, 0.9));

  // Rated worse than the wearable records it, which is the fourth gap and the
  // single most common complaint about devices in this category.
  const sleepQuality = clamp10(gauss(7.3 - p * 3.4, 1.2));

  // Valence drops as pressure builds; arousal stays high because the weeks
  // are busy rather than empty. That is the tense quadrant, not the flat one.
  const valence = Math.max(-1, Math.min(1, gauss(0.45 - p * 1.0, 0.22)));
  const arousal = Math.max(-1, Math.min(1, gauss(0.1 + p * 0.4, 0.25)));

  const tags = [];
  if (matchDay || rnd() < 0.5) tags.push("Training");
  if (p > 0.25 || rnd() < 0.3) tags.push("School");
  if (rnd() < 0.22) tags.push("Personal");
  if (rnd() < 0.15) tags.push("Social");
  if (p > 0.4 && rnd() < 0.25) tags.push("Money");
  if (!tags.length) tags.push("Nothing Specific");

  insertDaily.run(
    userId, key, load, recovery, control, focus, motivation, sleepQuality,
    round(valence, 2), round(arousal, 2),
    tags.join(","), `${key} 21:${String(Math.round(rnd() * 50)).padStart(2, "0")}:00`
  );
}

const insertWeekly = db.prepare(`INSERT INTO weekly_checkins
  (user_id, week_start, demand_training, control_training, feeling_training,
   demand_academic, control_academic, feeling_academic,
   demand_personal, control_personal, feeling_personal,
   sleep_satisfaction, social_connection, emotions,
   abq_exhaustion, abq_accomplishment, abq_devaluation, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

const clamp7 = (v) => Math.max(1, Math.min(7, Math.round(v)));
const clamp5 = (v) => Math.max(1, Math.min(5, Math.round(v)));

const EMO = {
  calm: ["Motivated", "Confident", "Settled", "Content"],
  strained: ["Overwhelmed", "Anxious", "Tense", "Drained", "Frustrated"],
};

for (let w = 0; w < WEEKS; w++) {
  const i = w * 7;
  const p = pressure(i + 3);
  const wk = mondayOf(dayKey(i));

  const emotions = (p > 0.35 ? EMO.strained : EMO.calm).filter(() => rnd() < 0.65);
  if (!emotions.length) emotions.push(p > 0.35 ? "Tense" : "Content");

  insertWeekly.run(
    userId, wk,
    clamp7(gauss(5 + p * 0.8, 0.5)), clamp7(gauss(5.4, 0.5)), clamp7(gauss(6 - p * 0.8, 0.5)),
    // Coursework is where it bites: demand climbs while say over it collapses.
    clamp7(gauss(3 + p * 3.4, 0.5)), clamp7(gauss(5 - p * 3, 0.5)), clamp7(gauss(5 - p * 2.6, 0.5)),
    clamp7(gauss(3 + p * 1.2, 0.6)), clamp7(gauss(5 - p * 1, 0.5)), clamp7(gauss(5 - p * 1.4, 0.6)),
    clamp7(gauss(5 - p * 2, 0.6)), clamp7(gauss(5 - p * 1.8, 0.6)),
    emotions.join(","),
    // Exhaustion rises first, accomplishment erodes with it, and devaluation
    // only starts moving late. That order is the whole argument for asking
    // these three apart instead of summing them into one burnout number.
    clamp5(gauss(1.6 + p * 2.6, 0.4)),
    clamp5(gauss(4.4 - p * 2.2, 0.4)),
    clamp5(gauss(1.3 + Math.max(0, p - 0.5) * 4.4, 0.35)),
    `${dayKey(i + 6)} 20:00:00`
  );
}

/* ---------------- caffeine ---------------- */

const insertCaffeine = db.prepare(
  "INSERT INTO caffeine_logs (user_id, date, label, mg, logged_at) VALUES (?, ?, ?, ?, ?)"
);
const DRINKS = [["Celsius", 200], ["Coffee", 95], ["Cold Brew", 205], ["Red Bull", 80], ["Espresso", 64]];

for (let i = 0; i < DAYS; i++) {
  const p = pressure(i);
  const count = rnd() < 0.35 + p * 0.4 ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const [label, mg] = DRINKS[Math.floor(rnd() * DRINKS.length)];
    // The second one drifts later in the day as the term gets heavier.
    const hour = k === 0 ? 7 + Math.floor(rnd() * 2) : 13 + Math.floor(rnd() * (2 + p * 4));
    insertCaffeine.run(userId, dayKey(i), label, mg,
      `${String(hour).padStart(2, "0")}:${String(Math.round(rnd() * 55)).padStart(2, "0")}`);
  }
}

/* ---------------- journal and context ---------------- */

/* Entries carry the rating the athlete typed, on the same square the daily
   check-in uses. The text is read only if the athlete turns reading on in the
   journal, and then only by a model on their own machine. */
const insertJournal = db.prepare(
  `INSERT INTO journal_entries (user_id, entry_date, content, valence, arousal, domains, word_count, mode,
     read_json, read_model, read_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

/* Each entry with the rating the athlete gave it and the reading a model on their
   machine returned, in the reader's own words: mood, energy, pressure, say, what
   it was about, burnout signs, what lifted it, and a one-line summary. */
const read = (mood, energy, pressure, say, about, signs, lifts, summary) =>
  JSON.stringify({ mood, energy, pressure, say, about, signs, lifts, summary, unsafe: false });

const NOTES = [
  [6, "free", "Good week. Legs felt heavy Thursday but the session on Saturday was the best one this month.", 0.55, 0.2, "Training",
    read("good", "steady", "light", "not mentioned", ["training"], [], ["progress", "enjoyment"], "You had a good training week, and Saturday's session was the best of the month.")],
  [10, "good", "Three good things today. Assisted the winner in the scrimmage, finished the lab report two days early, and had dinner with my sister.", 0.7, 0.35, "Training,School,Family",
    read("very good", "energised", "light", "not mentioned", ["training", "school", "family"], [], ["pride", "progress", "support"], "You noted an assist, an early lab report, and dinner with your sister.")],
  [17, "free", "Slept badly before the away trip and still felt fine. Body seems to be handling the volume.", 0.3, -0.1, "Training,Health",
    read("good", "steady", "moderate", "not mentioned", ["sleep", "training"], [], [], "You slept badly before the away trip but felt your body handled the volume.")],
  [24, "free", "Coach let me plan my own recovery days this week instead of following the sheet. Feels good to steer it myself.", 0.5, 0.1, "Training",
    read("good", "steady", "light", "most of it", ["coach_team", "training"], [], ["support"], "Your coach let you plan your own recovery days this week.")],
  [30, "free", "Two midterms landed in the same week as a double session. Not sure how I am going to fit the reading in.", -0.45, 0.62, "School,Training",
    read("mixed", "wired", "heavy", "not mentioned", ["school", "training"], [], [], "Two midterms landed in the same week as a double training session.")],
  [37, "free", "Reaction test felt slow this morning even though I slept seven and a half hours. Odd.", -0.25, 0.15, "Health",
    read("mixed", "tired", "light", "not mentioned", ["sleep"], [], [], "Your reaction test felt slow even after seven and a half hours of sleep.")],
  [41, "expressive", "Group project partner disappeared again and now the whole presentation is mine. Nobody asked me, and it is eating every evening this week.", -0.55, 0.45, "School",
    read("low", "tired", "heavy", "none", ["school"], [], [], "A group presentation fell to you without a say and is taking your evenings.")],
  [44, "performance", "Coach said I looked a step off in the small-sided games. I felt fine physically, so that surprised me.", -0.5, 0.35, "Training,Competition",
    read("low", "steady", "moderate", "not mentioned", ["coach_team", "training"], [], [], "Your coach said you looked a step off, which surprised you since you felt fine.")],
  [48, "free", "Skipped the film session to finish a problem set. First time I have chosen school over the team.", -0.6, 0.3, "School,Training",
    read("low", "tired", "heavy", "some", ["school", "training", "coach_team"], [], [], "You skipped film to finish a problem set, choosing school over the team for once.")],
  [51, "expressive", "Library until one again. Recovery score still green, which does not match how my head feels at all.", -0.72, 0.48, "School",
    read("low", "drained", "heavy", "not mentioned", ["school", "sleep"], ["exhausted"], [], "You were in the library until one again, and your head feels worse than your score.")],
  [52, "tomorrow", "Plan for tomorrow. Problem set before lunch, email the professor about an extension, lift at four, in bed by eleven.", 0.05, 0.2, "School,Training",
    read("mixed", "steady", "moderate", "most of it", ["school", "training"], [], [], "You planned tomorrow around a problem set, an extension request, a lift, and bedtime.")],
  [54, "free", "Did not want to go in today. Went anyway, but that is new and I do not love it.", -0.68, -0.3, "Training,Personal",
    read("very low", "drained", "moderate", "not mentioned", ["training"], ["caring_less"], [], "You did not want to go to training today, which is new for you.")],
];
NOTES.forEach(([i, mode, text, valence, arousal, domains, reading]) =>
  insertJournal.run(userId, dayKey(i), text, valence, arousal, domains, text.trim().split(/\s+/).length,
    mode, reading, "llama3.2", `${dayKey(i)} 21:40:00`)
);

const insertEvent = db.prepare(
  "INSERT INTO events (user_id, date, end_date, start_time, kind, title, source) VALUES (?, ?, ?, ?, ?, ?, 'ics')"
);
events.forEach((e) => insertEvent.run(userId, e.date, e.end_date, e.start_time, e.kind, e.title));

db.prepare("INSERT INTO phases (user_id, label, start_date, end_date) VALUES (?, ?, ?, ?)")
  .run(userId, "Midterms", dayKey(29), dayKey(40));
db.prepare("INSERT INTO phases (user_id, label, start_date, end_date) VALUES (?, ?, ?, ?)")
  .run(userId, "Conference Play", dayKey(42), dayKey(DAYS - 1));

db.prepare("INSERT INTO share_links (user_id, token, label) VALUES (?, ?, ?)")
  .run(userId, "demoshare0001coach", "Coach Rivera");

/* ---------------- steps and experiments ---------------- */

/* The coach is run over the last three weeks exactly as the app would have run it, one
   day at a time and blind to what came later, so every step in the demo is one the
   engine really chose. The athlete's answers are made up, and so is the effect a step
   has on the day after it, in the same way the rest of this season is. The results on
   the What Works page are then worked out by the app from that data. */
const coach = require("../server/coach");
const { compute: readWeek } = require("../server/divergence");
const bodyModel = require("../server/body");
const schedule = require("../server/schedule");

const rowsOf = (table, order) => db.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY ${order}`).all(userId);
const seasonTo = (key) => ({
  metrics: rowsOf("daily_metrics", "date").filter((r) => r.date <= key),
  sessions: rowsOf("pvt_sessions", "date").filter((r) => r.date <= key),
  daily: rowsOf("daily_checkins", "date").filter((r) => r.date <= key),
  weekly: rowsOf("weekly_checkins", "week_start").filter((r) => r.week_start <= key),
  journal: rowsOf("journal_entries", "entry_date").filter((r) => r.entry_date <= key).map((r) => ({ ...r, reading: JSON.parse(r.read_json) })),
});

/* More sleep starts the night earlier rather than ending it later. */
function addSleep(key, minutes) {
  const row = db.prepare("SELECT sleep_start FROM daily_metrics WHERE user_id = ? AND date = ?").get(userId, key);
  if (!row) return;
  const at = new Date(row.sleep_start.replace(" ", "T"));
  at.setMinutes(at.getMinutes() - minutes);
  const stamp = `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  db.prepare("UPDATE daily_metrics SET sleep_minutes = sleep_minutes + ?, sleep_start = ? WHERE user_id = ? AND date = ?").run(minutes, stamp, userId, key);
}
const lift = (column, key, by) =>
  db.prepare(`UPDATE daily_checkins SET ${column} = MIN(10, ${column} + ?) WHERE user_id = ? AND date = ?`).run(by, userId, key);
const COLUMN = { recovery: "recovery_0_10", focus: "focus_0_10", control: "control_0_10", motivation: "motivation_0_10" };
/* Which steps suit this athlete, and which do nothing for them. */
const SUITS = new Set(["detach_hour", "earlier_lights_out", "tomorrow_list", "steady_night", "recovery_night", "renegotiate_one"]);

function insertExperiment(action, startI, design) {
  const days = coach.experimentDays({ design, start: dayKey(startI), seed: `demo-${action}` });
  const context = coach.context({
    ...seasonTo(dayKey(startI)), divergence: readWeek({ ...seasonTo(dayKey(startI)), today: dayKey(startI) }),
    body: bodyModel.compute({ metrics: seasonTo(dayKey(startI)).metrics, daily: [], goalMinutes: 480 }),
    season: null, today: dayKey(startI),
  });
  const option = coach.optionFor(action, context);
  const measure = coach.TRIABLE[action].measure;
  days.forEach((d) => { if (d.on && d.date < dayKey(T)) d.done = true; });
  const id = db.prepare(`INSERT INTO experiments (user_id, action, title, how, measure, design, start_date, days_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(userId, action, option.title, option.how, measure, design, dayKey(startI), JSON.stringify(days)).lastInsertRowid;
  return { id, days, measure, design };
}

const finished = insertExperiment("detach_hour", 32, "switch");
finished.days.forEach((d) => d.on && lift("recovery_0_10", coach.shift(d.date, 1), 2));
{
  const r = coach.experimentResult(finished, seasonTo(dayKey(T)), dayKey(T));
  db.prepare("UPDATE experiments SET status = 'done', verdict = ?, line = ?, before_value = ?, after_value = ?, effect = ? WHERE id = ?")
    .run(r.verdict, r.line, r.before ?? null, r.after ?? null, r.effect ?? null, finished.id);
}
insertExperiment("tomorrow_list", T - 3, "switch");

const history = [];
const insertPlan = db.prepare(`INSERT INTO plans (user_id, date, status, rule, label, level, severity, why, evidence_json, options_json,
  primary_action, propensity, hold_chance, channels_json, pick, pick_title, picked_local, done, helped, measure, before_value, after_value, spread, effect, verdict)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (let i = T - 22; i < T; i++) {
  const today = dayKey(i);
  const snap = seasonTo(today);
  const calendar = events.map((e) => ({ ...e }));
  const decision = coach.decide({
    context: coach.context({
      ...snap, divergence: readWeek({ ...snap, today }),
      body: bodyModel.compute({ metrics: snap.metrics, daily: snap.daily, goalMinutes: 480 }),
      events: calendar, season: schedule.season({ events: calendar, metrics: snap.metrics, today }),
      caffeine: rowsOf("caffeine_logs", "date").filter((r) => r.date <= today),
      cal: { school_bed: "23:30", school_wake: "07:00" }, today, minutes: 1230, moment: "20:30",
    }),
    history, seed: "demo",
  });
  if (decision.status !== "offered") continue;

  const n = history.length;
  const suited = decision.options.find((o) => SUITS.has(o.id)) || decision.options[0];
  const option = n % 3 === 1 ? decision.options[0] : suited;
  const status = n % 6 === 4 ? "offered" : "picked";
  const done = status === "picked" && i < T - 1 ? (n % 5 === 3 ? 0 : 1) : null;
  if (done === 1 && SUITS.has(option.id)) {
    const next = coach.shift(today, 1);
    if (option.measure === "sleep_minutes") addSleep(next, 24);
    else if (COLUMN[option.measure]) lift(COLUMN[option.measure], next, 2);
  }
  const after = coach.outcome({ measure: option.measure, date: today, today: dayKey(T) }, seasonTo(dayKey(T))) || {};
  const row = {
    date: today, status, rule: decision.rule, primary: decision.primary, pick: status === "picked" ? option.id : null,
    pickTitle: option.title, done, helped: done === 1 ? (after.verdict === "better" ? 1 : after.verdict === "worse" ? 0 : 2) : null,
    verdict: after.verdict || null, measure: option.measure, pickedLocal: status === "picked" ? `20:${pad2(30 + (n % 4) * 5)}` : null,
  };
  history.push(row);
  insertPlan.run(userId, today, status, decision.rule, decision.label, decision.level, decision.severity, decision.why,
    JSON.stringify(decision.evidence), JSON.stringify(decision.options), decision.primary, decision.propensity, JSON.stringify(decision.channels),
    row.pick, row.pick ? row.pickTitle : null, row.pickedLocal, row.done, row.helped, row.measure,
    after.before ?? null, after.after ?? null, after.spread ?? null, after.effect ?? null, row.verdict);
}
console.log(`Steps: ${history.length}, picked ${history.filter((h) => h.pick).length}, better after ${history.filter((h) => h.done === 1 && h.verdict === "better").length}.`);

/* ---------------- report ---------------- */

const { compute } = require("../server/divergence");
const analytics = require("../server/analytics");

const snap = {
  metrics: db.prepare("SELECT * FROM daily_metrics WHERE user_id = ? ORDER BY date").all(userId),
  sessions: db.prepare("SELECT * FROM pvt_sessions WHERE user_id = ? ORDER BY date").all(userId),
  daily: db.prepare("SELECT * FROM daily_checkins WHERE user_id = ? ORDER BY date").all(userId),
  weekly: db.prepare("SELECT * FROM weekly_checkins WHERE user_id = ? ORDER BY week_start").all(userId),
  journal: db.prepare("SELECT * FROM journal_entries WHERE user_id = ? ORDER BY entry_date").all(userId),
  caffeine: db.prepare("SELECT * FROM caffeine_logs WHERE user_id = ? ORDER BY date").all(userId),
  phases: db.prepare("SELECT * FROM phases WHERE user_id = ? ORDER BY start_date").all(userId),
};

console.log(`Seeded ${NAME} <${EMAIL}> over ${WEEKS} weeks.`);
console.log(`  ${snap.metrics.length} days of wearable data`);
console.log(`  ${snap.sessions.length} vigilance sessions`);
console.log(`  ${snap.daily.length} daily check-ins`);
console.log(`  ${snap.weekly.length} weekly reflections`);
console.log(`  ${snap.journal.length} journal entries, ${snap.journal.filter((j) => j.valence != null).length} rated, ${snap.journal.filter((j) => j.read_json).length} read`);
const crunch = require("../server/schedule").season({
  events: db.prepare("SELECT * FROM events WHERE user_id = ?").all(userId), metrics: snap.metrics, today: dayKey(T),
});
console.log(`  ${crunch.counted} calendar events, crunch week ahead: ${crunch.next ? `${crunch.next.start} (${crunch.next.ratio}x a typical week)` : "none"}`);
crunch.responses.forEach((r) => console.log(`    ${r.kind} nights ${r.deltaMinutes > 0 ? "+" : ""}${r.deltaMinutes} min over ${r.nights}`));
console.log("");

["light", "medium", "heavy"].forEach((s) => {
  const d = compute({ ...snap, sensitivity: s, today: dayKey(DAYS - 1) });
  const f = (z) => (z == null ? "  null" : ((z > 0 ? "+" : "") + z.toFixed(2)).padStart(6));
  console.log(
    `  ${s.padEnd(7)} body${f(d.channels.autonomic.z)}  brain${f(d.channels.cognitive.z)}  life${f(d.channels.psychological.z)}` +
    `  ->  ${d.state ? d.state.name : "calibrating"} (${d.readings.length} reading${d.readings.length === 1 ? "" : "s"})`
  );
});

const a = analytics.compute(snap);
const pct = (v) => (v == null ? "—" : Math.round(v * 100) + "%");
console.log("");
console.log("  trends");
console.log(`    heaviest day        ${a.dayOfWeek.heaviest ? a.dayOfWeek.heaviest.day : "—"}`);
console.log(`    strain days         ${a.controlMap.strainDays} of ${a.controlMap.n}`);
console.log(`    load ratio points   ${a.loadRatio.series.length}`);
console.log(`    caffeine test       n=${a.caffeineSleep.n} rho=${a.caffeineSleep.rho == null ? "—" : a.caffeineSleep.rho.toFixed(2)} p=${a.caffeineSleep.p == null ? "—" : a.caffeineSleep.p.toFixed(3)}`);
console.log(`    sleep perception    ${a.sleepPerception.worseThanMeasured} felt worse, ${a.sleepPerception.betterThanMeasured} felt better, ${a.sleepPerception.agreed} agreed`);
console.log(`    burnout weeks       ${a.burnout.length}`);
console.log(`    top heavy-day tag   ${a.attribution.tags.length ? `${a.attribution.tags[0].tag} (${pct(a.attribution.tags[0].heavy)} heavy vs ${pct(a.attribution.tags[0].light)} light)` : "—"}`);
