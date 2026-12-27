/* Myaku — the first three weeks.
 *
 * The divergence engine needs three weeks of someone's own history before it
 * names anything, and that is the right call statistically. It also meant a new
 * athlete spent a month looking at "Still Learning". This file is everything
 * Myaku can honestly say before then, in the order it becomes true.
 *
 *   Day 0. Setup gives results back: sleep timing and social jetlag, a sleep
 *   difficulty band from a validated screening questionnaire, and a normal day
 *   that becomes the Life channel's starting reference.
 *
 *   Days 1 to 3. Every log answers back with one plain line.
 *
 *   Days 4 to 13. A first-week report, then early readings: this week against a
 *   blend of the starting reference and the athlete's own days so far.
 *
 *   Day 21 on. The engine's own reading takes over.
 *
 * The blend follows the athlete biological passport, which opens every athlete
 * on population limits and individualises them as tests accumulate. Here the
 * starting reference counts as PRIOR_DAYS days of evidence, and each logged day
 * adds one of the athlete's own, so their share is days / (days + PRIOR_DAYS).
 * Seven is a reasoned starting value, not a measured one, and every early
 * reading says it is early.
 */

const { SOURCES } = require("./reader");

const DAY_MS = 24 * 60 * 60 * 1000;
const PRIOR_DAYS = 7;

const shift = (d, days) => new Date(Date.parse(String(d).slice(0, 10) + "T00:00:00Z") + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY_MS);
const mean = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);
const round = (v, dp = 0) => (v == null ? null : Math.round(v * 10 ** dp) / 10 ** dp);
const day = (r, key = "date") => String(r[key]).slice(0, 10);

function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function duration(minutes) {
  const m = Math.round(Math.abs(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} h${r ? ` ${r} m` : ""}` : `${r} m`;
}

/* ---------------- day zero: sleep timing ---------------- */

/* Mid-sleep on school or work days against free days. The gap is social jetlag:
   the body clock asked to live in two time zones a week. A longer night on free
   days is the usual sign that the other nights run short. */
function sleepTiming(cal = {}) {
  const span = (bed, wake) => {
    const b = minutesOf(bed);
    const w = minutesOf(wake);
    if (b == null || w == null) return null;
    const length = (w - b + 1440) % 1440;
    if (length < 180) return null;
    return { length, mid: (b + length / 2) % 1440 };
  };
  const school = span(cal.school_bed || cal.typical_bedtime, cal.school_wake || cal.wake_time);
  const free = span(cal.free_bed, cal.free_wake);
  if (!school && !free) return null;

  const out = {
    schoolMinutes: school ? school.length : null,
    freeMinutes: free ? free.length : null,
    jetlagMinutes: null,
    extraMinutes: null,
    lines: [],
  };
  const goal = cal.sleep_goal_minutes || null;

  if (school && free) {
    out.jetlagMinutes = Math.round(((free.mid - school.mid + 720 + 1440) % 1440) - 720);
    out.extraMinutes = Math.round(free.length - school.length);
    const shiftBy = Math.abs(out.jetlagMinutes);
    if (shiftBy >= 60) {
      out.lines.push(`Your sleep shifts ${duration(shiftBy)} ${out.jetlagMinutes > 0 ? "later" : "earlier"} on free days, which asks your body clock to cross about ${Math.round(shiftBy / 60)} time zone${Math.round(shiftBy / 60) === 1 ? "" : "s"} every weekend.`);
    } else {
      out.lines.push("Your sleep keeps nearly the same timing on free days, which keeps your body clock steady.");
    }
    if (out.extraMinutes >= 45) {
      out.lines.push(`You sleep ${duration(out.extraMinutes)} longer on free days, a common sign that the other nights run short of what you need.`);
    }
  }
  if (school && goal) {
    const gap = school.length - goal;
    const busy = !cal.audience || cal.audience === "college" || cal.audience === "highschool" ? "School nights" : "Work nights";
    if (gap <= -20) out.lines.push(`${busy} give you ${duration(school.length)} in bed, ${duration(-gap)} under your goal of ${duration(goal)}.`);
    else out.lines.push(`${busy} give you ${duration(school.length)} in bed, which covers your goal of ${duration(goal)}.`);
  }
  return out;
}

/* ---------------- day zero: sleep difficulty ---------------- */

/* The Sleep Difficulty Score of the Athlete Sleep Screening Questionnaire
   (Bender and colleagues, 2018, Sports Medicine Open, CC BY 4.0): five items,
   0 to 17, validated against a sleep physician's interview in national team
   athletes. Answers are stored as the option chosen, first option 0. */
const SLEEP_ITEMS = {
  hours: [4, 3, 2, 1, 0],
  satisfaction: [0, 1, 2, 3, 4],
  latency: [0, 1, 2, 3],
  waking: [0, 1, 2, 3],
  medicine: [0, 1, 2, 3],
};

const SLEEP_BANDS = [
  { max: 4, key: "none", label: "No Sleep Difficulty", advice: "No sign of a sleep problem. The sleep pages in Myaku are the right level of help." },
  { max: 7, key: "mild", label: "Mild Sleep Difficulty", advice: "Worth keeping an eye on, and worth mentioning to your athletic trainer or support team." },
  { max: 10, key: "moderate", label: "Moderate Sleep Difficulty", advice: "At this level the questionnaire's authors recommend seeing a team physician or a sleep specialist." },
  { max: 17, key: "severe", label: "Severe Sleep Difficulty", advice: "At this level the questionnaire's authors recommend seeing a team physician or a sleep specialist soon." },
];

function sleepDifficulty(cal = {}) {
  const answers = {
    hours: cal.sleep_q_hours, satisfaction: cal.sleep_q_satisfaction, latency: cal.sleep_q_latency,
    waking: cal.sleep_q_waking, medicine: cal.sleep_q_medicine,
  };
  const breathing = cal.sleep_q_snore === 1 || cal.sleep_q_apnea === 1;
  if (Object.values(answers).some((v) => v == null)) {
    return breathing ? { score: null, band: null, breathing } : null;
  }
  const score = Object.entries(answers).reduce((total, [item, choice]) => total + (SLEEP_ITEMS[item][choice] ?? 0), 0);
  const band = SLEEP_BANDS.find((b) => score <= b.max);
  return { score, max: 17, band: band.key, label: band.label, advice: band.advice, breathing };
}

/* ---------------- day zero: a normal day ---------------- */

const band5 = (v, words) => words[v <= 2 ? 0 : v <= 4 ? 1 : v <= 6 ? 2 : v <= 8 ? 3 : 4];

function normalDay(cal = {}) {
  if (cal.base_load == null) return null;
  const load = band5(cal.base_load, ["light", "manageable", "full", "heavy", "crushing"]);
  const call = cal.base_control == null
    ? ""
    : `, ${band5(cal.base_control, ["with almost none of it your call", "with little of it your call", "with some of it your call", "with most of it your call", "all on your terms"])}`;
  return {
    load: cal.base_load,
    control: cal.base_control,
    recovery: cal.base_recovery,
    focus: cal.base_focus,
    valence: cal.base_valence,
    line: `A normal day for you is ${load}${call}. Your first check-ins are compared against this until your own days take over.`,
  };
}

function dayZero(cal = {}) {
  return {
    timing: sleepTiming(cal),
    sleep: sleepDifficulty(cal),
    normal: normalDay(cal),
  };
}

/* ---------------- the blended reference ---------------- */

/* Where a measure is compared from: the setup answer, counted as PRIOR_DAYS days,
   blended with the athlete's own values before the current window. Without a
   setup answer, three of their own values are needed before anything is said. */
function reference(prior, before) {
  const n = before.length;
  if (prior == null && n < 3) return null;
  if (prior == null) return { value: mean(before), share: 1, n };
  return { value: (PRIOR_DAYS * prior + n * (mean(before) ?? 0)) / (PRIOR_DAYS + n), share: n / (n + PRIOR_DAYS), n };
}

/* ---------------- early readings ---------------- */

/* Each measure: which way is worse, how far counts as a real move, and how far
   counts as a large one. The steps for the 0 to 10 squares are about one answer
   either way; the body steps sit just above ordinary night-to-night wobble, so
   resting heart rate's is a little above the 3 bpm a person typically varies by
   from day to day. All are reasoned starting values, and the readings say so. */
const LIFE = [
  { key: "load", column: "load_0_10", prior: "base_load", worse: 1, step: 1, big: 2.5, name: "Load", unit: "" },
  { key: "control", column: "control_0_10", prior: "base_control", worse: -1, step: 1, big: 2.5, name: "Your call", unit: "" },
  { key: "recovery", column: "recovery_0_10", prior: "base_recovery", worse: -1, step: 1, big: 2.5, name: "Felt recovery", unit: "" },
  { key: "focus", column: "focus_0_10", prior: "base_focus", worse: -1, step: 1, big: 2.5, name: "Felt focus", unit: "" },
  /* Mood is answered from -1 to 1, so it is scaled by five to sit on the same
     steps as the 0 to 10 squares. */
  { key: "mood", column: "valence", prior: "base_valence", worse: -1, step: 1, big: 2.5, name: "Mood", scale: 5,
    say: (m, against) => `Mood is ${m.current > m.ref.value ? "higher" : "lower"} than ${against}.` },
];

const BODY = [
  { key: "sleep", column: "sleep_minutes", worse: -1, step: 30, big: 60, name: "Sleep", format: (v) => duration(v) },
  { key: "hrv", column: "hrv_ms", worse: -1, relative: true, step: 0.08, big: 0.15, name: "Heart rate variability", format: (v) => `${Math.round(v)} ms` },
  { key: "rhr", column: "rhr_bpm", worse: 1, step: 3, big: 5, name: "Resting heart rate", format: (v) => `${Math.round(v)} bpm` },
];

const BRAIN = [
  { key: "speed", column: "mean_rt", worse: 1, relative: true, step: 0.04, big: 0.08, name: "Reaction time", format: (v) => `${Math.round(v)} ms` },
  { key: "lapses", column: "lapses", worse: 1, step: 1.5, big: 3, name: "Lapses", format: (v) => `${round(v, 1)}` },
];

/* Said against where the athlete started while setup still carries most of the
   weight, and against their usual once their own days do. */
const WORDS = {
  start: {
    better: { word: "Better Than Your Start", tone: "good" },
    typical: { word: "About Where You Started", tone: "good" },
    worse: { word: "Worse Than Your Start", tone: "warn" },
    much: { word: "Much Worse Than Your Start", tone: "bad" },
  },
  usual: {
    better: { word: "Better Than Usual", tone: "good" },
    typical: { word: "About Usual", tone: "good" },
    worse: { word: "Worse Than Usual", tone: "warn" },
    much: { word: "Much Worse Than Usual", tone: "bad" },
  },
};

/* One measure for the last seven days against its reference. Returns how many
   steps out it sits, oriented so that positive is always worse. */
function measure(spec, rows, dateKey, windowStart, priorValue) {
  const value = (r) => (r[spec.column] == null ? null : Number(r[spec.column]) * (spec.scale || 1));
  const now = rows.filter((r) => day(r, dateKey) >= windowStart).map(value).filter((v) => v != null);
  const before = rows.filter((r) => day(r, dateKey) < windowStart).map(value).filter((v) => v != null);
  if (!now.length) return null;
  const prior = priorValue == null ? null : Number(priorValue) * (spec.scale || 1);
  const ref = reference(prior, before);
  const current = mean(now);
  /* One day is an anecdote. An early reading needs at least two in the week,
     and until then the channel reports its first values instead. */
  if (!ref || now.length < 2) return { spec, current, ref: null, count: now.length };
  const diff = spec.relative ? (current - ref.value) / Math.max(1e-6, ref.value) : current - ref.value;
  return { spec, current, ref, oriented: diff * spec.worse, steps: (diff * spec.worse) / spec.step, bigSteps: spec.big / spec.step };
}

function levelOf(m) {
  if (m.steps <= -1) return "better";
  if (m.steps < 1) return "typical";
  return m.steps >= m.bigSteps ? "much" : "worse";
}

function describe(m, against) {
  const s = m.spec;
  if (s.say) return s.say(m, against);
  const gap = Math.abs(m.current - m.ref.value);
  const size = s.relative ? `${Math.round(Math.abs(m.oriented) * 100)}%` : s.format ? s.format(gap) : `${round(gap, 1)} point${round(gap, 1) === 1 ? "" : "s"}`;
  return `${s.name} is ${size} ${m.current > m.ref.value ? "above" : "below"} ${against}.`;
}

function channelReading(specs, rows, dateKey, windowStart, priors, firstLine) {
  const measures = specs.map((s) => measure(s, rows, dateKey, windowStart, priors ? priors[s.prior] : null)).filter(Boolean);
  if (!measures.length) return { status: "none" };
  const compared = measures.filter((m) => m.ref);
  if (!compared.length) return { status: "first", line: firstLine(measures) };

  const top = [...compared].sort((a, b) => Math.abs(b.steps) - Math.abs(a.steps))[0];
  const level = levelOf(top);
  const share = Math.min(...compared.map((m) => m.ref.share));
  const fromStart = share < 0.5;
  const against = fromStart ? "where you started" : "your usual so far";
  const words = WORDS[fromStart ? "start" : "usual"][level];
  return {
    status: "early",
    level,
    word: words.word,
    tone: words.tone,
    line: level === "typical" ? `Everything sits close to ${against}.` : describe(top, against),
    share: round(share, 2),
    basis: share < 0.5
      ? "Mostly against your setup answers, since you have only a few days of your own."
      : "Mostly against your own days so far, with your setup answers fading out.",
  };
}

function early({ cal = {}, daily = [], sessions = [], metrics = [], today }) {
  const windowStart = shift(today, -6);
  const valid = sessions.filter((s) => s.valid !== 0);

  const life = channelReading(LIFE, daily, "date", windowStart, cal, (ms) => {
    const load = ms.find((m) => m.spec.key === "load");
    if (load && load.count === 1) return "One check-in so far. A second this week gives an early reading.";
    return load ? `Load is averaging ${round(load.current, 1)} of 10 so far.` : "Your first check-ins are in.";
  });
  if (life.status === "early" && cal.base_load == null) {
    life.basis = "Against your own first days, because setup did not include a normal day.";
  }

  const body = channelReading(BODY, metrics, "date", windowStart, null, (ms) => {
    const parts = ms.map((m) => `${m.spec.name.toLowerCase()} ${m.spec.format(m.current)}`);
    return `First nights: ${parts.join(", ")}. These become your starting point.`;
  });

  const brain = channelReading(BRAIN, valid, "date", windowStart, null, () => {
    const rts = valid.map((s) => Number(s.mean_rt)).filter(Number.isFinite);
    return rts.length >= 2
      ? `Starting range so far: ${Math.round(Math.min(...rts))} to ${Math.round(Math.max(...rts))} ms over ${rts.length} tests.`
      : `First test: ${Math.round(rts[0])} ms. Two more give you a starting range.`;
  });

  return { psychological: life, autonomic: body, cognitive: brain, priorDays: PRIOR_DAYS };
}

/* ---------------- the ladder ---------------- */

/* Setup already counts as the first rungs. A task presented as underway is
   finished far more often than the same task from zero (the endowed progress
   effect), and setup really is the first part of the work. */
function ladder({ cal = {}, counts, firstDay, today, confidence }) {
  const since = firstDay ? daysBetween(firstDay, today) : -1;
  const startPoint = cal.base_load != null || cal.sleep_q_hours != null || cal.free_bed != null;
  const rungs = [
    { key: "setup", title: "Set Up Myaku", done: true },
    { key: "start", title: "Your Starting Point", done: startPoint, how: "Answer the normal day and sleep questions in About You." },
    { key: "checkin", title: "First Check-In", done: counts.daily >= 1, how: "Under a minute, and only the first square is required.", href: "checkin.html" },
    { key: "test", title: "First Reaction Test", done: counts.pvt >= 1, how: "Three minutes, at the hour you would usually take it.", href: "pvt.html" },
    { key: "night", title: "First Night Of Body Data", done: counts.metrics >= 1, how: "Wear your tracker to bed, or add a night by hand.", href: "sources.html" },
    { key: "three", title: "Three Check-Ins And Three Tests", done: counts.daily >= 3 && counts.pvt >= 3, how: "Enough for a first weekly picture of Life and Brain." },
    { key: "week", title: "Your First Week Report", done: since >= 6, how: since >= 0 ? `Arrives in ${Math.max(1, 6 - since)} day${6 - since === 1 ? "" : "s"}.` : "Arrives a week after your first log." },
    { key: "early", title: "Early Readings", done: since >= 7, how: "From day eight, each channel compares this week with where you started." },
    { key: "own", title: "Your Own Normal", done: confidence !== "calibrating", how: "With a wearable, Body is read from week two. Brain and Life join around week four." },
  ];
  const done = rungs.filter((r) => r.done).length;
  return { rungs, done, total: rungs.length, next: rungs.find((r) => !r.done) || null, day: since };
}

/* ---------------- the first week ---------------- */

function firstWeek({ firstDay, today, daily = [], sessions = [], metrics = [], journal = [], cal = {}, hasWearable = false }) {
  if (!firstDay) return null;
  const since = daysBetween(firstDay, today);
  if (since < 3 || since > 13) return null;
  const end = shift(firstDay, 6);
  const inWeek = (rows, key = "date") => rows.filter((r) => day(r, key) >= firstDay && day(r, key) <= end);

  const nights = inWeek(metrics);
  const tests = inWeek(sessions.filter((s) => s.valid !== 0));
  const checkins = inWeek(daily);
  const entries = inWeek(journal, "entry_date");
  const sections = [];

  if (nights.length) {
    const sleep = mean(nights.map((n) => n.sleep_minutes).filter((v) => v != null));
    const hrv = mean(nights.map((n) => n.hrv_ms).filter((v) => v != null));
    const rhr = mean(nights.map((n) => n.rhr_bpm).filter((v) => v != null));
    const bits = [];
    if (sleep != null) bits.push(`${duration(sleep)} of sleep a night${cal.sleep_goal_minutes ? ` against a goal of ${duration(cal.sleep_goal_minutes)}` : ""}`);
    if (hrv != null) bits.push(`heart rate variability around ${Math.round(hrv)} ms`);
    if (rhr != null) bits.push(`resting heart rate around ${Math.round(rhr)} bpm`);
    sections.push({ channel: "autonomic", title: "Body", line: `${nights.length} night${nights.length === 1 ? "" : "s"}: ${bits.join(", ")}.` });
  }
  if (tests.length) {
    const rts = tests.map((t) => Number(t.mean_rt));
    const lapses = mean(tests.map((t) => Number(t.lapses) || 0));
    sections.push({
      channel: "cognitive", title: "Brain",
      line: tests.length >= 2
        ? `${tests.length} tests, from ${Math.round(Math.min(...rts))} to ${Math.round(Math.max(...rts))} ms, with ${round(lapses, 1)} lapses a test on average.`
        : `One test, at ${Math.round(rts[0])} ms.`,
    });
  }
  if (checkins.length) {
    const strain = checkins.filter((c) => c.load_0_10 >= 6 && c.control_0_10 != null && c.control_0_10 <= 4).length;
    const moods = checkins.filter((c) => c.valence != null);
    let mood = "";
    if (moods.length >= 2) {
      const good = moods.filter((c) => c.valence >= 0).length;
      mood = good >= moods.length / 2 ? ", and more good days than rough ones" : ", and more rough days than good ones";
    }
    const themes = {};
    entries.forEach((e) => (e.reading ? e.reading.about || [] : []).forEach((k) => (themes[k] = (themes[k] || 0) + 1)));
    const topTheme = Object.entries(themes).sort((a, b) => b[1] - a[1])[0];
    sections.push({
      channel: "psychological", title: "Life",
      line: `${checkins.length} check-in${checkins.length === 1 ? "" : "s"}, ${strain ? `${strain} of them heavy and out of your hands` : "none of them heavy and out of your hands"}${mood}.${topTheme ? ` Your writing kept coming back to ${(SOURCES[topTheme[0]] || topTheme[0]).toLowerCase()}.` : ""}`,
    });
  }

  let sharpen;
  if (nights.length < 3 && hasWearable) sharpen = "Wear your tracker to bed on at least three nights next week, so Body has a weekly average to work with.";
  else if (tests.length < 3) sharpen = "Three reaction tests next week give Brain a starting range to compare against.";
  else if (checkins.length < 4) sharpen = "Check in on four or more days next week, so Life is read from a full week rather than a few days.";
  else sharpen = "Keep the reaction test at the same hour each time, since a steady routine makes a real change easier to see.";

  return { title: since >= 6 ? "Your First Week" : "Your First Days", from: firstDay, to: end, complete: since >= 6, sections, sharpen };
}

/* ---------------- small findings ---------------- */

/* Pairings within the athlete's own data, each stated once with its counts, and
   only when each side has at least three days. A description of what happened,
   never a claim about why. */
function discoveries({ metrics = [], sessions = [], daily = [], cal = {} }) {
  const shortBelow = cal.sleep_goal_minutes ? cal.sleep_goal_minutes - 60 : 420;
  const nights = Object.fromEntries(metrics.filter((m) => m.sleep_minutes != null).map((m) => [day(m), Number(m.sleep_minutes)]));
  const out = [];

  const split = (rows, value) => {
    const after = { short: [], other: [] };
    rows.forEach((r) => {
      const night = nights[day(r)];
      const v = value(r);
      if (night == null || v == null) return;
      (night < shortBelow ? after.short : after.other).push(v);
    });
    return after;
  };

  const rt = split(sessions.filter((s) => s.valid !== 0), (s) => Number(s.mean_rt));
  if (rt.short.length >= 3 && rt.other.length >= 3) {
    const gap = mean(rt.short) - mean(rt.other);
    if (Math.abs(gap) >= 8) {
      out.push(`On the ${rt.short.length} days after a short night, your reaction time averaged ${Math.round(Math.abs(gap))} ms ${gap > 0 ? "slower" : "faster"} than after the other ${rt.other.length}.`);
    }
  }

  const felt = split(daily, (c) => (c.recovery_0_10 == null ? null : Number(c.recovery_0_10)));
  if (felt.short.length >= 3 && felt.other.length >= 3) {
    const gap = mean(felt.short) - mean(felt.other);
    if (Math.abs(gap) >= 0.8) {
      out.push(`On the ${felt.short.length} days after a short night, you rated your recovery ${round(Math.abs(gap), 1)} ${gap < 0 ? "lower" : "higher"} than after the other ${felt.other.length}.`);
    }
  }
  return out;
}

/* ---------------- answering back ---------------- */

/* One line after a check-in, against the same blended reference the early
   reading uses, so the two never disagree. */
function echoCheckin(entry, { cal = {}, daily = [] } = {}) {
  if (!entry || entry.load_0_10 == null) return "Saved.";
  const before = daily.filter((d) => day(d) < day(entry));
  const ref = (column, prior) => reference(cal[prior] == null ? null : Number(cal[prior]), before.map((d) => d[column]).filter((v) => v != null));
  const load = ref("load_0_10", "base_load");
  const control = ref("control_0_10", "base_control");

  if (!load) {
    return before.length
      ? "Saved. A couple more check-ins and Myaku can say how today compares with your usual."
      : "Saved. That is your first check-in, and the start of your Life channel.";
  }
  const against = load.share < 0.5 ? "your normal day" : "your usual so far";
  const dl = entry.load_0_10 - load.value;
  const heavy = dl >= 1.5 ? `Heavier than ${against}` : dl <= -1.5 ? `Lighter than ${against}` : `About ${against}`;
  let call = "";
  if (control && entry.control_0_10 != null) {
    const dc = entry.control_0_10 - control.value;
    if (dc <= -1.5) call = ", and less of it was your call";
    else if (dc >= 1.5) call = ", and more of it was your call";
  }
  return `${heavy}${call}.`;
}

/* One line after a reaction test, building toward the starting range. */
function echoPvt(sessions = []) {
  const valid = sessions.filter((s) => s.valid !== 0 && Number.isFinite(Number(s.mean_rt)));
  const n = valid.length;
  if (!n) return null;
  const latest = valid[valid.length - 1];
  const rt = Math.round(Number(latest.mean_rt));
  if (n === 1) return `Your first test: ${rt} ms on average. Two more give Brain a starting range, and practice does not change the score, so this one already counts.`;
  if (n === 2) return `Your second test: ${rt} ms, against ${Math.round(Number(valid[0].mean_rt))} ms last time. One more gives a starting range.`;
  const earlier = valid.slice(0, -1).map((s) => Number(s.mean_rt));
  const lo = Math.min(...earlier);
  const hi = Math.max(...earlier);
  const where = rt > hi ? "slower than" : rt < lo ? "faster than" : "inside";
  return `This test, ${rt} ms, is ${where} your range so far of ${Math.round(lo)} to ${Math.round(hi)} ms.`;
}

module.exports = {
  PRIOR_DAYS, SLEEP_ITEMS, SLEEP_BANDS,
  sleepTiming, sleepDifficulty, normalDay, dayZero, reference, early, ladder, firstWeek, discoveries, echoCheckin, echoPvt,
};
