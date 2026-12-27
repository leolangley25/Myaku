/* The first three weeks: what setup gives back, how early readings are weighted,
   what each log says back, and the in-app setup for wearables and the phone. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const start = require("../server/start");

const day = (offset, from = "2026-10-01") => new Date(Date.parse(from + "T00:00:00Z") + offset * 86400000).toISOString().slice(0, 10);

/* ---------------- day zero ---------------- */

test("sleep timing finds social jetlag and longer free nights", () => {
  const t = start.sleepTiming({ school_bed: "23:00", school_wake: "07:00", free_bed: "01:30", free_wake: "10:30", sleep_goal_minutes: 540 });
  assert.equal(t.schoolMinutes, 480);
  assert.equal(t.freeMinutes, 540);
  assert.equal(t.jetlagMinutes, 180);
  assert.equal(t.extraMinutes, 60);
  assert.ok(t.lines.some((l) => /3 h later on free days/.test(l)), t.lines.join(" | "));
  assert.ok(t.lines.some((l) => /1 h longer on free days/.test(l)));
  assert.ok(t.lines.some((l) => /under your goal of 9 h/.test(l)));

  const steady = start.sleepTiming({ school_bed: "22:30", school_wake: "06:30", free_bed: "23:00", free_wake: "07:00" });
  assert.equal(steady.jetlagMinutes, 30);
  assert.ok(/nearly the same timing/.test(steady.lines[0]));
  assert.equal(start.sleepTiming({}), null);
});

test("the sleep difficulty score follows the questionnaire's key and bands", () => {
  // 4 + 3 + 2 + 1 + 0 = 10, the top of moderate.
  const s = start.sleepDifficulty({ sleep_q_hours: 0, sleep_q_satisfaction: 3, sleep_q_latency: 2, sleep_q_waking: 1, sleep_q_medicine: 0, sleep_q_snore: 1 });
  assert.equal(s.score, 10);
  assert.equal(s.band, "moderate");
  assert.equal(s.breathing, true);
  assert.equal(start.sleepDifficulty({ sleep_q_hours: 4, sleep_q_satisfaction: 0, sleep_q_latency: 0, sleep_q_waking: 0, sleep_q_medicine: 0 }).band, "none");
  assert.equal(start.sleepDifficulty({ sleep_q_hours: 0, sleep_q_satisfaction: 4, sleep_q_latency: 3, sleep_q_waking: 3, sleep_q_medicine: 3 }).score, 17);
  assert.equal(start.sleepDifficulty({ sleep_q_hours: 1 }), null, "an unfinished questionnaire scores nothing");
});

/* ---------------- the blended reference ---------------- */

test("the starting reference counts as seven days and fades as the athlete's own days arrive", () => {
  const r = start.reference(5, [8, 8, 8]);
  assert.equal(r.value, (7 * 5 + 3 * 8) / 10);
  assert.equal(r.share, 0.3);
  assert.equal(start.reference(5, []).value, 5);
  assert.equal(start.reference(null, [6, 7]), null, "without a setup answer, three of their own days are needed");
  assert.equal(start.reference(null, [6, 7, 8]).value, 7);
});

test("an early Life reading compares this week against where the athlete started", () => {
  const today = day(4);
  const daily = [0, 1, 2, 3, 4].map((i) => ({ date: day(i), load_0_10: 8, control_0_10: 2, recovery_0_10: 5, valence: -0.4 }));
  const e = start.early({ cal: { base_load: 4, base_control: 7 }, daily, today });
  assert.equal(e.psychological.status, "early");
  assert.equal(e.psychological.level, "much");
  assert.equal(e.psychological.word, "Much Worse Than Your Start");
  assert.match(e.psychological.line, /where you started/);
  assert.match(e.psychological.basis, /setup answers/);
});

test("Body and Brain report first values until three earlier nights or tests exist", () => {
  const today = day(2);
  const metrics = [0, 1, 2].map((i) => ({ date: day(i), sleep_minutes: 430, hrv_ms: 60, rhr_bpm: 52 }));
  const sessions = [{ date: day(1), valid: 1, mean_rt: 280, lapses: 1 }];
  const e = start.early({ metrics, sessions, today });
  assert.equal(e.autonomic.status, "first");
  assert.match(e.autonomic.line, /First nights/);
  assert.equal(e.cognitive.status, "first");
  assert.match(e.cognitive.line, /First test: 280 ms/);

  // A second week, against the first one.
  const later = day(13);
  const more = [...metrics, ...[7, 8, 9, 10, 11, 12, 13].map((i) => ({ date: day(i), sleep_minutes: 340, hrv_ms: 48, rhr_bpm: 58 }))];
  const e2 = start.early({ metrics: more, today: later });
  assert.equal(e2.autonomic.status, "early");
  assert.notEqual(e2.autonomic.level, "typical");
});

/* ---------------- ladder, first week, findings ---------------- */

test("the ladder counts setup as done and names the next step", () => {
  const l = start.ladder({ cal: { base_load: 5 }, counts: { daily: 1, pvt: 0, metrics: 0 }, firstDay: day(0), today: day(0), confidence: "calibrating" });
  assert.equal(l.total, 9);
  assert.equal(l.done, 3, "setup, starting point, first check-in");
  assert.equal(l.next.key, "test");
  assert.equal(l.day, 0);
});

test("the first week report appears from day four to day fourteen", () => {
  const daily = [0, 1, 2].map((i) => ({ date: day(i), load_0_10: 7, control_0_10: 3, valence: -0.2 }));
  assert.equal(start.firstWeek({ firstDay: day(0), today: day(2), daily }), null);
  const w = start.firstWeek({ firstDay: day(0), today: day(3), daily });
  assert.equal(w.title, "Your First Days");
  assert.match(w.sections.find((sct) => sct.channel === "psychological").line, /3 of them heavy and out of your hands/);
  assert.equal(start.firstWeek({ firstDay: day(0), today: day(6), daily }).title, "Your First Week");
  assert.equal(start.firstWeek({ firstDay: day(0), today: day(14), daily }), null);
});

test("findings pair short nights with the next day only when each side has three days", () => {
  const metrics = [];
  const sessions = [];
  for (let i = 0; i < 8; i++) {
    const short = i % 2 === 0;
    metrics.push({ date: day(i), sleep_minutes: short ? 360 : 480 });
    sessions.push({ date: day(i), valid: 1, mean_rt: short ? 300 : 270 });
  }
  const found = start.discoveries({ metrics, sessions, cal: { sleep_goal_minutes: 480 } });
  assert.equal(found.length, 1);
  assert.match(found[0], /On the 4 days after a short night, your reaction time averaged 30 ms slower than after the other 4/);
  assert.deepEqual(start.discoveries({ metrics: metrics.slice(0, 4), sessions: sessions.slice(0, 4) }), []);
});

/* ---------------- answering back ---------------- */

test("a check-in says how the day compares, and a test says where it sits", () => {
  assert.match(start.echoCheckin({ date: day(0), load_0_10: 5 }, {}), /first check-in/);
  const heavy = start.echoCheckin({ date: day(0), load_0_10: 8, control_0_10: 3 }, { cal: { base_load: 4, base_control: 7 } });
  assert.equal(heavy, "Heavier than your normal day, and less of it was your call.");
  assert.equal(start.echoCheckin({ date: day(0), load_0_10: 4, control_0_10: 7 }, { cal: { base_load: 4, base_control: 7 } }), "About your normal day.");

  const t = (rt) => ({ valid: 1, mean_rt: rt });
  assert.match(start.echoPvt([t(280)]), /first test: 280 ms/);
  assert.match(start.echoPvt([t(280), t(290)]), /second test: 290 ms, against 280 ms/);
  assert.match(start.echoPvt([t(280), t(290), t(320)]), /slower than your range so far of 280 to 290 ms/);
});

/* ---------------- the API ---------------- */

const ctx = {};

test.before(async () => {
  const { startServer, client } = require("./helpers");
  ctx.client = client;
  Object.assign(ctx, await startServer());
});

test.after(() => ctx.server.close());

async function signedIn() {
  const c = ctx.client(ctx.base);
  const r = await c.post("/api/signup", { name: "Test Athlete", email: `start${Math.random().toString(36).slice(2)}@example.com`, password: "correct horse battery staple 42" });
  assert.equal(r.status, 200, r.text);
  return c;
}

const today = new Date().toISOString().slice(0, 10);
const headers = { "X-Local-Date": today };

test("setup saves the new answers and returns what they say on day zero", async () => {
  const c = await signedIn();
  const r = await c.post("/api/setup", {
    audience: "college", sleepGoalMinutes: 480,
    schoolBed: "23:30", schoolWake: "07:00", freeBed: "01:30", freeWake: "10:00",
    sleepAnswers: { hours: 1, satisfaction: 2, latency: 1, waking: 1, medicine: 0, snore: false, apnea: false },
    normalDay: { load: 5, control: 6, valence: 0.3, arousal: 0 },
  }, { headers });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.calibration.setup_version, 3);
  assert.equal(r.json.calibration.typical_bedtime, "23:30", "school-night times stand in as the typical bedtime");
  assert.equal(r.json.dayZero.timing.jetlagMinutes, 150);
  assert.equal(r.json.dayZero.sleep.score, 3 + 2 + 1 + 1 + 0);
  assert.equal(r.json.dayZero.sleep.band, "mild");
  assert.match(r.json.dayZero.normal.line, /A normal day for you is full/);

  // A skipped question later leaves the earlier answer alone.
  await c.post("/api/setup", { audience: "college", sleepAnswers: { hours: 3 } }, { headers });
  const again = await c.get("/api/start", { headers });
  assert.equal(again.json.dayZero.sleep.score, 1 + 2 + 1 + 1 + 0);

  const checkin = await c.post("/api/checkin/daily", { date: today, load: 9, control: 2 }, { headers });
  assert.equal(checkin.json.echo, "Heavier than your normal day, and less of it was your call.");

  const s = await c.get("/api/start", { headers });
  assert.equal(s.json.ladder.done, 3);
  assert.equal(s.json.early.psychological.status, "first", "one day is not a reading");
  assert.match(s.json.early.psychological.line, /One check-in so far/);
  assert.equal(s.json.firstDay, today);

  const yesterday = new Date(Date.parse(today + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  await c.post("/api/checkin/daily", { date: yesterday, load: 8, control: 3 }, { headers });
  const two = await c.get("/api/start", { headers });
  assert.equal(two.json.early.psychological.status, "early");
  assert.equal(two.json.early.psychological.word, "Much Worse Than Your Start");
});

test("a reaction test answers back with its place in the first tests", async () => {
  const c = await signedIn();
  const session = { durationMs: 180000, nTrials: 40, meanRt: 281, medianRt: 275, meanReciprocal: 3.6, sdRt: 30, semRt: 4, lapses: 1, falseStarts: 0 };
  const r = await c.post("/api/pvt", session, { headers });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.echo, /first test: 281 ms/);
});

test("the check-in moment is saved and said back by the reminders", async () => {
  const c = await signedIn();
  const r = await c.post("/api/reminders/moment", { anchor: "after_practice", time: "18:45", timezone: "America/New_York" });
  assert.equal(r.status, 200, r.text);
  const prefs = await c.get("/api/reminders");
  assert.equal(prefs.json.prefs.checkinAnchor, "after_practice");
  assert.equal(prefs.json.prefs.checkinTime, "18:45");
  assert.equal((await c.post("/api/reminders/moment", {})).status, 400);

  const { dueReminders } = require("../server/reminders");
  const due = dueReminders({ enabled: 1, checkin_time: "18:45", checkin_anchor: "after_practice", pvt_days: "", weekly_day: 9 }, { minutes: 18 * 60 + 50, dow: 2 }, {});
  assert.match(due[0].body, /^After practice, like you planned/);
});

test("wearable credentials can be saved from the app, but only on the computer running it", async () => {
  const c = await signedIn();
  const before = await c.get("/api/integrations/google/setup");
  assert.equal(before.json.configured, false);
  assert.equal(before.json.local, true);
  assert.match(before.json.redirectUri, /\/api\/integrations\/google\/callback$/);

  const remote = await c.request("POST", "/api/integrations/google/setup", {
    body: { clientId: "1234567890-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secret-value" },
    headers: { "X-Forwarded-For": "203.0.113.9" },
  });
  assert.equal(remote.status, 403, "a request through a proxy or tunnel cannot set it");

  assert.equal((await c.post("/api/integrations/google/setup", { clientId: "short", clientSecret: "GOCSPX-secret-value" })).status, 400);
  const saved = await c.post("/api/integrations/google/setup", { clientId: "1234567890-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secret-value" });
  assert.equal(saved.status, 200, saved.text);

  const list = await c.get("/api/integrations");
  const google = list.json.providers.find((p) => p.id === "google");
  assert.equal(google.available, true);
  assert.equal(google.configuredBy, "app");

  const stored = fs.readFileSync(path.join(ctx.dir, "credentials.json"), "utf8");
  assert.ok(!stored.includes("GOCSPX-secret-value"), "the secret is sealed on disk");

  const startRes = await c.request("GET", "/api/integrations/google/start");
  assert.equal(startRes.status, 302);
  assert.match(startRes.headers.get("location"), /^https:\/\/accounts\.google\.com\//);

  assert.equal((await c.request("DELETE", "/api/integrations/google/setup")).status, 200);
  const cleared = await c.get("/api/integrations");
  assert.equal(cleared.json.providers.find((p) => p.id === "google").available, false);
});

/* The whole Google connection against a stand-in for Google: consent, the code
   exchange, the first sync, a refresh, a refresh Google refuses, and connecting
   again. Requests to the app itself pass straight through. */
test("a Google connection syncs, refreshes, says plainly when it has ended, and recovers", async () => {
  const c = await signedIn();
  await c.post("/api/integrations/google/setup", { clientId: "1234567890-abc.apps.googleusercontent.com", clientSecret: "GOCSPX-secret-value" });

  const realFetch = globalThis.fetch;
  const calls = [];
  let refusal = false;
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(ctx.base)) return realFetch(url, init);
    if (u === "https://oauth2.googleapis.com/token") {
      const form = new URLSearchParams(String(init.body));
      calls.push({ token: form.get("grant_type"), form });
      if (refusal) return reply({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400);
      return reply({ access_token: `access-${calls.length}`, expires_in: 3599, scope: "sleep metrics", token_type: "Bearer",
        ...(form.get("grant_type") === "authorization_code" ? { refresh_token: "refresh-1" } : {}) });
    }
    if (u.startsWith("https://health.googleapis.com/")) {
      calls.push({ read: new URL(u).pathname.split("/")[5] });
      if (u.includes("/sleep/")) {
        return reply({ dataPoints: [{ sleep: {
          interval: { startTime: `${today}T06:40:00Z`, startUtcOffset: "-25200s", endTime: `${today}T14:10:00Z`, endUtcOffset: "-25200s" },
          metadata: { mainSleep: true, processed: true }, summary: { minutesAsleep: "407", minutesInSleepPeriod: "450" },
        } }], nextPageToken: "" });
      }
      if (u.includes("resting")) return reply({ dataPoints: [{ dailyRestingHeartRate: { date: today, beatsPerMinute: "54" } }] });
      return reply({ dataPoints: [{ dailyHeartRateVariability: { date: today, averageHeartRateVariabilityMilliseconds: 61.5 } }] });
    }
    throw new Error("unexpected request to " + u);
  };

  const connect = async () => {
    const consent = new URL((await c.request("GET", "/api/integrations/google/start")).headers.get("location"));
    const back = await c.request("GET", `/api/integrations/google/callback?state=${consent.searchParams.get("state")}&code=fake-code`);
    assert.equal(back.status, 302);
    return back.headers.get("location");
  };
  const google = async () => (await c.get("/api/integrations")).json.providers.find((p) => p.id === "google");
  const settled = async (check) => {
    for (let i = 0; i < 50 && !check(await google()); i++) await new Promise((r) => setTimeout(r, 20));
    return google();
  };

  try {
    assert.match(await connect(), /connected=google/);
    const exchange = calls.find((x) => x.token === "authorization_code").form;
    assert.ok(exchange.get("code_verifier"), "the code exchange carries the PKCE verifier");
    assert.equal(exchange.get("redirect_uri"), `${ctx.base}/api/integrations/google/callback`);

    const first = await settled((p) => p.last_synced_at);
    assert.equal(first.connected, true);
    assert.equal(first.last_error, null);
    assert.equal(first.rows_imported, 1);
    const body = await c.get("/api/body", { headers });
    assert.ok(JSON.stringify(body.json).includes("407"), "the night's minutes reached the Body channel");

    // An access token past its expiry is refreshed before the read, keeping the refresh token.
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(path.join(ctx.dir, "myaku.db"));
    const expire = () => db.prepare("UPDATE oauth_tokens SET expires_at = 1 WHERE provider = 'google'").run();
    expire();
    assert.equal((await c.post("/api/integrations/google/sync", {})).status, 200);
    assert.ok(calls.some((x) => x.token === "refresh_token" && x.form.get("refresh_token") === "refresh-1"));
    assert.ok(db.prepare("SELECT refresh_token FROM oauth_tokens WHERE provider = 'google'").get().refresh_token, "a refresh without a new refresh token keeps the old one");

    // Google refuses the refresh: the card says what happened and what to do.
    refusal = true;
    expire();
    assert.notEqual((await c.post("/api/integrations/google/sync", {})).status, 200);
    const ended = await google();
    assert.equal(ended.connected, true);
    assert.equal(ended.last_error, "The connection ended, so connect again");

    // Connecting again clears it.
    refusal = false;
    assert.match(await connect(), /connected=google/);
    const recovered = await settled((p) => !p.last_error);
    assert.equal(recovered.last_error, null);
    db.close();
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the phone page shows the tunnel address and a code to scan while one is open", async () => {
  const c = await signedIn();
  const none = await c.get("/api/phone");
  assert.equal(none.json.url, null);

  const marker = path.join(ctx.dir, "phone.json");
  fs.writeFileSync(marker, JSON.stringify({ url: "https://quiet-river-test.trycloudflare.com", startedAt: new Date().toISOString() }));
  try {
    const open = await c.get("/api/phone");
    assert.equal(open.json.url, "https://quiet-river-test.trycloudflare.com");
    assert.match(open.json.qr, /^<svg/);
  } finally {
    fs.unlinkSync(marker);
  }

  fs.writeFileSync(marker, JSON.stringify({ url: "javascript:alert(1)" }));
  try {
    assert.equal((await c.get("/api/phone")).json.url, null, "anything but a plain https address is ignored");
  } finally {
    fs.unlinkSync(marker);
  }
});
