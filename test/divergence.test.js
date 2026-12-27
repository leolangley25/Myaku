const test = require("node:test");
const assert = require("node:assert/strict");
const { compute, PLAIN_STATES } = require("../server/divergence");

/* Deterministic noise, so a failure is reproducible. */
function rng(seed) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  return (mean, sd) => {
    let z = 0;
    for (let i = 0; i < 6; i++) z += rnd();
    return mean + ((z - 3) / Math.sqrt(0.5)) * sd;
  };
}

const key = (i) => new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10);
const c10 = (v) => Math.max(0, Math.min(10, Math.round(v)));

/* Eight weeks of a steady athlete, optionally with the last three weeks under
   pressure on the brain and life channels only. */
function season({ pressure = false } = {}) {
  const g = rng(7);
  const metrics = [], sessions = [], daily = [];
  for (let i = 0; i < 56; i++) {
    const p = pressure && i >= 35 ? 1 : 0;
    metrics.push({ date: key(i), hrv_ms: g(68, 5), rhr_bpm: g(52, 2), sleep_minutes: g(450, 30), sleep_efficiency: g(92, 2) });
    if ([1, 3, 5].includes(new Date(key(i) + "T00:00:00Z").getUTCDay())) {
      const m = g(268 + p * 45, 11);
      sessions.push({ date: key(i), valid: 1, mean_rt: m, mean_reciprocal: 1000 / m, lapses: Math.max(0, Math.round(g(1 + p * 6, 1))) });
    }
    daily.push({
      date: key(i), load_0_10: c10(g(4.5 + p * 4, 1)), recovery_0_10: c10(g(7 - p * 4, 1)),
      control_0_10: c10(g(7 - p * 5, 1)), focus_0_10: c10(g(7 - p * 3, 1)), motivation_0_10: c10(g(8 - p * 3, 1)),
      valence: g(0.4 - p, 0.2), arousal: g(0.1, 0.2),
    });
  }
  return { metrics, sessions, daily, weekly: [], journal: [] };
}

test("a steady athlete reads as all clear at every sensitivity", () => {
  for (const sensitivity of ["light", "medium", "heavy"]) {
    const d = compute({ ...season(), sensitivity });
    assert.equal(d.state.key, "aligned", sensitivity);
    assert.equal(d.state.name, "All Clear");
    assert.equal(d.state.support, false);
  }
});

test("pressure on brain and life, with a steady body, is detected", () => {
  const d = compute({ ...season({ pressure: true }), sensitivity: "medium" });
  assert.ok(d.channels.cognitive.z > 1, `brain z ${d.channels.cognitive.z}`);
  assert.ok(d.channels.psychological.z > 1, `life z ${d.channels.psychological.z}`);
  assert.ok(Math.abs(d.channels.autonomic.z) < 1, `body z ${d.channels.autonomic.z}`);
  assert.notEqual(d.state.key, "aligned");
  assert.ok(d.state.guidance.length > 0);
});

test("a channel in its first raised week is mentioned, and never called recovered", () => {
  const data = season({ pressure: true });
  data.metrics = data.metrics.map((m, i) => (i < 49 ? m : { ...m, rhr_bpm: m.rhr_bpm + 6, hrv_ms: m.hrv_ms * 0.7, sleep_minutes: m.sleep_minutes - 80 }));
  const d = compute({ ...data, sensitivity: "medium" });
  assert.equal(d.sustained.autonomic, false);
  assert.ok(d.channels.autonomic.z >= 1, `body z ${d.channels.autonomic.z}`);
  assert.doesNotMatch(d.state.detail, /recovered/);
  assert.match(d.state.detail, /one week is not a pattern yet/);
});

test("a channel that goes quiet is waited on, never read from its old weeks", () => {
  const data = season({ pressure: true });
  // The reaction test stops after the strained weeks; everything else carries on.
  const lastTest = data.sessions[data.sessions.length - 1].date;
  const today = new Date(Date.parse(lastTest + "T00:00:00Z") + 12 * 86400000).toISOString().slice(0, 10);
  const later = (i) => new Date(Date.parse(lastTest + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10);
  for (let i = 1; i <= 12; i++) {
    data.metrics.push({ date: later(i), hrv_ms: 68, rhr_bpm: 52, sleep_minutes: 450, sleep_efficiency: 92 });
    data.daily.push({ date: later(i), load_0_10: 8, recovery_0_10: 3, control_0_10: 2, focus_0_10: 4, motivation_0_10: 5, valence: -0.6, arousal: 0.1 });
  }

  const d = compute({ ...data, sensitivity: "medium", today });
  assert.equal(d.channels.cognitive.current, false);
  assert.equal(d.channels.psychological.current, true);
  assert.equal(d.state.key, "waiting");
  assert.equal(d.state.name, "Waiting On Brain");
  assert.ok(d.state.guidance.some((g) => /reaction test/.test(g)));
  // No gap pairs an old reaction test with this week's check-ins.
  assert.equal(d.gaps.cognitiveVsPsychological, null);
  assert.equal(d.gaps.cognitiveVsAutonomic, null);
  assert.equal(d.sustained.cognitive, false);
});

test("when everything goes quiet the reading is on hold rather than still learning", () => {
  const data = season({ pressure: true });
  const today = new Date(Date.parse(key(55) + "T00:00:00Z") + 20 * 86400000).toISOString().slice(0, 10);
  const d = compute({ ...data, sensitivity: "medium", today });
  assert.equal(d.confidence, "paused");
  assert.equal(d.state.key, "waiting");
  assert.equal(d.state.name, "Waiting On Body, Brain And Life");
});

test("a pattern only holds over weeks that run straight into this one", () => {
  const data = season({ pressure: true });
  // Remove the second-to-last week of reaction tests, leaving a gap before this week.
  const end = key(55);
  const cutFrom = new Date(Date.parse(end + "T00:00:00Z") - 13 * 86400000).toISOString().slice(0, 10);
  const cutTo = new Date(Date.parse(end + "T00:00:00Z") - 7 * 86400000).toISOString().slice(0, 10);
  data.sessions = data.sessions.filter((s) => s.date < cutFrom || s.date > cutTo);
  const d = compute({ ...data, sensitivity: "medium", today: end });
  assert.equal(d.sustained.cognitive, false, "two bad weeks with a hole between them are not a held pattern");
});

test("a more sensitive setting never reports fewer disagreements", () => {
  const data = season({ pressure: true });
  const light = compute({ ...data, sensitivity: "light" });
  const heavy = compute({ ...data, sensitivity: "heavy" });
  assert.ok(heavy.readings.length >= light.readings.length);
});

test("readings use the last seven days, so a Monday is not judged on one day alone", () => {
  const data = season({ pressure: true });
  const monday = key(56);
  data.metrics.push({ date: monday, hrv_ms: 68, rhr_bpm: 52, sleep_minutes: 450, sleep_efficiency: 92 });

  const d = compute({ ...data, sensitivity: "medium", today: monday });
  const points = d.channels.autonomic.points;
  // The latest window runs from the Tuesday before through the Monday itself.
  assert.equal(points[points.length - 1].week, key(50));
  assert.equal(d.anchor, monday);

  assert.deepEqual(Object.keys(d.channels.cognitive.parts).sort(), ["lapses", "speed"]);
  assert.deepEqual(
    Object.keys(d.channels.psychological.parts).sort(),
    ["burnout", "connection", "control", "focus", "load", "mood", "motivation", "recovery", "strain", "writing"]
  );
  assert.ok(d.channels.cognitive.parts.speed > 1, `speed z ${d.channels.cognitive.parts.speed}`);
});

test("a weekly reflection counts toward the seven days it describes", () => {
  const data = season({ pressure: true });
  data.weekly = Array.from({ length: 8 }, (_, w) => ({
    week_start: key(w * 7), demand_training: 4, control_training: 5,
    abq_exhaustion: w >= 5 ? 4 : 2, abq_accomplishment: 4, abq_devaluation: 1,
  }));
  // A Tuesday, when the latest reflection's Monday has already left the window.
  const d = compute({ ...data, sensitivity: "medium", today: key(57) });
  assert.notEqual(d.channels.psychological.parts.burnout, null);
  assert.notEqual(d.channels.psychological.parts.strain, null);
});

test("the season timeline reads each past week the way the model would have at the time", () => {
  const { season: seasonTimeline } = require("../server/trends");
  const data = season({ pressure: true });
  const r = seasonTimeline({ ...data, sensitivity: "medium", today: key(55) });

  assert.equal(r.hasData, true);
  assert.equal(r.weeks.length, 8);
  assert.equal(r.weeks[r.weeks.length - 1].end, key(55));
  // The first week comes before any baseline exists, so it carries no pattern.
  assert.equal(r.weeks[0].state, null);
  // The quiet stretch is All Clear, and the pressured weeks at the end are not.
  assert.ok(r.patterns.some((p) => p.key === "aligned"));
  assert.notEqual(r.current.key, "aligned");
  assert.ok(r.heldWeeks >= 1);
  assert.ok(r.previous);
  assert.equal(seasonTimeline({ today: key(55) }).hasData, false);
});

test("pattern names and guidance follow the house copy rules", () => {
  for (const [key, s] of Object.entries(PLAIN_STATES)) {
    const words = s.name.split(/\s+/);
    assert.ok(words.length >= 2 && words.length <= 4, `${key} name length`);
    assert.ok(words.every((w) => /^[A-Z]/.test(w)), `${key} name is title case`);
    assert.match(s.detail, /\.$/, `${key} detail ends with a period`);
    s.guidance.forEach((g) => assert.match(g, /\.$/, `${key} guidance ends with a period`));
  }
});

/* ---------------- the borrowed spread ---------------- */

const { robustZ, BORROWED } = require("../server/divergence");

test("the borrowed spread works out as designed, by hand", () => {
  // Three earlier weeks of resting heart rate: median 60, own MAD 0.5, corrected by
  // 1.495 for three values, blended with the borrowed 1.26 counted as four weeks,
  // then widened by the square root of 1 + 1/3 for a level known from three weeks.
  const spread = (4 * 1.26 + 3 * 0.5 * 1.495) / 7;
  const expected = (0.6745 * 3) / (spread * Math.sqrt(4 / 3));
  assert.ok(Math.abs(robustZ(63, [60, 61, 59.5], BORROWED.rhr_bpm) - expected) < 1e-9);
  // One earlier week is enough with a borrowed spread, and not without one.
  assert.ok(Math.abs(robustZ(63, [60], BORROWED.rhr_bpm) - (0.6745 * 3) / (1.26 * Math.SQRT2)) < 1e-9);
  assert.equal(robustZ(63, [60]), null);
  // Heart rate variability borrows a fraction of the athlete's own level.
  assert.ok(Math.abs(robustZ(60, [70], BORROWED.hrv_ms) - (0.6745 * -10) / (70 * 0.074 * Math.SQRT2)) < 1e-9);
});

test("with a wearable, Body is read from its second week", () => {
  const g = rng(11);
  const metrics = [];
  for (let i = 0; i < 14; i++) metrics.push({ date: key(i), hrv_ms: g(68, 5), rhr_bpm: g(52, 2), sleep_minutes: g(450, 30), sleep_efficiency: g(92, 2) });
  const d = compute({ metrics, today: key(13) });
  assert.notEqual(d.channels.autonomic.z, null);
  assert.ok(Math.abs(d.channels.autonomic.z) < 1, "an ordinary second week reads as ordinary");
  assert.equal(d.confidence, "provisional");

  // The same two weeks with the second one clearly worse.
  const worse = metrics.map((r, i) => (i < 7 ? r : { ...r, rhr_bpm: r.rhr_bpm + 5, hrv_ms: r.hrv_ms * 0.75, sleep_minutes: r.sleep_minutes - 70 }));
  assert.ok(compute({ metrics: worse, today: key(13) }).channels.autonomic.z >= 1, "a clearly worse second week shows");
});

test("a steady resting heart rate is no longer hidden under a floor of four percent", () => {
  // Very steady weeks around 50 bpm, then a week 3 bpm higher. Four percent of 50 is
  // 2 bpm, which used to swallow a rise that is large for this athlete.
  const metrics = [];
  for (let i = 0; i < 42; i++) metrics.push({ date: key(i), rhr_bpm: i >= 35 ? 53 : 50 + ((i % 3) - 1) * 0.3 });
  const z = compute({ metrics, today: key(41) }).channels.autonomic.z;
  assert.ok(z >= 1, `expected a notable rise, got ${z}`);
});
