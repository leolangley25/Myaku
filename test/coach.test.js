const test = require("node:test");
const assert = require("node:assert/strict");
const coach = require("../server/coach");
const schedule = require("../server/schedule");
const { dueReminders } = require("../server/reminders");

const TODAY = "2026-03-18"; // a Wednesday
const back = (n) => coach.shift(TODAY, -n);
const ahead = (n) => coach.shift(TODAY, n);
const THRESHOLDS = { notable: 1, marked: 1.5, gap: 1.4, persistence: 2 };

/* A divergence reading with only the parts a rule looks at. */
function divergence({ body = 0, brain = 0, life = 0, parts = {}, weeks = {}, state = "aligned" } = {}) {
  const channel = (z, name) => ({
    z, current: true, parts: parts[name] || {},
    points: (weeks[name] || [0, 0, z]).map((v, i, all) => ({ week: coach.shift("2026-03-16", -7 * (all.length - 1 - i)), z: v })),
  });
  return {
    thresholds: THRESHOLDS, confidence: "established", state: { key: state },
    channels: { autonomic: channel(body, "autonomic"), cognitive: channel(brain, "cognitive"), psychological: channel(life, "psychological") },
  };
}

function week(options = {}, extra = {}) {
  const events = extra.events || [];
  return coach.context({
    divergence: divergence(options),
    body: { goal: 480, sleep: { week: { average: 380 }, inBedNeeded: 520, timing: { usualBedtime: "23:50", usualWake: "07:30" } } },
    season: schedule.season({ events, metrics: [], today: TODAY }),
    today: TODAY, minutes: 1140, moment: "20:00", ...extra,
  });
}
const decide = (c, more = {}) => coach.decide({ context: c, seed: "test", ...more });

/* ---------------- the rules ---------------- */

test("an ordinary week is left alone, with one optional idea", () => {
  const d = decide(week());
  assert.equal(d.status, "quiet");
  assert.ok(d.tip.title);
});

test("no history yet means no suggestion rather than a guess", () => {
  const d = divergence();
  d.state = null;
  const c = coach.context({ divergence: d, body: null, today: TODAY });
  assert.equal(decide(c).status, "learning");
});

const SIGNATURES = [
  ["sleep_debt", { body: 1.3, brain: 1.2, parts: { autonomic: { sleep_minutes: 1.6 }, cognitive: { speed: 1.3 } } }],
  ["slow_rested", { brain: 1.4, parts: { autonomic: { sleep_minutes: 0.1 }, cognitive: { speed: 1.5 } } }],
  ["training_load", { body: 1.2, parts: { autonomic: { hrv_ms: 1.6, rhr_bpm: 1.1, sleep_minutes: 0.2 } } }],
  ["load_over_say", { life: 1.3, parts: { psychological: { load: 1.4, control: 1.6 } } }],
  ["life_heavy", { life: 1.2, parts: { psychological: { recovery: 1.3 } } }],
  ["body_and_more", { body: 1.2, brain: 0.2, life: 0.1, parts: { autonomic: { sleep_minutes: 1.4 } } }],
];
for (const [rule, options] of SIGNATURES) {
  test(`${rule} fires on its own signature and offers a choice`, () => {
    const d = decide(week(options));
    assert.equal(d.rule, rule);
    assert.equal(d.status, "offered");
    assert.ok(d.options.length >= 2 && d.options.length <= 3, `${d.options.length} options`);
    assert.ok(d.evidence.length >= 1);
    assert.equal(d.primary, d.options[0].id);
  });
}

test("hard writing on yourself brings out the self-compassion step", () => {
  const reading = { signs: ["hard_on_self"] };
  const c = week({ life: 0.8, parts: { psychological: { mood: 1.1 } } }, { journal: [{ entry_date: back(1), reading }, { entry_date: back(3), reading }] });
  const d = decide(c);
  assert.equal(d.rule, "self_criticism");
  assert.ok(d.options.some((o) => o.id === "compassion_note"));
});

test("losing interest needs more than one low week of motivation", () => {
  const parts = { psychological: { motivation: 1.4 } };
  assert.notEqual(decide(week({ life: 0.6, parts })).rule, "losing_why");
  const weekly = [4, 3, 2, 1].map((n, i) => ({ week_start: coach.shift("2026-03-09", -7 * n + 7), abq_devaluation: i === 3 ? 3.5 : 2 }));
  assert.equal(decide(week({ life: 0.6, parts }, { weekly })).rule, "losing_why");
});

test("a game or an exam tomorrow comes before an ordinary rule", () => {
  const c = week({ life: 1.2, parts: { psychological: { recovery: 1.3 } } }, { events: [{ date: ahead(1), kind: "exam", title: "Chemistry Final", start_time: "09:00" }] });
  const d = decide(c);
  assert.equal(d.rule, "event_tomorrow");
  assert.match(d.evidence[0].text, /Chemistry Final at 9:00 AM/);
});

const crunchEvents = [
  { date: ahead(3), kind: "exam", title: "Physics Midterm" },
  { date: ahead(4), kind: "game", title: "Conference Game" },
  { date: ahead(5), kind: "travel", title: "Bus To Austin" },
];
test("a pile-up is caught while there are still days to act", () => {
  const d = decide(week({}, { events: crunchEvents }));
  assert.equal(d.rule, "crunch_ahead");
  assert.match(d.why, /2 clear days/);
  assert.ok(d.options.some((o) => ["bank_sleep", "if_then_plan"].includes(o.id)));
  const far = crunchEvents.map((e) => ({ ...e, date: coach.shift(e.date, 9) }));
  assert.notEqual(decide(week({}, { events: far })).rule, "crunch_ahead");
});

const HELD = { body: 1.2, brain: 1.3, life: 1.6, weeks: { autonomic: [0, 1.1, 1.2], cognitive: [0, 1.2, 1.3], psychological: [0, 1.4, 1.6] } };
test("strain held for weeks points to a person first, and to services if it stays", () => {
  const first = decide(week(HELD));
  assert.equal(first.rule, "sustained");
  assert.equal(first.primary, "trusted_person");
  const history = [{ date: back(7), status: "picked", rule: "sustained", pick: "trusted_person", primary: "trusted_person" }];
  const second = decide(week(HELD), { history });
  assert.equal(second.level, 3);
  assert.equal(second.primary, "campus_support");
});

test("held strain is never blanked out for research", () => {
  for (let i = 0; i < 40; i++) assert.equal(decide(week(HELD), { research: true, seed: `s${i}` }).status, "offered");
});

test("mood that swings more, on the same average, earns a gentle check-in", () => {
  const daily = [];
  for (let i = 0; i < 35; i++) daily.push({ date: back(i), valence: i < 7 ? (i % 2 ? 0.7 : -0.3) : 0.2 + (i % 2 ? 0.05 : -0.05) });
  const d = decide(week({}, { daily }));
  assert.equal(d.rule, "mood_swinging");
});

/* ---------------- restraint ---------------- */

const LIFE = { life: 1.2, parts: { psychological: { recovery: 1.3 } } };
test("the same rule does not come back the next day", () => {
  const history = [{ date: back(1), status: "offered", rule: "life_heavy", primary: "detach_hour" }];
  assert.equal(decide(week(LIFE), { history }).status, "resting");
});

test("three ignored steps in a row earn two quiet days, but not on a date that will not move", () => {
  const history = [3, 2, 1].map((n) => ({ date: back(n), status: "offered", rule: "body_and_more", primary: "recovery_night" }));
  assert.equal(decide(week(LIFE), { history }).reason, "passed");
  const events = [{ date: ahead(1), kind: "game", title: "Rivalry Game" }];
  assert.equal(decide(week(LIFE, { events }), { history }).rule, "event_tomorrow");
});

test("a strained week earns four ordinary steps at most, and dates still get through", () => {
  const history = [6, 5, 4, 3].map((n) => ({ date: back(n), status: "picked", pick: "detach_hour", rule: "load_over_say", primary: "detach_hour" }));
  assert.equal(decide(week(LIFE), { history }).reason, "cap");
  assert.equal(decide(week(LIFE), { history: history.slice(1) }).status, "offered");
  assert.equal(decide(week(LIFE, { events: crunchEvents }), { history }).rule, "crunch_ahead");
});

test("a step whose hour has passed is not offered", () => {
  const caffeine = [1, 2, 3, 4].map((n) => ({ date: back(n), mg: 95, logged_at: "15:30" }));
  const ids = (minutes) => decide(week(SIGNATURES[0][1], { caffeine, minutes })).options.map((o) => o.id);
  assert.ok(!ids(1200).includes("caffeine_cutoff"));
  assert.ok(!ids(1200).includes("short_nap"));
  const all = new Set();
  for (let i = 0; i < 30; i++) decide(week(SIGNATURES[0][1], { caffeine, minutes: 660 }), { seed: `m${i}` }).options.forEach((o) => all.add(o.id));
  assert.ok(all.has("caffeine_cutoff") && all.has("short_nap"));
});

test("lights out moves toward the goal by no more than an hour", () => {
  const { night } = week();
  const usual = 23 * 60 + 50;
  assert.ok(night.lightsOut < usual && night.lightsOut >= usual - 75, coach.clock(night.lightsOut));
  assert.ok(night.cutoff >= 720 && night.cutoff <= 900);
});

/* ---------------- learning ---------------- */

test("the same day always gets the same answer", () => {
  const c = week(LIFE);
  assert.deepEqual(decide(c), decide(c));
});

test("an action that keeps helping is offered first more often", () => {
  const wins = (history) => {
    let n = 0;
    for (let i = 0; i < 200; i++) if (decide(week(LIFE), { history, seed: `u${i}` }).primary === "good_things") n++;
    return n;
  };
  const helped = Array.from({ length: 8 }, (_, i) => ({ date: back(30 + i), status: "picked", rule: "life_heavy", pick: "good_things", done: 1, helped: 1, verdict: "better" }));
  const failed = helped.map((h) => ({ ...h, helped: 0, verdict: "worse" }));
  assert.ok(wins(helped) > wins([]) + 30, `${wins(helped)} against ${wins([])}`);
  assert.ok(wins(failed) < wins([]), `${wins(failed)} against ${wins([])}`);
});

test("a skipped step says nothing about whether the step works", () => {
  assert.equal(coach.reward({ done: 0, verdict: "better" }), null);
  assert.equal(coach.reward({ done: 1, verdict: "better", helped: 0 }), 0.5);
});

test("research mode leaves close to three days in ten blank, and records the chance", () => {
  let held = 0;
  for (let i = 0; i < 600; i++) {
    const d = decide(week(LIFE), { research: true, seed: `r${i}` });
    assert.equal(d.holdChance, coach.HOLD_CHANCE);
    if (d.status === "held") held++;
  }
  assert.ok(held > 140 && held < 220, `${held} of 600`);
});

/* ---------------- what happened next ---------------- */

const nights = (values) => values.map((sleep_minutes, i) => ({ date: back(values.length - 1 - i), sleep_minutes }));
test("the night after a step is read against the week before it, in their own spread", () => {
  const metrics = nights([400, 410, 390, 405, 395, 400, 410, 470]);
  const r = coach.outcome({ measure: "sleep_minutes", date: back(1), today: TODAY }, { metrics });
  assert.equal(r.verdict, "better");
  assert.ok(r.effect > 2);
  const flat = coach.outcome({ measure: "sleep_minutes", date: back(1), today: TODAY }, { metrics: nights([400, 410, 390, 405, 395, 400, 410, 404]) });
  assert.equal(flat.verdict, "same");
});

test("an outcome waits for its measurement, then gives up honestly", () => {
  const metrics = nights([400, 410, 390, 405, 395, 400, 410]);
  const step = { measure: "sleep_minutes", date: TODAY };
  assert.equal(coach.outcome({ ...step, today: ahead(1) }, { metrics }), null);
  assert.deepEqual(coach.outcome({ ...step, today: ahead(3) }, { metrics }), { verdict: "missing" });
});

test("what works counts the skipped days beside the done ones", () => {
  const row = (n, done, verdict) => ({ date: back(n), pick: "detach_hour", pickTitle: "Take one hour fully off.", done, verdict });
  const [w] = coach.works([row(9, 1, "better"), row(7, 1, "better"), row(5, 1, "same"), row(3, 0, "better"), row(2, 0, "same")]);
  assert.equal(w.verdict, "helping");
  assert.equal(w.line, "Better after 2 of 3 times you did it, and 1 of 2 when you skipped it.");
});

test("an experiment and a daily record that disagree are called mixed", () => {
  const row = (n, verdict) => ({ date: back(n), pick: "detach_hour", pickTitle: "Take one hour fully off.", done: 1, verdict });
  const test = (verdict) => [{ action: "detach_hour", status: "done", title: "Take one hour fully off.", verdict, line: "Felt Recovery: 8 out of 10 with it, 5 out of 10 on the days without it." }];
  const poor = [row(9, "same"), row(7, "worse"), row(5, "same")];
  assert.equal(coach.works(poor, test("helped"))[0].verdict, "mixed");
  assert.equal(coach.works(poor.slice(1), test("helped"))[0].verdict, "helping");
  assert.equal(coach.works(poor, test("unclear"))[0].verdict, "unhelpful");
  assert.equal(coach.VERDICT_LABEL.mixed, "Mixed Results");
});

/* ---------------- experiments ---------------- */

test("a switch experiment pairs its days and finds a real effect", () => {
  const start = back(14);
  const days = coach.experimentDays({ design: "switch", start, seed: "x" });
  assert.equal(days.length, 10);
  for (let i = 0; i < 10; i += 2) assert.notEqual(days[i].on, days[i + 1].on);
  days.forEach((d) => { if (d.on) d.done = true; });
  const measured = (bump) => days.map((d, i) => ({ date: coach.shift(d.date, 1), sleep_minutes: 400 + (i % 3) * 5 + (d.on ? bump : 0) }));
  const exp = { design: "switch", measure: "sleep_minutes", days };
  assert.equal(coach.experimentResult(exp, { metrics: measured(60) }, TODAY).verdict, "helped");
  assert.equal(coach.experimentResult(exp, { metrics: measured(0) }, TODAY).verdict, "unclear");
  assert.equal(coach.experimentResult(exp, { metrics: measured(60) }, days[9].date), null);
});

test("an experiment that was not kept to has no answer", () => {
  const days = coach.experimentDays({ design: "streak", start: back(10), seed: "x" }).map((d, i) => ({ ...d, done: i < 2 }));
  const r = coach.experimentResult({ design: "streak", measure: "sleep_minutes", days }, { metrics: [] }, TODAY);
  assert.equal(r.verdict, "unclear");
  assert.match(r.line, /2 of 7 days/);
});

/* ---------------- reminders ---------------- */

test("a step is sent at its own time, and an ordinary day sends nothing", () => {
  const prefs = { enabled: 1, pvt_days: "", pvt_time: "07:30", checkin_time: "21:00", weekly_day: 0, weekly_time: "19:00" };
  const at = (minutes, plan) => dueReminders(prefs, { minutes, dow: 3 }, { checkinToday: true, plan }).map((r) => r.kind);
  const plan = { kind: "step", at: "22:15", title: "Lights out by 11:00 PM.", body: "Start winding down." };
  assert.deepEqual(at(22 * 60 + 16, plan), ["step"]);
  assert.deepEqual(at(20 * 60, plan), []);
  assert.deepEqual(at(22 * 60 + 16, null), []);
});

/* ---------------- how it speaks ---------------- */

const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "vs", "with"]);
function wording(text) {
  const words = text.trim().split(/\s+/);
  if (words.length >= 5) return /[.?!]$/.test(text) ? null : `needs a period: ${text}`;
  if (words.length === 1) return null;
  if (/[.]$/.test(text)) return `phrase with a period: ${text}`;
  const low = words.find((w, i) => /^[a-z]/.test(w) && !(i > 0 && SMALL.has(w)));
  return low ? `phrase not capitalised: ${text}` : null;
}
/* Words that grade a person rather than describe a week. */
const VERDICTS = /\b(bad|poor|poorly|terrible|awful|fail(ed|ing|ure)?|lazy|weak|unhealthy|burned out|burnt out|should have|you need to|warning|danger)\b/i;

test("every line the coach can say follows the wording rules and never grades a person", () => {
  const lines = [];
  const c = week({ ...HELD, parts: { autonomic: { sleep_minutes: 1.5, hrv_ms: 1.5, rhr_bpm: 1.5 }, cognitive: { speed: 1.5 }, psychological: { load: 1.5, control: 1.5, strain: 1.5, mood: 1.2, motivation: 1.2 } } }, {
    events: [...crunchEvents, { date: ahead(1), kind: "game", title: "Home Opener" }, { date: ahead(2), kind: "deadline", title: "History Essay" }],
    journal: [{ entry_date: back(1), reading: { signs: ["hard_on_self", "caring_less"] } }, { entry_date: back(2), reading: { signs: ["hard_on_self"] } }],
    caffeine: [1, 2, 3].map((n) => ({ date: back(n), mg: 95, logged_at: "10:00" })),
  });
  const quietBody = week({ life: 1.4, brain: 1.4, parts: { cognitive: { speed: 1.4 }, autonomic: { sleep_minutes: 0, hrv_ms: 1.4, rhr_bpm: 1.2 }, psychological: { load: 1.3, control: 1.3 } } });
  const steady = week({ parts: { autonomic: { hrv_ms: 1.4, rhr_bpm: 1.2 } } });

  for (const id of Object.keys(coach.ACTIONS)) {
    const o = coach.optionFor(id, c);
    lines.push(o.title, o.momentLabel, o.evidence);
    o.how.split(/(?<=[.?!])\s+/).forEach((part) => lines.push(part));
    if (o.source) lines.push();
  }
  for (const rule of coach.RULES) {
    lines.push(rule.label);
    for (const ctx of [c, quietBody, steady]) {
      const hit = rule.fires(ctx);
      if (!hit) continue;
      lines.push(...hit.why.split(/(?<=[.?!])\s+/), ...hit.evidence.map((e) => e.text));
    }
  }
  Object.values(coach.MEASURES).forEach((m) => lines.push(m.label));
  Object.values(coach.VERDICT_LABEL).forEach((l) => lines.push(l));
  Object.values(coach.TRIABLE).forEach((t) => lines.push(t.ask));
  Object.values(coach.DESIGNS).forEach((d) => lines.push(d.label, d.note));

  const problems = lines.flatMap((l) => [wording(l), VERDICTS.test(l) ? `grades the person: ${l}` : null]).filter(Boolean);
  assert.deepEqual(problems, []);
  assert.ok(lines.length > 120, `${lines.length} lines checked`);
});
