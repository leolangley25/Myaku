/* Myaku — the coach.
 *
 * The divergence engine says which part of a week moved. This file decides what, if
 * anything, to offer about it: one step a day, picked from the data that moved, timed
 * for when it can still help, and followed up afterwards to see whether it did.
 *
 * It is built as a just-in-time adaptive intervention (Nahum-Shani and colleagues,
 * 2018): decision points, the data that tailors them, a library of actions, rules that
 * join the two, and a near outcome that says whether an action was worth offering.
 *
 * Six rules on how it speaks, because feedback about the person rather than the task
 * lowers performance about a third of the time (Kluger and DeNisi, 1996), and being
 * told a night was poor is enough to feel worse the next day (Gavriloff and
 * colleagues, 2018):
 *
 *   Never a verdict on the person, only on the week's data.
 *   Every message ends in something the athlete can do.
 *   No night is ever called bad. Tonight's plan is offered instead.
 *   The reason is given in one line, from their own numbers.
 *   There is a choice of two or three.
 *   What has worked for them before is shown back to them.
 *
 * Everything here is a pure function. Storage lives in routes/coach.js.
 */

const { weekLoad } = require("./schedule");

const DAY_MS = 24 * 60 * 60 * 1000;
const HARD_KINDS = ["exam", "game", "deadline", "travel"];

/* ---------------- small helpers ---------------- */

const shift = (date, days) => new Date(Date.parse(date + "T00:00:00Z") + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY_MS);
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const day10 = (d) => String(d || "").slice(0, 10);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function sd(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (date) => WEEKDAYS[new Date(date + "T00:00:00Z").getUTCDay()];

const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const wrap = (minutes) => ((Math.round(minutes) % 1440) + 1440) % 1440;
const hhmm = (minutes) => {
  const v = wrap(minutes);
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};
const clock = (minutes) => {
  const v = wrap(minutes);
  const h = Math.floor(v / 60);
  return `${h % 12 || 12}:${String(v % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
/* Bedtimes sit either side of midnight, so they are counted from noon. */
const fromNoon = (minutes) => (minutes < 720 ? minutes + 1440 : minutes);

const duration = (minutes) => `${Math.floor(Math.round(minutes) / 60)}h ${String(Math.round(minutes) % 60).padStart(2, "0")}m`;

/* ---------------- a repeatable source of chance ---------------- */

/* The same athlete on the same day always gets the same draw, so opening the app
   twice cannot change the suggestion and a test can assert on it. */
function rngFrom(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rnd) {
  let u = 0;
  while (u === 0) u = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
}

/* Marsaglia and Tsang's method. Shapes here are always above one. */
function gamma(shape, rnd) {
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(rnd);
    const v = (1 + c * x) ** 3;
    if (v <= 0) continue;
    const u = rnd();
    if (Math.log(u || 1e-12) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

function beta(a, b, rnd) {
  const x = gamma(a, rnd);
  return x / (x + gamma(b, rnd));
}

/* ---------------- what an action is judged by ---------------- */

/* The near outcome for each action. `window` is how many days after the step the
   measurement can land, `take` whether to use the first one or the average, and
   `floor` the smallest spread to divide by, so a very steady athlete is not told that
   a trivial wobble was a result. */
const MEASURES = {
  sleep_minutes: { from: "metrics", key: "sleep_minutes", better: 1, window: 1, floor: 20, label: "Sleep", say: duration },
  sleep_efficiency: { from: "metrics", key: "sleep_efficiency", better: 1, window: 1, floor: 1.5, label: "Sleep Efficiency", say: (v) => `${Math.round(v)}%` },
  hrv_ms: { from: "metrics", key: "hrv_ms", better: 1, window: 1, floor: 4, label: "Heart Rate Variability", say: (v) => `${Math.round(v)} ms` },
  rhr_bpm: { from: "metrics", key: "rhr_bpm", better: -1, window: 1, floor: 1.5, label: "Resting Heart Rate", say: (v) => `${Math.round(v)} bpm` },
  reaction: { from: "sessions", key: "mean_rt", better: -1, window: 4, take: "first", floor: 10, label: "Reaction Time", say: (v) => `${Math.round(v)} ms` },
  control: { from: "daily", key: "control_0_10", better: 1, window: 2, take: "first", floor: 1, label: "Say Over Your Day", say: (v) => `${round1(v)} out of 10` },
  recovery: { from: "daily", key: "recovery_0_10", better: 1, window: 2, take: "first", floor: 1, label: "Felt Recovery", say: (v) => `${round1(v)} out of 10` },
  focus: { from: "daily", key: "focus_0_10", better: 1, window: 2, take: "first", floor: 1, label: "Felt Focus", say: (v) => `${round1(v)} out of 10` },
  motivation: { from: "daily", key: "motivation_0_10", better: 1, window: 3, floor: 1, label: "Motivation", say: (v) => `${round1(v)} out of 10` },
  sleep_rating: { from: "daily", key: "sleep_quality_0_10", better: 1, window: 1, floor: 1, label: "How The Night Felt", say: (v) => `${round1(v)} out of 10` },
  mood: { from: "daily", key: "valence", better: 1, window: 2, take: "first", floor: 0.15, label: "Mood", say: (v) => `${round1((v + 1) * 5)} out of 10` },
  devaluation: { from: "weekly", key: "abq_devaluation", better: -1, window: 10, take: "first", floor: 0.5, back: 21, need: 1, label: "Caring About Your Sport", say: (v) => `${round1(6 - v)} out of 5` },
  mood_swing: { from: "swing", better: -1, window: 7, floor: 0.08, label: "Day-To-Day Mood Swing", say: (v) => `${round1(v * 5)} points` },
};
function round1(v) {
  return Math.round(v * 10) / 10;
}

const HELPED_AT = 0.5; // of the athlete's own spread, before an outcome counts as moved

function valuesFor(measure, data) {
  const m = MEASURES[measure];
  if (!m || m.from === "swing") return [];
  const rows = data[m.from] || [];
  const dateOf = m.from === "weekly" ? (r) => shift(day10(r.week_start), 6) : (r) => day10(r.date);
  const byDay = {};
  rows.forEach((r) => {
    if (r[m.key] == null || (m.from === "sessions" && !r.valid)) return;
    (byDay[dateOf(r)] = byDay[dateOf(r)] || []).push(Number(r[m.key]));
  });
  return Object.keys(byDay).sort().map((date) => ({ date, value: mean(byDay[date]) }));
}

/* The athlete's own spread, from the median absolute deviation, so one odd night does
   not hide every later change. */
function spreadOf(values, floor) {
  const med = median(values);
  if (med == null) return floor;
  return Math.max(floor, 1.4826 * median(values.map((v) => Math.abs(v - med))));
}

/* What happened after a step: the measurement that followed, against the week before
   it, in units of the athlete's own spread. Returns null while it could still arrive.

   A strained week tends to ease by itself, so a good night after a suggestion is not
   proof that the suggestion did it. That is why the page counts steps that were
   skipped as well as steps that were done, and why research mode exists. */
function outcome({ measure, date, today }, data) {
  const m = MEASURES[measure];
  if (!m) return null;

  if (m.from === "swing") {
    const before = swing(data.daily || [], date);
    if (today < shift(date, 7)) return null;
    const after = swing(data.daily || [], shift(date, 7));
    if (before.now == null || after.now == null) return { verdict: "missing" };
    return judge(before.now, after.now, m.floor, m.better);
  }

  const all = valuesFor(measure, data);
  const back = m.back || 7;
  const before = all.filter((v) => v.date > shift(date, -back) && v.date <= date).map((v) => v.value);
  const usual = all.filter((v) => v.date > shift(date, -35) && v.date <= date).map((v) => v.value);
  const after = all.filter((v) => v.date > date && v.date <= shift(date, m.window));
  const waiting = today <= shift(date, m.window);

  if (before.length < (m.need || 3)) return waiting ? null : { verdict: "missing" };
  if (!after.length) return waiting ? null : { verdict: "missing" };
  if (m.take !== "first" && waiting && after.length < m.window) return null;

  const value = m.take === "first" ? after[0].value : mean(after.map((v) => v.value));
  return judge(mean(before), value, spreadOf(usual, m.floor), m.better);
}

function judge(before, after, spread, better) {
  const effect = ((after - before) / spread) * better;
  return {
    before: Math.round(before * 100) / 100,
    after: Math.round(after * 100) / 100,
    spread: Math.round(spread * 100) / 100,
    effect: Math.round(effect * 100) / 100,
    verdict: effect >= HELPED_AT ? "better" : effect <= -HELPED_AT ? "worse" : "same",
  };
}

/* How much mood has varied from day to day this week, against the four weeks before.
   Rising swings came before some depressive episodes (van de Leemput and colleagues,
   2014) but caught only a third of them when tested again (Smit and colleagues, 2025),
   so this only ever earns a gentle check-in. */
function swing(daily, today) {
  const inside = (from, to) =>
    daily.filter((r) => r.valence != null && day10(r.date) > shift(today, from) && day10(r.date) <= shift(today, to)).map((r) => Number(r.valence));
  const now = inside(-7, 0);
  const weeks = [-14, -21, -28, -35].map((from) => inside(from, from + 7)).filter((w) => w.length >= 4).map(sd);
  return { now: now.length >= 5 ? sd(now) : null, usual: weeks.length >= 2 ? median(weeks) : null, days: now.length };
}

/* ---------------- the week, as the rules see it ---------------- */

/* Consecutive weeks, ending with this one, that a channel has sat past the bar. */
function heldWeeks(channel, bar) {
  if (!channel || !channel.current) return 0;
  const points = channel.points || [];
  let n = 0;
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].z == null || points[i].z < bar) break;
    if (i < points.length - 1 && daysBetween(points[i].week, points[i + 1].week) !== 7) break;
    n++;
  }
  return n;
}

const HALF_LIFE_HOURS = 5;
const CLEAR_MG = 30;

/* Tonight, in the athlete's own hours. Lights out moves toward what their sleep goal
   needs, but never more than an hour earlier than they already manage, because a
   bedtime nobody can keep is not a plan. */
function nightPlan({ body, cal, caffeine, today }) {
  const sleep = (body && body.sleep) || {};
  const timing = sleep.timing || {};
  const usualBed = fromNoon(toMinutes(timing.usualBedtime) ?? toMinutes(cal.school_bed) ?? toMinutes(cal.typical_bedtime) ?? 1380);
  const wake = toMinutes(timing.usualWake) ?? toMinutes(cal.school_wake) ?? toMinutes(cal.wake_time) ?? 420;
  const needed = sleep.inBedNeeded || Math.round(((body && body.goal) || 480) / 0.92);
  const ideal = wake + 1440 - needed;
  const target = Math.min(usualBed, Math.max(ideal, usualBed - 60));
  const lightsOut = Math.floor(target / 15) * 15;

  /* The cutoff uses the same half-life the Caffeine page does, for the dose this
     athlete usually has, held between noon and three so it stays something a person
     would actually follow. */
  const recent = (caffeine || []).filter((c) => day10(c.date) > shift(today, -14) && day10(c.date) <= today);
  const dose = median(recent.map((c) => Number(c.mg)).filter((v) => v > 0)) || 95;
  const hours = HALF_LIFE_HOURS * Math.log2(Math.max(1.2, dose / CLEAR_MG));
  const cutoff = Math.min(900, Math.max(720, Math.floor((lightsOut - hours * 60) / 30) * 30));
  const week = recent.filter((c) => day10(c.date) > shift(today, -7));
  const lateDays = new Set(week.filter((c) => (toMinutes(c.logged_at) ?? 0) > cutoff).map((c) => day10(c.date))).size;

  return { usualBed, wake, lightsOut, earlyLightsOut: Math.floor((usualBed - 60) / 15) * 15, cutoff, dose, logsCaffeine: recent.length >= 3, lateDays };
}

/* The pile-up ahead, found while there are still two to five days to act on it. Each
   seven-day stretch starting in that window is weighed the way the Schedule page
   weighs a week, against this athlete's own ordinary week. */
function crunchAhead(events, season, today) {
  if (!season || !season.thresholds) return null;
  const typical = season.typical && season.typical.score;
  let best = null;
  for (let lead = 2; lead <= 5; lead++) {
    const from = shift(today, lead);
    const to = shift(from, 6);
    const load = weekLoad(events, from, to);
    const ratio = typical ? load.score / typical : null;
    if (load.score < season.thresholds.score || (ratio != null && ratio < season.thresholds.ratio)) continue;
    if (!best || load.score > best.score) best = { score: load.score, ratio, from, to };
  }
  if (!best) return null;
  const inside = events
    .filter((e) => HARD_KINDS.includes(e.kind) && day10(e.date) >= best.from && day10(e.date) <= best.to)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (inside.length < 2) return null;
  const first = day10(inside[0].date);
  const lead = daysBetween(today, first);
  if (lead < 2 || lead > 5) return null;
  return { ...best, first, lead, events: inside, hardest: hardestDay(inside) };
}

function hardestDay(list) {
  const rank = { exam: 4, game: 3, deadline: 2, travel: 1 };
  return [...list].sort((a, b) => rank[b.kind] - rank[a.kind] || (a.date < b.date ? -1 : 1))[0];
}

function context(input) {
  const { divergence: d, body, daily = [], weekly = [], journal = [], events = [], season, caffeine = [], cal = {}, today, minutes = 1200, moment = null } = input;
  const cfg = d.thresholds;
  const channels = d.channels || {};
  const z = (key) => (channels[key] && channels[key].current ? channels[key].z : null);
  const part = (key, name) => (channels[key] && channels[key].current && channels[key].parts ? channels[key].parts[name] ?? null : null);
  const raised = (v) => v != null && v >= cfg.notable;

  const signs = (key, back) =>
    journal.filter((j) => j.reading && (j.reading.signs || []).includes(key) && day10(j.entry_date) > shift(today, -back) && day10(j.entry_date) <= today).length;

  const weeks = [...weekly].filter((w) => w.abq_devaluation != null).sort((a, b) => (a.week_start < b.week_start ? -1 : 1));
  const latest = weeks[weeks.length - 1];
  const fresh = latest && daysBetween(day10(latest.week_start), today) <= 14;

  const tomorrow = events.filter((e) => day10(e.date) === shift(today, 1) && ["exam", "game"].includes(e.kind));
  const due = events
    .filter((e) => e.kind === "deadline" && day10(e.date) > today && day10(e.date) <= shift(today, 7))
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;

  return {
    today, minutes, cfg, raised, part, state: d.state, confidence: d.confidence,
    z: { body: z("autonomic"), brain: z("cognitive"), life: z("psychological") },
    held: {
      body: heldWeeks(channels.autonomic, cfg.notable),
      brain: heldWeeks(channels.cognitive, cfg.notable),
      life: heldWeeks(channels.psychological, cfg.notable),
    },
    prolonged: heldWeeks(channels.psychological, cfg.marked) >= 3,
    sleepWeek: body && body.sleep && body.sleep.week ? body.sleep.week.average : null,
    goal: (body && body.goal) || 480,
    night: nightPlan({ body, cal, caffeine, today }),
    tomorrow: hardestDay(tomorrow) || null,
    due,
    crunch: crunchAhead(events, season, today),
    hardOnSelf: signs("hard_on_self", 7),
    caringLess: signs("caring_less", 14),
    devaluation: { now: fresh ? latest.abq_devaluation : null, before: median(weeks.slice(0, -1).map((w) => w.abq_devaluation)) },
    swing: swing(daily, today),
    /* When this athlete tends to answer, which is when a nudge is worth sending. */
    evening: toMinutes(moment) ?? 1230,
  };
}

/* ---------------- the action library ---------------- */

/* How strongly the evidence backs an action, as the starting guess the athlete's own
   results then move. Worth about five of their own results, so a season can overturn
   it. The label is shown beside the action. */
const EVIDENCE = {
  moderate: { a: 3, b: 2, label: "Moderate Evidence" },
  early: { a: 2.7, b: 2.3, label: "Early Evidence" },
  reasoned: { a: 2.4, b: 2.4, label: "Reasoned, Not Proven" },
};

const MOMENTS = {
  now: "This Afternoon", tonight: "Tonight", tomorrow: "Tomorrow", today: "Today", week: "This Week",
};

const SOURCE = {
  extension: { label: "Mah and Colleagues, 2011", url: "https://pubmed.ncbi.nlm.nih.gov/21731144/" },
  ritland: { label: "Ritland and Colleagues, 2019", url: "https://pubmed.ncbi.nlm.nih.gov/31096123/" },
  banking: { label: "Arnal and Colleagues, 2015", url: "https://pubmed.ncbi.nlm.nih.gov/26194565/" },
  nap: { label: "Lastella and Colleagues, 2021", url: "https://doi.org/10.2147/NSS.S315556" },
  caffeine: { label: "Gardiner and Colleagues, 2023", url: "caffeine.html" },
  ifthen: { label: "Wang and Colleagues, 2021", url: "https://pubmed.ncbi.nlm.nih.gov/34054628/" },
  proactive: { label: "Aspinwall and Taylor, 1997", url: "https://pubmed.ncbi.nlm.nih.gov/9136643/" },
  detach: { label: "Hartner-Tiefenthaler and Schoellbauer, 2023", url: "https://www.nature.com/articles/s41598-023-45906-6" },
  compassion: { label: "Mosewich and Colleagues, 2013", url: "https://doi.org/10.1123/jsep.35.5.514" },
  reappraise: { label: "Jamieson and Colleagues, 2010", url: "https://pubmed.ncbi.nlm.nih.gov/20161454/" },
  list: { label: "Scullin and Colleagues, 2018", url: "journal.html" },
  control: { label: "Karasek, 1979", url: "references.html#refs-life" },
  trust: { label: "Gulliver and Colleagues, 2012", url: "https://pubmed.ncbi.nlm.nih.gov/23009161/" },
  overtraining: { label: "Meeusen and Colleagues, 2013", url: "https://pubmed.ncbi.nlm.nih.gov/23247672/" },
  good: { label: "Seligman and Colleagues, 2005", url: "journal.html" },
};

/* Each action is written as something to do, with the smallest version of how. */
const ACTIONS = {
  earlier_lights_out: {
    evidence: "moderate", moment: "tonight", measure: "sleep_minutes", source: "extension",
    title: (c) => `Lights out by ${clock(c.night.lightsOut)}.`,
    how: () => "Set an alarm for 45 minutes before, and use it as the signal to start winding down.",
    clock: (c) => c.night.lightsOut - 45,
  },
  bank_sleep: {
    evidence: "early", moment: "tonight", measure: "sleep_minutes", source: "banking",
    title: (c) => `Lights out by ${clock(c.night.earlyLightsOut)}, starting tonight.`,
    how: (c) => `Repeat it each night until ${c.crunch ? weekday(c.crunch.first) : "the busy stretch"}. Extra sleep before a hard stretch softens the drop that comes with it.`,
    clock: (c) => c.night.earlyLightsOut - 45,
  },
  caffeine_cutoff: {
    evidence: "moderate", moment: "today", measure: "sleep_minutes", source: "caffeine",
    needs: (c) => c.night.logsCaffeine && c.minutes < c.night.cutoff,
    title: (c) => `Last caffeine by ${clock(c.night.cutoff)}.`,
    how: () => "Switch to water or decaf after that. The time comes from your usual drink and your usual bedtime.",
    clock: (c) => c.night.cutoff - 30,
    expires: (c) => c.night.cutoff,
  },
  short_nap: {
    evidence: "early", moment: "now", measure: "reaction", source: "nap",
    needs: (c) => c.minutes >= 600 && c.minutes < 870,
    title: () => "Nap 20 minutes before 3:00 PM.",
    how: () => "Set an alarm for 25 minutes and lie down somewhere dark. Later naps can push bedtime back.",
    clock: (c) => Math.max(c.minutes + 5, 800),
    expires: () => 900,
  },
  recovery_night: {
    evidence: "moderate", moment: "tonight", measure: "hrv_ms", source: "ritland",
    title: () => "Make tonight a recovery night.",
    how: (c) => `Eat well, stretch for ten minutes, and have the lights out by ${clock(c.night.lightsOut)}.`,
    clock: (c) => c.night.lightsOut - 90,
  },
  coach_word: {
    evidence: "early", moment: "today", measure: "rhr_bpm", source: "overtraining",
    title: () => "Ask About Tomorrow's Session",
    how: () => "Tell your coach or trainer your body is carrying more than usual, and ask whether there is room to go lighter.",
    clock: (c) => c.evening - 120,
  },
  protect_bedtime: {
    evidence: "early", moment: "tonight", measure: "sleep_minutes", source: "extension",
    title: (c) => `Keep tonight clear after ${clock(c.night.lightsOut - 60)}.`,
    how: () => "Leave the last hour with nothing due in it, so the night starts when you want it to.",
    clock: (c) => c.night.lightsOut - 90,
  },
  retest_clean: {
    evidence: "reasoned", moment: "tomorrow", measure: "reaction",
    title: () => "Retest at your usual hour tomorrow.",
    how: () => "Take the three-minute test before any caffeine. One test can be noise, and a second one says more.",
    link: "pvt.html",
  },
  study_blocks: {
    evidence: "reasoned", moment: "tonight", measure: "focus",
    title: () => "Study In Shorter Blocks",
    how: () => "Work for 45 minutes, then get up for ten. Stop an hour before bed.",
    clock: (c) => c.evening - 60,
  },
  renegotiate_one: {
    evidence: "early", moment: "tonight", measure: "control", source: "control",
    title: () => "Move One Thing",
    how: () => "Pick the task you have the least say over, and ask to move it, shrink it, or share it.",
    clock: (c) => c.evening,
  },
  ask_extension: {
    evidence: "reasoned", moment: "today", measure: "control",
    needs: (c) => !!c.due,
    title: () => "Ask For More Time",
    how: (c) => `Send one short message about ${c.due.title || "what is due"}, due ${weekday(day10(c.due.date))}. Asking early is easier than asking late.`,
    clock: (c) => Math.min(c.evening, 1080),
  },
  detach_hour: {
    evidence: "early", moment: "tonight", measure: "recovery", source: "detach",
    title: () => "Take one hour fully off.",
    how: () => "Pick something with no school and no sport in it, and leave your phone in another room.",
    clock: (c) => c.evening,
  },
  compassion_note: {
    evidence: "moderate", moment: "tonight", measure: "mood", source: "compassion",
    title: () => "Write to yourself as a teammate.",
    how: () => "Take five minutes to write what you would tell a teammate who had the same week. Then read it back as yours.",
    link: "journal.html?mode=teammate",
    clock: (c) => c.evening,
  },
  reframe_setback: {
    evidence: "early", moment: "tonight", measure: "mood", source: "compassion",
    title: () => "Find One Next Step",
    how: () => "Write one line on what happened, one on what you would try next time, and stop there.",
    link: "journal.html?mode=performance",
    clock: (c) => c.evening,
  },
  values_note: {
    evidence: "early", moment: "week", measure: "devaluation",
    title: () => "Write down why you play.",
    how: () => "List three things about your sport you would miss, and keep the list where you will see it before practice.",
    link: "journal.html?mode=free",
    clock: (c) => c.evening,
  },
  talk_teammate: {
    evidence: "early", moment: "week", measure: "devaluation", source: "trust",
    title: () => "Talk To A Teammate",
    how: () => "Tell someone on your team how the season feels lately. You do not need an answer ready.",
    clock: (c) => c.evening - 60,
  },
  nerves_as_fuel: {
    evidence: "moderate", moment: "tomorrow", measure: "focus", source: "reappraise",
    title: () => "Read nerves as getting ready.",
    how: () => "When your heart speeds up, tell yourself it is your body getting ready to perform. Students who did this scored higher.",
    clock: (c) => c.evening,
  },
  steady_night: {
    evidence: "early", moment: "tonight", measure: "focus", source: "extension",
    title: (c) => `Lights out by ${clock(c.night.lightsOut)}, nothing new.`,
    how: () => "Same dinner, same routine, same wake time. Tonight is for keeping things familiar.",
    clock: (c) => c.night.lightsOut - 45,
  },
  tomorrow_list: {
    evidence: "early", moment: "tonight", measure: "focus", source: "list",
    title: () => "Write Tomorrow's List Tonight",
    how: () => "Put down the first three things you will do, with times. Specific lists helped people fall asleep sooner.",
    link: "journal.html?mode=tomorrow",
    clock: (c) => c.night.lightsOut - 45,
  },
  if_then_plan: {
    evidence: "moderate", moment: "tonight", measure: "control", source: "ifthen",
    title: () => "Write An If-Then Plan",
    how: (c) => `Name the hardest moment of ${c.crunch ? weekday(day10(c.crunch.hardest.date)) : "the week"}. Then finish this line: if that happens, then I will.`,
    link: "journal.html?mode=tomorrow",
    clock: (c) => c.evening,
  },
  move_early: {
    evidence: "early", moment: "week", measure: "control", source: "proactive",
    title: () => "Start One Task Early",
    how: (c) => `Take something due near ${c.crunch ? weekday(c.crunch.first) : "the busy days"} and do its first hour this week.`,
    clock: (c) => c.evening - 60,
  },
  lighten_load: {
    evidence: "early", moment: "tomorrow", measure: "recovery", source: "overtraining",
    title: () => "Make tomorrow a lighter day.",
    how: () => "Drop or move one demanding thing, whether that is a session, a study block, or a commitment.",
    clock: (c) => c.evening,
  },
  trusted_person: {
    evidence: "moderate", moment: "today", measure: "recovery", source: "trust",
    title: () => "Tell one person you trust.",
    how: () => "A coach, teammate, parent, or friend. One sentence is enough: it has been a heavy few weeks.",
    clock: (c) => c.evening - 60,
  },
  campus_support: {
    evidence: "moderate", moment: "week", measure: "recovery", source: "trust",
    title: () => "Book One Support Visit",
    how: () => "Counselling is confidential apart from a few safety exceptions, and your athletic trainer can point you to it.",
    link: "more.html#support",
    clock: () => 720,
  },
  extra_checkin: {
    evidence: "reasoned", moment: "tonight", measure: "mood_swing",
    title: () => "Compare Two Days",
    how: () => "At your check-in, note one thing that was different between your easiest and hardest day this week.",
    link: "checkin.html",
    clock: (c) => c.evening,
  },
  same_anchor: {
    evidence: "reasoned", moment: "week", measure: "mood_swing",
    title: () => "Keep one thing the same.",
    how: () => "Eat, train, or wind down at the same time each day this week.",
    clock: (c) => c.evening,
  },
  good_things: {
    evidence: "early", moment: "tonight", measure: "mood", source: "good",
    title: () => "Write Three Good Things",
    how: () => "Name three things that went well this week, and your part in each one.",
    link: "journal.html?mode=good",
    clock: (c) => c.evening,
  },
};

/* ---------------- the decision rules ---------------- */

const dot = (channel, text) => ({ channel, text });
/* A line built around somebody's own event title can come out at any length, and only
   the ones long enough to be a sentence take a period. */
const line = (text) => (text.trim().split(/\s+/).length >= 5 ? `${text}.` : text);
const eventName = (e) => (e.title ? e.title : cap(e.kind));

/* Each rule reads the week and either stays quiet or returns how strong the signature
   is and the evidence for it. Lower tiers win outright, because a step that has to
   happen before Friday is worth more than one that can wait. Within a tier, the
   stronger signature wins. */
const RULES = [
  {
    id: "sustained", tier: 1, cooldown: 3, holdable: false, ordered: true,
    label: "Weeks Of Held Strain",
    fires(c) {
      const all = Math.min(c.held.body, c.held.brain, c.held.life);
      if (all < 2 && !c.prolonged) return null;
      return {
        severity: 9,
        evidence: all >= 2
          ? [dot("body", `Body has sat past your normal for ${c.held.body} weeks.`), dot("brain", `Brain has done the same for ${c.held.brain} weeks.`), dot("life", `Life has too, for ${c.held.life} weeks.`)]
          : [dot("life", `Life has sat well past your normal for ${c.held.life} weeks.`)],
        why: "This has held long enough that a person will help more than an app.",
      };
    },
    actions: (c, level) => (level >= 3 ? ["campus_support", "trusted_person", "lighten_load"] : ["trusted_person", "lighten_load", "campus_support"]),
  },
  {
    id: "event_tomorrow", tier: 2, cooldown: 0, holdable: true,
    label: "A Big Day Tomorrow",
    fires(c) {
      if (!c.tomorrow) return null;
      const name = eventName(c.tomorrow);
      return {
        severity: c.tomorrow.kind === "exam" ? 2 : 1,
        evidence: [dot("ahead", line(`Tomorrow: ${name}${c.tomorrow.start_time ? ` at ${clock(toMinutes(c.tomorrow.start_time))}` : ""}`))],
        why: "The work is done by now. Tonight is about arriving steady.",
      };
    },
    actions: () => ["nerves_as_fuel", "steady_night", "tomorrow_list"],
  },
  {
    id: "crunch_ahead", tier: 3, cooldown: 1, holdable: true,
    label: "A Heavy Stretch Ahead",
    fires(c) {
      if (!c.crunch) return null;
      const list = c.crunch.events.slice(0, 3).map((e) => dot("ahead", line(`${weekday(day10(e.date))}: ${eventName(e)}`)));
      return {
        severity: c.crunch.ratio || 1.5,
        evidence: list,
        why: `It starts ${weekday(c.crunch.first)}, so there ${c.crunch.lead - 1 === 1 ? "is one clear day" : `are ${c.crunch.lead - 1} clear days`} to get ahead of it.`,
      };
    },
    actions: () => ["if_then_plan", "bank_sleep", "move_early"],
  },
  {
    id: "self_criticism", tier: 4, cooldown: 1, holdable: false,
    label: "Hard On Yourself Lately",
    fires(c) {
      const mood = c.part("psychological", "mood");
      if (!(c.hardOnSelf >= 2 || (c.hardOnSelf >= 1 && c.raised(mood)))) return null;
      return {
        severity: 1 + c.hardOnSelf * 0.4 + Math.max(0, mood || 0) * 0.3,
        evidence: [
          dot("life", `${c.hardOnSelf} of your entries this week ${c.hardOnSelf === 1 ? "was" : "were"} hard on yourself.`),
          ...(c.raised(mood) ? [dot("life", "Your mood check-ins sit lower than your usual.")] : []),
        ],
        why: "Athletes who practised talking to themselves like a teammate dwelled on mistakes less.",
      };
    },
    actions: () => ["compassion_note", "reframe_setback"],
  },
  {
    id: "losing_why", tier: 4, cooldown: 2, holdable: false,
    label: "Sport Feels Heavier Lately",
    fires(c) {
      const motivation = c.part("psychological", "motivation");
      const up = c.devaluation.now != null && c.devaluation.before != null && c.devaluation.now - c.devaluation.before >= 1;
      if (!c.raised(motivation) || !(up || c.caringLess >= 1)) return null;
      return {
        severity: motivation + (up ? 0.3 : 0) + (c.caringLess ? 0.3 : 0),
        evidence: [
          dot("life", "Your motivation has been lower than your usual this week."),
          ...(up ? [dot("life", "Your weekly answer about caring for your sport moved too.")] : []),
          ...(c.caringLess ? [dot("life", "Not wanting to go in came up in your journal.")] : []),
        ],
        why: "This is easiest to talk about while it is still small.",
      };
    },
    actions: () => ["values_note", "talk_teammate", "detach_hour"],
  },
  {
    id: "sleep_debt", tier: 4, cooldown: 1, holdable: true,
    label: "Short Nights, Slower Reactions",
    fires(c) {
      const sleep = c.part("autonomic", "sleep_minutes");
      const speed = c.part("cognitive", "speed");
      if (!c.raised(sleep) || !(c.raised(speed) || c.raised(c.z.brain))) return null;
      return {
        severity: (sleep + Math.max(speed || 0, c.z.brain || 0)) / 2 + 0.2,
        evidence: [
          dot("body", c.sleepWeek != null ? `Sleep averaged ${duration(c.sleepWeek)} this week, shorter than your usual.` : "Your nights ran shorter than your usual this week."),
          dot("brain", "Your reaction time slowed along with it."),
        ],
        why: "The two moved together, and sleep is the one you can change tonight.",
      };
    },
    actions: () => ["earlier_lights_out", "caffeine_cutoff", "short_nap", "protect_bedtime"],
  },
  {
    id: "load_over_say", tier: 4, cooldown: 1, holdable: true,
    label: "More Asked, Less Choice",
    fires(c) {
      const load = c.part("psychological", "load");
      const say = c.part("psychological", "control");
      const strain = c.part("psychological", "strain");
      const both = c.raised(load) && c.raised(say);
      if (!both && !(c.raised(strain) && (c.raised(load) || c.raised(say)))) return null;
      return {
        severity: mean([load, say, strain].filter((v) => v != null)),
        evidence: [
          ...(c.raised(load) ? [dot("life", "More was asked of you this week than usual.")] : []),
          ...(c.raised(say) ? [dot("life", "You had less say over it than usual.")] : []),
          ...(c.z.body != null && !c.raised(c.z.body) ? [dot("body", "Your body is steady, so training less may not be the fix.")] : []),
        ],
        why: "Strain tends to be lower when more of a heavy week is your call.",
      };
    },
    actions: () => ["renegotiate_one", "ask_extension", "detach_hour"],
  },
  {
    id: "training_load", tier: 4, cooldown: 1, holdable: true,
    label: "Body Is Carrying Load",
    fires(c) {
      const hrv = c.part("autonomic", "hrv_ms");
      const rhr = c.part("autonomic", "rhr_bpm");
      if (!c.raised(hrv) && !c.raised(rhr)) return null;
      if (c.raised(c.z.brain) || c.raised(c.z.life)) return null;
      return {
        severity: Math.max(hrv || 0, rhr || 0),
        evidence: [
          ...(c.raised(hrv) ? [dot("body", "Heart rate variability is lower than your usual.")] : []),
          ...(c.raised(rhr) ? [dot("body", "Resting heart rate is higher than your usual.")] : []),
          ...(c.z.brain != null ? [dot("brain", "Your reaction time is steady, which is a good sign.")] : []),
        ],
        why: "This is often training doing its job, and sleep is where it pays off.",
      };
    },
    actions: () => ["recovery_night", "coach_word", "protect_bedtime"],
  },
  {
    id: "slow_rested", tier: 4, cooldown: 1, holdable: true,
    label: "Slower On Full Sleep",
    fires(c) {
      const speed = c.part("cognitive", "speed");
      const slow = Math.max(speed ?? -9, c.z.brain ?? -9);
      if (!(slow >= c.cfg.notable)) return null;
      if (c.raised(c.part("autonomic", "sleep_minutes"))) return null;
      return {
        severity: slow * 0.85,
        evidence: [
          dot("brain", "Your reaction time is slower than your usual this week."),
          ...(c.part("autonomic", "sleep_minutes") != null ? [dot("body", "Your sleep is about normal, so it may not be tiredness.")] : []),
        ],
        why: "When sleep is fine, how the test was taken or how much is on your mind can slow it.",
      };
    },
    actions: (c) => (c.raised(c.z.life) ? ["detach_hour", "study_blocks", "retest_clean"] : ["retest_clean", "study_blocks", "detach_hour"]),
  },
  {
    id: "life_heavy", tier: 5, cooldown: 1, holdable: true,
    label: "Life Is Running Heavy",
    fires(c) {
      if (!c.raised(c.z.life)) return null;
      return {
        severity: c.z.life,
        evidence: [
          dot("life", "Your check-ins read heavier than your usual this week."),
          ...(c.z.body != null && !c.raised(c.z.body) ? [dot("body", "Your body has not shown it, and feelings often move first.")] : []),
        ],
        why: "Practising recovery skills lowered strain in a four-week trial.",
      };
    },
    actions: () => ["detach_hour", "renegotiate_one", "good_things"],
  },
  {
    id: "body_and_more", tier: 5, cooldown: 1, holdable: true,
    label: "Body Is Working Harder",
    fires(c) {
      if (!c.raised(c.z.body)) return null;
      return {
        severity: c.z.body,
        evidence: [dot("body", "Your body readings sit past your usual this week.")],
        why: "Longer nights improved reaction time, jumping, and motivation in a trial of college-age cadets.",
      };
    },
    actions: () => ["recovery_night", "protect_bedtime", "detach_hour"],
  },
  {
    id: "mood_swinging", tier: 6, cooldown: 6, holdable: true,
    label: "An Up-And-Down Week",
    fires(c) {
      const { now, usual, days } = c.swing;
      if (now == null || usual == null || now < Math.max(usual * 1.5, usual + 0.1)) return null;
      if (c.raised(c.part("psychological", "mood"))) return null;
      return {
        severity: now / Math.max(usual, 0.05),
        evidence: [dot("life", `Your mood moved around more than usual across ${days} check-ins, with the same average.`)],
        why: "One steady point in the day is a simple place to start.",
      };
    },
    actions: () => ["extra_checkin", "same_anchor"],
  },
];
const RULE_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));

/* ---------------- learning what works ---------------- */

/* What one finished step says about its action, from 0 to 1. The measurement and the
   athlete's own answer count equally when both exist. A step that was not done says
   nothing about whether the action works. */
function reward(row) {
  if (row.done !== 1) return null;
  const measured = { better: 1, same: 0.5, worse: 0 }[row.verdict];
  const said = row.helped === 1 ? 1 : row.helped === 0 ? 0 : null;
  const both = [measured, said].filter((v) => v != null);
  return both.length ? mean(both) : null;
}

/* Evidence first, then the athlete's own results on top of it. A finished experiment
   counts as three ordinary results, because it was planned as a test. */
function posterior(actionId, history = [], experiments = [], bonus = 0) {
  const prior = EVIDENCE[ACTIONS[actionId].evidence];
  let a = prior.a + bonus;
  let b = prior.b;
  for (const row of history) {
    if (row.pick !== actionId) continue;
    const r = reward(row);
    if (r == null) continue;
    a += r;
    b += 1 - r;
  }
  for (const e of experiments) {
    if (e.action !== actionId || e.status !== "done") continue;
    if (e.verdict === "helped") a += 3;
    else if (e.verdict === "worse") b += 3;
    else if (e.verdict === "unclear") { a += 1.5; b += 1.5; }
  }
  return { a, b };
}

/* Thompson sampling: draw once from what is believed about each action and offer the
   highest draw first. Actions that keep helping rise, and the ones nobody has tried
   still get a turn. HeartSteps learned its timing the same way (Liao and colleagues,
   2020). The chance of the winning draw is kept with the plan, so the choices can be
   weighed fairly if the season is ever analysed. */
function rank(ids, history, experiments, rnd) {
  const beliefs = ids.map((id, i) => ({ id, ...posterior(id, history, experiments, i === 0 ? 0.5 : 0) }));
  const draw = (r) => beliefs.map((x) => ({ id: x.id, v: beta(x.a, x.b, r) })).sort((x, y) => y.v - x.v);
  const order = draw(rnd).map((x) => x.id);
  let wins = 0;
  const TRIALS = 400;
  for (let i = 0; i < TRIALS; i++) if (draw(rnd)[0].id === order[0]) wins++;
  return { order, propensity: Math.round((wins / TRIALS) * 1000) / 1000 };
}

/* ---------------- deciding ---------------- */

const HOLD_CHANCE = 0.3;
const PASSED_ON = 3;
/* Prompts lose their pull with repetition: in HeartSteps the effect of a suggestion had
   faded within weeks (Klasnja and colleagues, 2019). So a strained week earns four
   ordinary steps at most, and the other days are left to get on with them. */
const WEEKLY_CAP = 4;

function optionFor(id, c) {
  const a = ACTIONS[id];
  const at = a.clock ? a.clock(c) : null;
  return {
    id,
    title: a.title(c),
    how: a.how(c),
    moment: a.moment,
    momentLabel: MOMENTS[a.moment],
    evidence: EVIDENCE[a.evidence].label,
    source: a.source ? SOURCE[a.source] : null,
    link: a.link || null,
    measure: a.measure,
    remindAt: at == null ? null : hhmm(at),
    expiresAt: a.expires ? hhmm(a.expires(c)) : null,
  };
}

/* How far support has stepped up. The first time strain has held for weeks the step is
   a person the athlete trusts; if it is still there five days later, it is the campus
   services. Crisis lines are on screen at every level. */
function supportLevel(rule, history, today) {
  if (rule.id !== "sustained") return 1;
  const earlier = history.some((h) => h.rule === "sustained" && daysBetween(h.date, today) >= 5 && daysBetween(h.date, today) <= 28);
  return earlier ? 3 : 2;
}

/* One decision for one day. `history` is every earlier plan, newest last. */
function decide({ context: c, history = [], experiments = [], seed = "", research = false }) {
  const past = history.filter((h) => h.date < c.today);
  const offered = past.filter((h) => ["offered", "picked", "dismissed"].includes(h.status));
  const daysSince = (row) => daysBetween(row.date, c.today);

  const firing = RULES.map((rule) => ({ rule, hit: rule.fires(c) })).filter((x) => x.hit);
  const ready = firing.filter(({ rule }) => !past.some((h) => h.rule === rule.id && h.status !== "resting" && daysSince(h) <= rule.cooldown));

  /* Three in a row ignored means the timing or the idea is wrong, so the ordinary
     rules go quiet for two days. Dates that will not move still get through. */
  const lastThree = offered.slice(-PASSED_ON);
  const passing = lastThree.length === PASSED_ON && lastThree.every((h) => !h.pick) && daysSince(lastThree[PASSED_ON - 1]) <= 2;
  const thisWeek = offered.filter((h) => daysSince(h) <= 6 && RULE_BY_ID[h.rule] && RULE_BY_ID[h.rule].tier > 3).length;
  const full = thisWeek >= WEEKLY_CAP;
  const allowed = passing || full ? ready.filter(({ rule }) => rule.tier <= 3) : ready;

  if (!allowed.length) {
    if (firing.length) return { status: "resting", reason: passing ? "passed" : full ? "cap" : "cooldown", rule: firing[0].rule.id };
    if (!c.state) return { status: "learning" };
    if (c.state.key === "waiting") return { status: "waiting" };
    return { status: "quiet", tip: optionFor(tipFor(past, c), c) };
  }

  allowed.sort((x, y) => x.rule.tier - y.rule.tier || y.hit.severity - x.hit.severity);
  const { rule, hit } = allowed[0];
  const level = supportLevel(rule, past, c.today);
  const running = new Set(experiments.filter((e) => e.status === "running").map((e) => e.action));
  const usable = rule.actions(c, level).filter((id) => !running.has(id) && (!ACTIONS[id].needs || ACTIONS[id].needs(c)));

  /* The same first choice two days running stops being read, so yesterday's goes to
     the back whenever there is something else to offer. */
  const rnd = rngFrom(`${seed}|${c.today}|${rule.id}`);
  let order = usable;
  let propensity = 1;
  if (!rule.ordered && usable.length > 1) {
    const last = offered[offered.length - 1];
    const repeat = last && daysSince(last) <= 2 ? last.pick || last.primary : null;
    const fresh = usable.filter((id) => id !== repeat);
    const ranked = rank(fresh.length ? fresh : usable, past, experiments, rnd);
    order = [...ranked.order, ...usable.filter((id) => id === repeat && fresh.length)];
    propensity = ranked.propensity;
  }
  if (!order.length) return { status: "quiet", tip: optionFor(tipFor(past, c), c) };

  const options = order.slice(0, 3).map((id) => optionFor(id, c));
  const holdable = research && rule.holdable;
  const held = holdable && rnd() < HOLD_CHANCE;

  return {
    status: held ? "held" : "offered",
    rule: rule.id,
    label: rule.label,
    level,
    severity: Math.round(hit.severity * 100) / 100,
    why: hit.why,
    evidence: hit.evidence,
    options,
    primary: options[0].id,
    propensity,
    holdChance: holdable ? HOLD_CHANCE : 0,
    channels: { body: c.z.body, brain: c.z.brain, life: c.z.life },
  };
}

/* On an ordinary week the honest answer is to leave things alone. If the athlete asks
   for an idea anyway, it is one that already worked for them, when there is one. */
function tipFor(past, c) {
  const proven = [...past].reverse().find((h) => reward(h) === 1 && ACTIONS[h.pick] && (!ACTIONS[h.pick].needs || ACTIONS[h.pick].needs(c)) && !["trusted_person", "campus_support", "nerves_as_fuel", "bank_sleep", "if_then_plan"].includes(h.pick));
  if (proven) return proven.pick;
  return ["good_things", "protect_bedtime", "detach_hour"][daysBetween("2026-01-01", c.today) % 3];
}

/* ---------------- what works for you ---------------- */

const WORKS_AT = 3;

/* Every action the athlete has finished, with how often things were better afterwards.
   Steps they picked and then skipped sit beside it, because an ordinary bounce back
   would show up there too. */
function works(history = [], experiments = []) {
  const ids = [...new Set([...history.map((h) => h.pick), ...experiments.map((e) => e.action)].filter((id) => ACTIONS[id]))];
  return ids.map((id) => {
    const rows = history.filter((h) => h.pick === id);
    const done = rows.filter((h) => h.done === 1);
    const judged = done.filter((h) => reward(h) != null);
    const better = judged.filter((h) => reward(h) > 0.5).length;
    const skipped = rows.filter((h) => h.done === 0 && ["better", "same", "worse"].includes(h.verdict));
    const tested = experiments.filter((e) => e.action === id && e.status === "done");
    const latest = rows[rows.length - 1];
    const title = (latest && latest.pickTitle) || (tested[0] && tested[0].title) || id;

    let verdict = "early";
    if (judged.length >= WORKS_AT) verdict = better / judged.length >= 0.6 ? "helping" : better / judged.length <= 0.34 ? "unhelpful" : "unclear";
    const lastTest = tested[tested.length - 1];
    /* A test is fairer than a tally, so it settles an early or middling record. When the
       two point opposite ways, neither gets to speak for the other. */
    const against = { helped: "unhelpful", worse: "helping" }[lastTest && lastTest.verdict];
    if (against && verdict === against) verdict = "mixed";
    else if (lastTest && lastTest.verdict === "helped") verdict = "helping";
    else if (lastTest && judged.length < WORKS_AT) verdict = lastTest.verdict === "worse" ? "unhelpful" : "unclear";

    const { a, b } = posterior(id, history, experiments);
    return {
      id, title, verdict,
      times: done.length, judged: judged.length, better,
      skipped: skipped.length, skippedBetter: skipped.filter((h) => h.verdict === "better").length,
      tested: lastTest ? { verdict: lastTest.verdict, line: lastTest.line } : null,
      belief: Math.round((a / (a + b)) * 100) / 100,
      line: worksLine({ judged: judged.length, better, done: done.length, skipped: skipped.length, skippedBetter: skipped.filter((h) => h.verdict === "better").length }),
    };
  }).filter((w) => w.times || w.tested).sort((x, y) => y.belief - x.belief);
}

function worksLine({ judged, better, done, skipped, skippedBetter }) {
  if (!judged) return done ? `Done ${done === 1 ? "once" : `${done} times`}, with nothing measured yet.` : "Tested in an experiment.";
  const base = judged === 1
    ? (better ? `Better the one time you did it` : `No clear change the one time you did it`)
    : `Better after ${better} of ${judged} times you did it`;
  return skipped ? `${base}, and ${skippedBetter} of ${skipped} when you skipped it.` : `${base}.`;
}

const VERDICT_LABEL = { helping: "Helping", unclear: "No Clear Change", unhelpful: "Not Helping", mixed: "Mixed Results", early: "Too Early" };

/* The measurement that followed a step, said as numbers rather than as a grade. */
function outcomeLine(row) {
  const m = MEASURES[row.measure];
  if (!m || row.before == null || row.after == null) return null;
  return `${m.label}: ${m.say(row.after)}, against ${m.say(row.before)} the week before.`;
}

/* The latest step that was done and followed by a better measurement. */
function win(history, today) {
  const row = [...history].reverse().find((h) => h.done === 1 && h.verdict === "better" && h.helped !== 0 && daysBetween(h.date, today) <= 4);
  if (!row) return null;
  return { id: row.id, title: row.pickTitle, line: outcomeLine(row), date: row.date };
}

/* A step the athlete said yes to and has not been asked about yet. */
function followUp(history, today) {
  const row = [...history].reverse().find((h) => h.status === "picked" && h.date < today && daysBetween(h.date, today) <= 5 && (h.done == null || (h.done === 1 && h.helped == null)));
  if (!row) return null;
  const waitDays = row.rule === "sustained" ? 3 : 1;
  if (daysBetween(row.date, today) < waitDays) return null;
  return { id: row.id, title: row.pickTitle, date: row.date, done: row.done, line: outcomeLine(row) };
}

/* The hour this athlete usually answers, once they have answered five times. Messages
   timed by a model of when a person tends to respond were up to 40 percent better
   received than ones sent at random times (Mishra and colleagues, 2021). Until then it is their check-in moment. */
function receptiveMoment(history, fallback) {
  const evenings = history.map((h) => toMinutes(h.pickedLocal)).filter((m) => m != null && m >= 960 && m <= 1410);
  return evenings.length >= 5 ? hhmm(median(evenings.slice(-15))) : fallback || null;
}

/* ---------------- experiments on yourself ---------------- */

/* One athlete, one change, their own days as the comparison (Daza, 2018). There are
   two shapes. "switch" takes ten days in five pairs and lets a coin decide which day of
   each pair is on, so a week that was easing anyway eases on both kinds of day.
   "streak" is a plain week against the week before it, which is simpler and weaker. */
const TRIABLE = {
  caffeine_cutoff: { measure: "sleep_minutes", ask: "Does stopping caffeine earlier get you more sleep?" },
  earlier_lights_out: { measure: "focus", ask: "Does an earlier night sharpen the next day?" },
  detach_hour: { measure: "recovery", ask: "Does an hour fully off help you recover?" },
  tomorrow_list: { measure: "sleep_minutes", ask: "Does writing tomorrow down help you sleep?" },
  good_things: { measure: "mood", ask: "Does noticing good things lift your mood?" },
  study_blocks: { measure: "focus", ask: "Do shorter blocks keep you more focused?" },
};
const DESIGNS = {
  switch: { days: 10, label: "On-And-Off, Ten Days", note: "A coin picks which days are on, so an easy week cannot fool you." },
  streak: { days: 7, label: "Every Day, One Week", note: "Simpler to keep up, and a weaker test." },
};

function experimentDays({ design, start, seed }) {
  if (design === "streak") return Array.from({ length: 7 }, (_, i) => ({ date: shift(start, i), on: true, done: null }));
  const rnd = rngFrom("experiment|" + seed + "|" + start);
  const days = [];
  for (let pair = 0; pair < 5; pair++) {
    const first = rnd() < 0.5;
    days.push({ date: shift(start, pair * 2), on: first, done: null });
    days.push({ date: shift(start, pair * 2 + 1), on: !first, done: null });
  }
  return days;
}

/* The answer once the last day has been measured. Days count as they were assigned,
   not as they were done, because dropping the hard days would flatter the result. */
function experimentResult(exp, data, today) {
  const last = exp.days[exp.days.length - 1].date;
  if (today <= shift(last, 1)) return null;
  const m = MEASURES[exp.measure];
  const byDate = Object.fromEntries(valuesFor(exp.measure, data).map((x) => [x.date, x.value]));
  const next = (d) => byDate[shift(d.date, 1)];
  const on = exp.days.filter((d) => d.on);
  const kept = on.filter((d) => d.done === true).length;
  const base = { kept, asked: on.length };
  if (kept / on.length < 0.6) {
    return { ...base, verdict: "unclear", line: `You did it on ${kept} of ${on.length} days, so there is too little to compare.` };
  }

  const usual = Object.keys(byDate).filter((d) => d > shift(exp.days[0].date, -28) && d <= shift(last, 1)).map((d) => byDate[d]);
  const spread = spreadOf(usual, m.floor);
  let withIt;
  let without;
  let chance = null;

  if (exp.design === "switch") {
    const pairs = [];
    for (let i = 0; i + 1 < exp.days.length; i += 2) {
      const pair = [exp.days[i], exp.days[i + 1]];
      const a = next(pair.find((d) => d.on));
      const b = next(pair.find((d) => !d.on));
      if (a != null && b != null) pairs.push([a, b]);
    }
    if (pairs.length < 4) return { ...base, verdict: "unclear", line: "Too many days had nothing measured, so there is no answer yet." };
    withIt = mean(pairs.map((p) => p[0]));
    without = mean(pairs.map((p) => p[1]));
    /* Every way the coin could have landed, and how many do at least this well. */
    const diffs = pairs.map((p) => (p[0] - p[1]) * m.better);
    const seen = Math.abs(mean(diffs));
    let atLeast = 0;
    for (let mask = 0; mask < 2 ** diffs.length; mask++) {
      if (Math.abs(mean(diffs.map((d, i) => (mask & (1 << i) ? -d : d)))) >= seen - 1e-9) atLeast++;
    }
    chance = atLeast / 2 ** diffs.length;
  } else {
    const after = exp.days.map(next).filter((x) => x != null);
    const before = Array.from({ length: 7 }, (_, i) => byDate[shift(exp.days[0].date, -i)]).filter((x) => x != null);
    if (after.length < 4 || before.length < 4) return { ...base, verdict: "unclear", line: "Too many days had nothing measured, so there is no answer yet." };
    withIt = mean(after);
    without = mean(before);
  }

  const effect = ((withIt - without) / spread) * m.better;
  const clear = Math.abs(effect) >= HELPED_AT && (chance == null || chance <= 0.2);
  const verdict = !clear ? "unclear" : effect > 0 ? "helped" : "worse";
  const against = exp.design === "switch" ? "on the days without it" : "the week before";
  return {
    ...base, verdict, chance,
    before: Math.round(without * 100) / 100,
    after: Math.round(withIt * 100) / 100,
    effect: Math.round(effect * 100) / 100,
    line: m.label + ": " + m.say(withIt) + " with it, " + m.say(without) + " " + against + ".",
  };
}

/* ---------------- does suggesting anything help ---------------- */

/* Research mode leaves some days blank on purpose, by chance, so days with a
   suggestion can be compared with days that could have had one. That is the
   micro-randomized trial used to test HeartSteps (Klasnja and colleagues, 2019). */
function trialSummary(rows) {
  const eligible = rows.filter((r) => r.holdChance > 0 && r.effect != null);
  const held = eligible.filter((r) => r.status === "held").map((r) => r.effect);
  const given = eligible.filter((r) => r.status !== "held").map((r) => r.effect);
  const enough = held.length >= 8 && given.length >= 8;
  return {
    given: given.length, held: held.length, enough,
    difference: enough ? Math.round((mean(given) - mean(held)) * 100) / 100 : null,
  };
}

/* ---------------- how the lion stands ---------------- */

/* Five steps from the same bars the engine uses, so the drawing can never say more
   than the numbers do. No reading is its own answer, and is drawn as an ordinary day. */
function levelOf(z, cfg) {
  if (z == null) return null;
  if (z <= -cfg.notable) return 0;
  if (z < cfg.notable) return 1;
  if (z < cfg.marked) return 2;
  return z < cfg.marked + 0.75 ? 3 : 4;
}

/* The climb ahead, from the next seven days on the calendar. */
function hillOf(season) {
  const week = season && season.weeks && season.weeks[0];
  if (!week || !season.counted) return null;
  if (week.squeeze) return week.ratio != null && week.ratio >= 2 ? 4 : 3;
  if (week.ratio != null) return week.ratio >= 1.15 ? 2 : week.ratio >= 0.6 ? 1 : 0;
  return week.score >= 4 ? 2 : week.score > 0 ? 1 : 0;
}

module.exports = {
  context, decide, outcome, posterior, reward, rank, works, win, followUp, outcomeLine, receptiveMoment,
  TRIABLE, DESIGNS, experimentDays, experimentResult, trialSummary, levelOf, hillOf,
  optionFor, nightPlan, crunchAhead, swing, heldWeeks, valuesFor, spreadOf, rngFrom, beta,
  ACTIONS, RULES, RULE_BY_ID, MEASURES, MOMENTS, EVIDENCE, SOURCE, VERDICT_LABEL, HOLD_CHANCE,
  clock, hhmm, toMinutes, shift, daysBetween, weekday, duration, cap,
};
